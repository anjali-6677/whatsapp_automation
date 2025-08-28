// macPermissions.js - guides users to grant macOS permissions without external deps
const { exec } = require('node:child_process');

function openPane(url) {
  try {
    exec(`open "${url}"`);
  } catch (err) {
    console.warn('Unable to open System Settings:', err.message || err);
  }
}

function ensureMacPermissions() {
  if (process.platform !== 'darwin') return;

  openPane('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
  openPane('x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent');
  openPane('x-apple.systempreferences:com.apple.preference.security?Privacy_Automation');

  console.log(
    'Grant Accessibility, Input Monitoring, and Automation permissions in System Settings > Privacy & Security.'
  );
}

module.exports = { ensureMacPermissions };
