const fs = require('fs');
const path = require('path');
const os = require('os');
const AvailabilityCache = require('../AvailabilityCache');

test('load empty returns null', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-'));
  const cache = new AvailabilityCache(dir);
  expect(cache.get('+123')).toBeNull();
});

test('set and get', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-'));
  const cache = new AvailabilityCache(dir);
  cache.set('+123', { whatsapp: true });
  expect(cache.get('+123').whatsapp).toBe(true);
});

test('ttl logic', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-'));
  const cache = new AvailabilityCache(dir);
  cache.set('+123', { whatsapp: true, checkedAt: new Date(Date.now() - 1000).toISOString() });
  expect(cache.get('+123', 10)).toBeNull();
});

test('merge from legacy file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-'));
  const legacy = path.join(dir, 'results.json');
  const data = { results: [{ phone: '+123', whatsappAvailable: true, checkedAt: Date.now() }] };
  fs.writeFileSync(legacy, JSON.stringify(data));
  const cache = new AvailabilityCache(dir);
  cache.mergeFromFile(legacy);
  expect(cache.get('+123').whatsapp).toBe(true);
});
