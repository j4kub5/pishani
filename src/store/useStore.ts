import { useEffect, useState, useSyncExternalStore } from 'react'
import { store } from './storage'
import { customDeckStore, repoDeckStore } from '../data'
import { CUSTOM_DECKS_KEY } from './customDeckStore'
import { REPO_DECKS_KEY } from './repoDeckStore'

export function useSave() {
  return useSyncExternalStore(store.subscribe, store.get)
}

export function useRepoDecks() {
  return useSyncExternalStore(repoDeckStore.subscribe, repoDeckStore.get)
}

const decksChanged = () => customDeckStore.hasExternalChange() || repoDeckStore.hasExternalChange()

/** Do not refresh a running round's deck out from under it. Ask for an explicit reload. */
export function useExternalDeckChange() {
  const [changed, setChanged] = useState(decksChanged)
  useEffect(() => {
    const check = () => setChanged(decksChanged())
    const onStorage = (event: StorageEvent) => {
      if (event.key === CUSTOM_DECKS_KEY || event.key === REPO_DECKS_KEY || event.key === null) check()
    }
    window.addEventListener('storage', onStorage)
    check()
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  return changed
}
