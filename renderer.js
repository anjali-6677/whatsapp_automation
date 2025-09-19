console.log('✅ Renderer loaded');
if (!window.electronAPI) {
    console.warn('⚠️ electronAPI not available');
}

const licenseInput = document.getElementById('licenseKey');
const licenseOverlay = document.getElementById('licenseOverlay');
const licenseErrorMsg = document.getElementById('licenseErrorMsg');
const licenseCloseBtn = document.getElementById('licenseCloseBtn');
const toggleLicense = document.getElementById('toggleLicense');
const licenseStatus = document.getElementById('licenseStatus');
const validateLicenseBtn = document.getElementById('validateLicenseBtn');
const VALIDATE_URL = 'https://wa-automation-api.flutebyte.in/validate';

const selectPDF = document.getElementById('selectPDF');
const selectMedia = document.getElementById('selectMedia');
const startButton = document.getElementById('startButton');
const stopButton = document.getElementById('stopButton');
const logOutput = document.getElementById('logOutput');
const progressBar = document.getElementById('progressBar');
const progressText = document.getElementById('progressText');
const etaText = document.getElementById('etaText');
const sendLimitInput = document.getElementById('sendLimit');
const toggleCleaner = document.getElementById('toggleCleaner');
const cleanerSection = document.getElementById('dataCleanerSection');
const cleanSelect = document.getElementById('cleanSelect');
const whitelistInput = document.getElementById('whitelist');
const blacklistInput = document.getElementById('blacklist');
const prioritizeCheckbox = document.getElementById('prioritizeWhitelist');
const cleanButton = document.getElementById('cleanButton');
const cleanSummary = document.getElementById('cleanSummary');
const loadCleaned = document.getElementById('loadCleaned');
const dropZone = document.getElementById('dropZone');
const themeSwitch = document.getElementById('themeSwitch');
const previewCheckbox = document.getElementById('previewMode');
const checkOnlyCheckbox = document.getElementById('checkOnlyMode');
const templateSelect = document.getElementById('templateSelect');
const reloadBtn = document.getElementById('reloadTemplates');
const messageBox = document.getElementById('message');
const templateNameInput = document.getElementById('templateName');
const saveNewBtn = document.getElementById('saveTemplateNew');
const saveUpdateBtn = document.getElementById('saveTemplateUpdate');
const deleteBtn = document.getElementById('deleteTemplate');
let templateList = [];
let excelPath = '', pdfPath = '', mediaPath = '', countryCode = '';
let excelPaths = [];
let cleanFilePath = '', cleanedPath = '';
let cleanerInitialized = false;

// ==== Pause State (non-breaking) ====
let pauseUntil = 0;          // epoch ms; 0 = not paused
let countdownTimerId = null; // interval handle

const sleep = (ms) => new Promise(res => setTimeout(res, ms));

function formatRemaining(ms) {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}m ${r}s`;
}

function showCountdown(remainingMs) {
  const el = document.getElementById('pauseCountdown');
  if (!el) return;
  el.style.display = 'block';
  el.textContent = `Paused • resumes in ${formatRemaining(remainingMs)}`;
}

function hideCountdown() {
  const el = document.getElementById('pauseCountdown');
  if (!el) return;
  el.style.display = 'none';
  el.textContent = '';
}

function showResumeButton() {
  const b = document.getElementById('resumeNowBtn');
  if (b) b.style.display = 'block';
}

function hideResumeButton() {
  const b = document.getElementById('resumeNowBtn');
  if (b) b.style.display = 'none';
}

function clearPauseNow() {
  pauseUntil = 0;
  if (countdownTimerId) { clearInterval(countdownTimerId); countdownTimerId = null; }
  hideCountdown();
  hideResumeButton();
  window.electronAPI?.clearPause?.();
}

function applyPause(minutes) {
  // -1 means no pause at all
  if (Number(minutes) === -1) {
    clearPauseNow();
    return;
  }

  const mins = Math.max(0, Number(minutes) || 0);
  pauseUntil = Date.now() + mins * 60_000;
  window.electronAPI?.setPause?.(mins);

  if (countdownTimerId) clearInterval(countdownTimerId);
  countdownTimerId = setInterval(() => {
    const remaining = pauseUntil - Date.now();
    if (remaining <= 0) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
      hideCountdown();
      hideResumeButton();
    } else {
      showCountdown(remaining);
      showResumeButton();
    }
  }, 250);

  showCountdown(pauseUntil - Date.now());
  showResumeButton();
}

// Cooperative wait (used only if a renderer loop needs it)
async function waitIfPaused() {
  while (pauseUntil && Date.now() < pauseUntil) {
    showCountdown(pauseUntil - Date.now());
    await sleep(500);
  }
  hideCountdown();
  hideResumeButton();
}

// ====== New Pause Mode State (non-breaking) ======
let pauseMode = 'manual'; // 'manual' | 'auto'
let successCount = 0;     // resets per run

// Defaults; synced from UI at runtime
let autoSuccessInterval = 25; // after how many successes to auto-pause
let autoPauseMin = 2;         // minutes
let autoPauseMax = 5;         // minutes

function getRandomInt(min, max) {
  min = Math.ceil(min);
  max = Math.floor(max);
  return Math.floor(Math.random() * (max - min + 1)) + min; // inclusive
}

// Call after incrementing successCount (only for success)
function scheduleAutoPauseIfNeeded() {
  if (pauseMode !== 'auto') return;
  if (!autoSuccessInterval || autoSuccessInterval < 1) return;
  if (successCount > 0 && successCount % autoSuccessInterval === 0) {
    const a = Math.max(1, Number(autoPauseMin) || 1);
    const b = Math.max(1, Number(autoPauseMax) || 1);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const minutes = getRandomInt(lo, hi);
    // Optional log in UI
    try { logOutput.textContent += `Auto-pausing for ${minutes} minute(s) after ${successCount} successes…\n`; } catch {}
    applyPause(minutes); // use existing countdown + resume behavior
  }
}

function showLicenseError(msg) {
    licenseOverlay.style.display = 'flex';
    if (msg && licenseErrorMsg) licenseErrorMsg.textContent = msg;
    setLicenseStatus(msg || 'License validation failed', 'error');
}

function hideLicenseError() {
    licenseOverlay.style.display = 'none';
}

function setLicenseStatus(text = '', type = '') {
    if (licenseStatus) {
        licenseStatus.textContent = text;
        licenseStatus.className = 'license-status' + (type ? ` ${type}` : '');
    }
}

let skipNextValidation = false;
licenseCloseBtn?.addEventListener('click', () => {
    hideLicenseError();
    skipNextValidation = true;
    licenseInput.focus();
});

toggleLicense?.addEventListener('click', () => {
    const isHidden = licenseInput.type === 'password';
    licenseInput.type = isHidden ? 'text' : 'password';
    toggleLicense.textContent = isHidden ? '🙈' : '👁️';
});

async function getDeviceId() {
    const getId = window.electronAPI?.getDeviceId;
    return getId ? await getId() : null;
}

async function validateLicense() {
    const key = (licenseInput.value || '').trim();
    if (!key) {
        setLicenseStatus('');
        return false;
    }
    setLicenseStatus('Validating license...', 'pending');

    const deviceId = await getDeviceId();
    if (!deviceId) {
        setLicenseStatus('Unable to prepare device ID', 'error');
        licenseValidated = false;
        return false;
    }

    localStorage.setItem('licenseKey', key);
    try {
        const res = await fetch(VALIDATE_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ product_key: key, device_id: deviceId })
        });
        const data = await res.json().catch(() => ({}));
        const ok = res.ok && (data === true || data.valid === true || data.success === true);
        if (!ok) {
            showLicenseError(data.error || 'License validation failed');
            licenseValidated = false;
        } else {
            hideLicenseError();
            setLicenseStatus('License key valid', 'success');
            licenseValidated = true;
        }
        return ok;
    } catch (err) {
        const msg = err.message || 'License validation failed';
        showLicenseError(msg);
        licenseValidated = false;
        return false;
    }
}

let licenseValidated = false;
const storedKey = localStorage.getItem('licenseKey');
if (storedKey) {
    licenseInput.value = storedKey;
}
licenseInput.addEventListener('input', () => {
    licenseValidated = false;
    setLicenseStatus('');
});
document.addEventListener('focusin', (e) => {
    if (skipNextValidation) {
        skipNextValidation = false;
        return;
    }
    if (e.target !== licenseInput && !licenseValidated && licenseInput.value.trim()) {
        validateLicense();
    }
});

validateLicenseBtn?.addEventListener('click', () => {
    validateLicense();
});

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeSwitch.checked = theme === 'dark';
}

const storedTheme = localStorage.getItem('theme');
if (storedTheme) {
    applyTheme(storedTheme);
} else {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
}

themeSwitch.addEventListener('change', () => {
    const theme = themeSwitch.checked ? 'dark' : 'light';
    applyTheme(theme);
    localStorage.setItem('theme', theme);
});

const savedLimit = localStorage.getItem('sendLimit');
if (savedLimit) {
    sendLimitInput.value = savedLimit;
}

function updateModes() {
    const throttleToggle = document.getElementById('throttleChecks');
    const throttleMin = document.getElementById('throttleMinMs');
    const throttleMax = document.getElementById('throttleMaxMs');
    const enabled = !!throttleToggle?.checked;
    const minMs = Math.max(0, parseInt(throttleMin?.value || '250', 10) || 250);
    const maxMs = Math.max(minMs, parseInt(throttleMax?.value || String(minMs), 10) || minMs);
    window.electronAPI.setModes({
        preview: previewCheckbox.checked,
        checkOnly: checkOnlyCheckbox.checked,
        throttleChecks: enabled,
        throttleMinMs: minMs,
        throttleMaxMs: maxMs,
    });
}
previewCheckbox.addEventListener('change', updateModes);
checkOnlyCheckbox.addEventListener('change', updateModes);
updateModes();

// Throttle controls UI behavior
const throttleToggle = document.getElementById('throttleChecks');
const throttleControls = document.getElementById('throttleControls');
function refreshThrottleUI() {
  if (!throttleToggle || !throttleControls) return;
  const on = !!throttleToggle.checked;
  throttleControls.style.display = on ? 'flex' : 'none';
}
throttleToggle?.addEventListener('change', () => { refreshThrottleUI(); updateModes(); });
document.getElementById('throttleMinMs')?.addEventListener('input', updateModes);
document.getElementById('throttleMaxMs')?.addEventListener('input', updateModes);
refreshThrottleUI();

function genId(name='tpl') {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}-${Date.now()}`;
}

async function populateTemplates() {
  if (!window.templates) return;
  try {
    templateList = await window.templates.list();
  } catch (err) {
    console.error('Template list failed', err);
    templateList = [];
  }
  const prev = templateSelect.value;
  templateSelect.innerHTML = '<option value="">— Select a template —</option>';
  templateList.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.id || t.name;
    opt.textContent = t.name;
    opt.dataset.body = t.body || t.text || '';
    templateSelect.appendChild(opt);
  });
  if ([...templateSelect.options].some(o => o.value === prev)) templateSelect.value = prev;
  updateButtonsState();
}

function updateButtonsState() {
  const hasSel = !!templateSelect.value;
  saveUpdateBtn.disabled = !hasSel;
  deleteBtn.disabled     = !hasSel;
}

templateSelect?.addEventListener('change', () => {
  const sel = templateSelect.selectedOptions[0];
  if (!sel) { updateButtonsState(); return; }
  messageBox.value = sel.dataset.body || '';
  templateNameInput.value = sel.textContent.trim();
  updateButtonsState();
  messageBox.dispatchEvent(new Event('input'));
});

saveNewBtn?.addEventListener('click', async () => {
  if (!window.templates?.save) return alert('Templates unavailable.');
  const name = (templateNameInput.value || '').trim();
  const body = (messageBox.value || '').trim();
  if (!name) return alert('Enter a template name.');
  if (!body) return alert('Message box is empty.');

  const tpl = { id: genId(name), name, body };
  const res = await window.templates.save(tpl);
  if (res?.ok) {
    await populateTemplates();
    const found = [...templateSelect.options].find(o => (o.value === tpl.id || o.textContent === name));
    if (found) templateSelect.value = found.value;
    updateButtonsState();
  } else {
    alert('Failed to save template.');
  }
});

saveUpdateBtn?.addEventListener('click', async () => {
  if (!window.templates?.save) return alert('Templates unavailable.');
  const sel = templateSelect.selectedOptions[0];
  if (!sel) return;
  const idOrName = sel.value;
  const name = (templateNameInput.value || sel.textContent).trim();
  const body = (messageBox.value || '').trim();
  if (!name) return alert('Enter a template name.');
  if (!body) return alert('Message box is empty.');

  const existing = templateList.find(t => (t.id === idOrName || t.name === idOrName));
  const tpl = { id: existing?.id || genId(name), name, body };

  const res = await window.templates.save(tpl);
  if (res?.ok) {
    await populateTemplates();
    const found = [...templateSelect.options].find(o => (o.value === tpl.id || o.textContent === name));
    if (found) templateSelect.value = found.value;
    updateButtonsState();
  } else {
    alert('Failed to update template.');
  }
});

deleteBtn?.addEventListener('click', async () => {
  if (!window.templates?.remove) return alert('Templates unavailable.');
  const sel = templateSelect.selectedOptions[0];
  if (!sel) return;
  if (!confirm('Delete this template?')) return;
  const idOrName = sel.value;
  const res = await window.templates.remove(idOrName);
  if (res?.ok) {
    templateNameInput.value = '';
    await populateTemplates();
  } else {
    alert('Failed to delete template.');
  }
});

reloadBtn?.addEventListener('click', () => populateTemplates());
window.templates?.onUpdated?.(populateTemplates);
document.addEventListener('DOMContentLoaded', () => populateTemplates());

// Pause controls init (idempotent)
document.addEventListener('DOMContentLoaded', () => {
  const pauseBtn = document.getElementById('pauseBtn');
  const pauseInput = document.getElementById('pauseMinutes');
  const resumeBtn = document.getElementById('resumeNowBtn');

  if (pauseBtn && pauseInput) {
    pauseBtn.addEventListener('click', () => {
      const val = parseInt(pauseInput.value, 10);
      applyPause(isNaN(val) ? -1 : val);
    });
    pauseInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = parseInt(pauseInput.value, 10);
        applyPause(isNaN(val) ? -1 : val);
      }
    });
  }

  if (resumeBtn) {
    resumeBtn.addEventListener('click', clearPauseNow);
  }

  // Optional: Ctrl/Cmd+R while paused resumes instead of reloading
  document.addEventListener('keydown', (e) => {
    const isMac = navigator.platform.toUpperCase().includes('MAC');
    const mod = isMac ? e.metaKey : e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'r') {
      if (pauseUntil && Date.now() < pauseUntil) {
        e.preventDefault();
        clearPauseNow();
      }
    }
  });

  // Pause mode wiring (idempotent)
  const $ = (id) => document.getElementById(id);
  const modeManual = $('pauseModeManual');
  const modeAuto   = $('pauseModeAuto');
  const autoCfg    = $('autoPauseConfig');

  const syncAutoValues = () => {
    autoSuccessInterval = Math.max(1, parseInt($('autoSuccessInterval')?.value ?? '25', 10) || 25);
    autoPauseMin        = Math.max(1, parseInt($('autoPauseMin')?.value ?? '2', 10) || 2);
    autoPauseMax        = Math.max(1, parseInt($('autoPauseMax')?.value ?? '5', 10) || 5);
  };

  if (modeManual && modeAuto && autoCfg) {
    modeManual.addEventListener('change', () => {
      if (modeManual.checked) {
        pauseMode = 'manual';
        autoCfg.style.display = 'none';
      }
    });

    modeAuto.addEventListener('change', () => {
      if (modeAuto.checked) {
        pauseMode = 'auto';
        autoCfg.style.display = 'flex';
        syncAutoValues();
      }
    });

    ['autoSuccessInterval','autoPauseMin','autoPauseMax'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('input', syncAutoValues);
    });
  }
});

document.addEventListener('keydown', (e) => {
  const meta = e.ctrlKey || e.metaKey;
  if (meta && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (templateSelect.value) {
      saveUpdateBtn.click();
    } else {
      saveNewBtn.click();
    }
  }
});

function resetProgressUI(total = 0) {
    progressBar.value = 0;
    progressText.textContent = total
        ? `Progress: 0 / ${total} (0%)`
        : `Progress: 0 / 0 (0%)`;
    etaText.style.display = 'none';
    etaText.textContent = 'ETA: —';
}

let __progressState = { startTs: 0, total: 0, completed: 0, emaRate: 0, lastTs: 0 };

function startProgress(total) {
    __progressState = {
        startTs: Date.now(),
        total,
        completed: 0,
        emaRate: 0,
        lastTs: Date.now(),
    };
    resetProgressUI(total);
    etaText.style.display = 'block';
}

function formatETA(sec) {
    const s = Math.max(0, Math.round(sec));
    if (s >= 3600) {
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        return `${h}h ${m}m`;
    }
    if (s >= 60) {
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${m}m ${r}s`;
    }
    return `${s}s`;
}

function tickProgress(completed) {
    const s = __progressState;
    if (!s.startTs || !s.total) return;
    const now = Date.now();
    const deltaItems = completed - s.completed;
    const deltaTime = (now - s.lastTs) / 1000;
    const instantRate = deltaTime > 0 ? deltaItems / deltaTime : 0;
    const alpha = 0.2;
    s.emaRate = s.emaRate ? alpha * instantRate + (1 - alpha) * s.emaRate : instantRate;
    s.completed = completed;
    s.lastTs = now;
    const percent = s.total ? Math.min(Math.round((completed / s.total) * 100), 100) : 0;
    progressBar.value = percent;
    progressText.textContent = `Progress: ${completed} / ${s.total} (${percent}%)`;
    let etaDisplay = '—';
    if (completed >= s.total) {
        etaDisplay = 'done';
    } else if (s.emaRate > 0) {
        const remaining = s.total - completed;
        const etaSec = remaining / Math.max(s.emaRate, 0.01);
        etaDisplay = formatETA(etaSec);
    }
    etaText.textContent = `ETA: ${etaDisplay}`;
}

window.startProgress = startProgress;
window.tickProgress = tickProgress;


function initDataCleaner() {
    if (cleanerInitialized) return;
    cleanerInitialized = true;

    cleanSelect.addEventListener('click', async () => {
        cleanFilePath = await window.electronAPI.selectFile('excel');
        if (!cleanFilePath) return;
        document.getElementById('cleanFilePath').innerText = cleanFilePath;
    });

    cleanButton.addEventListener('click', async () => {
        if (!cleanFilePath) { alert('Select file first'); return; }
        const white = whitelistInput.value.split(',').map(s => s.trim()).filter(Boolean);
        const black = blacklistInput.value.split(',').map(s => s.trim()).filter(Boolean);
        const prioritize = prioritizeCheckbox.checked;
        cleanedPath = await window.electronAPI.cleanData(
            cleanFilePath,
            white,
            black,
            prioritize
        );
        loadCleaned.disabled = false;
    });

    loadCleaned.addEventListener('click', async () => {
        if (!cleanedPath) return;
        excelPath = await window.electronAPI.loadCleanedData(cleanedPath);
        document.getElementById('excelPath').innerText = excelPath;
        const _resetBtn3 = document.getElementById('resetProgressBtn');
        if (_resetBtn3) _resetBtn3.disabled = !excelPath;
        logOutput.textContent += '✅ Cleaned file loaded. Ready to start automation.\n';
        checkReady();
        resetProgressUI(0);
        // logOutput.textContent = '';
    });
}

toggleCleaner.addEventListener('click', () => {
    console.log('Button clicked!');
    window.electronAPI.test();
    if (cleanerSection.style.display === 'none') {
        cleanerSection.style.display = 'block';
        initDataCleaner();
    } else {
        cleanerSection.style.display = 'none';
    }
});

async function selectExcelFile() {
    countryCode = document.getElementById('countryCode')
        .value.trim()
        .replace(/[^0-9]/g, '');
    if (!countryCode) {
        alert('Enter valid country code');
        return;
    }
    excelPath = await window.electronAPI.selectFile('excel');
    if (!excelPath) return;
    document.getElementById('excelPath').innerText = excelPath;
    const _resetBtn1 = document.getElementById('resetProgressBtn');
    if (_resetBtn1) _resetBtn1.disabled = !excelPath;
    const cleaned = await window.electronAPI.cleanExcel(excelPath, countryCode);
    logOutput.textContent += `Cleaned Contacts: ${cleaned} ready\n`;
    checkReady();
    resetProgressUI(0);
    // logOutput.textContent = '';
}

selectPDF.addEventListener('click', async () => {
    pdfPath = await window.electronAPI.selectFile('pdf');
    if (!pdfPath) return;
    document.getElementById('pdfPath').innerText = pdfPath;
    checkReady();
});

selectMedia.addEventListener('click', async () => {
    mediaPath = await window.electronAPI.selectFile('media');
    if (!mediaPath) return;
    document.getElementById('mediaPath').innerText = mediaPath;
    checkReady();
});

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    handleDroppedFiles(e.dataTransfer.files);
});

dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectExcelFile();
    }
});

dropZone.addEventListener('click', selectExcelFile);

// Multi-file add button
const addExcelsBtn = document.getElementById('addExcels');
const excelList = document.getElementById('excelList');
const excelMultiInfo = document.getElementById('excelMultiInfo');

function renderExcelList() {
    if (!excelList) return;
    excelList.innerHTML = '';
    const uniq = Array.from(new Set(excelPaths));
    excelPaths = uniq;
    if (excelMultiInfo) excelMultiInfo.textContent = excelPaths.length ? `${excelPaths.length} file(s) selected` : '';
    uniq.forEach((p) => {
        const li = document.createElement('li');
        li.textContent = p;
        const rm = document.createElement('button');
        rm.textContent = 'Remove';
        rm.style.marginLeft = '8px';
        rm.addEventListener('click', () => {
            excelPaths = excelPaths.filter(x => x !== p);
            renderExcelList();
            checkReady();
        });
        li.appendChild(rm);
        excelList.appendChild(li);
    });
    const resetBtn = document.getElementById('resetProgressBtn');
    if (resetBtn) resetBtn.disabled = !(excelPath || excelPaths.length > 0);
}

if (addExcelsBtn) {
    addExcelsBtn.addEventListener('click', async () => {
        countryCode = document.getElementById('countryCode')
            .value.trim()
            .replace(/[^0-9]/g, '');
        if (!countryCode) {
            alert('Enter valid country code');
            return;
        }
        const picked = await window.electronAPI.selectFiles('excel');
        if (Array.isArray(picked) && picked.length) {
            const newlyAdded = [];
            for (const p of picked) {
                if (!excelPaths.includes(p)) {
                    excelPaths.push(p);
                    newlyAdded.push(p);
                }
            }
            renderExcelList();
            checkReady();
            for (const p of newlyAdded) {
                try {
                    const cleaned = await window.electronAPI.cleanExcel(p, countryCode);
                    logOutput.textContent += `Cleaned Contacts (multi): ${cleaned} ready for ${p}\n`;
                } catch (e) {
                    logOutput.textContent += `⚠️ Failed to pre-clean ${p}: ${e?.message || e}\n`;
                }
            }
        }
    });
}

// Reset per-file progress button
const resetProgressBtn = document.getElementById('resetProgressBtn');
if (resetProgressBtn) {
    resetProgressBtn.addEventListener('click', async () => {
        if (!excelPath && (!excelPaths || excelPaths.length === 0)) {
            alert('Select or add at least one file first.');
            return;
        }
        const proceed = confirm('Reset progress for selected file(s)? This clears previously sent markers for each listed sheet.');
        if (!proceed) return;
        try {
            const targets = (excelPaths && excelPaths.length > 0) ? excelPaths : [excelPath];
            for (const p of targets) {
                const res = await window.progress.resetForFile(p);
                if (res?.ok) {
                    logOutput.textContent += `🗑️ Progress reset for: ${p}\n`;
                } else {
                    logOutput.textContent += `⚠️ Could not reset for ${p}: ${res?.message || 'Unknown error'}\n`;
                }
            }
        } catch (e) {
            logOutput.textContent += `⚠️ Reset error: ${e?.message || e}\n`;
        }
    });
}

async function handleDroppedFiles(files) {
    let excelHandled = false;
    let pdfHandled = false;
    let mediaHandled = false;
    for (const file of files) {
        const name = file.name.toLowerCase();
        if (!excelHandled && (name.endsWith('.xlsx') || name.endsWith('.csv'))) {
            countryCode = document
                .getElementById('countryCode')
                .value.trim()
                .replace(/[^0-9]/g, '');
            if (!countryCode) {
                alert('Enter valid country code');
            } else {
                excelPath = file.path;
                document.getElementById('excelPath').innerText = excelPath;
                const _resetBtn2 = document.getElementById('resetProgressBtn');
                if (_resetBtn2) _resetBtn2.disabled = !excelPath;
                const cleaned = await window.electronAPI.cleanExcel(excelPath, countryCode);
                logOutput.textContent += `Cleaned Contacts: ${cleaned} ready\n`;
                resetProgressUI(0);
                checkReady();
            }
            excelHandled = true;
        } else if (!pdfHandled && name.endsWith('.pdf')) {
            pdfPath = file.path;
            document.getElementById('pdfPath').innerText = pdfPath;
            pdfHandled = true;
            checkReady();
        } else if (!mediaHandled && name.match(/\.(png|jpe?g|mp4|mov|avi)$/)) {
            mediaPath = file.path;
            document.getElementById('mediaPath').innerText = mediaPath;
            mediaHandled = true;
            checkReady();
        } else {
            logOutput.textContent += `Unsupported file: ${file.name}\n`;
        }
    }
}

function checkReady() {
    const message = document.getElementById('message').value.trim();
    const hasExcel = !!excelPath || (excelPaths && excelPaths.length > 0);
    startButton.disabled = !(hasExcel && (message || pdfPath || mediaPath));
}

startButton.addEventListener('click', async () => {
    successCount = 0; // reset per run
    if (!(await validateLicense())) {
        return;
    }
    const message = document.getElementById('message').value.trim();
    const minDelay = parseInt(document.getElementById('minDelay').value.trim());
    const maxDelay = parseInt(document.getElementById('maxDelay').value.trim());
    const sendLimitVal = parseInt(sendLimitInput.value.trim(), 10);
    const effectiveLimit = isNaN(sendLimitVal) || sendLimitVal <= 0 ? null : sendLimitVal;
    const currentCode = document
        .getElementById('countryCode')
        .value.trim()
        .replace(/[^0-9]/g, '');
    if (
        isNaN(minDelay) ||
        isNaN(maxDelay) ||
        minDelay <= 0 ||
        maxDelay <= 0 ||
        minDelay > maxDelay
    ) {
        alert('Invalid delay values. Ensure min and max are positive numbers and min <= max.');
        return;
    }
    if (effectiveLimit) {
        localStorage.setItem('sendLimit', effectiveLimit);
    } else {
        localStorage.removeItem('sendLimit');
    }
    resetProgressUI(0);
    const resume = document.getElementById('resumeProgress')?.checked === true;
    const disableGpu = document.getElementById('disableGpu')?.checked === true;
    window.electronAPI.startAutomation(
        (excelPaths && excelPaths.length > 0) ? excelPaths : excelPath,
        pdfPath,
        mediaPath,
        message,
        minDelay,
        maxDelay,
        currentCode,
        effectiveLimit,
        resume,
        disableGpu
    );
    startButton.disabled = true;
    stopButton.disabled = false;
});

stopButton.addEventListener('click', () => {
    window.electronAPI.stopAutomation();
});

document.getElementById('message').addEventListener('input', checkReady);
window.electronAPI.onLog((log) => {
    logOutput.textContent += log + "\n";
    logOutput.scrollTop = logOutput.scrollHeight;

    // Count successes for auto-pause (avoid check-only)
    try {
      const isCheckOnly = !!checkOnlyCheckbox?.checked;
      const isPreview   = !!previewCheckbox?.checked;
      if (!isCheckOnly && !isPreview && /Server-ack/i.test(log)) {
        successCount += 1;
        scheduleAutoPauseIfNeeded();
      }
    } catch {}
});

window.electronAPI.onProgress((processed, total) => {
    const t = Math.max(0, Number(total) || 0);
    const pRaw = Math.max(0, Number(processed) || 0);
    const p = t ? Math.min(pRaw, t) : 0;
    if (__progressState.total !== t) {
        startProgress(t);
    }
    tickProgress(p);
});

window.electronAPI.onCleanSummary((summary) => {
    cleanSummary.textContent = JSON.stringify(summary, null, 2);
});

window.electronAPI.onAutomationEnd(() => {
    startButton.disabled = false;
    stopButton.disabled = true;
    if (
        __progressState.total > 0 &&
        __progressState.completed >= __progressState.total
    ) {
        etaText.textContent = 'ETA: done';
    }
});

// BEGIN PATCH: lazy-renderer-extras (idempotent)
(function setupIdleLoad() {
  if (window.__idleExtrasLoaded) return;
  window.__idleExtrasLoaded = true;
  const idle = window.requestIdleCallback || function (cb) { setTimeout(cb, 300); };
  idle(() => {
    // Place any noncritical imports here if needed in future
    // Example: import('./heavy-helpers.js').catch(()=>{});
  });
})();
// END PATCH

// BEGIN PATCH: remove-booting-after-first-paint
(function fastBootOnce(){
  if (window.__bootMaskHandled) return;
  window.__bootMaskHandled = true;

  function clearBootMask() {
    const b = document.body;
    if (b && b.classList && b.classList.contains('booting')) {
      b.classList.remove('booting');
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        clearBootMask();
      });
    });
  });
})();
// END PATCH

// BEGIN PATCH: optional-boot-marks
(function bootMarks(){
  const log = (msg) => {
    const t = Math.round(performance.now());
    const el = document.getElementById('logOutput');
    if (el) el.textContent += `[boot] ${msg}: ${t}ms\n`;
    console.log(`[boot] ${msg}: ${t}ms`);
  };
  window.addEventListener('DOMContentLoaded', () => log('DOMContentLoaded'));
  window.addEventListener('load', () => log('window.load'));
})();
// END PATCH
