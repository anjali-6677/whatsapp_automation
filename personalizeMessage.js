function normalizeKey(k) {
  return String(k || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function getCompanyFromRow(row) {
  const keys = Object.keys(row || {});
  let foundKey = keys.find(k => normalizeKey(k) === 'companyname');
  if (!foundKey) foundKey = keys.find(k => normalizeKey(k) === 'company');
  return foundKey ? String(row[foundKey] ?? '').trim() : '';
}

function personalizeMessage(contact, message) {
  if (!message) return '';
  const company = getCompanyFromRow(contact);
  return message.replace(/\{([^}]+)\}/g, (m, inner) => {
    const key = normalizeKey(inner);
    if (key === 'companyname' || key === 'company') return company;
    return m;
  });
}

const applyPlaceholders = (message, row) => personalizeMessage(row, message);

module.exports = { personalizeMessage, applyPlaceholders, getCompanyFromRow };
