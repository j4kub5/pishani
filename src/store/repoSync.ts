import type {RepoDeckStore} from './repoDeckStore'
import type {SyncFailure} from '../data/repository/types'
export const HOUR=3600000,LEASE=120000,DEADLINE=90000
export type SyncOutcome='synced'|'skipped'|'failed'|'cancelled'
export type SyncDeps={store:RepoDeckStore;reserved:ReadonlySet<string>;get?:typeof fetch;now:()=>number;safe:()=>boolean;online:()=>boolean;lock:<T>(fn:()=>T)=>Promise<T>;token:()=>string}
export type SyncState={busy:boolean;key:string|null;failure:SyncFailure|null}
export function createRepoSync(_deps:SyncDeps){
  return {async syncOne(_key:string,_manual=false):Promise<SyncOutcome>{return 'skipped'},async syncAll(_manual=false){},cancel(){},busy:()=>false,getStatus:():SyncState=>({busy:false,key:null,failure:null}),subscribe(_fn:()=>void){return ()=>{}}}
}
export type RepoSync=ReturnType<typeof createRepoSync>
