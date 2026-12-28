import type { Envelope, Entry, Source, SourceConfig, SyncFailure, SyncSummary } from '../data/repository/types'
import { parseSource, sourceKey, gameId, isInternalId, overlaps, rawUrl } from '../data/repository/identity'
import { normalizeDeck } from '../data/customDecks'

export const REPO_DECKS_KEY = 'pishani:repo-decks:v1'
export type Backing = Pick<Storage,'getItem'|'setItem'>
export type RepoStoreOptions = { reserved: ReadonlySet<string>; localIds: () => ReadonlySet<string>; localStale: () => boolean }
export function emptyEnvelope(): Envelope { return {v:1,sources:[],entries:[],retryNotBefore:null} }

const hex64 = /^[0-9a-f]{64}$/
const hex40 = /^[0-9a-f]{40}$/
const time = (n:unknown): n is number => Number.isSafeInteger(n) && (n as number)>=0
const nullableTime = (n:unknown) => n===null || time(n)
const fail = (message='Invalid repository cache.'):never => {throw new Error(message)}
function object(v:unknown): Record<string,unknown> {
  if(!v || typeof v!=='object' || Array.isArray(v)) return fail()
  return v as Record<string,unknown>
}
function str(v:unknown,max:number):string { if(typeof v!=='string'||v.length>max) return fail();return v }
function timestamp(v:unknown):number|null {if(!nullableTime(v))return fail();return v as number|null}
function sha(v:unknown):string {const s=str(v,40);if(!hex40.test(s))return fail();return s}
function key(v:unknown):string {const s=str(v,64);if(!hex64.test(s))return fail();return s}
function config(v:unknown):SourceConfig {
  const c=object(v)
  const owner=str(c.owner,39),repo=str(c.repo,100),branch=str(c.branch,255),directory=str(c.directory,1024)
  const parsed=parseSource(owner+'/'+repo,branch,directory)
  if(parsed.owner!==owner||parsed.repo!==repo||parsed.directory!==directory) return fail('Noncanonical repository configuration.')
  return parsed
}
const sameConfig=(a:SourceConfig,b:SourceConfig)=>a.owner===b.owner&&a.repo===b.repo&&a.branch===b.branch&&a.directory===b.directory
function summary(v:unknown):SyncSummary|null {
  if(v===null)return null
  const s=object(v)
  const counts=['added','updated','unchanged','missing','restored'] as const
  for(const k of counts)if(!time(s[k]) || (s[k] as number)>100) return fail()
  return Object.fromEntries(counts.map(k=>[k,s[k]])) as SyncSummary
}
function failure(v:unknown):SyncFailure|null {
  if(v===null)return null
  const s=object(v),kind=str(s.kind,32)
  if(!['offline','rate-limit','http','invalid','timeout','cancelled','storage','stale'].includes(kind))return fail()
  const f:SyncFailure={kind:kind as SyncFailure['kind'],message:str(s.message,4096)}
  if(s.retryNotBefore!==undefined){if(!time(s.retryNotBefore))return fail();f.retryNotBefore=s.retryNotBefore}
  return f
}
function validate(input:unknown):Envelope {
  const e=object(input)
  if(e.v!==1||!Array.isArray(e.sources)||!Array.isArray(e.entries))return fail()
  if(e.sources.length>10)return fail('Maximum 10 repository sources.')
  if(e.entries.length>100)return fail('Maximum 100 cached repository decks.')
  const sources:Source[]=e.sources.map(v=>{
    const x=object(v),c=config(v)
    if(typeof x.auto!=='boolean')return fail()
    const l=x.lease===null?null:object(x.lease)
    let lease:Source['lease']=null
    if(l){const token=str(l.token,128);if(!token||!time(l.expiresAt))return fail();lease={token,expiresAt:l.expiresAt}}
    return {...c,key:key(x.key),auto:x.auto,lastAttemptAt:timestamp(x.lastAttemptAt),lastSuccessAt:timestamp(x.lastSuccessAt),lastSuccessfulCommit:x.lastSuccessfulCommit===null?null:sha(x.lastSuccessfulCommit),lease,failure:failure(x.failure),summary:summary(x.summary)}
  })
  for(let i=0;i<sources.length;i++)for(let j=0;j<i;j++)if(sources[i].key===sources[j].key||overlaps(sources[i],sources[j]))return fail('Duplicate or overlapping repository sources.')
  const sourceMap=new Map(sources.map(s=>[s.key,s])),ids=new Set<string>(),identities=new Set<string>(),provenance=new Map<string,SourceConfig>(sources.map(s=>[s.key,s]))
  const entries:Entry[]=e.entries.map(v=>{
    const x=object(v),c=config(x.config),k=key(x.sourceKey),id=str(x.gameId,69)
    if(!isInternalId(id)||ids.has(id))return fail('Duplicate or invalid internal deck ID.')
    const previous=provenance.get(k)
    if(previous&&!sameConfig(previous,c))return fail('Conflicting repository provenance.')
    provenance.set(k,c)
    const deck=normalizeDeck(x.deck,new Set<string>())
    if(isInternalId(deck.id))return fail('Reserved repository game ID.')
    const identity=JSON.stringify([k,deck.id])
    if(identities.has(identity))return fail('Duplicate source deck ID.')
    const status=x.status
    if(status!=='active'&&status!=='missing'&&status!=='disconnected')return fail()
    if(status!=='disconnected'&&!sourceMap.has(k))return fail('Missing source configuration.')
    const path=str(x.path,4096),lastSeenCommit=sha(x.lastSeenCommit)
    rawUrl(c,lastSeenCommit,path)
    if(!path.endsWith('.json'))return fail('Invalid deck path.')
    ids.add(id);identities.add(identity)
    return {sourceKey:k,config:c,deck,gameId:id,path,blobSha:sha(x.blobSha),lastSeenCommit,status}
  })
  return {v:1,sources,entries,retryNotBefore:timestamp(e.retryNotBefore)}
}
function encodedSize(raw:string):void {
  if(new TextEncoder().encode(raw).length>2_000_000)fail('Repository deck storage exceeds 2 MB.')
}
function freeze<T>(v:T):T {
  if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const child of Object.values(v))freeze(child);Object.freeze(v)}
  return v
}
async function validateHashes(e:Envelope):Promise<void> {
  const keys=new Map<string,SourceConfig>()
  for(const s of e.sources)keys.set(s.key,s)
  for(const x of e.entries)keys.set(x.sourceKey,x.config)
  for(const [k,c] of keys)if(await sourceKey(c)!==k)fail('Invalid source identity.')
  for(const x of e.entries)if(await gameId(x.sourceKey,x.deck.id)!==x.gameId)fail('Invalid game identity.')
}

// Synchronous mutations are called only under the common withDeckWrite lock.
// Source keys/game IDs are computed by the identity module before entering the
// lock; persisted data is independently cryptographically checked at startup.
export function createRepoDeckStore(backing:Backing|null,opts:RepoStoreOptions) {
  let current=freeze(emptyEnvelope()),snapshot:string|null=null,error:string|null=null,pending=true
  const listeners=new Set<()=>void>()
  const notify=()=>{for(const fn of listeners)fn()}
  function hasExternalChange(){
    try{return !!backing&&backing.getItem(REPO_DECKS_KEY)!==snapshot}catch{return true}
  }
  const ready=(async()=>{
    try{
      if(!backing)fail('Local storage unavailable.')
      snapshot=backing!.getItem(REPO_DECKS_KEY)
      if(snapshot!==null){
        encodedSize(snapshot)
        const e=validate(JSON.parse(snapshot))
        await validateHashes(e)
        if(hasExternalChange())fail('Decks changed in another tab. Reload before editing.')
        current=freeze(e)
      }
    }catch(e){error=e instanceof Error?e.message:'Repository storage unavailable.'}
    finally{pending=false;current=freeze({...current});notify()}
  })()
  function writable(){
    if(pending||error||!backing)fail(error??'Repository storage is not ready.')
    if(hasExternalChange()||opts.localStale())fail('Decks changed in another tab. Reload before editing.')
  }
  function commit(next:Envelope){
    writable()
    const e=validate(next),raw=JSON.stringify(e)
    encodedSize(raw)
    if(raw===snapshot)return
    try{backing!.setItem(REPO_DECKS_KEY,raw)}catch{fail('Cannot save repository decks: local storage is full or unavailable.')}
    snapshot=raw;current=freeze(e);notify()
  }
  function updateSource(k:string,fn:(s:Source)=>Source){
    writable()
    if(!current.sources.some(s=>s.key===k))fail('Unknown repository source.')
    commit({...current,sources:current.sources.map(s=>s.key===k?fn(s):s)})
  }
  const collision=(e:Entry)=>opts.reserved.has(e.gameId)||opts.localIds().has(e.gameId)||opts.reserved.has(e.deck.id)
  return {
    ready,get:()=>current,subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}},
    get blocked(){return pending||!!error},get error(){return error},
    hasExternalChange,recoveryRaw:()=>snapshot,conflicts:()=>current.entries.filter(collision),playable:()=>current.entries.filter(e=>!collision(e)),
    /** Seed only a never-initialized cache. A persisted empty envelope is an opt-out. */
    async initializeDefault(c:SourceConfig,lock:<T>(fn:()=>T)=>Promise<T>){
      await ready
      if(error||snapshot!==null||!backing||hasExternalChange()||opts.localStale())return
      const k=await sourceKey(c)
      await lock(()=>{
        if(snapshot!==null||hasExternalChange()||opts.localStale())return
        const s:Source={...c,key:k,auto:true,lastAttemptAt:null,lastSuccessAt:null,lastSuccessfulCommit:null,lease:null,failure:null,summary:null}
        commit({...current,sources:[s]})
      })
    },
    add(c:SourceConfig,k:string,auto:boolean,reconnect=false){
      writable()
      if(current.entries.some(e=>e.sourceKey===k&&e.status==='disconnected')&&!reconnect)fail('Confirm reconnect first.')
      if(current.sources.some(s=>s.key===k||overlaps(c,s)))fail('Duplicate or overlapping repository sources.')
      const s:Source={...c,key:k,auto,lastAttemptAt:null,lastSuccessAt:null,lastSuccessfulCommit:null,lease:null,failure:null,summary:null}
      commit({...current,sources:[...current.sources,s]})
    },
    setAuto(k:string,auto:boolean){updateSource(k,s=>({...s,auto}))},
    disconnect(k:string){
      writable()
      if(!current.sources.some(s=>s.key===k))fail('Unknown repository source.')
      commit({...current,sources:current.sources.filter(s=>s.key!==k),entries:current.entries.map(e=>e.sourceKey===k?{...e,status:'disconnected'}:e)})
    },
    deleteDetached(id:string){
      writable()
      const e=current.entries.find(e=>e.gameId===id)
      if(!e||e.status!=='disconnected'||current.sources.some(s=>s.key===e.sourceKey))fail('Disconnect the repository before deleting its cached deck.')
      commit({...current,entries:current.entries.filter(e=>e.gameId!==id)})
    },
    commit
  }
}
export type RepoDeckStore = ReturnType<typeof createRepoDeckStore>
