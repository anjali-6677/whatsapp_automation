const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class SendProgress {
  constructor(userDataPath) {
    this.file = path.join(userDataPath, 'sendProgress.json');
    this.data = { datasets: {} };
    this._load();
  }

  _load() {
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = fs.readFileSync(this.file, 'utf8');
      this.data = raw.trim() ? JSON.parse(raw) : { datasets: {} };
    } catch (_) {
      this.data = { datasets: {} };
    }
  }

  _save() {
    try {
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (_) {}
  }

  // Stable id for a dataset based on normalized absolute path
  datasetIdFor(filePath) {
    try {
      const abs = path.resolve(String(filePath || ''));
      return crypto.createHash('sha1').update(abs).digest('hex');
    } catch (_) {
      return String(filePath || 'unknown');
    }
  }

  _ensureDataset(id, meta = {}) {
    if (!this.data.datasets[id]) {
      this.data.datasets[id] = {
        path: meta.path || '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        sent: {}
      };
    }
    return this.data.datasets[id];
  }

  hasSent(datasetId, numberDigits) {
    const ds = this.data.datasets[datasetId];
    return !!(ds && ds.sent && ds.sent[numberDigits]);
  }

  markSent(datasetId, numberDigits, meta = {}) {
    if (!datasetId || !numberDigits) return;
    const ds = this._ensureDataset(datasetId, meta);
    ds.sent[numberDigits] = true;
    ds.updatedAt = new Date().toISOString();
    this._save();
  }

  countSent(datasetId) {
    const ds = this.data.datasets[datasetId];
    return ds ? Object.keys(ds.sent || {}).length : 0;
  }

  clearDataset(datasetId) {
    if (!datasetId) return false;
    if (this.data.datasets[datasetId]) {
      delete this.data.datasets[datasetId];
      this._save();
      return true;
    }
    return false;
  }

  clearByPath(filePath) {
    const id = this.datasetIdFor(filePath);
    return this.clearDataset(id);
  }
}

module.exports = SendProgress;
