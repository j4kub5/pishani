import {describe,it,expect,vi} from 'vitest'
import {discover,downloadSnapshot} from './github'
import {parseSource,sourceKey,gameId} from './identity'
import type {Source,Entry} from './types'
const A='a'.repeat(40), B='b'.repeat(40), C='c'.repeat(40), D='d'.repeat(40)
const config=parseSource('owner/repo','feature/pl','decks')
const api='https://api.github.com/repos/owner/repo'
const branch=api+'/branches/feature%2Fpl',tree=api+'/git/trees/'+B+'?recursive=1'
const raw='https://raw.githubusercontent.com/owner/repo/'+A+'/'
const dir={path:'decks',type:'tree',mode:'040000',sha:B}
const blob=(path:string,sha=C,size=100)=>({path,type:'blob',mode:'100644',sha,size})
const deck={id:'pl',title:'Polska',tag:'PL',blurb:'',words:['Łódź']}
const json=(v:unknown)=>new Response(JSON.stringify(v))
const signal=()=>new AbortController().signal
async function source(overrides:Partial<Source>={}):Promise<Source>{return {...config,key:await sourceKey(config),auto:true,lastAttemptAt:null,lastSuccessAt:null,lastSuccessfulCommit:null,lease:null,failure:null,summary:null,...overrides}}
function fixture(entries:unknown[],overrides:Record<string,unknown>={},downloads:Record<string,unknown>={}){
  return vi.fn(async (url:string|URL|Request)=>{
    const u=String(url)
    if(u===branch)return json({commit:{sha:A,commit:{tree:{sha:B}}}})
    if(u===tree)return json({sha:B,truncated:false,tree:entries,...overrides})
    if(Object.hasOwn(downloads,u)){const d=downloads[u];return d instanceof Response?d:json(d)}
    return new Response(null,{status:404})
  })
}
async function cached(s:Source,path='decks/pl.json',sha=C):Promise<Entry>{return {sourceKey:s.key,config:{owner:s.owner,repo:s.repo,branch:s.branch,directory:s.directory},deck,gameId:await gameId(s.key,deck.id),path,blobSha:sha,lastSeenCommit:D,status:'active'}}
describe('commit-pinned GitHub discovery',()=>{
  it('discovers nested regular JSON only and fetches pinned encoded URLs',async()=>{
    const u=raw+'decks/nested/%C5%81%C3%B3d%C5%BA%20%231.json'
    const get=fixture([dir,{...dir,path:'decks/nested'},blob('decks2/no.json'),blob('decks/no.JSON'),{...blob('decks/link.json'),mode:'120000'}, {path:'decks/sub',type:'commit',mode:'160000',sha:C},
      {...blob('decks/nested/Łódź #1.json'),mode:'100755',url:'https://evil.example/x',download_url:'https://evil.example/y'}],{}, {[u]:deck})
    const s=await source();const result=await downloadSnapshot(s,[],new Set(),{get,signal:signal()})
    expect(result.commitSha).toBe(A);expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({path:'decks/nested/Łódź #1.json',deck,gameId:await gameId(s.key,'pl')})
    expect(get.mock.calls.map(c=>c[0])).toEqual([branch,tree,u])
  })
  it('shortcuts only a previous successful commit',async()=>{
    const get=fixture([dir]);const s=await source({lastSuccessfulCommit:A})
    const result=await downloadSnapshot(s,[],new Set(),{get,signal:signal()})
    expect(result.unchanged).toBe(true);expect(get.mock.calls.map(c=>c[0])).toEqual([branch])
    get.mockClear();await discover(config,D,{get,signal:signal()});expect(get.mock.calls.map(c=>c[0])).toEqual([branch,tree])
  })
  it('does not download an unchanged blob or uniquely matched rename',async()=>{
    const s=await source({lastSuccessfulCommit:D}),old=await cached(s)
    for(const path of ['decks/pl.json','decks/renamed.json']){
      const get=fixture([dir,blob(path)])
      const result=await downloadSnapshot(s,[old],new Set(),{get,signal:signal()})
      expect(result.entries[0]).toMatchObject({deck,path,gameId:old.gameId,lastSeenCommit:A})
      expect(get.mock.calls.map(c=>c[0])).toEqual([branch,tree])
    }
  })
  it('requires directory on first scan and distinguishes complete removal from missing branch',async()=>{
    const get=fixture([])
    await expect(discover(config,null,{get,signal:signal()})).rejects.toThrow(/directory/i)
    await expect(discover(config,D,{get,signal:signal()})).resolves.toMatchObject({candidates:[]})
    await expect(discover(config,null,{get:fixture([dir]),signal:signal()})).resolves.toMatchObject({candidates:[]})
    await expect(discover({...config,directory:''},null,{get,signal:signal()})).resolves.toMatchObject({candidates:[]})
    await expect(discover(config,D,{get:async()=>new Response(null,{status:404}),signal:signal()})).rejects.toMatchObject({failure:{kind:'http'}})
  })
  it.each([{truncated:true},{sha:D},{tree:{}},{truncated:undefined}])('rejects incomplete listing %j',async(overrides)=>{
    await expect(discover(config,D,{get:fixture([dir],overrides),signal:signal()})).rejects.toThrow()
  })
  it.each([
    [dir,blob('decks/a.json'),blob('decks/a.json')],[dir,blob('decks/../a.json')],[dir,blob('decks/a.json','bad')],
    [dir,blob('decks/a.json',C,-1)],[dir,{...blob('decks/a.json'),mode:'999999'}],[dir,{...blob('decks/a.json'),type:'unknown'}],
    [dir,{...blob('decks/a.json'),size:undefined}],[dir,blob('decks/a.json',C,1000001)],
    [dir,blob('decks/a.json',C,900000),blob('decks/b.json',C,900000),blob('decks/c.json',C,900000)],
    [dir,...Array.from({length:101},(_,i)=>blob('decks/'+i+'.json'))]
  ].map(entries=>[entries]))('rejects malformed or over-budget listing %#',async(entries)=>{
    const get=fixture(entries);await expect(discover(config,D,{get,signal:signal()})).rejects.toThrow();expect(get.mock.calls).toHaveLength(2)
  })
  it('rejects oversized API body and oversized entry count',async()=>{
    await expect(discover(config,null,{get:async()=>new Response(' '.repeat(8000001)),signal:signal()})).rejects.toThrow(/limit/)
    const get=fixture(Array.from({length:100001},(_,i)=>({path:'d'+i,type:'tree',mode:'040000',sha:B})))
    await expect(discover(config,null,{get,signal:signal()})).rejects.toThrow()
  })
  it('rejects duplicate original IDs rather than partially applying',async()=>{
    const get=fixture([dir,blob('decks/a.json'),blob('decks/b.json',D)],{}, {[raw+'decks/a.json']:deck,[raw+'decks/b.json']:deck})
    await expect(downloadSnapshot(await source(),[],new Set(),{get,signal:signal()})).rejects.toThrow(/duplicate/i)
  })
  it.each([ { ...deck,id:'mix'}, {...deck,id:'repo-'+'a'.repeat(64)}, {...deck,words:[]},new Response(new Uint8Array([255])),new Response('{'),new Response(null,{status:404}) ])('reports offending path for invalid download %#',async(payload)=>{
    const get=fixture([dir,blob('decks/a.json'),blob('decks/b.json',D)],{}, {[raw+'decks/a.json']:deck,[raw+'decks/b.json']:payload})
    await expect(downloadSnapshot(await source(),[],new Set(['mix']),{get,signal:signal()})).rejects.toThrow(/decks\/b\.json/)
  })
  it('cancels a pending download and does not fetch later files',async()=>{
    const c=new AbortController()
    const get=vi.fn(async(url:string|URL|Request)=>{
      if(String(url)===branch)return json({commit:{sha:A,commit:{tree:{sha:B}}}})
      if(String(url)===tree)return json({sha:B,truncated:false,tree:[dir,blob('decks/a.json'),blob('decks/b.json')]})
      c.abort();return new Response('never')
    })
    await expect(downloadSnapshot(await source(),[],new Set(),{get,signal:c.signal})).rejects.toMatchObject({failure:{kind:'cancelled'}})
    expect(get.mock.calls).toHaveLength(3)
  })
  it('validates actual aggregate bytes regardless of declared size',async()=>{
    const big={...deck,words:Array.from({length:2000},(_,i)=>'Ż'.repeat(190)+i)}
    const get=fixture([dir,blob('decks/a.json'),blob('decks/b.json'),blob('decks/c.json')],{}, {[raw+'decks/a.json']:{...big,id:'a'},[raw+'decks/b.json']:{...big,id:'b'},[raw+'decks/c.json']:{...big,id:'c'}})
    await expect(downloadSnapshot(await source(),[],new Set(),{get,signal:signal()})).rejects.toThrow(/limit/)
  })
})
