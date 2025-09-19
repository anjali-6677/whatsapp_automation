const path = require('path');
const fs = require('fs');
const xlsx = require('xlsx');

// Phone number normalization utilities formerly in cleanNumbers.js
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

function shouldIncludeRow(row, whitelistKeywords, blacklistKeywords, prioritizeWhitelist) {
  // Combine ALL string fields into one text blob
  const text = Object.values(row)
    .filter((v) => typeof v === 'string')
    .join(' ')
    .toLowerCase();

  const normalize = (str) => str.trim().toLowerCase();

  const hasWhitelist = whitelistKeywords
    .map(normalize)
    .filter(Boolean)
    .some((w) => text.includes(w));

  const hasBlacklist = blacklistKeywords
    .map(normalize)
    .filter(Boolean)
    .some((b) => {
      const tokens = b.split(/\s+/);
      return tokens.every((t) => text.includes(t));
    });

  if (prioritizeWhitelist) {
    if (hasWhitelist) return true;
    if (hasBlacklist) return false;
  } else {
    if (hasBlacklist) return false;
    if (hasWhitelist) return true;
  }

  return true;
}

function cleanData(filePath, whitelist = [], blacklist = [], prioritizeWhitelist = true, outputDir) {
  const wb = xlsx.readFile(filePath);
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rows = xlsx.utils.sheet_to_json(sheet, { defval: '', raw: false });

  const includedRows = [];
  const excludedRows = [];

  const DEBUG_CLEANER = String(process.env.DEBUG_CLEANER || '').trim() === '1';
  for (const row of rows) {
    const keep = shouldIncludeRow(row, whitelist, blacklist, prioritizeWhitelist);
    const text = Object.values(row)
      .filter((v) => typeof v === 'string')
      .join(' ')
      .toLowerCase();
    if (DEBUG_CLEANER) {
      console.log('=== DEBUG ROW ===');
      console.log('Columns in row:', Object.keys(row));
      console.log('Concatenated Text:', text);
      console.log('Blacklist Keywords:', blacklist);
      console.log('Whitelist Keywords:', whitelist);
      console.log('Prioritize Whitelist:', prioritizeWhitelist);
      console.log('shouldInclude:', keep);
      console.log('=================');
    }
    if (keep) {
      includedRows.push(row);
    } else {
      excludedRows.push(row);
    }
  }

  const newSheet = xlsx.utils.json_to_sheet(includedRows);
  const newWb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(newWb, newSheet, sheetName);
  const ts = Date.now();
  const baseDir = outputDir || path.dirname(filePath);
  const cleanedPath = path.join(baseDir, `cleaned_${ts}.xlsx`);
  xlsx.writeFile(newWb, cleanedPath);

  const summary = {
    totalRows: rows.length,
    included: includedRows.length,
    excluded: excludedRows.length,
    excludedExamples: excludedRows
      .slice(0, 3)
      .map((r) => Object.values(r).find((v) => typeof v === 'string') || ''),
    outFile: cleanedPath
  };

  return { summary, cleanedPath };
}

module.exports = cleanData;
module.exports.cleanNumbers = cleanNumbers;
module.exports.normalizePhoneNumber = normalizePhoneNumber;
module.exports.getPhoneField = getPhoneField;
