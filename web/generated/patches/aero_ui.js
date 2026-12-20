(function(){
// Aero / AgArmor UI Layer for Android WebView:
// - Frosted midnight theme (#0b1020) matching PC AgArmor v28
// - Local Comfortaa UI/chat font (code, diffs, Monaco/xterm stay monospace)
// - Compact frosted "• Aero" status pill (tap to inspect live proxy counters)
// - Touch-draggable frosted Safe Steps card (same-origin /__agarmor_steps, up to 200 items, 4.5s auto-expire)
if (!window.__AERO_UI_INSTALLED__) {
  window.__AERO_UI_INSTALLED__ = true;

  var STEPS_URL = '/__agarmor_steps';
  var STATUS_URL = '/__agarmor_status';
  var hideTimer = null;
  var resizeRaf = 0;

  function injectAeroStyles() {
    if (document.getElementById('aero-ui-style')) return;
    var st = document.createElement('style');
    st.id = 'aero-ui-style';
    st.textContent = [
      "@font-face{font-family:'Aero Comfortaa';font-style:normal;font-weight:400;font-display:swap;src:url('./fonts/Comfortaa-Regular.ttf') format('truetype')}",
      "@font-face{font-family:'Aero Comfortaa';font-style:normal;font-weight:500;font-display:swap;src:url('./fonts/Comfortaa-SemiBold.ttf') format('truetype')}",
      "@font-face{font-family:'Aero Comfortaa';font-style:normal;font-weight:600;font-display:swap;src:url('./fonts/Comfortaa-SemiBold.ttf') format('truetype')}",
      "@font-face{font-family:'Aero Comfortaa';font-style:normal;font-weight:700;font-display:swap;src:url('./fonts/Comfortaa-Bold.ttf') format('truetype')}",
      ":root,html{--font-sans:'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif!important;--font-ui:'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif!important;--font-body:'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif!important;--font-display:'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif!important}",
      "html,body,button,input,textarea,select,[data-lexical-editor],#aero-pill,#aero-steps-card{font-family:'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif!important}",
      "code,pre,kbd,samp,code *,pre *,.monaco-editor,.monaco-editor *,.xterm,.xterm *,.cm-editor,.cm-editor *,[class*='font-mono'],[class*='monospace'],[data-code-block],[data-code-block] *{font-family:var(--font-mono,'JetBrains Mono','Cascadia Code',ui-monospace,SFMono-Regular,Menlo,monospace)!important}",
      // Frosted midnight theme (active in dark mode; respects light mode if user explicitly switches)
      "html:not(.light),html.dark{",
      "--background:#0b1020!important;--content:#0d1326!important;--foreground:#edf3ff!important;",
      "--primary:#93b7ff!important;--primary-foreground:#090e1c!important;--link:#9bc0ff!important;",
      "--secondary:rgba(147,183,255,.11)!important;--secondary-foreground:#c4d5f7!important;",
      "--muted:rgba(147,183,255,.065)!important;--muted-foreground:#849bc7!important;--placeholder:#6277a3!important;",
      "--sidebar:rgba(12,18,36,.90)!important;--sidebar-secondary:rgba(147,183,255,.13)!important;--sidebar-muted:rgba(147,183,255,.06)!important;",
      "--shell:#090e1c!important;--card:rgba(18,27,52,.76)!important;--card-border:rgba(147,183,255,.22)!important;",
      "--border:rgba(147,183,255,.14)!important;--glass:rgba(18,27,52,.68)!important;",
      "--glass-border:rgba(147,183,255,.28)!important;--glass-highlight:rgba(255,255,255,.14)!important;",
      "--onyx-frame:rgba(13,20,39,.84)!important;--onyx-well:rgba(10,15,30,.78)!important;",
      "--onyx-raised:rgba(21,31,60,.78)!important;--onyx-selected:rgba(125,166,255,.22)!important;--onyx-key:rgba(147,183,255,.18)!important;",
      "--home-glow:radial-gradient(circle at 50% 35%,rgba(125,166,255,.18),rgba(174,154,255,.10) 45%,transparent 72%)!important;",
      "--editor-selection-background:rgba(147,183,255,.30)!important;",
      "background:#0b1020!important;color-scheme:dark!important}",
      "html:not(.light) body,html.dark body{background:#0b1020!important}",
      "html:not(.light) body::before,html.dark body::before{content:'';position:fixed;inset:0;pointer-events:none;z-index:0;",
      "background:radial-gradient(460px circle at 14% 12%,rgba(125,166,255,.13),transparent 60%),",
      "radial-gradient(420px circle at 88% 82%,rgba(242,166,200,.10),transparent 62%),",
      "radial-gradient(380px circle at 58% 22%,rgba(174,154,255,.09),transparent 60%)}",
      "html:not(.light) .surface-composer,html.dark .surface-composer{background:linear-gradient(135deg,rgba(147,183,255,.34),rgba(174,154,255,.22),rgba(242,166,200,.28))!important;box-shadow:0 8px 28px rgba(4,8,20,.45)!important}",
      "html:not(.light) .surface-composer-card,html.dark .surface-composer-card{background:rgba(15,22,42,.82)!important;backdrop-filter:blur(16px) saturate(145%)!important;-webkit-backdrop-filter:blur(16px) saturate(145%)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.13)!important}",
      "html:not(.light) .surface-glass,html.dark .surface-glass{background:rgba(16,24,46,.76)!important;backdrop-filter:blur(14px) saturate(140%)!important;-webkit-backdrop-filter:blur(14px) saturate(140%)!important;border-color:rgba(147,183,255,.24)!important}",
      // Compact Aero pill (bottom-left or top-right safe area, non-intrusive on mobile)
      "@keyframes aeroPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}",
      "#aero-pill{position:fixed;right:78px;top:max(10px,env(safe-area-inset-top));z-index:2147482990;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;",
      "background:rgba(15,23,44,.84);backdrop-filter:blur(14px) saturate(140%);-webkit-backdrop-filter:blur(14px) saturate(140%);",
      "color:#ecf2ff;border:1px solid rgba(147,183,255,.36);font-size:11px;font-weight:700;letter-spacing:.35px;cursor:pointer;user-select:none;",
      "box-shadow:0 3px 12px rgba(4,8,20,.42),inset 0 1px 0 rgba(255,255,255,.15);touch-action:manipulation}",
      "#aero-pill .aero-dot{width:6px;height:6px;border-radius:50%;background:linear-gradient(135deg,#7da6ff,#ae9aff,#f2a6c8);box-shadow:0 0 7px rgba(147,183,255,.88)}",
      "#aero-toast{position:fixed;right:12px;top:calc(max(10px,env(safe-area-inset-top)) + 34px);z-index:2147482995;max-width:330px;padding:8px 11px;border-radius:12px;",
      "background:rgba(13,20,40,.95);border:1px solid rgba(147,183,255,.35);color:#dce8ff;font-size:10.5px;line-height:1.4;word-break:break-word;box-shadow:0 10px 26px rgba(4,8,20,.6);display:none}",
      "#aero-toast.show{display:block}",
      // Draggable Safe Steps card
      "#aero-steps-card{position:fixed;top:calc(max(10px,env(safe-area-inset-top)) + 36px);right:12px;width:248px;max-width:calc(100vw - 24px);z-index:2147482998;",
      "border-radius:14px;background:rgba(14,21,42,.90);backdrop-filter:blur(16px) saturate(145%);-webkit-backdrop-filter:blur(16px) saturate(145%);",
      "border:1px solid rgba(147,183,255,.28);box-shadow:0 10px 28px rgba(4,8,20,.54),inset 0 1px 0 rgba(255,255,255,.12);",
      "color:#e8f0ff;font-size:11.5px;line-height:1.35;overflow:hidden;display:none}",
      "#aero-steps-card.ag-show{display:block}",
      "#aero-steps-card.ag-dragging{opacity:.95;border-color:rgba(174,154,255,.65);box-shadow:0 14px 36px rgba(4,8,20,.72)}",
      "#aero-steps-head{display:flex;align-items:center;gap:7px;padding:7px 10px;cursor:grab;user-select:none;touch-action:none;border-bottom:1px solid rgba(147,183,255,.14);background:rgba(147,183,255,.07)}",
      "#aero-steps-card.ag-collapsed #aero-steps-head{border-bottom:none}",
      "#aero-steps-title{flex:1;font-weight:700;font-size:11px;letter-spacing:.25px;color:#dce8ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      "#aero-steps-head .ag-sbtn{background:transparent;border:none;color:#93acd8;cursor:pointer;padding:2px 6px;border-radius:6px;font-size:12px;line-height:1.2}",
      "#aero-steps-list{list-style:none;margin:0;padding:6px 10px 8px;max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:4px}",
      "#aero-steps-card.ag-all-done{border-color:rgba(126,224,184,.44)}",
      "#aero-steps-card.ag-all-done #aero-steps-dot{background:#7ee0b8!important;box-shadow:0 0 8px rgba(126,224,184,.85)}",
      "#aero-steps-card.ag-collapsed #aero-steps-list{display:none}",
      ".ag-step-item{display:flex;align-items:center;gap:7px;min-height:18px}",
      ".ag-step-ic{width:13px;height:13px;flex:0 0 13px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700}",
      ".ag-step-ic.st-done{color:#7ee0b8}",
      ".ag-step-ic.st-in_progress::before{content:'';width:7px;height:7px;border-radius:50%;background:#7da6ff;box-shadow:0 0 8px rgba(125,166,255,.95);animation:aeroPulse 1.3s ease-in-out infinite}",
      ".ag-step-ic.st-pending::before{content:'';width:6px;height:6px;border-radius:50%;border:1.5px solid rgba(147,183,255,.45)}",
      ".ag-step-ic.st-failed{color:#f28ba8}",
      ".ag-step-ic.st-skipped{color:#7f93b8}",
      ".ag-step-txt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#d6e3fc}",
      ".ag-step-item.st-done .ag-step-txt{color:#8fa6cf}",
      ".ag-step-item.st-in_progress .ag-step-txt{color:#f5f8ff;font-weight:600}"
    ].join('');
    document.head.appendChild(st);
  }

  function clampCard(card) {
    if (!card || !card.dataset.customPos) return;
    var r = card.getBoundingClientRect();
    var w = r.width || 248;
    var h = r.height || 44;
    var curL = parseFloat(card.style.left);
    var curT = parseFloat(card.style.top);
    if (!isFinite(curL) || !isFinite(curT)) return;
    var left = Math.max(8, Math.min(curL, Math.max(8, window.innerWidth - w - 8)));
    var top = Math.max(12, Math.min(curT, Math.max(12, window.innerHeight - h - 8)));
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
    card.style.right = 'auto';
    card.style.bottom = 'auto';
  }

  function mountUi() {
    if (!document.body) return;
    injectAeroStyles();

    if (!document.getElementById('aero-pill')) {
      var pill = document.createElement('button');
      pill.id = 'aero-pill';
      pill.type = 'button';
      pill.innerHTML = '<span class="aero-dot"></span><span>Aero</span>';
      var toast = document.createElement('div');
      toast.id = 'aero-toast';
      pill.addEventListener('click', function () {
        if (toast.classList.contains('show')) {
          toast.classList.remove('show');
          return;
        }
        fetch(STATUS_URL, { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (s) {
            var rpcHtml = '';
            if (Array.isArray(s.recentRpc) && s.recentRpc.length) {
              rpcHtml = '<br/><span style="opacity:.82;font-size:9.5px">' +
                s.recentRpc.map(function (x) {
                  return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
                }).join('<br/>') + '</span>';
            }
            toast.innerHTML =
              '<b>Aero · AgArmor Android</b><br/>' +
              'Core: v' + (s.coreVersion || '2.42.0') + ' · Port :' + (s.port || 50100) + '<br/>' +
              'Apex: ' + (s.plugins || 0) + ' plugins · MCP ready<br/>' +
              'Shaped: ' + (s.shaped || 0) + ' · Reframed: ' + (s.reframed || 0) + '<br/>' +
              'Steps stripped: ' + (s.stepsStripped || 0) + ' · Hooks: ' + (s.hooksHandled || 0) +
              (s.upstreamIp ? ('<br/>Upstream IP: ' + s.upstreamIp) : '') + rpcHtml;
            toast.classList.add('show');
            clearTimeout(hideTimer);
            hideTimer = setTimeout(function () { toast.classList.remove('show'); }, 8000);
          })
          .catch(function () {
            toast.textContent = 'Aero · AgArmor Active';
            toast.classList.add('show');
            clearTimeout(hideTimer);
            hideTimer = setTimeout(function () { toast.classList.remove('show'); }, 3000);
          });
      });
      document.body.appendChild(pill);
      document.body.appendChild(toast);
    }

    if (!document.getElementById('aero-steps-card')) {
      var card = document.createElement('div');
      card.id = 'aero-steps-card';
      var head = document.createElement('div');
      head.id = 'aero-steps-head';
      var dot = document.createElement('span');
      dot.id = 'aero-steps-dot';
      dot.style.cssText = 'width:6px;height:6px;border-radius:50%;background:linear-gradient(135deg,#7da6ff,#ae9aff,#f2a6c8);flex:0 0 6px';
      var title = document.createElement('span');
      title.id = 'aero-steps-title';
      title.textContent = 'Steps';
      var toggleBtn = document.createElement('button');
      toggleBtn.className = 'ag-sbtn';
      toggleBtn.type = 'button';
      toggleBtn.textContent = '▾';
      var clearBtn = document.createElement('button');
      clearBtn.className = 'ag-sbtn';
      clearBtn.type = 'button';
      clearBtn.textContent = '×';
      var list = document.createElement('ul');
      list.id = 'aero-steps-list';
      head.appendChild(dot);
      head.appendChild(title);
      head.appendChild(toggleBtn);
      head.appendChild(clearBtn);
      card.appendChild(head);
      card.appendChild(list);

      var toggle = function () {
        var collapsed = card.classList.toggle('ag-collapsed');
        toggleBtn.textContent = collapsed ? '▴' : '▾';
      };
      toggleBtn.onclick = function (e) { e.stopPropagation(); toggle(); };
      clearBtn.onclick = function (e) {
        e.stopPropagation();
        card.dataset.dismissedAt = String(window.__aeroStepsLastTs || Date.now());
        card.classList.remove('ag-show');
        fetch(STEPS_URL + '/clear', { method: 'POST' }).catch(function () {});
      };

      // Touch + mouse drag
      var drag = null;
      head.addEventListener('pointerdown', function (e) {
        if (e.target === clearBtn || e.target === toggleBtn) return;
        var r = card.getBoundingClientRect();
        drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, w: r.width || 248, h: r.height || 44, moved: false };
        try { head.setPointerCapture(e.pointerId); } catch (_) {}
      });
      head.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        var dx = e.clientX - drag.sx;
        var dy = e.clientY - drag.sy;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
        drag.moved = true;
        card.classList.add('ag-dragging');
        card.dataset.customPos = '1';
        var left = Math.max(8, Math.min(drag.ox + dx, Math.max(8, window.innerWidth - drag.w - 8)));
        var top = Math.max(12, Math.min(drag.oy + dy, Math.max(12, window.innerHeight - drag.h - 8)));
        card.style.left = Math.round(left) + 'px';
        card.style.top = Math.round(top) + 'px';
        card.style.right = 'auto';
        card.style.bottom = 'auto';
      });
      var endDrag = function (e) {
        if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
        var moved = drag.moved;
        var pid = drag.id;
        drag = null;
        card.classList.remove('ag-dragging');
        try { if (head.hasPointerCapture(pid)) head.releasePointerCapture(pid); } catch (_) {}
        if (moved) {
          try {
            localStorage.setItem('aero-steps-pos', JSON.stringify({
              left: Math.round(parseFloat(card.style.left) || 8),
              top: Math.round(parseFloat(card.style.top) || 48)
            }));
          } catch (_) {}
        } else if (e && e.type === 'pointerup') {
          toggle();
        }
      };
      head.addEventListener('pointerup', endDrag);
      head.addEventListener('pointercancel', endDrag);

      document.body.appendChild(card);
      try {
        var saved = JSON.parse(localStorage.getItem('aero-steps-pos') || 'null');
        if (saved && isFinite(saved.left) && isFinite(saved.top)) {
          card.dataset.customPos = '1';
          card.style.left = saved.left + 'px';
          card.style.top = saved.top + 'px';
          card.style.right = 'auto';
          clampCard(card);
        }
      } catch (_) {}
      window.addEventListener('resize', function () {
        if (document.visibilityState === 'hidden' || resizeRaf) return;
        resizeRaf = window.requestAnimationFrame(function () {
          resizeRaf = 0;
          clampCard(card);
        });
      }, { passive: true });
      startStepsPoll();
    }
  }

  function startStepsPoll() {
    if (window.__aeroStepsPolling) return;
    window.__aeroStepsPolling = true;
    var render = function (data) {
      var c = document.getElementById('aero-steps-card');
      if (!c) return;
      var items = (data && Array.isArray(data.steps)) ? data.steps : [];
      var ts = Number((data && data.updatedAt) || 0);
      window.__aeroStepsLastTs = ts;
      var dismissedAt = Number(c.dataset.dismissedAt || 0);
      if (!data || data.enabled === false || !items.length) {
        c.classList.remove('ag-show', 'ag-all-done');
        c.dataset.sig = '';
        delete c.dataset.dismissedAt;
        return;
      }
      if (dismissedAt && ts <= dismissedAt) {
        c.classList.remove('ag-show');
        return;
      }
      var sig = ts + ':' + items.length + ':' + items.map(function (x) { return x.status; }).join(',');
      if (c.dataset.sig === sig) { c.classList.add('ag-show'); return; }
      c.dataset.sig = sig;
      var doneN = items.filter(function (x) { return x.status === 'done'; }).length;
      var allDone = items.every(function (x) { return x.status === 'done' || x.status === 'skipped'; });
      c.classList.toggle('ag-all-done', allDone);
      var tEl = document.getElementById('aero-steps-title');
      if (tEl) tEl.textContent = allDone ? ('Steps · Done (' + doneN + '/' + items.length + ')') : ('Steps (' + doneN + '/' + items.length + ')');
      var list = document.getElementById('aero-steps-list');
      if (list) {
        list.textContent = '';
        for (var i = 0; i < items.length; i++) {
          var item = items[i];
          var li = document.createElement('li');
          li.className = 'ag-step-item st-' + (item.status || 'pending');
          var ic = document.createElement('span');
          ic.className = 'ag-step-ic st-' + (item.status || 'pending');
          if (item.status === 'done') ic.textContent = '✓';
          else if (item.status === 'failed') ic.textContent = '!';
          else if (item.status === 'skipped') ic.textContent = '–';
          var txt = document.createElement('span');
          txt.className = 'ag-step-txt';
          txt.textContent = String(item.title || '');
          li.appendChild(ic);
          li.appendChild(txt);
          list.appendChild(li);
        }
        list.scrollTop = list.scrollHeight;
      }
      c.classList.add('ag-show');
    };
    var pollTimer = null;
    var inFlight = false;
    var schedulePoll = function () {
      if (document.visibilityState === 'hidden' || pollTimer) return;
      pollTimer = setTimeout(poll, 1100);
    };
    var poll = function () {
      pollTimer = null;
      if (document.visibilityState === 'hidden' || inFlight) return;
      inFlight = true;
      fetch(STEPS_URL, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d) render(d); })
        .catch(function () {})
        .then(function () {
          inFlight = false;
          if (document.visibilityState !== 'hidden') schedulePoll();
        });
    };
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
        if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; var t = document.getElementById('aero-toast'); if (t && t.classList) t.classList.remove('show', 'ag-show'); }
        if (resizeRaf) { window.cancelAnimationFrame(resizeRaf); resizeRaf = 0; }
      } else {
        if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
        poll();
      }
    }, { passive: true });
    poll();
  }

  try {
    injectAeroStyles();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountUi, { once: true, passive: true });
    else mountUi();
  } catch (_) {}
}


})();
