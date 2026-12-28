import {describe,it,expect} from 'vitest'
import {customDeckStore,repoDeckStore,deckById,playableRepoDeck,MIX,QUIZ_ONLY,visibleMix} from '../index'
import {createCustomDeckStore,CUSTOM_DECKS_KEY} from '../../store/customDeckStore'
import {createRepoDeckStore,REPO_DECKS_KEY} from '../../store/repoDeckStore'
import {parseSource,sourceKey,gameId} from './identity'
import {serializeDeck,parseDeck} from '../customDecks'
import type {Entry} from './types'
const sha='a'.repeat(40),deck={id:'integration-pl',title:'Polska',tag:'PL',blurb:'',words:['Łódź']}
function backing(initial:Record<string,string>={}){
  const m=new Map(Object.entries(initial))
  return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)}}
}
async function fixture(repo:string){
  const config=parseSource('owner/'+repo),key=await sourceKey(config)
  const entry:Entry={sourceKey:key,config,deck,gameId:await gameId(key,deck.id),path:'decks/pl.json',blobSha:sha,lastSeenCommit:sha,status:'active'}
  return {config,key,entry}
}
describe('repository and manual deck compatibility',()=>{
  it('resolves local and two remote decks independently while including visible words in MIX',async()=>{
    await repoDeckStore.ready
    const before=repoDeckStore.get(),mix=[...MIX.words],a=await fixture('one'),b=await fixture('two')
    const original=localStorage.getItem('pishani:v0')
    try{
      customDeckStore.save(deck)
      const localRaw=localStorage.getItem(CUSTOM_DECKS_KEY)
      repoDeckStore.add(a.config,a.key,true);repoDeckStore.add(b.config,b.key,true)
      repoDeckStore.commit({...repoDeckStore.get(),entries:[a.entry,b.entry]})
      expect(deckById(deck.id)?.words).toEqual(deck.words)
      expect(deckById(a.entry.gameId)).toEqual(playableRepoDeck(a.entry))
      expect(deckById(b.entry.gameId)?.id).toBe(b.entry.gameId)
      expect(deckById(a.entry.gameId)?.quizOnly).not.toBe(true)
      expect(MIX.words).toEqual(mix);expect(deckById('mix')?.words).toEqual(deck.words);expect(visibleMix(true).words).toEqual([...new Set([...mix,...deck.words])]);expect(deckById(QUIZ_ONLY[0].id)).toBe(QUIZ_ONLY[0])
      expect(localStorage.getItem(CUSTOM_DECKS_KEY)).toBe(localRaw)
      expect(localStorage.getItem('pishani:v0')).toBe(original)
      expect(parseDeck(serializeDeck(a.entry.deck),new Set())).toEqual(deck)
      expect(()=>customDeckStore.save({...deck,id:a.entry.gameId},true)).toThrow(/reserved/i)
      expect(deckById(a.entry.gameId)?.words).toEqual(deck.words)
    }finally{repoDeckStore.commit(before);customDeckStore.remove(deck.id)}
  })
  it('rejects new internal IDs while allowing explicitly replaced legacy manual copies',async()=>{
    const f=await fixture('legacy'),legacy={...deck,id:f.entry.gameId},b=backing({[CUSTOM_DECKS_KEY]:JSON.stringify([legacy])})
    const local=createCustomDeckStore(b,new Set())
    expect(local.get()).toEqual([legacy])
    expect(()=>local.save({...legacy,title:'Updated'})).toThrow()
    local.save({...legacy,title:'Updated'},true)
    expect(local.get()[0].title).toBe('Updated')
    expect(()=>local.save({...deck,id:'repo-'+'a'.repeat(64)},true)).toThrow(/reserved/i)
  })
  it('quarantines legacy collision on re-upgrade and preserves old data formats',async()=>{
    const f=await fixture('rollback'),b=backing({'pishani:v0':'stats',[CUSTOM_DECKS_KEY]:JSON.stringify([deck])})
    const local=createCustomDeckStore(b,new Set())
    const opts={reserved:new Set<string>(),localIds:()=>new Set(local.get().map(x=>x.id)),localStale:()=>local.hasExternalChange()}
    const repo=createRepoDeckStore(b,opts);await repo.ready;repo.add(f.config,f.key,true);repo.commit({...repo.get(),entries:[f.entry]})
    const repoRaw=b.getItem(REPO_DECKS_KEY)
    // Simulate old release, which had no namespace restriction and ignored new key.
    b.setItem(CUSTOM_DECKS_KEY,JSON.stringify([deck,{...deck,id:f.entry.gameId,title:'Legacy'}]))
    const upgraded=createCustomDeckStore(b,new Set()),re=createRepoDeckStore(b,{...opts,localIds:()=>new Set(upgraded.get().map(x=>x.id)),localStale:()=>upgraded.hasExternalChange()});await re.ready
    expect(upgraded.get()).toHaveLength(2);expect(re.playable()).toEqual([]);expect(re.conflicts()).toEqual([f.entry])
    expect(b.getItem(REPO_DECKS_KEY)).toBe(repoRaw);expect(b.getItem('pishani:v0')).toBe('stats')
  })
  it('checks other-store staleness before manual mutations but permits local edits when remote cache is corrupt',async()=>{
    const b=backing({[REPO_DECKS_KEY]:'broken'}),repo=createRepoDeckStore(b,{reserved:new Set(),localIds:()=>new Set(),localStale:()=>false});await repo.ready
    const local=createCustomDeckStore(b,new Set(),()=>repo.hasExternalChange())
    expect(repo.blocked).toBe(true);local.save(deck)
    const raw=b.getItem(CUSTOM_DECKS_KEY)
    b.setItem(REPO_DECKS_KEY,'different')
    expect(()=>local.save({...deck,title:'Overwrite'},true)).toThrow(/reload/i)
    expect(()=>local.remove(deck.id)).toThrow(/reload/i)
    expect(b.getItem(CUSTOM_DECKS_KEY)).toBe(raw)
  })
})
