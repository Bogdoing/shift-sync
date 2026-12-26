import type { OverrideReason, ShiftType } from './types'
import { MS_PER_DAY, type DayStatus } from './schedule'

export interface ShiftMeta {
  name: string
  short: string
  status: string
  color: string
  icon: string
}

export const SHIFT_TYPES: ShiftType[] = ['D', 'N', 'R', 'O']

export const SHIFT_META: Record<ShiftType, ShiftMeta> = {
  D: { name: 'День', short: 'Д', status: 'Дневная смена', color: '#F59E0B', icon: '☀' },
  N: { name: 'Ночь', short: 'Н', status: 'Ночная смена', color: '#6366F1', icon: '☾' },
  R: { name: 'Отсыпной', short: 'О', status: 'Отсыпной после ночи', color: '#38BDF8', icon: '☁' },
  O: { name: 'Выходной', short: 'В', status: 'Полный выходной', color: '#10B981', icon: '✦' },
}

export const REASON_META: Record<OverrideReason, { name: string; hint: string }> = {
  vacation: { name: 'Отпуск', hint: 'Свободен для встреч' },
  sick: { name: 'Больничный', hint: 'Не считается свободным' },
  swap: { name: 'Обмен сменами', hint: 'Смена по договорённости' },
}

export const REASON_OPTIONS: Array<{ value: OverrideReason | ''; label: string }> = [
  { value: '', label: 'Без причины' },
  { value: 'vacation', label: 'Отпуск' },
  { value: 'sick', label: 'Больничный' },
  { value: 'swap', label: 'Обмен сменами' },
]

export const COLORS: string[] = ['#ffb95f', '#4edea3', '#8083ff', '#ff8fa3', '#6fd3ff']

export interface PatternTemplate {
  title: string
  pattern: ShiftType[]
  description: string
}

function patternFromString(value: string): ShiftType[] {
  return value.split('') as ShiftType[]
}

export const PATTERN_TEMPLATES: PatternTemplate[] = [
  {
    title: '2/2 День–Ночь',
    pattern: patternFromString('DNRO'),
    description: 'День, Ночь, Отсыпной, Выходной',
  },
  {
    title: '2/2 Только день',
    pattern: patternFromString('DDOO'),
    description: '2 дня, 2 выходных',
  },
  {
    title: '3/3',
    pattern: patternFromString('DDDOOO'),
    description: '3 рабочих, 3 выходных',
  },
  {
    title: 'Сутки / Трое',
    pattern: patternFromString('DROO'),
    description: 'Смена + 3 дня отдыха',
  },
  {
    title: '4/3',
    pattern: patternFromString('DDDDOOO'),
    description: '4 рабочих, 3 выходных',
  },
  {
    title: '5/2',
    pattern: patternFromString('DDDDDOO'),
    description: 'Классика',
  },
]

export const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
]

export const MONTH_NAMES_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

/** Процентный состав графика: рабочие (Д/Н) / остальные дни. */
export function patternSummary(pattern: ShiftType[]): string {
  const working = pattern.filter((type) => type === 'D' || type === 'N').length
  const total = pattern.length
  return `${working}/${total - working}`
}

/** Следующий тип при нажатии на день цикла: Д → Н → Отсыпной → Выходной → Д. */
export function nextShiftType(type: ShiftType): ShiftType {
  const order: ShiftType[] = ['D', 'N', 'R', 'O']
  const index = order.indexOf(type)
  return order[(index + 1) % order.length] ?? 'O'
}

export interface FormatDayOptions {
  weekday?: 'long' | 'short'
  day?: 'numeric'
  month?: 'long' | 'short'
  year?: 'numeric'
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

export function formatDay(day: number, options: FormatDayOptions): string {
  const key = JSON.stringify(options)
  let formatter = formatterCache.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: 'UTC' })
    formatterCache.set(key, formatter)
  }
  return formatter.format(new Date(day * MS_PER_DAY))
}

export function formatDayMonth(day: number): string {
  const date = new Date(day * MS_PER_DAY)
  return `${date.getUTCDate()} ${MONTH_NAMES_GENITIVE[date.getUTCMonth()]}`
}

export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function initialOf(name: string): string {
  return (name.trim().charAt(0) || '?').toUpperCase()
}

export interface StatusPillInfo {
  label: string
  tone: ShiftType | 'sick'
}

/** Подпись и цвет для пилюли статуса дня. */
export function statusPill(status: DayStatus): StatusPillInfo {
  if (status.reason === 'sick') return { label: 'Больничный', tone: 'sick' }
  if (status.reason === 'vacation' && status.type === 'O') {
    return { label: 'Отпуск', tone: 'O' }
  }
  return { label: SHIFT_META[status.type].name, tone: status.type }
}

/** Человекочитаемое описание смены на день. */
export function statusText(status: DayStatus): string {
  if (status.reason === 'sick') return 'Больничный'
  const base = SHIFT_META[status.type].status
  if (status.reason === 'vacation') {
    return status.type === 'O' ? 'Отпуск' : `${base} · отпуск`
  }
  if (status.reason === 'swap') return `${base} · обмен`
  return base
}

export function statusColor(status: DayStatus): string {
  if (status.reason === 'sick') return '#F87171'
  return SHIFT_META[status.type].color
}
