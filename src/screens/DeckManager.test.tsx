import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { customDeckStore, playableCustomDeck } from '../data'
import { store, createStore, STORAGE_NAME } from '../store/storage'
import { App } from '../App'
import { DeckManager } from './DeckManager'
import { Home } from './Home'
import { SetupSheet } from './SetupSheet'
import { Round } from './Round'
import { Results } from './Results'

const deck = { id: 'review-ui-test', title: 'Polskie filmy', tag: 'PL', blurb: '', words: ['Łódź', 'Żółć'] }
let host: HTMLDivElement
let root: Root
let originalLocks: PropertyDescriptor | undefined
const originalSettings = store.get().settings

function button(text: string, scope: ParentNode = host) {
  const match = [...scope.querySelectorAll('button')].find(b => b.textContent?.trim() === text)
  if (!match) throw new Error('Missing button: ' + text)
  return match
}
async function click(element: HTMLElement) { await act(async () => { element.click() }) }
async function render(node: React.ReactNode) { await act(async () => root.render(node)) }
async function submit() {
  await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
}
async function input(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks')
  Object.defineProperty(navigator, 'locks', { configurable: true, value: {
    request: async (_name: string, callback: () => unknown) => callback(),
  } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  for (const d of customDeckStore.get()) customDeckStore.remove(d.id)
  store.updateSettings(originalSettings)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks)
  else Reflect.deleteProperty(navigator, 'locks')
})

describe('Deck Manager UI', () => {
  it.each([false, true])('places My decks before all built-in decks (has custom deck: %s)', async (hasDeck) => {
    if (hasDeck) customDeckStore.save(deck)
    await render(<Home onStart={() => {}} onSettings={() => {}} onManageDecks={() => {}} />)
    const firstDeckGroup = host.querySelector('main.home > .shelf, main.home > .mix-row')
    expect(firstDeckGroup?.getAttribute('aria-label')).toBe('My decks')
    expect(firstDeckGroup?.textContent).toContain('Add / manage decks')
  })

  it('shows the word count on the regular custom slab and opens the manager', async () => {
    customDeckStore.save(deck)
    await render(<App />)
    const shelf = host.querySelector('section[aria-label="My decks"]')!
    expect(shelf.textContent).toContain('2 cards')
    const manage = [...shelf.querySelectorAll('button')].find(b => b.textContent?.includes('Add / manage decks'))!
    await click(manage)
    expect(host.querySelector('h1')?.textContent).toBe('My decks.')
    await click(button('← Decks'))
    expect(host.querySelector('section[aria-label="My decks"]')).not.toBeNull()
  })
  it('creates a deck from pasted text', async () => {
    await render(<DeckManager onBack={() => {}} />)
    await click(button('Text'))
    await input(host.querySelector('input')!, 'Polska')
    await input(host.querySelector('textarea')!, 'Łódź\nŻółć\nŁódź')
    await submit()
    expect(customDeckStore.get()[0]?.title).toBe('Polska')
    expect(customDeckStore.get()[0]?.words).toEqual(['Łódź', 'Żółć'])
  })
  it('imports a real File and preserves the original when replacement is cancelled', async () => {
    customDeckStore.save(deck)
    await render(<DeckManager onBack={() => {}} />)
    const file = new File([JSON.stringify({ ...deck, title: 'New' })], 'deck.json', { type: 'application/json' })
    const picker = host.querySelector('input[type=file]')!
    Object.defineProperty(picker, 'files', { configurable: true, value: [file] })
    await act(async () => picker.dispatchEvent(new Event('change', { bubbles: true })))
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    await submit()
    expect(customDeckStore.get()).toEqual([deck])
    expect(host.querySelector('[role=status]')?.textContent).toContain('cancelled')
    confirm.mockReturnValue(true)
    await submit()
    expect(customDeckStore.get()[0]?.title).toBe('New')
  })
  it('imports a JSON URL and does not delete without confirmation', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(deck)))
    await render(<DeckManager onBack={() => {}} />)
    await click(button('URL'))
    await input(host.querySelector('input[type=url]')!, 'https://example.com/deck.json')
    await submit()
    expect(customDeckStore.get()).toEqual([deck])
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    await click(button('Delete'))
    expect(customDeckStore.get()).toEqual([deck])
    confirm.mockReturnValue(true)
    await click(button('Delete'))
    expect(customDeckStore.get()).toEqual([])
  })

  it('preserves newer unrelated stats when deleting a custom deck from a stale tab', async () => {
    customDeckStore.save(deck)
    store.setSeen(deck.id, ['Łódź'])
    const otherTab = createStore(localStorage)
    otherTab.recordRound({ deckId: 'actions', mode: 'swipe', seconds: 60, score: 7, shown: 7, at: 42 }, [])
    otherTab.updateSettings({ seconds: 90 })
    const before = localStorage.getItem(STORAGE_NAME)
    try {
      await render(<DeckManager onBack={() => {}} />)
      vi.stubGlobal('confirm', () => true)
      await click(button('Delete'))
      expect(customDeckStore.get()).toEqual([])
      expect(localStorage.getItem(STORAGE_NAME)).toBe(before)
      expect(host.querySelector('[role=status]')?.textContent).toContain('Seen-word reset could not be saved')
    } finally {
      // Restore this test's storage baseline without relying on the other tab.
      store.updateSettings(originalSettings)
    }
  })
  it('exports JSON containing the original Unicode words', async () => {
    customDeckStore.save(deck)
    await render(<DeckManager onBack={() => {}} />)
    let blob: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation(value => { blob = value as Blob; return 'blob:test' })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await click(button('Export JSON'))
    expect(JSON.parse(await blob!.text())).toEqual(deck)
  })
  it('falls back to a word mode when saved preference is quiz', async () => {
    store.updateSettings({ mode: 'quiz', setupSeen: true })
    const start = vi.fn()
    await render(<SetupSheet deck={playableCustomDeck(deck)} label="01" onClose={() => {}} onStart={start} />)
    expect(host.textContent).not.toContain('Start quiz')
    await click(button('Start →'))
    expect(start.mock.calls[0]?.[0].mode).toMatch(/^(tilt|swipe)$/)
    expect(start.mock.calls[0]?.[0].deckId).toBe(deck.id)
  })
  it('shows a long custom title and tag without changing built-in labels', async () => {
    customDeckStore.save({ ...deck, title: 'A'.repeat(100), tag: 'B'.repeat(60) })
    await render(<Home onStart={() => {}} onSettings={() => {}} onManageDecks={() => {}} />)
    const shelf = host.querySelector('section[aria-label="My decks"]')!
    const slab = shelf.querySelector('button')!
    expect(slab.textContent).toContain('A'.repeat(100))
    expect(slab.textContent).toContain('B'.repeat(60))
    expect(slab.textContent).toContain('2 cards')
  })
})

it('hides and restores all original shelves without hiding local decks or nonempty MIX', async () => {
  store.updateSettings({showBuiltInDecks:true})
  customDeckStore.save(deck)
  await render(<App />)
  expect(host.querySelector('[aria-label="Quizmaster only"]')).not.toBeNull()
  await click(host.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!)
  const off=host.querySelector('[aria-label="Show built-in decks"] button:nth-child(2)') as HTMLButtonElement
  expect(off).not.toBeNull()
  await click(off)
  await click(button('← Decks'))
  expect(host.querySelector('[aria-label="Quizmaster only"]')).toBeNull()
  expect(host.querySelector('[aria-label="My decks"]')).not.toBeNull()
  expect(host.querySelector('.mix-row')).not.toBeNull()
  for(const label of ['Film & TV','Stars','Places','Food & brands','Wild cards']) expect(host.querySelector('[aria-label="'+label+'"]')).toBeNull()
  expect(host.querySelector('[aria-label="My decks"]')?.textContent).toContain(deck.title)
  expect(createStore(localStorage).get().settings.showBuiltInDecks).toBe(false)
  await click(host.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!)
  await click(host.querySelector<HTMLButtonElement>('[aria-label="Show built-in decks"] button:first-child')!)
  await click(button('← Decks'))
  expect(host.querySelector('[aria-label="Quizmaster only"]')).not.toBeNull()
})

it('omits MIX when original decks are hidden and no local or remote words exist', async()=>{
  store.updateSettings({showBuiltInDecks:false})
  await render(<Home onStart={()=>{}} onSettings={()=>{}} onManageDecks={()=>{}}/>)
  expect(host.querySelector('.mix-row')).toBeNull()
  expect(host.querySelector('[aria-label="My decks"]')).not.toBeNull()
  await act(async()=>{customDeckStore.save(deck)})
  expect(host.querySelector('.mix-row')).not.toBeNull()
  await act(async()=>{customDeckStore.remove(deck.id)})
  expect(host.querySelector('.mix-row')).toBeNull()
})

it('snapshots a MIX round and renews its exhausted visible shuffle cycle without discarding hidden seen words',async()=>{
  const before=store.get()
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
  try {
    customDeckStore.save({...deck,words:['FIRST','SECOND']})
    store.updateSettings({showBuiltInDecks:false,sound:false,vibration:false})
    store.setSeen('mix',['HIDDEN','FIRST','SECOND'])
    const spec={deckId:'mix',mode:'swipe' as const,seconds:1}
    const done=vi.fn()
    await render(<Round spec={spec} onQuit={()=>{}} onDone={done}/>)
    // Simulate a pool update after mounting; the round's initial queue must stay unchanged.
    await act(async()=>{customDeckStore.save({...deck,words:['REPLACED']},true)})
    await click(host.querySelector<HTMLElement>('.stage')!)
    await act(async()=>{await vi.advanceTimersByTimeAsync(3000)})
    const word=host.querySelector('.fit-text')?.textContent
    expect(['FIRST','SECOND']).toContain(word)
    await click(button('Correct'))
    await act(async()=>{await vi.advanceTimersByTimeAsync(2600)})
    expect(done).toHaveBeenCalledTimes(1)
    expect(store.get().seen.mix).toEqual(['HIDDEN',word])
    expect(store.get().history[0]).toMatchObject({deckId:'mix',score:1})
  }finally{
    await render(null)
    vi.useRealTimers()
    store.setSeen('mix',before.seen.mix??[])
  }
})

it('offers remembered word formats and separate per-card time in setup',async()=>{
 store.updateSettings({gameFormat:'classic',mode:'swipe',seconds:90,setupSeen:true})
 const start=vi.fn()
 await render(<SetupSheet deck={playableCustomDeck(deck)} label="01" onClose={()=>{}} onStart={start}/>)
 await click(button('Classic'))
 await click([...host.querySelectorAll('button')].find(b=>b.querySelector('b')?.textContent==='Czółko')!)
 expect(host.textContent).toContain('Time per card')
 const tile=[...host.querySelectorAll('button')].find(b=>b.querySelector('b')?.textContent==='15')!
 await click(tile);await click(button('Start →'))
 expect(start.mock.calls[0][0]).toMatchObject({format:'czolko',seconds:15,mode:'swipe'})
 expect(createStore(localStorage).get().settings).toMatchObject({gameFormat:'czolko',czolkoSeconds:15,seconds:90})
})
it('Czółko short round records timeout once and restarts a full clock after feedback',async()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 try {
  customDeckStore.save({...deck,words:['A','B','C']})
  store.updateSettings({sound:false,vibration:false})
  const done=vi.fn(),spec={deckId:deck.id,mode:'swipe' as const,seconds:10,format:'czolko' as const}
  await render(<Round spec={spec} onQuit={()=>{}} onDone={done}/>)
  await click(host.querySelector<HTMLElement>('.stage')!)
  await act(async()=>{await vi.advanceTimersByTimeAsync(3000)})
  expect(host.querySelector('.word-index')?.textContent).toContain('01/03')
  await act(async()=>{await vi.advanceTimersByTimeAsync(10000)})
  expect(host.querySelector('.flood-word')?.textContent).toBe('Timeout')
  await click(button('Correct'))
  await act(async()=>{await vi.advanceTimersByTimeAsync(420)})
  expect(host.querySelector('.timer')?.textContent).toBe('0:10')
  expect(host.querySelector('.word-index')?.textContent).toContain('02/03')
  await click(button('Correct'));await click(button('Pass'))
  await act(async()=>{await vi.advanceTimersByTimeAsync(420)})
  await click(button('Pass'));await act(async()=>{await vi.advanceTimersByTimeAsync(1920)})
  expect(done).toHaveBeenCalledTimes(1)
  const answers=done.mock.calls[0][0]
  expect(answers.map((a:{verdict:string})=>a.verdict)).toEqual(['timeout','correct','pass'])
  expect(new Set(answers.map((a:{word:string})=>a.word)).size).toBe(3)
  expect(store.get().history[0]).toMatchObject({format:'czolko',score:1,shown:3})
 }finally{await render(null);vi.useRealTimers()}
})
it('Czółko caps a larger deck at ten unique cards',async()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 try{
  customDeckStore.save({...deck,words:Array.from({length:12},(_,i)=>'Card '+i)})
  store.updateSettings({sound:false,vibration:false})
  const done=vi.fn()
  await render(<Round spec={{deckId:deck.id,mode:'swipe',seconds:30,format:'czolko'}} onQuit={()=>{}} onDone={done}/>)
  await click(host.querySelector<HTMLElement>('.stage')!)
  await act(async()=>{await vi.advanceTimersByTimeAsync(3000)})
  for(let i=0;i<10;i++){
   await click(button('Correct'));await act(async()=>{await vi.advanceTimersByTimeAsync(420)})
  }
  await act(async()=>{await vi.advanceTimersByTimeAsync(1500)})
  expect(done).toHaveBeenCalledTimes(1)
  expect(done.mock.calls[0][0]).toHaveLength(10)
  expect(new Set(done.mock.calls[0][0].map((a:{word:string})=>a.word)).size).toBe(10)
 }finally{await render(null);vi.useRealTimers()}
})
it('shows distinct Timeout and Pass results for Czółko',async()=>{
 customDeckStore.save(deck)
 await render(<Results spec={{deckId:deck.id,mode:'swipe',seconds:30,format:'czolko'}} answers={[{word:'A',verdict:'correct'},{word:'B',verdict:'pass'},{word:'C',verdict:'timeout'}]} isBest onAgain={()=>{}} onHome={()=>{}}/>)
 expect(host.querySelector('.big-score')?.textContent).toBe('1/3')
 expect(host.textContent).toContain('1 passed')
 expect(host.textContent).toContain('1 timeout')
 expect(host.querySelector('.word-list li.timeout')).not.toBeNull()
})

it('Czółko does not let a swipe started on an expired card answer the next card',async()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 try{
  customDeckStore.save({...deck,words:['A','B']})
  store.updateSettings({sound:false,vibration:false})
  const done=vi.fn()
  await render(<Round spec={{deckId:deck.id,mode:'swipe',seconds:10,format:'czolko'}} onQuit={()=>{}} onDone={done}/>)
  await click(host.querySelector<HTMLElement>('.stage')!)
  await act(async()=>{await vi.advanceTimersByTimeAsync(12900)})
  const stage=host.querySelector<HTMLElement>('.stage.play')!
  // MouseEvent carries the same coordinates as a pointer event in jsdom.
  await act(async()=>{stage.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,clientX:50,clientY:20}))})
  await act(async()=>{await vi.advanceTimersByTimeAsync(520)})
  expect(host.querySelector('.word-index')?.textContent).toContain('02/02')
  await act(async()=>{stage.dispatchEvent(new MouseEvent('pointerup',{bubbles:true,clientX:50,clientY:150}))})
  expect(host.querySelector('.flood')).toBeNull()
  await click(button('Pass'));await act(async()=>{await vi.advanceTimersByTimeAsync(1920)})
  expect(done.mock.calls[0][0].map((a:{verdict:string})=>a.verdict)).toEqual(['timeout','pass'])
 }finally{await render(null);vi.useRealTimers()}
})

it('Classic starts a fresh persisted shuffle cycle after a fully seen deck',async()=>{
 const before=store.get().seen[deck.id]??[]
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 try{
  customDeckStore.save({...deck,words:['FIRST','SECOND']})
  store.updateSettings({sound:false,vibration:false})
  store.setSeen(deck.id,['FIRST','SECOND'])
  const done=vi.fn()
  await render(<Round spec={{deckId:deck.id,mode:'swipe',seconds:1}} onQuit={()=>{}} onDone={done}/>)
  await click(host.querySelector<HTMLElement>('.stage')!)
  await act(async()=>{await vi.advanceTimersByTimeAsync(3000)})
  const word=host.querySelector('.fit-text')?.textContent
  await click(button('Correct'))
  await act(async()=>{await vi.advanceTimersByTimeAsync(2600)})
  expect(done).toHaveBeenCalledTimes(1)
  expect(store.get().seen[deck.id]).toEqual([word])
 }finally{await render(null);vi.useRealTimers();store.setSeen(deck.id,before)}
})
