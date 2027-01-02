# PISHANI.

**پیشانی** *(n.)*: Persian for "forehead".

This is an independent fork of [SAQLAINAP/Pishani](https://github.com/SAQLAINAP/pishani), the original MIT-licensed game. It preserves the upstream game and design while adding offline-first user decks and Polish gameplay options.

Pishani is a Heads Up–style party game with desi and global decks. Put the phone on your forehead and your friends shout clues. Nod down if you got it, look up to pass.

After initial loading and any desired deck downloads, gameplay works **offline** as a PWA, fits every screen from 320px phones to tablets, and uses a "Montgomery brutalist" UI.

**[▶ Play this fork (web/PWA)](https://j4kub5.github.io/pishani/)**

**Distribution:** This fork is distributed exclusively as a web app / installable PWA via GitHub Pages. It does not publish APK downloads or GitHub Releases. The original project's APK and releases are separate and do not include the fork's additions.

Upstream: [Original web game](https://saqlainap.github.io/pishani/) · [Original APK (not this fork)](https://github.com/SAQLAINAP/pishani/releases/latest/download/pishani.apk)

## What makes this fork different?

- **Deck Manager:** create custom word decks from text, import JSON from a local file or HTTPS URL, export and explicitly replace or delete decks; no account or backend required.
- **GitHub Deck Sync:** subscribe to public repositories, refresh validated commit-pinned snapshots, retain downloaded decks offline and preserve copies on disconnect.
- **Polish Deck Collection:** default subscription to [Pishani Decks](https://github.com/j4kub5/pishani-decks), with 18 Polish themed decks and estimated difficulty emoji on deck names and prompts.
- **Deck visibility:** custom decks first, original shelves hidden by default and optionally restored in Settings.
- **Dynamic MIX:** deduplicated words from visible playable decks, including custom and synchronized decks; no quiz mode for MIX.
- **Czółko:** up to ten unique words with individual timers and automatic timeout, independent control preferences and best scores; shared history. Classic remains available.
- **Progressive Tilt Haptics:** on supported devices, both tilt directions produce increasingly frequent and longer pulses from 25% of the calibrated gesture threshold, followed by the usual distinct confirmation signals. Optional, enabled by default, subject to the master Vibration setting.
- **UX and reliability:** responsive custom deck titles, preserved statistics on sync, corrected shuffle cycles and format switching, automated tests for deck management and tilt.

The original Tilt, Swipe and Quizmaster modes and the Montgomery brutalist design are inherited from upstream; screenshots below illustrate that shared design.

<p>
  <img src="docs/screenshots/01-home.webp" width="260" alt="Home: deck grid">
  <img src="docs/screenshots/03-setup.webp" width="260" alt="Round setup sheet">
  <img src="docs/screenshots/11-results.webp" width="260" alt="Results">
</p>

<p>
  <img src="docs/screenshots/06-play.webp" width="400" alt="A round in landscape">
  <img src="docs/screenshots/07-correct.webp" width="400" alt="Correct flash">
</p>

## Custom word decks

Create, import, export and manage your own word decks in the PWA. New installs subscribe to the Polish [Pishani Decks](https://github.com/j4kub5/pishani-decks) collection and hide the original shelves by default. Choose Classic (a round timer) or Czółko (up to 10 cards, a fresh timer for each). See [the custom deck guide](docs/custom-decks.md).

## How to play

1. Pick a deck and control mode. In Classic, choose a round length (30, 60, 90 or 120 seconds); in Czółko, choose a per-card timer (10, 15, 20, 30, 45 or 60 seconds).
2. One player puts the phone on their forehead with the screen facing out.
3. Everyone else describes, acts or hums the word. Just don't say it.
4. Get as many as you can before the buzzer.

| Mode | Correct | Pass |
|---|---|---|
| **Tilt** (Classic / Czółko) | Nod down: screen toward the floor | Look up: screen toward the ceiling |
| **Swipe** | Swipe down | Swipe up |

### Quiz mode: the autonomous quizmaster

Put the phone in the middle of the group.

1. A question appears, and a concrete column on the side drains to zero with a tick each second.
2. The last three seconds turn red and louder.
3. The buzzer goes, the answer is revealed, and the next question starts on its own a few seconds later.
4. Everyone locks their answer before the buzzer. The app doesn't keep score; the group does.

- **Two answer styles:** **A B C D** (four options, and the right one lights up green) or **Reveal** (the question alone, with the answer shown at zero).
- **Options:** 5 / 10 / 15 / 20 seconds per question (5 seconds is **Blitz**, shown with a flame), and 10 / 15 / 20 / 25 questions per quiz.
- **Solo (KBC-style):** one player taps an answer, and it locks in orange for a beat. Then it turns green, or red with the right answer lit. The app keeps score, and the results screen shows each question with your pick. Solo always uses four options.
- **Controls:** Pause, or Android back, freezes the clock. **Show** and **Next** skip ahead when everyone has already locked in.
- **Afterwards:** an answer sheet lists every question with its answer.
- **Categories:** every deck except Actions has a quiz (you can't quiz a mime), with roughly 500 questions each, apart from Taglines & Logos (about 400). A **Quizmaster only** section adds:
  - **General Knowledge**
  - **Taglines & Logos:** slogans, film dialogues, catchphrases, and simplified logo sketches drawn in-app. No trademarked artwork is bundled.
  - Five **BETA** categories: Tech & Software, Medic & Health, Finance & Econ, History & Geopolitics, and **MCU** (about 150 questions on the Marvel films and Disney+ series).

In tilt mode the countdown starts by itself once the phone is held upright on a forehead, or you can tap to start. If the device has no motion sensor (a desktop, say), the round falls back to swipe plus on-screen buttons. On a keyboard, ↓ or Space means correct and ↑ means pass.

## Troubleshooting on Android / Chrome

### Tilt does not work (motion sensors)

Chrome can block access to the accelerometer and other motion sensors. This may happen again after moving to a new phone, reinstalling or changing browser settings, even if the PWA is installed and the phone has working sensors. A missing-motion-sensor message or swipe/manual fallback in Tilt mode can therefore be a permission issue, not missing hardware.

1. Open **Chrome** itself (not just the installed PWA).
2. Open **⋮ → Settings → Site settings → Motion sensors** and enable access to motion sensors (**Allowed** / **Allow sites to use motion sensors**). On a Polish phone: **Ustawienia → Ustawienia witryn → Czujniki ruchu → Zezwalaj** (labels may vary).
3. Check the site-specific permission as well: open [Pishani](https://j4kub5.github.io/pishani/) in Chrome, tap the site controls icon next to the address, then **Permissions → Motion sensors → Allow**, if present. Alternatively, open **Site settings → All sites**, select `j4kub5.github.io`, and remove any motion-sensor block for that origin. Prefer a site-specific allow where offered.
4. Close and reopen the PWA, then start a new round in **Tilt** mode. Hold the phone upright, then nod down or look up. Use **Swipe** if the browser still cannot provide sensor readings.

This setting controls motion detection, not vibration. It was required on the maintainer's Pixel, including after migration to a Pixel 11 Pro. No app reinstallation or clearing site data is necessary just to change this permission (clearing site data can remove local decks and scores). See [Chrome Help: site permissions](https://support.google.com/chrome/answer/114662?co=GENIE.Platform%3DAndroid&hl=en).

### Vibration does not work

**First, turn off Android Silent Mode.** Switch the phone to Ring (sound on) using the volume panel, then try again. On the maintainer's Pixel 11 Pro, Chrome produced no vibration at any tested duration in Silent Mode; after switching it off, both progressive Tilt haptics and confirmation vibrations worked in the installed PWA. No app fix, reinstall, ADB, or Chrome flags were needed. Ring mode is the confirmed workaround; vibration-only mode has not been separately verified.

PWA vibration depends on the browser, device and system settings. In Pishani **Settings**, use **Test vibration** (500 ms) and **Test pulses** (a sample of the progressive timing). These explicit tests work independently of the saved game vibration preferences. The result reports API availability, return value, page visibility and user activation where available; even a true return value does not prove that the motor actually vibrated.

For normal play, enable **Vibration** and, optionally, **Progressive Tilt Haptics**. If turning off Silent Mode does not help, check Do Not Disturb, battery saver, and Android's touch feedback and media vibration sliders. An independent [Google Vibration API demo](https://googlechrome.github.io/samples/vibration/index.html) or [duration test](https://sbedell.github.io/vibrate) can help distinguish a device/browser issue from a Pishani issue. There is no separate standard Chrome Vibration API site permission. On browsers without working vibration (including iOS Safari), gameplay remains available with sound and visual feedback. See [MDN: Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate).


## Decks

| | |
|---|---|
| Movies · Indian (Hindi, Kannada, Tamil, Telugu, Malayalam) | Movies · International |
| Actors · Indian | Actors · International |
| Singers · Indian | Web Series & TV · Desi + Global |
| Food · Indian | Food · International |
| Brands · Indian | Brands · International |
| Cities · World | Countries · World |
| Landmarks · Famous Places | Sports Stars · Cricket + Global |
| Bangalore (Restaurants, Areas, Landmarks, Misc) | |
| Animals · Wild + Home | Superheroes · Marvel, DC, Desi |
| Actions · Act It Out | |

Most decks have around 500 cards, most popular first. Movies · Indian and Bangalore are collections: tap one and choose a section, or play **All** of them shuffled together. Countries is the exception: it has every UN member state plus Vatican City.

**MIX** shuffles the distinct words of all visible word decks, including custom and synchronized decks. Word games use a shuffle bag that prioritizes unseen words across rounds and starts a new cycle when exhausted.

## Design: Montgomery brutalism

The style mixes three things: raw civic-concrete architecture, the Swiss International Typographic Style, and a little anti-design.

- **Concrete.** Paper and concrete greys with an SVG grain for aggregate texture, and faint horizontal lines that imitate board-formed concrete. It's all generated in CSS, so there are no image assets.
- **Slabs.** Heavy blocks with 3px ink rules, **zero border radius**, and hard offset shadows with no blur. When you press a slab it drops into its own shadow.
- **Swiss.** An exposed 12-column hairline grid, flush-left grotesk type (Archivo, with a variable width axis), monospace metadata (IBM Plex Mono), and index numbers like `02/17`. **Swiss red** is the only accent colour.
- **Anti-design.** The MIX slab is knocked 0.6° off the grid, a hollow deck name falls off the ready screen, and a stamped "NEW BEST" appears on the results screen.
- **Deck art.** Every slab has a geometric pictogram drawn like a civic-building poster: an art-deco cinema, a thali from above, a skyline under a red sun. The pictograms are inline SVG in the slab's own colours, and cut-outs let the concrete show through.
- **Dark mode.** "Night concrete" uses dark slabs, pale rules and a grey cantilever shadow. Choose Auto, Light or Dark in settings, or use the toggle on the home screen. During a round the word always shows light on black.
- **Feedback.** The whole screen floods signal green for correct, safety orange for pass and red at the end of the round. Each one comes with a synthesised beep and, on devices and browsers with working Vibration API support, an optional vibration.

<p>
  <img src="docs/screenshots/04-ready.webp" width="400" alt="Ready screen">
  <img src="docs/screenshots/10-timeup.webp" width="400" alt="Time up">
</p>
<p>
  <img src="docs/screenshots/14-home-tablet.webp" width="360" alt="Tablet">
  <img src="docs/screenshots/13-home-320.webp" width="200" alt="320px phone">
  <img src="docs/screenshots/12-settings.webp" width="200" alt="Settings">
</p>
<p>
  <img src="docs/screenshots/21-home-quizmaster.webp" width="220" alt="Quizmaster-only categories">
  <img src="docs/screenshots/19-quiz-ask.webp" width="220" alt="Quiz: a live question with the draining timer">
  <img src="docs/screenshots/20-quiz-reveal-dark.webp" width="460" alt="Quiz: answer revealed">
</p>
<p>
  <img src="docs/screenshots/15-home-dark.webp" width="260" alt="Dark mode home">
  <img src="docs/screenshots/17-play-dark.webp" width="420" alt="Dark mode round">
</p>

## How it works

| Part | Choice |
|---|---|
| App | React 19 + TypeScript + Vite. No router, because the app is a small state machine (`src/App.tsx`) |
| Offline | `vite-plugin-pwa` precaches the build, including fonts. Imported/synchronized decks are stored locally; initial downloads and refreshes need connectivity. |
| Android | Inherited Capacitor 8 source and orientation support are retained; this fork does not distribute an APK. |
| Tilt | Fused `GravitySensor` or `devicemotion` fallback → pitch angle → EMA smoothing → calibrated hysteresis state machine (`src/game/tilt.ts`) |
| Storage (v0) | Settings and game statistics in `pishani:v0`; custom decks and repository snapshots in separate versioned localStorage records |
| Sound | Web Audio oscillators, with no audio files |
| Haptics | Optional `navigator.vibrate()` pulses on supported devices; no amplitude control |
| CI | GitHub Actions tests and deploys the PWA to Pages; inherited Android build tooling is not a public distribution channel for this fork. |

Why read gravity rather than device orientation angles? A phone standing upright on a forehead sits right where Euler angles hit gimbal lock. See [DECISIONS.md](DECISIONS.md) for the reasoning behind this and every other decision.

There is no backend, analytics, account or telemetry. Optional HTTPS imports and GitHub subscriptions make network requests, including the default Polish subscription on fresh installs; local decks and downloaded snapshots remain playable offline.

## Develop

```bash
npm ci
npm run dev           # http://localhost:5173
npm test              # tilt / swipe / shuffle / storage / deck-integrity tests
npm run build         # PWA in dist/
npm run icons         # regenerate PWA + Android icons and splash from public/favicon.svg
npm run android:apk   # optional inherited local build tooling (needs Android SDK); not distributed
```

Screenshots are regenerated with `npm install --no-save puppeteer-core`, then `npm run dev -- --port 5199`, then `npm run screenshots`.

### Distribution

This fork has no downloadable APK and no GitHub Releases. Use the [web app / PWA](https://j4kub5.github.io/pishani/) directly, or install it from a supported browser. The inherited Android project and local build tooling are retained for development only; they are not a supported distribution channel.

The [original project's APK and releases](https://github.com/SAQLAINAP/pishani/releases) belong to upstream and do not contain this fork's additions.

## Project layout

```
src/
  App.tsx              view state machine: home → round → results
  screens/             Home, SetupSheet, Round (ready/countdown/play/time-up), Results, Settings
  game/                pure logic + tests: tilt, swipe, shuffle bag, round reducer
  store/               localStorage-mirrored store (+ tests)
  data/decks/          one file per deck
  lib/                 sound, haptics, wake lock, platform (orientation, motion permission)
  ui/                  FitText (largest font that fits without breaking a word), icons
  styles/app.css       the whole design system
android/               Capacitor project (committed; build outputs ignored)
scripts/               icon + screenshot generators
```

## License

MIT

## Fork versioning

Each functional pull request is one update, with at most one application-version increment. Further commits and fixes within that PR, and documentation/test-only changes, do not increment the version. The version is recorded in `package.json` and the root entries of `package-lock.json`. This fork does not create release tags, GitHub Releases or APK distributions; it is published as a PWA on GitHub Pages.
