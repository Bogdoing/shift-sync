<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGoogleStore } from '../stores/google'
import { useToday } from '../composables/useToday'
import { showToast } from '../composables/useToast'
import {
  countCommonFreeDays,
  daysInMonth,
  findNextWorkDay,
  getCyclePosition,
  getDayStatus,
  getMonthCells,
  monthIndexFromDay,
  monthLeadingEmptyCells,
  monthStartDayNumber,
  summarizeDay,
  yearFromDay,
} from '../lib/schedule'
import { MONTH_NAMES, capitalize, formatDay, patternSummary } from '../lib/labels'
import MonthGrid from '../components/MonthGrid.vue'
import PersonAvatar from '../components/PersonAvatar.vue'
import ShiftMark from '../components/ShiftMark.vue'
import ShiftPill from '../components/ShiftPill.vue'
import ShiftLegend from '../components/ShiftLegend.vue'

const google = useGoogleStore()
const today = useToday()
const people = computed(() => google.effectivePeople)

const year = ref(yearFromDay(today.value))
const month = ref(monthIndexFromDay(today.value))
const selectedDay = ref(today.value)
const selectedIds = ref<string[] | null>(null)
const viewMode = ref<'month' | 'ribbon'>('month')

watch(today, (newDay, oldDay) => {
  if (selectedDay.value !== oldDay) return
  selectedDay.value = newDay
  year.value = yearFromDay(newDay)
  month.value = monthIndexFromDay(newDay)
})

const selectedPeople = computed(() => {
  if (selectedIds.value === null) return people.value
  const ids = selectedIds.value
  const filtered = people.value.filter((person) => ids.includes(person.id))
  return filtered.length > 0 ? filtered : people.value
})

function isSelected(id: string): boolean {
  return selectedPeople.value.some((person) => person.id === id)
}

function togglePerson(id: string): void {
  const current = selectedPeople.value.map((person) => person.id)
  const allIds = people.value.map((person) => person.id)
  let next: string[]
  if (current.includes(id)) {
    next = current.length > 1 ? current.filter((item) => item !== id) : current
  } else {
    next = [...current, id]
  }
  const normalized = allIds.filter((item) => next.includes(item))
  selectedIds.value = normalized.length === allIds.length ? null : normalized
}

const monthCells = computed(() => getMonthCells(year.value, month.value, selectedPeople.value))
const leadingEmpty = computed(() => monthLeadingEmptyCells(year.value, month.value))
const monthMatchCount = computed(() =>
  countCommonFreeDays(
    selectedPeople.value,
    monthStartDayNumber(year.value, month.value),
    daysInMonth(year.value, month.value),
  ),
)

function shiftMonth(delta: number): void {
  let nextMonth = month.value + delta
  let nextYear = year.value
  if (nextMonth < 0) {
    nextMonth = 11
    nextYear -= 1
  } else if (nextMonth > 11) {
    nextMonth = 0
    nextYear += 1
  }
  month.value = nextMonth
  year.value = nextYear
}

function selectDay(day: number): void {
  selectedDay.value = day
}

const me = computed(
  () => people.value.find((person) => person.isMe) ?? people.value[0] ?? null,
)
const meStatus = computed(() => (me.value ? getDayStatus(me.value, today.value) : null))
const meCycle = computed(() => (me.value ? getCyclePosition(me.value, today.value) : null))
const meNextWork = computed(() =>
  me.value ? findNextWorkDay(me.value, today.value, 90) : null,
)
const nextWorkText = computed(() => {
  if (meNextWork.value === null) return 'след. смены нет'
  const date = formatDay(meNextWork.value, { weekday: 'short', day: 'numeric', month: 'short' })
  return `след. ${date}`
})

const summary = computed(() => summarizeDay(selectedPeople.value, selectedDay.value))
const selectedDateTitle = computed(() =>
  capitalize(formatDay(selectedDay.value, { weekday: 'long', day: 'numeric', month: 'long' })),
)

const ribbonRows = computed(() =>
  selectedPeople.value.map((person) => ({
    person,
    cells: monthCells.value.map((cell) => ({
      day: cell.day,
      entry: cell.entries.find((item) => item.person.id === person.id),
    })),
  })),
)

async function shareSelectedDay(): Promise<void> {
  const message = `Давайте встретимся ${formatDay(selectedDay.value, { day: 'numeric', month: 'long' })}!`
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ text: message })
      return
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(message)
      showToast('Предложение скопировано')
      return
    }
  } catch {
    // Буфер обмена недоступен — покажем текст во всплывающем сообщении.
  }
  showToast(message, 4000)
}
</script>

<template>
  <section>
    <div v-if="people.length === 0" class="card empty">
      <div class="empty-icon" aria-hidden="true">▦</div>
      <h2>Календарь пуст</h2>
      <p>Добавьте первый график, чтобы увидеть смены и общие свободные дни.</p>
      <RouterLink class="btn" to="/friends/new">+ Добавить первый график</RouterLink>
    </div>

    <template v-else>
      <div class="cal-headline">
        <span style="display: inline-flex; align-items: center; gap: 8px">
          Сегодня <ShiftPill v-if="meStatus" :status="meStatus" />
        </span>
        <span v-if="meCycle && meCycle.length > 0">
          день {{ meCycle.index }} из {{ meCycle.length }} · {{ nextWorkText }}
        </span>
      </div>

      <div class="cal-month-head">
        <h2 class="month-title">
          {{ MONTH_NAMES[month] }} {{ year }}
          <span class="pill pill-accent">{{ monthMatchCount }} совпад.</span>
        </h2>
        <div class="month-nav">
          <button
            type="button"
            class="ib"
            aria-label="Предыдущий месяц"
            @click="shiftMonth(-1)"
          >
            ‹
          </button>
          <button
            type="button"
            class="ib"
            aria-label="Следующий месяц"
            @click="shiftMonth(1)"
          >
            ›
          </button>
        </div>
      </div>

      <div class="lb cal-filter-label">Фильтр графиков · {{ selectedPeople.length }} выбрано</div>
      <div class="chips" role="group" aria-label="Фильтр по людям">
        <button
          v-for="person in people"
          :key="person.id"
          type="button"
          class="chip"
          :class="{ on: isSelected(person.id) }"
          :aria-pressed="isSelected(person.id)"
          @click="togglePerson(person.id)"
        >
          <PersonAvatar :name="person.name" :color="person.color" size="sm" />
          <span>{{ person.name }} ({{ patternSummary(person.pattern) }})</span>
        </button>
      </div>

      <div class="seg view-switch" role="group" aria-label="Вид календаря">
        <button
          type="button"
          :class="{ on: viewMode === 'month' }"
          :aria-pressed="viewMode === 'month'"
          @click="viewMode = 'month'"
        >
          Месяц
        </button>
        <button
          type="button"
          :class="{ on: viewMode === 'ribbon' }"
          :aria-pressed="viewMode === 'ribbon'"
          @click="viewMode = 'ribbon'"
        >
          Лента
        </button>
      </div>

      <div class="card">
        <MonthGrid
          v-if="viewMode === 'month'"
          :cells="monthCells"
          :leading-empty="leadingEmpty"
          :today="today"
          :selected-day="selectedDay"
          @select="selectDay"
        />
        <template v-else>
          <div class="rb" role="region" aria-label="Лента смен за месяц">
            <div class="rb-row">
              <span class="rb-nm"></span>
              <button
                v-for="cell in monthCells"
                :key="cell.day"
                type="button"
                class="rb-cl rb-day"
                :class="{ td: cell.day === today, sl: cell.day === selectedDay }"
                :aria-label="formatDay(cell.day, { day: 'numeric', month: 'long' })"
                :aria-pressed="selectedDay === cell.day"
                @click="selectDay(cell.day)"
              >
                {{ cell.dayOfMonth }}
              </button>
            </div>
            <div v-for="row in ribbonRows" :key="row.person.id" class="rb-row">
              <span class="rb-nm">{{ row.person.name }}</span>
              <span v-for="item in row.cells" :key="item.day" class="rb-cl">
                <ShiftMark
                  v-if="item.entry"
                  :type="item.entry.status.type"
                  :color="row.person.color"
                />
              </span>
            </div>
            <div v-if="selectedPeople.length > 1" class="rb-row">
              <span class="rb-nm">Все</span>
              <span v-for="cell in monthCells" :key="cell.day" class="rb-cl rb-all">
                {{ cell.allFree ? '✓' : '' }}
              </span>
            </div>
          </div>
          <ShiftLegend />
        </template>
      </div>

      <div class="card">
        <div class="detail-head">
          <h2>{{ selectedDateTitle }}</h2>
          <span class="pill pill-accent">{{ summary.percent }}% совпад.</span>
        </div>
        <p
          class="detail-free"
          :style="{ color: summary.percent === 100 ? 'var(--pill-o)' : 'var(--pill-d)' }"
        >
          Свободны {{ summary.free }} из {{ summary.total }}
        </p>
        <div v-for="entry in summary.entries" :key="entry.person.id" class="prs">
          <PersonAvatar :name="entry.person.name" :color="entry.person.color" />
          <div class="prs-main">
            <div class="prs-name">{{ entry.person.name }}</div>
            <div class="prs-meta">График {{ patternSummary(entry.person.pattern) }}</div>
          </div>
          <ShiftPill :status="entry.status" />
        </div>
        <button type="button" class="btn" style="margin-top: 8px" @click="shareSelectedDay">
          Предложить встречу в чате
        </button>
      </div>
    </template>
  </section>
</template>
