/**
 * patches/composer_polish.js - UX-06 Mobile Composer Ergonomics:
 *   - Safe-area bottom clearance & keyboard-open relaxation (.aero-composer-kb)
 *   - Crisp dark/light focus aura (.aero-composer-focused + :focus-within)
 *   - Non-destructive long-prompt helper (#aero-composer-meta) with Expand & Copy
 *   - Pure ES5, passive listeners, rAF-batched reads, zero input interference
 */
(function () {
  'use strict';
  if (window.__AG_COMPOSER_POLISH__) return;
  window.__AG_COMPOSER_POLISH__ = true;

  var STYLE_ID = 'aero-composer-polish-style', META_ID = 'aero-composer-meta';
  var EXCLUDE_SEL = '#aero-sheet-overlay,#aero-steps-card,[role="dialog"],aside,[data-sidebar]';
  var EDITOR_SEL = '[data-lexical-editor],textarea,[contenteditable="true"]';
  var CHAR_THRESHOLD = 280, LINE_THRESHOLD = 6, KB_SHRINK_PX = 140, LIVE_DEBOUNCE_MS = 250, COPY_RESET_MS = 1400;

  var activeComposer = null, activeEditor = null;
  var metaBar = null, counterEl = null, expandBtn = null, copyBtn = null;
  var focusedState = false, expandedState = false, metaVisible = false;
  var rafId = 0, liveTimer = null, copyTimer = null, lastCounterText = '';

  function buildStyles() {
    var uiFont = "'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif";
    var mono = "var(--font-mono,'JetBrains Mono','Cascadia Code',ui-monospace,SFMono-Regular,Menlo,monospace)";
    var M = '#' + META_ID;
    return [
      '.surface-composer{padding-bottom:max(8px,env(safe-area-inset-bottom));}',
      'html.aero-composer-kb .surface-composer,.surface-composer.aero-composer-kb{padding-bottom:4px!important;}',
      '.surface-composer button:not(.aero-cm-btn),.surface-composer-card button:not(.aero-cm-btn),.aero-composer-host button:not(.aero-cm-btn){touch-action:manipulation;-webkit-tap-highlight-color:transparent;min-height:36px;padding-block:4px;}',
      'html:not(.light) .surface-composer-card.aero-composer-focused,html.dark .surface-composer-card.aero-composer-focused,html:not(.light) .surface-composer-card:focus-within,html.dark .surface-composer-card:focus-within,html:not(.light) .aero-composer-host.aero-composer-focused,html.dark .aero-composer-host.aero-composer-focused{background:rgba(15,23,44,0.84)!important;border:1px solid rgba(125,166,255,0.52)!important;box-shadow:0 0 0 2px rgba(125,166,255,0.18),0 10px 28px rgba(4,8,20,0.48),inset 0 1px 0 rgba(255,255,255,0.16)!important;}',
      'html.light .surface-composer-card.aero-composer-focused,html.light .surface-composer-card:focus-within,html.light .aero-composer-host.aero-composer-focused{background:rgba(255,255,255,0.92)!important;border:1px solid rgba(2,132,199,0.48)!important;box-shadow:0 0 0 2px rgba(2,132,199,0.15),0 6px 20px rgba(15,23,42,0.10)!important;}',
      '.aero-composer-expanded [data-lexical-editor],.aero-composer-expanded textarea,.aero-composer-expanded [contenteditable="true"]{max-height:48vh!important;max-height:min(48vh,48dvh)!important;overflow-y:auto!important;}',
      M + '{position:relative;z-index:20;display:none;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px 4px 10px;margin:0 0 6px;border-radius:12px;box-sizing:border-box;font-family:' + uiFont + ';line-height:1.2;user-select:none;-webkit-user-select:none;}' + M + '.ag-visible{display:flex;}',
      M + ' .aero-cm-count{font-family:' + mono + ';font-size:11px;font-weight:600;letter-spacing:.15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' + M + ' .aero-cm-actions{display:inline-flex;align-items:center;gap:6px;flex-shrink:0;}',
      M + ' .aero-cm-btn{display:inline-flex;align-items:center;justify-content:center;min-height:28px;padding:0 9px;border-radius:8px;font-family:' + uiFont + ';font-size:11px;font-weight:600;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;border:1px solid transparent;background:transparent;}',
      'html:not(.light) ' + M + ',html.dark ' + M + '{background:rgba(15,23,44,0.90);border:1px solid rgba(147,183,255,0.24);color:#dce8ff;box-shadow:0 4px 14px rgba(4,8,20,0.34);}' +
      'html:not(.light) ' + M + ' .aero-cm-btn,html.dark ' + M + ' .aero-cm-btn{color:#dce8ff;background:rgba(147,183,255,0.08);border-color:rgba(147,183,255,0.20);}',
      'html:not(.light) ' + M + ' .aero-cm-btn[aria-pressed="true"],html.dark ' + M + ' .aero-cm-btn[aria-pressed="true"]{color:#7da6ff;background:rgba(125,166,255,0.20);border-color:rgba(125,166,255,0.52);}' +
      'html:not(.light) ' + M + ' .aero-cm-btn[data-copied="1"],html.dark ' + M + ' .aero-cm-btn[data-copied="1"]{color:#7ee0b8;background:rgba(126,224,184,0.14);border-color:rgba(126,224,184,0.45);}',
      'html:not(.light) ' + M + ' .aero-cm-btn:focus-visible,html.dark ' + M + ' .aero-cm-btn:focus-visible{outline:none;box-shadow:0 0 0 2px #7da6ff;}',
      'html.light ' + M + '{background:rgba(255,255,255,0.94);border:1px solid rgba(15,23,42,0.12);color:#0f172a;box-shadow:0 4px 12px rgba(15,23,42,0.08);}' +
      'html.light ' + M + ' .aero-cm-btn{color:#0f172a;background:rgba(15,23,42,0.05);border-color:rgba(15,23,42,0.12);}',
      'html.light ' + M + ' .aero-cm-btn[aria-pressed="true"]{color:#0284c7;background:rgba(2,132,199,0.12);border-color:rgba(2,132,199,0.44);}' +
      'html.light ' + M + ' .aero-cm-btn[data-copied="1"]{color:#047857;background:rgba(4,120,87,0.10);border-color:rgba(4,120,87,0.38);}',
      'html.light ' + M + ' .aero-cm-btn:focus-visible{outline:none;box-shadow:0 0 0 2px #0284c7;}',
      '@media (prefers-reduced-motion:no-preference){.surface-composer-card,.aero-composer-host,' + M + ' .aero-cm-btn{transition:border-color 160ms cubic-bezier(.22,1,.36,1),box-shadow 160ms cubic-bezier(.22,1,.36,1),background-color 160ms cubic-bezier(.22,1,.36,1),color 160ms cubic-bezier(.22,1,.36,1);}}',
      '@media (prefers-reduced-motion:reduce){.surface-composer-card,.aero-composer-host,' + M + ',' + M + ' .aero-cm-btn{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style'); st.id = STYLE_ID; st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }
  function triggerHaptic() { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger('light'); } catch (_) {} }
  function isExcluded(el) {
    if (!el || el.nodeType !== 1 || el.isConnected === false) return true;
    try { return !!(el.matches && el.matches(EXCLUDE_SEL)) || !!(el.closest && el.closest(EXCLUDE_SEL)); } catch (_) { return true; }
  }
  function isEditorNode(el) { if (!el || el.nodeType !== 1 || isExcluded(el)) return false; try { return !!(el.matches && el.matches(EDITOR_SEL)); } catch (_) { return false; } }
  function findClosestEditor(node) {
    var el = (node && node.nodeType === 1) ? node : (node && node.parentNode);
    if (!el || el.nodeType !== 1 || isExcluded(el)) return null;
    try {
      if (el.matches && el.matches(EDITOR_SEL)) return el;
      var found = el.closest ? el.closest(EDITOR_SEL) : null;
      return (found && !isExcluded(found)) ? found : null;
    } catch (_) { return null; }
  }
  function composerFromEditor(ed) {
    if (!ed || isExcluded(ed)) return null;
    try { var cand = ed.closest && ed.closest('.surface-composer-card,.surface-composer,form,footer'); if (cand && !isExcluded(cand)) return cand; } catch (_) {}
    return (ed.parentElement && !isExcluded(ed.parentElement)) ? ed.parentElement : null;
  }
  function queryAllowed(sel) { var list = document.querySelectorAll(sel); for (var i = 0; i < list.length; i++) if (!isExcluded(list[i])) return list[i]; return null; }

  function discoverComposer(hintEditor) {
    var ed = (hintEditor && isEditorNode(hintEditor)) ? hintEditor : null;
    var comp = ed ? composerFromEditor(ed) : null;
    if (!comp) comp = queryAllowed('.surface-composer-card') || queryAllowed('.surface-composer');
    if (!comp) {
      ed = queryAllowed('[data-lexical-editor]') || queryAllowed('footer textarea') || queryAllowed('form textarea');
      if (ed) comp = composerFromEditor(ed);
    }
    if (comp && !ed) {
      var inside = comp.querySelectorAll(EDITOR_SEL);
      for (var i = 0; i < inside.length; i++) if (!isExcluded(inside[i])) { ed = inside[i]; break; }
    }
    if (activeComposer && activeComposer !== comp) {
      activeComposer.classList.remove('aero-composer-focused', 'aero-composer-expanded', 'aero-composer-kb');
    }
    activeComposer = comp; activeEditor = ed;
    if (activeComposer) {
      activeComposer.classList.add('aero-composer-host');
      if (expandedState) activeComposer.classList.add('aero-composer-expanded');
    }
    return activeComposer;
  }

  function readDraftText(ed) {
    if (!ed || ed.isConnected === false) return '';
    var raw = (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT')
      ? (ed.value || '')
      : ((typeof ed.innerText === 'string' && ed.innerText.length) ? ed.innerText : (ed.textContent || ''));
    raw = raw.replace(/\r\n?/g, '\n');
    return (raw === '\n' || raw.replace(/\n/g, '').length === 0) ? '' : raw;
  }
  function countDraftStats(text) {
    if (!text) return { chars: 0, lines: 0 };
    var norm = text.charAt(text.length - 1) === '\n' ? text.slice(0, -1) : text;
    return norm ? { chars: norm.length, lines: norm.split('\n').length } : { chars: 0, lines: 0 };
  }
  function fallbackCopy(text) {
    var ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      (document.body || document.documentElement).appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      return !!document.execCommand('copy');
    } catch (_) { return false; }
    finally { if (ta && ta.parentNode) ta.parentNode.removeChild(ta); }
  }
  function copyDraftText(text, onDone) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { navigator.clipboard.writeText(text).then(function () { onDone(true); }, function () { onDone(fallbackCopy(text)); }); return; } catch (_) {}
    }
    onDone(fallbackCopy(text));
  }
  function updateExpandButton() {
    if (!expandBtn) return;
    expandBtn.textContent = expandedState ? 'Compact' : 'Expand';
    expandBtn.setAttribute('aria-pressed', expandedState ? 'true' : 'false');
    expandBtn.setAttribute('aria-label', expandedState ? 'Compact composer' : 'Expand composer');
  }
  function setExpanded(next) {
    expandedState = !!next;
    if (!activeComposer || activeComposer.isConnected === false) discoverComposer(null);
    if (activeComposer) activeComposer.classList.toggle('aero-composer-expanded', expandedState);
    updateExpandButton();
    return expandedState;
  }
  function makeBtn(cls, text, label, onClick) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'aero-cm-btn ' + cls;
    if (text) b.textContent = text;
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  function ensureMetaBar(comp) {
    if (!comp || !comp.parentNode) return null;
    if (!metaBar) metaBar = document.getElementById(META_ID);
    if (!metaBar) {
      metaBar = document.createElement('div');
      metaBar.id = META_ID; metaBar.setAttribute('aria-hidden', 'true');
      counterEl = document.createElement('span'); counterEl.className = 'aero-cm-count';
      counterEl.setAttribute('aria-live', 'polite'); counterEl.setAttribute('aria-atomic', 'true');
      var actions = document.createElement('div'); actions.className = 'aero-cm-actions';
      expandBtn = makeBtn('aero-cm-expand', '', '', function (ev) {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        setExpanded(!expandedState); triggerHaptic();
      });
      updateExpandButton();
      copyBtn = makeBtn('aero-cm-copy', 'Copy', 'Copy draft', function (ev) {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        var draft = readDraftText(activeEditor);
        if (!draft) return;
        copyDraftText(draft, function (ok) {
          if (copyTimer) clearTimeout(copyTimer);
          if (ok) triggerHaptic();
          copyBtn.setAttribute('data-copied', ok ? '1' : '0');
          copyBtn.textContent = ok ? 'Copied' : 'Failed';
          copyBtn.setAttribute('aria-label', ok ? 'Draft copied' : 'Copy failed');
          copyTimer = setTimeout(function () {
            copyTimer = null; if (!copyBtn) return;
            copyBtn.removeAttribute('data-copied'); copyBtn.textContent = 'Copy'; copyBtn.setAttribute('aria-label', 'Copy draft');
          }, COPY_RESET_MS);
        });
      });
      actions.appendChild(expandBtn); actions.appendChild(copyBtn);
      metaBar.appendChild(counterEl); metaBar.appendChild(actions);
    } else if (!counterEl) {
      counterEl = metaBar.querySelector('.aero-cm-count'); expandBtn = metaBar.querySelector('.aero-cm-expand'); copyBtn = metaBar.querySelector('.aero-cm-copy');
    }
    if (metaBar.parentNode !== comp.parentNode || metaBar.nextSibling !== comp) comp.parentNode.insertBefore(metaBar, comp);
    return metaBar;
  }

  function setCounterText(text, immediate) {
    if (!counterEl || text === lastCounterText) return;
    if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; }
    if (immediate) { lastCounterText = text; counterEl.textContent = text; return; }
    liveTimer = setTimeout(function () { liveTimer = null; lastCounterText = text; if (counterEl) counterEl.textContent = text; }, LIVE_DEBOUNCE_MS);
  }
  function readVisualHeight() {
    var root = document.documentElement;
    if (root && root.style) {
      var raw = parseFloat(root.style.getPropertyValue('--agy-vvh'));
      if (isFinite(raw) && raw > 0) return raw;
    }
    return (window.visualViewport && window.visualViewport.height > 0) ? window.visualViewport.height : (window.innerHeight || 0);
  }
  function syncKeyboardState() {
    var ih = window.innerHeight || 0, vvh = readVisualHeight(), kbOpen = !!(ih > 0 && vvh > 0 && (ih - vvh) > KB_SHRINK_PX);
    if (document.documentElement && document.documentElement.classList) document.documentElement.classList.toggle('aero-composer-kb', kbOpen);
    if (activeComposer && activeComposer.classList) activeComposer.classList.toggle('aero-composer-kb', kbOpen);
  }
  function syncFocusState() {
    var ae = document.activeElement, ed = findClosestEditor(ae);
    if (ed) discoverComposer(ed);
    focusedState = !!(activeComposer && ae && activeComposer.contains(ae) && (ed || isEditorNode(ae)));
    if (activeComposer && activeComposer.classList) activeComposer.classList.toggle('aero-composer-focused', focusedState);
  }
  function syncDraftState(immediateLive) {
    if (!activeComposer || activeComposer.isConnected === false) discoverComposer(null);
    if (!activeComposer) return;
    var stats = countDraftStats(readDraftText(activeEditor));
    if (stats.chars >= CHAR_THRESHOLD || stats.lines >= LINE_THRESHOLD) {
      ensureMetaBar(activeComposer);
      var label = stats.chars + ' chars \u00b7 ' + stats.lines + (stats.lines === 1 ? ' line' : ' lines');
      var justShown = !metaVisible; metaVisible = true;
      if (metaBar) { metaBar.classList.add('ag-visible'); metaBar.setAttribute('aria-hidden', 'false'); }
      setCounterText(label, immediateLive || justShown);
    } else {
      if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; }
      metaVisible = false;
      if (metaBar) { metaBar.classList.remove('ag-visible'); metaBar.setAttribute('aria-hidden', 'true'); }
      if (stats.chars === 0 && expandedState) setExpanded(false);
    }
  }

  function runFrame() { rafId = 0; syncKeyboardState(); syncFocusState(); syncDraftState(false); }
  function scheduleRefresh() {
    if (document.visibilityState === 'hidden') return;
    if (!rafId) rafId = window.requestAnimationFrame(runFrame);
  }
  function refresh() { if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; } syncKeyboardState(); syncFocusState(); syncDraftState(true); }
  function onFocusOrInput(ev) { var ed = findClosestEditor(ev && ev.target); if (ed) activeEditor = ed; scheduleRefresh(); }
  function onDocumentClick(ev) { if (activeComposer && ev && ev.target && activeComposer.contains(ev.target)) scheduleRefresh(); }
  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; }
      if (copyTimer) {
        clearTimeout(copyTimer); copyTimer = null;
        if (copyBtn) { copyBtn.removeAttribute('data-copied'); copyBtn.textContent = 'Copy'; copyBtn.setAttribute('aria-label', 'Copy draft'); }
      }
      if (activeEditor && !activeEditor.isConnected) activeEditor = null;
      if (activeComposer && !activeComposer.isConnected) activeComposer = null;
      return;
    }
    scheduleRefresh();
  }

  function init() {
    injectStyles();
    document.addEventListener('focusin', onFocusOrInput, { passive: true });
    document.addEventListener('focusout', scheduleRefresh, { passive: true });
    document.addEventListener('input', onFocusOrInput, { passive: true });
    document.addEventListener('click', onDocumentClick, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
    window.addEventListener('resize', scheduleRefresh, { passive: true });
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', scheduleRefresh, { passive: true });
    }
    if (document.readyState === 'loading' || !document.body) {
      document.addEventListener('DOMContentLoaded', scheduleRefresh, { once: true, passive: true });
    } else { scheduleRefresh(); }
  }

  init();

  window.__agComposerPolish = {
    installed: true,
    isFocused: function () { return focusedState; }, isExpanded: function () { return expandedState; },
    setExpanded: setExpanded, refresh: refresh
  };
})();

