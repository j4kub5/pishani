import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const origin = 'http://127.0.0.1:4173/'
const chrome = 'http://127.0.0.1:9222'
async function until(fn, label, timeout=20000) {
  const end = Date.now()+timeout
  let error
  while(Date.now()<end) {
    try { const value=await fn(); if(value) return value } catch(e) { error=e }
    await sleep(150)
  }
  throw Error(label+' timed out'+(error?': '+error.message:''))
}
async function page() {
  const t=await (await fetch(chrome+'/json/new?about:blank',{method:'PUT'})).json()
  const ws=new WebSocket(t.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})})
  let seq=0
  const pending=new Map()
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const {resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result)}})
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
  const js=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value}
  const wait=(expr,label,timeout)=>until(()=>js(expr),label,timeout)
  const click=async(text)=>{await wait('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim().includes('+JSON.stringify(text)+')&&!b.disabled)','button '+text);await js('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim().includes('+JSON.stringify(text)+')&&!b.disabled).click()')}
  const set=async(selector,value)=>js('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event("input",{bubbles:true}))})()')
  const metrics=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:height})
  await send('Page.enable');await send('Network.enable')
  return {send,js,wait,click,set,metrics,close:()=>ws.close()}
}
const home='!!document.querySelector("section[aria-label=\\"My decks\\"]")'
const manager='document.querySelector("h1")?.textContent==="My decks."'
await until(async()=> (await fetch(origin)).ok,'preview server')
await until(async()=> (await fetch(chrome+'/json/version')).ok,'Chrome CDP')
const a=await page(),b=await page()
try {
  await a.metrics(320,640);await b.metrics(320,640)
  // This test isolates local imports. Start with an explicit empty repo cache
  // (opt-out); the separate repo-sync smoke tests the real default subscription.
  const seed=await a.send('Page.addScriptToEvaluateOnNewDocument',{source:
    'localStorage.setItem("pishani:repo-decks:v1",JSON.stringify({v:1,sources:[],entries:[],retryNotBefore:null}));'+
    'localStorage.setItem("pishani:v0",JSON.stringify({v:0,settings:{mode:"swipe",setupSeen:true,sound:false,vibration:false},best:{},history:[],seen:{}}))'
  })
  await a.send('Page.navigate',{url:origin});await a.wait(home,'initial home')
  await a.send('Page.removeScriptToEvaluateOnNewDocument',{identifier:seed.identifier})
  assert.equal(await a.js('!!navigator.locks'),true)
  await b.send('Page.navigate',{url:origin});await b.wait(home,'second tab')
  await a.click('Add / manage decks');await a.wait(manager,'manager')
  await a.click('Text');await a.set('input','A'.repeat(100));await a.set('input[maxlength="60"]','B'.repeat(60));await a.set('textarea','W'.repeat(200))
  await a.click('Add deck')
  try {
    await a.wait('document.querySelector(".custom-deck-form + [role=status]")?.textContent.includes("Added")','text save')
  }catch(e){throw Error(e.message+'; UI: '+await a.js('document.querySelector(".deck-manager").innerText'))}
  await a.click('← Decks');await a.wait(home,'return home')
  assert.equal(await a.js('document.querySelector(".custom-deck-slab .deck-tag").textContent.endsWith("1 cards")'),true)
  assert.equal(await a.js('(()=>{const s=document.querySelector(".custom-deck-slab"),r=s.getBoundingClientRect();return [...s.querySelector(".deck-title").getClientRects()].every(t=>t.left>=r.left-1&&t.right<=r.right+1)})()'),true,'long title fits narrow card')
  await b.wait('document.body.textContent.includes("Decks changed in another tab")','storage event')
  await b.click('Add / manage decks');await b.wait(manager,'stale manager')
  assert.equal(await b.js('document.querySelector("fieldset").disabled'),true,'stale writer is blocked')
  await b.click('Reload before editing');await b.wait(home,'reload second tab')
  await b.click('Add / manage decks');await b.wait(manager,'fresh manager')
  await b.click('URL');await b.set('input[type=url]','https://raw.githubusercontent.com/j4kub5/pishani/'+(process.env.GITHUB_SHA || '625644a4db4e43fdc34274c6270d0128d5de58d6')+'/docs/examples/polish-history.json')
  await b.click('Add deck');await b.wait('document.querySelector(".custom-deck-form + [role=status]")?.textContent.includes("Added Historia Polski")','real GitHub raw import',30000)
  console.log('PASS: real HTTPS Raw JSON import, Web Locks, stale-tab notification and narrow card title')
  await a.wait('document.body.textContent.includes("Decks changed in another tab")','first tab detects second write')
  await a.click('Reload');await a.wait(home,'refresh first tab')
  assert.equal(await a.js('document.querySelectorAll(".custom-deck-slab").length'),2)
  await a.metrics(640,320)
  await a.js('document.querySelector(".custom-deck-slab").click()')
  await a.click('Start')
  await a.wait('!!document.querySelector(".stage.tone-concrete")','ready round')
  await a.js('document.querySelector(".stage.tone-concrete").click()')
  await a.wait('!!document.querySelector(".fit-text")','long word round')
  await until(()=>a.js('(()=>{const el=document.querySelector(".fit-text"),box=el?.parentElement;if(!el||!box)return false;const c=getComputedStyle(box);return el.textContent.length===200&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=box.clientHeight-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom)+1})()'),'full 200-character word fits landscape')
  await a.click('Correct');await a.wait('!!document.querySelector(".results")','one-card round ends')
  console.log('PASS: landscape long word fitting and one-card game results')
  await a.click('Decks');await a.wait(home,'home before offline')
  await until(()=>a.js('!!navigator.serviceWorker.controller'),'service worker control',30000)
  await a.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  await a.send('Page.reload');await a.wait(home,'offline reload')
  assert.equal(await a.js('document.querySelectorAll(".custom-deck-slab").length'),2)
  assert.equal(await a.js('document.body.textContent.includes("Historia Polski")'),true)
  console.log('PASS: offline PWA reload retains both imported decks')
} finally {a.close();b.close()}
