const fs = require('fs');
const path = require('path');

function loadCache(cachePath) {
  if (!fs.existsSync(cachePath)) return { byNumber: {} };
  try { return JSON.parse(fs.readFileSync(cachePath, 'utf8')); }
  catch { return { byNumber: {} }; }
}
function saveCache(cachePath, cache) {
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2));
}

function getCached(cache, e164, maxAgeMs) {
  const rec = cache.byNumber[e164];
  if (!rec) return null;
  if (Date.now() - rec.checkedAt > maxAgeMs) return null;
  return rec; // { registered: boolean, wid?: string, checkedAt }
}
function putCached(cache, e164, registered, wid) {
  cache.byNumber[e164] = { registered, wid, checkedAt: Date.now() };
}

module.exports = { loadCache, saveCache, getCached, putCached };
