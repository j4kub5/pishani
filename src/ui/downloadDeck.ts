import type {Deck} from '../data/types'
import {serializeDeck} from '../data/customDecks'
export function downloadJson(raw:string,filename:string){
  const blob=new Blob([raw],{type:'application/json;charset=utf-8'})
  const href=URL.createObjectURL(blob),link=document.createElement('a')
  link.href=href;link.download=filename;document.body.appendChild(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(href),1000)
}
export function downloadDeck(deck:Deck){downloadJson(serializeDeck(deck),deck.id+'.json')}
