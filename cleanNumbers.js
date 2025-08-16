function normalizePhoneNumber(raw, countryCode) {
  if (!raw) return '';

  countryCode = String(countryCode).replace(/[^0-9]/g, '');

  // Remove spaces, dashes and parentheses
  let clean = String(raw).replace(/[\s\-\(\)]/g, '');

  // Strip leading '+'
  if (clean.startsWith('+')) {
    clean = clean.substring(1);
  }

  // Strip leading '00'
  if (clean.startsWith('00')) {
    clean = clean.substring(2);
  }

  // Already has the country code
  if (clean.startsWith(countryCode)) {
    return clean;
  }

  // Remove leading zero when present
  if (clean.startsWith('0')) {
    return countryCode + clean.substring(1);
  }

  // Default: prepend country code
  return countryCode + clean;
}

function getPhoneField(row) {
  const keys = Object.keys(row);
  for (const key of keys) {
    if (/phone|mobile|whatsapp/i.test(key)) {
      return row[key];
    }
  }
  return null;
}

function cleanNumbers(data, countryCode) {
  return data.map(row => normalizePhoneNumber(getPhoneField(row), countryCode));
}

module.exports = { cleanNumbers, normalizePhoneNumber, getPhoneField };
