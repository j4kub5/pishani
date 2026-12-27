import type { Envelope, Entry, SourceConfig } from '../data/repository/types'
export const REPO_DECKS_KEY = 'pishani:repo-decks:v1'
export type Backing = Pick<Storage,'getItem'|'setItem'>
export type RepoStoreOptions = { reserved: ReadonlySet<string>; localIds: () => ReadonlySet<string>; localStale: () => boolean }
export function emptyEnvelope(): Envelope { return {v:1,sources:[],entries:[],retryNotBefore:null} }
function pending(): never { throw new Error('Repository cache not implemented') }
export function createRepoDeckStore(_backing: Backing|null,_opts:RepoStoreOptions) {
  return {ready:Promise.resolve(),get:emptyEnvelope,subscribe(_fn:()=>void){return ()=>{}},blocked:false,error:null as string|null,hasExternalChange:()=>false,recoveryRaw:()=>null as string|null,conflicts:()=>[] as Entry[],playable:()=>[] as Entry[],add(_config:SourceConfig,_key:string,_auto:boolean,_reconnect=false){pending()},setAuto(_key:string,_auto:boolean){pending()},disconnect(_key:string){pending()},deleteDetached(_id:string){pending()},commit(_next:Envelope){pending()}}
}
export type RepoDeckStore = ReturnType<typeof createRepoDeckStore>
