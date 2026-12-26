<script setup lang="ts">
import { computed } from 'vue'
import type { DayCell } from '../lib/schedule'
import { SHIFT_META, WEEKDAY_SHORT, formatDay } from '../lib/labels'
import ShiftLegend from './ShiftLegend.vue'
import ShiftMark from './ShiftMark.vue'

const props = withDefaults(
  defineProps<{
    cells: DayCell[]
    leadingEmpty: number
    today: number
    selectedDay?: number | null
    interactive?: boolean
    showLegend?: boolean
  }>(),
  { selectedDay: null, interactive: true, showLegend: true },
)

const emit = defineEmits<{
  (e: 'select', day: number): void
}>()

const emptySlots = computed(() => Array.from({ length: props.leadingEmpty }, (_, i) => i))

function cellLabel(cell: DayCell): string {
  const date = formatDay(cell.day, { day: 'numeric', month: 'long' })
  const shifts = cell.entries
    .map((entry) => `${entry.person.name}: ${SHIFT_META[entry.status.type].name}`)
    .join(', ')
  return shifts ? `${date}, ${shifts}` : date
}

function select(day: number): void {
  if (props.interactive) emit('select', day)
}
</script>

<template>
  <div>
    <div class="g" role="grid">
      <b
        v-for="(weekday, index) in WEEKDAY_SHORT"
        :key="weekday"
        class="weekday"
        :class="{ we: index >= 5 }"
      >
        {{ weekday }}
      </b>
      <span v-for="slot in emptySlots" :key="`empty-${slot}`" aria-hidden="true"></span>
      <button
        v-for="cell in cells"
        :key="cell.day"
        type="button"
        class="c"
        :class="{ all: cell.allFree, td: cell.day === today, sl: cell.day === selectedDay }"
        :disabled="!interactive"
        :aria-label="cellLabel(cell)"
        :aria-pressed="selectedDay === cell.day ? true : undefined"
        @click="select(cell.day)"
      >
        <span class="c-date">{{ cell.dayOfMonth }}</span>
        <span class="dots">
          <ShiftMark
            v-for="entry in cell.entries"
            :key="entry.person.id"
            :type="entry.status.type"
            :color="entry.person.color"
          />
        </span>
        <em v-if="cell.allFree">{{ cell.entries.length }}</em>
      </button>
    </div>
    <ShiftLegend v-if="showLegend" />
  </div>
</template>
