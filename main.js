'use strict';
const { app, BrowserWindow, ipcMain, clipboard, powerSaveBlocker, powerMonitor } = require('electron');
const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const QRCode = require('qrcode');

const DEFAULT_PORT = 28894;
const LINK_TTL_MS = 5 * 60 * 1000; // pair links live 5 minutes
const REFRESH_LEAD_MS = 15 * 1000; // regenerate 15s before expiry if unused

let win = null;
let tunnelProc = null;
let refreshTimer = null;
let watchTimer = null;
let keepAliveTimer = null;
let reconnectTimer = null;
let sleepBlockerId = null;
let tunnelFailures = 0;

const state = {
  mode: 'tunnel', // tunnel | remote | lan
  status: 'idle', // idle | working | ready | paired | error
  message: 'standby',
  service: { up: false, url: '', port: DEFAULT_PORT },
  tunnel: { running: false, url: '' },
  lan: { ip: '', reachable: false },
  link: { url: '', token: '', expiresAt: 0, used: false },
  qr: '',
  keepAwake: false,
  events: [],
};

/* ---------- helpers ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(text) {
  const t = new Date().toTimeString().slice(0, 8);
  state.events.push({ t, text });
  if (state.events.length > 40) state.events.shift();
}

function emit() {
  if (win && !win.isDestroyed()) win.webContents.send('bridge:state', publicState());
}

function publicState() {
  const { link, ...rest } = state;
  return { ...rest, link: { ...link } };
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { windowsHide: true, encoding: 'utf8', shell: process.platform === 'win32', ...opts },
      (err, stdout, stderr) => resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '', err })
    );
  });
}

function probe(url, timeout = 2500) {
  return new Promise((res) => {
    const req = http.get(url, { timeout }, (r) => {
      r.resume();
      res(true);
    });
    req.on('error', () => res(false));
    req.on('timeout', () => {
      req.destroy();
      res(false);
    });
  });
}

function getLanIp() {
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const i of ifs[name] || []) {
      if ((i.family === 'IPv4' || i.family === 4) && !i.internal) return i.address;
    }
  }
  return '';
}

/* ---------- service ---------- */
async function getServiceStatus() {
  const r = await run('opencode', ['service', 'status']);
  const m = (r.stdout + r.stderr).match(/https?:\/\/[^\s]+/);
  if (m) {
    let port = DEFAULT_PORT;
    try {
      const u = new URL(m[0]);
      if (u.port) port = Number(u.port);
    } catch {}
    return { up: true, url: m[0], port };
  }
  return { up: false, url: '', port: DEFAULT_PORT };
}

async function startService() {
  log('starting opencode service…');
  await run('opencode', ['service', 'start']);
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    const s = await getServiceStatus();
    if (s.up) {
      state.service = s;
      log('service online · ' + s.url);
      return true;
    }
  }
  return false;
}

/* ---------- transports ---------- */
function findCloudflared() {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'cloudflared', 'cloudflared.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'cloudflared', 'cloudflared.exe'),
    path.join(os.homedir(), 'AppData', 'Local', 'cloudflared', 'cloudflared.exe'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return 'cloudflared';
}

function startTunnel(port) {
  return new Promise((resolve, reject) => {
    const bin = findCloudflared();
    const proc = spawn(bin, ['tunnel', '--url', `http://127.0.0.1:${port}`], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let buf = '';
    let done = false;
    const onData = (d) => {
      buf += d.toString();
      const m = buf.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && !done) {
        done = true;
        resolve({ proc, url: m[0] });
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('error', (e) => {
      if (!done) {
        done = true;
        reject(new Error(bin === 'cloudflared' ? 'cloudflared not found — install: winget install Cloudflare.cloudflared' : e.message));
      }
    });
    proc.on('exit', (code) => {
      if (!done) {
        done = true;
        reject(new Error('cloudflared exited (code ' + code + ')'));
        return;
      }
      // the tunnel died after it was up (sleep, network change, pc wake)
      tunnelProc = null;
      state.tunnel = { running: false, url: '' };
      log('tunnel dropped · reconnecting');
      emit();
      scheduleReconnect('link lost — reopening the tunnel');
    });
    setTimeout(() => {
      if (!done) {
        done = true;
        proc.kill();
        reject(new Error('tunnel timed out'));
      }
    }, 30000);
  });
}

function stopTunnel() {
  if (tunnelProc) {
    try {
      tunnelProc.kill();
    } catch {}
    tunnelProc = null;
  }
  state.tunnel = { running: false, url: '' };
}

/* ---------- keeping the link alive ----------
   A phone can only reach this PC through the tunnel, so while a pairing is
   live we hold the machine awake, ping the tunnel so it does not idle out,
   and re-link by ourselves if the tunnel dies (sleep, network change, wake). */
function setKeepAwake(on) {
  const want = !!on;
  if (want === state.keepAwake) return;
  state.keepAwake = want;
  if (want) {
    if (sleepBlockerId === null) {
      try {
        sleepBlockerId = powerSaveBlocker.start('prevent-app-suspension');
        log('sleep blocked · this PC stays awake while paired');
      } catch (e) {
        log('could not block sleep · ' + (e && e.message ? e.message : e));
      }
    }
  } else if (sleepBlockerId !== null) {
    powerSaveBlocker.stop(sleepBlockerId);
    sleepBlockerId = null;
  }
  emit();
}

function startKeepAlive() {
  stopKeepAlive();
  keepAliveTimer = setInterval(async () => {
    if (!state.tunnel.running || !state.tunnel.url) return;
    const alive = await probe(state.tunnel.url, 6000);
    tunnelFailures = alive ? 0 : tunnelFailures + 1;
    if (tunnelFailures >= 2) {
      tunnelFailures = 0;
      log('tunnel unreachable · relinking');
      try {
        if (tunnelProc) tunnelProc.kill();
      } catch {}
      tunnelProc = null;
      state.tunnel = { running: false, url: '' };
      await generate();
    }
  }, 40000);
}

function stopKeepAlive() {
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  keepAliveTimer = null;
  tunnelFailures = 0;
}

function scheduleReconnect(reason) {
  if (reconnectTimer) return;
  if (state.status !== 'ready' && state.status !== 'paired') return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    log(reason);
    await generate();
  }, 2500);
}

async function enableLan() {
  log('setting service hostname 0.0.0.0…');
  await run('opencode', ['service', 'set', 'hostname', '0.0.0.0']);
  log('restarting service…');
  await run('opencode', ['service', 'restart']);
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
    const s = await getServiceStatus();
    if (s.up) {
      state.service = s;
      const ip = getLanIp();
      state.lan = { ip, reachable: ip ? await probe(`http://${ip}:${s.port}`) : false };
      log(state.lan.reachable ? 'LAN ready · ' + ip + ':' + s.port : 'LAN still unreachable');
      return state.lan.reachable;
    }
  }
  log('service did not come back up');
  return false;
}

/* ---------- pairing ---------- */
function extractLink(text) {
  const m = text.match(/https?:\/\/\S+\/auth\/connect\/\S+/);
  return m ? m[0] : '';
}

async function mintLink() {
  const ext = state.mode === 'tunnel' ? state.tunnel.url : `http://${state.lan.ip}:${state.service.port}`;
  const args = state.mode === 'remote' ? ['pair', '--remote', '--yes'] : ['pair', '--url', ext];
  const r = await run('opencode', args, { timeout: 60000 });
  const link = extractLink(r.stdout + r.stderr);
  if (!link) {
    const tail = (r.stderr + r.stdout).trim().slice(-180);
    throw new Error(tail || 'no pairing link in output');
  }
  return link;
}

async function getLogPath() {
  const r = await run('opencode', ['debug', 'paths', 'log']);
  const dir = r.stdout.trim();
  if (dir) {
    const p = path.join(dir, 'opencode.log');
    if (fs.existsSync(p)) return p;
  }
  return path.join(os.homedir(), '.local', 'share', 'opencode', 'log', 'opencode.log');
}

function readTail(p, bytes = 262144) {
  const fd = fs.openSync(p, 'r');
  try {
    const size = fs.statSync(p).size;
    const start = Math.max(0, size - bytes);
    const len = size - start;
    const b = Buffer.alloc(len);
    fs.readSync(fd, b, 0, len, start);
    return b.toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function stopWatch() {
  if (watchTimer) clearInterval(watchTimer);
  watchTimer = null;
}

function startWatch(token) {
  stopWatch();
  let logPath = '';
  watchTimer = setInterval(async () => {
    try {
      if (!logPath) logPath = await getLogPath();
      if (!logPath || !fs.existsSync(logPath)) return;
      const hit = readTail(logPath).includes('/auth/connect/' + token);
      if (hit && !state.link.used) {
        state.link.used = true;
        state.status = 'paired';
        state.message = 'phone connected — session bridged';
        log('QR accepted · link consumed');
        if (refreshTimer) clearTimeout(refreshTimer);
        refreshTimer = null;
        stopWatch();
        emit();
      }
    } catch {}
  }, 2000);
}

function armAutoRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  const wait = Math.max(5000, state.link.expiresAt - Date.now() - REFRESH_LEAD_MS);
  refreshTimer = setTimeout(async () => {
    if (state.link.used || state.status !== 'ready') return;
    log('link expired — minting a fresh one');
    await generate();
  }, wait);
}

/* ---------- main flow ---------- */
async function generate() {
  state.status = 'working';
  state.message = 'checking service…';
  emit();

  try {
    const s = await getServiceStatus();
    state.service = s;
    if (!s.up) {
      state.status = 'error';
      state.message = 'OpenCode service is not running';
      emit();
      return;
    }

    if (state.mode === 'tunnel') {
      state.message = 'opening cloudflare tunnel…';
      emit();
      if (!state.tunnel.running) {
        const t = await startTunnel(s.port);
        tunnelProc = t.proc;
        state.tunnel = { running: true, url: t.url };
        log('tunnel up · ' + t.url.replace('https://', ''));
      }
    } else if (state.mode === 'lan') {
      state.message = 'checking LAN reachability…';
      emit();
      const ip = getLanIp();
      state.lan = { ip, reachable: ip ? await probe(`http://${ip}:${s.port}`) : false };
      if (!state.lan.reachable) {
        state.status = 'error';
        state.message = ip
          ? 'Service not reachable on LAN — enable LAN access first'
          : 'No LAN IPv4 address found';
        emit();
        return;
      }
      log('LAN endpoint · ' + ip + ':' + s.port);
    }

    state.message = 'minting one-time link…';
    emit();
    const link = await mintLink();
    const token = link.split('/auth/connect/')[1] || '';
    state.link = { url: link, token, expiresAt: Date.now() + LINK_TTL_MS, used: false };
    state.qr = await QRCode.toDataURL(link, {
      width: 512,
      margin: 1,
      color: { dark: '#08110d', light: '#ffffff' },
    });
    state.status = 'ready';
    state.message = 'scan with the OpenCode mobile app';
    log('QR ready · expires in 5:00');
    setKeepAwake(true);
    startKeepAlive();
    startWatch(token);
    armAutoRefresh();
    emit();
  } catch (e) {
    state.status = 'error';
    state.message = String((e && e.message) || e);
    log('error · ' + state.message);
    emit();
  }
}

function stopAll() {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = null;
  stopWatch();
  stopKeepAlive();
  setKeepAwake(false);
  stopTunnel();
  state.link = { url: '', token: '', expiresAt: 0, used: false };
  state.qr = '';
  state.status = 'idle';
  state.message = 'stopped';
  log('stopped · tunnel closed, link cleared');
  emit();
}

function switchMode(mode) {
  if (mode === state.mode) return;
  state.mode = mode;
  if (mode !== 'tunnel') stopTunnel();
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = null;
  stopWatch();
  stopKeepAlive();
  setKeepAwake(false);
  state.link = { url: '', token: '', expiresAt: 0, used: false };
  state.qr = '';
  state.status = 'idle';
  state.message = 'standby';
  log('channel → ' + mode.toUpperCase());
  emit();
}

/* ---------- window ---------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1060,
    height: 720,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#070a09',
    title: 'OpenCode Bridge',
    icon: path.join(__dirname, 'renderer', 'assets', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
}

/* ---------- ipc ---------- */
ipcMain.handle('bridge:getState', () => publicState());
ipcMain.handle('bridge:generate', () => generate());
ipcMain.handle('bridge:stop', () => stopAll());
ipcMain.handle('bridge:setMode', (_e, mode) => switchMode(mode));
ipcMain.handle('bridge:startService', async () => {
  const ok = await startService();
  if (ok && state.status === 'error') await generate();
  emit();
  return ok;
});
ipcMain.handle('bridge:enableLan', async () => {
  const ok = await enableLan();
  emit();
  if (ok && state.mode === 'lan') await generate();
  return ok;
});
ipcMain.handle('bridge:copyLink', () => {
  if (state.link.url) {
    clipboard.writeText(state.link.url);
    return true;
  }
  return false;
});
ipcMain.handle('bridge:clearLogs', () => {
  state.events = [];
  emit();
  return true;
});

/* ---------- lifecycle ---------- */
powerMonitor.on('resume', () => {
  if (state.status === 'ready' || state.status === 'paired') {
    scheduleReconnect('pc woke — relinking');
  }
});

app.whenReady().then(() => {
  createWindow();
  log('bridge online · watching port ' + DEFAULT_PORT);
  getServiceStatus().then((s) => {
    state.service = s;
    log(s.up ? 'service detected · ' + s.url : 'service not running');
    emit();
  });
  setInterval(async () => {
    const s = await getServiceStatus();
    const changed = s.up !== state.service.up || s.port !== state.service.port;
    state.service = s;
    if (changed) {
      log(s.up ? 'service online · ' + s.url : 'service offline');
      emit();
    }
  }, 10000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopTunnel();
  app.quit();
});

app.on('before-quit', () => {
  stopTunnel();
  stopWatch();
  stopKeepAlive();
  setKeepAwake(false);
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (refreshTimer) clearTimeout(refreshTimer);
});
