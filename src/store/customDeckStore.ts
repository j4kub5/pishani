import type { Deck } from '../data/types'
import { normalizeDeck } from '../data/customDecks'
import { isInternalId } from '../data/repository/identity'

export const CUSTOM_DECKS_KEY = 'pishani:custom-decks:v1'
const MAX_DECKS = 100
const MAX_TOTAL_BYTES = 2_000_000

type Backing = Pick<Storage, 'getItem' | 'setItem'>

// All browser writers cooperate under one origin-scoped lock. Fail closed
// rather than pretend a synchronous check/set pair is atomic across tabs.
export async function withDeckWrite<T>(write: () => T): Promise<T> {
  if (!navigator.locks) throw new Error('This browser does not support safe deck writes. Use an up-to-date browser over HTTPS.')
  return navigator.locks.request(CUSTOM_DECKS_KEY, write)
}

export function createCustomDeckStore(backing: Backing | null, reserved: ReadonlySet<string>, otherStale: () => boolean = () => false) {
  let all: Deck[] = []
  let decks: Deck[] = []
  let conflicts: Deck[] = []
  let snapshot: string | null = null
  let fatal: string | null = null
  const listeners = new Set<() => void>()

  function publish(next: Deck[]) {
    all = next
    decks = all.filter(d => !reserved.has(d.id))
    conflicts = all.filter(d => reserved.has(d.id))
  }

  function validate(input: unknown): Deck[] {
    if (!Array.isArray(input) || input.length > MAX_DECKS) throw new Error('Maximum 100 custom decks.')
    // A future built-in can reserve an old custom ID; keep that deck
    // recoverable, but never expose it through the playable lookup.
    const result = input.map(d => normalizeDeck(d, new Set<string>()))
    if (new Set(result.map(d => d.id)).size !== result.length) throw new Error('Duplicate deck IDs.')
    return result
  }

  try {
    if (!backing) throw new Error('Local storage is unavailable.')
    snapshot = backing.getItem(CUSTOM_DECKS_KEY)
    if (snapshot !== null) {
      if (new TextEncoder().encode(snapshot).length > MAX_TOTAL_BYTES) throw new Error('Storage exceeds 2 MB.')
      publish(validate(JSON.parse(snapshot)))
    }
  } catch {
    fatal = 'Custom deck storage is unavailable or damaged. Existing data has not been overwritten.'
  }

  function hasExternalChange() {
    try { return !!backing && backing.getItem(CUSTOM_DECKS_KEY) !== snapshot }
    catch { return true }
  }

  function commit(next: Deck[]) {
    if (fatal || !backing) throw new Error(fatal ?? 'Local storage is unavailable.')
    if (hasExternalChange() || otherStale()) throw new Error('Decks changed in another tab. Reload before making changes.')
    if (next.length > MAX_DECKS) throw new Error('Maximum 100 custom decks.')
    const raw = JSON.stringify(next)
    if (new TextEncoder().encode(raw).length > MAX_TOTAL_BYTES) throw new Error('Custom deck storage exceeds 2 MB.')
    try { backing.setItem(CUSTOM_DECKS_KEY, raw) } catch { throw new Error('Cannot save decks: local storage is full or unavailable.') }
    snapshot = raw
    publish(next)
    listeners.forEach(l => l())
  }

  return {
    get: () => decks,
    hasExternalChange,
    get conflicts() { return conflicts },
    get blocked() { return !!fatal },
    get error() { return fatal ?? (conflicts.length ? 'Some deck IDs now belong to built-in decks. Export the conflicting decks, change their IDs and import them again.' : null) },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    save(input: unknown, replace = false) {
      const deck = normalizeDeck(input, reserved)
      const existing = decks.some(d => d.id === deck.id)
      if (isInternalId(deck.id) && !existing) throw new Error('Reserved repository game ID.')
      if (existing && !replace) throw new Error('Confirm replacement first.')
      commit(existing ? all.map(d => d.id === deck.id ? deck : d) : [...all, deck])
    },
    remove(id: string) {
      if (all.some(d => d.id === id)) commit(all.filter(d => d.id !== id))
    },
  }
}

export function browserStorage(): Backing | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
