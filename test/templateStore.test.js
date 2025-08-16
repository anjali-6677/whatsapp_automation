const fs = require('fs');
const os = require('os');
const path = require('path');
const { readTemplates, writeTemplates } = require('../templateStore');

test('read and write templates', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmpl-'));
  const file = path.join(dir, 'templates.json');
  const data = { templates: [{ name: 't1', content: 'hi' }] };
  writeTemplates(file, data);
  const loaded = readTemplates(file);
  expect(loaded).toEqual(data);
});
