// App settings, persisted as JSON in the user data folder.
const { app } = require('electron')
const path = require('path')
const fs = require('fs/promises')

const DEFAULTS = {
  format: 'mp4', // mp4 | webm
  quality: 'medium', // low | medium | high (video bitrate)
  frameRate: 30,
  countdown: 5, // seconds before recording starts; 0 = off
  systemAudio: true,
  microphone: false,
  autoSave: false, // true: save straight to saveFolder; false: ask with a Save dialog
  saveFolder: '', // '' = the user's Videos folder
  fileName: 'Recording {date} {time}', // tokens: {date} {time} {source}
}

const CHOICES = {
  format: ['mp4', 'webm'],
  quality: ['low', 'medium', 'high'],
  frameRate: [30, 60],
  countdown: [0, 3, 5, 10],
}

const file = () => path.join(app.getPath('userData'), 'settings.json')
let current = { ...DEFAULTS }
let writing = Promise.resolve()

// Keeps only known keys with valid values.
function clean(patch) {
  const out = {}
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (!(key in DEFAULTS)) continue
    if (CHOICES[key]) {
      if (CHOICES[key].includes(value)) out[key] = value
    } else if (typeof DEFAULTS[key] === 'boolean') {
      if (typeof value === 'boolean') out[key] = value
    } else if (key === 'saveFolder') {
      if (value === '' || (typeof value === 'string' && path.isAbsolute(value))) out[key] = value
    } else if (key === 'fileName') {
      if (typeof value === 'string') out[key] = value.slice(0, 120)
    }
  }
  return out
}

function persist() {
  const json = JSON.stringify(current, null, 2)
  writing = writing
    .then(() => fs.writeFile(file(), json))
    .catch((e) => console.error('Could not save settings:', e))
}

async function load() {
  try {
    current = { ...DEFAULTS, ...clean(JSON.parse(await fs.readFile(file(), 'utf8'))) }
  } catch {
    current = { ...DEFAULTS } // first run or unreadable file
  }
}

const get = () => current
const saveFolder = () => current.saveFolder || app.getPath('videos')

function update(patch) {
  current = { ...current, ...clean(patch) }
  persist()
  return current
}

function reset() {
  current = { ...DEFAULTS }
  persist()
  return current
}

module.exports = { load, get, update, reset, saveFolder }
