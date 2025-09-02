// build/afterSign.js
module.exports = async (context) => {
  console.log('[afterSign] noop hook — nothing to do');
  // Keep this file so electron-builder can require it without error.
  // If you add notarization/signing later, implement it here.
};

