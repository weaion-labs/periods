import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AuthGate } from './components/AuthGate'
import { ConfirmProvider } from './components/ConfirmDialog'

// Lets phones install the app. It works the same without it.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfirmProvider>
      <AuthGate>{(session) => <App session={session} />}</AuthGate>
    </ConfirmProvider>
  </StrictMode>
)
