import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { customDeckStore, playableCustomDeck } from '../data'
import { store, DEFAULT_SETTINGS, createStore } from '../store/storage'
import { SetupSheet } from './SetupSheet'
import { Round } from './Round'
import type { RoundSpec } from '../App'

// Model a phone, but keep the actual motion transport and tilt detector.
vi.mock('../lib/platform', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/platform')>(),
  canTilt: true, isTouch: true,
}))
const deck = { id:'tilt-regression',title:'Tilt test',tag:'PL',blurb:'',words:['A','B','C'] }
let host:HTMLDivElement,root:Root
const render = async (node:React.ReactNode) => {await act(async()=>root.render(node))}
const click = async (el:HTMLElement) => {await act(async()=>el.click())}
function button(label:string){
 const el=[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()===label||b.querySelector('b')?.textContent===label)
 if(!el)throw Error('Missing '+label)
 return el
}
const advance=async(ms:number)=>{await act(async()=>{await vi.advanceTimersByTimeAsync(ms)})}
function motion(z:number){
 const e=new Event('devicemotion') as Event & {accelerationIncludingGravity:{x:number;y:number;z:number};acceleration:null}
 e.accelerationIncludingGravity={x:9.81,y:0,z};e.acceleration=null
 Object.defineProperty(e,'timeStamp',{value:performance.now()})
 window.dispatchEvent(e)
}
beforeEach(()=>{
 ;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
 store.updateSettings(DEFAULT_SETTINGS)
 customDeckStore.save(deck)
 host=document.createElement('div');document.body.appendChild(host);root=createRoot(host)
 vi.stubGlobal('GravitySensor',undefined)
})
afterEach(async()=>{
 await act(async()=>root.unmount());host.remove();customDeckStore.remove(deck.id)
 store.updateSettings(DEFAULT_SETTINGS);vi.useRealTimers();vi.unstubAllGlobals()
})
it.each(['classic','czolko'] as const)('keeps explicitly selected Tilt when switching to %s during the same setup',async target=>{
 const initial=target==='classic'?'czolko':'classic'
 store.updateSettings({gameFormat:initial,mode:'swipe',classicControl:'swipe',czolkoControl:'swipe',setupSeen:true})
 const start=vi.fn()
 await render(<SetupSheet deck={playableCustomDeck(deck)} label="01" onClose={()=>{}} onStart={start}/>)
 await click(button('Swipe'));await click(button('Tilt'))
 await click(button(target==='classic'?'Classic':'Czółko'))
 await click(button('30'));await click(button('Start →'))
 expect(start.mock.calls[0][0]).toMatchObject({format:target,mode:'tilt'})
 expect(createStore(localStorage).get().settings[target==='classic'?'classicControl':'czolkoControl']).toBe('tilt')
})
it.each(['classic','czolko'] as const)('live Tilt sensors control %s with no manual buttons',async format=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 store.updateSettings({sound:false,vibration:false})
 const spec:RoundSpec={deckId:deck.id,mode:'tilt',seconds:30,format}
 await render(<Round spec={spec} onQuit={()=>{}} onDone={()=>{}}/>)
 await act(async()=>motion(0))
 await click(host.querySelector<HTMLElement>('.stage')!)
 await advance(3000)
 expect(host.querySelector('.manual')).toBeNull()
 for(let i=0;i<5;i++){await act(async()=>motion(-15));await advance(50)}
 expect(host.querySelector('.tally b')?.textContent).toBe('1')
})
it('keeps the remembered control of the new format when no control was explicitly selected in this setup',async()=>{
 store.updateSettings({gameFormat:'classic',mode:'tilt',classicControl:'tilt',czolkoControl:'swipe',setupSeen:true})
 const start=vi.fn()
 await render(<SetupSheet deck={playableCustomDeck(deck)} label="01" onClose={()=>{}} onStart={start}/>)
 await click(button('Classic'));await click(button('Czółko'));await click(button('30'));await click(button('Start →'))
 expect(start.mock.calls[0][0]).toMatchObject({format:'czolko',mode:'swipe'})
})
it('still exposes manual controls when no tilt readings arrive',async()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 await render(<Round spec={{deckId:deck.id,mode:'tilt',seconds:30}} onQuit={()=>{}} onDone={()=>{}}/>)
 await advance(1800)
 expect(host.textContent).toContain('No motion sensor found')
 await click(host.querySelector<HTMLElement>('.stage')!);await advance(3000)
 expect(host.querySelector('.manual')).not.toBeNull()
})


it.each(['classic','czolko'] as const)('progressive haptics in %s precede and never replace the verdict', async format => {
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 const vibrate=vi.fn(()=>true); Object.defineProperty(navigator,'vibrate',{configurable:true,value:vibrate})
 try {
  store.updateSettings({sound:false,vibration:true})
  await render(<Round spec={{deckId:deck.id,mode:'tilt',seconds:30,format}} onQuit={()=>{}} onDone={()=>{}}/>)
  await act(async()=>motion(0)); await click(host.querySelector<HTMLElement>('.stage')!); await advance(3100)
  vibrate.mockClear()
  for(let i=0;i<4;i++){await act(async()=>motion(-3));await advance(80)}
  expect(vibrate.mock.calls.length).toBeGreaterThan(0)
  expect(host.querySelector('.tally b')?.textContent).toBe('0')
  for(let i=0;i<5;i++){await act(async()=>motion(-15));await advance(50)}
  expect(host.querySelector('.tally b')?.textContent).toBe('1')
  expect(vibrate).toHaveBeenLastCalledWith(45)
 } finally {Reflect.deleteProperty(navigator,'vibrate')}
})


it.each([{vibration:false,progressiveTiltHaptics:true},{vibration:true,progressiveTiltHaptics:false}])('either vibration setting suppresses guidance: %o', async prefs => {
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
 const vibrate=vi.fn(()=>true); Object.defineProperty(navigator,'vibrate',{configurable:true,value:vibrate})
 try {
  store.updateSettings({sound:false,...prefs})
  await render(<Round spec={{deckId:deck.id,mode:'tilt',seconds:30}} onQuit={()=>{}} onDone={()=>{}}/>)
  await act(async()=>motion(0)); await click(host.querySelector<HTMLElement>('.stage')!); await advance(3100)
  vibrate.mockClear()
  for(let i=0;i<4;i++){await act(async()=>motion(3));await advance(80)}
  expect(vibrate).not.toHaveBeenCalled()
  for(let i=0;i<5;i++){await act(async()=>motion(15));await advance(50)}
  if(prefs.vibration) expect(vibrate).toHaveBeenLastCalledWith([20,50,20])
  else expect(vibrate).not.toHaveBeenCalled()
 } finally {Reflect.deleteProperty(navigator,'vibrate')}
})

it('Classic rejects an answer after the absolute deadline even before the next timer tick',async()=>{
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','setInterval','clearInterval','performance']})
  store.updateSettings({sound:false,vibration:false})
  const done=vi.fn()
  await render(<Round spec={{deckId:deck.id,mode:'swipe',seconds:30,format:'classic'}} onQuit={()=>{}} onDone={done}/>)
  await click(host.querySelector<HTMLElement>('.stage')!);await advance(3000)
  const now=vi.spyOn(performance,'now').mockReturnValue(performance.now()+30001)
  try{
    await act(async()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'})))
    expect(host.querySelector('.tally b')?.textContent).toBe('0')
    expect(host.querySelector('.flood.timeup')).not.toBeNull()
    await advance(1500)
    expect(done).toHaveBeenCalledWith([],false)
  }finally{now.mockRestore()}
})
