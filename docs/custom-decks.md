# Custom decks

Open **My decks → Add / manage decks** in the Pishani PWA. Choose File (a JSON file), URL (a direct HTTPS JSON link), or Text (title and one word or phrase per line). Add the deck, return to Decks and select it like any other word deck. Tilt/swipe modes are supported; quiz is not. MIX includes the words of all visible word decks, including local and synced decks, deduplicated by exact word. MIX is a word-only game and disappears when there are no visible words.

Example (UTF-8):

```json
{
  "id": "pl-history",
  "title": "Historia Polski",
  "tag": "Historia",
  "blurb": "Postacie, wydarzenia i miejsca",
  "words": ["Mieszko I", "Bitwa pod Grunwaldem", "Konstytucja 3 maja"]
}
```

All five fields must be present. Tag and description may be empty. IDs are case-sensitive, 1–80 ASCII letters, digits, underscores or hyphens (first character must be alphanumeric); built-in, quiz and reserved IDs are rejected. Titles ≤100, tags ≤60, descriptions ≤300, words ≤200 characters each. Blank words are dropped; duplicate trimmed words are collapsed, preserving case and order. Up to 10,000 input words, 1 MB UTF-8 per deck/import, 100 decks and 2 MB total serialized local data. Browser quota can be smaller; a failed save does not replace existing data.

For a GitHub-hosted JSON file, open it on GitHub and copy the **Raw** URL (e.g. https://raw.githubusercontent.com/OWNER/REPO/main/deck.json). Public HTTPS only, no credentials; server must permit CORS. Redirects are not followed. Imports are manual and time out after 15 seconds.

Decks are saved in this browser's LocalStorage under a separate versioned key. They work offline once imported, provided the PWA itself has been cached. Export JSON before clearing browser/site data; exports do not include scores or settings. Reimport the same ID to update after confirmation. Delete requires confirmation. Best scores and history retain their stable IDs; replacing or deleting a deck clears only its seen-word list. Reset Stats does not remove decks. Corrupted storage is protected from overwrite; if necessary, back up the raw storage value before clearing that key using browser developer tools.

Editing decks requires an up-to-date HTTPS browser supporting Web Locks. All writes use one origin-scoped lock; if another tab changed the collection, reload before editing. Running games retain their original snapshot. When a future upstream deck reserves an existing custom ID, the custom copy appears under **Decks needing recovery**: export it, edit its ID in JSON, reimport, then delete the old local copy if desired. Other decks remain playable. If the existing game statistics store cannot persist a seen-word reset, the manager warns; the deck save itself is unaffected. The manager skips the reset if its persisted stats snapshot is stale. This guard is not an atomic compare-and-swap against ordinary upstream game writers, which do not take the deck lock; general cross-tab stats synchronization remains outside this feature.

Not included in this release: in-place editing ([follow-up #3](https://github.com/j4kub5/pishani/issues/3)), quiz authoring, private repositories, cross-device account/statistics sync or APK distribution.

## Subscribe to a GitHub repository

In **My decks → Add / manage decks → Deck repositories**, enter a public GitHub `owner/repo` (or its HTTPS repository URL), branch (default `main`), and directory (default `decks`). For example, put the JSON files described above in:

```text
decks/
  history.json
  geography.json
  cinema/
    polish-films.json
```

The **Pishani Decks** checkbox subscribes to the default Polish collection (`j4kub5/pishani-decks`, branch `main`, directory `decks`) without typing a source. It reflects existing subscriptions, starts enabled on a new repository cache, automatically syncing when online, and disconnects with confirmation while retaining downloaded decks. The separate Auto-sync control still determines automatic refreshes for connected sources. Settings → Show built-in decks defaults to Off and hides or restores all original word and quiz-only shelves. Explicit existing visibility preferences and repository configurations (including disconnected sources) are preserved. Local and playable synced decks remain visible; MIX follows their visible word pool without changing its ID or best scores/history.

Nested regular .json files are discovered recursively. Keep non-deck JSON outside the selected folder. An empty directory field explicitly selects the root. No manifest, token, private repo, backend or write access is required. **Add & sync** saves the source and starts a check; **Sync now** and **Sync all** request manual refresh. Auto-sync runs on open, foreground return or online/return-to-Home events when due (at most once per source per hour since the last attempt), not while the app is closed or during play. Manual checks still respect rate limits, leases and offline status. GitHub's unauthenticated REST rate limit is normally 60 requests/hour per IP; rate-limit errors suspend further checks until the displayed retry time.

Keep the original JSON ID stable when editing or renaming a file. Synced decks are read-only mirrors with source-specific internal game IDs; local decks and other sources can have the same original ID independently. Playable repository decks, including retained missing or disconnected copies, contribute to MIX; quarantined entries do not. Removed files remain playable with a **Removed from repo** label; a successful later reappearance restores the same identity. Disconnect preserves downloaded copies marked **Disconnected**; these can be exported or individually deleted. Reconnect the same source to restore the subscription. Export produces the original portable JSON without sync metadata or statistics.

Up to 10 active sources, 100 cached repository decks including retained copies, and a separate 2 MB UTF-8 cache including metadata. Each source scan is limited to 100 candidate files and 2 MB aggregate JSON, 1 MB per file, 15 seconds per request and 90 seconds per attempt. A failed, invalid, truncated or inaccessible snapshot never replaces the last good cache. Correct invalid JSON or duplicate IDs and retry. A literal percent-encoded-looking sequence in a path is unsupported. Reload after a cross-tab change; corrupted cache offers raw recovery export rather than automatic overwrite. Back up portable decks before clearing site data. Older app builds ignore the new storage key and temporarily hide repo decks; restoring the newer app recovers them if browser data was not cleared.

Public development fixture: repository `j4kub5/pishani`, branch `feat/custom-decks`, directory `docs/examples/repository-sync` (while that branch exists).

## Developer smoke test

The retained `scripts/deck-review-smoke.mjs` drives a real Chromium browser using CDP and Node.js 22 (no additional npm dependencies). Use a fresh disposable Chromium profile: the smoke test writes local decks/settings to the preview origin and uses the network to fetch the public example before going offline. From a clean checkout, run `npm ci` and `npm run build`, then start these in separate shells:

```sh
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

```sh
# Use a newly created temporary directory; do not use your normal browser profile.
google-chrome --headless=new --remote-debugging-port=9222 --remote-debugging-address=127.0.0.1 --user-data-dir=/tmp/pishani-smoke-fresh about:blank
```

```sh
node scripts/deck-review-smoke.mjs
```

Stop the preview and Chromium after the test. Use an unused profile directory each run. The script uses `GITHUB_SHA` when provided, otherwise the immutable public example at commit 625644a. Physical Android motion sensors remain a separate manual check.

Run `node scripts/repo-sync-smoke.mjs` in a **different fresh disposable Chrome profile** against the same preview. It reads the public GitHub fixture using real API/Raw calls, then substitutes controlled response snapshots inside that browser only to test changes, removal and failure. Neither script writes to GitHub. Physical Android sensor/installation acceptance remains separate.

## Czółko format

Before starting a word round, choose **Classic** (one shared round timer) or **Czółko** (up to ten distinct cards with a separate timer for each). The last format, controls and individual time preferences are remembered. Czółko defaults to 30 seconds per card; 10, 15, 20, 30, 45 and 60 seconds are available. A short deck yields fewer cards, with no repeats within the round. Tilt, Swipe and existing keyboard controls work as before. If the card expires, Timeout counts as zero and the next card receives its full time after the feedback animation. Results distinguish Correct, Pass and Timeout. Best scores are separate by deck and format; recent history and seen-word priority are shared. Classic remains the default for legacy saves. Local, repository and visible MIX decks work offline once downloaded; Quiz is unchanged.

## Android troubleshooting

If Tilt does not work on a new phone or PWA installation, check **Chrome → Settings → Site settings → Motion sensors** and the site-specific permission for `j4kub5.github.io`. See [the README troubleshooting guide](../README.md#troubleshooting-on-android--chrome) for the full instructions, safe reopening of the PWA and vibration diagnostics. Do not clear site data to change a motion permission; that can remove locally stored decks and scores.

If vibration is absent, **turn off Android Silent Mode first** (select Ring in the volume panel). This restored both progressive and confirmation vibrations on the maintainer's Pixel 11 Pro in the installed Chrome PWA. See the [vibration troubleshooting guide](../README.md#vibration-does-not-work).
