import {useState,useEffect,useSyncExternalStore,type FormEvent} from 'react'
import {repoDeckStore} from '../data'
import type {RepoDeckStore} from '../store/repoDeckStore'
import type {RepoSync} from '../store/repoSync'
import {withDeckWrite} from '../store/customDeckStore'
import {parseSource,sourceKey} from '../data/repository/identity'
import type {Entry} from '../data/repository/types'
import {RepoDeckStatus} from '../ui/RepoDeckStatus'
import {downloadDeck,downloadJson} from '../ui/downloadDeck'
import './repositoryManager.css'
export type RepositoryManagerProps={cache?:RepoDeckStore;sync:RepoSync;lock?:<T>(fn:()=>T)=>Promise<T>;externalChange?:boolean;canWrite?:boolean;now?:()=>number}
const DEFAULT_REPOSITORY=parseSource('j4kub5/pishani-decks')
const stamp=(t:number|null)=>t===null?'Never':new Date(t).toLocaleString()
const message=(e:unknown)=>e instanceof Error?e.message:'Repository operation failed.'
export function RepositoryManager({cache=repoDeckStore,sync,lock=withDeckWrite,externalChange=false,canWrite=!!navigator.locks,now=Date.now}:RepositoryManagerProps){
  const data=useSyncExternalStore(cache.subscribe,cache.get)
  const state=useSyncExternalStore(sync.subscribe,sync.getStatus)
  const [repository,setRepository]=useState(''),[branch,setBranch]=useState('main'),[directory,setDirectory]=useState('decks')
  const [editing,setEditing]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [online,setOnline]=useState(navigator.onLine),[clock,setClock]=useState(now)
  useEffect(()=>{
    const change=()=>{setOnline(navigator.onLine);setClock(now())}
    window.addEventListener('online',change);window.addEventListener('offline',change)
    return()=>{window.removeEventListener('online',change);window.removeEventListener('offline',change)}
  },[now])
  const retryNotBefore=Math.max(data.retryNotBefore??0,state.failure?.retryNotBefore??0)
  useEffect(()=>{
    const wait=retryNotBefore-now()
    if(wait<=0)return
    const timer=setTimeout(()=>setClock(now()),Math.min(wait+10,2147483647))
    return()=>clearTimeout(timer)
  },[retryNotBefore,now,clock])
  const blocked=editing||cache.blocked||externalChange||cache.hasExternalChange()||!canWrite
  const limited=retryNotBefore>Math.max(clock,now())
  const syncDisabled=blocked||state.busy||!online||limited
  const conflicts=new Set(cache.conflicts().map(e=>e.gameId))
  const defaultSource=data.sources.find(s=>s.owner===DEFAULT_REPOSITORY.owner&&s.repo===DEFAULT_REPOSITORY.repo&&s.branch===DEFAULT_REPOSITORY.branch&&s.directory===DEFAULT_REPOSITORY.directory)
  async function mutate(fn:()=>void):Promise<boolean>{
    if(blocked)return false
    setEditing(true);setError('');setNotice('')
    try{await lock(fn);return true}catch(e){setError(message(e));return false}finally{setEditing(false)}
  }
  async function addSource(configInput:()=>ReturnType<typeof parseSource>,clearForm=false){
    if(blocked||state.busy)return
    setError('');setNotice('');setEditing(true)
    let key:string|undefined
    try{
      const config=configInput(),k=await sourceKey(config)
      const detached=cache.get().entries.some(e=>e.sourceKey===k&&e.status==='disconnected')
      if(detached&&!window.confirm('Reconnect this repository and refresh its retained decks?'))return
      await lock(()=>cache.add(config,k,true,detached))
      key=k;if(clearForm)setRepository('')
      setNotice(online?'Repository added.':'Repository added. Cached decks will synchronize when online.')
    }catch(e){setError(message(e))}finally{setEditing(false)}
    if(key&&online&&!limited)void sync.syncOne(key,true)
  }
  function add(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    void addSource(()=>parseSource(repository,branch,directory),true)
  }
  function disconnect(key:string){
    if(blocked||!window.confirm('Disconnect this repository? Downloaded decks will remain on this device.'))return
    sync.cancel()
    void mutate(()=>cache.disconnect(key))
  }
  function deleteEntry(entry:Entry){
    if(blocked||!window.confirm('Delete this disconnected deck from this device?'))return
    void mutate(()=>cache.deleteDetached(entry.gameId))
  }
  function entryView(entry:Entry){
    return <article className="repo-entry" key={entry.gameId}>
      <strong>{entry.deck.title}</strong>
      <span className="mono repo-meta">{entry.deck.words.length} cards · {entry.path}</span>
      <RepoDeckStatus entry={entry}/>
      {conflicts.has(entry.gameId)&&<span role="alert">ID conflict — export for recovery. Not playable.</span>}
      <div className="custom-actions">
        <button className="slab back tone-paper" type="button" onClick={()=>downloadDeck(entry.deck)}>Export JSON</button>
        {entry.status==='disconnected'&&!data.sources.some(s=>s.key===entry.sourceKey)&&<button className="slab back tone-paper" type="button" disabled={blocked} onClick={()=>deleteEntry(entry)}>Delete local copy</button>}
      </div>
    </article>
  }
  const detached=data.entries.filter(e=>!data.sources.some(s=>s.key===e.sourceKey))
  return <section className="repo-manager" aria-label="Deck repositories">
    <h2 className="section-label">Deck repositories</h2>
    <p>Subscribe to public GitHub repositories. Downloaded word decks remain playable offline.</p>
    {cache.error&&<p role="alert">{cache.error}</p>}
    {cache.error&&cache.recoveryRaw()!==null&&<button className="slab back tone-paper" type="button" onClick={()=>downloadJson(cache.recoveryRaw()!,'repository-cache-recovery.json')}>Export recovery JSON</button>}
    {!canWrite&&<p role="alert">Safe repository writes require an up-to-date HTTPS browser.</p>}
    {(externalChange||cache.hasExternalChange())&&<p role="alert">Decks changed in another tab. Reload before editing.</p>}
    {!online&&<p role="status">Offline — using downloaded decks.</p>}
    {limited&&<p role="status">GitHub rate limit — retry after {stamp(retryNotBefore)}.</p>}
    <div className="repo-preset">
      <label className="repo-toggle"><input type="checkbox" checked={!!defaultSource} disabled={blocked||state.busy}
        onChange={e=>{if(e.target.checked)void addSource(()=>DEFAULT_REPOSITORY);else if(defaultSource)disconnect(defaultSource.key)}}/> Pishani Decks</label>
      <p className="repo-meta">Polish deck collection · j4kub5/pishani-decks · main · decks</p>
      <p className="repo-meta">{defaultSource?'Synchronization enabled':'Synchronization disabled'}</p>
    </div>
    <form className="custom-deck-form" onSubmit={add}>
      <fieldset disabled={blocked||state.busy}>
        <label>GitHub repository<input required value={repository} onChange={e=>setRepository(e.target.value)} placeholder="owner/repository"/></label>
        <label>Branch<input required value={branch} onChange={e=>setBranch(e.target.value)}/></label>
        <label>Directory<input value={directory} onChange={e=>setDirectory(e.target.value)} placeholder="decks"/></label>
        {!directory&&<p>Root directory selected — all JSON files in the repository must be valid decks.</p>}
        <button className="slab cta tone-red" type="submit" disabled={blocked||state.busy}>Add &amp; sync</button>
      </fieldset>
    </form>
    {error&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {data.sources.length>0&&<button className="slab back tone-paper" type="button" disabled={syncDisabled} onClick={()=>void sync.syncAll(true)}>Sync all</button>}
    {state.busy&&<p role="status" aria-live="polite">Synchronizing…</p>}
    {state.failure&&!data.sources.some(s=>s.key===state.key&&s.failure?.message===state.failure?.message)&&<p role="alert">{state.failure.message}</p>}
    {data.sources.map(s=>{
      const entries=data.entries.filter(e=>e.sourceKey===s.key)
      return <article className="slab tone-paper custom-deck-entry repo-source" key={s.key}>
        <strong>{s.owner}/{s.repo}</strong>
        <span className="mono repo-meta">{s.branch} · {s.directory||'root'}</span>
        <span>{entries.filter(e=>e.status==='active').length} available · {entries.filter(e=>e.status==='missing').length} missing</span>
        <span className="repo-meta">Last attempt: {stamp(s.lastAttemptAt)}</span>
        <span className="repo-meta">Last successful check: {stamp(s.lastSuccessAt)}</span>
        {s.summary&&<p role="status" aria-live="polite">{s.summary.added} added · {s.summary.updated} updated · {s.summary.unchanged} unchanged · {s.summary.missing} missing · {s.summary.restored} restored</p>}
        {s.failure&&<p role="alert">{s.failure.message}</p>}
        <label className="repo-toggle"><input type="checkbox" checked={s.auto} disabled={blocked||state.busy} onChange={e=>{const checked=e.target.checked;void mutate(()=>cache.setAuto(s.key,checked))}}/> Auto-sync</label>
        <div className="custom-actions">
          <button className="slab back tone-paper" type="button" disabled={syncDisabled} onClick={()=>void sync.syncOne(s.key,true)}>Sync now</button>
          <button className="slab back tone-paper" type="button" disabled={blocked} onClick={()=>disconnect(s.key)}>Disconnect</button>
        </div>
        {entries.map(entryView)}
      </article>
    })}
    {detached.length>0&&<div className="slab tone-paper custom-deck-entry"><strong>Disconnected copies</strong>{detached.map(entryView)}</div>}
  </section>
}
