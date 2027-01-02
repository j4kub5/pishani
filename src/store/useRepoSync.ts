import {useEffect,useRef,useState} from 'react'
import {repoDeckStore,reservedDeckIds} from '../data'
import {withDeckWrite} from './customDeckStore'
import {createRepoSync,type SyncDeps} from './repoSync'

export type SyncView={view:'home'|'deckManager'|'unsafe';setupOpen:boolean}
export type LifecycleDeps=Omit<SyncDeps,'safe'> & {visible:()=>boolean;canWrite:()=>boolean}
function defaults():LifecycleDeps{
  return {store:repoDeckStore,reserved:reservedDeckIds,now:Date.now,online:()=>navigator.onLine,
    visible:()=>document.visibilityState==='visible',canWrite:()=>!!navigator.locks,
    lock:withDeckWrite,token:()=>crypto.randomUUID()}
}
export function useRepoSync(view:SyncView,deps?:LifecycleDeps){
  const gate=useRef(false)
  const [config]=useState(()=>deps??defaults())
  const [sync]=useState(()=>{
    const coordinator=createRepoSync({...config,safe:()=>gate.current&&config.visible()&&config.canWrite()})
    return {...coordinator,suspend(){gate.current=false;coordinator.cancel()}}
  })
  useEffect(()=>{
    let disposed=false
    gate.current=view.view!=='unsafe'&&!view.setupOpen
    const refresh=()=>{
      if(!gate.current||!config.visible()||!config.online()||!config.canWrite()){sync.cancel();return}
      void config.store.ready.then(()=>{
        if(!disposed&&gate.current&&config.visible()&&config.online()&&config.canWrite())void sync.syncAll()
      })
    }
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('online',refresh)
    window.addEventListener('offline',refresh)
    refresh()
    return ()=>{
      disposed=true;sync.suspend()
      document.removeEventListener('visibilitychange',refresh)
      window.removeEventListener('online',refresh)
      window.removeEventListener('offline',refresh)
    }
  },[view.view,view.setupOpen,config,sync])
  return sync
}
