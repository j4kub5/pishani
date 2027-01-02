import type { SyncFailure } from './types'

export type RequestOptions = { maxBytes:number; signal?:AbortSignal; budget?:{remaining:number}; get?:typeof fetch; cache?:RequestCache }
export class RepoRequestError extends Error {
  readonly failure:SyncFailure
  constructor(failure:SyncFailure){super(failure.message);this.failure=failure}
}
export function toSyncFailure(error:unknown):SyncFailure {
  if(error instanceof RepoRequestError)return error.failure
  return {kind:'invalid',message:error instanceof Error?error.message.slice(0,4096):'Invalid repository response.'}
}
function reject(kind:SyncFailure['kind'],message:string):never {throw new RepoRequestError({kind,message})}
export function rateLimitUntil(status:number,headers:Headers,now:number):number|null {
  if(status!==403&&status!==429)return null
  const remaining=headers.get('x-ratelimit-remaining'),retry=headers.get('retry-after')
  const numeric=(s:string|null)=>s!==null&&/^\d+$/.test(s)?Number(s):NaN
  const seconds=numeric(retry)
  const retryAt=Number.isFinite(seconds)?now+seconds*1000:retry?Date.parse(retry):NaN
  if(status===403&&numeric(remaining)>0&&!(retryAt>now))return null
  const reset=numeric(headers.get('x-ratelimit-reset'))*1000
  const dates=[retryAt,reset].filter(n=>Number.isSafeInteger(n)&&n>now)
  return dates.length?Math.max(...dates):now+3600000
}
const cancelBody=(body:ReadableStream<Uint8Array>|null)=>{if(body&&!body.locked)void body.cancel().catch(()=>{})}

export async function requestUtf8(url:string,options:RequestOptions):Promise<{text:string;bytes:number}> {
  const {maxBytes,signal,budget,get=fetch,cache='default'}=options
  let address:URL
  try{address=new URL(url)}catch{return reject('invalid','Invalid HTTPS URL.')}
  if(address.protocol!=='https:'||address.username||address.password)reject('invalid','Use an HTTPS URL without credentials.')
  if(signal?.aborted)reject('cancelled','Download cancelled.')
  const controller=new AbortController()
  let expired=false
  const cancel=()=>controller.abort()
  const timer=setTimeout(()=>{expired=true;cancel()},15000)
  signal?.addEventListener('abort',cancel,{once:true})
  let abortHandler:()=>void=()=>{}
  const aborted=new Promise<never>((_,fail)=>{
    abortHandler=()=>fail(new RepoRequestError({kind:expired?'timeout':'cancelled',message:expired?'Download timed out.':'Download cancelled.'}))
    controller.signal.addEventListener('abort',abortHandler,{once:true})
  })
  // Race both fetch and stream reads against abort; transports which ignore
  // the signal cannot keep a request or its reader indefinitely in flight.
  const checkAbort=()=>{if(controller.signal.aborted||signal?.aborted)reject(expired?'timeout':'cancelled',expired?'Download timed out.':'Download cancelled.')}
  const race=<T>(p:Promise<T>):Promise<T>=>Promise.race([p,aborted])
  let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined
  const limit=Math.min(maxBytes,budget?.remaining??maxBytes)
  try{
    const received=get(address.href,{method:'GET',credentials:'omit',redirect:'error',cache,signal:controller.signal})
    void received.then(r=>{if(controller.signal.aborted)cancelBody(r.body)},()=>{})
    response=await race(received)
    checkAbort()
    if(!response.ok){
      const github=address.hostname==='api.github.com'||address.hostname==='raw.githubusercontent.com'
      const retryNotBefore=github?rateLimitUntil(response.status,response.headers,Date.now()):null
      if(retryNotBefore!==null)throw new RepoRequestError({kind:'rate-limit',message:'GitHub rate limit reached (HTTP '+response.status+').',retryNotBefore})
      reject('http','Download failed (HTTP '+response.status+').')
    }
    const length=Number(response.headers.get('content-length'))
    if(length>limit)reject('invalid','Download exceeds byte limit ('+limit+' bytes).')
    reader=response.body?.getReader()
    if(!reader)return reject('invalid','Empty response.')
    const decoder=new TextDecoder('utf-8',{fatal:true})
    let text='',bytes=0
    while(true){
      const {done,value}=await race(reader.read())
      checkAbort()
      if(done)break
      bytes+=value.byteLength
      if(budget)budget.remaining-=value.byteLength
      if(bytes>limit)reject('invalid','Download exceeds byte limit ('+limit+' bytes).')
      try{text+=decoder.decode(value,{stream:true})}catch{reject('invalid','Invalid UTF-8 encoding.')}
    }
    try{text+=decoder.decode()}catch{reject('invalid','Invalid UTF-8 encoding.')}
    checkAbort()
    return {text,bytes}
  }catch(e){
    if(controller.signal.aborted)reject(expired?'timeout':'cancelled',expired?'Download timed out.':'Download cancelled.')
    if(e instanceof RepoRequestError)throw e
    if(e instanceof TypeError)reject('offline','Cannot download JSON. Check the network, CORS and use a direct raw URL.')
    throw e
  }finally{
    clearTimeout(timer);signal?.removeEventListener('abort',cancel)
    controller.signal.removeEventListener('abort',abortHandler)
    if(reader){void reader.cancel().catch(()=>{});reader.releaseLock()}
    else if(response)cancelBody(response.body)
  }
}
export async function requestJson(url:string,options:RequestOptions):Promise<unknown>{
  const {text}=await requestUtf8(url,options)
  try{return JSON.parse(text.replace(/^\uFEFF/,''))}catch{return reject('invalid','Invalid JSON file.')}
}
