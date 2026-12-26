<script setup lang="ts">
import { usePwaUpdate } from '../composables/usePwaUpdate'

const { needRefresh, offlineReady, applyUpdate, closeUpdate, dismissOfflineReady } = usePwaUpdate()
</script>

<template>
  <div v-if="needRefresh" class="update-prompt" role="status" aria-live="polite">
    <div>
      <b>Доступно обновление</b>
      <div class="muted">Обновите приложение, чтобы загрузить новую версию.</div>
    </div>
    <div class="update-actions">
      <button type="button" class="ghost" @click="closeUpdate">Позже</button>
      <button type="button" class="btn" @click="applyUpdate">Обновить</button>
    </div>
  </div>
  <div v-else-if="offlineReady" class="update-prompt" role="status" aria-live="polite">
    <div>
      <b>Готово к работе офлайн</b>
      <div class="muted">Приложение сохранено на устройстве и доступно без интернета.</div>
    </div>
    <div class="update-actions">
      <button type="button" class="btn" @click="dismissOfflineReady">Отлично</button>
    </div>
  </div>
</template>
