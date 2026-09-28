import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'
import './settings.css'

// iOS Safari ignores viewport zoom limits; keep one-finger scrolling available.
const preventZoom = (event: Event) => event.preventDefault()
document.addEventListener('gesturestart', preventZoom, { passive: false })
document.addEventListener('gesturechange', preventZoom, { passive: false })

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
