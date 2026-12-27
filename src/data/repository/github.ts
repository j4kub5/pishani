import type { SourceConfig, Source, Entry, Discovery, SourceSnapshot } from './types'
export type GitHubOptions={get?:typeof fetch;signal:AbortSignal}
export async function discover(_config:SourceConfig,_lastSuccessfulCommit:string|null,_options:GitHubOptions):Promise<Discovery>{throw new Error('Discovery not implemented')}
export async function downloadSnapshot(_source:Source,_previous:readonly Entry[],_reserved:ReadonlySet<string>,_options:GitHubOptions):Promise<SourceSnapshot>{throw new Error('Snapshot not implemented')}
