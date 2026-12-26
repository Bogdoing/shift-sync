<script setup lang="ts">
import type { ShiftType } from '../lib/types'

defineProps<{
  type: ShiftType
  color: string
}>()
</script>

<template>
  <span class="mark" :class="type" :style="{ '--c': color }" aria-hidden="true"></span>
</template>
