import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { AppData, Override, Person, PersonDraft } from '../lib/types'
import { SCHEMA_VERSION, loadData, saveData } from '../lib/storage'
import { createId } from '../lib/id'

export interface LoadIssue {
  error: string
  backupKey: string | null
}

export type SavePersonResult =
  | { ok: true; person: Person }
  | { ok: false; error: string }

export type ActionResult = { ok: true } | { ok: false; error: string }

function cloneOverrides(overrides: Record<string, Override>): Record<string, Override> {
  const copy: Record<string, Override> = {}
  for (const [date, value] of Object.entries(overrides)) {
    copy[date] = value.reason ? { type: value.type, reason: value.reason } : { type: value.type }
  }
  return copy
}

function stripMe(person: Person): Person {
  const copy: Person = {
    id: person.id,
    name: person.name,
    color: person.color,
    pattern: person.pattern,
    anchor: person.anchor,
    restDayIsFree: person.restDayIsFree,
    overrides: person.overrides,
  }
  return copy
}

export const usePeopleStore = defineStore('people', () => {
  const initial = loadData()
  const people = ref<Person[]>(initial.status === 'ok' ? initial.data.people : [])
  const loadIssue = ref<LoadIssue | null>(
    initial.status === 'corrupt'
      ? { error: initial.error, backupKey: initial.backupKey }
      : null,
  )

  const me = computed<Person | null>(
    () => people.value.find((person) => person.isMe) ?? people.value[0] ?? null,
  )

  function commit(next: Person[]): ActionResult {
    const data: AppData = { version: SCHEMA_VERSION, people: next }
    const saved = saveData(data)
    if (!saved.ok) return { ok: false, error: saved.error }
    people.value = next
    return { ok: true }
  }

  function savePerson(input: PersonDraft, id?: string): SavePersonResult {
    if (id !== undefined && !people.value.some((person) => person.id === id)) {
      return { ok: false, error: 'График не найден — возможно, он уже удалён.' }
    }

    const person: Person = {
      id: id ?? createId('p'),
      name: input.name.trim(),
      color: input.color,
      pattern: [...input.pattern],
      anchor: input.anchor,
      restDayIsFree: input.restDayIsFree,
      overrides: cloneOverrides(input.overrides),
    }
    if (input.isMe) person.isMe = true

    let next: Person[]
    if (id !== undefined) {
      next = people.value.map((item) => (item.id === id ? person : item))
    } else {
      next = [...people.value, person]
    }
    if (person.isMe) {
      next = next.map((item) => (item.id === person.id ? item : stripMe(item)))
    }

    const result = commit(next)
    if (!result.ok) return result
    const savedPerson = people.value.find((item) => item.id === person.id) ?? person
    return { ok: true, person: savedPerson }
  }

  function removePerson(id: string): ActionResult {
    if (!people.value.some((person) => person.id === id)) {
      return { ok: false, error: 'График не найден — возможно, он уже удалён.' }
    }
    return commit(people.value.filter((person) => person.id !== id))
  }

  /** Полная замена данных (импорт). Вызывается только после успешной проверки файла. */
  function replaceAll(next: Person[]): ActionResult {
    const result = commit(next.map((person) => ({ ...person })))
    if (result.ok) loadIssue.value = null
    return result
  }

  function dismissLoadIssue(): void {
    loadIssue.value = null
  }

  return {
    people,
    loadIssue,
    me,
    savePerson,
    removePerson,
    replaceAll,
    dismissLoadIssue,
  }
})
