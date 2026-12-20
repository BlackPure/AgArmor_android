/**
 * patches/markdown_polish.js - UX-20 Markdown Tables, Callouts & Blockquotes Mobile Polish:
 *   - Non-reparenting horizontally scrollable wide tables with pure-CSS dual-edge fade cues
 *   - Frosted blockquotes preserving --aero-accent plus 5 semantic GitHub-style callouts
 *   - Refined inline code pills and list rhythm with dark/light mode & density parity
 *   - Pure ES5 IIFE, rAF-batched observer, passive listeners, Mali-GPU safe
 */
(function () {
  'use strict';
  if (window.__AG_MARKDOWN_POLISH__) return;
  window.__AG_MARKDOWN_POLISH__ = true;

  var STYLE_ID = 'aero-markdown-polish-style';
  var TABLE_ATTR = 'data-aero-md-table';
  var TABLE_CLASS = 'aero-md-table-wrap';
  var CALLOUT_ATTR = 'data-aero-callout';
  var LIST_ATTR = 'data-aero-md-list';
  var SCOPE_SEL = ':is(.aero-msg-elevated,.message-row,[data-role="assistant"],[data-role="user"],[role="article"],.prose,.markdown-body,main)';
  var EXCLUDE_SEL = '.monaco-editor,.xterm,.cm-editor,[contenteditable="true"],[data-lexical-editor],pre,#aero-sheet-overlay,#aero-steps-card,#aero-toast,#aero-chat-search,#aero-media-lightbox,aside,[data-sidebar],[data-aero-msg-actions],.aero-code-bar,.aero-code-expand';
  var ROOT_GUARD_SEL = '.aero-msg-elevated,.message-row,[data-role="assistant"],[data-role="user"],[role="article"],.prose,.markdown-body,main,section,article,blockquote,li,form,nav,header,footer';
  var CALLOUT_RE = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s|$)/i;
  var MONO_FONT = "var(--font-mono,'JetBrains Mono',ui-monospace,monospace)";

  var rafId = 0;
  var observer = null;
  var observedRoot = null;
  var tableCount = 0;
  var calloutCount = 0;

  function buildStyles() {
    var SC = SCOPE_SEL;
    var TW = '.' + TABLE_CLASS;
    var BQ = SC + ' blockquote';
    var CODE = SC + ' :not(pre) > code';
    var LIST = '[' + LIST_ATTR + '="1"]';
    return [
      'html,html.aero-density-cozy{--aero-tbl-py:8px;--aero-tbl-px:11px;}',
      'html.aero-density-compact{--aero-tbl-py:5px;--aero-tbl-px:8px;}',
      TW + '{display:block;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y;border-radius:12px;margin:10px 0;box-sizing:border-box;background-position:left center,right center,left center,right center;background-repeat:no-repeat;background-size:28px 100%,28px 100%,16px 100%,16px 100%;background-attachment:local,local,scroll,scroll;}',
      'table' + TW + '{width:max-content;border-collapse:collapse;border-spacing:0;}',
      TW + ' > table{width:max-content;min-width:100%;border-collapse:collapse;border-spacing:0;margin:0;border:0;background:transparent;}',
      TW + ' thead th{font-weight:600;white-space:nowrap;text-align:left;padding:var(--aero-tbl-py,8px) var(--aero-tbl-px,11px);}',
      TW + ' td{font-variant-numeric:tabular-nums;padding:var(--aero-tbl-py,8px) var(--aero-tbl-px,11px);vertical-align:top;}',
      TW + ' tbody tr:last-child td{border-bottom:0;}',
      'html:not(.light) ' + TW + ',html.dark ' + TW + '{background-color:rgba(15,23,44,0.72);background-image:linear-gradient(to right,rgba(15,23,44,0.96) 30%,rgba(15,23,44,0)),linear-gradient(to left,rgba(15,23,44,0.96) 30%,rgba(15,23,44,0)),linear-gradient(to right,rgba(11,16,32,0.88),transparent),linear-gradient(to left,rgba(11,16,32,0.88),transparent);border:1px solid rgba(147,183,255,0.20);color:#edf3ff;}',
      'html:not(.light) ' + TW + ' thead th,html.dark ' + TW + ' thead th{background:rgba(147,183,255,0.10);border-bottom:1px solid rgba(147,183,255,0.20);color:#edf3ff;}',
      'html:not(.light) ' + TW + ' td,html.dark ' + TW + ' td{border-bottom:1px solid rgba(147,183,255,0.12);color:#edf3ff;}',
      'html:not(.light) ' + TW + ' tbody tr:nth-child(even) td,html.dark ' + TW + ' tbody tr:nth-child(even) td{background:rgba(147,183,255,0.04);}',
      'html.light ' + TW + '{background-color:rgba(255,255,255,0.92);background-image:linear-gradient(to right,rgba(255,255,255,0.98) 30%,rgba(255,255,255,0)),linear-gradient(to left,rgba(255,255,255,0.98) 30%,rgba(255,255,255,0)),linear-gradient(to right,rgba(241,245,249,0.92),transparent),linear-gradient(to left,rgba(241,245,249,0.92),transparent);border:1px solid rgba(15,23,42,0.12);color:#0f172a;}',
      'html.light ' + TW + ' thead th{background:rgba(15,23,42,0.05);border-bottom:1px solid rgba(15,23,42,0.12);color:#0f172a;}',
      'html.light ' + TW + ' td{border-bottom:1px solid rgba(15,23,42,0.09);color:#0f172a;}',
      'html.light ' + TW + ' tbody tr:nth-child(even) td{background:rgba(15,23,42,0.025);}',
      'html:not(.light) ' + TW + ':focus-visible,html.dark ' + TW + ':focus-visible{outline:2px solid var(--aero-accent,#7da6ff);outline-offset:2px;}',
      'html.light ' + TW + ':focus-visible{outline:2px solid var(--aero-accent,#0284c7);outline-offset:2px;}',
      BQ + '{padding:var(--aero-bq-py,8px) 13px;margin:9px 0;border-radius:0 12px 12px 0;border-left-width:3px;border-left-style:solid;}',
      BQ + ':not([' + CALLOUT_ATTR + ']){border-left-color:var(--aero-accent);}',
      BQ + ' > :first-child{margin-top:0;}',
      BQ + ' > :last-child{margin-bottom:0;}',
      BQ + ' blockquote{margin:6px 0 2px 6px;}',
      'html:not(.light) ' + BQ + '[' + CALLOUT_ATTR + '],html.dark ' + BQ + '[' + CALLOUT_ATTR + ']{color:#edf3ff;border-top-width:1px;border-right-width:1px;border-bottom-width:1px;border-top-style:solid;border-right-style:solid;border-bottom-style:solid;box-shadow:none;}',
      'html:not(.light) ' + BQ + '[' + CALLOUT_ATTR + '="note"],html.dark ' + BQ + '[' + CALLOUT_ATTR + '="note"]{border-left-color:#7da6ff;border-top-color:rgba(125,166,255,0.22);border-right-color:rgba(125,166,255,0.22);border-bottom-color:rgba(125,166,255,0.22);background:rgba(125,166,255,0.10);}',
      'html:not(.light) ' + BQ + '[' + CALLOUT_ATTR + '="tip"],html.dark ' + BQ + '[' + CALLOUT_ATTR + '="tip"]{border-left-color:#34d399;border-top-color:rgba(52,211,153,0.22);border-right-color:rgba(52,211,153,0.22);border-bottom-color:rgba(52,211,153,0.22);background:rgba(52,211,153,0.10);}',
      'html:not(.light) ' + BQ + '[' + CALLOUT_ATTR + '="important"],html.dark ' + BQ + '[' + CALLOUT_ATTR + '="important"]{border-left-color:#ae9aff;border-top-color:rgba(174,154,255,0.24);border-right-color:rgba(174,154,255,0.24);border-bottom-color:rgba(174,154,255,0.24);background:rgba(174,154,255,0.11);}',
      'html:not(.light) ' + BQ + '[' + CALLOUT_ATTR + '="warning"],html.dark ' + BQ + '[' + CALLOUT_ATTR + '="warning"]{border-left-color:#fbbf24;border-top-color:rgba(251,191,36,0.24);border-right-color:rgba(251,191,36,0.24);border-bottom-color:rgba(251,191,36,0.24);background:rgba(251,191,36,0.10);}',
      'html:not(.light) ' + BQ + '[' + CALLOUT_ATTR + '="caution"],html.dark ' + BQ + '[' + CALLOUT_ATTR + '="caution"]{border-left-color:#f2a6c8;border-top-color:rgba(242,166,200,0.24);border-right-color:rgba(242,166,200,0.24);border-bottom-color:rgba(242,166,200,0.24);background:rgba(242,166,200,0.10);}',
      'html.light ' + BQ + '[' + CALLOUT_ATTR + ']{color:#1e293b;border-top-width:1px;border-right-width:1px;border-bottom-width:1px;border-top-style:solid;border-right-style:solid;border-bottom-style:solid;box-shadow:none;}',
      'html.light ' + BQ + '[' + CALLOUT_ATTR + '="note"]{border-left-color:#0284c7;border-top-color:rgba(2,132,199,0.20);border-right-color:rgba(2,132,199,0.20);border-bottom-color:rgba(2,132,199,0.20);background:rgba(2,132,199,0.07);}',
      'html.light ' + BQ + '[' + CALLOUT_ATTR + '="tip"]{border-left-color:#059669;border-top-color:rgba(5,150,105,0.20);border-right-color:rgba(5,150,105,0.20);border-bottom-color:rgba(5,150,105,0.20);background:rgba(5,150,105,0.07);}',
      'html.light ' + BQ + '[' + CALLOUT_ATTR + '="important"]{border-left-color:#6366f1;border-top-color:rgba(99,102,241,0.20);border-right-color:rgba(99,102,241,0.20);border-bottom-color:rgba(99,102,241,0.20);background:rgba(99,102,241,0.07);}',
      'html.light ' + BQ + '[' + CALLOUT_ATTR + '="warning"]{border-left-color:#d97706;border-top-color:rgba(217,119,6,0.22);border-right-color:rgba(217,119,6,0.22);border-bottom-color:rgba(217,119,6,0.22);background:rgba(217,119,6,0.08);}',
      'html.light ' + BQ + '[' + CALLOUT_ATTR + '="caution"]{border-left-color:#be123c;border-top-color:rgba(190,18,60,0.20);border-right-color:rgba(190,18,60,0.20);border-bottom-color:rgba(190,18,60,0.20);background:rgba(190,18,60,0.07);}',
      CODE + '{font-family:' + MONO_FONT + ';font-size:0.9em;padding:1px 5px;border-radius:6px;overflow-wrap:break-word;}',
      'html:not(.light) ' + CODE + ',html.dark ' + CODE + '{background:rgba(147,183,255,0.12);border:1px solid rgba(147,183,255,0.18);color:#dbeafe;}',
      'html.light ' + CODE + '{background:rgba(15,23,42,0.06);border:1px solid rgba(15,23,42,0.11);color:#0f172a;}',
      LIST + '{margin-block:0.45em;padding-inline-start:1.35em;}',
      LIST + ' ' + LIST + '{margin-block:0.25em;}',
      LIST + ' > li{line-height:1.54;margin-block:0.22em;}',
      'html:not(.light) ' + LIST + ' > li::marker,html.dark ' + LIST + ' > li::marker{color:var(--aero-accent,#7da6ff);}',
      'html.light ' + LIST + ' > li::marker{color:var(--aero-accent,#0284c7);}',
      LIST + ' li > input[type="checkbox"]{vertical-align:middle;margin-inline-end:6px;accent-color:var(--aero-accent);}',
      '@media (prefers-reduced-motion:no-preference){',
      TW + ',' + BQ + '[' + CALLOUT_ATTR + ']{transition:border-color 130ms ease,background-color 130ms ease,color 130ms ease;}',
      '}',
      '@media (prefers-reduced-motion:reduce){',
      TW + ',' + BQ + ',' + BQ + '[' + CALLOUT_ATTR + ']{transition:none!important;}',
      '}'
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
    if (!el || el.nodeType !== 1) return true;
    try {
      if (el.closest && el.closest(EXCLUDE_SEL)) return true;
    } catch (_) {}
    return false;
  }

  function hasOnlyElementChild(parent, child) {
    if (!parent || parent.children.length !== 1 || parent.firstElementChild !== child) return false;
    var nodes = parent.childNodes;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].nodeType === 3 && /\S/.test(nodes[i].nodeValue || '')) return false;
    }
    return true;
  }

  function isDedicatedTableParent(parent, table) {
    if (!parent || parent.nodeType !== 1) return false;
    if (parent === document.body || parent === document.documentElement) return false;
    if (isExcluded(parent)) return false;
    try {
      if (parent.matches && parent.matches(ROOT_GUARD_SEL)) return false;
    } catch (_) {}
    if (!hasOnlyElementChild(parent, table)) return false;
    if (parent.getAttribute(TABLE_ATTR) === '1') return true;
    var inlineOx = parent.style ? parent.style.overflowX : '';
    if (inlineOx === 'auto' || inlineOx === 'scroll') return true;
    if (parent.tagName === 'DIV') return true;
    try {
      var ox = window.getComputedStyle ? window.getComputedStyle(parent).overflowX : '';
      if (ox === 'auto' || ox === 'scroll') return true;
    } catch (_) {}
    return false;
  }

  function markTableContainer(el) {
    if (!el.classList.contains(TABLE_CLASS)) el.classList.add(TABLE_CLASS);
    if (el.getAttribute(TABLE_ATTR) !== '1') el.setAttribute(TABLE_ATTR, '1');
  }

  function unmarkTableContainer(el) {
    if (el.classList.contains(TABLE_CLASS)) el.classList.remove(TABLE_CLASS);
    if (el.hasAttribute(TABLE_ATTR)) el.removeAttribute(TABLE_ATTR);
    if (el.getAttribute('tabindex') === '0') el.removeAttribute('tabindex');
  }

  function syncTables(root) {
    var tables = root.querySelectorAll(SCOPE_SEL + ' table');
    var containers = [];
    var i, tbl, parent, target;
    for (i = 0; i < tables.length; i++) {
      tbl = tables[i];
      if (isExcluded(tbl)) continue;
      parent = tbl.parentElement;
      if (isDedicatedTableParent(parent, tbl)) {
        markTableContainer(parent);
        unmarkTableContainer(tbl);
        target = parent;
      } else {
        markTableContainer(tbl);
        target = tbl;
      }
      containers.push(target);
    }
    var scrollable = [];
    for (i = 0; i < containers.length; i++) {
      target = containers[i];
      scrollable.push(target.scrollWidth > target.clientWidth + 2);
    }
    for (i = 0; i < containers.length; i++) {
      target = containers[i];
      if (scrollable[i]) {
        if (target.getAttribute('tabindex') !== '0') target.setAttribute('tabindex', '0');
      } else if (target.getAttribute('tabindex') === '0') {
        target.removeAttribute('tabindex');
      }
    }
    return containers.length;
  }

  function syncCallouts(root) {
    var quotes = root.querySelectorAll(SCOPE_SEL + ' blockquote');
    var count = 0;
    for (var i = 0; i < quotes.length; i++) {
      var bq = quotes[i];
      if (isExcluded(bq)) continue;
      var txt = bq.textContent || '';
      var m = CALLOUT_RE.exec(txt);
      if (m) {
        var kind = m[1].toLowerCase();
        if (bq.getAttribute(CALLOUT_ATTR) !== kind) bq.setAttribute(CALLOUT_ATTR, kind);
        count++;
      } else if (bq.hasAttribute(CALLOUT_ATTR)) {
        bq.removeAttribute(CALLOUT_ATTR);
      }
    }
    return count;
  }

  function syncLists(root) {
    var lists = root.querySelectorAll(SCOPE_SEL + ' ul,' + SCOPE_SEL + ' ol');
    for (var i = 0; i < lists.length; i++) {
      var list = lists[i];
      if (isExcluded(list)) {
        if (list.hasAttribute(LIST_ATTR)) list.removeAttribute(LIST_ATTR);
        continue;
      }
      if (list.getAttribute(LIST_ATTR) !== '1') list.setAttribute(LIST_ATTR, '1');
    }
  }

  function findObserveRoot() {
    var mainEl = document.querySelector('main');
    if (mainEl) return mainEl;
    return document.getElementById('root') || document.body;
  }

  function attachObserver(target) {
    if (document.visibilityState === 'hidden' || typeof window.MutationObserver !== 'function' || !target) return;
    if (!observer) {
      observer = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].type === 'childList' && (mutations[i].addedNodes.length || mutations[i].removedNodes.length)) {
            refresh();
            return;
          }
        }
      });
    }
    if (observedRoot === target) return;
    try { observer.disconnect(); } catch (_) {}
    observedRoot = null;
    try {
      observer.observe(target, { childList: true, subtree: true });
      observedRoot = target;
    } catch (_) {}
  }

  function syncNow() {
    rafId = 0;
    if (document.visibilityState === 'hidden' || !document.body) return;
    var root = findObserveRoot();
    if (!root) return;
    tableCount = syncTables(document);
    calloutCount = syncCallouts(document);
    syncLists(document);
    attachObserver(root);
  }

  function refresh() {
    if (document.visibilityState === 'hidden') return;
    if (!rafId) rafId = window.requestAnimationFrame(syncNow);
  }

  function getCounts() {
    return { tables: tableCount, callouts: calloutCount };
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (observer) { try { observer.disconnect(); } catch (_) {} }
      observedRoot = null;
      return;
    }
    refresh();
  }

  try {
    injectStyles();
    document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
    window.addEventListener('popstate', refresh, { passive: true });
    window.addEventListener('resize', refresh, { passive: true });
    if (document.readyState === 'loading' || !document.body) {
      document.addEventListener('DOMContentLoaded', refresh, { once: true, passive: true });
    } else {
      refresh();
    }
  } catch (_) {}

  window.__agMarkdownPolish = {
    installed: true,
    refresh: refresh,
    getCounts: getCounts
  };
})();

