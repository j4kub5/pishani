import { useState, useSyncExternalStore } from 'react'
import type { RoundSpec } from '../App'
import { DECKS, MIX, visibleMix, QUIZ_ONLY, customDeckStore, repoDeckStore, playableCustomDeck, playableRepoDeck, type PlayableDeck } from '../data'
import { exitApp, useBack } from '../lib/back'
import { canTilt } from '../lib/platform'
import { store } from '../store/storage'
import { useExternalDeckChange, useSave, useRepoDecks } from '../store/useStore'
import { DeckArt } from '../ui/DeckArt'
import { GearIcon, ThemeIcon } from '../ui/Icons'
import { SetupSheet } from './SetupSheet'
import { RepoDeckStatus } from '../ui/RepoDeckStatus'
import type { Entry } from '../data/repository/types'
import './repositoryManager.css'

// Index numbers stay as a Swiss grid device, but never as "02/17" or a card
// count — totals make the content feel finite.
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Home is grouped into short shelves instead of one long wall of slabs.
 * Wide slabs (collections, and MCU) take the full row on a phone and two
 * columns on a 4-up desktop grid; every shelf is laid out so neither grid
 * ever leaves a hole.
 */
const SHELVES: { title: string; ids: string[] }[] = [
  { title: 'Film & TV', ids: ['movies-in', 'movies-intl', 'series-tv'] },
  { title: 'Stars', ids: ['actors-in', 'actors-intl', 'singers-in', 'sports'] },
  { title: 'Places', ids: ['blr', 'cities', 'countries'] },
  { title: 'Food & brands', ids: ['foods-in', 'foods-intl', 'brands-in', 'brands-intl'] },
  { title: 'Wild cards', ids: ['landmarks', 'animals', 'superheroes', 'actions'] },
]
const WIDE = new Set(['mcu'])
const byId = new Map(DECKS.map((d) => [d.id, d]))
const indexOf = (d: PlayableDeck) => DECKS.indexOf(d) + 2

/** The entrance plays once per app open, not every time you come back to Home. */
let introPlayed = false

function toggleTheme() {
  const dark = document.documentElement.dataset.theme === 'dark'
  store.updateSettings({ theme: dark ? 'light' : 'dark' })
}

export function Home({ onStart, onSettings, onManageDecks, onSetupOpenChange }: { onStart: (s: RoundSpec) => void; onSettings: () => void; onManageDecks: () => void; onSetupOpenChange?: (open: boolean) => void }) {
  const save = useSave()
  const best = save.settings.gameFormat === 'czolko' ? save.czolkoBest : save.best
  const externalChange = useExternalDeckChange()
  const customDecks = useSyncExternalStore(customDeckStore.subscribe, customDeckStore.get)
  useRepoDecks()
  const mix = visibleMix(save.settings.showBuiltInDecks)
  const groups = new Map<string, {entry: Entry; index: number}[]>()
  repoDeckStore.playable().forEach((entry, i) => {
    const group = groups.get(entry.sourceKey) ?? []
    group.push({entry, index: DECKS.length + QUIZ_ONLY.length + 2 + customDecks.length + i})
    groups.set(entry.sourceKey, group)
  })
  const [picked, setPicked] = useState<{ deck: PlayableDeck; index: number } | null>(null)
  const pick = (value: { deck: PlayableDeck; index: number }) => { onSetupOpenChange?.(true); setPicked(value) }
  const closeSetup = () => { onSetupOpenChange?.(false); setPicked(null) }
  const [leaving, setLeaving] = useState(false)
  const [intro] = useState(() => {
    const first = !introPlayed
    introPlayed = true
    return first
  })

  // Back on Home asks before quitting; back again (or Stay) dismisses the ask.
  // An open setup sheet registers its own handler on top of this one.
  useBack(() => setLeaving((v) => !v))

  return (
    <div className="screen">
      <div className="grid-lines" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <main className={`home ${intro ? 'intro' : ''}`} style={{ position: 'relative' }}>
        <header className="masthead">
          <div className="masthead-top">
            <button className="slab icon-btn tone-paper" onClick={toggleTheme} aria-label="Toggle dark mode">
              <ThemeIcon />
            </button>
            <button className="slab icon-btn tone-paper" onClick={onSettings} aria-label="Settings">
              <GearIcon />
            </button>
          </div>
          <h1 className="wordmark" aria-label="Pishani">
            Pishani<span className="dot">.</span>
          </h1>
          <div className="masthead-sub mono">
            <span>
              <span className="fa" lang="fa">
                پیشانی
              </span>{' '}
              &nbsp;(n.) forehead
            </span>
          </div>
        </header>

        <section className="shelf" aria-label="My decks" style={{ '--i': 0 } as React.CSSProperties}>
          <h2 className="section-label">My decks</h2>
          {externalChange && <p role="status">Decks changed in another tab. <button className="link mono" onClick={() => window.location.reload()}>Reload</button></p>}
          <div className="decks">
            {customDecks.map((d, i) => (
              <DeckSlab key={d.id} deck={playableCustomDeck(d)} index={DECKS.length + QUIZ_ONLY.length + 2 + i}
                best={best[d.id]} onPick={pick} custom />
            ))}
            <button className="slab deck tone-paper" onClick={onManageDecks}>
              <span className="deck-title">+ Add / manage decks</span>
              <span className="deck-tag">File · URL · Text · GitHub</span>
            </button>
          </div>
          {[...groups].map(([key, group]) => {
            const {owner, repo, branch, directory} = group[0].entry.config
            const title = `GitHub · ${owner}/${repo} · ${branch}${directory ? ' / ' + directory : ''}`
            return (
              <section className="repo-shelf" key={key} aria-label={title}>
                <h3 className="section-label">{title}</h3>
                <div className="decks">
                  {group.map(({entry, index}) => (
                    <DeckSlab key={entry.gameId} deck={playableRepoDeck(entry)} index={index}
                      best={best[entry.gameId]} onPick={pick} custom repoEntry={entry} />
                  ))}
                </div>
              </section>
            )
          })}
        </section>

        {mix.words.length > 0 && <div className="decks mix-row" style={{ '--i': 1 } as React.CSSProperties}>
          <DeckSlab deck={mix} index={1} best={best[MIX.id]} onPick={pick} />
        </div>}

        {save.settings.showBuiltInDecks && SHELVES.map((shelf, n) => (
          <section className="shelf" key={shelf.title} aria-label={shelf.title} style={{ '--i': n + 2 } as React.CSSProperties}>
            <h2 className="section-label">{shelf.title}</h2>
            <div className="decks">
              {shelf.ids.map((id) => {
                const d = byId.get(id)!
                return <DeckSlab key={id} deck={d} index={indexOf(d)} best={best[id]} onPick={pick} />
              })}
            </div>
          </section>
        ))}

        {save.settings.showBuiltInDecks && <section className="shelf" aria-label="Quizmaster only" style={{ '--i': SHELVES.length + 2 } as React.CSSProperties}>
          <h2 className="section-label">Quizmaster only</h2>
          <div className="decks">
          {QUIZ_ONLY.map((d, i) => (
            <DeckSlab key={d.id} deck={d} index={DECKS.length + 2 + i} best={undefined} onPick={pick} />
          ))}
          </div>
        </section>}

        <footer className="legend mono">
          {canTilt ? (
            <>
              <span>[ Tilt ↓ = correct ]</span>
              <span>[ Tilt ↑ = pass ]</span>
              <span>[ Swipe ↓ correct · ↑ pass ]</span>
            </>
          ) : (
            <>
              <span>[ ↓ or Space = correct ]</span>
              <span>[ ↑ = pass ]</span>
              <span>[ Tilt mode on your phone ]</span>
            </>
          )}
          {save.settings.showBuiltInDecks && <span>[ Quiz: lock it before the buzzer ]</span>}
        </footer>
      </main>

      {leaving && <LeaveDialog onStay={() => setLeaving(false)} />}

      {picked && (
        <SetupSheet
          deck={picked.deck}
          label={pad(picked.index)}
          onClose={closeSetup}
          onStart={onStart}
        />
      )}
    </div>
  )
}

function LeaveDialog({ onStay }: { onStay: () => void }) {
  return (
    <>
      <div className="scrim" onClick={onStay} />
      <section className="dialog slab tone-paper" role="alertdialog" aria-modal="true" aria-labelledby="leave-title">
        <span className="mono">One more round?</span>
        <h2 id="leave-title" className="dialog-title">
          Leave Pishani?
        </h2>
        <div className="dialog-actions">
          {/* Staying is the primary action — it gets the red. */}
          <button className="slab cta tone-red" onClick={onStay}>
            Stay
          </button>
          <button className="slab cta tone-paper" onClick={exitApp}>
            Leave
          </button>
        </div>
      </section>
    </>
  )
}

function DeckSlab({
  deck,
  index,
  best,
  onPick,
  custom = false,
  repoEntry,
}: {
  deck: PlayableDeck
  index: number
  best: number | undefined
  onPick: (p: { deck: PlayableDeck; index: number }) => void
  custom?: boolean
  repoEntry?: Entry
}) {
  const isMix = deck.id === MIX.id
  const isCollection = !!deck.sections?.length
  const isWide = isCollection || WIDE.has(deck.id)
  return (
    <button
      className={`slab deck ${isMix ? 'mix tone-red' : `tone-${deck.tone}`} ${isWide ? 'wide' : ''} ${custom ? 'custom-deck-slab' : ''}`}
      onClick={() => onPick({ deck, index })}
      aria-label={`${deck.title}, ${deck.tag}${repoEntry ? `, GitHub ${repoEntry.config.owner}/${repoEntry.config.repo}${repoEntry.status === "missing" ? ", Removed from repo" : repoEntry.status === "disconnected" ? ", Disconnected" : ""}` : ""}`}
    >
      {isMix ? (
        <>
          <span className="deck-head mono" style={{ alignSelf: 'flex-start' }}>
            {pad(index)}
          </span>
          <span className="mix-copy">
            <span className="deck-title">{deck.title}</span>
            <span className="deck-tag">{deck.blurb}</span>
          </span>
          <DeckArt id={deck.id} />
          {best !== undefined && (
            <span className="deck-foot mono" style={{ borderTop: 0, flexDirection: 'column', gap: 4 }}>
              <span>Best</span>
              <b>{best}</b>
            </span>
          )}
        </>
      ) : isWide ? (
        <>
          <DeckArt id={deck.id} />
          <span className="wide-copy">
            <span className="deck-head mono">
              <span>{pad(index)}</span>
              {deck.beta && <span className="beta">Beta</span>}
              {best !== undefined && <span className="best">Best {best}</span>}
            </span>
            <span className="deck-title">{deck.title}</span>
            <span className="deck-tag">{deck.tag}</span>
            {isCollection ? (
              <span className="section-chips mono">
                {deck.sections!.map((s) => (
                  <span key={s.id}>{s.tag}</span>
                ))}
              </span>
            ) : (
              <span className="wide-blurb">{deck.blurb}</span>
            )}
          </span>
        </>
      ) : (
        <>
          <span className="deck-head mono">
            <span>{pad(index)}</span>
            {deck.beta && <span className="beta">Beta</span>}
            {best !== undefined && <span className="best">Best {best}</span>}
          </span>
          <DeckArt id={custom ? 'mix' : deck.id} />
          <span>
            <span className="deck-title">{deck.title}</span>
            <span className="deck-tag">{deck.tag}{custom && (deck.tag ? ' · ' : '') + deck.words.length + ' cards'}</span>
            {repoEntry && <RepoDeckStatus entry={repoEntry} />}
          </span>
        </>
      )}
    </button>
  )
}
