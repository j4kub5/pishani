import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RoundSpec } from '../App'
import { deckById, MIX_ID, reservedDeckIds } from '../data'
import { answer, currentWord, score, startRound, type Answer, type RoundState, type RoundVerdict } from '../game/round'
import { buildQueue } from '../game/shuffle'
import { classifySwipe } from '../game/swipe'
import { createTiltDetector, tiltConfig } from '../game/tilt'
import { buzz, createProgressiveHaptics } from '../lib/haptics'
import { useBack } from '../lib/back'
import { streamPitch } from '../lib/motion'
import { isTouch, unlockOrientation } from '../lib/platform'
import { sfx } from '../lib/sound'
import { holdScreenOn, releaseScreen } from '../lib/wakelock'
import { store, CZOLKO_COUNT } from '../store/storage'
import { FitText } from '../ui/FitText'
import { CloseIcon } from '../ui/Icons'

type Phase = 'ready' | 'countdown' | 'play' | 'timeup'
type Sensor = 'waiting' | 'live' | 'missing'

// How long the green/orange flood holds before the next card. The detector
// also needs the head back upright, so this only has to cover the read.
const FLASH_MS = 420
const TIMEUP_MS = 1500
const UPRIGHT = 15 // within ±15° of vertical counts as "on the forehead"
const UPRIGHT_HOLD_MS = 900

export function Round({
  spec,
  onQuit,
  onDone,
}: {
  spec: RoundSpec
  onQuit: () => void
  onDone: (answers: Answer[], isBest: boolean) => void
}) {
  // Snapshot both deck and queue once, so a changing MIX never alters a running round.
  const [deck] = useState(() => deckById(spec.deckId)!)
  const custom = deck.id === MIX_ID || !reservedDeckIds.has(deck.id)
  const settings = store.get().settings
  const czolko = spec.format === 'czolko'

  const [bag] = useState(() => {
    const previous = store.get().seen[deck.id] ?? []
    const bag = buildQueue(deck.words, previous)
    // Keep seen words outside today's visible pool; reset only this pool's cycle.
    const pool = new Set(deck.words)
    return { queue: czolko ? [...new Set(bag.queue)].slice(0, CZOLKO_COUNT) : bag.queue, seenBase: deck.id === MIX_ID
      ? [...previous.filter(w => !pool.has(w)), ...bag.seen]
      : bag.seen }
  })
  const [round, setRound] = useState<RoundState>(() => startRound(bag.queue))
  const [phase, setPhase] = useState<Phase>('ready')
  const [count, setCount] = useState(3)
  const [left, setLeft] = useState(spec.seconds * 1000)
  const [flash, setFlash] = useState<RoundVerdict | null>(null)
  const [sensor, setSensor] = useState<Sensor>(spec.mode === 'tilt' ? 'waiting' : 'missing')
  const [quitArmed, setQuitArmed] = useState(false)

  // Event listeners outlive renders, so they read live state from a ref.
  const live = useRef({ phase, flash, round })
  useLayoutEffect(() => {
    live.current = { phase, flash, round }
  })
  const timers = useRef<number[]>([])
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }
  const detector = useRef(createTiltDetector(tiltConfig(settings.sensitivity)))
  const endAt = useRef(0)
  const haptics = useRef(createProgressiveHaptics())
  const hapticsBlockedUntil = useRef(0)

  const finish = useCallback(() => {
    if (live.current.phase === 'timeup') return
    haptics.current.stop(performance.now())
    live.current.phase = 'timeup'
    setPhase('timeup')
    if (settings.sound) sfx.end()
    if (settings.vibration) buzz(400)
    const answers = live.current.round.answers
    const isBest = store.recordRound(
      {
        deckId: deck.id,
        mode: spec.mode,
        ...(czolko ? {format: 'czolko' as const} : {}),
        seconds: spec.seconds,
        score: score(answers),
        shown: answers.length,
        at: Date.now(),
      },
      answers,
      bag.seenBase,
    )
    later(() => onDone(answers, isBest), TIMEUP_MS)
  }, [deck.id, spec, settings, onDone, bag.seenBase, czolko])

  const decide = useCallback(
    (input: RoundVerdict) => {
      const L = live.current
      if (L.phase !== 'play' || L.flash) return
      if (currentWord(L.round) === undefined) return
      // An input at/after the deadline is a timeout, even if the interval has
      // not fired yet. The live flash guard makes this one atomic decision.
      const expired = performance.now() >= endAt.current
      if (expired && !czolko) { finish(); return }
      const v = expired ? 'timeout' : input
      if (czolko && v === 'timeout') setLeft(0)
      haptics.current.stop(performance.now())
      const next = answer(L.round, v)
      // Write the ref now, not on the next render: a second event in the same
      // frame must see the flash and be ignored.
      live.current = { ...L, round: next, flash: v }
      setRound(next)
      setFlash(v)
      if (settings.sound) (v === 'correct' ? sfx.correct : v === 'timeout' ? sfx.buzzer : sfx.pass)()
      if (settings.vibration) buzz(v === 'correct' ? 45 : [20, 50, 20])
      later(() => {
        if (live.current.phase !== 'play') return
        if (czolko) {
          // Time spent showing feedback never consumes the next card's time.
          endAt.current = performance.now() + spec.seconds * 1000
          setLeft(spec.seconds * 1000)
        }
        live.current.flash = null
        setFlash(null)
        if (currentWord(live.current.round) === undefined) finish()
      }, FLASH_MS)
    },
    [settings, finish, czolko, spec.seconds],
  )

  const beginCountdown = useCallback(() => {
    if (live.current.phase !== 'ready') return
    live.current.phase = 'countdown'
    setPhase('countdown')
    ;[3, 2, 1].forEach((n, i) =>
      later(() => {
        setCount(n)
        if (settings.sound) sfx.count()
      }, i * 1000),
    )
    later(() => {
      detector.current.calibrate()
      endAt.current = performance.now() + spec.seconds * 1000
      live.current.phase = 'play'
      setPhase('play')
      if (settings.sound) sfx.go()
      hapticsBlockedUntil.current = performance.now() + 80
      if (settings.vibration) buzz(80)
    }, 3000)
  }, [settings, spec.seconds])

  // Screen on for the whole round; the lock drops when the tab hides, so re-take it.
  useEffect(() => {
    void holdScreenOn()
    const onVis = () => {
      if (document.visibilityState === 'visible') void holdScreenOn()
      else haptics.current.stop(performance.now())
    }
    document.addEventListener('visibilitychange', onVis)
    const pending = timers.current
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      haptics.current.stop(performance.now())
      pending.forEach(clearTimeout)
      releaseScreen()
      void unlockOrientation()
    }
  }, [])

  // Tilt: screen pitch from gravity (fused sensor, or accelerometer fallback) → detector → verdict. Also auto-starts the countdown
  // once the phone has been held upright (on a forehead) for a moment.
  useEffect(() => {
    if (spec.mode !== 'tilt') return
    let got = false
    let uprightSince: number | null = null
    const missing = window.setTimeout(() => !got && setSensor('missing'), 1800)

    const stop = streamPitch(
      (deg, now) => {
        if (!got) {
          got = true
          setSensor('live')
        }
        const v = detector.current.push(deg, now)
        const p = live.current.phase
        if (p === 'ready') {
          if (Math.abs(detector.current.level) < UPRIGHT) {
            uprightSince ??= now
            if (now - uprightSince >= UPRIGHT_HOLD_MS) beginCountdown()
          } else uprightSince = null
        } else if (p === 'play' && v) {
          haptics.current.stop(performance.now())
          decide(v)
        } else {
          const at = performance.now()
          const eligible = p === 'play' && !live.current.flash && settings.vibration && settings.progressiveTiltHaptics
            && !document.hidden && at >= hapticsBlockedUntil.current && at < endAt.current
          haptics.current.update(eligible ? detector.current.progress : 0, at)
        }
      },
      () => {},
    )
    return () => {
      clearTimeout(missing)
      haptics.current.stop(performance.now())
      stop()
    }
  }, [spec.mode, beginCountdown, decide, settings.vibration, settings.progressiveTiltHaptics])

  // Clock. Driven off an absolute end time so a janky frame can't stretch the round.
  useEffect(() => {
    if (phase !== 'play') return
    let lastSec = Math.ceil(spec.seconds)
    const id = window.setInterval(() => {
      if (live.current.phase !== 'play' || (czolko && live.current.flash)) return
      const rem = endAt.current - performance.now()
      setLeft(Math.max(0, rem))
      const sec = Math.ceil(rem / 1000)
      if (sec !== lastSec) {
        lastSec = sec
        if (sec <= 10 && sec > 0 && settings.sound) sfx.tick()
      }
      if (rem <= 0) {
        if (czolko) decide('timeout')
        else { clearInterval(id); finish() }
      }
    }, 100)
    return () => clearInterval(id)
  }, [phase, spec.seconds, settings.sound, finish, czolko, decide])

  // Keyboard, for desktop play and testing: ↓ / space = correct, ↑ = pass.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === ' ') decide('correct')
      else if (e.key === 'ArrowUp') decide('pass')
      else if (e.key === 'Enter') beginCountdown()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [decide, beginCountdown])

  // Swipe works in every mode — it's the fallback when there's no sensor.
  const drag = useRef<{ x: number; y: number; t: number; index: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    if (czolko && (live.current.phase !== 'play' || live.current.flash)) return
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), index: live.current.round.index }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || (czolko && d.index !== live.current.round.index)) return
    const v = classifySwipe(e.clientX - d.x, e.clientY - d.y, performance.now() - d.t)
    if (v) decide(v)
  }

  function quit() {
    if (quitArmed) {
      onQuit()
      return
    }
    setQuitArmed(true)
    later(() => setQuitArmed(false), 2200)
  }

  // Back mid-round behaves like the Quit button: first press arms, second quits,
  // so a stray swipe from the screen edge never throws a round away.
  useBack(quit)

  const quitButton = (
    <button
      className={`slab back ${quitArmed ? 'tone-red' : 'tone-paper'} mono`}
      onClick={(e) => {
        // The ready stage starts the countdown on any tap — not this one.
        e.stopPropagation()
        quit()
      }}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="Quit round"
    >
      <CloseIcon />
      {quitArmed ? 'Again to quit' : 'Quit'}
    </button>
  )

  if (phase === 'ready') {
    const tilt = spec.mode === 'tilt' && sensor !== 'missing'
    return (
      <div className={`stage tone-concrete${custom ? " custom-deck-stage" : ""}`} onClick={beginCountdown}>
        <div className="stage-bar mono">
          {quitButton}
          <span>
            {deck.title} · {deck.tag}
          </span>
        </div>
        <div className="stage-body">
          <h1 className="ready-title">{tilt ? 'On your pishani.' : isTouch ? 'Hold it up.' : 'Face the screen away.'}</h1>
          <p className="ready-hint mono">
            {tilt ? (
              <>
                Screen facing your friends. Hold still to begin — or tap anywhere.
                <br />
                Nod down = correct · Look up = pass
              </>
            ) : (
              <>
                {spec.mode === 'tilt' && sensor === 'missing' && (
                  <>
                    No motion sensor found — swipe instead.
                    <br />
                  </>
                )}
                {isTouch ? 'Swipe down = correct · Swipe up = pass' : '↓ or Space = correct · ↑ = pass · or the buttons'}
                <br />
                {isTouch ? 'Tap anywhere to start' : 'Click or press Enter to start'}
              </>
            )}
          </p>
        </div>
        <span className="ghost" aria-hidden="true">
          {deck.title}
        </span>
        <span className="vertical mono">{czolko ? `Czółko · ${bag.queue.length} cards · ${spec.seconds}s each` : `${spec.seconds} sec round`}</span>
      </div>
    )
  }

  if (phase === 'countdown') {
    return (
      <div className="stage tone-ink">
        <div className="stage-bar mono">
          {quitButton}
          <span>Get ready</span>
        </div>
        <div className="stage-body">
          <div className="countdown" key={count}>
            {count}
          </div>
        </div>
      </div>
    )
  }

  const word = currentWord(round)
  const secs = Math.ceil(left / 1000)
  const showManual = spec.mode === 'swipe' || sensor === 'missing'
  const lastAnswer = round.answers[round.answers.length - 1]

  return (
    <div
      className={`stage play tone-paper${custom ? " custom-deck-stage" : ""}`}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (drag.current = null)}
      style={{ touchAction: 'none' }}
    >
      <div className="stage-bar mono">
        {quitButton}
        <span className={`timer ${secs <= 10 ? 'hot' : ''}`} aria-live="off">
          {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
        </span>
        <span className="tally">
          ✓ <b>{score(round.answers)}</b>
        </span>
      </div>

      <div className="slab word-slab">
        {czolko && <div className="czolko-progress" aria-hidden="true"><span style={{width: `${Math.max(0, Math.min(100, left / (spec.seconds * 1000) * 100))}%`}} /></div>}
        <span className="word-index mono">
          {String(Math.min(round.index + 1, bag.queue.length)).padStart(2, '0')}{czolko && `/${String(bag.queue.length).padStart(2, '0')} · CZÓŁKO`} · {deck.title}
        </span>
        {showManual && (
          <div className="swipe-hints mono" aria-hidden="true">
            <span>↑ pass</span>
            <span>↓ correct</span>
          </div>
        )}
        {word && <FitText text={word} wrapLongWords={custom} />}
      </div>

      {showManual && (
        <div className="manual">
          <button
            className="slab"
            style={{ background: 'var(--orange)', color: 'var(--ink)' }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => decide('pass')}
          >
            Pass
          </button>
          <button
            className="slab"
            style={{ background: 'var(--green)', color: '#fff' }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => decide('correct')}
          >
            Correct
          </button>
        </div>
      )}

      {flash && lastAnswer && (
        <div className={`flood ${flash}`} role="status">
          <span className="mono">{lastAnswer.word}</span>
          <span className="flood-word">{flash === 'correct' ? 'Got it' : flash === 'timeout' ? 'Timeout' : 'Pass'}</span>
        </div>
      )}
      {phase === 'timeup' && (
        <div className="flood timeup" role="status">
          <span className="mono">
            {score(round.answers)} correct · {round.answers.length} shown
          </span>
          <span className="flood-word">{czolko ? 'Round over.' : 'Time.'}</span>
        </div>
      )}
    </div>
  )
}
