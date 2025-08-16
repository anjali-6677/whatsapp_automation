const fs = require('fs');
const path = require('path');
const os = require('os');
const TemplateManager = require('../TemplateManager');

test('load empty returns []', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmpl-'));
  const mgr = new TemplateManager(dir);
  expect(mgr.load()).toEqual([]);
});

test('save then load', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmpl-'));
  const mgr = new TemplateManager(dir);
  const list = [{ id: '1', name: 't1', body: 'hi' }];
  mgr.save(list);
  const mgr2 = new TemplateManager(dir);
  expect(mgr2.load()).toEqual(list);
});
