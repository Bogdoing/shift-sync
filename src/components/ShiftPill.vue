<script setup lang="ts">
import { computed } from 'vue'
import type { DayStatus } from '../lib/schedule'
import { statusPill } from '../lib/labels'

const props = defineProps<{ status: DayStatus }>()
const info = computed(() => statusPill(props.status))
</script>

<template>
  <span class="pill" :class="`pill-${info.tone}`">{{ info.label }}</span>
</template>
