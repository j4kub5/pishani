import type { Deck } from '../types'

export type SourceConfig = { owner: string; repo: string; branch: string; directory: string }
export type SyncFailure = { kind: 'offline' | 'rate-limit' | 'http' | 'invalid' | 'timeout' | 'cancelled' | 'storage' | 'stale'; message: string; retryNotBefore?: number }
export type SyncSummary = { added: number; updated: number; unchanged: number; missing: number; restored: number }
export type Source = SourceConfig & {
  key: string; auto: boolean; lastAttemptAt: number | null; lastSuccessAt: number | null
  lastSuccessfulCommit: string | null; lease: { token: string; expiresAt: number } | null
  failure: SyncFailure | null; summary: SyncSummary | null
}
export type Entry = {
  sourceKey: string; config: SourceConfig; deck: Deck; gameId: string; path: string
  blobSha: string; lastSeenCommit: string; status: 'active' | 'missing' | 'disconnected'
}
export type Envelope = { v: 1; sources: Source[]; entries: Entry[]; retryNotBefore: number | null }
export type Candidate = { path: string; blobSha: string; size: number }
export type Discovery = { commitSha: string; treeSha: string; unchanged: boolean; candidates: Candidate[] }
export type SourceSnapshot = { commitSha: string; unchanged: boolean; entries: Entry[] }
