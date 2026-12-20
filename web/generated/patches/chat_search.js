/**
 * patches/chat_search.js - UX-12 In-Chat Search & Message Jump Bar:
 *   - Frosted floating one-handed search bar (#aero-chat-search) for dark & light modes
 *   - Debounced TreeWalker text highlighting capped at MAX_HITS (250) with prev/next jump
 *   - Clean DOM restoration (unwrap <mark> + normalize) on clear, short query, or close
 *   - Pure ES5, safe DOM construction, full ARIA & reduced-motion support
 */
(function () {
  'use strict';
  if (window.__AG_CHAT_SEARCH__) return;
  window.__AG_CHAT_SEARCH__ = true;

  var STYLE_ID = 'aero-chat-search-style', BAR_ID = 'aero-chat-search';
  var HIT_CLASS = 'aero-search-hit', ACTIVE_CLASS = 'ag-active';
  var DEBOUNCE_MS = 140, MIN_LEN = 2, MAX_HITS = 250;
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, INPUT: 1, TEXTAREA: 1, SELECT: 1 };
  var EXCLUDE_SEL = 'aside,[data-sidebar],script,style,noscript,input,textarea,select,[contenteditable],[id^="aero-"],[data-aero-code-bar],[data-aero-code-expand],.monaco-editor,.xterm,.aero-search-hit,[data-aero-msg-actions]';
  var EDITOR_SEL = '.monaco-editor,.xterm';

  var ui = null, openState = false, currentQuery = '', hits = [], activeIdx = -1;
  var capped = false, debounceTimer = null, lastFocused = null;

  function haptic(style) {
    try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(style || 'tick'); } catch (_) {}
  }
  function isReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
  }

  function buildStyles() {
    var uiFont = "'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif";
    return [
      '#' + BAR_ID + '{position:fixed;top:calc(var(--aero-safe-top,max(10px,env(safe-area-inset-top))) + 4px);left:var(--aero-safe-left,12px);right:var(--aero-safe-right,12px);max-width:440px;margin:0 auto;z-index:var(--aero-z-search,2147482992);display:flex;align-items:center;flex-wrap:nowrap;gap:4px;padding:6px 8px;border-radius:16px;box-sizing:border-box;font-family:' + uiFont + ';touch-action:manipulation;opacity:0;pointer-events:none;transform:translateY(-10px);backdrop-filter:blur(16px) saturate(145%);-webkit-backdrop-filter:blur(16px) saturate(145%);}',
      '#' + BAR_ID + '.ag-open{opacity:1;pointer-events:auto;transform:translateY(0);}',
      'html:not(.light) #' + BAR_ID + ',html.dark #' + BAR_ID + '{background:rgba(15,23,44,0.92);border:1px solid rgba(147,183,255,0.28);color:#edf3ff;box-shadow:0 10px 28px rgba(4,8,20,0.52);}',
      'html.light #' + BAR_ID + '{background:rgba(255,255,255,0.95);border:1px solid rgba(15,23,42,0.14);color:#0f172a;box-shadow:0 8px 24px rgba(15,23,42,0.14);}',
      '.aero-search-input{flex:1 1 auto;min-width:0;height:36px;padding:0 8px;margin:0;border:0;border-radius:10px;background:transparent;color:inherit;font-family:inherit;font-size:14px;line-height:1.3;outline:none;-webkit-appearance:none;appearance:none;}',
      '.aero-search-input::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none;}',
      'html:not(.light) .aero-search-input::placeholder,html.dark .aero-search-input::placeholder{color:#8fa6cf;}html.light .aero-search-input::placeholder{color:#475569;}',
      '.aero-search-count{flex:0 0 auto;min-width:34px;padding:0 4px;text-align:center;font-size:11.5px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;user-select:none;-webkit-user-select:none;}',
      'html:not(.light) .aero-search-count,html.dark .aero-search-count{color:#8fa6cf;}html.light .aero-search-count{color:#475569;}',
      '.aero-search-btn{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-width:36px;min-height:36px;padding:0 6px;margin:0;border-radius:10px;border:1px solid transparent;font-family:inherit;font-size:14px;font-weight:700;line-height:1;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;}',
      'html:not(.light) .aero-search-btn,html.dark .aero-search-btn{background:rgba(147,183,255,0.08);border-color:rgba(147,183,255,0.16);color:#edf3ff;}',
      'html.light .aero-search-btn{background:rgba(15,23,42,0.05);border-color:rgba(15,23,42,0.10);color:#0f172a;}',
      '.aero-search-btn:disabled{opacity:0.4;cursor:default;}',
      'html:not(.light) .aero-search-input:focus-visible,html.dark .aero-search-input:focus-visible,html:not(.light) .aero-search-btn:focus-visible,html.dark .aero-search-btn:focus-visible{outline:2px solid #7da6ff;outline-offset:2px;}',
      'html.light .aero-search-input:focus-visible,html.light .aero-search-btn:focus-visible{outline:2px solid #0284c7;outline-offset:2px;}',
      'html:not(.light) .' + HIT_CLASS + ',html.dark .' + HIT_CLASS + '{background:rgba(125,166,255,0.26);color:inherit;border-radius:3px;padding:0 1px;}',
      'html:not(.light) .' + HIT_CLASS + '.' + ACTIVE_CLASS + ',html.dark .' + HIT_CLASS + '.' + ACTIVE_CLASS + '{background:rgba(242,166,200,0.52);outline:1.5px solid #f2a6c8;color:#fff;}',
      'html.light .' + HIT_CLASS + '{background:rgba(2,132,199,0.20);color:inherit;border-radius:3px;padding:0 1px;}',
      'html.light .' + HIT_CLASS + '.' + ACTIVE_CLASS + '{background:rgba(2,132,199,0.42);outline:1.5px solid #0284c7;color:#0f172a;}',
      '@media (prefers-reduced-motion:no-preference){#' + BAR_ID + '{transition:opacity 160ms ease,transform 160ms cubic-bezier(.22,1,.36,1);}}',
      '@media (prefers-reduced-motion:reduce){#' + BAR_ID + ',.aero-search-btn{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function mkBtn(text, label, onClick) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'aero-search-btn'; b.textContent = text;
    b.setAttribute('aria-label', label); b.addEventListener('click', onClick);
    return b;
  }

  function updateCounter() {
    if (!ui) return;
    var total = hits.length;
    ui.count.textContent = (total > 0 && activeIdx >= 0 ? String(activeIdx + 1) : '0') + '/' + (capped ? (MAX_HITS + '+') : String(total));
    ui.prevBtn.disabled = total === 0;
    ui.nextBtn.disabled = total === 0;
    ui.clearBtn.disabled = !(ui.input.value && ui.input.value.length > 0);
  }

  function getSearchRoot() {
    return document.querySelector('main') || document.querySelector('[role="main"]') || document.body;
  }

  function isExcludedNode(node) {
    var p = node && node.parentNode;
    if (!p || p.nodeType !== 1 || SKIP_TAGS[p.tagName]) return true;
    return !!(p.closest && p.closest(EXCLUDE_SEL));
  }

  function clearHighlights() {
    var parents = [], marks = document.querySelectorAll('mark.' + HIT_CLASS), i, m, parent;
    for (i = 0; i < marks.length; i++) {
      m = marks[i]; parent = m.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(m.textContent || ''), m);
      if (parents.indexOf(parent) === -1) parents.push(parent);
    }
    for (i = 0; i < parents.length; i++) { try { parents[i].normalize(); } catch (_) {} }
    hits = []; activeIdx = -1; capped = false;
    updateCounter();
  }

  function revealAndScroll(mark) {
    if (!mark) return;
    try {
      var pre = mark.closest ? mark.closest('pre.aero-code-collapsed') : null;
      if (pre) {
        var expBtn = pre.nextElementSibling;
        if (expBtn && expBtn.getAttribute && expBtn.getAttribute('data-aero-code-expand') === '1') expBtn.click();
        else pre.classList.remove('aero-code-collapsed');
      }
    } catch (_) {}
    try { mark.scrollIntoView({ block: 'center', behavior: isReducedMotion() ? 'auto' : 'smooth' }); }
    catch (_) { try { mark.scrollIntoView(true); } catch (__) {} }
  }

  function setActive(index, shouldScroll) {
    if (activeIdx >= 0 && hits[activeIdx]) hits[activeIdx].classList.remove(ACTIVE_CLASS);
    if (!hits.length) { activeIdx = -1; updateCounter(); return -1; }
    var n = hits.length;
    activeIdx = ((index % n) + n) % n;
    hits[activeIdx].classList.add(ACTIVE_CLASS);
    updateCounter();
    if (shouldScroll) revealAndScroll(hits[activeIdx]);
    return activeIdx;
  }

  function runScan(rawQuery) {
    clearHighlights();
    var q = String(rawQuery == null ? '' : rawQuery);
    currentQuery = q;
    if (q.length < MIN_LEN || !/\S/.test(q)) { updateCounter(); return 0; }
    var root = getSearchRoot();
    if (!root || typeof document.createTreeWalker !== 'function') { updateCounter(); return 0; }
    var needle = q.toLowerCase(), nLen = needle.length, nodes = [], cur;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n || !n.nodeValue || n.nodeValue.length < nLen || isExcludedNode(n)) return NodeFilter.FILTER_REJECT;
        return n.nodeValue.toLowerCase().indexOf(needle) !== -1 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    }, false);
    while ((cur = walker.nextNode())) nodes.push(cur);

    var i, textNode, val, lower, pos, idx, frag, mark;
    for (i = 0; i < nodes.length; i++) {
      textNode = nodes[i];
      if (!textNode.parentNode) continue;
      val = textNode.nodeValue || ''; lower = val.toLowerCase(); pos = 0;
      frag = document.createDocumentFragment();
      while (pos < val.length) {
        idx = lower.indexOf(needle, pos);
        if (idx === -1) break;
        if (hits.length >= MAX_HITS) { capped = true; break; }
        if (idx > pos) frag.appendChild(document.createTextNode(val.slice(pos, idx)));
        mark = document.createElement('mark');
        mark.className = HIT_CLASS; mark.textContent = val.slice(idx, idx + nLen);
        frag.appendChild(mark); hits.push(mark);
        pos = idx + nLen;
      }
      if (pos > 0) {
        if (pos < val.length) frag.appendChild(document.createTextNode(val.slice(pos)));
        textNode.parentNode.replaceChild(frag, textNode);
      }
      if (capped) break;
    }

    if (hits.length > 0) setActive(0, true);
    else updateCounter();
    return hits.length;
  }

  function flushDebounce() {
    if (!debounceTimer) return;
    clearTimeout(debounceTimer); debounceTimer = null;
    if (ui) runScan(ui.input.value);
  }

  function scheduleScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    updateCounter();
    var val = ui ? ui.input.value : '';
    if (!val || val.length < MIN_LEN || !/\S/.test(val)) {
      debounceTimer = null; currentQuery = val; clearHighlights(); return;
    }
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      if (openState && ui) runScan(ui.input.value);
    }, DEBOUNCE_MS);
  }

  function nextHit() {
    flushDebounce();
    if (!hits.length) return -1;
    haptic(activeIdx >= hits.length - 1 ? 'light' : 'tick');
    return setActive(activeIdx + 1, true);
  }
  function prevHit() {
    flushDebounce();
    if (!hits.length) return -1;
    haptic(activeIdx <= 0 ? 'light' : 'tick');
    return setActive(activeIdx - 1, true);
  }
  function clearSearch() {
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
    currentQuery = '';
    if (ui) ui.input.value = '';
    clearHighlights();
    if (ui && openState) { try { ui.input.focus(); } catch (_) {} }
  }

  function buildBar() {
    if (ui && ui.bar.parentNode) return ui;
    if (!document.body) return null;
    injectStyles();
    var stale = document.getElementById(BAR_ID);
    if (stale && stale.parentNode) stale.parentNode.removeChild(stale);

    var bar = document.createElement('div');
    bar.id = BAR_ID; bar.setAttribute('role', 'search');
    bar.setAttribute('aria-label', 'Search conversation'); bar.setAttribute('aria-hidden', 'true');

    var input = document.createElement('input');
    input.type = 'search'; input.className = 'aero-search-input'; input.placeholder = 'Find in chat\u2026';
    input.setAttribute('aria-label', 'Search conversation'); input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off'); input.setAttribute('autocapitalize', 'off'); input.setAttribute('spellcheck', 'false');

    var count = document.createElement('span');
    count.className = 'aero-search-count'; count.setAttribute('aria-live', 'polite');
    count.setAttribute('aria-atomic', 'true'); count.textContent = '0/0';

    var prevBtn = mkBtn('\u2039', 'Previous match', function () { prevHit(); });
    var nextBtn = mkBtn('\u203a', 'Next match', function () { nextHit(); });
    var clearBtn = mkBtn('\u232b', 'Clear search', function () { haptic('tick'); clearSearch(); });
    var closeBtn = mkBtn('\u00d7', 'Close search', function () { closeBar(); });

    input.addEventListener('input', scheduleScan);
    input.addEventListener('keydown', function (ev) {
      if (!ev) return;
      var k = ev.key || '';
      if (k === 'Enter' || ev.keyCode === 13) { ev.preventDefault(); if (ev.shiftKey) prevHit(); else nextHit(); }
      else if (k === 'Escape' || ev.keyCode === 27) { ev.preventDefault(); closeBar(); }
    });

    bar.appendChild(input); bar.appendChild(count);
    bar.appendChild(prevBtn); bar.appendChild(nextBtn);
    bar.appendChild(clearBtn); bar.appendChild(closeBtn);
    document.body.appendChild(bar);
    ui = { bar: bar, input: input, count: count, prevBtn: prevBtn, nextBtn: nextBtn, clearBtn: clearBtn, closeBtn: closeBtn };
    updateCounter();
    return ui;
  }

  function openBar() {
    if (!buildBar()) return false;
    if (!openState) {
      lastFocused = document.activeElement; openState = true;
      ui.bar.classList.add('ag-open'); ui.bar.setAttribute('aria-hidden', 'false');
      haptic('tick');
    }
    if (ui.input.value && ui.input.value.length >= MIN_LEN && !hits.length) runScan(ui.input.value);
    else updateCounter();
    try { ui.input.focus(); if (ui.input.value && typeof ui.input.select === 'function') ui.input.select(); } catch (_) {}
    return true;
  }

  function closeBar() {
    if (!openState) return false;
    openState = false;
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
    clearHighlights();
    if (ui) { ui.bar.classList.remove('ag-open'); ui.bar.setAttribute('aria-hidden', 'true'); }
    haptic('tick');
    var target = lastFocused; lastFocused = null;
    try { if (target && target.isConnected !== false && typeof target.focus === 'function') target.focus(); } catch (_) {}
    return true;
  }

  function toggleBar() { return openState ? closeBar() : openBar(); }
  function isOpen() { return openState; }

  function findQuery(q) {
    if (!buildBar()) return 0;
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
    var text = String(q == null ? '' : q);
    if (!openState) { ui.input.value = ''; openBar(); }
    ui.input.value = text;
    return runScan(text);
  }

  function getState() {
    return { open: openState, query: currentQuery, total: hits.length, index: activeIdx, capped: capped };
  }

  function boot() {
    try {
      document.addEventListener('keydown', function (ev) {
        if (!ev) return;
        var key = ev.key || '';
        if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (key === 'f' || key === 'F' || ev.keyCode === 70)) {
          var t = ev.target;
          if (t && t.nodeType === 1 && t.closest && t.closest(EDITOR_SEL)) return;
          ev.preventDefault(); openBar(); return;
        }
        if (openState && (key === 'Escape' || ev.keyCode === 27)) { ev.preventDefault(); closeBar(); }
      });
    } catch (_) {}
  }

  boot();

  window.__agChatSearch = {
    installed: true, open: openBar, close: closeBar, toggle: toggleBar,
    isOpen: isOpen, find: findQuery, next: nextHit, prev: prevHit,
    clear: clearSearch, getState: getState
  };
})();

