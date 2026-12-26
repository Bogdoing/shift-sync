<script setup lang="ts">
import { SHIFT_META, SHIFT_TYPES } from '../lib/labels'
</script>

<template>
  <div class="lg" aria-label="Обозначения смен">
    <span v-for="type in SHIFT_TYPES" :key="type">
      <span class="mark" :class="type" :style="{ '--c': SHIFT_META[type].color }" aria-hidden="true"></span>
      {{ SHIFT_META[type].name }}
    </span>
  </div>
</template>
