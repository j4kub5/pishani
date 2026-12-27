import { describe, expect, it, afterEach } from 'vitest'
import { customDeckStore, deckById, DECKS, MIX, SECTIONS, QUIZ_ONLY } from '.'
import { hasQuiz } from './quiz'
import { buildQueue } from '../game/shuffle'
import { answer, currentWord, startRound, score } from '../game/round'
import { store } from '../store/storage'

const deck = { id: 'custom-integration-test', title: 'Test', tag: 'Polska', blurb: '', words: ['Łódź'] }
afterEach(() => { customDeckStore.remove(deck.id) })
describe('custom deck game integration', () => {
  it('resolves a custom deck for regular rounds without creating a quiz', () => {
    customDeckStore.save(deck)
    expect(deckById(deck.id)?.words).toEqual(['Łódź'])
    expect(hasQuiz(deck.id)).toBe(false)
    const round = startRound(buildQueue(deckById(deck.id)!.words, []).queue)
    expect(currentWord(round)).toBe('Łódź')
    const done = answer(round, 'correct')
    expect(score(done.answers)).toBe(1)
    expect(currentWord(done)).toBeUndefined()
  })
  it('cannot overwrite built-in or section IDs and leaves original MIX intact', () => {
    for (const d of [...DECKS, ...SECTIONS, ...QUIZ_ONLY, MIX]) {
      expect(() => customDeckStore.save({ ...deck, id: d.id })).toThrow()
    }
    expect(deckById(MIX.id)).toEqual(MIX)
  })
  it('keeps custom decks when statistics are reset', () => {
    customDeckStore.save(deck)
    store.resetStats()
    expect(deckById(deck.id)?.title).toBe('Test')
    customDeckStore.remove(deck.id)
    expect(deckById(deck.id)).toBeUndefined()
  })
})
