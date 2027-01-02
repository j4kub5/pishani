import type { Source, Entry, SourceSnapshot, SyncSummary } from './types'
import { isInternalId, rawUrl } from './identity'

export function reconcile(source:Source,prior:readonly Entry[],snapshot:SourceSnapshot):{entries:Entry[];summary:SyncSummary}{
  const summary:SyncSummary={added:0,updated:0,unchanged:0,missing:0,restored:0}
  const owned=prior.filter(e=>e.sourceKey===source.key)
  if(snapshot.unchanged){
    if(snapshot.entries.length)throw new Error('Unexpected entries in unchanged snapshot.')
    summary.unchanged=owned.filter(e=>e.status==='active').length
    summary.missing=owned.filter(e=>e.status==='missing').length
    return {entries:[...prior],summary}
  }
  const current=new Map<string,Entry>(),ids=new Set<string>(),paths=new Set<string>()
  const existing=new Map(owned.map(e=>[e.deck.id,e]))
  const occupied=new Map(prior.map(e=>[e.gameId,e]))
  for(const e of snapshot.entries){
    if(e.sourceKey!==source.key||e.config.owner!==source.owner||e.config.repo!==source.repo||
      e.config.branch!==source.branch||e.config.directory!==source.directory||
      e.status!=='active'||e.lastSeenCommit!==snapshot.commitSha||!isInternalId(e.gameId))
      throw new Error('Invalid source snapshot entry.')
    rawUrl(e.config,snapshot.commitSha,e.path)
    if(!e.path.endsWith('.json')||current.has(e.deck.id)||ids.has(e.gameId)||paths.has(e.path))throw new Error('Duplicate or invalid snapshot identity.')
    const old=existing.get(e.deck.id),collision=occupied.get(e.gameId)
    if((old&&old.gameId!==e.gameId)||(collision&&(collision.sourceKey!==e.sourceKey||collision.deck.id!==e.deck.id)))
      throw new Error('Conflicting repository game identity.')
    current.set(e.deck.id,e);ids.add(e.gameId);paths.add(e.path)
  }
  const entries=prior.map(old=>{
    if(old.sourceKey!==source.key)return old
    const next=current.get(old.deck.id)
    if(!next){summary.missing++;return old.status==='missing'?old:{...old,status:'missing' as const}}
    current.delete(old.deck.id)
    if(old.status!=='active')summary.restored++
    else if(old.path!==next.path||old.blobSha!==next.blobSha||JSON.stringify(old.deck)!==JSON.stringify(next.deck))summary.updated++
    else summary.unchanged++
    return next
  })
  const additions=[...current.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
  summary.added=additions.length
  return {entries:[...entries,...additions],summary}
}
