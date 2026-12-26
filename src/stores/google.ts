import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { usePeopleStore } from './people'
import { todayDayNumber } from '../lib/schedule'
import { applyWorkDates, syncRangeForDay, workDatesFromEvents } from '../lib/googleCalendar'
import {
  acquireAccessToken,
  clearCachedToken,
  fetchCalendarEvents,
  fetchCalendarList,
  type GoogleCalendarItem,
} from '../lib/googleApi'
import { emptyGoogleSyncState, loadGoogleSyncState, saveGoogleSyncState } from '../lib/storage'
import type { GoogleSyncState } from '../lib/types'

export type GoogleSyncStatus = 'idle' | 'connecting' | 'syncing'

function envClientId(): string {
  const value = import.meta.env.VITE_GOOGLE_CLIENT_ID
  return typeof value === 'string' ? value.trim() : ''
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') return error.message
  return 'Не удалось синхронизировать Google Календарь. Попробуйте ещё раз.'
}

export const useGoogleStore = defineStore('google', () => {
  const peopleStore = usePeopleStore()
  const loaded = loadGoogleSyncState()
  const initialClientId = loaded.state.clientId || envClientId()
  const initial: GoogleSyncState = { ...loaded.state, clientId: initialClientId }

  const state = ref<GoogleSyncState>(initial)
  const loadError = ref<string | null>(loaded.error)
  const status = ref<GoogleSyncStatus>('idle')
  const error = ref('')
  const calendars = ref<GoogleCalendarItem[]>([])
  let autoSyncTried = false

  const busy = computed(() => status.value !== 'idle')
  const clientId = computed(() => state.value.clientId)
  const calendarId = computed(() => state.value.calendarId)
  const calendarName = computed(() => state.value.calendarName)
  const workDates = computed(() => state.value.workDates)
  const syncedAt = computed(() => state.value.syncedAt)
  const rangeStart = computed(() => state.value.rangeStart)
  const rangeEnd = computed(() => state.value.rangeEnd)
  const connected = computed(
    () => state.value.clientId !== '' && state.value.calendarId !== '',
  )
  const effectivePeople = computed(() =>
    applyWorkDates(peopleStore.people, state.value.workDates),
  )
  const targetPersonName = computed(() => peopleStore.me?.name ?? null)
  const targetIsMe = computed(() => peopleStore.me?.isMe === true)

  function commitState(next: GoogleSyncState): boolean {
    const saved = saveGoogleSyncState(next)
    if (!saved.ok) {
      error.value = saved.error
      return false
    }
    state.value = next
    loadError.value = null
    return true
  }

  function applyCalendarSelection(calendar: GoogleCalendarItem): boolean {
    const calendarChanged =
      state.value.calendarId !== '' && state.value.calendarId !== calendar.id
    return commitState({
      ...state.value,
      calendarId: calendar.id,
      calendarName: calendar.summary,
      ...(calendarChanged
        ? { workDates: [], syncedAt: null, rangeStart: null, rangeEnd: null }
        : {}),
    })
  }

  async function loadCalendars(token: string): Promise<GoogleCalendarItem[]> {
    const list = await fetchCalendarList(token)
    calendars.value = list
    return list
  }

  async function syncWithToken(token: string): Promise<void> {
    const selectedCalendarId = state.value.calendarId
    if (selectedCalendarId === '') throw new Error('Календарь не выбран.')
    const range = syncRangeForDay(todayDayNumber())
    const events = await fetchCalendarEvents(
      token,
      selectedCalendarId,
      range.timeMin,
      range.timeMax,
    )
    const nextState: GoogleSyncState = {
      ...state.value,
      workDates: workDatesFromEvents(events),
      syncedAt: new Date().toISOString(),
      rangeStart: range.startDate,
      rangeEnd: range.endDate,
    }
    if (!commitState(nextState)) throw new Error(error.value)
    error.value = ''
  }

  async function connect(clientIdRaw: string): Promise<boolean> {
    error.value = ''
    const nextClientId = clientIdRaw.trim()
    if (nextClientId === '') {
      error.value = 'Укажите OAuth Client ID из Google Cloud.'
      return false
    }
    if (peopleStore.people.length === 0) {
      error.value = 'Сначала добавьте свой график.'
      return false
    }

    status.value = 'connecting'
    try {
      if (!commitState({ ...state.value, clientId: nextClientId })) return false
      const token = await acquireAccessToken(nextClientId)
      const list = await loadCalendars(token)
      const selected =
        list.find((item) => item.id === state.value.calendarId) ??
        list.find((item) => item.primary) ??
        list[0]
      if (selected) {
        if (!applyCalendarSelection(selected)) return false
      } else if (state.value.calendarId === '') {
        if (
          !commitState({
            ...state.value,
            calendarId: 'primary',
            calendarName: 'Основной календарь',
          })
        ) {
          return false
        }
      }
      await syncWithToken(token)
      return true
    } catch (caught) {
      error.value = errorMessage(caught)
      return false
    } finally {
      status.value = 'idle'
    }
  }

  async function sync(): Promise<boolean> {
    error.value = ''
    if (peopleStore.people.length === 0) {
      error.value = 'Сначала добавьте свой график.'
      return false
    }
    if (state.value.clientId === '') {
      error.value = 'Укажите OAuth Client ID из Google Cloud.'
      return false
    }
    if (state.value.calendarId === '') {
      error.value = 'Сначала подключите Google Календарь.'
      return false
    }

    status.value = 'syncing'
    try {
      const token = await acquireAccessToken(state.value.clientId)
      if (calendars.value.length === 0) {
        try {
          const list = await loadCalendars(token)
          const current = list.find((item) => item.id === state.value.calendarId)
          if (current && state.value.calendarName !== current.summary) {
            commitState({ ...state.value, calendarName: current.summary })
          }
        } catch {
          // Список календарей не обязателен для синхронизации выбранного календаря.
        }
      }
      await syncWithToken(token)
      return true
    } catch (caught) {
      error.value = errorMessage(caught)
      return false
    } finally {
      status.value = 'idle'
    }
  }

  async function autoSync(): Promise<void> {
    if (autoSyncTried) return
    autoSyncTried = true
    if (state.value.clientId === '' || state.value.calendarId === '') return
    if (peopleStore.people.length === 0) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return

    status.value = 'syncing'
    try {
      const token = await acquireAccessToken(state.value.clientId, { silent: true })
      if (calendars.value.length === 0) {
        try {
          const list = await loadCalendars(token)
          const current = list.find((item) => item.id === state.value.calendarId)
          if (current && state.value.calendarName !== current.summary) {
            commitState({ ...state.value, calendarName: current.summary })
          }
        } catch {
          // Список календарей не критичен для фоновой синхронизации.
        }
      }
      await syncWithToken(token)
    } catch {
      // Тихо: офлайн или истёкшая сессия Google не должны мешать работе приложения.
    } finally {
      status.value = 'idle'
    }
  }

  function selectCalendar(id: string): boolean {
    if (state.value.calendarId === id) return true
    const calendar = calendars.value.find((item) => item.id === id)
    if (!calendar) return false
    error.value = ''
    return commitState({
      ...state.value,
      calendarId: calendar.id,
      calendarName: calendar.summary,
      workDates: [],
      syncedAt: null,
      rangeStart: null,
      rangeEnd: null,
    })
  }

  function disconnect(): boolean {
    error.value = ''
    const next: GoogleSyncState = {
      ...emptyGoogleSyncState(),
      clientId: state.value.clientId,
    }
    if (!commitState(next)) return false
    clearCachedToken()
    calendars.value = []
    return true
  }

  return {
    loadError,
    status,
    error,
    calendars,
    busy,
    clientId,
    calendarId,
    calendarName,
    workDates,
    syncedAt,
    rangeStart,
    rangeEnd,
    connected,
    effectivePeople,
    targetPersonName,
    targetIsMe,
    connect,
    sync,
    autoSync,
    selectCalendar,
    disconnect,
  }
})
