const { contextBridge, ipcRenderer } = require('electron');
const { machineId, machineIdSync } = require('node-machine-id');
console.log('✅ Preload script loaded');

let cachedId;
async function resolveMachineId() {
    if (cachedId) return cachedId;
    try {
        cachedId = machineIdSync({ original: true });
    } catch {
        try {
            cachedId = await machineId({ original: true });
        } catch (err) {
            console.warn('Failed to obtain machine ID', err);
            cachedId = null;
        }
    }
    return cachedId;
}

resolveMachineId();

contextBridge.exposeInMainWorld('electronAPI', {
    getMachineId: resolveMachineId,
    test: () => console.log('✅ electronAPI.test called'),
    selectFile: (type) => ipcRenderer.invoke('select-file', type),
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
        sendLimit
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
            sendLimit
        ),
    onLog: (callback) => ipcRenderer.on('log', (event, log) => callback(log)),
    onProgress: (callback) => ipcRenderer.on('progress', (event, processed, total) => callback(processed, total)),
    stopAutomation: () => ipcRenderer.send('stop-automation'),
    onAutomationEnd: (callback) => ipcRenderer.on('automation-end', callback),
    onCleanSummary: (cb) => ipcRenderer.on('clean-data-summary', (e, s) => cb(s))
});

contextBridge.exposeInMainWorld('templates', {
  list: () => ipcRenderer.invoke('templates:list'),
  save: (tpl) => ipcRenderer.invoke('templates:save', tpl),
  remove: (idOrName) => ipcRenderer.invoke('templates:delete', idOrName),
  onUpdated: (cb) => ipcRenderer.on('templates:updated', (_e, payload) => cb(payload))
});
