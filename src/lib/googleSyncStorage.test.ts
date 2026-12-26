import { describe, expect, it } from 'vitest'
import type { GoogleSyncState } from './types'
import {
  GOOGLE_SYNC_CORRUPT_KEY,
  GOOGLE_SYNC_KEY,
  GOOGLE_SYNC_SCHEMA_VERSION,
  emptyGoogleSyncState,
  loadGoogleSyncState,
  saveGoogleSyncState,
  type StorageLike,
} from './storage'

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>()
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
  removeItem(key: string): void {
    this.values.delete(key)
  }
  raw(key: string): string | undefined {
    return this.values.get(key)
  }
}

class FailingStorage implements StorageLike {
  getItem(): string | null {
    throw new Error('denied')
  }
  setItem(): void {
    throw new Error('quota')
  }
  removeItem(): void {
    throw new Error('denied')
  }
}

function makeState(overrides: Partial<GoogleSyncState> = {}): GoogleSyncState {
  return {
    version: GOOGLE_SYNC_SCHEMA_VERSION,
    clientId: 'client-123.apps.googleusercontent.com',
    calendarId: 'primary',
    calendarName: 'Основной календарь',
    workDates: ['2026-06-05', '2026-06-01'],
    syncedAt: '2026-12-26T10:00:00.000Z',
    rangeStart: '2025-12-26',
    rangeEnd: '2027-12-26',
    ...overrides,
  }
}

describe('хранение состояния Google Календаря', () => {
  it('без сохранённых данных возвращает пустое состояние', () => {
    expect(loadGoogleSyncState(new MemoryStorage())).toEqual({
      state: emptyGoogleSyncState(),
      error: null,
    })
  })

  it('сохраняет и читает состояние, сортирует и убирает дубли дат', () => {
    const storage = new MemoryStorage()
    const state = makeState({ workDates: ['2026-06-05', '2026-06-01', '2026-06-05'] })
    expect(saveGoogleSyncState(state, storage)).toEqual({ ok: true })
    const loaded = loadGoogleSyncState(storage)
    expect(loaded.error).toBeNull()
    expect(loaded.state.workDates).toEqual(['2026-06-01', '2026-06-05'])
    expect(loaded.state.calendarId).toBe('primary')
    expect(storage.raw(GOOGLE_SYNC_KEY)).toBeTruthy()
  })

  it('отклоняет некорректные даты и не портит сохранённые данные', () => {
    const storage = new MemoryStorage()
    expect(saveGoogleSyncState(makeState(), storage)).toEqual({ ok: true })
    const before = storage.raw(GOOGLE_SYNC_KEY)
    const result = saveGoogleSyncState(
      makeState({ workDates: ['2026-02-30'] }),
      storage,
    )
    expect(result.ok).toBe(false)
    expect(storage.raw(GOOGLE_SYNC_KEY)).toBe(before)
  })

  it('повреждённый JSON сохраняет в резервную копию и возвращает пустое состояние', () => {
    const storage = new MemoryStorage()
    storage.setItem(GOOGLE_SYNC_KEY, '{не json')
    const loaded = loadGoogleSyncState(storage)
    expect(loaded.error).toBeTruthy()
    expect(loaded.state).toEqual(emptyGoogleSyncState())
    expect(storage.raw(GOOGLE_SYNC_CORRUPT_KEY)).toBe('{не json')
    expect(storage.raw(GOOGLE_SYNC_KEY)).toBe('{не json')
  })

  it('отклоняет состояние с будущей версией схемы', () => {
    const storage = new MemoryStorage()
    storage.setItem(
      GOOGLE_SYNC_KEY,
      JSON.stringify(makeState({ version: GOOGLE_SYNC_SCHEMA_VERSION + 1 })),
    )
    const loaded = loadGoogleSyncState(storage)
    expect(loaded.error).toBeTruthy()
    expect(loaded.state).toEqual(emptyGoogleSyncState())
  })

  it('не бросает исключение при недоступном хранилище', () => {
    const failing = new FailingStorage()
    const loaded = loadGoogleSyncState(failing)
    expect(loaded.state).toEqual(emptyGoogleSyncState())
    expect(loaded.error).toBeTruthy()
    const saved = saveGoogleSyncState(makeState(), failing)
    expect(saved.ok).toBe(false)
    expect(saveGoogleSyncState(makeState(), null).ok).toBe(false)
  })
})
