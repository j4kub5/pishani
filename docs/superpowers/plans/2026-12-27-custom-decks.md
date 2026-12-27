# Deck Manager implementation plan

> Use superpowers:executing-plans; test each behavior before implementation and verify the complete branch. Spec: #1.

Goal: custom word decks in existing PWA. No backend, dependencies, APK changes or changes to main. P0 only; P1 deferred.
Architecture: pure Deck validation, bounded HTTPS JSON import, reactive separate LocalStorage store, Home shelf and manager screen, existing game engine.

- [x] Core: add tests for Unicode round trip, malformed and wrong types, duplicate/blank words, reserved IDs (including prototype names), limits, URL errors. Implement normalizeDeck, parseDeck, deckFromText, fetchDeck, serializeDeck in src/data/customDecks.ts.
- [x] Storage: test reload, confirmation requirement, removal, failed writes and bad stored data. Implement createCustomDeckStore(backing, reserved) in src/store/customDeckStore.ts, using a stable snapshot and separate key. Do not silently overwrite on corrupted storage.
- [x] Integration: test custom lookup, no quiz, preserved built-ins, history and tiny deck queue. Wire store into data/index.ts without circular import; Home shelf uses reactive snapshot; App opens manager; export and confirmation controls; preserve stats by stable ID; existing shuffle filters obsolete seen words.
- [x] Document examples, limits and P1 deferral. Run npm ci, npm test, npm run build.
- [ ] Verify actual UI, gesture and offline behavior on a real Android browser (not available in this environment).
- [ ] Review diff, open draft PR, no merge.

Review focus: untrusted IDs used in object dictionaries, failed/quota writes, huge remote response, stale/removed words and history, unavailable storage.

## Verification ledger

- RED: [run #1](https://github.com/j4kub5/pishani/actions/runs/52062771080), new test suite could not resolve missing core modules, original 96 tests green.
- GREEN: [run #3](https://github.com/j4kub5/pishani/actions/runs/52062882117), 110 tests green.
- Integration RED: [run #4](https://github.com/j4kub5/pishani/actions/runs/52062909093), 3 integration tests failed before lookup was implemented.
- Final code verification: [run #14](https://github.com/j4kub5/pishani/actions/runs/52063201525), 113/113 tests passed, npm ci and PWA build succeeded, at 9aad74e. Temporary feature-only workflow removed afterward; no application code changed afterward.
- Rulings: P1 deferred; preserve stable best/history IDs while clearing seen list on replace/delete; use compact JSON export; public direct HTTPS URLs only, no redirects. UI interaction tests and an independent reviewer are still outstanding. Version bump is deferred to release.

## Review correction pass (F1–F5)

- F1 / CR-01, CR-04: stale snapshot check, origin-scoped Web Locks for all UI mutations, explicit reload on storage events to avoid invalidating active games; quarantine and export upstream ID collisions without blocking other decks. Unsupported browsers are read-only for custom decks.
- F2 / CR-02, CR-03: count on normal slab, scoped title wrapping, conditional long-word fallback in FitText, unchanged built-in fitting behavior.
- F3 / CR-05: React/Happy DOM tests for navigation, text/file/URL imports, cancelled and confirmed replacement/deletion, export, mode fallback, word count; parser/network/storage regressions.
- F4 / CR-06–11: fork README link, UTF-8 error separation and cancellation of rejected bodies, version 0.8.0 in package and lockfile without dependency changes, best-effort seen reset warning, P1 follow-up #3. Original stats cross-tab synchronization remains outside scope.
- F5: [RED run #16](https://github.com/j4kub5/pishani/actions/runs/52098565022): 5 expected regressions failed, 115 passed. [GREEN core run #18](https://github.com/j4kub5/pishani/actions/runs/52098701335): passed. [UI RED #19](https://github.com/j4kub5/pishani/actions/runs/52098795352): missing counts reproduced; two failures were Happy DOM confirmation boundary setup, corrected. [Additional RED #20](https://github.com/j4kub5/pishani/actions/runs/52098856745): missing external-change API and failed statistics persistence return detected. [FitText RED #29](https://github.com/j4kub5/pishani/actions/runs/52099283634): expected missing wrapping fallback. [GREEN #37](https://github.com/j4kub5/pishani/actions/runs/52099477314): 132/132 tests, build and PWA. [Final #40](https://github.com/j4kub5/pishani/actions/runs/52099732678), tested commit 625644a: npm ci, 132/132 tests across 12 files, TypeScript/Vite/PWA build, native headless Chromium smoke all passed. Browser smoke exercised real GitHub Raw URL import, Web Locks and stale-tab blocking, narrow portrait title, 200-character word in 640x320 landscape, one-card round results and offline reload retaining decks. Temporary verification workflow and smoke harness removed after successful run; no subsequent application code changes.

Remaining gates: physical Android tilt/swipe sensors, installed-PWA manual check and independent review unavailable in this environment. No merge or deployment. P1 deferred to #3.
