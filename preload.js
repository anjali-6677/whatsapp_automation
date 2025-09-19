const { contextBridge, ipcRenderer } = require('electron');
console.log('✅ Preload script loaded');

contextBridge.exposeInMainWorld('electronAPI', {
    getDeviceId: () => ipcRenderer.invoke('device-id'),
    test: () => console.log('✅ electronAPI.test called'),
    selectFile: (type) => ipcRenderer.invoke('select-file', type),
    selectFiles: (type) => ipcRenderer.invoke('select-files', type),
    cleanExcel: (file, code) => ipcRenderer.invoke('clean-excel', file, code),
    cleanData: (file, white, black, prioritize) =>
        ipcRenderer.invoke('clean-data', file, white, black, prioritize),
    loadCleanedData: (path) => ipcRenderer.invoke('load-cleaned-data', path),
    setModes: (m) => ipcRenderer.invoke('modes:set', m),
    startAutomation: (
        excelPath,
        pdfPath,
        mediaPath,
        message,
        minDelay,
        maxDelay,
        countryCode,
        sendLimit,
        resumeProgress,
        disableGpu
    ) =>
        ipcRenderer.send(
            'start-automation',
            excelPath,
            pdfPath,
            mediaPath,
            message,
            minDelay,
            maxDelay,
            countryCode,
            sendLimit,
            resumeProgress,
            disableGpu
        ),
    onLog: (callback) => ipcRenderer.on('log', (event, log) => callback(log)),
    onProgress: (callback) => ipcRenderer.on('progress', (event, processed, total) => callback(processed, total)),
    stopAutomation: () => ipcRenderer.send('stop-automation'),
    onAutomationEnd: (callback) => ipcRenderer.on('automation-end', callback),
    onCleanSummary: (cb) => ipcRenderer.on('clean-data-summary', (e, s) => cb(s)),
    // Pause controls (non-breaking additions)
    setPause: (minutes) => ipcRenderer.invoke('pause:set', minutes),
    clearPause: () => ipcRenderer.invoke('pause:clear')
});

contextBridge.exposeInMainWorld('templates', {
  list: () => ipcRenderer.invoke('templates:list'),
  save: (tpl) => ipcRenderer.invoke('templates:save', tpl),
  remove: (idOrName) => ipcRenderer.invoke('templates:delete', idOrName),
  onUpdated: (cb) => ipcRenderer.on('templates:updated', (_e, payload) => cb(payload))
});

// Progress management
contextBridge.exposeInMainWorld('progress', {
  resetForFile: (excelPath) => ipcRenderer.invoke('progress:reset', excelPath)
});
