// cleanNumbers.js — compatibility shim for packaged builds
// Some parts of the app require('./cleanNumbers'), but the implementation lives in cleanData.js.
// Re-export the relevant function(s) so both dev and packaged builds work.

const cleanData = require('./cleanData');

module.exports = {
  cleanNumbers: cleanData.cleanNumbers,
  normalizePhoneNumber: cleanData.normalizePhoneNumber,
  getPhoneField: cleanData.getPhoneField
};
