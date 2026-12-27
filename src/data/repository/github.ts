import type { SourceConfig, Source, Entry, Discovery, SourceSnapshot, Candidate } from './types'
import { branchUrl, treeUrl, rawUrl, isInternalId, gameId } from './identity'
import { requestJson, requestUtf8, RepoRequestError, toSyncFailure } from './http'
import { normalizeDeck, parseDeck, MAX_DECK_BYTES } from '../customDecks'

export type GitHubOptions={get?:typeof fetch;signal:AbortSignal;forceFull?:boolean}
const API_LIMIT=8_000_000, TOTAL_LIMIT=2_000_000
function invalid(message:string):never {throw new RepoRequestError({kind:'invalid',message})}
function obj(v:unknown):Record<string,unknown>{
  if(!v||typeof v!=='object'||Array.isArray(v))return invalid('Malformed GitHub response.')
  return v as Record<string,unknown>
}
function sha(v:unknown):string{
  if(typeof v!=='string'||!/^[0-9a-f]{40}$/.test(v))return invalid('Invalid Git SHA.')
  return v
}
function pathOf(v:unknown):string{
  if(typeof v!=='string'||!v||new TextEncoder().encode(v).length>4096||
    /[\u0000-\u001f\u007f\\]/.test(v)||/%[0-9a-f]{2}/i.test(v)||
    v.split('/').some(p=>!p||p==='.'||p==='..'))return invalid('Invalid Git tree path.')
  return v
}
function checkAbort(signal:AbortSignal):void{
  if(signal.aborted)throw new RepoRequestError({kind:'cancelled',message:'Download cancelled.'})
}
export async function discover(config:SourceConfig,lastSuccessfulCommit:string|null,options:GitHubOptions):Promise<Discovery>{
  const {get,signal,forceFull}=options
  const request={get,signal,maxBytes:API_LIMIT,cache:'no-store' as const}
  const branch=obj(await requestJson<unknown>(branchUrl(config),request))
  const commit=obj(branch.commit), commitSha=sha(commit.sha),treeSha=sha(obj(obj(commit.commit).tree).sha)
  if(commitSha===lastSuccessfulCommit&&!forceFull)return {commitSha,treeSha,unchanged:true,candidates:[]}
  const listing=obj(await requestJson<unknown>(treeUrl(config,treeSha),request))
  if(listing.sha!==treeSha||listing.truncated!==false||!Array.isArray(listing.tree)||listing.tree.length>100000)
    return invalid('Incomplete or malformed Git tree listing.')
  const paths=new Set<string>(),candidates:Candidate[]=[]
  let directoryExists=config.directory==='',total=0
  for(const item of listing.tree){
    const node=obj(item),path=pathOf(node.path),blobSha=sha(node.sha)
    if(paths.has(path))return invalid('Duplicate Git tree path: '+path)
    paths.add(path)
    const type=node.type,mode=node.mode
    const regular=type==='blob'&&(mode==='100644'||mode==='100755')
    if(!(regular||(type==='tree'&&mode==='040000')||(type==='blob'&&mode==='120000')||(type==='commit'&&mode==='160000')))
      return invalid('Invalid Git tree entry: '+path)
    if(path===config.directory&&type==='tree')directoryExists=true
    if(!regular||!path.endsWith('.json')||(config.directory&&!path.startsWith(config.directory+'/')))continue
    const size=node.size
    if(typeof size!=='number'||!Number.isSafeInteger(size)||size<0||size>MAX_DECK_BYTES)return invalid('Invalid or oversized deck file: '+path)
    total+=size
    if(total>TOTAL_LIMIT||candidates.length>=100)return invalid('Repository deck listing exceeds size or file count limit.')
    candidates.push({path,blobSha,size})
  }
  if(!directoryExists){
    if(candidates.length)return invalid('Incomplete Git tree directory listing.')
    if(lastSuccessfulCommit===null)return invalid('Repository directory does not exist: '+config.directory)
  }
  candidates.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
  checkAbort(signal)
  return {commitSha,treeSha,unchanged:false,candidates}
}
export async function downloadSnapshot(source:Source,previous:readonly Entry[],reserved:ReadonlySet<string>,options:GitHubOptions):Promise<SourceSnapshot>{
  const config:SourceConfig={owner:source.owner,repo:source.repo,branch:source.branch,directory:source.directory}
  const listing=await discover(config,source.lastSuccessfulCommit,{...options,forceFull:!!source.failure||options.forceFull})
  if(listing.unchanged)return {commitSha:listing.commitSha,unchanged:true,entries:[]}
  const prior=previous.filter(e=>e.sourceKey===source.key),ids=new Set<string>(),entries:Entry[]=[]
  const budget={remaining:TOTAL_LIMIT}
  for(const c of listing.candidates){
    try{
      checkAbort(options.signal)
      const byBlob=prior.filter(e=>e.blobSha===c.blobSha)
      const old=byBlob.find(e=>e.path===c.path)??(byBlob.length===1?byBlob[0]:undefined)
      const deck=old?normalizeDeck(old.deck,reserved):parseDeck((await requestUtf8(rawUrl(config,listing.commitSha,c.path),{
        get:options.get,signal:options.signal,maxBytes:MAX_DECK_BYTES,budget
      })).text,reserved)
      if(isInternalId(deck.id))return invalid('Reserved repository game ID.')
      if(ids.has(deck.id))return invalid('Duplicate source deck ID: '+deck.id)
      ids.add(deck.id)
      const id=await gameId(source.key,deck.id)
      checkAbort(options.signal)
      entries.push({sourceKey:source.key,config,deck,gameId:id,path:c.path,blobSha:c.blobSha,lastSeenCommit:listing.commitSha,status:'active'})
    }catch(e){
      const failure=toSyncFailure(e)
      throw new RepoRequestError({...failure,message:(c.path+': '+failure.message).slice(0,4096)})
    }
  }
  return {commitSha:listing.commitSha,unchanged:false,entries}
}
