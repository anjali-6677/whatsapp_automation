// helpers/getPackagedChromium.js
const fs = require('fs');
const path = require('path');
const exists = p => { try { return p && fs.existsSync(p); } catch { return false; } };

module.exports = function getPackagedChromium() {
  const base = process.resourcesPath && path.join(process.resourcesPath, 'local-chromium');
  if (!base || !exists(base)) return null;
  try {
    const editions = fs.readdirSync(base).filter(d => d.startsWith('win'));
    for (const ed of editions) {
      const exe = path.join(base, ed, 'chrome-win', 'chrome.exe');
      if (exists(exe)) return exe;
    }
  } catch {}
  return null;
};
