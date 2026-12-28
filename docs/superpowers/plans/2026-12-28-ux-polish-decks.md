# UX Polish Decks Implementation Plan

> For agentic workers: use superpowers:executing-plans.

**Goal:** Implement UX-01–03 without data loss.
**Architecture:** CSS margin, one defaulted settings flag, derived checkbox using existing repository actions.
**Tech Stack:** React, TypeScript, CSS, Vitest, Chromium.
**Spec:** docs/superpowers/specs/2026-12-28-ux-polish-decks-design.md

## Tasks
- [x] RED: storage.test.ts: old/malformed defaults, persisted false, retained history; DeckManager.test.tsx: Settings toggle hides/restores shelf only; RepositoryManager.test.tsx: one-click opt-in, manual recognition, cancellation/reconnect, guard/overlap. Run non-deploy CI and inspect failures.
- [x] GREEN: app.css clamp(16px,4vw,24px); storage.ts showBuiltInQuizzes true unless explicitly false; Settings.tsx OnOff; Home.tsx conditional shelf/footer; RepositoryManager.tsx exact source match and shared add/disconnect guarded paths.
- [x] Verify full npm test/build and Chromium spacing and repository regression. Document new behavior.
- [x] Remove temporary workflow; record results; verify PR draft/unmerged, no deployment.

## Verification (2026-12-28)
- RED: 6d4e8e590cc4b4cf2aebe87681dbbef3b5ca0d83, [CI](https://github.com/j4kub5/pishani/actions/runs/52228818493): five expected failures, 278 existing tests passed.
- GREEN: 6c00f318d2f563e974802cf7d479fd93fd5e3fa2, [CI](https://github.com/j4kub5/pishani/actions/runs/52229011354): 283/283 tests (22 files), build and real Chromium smoke passed. MIX spacing verified at 320 and 1100 px, existing repository and offline regression passed.
- Existing warnings: Node deprecations and Vite chunk-size warning; no new dependency changes.
- Temporary non-deploy workflow removed in the documentation/cleanup commit; no merge or deployment. Physical acceptance after separately authorized Pages preview update remains pending.
- Review performed by implementing assistant; not independently reviewed.

## Closure (2026-12-28)
UX-02 was superseded by Show built-in decks and dynamic MIX; fresh-install defaults changed to built-ins Off and Pishani Decks On. The user confirmed all five final UX checks after Pages run #9 at e834fd7d35748be2275fb3f7fa603e3ad6c1db4a. See [final acceptance](2026-12-28-visible-decks-mix.md#final-ux-acceptance-2026-12-28) for precise scope and evidence. UX-01 and UX-03 are accepted; UX-02 v2 is accepted instead of the original quiz-only behavior. No additional deployment or merge.
