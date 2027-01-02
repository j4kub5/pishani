import { describe, expect, it, vi } from 'vitest'
import { normalizeDeck, parseDeck, deckFromText, serializeDeck, fetchDeck } from './customDecks'
import { createCustomDeckStore, withDeckWrite } from '../store/customDeckStore'
import { createStore } from '../store/storage'
const deck = { id: 'polska', title: 'Polska', tag: '', blurb: '', words: ['Łódź', 'Żółć'] }
const reserved = new Set(['mix', 'movies-hi', 'gk'])
const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
}
describe('custom decks', () => {
  it('round-trips Unicode and normalizes blanks and exact duplicates', () => {
    const d = normalizeDeck({ ...deck, words: [' Łódź ', '', 'Żółć', 'Łódź'] }, reserved)
    expect(d.words).toEqual(['Łódź', 'Żółć'])
    expect(parseDeck(serializeDeck(d), reserved)).toEqual(deck)
  })
  it.each(['mix', 'movies-hi', 'gk', '__proto__', 'constructor', 'quiz:foo'])('rejects reserved id %s', id => {
    expect(() => normalizeDeck({ ...deck, id }, reserved)).toThrow()
  })
  it('rejects malformed JSON, invalid types, empty words and oversized input', () => {
    expect(() => parseDeck('{', reserved)).toThrow()
    for (const words of [[], [' '], [42], ['x'.repeat(201)]]) expect(() => normalizeDeck({ ...deck, words }, reserved)).toThrow()
    expect(() => normalizeDeck({ ...deck, tag: 42 }, reserved)).toThrow()
    expect(() => parseDeck(' '.repeat(1_000_001), reserved)).toThrow()
  })
  it('strips flags and sections from imported decks', () => {
    expect(normalizeDeck({ ...deck, quizOnly: true, beta: true, sections: [deck] }, reserved)).toEqual(deck)
  })
  it('creates independent stable ids from pasted text', () => {
    const a = deckFromText('Test', '', '', ' A\r\n B\n A', reserved)
    const b = deckFromText('Test', '', '', ' A\n B', reserved)
    expect(a.words).toEqual(['A', 'B'])
    expect(a.id).not.toBe(b.id)
  })
  it('imports HTTPS JSON and rejects invalid URLs and HTTP failures', async () => {
    const get = async () => new Response(JSON.stringify(deck))
    await expect(fetchDeck('https://raw.githubusercontent.com/example/decks/main/pl.json', reserved, get)).resolves.toEqual(deck)
    await expect(fetchDeck('http://example.com/deck.json', reserved, get)).rejects.toThrow()
    await expect(fetchDeck('https://example.com/deck.json', reserved, async () => new Response('', { status: 404 }))).rejects.toThrow()
  })
  it('persists, notifies, requires explicit replacement and removes', () => {
    const backing = memory()
    const s = createCustomDeckStore(backing, reserved)
    let notifications = 0
    s.subscribe(() => notifications++)
    s.save(deck)
    expect(notifications).toBe(1)
    expect(createCustomDeckStore(backing, reserved).get()).toEqual([deck])
    expect(() => s.save({ ...deck, title: 'New' })).toThrow()
    expect(s.get()).toEqual([deck])
    s.save({ ...deck, title: 'New' }, true)
    expect(s.get()[0].title).toBe('New')
    s.remove(deck.id)
    expect(createCustomDeckStore(backing, reserved).get()).toEqual([])
  })
  it('does not claim persistence or mutate state after a failed write', () => {
    const s = createCustomDeckStore({ getItem: () => null, setItem: () => { throw Error('quota') } }, reserved)
    expect(() => s.save(deck)).toThrow()
    expect(s.get()).toEqual([])
  })
  it('reports damaged storage and protects it from silent overwrite', () => {
    const backing = memory()
    backing.setItem('pishani:custom-decks:v1', '{')
    const s = createCustomDeckStore(backing, reserved)
    expect(s.error).toBeTruthy()
    expect(() => s.save(deck)).toThrow()
    expect(backing.getItem('pishani:custom-decks:v1')).toBe('{')
  })
})

describe('review regressions', () => {
  it('does not overwrite decks from a second store with a stale snapshot', () => {
    const backing = memory()
    const a = createCustomDeckStore(backing, reserved)
    const b = createCustomDeckStore(backing, reserved)
    a.save(deck)
    expect(() => b.save({ ...deck, id: 'filmy' })).toThrow(/changed|reload|conflict/i)
    expect(createCustomDeckStore(backing, reserved).get()).toEqual([deck])
  })
  it('rejects stale replacement and removal without losing another tab’s changes', () => {
    const backing = memory()
    const a = createCustomDeckStore(backing, reserved)
    a.save(deck)
    const b = createCustomDeckStore(backing, reserved)
    a.save({ ...deck, title: 'Updated' }, true)
    expect(() => b.remove(deck.id)).toThrow(/changed|reload|conflict/i)
    expect(() => b.save({ ...deck, title: 'Old' }, true)).toThrow(/changed|reload|conflict/i)
    expect(createCustomDeckStore(backing, reserved).get()[0].title).toBe('Updated')
  })
  it('keeps unaffected decks usable if upstream reserves a previously valid ID', () => {
    const backing = memory()
    const a = createCustomDeckStore(backing, reserved)
    a.save(deck)
    a.save({ ...deck, id: 'filmy' })
    const b = createCustomDeckStore(backing, new Set([...reserved, deck.id]))
    expect(b.get().map(d => d.id)).toEqual(['filmy'])
    expect(b.error).toBeTruthy()
    expect(() => b.save({ ...deck, id: 'third' })).not.toThrow()
    expect(createCustomDeckStore(backing, reserved).get().map(d => d.id)).toEqual(['polska', 'filmy', 'third'])
  })
  it('reports invalid UTF-8 separately from network failure', async () => {
    await expect(fetchDeck('https://example.com/deck.json', reserved, async () =>
      new Response(new Uint8Array([0xff, 0xfe])))).rejects.toThrow(/UTF-8/i)
  })
  it('cancels a response body rejected by its declared size', async () => {
    let cancelled = false
    const response = new Response(new ReadableStream({ cancel() { cancelled = true } }),
      { headers: { 'content-length': '1000001' } })
    await expect(fetchDeck('https://example.com/deck.json', reserved, async () => response)).rejects.toThrow(/1 MB/)
    expect(cancelled).toBe(true)
  })
  it('rejects a streamed body over the byte limit without content-length', async () => {
    let cancelled = false
    const response = new Response(new ReadableStream({
      start(c) { c.enqueue(new Uint8Array(1_000_001)) },
      cancel() { cancelled = true },
    }))
    await expect(fetchDeck('https://example.com/deck.json', reserved, async () => response)).rejects.toThrow(/1 MB/)
    expect(cancelled).toBe(true)
  })
  it('reports a timed-out fetch', async () => {
    vi.useFakeTimers()
    try {
      const result = fetchDeck('https://example.com/deck.json', reserved, (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        }))
      const assertion = expect(result).rejects.toThrow(/timed out/i)
      await vi.advanceTimersByTimeAsync(15_000)
      await assertion
    } finally { vi.useRealTimers() }
  })
})

describe('safe writes and statistics', () => {
  it('reports an external change without invalidating the active in-memory deck', () => {
    const backing = memory()
    const a = createCustomDeckStore(backing, reserved)
    a.save(deck)
    const b = createCustomDeckStore(backing, reserved)
    b.remove(deck.id)
    expect(a.hasExternalChange()).toBe(true)
    expect(a.get()).toEqual([deck])
  })
  it('retains the conflicting deck for explicit recovery and never exposes it as playable', () => {
    const backing = memory()
    createCustomDeckStore(backing, reserved).save(deck)
    const s = createCustomDeckStore(backing, new Set([...reserved, deck.id]))
    expect(s.conflicts).toEqual([deck])
    expect(s.get()).toEqual([])
    expect(s.blocked).toBe(false)
    s.remove(deck.id)
    expect(createCustomDeckStore(backing, reserved).get()).toEqual([])
  })
  it('reports failure to persist a seen-word reset without losing the live state', () => {
    const s = createStore({ getItem: () => null, setItem: () => { throw Error('quota') } })
    expect(s.setSeen('polska', Array.from({ length: 10_000 }, (_, i) => 'word' + i))).toBe(false)
    expect(s.setSeen('polska', [])).toBe(false)
    expect(s.get().seen.polska).toEqual([])
  })
  it('refuses to write without a browser lock', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'locks')
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
    try {
      const write = vi.fn()
      await expect(withDeckWrite(write)).rejects.toThrow(/safe deck writes/i)
      expect(write).not.toHaveBeenCalled()
    } finally {
      if (original) Object.defineProperty(navigator, 'locks', original)
      else Reflect.deleteProperty(navigator, 'locks')
    }
  })
})

it('reports ordinary forbidden third-party HTTPS imports as HTTP errors, not GitHub rate limits',async()=>{
  await expect(fetchDeck('https://example.com/deck.json',new Set(),async()=>new Response(null,{status:403}))).rejects.toThrow('Download failed (HTTP 403).')
})
