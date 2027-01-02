import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import './styles/app.css'
import { App } from './App'
import { repoDeckStore } from './data'
import { DEFAULT_REPOSITORY } from './data/repository/identity'
import { withDeckWrite } from './store/customDeckStore'
import { initBack } from './lib/back'
import { initTheme } from './lib/theme'

initTheme()
initBack()

function mount() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

// Persist the default source before the normal foreground sync lifecycle starts.
// No network is needed to initialize it; an existing cache is never overwritten.
if (navigator.locks) {
  void repoDeckStore.initializeDefault(DEFAULT_REPOSITORY, withDeckWrite)
    .catch(e => console.warn('Could not initialize Pishani Decks:', e))
    .finally(mount)
} else {
  mount()
}
