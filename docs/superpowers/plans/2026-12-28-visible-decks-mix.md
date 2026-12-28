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
