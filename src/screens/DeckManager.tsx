import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { customDeckStore, reservedDeckIds, type Deck } from '../data'
import { deckFromText, decodeDeckUtf8, fetchDeck, MAX_DECK_BYTES, parseDeck, serializeDeck } from '../data/customDecks'
import { useBack } from '../lib/back'
import { store } from '../store/storage'
import { withDeckWrite } from '../store/customDeckStore'
import { useExternalDeckChange } from '../store/useStore'
import './deckManager.css'
import type { RepoSync } from '../store/repoSync'

type Source = 'file' | 'url' | 'text'
const errorMessage = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong.'

export function DeckManager({ onBack }: { onBack: () => void; repositorySync?: RepoSync }) {
  const decks = useSyncExternalStore(customDeckStore.subscribe, customDeckStore.get)
  const externalChange = useExternalDeckChange()
  const [source, setSource] = useState<Source>('file')
  const [file, setFile] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [tag, setTag] = useState('')
  const [blurb, setBlurb] = useState('')
  const [words, setWords] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  useBack(() => { if (!busy) onBack() })

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      let deck: Deck
      if (source === 'file') {
        if (!file) throw new Error('Choose a JSON file.')
        if (file.size > MAX_DECK_BYTES) throw new Error('JSON file exceeds 1 MB.')
        const raw = decodeDeckUtf8(new Uint8Array(await file.arrayBuffer()))
        deck = parseDeck(raw, reservedDeckIds)
      } else if (source === 'url') {
        deck = await fetchDeck(url, reservedDeckIds)
      } else {
        deck = deckFromText(title, tag, blurb, words, reservedDeckIds)
      }
      const replacing = customDeckStore.get().some(d => d.id === deck.id)
      if (replacing && !window.confirm('Replace the existing deck with ID "' + deck.id + '"?')) {
        setStatus('Import cancelled.')
        return
      }
      const statsSaved = await withDeckWrite(() => {
        customDeckStore.save(deck, replacing)
        return !replacing || store.resetSeenIfCurrent(deck.id)
      })
      setStatus((replacing ? 'Updated ' : 'Added ') + deck.title + ' (' + deck.words.length + ' cards).' +
        (statsSaved ? '' : ' Seen-word reset could not be saved (storage changed or unavailable).'))
      setFile(null)
      setFileKey(k => k + 1)
      setUrl('')
      setTitle('')
      setTag('')
      setBlurb('')
      setWords('')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove(deck: Deck) {
    if (busy) return
    if (!window.confirm('Delete "' + deck.title + '" from this device?')) return
    setError('')
    setStatus('')
    setBusy(true)
    try {
      const statsSaved = await withDeckWrite(() => {
        customDeckStore.remove(deck.id)
        // A quarantined copy shares its ID with a built-in; never reset built-in stats.
        return reservedDeckIds.has(deck.id) || store.resetSeenIfCurrent(deck.id)
      })
      setStatus('Deleted ' + deck.title + '.' + (statsSaved ? '' : ' Seen-word reset could not be saved (storage changed or unavailable).'))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  function download(deck: Deck) {
    const blob = new Blob([serializeDeck(deck)], { type: 'application/json;charset=utf-8' })
    const href = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = href
    link.download = deck.id + '.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }

  return (
    <div className="screen">
      <main className="deck-manager">
        <button className="slab back tone-paper mono" onClick={onBack} disabled={busy}>← Decks</button>
        <h1>My decks.</h1>
        <p>Import your own words. Saved on this device, playable offline. Export a copy to keep or share.</p>
        {customDeckStore.error && <p role="alert">{customDeckStore.error}</p>}
        {externalChange && <p role="alert">Decks changed in another tab. <button className="link mono" disabled={busy} onClick={() => window.location.reload()}>Reload before editing</button>.</p>}
        {!navigator.locks && <p role="alert">Safe deck writes require an up-to-date HTTPS browser. Export remains available.</p>}
        {customDeckStore.conflicts.length > 0 && <section aria-label="Decks needing recovery">
          <h2 className="section-label">Decks needing recovery</h2>
          {customDeckStore.conflicts.map(deck => <article className="slab tone-paper custom-deck-entry" key={deck.id}>
            <strong>{deck.title} ({deck.id})</strong>
            <span>Conflicts with a built-in ID. Export, rename the ID in JSON and reimport.</span>
            <div className="custom-actions">
              <button className="slab back tone-paper" disabled={busy} onClick={() => download(deck)}>Export JSON</button>
              <button className="slab back tone-paper" disabled={busy || externalChange || !navigator.locks} onClick={() => remove(deck)}>Delete local copy</button>
            </div>
          </article>)}
        </section>}
        <section aria-label="Custom decks">
          <h2 className="section-label">Saved decks</h2>
          {decks.length === 0 && <p className="empty mono">No custom decks yet.</p>}
          {decks.map(deck => (
            <article className="slab tone-paper custom-deck-entry" key={deck.id}>
              <strong>{deck.title}</strong>
              <span className="mono">{deck.words.length} cards{deck.tag ? ' · ' + deck.tag : ''}</span>
              {deck.blurb && <p>{deck.blurb}</p>}
              <div className="custom-actions">
                <button className="slab back tone-paper" type="button" disabled={busy} onClick={() => download(deck)}>Export JSON</button>
                <button className="slab back tone-paper" type="button" disabled={busy || externalChange || !navigator.locks} onClick={() => remove(deck)}>Delete</button>
              </div>
            </article>
          ))}
        </section>
        <section aria-label="Add a deck">
          <h2 className="section-label">Add deck</h2>
          <div className="seg" role="group" aria-label="Import source">
            {(['file', 'url', 'text'] as const).map(option => (
              <button key={option} type="button" aria-pressed={source === option} disabled={busy}
                onClick={() => { if (source !== option) { setSource(option); setFile(null); setStatus(''); setError('') } }}>
                {option === 'url' ? 'URL' : option === 'file' ? 'File' : 'Text'}
              </button>
            ))}
          </div>
          <form onSubmit={add} className="custom-deck-form">
            <fieldset disabled={busy || customDeckStore.blocked || externalChange || !navigator.locks}>
              {source === 'file' && <label>JSON file
                <input key={fileKey} type="file" accept=".json,application/json" onChange={e => setFile(e.target.files?.[0] ?? null)} />
              </label>}
              {source === 'url' && <>
                <label>HTTPS JSON URL
                  <input type="url" required value={url} onChange={e => setUrl(e.target.value)} placeholder="https://raw.githubusercontent.com/…" />
                </label>
                <p>On GitHub, open a JSON file and copy its Raw URL. The server must allow cross-origin requests.</p>
              </>}
              {source === 'text' && <>
                <label>Title<input required maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
                <label>Tag (optional)<input maxLength={60} value={tag} onChange={e => setTag(e.target.value)} /></label>
                <label>Description (optional)<input maxLength={300} value={blurb} onChange={e => setBlurb(e.target.value)} /></label>
                <label>Words — one per line<textarea required rows={8} maxLength={MAX_DECK_BYTES} value={words} onChange={e => setWords(e.target.value)} /></label>
              </>}
              <button type="submit" className="slab cta tone-red">{busy ? 'Importing…' : 'Add deck'}</button>
            </fieldset>
          </form>
          {error && <p role="alert">{error}</p>}
          {status && <p role="status">{status}</p>}
        </section>
      </main>
    </div>
  )
}
