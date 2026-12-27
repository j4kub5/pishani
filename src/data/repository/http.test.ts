import { describe, expect, it, vi } from 'vitest'
import { requestUtf8, requestJson, rateLimitUntil, toSyncFailure } from './http'
const url='https://api.github.com/repos/example/decks'
const encoder=new TextEncoder()
function streaming(chunks:Uint8Array[],headers:Record<string,string>={},close=true){
  const cancel=vi.fn()
  const body=new ReadableStream<Uint8Array>({start(c){chunks.forEach(x=>c.enqueue(x));if(close)c.close()},cancel})
  return {cancel,response:new Response(body,{headers}),body}
}
describe('bounded repository HTTP transport',()=>{
  it('decodes split Unicode with fixed anonymous GET options and reports byte count',async()=>{
    const bytes=encoder.encode('\ufeffŁódź')
    const {response}=streaming([bytes.slice(0,4),bytes.slice(4)])
    const get=vi.fn(async()=>response)
    const result=await requestUtf8(url,{maxBytes:100,get,cache:'no-store'})
    expect(result.text.replace(/^\ufeff/,'')).toBe('Łódź');expect(result.bytes).toBe(bytes.length)
    expect(get).toHaveBeenCalledWith(url,expect.objectContaining({method:'GET',credentials:'omit',redirect:'error',cache:'no-store'}))
  })
  it('rejects invalid split UTF-8 without classifying as network failure',async()=>{
    const {response}=streaming([new Uint8Array([0xc3]),new Uint8Array([0x28])])
    await expect(requestUtf8(url,{maxBytes:100,get:async()=>response})).rejects.toMatchObject({failure:{kind:'invalid',message:expect.stringMatching(/UTF-8/)}})
  })
  it.each(['101','1',''])('rejects excessive declared or streamed bytes (header %s)',async(value)=>{
    const {response,cancel}=streaming([new Uint8Array(101)],value?{'content-length':value}:{},false)
    await expect(requestUtf8(url,{maxBytes:100,get:async()=>response})).rejects.toMatchObject({failure:{kind:'invalid'}})
    expect(cancel).toHaveBeenCalled()
  })
  it('enforces cumulative download budget',async()=>{
    const budget={remaining:5}
    await requestUtf8(url,{maxBytes:100,budget,get:async()=>new Response('abc')})
    expect(budget.remaining).toBe(2)
    const {response,cancel}=streaming([encoder.encode('def')],{},false)
    await expect(requestUtf8(url,{maxBytes:100,budget,get:async()=>response})).rejects.toMatchObject({failure:{kind:'invalid'}})
    expect(cancel).toHaveBeenCalled()
  })
  it('parses JSON and rejects malformed JSON and null body',async()=>{
    await expect(requestJson(url,{maxBytes:100,get:async()=>new Response('\ufeff{"ok":true}')})).resolves.toEqual({ok:true})
    await expect(requestJson(url,{maxBytes:100,get:async()=>new Response('{')})).rejects.toMatchObject({failure:{kind:'invalid'}})
    await expect(requestUtf8(url,{maxBytes:100,get:async()=>new Response(null)})).rejects.toMatchObject({failure:{kind:'invalid'}})
  })
  it.each([404,500])('reports HTTP %s without exposing body',async(status)=>{
    await expect(requestUtf8(url,{maxBytes:100,get:async()=>new Response('SECRET',{status})})).rejects.toMatchObject({failure:{kind:'http',message:expect.stringContaining(String(status))}})
  })
  it('reports rate limit errors and absolute retry time',async()=>{
    const now=Date.now()
    await expect(requestUtf8(url,{maxBytes:100,get:async()=>new Response(null,{status:429,headers:{'retry-after':'120'}})})).rejects.toMatchObject({failure:{kind:'rate-limit',retryNotBefore:expect.any(Number)}})
    expect(rateLimitUntil(429,new Headers({'retry-after':'120'}),now)).toBe(now+120000)
  })
  it('aborts before issuing request',async()=>{
    const c=new AbortController();c.abort()
    const get=vi.fn(async()=>new Response('abc'))
    await expect(requestUtf8(url,{maxBytes:100,get,signal:c.signal})).rejects.toMatchObject({failure:{kind:'cancelled'}});expect(get).not.toHaveBeenCalled()
  })
  it('cancels a pending reader even if transport ignores signal',async()=>{
    const c=new AbortController(),{response,cancel,body}=streaming([],{},false)
    const result=requestUtf8(url,{maxBytes:100,get:async()=>response,signal:c.signal})
    const assertion=expect(result).rejects.toMatchObject({failure:{kind:'cancelled'}})
    await Promise.resolve();await Promise.resolve();c.abort()
    await assertion;expect(cancel).toHaveBeenCalled();expect(body.locked).toBe(false)
  })
  it('enforces timeout even for a fetch that ignores cancellation',async()=>{
    vi.useFakeTimers()
    try{
      const result=requestUtf8(url,{maxBytes:100,get:()=>new Promise<Response>(()=>{})})
      const assertion=expect(result).rejects.toMatchObject({failure:{kind:'timeout'}})
      await vi.advanceTimersByTimeAsync(15000);await assertion
    }finally{vi.useRealTimers()}
  })
  it('classifies network failures',async()=>{
    try{await requestUtf8(url,{maxBytes:100,get:async()=>{throw new TypeError('network')}});throw new Error('unexpected success')}
    catch(e){expect(toSyncFailure(e)).toMatchObject({kind:'offline'})}
  })
})
describe('GitHub retry policy',()=>{
  const now=Date.parse('2026-01-01T00:00:00Z')
  it('honors greatest applicable reset and Retry-After',()=>{
    expect(rateLimitUntil(403,new Headers({'x-ratelimit-remaining':'0','x-ratelimit-reset':String(now/1000+300),'retry-after':'60'}),now)).toBe(now+300000)
    expect(rateLimitUntil(429,new Headers({'retry-after':new Date(now+90000).toUTCString()}),now)).toBe(now+90000)
  })
  it('uses conservative fallback and distinguishes ordinary 403',()=>{
    expect(rateLimitUntil(429,new Headers(),now)).toBe(now+3600000)
    expect(rateLimitUntil(403,new Headers(),now)).toBe(now+3600000)
    expect(rateLimitUntil(403,new Headers({'x-ratelimit-remaining':'22'}),now)).toBeNull()
    expect(rateLimitUntil(403,new Headers({'x-ratelimit-remaining':'0','x-ratelimit-reset':'-1','retry-after':'bad'}),now)).toBe(now+3600000)
    expect(rateLimitUntil(404,new Headers(),now)).toBeNull()
  })
})
