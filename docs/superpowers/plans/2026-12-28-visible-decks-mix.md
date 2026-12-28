# Visible decks and dynamic MIX implementation
> For agentic workers: use superpowers:executing-plans.
**Goal:** Hide original decks with one switch and play only visible words in MIX.
**Spec:** docs/superpowers/specs/2026-12-28-visible-decks-mix-design.md
**Architecture:** Derive MIX from shared source stores and preference; keep stable ID and base data; preserve per-round snapshot.
- [x] RED: storage migration; Home hide/restore and empty MIX; integration pool changes, retained/colliding entries, no quiz; round snapshot and renewed shuffle cycle. Run no-deploy CI.
- [x] GREEN: migrate preference in storage, Settings/Home, dynamic deckById, disable MIX quiz, snapshot Round and use long-word fit, save MIX seen-cycle base without erasing hidden words. Update docs.
- [x] Full suite, production build and real Chromium smoke with MIX play and settings reload. Clean temporary workflow; verify PR remains draft/unmerged.

## Verification (2026-12-28)
- RED: 1217e600ad55991a1addcc17d33bd0cdd32c7b56, [CI](https://github.com/j4kub5/pishani/actions/runs/52235438892): six expected failures, 280 passed.
- Initial GREEN: 3af6f954431977c5e0da2f0f3a96b37f0e27e995, [CI](https://github.com/j4kub5/pishani/actions/runs/52235614134): 286/286, build and existing Chromium checks.
- Final GREEN: a9ea2623568f349583e114ac3afcb66d9084a304, [CI](https://github.com/j4kub5/pishani/actions/runs/52236017840): 287/287 (22 files), build/PWA 26 entries (2384.24 KiB), all Chromium regression checks including actual offline MIX with local and synced words, stable score and persisted hidden shelves. Added round snapshot/seen-cycle test. Intermediate browser harness quoting/navigation errors corrected; no production change after initial GREEN.
- Existing build/Node deprecation warnings remain. Self-review only, no independent reviewer. Physical/manual acceptance pending publication authorization.
- Temporary no-deploy workflow removed. No merge, deployment or dependency changes.

## Defaults follow-up (2026-12-28)
User requested default Polish repository enabled and original shelves Off. On inspection both defaults were previously opposite. New installations and missing visibility settings now default to hidden original shelves; explicit prior booleans remain authoritative. A never-initialized repository cache is seeded once under the existing Web Lock before normal foreground sync starts. Existing persisted cache configurations (including an empty envelope after disconnect), corrupt caches and stale snapshots are not overwritten. No new storage keys or dependencies.
- Implementation: 6c96806591090b9f8a30ffb985a5874b5a6ba207; [CI](https://github.com/j4kub5/pishani/actions/runs/52237105055): 289/289 tests (22 files), production PWA build and all Chromium regressions passed, including real initial Polish repo sync, hidden originals, disconnect persistence and retained decks after reload. Build precache 26 entries (2384.71 KiB).
- Temporary no-deploy workflow removed in this documentation/cleanup commit. No merge, publication or changes to main. Manual acceptance and independent review remain outstanding.

## Final UX acceptance (2026-12-28)
- Published preview: [GitHub Pages run #9](https://github.com/j4kub5/pishani/actions/runs/52237815724), commit e834fd7d35748be2275fb3f7fa603e3ad6c1db4a, build and deployment successful, 289/289 tests (22 files).
- User explicitly confirmed the shortened manual acceptance **5/5** (all checks selected):
  - [x] UX-01: MIX spacing is appropriate.
  - [x] UX-02 v2: Show built-in decks hides all original word decks and quizzes.
  - [x] Dynamic MIX: words are drawn exclusively from visible decks.
  - [x] UX-03: Pishani Decks can be disconnected and reconnected.
  - [x] Existing decks and statistics are preserved.
- Fresh-install defaults (built-ins Off, Pishani Decks On, persistent opt-out) already passed automated Chromium checks; no manual data reset required.
- Scope: user-reported acceptance of the five checks above, not a new full-suite physical-device acceptance. Exact device/browser not independently verified. Remaining physical Android/installed PWA checks, earlier unconfirmed acceptance items and independent review are not marked complete by this entry.
- UX acceptance complete. This is a documentation-only follow-up on feat/custom-decks; no additional publication, merge, or changes to main authorized.
