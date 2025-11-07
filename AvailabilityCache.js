const fs = require('fs');
const path = require('path');

class AvailabilityCache {
  constructor(userDataPath) {
    this.file = path.join(userDataPath, 'availabilityCache.json');
    this.data = {};
    this.ttlMs = 7 * 24 * 60 * 60 * 1000;
    this._load();
  }
  _load() {
    
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = fs.readFileSync(this.file, 'utf8');
      this.data = raw.trim() ? JSON.parse(raw) : {};
    } catch (e) {
      console.error('[cache] load error', e);
      this.data = {};
    }
  }
  _save() {
    try {
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.error('[cache] save error', e);
    }
  }
  get(number, ttlMs = this.ttlMs) {
    const rec = this.data[number];
    if (!rec) return null;
    const age = Date.now() - new Date(rec.checkedAt).getTime();
    if (ttlMs && age > ttlMs) return null;
    return rec;
  }
  set(number, data) {
    this.data[number] = { ...data, checkedAt: data.checkedAt || new Date().toISOString() };
    this._save();
  }
  mergeFromFile(legacyFilePath) {
    try {
      if (!fs.existsSync(legacyFilePath)) return;
      const raw = fs.readFileSync(legacyFilePath, 'utf8');
      const json = JSON.parse(raw);
      const list = Array.isArray(json.results) ? json.results : [];
      for (const r of list) {
        const num = r.phone || r.number || r.phoneNumber;
        if (!num) continue;
        this.data[num] = {
          whatsapp: !!r.whatsappAvailable,
          checkedAt: r.checkedAt ? new Date(r.checkedAt).toISOString() : new Date().toISOString()
        };
      }
      this._save();
    } catch (e) {
      console.error('[cache] merge error', e);
    }
  }
}
module.exports = AvailabilityCache;
