/**
 * patches/quick_chips.js - UX-07 Quick Starter Prompt Chips:
 *   - Collapsible frosted starter prompt rail (#aero-quick-chips) on empty/home views
 *   - Safe Lexical & textarea insertion without interfering with native typing
 *   - Dark & light themes, Mali GPU friendly, pure ES5, passive listeners
 */
(function () {
  'use strict';
  if (window.__AG_QUICK_CHIPS__) return;
  window.__AG_QUICK_CHIPS__ = true;

  var STYLE_ID = 'aero-quick-chips-style', ROOT_ID = 'aero-quick-chips', RAIL_ID = 'aero-quick-chips-rail';
  var STORAGE_KEY = 'aero_quick_chips_collapsed';
  var EXCLUDE_SEL = '#aero-sheet-overlay,#aero-steps-card,[role="dialog"],aside,[data-sidebar]';
  var EDITOR_SEL = '[data-lexical-editor],textarea,[contenteditable="true"]';
  var MSG_SEL = '.message-row,[data-message-id],[data-testid="message-row"],[data-testid*="chat-message"],[data-role="user"],[data-role="assistant"],[role="article"]';

  var CHIPS = [
    { label: 'Explain code', prompt: 'Explain how this code works step by step, including edge cases and data flow:\n' },
    { label: 'Debug error', prompt: 'Help me find the root cause of this error and suggest a minimal fix:\n' },
    { label: 'Write tests', prompt: 'Write focused unit tests covering happy paths and edge cases for:\n' },
    { label: 'Refactor', prompt: 'Refactor this for clarity, modularity, and performance without changing behavior:\n' },
    { label: 'Summarize diff', prompt: 'Summarize the key changes, risks, and behavioral impact of this diff:\n' },
    { label: 'Security check', prompt: 'Audit this code for security vulnerabilities, injection risks, and unsafe defaults:\n' }
  ];

  var rootEl = null, toggleBtn = null, railEl = null;
  var visibleState = false, collapsedState = readCollapsedPref();
  var rafId = 0, bodyObserver = null, htmlObserver = null;

  function readCollapsedPref() {
    try { return !!(window.localStorage && window.localStorage.getItem(STORAGE_KEY) === '1'); } catch (_) { return false; }
  }
  function writeCollapsedPref(val) {
    try { if (window.localStorage) window.localStorage.setItem(STORAGE_KEY, val ? '1' : '0'); } catch (_) {}
  }
  function triggerHaptic() {
    try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger('light'); } catch (_) {}
  }

  function buildStyles() {
    var uiFont = "'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif";
    var R = '#' + ROOT_ID, L = '#' + RAIL_ID;
    return [
      R + '{position:relative;z-index:19;display:none;flex-direction:column;gap:6px;width:100%;margin:0 0 8px;padding:0 2px;box-sizing:border-box;font-family:' + uiFont + ';user-select:none;-webkit-user-select:none;}',
      R + '.ag-visible{display:flex;}',
      R + ' .aero-qc-head{display:flex;align-items:center;justify-content:flex-start;min-height:24px;}',
      R + ' .aero-qc-toggle{display:inline-flex;align-items:center;gap:5px;min-height:26px;padding:2px 8px;margin:0;border:1px solid transparent;border-radius:999px;background:transparent;font-family:' + uiFont + ';font-size:11px;font-weight:600;line-height:1.2;letter-spacing:.15px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}',
      L + '{display:flex;align-items:center;gap:8px;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;padding:2px 2px 4px;scrollbar-width:none;-ms-overflow-style:none;}',
      L + '::-webkit-scrollbar{display:none;width:0;height:0;}',
      R + '.aero-qc-collapsed ' + L + '{display:none;}',
      R + ' .aero-qc-chip{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;min-height:34px;padding:0 13px;border-radius:999px;font-family:' + uiFont + ';font-size:12px;font-weight:600;line-height:1.2;white-space:nowrap;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;}',
      'html:not(.light) ' + R + ' .aero-qc-toggle,html.dark ' + R + ' .aero-qc-toggle{color:#9db4df;}',
      'html:not(.light) ' + R + ' .aero-qc-toggle:hover,html.dark ' + R + ' .aero-qc-toggle:hover,html:not(.light) ' + R + ' .aero-qc-toggle:active,html.dark ' + R + ' .aero-qc-toggle:active{color:#edf3ff;background:rgba(125,166,255,0.14);border-color:rgba(125,166,255,0.34);}',
      'html:not(.light) ' + R + ' .aero-qc-toggle:focus-visible,html.dark ' + R + ' .aero-qc-toggle:focus-visible{outline:none;box-shadow:0 0 0 2px #7da6ff;}',
      'html:not(.light) ' + R + ' .aero-qc-chip,html.dark ' + R + ' .aero-qc-chip{background:rgba(15,23,44,0.84);border:1px solid rgba(147,183,255,0.22);color:#edf3ff;box-shadow:0 3px 10px rgba(4,8,20,0.28);}',
      'html:not(.light) ' + R + ' .aero-qc-chip:hover,html.dark ' + R + ' .aero-qc-chip:hover,html:not(.light) ' + R + ' .aero-qc-chip:active,html.dark ' + R + ' .aero-qc-chip:active{background:rgba(125,166,255,0.18);border-color:rgba(125,166,255,0.52);}',
      'html:not(.light) ' + R + ' .aero-qc-chip:focus-visible,html.dark ' + R + ' .aero-qc-chip:focus-visible{outline:none;box-shadow:0 0 0 2px #7da6ff;}',
      'html.light ' + R + ' .aero-qc-toggle{color:#475569;}',
      'html.light ' + R + ' .aero-qc-toggle:hover,html.light ' + R + ' .aero-qc-toggle:active{color:#0f172a;background:rgba(2,132,199,0.10);border-color:rgba(2,132,199,0.30);}',
      'html.light ' + R + ' .aero-qc-toggle:focus-visible{outline:none;box-shadow:0 0 0 2px #0284c7;}',
      'html.light ' + R + ' .aero-qc-chip{background:rgba(255,255,255,0.88);border:1px solid rgba(15,23,42,0.12);color:#0f172a;box-shadow:0 2px 8px rgba(15,23,42,0.06);}',
      'html.light ' + R + ' .aero-qc-chip:hover,html.light ' + R + ' .aero-qc-chip:active{background:rgba(2,132,199,0.12);border-color:rgba(2,132,199,0.44);}',
      'html.light ' + R + ' .aero-qc-chip:focus-visible{outline:none;box-shadow:0 0 0 2px #0284c7;}',
      '@media (prefers-reduced-motion:no-preference){' + R + ' .aero-qc-chip,' + R + ' .aero-qc-toggle{transition:color 150ms ease,background-color 150ms ease,border-color 150ms ease,opacity 150ms ease;}}',
      '@media (prefers-reduced-motion:reduce){' + R + ',' + R + ' .aero-qc-chip,' + R + ' .aero-qc-toggle{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function isExcluded(el) {
    if (!el || el.nodeType !== 1 || el.isConnected === false) return true;
    try { return !!(el.matches && el.matches(EXCLUDE_SEL)) || !!(el.closest && el.closest(EXCLUDE_SEL)); } catch (_) { return true; }
  }
  function queryAllowed(sel, scope) {
    var list = (scope || document).querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) if (!isExcluded(list[i])) return list[i];
    return null;
  }
  function findComposerHost() { return queryAllowed('.surface-composer-card') || queryAllowed('.surface-composer'); }
  function findEditor(host) { return (host ? queryAllowed(EDITOR_SEL, host) : null) || queryAllowed(EDITOR_SEL); }
  function hasMessages() {
    var nodes = document.querySelectorAll(MSG_SEL);
    for (var i = 0; i < nodes.length; i++) if (!isExcluded(nodes[i])) return true;
    return false;
  }

  function readDraftText(ed) {
    if (!ed || ed.isConnected === false) return '';
    var raw = (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT')
      ? (ed.value || '')
      : ((typeof ed.innerText === 'string' && ed.innerText.length) ? ed.innerText : (ed.textContent || ''));
    return raw.replace(/\u200B/g, '').replace(/\r\n?/g, '\n');
  }
  function isDraftEmpty(ed) { return readDraftText(ed).trim().length === 0; }
  function isKeyboardOpen() {
    var docEl = document.documentElement;
    return !!(docEl && docEl.classList && docEl.classList.contains('aero-composer-kb'));
  }

  function syncToggleUI() {
    if (!rootEl || !toggleBtn || !railEl) return;
    rootEl.classList.toggle('aero-qc-collapsed', collapsedState);
    toggleBtn.textContent = collapsedState ? 'Show prompts' : 'Quick prompts';
    toggleBtn.setAttribute('aria-expanded', collapsedState ? 'false' : 'true');
    railEl.setAttribute('aria-hidden', collapsedState ? 'true' : 'false');
  }
  function setCollapsed(next) {
    collapsedState = !!next;
    writeCollapsedPref(collapsedState);
    syncToggleUI();
    return collapsedState;
  }

  function dispatchFieldEvents(el, includeChange) {
    var ev;
    try { ev = new Event('input', { bubbles: true, cancelable: true }); }
    catch (_) { ev = document.createEvent('Event'); ev.initEvent('input', true, true); }
    el.dispatchEvent(ev);
    if (includeChange) {
      var ch;
      try { ch = new Event('change', { bubbles: true }); }
      catch (_) { ch = document.createEvent('Event'); ch.initEvent('change', true, false); }
      el.dispatchEvent(ch);
    }
  }

  function insertPrompt(text) {
    if (typeof text !== 'string' || !text.length) return false;
    var host = findComposerHost();
    var ed = findEditor(host);
    if (!ed) return false;
    try { ed.focus(); } catch (_) {}

    var existing = readDraftText(ed);
    var hasExisting = existing.trim().length > 0;
    var payload = hasExisting ? ((/\s$/.test(existing) ? '' : '\n') + text) : text;

    if (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT') {
      var nextVal = hasExisting ? (existing + payload) : text;
      var proto = ed.tagName === 'TEXTAREA' ? (window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype) : (window.HTMLInputElement && window.HTMLInputElement.prototype);
      var desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (desc && typeof desc.set === 'function') desc.set.call(ed, nextVal);
      else ed.value = nextVal;
      try { if (typeof ed.setSelectionRange === 'function') ed.setSelectionRange(nextVal.length, nextVal.length); } catch (_) {}
      dispatchFieldEvents(ed, true);
      scheduleRefresh();
      return true;
    }

    var inserted = false;
    try {
      var sel = window.getSelection ? window.getSelection() : null;
      if (sel && document.createRange) {
        var range = document.createRange();
        range.selectNodeContents(ed);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      if (typeof document.execCommand === 'function') {
        inserted = !!document.execCommand('insertText', false, payload);
      }
    } catch (_) { inserted = false; }

    if (!inserted) {
      if (readDraftText(ed) === existing) ed.appendChild(document.createTextNode(payload));
      dispatchFieldEvents(ed, false);
    }
    scheduleRefresh();
    return true;
  }

  function makeChip(item) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'aero-qc-chip';
    btn.textContent = item.label;
    btn.addEventListener('click', function (ev) {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      triggerHaptic();
      insertPrompt(item.prompt);
    });
    return btn;
  }

  function buildRoot() {
    var existing = document.getElementById(ROOT_ID);
    if (existing) {
      rootEl = existing;
      toggleBtn = rootEl.querySelector('.aero-qc-toggle');
      railEl = document.getElementById(RAIL_ID);
      syncToggleUI();
      return rootEl;
    }
    rootEl = document.createElement('div');
    rootEl.id = ROOT_ID;
    rootEl.setAttribute('role', 'region');
    rootEl.setAttribute('aria-label', 'Quick starter prompts');
    rootEl.setAttribute('aria-hidden', 'true');

    var head = document.createElement('div');
    head.className = 'aero-qc-head';
    toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'aero-qc-toggle';
    toggleBtn.setAttribute('aria-controls', RAIL_ID);
    toggleBtn.addEventListener('click', function (ev) {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      setCollapsed(!collapsedState);
      triggerHaptic();
    });
    head.appendChild(toggleBtn);

    railEl = document.createElement('div');
    railEl.id = RAIL_ID;
    for (var i = 0; i < CHIPS.length; i++) railEl.appendChild(makeChip(CHIPS[i]));

    rootEl.appendChild(head);
    rootEl.appendChild(railEl);
    syncToggleUI();
    return rootEl;
  }

  function mountBefore(host) {
    if (!host || !host.parentNode) return false;
    buildRoot();
    if (rootEl.parentNode !== host.parentNode || rootEl.nextSibling !== host) {
      host.parentNode.insertBefore(rootEl, host);
    }
    return true;
  }

  function setVisible(next) {
    visibleState = !!next;
    if (!rootEl) return;
    rootEl.classList.toggle('ag-visible', visibleState);
    rootEl.setAttribute('aria-hidden', visibleState ? 'false' : 'true');
  }

  function evaluate() {
    var host = findComposerHost();
    var ed = findEditor(host);
    var show = !!(host && ed && !hasMessages() && !isKeyboardOpen() && isDraftEmpty(ed));
    if (show) {
      mountBefore(host);
      syncToggleUI();
      setVisible(true);
    } else {
      setVisible(false);
    }
    return visibleState;
  }

  function runFrame() { rafId = 0; evaluate(); }
  function scheduleRefresh() {
    if (document.visibilityState === 'hidden') return;
    if (!rafId) rafId = window.requestAnimationFrame(runFrame);
  }
  function refresh() { if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; } return evaluate(); }

  function mutationInsideRoot(mutations) {
    if (!rootEl) return false;
    for (var i = 0; i < mutations.length; i++) {
      var target = mutations[i].target;
      if (!target || (target !== rootEl && !rootEl.contains(target))) return false;
    }
    return true;
  }

  function startObservers() {
    if (typeof window.MutationObserver !== 'function' || document.visibilityState === 'hidden') return;
    if (!bodyObserver && document.body) {
      bodyObserver = new MutationObserver(function (mutations) {
        if (mutationInsideRoot(mutations)) return;
        scheduleRefresh();
      });
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }
    if (!htmlObserver && document.documentElement) {
      htmlObserver = new MutationObserver(scheduleRefresh);
      htmlObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (bodyObserver) { try { bodyObserver.disconnect(); } catch (_) {} bodyObserver = null; }
      if (htmlObserver) { try { htmlObserver.disconnect(); } catch (_) {} htmlObserver = null; }
      return;
    }
    startObservers();
    scheduleRefresh();
  }

  function onReady() { startObservers(); scheduleRefresh(); }

  function init() {
    injectStyles();
    document.addEventListener('input', scheduleRefresh, { passive: true });
    document.addEventListener('focusin', scheduleRefresh, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
    window.addEventListener('popstate', scheduleRefresh, { passive: true });
    window.addEventListener('resize', scheduleRefresh, { passive: true });
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', scheduleRefresh, { passive: true });
    }
    if (document.readyState === 'loading' || !document.body) {
      document.addEventListener('DOMContentLoaded', onReady, { once: true, passive: true });
    } else { onReady(); }
  }

  init();

  window.__agQuickChips = {
    installed: true,
    isVisible: function () { return visibleState; },
    isCollapsed: function () { return collapsedState; },
    setCollapsed: setCollapsed,
    insertPrompt: insertPrompt,
    refresh: refresh
  };
})();

