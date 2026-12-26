import type { Override, Person } from './types'
import {
  MS_PER_DAY,
  dayNumberFromDate,
  dayNumberFromIso,
  isoFromDayNumber,
} from './schedule'

export const WORK_EVENT_PREFIXES = ['ЕГЭ', 'ОГЭ'] as const
export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
export const SYNC_RANGE_DAYS_BACK = 365
export const SYNC_RANGE_DAYS_FORWARD = 365

export interface GoogleEventDateTime {
  date?: string
  dateTime?: string
  timeZone?: string
}

export interface GoogleCalendarEvent {
  id?: string
  summary?: string
  status?: string
  start?: GoogleEventDateTime
  end?: GoogleEventDateTime
}

/** Рабочее событие: название начинается с «ЕГЭ» или «ОГЭ» (без учёта регистра). */
export function isWorkEventSummary(summary: string | undefined): boolean {
  if (typeof summary !== 'string') return false
  const normalized = summary.trim().toLocaleUpperCase('ru-RU')
  if (normalized === '') return false
  return WORK_EVENT_PREFIXES.some((prefix) => normalized.startsWith(prefix))
}

interface DayRange {
  start: number
  end: number
}

function dayRangeFromEvent(event: GoogleCalendarEvent): DayRange | null {
  const start = event.start
  if (!start) return null

  // Событие на весь день: start.date и end.date (конец не включается).
  if (typeof start.date === 'string') {
    const startDay = dayNumberFromIso(start.date)
    if (startDay === null) return null
    const endDate = event.end?.date
    if (typeof endDate !== 'string') {
      return { start: startDay, end: startDay }
    }
    const endExclusive = dayNumberFromIso(endDate)
    if (endExclusive === null || endExclusive <= startDay) {
      return { start: startDay, end: startDay }
    }
    return { start: startDay, end: endExclusive - 1 }
  }

  // Событие со временем: помечаем все локальные даты, которых оно касается.
  if (typeof start.dateTime === 'string') {
    const startMs = Date.parse(start.dateTime)
    if (!Number.isFinite(startMs)) return null
    const startDay = dayNumberFromDate(new Date(startMs))

    const endDateTime = event.end?.dateTime
    const endMs = typeof endDateTime === 'string' ? Date.parse(endDateTime) : NaN
    if (!Number.isFinite(endMs) || endMs <= startMs) {
      return { start: startDay, end: startDay }
    }
    // Конец ровно в полночь не делает следующий день рабочим.
    const endDay = dayNumberFromDate(new Date(endMs - 1))
    return { start: startDay, end: Math.max(startDay, endDay) }
  }

  return null
}

/**
 * Даты, в которые есть рабочие события: весь день считается рабочим.
 * Возвращает отсортированный список уникальных дат YYYY-MM-DD.
 */
export function workDatesFromEvents(events: readonly GoogleCalendarEvent[]): string[] {
  const days = new Set<number>()
  for (const event of events) {
    if (!event || event.status === 'cancelled') continue
    if (!isWorkEventSummary(event.summary)) continue
    const range = dayRangeFromEvent(event)
    if (!range) continue
    for (let day = range.start; day <= range.end; day++) {
      days.add(day)
    }
  }
  return Array.from(days)
    .sort((a, b) => a - b)
    .map(isoFromDayNumber)
}

/**
 * Возвращает копию списка людей, в которой даты из Google Календаря
 * отмечены как рабочие смены (D). Применяется к человеку «я» (isMe),
 * а если он не отмечен — к первому в списке.
 * Ручные исключения важнее синхронизации и не перезаписываются.
 */
export function applyWorkDates(people: Person[], workDates: readonly string[]): Person[] {
  if (people.length === 0 || workDates.length === 0) return people
  const target = people.find((person) => person.isMe) ?? people[0]
  if (!target) return people

  const overrides: Record<string, Override> = { ...target.overrides }
  let changed = false
  for (const date of workDates) {
    if (dayNumberFromIso(date) === null) continue
    if (overrides[date]) continue
    overrides[date] = { type: 'D' }
    changed = true
  }
  if (!changed) return people

  return people.map((person) => (person === target ? { ...person, overrides } : person))
}

export interface SyncRange {
  startDay: number
  endDay: number
  startDate: string
  endDate: string
  /** Начало периода для timeMin (ISO с временем). */
  timeMin: string
  /** Конец периода для timeMax, не включается (ISO с временем). */
  timeMax: string
}

function localDateFromDayNumber(day: number): Date {
  const utc = new Date(day * MS_PER_DAY)
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
}

/** Период синхронизации: год назад и год вперёд от сегодняшней даты. */
export function syncRangeForDay(todayDay: number): SyncRange {
  const startDay = todayDay - SYNC_RANGE_DAYS_BACK
  const endDay = todayDay + SYNC_RANGE_DAYS_FORWARD
  return {
    startDay,
    endDay,
    startDate: isoFromDayNumber(startDay),
    endDate: isoFromDayNumber(endDay),
    timeMin: localDateFromDayNumber(startDay).toISOString(),
    timeMax: localDateFromDayNumber(endDay + 1).toISOString(),
  }
}
