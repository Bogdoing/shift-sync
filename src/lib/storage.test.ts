import { describe, expect, it } from 'vitest'
import type { Person } from './types'
import {
  CORRUPT_KEY,
  DATA_KEY,
  SCHEMA_VERSION,
  THEME_KEY,
  exportData,
  loadData,
  loadTheme,
  parseImport,
  saveData,
  saveTheme,
  validateData,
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

function makePerson(overrides: Partial<Person> = {}): Person {
  return {
    id: 'p_1',
    name: 'Максим',
    color: '#ffb95f',
    pattern: ['D', 'N', 'R', 'O'],
    anchor: '2024-01-10',
    restDayIsFree: true,
    overrides: {
      '2024-02-14': { type: 'O', reason: 'vacation' },
      '2024-02-15': { type: 'O', reason: 'sick' },
      '2024-02-16': { type: 'R', reason: 'swap' },
    },
    ...overrides,
  }
}

describe('хранилище данных', () => {
  it('сохраняет и читает данные', () => {
    const storage = new MemoryStorage()
    const people = [makePerson(), makePerson({ id: 'p_2', name: 'Лена', isMe: true })]
    expect(saveData({ version: SCHEMA_VERSION, people }, storage)).toEqual({ ok: true })
    const loaded = loadData(storage)
    expect(loaded.status).toBe('ok')
    if (loaded.status === 'ok') {
      expect(loaded.data.version).toBe(SCHEMA_VERSION)
      expect(loaded.data.people).toEqual(people)
    }
  })

  it('при пустом хранилище возвращает пустой список', () => {
    const loaded = loadData(new MemoryStorage())
    expect(loaded).toEqual({
      status: 'empty',
      data: { version: SCHEMA_VERSION, people: [] },
    })
  })

  it('повреждённый JSON не роняет приложение и сохраняет резервную копию', () => {
    const storage = new MemoryStorage()
    storage.setItem(DATA_KEY, '{broken json')
    const loaded = loadData(storage)
    expect(loaded.status).toBe('corrupt')
    if (loaded.status === 'corrupt') {
      expect(loaded.data.people).toEqual([])
      expect(loaded.error).toMatch(/JSON/)
      expect(loaded.backupKey).toBe(CORRUPT_KEY)
    }
    expect(storage.raw(DATA_KEY)).toBe('{broken json')
    expect(storage.raw(CORRUPT_KEY)).toBe('{broken json')
  })

  it('данные неверной схемы не затираются и попадают в резервную копию', () => {
    const storage = new MemoryStorage()
    const broken = JSON.stringify({ version: 1, people: [{ id: '', name: 'X' }] })
    storage.setItem(DATA_KEY, broken)
    const loaded = loadData(storage)
    expect(loaded.status).toBe('corrupt')
    expect(storage.raw(DATA_KEY)).toBe(broken)
    expect(storage.raw(CORRUPT_KEY)).toBe(broken)
  })

  it('не падает при недоступном хранилище', () => {
    const failing = new FailingStorage()
    expect(loadData(failing).status).toBe('corrupt')
    expect(saveData({ version: 1, people: [] }, failing).ok).toBe(false)
    expect(loadData(null)).toEqual({
      status: 'empty',
      data: { version: SCHEMA_VERSION, people: [] },
    })
    expect(saveData({ version: 1, people: [] }, null).ok).toBe(false)
  })

  it('не записывает невалидные данные и не портит сохранённое', () => {
    const storage = new MemoryStorage()
    saveData({ version: 1, people: [makePerson()] }, storage)
    const before = storage.raw(DATA_KEY)
    const bad = saveData(
      { version: 1, people: [makePerson({ pattern: [] })] },
      storage,
    )
    expect(bad.ok).toBe(false)
    expect(storage.raw(DATA_KEY)).toBe(before)
  })
})

describe('проверка схемы', () => {
  it('принимает валидные данные и нормализует лишние поля', () => {
    const result = validateData({
      version: 1,
      extra: 'ignored',
      people: [{ ...makePerson({ isMe: false }), unknown: 123 }],
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.people[0]).not.toHaveProperty('unknown')
      expect(result.value.people[0]).not.toHaveProperty('isMe')
    }
  })

  const invalidCases: Array<[string, unknown]> = [
    ['не объект', null],
    ['нет version', { people: [] }],
    ['version не целое', { version: 1.5, people: [] }],
    ['будущая версия', { version: SCHEMA_VERSION + 1, people: [] }],
    ['people не массив', { version: 1, people: {} }],
    ['пустой id', { version: 1, people: [makePerson({ id: '  ' })] }],
    ['пустое имя', { version: 1, people: [makePerson({ name: '' })] }],
    ['неверный цвет', { version: 1, people: [makePerson({ color: 'red; background:url(x)' })] }],
    ['пустой цикл', { version: 1, people: [makePerson({ pattern: [] })] }],
    [
      'неверный тип смены',
      { version: 1, people: [{ ...makePerson(), pattern: ['D', 'X'] }] },
    ],
    ['неверный anchor', { version: 1, people: [makePerson({ anchor: '2024-02-30' })] }],
    [
      'restDayIsFree не boolean',
      { version: 1, people: [{ ...makePerson(), restDayIsFree: 'yes' }] },
    ],
    ['overrides не объект', { version: 1, people: [{ ...makePerson(), overrides: [] }] }],
    [
      'неверный ключ исключения',
      { version: 1, people: [makePerson({ overrides: { '2024-1-1': { type: 'O' } } })] },
    ],
    [
      'неверный тип исключения',
      { version: 1, people: [makePerson({ overrides: { '2024-01-01': { type: 'X' as never } } })] },
    ],
    [
      'неверная причина',
      {
        version: 1,
        people: [makePerson({ overrides: { '2024-01-01': { type: 'O', reason: 'party' as never } } })],
      },
    ],
    [
      'неверный isMe',
      { version: 1, people: [{ ...makePerson(), isMe: 'yes' }] },
    ],
    [
      'дубликат id',
      { version: 1, people: [makePerson(), makePerson()] },
    ],
    [
      'два «я»',
      {
        version: 1,
        people: [makePerson({ id: 'a', isMe: true }), makePerson({ id: 'b', isMe: true })],
      },
    ],
  ]

  it.each(invalidCases)('отклоняет: %s', (_label, value) => {
    const result = validateData(value)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0)
  })
})

describe('экспорт и импорт', () => {
  it('экспорт и импорт взаимно обратны', () => {
    const people = [makePerson(), makePerson({ id: 'p_2', name: 'Лена', isMe: true })]
    const text = exportData(people)
    const parsed = JSON.parse(text) as { version: number }
    expect(parsed.version).toBe(SCHEMA_VERSION)
    const result = parseImport(text)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.people).toEqual(people)
  })

  it('отклоняет не-JSON и неверный файл с сообщением', () => {
    const notJson = parseImport('не json')
    expect(notJson.ok).toBe(false)
    if (!notJson.ok) expect(notJson.error).toMatch(/JSON/)

    const wrong = parseImport(JSON.stringify({ version: 1, people: 'nope' }))
    expect(wrong.ok).toBe(false)
    if (!wrong.ok) expect(wrong.error).toMatch(/people/)
  })

  it('не меняет сохранённые данные при неверном импорте', () => {
    const storage = new MemoryStorage()
    const people = [makePerson()]
    saveData({ version: SCHEMA_VERSION, people }, storage)
    const before = storage.raw(DATA_KEY)
    expect(parseImport('{oops').ok).toBe(false)
    expect(parseImport(JSON.stringify({ version: 1, people: [] })).ok).toBe(true)
    expect(storage.raw(DATA_KEY)).toBe(before)
  })
})

describe('тема', () => {
  it('сохраняет и читает тему', () => {
    const storage = new MemoryStorage()
    expect(loadTheme(storage)).toBeNull()
    expect(saveTheme('dark', storage)).toBe(true)
    expect(loadTheme(storage)).toBe('dark')
    expect(storage.raw(THEME_KEY)).toBe('dark')
    expect(saveTheme('light', storage)).toBe(true)
    expect(loadTheme(storage)).toBe('light')
  })

  it('игнорирует мусор в теме', () => {
    const storage = new MemoryStorage()
    storage.setItem(THEME_KEY, 'neon')
    expect(loadTheme(storage)).toBeNull()
    expect(loadTheme(null)).toBeNull()
    expect(saveTheme('dark', null)).toBe(false)
  })
})
