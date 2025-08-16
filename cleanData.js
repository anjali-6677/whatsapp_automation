const path = require('path');
const fs = require('fs');
const xlsx = require('xlsx');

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

  for (const row of rows) {
    const keep = shouldIncludeRow(row, whitelist, blacklist, prioritizeWhitelist);
    const text = Object.values(row)
      .filter((v) => typeof v === 'string')
      .join(' ')
      .toLowerCase();
    console.log('=== DEBUG ROW ===');
    console.log('Columns in row:', Object.keys(row));
    console.log('Concatenated Text:', text);
    console.log('Blacklist Keywords:', blacklist);
    console.log('Whitelist Keywords:', whitelist);
    console.log('Prioritize Whitelist:', prioritizeWhitelist);
    console.log('shouldInclude:', keep);
    console.log('=================');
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
