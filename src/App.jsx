import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AppWindow, Circle, FolderOpen, Mic, MicOff, Monitor, Pause, Play, RefreshCw,
  Settings as SettingsIcon, Square, Volume2, VolumeX,
} from 'lucide-react'
import { fmt } from './format'
import { QUALITY_BITRATES, buildFileName, useSettings } from './settings'
import './App.css'

const CANCELLED = Symbol('cancelled')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const MIME_TYPES = {
  mp4: ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'], // H.264 + AAC
  webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
}

// MP4 falls back to WebM if this build can't record MP4.
function pickMimeType(format) {
  const options = format === 'mp4' ? [...MIME_TYPES.mp4, ...MIME_TYPES.webm] : MIME_TYPES.webm
  return options.find((t) => MediaRecorder.isTypeSupported(t))
}

export default function App() {
  const navigate = useNavigate()
  const { settings, update } = useSettings()
  const [sources, setSources] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [status, setStatus] = useState('idle') // idle | countdown | recording | paused
  const [count, setCount] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [savedPath, setSavedPath] = useState(null)
  const [error, setError] = useState(null)

  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const streamsRef = useRef([])
  const audioCtxRef = useRef(null)
  const cancelRef = useRef(false)
  const handlersRef = useRef({})

  const refreshSources = useCallback(async () => {
    const list = await window.recorder.getSources()
    setSources(list)
    setSelectedId((cur) => cur ?? list.find((s) => s.type === 'screen')?.id ?? list[0]?.id ?? null)
  }, [])

  useEffect(() => {
    let active = true
    window.recorder.getSources().then((list) => {
      if (!active) return
      setSources(list)
      setSelectedId(list.find((s) => s.type === 'screen')?.id ?? list[0]?.id ?? null)
    })
    return () => { active = false }
  }, [])

  // Recording timer
  useEffect(() => {
    if (status !== 'recording') return
    const t = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(t)
  }, [status])

  // Keep the floating widget in sync
  useEffect(() => {
    if (status !== 'idle') window.recorder.setWidgetState({ phase: status, elapsed, count })
  }, [status, elapsed, count])

  const cleanup = () => {
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()))
    streamsRef.current = []
    audioCtxRef.current?.close()
    audioCtxRef.current = null
  }

  const start = async () => {
    const s = settings
    const sourceName = sources.find((src) => src.id === selectedId)?.name ?? 'Screen'
    setError(null)
    setSavedPath(null)
    cancelRef.current = false
    setCount(s.countdown)
    setStatus('countdown')
    try {
      await window.recorder.selectSource(selectedId)
      await window.recorder.showWidget() // minimizes this window, shows the floating widget

      for (let i = s.countdown; i > 0; i--) {
        setCount(i)
        await sleep(1000)
        if (cancelRef.current) throw CANCELLED
      }

      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: s.frameRate },
        audio: s.systemAudio,
      })
      const mic = s.microphone ? await navigator.mediaDevices.getUserMedia({ audio: true }) : null
      streamsRef.current = [display, mic].filter(Boolean)

      // Mix system audio + microphone into a single track.
      const tracks = [...display.getVideoTracks()]
      const withAudio = streamsRef.current.filter((s) => s.getAudioTracks().length)
      if (withAudio.length) {
        const ctx = new AudioContext()
        const dest = ctx.createMediaStreamDestination()
        withAudio.forEach((s) => ctx.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(dest))
        audioCtxRef.current = ctx
        tracks.push(...dest.stream.getAudioTracks())
      }

      const recorder = new MediaRecorder(new MediaStream(tracks), {
        mimeType: pickMimeType(s.format),
        videoBitsPerSecond: QUALITY_BITRATES[s.quality],
      })
      const container = recorder.mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'
      const startedAt = new Date()
      chunksRef.current = []
      recorder.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data)
      recorder.onstop = async () => {
        recorderRef.current = null
        const blob = new Blob(chunksRef.current, { type: `video/${container}` })
        cleanup()
        await window.recorder.hideWidget() // closes widget, restores this window
        setStatus('idle')
        try {
          const name = buildFileName(s.fileName, { date: startedAt, source: sourceName })
          setSavedPath(await window.recorder.saveRecording(await blob.arrayBuffer(), { format: container, name }))
        } catch (e) {
          setError(e.message)
        }
      }
      display.getVideoTracks()[0].onended = () => recorder.state !== 'inactive' && recorder.stop()

      recorder.start(1000)
      recorderRef.current = recorder
      setElapsed(0)
      setStatus('recording')
    } catch (e) {
      cleanup()
      setStatus('idle')
      await window.recorder.hideWidget()
      if (e !== CANCELLED) setError(e.message)
    }
  }

  const togglePause = () => {
    const r = recorderRef.current
    if (!r) return
    if (status === 'recording') { r.pause(); setStatus('paused') }
    else if (status === 'paused') { r.resume(); setStatus('recording') }
  }

  const stop = () => recorderRef.current?.stop()
  const cancel = () => { cancelRef.current = true }

  // Buttons on the floating widget call these
  useEffect(() => {
    handlersRef.current = { pause: togglePause, stop, cancel }
  })
  useEffect(() => window.recorder.onWidgetAction((a) => handlersRef.current[a]?.()), [])

  if (!settings) return null

  const idle = status === 'idle'

  return (
    <div className="app">
      <header>
        <h1>Screen Recorder</h1>
        <div className="controls">
          <button className="ghost" onClick={refreshSources} disabled={!idle} title="Refresh sources">
            <RefreshCw size={16} /> Refresh
          </button>
          <button className="ghost" onClick={() => navigate('/settings')} disabled={!idle} title="Settings">
            <SettingsIcon size={16} /> Settings
          </button>
        </div>
      </header>

      <main className="grid">
        {sources.map((s) => (
          <button
            key={s.id}
            className={`source ${s.id === selectedId ? 'selected' : ''}`}
            onClick={() => setSelectedId(s.id)}
            disabled={!idle}
          >
            <img src={s.thumbnail} alt="" />
            <span>{s.type === 'screen' ? <Monitor size={14} /> : <AppWindow size={14} />} {s.name}</span>
          </button>
        ))}
      </main>

      <footer>
        <div className="toggles">
          <button
            className={`toggle ${settings.systemAudio ? 'on' : ''}`}
            onClick={() => update({ systemAudio: !settings.systemAudio })}
            disabled={!idle}
          >
            {settings.systemAudio ? <Volume2 size={16} /> : <VolumeX size={16} />} System audio
          </button>
          <button
            className={`toggle ${settings.microphone ? 'on' : ''}`}
            onClick={() => update({ microphone: !settings.microphone })}
            disabled={!idle}
          >
            {settings.microphone ? <Mic size={16} /> : <MicOff size={16} />} Microphone
          </button>
          <div className="segmented" role="group" aria-label="Video format">
            {[['mp4', 'MP4'], ['webm', 'WebM']].map(([f, label]) => (
              <button
                key={f}
                className={`toggle ${settings.format === f ? 'on' : ''}`}
                aria-pressed={settings.format === f}
                onClick={() => update({ format: f })}
                disabled={!idle}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="timer">
          {(status === 'recording' || status === 'paused') && <span className={`dot ${status}`} />}
          {status === 'countdown' ? `Starting in ${count}…` : fmt(elapsed)}
        </div>

        <div className="controls">
          {idle ? (
            <button className="record" onClick={start} disabled={!selectedId}>
              <Circle size={16} fill="currentColor" /> Record
            </button>
          ) : status === 'countdown' ? (
            <button className="ghost" onClick={cancel}>Cancel</button>
          ) : (
            <>
              <button className="ghost" onClick={togglePause}>
                {status === 'paused' ? <Play size={16} /> : <Pause size={16} />}
                {status === 'paused' ? 'Resume' : 'Pause'}
              </button>
              <button className="stop" onClick={stop}><Square size={16} fill="currentColor" /> Stop</button>
            </>
          )}
        </div>
      </footer>

      {(savedPath || error) && (
        <div className={`toast ${error ? 'error' : ''}`}>
          {error ? error : (
            <>
              Saved: {savedPath}
              <button className="ghost" onClick={() => window.recorder.showInFolder(savedPath)}>
                <FolderOpen size={14} /> Show
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}