export type ShiftType = 'D' | 'N' | 'R' | 'O'

export type OverrideReason = 'vacation' | 'sick' | 'swap'

export interface Override {
  type: ShiftType
  reason?: OverrideReason
}

export interface Person {
  id: string
  name: string
  color: string
  /** Цикл смен, минимум 1 день. */
  pattern: ShiftType[]
  /** Дата любого «Дня 1» в формате YYYY-MM-DD. */
  anchor: string
  /** Считать ли отсыпной (R) выходным днём. */
  restDayIsFree: boolean
  /** Исключения по датам, ключ — YYYY-MM-DD. */
  overrides: Record<string, Override>
  isMe?: boolean
}

export interface PersonDraft {
  name: string
  color: string
  pattern: ShiftType[]
  anchor: string
  restDayIsFree: boolean
  overrides: Record<string, Override>
  isMe: boolean
}

export interface AppData {
  version: number
  people: Person[]
}

export interface GoogleSyncState {
  version: number
  clientId: string
  calendarId: string
  calendarName: string
  /** Рабочие даты из Google Календаря, YYYY-MM-DD. */
  workDates: string[]
  /** Время последней успешной синхронизации, ISO. */
  syncedAt: string | null
  /** Границы загруженного периода, YYYY-MM-DD. */
  rangeStart: string | null
  rangeEnd: string | null
}
