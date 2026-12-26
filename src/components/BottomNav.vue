<script setup lang="ts">
import { useRoute } from 'vue-router'

const route = useRoute()

const items = [
  { to: '/', icon: '◉', label: 'Сегодня' },
  { to: '/calendar', icon: '▦', label: 'Календарь' },
  { to: '/friends', icon: '☺', label: 'Друзья' },
]

function isActive(to: string): boolean {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(`${to}/`)
}
</script>

<template>
  <nav class="dock" aria-label="Основная навигация">
    <div class="dock-inner">
      <RouterLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        class="dock-btn"
        :class="{ on: isActive(item.to) }"
        :aria-current="isActive(item.to) ? 'page' : undefined"
      >
        <span class="dock-icon" aria-hidden="true">{{ item.icon }}</span>
        <span>{{ item.label }}</span>
      </RouterLink>
    </div>
  </nav>
</template>
