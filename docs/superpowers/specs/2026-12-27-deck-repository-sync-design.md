# Deck Repository Sync — design specification (0.8.0)

Status: approved by user; implemented on feat/custom-decks, PR #2. Technical CI green; physical Android acceptance and explicit merge/deploy decision pending.
Date: 2026-12-27. Target: feat/custom-decks, existing draft PR #2. Baseline: 5217b8d6ffb60dc33cffaf1bef1228f7988bbdc3.
User-approved decisions: DS-01–DS-10; approach A (GitHub REST API discovery); retain and mark removed remote decks; extend 0.8.0 in PR #2. Public repositories only, no credentials, backend, new dependencies, APK build, or automatic deployment. All defaults below were approved with the implementation plan.

## 1. Intent and scope

Configure a public GitHub repository once, then discover, download and refresh word decks directly from it independently of PWA deployments. The owner can maintain ordinary JSON files via GitHub commits. A successful sync makes decks available locally and offline. Existing File/URL/Text imports, exports, confirmed replacement/deletion, My decks first on Home, Tilt/Swipe, built-ins, quiz and statistics must remain compatible. No changes to classic MIX or in-place editor (P1 #3); no private repos/tokens, push/write to GitHub, account or cross-device settings sync, OS background jobs, live game updates or manifest requirement.

Approaches considered:
- A (chosen): REST API lists a commit-pinned Git tree; retrieve only changed JSON blobs via immutable Raw HTTPS URLs. No catalog maintenance; public API rate limits and strict completeness checks required.
- B: hand-maintained index.json; simpler reads but duplicated maintenance and stale catalog risk.
- C: generated manifest; fewer API requests but requires repository workflow, write permissions and generated state. Not needed for small curated collections.

## 2. Repository contract and UI

Example only (not an existing repository or a creation request):

    owner/pishani-decks
    decks/
      history.json
      geography.json
      cinema/
        polish-films.json

Each file contains exactly the existing Deck JSON object, UTF-8:
    {"id":"pl-history","title":"Historia Polski","tag":"Historia","blurb":"Przykład","words":["Mieszko I","Konstytucja 3 maja"]}

No manifest. IDs are stable within a source; rename/move a file without changing its ID to preserve game identity. Keep non-deck JSON outside the selected directory. Use existing normalization, limits and schema, including rejecting reserved built-in IDs and unsafe property names in original IDs, stripping unsupported fields, deduplicating words and trimming blanks. All candidate files are validated; invalid candidates are not silently interpreted as deletions.

My decks > Add / manage decks > Deck repositories, separate from File/URL/Text:
- Add repository: accepts owner/repo or exactly https://github.com/owner/repo (optional trailing slash or .git); branch defaults to main, explicit branch selection (including slash names), directory defaults to decks; empty directory means root (display a warning to avoid unrelated JSON). No tree/blob/Raw URLs, query, fragment, credentials, non-GitHub hosts or ambiguous branches in repository field.
- Explicit Add & sync saves configuration, then tries first sync; failed attempt leaves subscription configured with error/Retry. No downloads before user submits. Source tuple uses case-insensitive owner/repo, case-sensitive exact branch and normalized relative directory; reject duplicate active subscriptions and ancestor/descendant directory overlap for the same repo/branch. Reject traversal, dot segments, control characters, backslashes and empty interior path segments; URL-encode components individually; validate Git ref and lengths.
- Per source show owner/repo, branch/path, auto-sync on/off (default on), Sync now, last attempt, last successful check, count of available/missing and result summary (added/updated/unchanged/missing/restored); concise actionable errors. Sync all runs sources sequentially and respects limits.
- Home stays My decks first; manually imported decks retain existing order and appearance; add a GitHub subgroup grouped by source, with origin and Removed from repo / Disconnected badges where applicable. All playable entries remain available without internet. Manager shows file path/provenance, title, count and status; display status via accessible live regions. No quiz for repo decks. Existing export button works for downloaded decks; export original Deck JSON and original ID (not internal namespaced ID), no private metadata. A manually imported export is an independent local copy.
- Active subscription decks are read-only mirrors, not individually deletable/replaced from the local import flow. To stop updates, disconnect source after confirmation; preserve downloaded copies and stats, marked Disconnected. Disconnected entries can be individually deleted after confirmation or exported; never write to GitHub. Re-adding identical canonical source explicitly confirms reconnection and reuses identity of retained copies. A source with changed branch/directory is a new source, not an implicit destructive migration. Explicit user deletion of a disconnected copy removes that cached entry only, not the repo or unrelated stats.

## 3. Requirements and acceptance

| ID | Contract |
|---|---|
| DS-01 | Persist repo, branch, directory and auto flag across reload and PWA update. No secret storage. |
| DS-02 | Up to 10 active sources. Duplicate/overlapping source rejected with clear error; independent identity per source; source errors do not stop other sources except shared API rate limit. |
| DS-03 | Discover regular .json files recursively under the configured directory, including nested paths and Unicode names. No manifests, symlinks, submodules or executable content. |
| DS-04 | Detect new/changed/restored entries using blob SHA, immutable commit pin and stable source ID. Repeat sync is idempotent. Changed files replace only their own repo-managed entry; file rename with unchanged ID preserves identity; changed ID creates a new entry and retains the old one marked missing. |
| DS-05 | Auto-sync on opening/returning to foreground/online when at least one hour since last attempt per source; on only while app open; never block Home or game. No automatic retry storm. |
| DS-06 | Sync now per source and Sync all, independent of hourly throttle but respecting in-flight exclusion, offline state and rate-limit backoff. Show progress and result. |
| DS-07 | Downloaded data survives closing app, offline play, deployment and network/API failures. Cache is persistent LocalStorage, not dependent on remote service-worker response cache. |
| DS-08 | Disconnect with confirmation, preserve cached copies marked Disconnected. Export/delete disconnected copies; reconnect explicitly. |
| DS-09 | Local and other-source decks, built-ins and game statistics never overwritten by a sync. Collisions handled without silent loss. Atomic per-source batch publish; corrupted/quota-failed data never silently overwritten. |
| DS-10 | Origin and status visible, including Removed from repo, Disconnected, last successful check and failures. Missing remote decks remain playable; reappearance restores status and same game ID. |

## 4. Storage, identity, and migration

Current baseline: src/store/customDeckStore.ts uses pishani:custom-decks:v1 (array of Deck, 100 decks / 2 MB, stale snapshot guard and origin Web Lock). src/store/storage.ts uses pishani:v0. src/data/index.ts deckById currently resolves built-ins then local custom entries. src/store/useStore.ts asks for explicit reload after cross-tab custom writes.

Keep both existing keys and data formats unmodified; introduce pishani:repo-decks:v1 with one versioned envelope. Suggested TypeScript model (names can vary):
- Source: canonical owner/repo, exact branch, directory, stable sourceKey, auto flag, lastAttemptAt, lastSuccessAt, lastSuccessfulCommit, error/status, attempt token, retryNotBefore (where applicable).
- Entry: sourceKey, provenance tuple (retained even after disconnect), original Deck object, internal gameId, path, blobSha, status active/missing/disconnected, lastSeenCommit. Store original ID unchanged in the portable Deck object; projected PlayableDeck.id is gameId.
- sourceKey = deterministic SHA-256 of a canonical JSON array [lowercase owner, lowercase repo, branch, normalized directory]. gameId = "repo-" + hex SHA-256 of canonical JSON array [sourceKey, original deck ID] (69 characters, within existing 80-character limit). Use Web Crypto in secure context. Never hash concatenated ambiguous strings. Keep source and game identities stable across title/content/path changes. Two repos with identical original IDs coexist. A local deck with same original ID remains independent. No source silently takes over an existing local deck.
- Reserve exact internal ID pattern repo-[0-9a-f]{64} for synchronized game IDs when creating new manual decks; allow existing legacy local IDs to remain playable/exportable and explicitly replaced under existing rules. Source original IDs must also be portable (reject reserved pattern). Built-in IDs have priority, then legacy local IDs; an internal collision is quarantined/reported (do not expose duplicate playable IDs or replace anything). Check again under lock at commit; recovery/export available even for conflicts. Treat hash collision between distinct identities as an error, not replacement.
- Existing devices need no destructive migration: absent new key means empty repo store. Older builds ignore new key; rollback temporarily hides repo-managed decks, but leaves them stored and visible again after return. Existing local decks, settings, history and best scores unchanged. New store has separate budget: 100 cached repo entries including missing/disconnected, 2,000,000 UTF-8 bytes including metadata, 10 active sources; retain provenance on disconnected entries without unbounded inactive subscription records. Do not expand existing local limits. Fail gracefully on combined browser quota; no implicit eviction. Invalid/corrupt repo envelope is read-only with explicit error and recovery path (export raw JSON for repair; no automatic reset); existing local decks remain usable. Validate stored envelope and identity consistency, including unique source/entry keys, bounds and relationships.
- New store exposes stable snapshots, subscribe, lookup and atomic commit; reuse withDeckWrite and CUSTOM_DECKS_KEY origin lock for all new writes and cross-store collision checks. Persist first then publish/listeners. Compare persisted raw snapshots before writes. Extend useExternalDeckChange to watch both keys and storage clear; stale tabs keep playing current snapshots, show reload banner, no sync or writes until reload. Unsupported Web Locks: play/export cached data, disable mutation and auto-sync.
- Integrate repo decks into deckById and Home/manager projections; preserve custom word-mode detection. Repo sync never calls setSeen/resetSeen or recordRound. Existing buildQueue filters obsolete words, retained words keep their seen state; best/history remain keyed by stable game ID even after changes. Disconnect/delete cache does not reset statistics. No general multi-tab stats redesign.

## 5. GitHub discovery and download protocol

All requests are browser-side GET HTTPS with credentials omitted, no auth, no arbitrary URL from API fields, no executable code, redirect error, bounded response, no stale HTTP cache for branch discovery (cache: no-store). Never use dynamic URL from JSON. Encode owner/repo/branch/path carefully. Pin all files to one commit to avoid mixing revisions:
1. GET https://api.github.com/repos/{owner}/{repo}/branches/{encodedBranch}. Validate commit.sha and commit.commit.tree.sha (40 hex Git SHA; fail clearly on unsupported format). Explicit branch resolves without ambiguity. If same commit as last *successful* complete check, skip tree/download and record unchanged successful check; do not shortcut after failure or first sync.
2. GET https://api.github.com/repos/{owner}/{repo}/git/trees/{treeSha}?recursive=1. Require valid object, matching SHA, array and truncated === false. Bound API response to 8 MB, tree to 100,000 entries. Reject malformed/truncated listing; do not infer missing entries from incomplete data. Filter selected directory boundary and regular blobs (100644/100755, not 120000 symlinks or 160000 submodules), path ends .json (case-sensitive); do not traverse paths from remote metadata outside selected scope. New source whose directory does not exist: fail with message. For previously successful source, a complete tree proving directory removed is valid empty listing (retain all prior entries marked missing); inaccessible repo/branch/HTTP errors never count as removal. Empty valid directory/root is a successful empty snapshot. Ignore unrelated files outside scope.
3. Deterministically sort candidates by path; max 100 candidates per source and 2 MB total declared/downloaded deck JSON bytes per attempt, individual 1 MB, max 10,000 words and 200 chars per word as before. Include declared size of unchanged candidates in budget; enforce actual streaming bytes independently. Reject unsupported/malformed tree entries, invalid candidate size/SHA, duplicated paths and ambiguous IDs. Reuse previously cached normalized original Deck when same source path/blob SHA, or when blob SHA uniquely matches cached entry; otherwise fetch https://raw.githubusercontent.com/{owner}/{repo}/{commitSha}/{encodedPathSegments}. Reuse bounded fetchDeck/UTF-8 decoder (extend for shared cancellation/budget if needed). Never fetch symlink/submodule targets. Do not trust returned download_url or API url fields. Use sequential downloads or at most two at once, shared 90-second attempt deadline and 15-second per request timeout; cancellation must reach readers. Cap API body and aggregate downloaded bytes; cancel rejected/oversized bodies.
4. Validate complete candidate set before applying: duplicate original IDs within source, malformed JSON/UTF-8, reserved IDs, any missing/failed download or quota excess => fail this source snapshot, retain its previous decks and statuses, do not advance lastSuccessfulCommit. A valid earlier deck is not removed because a replacement is invalid. Chosen strict all-or-nothing semantics deliberately means one malformed JSON in the configured folder blocks updates to that source until corrected; UI names offending file. Other sources may continue.
5. Compute pure reconciliation by original deck ID (not path). Upsert present entries, preserve gameId; mark absent entries missing only after complete successful scan; restore returning entry with same ID and status active. Disconnected retained entries reactivated only via confirmed reconnection. Apply whole batch + success metadata in one persisted repo envelope under shared lock. Recheck source/attempt identity, local and repo snapshots, safe view and limits before commit. No partial writes of decks. On failure, attempt/error metadata may be persisted separately under same checks, but cached decks and last-success state remain byte-for-byte equivalent. No full overwrite on stale snapshots.

Official references checked 2026-12-27:
- https://docs.github.com/en/rest/branches/branches
- https://docs.github.com/en/rest/git/trees
- https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests
- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

GitHub public REST requests normally share 60 requests/hour per originating IP. At most two API calls per changed source/check, one for unchanged commit; file downloads use Raw host (still subject to service limits). With 10 sources this is normally at most 20 API calls per hourly cycle, not a guarantee on shared IP. 403/429: distinguish quota headers when available, honor Retry-After and x-ratelimit-reset; if missing, use one-hour backoff for suspected rate limiting; persist global REST backoff in envelope and stop remaining network checks. Other 403/404/private/missing/5xx: explain failure, keep last known good; no tight retry. Manual sync cannot bypass a known API backoff. No tokens.

## 6. Scheduling and concurrency

Coordinator at app level; starts only when Home without SetupSheet or DeckManager is safe/visible, online and source due, or explicit Sync. Opening Home is immediate from cache. Trigger at initial open, foreground visibility return, online event, return to Home; no background polling or guarantee while closed. Never force reload or change app view. If offline/unsupported storage/locks/stale, do not start. Hourly throttle based on persisted lastAttemptAt (including failed attempts); success timestamp separate. Manual sync bypasses only ordinary hour throttle; an explicit add triggers first sync. Auto disabled source remains playable and manually refreshable.

Single in-flight coordinator per tab, global cross-tab claim per source under Web Lock (persist attempt token and lastAttemptAt before network; finite lease > attempt deadline, e.g. 120 s; no lock held during network). Recheck persisted snapshots at claim and apply. Another tab must reload rather than overwrite; no concurrent duplicate auto attempt. Disconnect/reconnect or config generation change invalidates old token; stale async result discarded. No remote refresh can replace active round/setup/results data: if safe view disappears mid-fetch, abort/defer/discard, recheck before publishing; next eligible check/manual retry. Other tabs receive change banner, not forced live deck replacement. One error never resets any source to empty. Existing local manual import/export/delete independent of a sync except short write lock and collision/stale guard. Keep failure state usable after browser restart; expired leases allow manual retry.

## 7. Testing and release gates

TDD RED/GREEN for all behavior; no new npm dependency. Test pure parser/URL construction, API response validation, reconcile, storage, coordinator, real React UI, then real Chromium. Test only public fixture repo/branch with harmless sample data and controlled mock fetch for edge cases. No writes to a user's actual deck repo without separate authorization. Do not publish on feature push; existing Pages workflow still requires manual dispatch for this branch.

| Test | Acceptance evidence |
|---|---|
| DS-T01 | Multiple valid configurations persisted, invalid URL/branch/path and duplicate/overlap rejected, survives reload. |
| DS-T02 | Nested discovery, Unicode paths, symlink/submodule ignored, branch with slash, fixed commit Raw URLs, unchanged SHA avoids body downloads. |
| DS-T03 | Add/update/rename/ID change/repeat sync, duplicate IDs fail, missing retained playable, restored status and stable stats ID. |
| DS-T04 | Two sources + local deck with same original ID coexist; legacy namespace/built-in collision is quarantined and recoverable; manual import can't replace mirror. |
| DS-T05 | Offline, timeout, invalid UTF-8/JSON, truncated tree, missing branch/404, 403/429 backoff, quota and corrupt store: previous snapshot intact. First nonexistent dir vs previously deleted dir. |
| DS-T06 | Stale two-tab writes, overlapping requests, expired lease, disconnect during network, abort during setup/round, same source reconnected, no unrelated stats writes. |
| DS-T07 | Hourly throttle across reload, opt-out, foreground/online triggers, manual Sync now and Sync all, no automatic request offline or during game. |
| DS-T08 | React UI: add, status/source badges, sync controls, disconnect confirmation, cached export, delete detached, reload notice, My decks first, playable Tilt/Swipe. |
| DS-T09 | Existing v1 local data/settings/history unchanged after upgrade, rollback ignores repo key safely, re-upgrade restores repo decks. |
| DS-T10 | Chromium real GitHub API and Raw HTTPS sync from public fixture; update pinned fixture/ref in controlled test; offline reload and game; no new production audit regression. Physical Android follow-up: installed PWA sync/refresh, update without data loss, offline play and actual gestures. |

Existing 135-test suite + all new tests must pass, npm run build, browser smoke and review. Preserve prior T0–T5 results as historical evidence (not substitute for testing new code); T6 partially complete (last four pending) and T7 not yet confirmed. Do not merge PR #2, deploy, or create a repository for the user without explicit direction. Keep 0.8.0 version. Update documentation with directory example, limits, error policies and local backup/rollback caveat. Independent review if available; otherwise disclose self-review. 

## 8. Approved design decisions

Approved already: API discovery, multi-source DS-01–10, retain/mark missing, 0.8.0 PR #2.
Approved defaults: dedicated decks/ recursive directory, main branch editable, 10 sources and separate 100-deck/2 MB remote budget; strict per-source atomic validation; stable namespaced IDs and read-only mirrors; disconnect retains copies (deletable when detached); automatic foreground triggers hourly and manual sync respecting quota; separate persistent store without migration of v1; public repos only.
Builder discretion: exact component/function names, styling consistent with existing slabs, internal helpers and test file organization. No additional behavior outside this specification without a recorded decision.
