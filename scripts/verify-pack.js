// scripts/verify-pack.js
const { execSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { join } = require('node:path');

function findAppAsar() {
  // macOS typical path after build
  const macArm = 'dist/mac-arm64/WhatsApp Automation.app/Contents/Resources/app.asar';
  const macX64 = 'dist/mac/WhatsApp Automation.app/Contents/Resources/app.asar';
  const macUni = 'dist/mac-universal/WhatsApp Automation.app/Contents/Resources/app.asar';
  // Windows typical path after build
  const win = 'dist/win-unpacked/resources/app.asar';

  const candidates = [macArm, macX64, macUni, win];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error(`Could not locate app.asar. Checked: ${candidates.join(', ')}`);
}

function listAsar(asarPath) {
  // Ensure asar is available (devDep)
  try { execSync('npx asar --version', { stdio: 'ignore' }); }
  catch {
    console.error('asar not installed. Run: npm i -D asar');
    process.exit(2);
  }
  const out = execSync(`npx asar list "${asarPath}"`, { encoding: 'utf8' });
  return out.split('\n').map(s => s.trim()).filter(Boolean);
}

function mustContain(files, required) {
  const missing = required.filter(r => !files.some(f => f === r || f.endsWith('/' + r)));
  if (missing.length) {
    throw new Error(`Missing in app.asar: ${missing.join(', ')}`);
  }
}

(function main() {
  try {
    const asarPath = findAppAsar();
    console.log('Found asar:', asarPath);
    const files = listAsar(asarPath);

    // Verify core files
    mustContain(files, [
      'main.js',
      'renderer.js',
      'preload.js',
      'index.html',
      'cleanData.js'
    ]);

    // Either the shim exists OR all requires were updated (we can check for shim existence)
    const shimPresent = files.some(f => f.endsWith('cleanNumbers.js'));
    if (!shimPresent) {
      console.warn('Note: cleanNumbers.js shim not found. Assuming imports were updated to use cleanData.js.');
    } else {
      console.log('Shim cleanNumbers.js is present ✅');
    }

    console.log('Pack verification passed ✅');
    process.exit(0);
  } catch (err) {
    console.error('Pack verification failed ❌\n', err.message);
    process.exit(1);
  }
})();
