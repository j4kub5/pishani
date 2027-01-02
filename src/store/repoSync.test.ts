import {describe,it,expect,vi} from 'vitest'
import {createRepoSync,HOUR,LEASE,DEADLINE} from './repoSync'
import {createRepoDeckStore,REPO_DECKS_KEY} from './repoDeckStore'
import {parseSource,sourceKey} from '../data/repository/identity'
const A='a'.repeat(40),B='b'.repeat(40),C='c'.repeat(40)
const json=(v:unknown)=>new Response(JSON.stringify(v))
const deck={id:'pl',title:'Polska',tag:'',blurb:'',words:['Łódź']}
function memory(){
  const data=new Map([['pishani:v0','stats'],['pishani:custom-decks:v1','local']])
  return {getItem:(k:string)=>data.get(k)??null,setItem:vi.fn((k:string,v:string)=>{data.set(k,v)})}
}
function success(url:string|URL|Request){
  const u=String(url)
  if(u.includes('/branches/'))return json({commit:{sha:A,commit:{tree:{sha:B}}}})
  if(u.includes('/git/trees/'))return json({sha:B,truncated:false,tree:[{path:'decks',mode:'040000',type:'tree',sha:B},{path:'decks/pl.json',mode:'100644',type:'blob',sha:C,size:100}]})
  return json(deck)
}
async function harness(){
  const backing=memory(),localStale={value:false},clock={now:1000000},online={value:true},safe={value:true}
  const opts={reserved:new Set<string>(),localIds:()=>new Set<string>(),localStale:()=>localStale.value}
  const store=createRepoDeckStore(backing,opts);await store.ready
  async function add(name='one',auto=true){const c=parseSource('owner/'+name);const k=await sourceKey(c);store.add(c,k,auto);return {c,k}}
  const a=await add()
  const get=vi.fn(async(url:string|URL|Request)=>success(url))
  let seq=0
  const deps={store,reserved:opts.reserved,get,now:()=>clock.now,safe:()=>safe.value,online:()=>online.value,lock:async<T>(fn:()=>T)=>fn(),token:()=>String(++seq)}
  return {backing,store,opts,a,add,get,clock,online,safe,localStale,deps,sync:createRepoSync(deps)}
}
function deferred<T>(){let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r});return {promise,resolve}}
async function waitFor(p:()=>boolean){for(let i=0;i<100;i++){if(p())return;await new Promise(r=>setTimeout(r,1))}throw Error('condition not reached')}
describe('repository sync coordinator',()=>{
  it('persists lease before network, publishes complete snapshot and throttles hourly across reload',async()=>{
    const h=await harness()
    h.get.mockImplementation(async u=>{
      const s=h.store.get().sources[0];expect(s.lease?.token).toBeTruthy();expect(s.lastAttemptAt).toBe(h.clock.now)
      return success(u)
    })
    expect(await h.sync.syncOne(h.a.k)).toBe('synced')
    expect(h.store.playable()[0].deck).toEqual(deck);expect(h.store.get().sources[0]).toMatchObject({lastSuccessfulCommit:A,lastSuccessAt:h.clock.now,lease:null,failure:null,summary:{added:1}})
    const count=h.get.mock.calls.length;h.clock.now+=HOUR-1
    const store=createRepoDeckStore(h.backing,h.opts);await store.ready
    const re=createRepoSync({...h.deps,store})
    expect(await re.syncOne(h.a.k)).toBe('skipped');expect(h.get.mock.calls).toHaveLength(count)
    h.clock.now++;h.get.mockImplementation(async u=>success(u));expect(await re.syncOne(h.a.k)).toBe('synced');expect(h.get.mock.calls).toHaveLength(count+1)
    expect(h.backing.getItem('pishani:v0')).toBe('stats');expect(h.backing.getItem('pishani:custom-decks:v1')).toBe('local')
  })
  it('skips automatic opt-out, offline, unsafe, stale or blocked and permits manual opt-out',async()=>{
    const h=await harness();h.store.setAuto(h.a.k,false)
    expect(await h.sync.syncOne(h.a.k)).toBe('skipped')
    h.online.value=false;expect(await h.sync.syncOne(h.a.k,true)).toBe('skipped');h.online.value=true
    h.safe.value=false;expect(await h.sync.syncOne(h.a.k,true)).toBe('skipped');h.safe.value=true
    h.localStale.value=true;expect(await h.sync.syncOne(h.a.k,true)).not.toBe('synced');h.localStale.value=false
    expect(h.get).not.toHaveBeenCalled()
    expect(await h.sync.syncOne(h.a.k,true)).toBe('synced')
    const blocked=createRepoDeckStore(null,h.opts);await blocked.ready
    expect(await createRepoSync({...h.deps,store:blocked}).syncOne(h.a.k,true)).toBe('skipped')
  })
  it('prevents concurrent same-tab and cross-tab claims, permits expired manual lease',async()=>{
    const h=await harness(),d=deferred<Response>()
    h.get.mockImplementationOnce(()=>d.promise)
    const work=h.sync.syncOne(h.a.k,true);await waitFor(()=>h.get.mock.calls.length===1)
    expect(h.sync.getStatus().busy).toBe(true);expect(await h.sync.syncOne(h.a.k,true)).toBe('skipped')
    await h.sync.syncAll(true);expect(h.get).toHaveBeenCalledTimes(1)
    const other=createRepoDeckStore(h.backing,h.opts);await other.ready
    const sync=createRepoSync({...h.deps,store:other})
    expect(await sync.syncOne(h.a.k,true)).toBe('skipped')
    h.sync.cancel();expect(await work).toBe('cancelled');d.resolve(success('https://example.com/branches/main'))
    const fresh=createRepoDeckStore(h.backing,h.opts);await fresh.ready
    fresh.commit({...fresh.get(),sources:fresh.get().sources.map(s=>({...s,lease:{token:'expired',expiresAt:h.clock.now+LEASE}}))})
    const r=createRepoSync({...h.deps,store:fresh})
    expect(await r.syncOne(h.a.k,true)).toBe('skipped');h.clock.now+=LEASE+1
    expect(await r.syncOne(h.a.k,true)).toBe('synced')
  })
  it('does not auto retry after clock rollback and permits manual re-anchor',async()=>{
    const h=await harness()
    h.store.commit({...h.store.get(),sources:h.store.get().sources.map(s=>({...s,lastAttemptAt:h.clock.now+HOUR,lease:{token:'old',expiresAt:h.clock.now+HOUR+LEASE}}))})
    expect(await h.sync.syncOne(h.a.k)).toBe('skipped')
    expect(await h.sync.syncOne(h.a.k,true)).toBe('synced')
    expect(h.store.get().sources[0].lastAttemptAt).toBe(h.clock.now)
  })
  it('drops late response after disconnect and reconnect',async()=>{
    const h=await harness(),d=deferred<Response>();h.get.mockImplementationOnce(()=>d.promise)
    const work=h.sync.syncOne(h.a.k,true);await waitFor(()=>h.get.mock.calls.length===1)
    h.store.disconnect(h.a.k);h.store.add(h.a.c,h.a.k,true)
    d.resolve(success('https://example.com/branches/main'))
    expect(await work).not.toBe('synced');expect(h.store.get().entries).toEqual([]);expect(h.store.get().sources[0].lastSuccessfulCommit).toBeNull()
  })
  it('drops writes when another tab updates the raw cache during network',async()=>{
    const h=await harness(),d=deferred<Response>();h.get.mockImplementationOnce(()=>d.promise)
    const work=h.sync.syncOne(h.a.k,true);await waitFor(()=>h.get.mock.calls.length===1)
    const other=createRepoDeckStore(h.backing,h.opts);await other.ready;other.setAuto(h.a.k,false);const raw=h.backing.getItem(REPO_DECKS_KEY)
    d.resolve(success('https://example.com/branches/main'))
    expect(await work).not.toBe('synced');expect(h.backing.getItem(REPO_DECKS_KEY)).toBe(raw)
    expect(h.store.hasExternalChange()).toBe(true)
  })
  it('rejects a result after safe view disappears and keeps previous cached data',async()=>{
    const h=await harness();expect(await h.sync.syncOne(h.a.k,true)).toBe('synced')
    const old=h.store.get().entries, d=deferred<Response>();h.get.mockImplementationOnce(()=>d.promise)
    const work=h.sync.syncOne(h.a.k,true);await waitFor(()=>h.get.mock.calls.length===4)
    h.safe.value=false;d.resolve(success('https://example.com/branches/main'))
    expect(await work).toBe('cancelled');expect(h.store.get().entries).toEqual(old);expect(h.store.get().sources[0].lease).toBeNull()
  })
  it('cancels whole attempt at 90 seconds across individually timely requests',async()=>{
    const h=await harness();h.get.mockImplementation(async u=>{
      await new Promise(r=>setTimeout(r,14000))
      if(String(u).includes('/git/trees/'))return json({sha:B,truncated:false,tree:[{path:'decks',mode:'040000',type:'tree',sha:B},...Array.from({length:8},(_,i)=>({path:'decks/'+i+'.json',mode:'100644',type:'blob',sha:C,size:100}))]})
      if(String(u).includes('raw.githubusercontent'))return json({...deck,id:'deck-'+String(u).split('/').pop()!.replace('.json','')})
      return success(u)
    })
    vi.useFakeTimers()
    try{
      const work=h.sync.syncOne(h.a.k,true)
      await vi.advanceTimersByTimeAsync(DEADLINE)
      expect(await work).toBe('failed');expect(h.store.get().sources[0].failure?.kind).toBe('timeout');expect(h.store.get().sources[0].lease).toBeNull()
    }finally{vi.useRealTimers()}
  })
  it('preserves previous successful snapshot and throttles failed automatic attempt',async()=>{
    const h=await harness();await h.sync.syncOne(h.a.k,true);const prior=h.store.get()
    h.clock.now+=10;h.get.mockImplementationOnce(async()=>new Response(null,{status:404}))
    expect(await h.sync.syncOne(h.a.k,true)).toBe('failed')
    expect(h.store.get().entries).toEqual(prior.entries);expect(h.store.get().sources[0]).toMatchObject({lastSuccessfulCommit:A,lastSuccessAt:prior.sources[0].lastSuccessAt,lastAttemptAt:h.clock.now,failure:{kind:'http'}})
    expect(await h.sync.syncOne(h.a.k)).toBe('skipped')
    h.get.mockClear();expect(await h.sync.syncOne(h.a.k,true)).toBe('synced');expect(h.get.mock.calls.length).toBeGreaterThan(1)
  })
  it('continues independent sources after ordinary failure but stops at global rate limit',async()=>{
    const h=await harness(),b=await h.add('two')
    h.get.mockImplementationOnce(async()=>new Response(null,{status:404}))
    await h.sync.syncAll(true);expect(h.store.get().sources[0].failure?.kind).toBe('http');expect(h.store.get().sources[1].lastSuccessfulCommit).toBe(A)
    h.get.mockClear();h.get.mockImplementationOnce(async()=>new Response(null,{status:429,headers:{'retry-after':'120'}}))
    await h.sync.syncAll(true);expect(h.get).toHaveBeenCalledTimes(1);expect(h.store.get().retryNotBefore).toBeGreaterThan(h.clock.now)
    expect(await h.sync.syncOne(b.k,true)).toBe('skipped');expect(h.get).toHaveBeenCalledTimes(1)
  })
  it('still stops all requests at a rate limit when persisting backoff fails',async()=>{
    const h=await harness(),b=await h.add('two')
    h.get.mockImplementationOnce(async()=>{
      h.backing.setItem.mockImplementationOnce(()=>{throw Error('quota')})
      return new Response(null,{status:429,headers:{'retry-after':'120'}})
    })
    await h.sync.syncAll(true)
    expect(h.get).toHaveBeenCalledTimes(1)
    expect(await h.sync.syncOne(b.k,true)).toBe('skipped')
    expect(h.get).toHaveBeenCalledTimes(1)
  })
  it('does not claim success when the final cache write fails',async()=>{
    const h=await harness()
    h.get.mockImplementation(async u=>{if(String(u).includes('raw.githubusercontent'))h.backing.setItem.mockImplementationOnce(()=>{throw Error('quota')});return success(u)})
    expect(await h.sync.syncOne(h.a.k,true)).toBe('failed')
    expect(h.store.get().entries).toEqual([]);expect(h.store.get().sources[0].lastSuccessfulCommit).toBeNull();expect(h.sync.getStatus().failure?.kind).toBe('storage')
  })
})
