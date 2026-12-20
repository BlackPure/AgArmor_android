/**
 * patches/quick_switch.js - UX-27 Recent Conversations Quick-Switch Strip:
 *   - Persists up to 5 recent /c/<id> conversations (localStorage -> sessionStorage -> memory)
 *   - Horizontal snap chip strip inside #aero-sheet between Live Status and Workspace Controls
 *   - Pure ES5 IIFE, textContent-only DOM, zero polling, dark/light + 4 Aero accent presets
 */
(function () {
  'use strict';
  if (window.__AG_QUICK_SWITCH__) return;
  window.__AG_QUICK_SWITCH__ = true;

  var STYLE_ID = 'aero-quick-switch-style', OVERLAY_ID = 'aero-sheet-overlay';
  var STORAGE_KEY = 'aero_recent_convs', UI_ATTR = 'data-aero-qs-ui', MAX_RECENT = 5;
  var CONV_RE = /^\/c\/([^/?#]+)/;
  var APP_SUFFIX_RE = /\s*[-|\u00b7\u2013\u2014]\s*(?:Jetski(?:\s+Web)?|Antigravity|AgArmor|AGY)\s*$/i;
  var GENERIC_TITLE_RE = /^(?:Jetski(?:\s+Web)?|Antigravity|AgArmor|AGY)$/i;

  var memCache = null, ui = null, navTimers = [];
  var bodyObserver = null, overlayObserver = null, titleObserver = null, watchedOverlay = null;

  function haptic(kind) { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind || 'tick'); } catch (_) {} }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = String(text); return n; }
  function normalizePath(raw) { if (typeof raw !== 'string') return ''; var m = CONV_RE.exec(raw.replace(/^\s+|\s+$/g, '')); return m && m[1] ? ('/c/' + m[1]) : ''; }
  function fallbackTitle(path) { var m = CONV_RE.exec(path || ''); return m && m[1] ? ('Chat ' + m[1].slice(0, 8)) : ''; }
  function sanitizeTitle(raw) {
    if (raw == null) return '';
    var s = String(raw).replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    return !s ? '' : (s.length > 36 ? (s.slice(0, 35).replace(/\s+$/, '') + '\u2026') : s);
  }

  function readStorageRaw() {
    try { if (window.localStorage) { var v = window.localStorage.getItem(STORAGE_KEY); if (v !== null) return v; } } catch (_) {}
    try { if (window.sessionStorage) return window.sessionStorage.getItem(STORAGE_KEY); } catch (_) {}
    return null;
  }
  function writeStorageRaw(raw) {
    try { if (window.localStorage) { window.localStorage.setItem(STORAGE_KEY, raw); return; } } catch (_) {}
    try { if (window.sessionStorage) window.sessionStorage.setItem(STORAGE_KEY, raw); } catch (_) {}
  }
  function removeStorageRaw() {
    try { if (window.localStorage) window.localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    try { if (window.sessionStorage) window.sessionStorage.removeItem(STORAGE_KEY); } catch (_) {}
  }

  function cloneList(list) { var out = [], i; for (i = 0; i < list.length; i++) out.push({ path: list[i].path, title: list[i].title, ts: list[i].ts }); return out; }
  function normalizeEntries(arr) {
    var out = [], seen = {}, i, item, p, t, ts;
    if (!arr || !arr.length) return out;
    for (i = 0; i < arr.length && out.length < MAX_RECENT; i++) {
      item = arr[i];
      if (!item || typeof item !== 'object') continue;
      p = normalizePath(item.path);
      if (!p || Object.prototype.hasOwnProperty.call(seen, p)) continue;
      seen[p] = true;
      t = sanitizeTitle(item.title) || fallbackTitle(p);
      ts = typeof item.ts === 'number' && isFinite(item.ts) ? item.ts : 0;
      out.push({ path: p, title: t, ts: ts });
    }
    return out;
  }
  function loadEntries(force) {
    if (memCache !== null && !force) return memCache;
    var parsed = null;
    try { var raw = readStorageRaw(); if (raw) parsed = JSON.parse(raw); } catch (_) {}
    memCache = Array.isArray(parsed) ? normalizeEntries(parsed) : [];
    return memCache;
  }
  function saveEntries(list) { memCache = normalizeEntries(list); try { writeStorageRaw(JSON.stringify(memCache)); } catch (_) {} return memCache; }

  function resolveTitle(path) {
    try {
      var links = document.querySelectorAll('a[href]');
      for (var i = 0; i < links.length; i++) {
        if (normalizePath(links[i].getAttribute('href') || '') === path) {
          var lt = sanitizeTitle(links[i].textContent || '');
          if (lt && !GENERIC_TITLE_RE.test(lt)) return { title: lt, generic: false };
        }
      }
    } catch (_) {}
    try {
      var dt = String(document.title || '').replace(APP_SUFFIX_RE, '').replace(/^\s+|\s+$/g, '');
      if (dt && !GENERIC_TITLE_RE.test(dt)) { var clean = sanitizeTitle(dt); if (clean) return { title: clean, generic: false }; }
    } catch (_) {}
    return { title: fallbackTitle(path), generic: true };
  }

  function getRecent() { return cloneList(loadEntries(false)); }
  function recordCurrent() {
    var path = normalizePath((window.location && window.location.pathname) || '');
    if (!path) return null;
    var entries = loadEntries(false), existing = null, next = [], i;
    for (i = 0; i < entries.length; i++) { if (entries[i].path === path) existing = entries[i]; else next.push(entries[i]); }
    var resolved = resolveTitle(path), fb = fallbackTitle(path), title = resolved.title || fb;
    if (resolved.generic && existing && existing.title && existing.title !== fb) title = existing.title;
    var entry = { path: path, title: title, ts: Date.now() };
    next.unshift(entry);
    saveEntries(next.slice(0, MAX_RECENT));
    refreshUi();
    return { path: entry.path, title: entry.title, ts: entry.ts };
  }
  function clearRecent() { memCache = []; removeStorageRaw(); refreshUi(); return []; }

  function clearNavTimers() { while (navTimers.length) { try { window.clearTimeout(navTimers.pop()); } catch (_) {} } }
  function scheduleRecord() {
    clearNavTimers();
    if (document.visibilityState === 'hidden') return;
    navTimers.push(window.setTimeout(recordCurrent, 250));
    navTimers.push(window.setTimeout(recordCurrent, 1200));
  }
  function findLinkForPath(path) {
    try {
      var links = document.querySelectorAll('a[href]');
      for (var i = 0; i < links.length; i++) if (normalizePath(links[i].getAttribute('href') || '') === path) return links[i];
    } catch (_) {}
    return null;
  }
  function switchTo(path) {
    var target = normalizePath(path);
    if (!target) return false;
    if (normalizePath((window.location && window.location.pathname) || '') === target) { recordCurrent(); return true; }
    var link = findLinkForPath(target);
    if (link && typeof link.click === 'function') { try { link.click(); scheduleRecord(); return true; } catch (_) {} }
    try {
      if (window.history && typeof window.history.pushState === 'function') {
        window.history.pushState(null, '', target);
        var ev = null;
        if (typeof window.PopStateEvent === 'function') ev = new PopStateEvent('popstate', { state: null });
        else if (document.createEvent) { ev = document.createEvent('Event'); ev.initEvent('popstate', false, false); }
        if (ev) window.dispatchEvent(ev);
        recordCurrent(); scheduleRecord();
        return true;
      }
    } catch (_) {}
    try { window.location.assign(target); return true; } catch (_) {}
    return false;
  }

  function buildStyles() {
    return [
      '.ag-qs-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}.ag-qs-head .ag-sh-lbl{margin:0;}',
      '.ag-qs-clear{flex:0 0 auto;min-height:40px;padding:0 12px;border-radius:12px;border:1px solid transparent;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;}',
      '.ag-qs-strip{display:flex;align-items:center;gap:6px;overflow-x:auto;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:2px 0;}.ag-qs-strip::-webkit-scrollbar{display:none;}',
      '.ag-qs-chip{flex:0 0 auto;min-height:40px;max-width:176px;padding:0 12px;border-radius:999px;border:1px solid transparent;font-family:inherit;font-size:12px;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;scroll-snap-align:start;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;}',
      'html:not(.light) .ag-qs-chip,html.dark .ag-qs-chip,html:not(.light) .ag-qs-clear,html.dark .ag-qs-clear{background:rgba(147,183,255,.07);border-color:rgba(147,183,255,.18);color:#edf3ff;}',
      'html:not(.light) .ag-qs-chip.ag-qs-active,html.dark .ag-qs-chip.ag-qs-active{background:var(--aero-accent-soft,rgba(125,166,255,.26));border-color:var(--aero-accent-border,#cfe0ff);color:#fff;box-shadow:0 0 10px var(--aero-accent-glow,rgba(125,166,255,.32));}',
      'html.light .ag-qs-chip,html.light .ag-qs-clear{background:rgba(15,23,42,.04);border-color:rgba(15,23,42,.12);color:#0f172a;}',
      'html.light .ag-qs-chip.ag-qs-active{background:var(--aero-accent-soft,rgba(2,132,199,.14));border-color:var(--aero-accent-border,#0284c7);color:var(--aero-accent-ink,#0369a1);}',
      '.ag-qs-chip:focus-visible,.ag-qs-clear:focus-visible{outline:2px solid var(--aero-accent,#7da6ff);outline-offset:2px;}',
      'html.light .ag-qs-chip:focus-visible,html.light .ag-qs-clear:focus-visible{outline-color:var(--aero-accent,#0284c7);}',
      '@media (prefers-reduced-motion:no-preference){.ag-qs-chip,.ag-qs-clear{transition:background-color 140ms ease,border-color 140ms ease,color 140ms ease,box-shadow 140ms ease;}}',
      '@media (prefers-reduced-motion:reduce){.ag-qs-chip,.ag-qs-clear{transition:none!important;}}'
    ].join('\n');
  }
  function injectStyles() {
    try {
      if (document.getElementById(STYLE_ID)) return;
      var st = document.createElement('style'); st.id = STYLE_ID; st.textContent = buildStyles();
      (document.head || document.documentElement).appendChild(st);
    } catch (_) {}
  }

  function refreshUi() {
    if (!ui || document.visibilityState === 'hidden') return;
    var list = loadEntries(false), empty = list.length === 0;
    ui.section.hidden = empty; ui.section.style.display = empty ? 'none' : '';
    ui.clearBtn.hidden = empty; ui.clearBtn.style.display = empty ? 'none' : '';
    ui.strip.textContent = '';
    if (empty) return;
    var cur = normalizePath((window.location && window.location.pathname) || '');
    for (var i = 0; i < list.length; i++) {
      (function (item) {
        var active = item.path === cur;
        var chip = el('button', active ? 'ag-qs-chip ag-qs-active' : 'ag-qs-chip', item.title);
        chip.type = 'button'; chip.setAttribute('data-qs-path', item.path);
        if (active) chip.setAttribute('aria-current', 'page');
        chip.addEventListener('click', function () {
          haptic('light');
          try { if (window.__agControlSheet && typeof window.__agControlSheet.close === 'function') window.__agControlSheet.close(); } catch (_) {}
          switchTo(item.path);
        });
        ui.strip.appendChild(chip);
      })(list[i]);
    }
  }

  function mountSheetUi(overlay) {
    if (!overlay || document.visibilityState === 'hidden') return;
    var sheet = overlay.querySelector('#aero-sheet');
    if (!sheet) return;
    if (sheet.querySelector('[' + UI_ATTR + '="1"]')) { refreshUi(); return; }

    var section = el('section', 'ag-sh-sec');
    section.setAttribute(UI_ATTR, '1'); section.setAttribute('role', 'region'); section.setAttribute('aria-label', 'Recent conversations');
    var head = el('div', 'ag-qs-head');
    head.appendChild(el('div', 'ag-sh-lbl', 'Recent Chats'));
    var clearBtn = el('button', 'ag-qs-clear', 'Clear');
    clearBtn.type = 'button'; clearBtn.setAttribute('aria-label', 'Clear recent conversations');
    clearBtn.addEventListener('click', function () { haptic('tick'); clearRecent(); });
    head.appendChild(clearBtn);

    var strip = el('div', 'ag-qs-strip'); strip.setAttribute('data-no-swipe', '1');
    section.appendChild(head); section.appendChild(strip);

    var firstSec = sheet.querySelector('.ag-sh-sec');
    if (firstSec && firstSec.parentNode === sheet) sheet.insertBefore(section, firstSec.nextSibling);
    else sheet.appendChild(section);
    ui = { section: section, clearBtn: clearBtn, strip: strip };
    refreshUi();
  }

  function disconnectObservers() {
    clearNavTimers();
    if (bodyObserver) { try { bodyObserver.disconnect(); } catch (_) {} bodyObserver = null; }
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    if (titleObserver) { try { titleObserver.disconnect(); } catch (_) {} titleObserver = null; }
    watchedOverlay = null;
  }
  function startTitleObserver() {
    if (titleObserver || document.visibilityState === 'hidden' || typeof window.MutationObserver !== 'function') return;
    var titleEl = document.querySelector('title');
    if (!titleEl) return;
    titleObserver = new MutationObserver(function () {
      if (document.visibilityState !== 'hidden' && normalizePath((window.location && window.location.pathname) || '')) recordCurrent();
    });
    try { titleObserver.observe(titleEl, { childList: true, characterData: true, subtree: true }); } catch (_) {}
  }
  function watchOverlay(overlay) {
    if (!overlay || document.visibilityState === 'hidden') return;
    mountSheetUi(overlay);
    if (watchedOverlay === overlay) return;
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    watchedOverlay = overlay;
    if (typeof window.MutationObserver !== 'function') return;
    overlayObserver = new MutationObserver(function () {
      if (document.visibilityState === 'hidden') return;
      mountSheetUi(overlay);
      if (overlay.classList && overlay.classList.contains('ag-open')) { recordCurrent(); refreshUi(); }
    });
    try { overlayObserver.observe(overlay, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }
  function startObservers() {
    if (document.visibilityState === 'hidden') return;
    startTitleObserver();
    if (!document.body) return;
    var existing = document.getElementById(OVERLAY_ID);
    if (existing) watchOverlay(existing);
    if (bodyObserver || typeof window.MutationObserver !== 'function') return;
    bodyObserver = new MutationObserver(function (mutations) {
      if (document.visibilityState === 'hidden') return;
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; added && j < added.length; j++) if (added[j] && added[j].nodeType === 1 && added[j].id === OVERLAY_ID) { watchOverlay(added[j]); return; }
      }
    });
    try { bodyObserver.observe(document.body, { childList: true }); } catch (_) {}
  }

  injectStyles();
  recordCurrent();

  window.addEventListener('popstate', function () { recordCurrent(); refreshUi(); }, { passive: true });
  window.addEventListener('hashchange', function () { recordCurrent(); refreshUi(); }, { passive: true });
  window.addEventListener('storage', function (ev) { if (!ev || ev.key === null || ev.key === STORAGE_KEY) { loadEntries(true); refreshUi(); } }, { passive: true });
  document.addEventListener('click', function (ev) {
    var t = ev && ev.target;
    if (t && t.nodeType === 3) t = t.parentNode;
    if (t && t.nodeType === 1 && t.closest && t.closest('a[href^="/c/"]')) scheduleRecord();
  }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { disconnectObservers(); return; }
    loadEntries(true); recordCurrent(); startObservers();
    if (watchedOverlay && watchedOverlay.classList && watchedOverlay.classList.contains('ag-open')) refreshUi();
  }, { passive: true });
  if (document.readyState === 'loading' || !document.body) document.addEventListener('DOMContentLoaded', function () { recordCurrent(); startObservers(); }, { once: true, passive: true });
  else startObservers();

  window.__agQuickSwitch = { installed: true, getRecent: getRecent, recordCurrent: recordCurrent, clearRecent: clearRecent, switchTo: switchTo, refreshUi: refreshUi };
})();

