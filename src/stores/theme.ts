import { ref } from 'vue'
import { defineStore } from 'pinia'
import { loadTheme, saveTheme, type Theme } from '../lib/storage'

function systemTheme(): Theme {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
    }
  } catch {
    // Если matchMedia недоступен, остаёмся на тёмной теме по умолчанию.
  }
  return 'dark'
}

function applyThemeToDocument(theme: Theme): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'light' ? '#F8FAFC' : '#090D16')
}

export const useThemeStore = defineStore('theme', () => {
  const saved = loadTheme()
  const theme = ref<Theme>(saved ?? systemTheme())

  function setTheme(next: Theme): void {
    theme.value = next
    saveTheme(next)
    applyThemeToDocument(next)
  }

  function apply(): void {
    applyThemeToDocument(theme.value)
  }

  apply()

  return { theme, setTheme, apply }
})
