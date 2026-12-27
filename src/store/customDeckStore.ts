import type { Deck } from '../data/types'
import { normalizeDeck } from '../data/customDecks'

export const CUSTOM_DECKS_KEY = 'pishani:custom-decks:v1'
const MAX_DECKS = 100
const MAX_TOTAL_BYTES = 2_000_000

type Backing = Pick<Storage, 'getItem' | 'setItem'>

export function createCustomDeckStore(backing: Backing | null, reserved: ReadonlySet<string>) {
  let decks: Deck[] = []
  let error: string | null = null
  const listeners = new Set<() => void>()

  function validate(input: unknown): Deck[] {
    if (!Array.isArray(input) || input.length > MAX_DECKS) throw new Error('Maximum 100 custom decks.')
    const result = input.map(d => normalizeDeck(d, reserved))
    if (new Set(result.map(d => d.id)).size !== result.length) throw new Error('Duplicate deck IDs.')
    return result
  }

  try {
    if (!backing) throw new Error('Local storage is unavailable.')
    const raw = backing.getItem(CUSTOM_DECKS_KEY)
    if (raw !== null) {
      if (new TextEncoder().encode(raw).length > MAX_TOTAL_BYTES) throw new Error('Storage exceeds 2 MB.')
      decks = validate(JSON.parse(raw))
    }
  } catch {
    error = 'Custom deck storage is unavailable or damaged. Existing data has not been overwritten.'
  }

  function commit(next: Deck[]) {
    if (error || !backing) throw new Error(error ?? 'Local storage is unavailable.')
    if (next.length > MAX_DECKS) throw new Error('Maximum 100 custom decks.')
    const raw = JSON.stringify(next)
    if (new TextEncoder().encode(raw).length > MAX_TOTAL_BYTES) throw new Error('Custom deck storage exceeds 2 MB.')
    try { backing.setItem(CUSTOM_DECKS_KEY, raw) } catch { throw new Error('Cannot save decks: local storage is full or unavailable.') }
    decks = next
    listeners.forEach(l => l())
  }

  return {
    get: () => decks,
    get error() { return error },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    save(input: unknown, replace = false) {
      const deck = normalizeDeck(input, reserved)
      const existing = decks.some(d => d.id === deck.id)
      if (existing && !replace) throw new Error('Confirm replacement first.')
      commit(existing ? decks.map(d => d.id === deck.id ? deck : d) : [...decks, deck])
    },
    remove(id: string) {
      if (decks.some(d => d.id === id)) commit(decks.filter(d => d.id !== id))
    },
  }
}

export function browserStorage(): Backing | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
