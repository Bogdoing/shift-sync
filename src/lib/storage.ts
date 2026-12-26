import type {
  AppData,
  GoogleSyncState,
  Override,
  OverrideReason,
  Person,
  ShiftType,
} from './types'
import { dayNumberFromIso, isoFromDayNumber } from './schedule'

export const SCHEMA_VERSION = 1
export const DATA_KEY = 'shiftsync:data'
export const CORRUPT_KEY = 'shiftsync:data:corrupt'
export const THEME_KEY = 'shiftsync:theme'
export const GOOGLE_SYNC_KEY = 'shiftsync:google'
export const GOOGLE_SYNC_CORRUPT_KEY = 'shiftsync:google:corrupt'
export const GOOGLE_SYNC_SCHEMA_VERSION = 1

export type Theme = 'light' | 'dark'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string }

function ok<T>(value: T): ValidationResult<T> {
  return { ok: true, value }
}

function fail<T>(error: string): ValidationResult<T> {
  return { ok: false, error }
}

export function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const SHIFT_TYPES: readonly string[] = ['D', 'N', 'R', 'O']
const REASONS: readonly string[] = ['vacation', 'sick', 'swap']
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

function isShiftType(value: unknown): value is ShiftType {
  return typeof value === 'string' && SHIFT_TYPES.includes(value)
}

function isOverrideReason(value: unknown): value is OverrideReason {
  return typeof value === 'string' && REASONS.includes(value)
}

function validateOverride(value: unknown, label: string): ValidationResult<Override> {
  if (!isRecord(value)) return fail(`${label}: исключение должно быть объектом.`)
  if (!isShiftType(value.type)) {
    return fail(`${label}: тип смены должен быть одним из D, N, R, O.`)
  }
  if (value.reason === undefined) {
    return ok({ type: value.type })
  }
  if (!isOverrideReason(value.reason)) {
    return fail(`${label}: причина должна быть vacation, sick или swap.`)
  }
  return ok({ type: value.type, reason: value.reason })
}

function validatePerson(value: unknown, position: number): ValidationResult<Person> {
  const prefix = `Человек №${position}`
  if (!isRecord(value)) return fail(`${prefix}: ожидается объект.`)

  if (typeof value.id !== 'string' || value.id.trim() === '') {
    return fail(`${prefix}: поле id должно быть непустой строкой.`)
  }
  const id = value.id.trim()

  if (typeof value.name !== 'string' || value.name.trim() === '') {
    return fail(`${prefix} (${id}): имя должно быть непустой строкой.`)
  }
  const name = value.name.trim()

  if (typeof value.color !== 'string' || !HEX_COLOR.test(value.color)) {
    return fail(`${prefix} (${name}): цвет должен быть в формате #RRGGBB.`)
  }

  if (!Array.isArray(value.pattern) || value.pattern.length === 0) {
    return fail(`${prefix} (${name}): цикл должен содержать хотя бы один день.`)
  }
  const pattern: ShiftType[] = []
  for (let i = 0; i < value.pattern.length; i++) {
    const item: unknown = value.pattern[i]
    if (!isShiftType(item)) {
      return fail(`${prefix} (${name}): день ${i + 1} цикла должен быть D, N, R или O.`)
    }
    pattern.push(item)
  }

  if (typeof value.anchor !== 'string' || dayNumberFromIso(value.anchor) === null) {
    return fail(`${prefix} (${name}): дата начала цикла должна быть реальной датой YYYY-MM-DD.`)
  }
  const anchor = value.anchor

  if (typeof value.restDayIsFree !== 'boolean') {
    return fail(`${prefix} (${name}): поле restDayIsFree должно быть true или false.`)
  }
  const restDayIsFree = value.restDayIsFree

  if (!isRecord(value.overrides)) {
    return fail(`${prefix} (${name}): поле overrides должно быть объектом.`)
  }
  const overrides: Record<string, Override> = {}
  for (const [date, rawOverride] of Object.entries(value.overrides)) {
    if (dayNumberFromIso(date) === null) {
      return fail(`${prefix} (${name}): ключ исключения «${date}» должен быть датой YYYY-MM-DD.`)
    }
    const result = validateOverride(rawOverride, `${prefix} (${name}), ${date}`)
    if (!result.ok) return fail(result.error)
    overrides[date] = result.value
  }

  if (value.isMe !== undefined && typeof value.isMe !== 'boolean') {
    return fail(`${prefix} (${name}): поле isMe должно быть true или false.`)
  }

  const person: Person = {
    id,
    name,
    color: value.color,
    pattern,
    anchor,
    restDayIsFree,
    overrides,
  }
  if (value.isMe === true) person.isMe = true
  return ok(person)
}

type RawRecord = Record<string, unknown>
type Migration = (data: RawRecord) => RawRecord

/** Миграции формата: ключ — версия, ИЗ которой мигрируем на следующую. */
const MIGRATIONS: Record<number, Migration> = {}

function migrateRaw(raw: RawRecord, fromVersion: number): ValidationResult<RawRecord> {
  let current = raw
  for (let version = fromVersion; version < SCHEMA_VERSION; version++) {
    const migration = MIGRATIONS[version]
    if (!migration) {
      return fail(`Нет миграции для версии схемы ${version}.`)
    }
    try {
      current = migration(current)
    } catch {
      return fail(`Не удалось мигрировать данные версии ${version}.`)
    }
    current = { ...current, version: version + 1 }
  }
  return ok(current)
}

/** Проверка и нормализация данных любого источника (localStorage или файл импорта). */
export function validateData(input: unknown): ValidationResult<AppData> {
  if (!isRecord(input)) return fail('Ожидается JSON-объект с полями version и people.')
  if (typeof input.version !== 'number' || !Number.isInteger(input.version) || input.version < 1) {
    return fail('В файле отсутствует корректный номер версии схемы (version).')
  }
  if (input.version > SCHEMA_VERSION) {
    return fail(
      `Файл создан более новой версией приложения (схема ${input.version}, поддерживается ${SCHEMA_VERSION}). Обновите приложение.`,
    )
  }

  let raw: RawRecord = input
  if (input.version < SCHEMA_VERSION) {
    const migrated = migrateRaw(input, input.version)
    if (!migrated.ok) return fail(migrated.error)
    raw = migrated.value
  }

  if (!Array.isArray(raw.people)) {
    return fail('Поле people должно быть массивом.')
  }

  const people: Person[] = []
  const seenIds = new Set<string>()
  let meCount = 0
  for (let i = 0; i < raw.people.length; i++) {
    const result = validatePerson(raw.people[i], i + 1)
    if (!result.ok) return fail(result.error)
    if (seenIds.has(result.value.id)) {
      return fail(`Человек №${i + 1}: id «${result.value.id}» уже встречается в данных.`)
    }
    seenIds.add(result.value.id)
    if (result.value.isMe) meCount++
    people.push(result.value)
  }
  if (meCount > 1) {
    return fail('Больше одного человека отмечено как «я» (isMe).')
  }

  return ok({ version: SCHEMA_VERSION, people })
}

export type LoadResult =
  | { status: 'empty'; data: AppData }
  | { status: 'ok'; data: AppData }
  | { status: 'corrupt'; data: AppData; error: string; backupKey: string | null }

function emptyData(): AppData {
  return { version: SCHEMA_VERSION, people: [] }
}

/** Чтение данных. Повреждённые данные не удаляются и не затираются: делаем резервную копию. */
export function loadData(storage: StorageLike | null = getDefaultStorage()): LoadResult {
  if (!storage) {
    return { status: 'empty', data: emptyData() }
  }

  let raw: string | null
  try {
    raw = storage.getItem(DATA_KEY)
  } catch {
    return {
      status: 'corrupt',
      data: emptyData(),
      error: 'Не удалось прочитать локальное хранилище устройства.',
      backupKey: null,
    }
  }

  if (raw === null || raw === '') {
    return { status: 'empty', data: emptyData() }
  }

  const corrupt = (error: string): LoadResult => {
    let backupKey: string | null = null
    try {
      storage.setItem(CORRUPT_KEY, raw)
      backupKey = CORRUPT_KEY
    } catch {
      backupKey = null
    }
    return { status: 'corrupt', data: emptyData(), error, backupKey }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return corrupt('Сохранённые данные повреждены: не удалось разобрать JSON.')
  }

  const result = validateData(parsed)
  if (!result.ok) {
    return corrupt(`Сохранённые данные не прошли проверку: ${result.error}`)
  }

  return { status: 'ok', data: result.value }
}

export type SaveResult = { ok: true } | { ok: false; error: string }

/** Запись данных с проверкой схемы. Никогда не бросает исключение наружу. */
export function saveData(
  data: AppData,
  storage: StorageLike | null = getDefaultStorage(),
): SaveResult {
  const validated = validateData(data)
  if (!validated.ok) {
    return { ok: false, error: `Данные не сохранены: ${validated.error}` }
  }
  if (!storage) {
    return { ok: false, error: 'Локальное хранилище недоступно — изменения не сохранены.' }
  }
  try {
    storage.setItem(DATA_KEY, JSON.stringify(validated.value))
    return { ok: true }
  } catch {
    return { ok: false, error: 'Не удалось сохранить данные: возможно, закончилось место.' }
  }
}

/** Текст для экспорта в JSON. */
export function exportData(people: Person[]): string {
  const data: AppData = { version: SCHEMA_VERSION, people }
  return JSON.stringify(data, null, 2)
}

/** Разбор файла импорта. При ошибке возвращает понятное сообщение, не меняя данные. */
export function parseImport(text: string): ValidationResult<AppData> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return fail('Файл не является корректным JSON.')
  }
  return validateData(parsed)
}

export function loadTheme(storage: StorageLike | null = getDefaultStorage()): Theme | null {
  if (!storage) return null
  try {
    const value = storage.getItem(THEME_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

export function saveTheme(
  theme: Theme,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(THEME_KEY, theme)
    return true
  } catch {
    return false
  }
}

export function emptyGoogleSyncState(): GoogleSyncState {
  return {
    version: GOOGLE_SYNC_SCHEMA_VERSION,
    clientId: '',
    calendarId: '',
    calendarName: '',
    workDates: [],
    syncedAt: null,
    rangeStart: null,
    rangeEnd: null,
  }
}

function validateGoogleSyncState(input: unknown): ValidationResult<GoogleSyncState> {
  if (!isRecord(input)) return fail('Ожидается JSON-объект состояния синхронизации.')

  if (
    typeof input.version !== 'number' ||
    !Number.isInteger(input.version) ||
    input.version < 1
  ) {
    return fail('В состоянии синхронизации отсутствует корректный номер версии.')
  }
  if (input.version > GOOGLE_SYNC_SCHEMA_VERSION) {
    return fail(
      `Состояние синхронизации создано более новой версией приложения (схема ${input.version}, поддерживается ${GOOGLE_SYNC_SCHEMA_VERSION}).`,
    )
  }
  if (input.version !== GOOGLE_SYNC_SCHEMA_VERSION) {
    return fail(`Нет миграции для версии состояния синхронизации ${input.version}.`)
  }

  if (typeof input.clientId !== 'string') {
    return fail('Поле clientId должно быть строкой.')
  }
  if (typeof input.calendarId !== 'string') {
    return fail('Поле calendarId должно быть строкой.')
  }
  if (typeof input.calendarName !== 'string') {
    return fail('Поле calendarName должно быть строкой.')
  }

  if (!Array.isArray(input.workDates)) {
    return fail('Поле workDates должно быть массивом дат.')
  }
  const uniqueDays = new Set<number>()
  for (const rawDate of input.workDates) {
    if (typeof rawDate !== 'string') {
      return fail('Все рабочие даты должны быть строками YYYY-MM-DD.')
    }
    const day = dayNumberFromIso(rawDate)
    if (day === null) {
      return fail(`Рабочая дата «${rawDate}» должна быть реальной датой YYYY-MM-DD.`)
    }
    uniqueDays.add(day)
  }
  const workDates = Array.from(uniqueDays)
    .sort((a, b) => a - b)
    .map(isoFromDayNumber)

  const nullableDate = (value: unknown, label: string): ValidationResult<string | null> => {
    if (value === null) return ok(null)
    if (typeof value !== 'string' || dayNumberFromIso(value) === null) {
      return fail(`${label} должна быть реальной датой YYYY-MM-DD или null.`)
    }
    return ok(value)
  }
  const rangeStart = nullableDate(input.rangeStart, 'Дата начала периода')
  if (!rangeStart.ok) return fail(rangeStart.error)
  const rangeEnd = nullableDate(input.rangeEnd, 'Дата конца периода')
  if (!rangeEnd.ok) return fail(rangeEnd.error)

  let syncedAt: string | null = null
  if (input.syncedAt !== null) {
    if (
      typeof input.syncedAt !== 'string' ||
      Number.isNaN(Date.parse(input.syncedAt))
    ) {
      return fail('Поле syncedAt должно быть датой ISO или null.')
    }
    syncedAt = input.syncedAt
  }

  return ok({
    version: GOOGLE_SYNC_SCHEMA_VERSION,
    clientId: input.clientId.trim(),
    calendarId: input.calendarId.trim(),
    calendarName: input.calendarName.trim(),
    workDates,
    syncedAt,
    rangeStart: rangeStart.value,
    rangeEnd: rangeEnd.value,
  })
}

export interface GoogleSyncLoadResult {
  state: GoogleSyncState
  error: string | null
}

/** Чтение состояния синхронизации. Повреждённые данные сохраняются в резервную копию. */
export function loadGoogleSyncState(
  storage: StorageLike | null = getDefaultStorage(),
): GoogleSyncLoadResult {
  if (!storage) return { state: emptyGoogleSyncState(), error: null }

  let raw: string | null
  try {
    raw = storage.getItem(GOOGLE_SYNC_KEY)
  } catch {
    return {
      state: emptyGoogleSyncState(),
      error: 'Не удалось прочитать настройки синхронизации с Google Календарём.',
    }
  }
  if (raw === null || raw === '') return { state: emptyGoogleSyncState(), error: null }

  const corrupt = (message: string): GoogleSyncLoadResult => {
    try {
      storage.setItem(GOOGLE_SYNC_CORRUPT_KEY, raw)
    } catch {
      // Резервную копию создать не удалось — не затираем исходные данные сами.
    }
    return { state: emptyGoogleSyncState(), error: message }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return corrupt('Настройки синхронизации повреждены: не удалось разобрать JSON.')
  }

  const result = validateGoogleSyncState(parsed)
  if (!result.ok) {
    return corrupt(`Настройки синхронизации не прошли проверку: ${result.error}`)
  }
  return { state: result.value, error: null }
}

export function saveGoogleSyncState(
  state: GoogleSyncState,
  storage: StorageLike | null = getDefaultStorage(),
): SaveResult {
  const validated = validateGoogleSyncState(state)
  if (!validated.ok) {
    return { ok: false, error: `Настройки синхронизации не сохранены: ${validated.error}` }
  }
  if (!storage) {
    return { ok: false, error: 'Локальное хранилище недоступно — настройки синхронизации не сохранены.' }
  }
  try {
    storage.setItem(GOOGLE_SYNC_KEY, JSON.stringify(validated.value))
    return { ok: true }
  } catch {
    return { ok: false, error: 'Не удалось сохранить настройки синхронизации: возможно, закончилось место.' }
  }
}
