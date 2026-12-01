import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import Settings from './Settings.jsx'
import Widget from './Widget.jsx'

// The same bundle serves both windows: "#/widget" is the small floating control bar,
// everything else is the main window.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/widget" element={<Widget />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<App />} />
      </Routes>
    </HashRouter>
  </StrictMode>,
)
