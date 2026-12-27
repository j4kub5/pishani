import type {RepoDeckStore} from './repoDeckStore'
import type {Source,SyncFailure} from '../data/repository/types'
import {downloadSnapshot} from '../data/repository/github'
import {reconcile} from '../data/repository/reconcile'
import {toSyncFailure,RepoRequestError} from '../data/repository/http'

export const HOUR=3600000,LEASE=120000,DEADLINE=90000
export type SyncOutcome='synced'|'skipped'|'failed'|'cancelled'
export type SyncDeps={store:RepoDeckStore;reserved:ReadonlySet<string>;get?:typeof fetch;now:()=>number;safe:()=>boolean;online:()=>boolean;lock:<T>(fn:()=>T)=>Promise<T>;token:()=>string}
export type SyncState={busy:boolean;key:string|null;failure:SyncFailure|null}

export function createRepoSync(deps:SyncDeps){
  const {store,reserved,get,now,safe,online,lock,token}=deps
  const listeners=new Set<()=>void>()
  let status:SyncState={busy:false,key:null,failure:null}
  let generation=0,controller:AbortController|null=null
  // A failed persistence write must never turn a known quota response into a retry storm.
  let volatileRetryNotBefore=0
  const rateLimited=()=>Math.max(volatileRetryNotBefore,store.get().retryNotBefore??0)>now()
  function publish(next:SyncState){status=next;for(const fn of listeners)fn()}
  const available=()=>safe()&&online()&&!store.blocked&&!store.hasExternalChange()
  const current=(key:string)=>store.get().sources.find(s=>s.key===key)
  function eligible(s:Source,manual:boolean,t:number){
    if(!manual&&(!s.auto||(s.lastAttemptAt!==null&&t-s.lastAttemptAt<HOUR)))return false
    if(s.lease&&s.lease.expiresAt>t){
      const clockRollback=s.lease.expiresAt-t>LEASE||(s.lastAttemptAt!==null&&s.lastAttemptAt>t)
      if(!manual||!clockRollback)return false
    }
    return true
  }
  function storageFailure(e:unknown):SyncFailure{
    const message=e instanceof Error?e.message:'Cannot save repository decks.'
    return {kind:/reload|another tab|stale/i.test(message)?'stale':'storage',message:message.slice(0,4096)}
  }
  function stopped(run:number){return generation!==run}
  async function perform(key:string,manual:boolean,run:number):Promise<SyncOutcome>{
    if(stopped(run)||!available())return 'skipped'
    let claimed:Source|undefined
    let claimToken=''
    try{
      claimed=await lock(()=>{
        if(stopped(run)||!available())return undefined
        const e=store.get(),t=now(),s=current(key)
        if(!s||rateLimited()||!eligible(s,manual,t))return undefined
        claimToken=token()
        const next={...s,lastAttemptAt:t,lease:{token:claimToken,expiresAt:t+LEASE}}
        store.commit({...e,sources:e.sources.map(x=>x.key===key?next:x),retryNotBefore:null})
        return next
      })
    }catch(e){publish({busy:true,key,failure:storageFailure(e)});return 'failed'}
    if(!claimed)return 'skipped'
    publish({busy:true,key,failure:null})
    const c=new AbortController();controller=c
    let timedOut=false
    const timer=setTimeout(()=>{timedOut=true;c.abort()},DEADLINE)
    let failure:SyncFailure|null=null
    let outcome:SyncOutcome='failed'
    try{
      if(stopped(run)||!available())c.abort()
      const result=await downloadSnapshot(claimed,store.get().entries,reserved,{get,signal:c.signal})
      outcome=await lock(()=>{
        const e=store.get(),s=current(key)
        if(stopped(run)||c.signal.aborted||!safe()||!online()||!s||s.lease?.token!==claimToken)
          throw new RepoRequestError({kind:'cancelled',message:'Synchronization cancelled.'})
        if(store.hasExternalChange())throw new RepoRequestError({kind:'stale',message:'Decks changed in another tab. Reload before editing.'})
        const next=reconcile(s,e.entries,result)
        try{
          store.commit({...e,entries:next.entries,sources:e.sources.map(x=>x.key===key?{...x,lastSuccessfulCommit:result.commitSha,lastSuccessAt:now(),lease:null,failure:null,summary:next.summary}:x)})
        }catch(e){throw new RepoRequestError(storageFailure(e))}
        return 'synced' as const
      })
      return outcome
    }catch(e){
      failure=timedOut?{kind:'timeout',message:'Synchronization timed out.'}:stopped(run)||c.signal.aborted||!safe()||!online()?{kind:'cancelled',message:'Synchronization cancelled.'}:toSyncFailure(e)
      outcome=failure.kind==='cancelled'?'cancelled':'failed'
      const retry=failure.retryNotBefore
      if(retry!==undefined)volatileRetryNotBefore=Math.max(volatileRetryNotBefore,retry)
      try{
        await lock(()=>{
          const e=store.get(),s=current(key)
          if(!s||s.lease?.token!==claimToken||store.hasExternalChange())return
          const retry=failure!.retryNotBefore
          store.commit({...e,retryNotBefore:retry===undefined?e.retryNotBefore:Math.max(e.retryNotBefore??0,retry),
            sources:e.sources.map(x=>x.key===key?{...x,lease:null,failure}:x)})
        })
      }catch(e){failure={...storageFailure(e),...(retry!==undefined?{retryNotBefore:retry}:{} )}}
      publish({busy:true,key,failure})
      return outcome
    }finally{
      clearTimeout(timer)
      if(controller===c)controller=null
    }
  }
  async function syncOne(key:string,manual=false):Promise<SyncOutcome>{
    if(status.busy||rateLimited())return 'skipped'
    const run=++generation
    publish({busy:true,key,failure:null})
    try{return await perform(key,manual,run)}
    finally{publish({...status,busy:false})}
  }
  async function syncAll(manual=false):Promise<void>{
    if(status.busy||rateLimited())return
    const run=++generation
    publish({busy:true,key:null,failure:null})
    try{
      for(const s of [...store.get().sources]){
        if(stopped(run)||!available()||rateLimited())break
        await perform(s.key,manual,run)
        if(status.failure?.kind==='rate-limit'||status.failure?.kind==='stale')break
      }
    }finally{publish({...status,busy:false})}
  }
  return {syncOne,syncAll,cancel(){generation++;controller?.abort()},busy:()=>status.busy,getStatus:()=>status,
    subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}}
}
export type RepoSync=ReturnType<typeof createRepoSync>
