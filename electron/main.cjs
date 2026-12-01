const { app, BrowserWindow, ipcMain, desktopCapturer, session, dialog, shell, screen } = require('electron')
const path = require('path')
const fs = require('fs/promises')
const settings = require('./settings.cjs')

const isDev = !app.isPackaged
let mainWindow = null
let widget = null
let widgetState = { phase: 'countdown', elapsed: 0, count: 5 }
let selectedSourceId = null

const webPrefs = {
  preload: path.join(__dirname, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
}

function loadApp(win, hash) {
  if (isDev) win.loadURL(`http://127.0.0.1:5173/${hash ? '#/' + hash : ''}`)
  else win.loadFile(path.join(__dirname, '../dist/index.html'), hash ? { hash: '/' + hash } : undefined)
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: '#0f1115',
    webPreferences: { ...webPrefs, backgroundThrottling: false }, // keep timers accurate while minimized
  })
  loadApp(mainWindow)
  mainWindow.on('closed', () => {
    mainWindow = null
    closeWidget()
  })
}

function createWidget() {
  if (widget) return
  const { workArea } = screen.getPrimaryDisplay()
  const w = 300
  const h = 64
  widget = new BrowserWindow({
    width: w,
    height: h,
    x: Math.round(workArea.x + (workArea.width - w) / 2),
    y: workArea.y + 12,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#14171d',
    webPreferences: { ...webPrefs, backgroundThrottling: false },
  })
  widget.setAlwaysOnTop(true, 'screen-saver')
  widget.setContentProtection(true) // hides the widget from screen capture on Windows
  loadApp(widget, 'widget')
  widget.webContents.on('did-finish-load', () => {
    widget?.webContents.send('widget-state', widgetState)
    widget?.show()
  })
  widget.on('closed', () => {
    widget = null
  })
}

function closeWidget() {
  if (widget && !widget.isDestroyed()) widget.close()
  widget = null
}

const SAVE_FILTERS = {
  mp4: { name: 'MP4 video', extensions: ['mp4'] },
  webm: { name: 'WebM video', extensions: ['webm'] },
}

// A file name (without extension) that Windows accepts.
function safeName(name) {
  const cleaned = String(name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 150)
  if (!cleaned) return 'Recording'
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) ? `${cleaned}_` : cleaned
}

// Writes without overwriting: "name.mp4", then "name (2).mp4", "name (3).mp4", ...
async function writeUnique(folder, base, ext, data) {
  await fs.mkdir(folder, { recursive: true })
  for (let i = 1; i < 1000; i++) {
    const filePath = path.join(folder, i === 1 ? `${base}.${ext}` : `${base} (${i}).${ext}`)
    try {
      await fs.writeFile(filePath, data, { flag: 'wx' })
      return filePath
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
  throw new Error(`Too many files named "${base}" in ${folder}`)
}

// Settings as the renderer sees them, plus the resolved save folder for display.
const settingsView = () => ({ ...settings.get(), saveFolderPath: settings.saveFolder() })

app.whenReady().then(async () => {
  await settings.load()

  // Lets the renderer call getDisplayMedia() with the source chosen in our own UI,
  // and captures system audio (WASAPI loopback) on Windows.
  session.defaultSession.setDisplayMediaRequestHandler(
    async (request, callback) => {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] })
      const source =
        sources.find((s) => s.id === selectedSourceId) ||
        sources.find((s) => s.id.startsWith('screen:'))
      if (!source) return callback({})
      callback({ video: source, ...(request.audioRequested && { audio: 'loopback' }) })
    },
    { useSystemPicker: false }
  )

  ipcMain.handle('get-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
    })
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnail: s.thumbnail.toDataURL(),
    }))
  })

  ipcMain.handle('select-source', (_e, id) => {
    selectedSourceId = id
  })

  // Widget: show it (and minimize the main window), or close it (and restore the main window)
  ipcMain.handle('show-widget', () => {
    widgetState = { phase: 'countdown', elapsed: 0, count: settings.get().countdown }
    createWidget()
    mainWindow?.minimize()
  })

  ipcMain.handle('hide-widget', () => {
    closeWidget()
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  // Main window -> widget (state: phase, elapsed, count)
  ipcMain.on('widget-update', (_e, state) => {
    widgetState = state
    if (widget && !widget.webContents.isLoading()) widget.webContents.send('widget-state', state)
  })

  // Widget -> main window (actions: 'pause' | 'stop' | 'cancel')
  ipcMain.on('widget-action', (_e, action) => {
    mainWindow?.webContents.send('widget-action', action)
  })

  // { format: 'mp4' | 'webm', name: file name without extension }
  ipcMain.handle('save-recording', async (_e, arrayBuffer, { format, name } = {}) => {
    const filter = SAVE_FILTERS[format] ?? SAVE_FILTERS.webm
    const ext = filter.extensions[0]
    const base = safeName(name)
    const folder = settings.saveFolder()
    const data = Buffer.from(arrayBuffer)

    let autoSaveFailed = false
    if (settings.get().autoSave) {
      try {
        return await writeUnique(folder, base, ext, data)
      } catch (e) {
        // Don't lose the recording: fall back to asking where to save it.
        console.error('Autosave failed:', e)
        autoSaveFailed = true
      }
    }

    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: autoSaveFailed ? `Couldn't save to ${folder}. Choose another place` : 'Save recording',
      defaultPath: path.join(folder, `${base}.${ext}`),
      filters: [filter],
    })
    if (canceled || !filePath) return null
    await fs.writeFile(filePath, data)
    return filePath
  })

  ipcMain.handle('show-in-folder', (_e, filePath) => shell.showItemInFolder(filePath))

  ipcMain.handle('get-settings', () => settingsView())
  ipcMain.handle('set-settings', (_e, patch) => {
    settings.update(patch)
    return settingsView()
  })
  ipcMain.handle('reset-settings', () => {
    settings.reset()
    return settingsView()
  })

  ipcMain.handle('choose-save-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose where recordings are saved',
      defaultPath: settings.saveFolder(),
      properties: ['openDirectory', 'createDirectory'],
    })
    if (!canceled && filePaths[0]) settings.update({ saveFolder: filePaths[0] })
    return settingsView()
  })

  ipcMain.handle('open-save-folder', async () => {
    const folder = settings.saveFolder()
    await fs.mkdir(folder, { recursive: true })
    const error = await shell.openPath(folder)
    if (error) throw new Error(error)
  })

  createMainWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})