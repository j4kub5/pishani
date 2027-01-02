import type { Sensitivity } from '../game/tilt'
import type { Answer } from '../game/round'

/**
 * v0 persistence: the state lives in memory while the app runs and is
 * mirrored to localStorage under one versioned key so it survives restarts.
 * No database — there is nothing here that needs one.
 */
export type Mode = 'tilt' | 'swipe' | 'quiz'
export type GameFormat = 'classic' | 'czolko'
export type WordControl = 'tilt' | 'swipe'
export type QuizStyle = 'mcq' | 'reveal'
export type QuizPlayers = 'group' | 'solo'
export type Theme = 'system' | 'light' | 'dark'

export interface Settings {
  sound: boolean
  vibration: boolean
  progressiveTiltHaptics: boolean
  sensitivity: Sensitivity
  mode: Mode
  seconds: number
  gameFormat: GameFormat
  classicControl: WordControl
  czolkoControl: WordControl
  czolkoSeconds: number
  theme: Theme
  /** Quiz mode: four options, or the question alone with the answer revealed. */
  quizStyle: QuizStyle
  /** Quiz mode: seconds per question. */
  quizSeconds: number
  /** Quiz mode: questions per game. */
  quizCount: number
  /** Quiz mode: a room of people calling answers, or one player tapping (KBC-style). */
  quizPlayers: QuizPlayers
  /** Has this device finished the setup questionnaire once? Then the sheet opens on the summary. */
  setupSeen: boolean
  showBuiltInDecks: boolean
}

export interface RoundRecord {
  deckId: string
  mode: Mode
  seconds: number
  score: number
  shown: number
  format?: GameFormat
  at: number
}

export interface SaveData {
  v: 0
  settings: Settings
  best: Record<string, number>
  czolkoBest: Record<string, number>
  history: RoundRecord[]
  /** Words already shown per deck — drives the no-repeat shuffle bag. */
  seen: Record<string, string[]>
}

export const STORAGE_NAME = 'pishani:v0'
export const HISTORY_LIMIT = 20
export const DURATIONS = [30, 60, 90, 120] as const
export const CZOLKO_SECONDS = [10, 15, 20, 30, 45, 60] as const
export const CZOLKO_COUNT = 10
export const QUIZ_SECONDS = [5, 10, 15, 20] as const
export const QUIZ_COUNTS = [10, 15, 20, 25] as const

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  vibration: true,
  progressiveTiltHaptics: true,
  sensitivity: 'med',
  mode: 'tilt',
  seconds: 60,
  gameFormat: 'classic',
  classicControl: 'tilt',
  czolkoControl: 'tilt',
  czolkoSeconds: 30,
  theme: 'system',
  quizStyle: 'mcq',
  quizSeconds: 15,
  quizCount: 10,
  quizPlayers: 'group',
  setupSeen: false,
  showBuiltInDecks: false,
}

export function freshData(): SaveData {
  return { v: 0, settings: { ...DEFAULT_SETTINGS }, best: {}, czolkoBest: {}, history: [], seen: {} }
}

/** Parse whatever is in storage; anything unexpected falls back to defaults. */
export function parse(raw: string | null): SaveData {
  if (!raw) return freshData()
  try {
    const d = JSON.parse(raw) as Partial<SaveData>
    if (!d || typeof d !== 'object' || d.v !== 0) return freshData()
    const { showBuiltInQuizzes, ...savedSettings } = (d.settings ?? {}) as Partial<Settings> & { showBuiltInQuizzes?: unknown }
    const s = { ...DEFAULT_SETTINGS, ...savedSettings }
    s.progressiveTiltHaptics = typeof savedSettings.progressiveTiltHaptics === 'boolean' ? savedSettings.progressiveTiltHaptics : DEFAULT_SETTINGS.progressiveTiltHaptics
    if (!['low', 'med', 'high'].includes(s.sensitivity)) s.sensitivity = 'med'
    if (!['tilt', 'swipe', 'quiz'].includes(s.mode)) s.mode = 'tilt'
    s.gameFormat = s.gameFormat === 'czolko' ? 'czolko' : 'classic'
    s.classicControl = savedSettings.classicControl === 'swipe' || savedSettings.classicControl === 'tilt' ? savedSettings.classicControl : s.mode === 'swipe' ? 'swipe' : 'tilt'
    s.czolkoControl = s.czolkoControl === 'swipe' ? 'swipe' : 'tilt'
    if (!CZOLKO_SECONDS.includes(s.czolkoSeconds as (typeof CZOLKO_SECONDS)[number])) s.czolkoSeconds = 30
    if (s.quizStyle !== 'mcq' && s.quizStyle !== 'reveal') s.quizStyle = 'mcq'
    if (!QUIZ_SECONDS.includes(s.quizSeconds as (typeof QUIZ_SECONDS)[number])) s.quizSeconds = 15
    if (s.quizPlayers !== 'group' && s.quizPlayers !== 'solo') s.quizPlayers = 'group'
    s.setupSeen = s.setupSeen === true
    s.showBuiltInDecks = typeof savedSettings.showBuiltInDecks === 'boolean' ? savedSettings.showBuiltInDecks : typeof showBuiltInQuizzes === 'boolean' ? showBuiltInQuizzes : DEFAULT_SETTINGS.showBuiltInDecks
    if (!QUIZ_COUNTS.includes(s.quizCount as (typeof QUIZ_COUNTS)[number])) s.quizCount = 10
    if (!['system', 'light', 'dark'].includes(s.theme)) s.theme = 'system'
    if (!DURATIONS.includes(s.seconds as (typeof DURATIONS)[number])) s.seconds = 60
    return {
      v: 0,
      settings: s,
      best: isRecord(d.best) ? d.best : {},
      czolkoBest: isRecord(d.czolkoBest) ? d.czolkoBest : {},
      history: Array.isArray(d.history) ? d.history.slice(0, HISTORY_LIMIT) : [],
      seen: isRecord(d.seen) ? d.seen : {},
    }
  } catch {
    return freshData()
  }
}

function isRecord(x: unknown): x is Record<string, never> {
  return !!x && typeof x === 'object' && !Array.isArray(x)
}

type Listener = () => void

/** Tiny observable store; React reads it through useSyncExternalStore. */
export function createStore(backing: Pick<Storage, 'getItem' | 'setItem'> | null) {
  let persistedSnapshot = safe(() => backing?.getItem(STORAGE_NAME), undefined)
  let data = parse(persistedSnapshot ?? null)
  const listeners = new Set<Listener>()

  function commit(next: SaveData) {
    data = next
    const persisted = safe(() => {
      if (!backing) return false
      const raw = JSON.stringify(next)
      backing.setItem(STORAGE_NAME, raw)
      persistedSnapshot = raw
      return true
    }, false)
    listeners.forEach((l) => l())
    return persisted
  }

  return {
    get: () => data,
    subscribe(l: Listener) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    updateSettings(patch: Partial<Settings>) {
      const settings = { ...data.settings, ...patch }
      if (patch.mode === 'tilt' || patch.mode === 'swipe') {
        if (settings.gameFormat === 'czolko') settings.czolkoControl = patch.mode
        else settings.classicControl = patch.mode
      }
      commit({ ...data, settings })
    },
    setSeen(deckId: string, seen: string[]) {
      return commit({ ...data, seen: { ...data.seen, [deckId]: seen } })
    },
    /** Deck management must not overwrite already-persisted newer stats.
     * This is a conservative snapshot check, not a cross-tab CAS; ordinary
     * upstream game writers do not participate in the deck write lock.
     */
    resetSeenIfCurrent(deckId: string) {
      if (!backing || persistedSnapshot === undefined) return false
      if (!safe(() => backing.getItem(STORAGE_NAME) === persistedSnapshot, false)) return false
      return commit({ ...data, seen: { ...data.seen, [deckId]: [] } })
    },
    /** Records a finished round. Returns true if it set a new best. */
    recordRound(rec: RoundRecord, shownWords: Answer[], seenBase?: string[]): boolean {
      const bestKey = rec.format === 'czolko' ? 'czolkoBest' : 'best'
      const prev = data[bestKey][rec.deckId] ?? 0
      const isBest = rec.score > prev
      const seen = [...new Set([...(seenBase ?? data.seen[rec.deckId] ?? []), ...shownWords.map((a) => a.word)])]
      commit({
        ...data,
        [bestKey]: isBest ? { ...data[bestKey], [rec.deckId]: rec.score } : data[bestKey],
        history: [rec, ...data.history].slice(0, HISTORY_LIMIT),
        seen: { ...data.seen, [rec.deckId]: seen },
      })
      return isBest
    },
    resetStats() {
      commit({ ...freshData(), settings: data.settings })
    },
  }
}

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    // Private mode / quota — keep working from memory.
    return fallback
  }
}

export type Store = ReturnType<typeof createStore>

export const store = createStore(typeof localStorage === 'undefined' ? null : localStorage)
