/**
 * patches/accent_themes.js - AgArmor Control Sheet Quick Search, 4-Skin API & Live Diagnostics (ES5):
 *   - Supports all 4 calibrated skins (light / dark / neon / mint) via CSS vars from aero_ui.js
 *   - Injects Quick Search toggle and Live Diagnostics + Copy card into #aero-sheet
 *   - Pure ES5 IIFE, textContent-only DOM, zero polling, preserves window.__agAccentThemes API
 */
(function () {
  'use strict';
  if (window.__AG_ACCENT_THEMES__) return;
  window.__AG_ACCENT_THEMES__ = true;

  var STYLE_ID = 'aero-accent-themes-style';
  var OVERLAY_ID = 'aero-sheet-overlay', STATUS_URL = '/__agarmor_status', UI_ATTR = 'data-aero-accent-ui';
  var COPY_RESET_MS = 1500, TOAST_MS = 1800;

  var PRESET_LIST = [
    { id: 'light', label: 'Light', name: 'Ink-on-Paper' },
    { id: 'dark', label: 'Dark', name: 'Obsidian Graphite' },
    { id: 'neon', label: 'Neon', name: 'Midnight Aurora' },
    { id: 'mint', label: 'Mint', name: 'Matte Dark Mint' }
  ];

  var cachedStatus = null, statusFetching = false;
  var bodyObserver = null, overlayObserver = null, watchedOverlay = null, toastTimer = 0, ui = null;

  function lsGet(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (_) { return null; } }
  function haptic(kind) { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind || 'tick'); } catch (_) {} }
  function cleanInt(v) { var n = parseInt(v, 10); return isFinite(n) && n >= 0 ? n : 0; }
  function setPressed(node, on) { if (node) node.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function cleanStr(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').replace(/https?:\/\/\S+/gi, '[redacted-url]').replace(/\?[^\s]+/g, '');
    return (maxLen && s.length > maxLen) ? s.slice(0, maxLen) : s;
  }

  function buildStyles() {
    return [
      '#aero-pill .aero-dot,.ag-sh-dot{background:var(--outline-border,#e8e6df);box-shadow:0 0 0 2px var(--onyx-key,rgba(232,230,223,.16));}',
      '#aero-reading-bar-fill{background:var(--outline-border,#e8e6df);}',
      'blockquote{border-left-color:var(--active-border,var(--outline-border));}',
      '.ag-seg-btn[aria-pressed="true"],.ag-tog-btn[aria-pressed="true"]{background:var(--card,#1b1f24);border-color:var(--outline-border,#e8e6df);color:var(--foreground,#f2f4f7);}',
      '.ag-sh-btn:focus-visible,.ag-seg-btn:focus-visible,.ag-tog-btn:focus-visible,#aero-chat-search .aero-search-input:focus-visible,#aero-chat-search .aero-search-btn:focus-visible{outline:2px solid var(--focus,#e8e6df);outline-offset:2px;}',
      '.aero-search-hit.ag-active{outline:1.5px solid var(--outline-border,#e8e6df);}',
      '.ag-accent-ui{display:flex;flex-direction:column;gap:8px;width:100%;}',
      '.ag-diag-head{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;}.ag-diag-copy{flex:0 0 auto;min-height:40px;}.ag-diag-summary{font-size:11px;line-height:1.45;word-break:break-word;margin-top:2px;color:var(--muted-foreground,#808b98);}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style'); st.id = STYLE_ID; st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function showToast(msg) {
    var clean = cleanStr(msg, 120);
    if (!clean || !document.body) return;
    var toast = document.getElementById('aero-toast');
    if (!toast) { toast = document.createElement('div'); toast.id = 'aero-toast'; document.body.appendChild(toast); }
    toast.textContent = clean; toast.classList.add('show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastTimer = 0; if (toast) toast.classList.remove('show'); }, TOAST_MS);
  }

  function getPreset() {
    if (window.__agSkin && typeof window.__agSkin.get === 'function') return window.__agSkin.get();
    var r = document.documentElement && document.documentElement.getAttribute('data-ag-skin');
    return r || lsGet('aero_theme_skin') || 'dark';
  }

  function setPreset(id) {
    var skin = id;
    if (window.__agSkin && typeof window.__agSkin.apply === 'function') {
      skin = window.__agSkin.apply(id || getPreset(), !!id, !!id);
    } else {
      skin = id || 'dark';
    }
    if (document.documentElement) document.documentElement.setAttribute('data-aero-accent', skin);
    refreshUi();
    return skin;
  }

  function listPresets() {
    var out = [];
    for (var i = 0; i < PRESET_LIST.length; i++) out.push({ id: PRESET_LIST[i].id, label: PRESET_LIST[i].label, name: PRESET_LIST[i].name });
    return out;
  }

  function readConnState() { try { if (window.__agConnHud && typeof window.__agConnHud.getState === 'function') return cleanStr(window.__agConnHud.getState(), 24) || 'unknown'; } catch (_) {} return 'n/a'; }
  function readMsgCount() { try { if (window.__agMsgActions && typeof window.__agMsgActions.getCount === 'function') return cleanInt(window.__agMsgActions.getCount()); } catch (_) {} return 0; }
  function readReadingProgress() {
    try {
      if (window.__agReadingBar && typeof window.__agReadingBar.getProgress === 'function') {
        var p = Number(window.__agReadingBar.getProgress());
        if (isFinite(p)) return Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
      }
    } catch (_) {}
    return 'n/a';
  }
  function readActiveOverlays() {
    try {
      if (window.__agLayoutHarmony && typeof window.__agLayoutHarmony.getActiveOverlays === 'function') {
        var ov = window.__agLayoutHarmony.getActiveOverlays() || {}, names = [];
        for (var k in ov) if (Object.prototype.hasOwnProperty.call(ov, k) && ov[k]) names.push(cleanStr(k, 24));
        return names.length ? names.join(',') : 'none';
      }
    } catch (_) {}
    return 'n/a';
  }
  function readPrefsSafe() {
    var out = { theme: getPreset(), density: lsGet('aero_density') === 'compact' ? 'compact' : 'cozy', fontScale: parseFloat(lsGet('aero_font_scale') || '1') || 1, swipeEnabled: !(lsGet('aero_swipe_enabled') === '0' || lsGet('aero_swipe_enabled') === 'false'), hapticsEnabled: !(lsGet('aero_haptics_enabled') === '0' || lsGet('aero_haptics_enabled') === 'false') };
    try {
      if (window.__agControlSheet && typeof window.__agControlSheet.getPrefs === 'function') {
        var p = window.__agControlSheet.getPrefs();
        if (p) {
          out.theme = p.theme || out.theme;
          out.density = p.density === 'compact' ? 'compact' : 'cozy';
          out.fontScale = isFinite(Number(p.fontScale)) ? Number(p.fontScale) : out.fontScale;
          out.swipeEnabled = !!p.swipeEnabled; out.hapticsEnabled = !!p.hapticsEnabled;
        }
      }
    } catch (_) {}
    return out;
  }

  function sanitizeStatus(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
      coreVersion: cleanStr(raw.coreVersion || 'unknown', 24),
      port: cleanInt(raw.port),
      frame: cleanStr(raw.frame || 'auto', 16),
      plugins: cleanInt(raw.plugins),
      shaped: cleanInt(raw.shaped),
      reframed: cleanInt(raw.reframed),
      probeRetries: cleanInt(raw.probeRetries),
      secretsMoved: cleanInt(raw.secretsMoved),
      hooksHandled: cleanInt(raw.hooksHandled)
    };
  }
  function fetchStatusOnDemand() {
    if (statusFetching || typeof window.fetch !== 'function') return;
    statusFetching = true;
    try {
      window.fetch(STATUS_URL, { cache: 'no-store', credentials: 'same-origin' })
        .then(function (r) { return (r && r.ok) ? r.json() : null; })
        .then(function (j) { if (j) cachedStatus = sanitizeStatus(j); })
        .catch(function () {})
        .then(function () { statusFetching = false; refreshUi(); });
    } catch (_) { statusFetching = false; }
  }

  function readUaSummary() {
    var ua = '';
    try { ua = (navigator && navigator.userAgent) ? String(navigator.userAgent) : ''; } catch (_) {}
    var am = /Android\s+([0-9.]+)/i.exec(ua), cm = /(?:Chrome|CriOS)\/([0-9.]+)/i.exec(ua), parts = ['AgArmor Android WebView'];
    if (am) parts.push('Android ' + cleanStr(am[1], 12));
    if (cm) parts.push('WebView/' + cleanStr(cm[1], 16));
    return parts.join(' | ');
  }
  function readViewportTag() {
    var w = Math.round(window.innerWidth || 0), h = Math.round(window.innerHeight || 0), dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
    return w + 'x' + h + '@' + dpr;
  }
  function buildSummaryLine() {
    var skin = getPreset();
    return readViewportTag() + ' \u00b7 ' + skin + ' \u00b7 conn:' + readConnState() + ' \u00b7 msgs:' + readMsgCount();
  }
  function getDiagnostics() {
    var p = readPrefsSafe();
    var lines = [
      'AgArmor Live Diagnostics', 'App: ' + readUaSummary(), 'Viewport: ' + readViewportTag(),
      'Prefs: theme=' + p.theme + ', steps=native, density=' + p.density + ', fontScale=' + p.fontScale + ', swipe=' + (p.swipeEnabled ? 'on' : 'off') + ', haptics=' + (p.hapticsEnabled ? 'on' : 'off'),
      'Runtime: conn=' + readConnState() + ', reading=' + readReadingProgress() + ', msgs=' + readMsgCount() + ', overlays=' + readActiveOverlays()
    ];
    lines.push(cachedStatus
      ? ('Proxy: core=v' + cachedStatus.coreVersion + ', port=' + cachedStatus.port + ', frame=' + cachedStatus.frame + ', plugins=' + cachedStatus.plugins + ', shaped=' + cachedStatus.shaped + ', reframed=' + cachedStatus.reframed + ', probeRetries=' + cachedStatus.probeRetries + ', secretsMoved=' + cachedStatus.secretsMoved + ', hooksHandled=' + cachedStatus.hooksHandled)
      : 'Proxy: unavailable');
    return lines.join('\n');
  }

  function fallbackCopy(text) {
    var ta = null;
    try {
      ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      (document.body || document.documentElement).appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      return !!document.execCommand('copy');
    } catch (_) { return false; }
    finally { if (ta && ta.parentNode) ta.parentNode.removeChild(ta); }
  }
  function writeClipboard(text, done) {
    if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); }); return; } catch (_) {}
    }
    done(fallbackCopy(text));
  }
  function setCopyBtnState(ok) {
    if (!ui || !ui.copyBtn) return;
    var btn = ui.copyBtn;
    if (btn._agDiagTimer) window.clearTimeout(btn._agDiagTimer);
    btn.textContent = ok ? 'Copied' : 'Failed';
    btn._agDiagTimer = window.setTimeout(function () { btn._agDiagTimer = 0; if (btn) btn.textContent = 'Copy Diagnostics'; }, COPY_RESET_MS);
  }
  function copyDiagnostics() {
    if (!cachedStatus) fetchStatusOnDemand();
    writeClipboard(getDiagnostics(), function (ok) { setCopyBtnState(ok); haptic(ok ? 'light' : 'error'); showToast(ok ? 'Diagnostics copied' : 'Copy failed'); });
    return true;
  }

  function refreshUi() {
    if (!ui) return;
    var hasSearch = !!(window.__agChatSearch && typeof window.__agChatSearch.open === 'function' && typeof window.__agChatSearch.close === 'function');
    if (hasSearch) {
      var open = typeof window.__agChatSearch.isOpen === 'function' && !!window.__agChatSearch.isOpen();
      ui.searchBtn.disabled = false; ui.searchBtn.removeAttribute('aria-disabled');
      ui.searchBtn.textContent = open ? 'Close' : 'Open'; setPressed(ui.searchBtn, open);
    } else {
      ui.searchBtn.disabled = true; ui.searchBtn.setAttribute('aria-disabled', 'true');
      ui.searchBtn.textContent = 'Unavailable'; setPressed(ui.searchBtn, false);
    }
    ui.diagSummary.textContent = buildSummaryLine();
  }

  function mountSheetUi(overlay) {
    if (!overlay) return;
    var sheet = overlay.querySelector('#aero-sheet'), list = sheet ? sheet.querySelector('.ag-ctrl-list') : null;
    if (!list) return;
    if (list.querySelector('[' + UI_ATTR + '="1"]')) { refreshUi(); return; }

    var wrap = el('div', 'ag-accent-ui'); wrap.setAttribute(UI_ATTR, '1');

    var searchCard = el('div', 'ag-ctrl-card'), searchInfo = el('div'), searchSeg = el('div', 'ag-seg');
    searchInfo.appendChild(el('div', 'ag-row-lbl', 'Quick Search')); searchInfo.appendChild(el('div', 'ag-row-sub', 'Toggle in-chat search bar'));
    var searchBtn = el('button', 'ag-tog-btn', 'Open'); searchBtn.type = 'button'; searchBtn.setAttribute('aria-label', 'Toggle Quick Search');
    searchBtn.addEventListener('click', function () {
      if (!window.__agChatSearch) return;
      var open = typeof window.__agChatSearch.isOpen === 'function' && !!window.__agChatSearch.isOpen();
      haptic('tick');
      if (open) { if (typeof window.__agChatSearch.close === 'function') window.__agChatSearch.close(); refreshUi(); }
      else {
        if (window.__agControlSheet && typeof window.__agControlSheet.close === 'function') window.__agControlSheet.close();
        if (typeof window.__agChatSearch.open === 'function') window.__agChatSearch.open();
      }
    });
    searchSeg.appendChild(searchBtn); searchCard.appendChild(searchInfo); searchCard.appendChild(searchSeg); wrap.appendChild(searchCard);

    var diagCard = el('div', 'ag-ctrl-card ag-ctrl-col'), diagHead = el('div', 'ag-diag-head'), diagInfo = el('div');
    diagInfo.appendChild(el('div', 'ag-row-lbl', 'Live Diagnostics')); diagInfo.appendChild(el('div', 'ag-row-sub', 'Sanitized workspace snapshot'));
    var copyBtn = el('button', 'ag-sh-btn ag-diag-copy', 'Copy Diagnostics'); copyBtn.type = 'button'; copyBtn.setAttribute('aria-label', 'Copy diagnostics');
    copyBtn.addEventListener('click', function () { copyDiagnostics(); });
    diagHead.appendChild(diagInfo); diagHead.appendChild(copyBtn);
    var diagSummary = el('div', 'ag-diag-summary ag-mono', '');
    diagCard.appendChild(diagHead); diagCard.appendChild(diagSummary); wrap.appendChild(diagCard);

    list.appendChild(wrap);
    sheet.addEventListener('click', function () { refreshUi(); }, { passive: true });
    ui = { wrap: wrap, searchBtn: searchBtn, copyBtn: copyBtn, diagSummary: diagSummary };
    refreshUi();
  }

  function watchOverlay(overlay) {
    if (!overlay) return;
    mountSheetUi(overlay);
    if (watchedOverlay === overlay) return;
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    watchedOverlay = overlay;
    if (typeof window.MutationObserver !== 'function') return;
    overlayObserver = new MutationObserver(function () {
      mountSheetUi(overlay);
      if (overlay.classList && overlay.classList.contains('ag-open')) { refreshUi(); fetchStatusOnDemand(); }
    });
    try { overlayObserver.observe(overlay, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }

  function startBodyObserver() {
    if (!document.body) return;
    var existing = document.getElementById(OVERLAY_ID);
    if (existing) watchOverlay(existing);
    if (bodyObserver || typeof window.MutationObserver !== 'function') return;
    bodyObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; added && j < added.length; j++) {
          if (added[j] && added[j].nodeType === 1 && added[j].id === OVERLAY_ID) { watchOverlay(added[j]); return; }
        }
      }
    });
    try { bodyObserver.observe(document.body, { childList: true }); } catch (_) {}
  }

  injectStyles();
  if (document.documentElement) document.documentElement.setAttribute('data-aero-accent', getPreset());
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'hidden' && watchedOverlay && watchedOverlay.classList && watchedOverlay.classList.contains('ag-open')) refreshUi();
  }, { passive: true });
  if (document.readyState === 'loading' || !document.body) document.addEventListener('DOMContentLoaded', startBodyObserver, { once: true, passive: true });
  else startBodyObserver();

  window.__agAccentThemes = { installed: true, getPreset: getPreset, setPreset: setPreset, listPresets: listPresets, getDiagnostics: getDiagnostics, copyDiagnostics: copyDiagnostics, refreshUi: refreshUi };
})();

