# Deck Repository Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement DS-01–DS-10 so Pishani discovers and refreshes public GitHub deck repositories, retains downloaded and removed decks offline, and never replaces independent local decks or unrelated game statistics.

**Architecture:** A commit-pinned GitHub REST discovery client and bounded Raw downloader produce a validated source snapshot. A pure reconciler and a separate versioned local store publish that snapshot atomically under the existing shared Web Lock. A foreground coordinator and React UI integrate cached repo decks into My decks and the existing word game without changing its storage or engine.

**Tech Stack:** React 19, TypeScript, Vite, vite-plugin-pwa, Vitest, Happy DOM, Web Crypto, Fetch/Streams, LocalStorage, Web Locks, Node 22, Chromium CDP; no added dependencies.

**Spec:** [2026-12-27-deck-repository-sync-design.md](../specs/2026-12-27-deck-repository-sync-design.md), approved by user after commit 29e4a7c. Code baseline 5217b8d6ffb60dc33cffaf1bef1228f7988bbdc3; approved plan will execute on current feat/custom-decks, draft PR #2. Existing suite: 135 tests in 12 files. T0–T5 manual passed; T6 4/8 reported, T7 pending.

## Global Constraints

- Keep 0.8.0, feat/custom-decks and PR #2. No merge, Pages deployment, changes to main, APK build, repository creation or user deck repository writes without separate authorization.
- Public GitHub only; read-only browser requests, HTTPS, credentials omitted, redirect error, no token/backend/manifest/new dependency.
- Preserve pishani:custom-decks:v1 and pishani:v0 formats, existing File/URL/Text, export, Tilt/Swipe, built-ins, quiz, and My decks first; P1 editor/MIX #3 remains out of scope.
- New pishani:repo-decks:v1 envelope: max 10 active sources, 100 cached entries including missing/disconnected, 2,000,000 UTF-8 bytes including metadata. Local store retains its own 100 / 2 MB caps.
- Defaults main, decks/ (recursive), auto on. 1 hour persisted per-source attempt throttle; 120 s lease, 90 s attempt deadline, 15 s per request; max 100 candidates, 2 MB candidate/downloaded aggregate, 1 MB individual, 10,000 words, 200 characters per word. API 8 MB body / 100,000 tree entries.
- Stable source and game IDs per spec; retain missing/disconnected copies; all-or-nothing per source; no eviction or reset of stats; no implicit takeover.
- Respect offline mode, safe foreground view, rate limits, storage conflicts and unsupported locks. Old app ignores new key. No OS background task.
- All product changes TDD: observe expected RED before code, GREEN targeted and complete suite, build at integration gates. Preserve actual logs and failed-test evidence. Do not label an unrun check as passed.

## Review Focus

- RF1: GitHub returns truncated/malformed tree or a failed download during an update: no missing/deleted flags or partial published deck changes. Task 4/5 tests.
- RF2: a stale tab or late response after disconnect, reconnect or opening setup/round: no obsolete token can write, no active round mutation. Task 6/8 tests.
- RF3: same ID across local and two sources; a legacy local ID equals a computed internal ID; old app writes after rollback: no takeover, export recovery. Task 2/7 tests.
- RF4: an unchanged commit after a failed scan/reconnect or user clock moving backwards: no skipped required complete fetch, no auto retry storm or indefinitely blocked lease. Task 4/6 tests.
- RF5: malformed UTF-8, false content-length, streaming overflow or storage quota failure: preserve existing offline cache and original stores; cancel network reads and report errors. Task 2/3/4 tests.

---

## File map and interface contract

New modules under src/data/repository/ (pure protocol and model, no React):
- types.ts: SourceConfig, Source, Entry, Envelope, Candidate, Discovery, SourceSnapshot, SyncSummary, SyncFailure types.
- identity.ts: parseSource, sourceKey, gameId, isInternalId, overlap, URL builders.
- http.ts: bounded JSON/UTF-8 GET and typed failures/backoff. Share bounded reader with customDecks.ts; keep public fetchDeck signature compatible.
- github.ts: branch/tree discovery, download planning/cache reuse, commit-pinned snapshots.
- reconcile.ts: pure snapshot reconciliation, identity conflict reporting, summary.

New store/coordinator under src/store/:
- repoDeckStore.ts: initialization/validation, persistent envelope, immutable snapshots, mutation/claim/commit/error/lease API, shared lock and stale checks.
- repoSync.ts: attempt lifecycle, foreground scheduler policy and sequential per-source orchestration (inject transport/clock/locks for tests).
- useRepoSync.ts: React lifecycle/event binding, app-level safe-view gating.

New UI src/screens/RepositoryManager.tsx and repositoryManager.css; src/ui/RepoDeckStatus.tsx for shared labels. Extend src/screens/DeckManager.tsx, Home.tsx, App.tsx, src/data/index.ts, src/store/useStore.ts, src/store/customDeckStore.ts and src/data/customDecks.ts only where required. Test files colocated; docs/custom-decks.md, scripts/repo-sync-smoke.mjs and fixture folder docs/examples/repository-sync/ added. Retain scripts/deck-review-smoke.mjs.

Shared types (Task 1 defines these; use exact names thereafter):

```ts
type SourceConfig = { owner: string; repo: string; branch: string; directory: string }
type Source = SourceConfig & {
  key: string; auto: boolean; lastAttemptAt: number | null;
  lastSuccessAt: number | null; lastSuccessfulCommit: string | null;
  lease: { token: string; expiresAt: number } | null;
  failure: SyncFailure | null; summary: SyncSummary | null
}
type Entry = {
  sourceKey: string; config: SourceConfig; deck: Deck; gameId: string;
  path: string; blobSha: string; lastSeenCommit: string;
  status: 'active' | 'missing' | 'disconnected'
}
type Envelope = { v: 1; sources: Source[]; entries: Entry[]; retryNotBefore: number | null }
type Candidate = { path: string; blobSha: string; size: number }
type Discovery = { commitSha: string; treeSha: string; unchanged: boolean; candidates: Candidate[] }
type SourceSnapshot = { commitSha: string; unchanged: boolean; entries: Entry[] }
type SyncSummary = { added: number; updated: number; unchanged: number; missing: number; restored: number }
type SyncFailure = { kind: 'offline' | 'rate-limit' | 'http' | 'invalid' | 'timeout' | 'cancelled' | 'storage' | 'stale'; message: string; retryNotBefore?: number }
```

SourceSnapshot entries are complete present entries only (status active, validated normalized Deck and gameId). unchanged=true means skip reconciliation and preserve previous entry status exactly; no download. Store views derive collision quarantine from current built-in/local ID sets, not an additional persisted status. Repo entries never escape as playable under conflicting IDs.

## Execution and ledger

Execute inline unless user chooses another available method. Read spec, plan and current PR head before first write. If git/worktree is available, use feature worktree, not main; otherwise use GitHub connector with exact branch and verified head/blob SHA. No subagent is currently available. For remote-only TDD create a temporary push-only verification workflow on feat/custom-decks (contents: read, Node 22, npm ci, targeted or full npm test, npm run build at gates). Do not use the Pages workflow for RED/GREEN; wait for each RED log before implementation. Cancel stale runs only after required evidence captured. Remove temporary workflow after final success; verify no source changes after tested commit. Never claim local tests or independent reviewer if unavailable.

Each task has RED, minimal implementation, GREEN and scoped commit. When remote writes create multiple commits, treat them as one logical task and record tested SHA. Ledger in this document: record RED/GREEN run IDs, counts, commit SHA, deviations ("Ruling: ... — why — risk"), limitations. Failures stop completion of the affected task; use systematic debugging, not unrelated fixes. Commands below use existing npm scripts; targeted: `npm test -- <test path>` (Vitest run); full: `npm test`; build: `npm run build`. If first RED is missing module/function, use minimal nonfunctional scaffold if needed to obtain a behavioral failure before implementation.

## Task 1 — Source configuration, identity and protocol types (DS-01/02/03/09)

**Files:** Create src/data/repository/types.ts, identity.ts, identity.test.ts.

**Interfaces:** parseSource(repoInput: string, branch?: string, directory?: string): SourceConfig; sourceKey(config: SourceConfig): Promise<string>; gameId(key: string, originalId: string): Promise<string>; isInternalId(id: string): boolean; overlaps(a: SourceConfig, b: SourceConfig): boolean; branchUrl(config: SourceConfig): string; treeUrl(config: SourceConfig, sha: string): string; rawUrl(config: SourceConfig, commitSha: string, path: string): string.

- [ ] Write tests:
  - canonical source defaults: expect(parseSource('https://github.com/Owner/Decks.git/')).toEqual({owner:'owner',repo:'decks',branch:'main',directory:'decks'}); explicit empty directory is root, not default.
  - reject http, credentials, port/query/fragment, github.com.evil, tree/blob/Raw URLs, encoded slash/traversal, double separator, invalid Git ref (@{, '..', trailing dot, .lock component, backslash, control chars). Accept feature/pl and Unicode nested directory; branch/path length bounds: branch <= 255 UTF-8 bytes, directory <= 1024, owner <= 39, repo <= 100 ASCII chars; reject invalid owner/repo syntax.
  - expect(overlaps(root,sameRepoNested)).toBe(true); same directory different branch false; 'decks' vs 'decks2' false; canonical duplicate true.
  - sourceKey canonical case variants equal, different case-sensitive branch different, hex length 64; gameId stable and matches /^repo-[0-9a-f]{64}$/; different source with same originalId not equal; hash arrays avoid ambiguity.
  - URL exact assertions: branch feature/pl encodes feature%2Fpl; tree query recursive=1; Raw URL contains immutable commit and encoded 'Łódź #1.json' path; reject invalid SHA/traversal and outside directory.
- [ ] RED: npm test -- src/data/repository/identity.test.ts; expected parser/identity failures.
- [ ] Implement types and functions; use crypto.subtle.digest('SHA-256', TextEncoder(JSON.stringify(tuple))), lower hex; no hash library. Parse input strictly before URL normalization so URL constructor cannot erase dot segments. GitHub API/raw hosts fixed. Ensure URL path segments encoded individually except branch encoded as one segment.
- [ ] GREEN: targeted and full tests pass. Commit "feat: define repository source identities and safe GitHub URLs".

## Task 2 — Persistent repository cache and collision projection (DS-01/02/07/08/09; RF3/RF5)

**Files:** Create src/store/repoDeckStore.ts, repoDeckStore.test.ts. Modify src/store/customDeckStore.ts minimally for collision namespace guard and combined stale write guard (deferred wiring Task 7).

**Interfaces:** REPO_DECKS_KEY='pishani:repo-decks:v1'; emptyEnvelope(): Envelope; createRepoDeckStore(backing: Backing|null, opts: { reserved: ReadonlySet<string>; localIds: () => ReadonlySet<string>; localStale: () => boolean }): RepoDeckStore. Backing=Pick<Storage,'getItem'|'setItem'>. Store exposes ready: Promise<void>, get(): Envelope, subscribe(fn):()=>void, blocked/error/hasExternalChange(), recoveryRaw(): string|null, conflicts(): Entry[], playable(): Entry[], add(config,key,auto,reconnect=false): void, setAuto(key,auto): void, disconnect(key):void, deleteDetached(gameId):void, commit(next:Envelope):void (coordinator-only internal boundary, synchronous under shared lock). All public mutation callers hold withDeckWrite; all mutating methods recheck both snapshots. read-only projections do not write. Validate identity hashes asynchronously at initialization before publishing repo cache; local Home remains immediate. Store ready/blocked changes notify subscribers via stable snapshot/state notification (use explicit revision/status snapshot if needed; no fresh object per get()).

- [ ] Tests:
  - empty new key => empty envelope, no writes to old keys; add 2 sources, reload and await ready, equality; reject 11th and duplicate/overlap; auto flag persists.
  - disconnect removes active source and preserves entries as disconnected with provenance; reconnect requires explicit true, reuses key, resets lastSuccessfulCommit/lease so next scan is full; delete only detached entry, active removal rejects.
  - validate corrupted/malformed/oversize envelope, duplicate IDs, mismatched hash/provenance, bad status, dangling active/missing source, invalid timestamps and bad lease: blocked, recoveryRaw exact, no write; local keys unchanged. Detached status may coexist with reconnected source until success.
  - storage cap tests 101 entries and encoded size >2 MB, metadata included; backing quota throws, get() remains unchanged, no listeners for failed write. Persist before publish; no-op may skip actual write.
  - two stores same backing: A commits, B stale => throws /reload/i, B snapshot unchanged, backing exact. localStale true => reject repo mutation.
  - collision projection: two sources same original ID => two game IDs; local original ID unaffected; legacy local ID equal computed gameId => repo entry quarantined (retained/exportable), local wins; reserved computed gameId similarly; distinct identities same internal ID => reject.
  - preserve existing pishani:v0 and pishani:custom-decks:v1 bytes across all repo operations, including disconnect.
- [ ] RED: npm test -- src/store/repoDeckStore.test.ts.
- [ ] Implement store with validated persisted envelope, initial async hash consistency check and raw snapshot recheck after awaiting. Validate source canonical tuple, sizes and unique keys, original portable Deck schema, entry association and unique computed IDs. No destructive migration. Legacy local internal IDs are allowed as existing data; enforce namespace when saving new manual deck in Task 7. Validate runtime transition inputs; derive collisions using current local IDs rather than storing a destructive resolution. Store ready pending means no mutations, local playback remains available. Null backing read-only. Recovery export is original raw text, including corrupted JSON. Lease/backoff fields persist for Task 6.
- [ ] GREEN: targeted + full suite. Commit "feat: add isolated atomic repository deck cache".

## Task 3 — Bounded transport, typed failures and rate limits (DS-03/04/09; RF5)

**Files:** Create src/data/repository/http.ts, http.test.ts. Modify src/data/customDecks.ts and its tests.

**Interfaces:** requestUtf8(url:string, options:{ maxBytes:number; signal?:AbortSignal; timeoutMs?:number; budget?:{ remaining:number }; get?:typeof fetch; cache?:RequestCache }):Promise<{text:string;bytes:number}>; requestJson<T>(url:string, options: same):Promise<T>; class RepoRequestError extends Error { failure:SyncFailure }; toSyncFailure(error:unknown):SyncFailure; rateLimitUntil(status:number,headers:Headers,now:number):number|null. Existing fetchDeck(url,reserved,get=fetch) remains callable; optional fourth {signal,budget,cache} may be added. Generic reader used only after existing HTTPS/credentials validation for manual URL or fixed-host repo URL.

- [ ] Tests: 200 valid UTF-8 streamed, BOM preserved/handled by parser; invalid UTF-8 even split chunks => invalid; declared oversize and actual stream overflow cancel body; missing/false content-length cannot bypass max; shared budget 2 MB enforced incrementally; null body/invalid JSON/404/500 typed failures; abort before fetch/during read and 15 s timeout release reader; GET credentials:'omit',redirect:'error', cache:'no-store' for discovery. No unbounded response.text() or response.json().
  - rateLimitUntil(429,Retry-After:'120',now) >= now+120000; HTTP-date supported; 403 with remaining=0 and reset epoch parsed; choose max applicable reset/retry; 429 missing headers => now+3600000; ordinary 403 with positive remaining => HTTP failure, not global quota; ambiguous 403 with no readable quota headers conservative one-hour rate-limit backoff. Ignore invalid/past values; use bounded fallback if no valid future value.
  - Existing URL import tests preserve original messages (UTF-8, 1 MB, timeout, network/CORS).
- [ ] RED: npm test -- src/data/repository/http.test.ts.
- [ ] Implement single bounded stream reader with combined caller abort/request deadline; inject get for tests; cancel on reject and release lock, never hang awaiting cancellation; distinguish timeout vs caller abort. GitHub error metadata typed without leaking raw response HTML. Cache no-store for branch/tree; Raw immutable URLs may use normal cache. Parse API JSON with BOM handling, explicit shape validation next task. Preserve DM-02 behavior.
- [ ] GREEN: targeted + src/data/customDecks.test.ts + full suite. Commit "feat: share bounded download transport and GitHub rate-limit handling".

## Task 4 — Commit-pinned GitHub discovery and snapshot download (DS-03/04/07/09; RF1/RF4/RF5)

**Files:** Create src/data/repository/github.ts, github.test.ts.

**Interfaces:** discover(config:SourceConfig,lastSuccessfulCommit:string|null,options:{get?:typeof fetch;signal:AbortSignal}):Promise<Discovery>; downloadSnapshot(source:Source, previous:readonly Entry[], reserved:ReadonlySet<string>, options:{get?:typeof fetch;signal:AbortSignal}):Promise<SourceSnapshot>. Consumes Task 1 URLs/IDs and Task 3 bounded transport. No storage write.

- [ ] Tests with literal mocked branch/tree/Raw responses:
  - branch SHA A, tree SHA B, nested files, unicode, .json only (case-sensitive); outside boundary, symlink mode 120000, submodule mode 160000 ignored; regular executable blob mode 100755 allowed as JSON data only. Assert exact URL calls pinned to A, not mutable branch, and no request to supplied evil download_url/url.
  - same last successful SHA => one API request, no tree or Raw; previous failed scan with null/older successful SHA => full scan; reconnect resets SHA; changed commit same blob => no Raw; rename same unique blob cached => no Raw and same ID. Duplicate same blob at two paths ultimately duplicate ID => fail.
  - first absent directory => invalid; previous successful complete directory removal => empty candidate list; empty existing directory or root valid; missing branch 404 never empty; malformed tree, wrong SHA, truncated=true, duplicate paths, bad modes/sha/size/path, unsupported object and >100000 entries or >8 MB => fail.
  - >100 candidate files, individual >1 MB, aggregate declared size >2 MB including unchanged files => fail before downloads; actual stream aggregate >2 MB => fail; duplicate original IDs, malformed/invalid UTF-8 JSON, reserved IDs and reserved internal pattern reject, error includes offending path. 90 s overall cancellation aborts all requests; one failed candidate yields no snapshot.
  - same original IDs from separate source produce different internal IDs; cached Deck normalized remains portable.
- [ ] RED: npm test -- src/data/repository/github.test.ts.
- [ ] Implement branch->tree->candidate pipeline from spec. Validate each tree entry's type/mode/path/sha and sizes when applicable; reject inconsistent metadata (directory scope uses exact boundary); deterministic path order (codepoint compare). Reuse cached content only by exact path+blob or unique same blob within same source. Build Entry with source key/config, path, blob, commit, active and computed game ID. Sequential requests, shared budget and caller attempt signal; coordinator owns 90 s overall deadline (test injected signal here; coordinator tests deadline in Task 6). Never treat an API exception as an empty directory. Error contains path without executing data. Do not shortcut merely because lastAttemptAt exists.
- [ ] GREEN: targeted and full suite. Commit "feat: discover and fetch validated commit-pinned GitHub deck snapshots".

## Task 5 — Atomic reconciliation and status semantics (DS-03/04/07/08/09/10; RF1)

**Files:** Create src/data/repository/reconcile.ts, reconcile.test.ts.

**Interfaces:** reconcile(source:Source, prior:readonly Entry[], snapshot:SourceSnapshot):{entries:Entry[];summary:SyncSummary}. Input prior includes all sources, output retains unrelated entries exactly. Pure function, no storage or stats. unchanged snapshot preserves all entry statuses, summary counts current active entries as unchanged and current missing as missing; missing is total absent count, not only transition. updated means blob/content/path changed for active entry, restored takes precedence over updated. Added counts new IDs. Reconnect full scan converts prior disconnected matching entries to active, absent to missing.

- [ ] Tests:
  - initial A => added 1; update words with same ID => same gameId, updated 1; rename path same ID => updated 1; repeat unchanged => unchanged 1; absent => missing 1 and deck unchanged; reappear => restored 1; new ID same file => old missing/new added; disconnect/reconnect full scan; other sources entries strict equality; duplicate IDs/scope mismatch snapshot rejects; empty successful complete snapshot retains all as missing. Collision of distinct identities fails; local namespace quarantine is projection not destructive reconciliation.
  - assert original inputs deep-frozen/not mutated. On invalid snapshot no output to commit. Never import a snapshot for wrong source.
- [ ] RED: npm test -- src/data/repository/reconcile.test.ts.
- [ ] Implement map keyed by sourceKey + deck.id; preserve stable prior order, append new entries deterministically; validate identity invariants, no silent deletion. No stats writes. Explicit unchanged branch must never turn disconnected into active; reconnect always invalidates prior commit.
- [ ] GREEN: targeted/full. Commit "feat: reconcile repository snapshots while retaining missing decks".

## Task 6 — Sync coordinator, atomic claim and scheduling (DS-04/05/06/07/08/09/10; RF2/RF4)

**Files:** Create src/store/repoSync.ts, repoSync.test.ts. Modify repoDeckStore.ts, repoDeckStore.test.ts.

**Interfaces:** createRepoSync(deps:{ store:RepoDeckStore; reserved:ReadonlySet<string>; get?:typeof fetch; now:()=>number; safe:()=>boolean; online:()=>boolean; lock:<T>(fn:()=>T)=>Promise<T>; token:()=>string }): { syncOne(key:string, manual?:boolean):Promise<SyncOutcome>; syncAll(manual?:boolean):Promise<void>; cancel():void; busy():boolean; subscribe(fn):()=>void }. SyncOutcome='synced'|'skipped'|'failed'|'cancelled'. Constants HOUR=3600000, LEASE=120000, DEADLINE=90000. Claim and publish under existing withDeckWrite lock injected in browser. Store commit is synchronous; no network await under lock. Source lifecycle mutation invalidates token. Use monotonically unique crypto.randomUUID in production.

- [ ] Tests use actual memory-backed store, deterministic clock/deferred fetch, lock serializing callbacks:
  - initial auto due; lastAttempt at t, at t+3599999 skipped, t+3600000 due; across reload failure throttle retained; auto false skipped, manual allowed; offline/unsafe/blocked/stale no fetch; syncAll sequential, non-rate failure continues. Concurrent syncOne/syncAll in same coordinator no duplicate.
  - claim persists lastAttemptAt and lease token before any network; second stale tab rejects, refreshed tab with active lease skips; expired lease permits manual retry. Clock rollback: when now < lastAttemptAt, do not schedule automatically until manual check re-anchors timestamp; lease with expiresAt-now >120000 or future lastAttemptAt treated expired for manual recovery, not automatic retry; known backoff remains enforced conservatively. No timer spin.
  - disconnect/reconnect while request pending => old token cannot write; local store changed in another tab or repo raw changed => discard and show stale; same-tab other source/local operation may safely commit if current snapshots and token match; stale success/failure cannot replace source.
  - safe view false during request, cancel or deadline => AbortSignal triggered, no deck publish, clear owned lease when safe to persist metadata (do not mutate decks); if app dies lease expires; on return no rapid auto retry; explicit retry allowed once lease released.
  - failure preserves previous entries, successful commit+timestamp unchanged; quota fails commit, no in-memory success; rate-limit persists global retryNotBefore, stops remaining sources, manual can't bypass; successful check updates summary/lastSuccess and clears failure/lease; previous missing statuses unaffected on failed scan. No writes to original stats or local key.
- [ ] RED: npm test -- src/store/repoSync.test.ts.
- [ ] Implement single coordinator in-flight guard, eligibility and claim with fresh current source/clock and both snapshot guards. Persist claim token before network. Create AbortController with 90s deadline; after download and pure reconcile re-enter lock, verify token still owned, safe/online, snapshots current; persist entire reconciled envelope + success metadata in one commit. On failure commit only attempt/failure/backoff metadata if still owner and current; if storage failure prevents error persistence surface transient error via coordinator status snapshot for UI. Never overwrite new token. cancel invalidates in-memory attempt even if fetch ignores signal; verify at commit. Manual cancel on view change preserves caches. Prune expired backoff on successful eligible operations; do not let manual bypass active rate backoff. No automatic requests while closed.
- [ ] GREEN: targeted repo store/coordinator and full suite. Commit "feat: schedule safe foreground repository synchronization".

## Task 7 — Local compatibility, lookup, namespace and stale-tab integration (DS-07/09; RF3)

**Files:** Modify src/data/index.ts, src/data/customDecks.ts, src/store/customDeckStore.ts, src/store/useStore.ts, src/screens/DeckManager.tsx; create src/data/repository/integration.test.ts; extend existing customDecks.test.ts / DeckManager.test.tsx.

**Interfaces:** export repoDeckStore singleton (create with browserStorage, reservedDeckIds, local ID/stale callbacks); playableRepoDeck(entry:Entry):PlayableDeck uses internal ID and tone paper; deckById built-in > local > nonconflicting repo; useRepoDecks() exposes cached entry/state snapshot (React useSyncExternalStore); useExternalDeckChange() watches both keys and null. Local store save(input,replace=false) preserves legacy internal ID only for existing manual replacement and rejects new internal IDs; parser accepts portable deck IDs except repo namespace as appropriate (allow legacy through existing local import explicitly confirmed). Source original IDs reject internal pattern in GitHub pipeline. Do not change existing Deck JSON schema or storage format.

- [ ] Tests:
  - built-in lookup unaffected; same original ID local + two remote => all three independently playable, local deck JSON unchanged, stats ID separate. Remote internal ID is not a quiz ID. Export uses original ID; copy import gets local identity. Active mirror cannot be replaced/deleted by manual import path even with confirmation; new internal-pattern manual ID rejected; legacy same-pattern local data loads and explicit replacement succeeds; collision repo quarantined.
  - old keys seeded, initialize repo store/sync, verify byte-for-byte; simulated rollback loads old local store ignoring repo key, modifies local data, re-upgrade reads repo key and recomputes collision safely. Corrupt repo key does not disable local import/export. Combined stale guard blocks new manual writes when either key changed in another tab; storage event triggers reload notice (including clear), not active snapshot mutation. Unsupported locks allow playback/export only.
  - classic MIX words identical before/after repo addition, built-in quiz unchanged. Existing test cases pass.
- [ ] RED: npm test -- src/data/repository/integration.test.ts.
- [ ] Implement singleton and projections, connect external change subscription; avoid circular module initialization (opts callbacks evaluated only after singleton local creation). For local mutation use shared lock and both stale checks at commit; corrupt repo store not stale solely because corrupt (snapshot retained). Keep local operations usable while async repo identity validation pending, but check raw snapshot/namespace so no collision takeover. Do not change stats save/reset behavior for local imports. Remote deletes never call resetSeen. Existing manual replacement may continue only for existing local ID, not repo-managed ID.
- [ ] GREEN: targeted + full suite + npm run build. Commit "feat: integrate repository decks without migrating local data".

## Task 8 — Safe app lifecycle and automatic synchronization (DS-05/06/09; RF2)

**Files:** Create src/store/useRepoSync.ts, useRepoSync.test.tsx; modify src/App.tsx, src/screens/Home.tsx, src/screens/DeckManager.tsx. Reuse singleton coordinator or per-app stable instance with get/clock/lock/online/safe injected.

**Interfaces:** useRepoSync({view:'home'|'deckManager'|'unsafe',setupOpen:boolean}): coordinator (stable); Home accepts optional onSetupOpenChange(open:boolean) and signals selection/close synchronously at event boundary; DeckManager gets coordinator prop or shared context. App owns immediate safe gate via ref, not effect lag: invalidate before start/open setup/leave manager/settings/round. coordinator.safe() additionally checks visibility and store readiness; manual manager sync only when safe and visible.

- [ ] Tests with real React lifecycle and injected coordinator/fetch: initial safe Home shows local cache immediately while request pending; visibility hidden no fetch, foreground/online and return Home trigger eligibility; setup opening during network aborts/discards late result, no deck change while sheet/round/results; closing sheet/return to Home triggers due check; manual manager allowed, back/route change aborts, unmount cleanup; StrictMode/effect repeated events no duplicate network; stale storage notice blocks writes. No force reload and no polling while app closed. Test onSetupOpenChange at click boundary and close callback, not only post-render effect.
- [ ] RED: npm test -- src/store/useRepoSync.test.tsx.
- [ ] Implement listeners on visibilitychange/online and safe-view entry, detach on cleanup; no interval/background service worker. Ensure explicit sync controls in manager use same coordinator. App start invalidates safe before engine starts; Home picked callback closes gate immediately, then state update; resume after actual setup dismissal. No mutation of active deck while results can replay. No auto-sync when unsupported Web Locks/offline/stale or pending initialization.
- [ ] GREEN: targeted + full suite. Commit "feat: trigger repository sync only in safe foreground views".

## Task 9 — Repository management UI (DS-01/02/05/06/08/10)

**Files:** Create src/screens/RepositoryManager.tsx, repositoryManager.css, RepositoryManager.test.tsx, src/ui/RepoDeckStatus.tsx; modify DeckManager.tsx / deckManager.css.

**Interfaces:** RepositoryManager receives store/coordinator and lock or uses injected props with production defaults; expose form "GitHub repository", "Branch", "Directory", "Add & sync", "Auto-sync", "Sync now", "Sync all", "Disconnect", "Export JSON", "Delete local copy". RepoDeckStatus({entry}) renders origin/status accessible text; shared export helper accepts original Deck. UI controls disabled appropriately based on busy/stale/unsupported locks/blocked, but export always available for cached/recovery entries. Disconnection available during in-flight sync via coordinator.cancel then lock/token invalidation (or explicit disconnect invalidates pending token); no implicit discard.

- [ ] Tests with real DOM, store and controlled fetch:
  - no network before Add & sync, defaults, root warning, invalid form/duplicate source errors, successful add persists and syncs, failed first sync retains source and Retry/last attempt.
  - auto toggle, manual one/all, status count and summary, last successful check remains on failure; aria-live status/role alert; error includes offending path; rate limit/offline disabled/feedback; export original UTF-8 JSON and original ID.
  - active/missing entry cannot be individually replaced/deleted; disconnect cancel leaves state; confirm retains detached playable entries; delete detached cancel/confirm; reconnect prompt and same source ID; quarantined entries exportable; corrupt cache recovery raw export, local File/URL/Text still works; unsupported lock/stale banners and disabled writes.
- [ ] RED: npm test -- src/screens/RepositoryManager.test.tsx.
- [ ] Implement distinct Deck repositories section inside Deck Manager, using existing slab/form visual language. Show per-source provenance, branch/path and statuses (Removed from repo, Disconnected), timestamps, result counts, sync controls. New form persists configuration under shared lock then triggers manual sync outside it. Reconnect explicit confirmation; no new source writes to GitHub. Errors do not clear successful status or local decks. No extra UI framework.
- [ ] GREEN: targeted + full suite + build. Commit "feat: manage GitHub deck subscriptions and cached copies".

## Task 10 — Home shelf, gameplay and complete compatibility (DS-07/09/10)

**Files:** Modify Home.tsx, src/ui/RepoDeckStatus.tsx, relevant CSS and DeckManager.test.tsx; create src/screens/RepoDeckHome.test.tsx.

**Interfaces:** useRepoDecks/playableRepoDeck from Task 7; reuse DeckSlab with optional status/provenance text, stable key=gameId; do not alter numeric IDs of existing slabs. Render grouped GitHub subgroup inside My decks, after local cards and before MIX; maintain local Add / manage decks accessibility. Read-only mirrors use existing RoundSpec and word-mode SetupSheet (no quiz).

- [ ] Tests: My decks first with zero/multiple remote sources; local card unchanged; group label and badges, count; missing and disconnected entries playable; quarantined hidden from play but recoverable in manager; click remote opens correct word-mode SetupSheet, start uses internal ID and Tilt/Swipe; existing quiz preference falls back to word mode; game uses correct words and results keyed to internal ID. Local/built-in MIX unchanged. Long title and provenance don't clip; actual layout check in Chromium next task.
- [ ] RED: npm test -- src/screens/RepoDeckHome.test.tsx.
- [ ] Implement projection into shelf, group by source tuple (including detached), mark origin and status without relying only on color. Keep local order and existing deckManager link. Preserve custom wrapping and count, narrow viewport, orientation support. Do not modify engine unless a demonstrated regression requires a scoped TDD fix.
- [ ] GREEN: targeted/full/build. Commit "feat: play synchronized decks from My decks".

## Task 11 — Real browser, documentation and release verification (DS-T01–10)

**Files:** Create docs/examples/repository-sync/history.json and docs/examples/repository-sync/nested/geography.json (small harmless Polish decks with distinct portable IDs), scripts/repo-sync-smoke.mjs. Modify docs/custom-decks.md. Temporary .github/workflows/custom-decks-check.yml as execution-only tool; never deployed.

**Interfaces:** script Node 22 native WebSocket CDP, same preview/Chromium setup as scripts/deck-review-smoke.mjs. Use public fixture in j4kub5/pishani feat/custom-decks, directory docs/examples/repository-sync, no separate repo or user content. GITHUB_SHA passed for build evidence; API branch discovery uses explicit branch; fixture may not be fetched until commit is visible. Controlled update/rename/deletion scenario in mocked transport/browser interception, not modifying a user repo or pretending a mocked API is live. Separate real GitHub API+Raw check and controlled update check.

- [ ] Add fixtures and documentation: source setup example, strict folder contract, public-only, limits, rate errors, retained/missing/disconnected and export behavior, rollback caveat, safe foreground schedule. Fixture files must be valid existing schema and only .json files in selected folder.
- [ ] Write browser smoke using existing CDP helper patterns (no dependency): clean disposable profile; seed preexisting local deck, best/settings/history; initial load, real API branch/tree and Raw HTTPS via UI, both fixture decks, source labels; verify local keys exact before/after; reload offline, playable remote deck, export; reconnect online; second tab stale guard; controlled source update/rename/missing/restoration and failure, verify stable IDs and preserved local stats; 320x640 long title/source label, 640x320 long word; no duplicate on repeat. Assert all PASS lines with explicit failures/exit nonzero. No remote writes.
- [x] Run new script and existing deck-review-smoke.mjs against built preview in separate fresh profiles. Expected real public API/Raw and offline checks pass, not just mocked. If environment/network rate limit blocks real check, disclose blocker and keep acceptance pending; do not replace evidence with mock.
- [x] Final CI on tested commit: npm ci; npm test (all baseline 135 + new tests, 0 failures); npm run build; both Chromium scripts; npm audit --json and npm audit --omit=dev --json (validate actual JSON and metadata, no forced fix); compare dependencies and baseline production audit 0. Report any inherited/new advisories and exposure, fail release gate for new production regression. No dependency upgrade in this plan. 
- [x] Read logs, record actual counts, test IDs, build, audit, browser PASS evidence; remove temporary workflow, confirm only docs/workflow cleanup after tested commit. Review complete branch against spec, check every DS requirement and RF case; use requesting-code-review, independent reviewer if available, otherwise self-review disclosed. Important/critical findings fixed with RED/GREEN and rerun verification. Update PR #2 body and existing ledger; keep draft.
- [x] Commit retained smoke, docs and fixtures; record final tested SHA and cleanup SHA. Hand off to user for manual Pages dispatch and DS-T10 physical Android tests. Do not deploy, merge, or mark manual tests passed by inference.

## Coverage matrix and acceptance gates

| Requirement | Tasks | Tests |
|---|---|---|
| DS-01/02 configuration, multiple sources | 1,2,9 | DS-T01 |
| DS-03 discovery | 1,3,4,5 | DS-T02,05 |
| DS-04 updates/identity | 4,5,6 | DS-T03,06 |
| DS-05/06 scheduling/manual | 6,8,9 | DS-T06,07,08 |
| DS-07 offline | 2,4,5,7,10,11 | DS-T03,05,09,10 |
| DS-08 disconnect | 2,5,6,9 | DS-T06,08 |
| DS-09 data integrity | 1–8,10,11 | DS-T04,05,06,09,10 |
| DS-10 provenance/status | 5,9,10 | DS-T08,10 |

- Gate A: Tasks 1–5 pure protocol/storage green.
- Gate B: Tasks 6–8 coordinator/integration green, full build.
- Gate C: Tasks 9–10 UI/game green, full build.
- Gate D: Task 11 real browser + audit + review green or explicitly blocked; no deployment before user decision.
- Gate E (user after manual publication): add fixture repo from installed Pixel PWA, real sync, two sources, same-ID local independence, changed repo snapshot (controlled fixture change separately approved), missing and reconnect, offline import/play, update retains existing data/settings, actual Tilt/Swipe. Finish pending T6 four checks and T7. Record exact results before considering merge.

## Execution ledger

- [x] User approved specification DS-01–DS-10 and defaults, 0.8.0 same PR, keep removed decks.
- [x] Plan drafted against approved spec and existing code; self-review: all requirements mapped, interfaces consistent, RF1–RF5 tests included, no new dependencies, no automatic deployment.
- [x] User approves implementation plan; native execution explicitly authorized, no merge/deploy.
- [x] Task 1 — [RED #51](https://github.com/j4kub5/pishani/actions/runs/52130725779): 4 behavioral failures, 181 passed, at 20fa305; [GREEN #52](https://github.com/j4kub5/pishani/actions/runs/52130821005): 185/185, build passed at 180a3cb88f40215d9493a45d4d31d4a41afb211b.
- [x] Task 2 — [RED #55](https://github.com/j4kub5/pishani/actions/runs/52131694620): 10 expected behavioral failures, 185 passed at 93be292; [GREEN #56](https://github.com/j4kub5/pishani/actions/runs/52131861967): 195/195, build passed at 30ae79e1b8cb9610a9edfa9db332d386e7165dea.
- [x] Task 3 — [RED #59](https://github.com/j4kub5/pishani/actions/runs/52132051396): 16 expected failures, 195 passed at 15cdc08 (scaffold rejection also triggered a test-runner unhandled rejection); [GREEN #61](https://github.com/j4kub5/pishani/actions/runs/52132187741): 211/211, build passed at b50f16098681f613a6e3c9c814797cbecdf09ee7. Existing manual URL import tests green.
- [x] Task 4 — [RED #65](https://github.com/j4kub5/pishani/actions/runs/52132535214): 24 failures / 215 passed at c83fb55; initial GREEN attempt #66 found abort/settled response race (238/239). [GREEN #67](https://github.com/j4kub5/pishani/actions/runs/52132730942): 239/239, build passed at 8dce7b2cc192c611dcb5deb0ec20d25668a1af24.
- [x] Task 5 — [RED #70](https://github.com/j4kub5/pishani/actions/runs/52132886686): 6 expected failures, 240 passed at f86e11d; [GREEN #71](https://github.com/j4kub5/pishani/actions/runs/52132986799): 246/246, build passed at ed543c7ebed2cb7eb3e6dc63c9e7f7cf9c68966c. Gate A green.
- [x] Task 6 — [RED #75](https://github.com/j4kub5/pishani/actions/runs/52133247960): 11 expected failures, 246 passed at 91e5aa3; [GREEN #76](https://github.com/j4kub5/pishani/actions/runs/52133375319): 257/257, build passed at c46642e6c8157020f872947a601e73bdfbeafee6.
- [x] Task 7 — [RED #78](https://github.com/j4kub5/pishani/actions/runs/52133566983): 3 expected failures, 258 passed at 1a0f678; [GREEN #81](https://github.com/j4kub5/pishani/actions/runs/52133664573): 261/261, build passed at 4f4867325c24040081bea946d0540a97d9365836.
- [x] Task 8 — initial RED #84 revealed TSX generic syntax error; [behavioral RED #85](https://github.com/j4kub5/pishani/actions/runs/52133952181): 4 expected failures, 261 passed at 943c168; [GREEN #89](https://github.com/j4kub5/pishani/actions/runs/52134097138): 265/265, build passed at 67b112c34af57ea9a2e9d0b7c557a08d8ad0f065. Gate B green.
- [x] Task 9 — [RED #92](https://github.com/j4kub5/pishani/actions/runs/52134385005): 8 expected failures, 265 passed at 80766f5; first GREEN #97 271/273 (fieldset disabled did not reflect on button.disabled), fixed explicit disabled; [GREEN #98](https://github.com/j4kub5/pishani/actions/runs/52134699525): 273/273, build passed at 4694e56c1fd80e9252175b943d30526f3a5a210b.
- [x] Task 10 — [RED #100](https://github.com/j4kub5/pishani/actions/runs/52135167180): 4 expected behavioral failures, 273 passed at 6171bd0; [GREEN #102](https://github.com/j4kub5/pishani/actions/runs/52135277656): 277/277, build passed at 7ec0b18df54dc1f44a3c10ed7121facea798644a. Gate C green.
- [x] Task 11 — [CI #113](https://github.com/j4kub5/pishani/actions/runs/52136016694), tested commit c90aeb66b8290472e642ccfbe803f3f1d4460334: 278/278 tests (22 files), npm ci/build/PWA, both real Chromium scripts and both audits green. Temporary workflow removed at f5b1d12919ad30e665ed8d70472a397212e1c748. Gate D green; manual Gate E pending.
- [ ] Manual acceptance and explicit merge decision.

Planning rulings: exact length validation and explicit root input in Task 1; separate async integrity verification before remote playback; conservative clock rollback/manual recovery; no real mutation of any deck repository for smoke, controlled mock updates and real public fixture reads; no new fixture repo. These implement approved safety constraints, do not expand product scope. No product code written by the planning task.

Execution preflight: local container has no checkout and GitHub DNS unavailable; Ruling: use existing explicitly authorized feature branch through GitHub connector, no local worktree — remote CI is the verification source, no local test claims. Temporary push-only verification workflow created, baseline [#48](https://github.com/j4kub5/pishani/actions/runs/52130619061) 135/135 and build passed. Interfaces reviewed: T1 types and identity feed T2/T4/T5/T7; T2 store feeds T5–T10; T3 reader feeds T4; T4 snapshots feed T5/6; T6 coordinator feeds T8/9; T7 lookup feeds T8–10; T8 lifecycle feeds T9/10; T9–10 UI feeds T11. Ruling: tests initially use nonfunctional scaffold to obtain behavioral RED, and remote per-file commits rather than local scoped git commits — intermediate CI runs may occur; only exact tested SHA counts. Task 1 complete; no UI or runtime integration yet.

Task 2 ruling: synchronous commit validates structure and uniqueness; crypto identity validation occurs on initialization, and the trusted network/add pipeline computes IDs before entering the lock. Risk: a future internal caller bypassing identity helpers could persist an invalid ID that is quarantined as corrupt on restart; coordinator and UI must use those helpers. Namespace and combined local stale guard wiring deferred to T7 per plan. No runtime integration yet.

Task 3 ruling: generic HTTP client races both fetch and stream reads against cancellation; existing fetchDeck adapts size errors to its established 1 MB wording. Budget is consumed even by a rejected oversized stream, and is attempt-local. No new dependencies.

Task 4 ruling: force a complete scan after a failure even when branch commit equals previous success; preserve successful commit separately for directory removal semantics. Abort/settled response race reproduced by integration test and fixed at HTTP boundary, with full suite green. Tree paths with literal percent-encoded-looking sequences rejected conservatively; such repo filenames are unsupported. Corrected table-driven fixture wrapping before RED #65.

Task 6 ruling: expose stable coordinator getStatus() (busy, key, failure) for transient errors; no extra persistence for UI state. Cancellation releases own lease when possible; stale/failed writes retain lease until expiration. Known backoff remains conservative during clock rollback.

Task 7 ruling: enforce internal namespace on manual store save rather than portable JSON parser, allowing legacy explicit replacement and preserving standalone exports. Combined stale guard injected as optional callback, so existing isolated custom stores remain usable. Existing DeckManager controls already use the expanded useExternalDeckChange hook; no duplicate UI write guard needed.

Task 8 ruling: expose a stable suspend() method on app coordinator and call it synchronously on navigation and setup open; effect restores gate after transition. No periodic timer or OS background job. Tests use injected visible/online/lock gates and real React.

Task 9 ruling: shared portable download helper extracted to src/ui/downloadDeck.ts; repo manager appended after local import form, preserving existing controls and tests. Explicit Add & sync button disabled in addition to fieldset for reliable disabled semantics. A one-shot timer updates rate-limit UI at expiry; no background network polling.

Task 10 ruling: retain the local add/manage card and its index sequence; append repository groups inside My decks, with visible and accessible provenance/status. All three cache states tested as playable word decks; conflicts excluded. Physical fit and full round persistence are checked in Task 11.


## Final verification and whole-branch review (I11)

- Base 5217b8d6ffb60dc33cffaf1bef1228f7988bbdc3, tested head c90aeb66b8290472e642ccfbe803f3f1d4460334. Reviewed spec DS-01–DS-10, plan RF cases, storage invariants, protocol limits, safe view lifecycle, cross-tab gates, manager/home and existing word-game integration. Self-review: no independent subagent execution or local checkout available; GitHub connector and CI are evidence. No independent approval claimed.
- Strengths: stable source-scoped identity, separate transactional cache, strict commit-pinned discovery, explicit recovery and no stats writes during synchronization. Local and existing built-in game data remain independent. No package.json, lockfile, APK or deployment changes.
- Important finding: a 429 followed by failed persistence of the backoff could allow further requests to other sources. [RED #110](https://github.com/j4kub5/pishani/actions/runs/52135872649) demonstrated 4 network calls instead of 1. Fixed with coordinator-level in-memory fallback and a transient retry timestamp in the UI. GREEN #113 includes regression test. Remaining limitation: if storage is failing, transient backoff cannot survive a full browser restart.
- Initial [CI #109](https://github.com/j4kub5/pishani/actions/runs/52135715759) passed all 277 tests/build/audits, old smoke and real repo API/Raw import; new smoke stopped on CDP evaluation of top-level await in export assertion. Wrapped expression in async IIFE, not a production bug. Final CI confirms full smoke success.
- CI #113: 278/278 (22 files), 143 above 135-test baseline. Build and PWA green. Full audit 19 (2 critical, 4 high, 12 moderate, 1 low), production audit 0; unchanged baseline counts, no forced dependency upgrades. Keep development/preview servers on loopback; development dependency remediation separate.
- Actual browser PASS: real HTTPS Raw local import, Web Locks/stale tab, narrow local card, 200-character word at 640×320, offline local decks; real public GitHub branch/tree API and commit-pinned Raw nested fixture with old local data and stats unchanged; 320px repository title/provenance fit, offline repo cache reload and portable export, 640×320 offline word round storing namespaced score; controlled update/rename/missing/restoration and invalid JSON atomicity, stable ID, stale tab blocked, local data and stats preserved. Real network reads are distinct from in-browser controlled snapshots; no external fixture repo or remote deck mutation performed.
- Rulings: synchronous commit checks schema/relationships; cryptographic identities independently validated on hydration and calculated by trusted entry points before lock. Paths with literal percent-encoded-looking sequences unsupported. Auto-sync event-driven, not periodic background polling. Existing upstream cross-tab game stats CAS remains out of scope. Manual Android sensor behavior and installed PWA update cannot be inferred from headless Chromium; finish T6/T7 and DS-T10 on device before merge. No user repo creation, Pages deployment, merge, release, or version increase beyond approved 0.8.0.
- Retained scripts/repo-sync-smoke.mjs, docs/examples/repository-sync fixtures and docs/custom-decks.md. Cleanup commit removes only temporary CI workflow. Subsequent edits are documentation only. PR #2 remains draft; technical gate D is green, independent review and physical acceptance remain pending.
