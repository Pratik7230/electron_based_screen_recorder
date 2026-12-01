import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, FolderOpen, RotateCcw } from 'lucide-react'
import { buildFileName, useSettings } from './settings'
import './Settings.css'

const OPTIONS = {
  format: [['mp4', 'MP4'], ['webm', 'WebM']],
  quality: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']],
  frameRate: [[30, '30 fps'], [60, '60 fps']],
  countdown: [[0, 'Off'], [3, '3 s'], [5, '5 s'], [10, '10 s']],
}
const TOKENS = ['{date}', '{time}', '{source}']

function Segmented({ label, value, options, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} className={`toggle ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

function Switch({ label, checked, onChange }) {
  return (
    <button
      className={`switch ${checked ? 'on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    />
  )
}

function Row({ title, hint, stack, children }) {
  return (
    <div className={`row ${stack ? 'stack' : ''}`}>
      <div className="row-text">
        <div className="row-title">{title}</div>
        {hint && <div className="row-hint">{hint}</div>}
      </div>
      <div className="row-control">{children}</div>
    </div>
  )
}

export default function Settings() {
  const navigate = useNavigate()
  const { settings, update, apply } = useSettings()
  const [error, setError] = useState(null)

  if (!settings) return null

  const set = (key) => (value) => update({ [key]: value })
  const preview = `${buildFileName(settings.fileName, { source: 'Entire screen' })}.${settings.format}`

  const openFolder = () => window.recorder.openSaveFolder().catch((e) => setError(e.message))
  const reset = () => {
    if (window.confirm('Reset all settings to their defaults?')) apply(window.recorder.resetSettings)
  }

  return (
    <div className="settings">
      <header>
        <div className="title">
          <button className="ghost" onClick={() => navigate('/')}>
            <ArrowLeft size={16} /> Back
          </button>
          <h1>Settings</h1>
        </div>
      </header>

      <div className="settings-body">
        <div className="settings-inner">
          <section>
            <h2>Recording</h2>
            <div className="card">
              <Row title="Video format" hint="MP4 (H.264) plays almost everywhere. WebM (VP9) is an open format.">
                <Segmented label="Video format" value={settings.format} options={OPTIONS.format} onChange={set('format')} />
              </Row>
              <Row title="Quality" hint="Low 4 Mbps, Medium 8 Mbps, High 16 Mbps. Higher is sharper but makes bigger files.">
                <Segmented label="Quality" value={settings.quality} options={OPTIONS.quality} onChange={set('quality')} />
              </Row>
              <Row title="Frame rate" hint="60 fps is smoother for motion and games, but uses more CPU.">
                <Segmented label="Frame rate" value={settings.frameRate} options={OPTIONS.frameRate} onChange={set('frameRate')} />
              </Row>
              <Row title="Countdown" hint="Time to get ready before recording starts.">
                <Segmented label="Countdown" value={settings.countdown} options={OPTIONS.countdown} onChange={set('countdown')} />
              </Row>
            </div>
          </section>

          <section>
            <h2>Audio</h2>
            <div className="card">
              <Row title="System audio" hint="Record sound playing on this PC.">
                <Switch label="System audio" checked={settings.systemAudio} onChange={set('systemAudio')} />
              </Row>
              <Row title="Microphone" hint="Record your voice from the default microphone.">
                <Switch label="Microphone" checked={settings.microphone} onChange={set('microphone')} />
              </Row>
            </div>
          </section>

          <section>
            <h2>Saving</h2>
            <div className="card">
              <Row
                title="Save automatically"
                hint={settings.autoSave
                  ? 'Recordings are saved to the folder below as soon as you stop.'
                  : "You'll be asked where to save each recording and can rename it there."}
              >
                <Switch label="Save automatically" checked={settings.autoSave} onChange={set('autoSave')} />
              </Row>

              <Row title="Save folder" hint={settings.autoSave ? 'Where recordings are saved.' : 'Where the Save dialog opens.'} stack>
                <div className="path" title={settings.saveFolderPath}>{settings.saveFolderPath}</div>
                <button className="ghost" onClick={() => apply(window.recorder.chooseSaveFolder)}>Change…</button>
                <button className="ghost" onClick={openFolder}><FolderOpen size={14} /> Open</button>
                {settings.saveFolder && (
                  <button className="ghost" onClick={() => update({ saveFolder: '' })} title="Use the Videos folder">
                    <RotateCcw size={14} /> Default
                  </button>
                )}
              </Row>

              <Row
                title="File name"
                hint={settings.autoSave
                  ? 'Used for every recording. If the name is taken, (2), (3)… is added.'
                  : 'Suggested name in the Save dialog.'}
                stack
              >
                <div className="name-field">
                  <input
                    className="text-input"
                    value={settings.fileName}
                    maxLength={120}
                    spellCheck={false}
                    placeholder="Recording {date} {time}"
                    onChange={(e) => update({ fileName: e.target.value })}
                    aria-label="File name"
                  />
                  <div className="chips">
                    Insert:
                    {TOKENS.map((t) => (
                      <button key={t} className="chip" onClick={() => update({ fileName: `${settings.fileName} ${t}`.trim() })}>
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="preview">Preview: <strong>{preview}</strong></div>
                </div>
              </Row>
            </div>
          </section>

          <div className="settings-actions">
            <button className="ghost" onClick={reset}><RotateCcw size={14} /> Reset to defaults</button>
          </div>
        </div>
      </div>

      {error && <div className="toast error" onClick={() => setError(null)}>{error}</div>}
    </div>
  )
}
