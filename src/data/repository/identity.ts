import type { SourceConfig } from './types'

const bytes = (s: string) => new TextEncoder().encode(s).length
const control = /[\u0000-\u001f\u007f]/
const shaPattern = /^[0-9a-f]{40}$/
const encodedAmbiguity = /%[0-9a-f]{2}/i

export function validPath(path: string, max = 4096): boolean {
  return bytes(path) <= max && !control.test(path) && !path.includes('\\') &&
    !encodedAmbiguity.test(path) && path.split('/').every(p => p !== '' && p !== '.' && p !== '..')
}
function validBranch(branch: string): boolean {
  return !!branch && bytes(branch) <= 255 && branch !== '@' && !branch.startsWith('-') &&
    !/[\u0000-\u0020\u007f~^:?*\[\\]/.test(branch) && !branch.includes('..') &&
    !branch.includes('@{') && !branch.endsWith('.') &&
    branch.split('/').every(p => p && !p.startsWith('.') && !p.endsWith('.lock'))
}

export function parseSource(repoInput: string, branch = 'main', directory = 'decks'): SourceConfig {
  const input = repoInput.trim()
  const match = /^(?:https:\/\/github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/([A-Za-z0-9_.-]+)\/?$/i.exec(input)
  if (!match) throw new Error('Enter a GitHub owner/repository or HTTPS repository URL.')
  const owner = match[1].toLowerCase()
  const repo = match[2].replace(/\.git$/i, '').toLowerCase()
  if (!repo || repo === '.' || repo === '..' || repo.length > 100 || owner.includes('--')) throw new Error('Invalid GitHub repository.')
  if (!validBranch(branch)) throw new Error('Invalid Git branch.')
  const dir = directory.endsWith('/') ? directory.slice(0, -1) : directory
  if (directory !== '' && (!dir || !validPath(dir, 1024))) throw new Error('Invalid repository directory.')
  return { owner, repo, branch, directory: dir }
}

export const DEFAULT_REPOSITORY = parseSource('j4kub5/pishani-decks')

async function digest(tuple: string[]): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(tuple)))
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
}
export function sourceKey(config: SourceConfig): Promise<string> {
  return digest([config.owner.toLowerCase(), config.repo.toLowerCase(), config.branch, config.directory])
}
export async function gameId(key: string, originalId: string): Promise<string> {
  return 'repo-' + await digest([key, originalId])
}
export function isInternalId(id: string): boolean { return /^repo-[0-9a-f]{64}$/.test(id) }
export function overlaps(a: SourceConfig, b: SourceConfig): boolean {
  if (a.owner.toLowerCase() !== b.owner.toLowerCase() || a.repo.toLowerCase() !== b.repo.toLowerCase() || a.branch !== b.branch) return false
  return !a.directory || !b.directory || a.directory === b.directory ||
    a.directory.startsWith(b.directory + '/') || b.directory.startsWith(a.directory + '/')
}
function repoPath(config: SourceConfig): string {
  // Stored and parsed tuples must already be canonical; reject malformed direct inputs.
  const c = parseSource(config.owner + '/' + config.repo, config.branch, config.directory)
  if (c.owner !== config.owner || c.repo !== config.repo || c.directory !== config.directory) throw new Error('Noncanonical repository configuration.')
  return encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo)
}
function checkSha(sha: string): void { if (!shaPattern.test(sha)) throw new Error('Invalid Git SHA.') }
export function branchUrl(config: SourceConfig): string {
  return 'https://api.github.com/repos/' + repoPath(config) + '/branches/' + encodeURIComponent(config.branch)
}
export function treeUrl(config: SourceConfig, sha: string): string {
  checkSha(sha)
  return 'https://api.github.com/repos/' + repoPath(config) + '/git/trees/' + sha + '?recursive=1'
}
export function rawUrl(config: SourceConfig, commitSha: string, path: string): string {
  checkSha(commitSha)
  if (!validPath(path) || (config.directory && !path.startsWith(config.directory + '/'))) throw new Error('Invalid deck path.')
  return 'https://raw.githubusercontent.com/' + repoPath(config) + '/' + commitSha + '/' + path.split('/').map(encodeURIComponent).join('/')
}
