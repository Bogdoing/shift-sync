import { ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'

const needRefresh = ref(false)
const offlineReady = ref(false)
let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null
let started = false

function start(): void {
  if (started || typeof window === 'undefined') return
  started = true
  try {
    updateServiceWorker = registerSW({
      immediate: true,
      onNeedRefresh() {
        needRefresh.value = true
      },
      onOfflineReady() {
        offlineReady.value = true
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return
        setInterval(() => {
          if (navigator.onLine) {
            registration.update().catch(() => undefined)
          }
        }, 60 * 60 * 1000)
      },
    })
  } catch {
    // Без service worker приложение продолжает работать как обычный сайт.
  }
}

async function applyUpdate(): Promise<void> {
  needRefresh.value = false
  try {
    if (updateServiceWorker) {
      await updateServiceWorker(true)
    } else {
      window.location.reload()
    }
  } catch {
    window.location.reload()
  }
}

function closeUpdate(): void {
  needRefresh.value = false
}

function dismissOfflineReady(): void {
  offlineReady.value = false
}

export function usePwaUpdate() {
  start()
  return { needRefresh, offlineReady, applyUpdate, closeUpdate, dismissOfflineReady }
}
