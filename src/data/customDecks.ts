import type { Deck } from './types'

export const MAX_DECK_BYTES = 1_000_000
const MAX_WORDS = 10_000
const MAX_WORD_LENGTH = 200

function field(value: unknown, name: string, max: number, required = false): string {
  if (typeof value !== 'string') throw new Error(name + ' must be a string.')
  const text = value.trim()
  if ((required && !text) || text.length > max) throw new Error('Invalid ' + name + ' (maximum ' + max + ' characters).')
  return text
}

export function normalizeDeck(input: unknown, reserved: ReadonlySet<string>): Deck {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a JSON deck object.')
  const d = input as Record<string, unknown>
  const id = field(d.id, 'id', 80, true)
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id) || reserved.has(id) || id in Object.prototype) {
    throw new Error('Invalid or reserved deck ID: ' + id)
  }
  const title = field(d.title, 'title', 100, true)
  const tag = field(d.tag, 'tag', 60)
  const blurb = field(d.blurb, 'description', 300)
  if (!Array.isArray(d.words) || d.words.length > MAX_WORDS) throw new Error('Expected up to 10,000 words in an array.')
  const words = [...new Set(d.words.map(w => field(w, 'word', MAX_WORD_LENGTH)).filter(Boolean))]
  if (!words.length) throw new Error('Add at least one non-empty word.')
  const deck = { id, title, tag, blurb, words }
  if (new TextEncoder().encode(JSON.stringify(deck)).length > MAX_DECK_BYTES) throw new Error('Deck exceeds 1 MB.')
  return deck
}

export function decodeDeckUtf8(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { throw new Error('Invalid UTF-8 encoding.') }
}

export function parseDeck(raw: string, reserved: ReadonlySet<string>): Deck {
  if (new TextEncoder().encode(raw).length > MAX_DECK_BYTES) throw new Error('JSON file exceeds 1 MB.')
  let parsed: unknown
  try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch { throw new Error('Invalid JSON file.') }
  return normalizeDeck(parsed, reserved)
}

export function serializeDeck(deck: Deck): string {
  const { id, title, tag, blurb, words } = deck
  return JSON.stringify({ id, title, tag, blurb, words })
}

export function deckFromText(title: string, tag: string, blurb: string, text: string, reserved: ReadonlySet<string>): Deck {
  if (new TextEncoder().encode(text).length > MAX_DECK_BYTES) throw new Error('Text exceeds 1 MB.')
  return normalizeDeck({ id: 'custom-' + crypto.randomUUID(), title, tag, blurb, words: text.split(/\r?\n/) }, reserved)
}

export async function fetchDeck(url: string, reserved: ReadonlySet<string>, get: typeof fetch = fetch): Promise<Deck> {
  let address: URL
  try { address = new URL(url.trim()) } catch { throw new Error('Enter a valid HTTPS JSON URL.') }
  if (address.protocol !== 'https:' || address.username || address.password) throw new Error('Use an HTTPS URL without credentials.')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15_000)
  try {
    const response = await get(address.href, { signal: controller.signal, credentials: 'omit', redirect: 'error' })
    if (!response.ok || Number(response.headers.get('content-length')) > MAX_DECK_BYTES) {
      await response.body?.cancel().catch(() => {})
      if (!response.ok) throw new Error('Download failed (HTTP ' + response.status + ').')
      throw new Error('JSON file exceeds 1 MB.')
    }
    const reader = response.body?.getReader()
    if (!reader) throw new Error('Empty response.')
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let raw = '', size = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_DECK_BYTES) throw new Error('JSON file exceeds 1 MB.')
        try { raw += decoder.decode(value, { stream: true }) } catch { throw new Error('Invalid UTF-8 encoding.') }
      }
      try { raw += decoder.decode() } catch { throw new Error('Invalid UTF-8 encoding.') }
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
    return parseDeck(raw, reserved)
  } catch (e) {
    if (controller.signal.aborted) throw new Error('Download timed out.')
    if (e instanceof TypeError) throw new Error('Cannot download JSON. Check the network, CORS and use a direct raw URL.')
    throw e
  } finally {
    clearTimeout(timeout)
  }
}
