// 4-theme AgArmor v2.4.4 (bf7bed0) bootstrap (light / dark / neon / mint). Runs before the app bundle.
(function () {
  'use strict';

  var MINT_BGS = {
    '#16191e': 1, '#111317': 1, '#1e2228': 1, '#22272f': 1, '#1c2128': 1,
    '#c5e2d0': 1, '#badac6': 1, '#cde8d7': 1, '#385b50': 1, '#2d4a41': 1, '#42695c': 1,
    '#16261c': 1, '#16241c': 1, '#111d16': 1, '#1f3327': 1, '#111a17': 1, '#0c1210': 1,
    '#182320': 1, '#e8f7ef': 1, '#eaf5ef': 1, '#d5efe2': 1, '#f4fbf7': 1, '#dcf1e6': 1
  };

  function normalizeSkin(raw) {
    if (!raw) return 'dark';
    var s = String(raw).replace(/^\s+|\s+$/g, '').toLowerCase();
    if (!s || s === 'dark' || s === 'graphite' || s === 'obsidian' || s === '#121417' || s === '#0d0f12') return 'dark';
    if (s === 'light' || s === '#f7f7f4' || s === '#efece5') return 'light';
    if (s === 'neon' || s === 'midnight' || s === 'aurora' || s === '#0b1020' || s === '#080c18') return 'neon';
    if (s === 'mint' || s === 'emerald' || MINT_BGS[s]) return 'mint';
    if (s.charAt(0) === '#') {
      var h = s.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (/^[0-9a-f]{6}$/.test(h)) {
        var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
        return (0.299 * r + 0.587 * g + 0.114 * b) >= 128 ? 'light' : 'neon';
      }
    }
    return 'dark';
  }

  var storedSkin = null;
  try { storedSkin = localStorage.getItem('aero_theme_skin'); } catch (e) {}
  var hostSkin = window.__AG_HOST_SKIN__ || null;
  var storedMode = null;
  try { storedMode = localStorage.getItem('aero_theme_mode'); } catch (e) {}
  var skin = normalizeSkin(storedSkin || hostSkin || storedMode || 'dark');
  var isLight = skin === 'light';

  try {
    localStorage.setItem('aero_theme_skin', skin);
    localStorage.setItem('aero_theme_mode', isLight ? 'light' : 'dark');
  } catch (e) {}

  try {
    var root = document.documentElement;
    if (root) {
      root.setAttribute('data-ag-skin', skin);
      root.classList.toggle('light', isLight);
      root.classList.toggle('dark', !isLight);
      root.style.colorScheme = isLight ? 'light' : 'dark';
    }
  } catch (e) {}
})();

