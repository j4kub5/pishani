import {describe,it,expect} from 'vitest'
import {reconcile} from './reconcile'
import {parseSource,sourceKey,gameId} from './identity'
import type {Entry,Source,SourceSnapshot} from './types'
const A='a'.repeat(40),B='b'.repeat(40)
async function fixture(repo='one'){
  const config=parseSource('owner/'+repo),key=await sourceKey(config)
  const source:Source={...config,key,auto:true,lastAttemptAt:null,lastSuccessAt:null,lastSuccessfulCommit:null,lease:null,failure:null,summary:null}
  async function entry(id='pl',overrides:Partial<Entry>={}):Promise<Entry>{
    return {sourceKey:key,config,deck:{id,title:'Polska',tag:'PL',blurb:'',words:['Łódź']},gameId:await gameId(key,id),path:'decks/'+id+'.json',blobSha:A,lastSeenCommit:A,status:'active',...overrides}
  }
  return {source,entry}
}
const snap=(entries:Entry[],unchanged=false):SourceSnapshot=>({commitSha:B,unchanged,entries})
const summary=(x:Record<string,number>)=>({added:0,updated:0,unchanged:0,missing:0,restored:0,...x})
describe('source reconciliation',()=>{
  it('adds new entries without changing other sources or input objects',async()=>{
    const a=await fixture(),b=await fixture('two'),old=await b.entry(),next=await a.entry('pl',{lastSeenCommit:B})
    Object.freeze(old);Object.freeze(next);Object.freeze(next.deck.words);Object.freeze(next.deck)
    const prior=Object.freeze([old]);const result=reconcile(a.source,prior,snap([next]))
    expect(result.entries).toEqual([old,next]);expect(result.entries[0]).toBe(old);expect(prior).toEqual([old]);expect(result.summary).toEqual(summary({added:1}))
  })
  it('updates content and renamed path with stable game identity',async()=>{
    const a=await fixture(),old=await a.entry()
    const changed={...old,deck:{...old.deck,words:['Gdańsk']},blobSha:B,lastSeenCommit:B}
    const r=reconcile(a.source,[old],snap([changed]));expect(r.entries[0]).toEqual(changed);expect(r.entries[0].gameId).toBe(old.gameId);expect(r.summary).toEqual(summary({updated:1}))
    const renamed={...changed,path:'decks/renamed.json'}
    expect(reconcile(a.source,r.entries,snap([renamed])).summary).toEqual(summary({updated:1}))
  })
  it('counts unchanged and retains missing on repeated successful scans',async()=>{
    const a=await fixture(),old=await a.entry(),missing=await a.entry('other',{status:'missing'})
    const r=reconcile(a.source,[old,missing],snap([],true))
    expect(r.entries).toEqual([old,missing]);expect(r.summary).toEqual(summary({unchanged:1,missing:1}))
    const full=reconcile(a.source,[old,missing],snap([{...old,lastSeenCommit:B}]))
    expect(full.summary).toEqual(summary({unchanged:1,missing:1}));expect(full.entries[1]).toEqual(missing)
  })
  it('marks absent entries missing and restores them with stable IDs',async()=>{
    const a=await fixture(),old=await a.entry()
    const r=reconcile(a.source,[old],snap([]))
    expect(r.entries).toEqual([{...old,status:'missing'}]);expect(r.summary).toEqual(summary({missing:1}))
    const restored={...old,lastSeenCommit:B,blobSha:B}
    const rr=reconcile(a.source,r.entries,snap([restored]))
    expect(rr.entries).toEqual([restored]);expect(rr.summary).toEqual(summary({restored:1}))
  })
  it('retains old ID when file is reused for a different ID',async()=>{
    const a=await fixture(),old=await a.entry(),next=await a.entry('new',{path:old.path,lastSeenCommit:B})
    const r=reconcile(a.source,[old],snap([next]));expect(r.entries).toEqual([{...old,status:'missing'},next]);expect(r.summary).toEqual(summary({missing:1,added:1}))
  })
  it('reconnects detached entries only after a full snapshot',async()=>{
    const a=await fixture(),old=await a.entry('pl',{status:'disconnected'}),other=await a.entry('other',{status:'disconnected'})
    expect(reconcile(a.source,[old,other],snap([],true)).entries).toEqual([old,other])
    const present={...old,status:'active' as const,lastSeenCommit:B}
    const r=reconcile(a.source,[old,other],snap([present]))
    expect(r.entries).toEqual([present,{...other,status:'missing'}]);expect(r.summary).toEqual(summary({restored:1,missing:1}))
  })
  it('rejects invalid scope, duplicate identity and internal ID collision',async()=>{
    const a=await fixture(),b=await fixture('two'),old=await a.entry('pl',{lastSeenCommit:B}),other=await b.entry('pl',{lastSeenCommit:B})
    expect(()=>reconcile(a.source,[],snap([old,old]))).toThrow()
    expect(()=>reconcile(a.source,[],snap([other]))).toThrow()
    expect(()=>reconcile(a.source,[],snap([{...old,path:'elsewhere/x.json'}]))).toThrow()
    expect(()=>reconcile(a.source,[],snap([{...old,status:'missing'}]))).toThrow()
    expect(()=>reconcile(a.source,[other],snap([{...old,gameId:other.gameId}]))).toThrow()
    expect(()=>reconcile(a.source,[old],snap([{...old,gameId:other.gameId}]))).toThrow()
    expect(()=>reconcile(a.source,[],snap([old],true))).toThrow()
  })
})
