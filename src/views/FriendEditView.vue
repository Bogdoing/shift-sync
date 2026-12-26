<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePeopleStore } from '../stores/people'
import { useToday } from '../composables/useToday'
import { showToast } from '../composables/useToast'
import {
  dayNumberFromIso,
  getMonthCells,
  isoFromDayNumber,
  monthIndexFromDay,
  monthLeadingEmptyCells,
  yearFromDay,
} from '../lib/schedule'
import {
  COLORS,
  MONTH_NAMES,
  PATTERN_TEMPLATES,
  REASON_META,
  REASON_OPTIONS,
  SHIFT_META,
  SHIFT_TYPES,
  formatDay,
  nextShiftType,
  patternSummary,
} from '../lib/labels'
import type { Override, OverrideReason, Person, ShiftType } from '../lib/types'
import AppDialog from '../components/AppDialog.vue'
import MonthGrid from '../components/MonthGrid.vue'

interface DraftState {
  id: string | null
  name: string
  color: string
  pattern: ShiftType[]
  anchor: string
  restDayIsFree: boolean
  overrides: Record<string, Override>
  isMe: boolean
}

function cloneOverrides(overrides: Record<string, Override>): Record<string, Override> {
  const copy: Record<string, Override> = {}
  for (const [date, value] of Object.entries(overrides)) {
    copy[date] = value.reason ? { type: value.type, reason: value.reason } : { type: value.type }
  }
  return copy
}

const store = usePeopleStore()
const route = useRoute()
const router = useRouter()
const today = useToday()

function makeDraft(person?: Person): DraftState {
  if (person) {
    return {
      id: person.id,
      name: person.name,
      color: person.color,
      pattern: [...person.pattern],
      anchor: person.anchor,
      restDayIsFree: person.restDayIsFree,
      overrides: cloneOverrides(person.overrides),
      isMe: person.isMe === true,
    }
  }
  const defaultPattern: ShiftType[] = PATTERN_TEMPLATES[0]
    ? [...PATTERN_TEMPLATES[0].pattern]
    : ['D', 'N', 'R', 'O']
  return {
    id: null,
    name: '',
    color: COLORS[store.people.length % COLORS.length] ?? '#ffb95f',
    pattern: defaultPattern,
    anchor: isoFromDayNumber(today.value),
    restDayIsFree: false,
    overrides: {},
    isMe: store.people.length === 0,
  }
}

const draft = ref<DraftState>(makeDraft())
const notFound = ref(false)
const isEdit = computed(() => draft.value.id !== null)

const previewYear = ref(yearFromDay(today.value))
const previewMonth = ref(monthIndexFromDay(today.value))

const nameError = ref('')
const anchorError = ref('')
const formError = ref('')
const nameInput = ref<HTMLInputElement | null>(null)
const anchorInput = ref<HTMLInputElement | null>(null)

const overrideDate = ref('')
const overrideType = ref<ShiftType>('O')
const overrideReason = ref<OverrideReason | ''>('')
const overrideError = ref('')

const deleteOpen = ref(false)

function routeId(): string | null {
  const raw = route.params.id
  if (typeof raw === 'string' && raw.length > 0) return raw
  if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].length > 0) return raw[0]
  return null
}

function init(): void {
  const id = routeId()
  const found = id ? store.people.find((person) => person.id === id) : undefined
  if (id && !found) {
    notFound.value = true
    return
  }
  notFound.value = false
  draft.value = makeDraft(found)
  previewYear.value = yearFromDay(today.value)
  previewMonth.value = monthIndexFromDay(today.value)
  nameError.value = ''
  anchorError.value = ''
  formError.value = ''
  overrideError.value = ''
  overrideDate.value = ''
  overrideType.value = 'O'
  overrideReason.value = ''
  deleteOpen.value = false
}

watch(() => route.params.id, init, { immediate: true })

const previewPerson = computed<Person>(() => {
  const anchorValid = dayNumberFromIso(draft.value.anchor) !== null
  return {
    id: draft.value.id ?? 'preview',
    name: draft.value.name.trim() || 'Друг',
    color: draft.value.color,
    pattern: draft.value.pattern.length > 0 ? [...draft.value.pattern] : ['O'],
    anchor: anchorValid ? draft.value.anchor : isoFromDayNumber(today.value),
    restDayIsFree: draft.value.restDayIsFree,
    overrides: {},
  }
})

const previewCells = computed(() =>
  getMonthCells(previewYear.value, previewMonth.value, [previewPerson.value]),
)
const previewLeading = computed(() =>
  monthLeadingEmptyCells(previewYear.value, previewMonth.value),
)
const anchorDay = computed(() => dayNumberFromIso(draft.value.anchor))

function shiftPreviewMonth(delta: number): void {
  let nextMonth = previewMonth.value + delta
  let nextYear = previewYear.value
  if (nextMonth < 0) {
    nextMonth = 11
    nextYear -= 1
  } else if (nextMonth > 11) {
    nextMonth = 0
    nextYear += 1
  }
  previewMonth.value = nextMonth
  previewYear.value = nextYear
}

function setAnchorFromPreview(day: number): void {
  draft.value.anchor = isoFromDayNumber(day)
  anchorError.value = ''
}

function applyTemplate(index: number): void {
  const template = PATTERN_TEMPLATES[index]
  if (!template) return
  draft.value.pattern = [...template.pattern]
}

function cyclePatternDay(index: number): void {
  const current = draft.value.pattern[index]
  if (current === undefined) return
  draft.value.pattern[index] = nextShiftType(current)
}

function addPatternDay(): void {
  draft.value.pattern.push('O')
}

function removePatternDay(): void {
  if (draft.value.pattern.length > 1) draft.value.pattern.pop()
}

function selectColor(color: string): void {
  draft.value.color = color
}

const sortedOverrides = computed(() =>
  Object.entries(draft.value.overrides)
    .map(([date, override]) => {
      const day = dayNumberFromIso(date)
      return {
        date,
        override,
        dayNumber: day ?? 0,
        dayLabel:
          day === null
            ? date
            : formatDay(day, { weekday: 'short', day: 'numeric', month: 'short' }),
      }
    })
    .sort((a, b) => a.dayNumber - b.dayNumber),
)

const overrideReasonHint = computed(() =>
  overrideReason.value === '' ? '' : REASON_META[overrideReason.value].hint,
)

function overrideDescription(override: Override): string {
  const shift = SHIFT_META[override.type].name
  if (!override.reason) return shift
  return `${shift} · ${REASON_META[override.reason].name}`
}

function addOverride(): void {
  const day = dayNumberFromIso(overrideDate.value)
  if (day === null) {
    overrideError.value = 'Выберите дату исключения.'
    return
  }
  overrideError.value = ''
  const date = isoFromDayNumber(day)
  const override: Override = { type: overrideType.value }
  if (overrideReason.value !== '') override.reason = overrideReason.value
  draft.value.overrides = { ...draft.value.overrides, [date]: override }
  overrideDate.value = ''
  overrideReason.value = ''
}

function removeOverride(date: string): void {
  const next = { ...draft.value.overrides }
  delete next[date]
  draft.value.overrides = next
}

async function focusField(element: HTMLElement | null): Promise<void> {
  await nextTick()
  if (!element) return
  element.scrollIntoView({ block: 'center', behavior: 'smooth' })
  element.focus({ preventScroll: true })
}

async function save(): Promise<void> {
  formError.value = ''
  nameError.value = draft.value.name.trim() === '' ? 'Введите имя или псевдоним.' : ''
  anchorError.value =
    dayNumberFromIso(draft.value.anchor) === null
      ? 'Укажите реальную дату начала цикла (День 1).'
      : ''
  if (draft.value.pattern.length === 0) {
    formError.value = 'В цикле должен быть хотя бы один день.'
  }
  if (nameError.value) {
    await focusField(nameInput.value)
    return
  }
  if (anchorError.value) {
    await focusField(anchorInput.value)
    return
  }
  if (formError.value) {
    showToast(formError.value, 3000)
    return
  }

  const result = store.savePerson(
    {
      name: draft.value.name,
      color: draft.value.color,
      pattern: [...draft.value.pattern],
      anchor: draft.value.anchor,
      restDayIsFree: draft.value.restDayIsFree,
      overrides: cloneOverrides(draft.value.overrides),
      isMe: draft.value.isMe,
    },
    draft.value.id ?? undefined,
  )
  if (!result.ok) {
    formError.value = result.error
    showToast(result.error, 3200)
    return
  }
  showToast('График сохранён')
  await router.push('/friends')
}

function confirmDelete(): void {
  const id = draft.value.id
  deleteOpen.value = false
  if (!id) return
  const result = store.removePerson(id)
  if (!result.ok) {
    showToast(result.error, 3200)
    return
  }
  showToast('График удалён')
  router.push('/friends')
}
</script>

<template>
  <section>
    <div v-if="notFound" class="card empty">
      <div class="empty-icon" aria-hidden="true">?</div>
      <h2>График не найден</h2>
      <p>Возможно, он уже удалён или ссылка устарела.</p>
      <RouterLink class="btn" to="/friends">К списку друзей</RouterLink>
    </div>

    <template v-else>
      <h1>{{ isEdit ? 'Изменить график' : 'Добавить график' }}</h1>
      <p class="sub">Настройте ритм смен и дату старта для точного расчёта пересечений.</p>

      <div v-if="formError" class="form-error-box" role="alert" style="margin: 0 0 12px">
        {{ formError }}
      </div>

      <div class="card">
        <h2>Профиль друга</h2>
        <div class="field" style="margin-top: 12px">
          <label class="lb" for="friend-name">Имя или псевдоним</label>
          <input
            id="friend-name"
            ref="nameInput"
            v-model="draft.name"
            type="text"
            placeholder="Например, Максим"
            autocomplete="off"
            :aria-invalid="nameError ? 'true' : undefined"
          />
          <div v-if="nameError" class="field-error" role="alert">{{ nameError }}</div>
        </div>
        <div style="margin-top: 12px">
          <div class="lb">Цветовой маркер</div>
          <div class="sw" role="group" aria-label="Цветовой маркер">
            <button
              v-for="color in COLORS"
              :key="color"
              type="button"
              :class="{ on: draft.color === color }"
              :style="{ background: color }"
              :aria-label="`Выбрать цвет ${color}`"
              :aria-pressed="draft.color === color"
              @click="selectColor(color)"
            ></button>
          </div>
        </div>
        <div class="divider"></div>
        <div class="tog-row">
          <div>
            <div style="font-weight: 600">Это мой график</div>
            <div class="hint">
              Используется в подсказках календаря. Отмеченным может быть только один человек.
            </div>
          </div>
          <button
            type="button"
            class="tog"
            :class="{ on: draft.isMe }"
            role="switch"
            :aria-checked="draft.isMe"
            aria-label="Это мой график"
            @click="draft.isMe = !draft.isMe"
          ></button>
        </div>
      </div>

      <div class="card">
        <div class="row">
          <h2>Шаблоны ритма</h2>
          <span class="pill pill-accent">Быстро</span>
        </div>
        <div class="tpl">
          <button
            v-for="(template, index) in PATTERN_TEMPLATES"
            :key="template.title"
            type="button"
            @click="applyTemplate(index)"
          >
            {{ template.title }}
            <small>{{ template.description }}</small>
          </button>
        </div>
      </div>

      <div class="card">
        <div class="row">
          <h2>Конструктор цикла</h2>
          <div style="display: flex; gap: 6px; align-items: center">
            <button
              type="button"
              class="ib"
              aria-label="Убрать день из цикла"
              :disabled="draft.pattern.length <= 1"
              @click="removePatternDay"
            >
              −
            </button>
            <span class="muted" style="min-width: 48px; text-align: center">
              {{ draft.pattern.length }} дн.
            </span>
            <button
              type="button"
              class="ib"
              aria-label="Добавить день в цикл"
              @click="addPatternDay"
            >
              +
            </button>
          </div>
        </div>
        <p class="hint" style="margin-top: 6px">
          Нажимайте на день, чтобы менять тип смены. Сейчас: {{ patternSummary(draft.pattern) }}.
        </p>
        <div class="cyc">
          <button
            v-for="(type, index) in draft.pattern"
            :key="index"
            type="button"
            :aria-label="`День ${index + 1}: ${SHIFT_META[type].name}. Нажмите, чтобы изменить тип.`"
            @click="cyclePatternDay(index)"
          >
            <span class="lb" style="font-size: 10px">День {{ index + 1 }}</span>
            <i
              :style="{
                color: SHIFT_META[type].color,
                background: SHIFT_META[type].color + '22',
              }"
            >
              {{ SHIFT_META[type].icon }}
            </i>
            <b :style="{ color: SHIFT_META[type].color }">{{ SHIFT_META[type].name }}</b>
          </button>
        </div>
      </div>

      <div class="card">
        <h2>Отсыпной день</h2>
        <p class="hint" style="margin: 6px 0 10px">
          Считать день после ночной смены свободным для встреч?
        </p>
        <div class="seg" role="group" aria-label="Отсыпной день">
          <button
            type="button"
            :class="{ on: !draft.restDayIsFree }"
            :aria-pressed="!draft.restDayIsFree"
            @click="draft.restDayIsFree = false"
          >
            Занят
          </button>
          <button
            type="button"
            :class="{ on: draft.restDayIsFree }"
            :aria-pressed="draft.restDayIsFree"
            @click="draft.restDayIsFree = true"
          >
            Свободен
          </button>
        </div>
      </div>

      <div class="card">
        <h2>Исключения на даты</h2>
        <p class="hint" style="margin: 6px 0 0">
          Отпуск, больничный или разовая замена смены. Исключение важнее цикла.
        </p>

        <div v-if="sortedOverrides.length > 0" class="ov-list">
          <div v-for="item in sortedOverrides" :key="item.date" class="ov-row">
            <span class="ov-date">{{ item.dayLabel }}</span>
            <span class="ov-desc">{{ overrideDescription(item.override) }}</span>
            <button
              type="button"
              class="ov-del"
              :aria-label="`Удалить исключение на ${item.dayLabel}`"
              @click="removeOverride(item.date)"
            >
              ✕
            </button>
          </div>
        </div>

        <div class="ov-form">
          <div class="field">
            <label class="lb" for="override-date">Дата</label>
            <input
              id="override-date"
              v-model="overrideDate"
              type="date"
              :aria-invalid="overrideError ? 'true' : undefined"
            />
          </div>
          <div>
            <div class="lb" style="margin-bottom: 6px">Смена в этот день</div>
            <div class="type-picker" role="group" aria-label="Тип смены для исключения">
              <button
                v-for="type in SHIFT_TYPES"
                :key="type"
                type="button"
                class="type-pick"
                :class="{ on: overrideType === type }"
                :aria-pressed="overrideType === type"
                @click="overrideType = type"
              >
                <span class="type-ic" :style="{ color: SHIFT_META[type].color }">
                  {{ SHIFT_META[type].icon }}
                </span>
                {{ SHIFT_META[type].name }}
              </button>
            </div>
          </div>
          <div class="field">
            <label class="lb" for="override-reason">Причина</label>
            <select id="override-reason" v-model="overrideReason">
              <option v-for="option in REASON_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
            <div v-if="overrideReasonHint" class="hint">{{ overrideReasonHint }}</div>
          </div>
          <div v-if="overrideError" class="field-error" role="alert">{{ overrideError }}</div>
          <button type="button" class="ghost wide" @click="addOverride">
            + Добавить исключение
          </button>
        </div>
      </div>

      <div class="card">
        <h2>Начало цикла</h2>
        <p class="hint" style="margin: 6px 0 10px">
          Укажите дату любого «Дня 1» цикла. Нажмите дату в календаре ниже или выберите здесь.
        </p>
        <input
          id="friend-anchor"
          ref="anchorInput"
          v-model="draft.anchor"
          type="date"
          aria-label="Дата начала цикла (День 1)"
          :aria-invalid="anchorError ? 'true' : undefined"
        />
        <div v-if="anchorError" class="field-error" role="alert" style="margin-top: 6px">
          {{ anchorError }}
        </div>
      </div>

      <div class="card">
        <div class="row">
          <h2>Превью — {{ MONTH_NAMES[previewMonth] }} {{ previewYear }}</h2>
          <div class="month-nav">
            <button
              type="button"
              class="ib"
              aria-label="Предыдущий месяц превью"
              @click="shiftPreviewMonth(-1)"
            >
              ‹
            </button>
            <button
              type="button"
              class="ib"
              aria-label="Следующий месяц превью"
              @click="shiftPreviewMonth(1)"
            >
              ›
            </button>
          </div>
        </div>
        <div style="margin-top: 12px">
          <MonthGrid
            :cells="previewCells"
            :leading-empty="previewLeading"
            :today="today"
            :selected-day="anchorDay"
            @select="setAnchorFromPreview"
          />
        </div>
        <p class="hint" style="margin-top: 10px">
          Клик по дате в превью сделает её началом цикла (День 1). Показан только цикл, без
          исключений.
        </p>
      </div>

      <button type="button" class="btn" @click="save">Сохранить и рассчитать график</button>

      <div v-if="isEdit" style="margin-top: 8px">
        <button type="button" class="ghost danger wide" @click="deleteOpen = true">
          Удалить график
        </button>
      </div>

      <p class="hint" style="margin-top: 12px; text-align: center">
        <RouterLink to="/friends" style="color: var(--pri)">← Вернуться к друзьям</RouterLink>
      </p>

      <AppDialog
        :open="deleteOpen"
        title="Удалить график?"
        :message="`Удалить график «${draft.name.trim() || 'Без имени'}»? Это действие нельзя отменить.`"
        confirm-label="Удалить"
        danger
        @confirm="confirmDelete"
        @cancel="deleteOpen = false"
      />
    </template>
  </section>
</template>
