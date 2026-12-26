import type { Override, OverrideReason, Person, ShiftType } from './types'

export const MS_PER_DAY = 86_400_000

/** Номер дня по локальной календарной дате устройства (без времени и пояса). */
export function dayNumberFromDate(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY
}

/** Номер «сегодня» по локальной дате. */
export function todayDayNumber(now: Date = new Date()): number {
  return dayNumberFromDate(now)
}

export function isValidDayNumber(day: number): boolean {
  return Number.isInteger(day) && Number.isFinite(day)
}

/** YYYY-MM-DD для номера дня. */
export function isoFromDayNumber(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10)
}

/** Строгий разбор YYYY-MM-DD в номер дня. Несуществующие даты возвращают null. */
export function dayNumberFromIso(iso: string): number | null {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  const ms = Date.UTC(y, m - 1, d)
  const date = new Date(ms)
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    return null
  }
  return ms / MS_PER_DAY
}

/** День недели: 0 — понедельник, 6 — воскресенье. */
export function weekdayIndex(day: number): number {
  return (new Date(day * MS_PER_DAY).getUTCDay() + 6) % 7
}

export function isWeekendDay(day: number): boolean {
  return weekdayIndex(day) >= 5
}

/** Год даты (по номеру дня). */
export function yearFromDay(day: number): number {
  return new Date(day * MS_PER_DAY).getUTCFullYear()
}

/** Месяц даты, 0–11. */
export function monthIndexFromDay(day: number): number {
  return new Date(day * MS_PER_DAY).getUTCMonth()
}

/** День месяца 1–31. */
export function dayOfMonthFromDay(day: number): number {
  return new Date(day * MS_PER_DAY).getUTCDate()
}

/** Первый день месяца (monthIndex 0–11). */
export function monthStartDayNumber(year: number, monthIndex: number): number {
  return Date.UTC(year, monthIndex, 1) / MS_PER_DAY
}

/** Количество дней в месяце. */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
}

/** Номера дней месяца по порядку. */
export function monthDayNumbers(year: number, monthIndex: number): number[] {
  const start = monthStartDayNumber(year, monthIndex)
  const count = daysInMonth(year, monthIndex)
  return Array.from({ length: count }, (_, i) => start + i)
}

/** Сколько пустых клеток до первого числа (неделя начинается с понедельника). */
export function monthLeadingEmptyCells(year: number, monthIndex: number): number {
  return weekdayIndex(monthStartDayNumber(year, monthIndex))
}

export function getOverride(person: Person, day: number): Override | null {
  if (!isValidDayNumber(day)) return null
  return person.overrides[isoFromDayNumber(day)] ?? null
}

/** Смена на дату: сначала исключение, затем цикл от anchor. */
export function getShift(person: Person, day: number): ShiftType {
  const override = getOverride(person, day)
  if (override) return override.type
  return getPatternShift(person, day)
}

/** Смена только по циклу (без исключений) — для превью конструктора. */
export function getPatternShift(person: Pick<Person, 'pattern' | 'anchor'>, day: number): ShiftType {
  const n = person.pattern.length
  if (n === 0) return 'O'
  const anchor = dayNumberFromIso(person.anchor)
  if (anchor === null) return 'O'
  const index = (((day - anchor) % n) + n) % n
  return person.pattern[index] ?? 'O'
}

export interface ShiftLike {
  restDayIsFree: boolean
}

/** Свободен ли человек при таком типе смены. Больничный не считается свободным. */
export function isFreeShift(type: ShiftType, person: ShiftLike, reason?: OverrideReason): boolean {
  if (reason === 'sick') return false
  if (type === 'O') return true
  return type === 'R' && person.restDayIsFree
}

export function isFree(person: Person, day: number): boolean {
  const override = getOverride(person, day)
  if (override) return isFreeShift(override.type, person, override.reason)
  return isFreeShift(getPatternShift(person, day), person)
}

export interface DayStatus {
  type: ShiftType
  isOverride: boolean
  reason?: OverrideReason
  isFree: boolean
}

export function getDayStatus(person: Person, day: number): DayStatus {
  const override = getOverride(person, day)
  if (override) {
    const status: DayStatus = {
      type: override.type,
      isOverride: true,
      isFree: isFreeShift(override.type, person, override.reason),
    }
    if (override.reason) status.reason = override.reason
    return status
  }
  return {
    type: getPatternShift(person, day),
    isOverride: false,
    isFree: isFreeShift(getPatternShift(person, day), person),
  }
}

/** Позиция в цикле для подписи «день i из n» (1-based). */
export function getCyclePosition(
  person: Pick<Person, 'pattern' | 'anchor'>,
  day: number,
): { index: number; length: number } {
  const length = person.pattern.length
  if (length === 0) return { index: 0, length: 0 }
  const anchor = dayNumberFromIso(person.anchor)
  if (anchor === null) return { index: 0, length }
  const index = ((((day - anchor) % length) + length) % length) + 1
  return { index, length }
}

export interface DayEntry {
  person: Person
  status: DayStatus
}

export function getDayEntries(people: Person[], day: number): DayEntry[] {
  return people.map((person) => ({ person, status: getDayStatus(person, day) }))
}

/** Все выбранные свободны. Для одного человека «совпадением» это не считается. */
export function everyoneFree(people: Person[], day: number): boolean {
  return people.length > 1 && people.every((person) => isFree(person, day))
}

export interface DaySummary {
  total: number
  free: number
  percent: number
  entries: DayEntry[]
}

export function summarizeDay(people: Person[], day: number): DaySummary {
  const entries = getDayEntries(people, day)
  const free = entries.filter((entry) => entry.status.isFree).length
  const total = entries.length
  const percent = total === 0 ? 0 : Math.round((free / total) * 100)
  return { total, free, percent, entries }
}

export interface DayCell {
  day: number
  dayOfMonth: number
  weekday: number
  isWeekend: boolean
  entries: DayEntry[]
  allFree: boolean
}

export function getMonthCells(year: number, monthIndex: number, people: Person[]): DayCell[] {
  return monthDayNumbers(year, monthIndex).map((day) => {
    const entries = getDayEntries(people, day)
    const allFree = entries.length > 1 && entries.every((entry) => entry.status.isFree)
    return {
      day,
      dayOfMonth: new Date(day * MS_PER_DAY).getUTCDate(),
      weekday: weekdayIndex(day),
      isWeekend: isWeekendDay(day),
      entries,
      allFree,
    }
  })
}

export interface CommonFreeOptions {
  weekendsOnly?: boolean
}

/** Сколько дней начиная с fromDay все выбранные свободны. */
export function countCommonFreeDays(
  people: Person[],
  fromDay: number,
  dayCount: number,
  options: CommonFreeOptions = {},
): number {
  if (people.length < 2 || dayCount <= 0) return 0
  let count = 0
  for (let offset = 0; offset < dayCount; offset++) {
    const day = fromDay + offset
    if (options.weekendsOnly && !isWeekendDay(day)) continue
    if (everyoneFree(people, day)) count++
  }
  return count
}

/** Ближайший день в пределах горизонта, когда все выбранные свободны. */
export function findNextCommonFreeDay(
  people: Person[],
  fromDay: number,
  horizon = 90,
  options: CommonFreeOptions = {},
): number | null {
  if (people.length < 2 || horizon <= 0) return null
  for (let offset = 0; offset < horizon; offset++) {
    const day = fromDay + offset
    if (options.weekendsOnly && !isWeekendDay(day)) continue
    if (everyoneFree(people, day)) return day
  }
  return null
}

/** Ближайшая рабочая смена (день или ночь) после указанного дня. */
export function findNextWorkDay(person: Person, fromDay: number, horizon = 90): number | null {
  for (let offset = 1; offset <= horizon; offset++) {
    const day = fromDay + offset
    const type = getShift(person, day)
    if (type === 'D' || type === 'N') return day
  }
  return null
}

/** Номера дней начиная с fromDay (для ленты «ближайшие N дней»). */
export function upcomingDays(fromDay: number, count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => fromDay + i)
}
