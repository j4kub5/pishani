# Deck Manager implementation plan

> Use superpowers:executing-plans; test each behavior before implementation and verify the complete branch. Spec: #1.

Goal: custom word decks in existing PWA. No backend, dependencies, APK changes or changes to main. P0 only; P1 deferred.
Architecture: pure Deck validation, bounded HTTPS JSON import, reactive separate LocalStorage store, Home shelf and manager screen, existing game engine.

- [ ] Core: add tests for Unicode round trip, malformed and wrong types, duplicate/blank words, reserved IDs (including prototype names), limits, URL errors. Implement normalizeDeck, parseDeck, deckFromText, fetchDeck, serializeDeck in src/data/customDecks.ts.
- [ ] Storage: test reload, confirmation requirement, removal, failed writes and bad stored data. Implement createCustomDeckStore(backing, reserved) in src/store/customDeckStore.ts, using a stable snapshot and separate key. Do not silently overwrite on corrupted storage.
- [ ] Integration: test custom lookup, no quiz, preserved built-ins, history and tiny deck queue. Wire store into data/index.ts without circular import; Home shelf uses reactive snapshot; App opens manager; export and confirmation controls; preserve stats by stable ID; existing shuffle filters obsolete seen words.
- [ ] Document examples, limits and P1 deferral. Run npm ci, npm test, npm run build. Verify UI/offline on real Android if available; otherwise explicitly record limitation.
- [ ] Review diff, open draft PR, no merge.

Review focus: untrusted IDs used in object dictionaries, failed/quota writes, huge remote response, stale/removed words and history, unavailable storage.
