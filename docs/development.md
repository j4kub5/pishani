# Development and verification — PR #2
Updated 2026-12-28. Draft branch feat/custom-decks; no merge or publication authorized in this review.
See [user guide](custom-decks.md) for current behavior and [PR #2](https://github.com/j4kub5/pishani/pull/2) for scope.

## Design decisions to preserve
- Offline-first public HTTPS JSON import (file, URL, text), stable IDs, independent local/repository stores, explicit replacement/deletion, portable export; no backend, dependencies or APK changes. Web Locks, stale-tab guard and quarantine prevent unsafe deck writes. Existing general multi-tab game statistics CAS is outside scope.
- Repository identity is SHA-256 of canonical source tuple; internal deck ID is source-scoped SHA-256 of source key and original ID. Immutable commit-pinned Raw fetch, recursive regular JSON discovery, strict UTF-8, file/byte limits, atomic reconcile, retained missing/disconnected copies, manual and safe foreground refresh, persisted rate-limit backoff (in-memory fallback cannot survive restart if writes fail). Existing persisted source configurations are never overwritten; new repository cache subscribes to j4kub5/pishani-decks. Explicit opt-out persists. See user guide for operational limits.
- Original shelves hidden by default; explicit old preferences migrated. MIX only visible playable word decks, exact deduplication, no Quiz in MIX, hidden when empty. Separate identity and stats; active round queue snapshot, shared deck shuffle bag.
- Classic remains default. Czółko: up to ten distinct cards, 10/15/20/30/45/60 seconds per card (30 default), automatic timeout, existing tilt/swipe, per-format settings/best scores, shared history and word history. Time starts after feedback; late input cannot answer the next card. Quiz otherwise unchanged.
- User guide, test fixtures (including deliberately long word/title), and both reusable browser smoke scripts remain in the tree. Version remains 0.8.0; in-place editing tracked in #3. No new dependencies.

## Evidence
| Milestone | CI / deployment | Result |
| --- | --- | --- |
| Deck Manager | [CI](https://github.com/j4kub5/pishani/actions/runs/52063201525) | 113/113 |
| Review corrections | [CI](https://github.com/j4kub5/pishani/actions/runs/52103389867) | 133/133, Chromium, build, audits |
| My decks first | [CI](https://github.com/j4kub5/pishani/actions/runs/52127377897) | 135/135 |
| Repository sync | [CI](https://github.com/j4kub5/pishani/actions/runs/52136016694) | 278/278, both Chromium scripts, build, audits |
| UX | [CI](https://github.com/j4kub5/pishani/actions/runs/52229011354) | 283/283, Chromium |
| Dynamic MIX | [CI](https://github.com/j4kub5/pishani/actions/runs/52236017840) | 287/287, Chromium offline |
| Defaults | [CI](https://github.com/j4kub5/pishani/actions/runs/52237105055) | 289/289, real first sync/disconnect |
| Published preview | [Pages #9](https://github.com/j4kub5/pishani/actions/runs/52237815724) | deployed e834fd7d35748be2275fb3f7fa603e3ad6c1db4a, 289/289 |
| Czółko | [CI](https://github.com/j4kub5/pishani/actions/runs/52243389116) | 296/296, build, Chromium offline |
| Review RED | [CI](https://github.com/j4kub5/pishani/actions/runs/52245491231) | 296 passed; one expected shuffle regression plus 10/10 viewport assertion reproduced |
| Review initial fix | [CI](https://github.com/j4kub5/pishani/actions/runs/52245870420) | 297/297 and build, all prior network/repository/MIX/Czółko scenarios passed; 10/10 layout still failed |
| Review diagnostics | [CI](https://github.com/j4kub5/pishani/actions/runs/52246103868) | 297/297 and build; first Polish repo sync timed out before layout test |
| Review final code | [CI](https://github.com/j4kub5/pishani/actions/runs/52246529258) | 297/297 (22 files), build/PWA (26 entries, 2388.18 KiB), focused Chromium 10/10 at 320px PASS; subsequent first Polish repo sync timed out; full browser job NOT green |

Review fixes: persist fresh Classic seen cycle after exhausting deck (shared with Czółko), scope fraction score and static stamp to narrow Czółko result layout; remove unused fetchDeck options; current README. Narrow-layout regression moved before real network scenario to keep verification independent. Full browser regression remains to be rerun; do not infer cause of network timeout. Repository tree inspected via connector: seven JSON files, 38,375 bytes, well below documented limits; this does not prove first sync will succeed. Latest real full repository scenarios passed at 33a9f19028f45d0a62935118ce3dcadc61418edb before final CSS-only fix and harness reorder. Final application code: 6cc599a343aeeb536e27efaab89d50fce54f79b7.
Audit: 19 dev-related vulnerable entries (2 critical, 4 high, 12 moderate, 1 low), 0 production-only audit entries; unchanged counts. Keep dev servers loopback; separate tooling upgrade. Existing Node action deprecation and Vite chunk warnings. Self-review only; no independent reviewer/local checkout available. No claim of full independent verification.

## Manual acceptance
User confirmed P0 T0–T5 on earlier builds; T6/T7 incomplete. Repository sync T01–T06 user reported 70/70 checks on X1; shortened T07–T10 not explicitly confirmed. On Pages #9 user explicitly confirmed five UX checks: spacing above MIX, original word/quiz shelves hidden, MIX only visible decks, disconnect/reconnect, preserved decks and statistics. Defaults verified by Chromium without resetting user data. These five checks were accepted, not a full physical acceptance of later Czółko changes.
Pending: publish latest preview only with explicit approval; physical Tilt/installed-PWA and Czółko check; unfinished earlier acceptance items; full network browser smoke rerun; independent review if available. Do not merge on the strength of partial verification.

## Archived development documents
The nine intermediate plans/specifications are removed from the working tree, not rewritten out of Git. Full original content (including all RED/GREEN links, scope rulings, and acceptance details) is preserved at [pre-cleanup commit ca68fb0](https://github.com/j4kub5/pishani/tree/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers):
- [plans/2026-12-27-custom-decks.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/plans/2026-12-27-custom-decks.md)
- [plans/2026-12-27-deck-repository-sync.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/plans/2026-12-27-deck-repository-sync.md)
- [plans/2026-12-28-czolko.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/plans/2026-12-28-czolko.md)
- [plans/2026-12-28-ux-polish-decks.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/plans/2026-12-28-ux-polish-decks.md)
- [plans/2026-12-28-visible-decks-mix.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/plans/2026-12-28-visible-decks-mix.md)
- [specs/2026-12-27-deck-repository-sync-design.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/specs/2026-12-27-deck-repository-sync-design.md)
- [specs/2026-12-28-czolko-design.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/specs/2026-12-28-czolko-design.md)
- [specs/2026-12-28-ux-polish-decks-design.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/specs/2026-12-28-ux-polish-decks-design.md)
- [specs/2026-12-28-visible-decks-mix-design.md](https://github.com/j4kub5/pishani/blob/ca68fb000d3a70160c5b408ca5d670e8cbe96217/docs/superpowers/specs/2026-12-28-visible-decks-mix-design.md)

Keep upstream screenshots/Android assets, test fixtures, regression tests and smoke scripts. The original screenshot generator is not part of the runtime and still assumes upstream defaults/setup and a macOS Chrome path; it was not exercised or removed. Its regeneration workflow needs review if used. No change to permanent Pages or Android workflows.

## Tilt control regression (2026-12-28)
User published preview at 18ec4b1326f2fa9685ed22e9f1872878d7721ad1 ([Pages run](https://github.com/j4kub5/pishani/actions/runs/52268287190)) and reported swipe controls despite selecting Tilt. Comparing pre-Czółko and current setup revealed that control selection occurs before format selection; switching formats then loads that format's previous control, discarding the explicit selection. Motion transport, platform capability and detector logic were unchanged. Round also intentionally retains manual fallback if no sensor samples arrive; this cannot be ruled out on the actual phone without physical testing.
- RED [CI](https://github.com/j4kub5/pishani/actions/runs/52269487171), bd54a2f227b1abb3562d49801366b5571946989d: 2 expected failures (Classic→Czółko and reverse selected Tilt but started Swipe), 301 passed. Four additional passing cases verified real tilt detector/DeviceMotion event handling in simulated phone for both formats with no manual buttons, independent preferences when no explicit control chosen, and missing-sensor fallback.
- Fix: SetupSheet remembers explicit control for the current questionnaire and applies it to a subsequently chosen format; independent persisted defaults remain when no explicit control was chosen. No change to sensor fallback, detector or other game logic.
- GREEN [CI](https://github.com/j4kub5/pishani/actions/runs/52269649447), 74287426033dd83f57fcbcbc9013821e7bc5bf41: 303/303 tests in 23 files, build/PWA 26 precache entries (2388.34 KiB), all six new tests pass. Physical Android verification pending. No full external network browser smoke rerun for this targeted fix; prior network timeout remains outstanding. Temporary no-deploy workflow removed in documentation-only cleanup. No merge or publication performed.


## Progressive Tilt Haptics / fork attribution (2027-01-02)
Maintainer approved scope extension and declined a preliminary physical vibration test. See [design](superpowers/specs/2027-01-02-progressive-tilt-haptics-design.md) and [implementation plan](superpowers/plans/2027-01-02-progressive-tilt-haptics.md). Prior full pre-renumbering CI (then labeled 0.9.0) [52292634106](https://github.com/j4kub5/pishani/actions/runs/52292634106) passed 303 tests, build and both browser scripts. RED [53277395879](https://github.com/j4kub5/pishani/actions/runs/53277395879): 303 existing tests passed and nine expected feature assertions failed. Added eligible normalized progress, bounded sample-driven pulses, master-gated saved toggle, lifecycle cancellation, and explicit README fork attribution. Pulse restart retains an 80 ms minimum gap to avoid threshold chatter. Physical motor/sensor interaction and pulse feel are not verified; no merge or deployment authorized.

First GREEN [53277588925](https://github.com/j4kub5/pishani/actions/runs/53277588925): 312/312, build and both browser scripts including real Polish collection sync. Self-review identified possible premature guidance after rearming within the detector's wider settling band. Additional RED [53277760774](https://github.com/j4kub5/pishani/actions/runs/53277760774): exactly this new assertion failed; 314 other tests passed, including independent master/progressive toggle and preserved Pass feedback. Correction: guidance alone waits until the calibrated 25% quiet zone is reached again; recognition/rearm rules unchanged.

Final correction CI [53277859793](https://github.com/j4kub5/pishani/actions/runs/53277859793): 315/315 tests, production build and both browser regression scripts passed at 4da09a9. Distribution decision (2027-01-02): the fork is PWA-only via GitHub Pages, with no distributed APK or GitHub Releases. Inherited Android source and workflows are retained unchanged; do not create a release or APK distribution as part of the v0.8.0 rollout.

Versioning decision (2027-01-02): PR #2 is one functional update from upstream 0.7.1 to fork 0.8.0, including progressive Tilt haptics. Earlier review builds labeled 0.9.0 are historical, not separate published releases. One functional PR may increment the application version at most once; subsequent commits/fixes in an open PR, docs and tests do not increment it. No release tags, GitHub Releases or APK distribution. GitHub Pages/PWA only. The maintainer deployed the pre-renumbering haptics build at 4da09a9 (Pages run 53278204566); settings are visible on the phone, but physical vibration during play is reported absent and requires diagnosis.
