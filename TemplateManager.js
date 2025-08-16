const fs = require('fs');
const path = require('path');

class TemplateManager {
  constructor(userDataPath) {
    this.file = path.join(userDataPath, 'templates.json');
  }
  load() {
    try {
      if (!fs.existsSync(this.file)) return [];
      const raw = fs.readFileSync(this.file, 'utf8');
      return raw.trim() ? JSON.parse(raw) : [];
    } catch (e) {
      console.error('[templates] load error', e);
      return [];
    }
  }
  save(list) {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }
}
module.exports = TemplateManager;
