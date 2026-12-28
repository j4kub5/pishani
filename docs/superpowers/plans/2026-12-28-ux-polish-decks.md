# UX Polish Decks Implementation Plan

> For agentic workers: use superpowers:executing-plans.

**Goal:** Implement UX-01–03 without data loss.
**Architecture:** CSS margin, one defaulted settings flag, derived checkbox using existing repository actions.
**Tech Stack:** React, TypeScript, CSS, Vitest, Chromium.
**Spec:** docs/superpowers/specs/2026-12-28-ux-polish-decks-design.md

## Tasks
- [ ] RED: storage.test.ts: old/malformed defaults, persisted false, retained history; DeckManager.test.tsx: Settings toggle hides/restores shelf only; RepositoryManager.test.tsx: one-click opt-in, manual recognition, cancellation/reconnect, guard/overlap. Run non-deploy CI and inspect failures.
- [ ] GREEN: app.css clamp(16px,4vw,24px); storage.ts showBuiltInQuizzes true unless explicitly false; Settings.tsx OnOff; Home.tsx conditional shelf/footer; RepositoryManager.tsx exact source match and shared add/disconnect guarded paths.
- [ ] Verify full npm test/build and Chromium spacing and repository regression. Document new behavior.
- [ ] Remove temporary workflow; record results; verify PR draft/unmerged, no deployment.
