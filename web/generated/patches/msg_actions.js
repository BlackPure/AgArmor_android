/**
 * patches/msg_actions.js - UX-14 Message Quick-Action Toolbar:
 *   - Compact Copy & Quote pill strip on assistant messages (pure ES5, Mali GPU safe)
 *   - Clean text extraction excluding code_ux toolbars & buttons
 *   - Safe Lexical & textarea blockquote insertion, haptics, and #aero-toast feedback
 */
(function () {
  'use strict';
  if (window.__AG_MSG_ACTIONS__) return;
  window.__AG_MSG_ACTIONS__ = true;

  var STYLE_ID = 'aero-msg-actions-style', STRIP_ATTR = 'data-aero-msg-actions', STRIP_SEL = '[data-aero-msg-actions]';
  var PRIMARY_SEL = '[data-role="assistant"],[data-message-author="assistant"],[data-author="assistant"],.assistant-message';
  var FALLBACK_SEL = '.message-row,[data-message-id],[data-testid="message-row"],[data-testid*="chat-message"],[role="article"]';
  var USER_SEL = '[data-role="user"],[data-message-author="user"],[data-author="user"],.user-message';
  var EXCLUDED_SEL = '#aero-sheet-overlay,#aero-steps-card,#aero-chat-search,#aero-toast,[role="dialog"],aside,[data-sidebar]';
  var OBS_IGNORE_SEL = '[data-aero-msg-actions],#aero-toast,#aero-steps-card';
  var STRIP_NOISE_SEL = '[data-aero-msg-actions],.aero-code-bar,.aero-code-expand,button,[role="toolbar"],svg';
  var EDITOR_SEL = '[data-lexical-editor],textarea,[contenteditable="true"]';
  var BLOCK_SEL = 'p,div,li,pre,blockquote,h1,h2,h3,h4,h5,h6,tr';
  var MIN_TEXT_LEN = 4, MAX_QUOTE_LEN = 1200, COPY_RESET_MS = 1500, TOAST_MS = 1800;
  var rafId = 0, toastTimer = 0, bodyObserver = null;

  function buildStyles() {
    var uiFont = "'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif";
    return [
      '.aero-msg-actions{position:relative;z-index:1;display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:6px;box-sizing:border-box;font-family:' + uiFont + ';user-select:none;-webkit-user-select:none;}',
      '.aero-ma-btn{display:inline-flex;align-items:center;justify-content:center;min-height:30px;padding:0 10px;border-radius:999px;font-family:' + uiFont + ';font-size:11px;font-weight:600;line-height:1.2;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;}',
      'html:not(.light) .aero-ma-btn,html.dark .aero-ma-btn{background:rgba(15,23,44,0.78);border:1px solid rgba(147,183,255,0.22);color:#dce8ff;}',
      'html:not(.light) .aero-ma-btn:hover,html.dark .aero-ma-btn:hover,html:not(.light) .aero-ma-btn:active,html.dark .aero-ma-btn:active{background:rgba(125,166,255,0.18);border-color:rgba(125,166,255,0.48);}',
      'html:not(.light) .aero-ma-btn[data-done="1"],html.dark .aero-ma-btn[data-done="1"]{color:#7ee0b8;background:rgba(126,224,184,0.12);border-color:rgba(126,224,184,0.45);}',
      'html:not(.light) .aero-ma-btn[data-err="1"],html.dark .aero-ma-btn[data-err="1"]{color:#f2a6c8;background:rgba(242,166,200,0.12);border-color:rgba(242,166,200,0.45);}',
      'html:not(.light) .aero-ma-btn:focus-visible,html.dark .aero-ma-btn:focus-visible{outline:none;box-shadow:0 0 0 2px rgba(125,166,255,0.60);}',
      'html.light .aero-ma-btn{background:rgba(255,255,255,0.88);border:1px solid rgba(15,23,42,0.12);color:#0f172a;}',
      'html.light .aero-ma-btn:hover,html.light .aero-ma-btn:active{background:rgba(2,132,199,0.12);border-color:rgba(2,132,199,0.42);}',
      'html.light .aero-ma-btn[data-done="1"]{color:#047857;background:rgba(4,120,87,0.10);border-color:rgba(4,120,87,0.38);}',
      'html.light .aero-ma-btn[data-err="1"]{color:#be123c;background:rgba(190,18,60,0.10);border-color:rgba(190,18,60,0.38);}',
      'html.light .aero-ma-btn:focus-visible{outline:none;box-shadow:0 0 0 2px rgba(2,132,199,0.55);}',
      '@media (prefers-reduced-motion:no-preference){.aero-ma-btn{transition:color 140ms ease,background-color 140ms ease,border-color 140ms ease;}}',
      '@media (prefers-reduced-motion:reduce){.aero-ma-btn{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function fireHaptic(kind) {
    try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind); } catch (_) {}
  }

  function showToast(msg) {
    var clean = String(msg || '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!clean || !document.body) return;
    var toast = document.getElementById('aero-toast');
    if (!toast) { toast = document.createElement('div'); toast.id = 'aero-toast'; document.body.appendChild(toast); }
    toast.textContent = clean;
    toast.classList.add('show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastTimer = 0; if (toast) toast.classList.remove('show'); }, TOAST_MS);
  }

  function isExcluded(el) {
    if (!el || el.nodeType !== 1 || el.isConnected === false) return true;
    try { return !!(el.matches && el.matches(EXCLUDED_SEL)) || !!(el.closest && el.closest(EXCLUDED_SEL)); } catch (_) { return true; }
  }
  function isUserNode(el) {
    try { return !!(el.matches && el.matches(USER_SEL)) || !!(el.closest && el.closest(USER_SEL)); } catch (_) { return false; }
  }
  function hasAncestorIn(el, list) {
    for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) if (list.indexOf(p) !== -1) return true;
    return false;
  }

  function extractCleanText(msgEl) {
    if (!msgEl || msgEl.nodeType !== 1) return '';
    var clone = msgEl.cloneNode(true), i;
    var noise = clone.querySelectorAll(STRIP_NOISE_SEL);
    for (i = 0; i < noise.length; i++) if (noise[i].parentNode) noise[i].parentNode.removeChild(noise[i]);
    var brs = clone.querySelectorAll('br');
    for (i = 0; i < brs.length; i++) if (brs[i].parentNode) brs[i].parentNode.replaceChild(document.createTextNode('\n'), brs[i]);
    var blocks = clone.querySelectorAll(BLOCK_SEL);
    for (i = 0; i < blocks.length; i++) blocks[i].appendChild(document.createTextNode('\n'));
    return String(clone.textContent || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '');
  }

  function fallbackCopy(text) {
    var ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      return !!document.execCommand('copy');
    } catch (_) { return false; }
    finally { if (ta && ta.parentNode) ta.parentNode.removeChild(ta); }
  }

  function writeClipboard(text, onDone) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        navigator.clipboard.writeText(text).then(function () { onDone(true); }, function () { onDone(fallbackCopy(text)); });
        return;
      } catch (_) {}
    }
    onDone(fallbackCopy(text));
  }

  function setCopyFeedback(btn, ok) {
    if (!btn) return;
    if (btn._agCopyTimer) window.clearTimeout(btn._agCopyTimer);
    btn.removeAttribute(ok ? 'data-err' : 'data-done');
    btn.setAttribute(ok ? 'data-done' : 'data-err', '1');
    btn.textContent = ok ? 'Copied' : 'Failed';
    btn.setAttribute('aria-label', ok ? 'Copied' : 'Copy failed');
    btn._agCopyTimer = window.setTimeout(function () {
      btn._agCopyTimer = 0;
      btn.removeAttribute('data-done');
      btn.removeAttribute('data-err');
      btn.textContent = 'Copy';
      btn.setAttribute('aria-label', 'Copy message text');
    }, COPY_RESET_MS);
  }

  function copyFrom(msgEl, btn) {
    var text = extractCleanText(msgEl);
    if (!text) return false;
    var targetBtn = btn || (msgEl.querySelector ? msgEl.querySelector('.aero-ma-copy') : null);
    writeClipboard(text, function (ok) {
      fireHaptic(ok ? 'success' : 'error');
      setCopyFeedback(targetBtn, ok);
      showToast(ok ? 'Message copied' : 'Copy failed');
    });
    return true;
  }

  function queryAllowed(sel, scope) {
    var list = (scope || document).querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) if (!isExcluded(list[i])) return list[i];
    return null;
  }
  function readDraftText(ed) {
    var raw = (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT')
      ? (ed.value || '')
      : ((typeof ed.innerText === 'string' && ed.innerText.length) ? ed.innerText : (ed.textContent || ''));
    return raw.replace(/\u200B/g, '').replace(/\r\n?/g, '\n');
  }
  function emitEvent(el, name, cancelable) {
    var ev;
    try { ev = new Event(name, { bubbles: true, cancelable: !!cancelable }); }
    catch (_) { ev = document.createEvent('Event'); ev.initEvent(name, true, !!cancelable); }
    el.dispatchEvent(ev);
  }

  function insertIntoComposer(text) {
    var host = queryAllowed('.surface-composer-card') || queryAllowed('.surface-composer');
    var ed = (host ? queryAllowed(EDITOR_SEL, host) : null) || queryAllowed(EDITOR_SEL);
    if (!ed) return false;
    try { ed.focus(); } catch (_) {}
    var existing = readDraftText(ed), hasExisting = existing.replace(/^\s+|\s+$/g, '').length > 0;
    var payload = hasExisting ? ((/\n$/.test(existing) ? '' : '\n') + text) : text;
    if (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT') {
      var nextVal = hasExisting ? (existing + payload) : text;
      var proto = ed.tagName === 'TEXTAREA' ? (window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype) : (window.HTMLInputElement && window.HTMLInputElement.prototype);
      var desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (desc && typeof desc.set === 'function') desc.set.call(ed, nextVal); else ed.value = nextVal;
      try { if (typeof ed.setSelectionRange === 'function') ed.setSelectionRange(nextVal.length, nextVal.length); } catch (_) {}
      emitEvent(ed, 'input', true);
      emitEvent(ed, 'change', false);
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
      if (typeof document.execCommand === 'function') inserted = !!document.execCommand('insertText', false, payload);
    } catch (_) { inserted = false; }
    if (!inserted) {
      if (readDraftText(ed) === existing) ed.appendChild(document.createTextNode(payload));
      emitEvent(ed, 'input', true);
    }
    return true;
  }

  function quoteFrom(msgEl) {
    var text = extractCleanText(msgEl);
    if (!text) return false;
    if (text.length > MAX_QUOTE_LEN) text = text.slice(0, MAX_QUOTE_LEN - 1).replace(/\s+$/, '') + '\u2026';
    var lines = text.split('\n');
    for (var i = 0; i < lines.length; i++) lines[i] = '> ' + lines[i];
    var ok = insertIntoComposer(lines.join('\n') + '\n\n');
    fireHaptic(ok ? 'light' : 'error');
    showToast(ok ? 'Quoted to composer' : 'Composer not found');
    return ok;
  }

  function makeBtn(cls, label, aria, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'aero-ma-btn ' + cls;
    b.textContent = label;
    b.setAttribute('aria-label', aria);
    b.addEventListener('click', function (ev) { if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation(); onClick(b); });
    return b;
  }
  function buildStrip(msgEl) {
    var bar = document.createElement('div');
    bar.className = 'aero-msg-actions';
    bar.setAttribute(STRIP_ATTR, '1');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Message actions');
    bar.appendChild(makeBtn('aero-ma-copy', 'Copy', 'Copy message text', function (b) { copyFrom(msgEl, b); }));
    bar.appendChild(makeBtn('aero-ma-quote', 'Quote', 'Quote message to composer', function () { quoteFrom(msgEl); }));
    return bar;
  }
  function getCount() { return document.querySelectorAll(STRIP_SEL).length; }

  function scan() {
    if (!document.body) return 0;
    var matched = [], i, el, primaries = document.querySelectorAll(PRIMARY_SEL);
    for (i = 0; i < primaries.length; i++) if (!isExcluded(primaries[i]) && !isUserNode(primaries[i])) matched.push(primaries[i]);
    var fallbacks = document.querySelectorAll(FALLBACK_SEL);
    for (i = 0; i < fallbacks.length; i++) {
      el = fallbacks[i];
      if (isExcluded(el) || isUserNode(el) || matched.indexOf(el) !== -1) continue;
      if (el.querySelector && (el.querySelector(PRIMARY_SEL) || el.querySelector(USER_SEL))) continue;
      matched.push(el);
    }
    for (i = 0; i < matched.length; i++) {
      el = matched[i];
      if (hasAncestorIn(el, matched) || (el.querySelector && el.querySelector(STRIP_SEL))) continue;
      if (extractCleanText(el).length < MIN_TEXT_LEN) continue;
      el.appendChild(buildStrip(el));
    }
    return getCount();
  }

  function runFrame() { rafId = 0; if (document.visibilityState !== 'hidden') scan(); }
  function scheduleScan() { if (document.visibilityState !== 'hidden' && !rafId) rafId = window.requestAnimationFrame(runFrame); }
  function refresh() { if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; } return document.visibilityState === 'hidden' ? getCount() : scan(); }

  function isIgnoredMutation(m) {
    var t = m && m.target, el = (t && t.nodeType === 1) ? t : (t && t.parentElement);
    if (el && el.closest && el.closest(OBS_IGNORE_SEL)) return true;
    if (m && m.addedNodes && m.addedNodes.length === 1 && m.removedNodes && m.removedNodes.length === 0) {
      var n = m.addedNodes[0];
      if (n && n.nodeType === 1 && n.getAttribute(STRIP_ATTR) === '1') return true;
    }
    return false;
  }

  function onMutations(mutations) {
    if (document.visibilityState === 'hidden') return;
    for (var i = 0; i < mutations.length; i++) if (!isIgnoredMutation(mutations[i])) { scheduleScan(); return; }
  }
  function startObserver() {
    if (!document.body) return;
    scheduleScan();
    if (bodyObserver || typeof window.MutationObserver !== 'function') return;
    bodyObserver = new MutationObserver(onMutations);
    bodyObserver.observe(document.body, { childList: true, subtree: true });
  }

  injectStyles();
  document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'hidden') scheduleScan(); }, { passive: true });
  window.addEventListener('popstate', scheduleScan, { passive: true });
  if (document.readyState === 'loading' || !document.body) document.addEventListener('DOMContentLoaded', startObserver, { once: true, passive: true });
  else startObserver();

  window.__agMsgActions = { installed: true, refresh: refresh, copyFrom: copyFrom, quoteFrom: quoteFrom, getCount: getCount };
})();

