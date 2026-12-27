import type { Deck } from './types'
import { requestUtf8, RepoRequestError } from './repository/http'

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

export async function fetchDeck(url: string, reserved: ReadonlySet<string>, get: typeof fetch = fetch, options: {signal?:AbortSignal;budget?:{remaining:number};cache?:RequestCache} = {}): Promise<Deck> {
  let address: URL
  try { address = new URL(url.trim()) } catch { throw new Error('Enter a valid HTTPS JSON URL.') }
  if (address.protocol !== 'https:' || address.username || address.password) throw new Error('Use an HTTPS URL without credentials.')
  try {
    const {text}=await requestUtf8(address.href,{...options,get,maxBytes:MAX_DECK_BYTES})
    return parseDeck(text,reserved)
  }catch(e){
    if(e instanceof RepoRequestError && e.failure.kind==='invalid' && e.message.startsWith('Download exceeds byte limit'))throw new Error('JSON file exceeds 1 MB.')
    if(e instanceof RepoRequestError && e.failure.kind==='rate-limit')throw new Error(e.message)
    throw e
  }
}
