let counter = 0

/** Уникальный идентификатор человека. */
export function createId(prefix = 'p'): string {
  counter += 1
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}_${cryptoApi.randomUUID()}`
  }
  const random = Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}_${random}`
}
