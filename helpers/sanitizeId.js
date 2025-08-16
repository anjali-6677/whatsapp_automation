function sanitizeClientId(input, fallback = 'default') {
  const base = String(input || fallback);
  return base
    .replace(/^session(?:-session)*-?/i, '')
    .replace(/[^a-z0-9_-]/gi, '')
    .slice(0, 50) || fallback;
}

module.exports = { sanitizeClientId };
