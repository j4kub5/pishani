import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { Home } from './Home'
import { customDeckStore, repoDeckStore, reservedDeckIds, deckById, MIX } from '../data'
import { sourceKey, gameId, parseSource } from '../data/repository/identity'
import type { Entry } from '../data/repository/types'
import { store } from '../store/storage'
import { hasQuiz, quizFor } from '../data/quiz'

const sha = 'a'.repeat(40)
const settings = store.get().settings
const baseline = repoDeckStore.get()
const mix = [...MIX.words]
let host: HTMLDivElement, root: Root
const excluded = new Set<string>()
async function entry(repo:string,id:string,title:string,status:Entry['status']='active'):Promise<Entry>{
  const config=parseSource(repo)
  const key=await sourceKey(config)
  return {config,sourceKey:key,gameId:await gameId(key,id),deck:{id,title,tag:'PL',blurb:'',words:['Łódź','Żółć']},path:'decks/'+id+'.json',blobSha:sha,lastSeenCommit:sha,status}
}
async function seed(entries:Entry[]){
  for(const e of entries) if(e.status!=='disconnected'&&!repoDeckStore.get().sources.some(s=>s.key===e.sourceKey))repoDeckStore.add(e.config,e.sourceKey,false)
  repoDeckStore.commit({...repoDeckStore.get(),entries})
}
async function render(start=vi.fn()){
  await act(async()=>root.render(<Home onStart={start} onSettings={()=>{}} onManageDecks={()=>{}}/>))
  return start
}
const shelf=()=>host.querySelector('section[aria-label="My decks"]')!
const card=(title:string)=>[...shelf().querySelectorAll('button')].find(b=>b.querySelector('.deck-title')?.textContent===title)!
beforeEach(async()=>{
  ;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
  await repoDeckStore.ready
  host=document.createElement('div');document.body.appendChild(host);root=createRoot(host)
})
afterEach(async()=>{
  await act(async()=>root.unmount());host.remove()
  for(const id of excluded)reservedDeckIds.delete(id);excluded.clear()
  repoDeckStore.commit(baseline)
  for(const d of customDeckStore.get())customDeckStore.remove(d.id)
  store.updateSettings(settings)
})
it('groups repositories below local decks and before built-ins, including retained copies',async()=>{
  const a=await entry('alice/one','one','Repo one')
  const b=await entry('bob/two','one','Repo two','missing')
  const c=await entry('carol/three','three','Repo three','disconnected')
  const x=await entry('alice/one','hidden','Hidden collision')
  reservedDeckIds.add(x.gameId);excluded.add(x.gameId)
  customDeckStore.save({id:'local-home',title:'Local',tag:'PL',blurb:'',words:['A']})
  await seed([a,b,c,x]);await render()
  expect(host.querySelector('main.home > .shelf, main.home > .mix-row')).toBe(shelf())
  expect(card('Local')).toBeTruthy()
  expect(card('Repo one').textContent).toContain('2 cards')
  expect(card('Repo one').textContent).toContain('alice/one')
  expect(card('Repo two').textContent).toContain('Removed from repo')
  expect(card('Repo three').textContent).toContain('Disconnected')
  expect(card('Hidden collision')).toBeUndefined()
  expect([...shelf().querySelectorAll('.repo-shelf')]).toHaveLength(3)
  expect(card('Local').compareDocumentPosition(card('Repo one')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(MIX.words).toEqual(mix)
})
it.each(['active','missing','disconnected'] as const)('starts a word round with the stable internal id for %s decks',async(status)=>{
  const e=await entry('alice/one','polish','Polish words',status)
  await seed([e]);store.updateSettings({mode:'quiz',setupSeen:true})
  const start=await render()
  await act(async()=>card('Polish words').click())
  expect(host.querySelector('[role=dialog]')?.textContent).toContain('Polish words')
  const button=[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Start →')!
  await act(async()=>button.click())
  expect(start.mock.calls[0][0].deckId).toBe(e.gameId)
  expect(start.mock.calls[0][0].mode).toMatch(/^(tilt|swipe)$/)
  expect(deckById(e.gameId)?.words).toEqual(['Łódź','Żółć'])
  expect(hasQuiz(e.gameId)).toBe(false)
})

it('derives MIX from all visible playable decks, deduplicates words and follows live changes',async()=>{
 const a=await entry('alice/one','one','Repo one')
 const b=await entry('bob/two','two','Repo two','missing')
 const c=await entry('carol/three','three','Repo three','disconnected')
 const x=await entry('alice/one','hidden','Hidden collision')
 b.deck={...b.deck,words:['Żółć','MISSING-WORD']}
 c.deck={...c.deck,words:['DETACHED-WORD']}
 x.deck={...x.deck,words:['COLLISION-WORD']}
 reservedDeckIds.add(x.gameId);excluded.add(x.gameId)
 customDeckStore.save({id:'local-mix-test',title:'Local',tag:'PL',blurb:'',words:['Łódź','LOCAL-WORD']})
 await seed([a,b,c,x]);store.updateSettings({showBuiltInDecks:false,mode:'quiz',setupSeen:true})
 const start=await render()
 expect(deckById('mix')?.words).toEqual(['Łódź','LOCAL-WORD','Żółć','MISSING-WORD','DETACHED-WORD'])
 expect(host.querySelector('[aria-label="Film & TV"]')).toBeNull()
 expect(card('Repo three')).toBeTruthy()
 expect(hasQuiz('mix')).toBe(false);expect(quizFor('mix')).toEqual([])
 await act(async()=>host.querySelector<HTMLButtonElement>('.mix-row button')!.click())
 expect(host.textContent).not.toContain('Start quiz')
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Start →')!.click())
 expect(start.mock.calls[0][0]).toMatchObject({deckId:'mix',mode:expect.stringMatching(/^(tilt|swipe)$/)})
 await act(async()=>{customDeckStore.remove('local-mix-test');repoDeckStore.commit({...repoDeckStore.get(),entries:[{...a,deck:{...a.deck,words:['UPDATED-WORD']}},b,c,x]})})
 expect(deckById('mix')?.words).toEqual(['UPDATED-WORD','Żółć','MISSING-WORD','DETACHED-WORD'])
 await act(async()=>store.updateSettings({showBuiltInDecks:true}))
 expect(deckById('mix')?.words).toEqual([...new Set([...mix,'UPDATED-WORD','Żółć','MISSING-WORD','DETACHED-WORD'])])
 expect(host.querySelector('[aria-label="Film & TV"]')).not.toBeNull()
 expect(MIX.words).toEqual(mix)
})
