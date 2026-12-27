import { useEffect, useState, useSyncExternalStore } from 'react'
import { store } from './storage'
import { customDeckStore } from '../data'
import { CUSTOM_DECKS_KEY } from './customDeckStore'

export function useSave() {
  return useSyncExternalStore(store.subscribe, store.get)
}

/** Do not refresh a running round's deck out from under it. Ask for an explicit reload. */
export function useExternalDeckChange() {
  const [changed, setChanged] = useState(() => customDeckStore.hasExternalChange())
  useEffect(() => {
    const check = () => setChanged(customDeckStore.hasExternalChange())
    const onStorage = (event: StorageEvent) => {
      if (event.key === CUSTOM_DECKS_KEY || event.key === null) check()
    }
    window.addEventListener('storage', onStorage)
    check()
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  return changed
}
