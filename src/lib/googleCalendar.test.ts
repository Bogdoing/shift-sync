import { describe, expect, it } from 'vitest'
import type { Person } from './types'
import { dayNumberFromIso, getShift, isoFromDayNumber } from './schedule'
import {
  applyWorkDates,
  isWorkEventSummary,
  syncRangeForDay,
  workDatesFromEvents,
  type GoogleCalendarEvent,
} from './googleCalendar'

function day(iso: string): number {
  const value = dayNumberFromIso(iso)
  if (value === null) throw new Error(`Некорректная дата в тесте: ${iso}`)
  return value
}

function person(overrides: Partial<Person> = {}): Person {
  return {
    id: 'p1',
    name: 'Я',
    color: '#ffb95f',
    pattern: ['D', 'N', 'R', 'O'],
    anchor: '2026-01-05',
    restDayIsFree: false,
    overrides: {},
    ...overrides,
  }
}

describe('isWorkEventSummary', () => {
  it('узнаёт названия, начинающиеся на ЕГЭ или ОГЭ', () => {
    expect(isWorkEventSummary('ЕГЭ')).toBe(true)
    expect(isWorkEventSummary('ЕГЭ по математике')).toBe(true)
    expect(isWorkEventSummary('ОГЭ русский язык')).toBe(true)
    expect(isWorkEventSummary('  ЕГЭ профиль')).toBe(true)
    expect(isWorkEventSummary('егэ')).toBe(true)
    expect(isWorkEventSummary('ЕГЭ/ОГЭ')).toBe(true)
  })

  it('не считает рабочими другие названия и пустые значения', () => {
    expect(isWorkEventSummary(undefined)).toBe(false)
    expect(isWorkEventSummary('')).toBe(false)
    expect(isWorkEventSummary('   ')).toBe(false)
    expect(isWorkEventSummary('Подготовка к ЕГЭ')).toBe(false)
    expect(isWorkEventSummary('Работа: ОГЭ')).toBe(false)
    expect(isWorkEventSummary('Совещание')).toBe(false)
  })
})

describe('workDatesFromEvents', () => {
  it('событие на весь день отмечает дату начала (конец не включается)', () => {
    const events: GoogleCalendarEvent[] = [
      {
        summary: 'ЕГЭ математика',
        start: { date: '2026-06-01' },
        end: { date: '2026-06-02' },
      },
    ]
    expect(workDatesFromEvents(events)).toEqual(['2026-06-01'])
  })

  it('многодневное событие на весь день отмечает все дни до конца (не включая конец)', () => {
    const events: GoogleCalendarEvent[] = [
      {
        summary: 'ОГЭ',
        start: { date: '2026-05-25' },
        end: { date: '2026-05-28' },
      },
    ]
    expect(workDatesFromEvents(events)).toEqual([
      '2026-05-25',
      '2026-05-26',
      '2026-05-27',
    ])
  })

  it('событие со временем в пределах дня отмечает этот день', () => {
    const events: GoogleCalendarEvent[] = [
      {
        summary: 'ЕГЭ',
        start: { dateTime: '2026-06-10T09:00:00' },
        end: { dateTime: '2026-06-10T15:00:00' },
      },
    ]
    expect(workDatesFromEvents(events)).toEqual(['2026-06-10'])
  })

  it('событие через полночь отмечает обе даты, весь день рабочий', () => {
    const events: GoogleCalendarEvent[] = [
      {
        summary: 'ЕГЭ',
        start: { dateTime: '2026-06-10T20:00:00' },
        end: { dateTime: '2026-06-11T08:00:00' },
      },
    ]
    expect(workDatesFromEvents(events)).toEqual(['2026-06-10', '2026-06-11'])
  })

  it('событие, заканчивающееся ровно в полночь, не делает следующий день рабочим', () => {
    const events: GoogleCalendarEvent[] = [
      {
        summary: 'ОГЭ',
        start: { dateTime: '2026-06-10T16:00:00' },
        end: { dateTime: '2026-06-11T00:00:00' },
      },
    ]
    expect(workDatesFromEvents(events)).toEqual(['2026-06-10'])
  })

  it('объединяет и сортирует даты, игнорирует неподходящие и отменённые события', () => {
    const events: GoogleCalendarEvent[] = [
      {
        summary: 'ОГЭ',
        start: { date: '2026-06-05' },
        end: { date: '2026-06-06' },
      },
      {
        summary: 'ЕГЭ',
        start: { date: '2026-06-01' },
        end: { date: '2026-06-02' },
      },
      {
        summary: 'ЕГЭ',
        start: { date: '2026-06-01' },
        end: { date: '2026-06-02' },
      },
      {
        summary: 'Подготовка к ЕГЭ',
        start: { date: '2026-06-03' },
        end: { date: '2026-06-04' },
      },
      {
        summary: 'ЕГЭ',
        status: 'cancelled',
        start: { date: '2026-06-04' },
        end: { date: '2026-06-05' },
      },
      {
        summary: 'ЕГЭ',
      },
    ]
    expect(workDatesFromEvents(events)).toEqual(['2026-06-01', '2026-06-05'])
  })
})

describe('applyWorkDates', () => {
  it('отмечает даты как дневные рабочие смены у человека «я»', () => {
    const me = person({ isMe: true })
    const friend = person({ id: 'p2', name: 'Друг', pattern: ['O'] })
    const result = applyWorkDates([friend, me], ['2026-06-01', '2026-06-02'])
    const effectiveMe = result.find((item) => item.id === 'p1')
    const effectiveFriend = result.find((item) => item.id === 'p2')
    expect(effectiveMe).toBeDefined()
    expect(effectiveFriend).toBeDefined()
    if (!effectiveMe || !effectiveFriend) return
    expect(getShift(effectiveMe, day('2026-06-01'))).toBe('D')
    expect(getShift(effectiveMe, day('2026-06-02'))).toBe('D')
    expect(getShift(effectiveFriend, day('2026-06-01'))).toBe('O')
    expect(effectiveFriend.overrides).toEqual({})
  })

  it('применяется к первому человеку, если «я» не отмечен', () => {
    const first = person()
    const second = person({ id: 'p2', name: 'Друг' })
    const result = applyWorkDates([first, second], ['2026-06-03'])
    expect(getShift(result[0]!, day('2026-06-03'))).toBe('D')
    expect(result[1]!.overrides).toEqual({})
  })

  it('ручные исключения важнее синхронизации и не перезаписываются', () => {
    const me = person({
      isMe: true,
      overrides: { '2026-06-01': { type: 'O', reason: 'vacation' } },
    })
    const result = applyWorkDates([me], ['2026-06-01', '2026-06-02'])
    const effective = result[0]!
    expect(getShift(effective, day('2026-06-01'))).toBe('O')
    expect(effective.overrides['2026-06-01']).toEqual({ type: 'O', reason: 'vacation' })
    expect(getShift(effective, day('2026-06-02'))).toBe('D')
  })

  it('не мутирует исходные данные и пропускает некорректные даты', () => {
    const me = person({ isMe: true })
    const result = applyWorkDates([me], ['2026-06-01', 'не дата'])
    expect(me.overrides).toEqual({})
    expect(result[0]).not.toBe(me)
    expect(Object.keys(result[0]!.overrides)).toEqual(['2026-06-01'])
  })

  it('без рабочих дат возвращает исходный список', () => {
    const people = [person({ isMe: true })]
    expect(applyWorkDates(people, [])).toBe(people)
  })
})

describe('syncRangeForDay', () => {
  it('охватывает год назад и год вперёд', () => {
    const today = day('2026-12-26')
    const range = syncRangeForDay(today)
    expect(range.startDate).toBe(isoFromDayNumber(day('2025-12-26')))
    expect(range.endDate).toBe(isoFromDayNumber(day('2027-12-26')))
    expect(range.endDay - range.startDay).toBe(730)
    expect(Date.parse(range.timeMin)).toBeLessThan(Date.parse(range.timeMax))
  })
})
