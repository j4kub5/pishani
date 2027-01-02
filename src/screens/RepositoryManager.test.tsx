import {act} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest'
import {RepositoryManager} from './RepositoryManager'
import {createRepoDeckStore,REPO_DECKS_KEY} from '../store/repoDeckStore'
import {createRepoSync} from '../store/repoSync'
import {parseSource,sourceKey} from '../data/repository/identity'
let host:HTMLDivElement,root:Root
const A='a'.repeat(40),B='b'.repeat(40),C='c'.repeat(40),deck={id:'pl',title:'Historia Polski',tag:'PL',blurb:'',words:['Łódź','Żółć']}
const json=(v:unknown)=>new Response(JSON.stringify(v))
beforeEach(()=>{(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals()})
function success(url:string|URL|Request){
 const u=String(url)
 if(u.includes('/branches/'))return json({commit:{sha:A,commit:{tree:{sha:B}}}})
 if(u.includes('/git/trees/'))return json({sha:B,truncated:false,tree:[{path:'decks',mode:'040000',type:'tree',sha:B},{path:'decks/pl.json',mode:'100644',type:'blob',sha:C,size:100}]})
 return json(deck)
}
async function fixture(initial:Record<string,string>={}){
 const m=new Map(Object.entries(initial)),local=new Set<string>()
 const cache=createRepoDeckStore({getItem:k=>m.get(k)??null,setItem:(k,v)=>{m.set(k,v)}},{reserved:new Set(),localIds:()=>local,localStale:()=>false});await cache.ready
 const get=vi.fn(async(u:string|URL|Request)=>success(u));let seq=0
 const lock=async<T,>(fn:()=>T)=>fn()
 const sync=createRepoSync({store:cache,reserved:new Set(),get,now:Date.now,safe:()=>true,online:()=>true,lock,token:()=>String(++seq)})
 async function render(canWrite=true,externalChange=false){await act(async()=>root.render(<RepositoryManager cache={cache} sync={sync} lock={lock} canWrite={canWrite} externalChange={externalChange}/>))}
 return {cache,get,sync,render,local}
}
function button(label:string,scope:ParentNode=host){const b=[...scope.querySelectorAll('button')].find(x=>x.textContent?.trim()===label);if(!b)throw Error('Missing button: '+label);return b}
function field(label:string){const l=[...host.querySelectorAll('label')].find(l=>l.textContent?.trim().startsWith(label));const x=l?.querySelector('input');if(!x)throw Error('Missing input: '+label);return x}
async function input(x:HTMLInputElement,value:string){await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(x,value);x.dispatchEvent(new Event('input',{bubbles:true}))})}
async function click(x:HTMLElement){await act(async()=>x.click())}
async function submit(){await act(async()=>host.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))}
async function waitFor(p:()=>boolean){for(let i=0;i<150;i++){if(p())return;await act(async()=>{await new Promise(r=>setTimeout(r,1))})}throw Error('condition not reached')}
async function add(h:Awaited<ReturnType<typeof fixture>>,name='owner/decks'){await input(field('GitHub repository'),name);await submit();await waitFor(()=>h.cache.get().sources.length>0&&!h.sync.getStatus().busy&&h.cache.get().sources[0].lastAttemptAt!==null)}
describe('repository manager UI',()=>{
 it('uses explicit defaults, warns about root, and adds/syncs only on submit',async()=>{
  const h=await fixture();await h.render()
  expect(field('Branch').value).toBe('main');expect(field('Directory').value).toBe('decks')
  await input(field('Directory'),'');expect(host.textContent).toMatch(/root/i);await input(field('Directory'),'decks')
  await input(field('GitHub repository'),'owner/decks');expect(h.get).not.toHaveBeenCalled()
  await submit();await waitFor(()=>h.cache.get().entries.length===1&&!h.sync.getStatus().busy)
  expect(host.textContent).toContain('Historia Polski');expect(host.textContent).toContain('owner/decks');expect(host.textContent).toMatch(/last successful/i)
  expect(host.textContent).toMatch(/1 added/i);expect(button('Sync now')).toBeTruthy();expect(button('Sync all')).toBeTruthy()
 })
 it('reports invalid input and retains failed first subscription for retry',async()=>{
  const h=await fixture();await h.render();await input(field('GitHub repository'),'https://evil.example/owner/decks');await submit()
  await waitFor(()=>!!host.querySelector('[role=alert]'));expect(h.get).not.toHaveBeenCalled();expect(h.cache.get().sources).toEqual([])
  h.get.mockImplementationOnce(async()=>new Response(null,{status:404}))
  await add(h);expect(h.cache.get().sources).toHaveLength(1);expect(h.cache.get().sources[0].failure?.kind).toBe('http')
  expect(host.textContent).toContain('404');await click(button('Sync now'));await waitFor(()=>h.cache.get().entries.length===1&&!h.sync.getStatus().busy)
  await input(field('GitHub repository'),'owner/decks');await submit();await waitFor(()=>/duplicate|overlap/i.test(host.textContent??''))
  expect(h.cache.get().sources).toHaveLength(1)
 })
 it('toggles auto-sync and preserves last successful date on failed manual refresh',async()=>{
  const h=await fixture();await h.render();await add(h)
  const last=h.cache.get().sources[0].lastSuccessAt
  const auto=field('Auto-sync');expect(auto.checked).toBe(true);await click(auto);await waitFor(()=>!h.cache.get().sources[0].auto)
  h.get.mockImplementationOnce(async()=>new Response(null,{status:500}));await click(button('Sync all'));await waitFor(()=>h.cache.get().sources[0].failure?.kind==='http'&&!h.sync.getStatus().busy)
  expect(h.cache.get().sources[0].lastSuccessAt).toBe(last);expect(h.cache.get().entries).toHaveLength(1);expect(host.textContent).toContain('500')
 })
 it('exports original JSON and disconnects/deletes only with confirmation; reconnect retains ID',async()=>{
  const h=await fixture();await h.render();await add(h)
  const id=h.cache.get().entries[0].gameId
  expect([...host.querySelectorAll('button')].some(x=>x.textContent==='Delete local copy')).toBe(false)
  let blob:Blob|undefined;vi.spyOn(URL,'createObjectURL').mockImplementation(b=>{blob=b as Blob;return 'blob:test'});vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  await click(button('Export JSON'));expect(JSON.parse(await blob!.text())).toEqual(deck)
  const confirm=vi.fn(()=>false);vi.stubGlobal('confirm',confirm)
  await click(button('Disconnect'));expect(h.cache.get().sources).toHaveLength(1)
  confirm.mockReturnValue(true);await click(button('Disconnect'));await waitFor(()=>h.cache.get().sources.length===0)
  expect(h.cache.playable()[0].gameId).toBe(id);expect(host.textContent).toContain('Disconnected')
  confirm.mockReturnValue(false);await click(button('Delete local copy'));expect(h.cache.get().entries).toHaveLength(1)
  await input(field('GitHub repository'),'owner/decks');await submit();expect(h.cache.get().sources).toEqual([])
  confirm.mockReturnValue(true);await add(h);expect(h.cache.get().entries[0].gameId).toBe(id)
  await click(button('Disconnect'));await waitFor(()=>h.cache.get().sources.length===0)
  await click(button('Delete local copy'));await waitFor(()=>h.cache.get().entries.length===0)
 })
 it('shows quarantine and preserves export; disables mutation on stale or unsupported locks',async()=>{
  const h=await fixture();await h.render();await add(h)
  h.local.add(h.cache.get().entries[0].gameId);await h.render(false)
  expect(host.textContent).toMatch(/conflict/i);expect(button('Export JSON').disabled).toBe(false);expect(button('Add & sync').disabled).toBe(true);expect(button('Sync now').disabled).toBe(true)
  await h.render(true,true);expect(button('Disconnect').disabled).toBe(true);expect(button('Export JSON').disabled).toBe(false)
 })
 it('allows corrupt raw cache recovery without overwriting it',async()=>{
  const h=await fixture({[REPO_DECKS_KEY]:'{broken'});await h.render()
  expect(button('Add & sync').disabled).toBe(true)
  let blob:Blob|undefined;vi.spyOn(URL,'createObjectURL').mockImplementation(b=>{blob=b as Blob;return 'blob:test'});vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  await click(button('Export recovery JSON'));expect(await blob!.text()).toBe('{broken')
 })
 it('shows missing status and backoff; retains entries and disables refresh',async()=>{
  const h=await fixture();await h.render();await add(h)
  await act(async()=>h.cache.commit({...h.cache.get(),entries:h.cache.get().entries.map(e=>({...e,status:'missing'})),retryNotBefore:Date.now()+60000}))
  expect(host.textContent).toContain('Removed from repo');expect(host.textContent).toMatch(/rate limit/i);expect(button('Sync now').disabled).toBe(true)
  expect(button('Export JSON').disabled).toBe(false)
 })
 it('supports multiple sources with independent stable keys',async()=>{
  const h=await fixture();await h.render();await add(h);await input(field('GitHub repository'),'owner/other');await submit();await waitFor(()=>h.cache.get().sources.length===2&&!h.sync.getStatus().busy&&h.cache.get().entries.length===2)
  expect(h.cache.get().sources[1].key).toBe(await sourceKey(parseSource('owner/other')));expect(h.cache.get().entries[0].gameId).not.toBe(h.cache.get().entries[1].gameId)
 })
})

describe('default Pishani Decks subscription',()=>{
 const toggle=()=>field('Pishani Decks')
 it('opts in with one click and retains identity through confirmed disconnect and reconnect',async()=>{
  const h=await fixture();await h.render()
  expect(toggle().checked).toBe(false)
  expect(h.cache.get().sources).toEqual([])
  expect(h.get).not.toHaveBeenCalled()
  await click(toggle());await waitFor(()=>h.cache.get().entries.length===1&&!h.sync.getStatus().busy)
  const s=h.cache.get().sources[0],id=h.cache.get().entries[0].gameId
  expect([s.owner,s.repo,s.branch,s.directory,s.auto]).toEqual(['j4kub5','pishani-decks','main','decks',true])
  expect(toggle().checked).toBe(true)
  const confirm=vi.fn(()=>false);vi.stubGlobal('confirm',confirm)
  await click(toggle());expect(h.cache.get().sources).toHaveLength(1);expect(toggle().checked).toBe(true)
  confirm.mockReturnValue(true)
  await click(toggle());await waitFor(()=>h.cache.get().sources.length===0)
  expect(toggle().checked).toBe(false);expect(h.cache.playable()[0].gameId).toBe(id)
  expect(h.cache.get().entries[0].status).toBe('disconnected')
  await click(toggle());await waitFor(()=>h.cache.get().entries[0].status==='active'&&!h.sync.getStatus().busy)
  expect(h.cache.get().sources).toHaveLength(1);expect(h.cache.get().entries[0].gameId).toBe(id)
 })
 it('recognizes an existing manual source without another request or duplicate',async()=>{
  const h=await fixture();await h.render();await add(h,'j4kub5/pishani-decks')
  expect(toggle().checked).toBe(true);expect(h.cache.get().sources).toHaveLength(1)
  await click(field('Auto-sync'));expect(toggle().checked).toBe(true)
  expect(h.cache.get().sources[0].auto).toBe(false)
  await h.render(false);expect(toggle().disabled).toBe(true)
  await h.render(true,true);expect(toggle().disabled).toBe(true)
 })
 it('uses the same source overlap safeguards',async()=>{
  const h=await fixture();const config=parseSource('j4kub5/pishani-decks','main','')
  h.cache.add(config,await sourceKey(config),false);await h.render()
  expect(toggle().checked).toBe(false)
  await click(toggle());await waitFor(()=>/duplicate|overlap/i.test(host.textContent??''))
  expect(h.cache.get().sources).toHaveLength(1);expect(h.get).not.toHaveBeenCalled()
 })
})
