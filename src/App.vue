<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import BottomNav from './components/BottomNav.vue'
import ToastHost from './components/ToastHost.vue'
import UpdatePrompt from './components/UpdatePrompt.vue'
import { usePeopleStore } from './stores/people'
import { useGoogleStore } from './stores/google'
import { useThemeStore } from './stores/theme'
import { useToday } from './composables/useToday'

const route = useRoute()
const peopleStore = usePeopleStore()
const googleStore = useGoogleStore()
const themeStore = useThemeStore()
themeStore.apply()
useToday()
void googleStore.autoSync()

const subtitle = computed(() =>
  typeof route.meta.title === 'string' ? route.meta.title : 'ShiftSync',
)
</script>

<template>
  <AppHeader :subtitle="subtitle" />

  <div v-if="peopleStore.loadIssue" class="banner" role="alert">
    <div class="banner-text">
      <b>Не удалось прочитать сохранённые данные</b>
      <div>{{ peopleStore.loadIssue.error }}</div>
      <div
        v-if="peopleStore.loadIssue.backupKey"
        class="hint"
        style="margin-top: 4px; color: inherit; opacity: 0.85"
      >
        Исходные данные сохранены в резервной копии. Новые записи начнут список заново.
      </div>
      <div
        v-else
        class="hint"
        style="margin-top: 4px; color: inherit; opacity: 0.85"
      >
        Резервную копию создать не удалось — не вносите новые данные, пока не освободите место.
      </div>
    </div>
    <button type="button" class="ghost" @click="peopleStore.dismissLoadIssue()">Скрыть</button>
  </div>

  <main>
    <RouterView />
  </main>

  <BottomNav />
  <ToastHost />
  <UpdatePrompt />
</template>
