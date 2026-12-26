<script setup lang="ts">
import { useThemeStore } from '../stores/theme'

defineProps<{ subtitle: string }>()

const themeStore = useThemeStore()
</script>

<template>
  <header class="top">
    <div class="logo">
      <b class="logo-mark" aria-hidden="true">⌁</b>
      <div>
        <div class="logo-name">ShiftSync</div>
        <div class="logo-sub">{{ subtitle }}</div>
      </div>
    </div>
    <div class="seg theme-seg" role="group" aria-label="Тема оформления">
      <button
        type="button"
        :class="{ on: themeStore.theme === 'light' }"
        :aria-pressed="themeStore.theme === 'light'"
        aria-label="Светлая тема"
        @click="themeStore.setTheme('light')"
      >
        ☀
      </button>
      <button
        type="button"
        :class="{ on: themeStore.theme === 'dark' }"
        :aria-pressed="themeStore.theme === 'dark'"
        aria-label="Тёмная тема"
        @click="themeStore.setTheme('dark')"
      >
        ☾
      </button>
    </div>
  </header>
</template>
