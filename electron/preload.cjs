const { contextBridge, ipcRenderer } = require('electron')

const subscribe = (channel) => (cb) => {
  const handler = (_e, payload) => cb(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('recorder', {
  getSources: () => ipcRenderer.invoke('get-sources'),
  selectSource: (id) => ipcRenderer.invoke('select-source', id),
  saveRecording: (buffer, options) => ipcRenderer.invoke('save-recording', buffer, options),
  showInFolder: (filePath) => ipcRenderer.invoke('show-in-folder', filePath),

  // settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (patch) => ipcRenderer.invoke('set-settings', patch),
  resetSettings: () => ipcRenderer.invoke('reset-settings'),
  chooseSaveFolder: () => ipcRenderer.invoke('choose-save-folder'),
  openSaveFolder: () => ipcRenderer.invoke('open-save-folder'),

  // floating widget
  showWidget: () => ipcRenderer.invoke('show-widget'),
  hideWidget: () => ipcRenderer.invoke('hide-widget'),
  setWidgetState: (state) => ipcRenderer.send('widget-update', state),
  widgetAction: (action) => ipcRenderer.send('widget-action', action),
  onWidgetState: subscribe('widget-state'),
  onWidgetAction: subscribe('widget-action'),
})