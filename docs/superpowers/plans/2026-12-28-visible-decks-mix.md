# Visible decks and dynamic MIX implementation
> For agentic workers: use superpowers:executing-plans.
**Goal:** Hide original decks with one switch and play only visible words in MIX.
**Spec:** docs/superpowers/specs/2026-12-28-visible-decks-mix-design.md
**Architecture:** Derive MIX from shared source stores and preference; keep stable ID and base data; preserve per-round snapshot.
- [ ] RED: storage migration; Home hide/restore and empty MIX; integration pool changes, retained/colliding entries, no quiz; round snapshot and renewed shuffle cycle. Run no-deploy CI.
- [ ] GREEN: migrate preference in storage, Settings/Home, dynamic deckById, disable MIX quiz, snapshot Round and use long-word fit, save MIX seen-cycle base without erasing hidden words. Update docs.
- [ ] Full suite, production build and real Chromium smoke with MIX play and settings reload. Clean temporary workflow; verify PR remains draft/unmerged.
