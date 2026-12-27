import { describe, expect, it } from 'vitest'
import { normalizeDeck, parseDeck, deckFromText, serializeDeck, fetchDeck } from './customDecks'
import { createCustomDeckStore } from '../store/customDeckStore'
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
