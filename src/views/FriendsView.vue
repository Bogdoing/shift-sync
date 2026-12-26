<script setup lang="ts">
import { ref } from 'vue'
import { usePeopleStore } from '../stores/people'
import { useToday } from '../composables/useToday'
import { showToast } from '../composables/useToast'
import { exportData, parseImport } from '../lib/storage'
import { isoFromDayNumber } from '../lib/schedule'
import { patternSummary } from '../lib/labels'
import type { Person } from '../lib/types'
import AppDialog from '../components/AppDialog.vue'
import PersonAvatar from '../components/PersonAvatar.vue'

const store = usePeopleStore()
const today = useToday()

const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')
const deleteTarget = ref<Person | null>(null)
const pendingImport = ref<Person[] | null>(null)

function openDelete(person: Person): void {
  deleteTarget.value = person
}

function confirmDelete(): void {
  const target = deleteTarget.value
  deleteTarget.value = null
  if (!target) return
  const result = store.removePerson(target.id)
  if (!result.ok) {
    showToast(result.error, 3200)
    return
  }
  showToast('График удалён')
}

function exportJson(): void {
  if (store.people.length === 0) return
  const text = exportData(store.people)
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `shiftsync-${isoFromDayNumber(today.value)}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  showToast('Файл экспортирован')
}

function pickFile(): void {
  importError.value = ''
  fileInput.value?.click()
}

function applyImport(people: Person[]): void {
  const result = store.replaceAll(people)
  if (!result.ok) {
    importError.value = result.error
    showToast(result.error, 3200)
    return
  }
  showToast(`Импорт завершён: графиков — ${people.length}`)
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importError.value = ''
  try {
    const text = await file.text()
    const result = parseImport(text)
    if (!result.ok) {
      importError.value = result.error
      showToast('Импорт не выполнен', 2600)
      return
    }
    if (store.people.length > 0) {
      pendingImport.value = result.value.people
      return
    }
    applyImport(result.value.people)
  } catch {
    importError.value = 'Не удалось прочитать выбранный файл.'
    showToast('Импорт не выполнен', 2600)
  }
}

function confirmImport(): void {
  const next = pendingImport.value
  pendingImport.value = null
  if (next) applyImport(next)
}
</script>

<template>
  <section>
    <h1>Друзья</h1>
    <p class="sub">Графики, которые вы отслеживаете.</p>

    <div v-if="store.people.length === 0" class="card empty">
      <div class="empty-icon" aria-hidden="true">☺</div>
      <h2>Пока никого нет</h2>
      <p>
        Добавьте свой график и графики друзей. Цикл смен, дату старта и исключения
        на отдельные даты можно настроить вручную.
      </p>
      <RouterLink class="btn" to="/friends/new">+ Добавить первый график</RouterLink>
    </div>

    <div v-else class="card">
      <div v-for="person in store.people" :key="person.id" class="prs">
        <PersonAvatar :name="person.name" :color="person.color" />
        <div class="prs-main">
          <div class="prs-name">
            {{ person.name }}<span v-if="person.isMe" class="muted"> (вы)</span>
          </div>
          <div class="prs-meta">
            {{ patternSummary(person.pattern) }} · цикл {{ person.pattern.length }} дн.
          </div>
        </div>
        <div class="prs-actions">
          <RouterLink class="ghost" :to="`/friends/${person.id}/edit`">Изменить</RouterLink>
          <button
            type="button"
            class="ghost"
            :aria-label="`Удалить график: ${person.name}`"
            @click="openDelete(person)"
          >
            ✕
          </button>
        </div>
      </div>
    </div>

    <RouterLink
      v-if="store.people.length > 0"
      class="btn"
      style="margin-bottom: 12px"
      to="/friends/new"
    >
      + Добавить график друга
    </RouterLink>

    <div class="card">
      <div class="row">
        <h2>Данные</h2>
        <span class="pill pill-accent">JSON</span>
      </div>
      <p class="muted" style="margin-top: 6px">
        Резервная копия хранится только на этом устройстве. Экспортируйте файл, чтобы
        перенести графики или сохранить их на случай очистки браузера.
      </p>
      <div class="btn-row">
        <button
          type="button"
          class="ghost"
          :disabled="store.people.length === 0"
          @click="exportJson"
        >
          ↓ Экспорт JSON
        </button>
        <button type="button" class="ghost" @click="pickFile">↑ Импорт JSON</button>
      </div>
      <input
        ref="fileInput"
        class="visually-hidden"
        type="file"
        accept=".json,application/json"
        aria-label="Выбрать файл JSON для импорта"
        @change="onFileChange"
      />
      <div v-if="importError" class="form-error-box" role="alert">{{ importError }}</div>
    </div>

    <AppDialog
      :open="deleteTarget !== null"
      title="Удалить график?"
      :message="
        deleteTarget
          ? `Удалить график «${deleteTarget.name}»? Это действие нельзя отменить.`
          : ''
      "
      confirm-label="Удалить"
      danger
      @confirm="confirmDelete"
      @cancel="deleteTarget = null"
    />

    <AppDialog
      :open="pendingImport !== null"
      title="Импортировать данные?"
      :message="
        pendingImport
          ? `Файл содержит графиков: ${pendingImport.length}.\nТекущие данные (${store.people.length}) будут заменены.`
          : ''
      "
      confirm-label="Импортировать"
      @confirm="confirmImport"
      @cancel="pendingImport = null"
    />
  </section>
</template>
