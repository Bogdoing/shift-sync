import { readonly, ref } from 'vue'
import { todayDayNumber } from '../lib/schedule'

const today = ref(todayDayNumber())
let started = false
let midnightTimer: ReturnType<typeof setTimeout> | null = null

function scheduleMidnightRefresh(): void {
  if (midnightTimer !== null) clearTimeout(midnightTimer)
  const now = new Date()
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 50)
  const delay = Math.max(1000, nextMidnight.getTime() - now.getTime())
  midnightTimer = setTimeout(refreshToday, delay)
}

function refreshToday(): void {
  const next = todayDayNumber()
  if (next !== today.value) today.value = next
  scheduleMidnightRefresh()
}

function handleVisibility(): void {
  if (document.visibilityState === 'visible') refreshToday()
}

function start(): void {
  if (started || typeof window === 'undefined') return
  started = true
  document.addEventListener('visibilitychange', handleVisibility)
  window.addEventListener('focus', refreshToday)
  window.addEventListener('pageshow', refreshToday)
  scheduleMidnightRefresh()
}

/** «Сегодня» из локальной даты устройства. Обновляется после полуночи и при возвращении в приложение. */
export function useToday() {
  start()
  return readonly(today)
}
