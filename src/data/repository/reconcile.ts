import type { Source, Entry, SourceSnapshot, SyncSummary } from './types'
export function reconcile(_source:Source,_prior:readonly Entry[],_snapshot:SourceSnapshot):{entries:Entry[];summary:SyncSummary}{throw new Error('Reconciliation not implemented')}
