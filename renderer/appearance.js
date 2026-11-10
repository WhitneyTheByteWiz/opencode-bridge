/* OPENCODE // BRIDGE — appearance module
 *
 * One seam for the design skins. Everything about *which look is
 * active* lives here: the catalogue, the stored choice, the migration
 * from the old dark/light key, and the change notification. Callers
 * only ask what the looks are, ask for one, and subscribe to changes.
 *
 * A classic script (not an ES module): the renderer is loaded from
 * file://, where module scripts are blocked by CORS.
 */
(function (global) {
  'use strict';

  const APPEARANCE_KEY = 'bridge-appearance';
  const LEGACY_THEME_KEY = 'bridge-theme';

  const LOOKS = [
    { id: 'graphite', skin: 'spectral', theme: 'dark', label: 'Graphite' },
    { id: 'paper', skin: 'spectral', theme: 'light', label: 'Paper' },
  ];

  // earlier builds stored other ids; map them onto the current looks
  const MIGRATED = { 'spectral-dark': 'graphite', 'spectral-light': 'paper' };

  const listeners = new Set();

  function storedId() {
    const saved = localStorage.getItem(APPEARANCE_KEY);
    const mapped = saved && MIGRATED[saved] ? MIGRATED[saved] : saved;
    if (mapped && LOOKS.some((l) => l.id === mapped)) return mapped;
    // migrate the old two-way theme key
    return localStorage.getItem(LEGACY_THEME_KEY) === 'light' ? 'paper' : 'graphite';
  }

  /** Apply a look by id (unknown ids fall back to the default). */
  function apply(id) {
    const look = LOOKS.find((l) => l.id === id) || LOOKS[0];
    // The attributes live on <body>, not <html>: Chromium does not invalidate
    // descendant styles when an attribute changes on the root element, so a
    // skin switch on <html> leaves every element on the old skin's styles.
    const root = document.body;
    const changed = root.dataset.skin !== look.skin || root.dataset.theme !== look.theme;

    root.dataset.skin = look.skin;
    root.dataset.theme = look.theme;
    localStorage.setItem(APPEARANCE_KEY, look.id);

    if (changed) for (const fn of listeners) fn(look);
    return look;
  }

  /** Apply the stored look at startup. */
  function restore() {
    return apply(storedId());
  }

  /** Subscribe to look changes. Returns an unsubscribe function. */
  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  /** The active look. */
  function current() {
    const skin = document.body.dataset.skin;
    const theme = document.body.dataset.theme;
    return LOOKS.find((l) => l.skin === skin && l.theme === theme) || LOOKS[0];
  }

  global.BridgeAppearance = { LOOKS, apply, restore, onChange, current };
})(window);
