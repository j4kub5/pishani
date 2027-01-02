import { useState } from 'react'
import { SECTIONS, MIX_ID, deckById } from './data'
import { quizFor } from './data/quiz'
import { buildQuiz, type QuizCard } from './game/quiz'
import type { Answer } from './game/round'
import { store, type Mode, type QuizStyle, type GameFormat } from './store/storage'
import { Quiz } from './screens/Quiz'
import { QuizDone } from './screens/QuizDone'
import { Home } from './screens/Home'
import { DeckManager } from './screens/DeckManager'
import { Round } from './screens/Round'
import { Results } from './screens/Results'
import { Settings } from './screens/Settings'
import { lockLandscape } from './lib/platform'
import { sfx } from './lib/sound'
import { useRepoSync } from './store/useRepoSync'

export interface RoundSpec {
  deckId: string
  mode: Mode
  format?: GameFormat
  /** Classic round length; seconds per card/question for Czółko/Quiz. */
  seconds: number
  quizStyle?: QuizStyle
  /** Questions per quiz. */
  count?: number
  /** Quiz: one player tapping answers, KBC-style. */
  solo?: boolean
}

/**
 * The whole app is a small state machine, so there is no router: a PWA and a
 * Capacitor WebView both boot into index.html and nothing is deep-linkable
 * in a party game anyway.
 */
type View =
  | { name: 'home' }
  | { name: 'settings' }
  | { name: 'deckManager' }
  | { name: 'round'; spec: RoundSpec; run: number }
  | { name: 'results'; spec: RoundSpec; answers: Answer[]; isBest: boolean }
  | { name: 'quiz'; spec: RoundSpec; cards: QuizCard[]; run: number }
  | { name: 'quizDone'; spec: RoundSpec; asked: QuizCard[]; picks?: (number | null)[] }

/** Quiz header label: sections carry their tag ("Movies · Hindi"). */
function quizTitle(deckId: string) {
  const d = deckById(deckId)
  if (!d) return ''
  return SECTIONS.includes(d) ? `${d.title} · ${d.tag}` : d.title
}

/** Quiz shuffle bags live next to the word bags, under their own prefix. */
const quizSeenKey = (deckId: string) => `quiz:${deckId}`

export function App() {
  const [view, setView] = useState<View>({ name: 'home' })
  const [setupOpen, setSetupOpen] = useState(false)
  const repositorySync = useRepoSync({view: view.name === 'home' || view.name === 'deckManager' ? view.name : 'unsafe', setupOpen})
  function go(next: View) { repositorySync.suspend(); setSetupOpen(false); setView(next) }
  function setupChanged(open: boolean) { if(open) repositorySync.suspend(); setSetupOpen(open) }

  // Must run inside the tap handler: fullscreen, orientation lock and the
  // AudioContext are all gated on a user gesture.
  function start(spec: RoundSpec) {
    repositorySync.suspend()
    if (spec.deckId === MIX_ID && !deckById(MIX_ID)?.words.length) { go({ name: 'home' }); return }
    sfx.unlock()
    if (spec.mode === 'quiz') {
      // No orientation lock: the phone sits on a table, either way up.
      const bag = buildQuiz(
        quizFor(spec.deckId),
        store.get().seen[quizSeenKey(spec.deckId)] ?? [],
        spec.count ?? 10,
      )
      store.setSeen(quizSeenKey(spec.deckId), bag.seen)
      go({ name: 'quiz', spec, cards: bag.cards, run: Date.now() })
      return
    }
    void lockLandscape()
    go({ name: 'round', spec, run: Date.now() })
  }

  switch (view.name) {
    case 'home':
      return <Home onSetupOpenChange={setupChanged} onStart={start} onSettings={() => go({ name: 'settings' })} onManageDecks={() => go({ name: 'deckManager' })} />
    case 'deckManager':
      return <DeckManager repositorySync={repositorySync} onBack={() => go({ name: 'home' })} />
    case 'settings':
      return <Settings onBack={() => go({ name: 'home' })} />
    case 'round':
      return (
        <Round
          key={view.run}
          spec={view.spec}
          onQuit={() => go({ name: 'home' })}
          onDone={(answers, isBest) => go({ name: 'results', spec: view.spec, answers, isBest })}
        />
      )
    case 'quiz':
      return (
        <Quiz
          key={view.run}
          title={quizTitle(view.spec.deckId)}
          cards={view.cards}
          style={view.spec.quizStyle ?? 'mcq'}
          seconds={view.spec.seconds}
          solo={view.spec.solo}
          onQuit={() => go({ name: 'home' })}
          onDone={(asked, picks) => go({ name: 'quizDone', spec: view.spec, asked, picks })}
        />
      )
    case 'quizDone':
      return (
        <QuizDone
          title={quizTitle(view.spec.deckId)}
          asked={view.asked}
          picks={view.picks}
          onAgain={() => start(view.spec)}
          onHome={() => go({ name: 'home' })}
        />
      )
    case 'results':
      return (
        <Results
          spec={view.spec}
          answers={view.answers}
          isBest={view.isBest}
          onAgain={() => start(view.spec)}
          onHome={() => go({ name: 'home' })}
        />
      )
  }
}
