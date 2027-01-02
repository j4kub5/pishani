import type { RoundSpec } from '../App'
import { deckById, MIX_ID, reservedDeckIds } from '../data'
import { score, type Answer } from '../game/round'
import { useBack } from '../lib/back'

export function Results({
  spec,
  answers,
  isBest,
  onAgain,
  onHome,
}: {
  spec: RoundSpec
  answers: Answer[]
  isBest: boolean
  onAgain: () => void
  onHome: () => void
}) {
  const deck = deckById(spec.deckId)!
  const got = score(answers)
  const czolko = spec.format === 'czolko'
  const passed = answers.filter(a => a.verdict === 'pass').length
  const timedOut = answers.filter(a => a.verdict === 'timeout').length
  useBack(onHome)

  return (
    <div className="screen">
      <main className={`results${czolko ? " czolko-results" : ""}${deck.id !== MIX_ID && reservedDeckIds.has(deck.id) ? "" : " custom-deck-results"}`}>
        <div className="section-label mono">
          Round over — {czolko && 'Czółko · '}{deck.title} · {deck.tag}
        </div>
        <header className="results-hero">
          <div className="big-score" aria-label={`${got} correct`}>
            {czolko ? `${got}/${answers.length}` : got}
          </div>
          <div className="mono">
            Correct
            <br />
            {passed} passed
            <br />
            {czolko && <>{timedOut} timeout<br /></>}
            {spec.seconds} sec{czolko && ' per card'} · {spec.mode}
          </div>
          {isBest && got > 0 && <span className="stamp">New best</span>}
        </header>

        {answers.length === 0 ? (
          <p className="empty mono">No cards played. Nod, swipe or tap next time.</p>
        ) : (
          <ol className="word-list">
            {answers.map((a, i) => (
              <li key={`${i}-${a.word}`} className={a.verdict}>
                <span className="n">{a.verdict === 'correct' ? '✓' : a.verdict === 'timeout' ? '◷' : '✕'} {String(i + 1).padStart(2, '0')}</span>
                <span>{a.word}{a.verdict === 'timeout' && <small className="mono timeout-label"> · Timeout</small>}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="cta-row two">
          <button className="slab cta tone-red" onClick={onAgain}>
            Play again <span className="arrow">↻</span>
          </button>
          <button className="slab cta tone-paper" onClick={onHome}>
            Decks <span className="arrow">←</span>
          </button>
        </div>
      </main>
    </div>
  )
}
