function valueFromRow(row, candidates) {
  for (const key of candidates) {
    // try original key first
    if (row[key] !== undefined && row[key] !== null) {
      const v = String(row[key]).trim();
      if (v.length) return v;
    }
    // then try normalized map
    const nk = String(key || '').toLowerCase().replace(/[\-\s]+/g, '_');
    if (row.__norm && row.__norm[nk] !== undefined && row.__norm[nk] !== null) {
      const v2 = String(row.__norm[nk]).trim();
      if (v2.length) return v2;
    }
  }
  return "";
}

function normalizeToken(raw) {
  const t = String(raw || '').trim().toLowerCase().replace(/[\-\s]+/g, "_");
  return t;
}

function resolveToken(token, row) {
  const t = normalizeToken(token);
  const maps = {
    companyname: ["companyName","company","company_name","company-name","company name"],
    company_name:["companyName","company","company_name","company-name","company name"],
    company:     ["company","companyName","company_name","company-name","company name"],

    director_name: ["director_name","directorName","director","director-name","director name"],
    directorname:  ["directorName","director_name","director","director-name","director name"],
    director:      ["director","director_name","directorName","director-name","director name"],

    // Optional extras
    category:      ["category","Category"],
    name:          ["name","Name","full_name","full name","Full Name"]
  };
  const candidates = maps[t];
  if (!candidates) return "";
  return valueFromRow(row, candidates);
}

function personalizeMessage(templateOrRow, maybeRowOrTemplate) {
  // Back-compat: support old call shape personalizeMessage(row, template)
  let template;
  let row;
  if (typeof templateOrRow === 'object' && typeof maybeRowOrTemplate === 'string') {
    row = templateOrRow || {};
    template = maybeRowOrTemplate || '';
  } else {
    template = typeof templateOrRow === 'string' ? templateOrRow : '';
    row = typeof maybeRowOrTemplate === 'object' ? (maybeRowOrTemplate || {}) : {};
  }

  if (!template || typeof template !== "string") return "";

  const ESC = "__LIT_BRACE__";
  let s = template.replace(/\\\{/g, ESC);

  s = s.replace(/\{([^}]+)\}/g, (_m, inner) => {
    const val = resolveToken(inner, row);
    return val;
  });

  s = s.replace(new RegExp(ESC, "g"), "{");
  return s;
}

const applyPlaceholders = (message, row) => personalizeMessage(message, row);

module.exports = { personalizeMessage, resolveToken, normalizeToken, valueFromRow, applyPlaceholders };
