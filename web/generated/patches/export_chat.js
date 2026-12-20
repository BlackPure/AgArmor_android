/**
 * patches/export_chat.js - UX-21 One-Tap Export Conversation as Clean Markdown:
 *   - Serializes active transcript to clean GFM Markdown (headings, fences, tables, callouts, lists, links)
 *   - Frosted Export card in #aero-sheet with Copy Markdown & Save .md (native saveBlob + Blob fallback)
 *   - Pure ES5 IIFE, textContent-only DOM, dark/light + accent parity, passive listeners, zero polling
 */
(function () {
  'use strict';
  if (window.__AG_EXPORT_CHAT__) return;
  window.__AG_EXPORT_CHAT__ = true;

  var STYLE_ID = 'aero-export-chat-style', OVERLAY_ID = 'aero-sheet-overlay', UI_ATTR = 'data-aero-export-ui';
  var RESET_MS = 1500, TOAST_MS = 1800, MAX_SLUG = 48;
  var USER_SEL = '[data-role="user"],[data-message-author="user"],[data-author="user"],.user-message';
  var ASST_SEL = '[data-role="assistant"],[data-message-author="assistant"],[data-author="assistant"],.assistant-message';
  var FALLBACK_SEL = '.message-row,[data-message-id],[data-testid="message-row"],[data-testid*="chat-message"],[role="article"]';
  var ALL_MSG_SEL = USER_SEL + ',' + ASST_SEL + ',' + FALLBACK_SEL;
  var EXCLUDED_SEL = '#aero-sheet-overlay,#aero-steps-card,#aero-chat-search,#aero-toast,#aero-media-lightbox,[role="dialog"],aside,[data-sidebar]';
  var NOISE_SEL = '.aero-code-bar,.aero-code-expand,[data-aero-msg-actions],button,[role="toolbar"],svg,#aero-quick-chips,#aero-composer-meta';
  var APP_SUFFIX_RE = /\s*[-|\u00b7\u2013\u2014]\s*(?:Jetski(?:\s+Web)?|Antigravity|AgArmor|AGY)\s*$/i;
  var GENERIC_TITLE_RE = /^(?:Jetski(?:\s+Web)?|Antigravity|AgArmor|AGY)$/i;
  var CALLOUT_TAG_RE = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i;
  var bodyObserver = null, overlayObserver = null, watchedOverlay = null, toastTimer = 0, ui = null;

  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function repeat(ch, n) { var out = ''; for (var i = 0; i < n; i++) out += ch; return out; }
  function normMd(s) { return trim(String(s || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n')); }
  function haptic(kind) { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind || 'tick'); } catch (_) {} }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = String(text); return n; }
  function matchesSel(node, sel) { if (!node || node.nodeType !== 1) return false; try { return !!(node.matches && node.matches(sel)); } catch (_) { return false; } }
  function closestSel(node, sel) { if (!node || node.nodeType !== 1) return null; try { return node.closest ? node.closest(sel) : null; } catch (_) { return null; } }
  function isExcluded(node) { return !node || node.nodeType !== 1 || node.isConnected === false || matchesSel(node, EXCLUDED_SEL) || !!closestSel(node, EXCLUDED_SEL); }
  function isNoise(node) { return matchesSel(node, NOISE_SEL); }

  function buildStyles() {
    return [
      '.ag-export-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%;}',
      '.ag-export-btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 11px;border-radius:12px;font-family:inherit;font-size:12px;font-weight:600;line-height:1.2;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;border:1px solid transparent;}',
      'html:not(.light) .ag-export-btn,html.dark .ag-export-btn{background:rgba(15,23,44,0.84);border-color:rgba(147,183,255,0.22);color:#edf3ff;}',
      'html:not(.light) .ag-export-save,html.dark .ag-export-save{background:var(--aero-accent-soft,#7da6ff33);border-color:var(--aero-accent-border,#7da6ff);color:#ffffff;}',
      'html:not(.light) .ag-export-btn[data-state="done"],html.dark .ag-export-btn[data-state="done"]{color:#7ee0b8;border-color:rgba(126,224,184,0.52);background:rgba(126,224,184,0.14);}',
      'html:not(.light) .ag-export-btn[data-state="err"],html.dark .ag-export-btn[data-state="err"]{color:#f2a6c8;border-color:rgba(242,166,200,0.52);background:rgba(242,166,200,0.14);}',
      'html.light .ag-export-btn{background:rgba(255,255,255,0.92);border-color:rgba(15,23,42,0.12);color:#0f172a;}',
      'html.light .ag-export-save{background:var(--aero-accent-soft,rgba(2,132,199,0.14));border-color:var(--aero-accent-border,var(--aero-accent,#0284c7));color:var(--aero-accent-ink,var(--aero-accent,#0284c7));}',
      'html.light .ag-export-btn[data-state="done"]{color:#047857;border-color:rgba(4,120,87,0.42);background:rgba(4,120,87,0.10);}',
      'html.light .ag-export-btn[data-state="err"]{color:#be123c;border-color:rgba(190,18,60,0.42);background:rgba(190,18,60,0.10);}',
      '.ag-export-btn:disabled,.ag-export-btn[aria-disabled="true"]{opacity:0.48;cursor:not-allowed;}',
      '.ag-export-btn:focus-visible{outline:2px solid var(--aero-accent,#7da6ff);outline-offset:2px;}html.light .ag-export-btn:focus-visible{outline-color:var(--aero-accent,#0284c7);}',
      '@media (prefers-reduced-motion:no-preference){.ag-export-btn{transition:background-color 140ms ease,border-color 140ms ease,color 140ms ease;}}',
      '@media (prefers-reduced-motion:reduce){.ag-export-btn{transition:none!important;}}'
    ].join('\n');
  }
  function injectStyles() { if (document.getElementById(STYLE_ID)) return; var st = document.createElement('style'); st.id = STYLE_ID; st.textContent = buildStyles(); (document.head || document.documentElement).appendChild(st); }
  function showToast(msg) {
    var clean = trim(String(msg || '').replace(/[\x00-\x1f\x7f]+/g, ' '));
    if (!clean || !document.body) return;
    var toast = document.getElementById('aero-toast');
    if (!toast) { toast = document.createElement('div'); toast.id = 'aero-toast'; document.body.appendChild(toast); }
    toast.textContent = clean; toast.classList.add('show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastTimer = 0; if (toast) toast.classList.remove('show'); }, TOAST_MS);
  }
  function sanitizeTitle(raw) { var s = trim(String(raw == null ? '' : raw).replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').replace(APP_SUFFIX_RE, '')); return (!s || GENERIC_TITLE_RE.test(s)) ? '' : s; }
  function resolveTitle() { var t = ''; try { if (window.__agSwipeNav && typeof window.__agSwipeNav.getLastTitle === 'function') t = sanitizeTitle(window.__agSwipeNav.getLastTitle()); } catch (_) {} return t || sanitizeTitle(document.title) || 'Conversation'; }
  function buildFilename(title, isoDate) { var slug = String(title || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, ''); if (slug.length > MAX_SLUG) slug = slug.slice(0, MAX_SLUG).replace(/[-_]+$/, ''); return (slug || 'conversation') + '-' + isoDate.slice(0, 10) + '.md'; }
  function maxBacktickRun(str) { var best = 0, m = String(str || '').match(/`+/g); for (var i = 0; m && i < m.length; i++) if (m[i].length > best) best = m[i].length; return best; }
  function readRawText(node) {
    if (!node) return ''; if (node.nodeType === 3) return node.nodeValue || ''; if (node.nodeType !== 1 || isNoise(node)) return ''; if (node.tagName === 'BR') return '\n';
    var out = '', ch = node.childNodes; for (var i = 0; i < ch.length; i++) out += readRawText(ch[i]); return out;
  }
  function detectLang(preEl, codeEl) {
    var raw = (codeEl && codeEl.getAttribute('data-lang')) || (preEl && preEl.getAttribute('data-lang')) || '';
    if (!raw) { var m = /(?:^|\s)(?:language|lang)-([a-z0-9_+#.-]+)/i.exec(((codeEl && codeEl.className) || '') + ' ' + ((preEl && preEl.className) || '')); if (m) raw = m[1]; }
    return String(raw).toLowerCase().replace(/[^a-z0-9_+#.-]/g, '');
  }
  function serializeChildren(node, depth) { var out = '', ch = node.childNodes; for (var i = 0; i < ch.length; i++) out += serializeNode(ch[i], depth); return out; }
  function wrapInline(text, mark) { var t = trim(text); return t ? ((/^\s/.test(text) ? ' ' : '') + mark + t + mark + (/\s$/.test(text) ? ' ' : '')) : ''; }
  function isCheckbox(n) { return !!(n && n.tagName === 'INPUT' && String(n.type || '').toLowerCase() === 'checkbox'); }
  function findLeadCheckbox(li) {
    for (var i = 0, ch = li.childNodes; i < ch.length; i++) {
      var n = ch[i];
      if (n.nodeType === 3 && !trim(n.nodeValue)) continue;
      if (n.nodeType !== 1) return null;
      if (isCheckbox(n)) return n;
      return (n.tagName === 'P' && isCheckbox(n.firstElementChild)) ? n.firstElementChild : null;
    }
    return null;
  }
  function isSafeHref(href) {
    var chk = String(href || '').replace(/[\x00-\x20]+/g, '').toLowerCase();
    return !!chk && chk.indexOf('javascript:') !== 0 && chk.indexOf('vbscript:') !== 0 && chk.indexOf('data:text/html') !== 0;
  }

  function serializeList(listEl, depth) {
    var ordered = listEl.tagName === 'OL', num = ordered ? (parseInt(listEl.getAttribute('start'), 10) || 1) : 1;
    var indent = repeat('  ', depth), lines = [], ch = listEl.children;
    for (var i = 0; i < ch.length; i++) {
      var li = ch[i];
      if (li.tagName !== 'LI' || isNoise(li)) continue;
      var cb = findLeadCheckbox(li), prefix = indent + (ordered ? (num++ + '. ') : '- ') + (cb ? (cb.checked ? '[x] ' : '[ ] ') : '');
      var itemText = '', subLists = [], nodes = li.childNodes;
      for (var j = 0; j < nodes.length; j++) {
        var kid = nodes[j];
        if (kid.nodeType === 1 && (kid.tagName === 'UL' || kid.tagName === 'OL')) subLists.push(serializeList(kid, depth + 1));
        else itemText += serializeNode(kid, depth + 1);
      }
      var clean = normMd(itemText);
      if (clean) lines.push(prefix + clean.replace(/\n/g, '\n' + indent + '  ')); else if (subLists.length) lines.push(prefix);
      for (var k = 0; k < subLists.length; k++) if (subLists[k]) lines.push(subLists[k]);
    }
    var joined = lines.join('\n');
    return depth === 0 ? (joined ? ('\n\n' + joined + '\n\n') : '') : joined;
  }

  function serializeTable(tableEl) {
    var trs = tableEl.querySelectorAll('tr'), rows = [], maxCols = 0, i, j, sep = [], lines = [];
    for (i = 0; i < trs.length; i++) {
      if (isNoise(trs[i])) continue;
      var cells = trs[i].children, row = [];
      for (j = 0; j < cells.length; j++) {
        var c = cells[j];
        if ((c.tagName !== 'TH' && c.tagName !== 'TD') || isNoise(c)) continue;
        row.push(trim(serializeChildren(c, 0).replace(/\r\n?/g, ' ').replace(/\s+/g, ' ')).replace(/\|/g, '\\|'));
      }
      if (row.length) { rows.push(row); if (row.length > maxCols) maxCols = row.length; }
    }
    if (!rows.length || !maxCols) return '';
    for (j = 0; j < maxCols; j++) sep.push('---');
    for (i = 0; i < rows.length; i++) {
      while (rows[i].length < maxCols) rows[i].push('');
      lines.push('| ' + rows[i].join(' | ') + ' |');
      if (i === 0) lines.push('| ' + sep.join(' | ') + ' |');
    }
    return '\n\n' + lines.join('\n') + '\n\n';
  }

  function serializeNode(node, depth) {
    if (!node) return '';
    if (node.nodeType === 3) return String(node.nodeValue || '').replace(/[\r\n\t]+/g, ' ');
    if (node.nodeType !== 1 || isNoise(node)) return '';
    var tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'INPUT' || tag === 'TEXTAREA') return '';
    if (tag === 'BR') return '\n';
    if (tag === 'HR') return '\n\n---\n\n';
    if (/^H[1-6]$/.test(tag)) { var h = trim(serializeChildren(node, depth).replace(/\s+/g, ' ')); return h ? ('\n\n' + repeat('#', parseInt(tag.charAt(1), 10)) + ' ' + h + '\n\n') : ''; }
    if (tag === 'PRE') {
      var codeEl = node.querySelector('code') || node, raw = readRawText(codeEl).replace(/\r\n?/g, '\n').replace(/\n$/, '');
      var fence = repeat('`', Math.max(3, maxBacktickRun(raw) + 1));
      return '\n\n' + fence + detectLang(node, codeEl) + '\n' + raw + '\n' + fence + '\n\n';
    }
    if (tag === 'CODE') {
      var c = readRawText(node).replace(/[\r\n]+/g, ' ');
      if (!c) return '';
      var ticks = repeat('`', maxBacktickRun(c) + 1), pad = (/^`|`$/.test(c) || /^\s|\s$/.test(c)) ? ' ' : '';
      return ticks + pad + c + pad + ticks;
    }
    if (tag === 'STRONG' || tag === 'B') return wrapInline(serializeChildren(node, depth), '**');
    if (tag === 'EM' || tag === 'I') return wrapInline(serializeChildren(node, depth), '*');
    if (tag === 'DEL' || tag === 'S') return wrapInline(serializeChildren(node, depth), '~~');
    if (tag === 'A') {
      var lbl = trim(serializeChildren(node, depth).replace(/\s+/g, ' ')), href = trim(node.getAttribute('href') || '');
      return (!href || !isSafeHref(href)) ? lbl : ('[' + (lbl || href) + '](' + href.replace(/\)/g, '%29') + ')');
    }
    if (tag === 'BLOCKQUOTE') {
      var body = normMd(serializeChildren(node, depth)), callout = trim(node.getAttribute('data-aero-callout') || '').toUpperCase();
      if (callout) body = CALLOUT_TAG_RE.test(body) ? body.replace(CALLOUT_TAG_RE, '[!' + callout + ']') : ('[!' + callout + ']' + (body ? ('\n' + body) : ''));
      if (!body) return '';
      var bLines = body.split('\n');
      for (var bi = 0; bi < bLines.length; bi++) bLines[bi] = bLines[bi] ? ('> ' + bLines[bi]) : '>';
      return '\n\n' + bLines.join('\n') + '\n\n';
    }
    if (tag === 'UL' || tag === 'OL') return serializeList(node, depth || 0);
    if (tag === 'TABLE') return serializeTable(node);
    if (tag === 'P') { var p = trim(serializeChildren(node, depth)); return p ? ('\n\n' + p + '\n\n') : ''; }
    if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'HEADER' || tag === 'FOOTER') { var blk = serializeChildren(node, depth); return trim(blk) ? ('\n' + blk + '\n') : ''; }
    return serializeChildren(node, depth);
  }

  function detectRole(node) { return (matchesSel(node, USER_SEL) || closestSel(node, USER_SEL)) ? 'user' : ((matchesSel(node, ASST_SEL) || closestSel(node, ASST_SEL)) ? 'assistant' : 'unknown'); }
  function collectMessages() {
    if (!document.body) return [];
    var raw = document.querySelectorAll(ALL_MSG_SEL), cand = [], out = [], i, j, elNode;
    for (i = 0; i < raw.length; i++) if (!isExcluded(raw[i])) cand.push(raw[i]);
    for (i = 0; i < cand.length; i++) {
      elNode = cand[i]; var hasNested = false;
      for (j = 0; j < cand.length; j++) if (i !== j && elNode.contains(cand[j])) { hasNested = true; break; }
      if (hasNested) continue;
      var md = normMd(serializeChildren(elNode, 0));
      if (md) out.push({ node: elNode, role: detectRole(elNode), body: md });
    }
    return out;
  }
  function getMessageCount() { return collectMessages().length; }
  function buildMarkdown() {
    var msgs = collectMessages(); if (!msgs.length) return '';
    var parts = ['# ' + resolveTitle(), '_Exported: ' + new Date().toISOString() + '_', '---'];
    for (var i = 0; i < msgs.length; i++) parts.push((msgs[i].role === 'user' ? '## User' : (msgs[i].role === 'assistant' ? '## Assistant' : ('## Message ' + (i + 1)))) + '\n\n' + msgs[i].body);
    return normMd(parts.join('\n\n'));
  }

  function utf8ToBase64(str) { return window.btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, function (_, hex) { return String.fromCharCode(parseInt(hex, 16)); })); }
  function fallbackCopy(text) {
    var ta = null;
    try {
      ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      (document.body || document.documentElement).appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      return !!document.execCommand('copy');
    } catch (_) { return false; } finally { if (ta && ta.parentNode) ta.parentNode.removeChild(ta); }
  }
  function writeClipboard(text, done) {
    if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); }); return; } catch (_) {}
    }
    done(fallbackCopy(text));
  }
  function setBtnFeedback(btn, baseLabel, stateLabel, ok) {
    if (!btn) return;
    if (btn._agExpTimer) window.clearTimeout(btn._agExpTimer);
    btn.setAttribute('data-state', ok ? 'done' : 'err'); btn.textContent = stateLabel;
    btn._agExpTimer = window.setTimeout(function () { btn._agExpTimer = 0; btn.removeAttribute('data-state'); btn.textContent = baseLabel; }, RESET_MS);
  }
  function copyMarkdown() {
    var md = buildMarkdown();
    if (!md) { haptic('error'); showToast('No messages to export'); refreshUi(); return false; }
    writeClipboard(md, function (ok) { setBtnFeedback(ui && ui.copyBtn, 'Copy Markdown', ok ? 'Copied' : 'Failed', ok); haptic(ok ? 'success' : 'error'); showToast(ok ? 'Markdown copied' : 'Copy failed'); });
    return true;
  }
  function downloadMarkdown() {
    var md = buildMarkdown();
    if (!md) { haptic('error'); showToast('No messages to export'); refreshUi(); return false; }
    var filename = buildFilename(resolveTitle(), new Date().toISOString()), saved = false;
    try {
      if (window.Android && typeof window.Android.saveBlob === 'function' && window.__AG_NATIVE_BRIDGE_TOKEN__) {
        window.Android.saveBlob(window.__AG_NATIVE_BRIDGE_TOKEN__, 'data:text/markdown;charset=utf-8;base64,' + utf8ToBase64(md), filename, 'text/markdown');
        saved = true;
      } else if (typeof window.Blob === 'function' && window.URL && typeof window.URL.createObjectURL === 'function') {
        var url = window.URL.createObjectURL(new window.Blob([md], { type: 'text/markdown;charset=utf-8' })), link = document.createElement('a');
        link.href = url; link.setAttribute('download', filename); link.style.display = 'none';
        (document.body || document.documentElement).appendChild(link); link.click();
        if (link.parentNode) link.parentNode.removeChild(link);
        window.setTimeout(function () { try { window.URL.revokeObjectURL(url); } catch (_) {} }, 2000);
        saved = true;
      }
    } catch (_) { saved = false; }
    setBtnFeedback(ui && ui.saveBtn, 'Save .md', saved ? 'Saved' : 'Failed', saved);
    haptic(saved ? 'success' : 'error'); showToast(saved ? ('Saved ' + filename) : 'Save failed');
    return saved;
  }

  function refreshUi() {
    if (!ui || document.visibilityState === 'hidden') return;
    var count = getMessageCount(), empty = count === 0, btns = [ui.copyBtn, ui.saveBtn];
    ui.sub.textContent = empty ? '0 messages \u00b7 Markdown' : (count + (count === 1 ? ' message' : ' messages') + ' \u00b7 Markdown');
    for (var i = 0; i < btns.length; i++) { btns[i].disabled = empty; if (empty) btns[i].setAttribute('aria-disabled', 'true'); else btns[i].removeAttribute('aria-disabled'); }
  }
  function mountSheetUi(overlay) {
    if (!overlay || document.visibilityState === 'hidden') return;
    var sheet = overlay.querySelector('#aero-sheet'), list = sheet ? sheet.querySelector('.ag-ctrl-list') : null;
    if (!list) return;
    if (list.querySelector('[' + UI_ATTR + '="1"]')) { refreshUi(); return; }
    var card = el('div', 'ag-ctrl-card ag-ctrl-col'), info = el('div'), sub = el('div', 'ag-row-sub', '0 messages \u00b7 Markdown'), grid = el('div', 'ag-export-grid');
    card.setAttribute(UI_ATTR, '1'); card.setAttribute('role', 'group'); card.setAttribute('aria-label', 'Export conversation as Markdown');
    info.appendChild(el('div', 'ag-row-lbl', 'Export Conversation')); info.appendChild(sub);
    var copyBtn = el('button', 'ag-export-btn ag-export-copy', 'Copy Markdown'); copyBtn.type = 'button'; copyBtn.setAttribute('aria-label', 'Copy conversation as Markdown');
    copyBtn.addEventListener('click', function () { copyMarkdown(); });
    var saveBtn = el('button', 'ag-export-btn ag-export-save', 'Save .md'); saveBtn.type = 'button'; saveBtn.setAttribute('aria-label', 'Save conversation as Markdown file');
    saveBtn.addEventListener('click', function () { downloadMarkdown(); });
    grid.appendChild(copyBtn); grid.appendChild(saveBtn); card.appendChild(info); card.appendChild(grid);
    var accent = list.querySelector('.ag-accent-ui');
    if (accent && accent.parentNode === list) list.insertBefore(card, accent.nextSibling); else list.appendChild(card);
    ui = { card: card, sub: sub, copyBtn: copyBtn, saveBtn: saveBtn }; refreshUi();
  }
  function disconnectObservers() {
    if (bodyObserver) { try { bodyObserver.disconnect(); } catch (_) {} bodyObserver = null; }
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    watchedOverlay = null;
  }
  function watchOverlay(overlay) {
    if (!overlay || document.visibilityState === 'hidden') return;
    mountSheetUi(overlay);
    if (watchedOverlay === overlay) return;
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    watchedOverlay = overlay;
    if (typeof window.MutationObserver !== 'function') return;
    overlayObserver = new MutationObserver(function () { if (document.visibilityState !== 'hidden') { mountSheetUi(overlay); if (overlay.classList && overlay.classList.contains('ag-open')) refreshUi(); } });
    try { overlayObserver.observe(overlay, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }
  function startBodyObserver() {
    if (!document.body || document.visibilityState === 'hidden') return;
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
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { disconnectObservers(); return; }
    startBodyObserver();
    if (watchedOverlay && watchedOverlay.classList && watchedOverlay.classList.contains('ag-open')) refreshUi();
  }, { passive: true });
  if (document.readyState === 'loading' || !document.body) document.addEventListener('DOMContentLoaded', startBodyObserver, { once: true, passive: true });
  else startBodyObserver();

  window.__agExportChat = { installed: true, buildMarkdown: buildMarkdown, getMessageCount: getMessageCount, copyMarkdown: copyMarkdown, downloadMarkdown: downloadMarkdown, refreshUi: refreshUi };
})();

