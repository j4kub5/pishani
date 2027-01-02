import { describe, expect, it } from 'vitest'
import { branchUrl, gameId, isInternalId, overlaps, parseSource, rawUrl, sourceKey, treeUrl } from './identity'

const sha = 'a'.repeat(40)
const base = { owner: 'owner', repo: 'decks', branch: 'main', directory: 'decks' }

describe('repository source identity', () => {
  it('normalizes only owner and repo and uses explicit defaults', () => {
    expect(parseSource('https://github.com/Owner/Decks.git/')).toEqual(base)
    expect(parseSource('Owner/Decks', 'feature/PL', '')).toEqual({ ...base, branch: 'feature/PL', directory: '' })
    expect(parseSource('owner/decks', 'main', 'decks/Łódź/').directory).toBe('decks/Łódź')
  })
  it.each(['http://github.com/owner/decks', 'https://u:p@github.com/owner/decks', 'https://github.com:443/owner/decks', 'https://github.com/owner/decks?q=1', 'https://github.com/owner/decks#ref', 'https://github.com.evil/owner/decks', 'https://github.com/owner/decks/tree/main', 'https://github.com/owner/decks/blob/main/test.json', 'https://raw.githubusercontent.com/owner/decks/main/test.json', 'owner%2Frepo/decks', 'owner/../decks', 'owner//decks', 'owner-/decks', '-owner/decks', 'a'.repeat(40)+'/decks', 'owner/'+'a'.repeat(101), 'owner/.', 'owner/..'])('rejects unsafe repository input %s', (value) => {
    expect(() => parseSource(value)).toThrow()
  })
  it.each(['', '@', 'a..b', 'a@{b', 'a.', 'a/b.lock', '.hidden', 'a//b', '/a', 'a/', 'a\\b', 'a b', 'a~b', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a\nb', 'a'.repeat(256)])('rejects invalid branch %s', (branch) => {
    expect(() => parseSource('owner/decks', branch)).toThrow()
  })
  it.each(['../decks', 'decks/./x', 'decks//x', '/decks', 'decks\\x', 'decks/\u0000', 'decks/%2e%2e', 'a'.repeat(1025)])('rejects invalid directory %s', (directory) => {
    expect(() => parseSource('owner/decks', 'main', directory)).toThrow()
  })
  it('recognizes overlap only in one repo and exact branch', () => {
    expect(overlaps(base, { ...base, directory: '' })).toBe(true)
    expect(overlaps(base, { ...base, directory: 'decks/nested' })).toBe(true)
    expect(overlaps(base, { ...base, owner: 'OWNER', repo: 'DECKS' })).toBe(true)
    expect(overlaps(base, { ...base, directory: 'decks2' })).toBe(false)
    expect(overlaps(base, { ...base, branch: 'Main' })).toBe(false)
    expect(overlaps(base, { ...base, repo: 'other' })).toBe(false)
  })
  it('uses stable source-specific SHA-256 game IDs', async () => {
    const key = await sourceKey(base)
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(await sourceKey({ ...base, owner: 'OWNER', repo: 'DECKS' })).toBe(key)
    const other = await sourceKey({ ...base, branch: 'Main' })
    expect(other).not.toBe(key)
    expect(await sourceKey({ ...base, branch: 'ab', directory: 'c' })).not.toBe(await sourceKey({ ...base, branch: 'a', directory: 'bc' }))
    const id = await gameId(key, 'pl-history')
    expect(id).toMatch(/^repo-[0-9a-f]{64}$/)
    expect(await gameId(key, 'pl-history')).toBe(id)
    expect(await gameId(other, 'pl-history')).not.toBe(id)
    expect(isInternalId(id)).toBe(true)
    expect(isInternalId('repo-example')).toBe(false)
    expect(isInternalId('repo-'+'a'.repeat(65))).toBe(false)
  })
  it('builds fixed-host encoded URLs pinned to a SHA', () => {
    expect(branchUrl({ ...base, branch: 'feature/pl' })).toBe('https://api.github.com/repos/owner/decks/branches/feature%2Fpl')
    expect(treeUrl(base, sha)).toBe('https://api.github.com/repos/owner/decks/git/trees/'+sha+'?recursive=1')
    expect(rawUrl(base, sha, 'decks/Łódź #1.json')).toBe('https://raw.githubusercontent.com/owner/decks/'+sha+'/decks/%C5%81%C3%B3d%C5%BA%20%231.json')
    expect(() => rawUrl(base, 'main', 'decks/x.json')).toThrow()
    expect(() => treeUrl(base, 'main')).toThrow()
    expect(() => rawUrl(base, sha, 'decks/../x.json')).toThrow()
    expect(() => rawUrl(base, sha, 'decks2/x.json')).toThrow()
  })
})
