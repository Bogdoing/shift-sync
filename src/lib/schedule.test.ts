import { describe, expect, it } from 'vitest'
import type { Person, ShiftType } from './types'
import {
  countCommonFreeDays,
  dayNumberFromDate,
  dayNumberFromIso,
  daysInMonth,
  everyoneFree,
  findNextCommonFreeDay,
  findNextWorkDay,
  getCyclePosition,
  getDayStatus,
  getMonthCells,
  getPatternShift,
  getShift,
  isFree,
  isFreeShift,
  isWeekendDay,
  isoFromDayNumber,
  monthDayNumbers,
  monthLeadingEmptyCells,
  summarizeDay,
  todayDayNumber,
  upcomingDays,
  weekdayIndex,
} from './schedule'

function day(iso: string): number {
  const value = dayNumberFromIso(iso)
  if (value === null) throw new Error(`Некорректная дата в тесте: ${iso}`)
  return value
}

function person(overrides: Partial<Person> = {}): Person {
  return {
    id: 'p1',
    name: 'Тест',
    color: '#ffb95f',
    pattern: ['D', 'N', 'R', 'O'],
    anchor: '2024-01-10',
    restDayIsFree: false,
    overrides: {},
    ...overrides,
  }
}

describe('даты как целые номера дней', () => {
  it('переводит ISO в номер дня и обратно', () => {
    expect(isoFromDayNumber(day('2024-02-29'))).toBe('2024-02-29')
    expect(isoFromDayNumber(day('2025-12-31'))).toBe('2025-12-31')
    expect(day('2024-01-01') - day('2023-12-31')).toBe(1)
  })

  it('отклоняет несуществующие и нестрогие даты', () => {
    expect(dayNumberFromIso('2023-02-29')).toBeNull()
    expect(dayNumberFromIso('2024-02-30')).toBeNull()
    expect(dayNumberFromIso('2024-13-01')).toBeNull()
    expect(dayNumberFromIso('2024-1-1')).toBeNull()
    expect(dayNumberFromIso('')).toBeNull()
    expect(dayNumberFromIso('2024-02-29T00:00:00Z')).toBeNull()
  })

  it('не зависит от времени и часового пояса', () => {
    expect(dayNumberFromDate(new Date(2024, 1, 29, 0, 1))).toBe(day('2024-02-29'))
    expect(dayNumberFromDate(new Date(2024, 1, 29, 23, 59))).toBe(day('2024-02-29'))
    expect(todayDayNumber(new Date(2024, 0, 1, 12))).toBe(day('2024-01-01'))
  })

  it('определяет день недели с понедельника', () => {
    expect(weekdayIndex(day('2024-01-01'))).toBe(0) // понедельник
    expect(weekdayIndex(day('2024-01-07'))).toBe(6) // воскресенье
    expect(isWeekendDay(day('2024-01-06'))).toBe(true)
    expect(isWeekendDay(day('2024-01-05'))).toBe(false)
  })
})

describe('расчёт смен по циклу', () => {
  it('работает для дат до anchor', () => {
    const p = person({ anchor: '2025-01-01', pattern: ['D', 'N', 'R', 'O'] })
    expect(getShift(p, day('2025-01-01'))).toBe('D')
    expect(getShift(p, day('2024-12-31'))).toBe('O')
    expect(getShift(p, day('2024-12-30'))).toBe('R')
    expect(getShift(p, day('2024-12-29'))).toBe('N')
    expect(getShift(p, day('2024-12-28'))).toBe('D')
    expect(getShift(p, day('2024-12-27'))).toBe('O')
    expect(getShift(p, day('2023-12-31'))).toBe('N')
  })

  it('корректно переходит через месяц и високосный февраль', () => {
    const p = person({ anchor: '2024-01-30', pattern: ['D', 'D', 'N', 'N', 'O'] })
    expect(getShift(p, day('2024-01-31'))).toBe('D')
    expect(getShift(p, day('2024-02-01'))).toBe('N')
    expect(getShift(p, day('2024-02-02'))).toBe('N')
    expect(getShift(p, day('2024-02-03'))).toBe('O')
    expect(getShift(p, day('2024-02-04'))).toBe('D')
    expect(getShift(p, day('2024-02-29'))).toBe('D')
    expect(getShift(p, day('2024-03-01'))).toBe('D')
    expect(getShift(p, day('2024-03-02'))).toBe('N')

    const leap = person({ anchor: '2024-02-28', pattern: ['D', 'N', 'R', 'O'] })
    expect(getShift(leap, day('2024-02-29'))).toBe('N')
    expect(getShift(leap, day('2024-03-01'))).toBe('R')
  })

  it('корректно переходит через год', () => {
    const p = person({ anchor: '2024-12-30', pattern: ['D', 'R', 'O'] })
    expect(getShift(p, day('2024-12-30'))).toBe('D')
    expect(getShift(p, day('2024-12-31'))).toBe('R')
    expect(getShift(p, day('2025-01-01'))).toBe('O')
    expect(getShift(p, day('2025-01-02'))).toBe('D')
    expect(getShift(p, day('2025-12-31'))).toBe('D')
  })

  it('работает с циклом из одного дня', () => {
    const p = person({ pattern: ['N'], anchor: '2024-03-01' })
    expect(getShift(p, day('2024-03-01'))).toBe('N')
    expect(getShift(p, day('2020-01-01'))).toBe('N')
  })

  it('возвращает позицию в цикле, в том числе до anchor', () => {
    const p = person({ anchor: '2024-01-10', pattern: ['D', 'N', 'R', 'O'] })
    expect(getCyclePosition(p, day('2024-01-10'))).toEqual({ index: 1, length: 4 })
    expect(getCyclePosition(p, day('2024-01-13'))).toEqual({ index: 4, length: 4 })
    expect(getCyclePosition(p, day('2024-01-14'))).toEqual({ index: 1, length: 4 })
    expect(getCyclePosition(p, day('2024-01-09'))).toEqual({ index: 4, length: 4 })
  })

  it('getPatternShift игнорирует исключения', () => {
    const p = person({ overrides: { '2024-01-10': { type: 'O' } } })
    expect(getShift(p, day('2024-01-10'))).toBe('O')
    expect(getPatternShift(p, day('2024-01-10'))).toBe('D')
  })
})

describe('исключения и свободные дни', () => {
  it('выходной (O) свободен всегда', () => {
    const p = person({
      anchor: '2024-01-10',
      pattern: ['O'],
      restDayIsFree: false,
      overrides: { '2024-01-11': { type: 'O' } },
    })
    expect(isFree(p, day('2024-01-10'))).toBe(true)
    expect(isFree(p, day('2024-01-11'))).toBe(true)
  })

  it('рабочие D и N не свободны', () => {
    const p = person({ anchor: '2024-01-10', pattern: ['D', 'N'], restDayIsFree: true })
    expect(isFree(p, day('2024-01-10'))).toBe(false)
    expect(isFree(p, day('2024-01-11'))).toBe(false)
  })

  it('отсыпной R зависит от restDayIsFree', () => {
    const busy = person({ anchor: '2024-01-10', pattern: ['R'], restDayIsFree: false })
    const free = person({ anchor: '2024-01-10', pattern: ['R'], restDayIsFree: true })
    expect(isFree(busy, day('2024-01-10'))).toBe(false)
    expect(isFree(free, day('2024-01-10'))).toBe(true)
    expect(isFreeShift('R', { restDayIsFree: false })).toBe(false)
    expect(isFreeShift('R', { restDayIsFree: true })).toBe(true)
    expect(isFreeShift('O', { restDayIsFree: false })).toBe(true)
    expect(isFreeShift('D', { restDayIsFree: true })).toBe(false)
  })

  it('исключение перекрывает цикл', () => {
    const p = person({
      anchor: '2024-01-10',
      pattern: ['D', 'N', 'R', 'O'],
      overrides: {
        '2024-01-10': { type: 'O' }, // рабочий день стал выходным
        '2024-01-13': { type: 'D' }, // выходной стал рабочим
      },
    })
    expect(getShift(p, day('2024-01-10'))).toBe('O')
    expect(isFree(p, day('2024-01-10'))).toBe(true)
    expect(getShift(p, day('2024-01-13'))).toBe('D')
    expect(isFree(p, day('2024-01-13'))).toBe(false)
    expect(getDayStatus(p, day('2024-01-10'))).toEqual({
      type: 'O',
      isOverride: true,
      isFree: true,
    })
  })

  it('отпуск и обмен сменами учитываются по типу смены', () => {
    const p = person({
      pattern: ['D', 'N', 'R', 'O'],
      restDayIsFree: true,
      overrides: {
        '2024-01-10': { type: 'O', reason: 'vacation' },
        '2024-01-11': { type: 'R', reason: 'swap' },
        '2024-01-12': { type: 'N', reason: 'swap' },
      },
    })
    expect(getDayStatus(p, day('2024-01-10'))).toEqual({
      type: 'O',
      isOverride: true,
      reason: 'vacation',
      isFree: true,
    })
    expect(isFree(p, day('2024-01-11'))).toBe(true)
    expect(isFree(p, day('2024-01-12'))).toBe(false)
  })

  it('больничный не считается свободным даже при типе O или R', () => {
    const p = person({
      pattern: ['O'],
      restDayIsFree: true,
      overrides: {
        '2024-01-10': { type: 'O', reason: 'sick' },
        '2024-01-11': { type: 'R', reason: 'sick' },
      },
    })
    expect(getShift(p, day('2024-01-10'))).toBe('O')
    expect(isFree(p, day('2024-01-10'))).toBe(false)
    expect(isFree(p, day('2024-01-11'))).toBe(false)
    expect(getDayStatus(p, day('2024-01-10'))).toMatchObject({
      isOverride: true,
      reason: 'sick',
      isFree: false,
    })
    expect(isFree(p, day('2024-01-12'))).toBe(true)
  })

  it('исключение учитывается и до anchor', () => {
    const p = person({
      anchor: '2024-01-10',
      pattern: ['D', 'N', 'R', 'O'],
      overrides: { '2023-12-31': { type: 'O' } },
    })
    expect(isFree(p, day('2023-12-31'))).toBe(true)
    expect(isFree(p, day('2024-01-01'))).toBe(true)
    expect(isFree(p, day('2024-01-02'))).toBe(false)
  })
})

describe('сводки, совпадения и календарь', () => {
  it('summarizeDay считает свободных и процент', () => {
    const a = person({ id: 'a', pattern: ['O'], anchor: '2024-01-01' })
    const b = person({ id: 'b', pattern: ['D', 'O'], anchor: '2024-01-01' })
    const c = person({ id: 'c', pattern: ['N'], anchor: '2024-01-01' })
    const summary = summarizeDay([a, b, c], day('2024-01-01'))
    expect(summary.total).toBe(3)
    expect(summary.free).toBe(1)
    expect(summary.percent).toBe(33)
    expect(summary.entries.map((e) => e.status.type)).toEqual(['O', 'D', 'N'])
  })

  it('совпадением считается день, когда свободны все выбранные (минимум двое)', () => {
    const a = person({ id: 'a', pattern: ['O', 'D'], anchor: '2024-01-01' })
    const b = person({ id: 'b', pattern: ['O', 'O'], anchor: '2024-01-01' })
    expect(everyoneFree([a, b], day('2024-01-01'))).toBe(true)
    expect(everyoneFree([a, b], day('2024-01-02'))).toBe(false)
    expect(everyoneFree([a], day('2024-01-01'))).toBe(false)
    expect(everyoneFree([], day('2024-01-01'))).toBe(false)

    expect(findNextCommonFreeDay([a, b], day('2024-01-01'))).toBe(day('2024-01-01'))
    expect(findNextCommonFreeDay([a, b], day('2024-01-02'))).toBe(day('2024-01-03'))
    expect(findNextCommonFreeDay([a, b], day('2024-01-01'), 0)).toBeNull()
    expect(findNextCommonFreeDay([a], day('2024-01-01'))).toBeNull()
  })

  it('countCommonFreeDays учитывает горизонт и выходные', () => {
    // 2024-01-01 — понедельник; оба свободны по чётным дням от начала
    const a = person({ id: 'a', pattern: ['O', 'D'], anchor: '2024-01-01' })
    const b = person({ id: 'b', pattern: ['O', 'D'], anchor: '2024-01-01' })
    expect(countCommonFreeDays([a, b], day('2024-01-01'), 7)).toBe(4)
    // Свободны 1, 3, 5, 7 января; из них выходной только 7 января (вс)
    expect(countCommonFreeDays([a, b], day('2024-01-01'), 7, { weekendsOnly: true })).toBe(1)
    expect(countCommonFreeDays([a], day('2024-01-01'), 7)).toBe(0)
    expect(findNextCommonFreeDay([a, b], day('2024-01-02'), 30, { weekendsOnly: true })).toBe(
      day('2024-01-07'),
    )
    expect(countCommonFreeDays([a, b], day('2024-01-01'), 0)).toBe(0)
  })

  it('строит сетку месяца', () => {
    expect(daysInMonth(2024, 1)).toBe(29)
    expect(monthDayNumbers(2024, 0)).toHaveLength(31)
    expect(monthLeadingEmptyCells(2024, 0)).toBe(0) // 1 января 2024 — понедельник
    expect(monthLeadingEmptyCells(2024, 1)).toBe(3) // 1 февраля 2024 — четверг
    expect(monthLeadingEmptyCells(2024, 8)).toBe(6) // 1 сентября 2024 — воскресенье

    const a = person({ id: 'a', pattern: ['O'], anchor: '2024-01-01' })
    const b = person({ id: 'b', pattern: ['O'], anchor: '2024-01-01' })
    const cells = getMonthCells(2024, 0, [a, b])
    expect(cells).toHaveLength(31)
    expect(cells[0]).toMatchObject({
      day: day('2024-01-01'),
      dayOfMonth: 1,
      weekday: 0,
      isWeekend: false,
      allFree: true,
    })
    expect(cells[5]).toMatchObject({ dayOfMonth: 6, weekday: 5, isWeekend: true })
    expect(getMonthCells(2024, 0, [a])[0]?.allFree).toBe(false)
  })

  it('ищет следующую рабочую смену с учётом исключений', () => {
    const p = person({
      anchor: '2024-01-01',
      pattern: ['O', 'D', 'O', 'N'],
      overrides: { '2024-01-02': { type: 'O' } },
    })
    expect(findNextWorkDay(p, day('2024-01-01'))).toBe(day('2024-01-04'))
    expect(findNextWorkDay(p, day('2024-01-01'), 1)).toBeNull()
    const alwaysOff = person({ pattern: ['O'], anchor: '2024-01-01' })
    expect(findNextWorkDay(alwaysOff, day('2024-01-01'), 30)).toBeNull()
  })

  it('upcomingDays возвращает последовательные дни', () => {
    const start = day('2024-12-30')
    expect(upcomingDays(start, 3)).toEqual([start, start + 1, start + 2])
    expect(upcomingDays(start, 0)).toEqual([])
  })

  it('isFreeShift не мутирует данные и обрабатывает все типы', () => {
    const types: ShiftType[] = ['D', 'N', 'R', 'O']
    expect(types.map((t) => isFreeShift(t, { restDayIsFree: true }))).toEqual([
      false,
      false,
      true,
      true,
    ])
    expect(isFreeShift('O', { restDayIsFree: true }, 'sick')).toBe(false)
  })
})
