import { useCallback, useEffect, useRef, useState } from 'react'

export const QUALITY_BITRATES = { low: 4_000_000, medium: 8_000_000, high: 16_000_000 }

// Settings live in the main process (settings.json). Returns null until loaded.
export function useSettings() {
  const [settings, setSettings] = useState(null)
  const latest = useRef(0)

  // Runs an IPC call that returns the full settings. Only the newest reply is applied,
  // so a slow older reply can't undo what the user typed since.
  const apply = useCallback(async (call) => {
    const id = ++latest.current
    const next = await call()
    if (id === latest.current) setSettings(next)
  }, [])

  useEffect(() => { apply(window.recorder.getSettings) }, [apply])

  const update = useCallback((patch) => {
    setSettings((s) => ({ ...s, ...patch })) // show the change right away
    return apply(() => window.recorder.setSettings(patch))
  }, [apply])

  return { settings, update, apply }
}

const pad = (n) => String(n).padStart(2, '0')

// Fills {date}, {time} and {source} in the file name template and removes
// characters Windows doesn't allow. Returns the name without extension.
export function buildFileName(template, { date = new Date(), source = 'Screen' } = {}) {
  const values = {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`,
    source: source.slice(0, 60),
  }
  const name = template
    .replace(/\{(date|time|source)\}/gi, (_, key) => values[key.toLowerCase()])
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .trim()
    .replace(/[. ]+$/, '')
  return name || 'Recording'
}
