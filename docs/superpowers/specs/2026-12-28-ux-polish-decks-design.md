# UX-01–UX-03: Home spacing, quiz visibility, default repository

Approved by user on 2026-12-28. Feature branch only; no merge or deployment.

- UX-01: responsive 16–24px top margin on MIX row; no other spacing changes.
- UX-02: Settings → Show built-in quizzes (On/Off), default On, persisted in existing v0 settings, backward-compatible. Hide only Quizmaster only shelf and its footer hint; retain quiz mode on other decks, history and scores.
- UX-03: Pishani Decks checkbox above manual repository form. Exact source tuple j4kub5/pishani-decks/main/decks. Initially unchecked unless connected already. Check → subscribe and sync via existing pipeline; uncheck → confirm disconnect, retain decks. Recheck → reconnect same identities. Recognize existing manual source without duplicate. Auto-sync remains separately configurable. Respect offline, backoff, locks, stale state, overlapping sources and quota. No fetch merely on opening manager.
- Reuse existing settings/cache/actions rather than a parallel subscription state, auto-enrollment or form preset.
- No new dependencies, keys, APK or rebranding.
