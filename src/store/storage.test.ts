import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, HISTORY_LIMIT, STORAGE_NAME, createStore, parse } from './storage'

function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('storage', () => {
  it('falls back to defaults on garbage or a foreign version', () => {
    expect(parse('{not json').settings).toEqual(DEFAULT_SETTINGS)
    expect(parse('{"v":7}').settings).toEqual(DEFAULT_SETTINGS)
    expect(parse('{"v":0,"settings":{"seconds":999,"mode":"x","theme":"neon"}}').settings).toEqual(
      DEFAULT_SETTINGS,
    )
    // A v0.1.0 save has no theme field at all — it should pick up the default.
    expect(parse('{"v":0,"settings":{"mode":"swipe"}}').settings.theme).toBe('system')
    // …and the quiz settings that arrived in v0.3.
    // 30 s was a valid choice before v0.4 — it falls back rather than breaking.
    const old = parse('{"v":0,"settings":{"mode":"quiz","quizSeconds":30,"quizStyle":"essay"}}').settings
    expect(old.mode).toBe('quiz')
    expect(old.quizSeconds).toBe(15)
    expect(old.quizStyle).toBe('mcq')
    expect(old.quizCount).toBe(10)
    expect(old.quizPlayers).toBe('group')
  })

  it('survives a restart', () => {
    const backing = memory()
    const a = createStore(backing)
    a.updateSettings({ mode: 'swipe', seconds: 90 })
    const b = createStore(backing)
    expect(b.get().settings.mode).toBe('swipe')
    expect(b.get().settings.seconds).toBe(90)
    expect(backing.m.has(STORAGE_NAME)).toBe(true)
  })

  it('tracks best score, history and seen words', () => {
    const s = createStore(memory())
    const rec = { deckId: 'cities', mode: 'tilt' as const, seconds: 60, shown: 3, at: 1 }
    const shown = [
      { word: 'Pune', verdict: 'correct' as const },
      { word: 'Oslo', verdict: 'pass' as const },
    ]
    expect(s.recordRound({ ...rec, score: 5 }, shown)).toBe(true)
    expect(s.recordRound({ ...rec, score: 3 }, shown)).toBe(false)
    expect(s.get().best.cities).toBe(5)
    expect(s.get().seen.cities).toEqual(['Pune', 'Oslo'])
    for (let i = 0; i < 30; i++) s.recordRound({ ...rec, score: 0 }, [])
    expect(s.get().history).toHaveLength(HISTORY_LIMIT)
  })

  it('keeps working when storage throws (private mode)', () => {
    const s = createStore({
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
    })
    s.updateSettings({ sound: false })
    expect(s.get().settings.sound).toBe(false)
  })
})

it('defaults original shelves to hidden for fresh, old or malformed settings and persists explicit choices', () => {
  expect(parse(null).settings.showBuiltInDecks).toBe(false)
  expect(parse('{"v":0,"settings":{"mode":"swipe"}}').settings.showBuiltInDecks).toBe(false)
  expect(parse('{"v":0,"settings":{"showBuiltInQuizzes":"false"}}').settings.showBuiltInDecks).toBe(false)
  const backing = memory()
  const a = createStore(backing)
  a.recordRound({deckId:'cities',mode:'swipe',seconds:60,shown:1,score:1,at:42},[{word:'Oslo',verdict:'correct'}])
  a.updateSettings({showBuiltInDecks:true})
  const restored = createStore(backing).get()
  expect(restored.settings.showBuiltInDecks).toBe(true)
  expect(restored.best.cities).toBe(1)
  expect(restored.seen.cities).toEqual(['Oslo'])
  expect(restored.history).toHaveLength(1)
})

it('migrates the old quiz visibility setting; the explicit new setting wins',()=>{
  expect(parse('{"v":0,"settings":{"showBuiltInQuizzes":false}}').settings.showBuiltInDecks).toBe(false)
  expect(parse('{"v":0,"settings":{"showBuiltInQuizzes":true,"showBuiltInDecks":false}}').settings.showBuiltInDecks).toBe(false)
  expect(parse('{"v":0,"settings":{"showBuiltInQuizzes":false,"showBuiltInDecks":true}}').settings.showBuiltInDecks).toBe(true)
  expect(parse('{"v":0,"settings":{"showBuiltInDecks":"false"}}').settings.showBuiltInDecks).toBe(false)
  expect(parse('{"v":0,"settings":{"showBuiltInQuizzes":true}}').settings.showBuiltInDecks).toBe(true)
})

it('defaults to Classic, migrates legacy control, and remembers each format independently',()=>{
 const b=memory()
 b.setItem(STORAGE_NAME,JSON.stringify({v:0,settings:{mode:'swipe',seconds:90},best:{cities:12},history:[],seen:{cities:['Oslo']}}))
 const a=createStore(b)
 expect(a.get().settings).toMatchObject({gameFormat:'classic',classicControl:'swipe',czolkoControl:'tilt',czolkoSeconds:30,seconds:90})
 a.updateSettings({gameFormat:'czolko',mode:'tilt',czolkoSeconds:15})
 a.updateSettings({gameFormat:'classic'})
 expect(createStore(b).get().settings).toMatchObject({gameFormat:'classic',classicControl:'swipe',czolkoControl:'tilt',czolkoSeconds:15,seconds:90})
 expect(parse('{"v":0,"settings":{"gameFormat":"wrong","czolkoSeconds":99}}').settings).toMatchObject({gameFormat:'classic',czolkoSeconds:30})
})
it('keeps Czółko records separate while sharing seen words and history',()=>{
 const b=memory(),s=createStore(b)
 const rec={deckId:'cities',mode:'swipe' as const,seconds:30,score:12,shown:15,at:1}
 s.recordRound(rec,[{word:'Oslo',verdict:'correct'}])
 expect(s.recordRound({...rec,format:'czolko',score:2,shown:3,at:2},[{word:'Rome',verdict:'timeout'}])).toBe(true)
 const saved=createStore(b).get()
 expect(saved.best.cities).toBe(12)
 expect(saved.czolkoBest.cities).toBe(2)
 expect(saved.seen.cities).toEqual(['Oslo','Rome'])
 expect(saved.history[0]).toMatchObject({format:'czolko',score:2})
 expect(saved.history[1].format??'classic').toBe('classic')
 s.resetStats();expect(s.get().czolkoBest).toEqual({})
})


it('migrates and persists progressive tilt haptics independently of master vibration', () => {
  expect(parse(null).settings.progressiveTiltHaptics).toBe(true)
  expect(parse('{"v":0,"settings":{"vibration":false}}').settings).toMatchObject({vibration:false,progressiveTiltHaptics:true})
  expect(parse('{"v":0,"settings":{"progressiveTiltHaptics":"false"}}').settings.progressiveTiltHaptics).toBe(true)
  const b=memory(); const s=createStore(b)
  s.updateSettings({progressiveTiltHaptics:false}); s.updateSettings({vibration:false}); s.updateSettings({vibration:true})
  expect(createStore(b).get().settings.progressiveTiltHaptics).toBe(false)
})
