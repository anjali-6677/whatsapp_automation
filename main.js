const { app, BrowserWindow, ipcMain, dialog } = require('electron');
// Reduce macOS occlusion/background throttling during automation
try {
  if (process.platform === 'darwin') {
    app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
    app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  } else {
    app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  }
} catch {}
const path = require('path');
const fs = require('fs');
const prompt = require('electron-prompt');
// whatsapp-web.js will be lazy-required at usage sites
const { randomUUID } = require('crypto');
const { ensureMacPermissions } = require('./macPermissions');

const isPortable = process.platform === 'win32' && !!process.env.PORTABLE_EXECUTABLE_DIR;
if (isPortable) {
    const portableDataDir = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'userdata');
    app.setPath('userData', portableDataDir);
}
let cleanNumbers;
try {
    cleanNumbers = require('./cleanNumbers');
} catch {
    cleanNumbers = require('./cleanData');
}
const { getPhoneField, normalizePhoneNumber } = cleanNumbers;
const { personalizeMessage } = require('./personalizeMessage');
const { getMappedValue, getMappedKey } = require('./getCompanyName');
const cleanData = require('./cleanData');
const resolveTargetJid = require('./resolveTargetJid');
const availabilityOnly = require('./availabilityOnly');
const { sanitizeClientId } = require('./helpers/sanitizeId');
const TemplateManager = require('./TemplateManager');
const AvailabilityCache = require('./AvailabilityCache');
const SendProgress = require('./SendProgress');
// Unify profile root with LocalAuth dataPath (no leading dot)
const SESSION_ROOT = path.join(getUserDataDir(), 'wwebjs_auth');

// Helper utilities (idempotent additions)
function exists(p){ try{ return p && fs.existsSync(p); } catch { return false; } }
// Normalize a header key for internal matching (trim, strip BOM/ZW, unify separators, lowercase)
function normalizeHeaderKey(k) {
    if (typeof k !== 'string') return '';
    const cleaned = k.replace(/^\uFEFF/, '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    return cleaned.toLowerCase().replace(/[\-\s]+/g, '_');
}
function attachNormalizedMap(row) {
    try {
        const norm = {};
        for (const [key, val] of Object.entries(row || {})) {
            const nk = normalizeHeaderKey(key);
            if (nk) norm[nk] = val;
        }
        Object.defineProperty(row, '__norm', { value: norm, enumerable: false });
    } catch {}
    return row;
}
function getUserDataDir() {
    try { return require('electron').app.getPath('userData'); } catch {}
    try { return require('@electron/remote').app.getPath('userData'); } catch {}
    const portable = process.env.PORTABLE_EXECUTABLE_DIR;
    return path.join(portable || process.cwd(), 'UserData');
}
function findExecutablePath() {
    const base = process.resourcesPath && path.join(process.resourcesPath, 'local-chromium');
    if (base && exists(base)) {
        try {
            const editions = fs.readdirSync(base).filter(d=>d.startsWith('win'));
            for (const ed of editions) {
                const exe = path.join(base, ed, 'chrome-win', 'chrome.exe');
                if (exists(exe)) return exe;
            }
        } catch {}
    }
    const PF    = process.env['PROGRAMFILES'] || 'C\\Program Files';
    const PFx86 = process.env['PROGRAMFILES(X86)'] || 'C\\Program Files (x86)';
    const LAPP  = process.env['LOCALAPPDATA'] || 'C\\Users\\%USERNAME%\\AppData\\Local';
    const candidates = [
        path.join(PF,   'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(PFx86,'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(LAPP, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(PF,   'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(PFx86,'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(LAPP, 'Google', 'Chrome', 'Application', 'chrome.exe')
    ];
    return candidates.find(exists) || null;
}

function resolveDeviceId() {
    const dir = app.getPath('userData');
    const file = path.join(dir, 'device-id.json');

    try {
        if (fs.existsSync(file)) {
            return JSON.parse(fs.readFileSync(file, 'utf8')).id;
        }
    } catch (_) {}

    const id = randomUUID();
    try { fs.writeFileSync(file, JSON.stringify({ id }), 'utf8'); } catch (_) {}
    return id;
}
let deviceId;

// WhatsApp ack codes
const ACK = { ERROR: -1, PENDING: 0, SERVER: 1, DEVICE: 2, READ: 3, PLAYED: 4 };

function normalizeJid(phoneRaw) {
    const s = String(phoneRaw).replace(/\D/g, '');
    return s.endsWith('@c.us') || s.endsWith('@g.us') ? s : `${s}@c.us`;
}

function getIdString(msg) {
    return (
        msg?.id?._serialized ||
        msg?._serialized ||
        msg?.id?.id ||                // some builds expose this
        msg?._data?.id?._serialized || // puppeteer data shape
        null
    );
}

/** Wait by message id */
function waitForAckById(client, idSerialized, timeoutMs = 20000) {
    return new Promise((resolve) => {
        const onAck = (m, ack) => {
            try {
                const mid = getIdString(m);
                if (mid && mid === idSerialized) {
                    client.off('message_ack', onAck);
                    resolve(ack);
                }
            } catch { /* no-op */ }
        };
        client.on('message_ack', onAck);
        setTimeout(() => { client.off('message_ack', onAck); resolve(ACK.PENDING); }, timeoutMs);
    });
}

/** Wait by remote JID (fallback when we don’t have a message id) */
function waitForAckByRemote(client, remoteJid, sinceEpochSec, timeoutMs = 20000) {
    return new Promise((resolve) => {
        const onAck = (m, ack) => {
            try {
                const to = m?._getChatId?._serialized || m?.id?.remote || m?._data?.id?.remote;
                const fromMe = m?.fromMe === true || m?._data?.id?.fromMe === true;
                const tsSec = typeof m?.timestamp === 'number' ? m.timestamp : 0; // wwebjs timestamp is seconds
                if (fromMe && to && to.includes(remoteJid) && tsSec >= sinceEpochSec) {
                    client.off('message_ack', onAck);
                    resolve(ack);
                }
            } catch { /* ignore */ }
        };
        client.on('message_ack', onAck);
        setTimeout(() => { client.off('message_ack', onAck); resolve(ACK.PENDING); }, timeoutMs);
    });
}

/** Unified send + ack with guards */
async function sendWithAck({ client, target, content, options, event, phoneRaw, timeoutMs = 20000 }) {
    const targetJid = normalizeJid(target);
    const t0Sec = Math.floor(Date.now() / 1000);

    // Use existing withRetry if present
    const _withRetry = typeof withRetry === 'function'
        ? withRetry
        : async (fn, tries = 3) => { let e; for (let i = 0; i < tries; i++) { try { return await fn(); } catch (err) { e = err; } } throw e; };

    // 1) Queue message
    let msg;
    try {
        msg = await _withRetry(() => client.sendMessage(targetJid, content, options), { tries: 10, baseDelayMs: 800 });
    } catch (e) {
        const m = String((e && e.message) || e);
        if (/Execution context was destroyed|Session closed|Target closed|Protocol error|Cannot find context|getChat|getChats|WWebJS|window\.Store|Evaluation failed|Cannot read properties of undefined/i.test(m)) {
            try { await waitForWWebReady(client, 45000); } catch {}
            try {
                msg = await _withRetry(() => client.sendMessage(targetJid, content, options), { tries: 10, baseDelayMs: 1000 });
            } catch (e2) {
                event?.sender?.send?.('log', `❌ Send error for ${phoneRaw}: ${e2.message || e2}`);
                return { sent: false, ack: ACK.ERROR };
            }
        } else {
            event?.sender?.send?.('log', `❌ Send error for ${phoneRaw}: ${m}`);
            return { sent: false, ack: ACK.ERROR };
        }
    }

    const idStr = getIdString(msg);
    event?.sender?.send?.('log', `📤 Queued to ${phoneRaw} (id ${idStr || 'n/a'})`);

    // 2) Wait for ACK (prefer id, else remote fallback)
    let ack;
    try {
        ack = idStr
            ? await waitForAckById(client, idStr, timeoutMs)
            : await waitForAckByRemote(client, targetJid, t0Sec, timeoutMs);
    } catch {
        ack = ACK.PENDING;
    }

    const ackText = { [-1]: 'ERROR', 0: 'PENDING', 1: 'SERVER', 2: 'DEVICE', 3: 'READ', 4: 'PLAYED' }[ack] || String(ack);
    if (ack >= ACK.SERVER) {
        event?.sender?.send?.('log', `✅ Server-ack (${ackText}) for ${phoneRaw}`);
        return { sent: true, ack };
    } else {
        event?.sender?.send?.('log', `❌ No server-ack (${ackText}) for ${phoneRaw}`);
        return { sent: false, ack };
    }
}

let mainWindow;
let stopRequested = false;
let currentClient = null;
let currentRunDir = null;
let profileName = 'default';
let browserChoice = 'chromium';
let browserExecPath = null;
let contactsRows = [];
let modes = { preview: false, checkOnly: false, throttleChecks: false, throttleMinMs: 250, throttleMaxMs: 750 };
let templateMgr, templates = [];
let availabilityCache;
let sendProgress;
let pauseUntilMs = 0; // pause end timestamp in ms, 0 = no pause
let splash; // splash window handle

process.on('unhandledRejection', (reason) => {
    const msg = (reason && reason.message) ? reason.message : String(reason);
    if (mainWindow?.webContents) mainWindow.webContents.send('log', `⚠️ UnhandledRejection: ${msg}`);
});

process.on('uncaughtException', (err) => {
    if (mainWindow?.webContents) mainWindow.webContents.send('log', `⚠️ UncaughtException: ${err.message}`);
});

function makeRunDir(baseDir) {
    const ts = Date.now();
    const dir = path.join(baseDir, `ExWhatsapp_${ts}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

// make backup in a specific destination folder
function backupFileTo(filePath, destDir) {
    const ext = path.extname(filePath);
    const base = path.basename(filePath, ext);
    const backupPath = path.join(destDir, `${base}_backup_${Date.now()}${ext}`);
    fs.copyFileSync(filePath, backupPath);
    return backupPath;
}

function backupFile(filePath) {
    const dir = path.dirname(filePath);
    const ext = path.extname(filePath);
    const base = path.basename(filePath, ext);
    const backupPath = path.join(dir, `${base}_backup_${Date.now()}${ext}`);
    fs.copyFileSync(filePath, backupPath);
    return backupPath;
}

function getChromePath() {
    switch (process.platform) {
        case 'win32':
            return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
        case 'darwin':
            return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
        default:
            return '/usr/bin/google-chrome';
    }
}

function listProfiles() {
    if (!fs.existsSync(SESSION_ROOT)) return [];
    return fs.readdirSync(SESSION_ROOT, { withFileTypes: true })
        .filter(d => d.isDirectory() && d.name.startsWith('session-'))
        .map(d => d.name.replace(/^session-+/i, ''))
        .sort();
}

async function selectProfile() {
    const profiles = listProfiles();
    if (profiles.length) {
        const { response } = await dialog.showMessageBox(mainWindow, {
            type: 'question',
            buttons: [...profiles, 'Create New'],
            title: 'Select Profile',
            message: 'Choose a WhatsApp profile to use'
        });
        if (response < profiles.length) {
            profileName = profiles[response];
            try { console.log('[profile] selected:', profileName); } catch {}
            return;
        }
    }
    const name = await prompt({
        title: 'Create Profile',
        label: 'Enter new profile name:',
        inputAttrs: { type: 'text' },
        type: 'input'
    }, mainWindow);
    profileName = sanitizeClientId(name);
    try { console.log('[profile] created & selected:', profileName); } catch {}
}

async function selectBrowser() {
    const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        buttons: ['Chromium', 'Google Chrome'],
        title: 'Browser Choice',
        message: 'Select browser for WhatsApp'
    });
    if (response === 1) {
        browserChoice = 'chrome';
        browserExecPath = getChromePath();
    } else {
        browserChoice = 'chromium';
        browserExecPath = null;
    }
}

function createSplash() {
    if (splash && !splash.isDestroyed()) return splash;
    splash = new BrowserWindow({
        width: 380, height: 240, frame: false, transparent: true,
        alwaysOnTop: true, resizable: false, show: true,
        backgroundColor: '#00000000'
    });
    splash.loadFile('splash.html');
    return splash;
}

function createMainWindow() {
    // Ensure fast first paint: create hidden, show on ready-to-show
    mainWindow = new BrowserWindow({
        width: 950,
        height: 850,
        show: false,
        backgroundColor: '#0e0e0e',
        paintWhenInitiallyHidden: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            devTools: true,
            partition: 'persist:main'
        }
    });
    if (!mainWindow._addedReadyToShowOnce) {
        mainWindow.once('ready-to-show', () => {
            try {
                if (splash && !splash.isDestroyed()) splash.destroy();
            } catch {}
            try { mainWindow.show(); } catch {}
        });
        mainWindow._addedReadyToShowOnce = true;
    }
    // Safety: if load fails, still recover and show the main window
    mainWindow.webContents.on('did-fail-load', () => {
        try { if (splash && !splash.isDestroyed()) splash.close(); } catch {}
        try { mainWindow.show(); } catch {}
    });
    mainWindow.setMenu(null);
    mainWindow.loadFile('index.html');
}

app.whenReady().then(async () => {
    // Show splash immediately; main window swaps in on first paint
    createSplash();
    createMainWindow();
    ensureMacPermissions();
    deviceId = resolveDeviceId();
    ipcMain.handle('device-id', () => deviceId);
    console.log('[appData]', app.getPath('userData'));

    // Defer heavier synchronous setup to next tick for faster first paint
    setImmediate(() => {
        try {
            templateMgr = new TemplateManager(app.getPath('userData'));
            templates = templateMgr.load();
            availabilityCache = new AvailabilityCache(app.getPath('userData'));
            sendProgress = new SendProgress(app.getPath('userData'));
        } catch {}
    });

    await selectProfile();
    await selectBrowser();
});

// Pause control IPC (non-breaking additions)
ipcMain.handle('pause:set', async (_e, minutes) => {
    const mins = Number(minutes);
    if (mins === -1) {
        pauseUntilMs = 0;
    } else {
        const m = Math.max(0, Number.isFinite(mins) ? mins : 0);
        pauseUntilMs = Date.now() + m * 60_000;
    }
    return { ok: true, until: pauseUntilMs };
});

ipcMain.handle('pause:clear', async () => {
    pauseUntilMs = 0;
    return { ok: true };
});

ipcMain.handle('select-file', async (event, type) => {
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: [{
            name: 'Files',
            extensions:
                type === 'excel'
                    ? ['xlsx', 'csv']
                    : type === 'pdf'
                    ? ['pdf']
                    : type === 'media'
                    ? ['png', 'jpg', 'jpeg', 'mp4', 'mov', 'avi']
                    : ['png', 'jpg', 'jpeg', 'webp']
        }]
    });
    if (result.canceled) {
        return null;
    }
    return result.filePaths[0];
});

// Multi-select variant for Excel/CSV
ipcMain.handle('select-files', async (event, type) => {
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile', 'multiSelections'],
        filters: [{
            name: 'Files',
            extensions: type === 'excel' ? ['xlsx', 'csv'] : ['xlsx', 'csv']
        }]
    });
    if (result.canceled) return [];
    return result.filePaths || [];
});

ipcMain.handle('clean-excel', async (event, excelPath, countryCode) => {
    try {
        const xlsx = require('xlsx'); // lazy load: heavy only when needed
        countryCode = String(countryCode).replace(/[^0-9]/g, '');
        const baseDir = path.dirname(excelPath);
        if (!currentRunDir) currentRunDir = makeRunDir(baseDir);

        const backup = backupFileTo(excelPath, currentRunDir);
        event.sender.send('log', `📂 Backup created: ${backup}`);
        event.sender.send('log', `📁 Run folder: ${currentRunDir}`);

        const wb = xlsx.readFile(excelPath);
        const sheetName = wb.SheetNames[0];
        const sheet = wb.Sheets[sheetName];
        const data = xlsx.utils.sheet_to_json(sheet, { defval: '' });

        const phonePossible = ['phone', 'phone number', 'mobile', 'mobile number', 'whatsapp'];
        let cleanedCount = 0;

        for (const row of data) {
            const phoneKey = getMappedKey(row, phonePossible);
            if (phoneKey) {
                const cleaned = normalizePhoneNumber(row[phoneKey], countryCode);
                row[phoneKey] = cleaned;
                row.phone = cleaned;
                if (cleaned) cleanedCount++;
            } else {
                row.phone = '';
            }
            row.companyName = getMappedValue(row, [
                'companyName',
                'company',
                'company name',
                'company_name',
                'company-name'
            ]);
            // Capture director_name using common aliases
            row.director_name = getMappedValue(row, [
                'director_name',
                'directorName',
                'director',
                'director-name',
                'director name'
            ]);
            row.Notes = getMappedValue(row, ['Notes', 'notes']);
        }

        contactsRows = data.map(r => {
            const enriched = {
                ...r,
                phone: (r.phone || '').toString().trim(),
                companyName: (r.companyName || '').toString().trim(),
                Notes: (r.Notes || '').toString().trim(),
                director_name: (r.director_name || '').toString().trim(),
            };
            return attachNormalizedMap(enriched);
        });

        const newSheet = xlsx.utils.json_to_sheet(data);
        wb.Sheets[sheetName] = newSheet;

        const cleanedCopy = path.join(
            currentRunDir,
            `${path.basename(excelPath, path.extname(excelPath))}_cleaned_${Date.now()}${path.extname(excelPath)}`
        );
        xlsx.writeFile(wb, cleanedCopy);
        event.sender.send('log', `✅ Cleaned file saved: ${cleanedCopy}`);

        return cleanedCount;
    } catch (err) {
        event.sender.send('log', `❌ Failed to clean file: ${err.message}`);
        return 0;
    }
});

ipcMain.handle('clean-data', async (event, filePath, white, black, prioritize) => {
    try {
        const baseDir = path.dirname(filePath);
        if (!currentRunDir) currentRunDir = makeRunDir(baseDir);
        const { summary, cleanedPath } = cleanData(filePath, white, black, prioritize, currentRunDir);
        event.sender.send('clean-data-summary', summary);
        return cleanedPath;
    } catch (err) {
        event.sender.send('log', `❌ Data cleaning failed: ${err.message}`);
        throw err;
    }
});

ipcMain.handle('load-cleaned-data', async (event, cleanedPath) => {
    try {
        const xlsx = require('xlsx'); // lazy load
        const wb = xlsx.readFile(cleanedPath);
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const data = xlsx.utils.sheet_to_json(sheet, { defval: '' });
        for (const row of data) {
            row.phone = getMappedValue(row, ['phone', 'phone number', 'mobile', 'mobile number', 'whatsapp']);
            row.companyName = getMappedValue(row, [
                'companyName',
                'company',
                'company name',
                'company_name',
                'company-name'
            ]);
            row.director_name = getMappedValue(row, [
                'director_name',
                'directorName',
                'director',
                'director-name',
                'director name'
            ]);
            row.Notes = getMappedValue(row, ['Notes', 'notes']);
        }
        contactsRows = data.map(r => {
            const enriched = {
                ...r,
                phone: (r.phone || '').toString().trim(),
                companyName: (r.companyName || '').toString().trim(),
                Notes: (r.Notes || '').toString().trim(),
                director_name: (r.director_name || '').toString().trim(),
            };
            return attachNormalizedMap(enriched);
        });
    } catch {}
    return cleanedPath;
});

ipcMain.handle('modes:set', (e, m) => {
    modes = { ...modes, ...m };
});

ipcMain.handle('templates:list', async () => templates);

ipcMain.handle('templates:save', async (_e, tpl) => {
    const idx = templates.findIndex(t => t.id === tpl.id || t.name === tpl.name);
    if (idx >= 0) templates[idx] = tpl; else templates.push(tpl);
    templateMgr.save(templates);
    BrowserWindow.getAllWindows().forEach(w => w.webContents.send('templates:updated', templates));
    return { ok: true, count: templates.length };
});

ipcMain.handle('templates:delete', async (_e, idOrName) => {
    templates = templates.filter(t => t.id !== idOrName && t.name !== idOrName);
    templateMgr.save(templates);
    BrowserWindow.getAllWindows().forEach(w => w.webContents.send('templates:updated', templates));
    return { ok: true, count: templates.length };
});

ipcMain.handle('cache:stats', async () => ({ total: Object.keys(availabilityCache?.data || {}).length }));

// Reset per-file send progress (non-breaking)
ipcMain.handle('progress:reset', async (_e, excelPath) => {
    try {
        if (!excelPath || !sendProgress) return { ok: false, message: 'No file selected.' };
        const id = sendProgress.datasetIdFor(excelPath);
        const done = sendProgress.clearDataset(id);
        return { ok: done, message: done ? 'Progress cleared.' : 'No existing progress for this file.' };
    } catch (e) {
        return { ok: false, message: e.message };
    }
});

ipcMain.on('stop-automation', async () => {
    stopRequested = true;
    if (currentClient) {
        try {
            currentClient.removeAllListeners();
            await currentClient.destroy();
        } catch (e) {
            if (mainWindow?.webContents) mainWindow.webContents.send('log', `⚠️ destroy() error: ${e.message}`);
        }
        currentClient = null;
    }
    if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('log', '⏹️ Stop requested.');
        mainWindow.webContents.send('automation-end');
    }
});

ipcMain.on(
    'start-automation',
    async (
        event,
        excelPath,
        pdfPath,
        mediaPath,
        messageText,
        minDelay,
        maxDelay,
        countryCode,
        sendLimit,
        resumeProgress,
        disableGpu
    ) => {
    stopRequested = false;

    sendLimit = parseInt(sendLimit, 10);
    if (isNaN(sendLimit) || sendLimit <= 0) sendLimit = null;

    const baseDir = Array.isArray(excelPath) ? path.dirname(excelPath[0]) : path.dirname(excelPath);
    currentRunDir = makeRunDir(baseDir);
    event.sender.send('log', `📁 Run folder: ${currentRunDir}`);
    event.sender.send('log', `🚦 Send limit for this run: ${sendLimit ? sendLimit : 'Unlimited'}`);

    if (currentClient) {
        try { currentClient.removeAllListeners(); await currentClient.destroy(); } catch {}
        currentClient = null;
    }

    if (!Array.isArray(excelPath)) {
        try {
            const originalCopy = path.join(currentRunDir, `source_${Date.now()}${path.extname(excelPath)}`);
            fs.copyFileSync(excelPath, originalCopy);
            event.sender.send('log', `📄 Source copied: ${originalCopy}`);
        } catch {}
    }

    // 🔁 per-run fresh state
  let results = [];
  let resultsMap = {};
  let noPhoneResults = [];
  let processedCount = 0;
  let successCount = 0;
  let limitReached = false;
  let consecutiveNotRegistered = 0;

    // Let the UI reset immediately
    event.sender.send('progress', 0, 0);

  const cc = String(countryCode).replace(/[^0-9]/g, '');
  const seen = new Set();
  const contacts = [];
  if (Array.isArray(excelPath)) {
      // Multi-file mode: build combined contacts from all selected files
      const xlsx = require('xlsx');
      for (const p of excelPath) {
          try {
              const wb = xlsx.readFile(p);
              const sheet = wb.Sheets[wb.SheetNames[0]];
              const data = xlsx.utils.sheet_to_json(sheet, { defval: '' });
              const dsId = (resumeProgress && sendProgress && sendProgress.datasetIdFor) ? sendProgress.datasetIdFor(p) : null;
              const category = path.basename(p, path.extname(p));
              // Backup in run folder
              try {
                  const b = backupFileTo(p, currentRunDir);
                  event.sender.send('log', `📂 Backup created: ${b}`);
              } catch {}
              for (const r of data) {
                  // Map fields similar to clean/load
                  r.phone = getMappedValue(r, ['phone', 'phone number', 'mobile', 'mobile number', 'whatsapp']);
                  r.companyName = getMappedValue(r, ['companyName','company','company name','company_name','company-name']);
                  r.director_name = getMappedValue(r, ['director_name','directorName','director','director-name','director name']);
                  r.Notes = getMappedValue(r, ['Notes','notes']);
                  const ph = getPhoneField(r);
                  const n = ph ? normalizePhoneNumber(ph, cc).replace(/\D/g, '') : '';
                  if (!n || seen.has(n)) continue;
                  // Skip if already sent for this dataset
                  if (resumeProgress && sendProgress && dsId && sendProgress.hasSent(dsId, n)) {
                      try { event.sender.send('log', `⏭️ Skipping ${n} (already sent previously in ${category})`); } catch {}
                      continue;
                  }
                  seen.add(n);
                  const enriched = attachNormalizedMap({
                      ...r,
                      phone: n,
                      companyName: (r.companyName || '').toString().trim(),
                      Notes: (r.Notes || '').toString().trim(),
                      director_name: (r.director_name || '').toString().trim(),
                      category,
                      __sourcePath: p,
                      __datasetId: dsId || undefined,
                  });
                  contacts.push(enriched);
              }
          } catch (e) {
              try { event.sender.send('log', `⚠️ Failed reading ${p}: ${e.message}`); } catch {}
          }
      }
  } else {
      // Single-file mode: keep existing flow from contactsRows
      const backup = backupFileTo(excelPath, currentRunDir);
      event.sender.send('log', `📂 Backup created: ${backup}`);
      const datasetId = (resumeProgress && sendProgress && typeof sendProgress.datasetIdFor === 'function') ? sendProgress.datasetIdFor(excelPath) : null;
      for (const c of contactsRows) {
        const ph = getPhoneField(c);
        const n = ph ? normalizePhoneNumber(ph, cc).replace(/[\D]/g, '') : '';
        if (!n || seen.has(n)) continue;
        seen.add(n);
        if (resumeProgress && sendProgress && datasetId && sendProgress.hasSent(datasetId, n)) {
          try { event.sender.send('log', `⏭️ Skipping ${n} (already sent previously)`); } catch {}
          continue;
        }
        contacts.push(c);
      }
  }

  // Now UI knows the real total, still 0 processed
  event.sender.send('progress', 0, contacts.length);
  try {
    if (resumeProgress && sendProgress) {
      if (Array.isArray(excelPath)) {
        // Aggregate info: sum all datasets
        const all = excelPath.map(p => sendProgress.countSent(sendProgress.datasetIdFor(p))).reduce((a,b)=>a+b,0);
        event.sender.send('log', `ℹ️ Progress: ${all} already sent across selected files; ${contacts.length} pending now.`);
      } else {
        const datasetId2 = sendProgress.datasetIdFor(excelPath);
        const prev = sendProgress.countSent(datasetId2);
        event.sender.send('log', `ℹ️ Progress: ${prev} already sent for this sheet; ${contacts.length} pending now.`);
      }
    }
  } catch {}

    const resultsPath = path.join(currentRunDir, 'results.json');
    let previous = { results: [] };
    if (fs.existsSync(resultsPath)) {
        try {
            previous = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
            if (Array.isArray(previous.results)) {
                for (const r of previous.results) {
                    const ph = getPhoneField(r);
                    if (ph) {
                        const norm = normalizePhoneNumber(ph, cc);
                        if (norm) resultsMap[norm] = r;
                    } else {
                        noPhoneResults.push(r);
                    }
                }
            }
            event.sender.send('log', 'ℹ️ Loaded previous results.');
        } catch (err) {
            event.sender.send('log', `⚠️ Failed to load previous results: ${err.message}`);
        }
    }
    availabilityCache.mergeFromFile(resultsPath);
  const NOT_ON_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  const clientId = sanitizeClientId(profileName);
  const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
  const authDir = path.join(getUserDataDir(), 'wwebjs_auth');
  try { fs.mkdirSync(authDir, { recursive: true }); } catch {}
  console.log('[wa] auth dir:', authDir);
  const auth = new LocalAuth({
      clientId,
      dataPath: authDir,
  });
  const puppeteerConfig = {
      headless: false,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling',
        '--disable-features=CalculateNativeWinOcclusion'
      ],
      protocolTimeout: 180000,
  };
  if (disableGpu) {
      try { event.sender.send('log', '[wa] GPU disabled for this run'); } catch {}
      puppeteerConfig.args.push('--disable-gpu', '--disable-software-rasterizer');
  }
  if (process.env.WHATSAPP_BROWSER_PATH) {
      puppeteerConfig.executablePath = process.env.WHATSAPP_BROWSER_PATH;
  } else if (browserChoice === 'chrome' && browserExecPath) {
      puppeteerConfig.executablePath = browserExecPath;
  }
  // Prefer packaged Chromium explicitly before generic fallback
  if (!puppeteerConfig.executablePath) {
      try {
          const getPackagedChromium = require('./helpers/getPackagedChromium');
          const packaged = getPackagedChromium();
          if (packaged) puppeteerConfig.executablePath = packaged;
      } catch {}
  }
  if (!puppeteerConfig.executablePath) {
      const execPath = findExecutablePath();
      if (execPath) puppeteerConfig.executablePath = execPath;
  }
  // Pre-clean any singleton locks in LocalAuth session dir to avoid chrome aborts
  try {
      const sessionDir = path.join(authDir, clientId ? `session-${clientId}` : 'session');
      fs.mkdirSync(sessionDir, { recursive: true });
      for (const f of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
          try { fs.rmSync(path.join(sessionDir, f), { force: true }); } catch {}
      }
  } catch {}
  // Optional: allow pinning a specific WhatsApp Web version via env
  const pinnedWebVersion = (process.env.WEB_VERSION || '').trim();
  // Optional: allow using a remote web cache via env WEB_ARCHIVE_URL (must include {version})
  const webArchiveUrl = (process.env.WEB_ARCHIVE_URL || '').trim();
  let webVersionConfig = {};
  if (webArchiveUrl) {
      webVersionConfig = { webVersion: pinnedWebVersion || undefined, webVersionCache: { type: 'remote', remotePath: webArchiveUrl, strict: false } };
  } else if (pinnedWebVersion) {
      // Use local cache; when version not present it will fetch live and persist
      webVersionConfig = { webVersion: pinnedWebVersion, webVersionCache: { type: 'local', strict: false } };
  } else {
      // Default to local cache with non-strict behavior
      webVersionConfig = { webVersionCache: { type: 'local', strict: false } };
  }

  // Optional: reset local web cache when env flag set
  if (String(process.env.RESET_WWEBJS_CACHE) === '1') {
      try {
          const candidates = [
              path.join(process.cwd(), '.wwebjs_cache'),
              path.join(getUserDataDir(), '.wwebjs_cache')
          ];
          for (const dir of candidates) {
              if (fs.existsSync(dir)) {
                  fs.rmSync(dir, { recursive: true, force: true });
              }
          }
          event?.sender?.send?.('log', '🧹 Cleared .wwebjs_cache by request');
      } catch (e) {
          event?.sender?.send?.('log', `⚠️ Failed to clear .wwebjs_cache: ${e.message}`);
      }
  }

  console.log('[wa] browser path:', puppeteerConfig.executablePath || 'puppeteer default');
  try { event.sender.send('log', `[wa] Profile: ${clientId}`); } catch {}
  try { event.sender.send('log', `[wa] Browser: ${puppeteerConfig.executablePath || 'puppeteer default'}`); } catch {}
  if (pinnedWebVersion) console.log('[wa] pinned webVersion:', pinnedWebVersion);
  if (webArchiveUrl) console.log('[wa] remote web cache:', webArchiveUrl);
  const client = new Client({
      authStrategy: auth,
      puppeteer: puppeteerConfig,
      ...webVersionConfig,
  });
  currentClient = client;

  client.removeAllListeners();
  client.on('authenticated', () => { try { event.sender.send('log', '[wa] authenticated'); } catch {} });
  client.on('auth_failure', (m) => { try { event.sender.send('log', `[wa] auth_failure: ${m || ''}`); } catch {} });
  let __lastState = null;
  client.on('change_state', (s) => {
      try {
          event.sender.send('log', `[wa] state: ${s}`);
          if (__lastState && __lastState !== 'CONNECTED' && s === 'CONNECTED') {
              event.sender.send('log', '[wa] reconnected');
          }
          __lastState = s;
      } catch {}
  });
  client.on('disconnected', (r) => { try { event.sender.send('log', `[wa] disconnected: ${r || ''}`); } catch {} });
  client.once('qr', () => event.sender.send('log', '⚠️ Scan QR Code in browser window'));

  let started = false;
  const startAutomationAfterReady = async () => {
      if (started) return; // guard against double-run
      started = true;
      event.sender.send('log', '✅ WhatsApp Client is ready.');
      // Ensure WWebJS payload is ready before first send to avoid getChat errors
      try {
          await waitForWWebReady(client, 60000);
          try { event.sender.send('log', '[wa] injection ready'); } catch {}
      } catch (e) {
          try { event.sender.send('log', `⚠️ injection still warming up: ${e.message}. Proceeding with guarded retries…`); } catch {}
      }
      for (const contact of contacts) {
            if (stopRequested) {
                event.sender.send('log', '⏹️ Automation stopped by user.');
                break;
            }
            // Cooperative pause between messages
            while (pauseUntilMs && Date.now() < pauseUntilMs && !stopRequested) {
                const remaining = Math.max(0, pauseUntilMs - Date.now());
                const m = Math.floor(remaining / 60000);
                const s = Math.floor((remaining / 1000) % 60);
                event.sender.send('log', `⏸ Paused • resumes in ${m}m ${s}s`);
                await sleep(500);
            }
            const personalizedMessage = messageText ? personalizeMessage(contact, messageText) : '';
            const phoneRaw = getPhoneField(contact);
            let sent = false;
            let lastAck = null;
            console.log('BEFORE NORMALIZATION:', phoneRaw);
            if (!phoneRaw) {
                event.sender.send('log', '⚠️ No phone number found, skipping');
                const res = { ...contact, personalizedMessage, whatsappAvailable: false, Status: 'No Number', checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
                noPhoneResults.push(res);
                results.push(res);
                processedCount++;
                event.sender.send('progress', processedCount, contacts.length);
                continue;
            }
            const phoneNorm = normalizePhoneNumber(phoneRaw, cc);
            console.log('NORMALIZED:', phoneNorm);
            if (!phoneNorm) {
                event.sender.send('log', `⚠️ Invalid phone format for ${phoneRaw}, skipping`);
                const res = { ...contact, personalizedMessage, whatsappAvailable: false, Status: 'Invalid Number', checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
                noPhoneResults.push(res);
                results.push(res);
                processedCount++;
                event.sender.send('progress', processedCount, contacts.length);
                continue;
            }
          const sanitized = phoneNorm.replace(/\D/g, '');
          const cachedCentral = availabilityCache.get(sanitized);
          if (cachedCentral && cachedCentral.whatsapp === false) {
              event.sender.send('log', `⏭️ Skipping ${phoneRaw} - WhatsApp not available`);
              const res = { ...contact, personalizedMessage, whatsappAvailable: false, Status: 'Not Registered', checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
              resultsMap[phoneNorm] = res;
              results.push(res);
              processedCount++;
              event.sender.send('progress', processedCount, contacts.length);
              availabilityCache.set(sanitized, { whatsapp: false, wid: cachedCentral.wid });
              // Throttle on non-registered if enabled
              if (modes.throttleChecks) {
                  consecutiveNotRegistered++;
                  const d = Math.max(0, Math.min(Number(modes.throttleMaxMs)||0, Number(modes.throttleMinMs)||0) === 0 ? 0 : Math.floor(Math.random() * (Math.max(modes.throttleMaxMs, modes.throttleMinMs) - Math.min(modes.throttleMaxMs, modes.throttleMinMs) + 1)) + Math.min(modes.throttleMaxMs, modes.throttleMinMs));
                  if (d > 0) { await sleep(d); }
                  if (consecutiveNotRegistered % 15 === 0) { await sleep(5000 + Math.floor(Math.random()*5000)); }
              }
              continue;
          }
          const prev = resultsMap[phoneNorm];
          if (!cachedCentral && prev && prev.whatsappAvailable === false && prev.checkedAt && (Date.now() - prev.checkedAt) < NOT_ON_TTL_MS) {
              event.sender.send('log', `⏭️ Skipping ${phoneRaw} - WhatsApp not available`);
              results.push(prev);
              processedCount++;
              event.sender.send('progress', processedCount, contacts.length);
              availabilityCache.set(sanitized, { whatsapp: false });
              if (modes.throttleChecks) {
                  consecutiveNotRegistered++;
                  const d = Math.max(0, Math.floor(Math.random() * (Math.max(modes.throttleMaxMs, modes.throttleMinMs) - Math.min(modes.throttleMaxMs, modes.throttleMinMs) + 1)) + Math.min(modes.throttleMaxMs, modes.throttleMinMs));
                  if (d > 0) { await sleep(d); }
                  if (consecutiveNotRegistered % 15 === 0) { await sleep(5000 + Math.floor(Math.random()*5000)); }
              }
              continue;
          }
          if (cc === '61' && !/^61?4\d{8}$/.test(sanitized)) {
              event.sender.send('log', `⏭️ Skipping ${phoneRaw} - likely landline`);
              const res = { ...contact, personalizedMessage, whatsappAvailable: false, Status: 'Likely Landline', checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
              resultsMap[phoneNorm] = res;
              results.push(res);
              processedCount++;
              event.sender.send('progress', processedCount, contacts.length);
              if (modes.throttleChecks) {
                  consecutiveNotRegistered++;
                  const d = Math.max(0, Math.floor(Math.random() * (Math.max(modes.throttleMaxMs, modes.throttleMinMs) - Math.min(modes.throttleMaxMs, modes.throttleMinMs) + 1)) + Math.min(modes.throttleMaxMs, modes.throttleMinMs));
                  if (d > 0) { await sleep(d); }
                  if (consecutiveNotRegistered % 15 === 0) { await sleep(5000 + Math.floor(Math.random()*5000)); }
              }
              continue;
          }
          try {
              if (modes.checkOnly) {
                  let whatsappAvailable;
                  const cached = availabilityCache.get(sanitized);
                  if (cached) {
                      whatsappAvailable = cached.whatsapp;
                  } else {
                      const jid = sanitized + '@c.us';
                      ({ whatsappAvailable } = await retryOnContextLost(client, () => availabilityOnly(client, jid), event, 'availability check'));
                  }
                  availabilityCache.set(sanitized, { whatsapp: whatsappAvailable });
                  const res = { ...contact, personalizedMessage, whatsappAvailable, Status: whatsappAvailable ? 'Registered' : 'Not Registered', sent: false, preview: modes.preview, checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
                  resultsMap[phoneNorm] = res;
                  results.push(res);
                  if (modes.throttleChecks && !whatsappAvailable) {
                      consecutiveNotRegistered++;
                      const d = Math.max(0, Math.floor(Math.random() * (Math.max(modes.throttleMaxMs, modes.throttleMinMs) - Math.min(modes.throttleMaxMs, modes.throttleMinMs) + 1)) + Math.min(modes.throttleMaxMs, modes.throttleMinMs));
                      if (d > 0) { await sleep(d); }
                      if (consecutiveNotRegistered % 15 === 0) { await sleep(5000 + Math.floor(Math.random()*5000)); }
                  } else if (whatsappAvailable) {
                      consecutiveNotRegistered = 0;
                  }
              } else {
                  const cached = availabilityCache.get(sanitized);
                  let isRegistered = false;
                  let widObj = null;
                  if (cached) {
                      isRegistered = !!cached.whatsapp;
                      if (cached.wid) widObj = { _serialized: cached.wid };
                  } else {
                      widObj = await retryOnContextLost(client, () => withRetry(() => client.getNumberId(sanitized), { tries: 12, baseDelayMs: 800 }), event, 'getNumberId');
                      isRegistered = Boolean(widObj);
                  }
                  availabilityCache.set(sanitized, { whatsapp: isRegistered, wid: widObj?._serialized });
                  event.sender.send('log', `ℹ️ WhatsApp check for ${phoneRaw}: ${isRegistered}`);
                  if (!isRegistered) {
                      event.sender.send('log', `⚠️ ${phoneRaw} not on WhatsApp`);
                      const res = { ...contact, personalizedMessage, whatsappAvailable: false, Status: 'Not Registered', sent: false, preview: modes.preview, checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
                      resultsMap[phoneNorm] = res;
                      results.push(res);
                      if (modes.throttleChecks) {
                          consecutiveNotRegistered++;
                          const d = Math.max(0, Math.floor(Math.random() * (Math.max(modes.throttleMaxMs, modes.throttleMinMs) - Math.min(modes.throttleMaxMs, modes.throttleMinMs) + 1)) + Math.min(modes.throttleMaxMs, modes.throttleMinMs));
                          if (d > 0) { await sleep(d); }
                          if (consecutiveNotRegistered % 15 === 0) { await sleep(5000 + Math.floor(Math.random()*5000)); }
                      }
                  } else {
                      const jid = widObj?._serialized || (sanitized + '@c.us');
                      let selfJid = await getSelfJidSafe(client, 10000);
                      if (modes.preview && !selfJid) {
                          try { event.sender.send('log', '⚠️ Preview skipped (self JID not ready); sending to contact.'); } catch {}
                      }
                      const targetJid = resolveTargetJid(modes.preview && !!selfJid, selfJid || jid, jid);
                      if (pdfPath) {
                          const pdf = MessageMedia.fromFilePath(pdfPath);
                          const { sent: ok, ack } = await sendWithAck({
                              client,
                              target: targetJid,
                              content: pdf,
                              options: personalizedMessage ? { caption: personalizedMessage } : undefined,
                              event,
                              phoneRaw
                          });
                          sent = ok;
                          lastAck = ack;
                      } else if (mediaPath) {
                          const media = MessageMedia.fromFilePath(mediaPath);
                          const { sent: ok, ack } = await sendWithAck({
                              client,
                              target: targetJid,
                              content: media,
                              options: personalizedMessage ? { caption: personalizedMessage } : undefined,
                              event,
                              phoneRaw
                          });
                          sent = ok;
                          lastAck = ack;
                      } else if (personalizedMessage) {
                          const { sent: ok, ack } = await sendWithAck({
                              client,
                              target: targetJid,
                              content: personalizedMessage,
                              options: undefined,
                              event,
                              phoneRaw
                          });
                          sent = ok;
                          lastAck = ack;
                      }
                      const res = { ...contact, personalizedMessage, whatsappAvailable: true, Status: sent ? 'Success' : 'No Server ACK', sent, preview: modes.preview, checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
                      resultsMap[phoneNorm] = res;
                      results.push(res);
                      consecutiveNotRegistered = 0;
                  }
              }
          } catch (err) {
              event.sender.send('log', `❌ Error checking ${phoneRaw}: ${err.message}`);
              const res = { ...contact, personalizedMessage, whatsappAvailable: null, Status: `Check Failed: ${err.message}`, sent: false, preview: modes.preview, checkedAt: Date.now(), ack: typeof lastAck === 'number' ? lastAck : null };
              resultsMap[phoneNorm] = res;
              results.push(res);
          }
          processedCount++;
          event.sender.send('progress', processedCount, contacts.length);
          if (!modes.checkOnly && sent) {
              successCount++;
              // Persist success for resume-next-batch feature (exclude preview mode)
              try {
                  if (resumeProgress && sendProgress && !modes.preview) {
                      const sanitizedDigits = String(sanitized || '').replace(/\D/g, '');
                      if (sanitizedDigits) {
                          const dsId = contact.__datasetId || sendProgress.datasetIdFor(excelPath);
                          sendProgress.markSent(dsId, sanitizedDigits, { path: contact.__sourcePath || excelPath });
                      }
                  }
              } catch {}
              if (sendLimit && successCount >= sendLimit) {
                  event.sender.send('log', `🚦 Send limit reached (${successCount}/${sendLimit}). Stopping this run.`);
                  limitReached = true;
                  break;
              }
              await delayRandom(minDelay, maxDelay, event);
          }
      }
        if (!stopRequested && !limitReached) {
            event.sender.send('log', '✅ All messages processed.');
        }
        const xlsx = require('xlsx'); // lazy load for result write
        const resultSheet = xlsx.utils.json_to_sheet(results);
        const resultWb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(resultWb, resultSheet, 'Results');
        const fileName = `result_${Date.now()}.xlsx`;
        const resultPath = path.join(currentRunDir, fileName);
        try {
            xlsx.writeFile(resultWb, resultPath);
            event.sender.send('log', `✅ Result file saved: ${resultPath}`);
        } catch (err) {
            event.sender.send('log', `❌ Failed to save results: ${err.message}`);
        }

        const finalResults = [...Object.values(resultsMap), ...noPhoneResults];
        try {
            fs.writeFileSync(resultsPath, JSON.stringify({ results: finalResults }, null, 2));
            event.sender.send('log', `✅ Persistent results saved: ${resultsPath}`);
        } catch (err) {
            event.sender.send('log', `❌ Failed to save persistent results: ${err.message}`);
        }
        event.sender.send('automation-end');

        try { await client.destroy(); } catch {}
        currentClient = null;
        currentRunDir = null;
    };
    client.once('ready', startAutomationAfterReady);
    // Small delay on macOS to avoid early race with injection
    if (process.platform === 'darwin') {
        try { await sleep(2000); } catch {}
    }
    client.initialize();
    // Only proceed after the official 'ready' event fires.
    // We intentionally avoid starting in CONNECTED-only fallback to prevent WWebJS getChats errors.
});

const delayRandom = require('./delayRandom');

function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

// Safe wrapper: guard getChats until injection finishes
async function safeGetChats(client) {
    try {
        const chats = await client.getChats();
        if (!Array.isArray(chats)) return [];
        return chats;
    } catch (err) {
        const m = String((err && err.message) || err);
        // Suppress noisy logs while injection is still warming up
        if (!/getChat|getChats|WWebJS|window\.Store|Evaluation failed|Cannot read properties of undefined/i.test(m)) {
            try { if (mainWindow?.webContents) mainWindow.webContents.send('log', `[wa] getChats failed: ${m}`); } catch {}
        }
        return null;
    }
}

// Wait for whatsapp-web.js injection to be available in the page
async function waitForWWebReady(client, timeoutMs = 120000) {
    const t0 = Date.now();
    let lastErr = null;
    while (Date.now() - t0 < timeoutMs) {
        let connected = false;
        try { connected = (await client.getState().catch(() => null)) === 'CONNECTED'; } catch {}
        if (!connected) { await sleep(300); continue; }
        // Try a few signals of readiness
        const chats = await safeGetChats(client);
        if (Array.isArray(chats)) {
            // If getChats no longer throws, injection is ready enough
            return true;
        }
        const self = await getSelfJidSafe(client, 500);
        if (self) return true;
        await sleep(300);
    }
    throw lastErr || new Error('wwebjs-injection-timeout');
}

// Resolve current user's JID safely (handles versions where info.me or info.wid)
async function getSelfJidSafe(client, timeoutMs = 10000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
        try {
            const info = client && client.info ? client.info : null;
            const v = (info && (info.wid || info.me)) || null;
            const jid = v && (v._serialized || v);
            if (jid) return jid;
        } catch {}
        await sleep(250);
    }
    return null;
}

// ---- WA ready with fallback (no AppleEvents required) ----
function waitForWAReady(client, timeoutMs = 45000) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const onReady = () => {
            if (settled) return;
            settled = true;
            clearTimeout(t);
            console.log('[wa] client ready');
            resolve();
        };
        client.once('ready', onReady);
        const t = setTimeout(async () => {
            if (settled) return;
            try {
                const state = await client.getState().catch(() => null);
                console.log('[wa] getState after timeout:', state);
                if (state === 'CONNECTED') {
                    settled = true;
                    console.warn('[wa] proceeding with CONNECTED state (ready not emitted)');
                    return resolve();
                }
            } catch {}
            settled = true;
            reject(new Error('wa-ready-timeout'));
        }, timeoutMs);
    });
}

async function withRetry(fn, { tries = 3, baseDelayMs = 600 } = {}) {
    let lastErr;
    for (let i = 0; i < tries; i++) {
        try {
            return await fn();
        } catch (err) {
            lastErr = err;
            const m = String((err && err.message) || err);
            if (/Execution context was destroyed|Session closed|Target closed|Protocol error|Cannot find context|WidFactory|navigation|getChat|WWebJS|window\.Store|Evaluation failed|Cannot read properties of undefined/i.test(m)) {
                await sleep(baseDelayMs * (i + 1));
                continue;
            }
            break;
        }
    }
    throw lastErr;
}

function isContextLostError(e) {
    const m = String((e && e.message) || e || '').toLowerCase();
    return (
        m.includes('execution context was destroyed') ||
        m.includes('session closed') ||
        m.includes('target closed') ||
        m.includes('protocol error') ||
        m.includes('cannot find context')
    );
}

async function retryOnContextLost(client, fn, event, label = 'operation') {
    try {
        return await fn();
    } catch (e) {
        if (isContextLostError(e)) {
            try { event?.sender?.send?.('log', `[wa] ${label} interrupted (${(e && e.message) || e}); re-waiting and retrying…`); } catch {}
            try { await waitForWWebReady(client, 60000); } catch {}
            return await fn();
        }
        throw e;
    }
}
