import type { SourceConfig } from './types'

// RED scaffold: no implementation until the behavioral tests fail.
function pending(): never { throw new Error('Repository identity not implemented') }
export function parseSource(_repoInput: string, _branch?: string, _directory?: string): SourceConfig { return pending() }
export async function sourceKey(_config: SourceConfig): Promise<string> { return pending() }
export async function gameId(_key: string, _originalId: string): Promise<string> { return pending() }
export function isInternalId(_id: string): boolean { return false }
export function overlaps(_a: SourceConfig, _b: SourceConfig): boolean { return false }
export function branchUrl(_config: SourceConfig): string { return pending() }
export function treeUrl(_config: SourceConfig, _sha: string): string { return pending() }
export function rawUrl(_config: SourceConfig, _commitSha: string, _path: string): string { return pending() }
