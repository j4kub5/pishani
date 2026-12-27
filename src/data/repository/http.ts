import type { SyncFailure } from './types'
export type RequestOptions = { maxBytes:number; signal?:AbortSignal; timeoutMs?:number; budget?:{remaining:number}; get?:typeof fetch; cache?:RequestCache }
export class RepoRequestError extends Error {
  readonly failure:SyncFailure
  constructor(failure:SyncFailure){super(failure.message);this.failure=failure}
}
export function toSyncFailure(_error:unknown):SyncFailure{return {kind:'invalid',message:'Not implemented'}}
export function rateLimitUntil(_status:number,_headers:Headers,_now:number):number|null{return null}
export async function requestUtf8(_url:string,_options:RequestOptions):Promise<{text:string;bytes:number}>{throw new Error('Transport not implemented')}
export async function requestJson<T>(_url:string,_options:RequestOptions):Promise<T>{throw new Error('Transport not implemented')}
