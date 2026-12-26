<script setup lang="ts">
import { computed } from 'vue'
import { useGoogleStore } from '../stores/google'
import { useToday } from '../composables/useToday'
import {
  findNextCommonFreeDay,
  getDayEntries,
  getDayStatus,
  upcomingDays,
  weekdayIndex,
} from '../lib/schedule'
import {
  capitalize,
  formatDay,
  statusColor,
  statusText,
} from '../lib/labels'
import PersonAvatar from '../components/PersonAvatar.vue'
import ShiftMark from '../components/ShiftMark.vue'
import ShiftPill from '../components/ShiftPill.vue'
import ShiftLegend from '../components/ShiftLegend.vue'

const google = useGoogleStore()
const today = useToday()
const people = computed(() => google.effectivePeople)

const todayEntries = computed(() => getDayEntries(people.value, today.value))
const freeCount = computed(() => todayEntries.value.filter((entry) => entry.status.isFree).length)

const weekDays = computed(() => upcomingDays(today.value, 7))
const weekRows = computed(() =>
  people.value.map((person) => ({
    person,
    statuses: weekDays.value.map((day) => getDayStatus(person, day)),
  })),
)

const nearestCommonDay = computed(() =>
  findNextCommonFreeDay(people.value, today.value, 90),
)

const nearestTitle = computed(() => {
  if (people.value.length < 2) return 'Совпадений пока нет'
  if (nearestCommonDay.value === null) return 'Совпадений нет'
  if (nearestCommonDay.value === today.value) return 'Сегодня свободны все'
  return 'Ближайшее совпадение'
})

const nearestSubtitle = computed(() => {
  if (people.value.length < 2) {
    return 'Добавьте второго друга — покажем общие свободные дни'
  }
  if (nearestCommonDay.value === null) return 'в ближайшие 90 дней'
  return capitalize(
    formatDay(nearestCommonDay.value, { weekday: 'long', day: 'numeric', month: 'long' }),
  )
})

const todayLabel = computed(() => capitalize(formatDay(today.value, { weekday: 'long' })))
const todayDate = computed(() => formatDay(today.value, { day: 'numeric', month: 'long' }))

function weekdayLetter(day: number): string {
  return formatDay(day, { weekday: 'short' })
}

function isWeekend(day: number): boolean {
  return weekdayIndex(day) >= 5
}
</script>

<template>
  <section>
    <template v-if="people.length === 0">
      <div class="card empty">
        <div class="empty-icon" aria-hidden="true">⌁</div>
        <h2>Пока никого нет</h2>
        <p>
          Добавьте свой график и графики друзей — ShiftSync покажет, кто свободен сегодня
          и когда у вас совпадают выходные.
        </p>
        <RouterLink class="btn" to="/friends/new">+ Добавить первый график</RouterLink>
      </div>
    </template>

    <template v-else>
      <h1 class="day-title">{{ todayLabel }}</h1>
      <p class="sub">
        {{ todayDate }} · свободны {{ freeCount }} из {{ people.length }}
      </p>

      <div
        v-for="entry in todayEntries"
        :key="entry.person.id"
        class="card person-row"
      >
        <div class="person-main">
          <PersonAvatar :name="entry.person.name" :color="entry.person.color" size="lg" />
          <div class="person-text">
            <div class="person-name">
              {{ entry.person.name }}<span v-if="entry.person.isMe" class="muted"> (вы)</span>
            </div>
            <div class="person-status" :style="{ color: statusColor(entry.status) }">
              {{ statusText(entry.status) }}
            </div>
          </div>
        </div>
        <ShiftPill :status="entry.status" />
      </div>

      <div class="card">
        <div class="lb" style="margin-bottom: 8px">Ближайшие 7 дней</div>
        <div class="week-row week-head">
          <span></span>
          <span
            v-for="day in weekDays"
            :key="day"
            class="week-day"
            :style="isWeekend(day) ? { color: 'var(--pill-d)' } : undefined"
          >
            {{ weekdayLetter(day) }}
          </span>
        </div>
        <div
          v-for="row in weekRows"
          :key="row.person.id"
          class="week-row"
        >
          <span class="week-name">{{ row.person.name }}</span>
          <span v-for="(status, index) in row.statuses" :key="index" class="week-cell">
            <ShiftMark :type="status.type" :color="row.person.color" />
          </span>
        </div>
        <ShiftLegend />
      </div>

      <div class="card row">
        <div>
          <b>{{ nearestTitle }}</b>
          <div class="muted">{{ nearestSubtitle }}</div>
        </div>
        <RouterLink class="ghost" to="/calendar">Календарь →</RouterLink>
      </div>
    </template>
  </section>
</template>
