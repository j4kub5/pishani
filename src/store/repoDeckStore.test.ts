import { describe, expect, it, vi } from 'vitest'
import { parseSource, sourceKey, gameId, DEFAULT_REPOSITORY } from '../data/repository/identity'
import type { Entry, Envelope } from '../data/repository/types'
import { createRepoDeckStore, emptyEnvelope, REPO_DECKS_KEY } from './repoDeckStore'
const sha = 'a'.repeat(40)
const opts = () => ({ reserved: new Set<string>(), localIds: () => new Set<string>(), localStale: () => false })
function backing(initial: Record<string,string> = {}) {
  const map = new Map(Object.entries(initial))
  return { getItem: (k:string) => map.get(k) ?? null, setItem: vi.fn((k:string,v:string) => {map.set(k,v)}) }
}
async function fixture(name='one') {
  const config = parseSource('owner/'+name)
  const key = await sourceKey(config)
  const entry: Entry = {sourceKey:key,config,gameId:await gameId(key,'pl'),deck:{id:'pl',title:'Polska',tag:'PL',blurb:'',words:['Łódź']},path:'decks/pl.json',blobSha:sha,lastSeenCommit:sha,status:'active'}
  return {config,key,entry}
}
async function populated(b=backing()) {
  const s=createRepoDeckStore(b,opts()); await s.ready
  const a=await fixture();s.add(a.config,a.key,true)
  s.commit({...s.get(),entries:[a.entry]})
  return {s,b,a}
}
describe('repository cache',()=>{
  it('persists independent sources and auto preferences without touching old stores',async()=>{
    const b=backing({'pishani:v0':'stats','pishani:custom-decks:v1':'local'})
    const s=createRepoDeckStore(b,opts());await s.ready
    expect(s.get()).toEqual(emptyEnvelope());expect(b.setItem).not.toHaveBeenCalled()
    const a=await fixture(),c=await fixture('two')
    s.add(a.config,a.key,true);s.add(c.config,c.key,false);s.setAuto(a.key,false)
    const re=createRepoDeckStore(b,opts());await re.ready
    expect(re.get()).toEqual(s.get());expect(re.get().sources.map(x=>x.auto)).toEqual([false,false])
    expect(b.getItem('pishani:v0')).toBe('stats');expect(b.getItem('pishani:custom-decks:v1')).toBe('local')
    expect(b.setItem.mock.calls.every(c=>c[0]===REPO_DECKS_KEY)).toBe(true)
  })
  it('rejects duplicate or overlapping sources and the eleventh source',async()=>{
    const b=backing(),s=createRepoDeckStore(b,opts());await s.ready
    const a=await fixture();s.add(a.config,a.key,true)
    expect(()=>s.add(a.config,a.key,true)).toThrow(/duplicate|overlap/i)
    const nested={...a.config,directory:'decks/nested'};const key=await sourceKey(nested)
    expect(()=>s.add(nested,key,true)).toThrow(/overlap/i)
    for(let n=1;n<10;n++){const f=await fixture('r'+n);s.add(f.config,f.key,true)}
    const f=await fixture('eleven');expect(()=>s.add(f.config,f.key,true)).toThrow(/10/)
    expect(s.get().sources).toHaveLength(10)
  })
  it('disconnects without deleting; reconnects only explicitly and forces full scan',async()=>{
    const {s,a}=await populated()
    s.commit({...s.get(),sources:s.get().sources.map(x=>({...x,lastSuccessAt:10,lastSuccessfulCommit:sha,lease:{token:'t',expiresAt:120010}}))})
    expect(()=>s.deleteDetached(a.entry.gameId)).toThrow()
    s.disconnect(a.key);expect(s.get().sources).toEqual([])
    expect(s.playable()[0]).toEqual({...a.entry,status:'disconnected'})
    expect(()=>s.add(a.config,a.key,true)).toThrow(/reconnect/i)
    s.add(a.config,a.key,true,true)
    expect(s.get().sources[0]).toMatchObject({key:a.key,lastSuccessfulCommit:null,lease:null})
    expect(s.get().entries[0].status).toBe('disconnected')
    s.disconnect(a.key);s.deleteDetached(a.entry.gameId);expect(s.get().entries).toEqual([])
  })
  it('keeps the prior snapshot on quota failure and publishes only persisted changes',async()=>{
    const {s,b,a}=await populated();const previous=s.get();const raw=b.getItem(REPO_DECKS_KEY);const listener=vi.fn();s.subscribe(listener)
    b.setItem.mockImplementationOnce(()=>{throw new Error('quota')})
    expect(()=>s.setAuto(a.key,false)).toThrow(/storage|save/i);expect(s.get()).toBe(previous);expect(b.getItem(REPO_DECKS_KEY)).toBe(raw);expect(listener).not.toHaveBeenCalled()
    s.setAuto(a.key,false);expect(listener).toHaveBeenCalledTimes(1);expect(JSON.parse(b.getItem(REPO_DECKS_KEY)!)).toEqual(s.get())
  })
  it('prevents stale tab and stale local writes',async()=>{
    const b=backing(),a=createRepoDeckStore(b,opts()),c=createRepoDeckStore(b,opts());await Promise.all([a.ready,c.ready])
    const f=await fixture();a.add(f.config,f.key,true);const raw=b.getItem(REPO_DECKS_KEY)
    expect(c.hasExternalChange()).toBe(true);expect(()=>c.add(f.config,f.key,true)).toThrow(/reload/i);expect(b.getItem(REPO_DECKS_KEY)).toBe(raw)
    const d=createRepoDeckStore(b,{...opts(),localStale:()=>true});await d.ready;expect(()=>d.setAuto(f.key,false)).toThrow(/reload/i)
  })
  it('quarantines internal collisions but preserves portable entries and independent IDs',async()=>{
    const b=backing(),local=new Set(['pl']),reserved=new Set<string>()
    const s=createRepoDeckStore(b,{...opts(),reserved,localIds:()=>local});await s.ready
    const a=await fixture(),c=await fixture('two');s.add(a.config,a.key,true);s.add(c.config,c.key,true);s.commit({...s.get(),entries:[a.entry,c.entry]})
    expect(s.playable().map(e=>e.gameId)).toEqual([a.entry.gameId,c.entry.gameId])
    local.add(a.entry.gameId);reserved.add(c.entry.gameId)
    expect(s.playable()).toEqual([]);expect(s.conflicts()).toEqual([a.entry,c.entry])
    expect(s.get().entries).toEqual([a.entry,c.entry])
    expect(()=>s.commit({...s.get(),entries:[a.entry,{...c.entry,gameId:a.entry.gameId}]})).toThrow()
  })
  it('blocks malformed cache without replacing raw bytes',async()=>{
    const {s,a}=await populated();const valid=s.get()
    const bad=[ '{broken', JSON.stringify({...valid,v:2}), JSON.stringify({...valid,entries:[a.entry,a.entry]}),
      JSON.stringify({...valid,entries:[{...a.entry,gameId:'repo-'+'b'.repeat(64)}]}),
      JSON.stringify({...valid,entries:[{...a.entry,sourceKey:'b'.repeat(64)}]}),
      JSON.stringify({...valid,entries:[{...a.entry,status:'unknown'}]}),
      JSON.stringify({...valid,sources:[]}), JSON.stringify({...valid,sources:[{...valid.sources[0],lastAttemptAt:-1}]}),
      JSON.stringify({...valid,sources:[{...valid.sources[0],lease:{token:'',expiresAt:3}}]}),
      ' '.repeat(2_000_001)]
    for(const raw of bad){const b=backing({[REPO_DECKS_KEY]:raw,'pishani:v0':'stats'});const re=createRepoDeckStore(b,opts());await re.ready
      expect(re.blocked).toBe(true);expect(re.recoveryRaw()).toBe(raw);expect(re.playable()).toEqual([]);expect(()=>re.add(a.config,a.key,true)).toThrow();expect(b.setItem).not.toHaveBeenCalled();expect(b.getItem('pishani:v0')).toBe('stats')}
  })
  it('enforces entry and total UTF-8 storage caps',async()=>{
    const {s,a}=await populated();const prev=s.get()
    const entries=await Promise.all(Array.from({length:101},async(_,i)=>({...a.entry,deck:{...a.entry.deck,id:'pl'+i},gameId:await gameId(a.key,'pl'+i),path:'decks/'+i+'.json'})))
    expect(()=>s.commit({...prev,entries})).toThrow(/100/)
    const large=Array.from({length:2000},(_,i)=>'Ż'.repeat(190)+i)
    const huge=entries.slice(0,3).map(e=>({...e,deck:{...e.deck,words:large}}))
    expect(()=>s.commit({...prev,entries:huge} as Envelope)).toThrow(/2 MB/)
    expect(s.get()).toBe(prev)
  })
  it('does not accept a snapshot changed during async initialization',async()=>{
    const {b,s,a}=await populated();const re=createRepoDeckStore(b,opts());s.setAuto(a.key,false);await re.ready
    expect(re.hasExternalChange()).toBe(true);expect(re.blocked).toBe(true)
  })
  it('unavailable storage is read-only',async()=>{
    const s=createRepoDeckStore(null,opts());await s.ready;const f=await fixture();expect(s.blocked).toBe(true);expect(()=>s.add(f.config,f.key,true)).toThrow()
  })
})

describe('initial Polish repository subscription',()=>{
 const lock=async<T,>(fn:()=>T)=>fn()
 it('seeds once, preserves unrelated data, and remembers opt-out even without cached decks',async()=>{
  const b=backing({'pishani:v0':'stats','pishani:custom-decks:v1':'local'}),s=createRepoDeckStore(b,opts())
  await Promise.all([s.initializeDefault(DEFAULT_REPOSITORY,lock),s.initializeDefault(DEFAULT_REPOSITORY,lock)])
  expect(s.get().sources).toHaveLength(1)
  expect(s.get().sources[0]).toMatchObject({...DEFAULT_REPOSITORY,auto:true,key:await sourceKey(DEFAULT_REPOSITORY),lastAttemptAt:null})
  expect(b.setItem).toHaveBeenCalledTimes(1)
  const re=createRepoDeckStore(b,opts());await re.initializeDefault(DEFAULT_REPOSITORY,lock)
  expect(re.get()).toEqual(s.get());expect(b.setItem).toHaveBeenCalledTimes(1)
  re.disconnect(re.get().sources[0].key)
  const off=createRepoDeckStore(b,opts());await off.initializeDefault(DEFAULT_REPOSITORY,lock)
  expect(off.get().sources).toEqual([]);expect(b.setItem).toHaveBeenCalledTimes(2)
  expect(b.getItem('pishani:v0')).toBe('stats');expect(b.getItem('pishani:custom-decks:v1')).toBe('local')
 })
 it('never modifies a prior cache, corrupt storage or stale snapshot',async()=>{
  const {b,s}=await populated()
  const raw=b.getItem(REPO_DECKS_KEY)
  const re=createRepoDeckStore(b,opts());await re.initializeDefault(DEFAULT_REPOSITORY,lock)
  expect(re.get()).toEqual(s.get());expect(b.getItem(REPO_DECKS_KEY)).toBe(raw)
  const corrupt=backing({[REPO_DECKS_KEY]:'{broken'})
  await createRepoDeckStore(corrupt,opts()).initializeDefault(DEFAULT_REPOSITORY,lock)
  expect(corrupt.setItem).not.toHaveBeenCalled()
  const fresh=backing(),a=createRepoDeckStore(fresh,opts()),c=createRepoDeckStore(fresh,opts())
  await Promise.all([a.ready,c.ready]);await a.initializeDefault(DEFAULT_REPOSITORY,lock)
  await c.initializeDefault(DEFAULT_REPOSITORY,lock);expect(fresh.setItem).toHaveBeenCalledTimes(1)
 })
})
