const fs = require('fs');
const os = require('os');
const path = require('path');
const xlsx = require('xlsx');
const cleanData = require('../cleanData');

test('cleanData filters by whitelist and blacklist', () => {
  const tmp = path.join(os.tmpdir(), `data_${Date.now()}.xlsx`);
  const rows = [
    { Name: 'Alpha Plumbing', Type: 'Plumber' },
    { Name: 'Beta Bakery', Type: 'Food' },
    { Name: 'Gamma Plumbing', Type: 'Plumber' },
    { Name: 'Blacklisted Shop', Type: 'Restricted' }
  ];
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(rows), 'Sheet1');
  xlsx.writeFile(wb, tmp);

  const { summary, cleanedPath } = cleanData(tmp, ['plumbing'], ['blacklisted']);
  expect(summary.totalRows).toBe(4);
  expect(summary.included).toBe(3);
  expect(summary.excluded).toBe(1);
  expect(fs.existsSync(cleanedPath)).toBe(true);

  const out = xlsx.readFile(cleanedPath);
  const outRows = xlsx.utils.sheet_to_json(out.Sheets[out.SheetNames[0]]);
  expect(outRows.length).toBe(3);

  fs.unlinkSync(tmp);
  fs.unlinkSync(cleanedPath);
});

test('blacklist wins when prioritizeWhitelist is false', () => {
  const tmp = path.join(os.tmpdir(), `data_${Date.now()}_b.xlsx`);
  const rows = [
    { Name: 'Evil Plumbing', Type: 'Services' },
    { Name: 'Good Plumbing', Type: 'Services' }
  ];
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(rows), 'Sheet1');
  xlsx.writeFile(wb, tmp);

  const { summary, cleanedPath } = cleanData(tmp, ['plumbing'], ['evil'], false);
  expect(summary.included).toBe(1);
  expect(summary.excluded).toBe(1);

  const out = xlsx.readFile(cleanedPath);
  const outRows = xlsx.utils.sheet_to_json(out.Sheets[out.SheetNames[0]]);
  expect(outRows.length).toBe(1);
  expect(outRows[0].Name).toBe('Good Plumbing');

  fs.unlinkSync(tmp);
  fs.unlinkSync(cleanedPath);
});

test('keywords are matched case-insensitively and trimmed', () => {
  const tmp = path.join(os.tmpdir(), `data_${Date.now()}_c.xlsx`);
  const rows = [
    { Name: 'Comfy Furnishings', Type: 'Home Decor' },
    { Name: 'Fine Art Shop', Type: 'Gallery' },
    { Name: 'Generic Store', Type: 'Retail' }
  ];
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(rows), 'Sheet1');
  xlsx.writeFile(wb, tmp);

  const { summary, cleanedPath } = cleanData(tmp, [], ['Furnishing ', ' Art'], false);
  expect(summary.excluded).toBe(2);

  const out = xlsx.readFile(cleanedPath);
  const outRows = xlsx.utils.sheet_to_json(out.Sheets[out.SheetNames[0]]);
  expect(outRows.length).toBe(1);
  expect(outRows[0].Name).toBe('Generic Store');

  fs.unlinkSync(tmp);
  fs.unlinkSync(cleanedPath);
});
