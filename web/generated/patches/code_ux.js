/**
 * patches/code_ux.js - UX-02 Smart Code Block Toolbar for AgArmor-Android:
 *   - Non-reparenting toolbar above <pre> blocks (React & streaming safe)
 *   - Language pill, one-tap Copy with fallback + error feedback, Word-Wrap toggle
 *   - Collapsible preview (>24 lines) with fade overlay and streaming sync
 *   - Dark & light glass styling safe for mobile GPUs
 */
(function () {
  'use strict';
  if (window.__AG_CODE_UX__) return;
  window.__AG_CODE_UX__ = true;

  var STYLE_ID = 'aero-code-ux-style';
  var COLLAPSE_THRESHOLD = 24;
  var COPY_RESET_MS = 1600;
  var SKIP_SEL = '.monaco-editor,.xterm,.cm-editor,[contenteditable="true"],[data-lexical-editor],#aero-steps-card,#aero-toast';
  var LANG_RE = /(?:language|lang|hljs)-([a-zA-Z0-9_+#.-]+)/i;
  var LANG_MAP = {
    js: 'JS', javascript: 'JS', jsx: 'JSX', ts: 'TS', typescript: 'TS', tsx: 'TSX',
    py: 'Python', python: 'Python', sh: 'Shell', bash: 'Shell', shell: 'Shell', zsh: 'Shell',
    json: 'JSON', md: 'Markdown', markdown: 'Markdown', html: 'HTML', htm: 'HTML',
    css: 'CSS', xml: 'XML', sql: 'SQL', java: 'Java', kt: 'Kotlin', kotlin: 'Kotlin',
    c: 'C', cpp: 'C++', 'c++': 'C++', cc: 'C++', cxx: 'C++', rs: 'Rust', rust: 'Rust',
    go: 'Go', golang: 'Go', yaml: 'YAML', yml: 'YAML', toml: 'TOML'
  };

  function buildStyles() {
    var uiFont = "'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif";
    var mono = "var(--font-mono,'JetBrains Mono','Cascadia Code',ui-monospace,SFMono-Regular,Menlo,monospace)";
    return [
      '.aero-code-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-top:8px;margin-bottom:0;box-sizing:border-box;font-family:' + uiFont + ';border-radius:12px 12px 0 0;line-height:1.2;user-select:none;-webkit-user-select:none;}',
      '.aero-code-actions{display:inline-flex;align-items:center;gap:6px;flex-shrink:0;}',
      '.aero-code-lang{display:inline-flex;align-items:center;min-height:22px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130px;}',
      '.aero-code-btn,.aero-code-expand{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:30px;padding:0 10px;border-radius:8px;font-family:' + uiFont + ';font-size:11.5px;font-weight:600;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;transition:background-color 140ms ease,border-color 140ms ease,color 140ms ease;}',
      '.aero-code-pre{margin-top:0!important;border-radius:0 0 12px 12px!important;overflow-x:auto;-webkit-overflow-scrolling:touch;font-family:' + mono + ';box-sizing:border-box;}',
      '.aero-code-pre code{font-family:' + mono + ';}',
      '.aero-code-pre.aero-code-wrapped,.aero-code-pre.aero-code-wrapped code{white-space:pre-wrap!important;word-break:break-word!important;overflow-wrap:anywhere!important;overflow-x:hidden!important;}',
      '.aero-code-pre.aero-code-has-expand{border-radius:0!important;border-bottom:0!important;margin-bottom:0!important;}',
      '.aero-code-pre.aero-code-collapsed{position:relative;max-height:240px!important;overflow:hidden!important;}',
      '.aero-code-pre.aero-code-collapsed::after{content:"";position:absolute;left:0;right:0;bottom:0;height:48px;pointer-events:none;}',
      '.aero-code-expand{width:100%;margin-top:0;margin-bottom:8px;border-radius:0 0 12px 12px;border-top-width:1px;border-top-style:solid;box-sizing:border-box;}',
      'html:not(.light) .aero-code-bar,html.dark .aero-code-bar{background:rgba(15,23,44,.92);border:1px solid rgba(147,183,255,.22);border-bottom:0;color:#dce8ff;}',
      'html:not(.light) .aero-code-pre,html.dark .aero-code-pre{border:1px solid rgba(147,183,255,.22);}',
      'html:not(.light) .aero-code-lang,html.dark .aero-code-lang{color:#9ab0d9;background:rgba(147,183,255,.10);border:1px solid rgba(147,183,255,.16);}',
      'html:not(.light) .aero-code-btn,html.dark .aero-code-btn,html:not(.light) .aero-code-expand,html.dark .aero-code-expand{color:#dce8ff;background:rgba(147,183,255,.08);border:1px solid rgba(147,183,255,.18);}',
      'html:not(.light) .aero-code-expand,html.dark .aero-code-expand{background:rgba(15,23,44,.92);border-color:rgba(147,183,255,.22);}',
      'html:not(.light) .aero-wrap-btn[aria-pressed="true"],html.dark .aero-wrap-btn[aria-pressed="true"]{color:#7da6ff;background:rgba(125,166,255,.20);border-color:rgba(125,166,255,.45);}',
      'html:not(.light) .aero-copy-btn[data-copied="1"],html.dark .aero-copy-btn[data-copied="1"]{color:#7ee0b8;background:rgba(126,224,184,.14);border-color:rgba(126,224,184,.45);}',
      'html:not(.light) .aero-copy-btn[data-copy-error="1"],html.dark .aero-copy-btn[data-copy-error="1"]{color:#f2a6c8;background:rgba(242,166,200,.14);border-color:rgba(242,166,200,.45);}',
      'html:not(.light) .aero-code-pre.aero-code-collapsed::after,html.dark .aero-code-pre.aero-code-collapsed::after{background:linear-gradient(to bottom,rgba(11,16,32,0),rgba(11,16,32,.96));}',
      'html:not(.light) .aero-code-btn:focus-visible,html.dark .aero-code-btn:focus-visible,html:not(.light) .aero-code-expand:focus-visible,html.dark .aero-code-expand:focus-visible{outline:none;box-shadow:0 0 0 2px rgba(125,166,255,.55);}',
      'html.light .aero-code-bar{background:rgba(241,245,249,.96);border:1px solid rgba(15,23,42,.12);border-bottom:0;color:#0f172a;}',
      'html.light .aero-code-pre{border:1px solid rgba(15,23,42,.12);}',
      'html.light .aero-code-lang{color:#475569;background:rgba(15,23,42,.06);border:1px solid rgba(15,23,42,.10);}',
      'html.light .aero-code-btn,html.light .aero-code-expand{color:#0f172a;background:rgba(15,23,42,.05);border:1px solid rgba(15,23,42,.14);}',
      'html.light .aero-code-expand{background:rgba(241,245,249,.96);border-color:rgba(15,23,42,.12);}',
      'html.light .aero-wrap-btn[aria-pressed="true"]{color:#0284c7;background:rgba(2,132,199,.12);border-color:rgba(2,132,199,.38);}',
      'html.light .aero-copy-btn[data-copied="1"]{color:#047857;background:rgba(4,120,87,.10);border-color:rgba(4,120,87,.38);}',
      'html.light .aero-copy-btn[data-copy-error="1"]{color:#be123c;background:rgba(190,18,60,.10);border-color:rgba(190,18,60,.38);}',
      'html.light .aero-code-pre.aero-code-collapsed::after{background:linear-gradient(to bottom,rgba(248,250,252,0),rgba(248,250,252,.96));}',
      'html.light .aero-code-btn:focus-visible,html.light .aero-code-expand:focus-visible{outline:none;box-shadow:0 0 0 2px rgba(2,132,199,.42);}',
      '@media (prefers-reduced-motion:reduce){.aero-code-btn,.aero-code-expand{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }
  function fireHaptic() {
    try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger('light'); } catch (_) {}
  }
  function extractLangToken(cls) {
    if (!cls || typeof cls !== 'string') return '';
    var parts = cls.split(/\s+/);
    for (var i = 0; i < parts.length; i++) {
      var m = LANG_RE.exec(parts[i]);
      if (m && m[1] && m[1].toLowerCase() !== 'ln') return m[1];
    }
    return '';
  }
  function detectLanguage(pre, codeEl) {
    var tok = codeEl ? extractLangToken(codeEl.className) : '';
    if (!tok) {
      var attr = pre.getAttribute('data-lang') || pre.getAttribute('data-language') || '';
      if (attr) {
        var am = LANG_RE.exec(attr);
        tok = (am && am[1]) ? am[1] : attr;
        if (tok.toLowerCase() === 'ln') tok = '';
      }
    }
    if (!tok) tok = extractLangToken(pre.className);
    var clean = (tok || '').replace(/^\s+|\s+$/g, '');
    return clean ? (LANG_MAP[clean.toLowerCase()] || clean.toUpperCase().slice(0, 14)) : 'CODE';
  }
  function getRawCode(pre) {
    var codeEl = pre.querySelector('code');
    return (codeEl || pre).textContent || '';
  }
  function countLines(text) {
    if (!text) return 0;
    var lines = text.replace(/\r\n?/g, '\n').split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    return lines.length;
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
    } catch (_) {
      return false;
    } finally {
      if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
    }
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        navigator.clipboard.writeText(text).then(function () { onDone(true); }, function () { onDone(fallbackCopy(text)); });
        return;
      } catch (_) {}
    }
    onDone(fallbackCopy(text));
  }

  function isExcluded(pre) {
    if (!pre || pre.nodeType !== 1 || !pre.parentNode || pre.isConnected === false) return true;
    if (pre.closest && pre.closest(SKIP_SEL)) return true;
    var raw = getRawCode(pre);
    return !raw || !/\S/.test(raw);
  }
  function makeButton(cls, text, label) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cls;
    btn.textContent = text;
    btn.setAttribute('aria-label', label);
    return btn;
  }
  function findSibling(pre, prev, attr) {
    var el = prev ? pre.previousElementSibling : pre.nextElementSibling;
    return (el && el.getAttribute(attr) === '1') ? el : null;
  }

  function syncExpandToggle(pre, lineCount) {
    if (lineCount <= COLLAPSE_THRESHOLD || !pre.parentNode) return;
    var expandBtn = findSibling(pre, false, 'data-aero-code-expand');
    var userExpanded = pre.getAttribute('data-aero-user-expanded') === '1';
    if (!expandBtn) {
      pre.classList.add('aero-code-has-expand');
      if (!userExpanded) pre.classList.add('aero-code-collapsed');
      var initCol = pre.classList.contains('aero-code-collapsed');
      expandBtn = makeButton(
        'aero-code-expand',
        initCol ? ('Expand \u00b7 ' + lineCount + ' lines') : 'Collapse',
        initCol ? 'Expand code block' : 'Collapse code block'
      );
      expandBtn.setAttribute('data-aero-code-expand', '1');
      expandBtn.setAttribute('aria-expanded', initCol ? 'false' : 'true');
      expandBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var latest = countLines(getRawCode(pre));
        var collapsed = pre.classList.toggle('aero-code-collapsed');
        if (collapsed) pre.removeAttribute('data-aero-user-expanded');
        else pre.setAttribute('data-aero-user-expanded', '1');
        expandBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        expandBtn.textContent = collapsed ? ('Expand \u00b7 ' + latest + ' lines') : 'Collapse';
        expandBtn.setAttribute('aria-label', collapsed ? 'Expand code block' : 'Collapse code block');
        fireHaptic();
      });
      pre.parentNode.insertBefore(expandBtn, pre.nextSibling);
      return;
    }
    if (pre.classList.contains('aero-code-collapsed') && !userExpanded) {
      expandBtn.textContent = 'Expand \u00b7 ' + lineCount + ' lines';
      expandBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function refreshPre(pre) {
    if (isExcluded(pre)) return;
    var bar = findSibling(pre, true, 'data-aero-code-bar');
    if (bar) {
      var pill = bar.querySelector('.aero-code-lang');
      if (pill && pill.textContent === 'CODE') {
        var detected = detectLanguage(pre, pre.querySelector('code'));
        if (detected && detected !== 'CODE') pill.textContent = detected;
      }
    }
    syncExpandToggle(pre, countLines(getRawCode(pre)));
  }

  var preObserver = null, observer = null, obsGen = 1;
  function observePre(pre) {
    var g = String(obsGen);
    if (!preObserver || pre.getAttribute('data-aero-observed') === g) return;
    pre.setAttribute('data-aero-observed', g);
    try { preObserver.observe(pre, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'data-lang', 'data-language'] }); } catch (_) {}
  }

  function buildToolbar(pre) {
    var bar = document.createElement('div');
    bar.className = 'aero-code-bar';
    bar.setAttribute('data-aero-code-bar', '1');
    var pill = document.createElement('span');
    pill.className = 'aero-code-lang';
    pill.textContent = detectLanguage(pre, pre.querySelector('code'));
    var actions = document.createElement('div');
    actions.className = 'aero-code-actions';

    var wrapBtn = makeButton('aero-code-btn aero-wrap-btn', 'Wrap', 'Toggle word wrap');
    wrapBtn.setAttribute('aria-pressed', 'false');
    wrapBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      wrapBtn.setAttribute('aria-pressed', pre.classList.toggle('aero-code-wrapped') ? 'true' : 'false');
      fireHaptic();
    });

    var copyBtn = makeButton('aero-code-btn aero-copy-btn', 'Copy', 'Copy code');
    var copyTimer = null;
    copyBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      copyText(getRawCode(pre), function (ok) {
        if (copyTimer) clearTimeout(copyTimer);
        if (ok) fireHaptic();
        copyBtn.removeAttribute(ok ? 'data-copy-error' : 'data-copied');
        copyBtn.setAttribute(ok ? 'data-copied' : 'data-copy-error', '1');
        copyBtn.textContent = ok ? 'Copied' : 'Failed';
        copyBtn.setAttribute('aria-label', ok ? 'Copied' : 'Copy failed');
        copyTimer = setTimeout(function () {
          copyTimer = null;
          copyBtn.removeAttribute('data-copied');
          copyBtn.removeAttribute('data-copy-error');
          copyBtn.textContent = 'Copy';
          copyBtn.setAttribute('aria-label', 'Copy code');
        }, COPY_RESET_MS);
      });
    });

    actions.appendChild(wrapBtn);
    actions.appendChild(copyBtn);
    bar.appendChild(pill);
    bar.appendChild(actions);
    return bar;
  }

  function enhancePre(pre) {
    if (isExcluded(pre)) return;
    if (pre.getAttribute('data-aero-code') === '1') {
      observePre(pre);
      refreshPre(pre);
      return;
    }
    pre.setAttribute('data-aero-code', '1');
    pre.classList.add('aero-code-pre');
    if (!findSibling(pre, true, 'data-aero-code-bar')) {
      pre.parentNode.insertBefore(buildToolbar(pre), pre);
    }
    syncExpandToggle(pre, countLines(getRawCode(pre)));
    observePre(pre);
  }

  function closestPre(node) {
    var el = (node && node.nodeType === 1) ? node : (node && node.parentNode);
    if (!el || el.nodeType !== 1) return null;
    return el.tagName === 'PRE' ? el : (el.closest ? el.closest('pre') : null);
  }
  function scanNode(node) {
    if (!node || node.nodeType !== 1) return;
    var up = closestPre(node);
    if (up) { enhancePre(up); return; }
    if (!node.querySelectorAll) return;
    var pres = node.querySelectorAll('pre');
    for (var i = 0; i < pres.length; i++) enhancePre(pres[i]);
  }
  var pending = [], rafId = 0;
  function flushPending() {
    rafId = 0;
    if (document.visibilityState === 'hidden') { pending = []; return; }
    var batch = pending;
    pending = [];
    for (var i = 0; i < batch.length; i++) scanNode(batch[i]);
  }
  function enqueue(node) {
    if (!node || node.nodeType !== 1 || document.visibilityState === 'hidden') return;
    if (pending.indexOf(node) === -1) pending.push(node);
    if (!rafId) rafId = window.requestAnimationFrame(flushPending);
  }
  function startObserver() {
    if (!document.body) return;
    if (typeof MutationObserver === 'function' && !preObserver) {
      preObserver = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) { var pre = closestPre(mutations[i].target); if (pre) enqueue(pre); }
      });
    }
    if (typeof MutationObserver === 'function' && !observer) {
      observer = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i], added = m.addedNodes;
          for (var j = 0; added && j < added.length; j++) {
            var n = added[j];
            if (n && n.nodeType === 1) enqueue(n);
            else if (n && n.nodeType === 3) { var up = closestPre(n); if (up) enqueue(up); }
          }
          var tpre = closestPre(m.target);
          if (tpre) enqueue(tpre);
        }
      });
    }
    if (document.visibilityState === 'hidden') return;
    if (observer) observer.observe(document.body, { childList: true, subtree: true });
    scanNode(document.body);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      pending = [];
      obsGen += 1;
      if (observer) { try { observer.disconnect(); } catch (_) {} }
      if (preObserver) { try { preObserver.disconnect(); } catch (_) {} }
    } else if (document.body) {
      if (!observer) startObserver();
      else { observer.observe(document.body, { childList: true, subtree: true }); enqueue(document.body); }
    }
  }, { passive: true });

  injectStyles();
  if (document.readyState === 'loading' || !document.body) document.addEventListener('DOMContentLoaded', startObserver, { once: true, passive: true });
  else startObserver();
  window.__agCodeUx = { installed: true, styleId: STYLE_ID, version: 1 };
})();

