<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePeopleStore } from '../stores/people'
import { useGoogleStore } from '../stores/google'
import { useToday } from '../composables/useToday'
import { showToast } from '../composables/useToast'
import { exportData, parseImport } from '../lib/storage'
import { dayNumberFromIso, isoFromDayNumber } from '../lib/schedule'
import { formatDay, patternSummary } from '../lib/labels'
import type { Person } from '../lib/types'
import AppDialog from '../components/AppDialog.vue'
import PersonAvatar from '../components/PersonAvatar.vue'

const store = usePeopleStore()
const google = useGoogleStore()
const today = useToday()

const clientIdInput = ref(google.clientId)
const selectedCalendar = computed({
  get: () => google.calendarId,
  set: (id: string) => {
    google.selectCalendar(id)
  },
})

const syncedAtText = computed(() => {
  const value = google.syncedAt
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
})

function formatSyncDate(iso: string): string {
  const day = dayNumberFromIso(iso)
  return day === null ? iso : formatDay(day, { day: 'numeric', month: 'long', year: 'numeric' })
}

async function connectGoogle(): Promise<void> {
  const ok = await google.connect(clientIdInput.value)
  if (ok) showToast('Google Календарь синхронизирован')
}

async function syncGoogle(): Promise<void> {
  const ok = await google.sync()
  if (ok) showToast('Google Календарь синхронизирован')
}

function disconnectGoogle(): void {
  if (!google.disconnect()) return
  showToast('Синхронизация с Google отключена')
}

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
        <h2>Google Календарь</h2>
        <span class="pill pill-accent">Эксперимент</span>
      </div>
      <p class="hint" style="margin-top: 6px">
        Дни с событиями, название которых начинается на «ЕГЭ» или «ОГЭ», считаются рабочими
        сменами. События читаются только из выбранного календаря, без изменений в Google.
      </p>

      <div v-if="google.loadError" class="form-error-box" role="alert">
        {{ google.loadError }}
      </div>

      <div v-if="store.people.length === 0" class="hint" style="margin-top: 10px">
        Сначала добавьте свой график — синхронизация применяется к графику «я».
      </div>

      <template v-else>
        <p class="hint" style="margin-top: 10px">
          Применяется к графику «{{ google.targetPersonName }}»<template v-if="google.targetIsMe">
            (вы)</template
          >.
          <template v-if="!google.targetIsMe">
            Отметьте «Это мой график» в настройках, чтобы выбрать другой график.
          </template>
        </p>

        <div class="field" style="margin-top: 12px">
          <label class="lb" for="google-client-id">OAuth Client ID</label>
          <input
            id="google-client-id"
            v-model="clientIdInput"
            type="text"
            autocomplete="off"
            placeholder="1234567890-abc.apps.googleusercontent.com"
            :disabled="google.busy"
          />
          <div class="hint">
            Client ID из Google Cloud Console. Как его получить — в README, раздел «Google
            Календарь».
          </div>
        </div>

        <div v-if="google.calendars.length > 0" class="field" style="margin-top: 12px">
          <label class="lb" for="google-calendar">Календарь</label>
          <select id="google-calendar" v-model="selectedCalendar" :disabled="google.busy">
            <option
              v-for="calendar in google.calendars"
              :key="calendar.id"
              :value="calendar.id"
            >
              {{ calendar.summary }}{{ calendar.primary ? ' (основной)' : '' }}
            </option>
          </select>
        </div>
        <div v-else-if="google.calendarId" class="hint" style="margin-top: 10px">
          Календарь: {{ google.calendarName || google.calendarId }}
        </div>

        <button
          v-if="!google.connected"
          type="button"
          class="btn"
          style="margin-top: 12px"
          :disabled="google.busy || clientIdInput.trim() === ''"
          @click="connectGoogle"
        >
          {{ google.status === 'connecting' ? 'Подключение…' : 'Подключить и синхронизировать' }}
        </button>
        <template v-else>
          <button
            type="button"
            class="btn"
            style="margin-top: 12px"
            :disabled="google.busy"
            @click="syncGoogle"
          >
            {{ google.status === 'syncing' ? 'Синхронизация…' : 'Синхронизировать' }}
          </button>
          <button
            type="button"
            class="ghost wide"
            style="margin-top: 8px"
            :disabled="google.busy"
            @click="disconnectGoogle"
          >
            Отключить
          </button>
        </template>

        <div v-if="google.error" class="form-error-box" role="alert">{{ google.error }}</div>

        <p v-if="google.syncedAt" class="hint" style="margin-top: 10px">
          Последняя синхронизация: {{ syncedAtText }} · рабочих дней:
          {{ google.workDates.length }}
          <template v-if="google.rangeStart && google.rangeEnd">
            <br />
            Период: {{ formatSyncDate(google.rangeStart) }} —
            {{ formatSyncDate(google.rangeEnd) }}
          </template>
        </p>
      </template>
    </div>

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
