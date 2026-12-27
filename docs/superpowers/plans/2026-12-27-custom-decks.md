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
