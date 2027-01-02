import { useState } from 'react'
import { deckById } from '../data'
import type { Sensitivity } from '../game/tilt'
import { useBack } from '../lib/back'
import { testVibration } from '../lib/haptics'
import { canTilt } from '../lib/platform'
import { store, type Theme } from '../store/storage'
import { useSave } from '../store/useStore'

const SENS: { v: Sensitivity; label: string }[] = [
  { v: 'low', label: 'Low' },
  { v: 'med', label: 'Med' },
  { v: 'high', label: 'High' },
]

const THEMES: { v: Theme; label: string }[] = [
  { v: 'system', label: 'Auto' },
  { v: 'light', label: 'Light' },
  { v: 'dark', label: 'Dark' },
]

function OnOff({ value, onChange, label, disabled = false }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      <button disabled={disabled} aria-pressed={value} onClick={() => onChange(true)}>
        On
      </button>
      <button disabled={disabled} aria-pressed={!value} onClick={() => onChange(false)}>
        Off
      </button>
    </div>
  )
}

export function Settings({ onBack }: { onBack: () => void }) {
  const { settings, history } = useSave()
  const [confirmReset, setConfirmReset] = useState(false)
  const [vibrationResult, setVibrationResult] = useState('')
  useBack(onBack)

  return (
    <div className="screen">
      <main className="settings">
        <button className="slab back tone-paper mono" onClick={onBack}>
          ← Decks
        </button>
        <h1>Settings</h1>

        <div className="row">
          <span className="label">
            Theme<small>Auto follows your phone</small>
          </span>
          <div className="seg" role="group" aria-label="Theme">
            {THEMES.map((t) => (
              <button
                key={t.v}
                aria-pressed={settings.theme === t.v}
                onClick={() => store.updateSettings({ theme: t.v })}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <span className="label">
            Sound<small>Beeps, ticks, the buzzer</small>
          </span>
          <OnOff label="Sound" value={settings.sound} onChange={(sound) => store.updateSettings({ sound })} />
        </div>
        <div className="row">
          <span className="label">
            Vibration<small>On supported devices and browsers</small>
          </span>
          <OnOff
            label="Vibration"
            value={settings.vibration}
            onChange={(vibration) => store.updateSettings({ vibration })}
          />
        </div>
        {canTilt && (
        <div className="row">
          <span className="label">
            Progressive Tilt Haptics<small>Feel the tilt before it registers</small>
          </span>
          <OnOff label="Progressive Tilt Haptics" value={settings.progressiveTiltHaptics && settings.vibration} disabled={!settings.vibration} onChange={(progressiveTiltHaptics) => store.updateSettings({ progressiveTiltHaptics })} />
        </div>
        )}
        <div className="row">
          <span className="label">
            Vibration test<small>Manual test, regardless of game settings</small>
          </span>
          <div className="seg" role="group" aria-label="Vibration diagnostics">
            <button onClick={() => setVibrationResult(testVibration(500))}>Test vibration</button>
            <button onClick={() => setVibrationResult(testVibration([12,228,22,138,32]))}>Test pulses</button>
          </div>
        </div>
        {vibrationResult && <p className="prose" role="status">{vibrationResult}</p>}
        {canTilt && (
        <div className="row">
          <span className="label">
            Tilt sensitivity<small>High = smaller nod</small>
          </span>
          <div className="seg" role="group" aria-label="Tilt sensitivity">
            {SENS.map((s) => (
              <button
                key={s.v}
                aria-pressed={settings.sensitivity === s.v}
                onClick={() => store.updateSettings({ sensitivity: s.v })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        )}
        <div className="row">
          <span className="label">
            Show built-in decks<small>Show original decks and quizzes</small>
          </span>
          <OnOff label="Show built-in decks" value={settings.showBuiltInDecks} onChange={(showBuiltInDecks) => store.updateSettings({ showBuiltInDecks })} />
        </div>
        <div className="row">
          <span className="label">
            Stats<small>Best scores, history, seen cards</small>
          </span>
          <div className="seg">
            <button
              aria-pressed={confirmReset}
              onClick={() => {
                if (confirmReset) {
                  store.resetStats()
                  setConfirmReset(false)
                } else setConfirmReset(true)
              }}
            >
              {confirmReset ? 'Sure? Tap' : 'Reset'}
            </button>
          </div>
        </div>

        <section className="history">
          <div className="section-label mono">Recent rounds</div>
          {history.length === 0 ? (
            <p className="empty mono">Nothing yet. Go play.</p>
          ) : (
            <table>
              <tbody>
                {history.map((h) => {
                  const d = deckById(h.deckId)
                  return (
                    <tr key={h.at}>
                      <td>{new Date(h.at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</td>
                      <td>
                        {d ? `${d.title} · ${d.tag}` : h.deckId}
                      </td>
                      <td>
                        {h.mode === 'quiz' ? 'Quiz' : h.format === 'czolko' ? 'Czółko' : 'Classic'} · {h.mode} {h.seconds}s{h.format === 'czolko' && '/card'}
                      </td>
                      <td>{h.score}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </section>

        <section className="history">
          <div className="section-label mono">How to play</div>
          <p className="prose">
            One player holds the phone on their forehead, screen facing out. Everyone else shouts clues,
            acts, hums — anything but saying the word. Tilt mode: nod down if you got it, look up to
            pass. Swipe mode: swipe down for correct, up to pass. Most correct before the buzzer wins.
          </p>
          <p className="prose" style={{ marginTop: 12 }}>
            Czółko: guess up to ten unique cards, each with its own timer. A timeout scores zero and advances automatically.
          </p>
          <p className="prose" style={{ marginTop: 12 }}>
            Quiz mode: put the phone in the middle. A question appears, the clock ticks down, and the
            answer drops at zero, so lock yours in before the buzzer.
          </p>
        </section>
      </main>
    </div>
  )
}
