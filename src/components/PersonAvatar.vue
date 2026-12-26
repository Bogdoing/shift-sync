<script setup lang="ts">
import { computed } from 'vue'
import { initialOf } from '../lib/labels'

const props = withDefaults(
  defineProps<{
    name: string
    color: string
    size?: 'sm' | 'md' | 'lg'
  }>(),
  { size: 'md' },
)

const initial = computed(() => initialOf(props.name))
const sizeClass = computed(() => {
  if (props.size === 'sm') return 'av-sm'
  if (props.size === 'lg') return 'av-lg'
  return ''
})
</script>

<template>
  <span class="av" :class="sizeClass" :style="{ background: props.color }" aria-hidden="true">
    {{ initial }}
  </span>
</template>
