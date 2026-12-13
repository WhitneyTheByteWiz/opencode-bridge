'use strict';
/* OPENCODE // BRIDGE — renderer view
 *
 * The view layer: it renders the bridge state, wires the controls and
 * keeps the appearance menu in sync. Skin state itself lives in
 * appearance.js; transport and pairing live in the main process.
 */

const { apply, onChange, restore } = window.BridgeAppearance;

const $ = (id) => document.getElementById(id);

let state = null;
let lastEvents = 0;
let tickerPinned = true;

/* ---------- fonts: flip async stylesheet to blocking once DOM is up ---------- */
requestAnimationFrame(() => {
  const wf = document.getElementById('webfonts');
  if (wf) wf.media = 'all';
});

/* ---------- appearance picker ---------- */
const pop = $('appearancePop');
const popBtn = $('appearanceBtn');
const lookButtons = Array.from(document.querySelectorAll('.look'));

function syncLooks(activeId) {
  for (const b of lookButtons) {
    const on = b.dataset.look === activeId;
    b.setAttribute('aria-checked', String(on));
    b.setAttribute('aria-current', String(on));
  }
}

function openPop() {
  pop.hidden = false;
  popBtn.setAttribute('aria-expanded', 'true');
  const active = lookButtons.find((b) => b.getAttribute('aria-current') === 'true') || lookButtons[0];
  active.focus();
}

function closePop(refocus) {
  pop.hidden = true;
  popBtn.setAttribute('aria-expanded', 'false');
  if (refocus) popBtn.focus();
}

popBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (pop.hidden) openPop();
  else closePop(true);
});

document.addEventListener('click', (e) => {
  if (!pop.hidden && !pop.contains(e.target) && e.target !== popBtn) closePop(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !pop.hidden) {
    e.preventDefault();
    closePop(true);
  }
});

/* menu keyboard: arrows move, Home/End jump, Tab leaves, Enter/Space pick */
pop.addEventListener('keydown', (e) => {
  const i = lookButtons.indexOf(document.activeElement);
  if (i === -1) return;
  let next = -1;
  if (e.key === 'ArrowDown') next = (i + 1) % lookButtons.length;
  else if (e.key === 'ArrowUp') next = (i - 1 + lookButtons.length) % lookButtons.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = lookButtons.length - 1;
  else if (e.key === 'Tab') { closePop(false); return; }
  if (next !== -1) {
    e.preventDefault();
    lookButtons[next].focus();
  }
});

lookButtons.forEach((b) => {
  b.addEventListener('click', () => {
    apply(b.dataset.look);
    closePop(true);
  });
});

syncLooks(restore().id);
onChange((look) => syncLooks(look.id));

/* ---------- motion: pointer feedback ---------- */
function attachRipple(el) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const rect = el.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const r = document.createElement('span');
    r.className = 'ripple';
    r.style.width = size + 'px';
    r.style.height = size + 'px';
    r.style.left = e.clientX - rect.left - size / 2 + 'px';
    r.style.top = e.clientY - rect.top - size / 2 + 'px';
    el.appendChild(r);
    setTimeout(() => r.remove(), 560);
  });
}

/* ---------- views (pair / log) ---------- */
const tabs = Array.from(document.querySelectorAll('.tab'));
const views = { pair: $('pairView'), log: $('logView') };
const ink = $('tabInk');
let inkX = 0;
let inkW = 0;

/* the indicator takes the new tab's size at once and slides to it by transform */
function moveInk(tab, animate) {
  const target = tab.offsetLeft - 3;
  const width = tab.offsetWidth;
  if (!animate) {
    inkX = target;
    inkW = width;
    ink.style.width = width + 'px';
    ink.style.transform = `translateX(${target}px)`;
    return;
  }
  ink.style.width = width + 'px';
  ink.style.transform = `translateX(${inkX}px) scaleX(${inkW / width})`;
  requestAnimationFrame(() => {
    ink.style.transform = `translateX(${target}px) scaleX(1)`;
  });
  inkX = target;
  inkW = width;
}

function selectTab(tab, animate) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  views.pair.hidden = tab.id !== 'tabPair';
  views.log.hidden = tab.id !== 'tabLog';
  moveInk(tab, animate);

  // the arriving view moves in
  const arriving = tab.id === 'tabPair' ? views.pair : views.log;
  arriving.classList.remove('view-enter');
  void arriving.offsetWidth;
  arriving.classList.add('view-enter');

  if (tab.id === 'tabLog') {
    const feed = $('ticker');
    feed.scrollTop = feed.scrollHeight;
  }
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab, true));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    next.focus();
    selectTab(next, true);
  });
  attachRipple(tab);
});

for (const el of document.querySelectorAll('.btn, .mode, .look')) attachRipple(el);

selectTab($('tabPair'), false);

/* ---------- channel radio group ---------- */
const modeButtons = Array.from(document.querySelectorAll('.mode'));

modeButtons.forEach((b, i) => {
  b.addEventListener('click', () => window.bridge.setMode(b.dataset.mode));
  b.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = modeButtons[(i + step + modeButtons.length) % modeButtons.length];
    next.focus();
    window.bridge.setMode(next.dataset.mode);
  });
});

/* ---------- service signal ----------
   One glyph, three states: still when the service is online, running while
   something is actually happening, flat when the service is gone. */
let serviceSeenUp = false;

function signalState(s) {
  if (s.service.up) {
    serviceSeenUp = true;
    return s.status === 'working' ? 'working' : 'online';
  }
  return serviceSeenUp ? 'offline' : 'probing';
}

/* ---------- render ---------- */
function render(s) {
  state = s;

  // window title reflects the current state
  document.title = `OpenCode Bridge — ${s.status.charAt(0).toUpperCase() + s.status.slice(1)}`;

  // service signal
  const sig = $('signal');
  const sigState = signalState(s);
  sig.dataset.state = sigState;
  sig.setAttribute(
    'aria-label',
    {
      online: 'OpenCode service online',
      working: 'minting a pairing code',
      probing: 'connecting to the OpenCode service',
      offline: 'OpenCode service offline',
    }[sigState]
  );

  // channel selection (single accent — the skin owns the colour)
  modeButtons.forEach((b) => {
    const on = b.dataset.mode === s.mode;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });

  // buttons
  $('genBtn').disabled = s.status === 'working';
  $('genBtn').textContent =
    s.status === 'working' ? 'working…' : s.status === 'idle' ? 'generate code' : 'regenerate';
  $('stopBtn').disabled = s.status === 'idle' || s.status === 'working';

  // QR bay
  const frame = $('qrFrame');
  frame.dataset.state = s.status;
  frame.setAttribute('aria-busy', String(s.status === 'working'));
  const show = (img, empty, working, paired) => {
    $('qrImg').hidden = !img;
    $('qrEmpty').hidden = !empty;
    $('qrWorking').hidden = !working;
    $('qrPaired').hidden = !paired;
  };
  if (s.status === 'working') {
    show(false, false, true, false);
    $('workingText').textContent = s.message || 'minting…';
  } else if (s.status === 'ready' && s.qr) {
    if ($('qrImg').src !== s.qr) $('qrImg').src = s.qr;
    show(true, false, false, false);
  } else if (s.status === 'paired') {
    show(false, false, false, true);
  } else if (s.status === 'error') {
    show(false, true, false, false);
    $('emptyTitle').textContent = 'signal blocked';
    $('emptyHint').hidden = true;
    $('emptyErr').hidden = false;
    $('emptyErr').textContent = s.message;
  } else {
    show(false, true, false, false);
    $('emptyTitle').textContent = 'no signal on the wire';
    $('emptyHint').hidden = false;
    $('emptyErr').hidden = true;
  }

  // status line
  $('statusText').textContent =
    sigState === 'offline' ? 'service offline' : sigState === 'probing' ? 'connecting…' : s.message || s.status;

  // the sleep blocker, when a pairing is live
  $('keepAwake').hidden = !s.keepAwake;

  // meter + link row
  const active = (s.status === 'ready' || s.status === 'paired') && s.link.expiresAt;
  $('meter').hidden = !active;
  $('linkRow').hidden = !s.link.url;
  if (s.link.url) $('linkText').textContent = s.link.url;

  // notice (contextual actions)
  const notice = $('notice');
  const nBtn = $('noticeBtn');
  notice.hidden = true;
  notice.classList.remove('warn');
  if (!s.service.up) {
    notice.hidden = false;
    $('noticeText').textContent = 'The OpenCode background service is offline. Start it to bridge.';
    nBtn.hidden = false;
    nBtn.textContent = 'start service';
    nBtn.onclick = () => window.bridge.startService();
  } else if (s.status === 'error' && s.mode === 'lan' && /reachab|LAN/i.test(s.message)) {
    notice.hidden = false;
    notice.classList.add('warn');
    $('noticeText').textContent =
      'LAN mode needs the service listening on 0.0.0.0. This restarts the service (drops active sessions for a few seconds).';
    nBtn.hidden = false;
    nBtn.textContent = 'enable LAN';
    nBtn.onclick = async () => {
      nBtn.disabled = true;
      await window.bridge.enableLan();
      nBtn.disabled = false;
    };
  }

  // ticker
  if (s.events.length !== lastEvents) {
    const feed = $('ticker');
    feed.innerHTML = '';
    for (const e of s.events.slice(-60)) {
      const div = document.createElement('div');
      div.className = 'ev';
      div.innerHTML = `<time>${e.t}</time>${escapeHtml(e.text)}`;
      feed.appendChild(div);
    }
    lastEvents = s.events.length;
    if (tickerPinned) feed.scrollTop = feed.scrollHeight;
  }
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

/* ---------- countdown ---------- */
function tick() {
  if (!state || !state.link.expiresAt || state.status !== 'ready') return;
  const left = Math.max(0, state.link.expiresAt - Date.now());
  const frac = left / (5 * 60 * 1000);
  const fill = $('meterFill');
  fill.style.transform = `scaleX(${frac})`;
  fill.classList.toggle('low', frac < 0.2);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  $('meterLabel').textContent = `${m}:${String(s).padStart(2, '0')} until refresh`;
}

/* ---------- wiring ---------- */
$('genBtn').addEventListener('click', () => window.bridge.generate());
$('stopBtn').addEventListener('click', () => window.bridge.stop());
$('hintGen').addEventListener('click', () => window.bridge.generate());
$('clearLogs').addEventListener('click', () => window.bridge.clearLogs());
$('copyBtn').addEventListener('click', async () => {
  if (await window.bridge.copyLink()) {
    $('copyBtn').textContent = 'copied ✓';
    $('copyBtn').classList.add('pulse');
    setTimeout(() => {
      $('copyBtn').textContent = 'copy';
      $('copyBtn').classList.remove('pulse');
    }, 1400);
  }
});
$('ticker').addEventListener('scroll', (e) => {
  const el = e.target;
  tickerPinned = el.scrollHeight - el.scrollTop - el.clientHeight < 4;
});

window.bridge.onState(render);
setInterval(tick, 250);
window.bridge.getState().then(render);
