import {act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest'
import {useRepoSync,type LifecycleDeps,type SyncView} from './useRepoSync'
import {createRepoDeckStore} from './repoDeckStore'
import {parseSource,sourceKey} from '../data/repository/identity'
import {HOUR} from './repoSync'
import {Home} from '../screens/Home'
import {customDeckStore} from '../data'
let host:HTMLDivElement,root:Root
let sync:ReturnType<typeof useRepoSync>
beforeEach(()=>{(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks()})
const A='a'.repeat(40),B='b'.repeat(40),C='c'.repeat(40),deck={id:'life',title:'Local cache',tag:'',blurb:'',words:['Łódź']}
function json(v:unknown){return new Response(JSON.stringify(v))}
function response(u:string){return u.includes('/branches/')?json({commit:{sha:A,commit:{tree:{sha:B}}}}):u.includes('/git/trees/')?json({sha:B,truncated:false,tree:[{type:'tree',mode:'040000',path:'decks',sha:B},{type:'blob',mode:'100644',path:'decks/life.json',sha:C,size:100}]}):json(deck)}
async function fixture(){
 const m=new Map<string,string>();const store=createRepoDeckStore({getItem:k=>m.get(k)??null,setItem:(k,v)=>{m.set(k,v)}},{reserved:new Set(),localIds:()=>new Set(),localStale:()=>false});await store.ready
 const c=parseSource('owner/life'),key=await sourceKey(c);store.add(c,key,true)
 let seq=0;const env={now:1000,online:true,visible:true,canWrite:true}
 const get=vi.fn(async (u:string|URL|Request)=>response(String(u)))
 const deps:LifecycleDeps={store,reserved:new Set(),get,now:()=>env.now,online:()=>env.online,visible:()=>env.visible,canWrite:()=>env.canWrite,lock:async<T,>(fn:()=>T)=>fn(),token:()=>String(++seq)}
 return {deps,store,key,env,get}
}
function Harness({view,deps}:{view:SyncView;deps:LifecycleDeps}){
 sync=useRepoSync(view,deps)
 return <div>Cached UI<button onClick={()=>sync.suspend()}>Suspend</button><button onClick={()=>void sync.syncOne(deps.store.get().sources[0].key,true)}>Manual</button></div>
}
async function render(view:SyncView,deps:LifecycleDeps){await act(async()=>root.render(<Harness view={view} deps={deps}/>))}
async function waitFor(p:()=>boolean){for(let i=0;i<100;i++){if(p())return;await act(async()=>{await new Promise(r=>setTimeout(r,1))})}throw Error('condition not reached')}
async function event(name:string,target:EventTarget=window){await act(async()=>{target.dispatchEvent(new Event(name))})}
describe('safe foreground lifecycle',()=>{
 it('starts on visible Home without blocking UI, suppresses duplicate events and cancels on suspension',async()=>{
  const h=await fixture();let resolve!:(r:Response)=>void
  h.get.mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
  await render({view:'home',setupOpen:false},h.deps)
  expect(host.textContent).toContain('Cached UI');await waitFor(()=>h.get.mock.calls.length===1)
  await event('online');await event('visibilitychange',document);expect(h.get).toHaveBeenCalledTimes(1)
  await act(async()=>{host.querySelector('button')!.click()})
  await render({view:'home',setupOpen:true},h.deps)
  resolve(response('https://example.com/branches/main'))
  await waitFor(()=>!sync.getStatus().busy);expect(h.store.get().entries).toEqual([])
  expect(h.get).toHaveBeenCalledTimes(1)
  await render({view:'unsafe',setupOpen:false},h.deps)
  h.env.now+=HOUR;await event('online');expect(h.get).toHaveBeenCalledTimes(1)
  await render({view:'home',setupOpen:false},h.deps);await waitFor(()=>h.store.get().entries.length===1)
 })
 it('starts only when foreground and online and safe writes supported',async()=>{
  const h=await fixture();h.env.visible=false
  await render({view:'home',setupOpen:false},h.deps);expect(h.get).not.toHaveBeenCalled()
  h.env.visible=true;h.env.online=false;await event('visibilitychange',document);expect(h.get).not.toHaveBeenCalled()
  h.env.online=true;h.env.canWrite=false;await event('online');expect(h.get).not.toHaveBeenCalled()
  h.env.canWrite=true;await event('online');await waitFor(()=>h.store.get().entries.length===1)
 })
 it('allows manual sync in manager even with auto disabled; removes event handlers on unmount',async()=>{
  const h=await fixture();h.store.setAuto(h.key,false)
  await render({view:'deckManager',setupOpen:false},h.deps);expect(h.get).not.toHaveBeenCalled()
  await act(async()=>{host.querySelectorAll('button')[1].click()});await waitFor(()=>h.store.get().entries.length===1)
  const count=h.get.mock.calls.length;await act(async()=>root.render(null));h.env.now+=HOUR
  h.store.setAuto(h.key,true);await event('online');expect(h.get).toHaveBeenCalledTimes(count)
 })
 it('Home signals opening and closing setup at the click boundary',async()=>{
  const d={...deck,id:'lifecycle-local'};customDeckStore.save(d)
  try{
   const opened=vi.fn()
   await act(async()=>root.render(<Home onStart={()=>{}} onSettings={()=>{}} onManageDecks={()=>{}} onSetupOpenChange={opened}/>))
   const button=[...host.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Local cache, ')!
   await act(async()=>button.click());expect(opened).toHaveBeenLastCalledWith(true)
   const close=[...host.querySelectorAll('button')].find(x=>/close/i.test(x.getAttribute('aria-label')??''))!
   await act(async()=>close.click());expect(opened).toHaveBeenLastCalledWith(false)
  }finally{customDeckStore.remove(d.id)}
 })
})
