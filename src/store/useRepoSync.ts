import {useState} from 'react'
import {repoDeckStore,reservedDeckIds} from '../data'
import {withDeckWrite} from './customDeckStore'
import {createRepoSync,type SyncDeps} from './repoSync'
export type SyncView={view:'home'|'deckManager'|'unsafe';setupOpen:boolean}
export type LifecycleDeps=Omit<SyncDeps,'safe'> & {visible:()=>boolean;canWrite:()=>boolean}
export function useRepoSync(_view:SyncView,deps?:LifecycleDeps){
 const [sync]=useState(()=>createRepoSync({...deps??{store:repoDeckStore,reserved:reservedDeckIds,now:Date.now,online:()=>navigator.onLine,lock:withDeckWrite,token:()=>crypto.randomUUID()},safe:()=>false}))
 return {...sync,suspend:()=>{}}
}
