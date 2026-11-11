'use strict';
/* Stamp the packaged exe with the mascot icon and product metadata.
 *
 * electron-builder's own exe-editing step needs its winCodeSign tools
 * unpacked, and that extraction wants Windows symlink rights this account
 * does not have. The tools land in the cache anyway, so we run rcedit
 * ourselves right after packaging — before the installer is assembled.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const iconPath = path.join(root, 'renderer', 'assets', 'icon.ico');

function findRcedit() {
  const cacheRoot = path.join(
    os.homedir(),
    'AppData',
    'Local',
    'electron-builder',
    'Cache',
    'winCodeSign'
  );
  if (!fs.existsSync(cacheRoot)) return null;
  for (const dir of fs.readdirSync(cacheRoot)) {
    for (const rel of ['rcedit-x64.exe', path.join('windows-10', 'x64', 'rcedit.exe')]) {
      const p = path.join(cacheRoot, dir, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

function findExe(context) {
  const outDir = (context && context.appOutDir) || path.join(root, 'dist', 'win-unpacked');
  if (!fs.existsSync(outDir)) return '';
  const exes = fs
    .readdirSync(outDir)
    .filter((f) => f.toLowerCase().endsWith('.exe') && !f.toLowerCase().startsWith('__uninstaller'));
  return exes.length ? path.join(outDir, exes[0]) : '';
}

/** electron-builder afterPack hook: stamp the packaged exe with our icon. */
module.exports = async function afterPack(context) {
  const exePath = findExe(context);
  const rcedit = findRcedit();

  if (!exePath || !rcedit || !fs.existsSync(iconPath)) {
    console.log('stamp-icon: skipped (rcedit, exe or icon not found)');
    return;
  }

  const args = [
    exePath,
    '--set-icon',
    iconPath,
    '--set-version-string',
    'CompanyName',
    'OpenCode',
    '--set-version-string',
    'ProductName',
    'OpenCode Bridge',
    '--set-version-string',
    'FileDescription',
    'OpenCode Bridge - pair a phone to your OpenCode session',
    '--set-version-string',
    'LegalCopyright',
    'MIT (c) WhitneyTheByteWiz',
  ];

  const r = spawnSync(rcedit, args, { encoding: 'utf8' });
  console.log(
    'stamp-icon:',
    r.status === 0 ? 'ok - ' + path.basename(exePath) : 'failed - ' + (r.stderr || r.stdout || '').trim()
  );
};
