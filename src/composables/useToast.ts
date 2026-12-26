import { ref } from 'vue'

const message = ref('')
const visible = ref(false)
let hideTimer: ReturnType<typeof setTimeout> | null = null

export function showToast(text: string, duration = 2200): void {
  message.value = text
  visible.value = true
  if (hideTimer !== null) clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    visible.value = false
  }, duration)
}

export function useToast() {
  return { message, visible, showToast }
}
