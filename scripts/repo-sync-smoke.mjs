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
const manager='!!document.querySelector(".repo-manager")'
const key='pishani:repo-decks:v1',localKey='pishani:custom-decks:v1',statsKey='pishani:v0'
const state=p=>p.js('JSON.parse(localStorage.getItem('+JSON.stringify(key)+'))')
const current=p=>p.js('JSON.parse(localStorage.getItem('+JSON.stringify(statsKey)+'))')
const clickRepo=async(p,title)=>p.js('Array.from(document.querySelectorAll(".repo-shelf button")).find(b=>b.querySelector(".deck-title").textContent.startsWith('+JSON.stringify(title)+')).click()')
const fixtures='docs/examples/repository-sync'
const s=(n)=>n.repeat(40)
const history={id:'repo-fixture-history',title:'Historia Polski',tag:'Historia',blurb:'Public smoke-test example',words:['Mieszko I','Bitwa pod Grunwaldem','Konstytucja 3 maja']}
const geo={id:'repo-fixture-geography',title:'Geografia Polski — '+'G'.repeat(81),tag:'Geografia',blurb:'Long-title and long-word fixture',words:['W'.repeat(200)]}
const local={...history,title:'Independent local copy',words:['LOCAL']}
const stats={v:0,settings:{mode:'swipe',setupSeen:true,sound:false,vibration:false},best:{[local.id]:7},history:[{deckId:local.id,mode:'swipe',seconds:60,score:7,shown:7,at:42}],seen:{[local.id]:['LOCAL']}}
async function openManager(p){await p.click('Add / manage decks');await p.wait(manager,'repository manager')}
async function sync(p){await p.click('Sync now');await p.wait('!document.body.textContent.includes("Synchronizing…")','sync completes',40000)}
async function mock(p,revision,files,{invalid=false,truncated=false}={}){
  const branch='https://api.github.com/repos/j4kub5/pishani/branches/feat%2Fcustom-decks'
  const commit=s(revision),tree=s('f')
  const listing=[{path:fixtures,type:'tree',mode:'040000',sha:tree},...files.map(f=>({path:fixtures+'/'+f.name,type:'blob',mode:'100644',sha:f.blob,size:JSON.stringify(f.deck).length*3}))]
  const routes={
    [branch]:{commit:{sha:commit,commit:{tree:{sha:tree}}}},
    ['https://api.github.com/repos/j4kub5/pishani/git/trees/'+tree+'?recursive=1']:{sha:tree,truncated,tree:listing},
    ...Object.fromEntries(files.map(f=>['https://raw.githubusercontent.com/j4kub5/pishani/'+commit+'/'+fixtures+'/'+f.name,f.deck]))
  }
  await p.js('window.__repoCalls=[];window.fetch=async(url,options)=>{window.__repoCalls.push(String(url));const routes='+JSON.stringify(routes)+';if(!Object.hasOwn(routes,String(url)))throw Error("Unexpected mock URL "+url);return new Response('+ (invalid?'String(url).includes("raw.githubusercontent.com")?"{bad":':'') +'JSON.stringify(routes[String(url)]),{status:200,headers:{"content-type":"application/json"}})}')
}
await until(async()=> (await fetch(origin)).ok,'preview server')
await until(async()=> (await fetch(chrome+'/json/version')).ok,'Chrome CDP')
const a=await page(),b=await page()
try {
  // Layout regression first: no dependence on the availability of GitHub.
  await a.send('Page.bringToFront');await a.metrics(640,320)
  const ten={...local,id:'review-ten',title:'Ten cards',words:Array.from({length:10},(_,i)=>'Word '+i)}
  const seed=await a.send('Page.addScriptToEvaluateOnNewDocument',{source:
    'localStorage.setItem('+JSON.stringify(key)+',JSON.stringify({v:1,sources:[],entries:[],retryNotBefore:null}));'+
    'localStorage.setItem('+JSON.stringify(localKey)+',JSON.stringify('+JSON.stringify([ten])+'));'+
    'localStorage.setItem('+JSON.stringify(statsKey)+',JSON.stringify({v:0,settings:{mode:"swipe",gameFormat:"czolko",czolkoControl:"swipe",czolkoSeconds:10,setupSeen:true,sound:false,vibration:false},best:{},history:[],seen:{}}))'
  })
  await a.send('Page.navigate',{url:origin});await a.wait(home,'local layout test home')
  await a.send('Page.removeScriptToEvaluateOnNewDocument',{identifier:seed.identifier})
  await a.click('Ten cards');await a.click('Start')
  await a.wait('!!document.querySelector(".stage.tone-concrete")','ten-card ready')
  await a.js('document.querySelector(".stage.tone-concrete").click()')
  await a.wait('!!document.querySelector(".fit-text")','ten-card playing')
  for(let i=1;i<=10;i++){
    await a.click('Correct')
    if(i<10)await a.wait('!document.querySelector(".flood") && document.querySelector(".word-index").textContent.includes('+JSON.stringify(String(i+1).padStart(2,'0')+'/10')+')','ten-card next')
  }
  await a.wait('!!document.querySelector(".results")','ten-card results')
  await a.metrics(320,640)
  await a.wait('document.documentElement.clientWidth===320','320px viewport')
  assert.equal(await a.js('document.querySelector(".big-score").textContent'),'10/10')
  const layout=await a.js('(()=>{const hero=document.querySelector(".results-hero"),score=document.querySelector(".big-score"),r=score.getBoundingClientRect(),h=hero.getBoundingClientRect();return {fits:r.left>=h.left-8&&r.right<=h.right+1&&hero.scrollWidth<=hero.clientWidth+1,hero:h.toJSON(),score:r.toJSON(),width:hero.clientWidth,scroll:hero.scrollWidth,children:[...hero.children].map(e=>({className:e.className,rect:e.getBoundingClientRect().toJSON(),font:getComputedStyle(e).fontSize,position:getComputedStyle(e).position,transform:getComputedStyle(e).transform})),grid:getComputedStyle(hero).gridTemplateColumns,viewport:innerWidth}})()')
  assert.equal(layout.fits,true,'10/10 results fit narrow viewport: '+JSON.stringify(layout))
  console.log('PASS: Czółko ten-card results fit 320px')
  // Return this disposable browser to a clean repository/settings state.
  await a.js('localStorage.clear()')
  await a.send('Page.reload');await a.wait(home,'fresh home for repository sync')

  assert.equal(await a.js('!!navigator.locks'),true)
  try {
    // Coordinator has a 90-second attempt deadline; allow it to report its
    // actual error rather than masking it with an earlier harness timeout.
    await a.wait('JSON.parse(localStorage.getItem('+JSON.stringify(key)+')||"null")?.sources[0]?.lastSuccessAt!=null','automatic Polish repository first sync',100000)
  }catch(e){
    const snapshot=await state(a)
    throw Error(e.message+'; source='+JSON.stringify(snapshot?.sources)+'; retryNotBefore='+snapshot?.retryNotBefore+'; entries='+snapshot?.entries?.length+'; browser='+JSON.stringify(await a.js('({online:navigator.onLine,visibility:document.visibilityState,locks:!!navigator.locks,body:document.body.innerText.slice(0,2000)})')))
  }
  const initial=await state(a)
  assert.ok(initial.entries.length>0,'default repository contains decks')
  assert.ok(initial.entries.every(e=>e.status==='active' && e.lastSeenCommit===initial.sources[0].lastSuccessfulCommit))
  console.log('Polish collection: '+initial.entries.length+' decks, '+initial.entries.reduce((n,e)=>n+e.deck.words.length,0)+' words, commit '+initial.sources[0].lastSuccessfulCommit)
  assert.equal(initial.sources.length,1)
  assert.deepEqual([initial.sources[0].owner,initial.sources[0].repo,initial.sources[0].branch,initial.sources[0].directory,initial.sources[0].auto],['j4kub5','pishani-decks','main','decks',true])
  assert.equal(await a.js('document.querySelectorAll("main.home > .shelf").length'),1)
  await openManager(a)
  await a.wait('!document.body.textContent.includes("Synchronizing…")','initial sync settled')
  assert.equal(await a.js('document.querySelector(".repo-preset input").checked'),true)
  await a.js('window.confirm=()=>true;document.querySelector(".repo-preset input").click()')
  await a.wait('JSON.parse(localStorage.getItem('+JSON.stringify(key)+')).sources.length===0','default opt out')
  await a.send('Page.reload');await a.wait(home,'reload opted out')
  assert.equal((await state(a)).sources.length,0)
  assert.equal((await state(a)).entries.length,initial.entries.length)
  console.log('PASS: fresh default Polish subscription, hidden originals and persistent disconnect with retained decks')
  // Reset only the disposable fixture cache for the existing independent-source scenario.
  await a.js('localStorage.setItem('+JSON.stringify(key)+',JSON.stringify({v:1,sources:[],entries:[],retryNotBefore:null}))')
  await a.js('localStorage.setItem('+JSON.stringify(localKey)+','+JSON.stringify(JSON.stringify([local]))+');localStorage.setItem('+JSON.stringify(statsKey)+','+JSON.stringify(JSON.stringify(stats))+')')
  await a.send('Page.reload');await a.wait(home,'seeded home')
  const localRaw=await a.js('localStorage.getItem('+JSON.stringify(localKey)+')'),statsRaw=await a.js('localStorage.getItem('+JSON.stringify(statsKey)+')')
  await openManager(a)
  const p='.repo-manager form input'
  await a.set(p+'[placeholder="owner/repository"]','j4kub5/pishani')
  await a.set(p+':not([placeholder])','feat/custom-decks')
  await a.set(p+'[placeholder="decks"]',fixtures)
  await a.click('Add & sync')
  try {
    await a.wait('JSON.parse(localStorage.getItem('+JSON.stringify(key)+')||"null")?.entries.length===2','real GitHub API / Raw sync',40000)
  }catch(e){throw Error(e.message+'; UI: '+await a.js('document.querySelector(".repo-manager").innerText'))}
  const real=await state(a),entry=id=>real.entries.find(e=>e.deck.id===id)
  const hid=entry(history.id).gameId,gid=entry(geo.id).gameId
  assert.deepEqual(entry(history.id).deck,history);assert.deepEqual(entry(geo.id).deck,geo)
  assert.equal(await a.js('localStorage.getItem('+JSON.stringify(localKey)+')'),localRaw)
  assert.equal(await a.js('localStorage.getItem('+JSON.stringify(statsKey)+')'),statsRaw)
  console.log('PASS: real public GitHub API + immutable Raw sync; nested JSON; old local decks and statistics untouched')
  await sync(a);assert.equal((await state(a)).entries.length,2)
  await a.click('← Decks');await a.wait(home,'grouped home')
  assert.equal(await a.js('document.querySelector("main.home > .shelf").getAttribute("aria-label")'), 'My decks')
  assert.equal(await a.js('document.querySelectorAll(".repo-shelf button").length'),2)
  for(const width of [320,1100]){
    await a.metrics(width,640)
    await a.wait('(()=>{const row=document.querySelector(".mix-row"),shelf=document.querySelector("section[aria-label=\\\"My decks\\\"]");if(!row||!shelf)return false;const margin=parseFloat(getComputedStyle(row).marginTop),gap=row.getBoundingClientRect().top-shelf.getBoundingClientRect().bottom;return margin>=16&&margin<=24&&gap>=15&&gap<=25})()','MIX gap at '+width+'px')
  }
  await a.metrics(320,640)
  console.log('PASS: responsive MIX spacing on mobile and desktop')
  assert.equal(await a.js('(()=>{const s=[...document.querySelectorAll(".repo-shelf button")].find(b=>b.textContent.includes("Geografia Polski"));const r=s.getBoundingClientRect();return s.scrollWidth<=s.clientWidth+1&&[...s.querySelectorAll(".deck-title,.repo-deck-status")].every(t=>t.scrollWidth<=t.clientWidth+1&&t.getBoundingClientRect().right<=r.right+1)})()'),true,'long title and provenance fit')
  await a.wait('!!navigator.serviceWorker.controller','service worker control',30000)
  await a.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  await a.send('Page.reload');await a.wait('document.querySelectorAll(".repo-shelf button").length===2','offline cache hydration')
  await openManager(a)
  await a.js('window.__exported=null;const create=URL.createObjectURL;URL.createObjectURL=b=>{window.__exported=b;return create.call(URL,b)};HTMLAnchorElement.prototype.click=function(){}')
  await a.js('document.querySelector(".repo-entry button").click()')
  const exported=await a.js('(async()=>JSON.parse(await window.__exported.text()))()')
  assert.ok([history.id,geo.id].includes(exported.id));assert.ok(!Object.hasOwn(exported,'gameId'))
  await a.click('← Decks');await a.wait(home,'offline home')
  await a.metrics(640,320);await clickRepo(a,'Geografia Polski')
  await a.click('Start');await a.wait('!!document.querySelector(".stage.tone-concrete")','ready round')
  await a.js('document.querySelector(".stage.tone-concrete").click()')
  await a.wait('!!document.querySelector(".fit-text")','offline round')
  await until(()=>a.js('(()=>{const el=document.querySelector(".fit-text"),box=el?.parentElement;if(!el||!box)return false;const c=getComputedStyle(box);return el.textContent.length===200&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=box.clientHeight-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom)+1})()'),'200-char word fits landscape')
  await a.click('Correct');await a.wait('!!document.querySelector(".results")','offline results')
  const played=await current(a);assert.equal(played.history[0].deckId,gid);assert.equal(played.best[gid],1);assert.equal(played.best[local.id],7)
  await a.click('Decks');await a.wait(home,'return from results')
  console.log('PASS: 320px source/title fit; offline reload, portable export and 640x320 word round with namespaced score')
  await a.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1})
  await a.metrics(320,640);await openManager(a)
  // Second tab holds the real prior snapshot. Mock only the first tab's
  // transport from this point; GitHub files and refs are never mutated.
  await b.send('Page.navigate',{url:origin});await b.wait('document.querySelectorAll(".repo-shelf button").length===2','second tab hydrated')
  await a.send('Page.bringToFront');await a.wait('document.visibilityState==="visible"','first tab foreground')
  const statsAfter=await a.js('localStorage.getItem('+JSON.stringify(statsKey)+')')
  const updated={...history,title:'Historia updated',words:['Nowe słowo']}
  const geofile={name:'nested/geography.json',blob:entry(geo.id).blobSha,deck:geo}
  await mock(a,'b',[{name:'renamed.json',blob:s('1'),deck:updated},geofile])
  await sync(a);let cache=await state(a)
  assert.equal(cache.entries.find(e=>e.gameId===hid).path,fixtures+'/renamed.json')
  assert.deepEqual(cache.entries.find(e=>e.gameId===hid).deck,updated)
  assert.equal(cache.entries.length,2)
  await b.wait('document.body.textContent.includes("Decks changed in another tab")','repo stale tab notice')
  await b.send('Page.bringToFront');await openManager(b);assert.equal(await b.js('document.querySelector(".repo-manager fieldset").disabled'),true)
  await a.send('Page.bringToFront');await a.wait('document.visibilityState==="visible"','first tab foreground again')
  await mock(a,'c',[geofile]);await sync(a);cache=await state(a)
  assert.equal(cache.entries.find(e=>e.gameId===hid).status,'missing')
  await mock(a,'d',[{name:'restored.json',blob:s('1'),deck:updated},geofile]);await sync(a)
  cache=await state(a);assert.equal(cache.entries.find(e=>e.gameId===hid).status,'active')
  assert.equal(cache.entries.length,2)
  const stable=JSON.stringify(cache.entries)
  await mock(a,'e',[{name:'invalid.json',blob:s('2'),deck:history}],{invalid:true});await sync(a)
  cache=await state(a);assert.equal(JSON.stringify(cache.entries),stable);assert.equal(cache.sources[0].failure.kind,'invalid')
  assert.equal(cache.sources[0].lastSuccessfulCommit,s('d'))
  assert.equal(await a.js('localStorage.getItem('+JSON.stringify(statsKey)+')'),statsAfter)
  assert.equal(await a.js('localStorage.getItem('+JSON.stringify(localKey)+')'),localRaw)
  console.log('PASS: controlled update/rename/missing/restoration and invalid JSON are atomic; same ID; stale tab blocked; stats and local deck preserved')
  // Exercise the approved visible-decks UX against the actual persisted local
  // and retained repository fixture data. No network needed for MIX.
  await a.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
  await a.click('← Decks');await a.wait(home,'home before changing visibility')
  await a.js(`document.querySelector('button[aria-label="Settings"]').click()`)
  await a.wait(`!!document.querySelector('[aria-label="Show built-in decks"]')`,'visibility setting')
  await a.js(`document.querySelector('[aria-label="Show built-in decks"] button:last-child').click()`)
  await a.click('← Decks');await a.wait(home,'visible decks home')
  assert.equal(await a.js('document.querySelectorAll("main.home > .shelf").length'),1)
  assert.equal(await a.js('document.querySelectorAll(".repo-shelf button").length'),2)
  await a.send('Page.reload');await a.wait('document.querySelectorAll(".repo-shelf button").length===2','reload hidden decks offline')
  assert.equal(await a.js('document.querySelectorAll("main.home > .shelf").length'),1)
  await a.metrics(640,320)
  await a.js('document.querySelector(".mix-row button").click()')
  await a.click('Start');await a.wait('!!document.querySelector(".stage.tone-concrete")','MIX ready')
  await a.js('document.querySelector(".stage.tone-concrete").click()')
  await a.wait('!!document.querySelector(".fit-text")','MIX playing')
  const expected=['LOCAL','Nowe słowo','W'.repeat(200)],seen=[]
  for(let i=0;i<expected.length;i++){
    const word=await a.js('document.querySelector(".fit-text").textContent')
    assert.ok(expected.includes(word),'unexpected MIX word: '+word)
    assert.ok(!seen.includes(word),'repeated MIX word');seen.push(word)
    await a.click('Correct')
    if(i<expected.length-1)await a.wait('!document.querySelector(".flood") && document.querySelector(".fit-text")?.textContent!=='+JSON.stringify(word),'next MIX word')
  }
  await a.wait('!!document.querySelector(".results")','MIX results')
  const mixed=await current(a)
  assert.equal(mixed.best.mix,3);assert.equal(mixed.history[0].deckId,'mix');assert.deepEqual(new Set(mixed.seen.mix),new Set(expected))
  assert.equal(mixed.best[local.id],7);assert.equal(mixed.best[gid],1)
  console.log('PASS: hidden original shelves persist offline, MIX plays exactly unique local and synced words and records stable mix score')
  await a.click('Decks');await a.wait(home,'home before Czółko')
  await a.js('document.querySelector(".mix-row button").click()')
  await a.click('Classic');await a.click('Czółko')
  await a.js('Array.from(document.querySelectorAll(".tile")).find(b=>b.querySelector("b")?.textContent==="10").click()');await a.click('Start')
  await a.wait('!!document.querySelector(".stage.tone-concrete")','Czółko ready')
  await a.js('document.querySelector(".stage.tone-concrete").click()')
  await a.wait('!!document.querySelector(".fit-text")','Czółko playing')
  assert.ok((await a.js('document.querySelector(".word-index").textContent')).includes('01/03'))
  await a.wait('document.querySelector(".flood-word")?.textContent==="Timeout"','Czółko timeout',15000)
  await a.wait('!document.querySelector(".flood") && document.querySelector(".word-index").textContent.includes("02/03")','Czółko next card')
  assert.equal(await a.js('document.querySelector(".timer").textContent'),'0:10')
  await a.click('Correct')
  await a.wait('!document.querySelector(".flood") && document.querySelector(".word-index").textContent.includes("03/03")','Czółko last card')
  await a.click('Pass')
  await a.wait('!!document.querySelector(".results")','Czółko results')
  assert.equal(await a.js('document.querySelector(".big-score").textContent'),'1/3')
  const cz=await current(a)
  assert.equal(cz.best.mix,3);assert.equal(cz.czolkoBest.mix,1);assert.equal(cz.history[0].format,'czolko')
  console.log('PASS: offline Czółko short MIX, automatic timeout, fresh clock, pass/correct and isolated best score')

} finally {a.close();b.close()}
