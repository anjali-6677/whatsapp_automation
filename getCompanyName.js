function normalizeHeaderName(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getMappedKey(row, possibleNames) {
  const normPossible = possibleNames.map(normalizeHeaderName);
  for (const key of Object.keys(row || {})) {
    if (normPossible.includes(normalizeHeaderName(key))) {
      return key;
    }
  }
  return null;
}

function getMappedValue(row, possibleNames) {
  const key = getMappedKey(row, possibleNames);
  return key ? (row[key] || '').toString().trim() : '';
}

function getCompanyName(row) {
  return getMappedValue(row, [
    'companyName',
    'company',
    'company name',
    'company_name',
    'company-name'
  ]);
}

module.exports = getCompanyName;
module.exports.normalizeHeaderName = normalizeHeaderName;
module.exports.getMappedValue = getMappedValue;
module.exports.getMappedKey = getMappedKey;
