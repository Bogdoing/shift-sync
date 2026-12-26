import { GOOGLE_CALENDAR_SCOPE, type GoogleCalendarEvent } from './googleCalendar'

const GIS_SCRIPT_ID = 'shiftsync-google-gis'
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'
const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3'
const TOKEN_EXPIRY_MARGIN_MS = 60_000

interface GoogleTokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface GoogleTokenError {
  type?: string
  message?: string
}

interface GoogleTokenClientConfig {
  client_id: string
  scope: string
  callback: (response: GoogleTokenResponse) => void
  error_callback?: (error: GoogleTokenError) => void
}

interface GoogleTokenClient {
  requestAccessToken(overrideConfig?: { prompt?: string }): void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient?: (config: GoogleTokenClientConfig) => GoogleTokenClient
        }
      }
    }
  }
}

let scriptPromise: Promise<void> | null = null

function hasIdentityServices(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.google?.accounts?.oauth2?.initTokenClient === 'function'
  )
}

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Identity Services доступен только в браузере.'))
  }
  if (hasIdentityServices()) return Promise.resolve()
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.id = GIS_SCRIPT_ID
    script.src = GIS_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => {
      if (hasIdentityServices()) {
        resolve()
        return
      }
      scriptPromise = null
      reject(new Error('Не удалось инициализировать Google Identity Services.'))
    }
    script.onerror = () => {
      scriptPromise = null
      script.remove()
      reject(
        new Error(
          'Не удалось загрузить Google Identity Services. Проверьте подключение к интернету.',
        ),
      )
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

interface CachedToken {
  clientId: string
  token: string
  expiresAt: number
}

let cachedToken: CachedToken | null = null

export function clearCachedToken(): void {
  cachedToken = null
}

function tokenErrorMessage(errorType: string | undefined): string {
  if (errorType === 'popup_closed' || errorType === 'popup_closed_by_user') {
    return 'Окно входа Google закрыто.'
  }
  if (errorType === 'access_denied') {
    return 'Доступ к Google Календарю не предоставлен.'
  }
  if (errorType === 'popup_failed_to_open') {
    return 'Браузер заблокировал окно входа Google. Разрешите всплывающие окна и попробуйте снова.'
  }
  return 'Не удалось войти через Google. Попробуйте ещё раз.'
}

/**
 * Получение токена доступа. silent — попытка без окна входа;
 * при неудаче выбрасывает ошибку, не показывая интерфейс.
 */
export async function acquireAccessToken(
  clientId: string,
  options: { silent?: boolean } = {},
): Promise<string> {
  if (
    cachedToken &&
    cachedToken.clientId === clientId &&
    cachedToken.expiresAt > Date.now() + TOKEN_EXPIRY_MARGIN_MS
  ) {
    return cachedToken.token
  }

  await loadGoogleIdentityScript()
  const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient
  if (typeof initTokenClient !== 'function') {
    throw new Error('Google Identity Services недоступен.')
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false
    const client = initTokenClient({
      client_id: clientId,
      scope: GOOGLE_CALENDAR_SCOPE,
      callback: (response) => {
        if (settled) return
        settled = true
        if (response.error || !response.access_token) {
          reject(new Error(tokenErrorMessage(response.error)))
          return
        }
        const expiresIn =
          typeof response.expires_in === 'number' && response.expires_in > 0
            ? response.expires_in
            : 3600
        cachedToken = {
          clientId,
          token: response.access_token,
          expiresAt: Date.now() + expiresIn * 1000,
        }
        resolve(response.access_token)
      },
      error_callback: (error) => {
        if (settled) return
        settled = true
        reject(new Error(tokenErrorMessage(error.type)))
      },
    })
    try {
      if (options.silent) client.requestAccessToken({ prompt: '' })
      else client.requestAccessToken()
    } catch {
      if (!settled) {
        settled = true
        reject(new Error('Не удалось открыть окно входа Google.'))
      }
    }
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function googleFetch(url: string, token: string): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    throw new Error('Не удалось связаться с Google. Проверьте подключение к интернету.')
  }

  if (!response.ok) {
    if (response.status === 401) {
      cachedToken = null
      throw new Error('Сессия Google истекла. Нажмите «Подключить и синхронизировать» ещё раз.')
    }
    if (response.status === 403) {
      throw new Error(
        'Доступ к Google Календарю запрещён. Проверьте, что Google Calendar API включён в проекте и аккаунт добавлен в тестовые пользователи.',
      )
    }
    if (response.status === 404) {
      throw new Error('Календарь не найден. Выберите другой календарь и попробуйте снова.')
    }
    throw new Error(`Google вернул ошибку ${response.status}. Попробуйте позже.`)
  }

  try {
    return await response.json()
  } catch {
    throw new Error('Google вернул некорректный ответ.')
  }
}

export interface GoogleCalendarItem {
  id: string
  summary: string
  primary: boolean
}

function parseCalendarList(payload: unknown): GoogleCalendarItem[] {
  if (!isRecord(payload) || !Array.isArray(payload.items)) return []
  const result: GoogleCalendarItem[] = []
  const seen = new Set<string>()
  for (const raw of payload.items) {
    if (!isRecord(raw)) continue
    if (typeof raw.id !== 'string' || raw.id === '' || seen.has(raw.id)) continue
    seen.add(raw.id)
    const summary =
      typeof raw.summary === 'string' && raw.summary.trim() !== '' ? raw.summary.trim() : raw.id
    result.push({ id: raw.id, summary, primary: raw.primary === true })
  }
  return result.sort(
    (a, b) => Number(b.primary) - Number(a.primary) || a.summary.localeCompare(b.summary, 'ru'),
  )
}

export async function fetchCalendarList(token: string): Promise<GoogleCalendarItem[]> {
  const params = new URLSearchParams({ minAccessRole: 'reader', maxResults: '250' })
  const url = `${CALENDAR_API_BASE}/users/me/calendarList?${params.toString()}`
  const payload = await googleFetch(url, token)
  if (!isRecord(payload)) throw new Error('Google вернул некорректный список календарей.')
  return parseCalendarList(payload)
}

function parseEventDateTime(value: unknown): GoogleCalendarEvent['start'] {
  if (!isRecord(value)) return undefined
  const result: NonNullable<GoogleCalendarEvent['start']> = {}
  if (typeof value.date === 'string') result.date = value.date
  if (typeof value.dateTime === 'string') result.dateTime = value.dateTime
  if (typeof value.timeZone === 'string') result.timeZone = value.timeZone
  if (result.date === undefined && result.dateTime === undefined) return undefined
  return result
}

function parseEvent(value: unknown): GoogleCalendarEvent | null {
  if (!isRecord(value)) return null
  const event: GoogleCalendarEvent = {}
  if (typeof value.id === 'string') event.id = value.id
  if (typeof value.summary === 'string') event.summary = value.summary
  if (typeof value.status === 'string') event.status = value.status
  const start = parseEventDateTime(value.start)
  if (start) event.start = start
  const end = parseEventDateTime(value.end)
  if (end) event.end = end
  return event
}

export async function fetchCalendarEvents(
  token: string,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<GoogleCalendarEvent[]> {
  const events: GoogleCalendarEvent[] = []
  let pageToken: string | undefined
  let pageCount = 0

  do {
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '2500',
      showDeleted: 'false',
    })
    if (pageToken) params.set('pageToken', pageToken)
    const url = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`
    const payload = await googleFetch(url, token)
    if (!isRecord(payload)) break
    if (Array.isArray(payload.items)) {
      for (const raw of payload.items) {
        const event = parseEvent(raw)
        if (event) events.push(event)
      }
    }
    pageToken =
      typeof payload.nextPageToken === 'string' && payload.nextPageToken !== ''
        ? payload.nextPageToken
        : undefined
    pageCount++
  } while (pageToken && pageCount < 20)

  return events
}
