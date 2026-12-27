# Custom decks

Open **My decks → Add / manage decks** in the Pishani PWA. Choose File (a JSON file), URL (a direct HTTPS JSON link), or Text (title and one word or phrase per line). Add the deck, return to Decks and select it like any other word deck. Tilt/swipe modes are supported; quiz is not. The original MIX remains unchanged.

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

Not included in this release: in-place editing and custom words in MIX ([follow-up #3](https://github.com/j4kub5/pishani/issues/3)), quiz authoring, cloud sync or APK distribution.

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
