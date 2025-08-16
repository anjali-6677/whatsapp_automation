const fs = require('fs');
const path = require('path');

function readTemplates(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(raw);
    if (data && Array.isArray(data.templates)) return data;
  } catch (e) {
    /* ignore */
  }
  return { templates: [] };
}

function writeTemplates(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

module.exports = { readTemplates, writeTemplates };
