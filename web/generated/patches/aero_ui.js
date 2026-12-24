(function(){
// AgArmor UI Layer for Android WebView (ES5, desktop v2.4.4 bf7bed0 parity):
// - Unified 4-theme flat 1px outline system mirroring PC AgArmor badge.mjs (v34):
//   mint (Matte Dark Mint #16191E), neon (Midnight Aurora #0B1020),
//   light (Ink-on-Paper #F7F7F4), dark (Obsidian Graphite #121417, default)
// - noGlow: true across all 4 skins; flat card + 1px outlineBorder on active sidebar rows,
//   user prompt bubbles, rectangular primary buttons, and status pill; solid rounded-full CTA;
//   high-contrast Settings [role="switch"], kbd/.agy-shortcut-keycap, th, and --secondary-foreground
// - Local Comfortaa UI/chat font (code, diffs, Monaco/xterm stay monospace)
// - Native Antigravity update_steps runs untouched by default
if (!window.__AERO_UI_INSTALLED__) {
  window.__AERO_UI_INSTALLED__ = true;

  var STATUS_URL = '/__agarmor_status';
  var hideTimer = null;

  var MINT_BGS = {
    '#16191e': 1, '#111317': 1, '#1e2228': 1, '#22272f': 1, '#1c2128': 1,
    '#c5e2d0': 1, '#badac6': 1, '#cde8d7': 1, '#385b50': 1, '#2d4a41': 1, '#42695c': 1,
    '#16261c': 1, '#16241c': 1, '#111d16': 1, '#1f3327': 1, '#111a17': 1, '#0c1210': 1,
    '#182320': 1, '#e8f7ef': 1, '#eaf5ef': 1, '#d5efe2': 1, '#f4fbf7': 1, '#dcf1e6': 1
  };

  function normalizeSkin(raw) {
    if (!raw) return 'dark';
    var s = String(raw).replace(/^\s+|\s+$/g, '').toLowerCase();
    if (!s || s === 'dark' || s === 'graphite' || s === 'obsidian' || s === '#121417' || s === '#0d0f12') return 'dark';
    if (s === 'light' || s === '#f7f7f4' || s === '#efece5') return 'light';
    if (s === 'neon' || s === 'midnight' || s === 'aurora' || s === '#0b1020' || s === '#080c18') return 'neon';
    if (s === 'mint' || s === 'emerald' || MINT_BGS[s]) return 'mint';
    if (s.charAt(0) === '#') {
      var h = s.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (/^[0-9a-f]{6}$/.test(h)) {
        var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
        return (0.299 * r + 0.587 * g + 0.114 * b) >= 128 ? 'light' : 'neon';
      }
    }
    return 'dark';
  }

  function readSkin() {
    var v = null;
    try { v = localStorage.getItem('aero_theme_skin'); } catch (_) {}
    if (!v && window.__AG_HOST_SKIN__) v = window.__AG_HOST_SKIN__;
    if (!v) { try { v = localStorage.getItem('aero_theme_mode'); } catch (_) {} }
    return normalizeSkin(v || 'dark');
  }

  function applySkin(raw, persist, notifyNative) {
    var skin = normalizeSkin(raw);
    var isLight = skin === 'light';
    var root = document.documentElement;
    if (root) {
      root.setAttribute('data-ag-skin', skin);
      if (root.classList) {
        root.classList.toggle('light', isLight);
        root.classList.toggle('dark', !isLight);
      }
      root.style.colorScheme = isLight ? 'light' : 'dark';
    }
    if (document.body && document.body.classList) {
      document.body.classList.toggle('theme-light', isLight);
      document.body.classList.toggle('theme-dark', !isLight);
    }
    if (persist) {
      try {
        localStorage.setItem('aero_theme_skin', skin);
        localStorage.setItem('aero_theme_mode', isLight ? 'light' : 'dark');
      } catch (_) {}
    }
    if (notifyNative) {
      try {
        if (window.Android) {
          if (typeof window.Android.setAccent === 'function') window.Android.setAccent(skin);
          else if (typeof window.Android.setThemeByUser === 'function') window.Android.setThemeByUser(skin);
          else if (typeof window.Android.setTheme === 'function') window.Android.setTheme(skin);
        }
      } catch (_) {}
    }
    return skin;
  }

  window.__agSkin = {
    SKINS: ['light', 'dark', 'neon', 'mint'],
    normalize: normalizeSkin,
    get: readSkin,
    apply: applySkin
  };

  try {
    localStorage.removeItem('aero-steps-pos');
  } catch (_) {}

  function skinVarsBlock(sel, p) {
    return sel + '{' +
      '--background:' + p.bg + '!important;--content:' + p.bg + '!important;--foreground:' + p.text + '!important;' +
      '--text:' + p.text + '!important;--text-2:' + p.text2 + '!important;' +
      '--primary:' + p.accentSolid + '!important;--primary-foreground:' + p.primaryFg + '!important;--primary-border:' + p.primaryBorder + '!important;--primary-hover:' + p.accentHover1 + '!important;' +
      '--link:' + p.link + '!important;--ring:' + p.focus + '!important;' +
      '--cta:' + p.accentSolid + '!important;--cta-foreground:' + p.primaryFg + '!important;' +
      '--secondary:' + p.secondaryBg + '!important;--secondary-foreground:' + p.secondaryFg + '!important;' +
      '--accent:' + p.activeBg + '!important;--accent-foreground:' + p.text + '!important;' +
      '--popover:' + p.card + '!important;--popover-foreground:' + p.text + '!important;' +
      '--destructive:' + p.dangerBg + '!important;--destructive-foreground:' + p.dangerFg + '!important;' +
      '--error:' + p.err + '!important;--warning:' + p.warn + '!important;--success:' + p.ok + '!important;' +
      '--muted:' + p.mutedBg + '!important;--muted-foreground:' + p.muted + '!important;--placeholder:' + p.placeholder + '!important;' +
      '--sidebar:' + p.sidebar1 + '!important;--sidebar-foreground:' + p.sidebarFg + '!important;--sidebar-primary:' + p.accentSolid + '!important;--sidebar-primary-foreground:' + p.primaryFg + '!important;' +
      '--sidebar-secondary:' + p.secondaryBg + '!important;--sidebar-muted:' + p.sidebarHover + '!important;--sidebar-hover-solid:' + p.sidebarHoverSolid + '!important;--sidebar-border:' + p.border + '!important;--sidebar-accent:' + p.sidebarActive + '!important;--sidebar-accent-foreground:' + p.sidebarActiveFg + '!important;--sidebar-active-border:' + p.sidebarActiveBorder + '!important;' +
      '--shell:' + p.shell + '!important;--shell-canvas:' + p.shell + '!important;--card:' + p.card + '!important;--card-foreground:' + p.text + '!important;--card-border:' + p.borderCard + '!important;--card-edge:' + p.cardEdge + '!important;' +
      '--border:' + p.border + '!important;--input:' + p.composerBorder + '!important;--glass:' + p.glass + '!important;' +
      '--glass-border:' + p.borderCard + '!important;--glass-highlight:' + p.glassHi + '!important;' +
      '--outline-border:' + p.outlineBorder + '!important;--outline-hover-bg:' + p.outlineHoverBg + '!important;--outline-hover-border:' + p.outlineHoverBorder + '!important;' +
      '--switch-off-thumb:' + p.switchOffThumb + '!important;' +
      '--kbd-bg:' + p.kbdBg + '!important;--kbd-fg:' + p.kbdFg + '!important;--kbd-border:' + p.kbdBorder + '!important;' +
      '--onyx-frame:' + p.composerFrame + '!important;--onyx-well:' + p.bg + '!important;--onyx-raised:' + p.card + '!important;--onyx-selected:' + p.sidebarActive + '!important;--onyx-key:' + p.keyTint + '!important;' +
      '--focus:' + p.focus + '!important;--focus-ring:' + p.focusRing + '!important;--nux-focus-ring:' + p.focusRing + '!important;--focus-ring-color:' + p.keyTint + '!important;--focus-ring-offset-color:' + p.bg + '!important;' +
      '--composer-frame:' + p.composerFrame + '!important;--composer-border:' + p.composerBorder + '!important;--composer-focus:' + p.composerFocus + '!important;--composer-ring:' + p.composerRing + '!important;' +
      '--user-bubble-bg:' + p.userBubbleBg + '!important;--user-bubble-fg:' + p.userBubbleFg + '!important;--user-bubble-border:' + p.userBubbleBorder + '!important;--user-code-bg:' + p.userCodeBg + '!important;--user-code-border:' + p.userCodeBorder + '!important;' +
      '--hover-bg:' + p.hoverBg + '!important;--active-bg:' + p.activeBg + '!important;--active-border:' + p.activeBorder + '!important;' +
      '--code-bg:' + p.codeBg + '!important;--code-head-bg:' + p.codeHeadBg + '!important;--code-border:' + p.codeBorder + '!important;--code-fg:' + p.codeFg + '!important;--inline-code-bg:' + p.inlineCodeBg + '!important;--inline-code-fg:' + p.inlineCodeFg + '!important;' +
      '--ok:' + p.ok + '!important;--warn:' + p.warn + '!important;--err:' + p.err + '!important;--thumb:' + p.thumb + '!important;--thumb-border:' + p.thumbBorder + '!important;--track:' + p.track + '!important;--shadow:' + p.shadow + '!important;--shadow-soft:' + p.shadowSoft + '!important;' +
      '--aero-accent:' + p.outlineBorder + '!important;--aero-accent-2:' + p.accentSolid + '!important;--aero-accent-3:' + p.outlineHoverBorder + '!important;' +
      '--aero-accent-soft:' + p.keyTint + '!important;--aero-accent-border:' + p.outlineBorder + '!important;--aero-accent-glow:' + p.composerRing + '!important;' +
      '--home-glow:none!important;' +
      '--editor-selection-background:' + p.selection + '!important;--selection-fg:' + p.selectionFg + '!important;' +
      '--editor-code-block-background:' + p.codeBg + '!important;--code-foreground:' + p.inlineCodeFg + '!important;' +
      '--syntax-default-fg:' + p.syn.fg + '!important;--syntax-comment:' + p.syn.comment + '!important;--syntax-punctuation:' + p.syn.punct + '!important;--syntax-property:' + p.syn.prop + '!important;' +
      '--syntax-deleted:' + p.syn.del + '!important;--syntax-inserted:' + p.syn.ins + '!important;--syntax-tag:' + p.syn.tag + '!important;--syntax-constant:' + p.syn.cnst + '!important;' +
      '--syntax-number:' + p.syn.num + '!important;--syntax-string:' + p.syn.str + '!important;--syntax-attr-name:' + p.syn.attr + '!important;--syntax-builtin:' + p.syn.builtin + '!important;' +
      '--syntax-operator:' + p.syn.op + '!important;--syntax-variable:' + p.syn.v + '!important;--syntax-attr-value:' + p.syn.attrVal + '!important;--syntax-keyword:' + p.syn.kw + '!important;' +
      '--syntax-function:' + p.syn.fn + '!important;--syntax-class-name:' + p.syn.cls + '!important;--syntax-regex:' + p.syn.regex + '!important;' +
      '--code-default-fg:' + p.syn.fg + '!important;--code-comment:' + p.syn.comment + '!important;--code-punctuation:' + p.syn.punct + '!important;--code-property:' + p.syn.prop + '!important;' +
      '--code-deleted:' + p.syn.del + '!important;--code-inserted:' + p.syn.ins + '!important;--code-tag:' + p.syn.tag + '!important;--code-constant:' + p.syn.cnst + '!important;' +
      '--code-number:' + p.syn.num + '!important;--code-string:' + p.syn.str + '!important;--code-attr-name:' + p.syn.attr + '!important;--code-builtin:' + p.syn.builtin + '!important;' +
      '--code-operator:' + p.syn.op + '!important;--code-variable:' + p.syn.v + '!important;--code-attr-value:' + p.syn.attrVal + '!important;--code-keyword:' + p.syn.kw + '!important;' +
      '--code-function:' + p.syn.fn + '!important;--code-class-name:' + p.syn.cls + '!important;--code-regex:' + p.syn.regex + '!important;' +
      'color-scheme:' + p.scheme + '!important}';
  }

  var PALETTES = {
    dark: {
      scheme: 'dark', shell: '#0D0F12', bg: '#121417', card: '#1B1F24', glass: '#1B1F24', glassHi: 'rgba(255,255,255,.06)',
      text: '#F2F4F7', text2: '#B3BCC7', muted: '#808B98', placeholder: '#6E7885',
      accentSolid: '#E8E6DF', accentHover1: '#F7F7F4', primaryFg: '#121417', primaryBorder: '#D5D2C8',
      link: '#E8E6DF', focus: '#E8E6DF', focusRing: 'rgba(232,230,223,.45)',
      border: 'rgba(255,255,255,.08)', borderCard: 'rgba(255,255,255,.12)', cardEdge: 'rgba(255,255,255,.09)',
      shadow: 'rgba(0,0,0,.44)', shadowSoft: 'rgba(0,0,0,.36)',
      outlineBorder: '#E8E6DF', outlineHoverBg: '#252B33', outlineHoverBorder: '#F7F7F4',
      sidebar1: '#0D0F12', sidebarFg: '#F2F4F7', sidebarHover: 'rgba(255,255,255,.055)', sidebarHoverSolid: '#171A1F',
      sidebarActive: '#1B1F24', sidebarActiveFg: '#F2F4F7', sidebarActiveBorder: '#E8E6DF',
      composerFrame: '#16191E', composerBorder: 'rgba(232,230,223,.58)', composerFocus: '#F7F7F4', composerRing: 'rgba(232,230,223,.14)',
      userBubbleBg: '#1B1F24', userBubbleFg: '#F2F4F7', userBubbleBorder: '#E8E6DF',
      userCodeBg: 'rgba(255,255,255,.08)', userCodeBorder: 'rgba(232,230,223,.32)',
      secondaryBg: '#22272D', secondaryFg: '#EDF1F5', mutedBg: 'rgba(255,255,255,.05)',
      hoverBg: '#272D35', activeBg: '#2E353E', activeBorder: '#E8E6DF', keyTint: 'rgba(232,230,223,.16)',
      kbdBg: '#1B1F24', kbdFg: '#E8E6DF', kbdBorder: '#E8E6DF', switchOffThumb: '#B3BCC7',
      codeBg: '#0D0F12', codeHeadBg: '#161A1F', codeBorder: 'rgba(255,255,255,.10)', codeFg: '#E6ECF2', inlineCodeBg: '#232830', inlineCodeFg: '#EDF1F5',
      dangerBg: '#28181A', dangerFg: '#FCA5A5',
      selection: 'rgba(232,230,223,.26)', selectionFg: '#F2F4F7', thumb: '#E8E6DF', thumbBorder: '#121417', track: 'rgba(255,255,255,.04)',
      ok: '#4ADE80', warn: '#FBBF24', err: '#F87171',
      syn: { fg: '#E6ECF2', comment: '#7C8794', punct: '#9AA5B1', prop: '#E6ECF2', del: '#F87171', ins: '#86EFAC', tag: '#FDBA74', cnst: '#FDBA74', num: '#FDBA74', str: '#86EFAC', attr: '#FCD34D', builtin: '#93C5FD', op: '#E8B4FF', v: '#E6ECF2', attrVal: '#86EFAC', kw: '#E8B4FF', fn: '#93C5FD', cls: '#FCD34D', regex: '#FDA4AF' }
    },
    light: {
      scheme: 'light', shell: '#EFECE5', bg: '#F7F7F4', card: '#FFFFFF', glass: '#FFFFFF', glassHi: 'rgba(255,255,255,.98)',
      text: '#171715', text2: '#4A4842', muted: '#6E6A61', placeholder: '#8A867D',
      accentSolid: '#22272E', accentHover1: '#2E3540', primaryFg: '#FFFFFF', primaryBorder: '#121417',
      link: '#171715', focus: '#2A3038', focusRing: 'rgba(42,48,56,.40)',
      border: 'rgba(23,23,21,.10)', borderCard: 'rgba(17,17,16,.16)', cardEdge: 'rgba(23,23,21,.12)',
      shadow: 'rgba(23,23,21,.10)', shadowSoft: 'rgba(23,23,21,.14)',
      outlineBorder: '#2A3038', outlineHoverBg: '#F1F0EA', outlineHoverBorder: '#121417',
      sidebar1: '#EFECE5', sidebarFg: '#171715', sidebarHover: 'rgba(23,23,21,.055)', sidebarHoverSolid: '#E5E2D9',
      sidebarActive: '#FFFFFF', sidebarActiveFg: '#171715', sidebarActiveBorder: '#2A3038',
      composerFrame: '#EAE8E1', composerBorder: 'rgba(42,48,56,.60)', composerFocus: '#121417', composerRing: 'rgba(42,48,56,.12)',
      userBubbleBg: '#FFFFFF', userBubbleFg: '#171715', userBubbleBorder: '#2A3038',
      userCodeBg: 'rgba(23,23,21,.07)', userCodeBorder: 'rgba(42,48,56,.28)',
      secondaryBg: '#E9E7DF', secondaryFg: '#171715', mutedBg: '#EFEEE8',
      hoverBg: '#E6E4DC', activeBg: '#DFDDD4', activeBorder: '#2A3038', keyTint: 'rgba(42,48,56,.10)',
      kbdBg: '#FFFFFF', kbdFg: '#171715', kbdBorder: '#2A3038', switchOffThumb: '#FFFFFF',
      codeBg: '#F1F0EA', codeHeadBg: '#E8E6DF', codeBorder: 'rgba(23,23,21,.13)', codeFg: '#1A1A18', inlineCodeBg: '#ECEBE5', inlineCodeFg: '#171715',
      dangerBg: '#FDF1F0', dangerFg: '#A82A20',
      selection: 'rgba(42,48,56,.18)', selectionFg: '#111110', thumb: '#A5A197', thumbBorder: '#F7F7F4', track: 'rgba(23,23,21,.05)',
      ok: '#1E8E52', warn: '#B07219', err: '#B83227',
      syn: { fg: '#1A1A18', comment: '#6E6A61', punct: '#5C5A54', prop: '#0F5C78', del: '#B83227', ins: '#1B7F4B', tag: '#166534', cnst: '#9A4614', num: '#9A4614', str: '#166B43', attr: '#7A4B00', builtin: '#0F5C78', op: '#6B21A8', v: '#1A1A18', attrVal: '#166B43', kw: '#6B21A8', fn: '#1D4ED8', cls: '#9A4614', regex: '#B83227' }
    },
    neon: {
      scheme: 'dark', shell: '#080C18', bg: '#0B1020', card: '#141E36', glass: '#141E36', glassHi: 'rgba(134,166,232,.08)',
      text: '#F2F6FF', text2: '#AEC3EB', muted: '#8299C4', placeholder: '#6B82B0',
      accentSolid: '#93B7FF', accentHover1: '#A2BFF8', primaryFg: '#090E1C', primaryBorder: '#86A6E8',
      link: '#93B7FF', focus: '#86A6E8', focusRing: 'rgba(134,166,232,.48)',
      border: 'rgba(147,183,255,.14)', borderCard: 'rgba(147,183,255,.22)', cardEdge: 'rgba(147,183,255,.16)',
      shadow: 'rgba(4,8,20,.46)', shadowSoft: 'rgba(4,8,20,.36)',
      outlineBorder: '#86A6E8', outlineHoverBg: '#1C2A4A', outlineHoverBorder: '#A2BFF8',
      sidebar1: '#080C18', sidebarFg: '#F2F6FF', sidebarHover: 'rgba(147,183,255,.08)', sidebarHoverSolid: '#131B32',
      sidebarActive: '#141E36', sidebarActiveFg: '#F2F6FF', sidebarActiveBorder: '#86A6E8',
      composerFrame: '#10182C', composerBorder: 'rgba(134,166,232,.62)', composerFocus: '#A2BFF8', composerRing: 'rgba(134,166,232,.16)',
      userBubbleBg: '#141E36', userBubbleFg: '#F2F6FF', userBubbleBorder: '#86A6E8',
      userCodeBg: 'rgba(134,166,232,.14)', userCodeBorder: 'rgba(134,166,232,.34)',
      secondaryBg: '#17223E', secondaryFg: '#ECF2FF', mutedBg: 'rgba(147,183,255,.065)',
      hoverBg: '#1C2A4A', activeBg: '#213158', activeBorder: '#86A6E8', keyTint: 'rgba(134,166,232,.18)',
      kbdBg: '#141E36', kbdFg: '#A2BFF8', kbdBorder: '#86A6E8', switchOffThumb: '#AEC3EB',
      codeBg: '#090E1D', codeHeadBg: '#111A33', codeBorder: 'rgba(147,183,255,.18)', codeFg: '#E6EEFF', inlineCodeBg: '#192544', inlineCodeFg: '#DCE8FF',
      dangerBg: '#2A162E', dangerFg: '#FFDCEB',
      selection: 'rgba(134,166,232,.28)', selectionFg: '#F2F6FF', thumb: '#86A6E8', thumbBorder: '#0B1020', track: 'rgba(147,183,255,.06)',
      ok: '#4ADE80', warn: '#FBBF24', err: '#FB7185',
      syn: { fg: '#E6EEFF', comment: '#7A90BA', punct: '#9BB0D8', prop: '#F2F6FF', del: '#FB7185', ins: '#86EFAC', tag: '#F2A6C8', cnst: '#FCD34D', num: '#FCD34D', str: '#99FFE4', attr: '#93B7FF', builtin: '#93B7FF', op: '#D6B4FF', v: '#F2F6FF', attrVal: '#99FFE4', kw: '#D6B4FF', fn: '#93B7FF', cls: '#F2A6C8', regex: '#F2A6C8' }
    },
    mint: {
      scheme: 'dark', shell: '#111317', bg: '#16191E', card: '#1E2228', glass: '#1E2228', glassHi: 'rgba(255,255,255,.06)',
      text: '#F2F4F7', text2: '#B3BCC7', muted: '#808B98', placeholder: '#6E7885',
      accentSolid: '#CDE8D7', accentHover1: '#DCF2E4', primaryFg: '#16191E', primaryBorder: '#B9DAC5',
      link: '#CDE8D7', focus: '#CDE8D7', focusRing: 'rgba(205,232,215,.46)',
      border: 'rgba(255,255,255,.08)', borderCard: 'rgba(255,255,255,.12)', cardEdge: 'rgba(255,255,255,.09)',
      shadow: 'rgba(0,0,0,.44)', shadowSoft: 'rgba(0,0,0,.36)',
      outlineBorder: '#CDE8D7', outlineHoverBg: '#252B33', outlineHoverBorder: '#E2F4E9',
      sidebar1: '#111317', sidebarFg: '#F2F4F7', sidebarHover: 'rgba(255,255,255,.055)', sidebarHoverSolid: '#1A1E24',
      sidebarActive: '#1E2228', sidebarActiveFg: '#F2F4F7', sidebarActiveBorder: '#CDE8D7',
      composerFrame: '#1A1E24', composerBorder: 'rgba(205,232,215,.65)', composerFocus: '#E2F4E9', composerRing: 'rgba(205,232,215,.14)',
      userBubbleBg: '#1E2228', userBubbleFg: '#F2F4F7', userBubbleBorder: '#CDE8D7',
      userCodeBg: 'rgba(255,255,255,.08)', userCodeBorder: 'rgba(205,232,215,.35)',
      secondaryBg: '#242931', secondaryFg: '#EDF1F5', mutedBg: '#1D2127',
      hoverBg: '#252A32', activeBg: '#2B313A', activeBorder: '#CDE8D7', keyTint: 'rgba(205,232,215,.18)',
      kbdBg: '#1E2228', kbdFg: '#CDE8D7', kbdBorder: '#CDE8D7', switchOffThumb: '#B3BCC7',
      codeBg: '#111317', codeHeadBg: '#181C21', codeBorder: 'rgba(255,255,255,.10)', codeFg: '#E6ECF2', inlineCodeBg: '#242931', inlineCodeFg: '#EDF1F5',
      dangerBg: '#3D272D', dangerFg: '#FBC5CA',
      selection: 'rgba(205,232,215,.28)', selectionFg: '#F2F4F7', thumb: '#CDE8D7', thumbBorder: '#16191E', track: 'rgba(255,255,255,.04)',
      ok: '#4ADE80', warn: '#FBBF24', err: '#F87171',
      syn: { fg: '#E8F0EB', comment: '#7D9587', punct: '#9EB2A6', prop: '#E8F0EB', del: '#F87171', ins: '#86EFAC', tag: '#FDBA74', cnst: '#FDBA74', num: '#FDBA74', str: '#A7DFBC', attr: '#FCD34D', builtin: '#93C5FD', op: '#D8B4FE', v: '#E8F0EB', attrVal: '#A7DFBC', kw: '#D8B4FE', fn: '#93C5FD', cls: '#FCD34D', regex: '#FDA4AF' }
    }
  };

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
      "html,body,button,input,textarea,select,[data-lexical-editor],#aero-pill,#aero-toast{font-family:'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif!important}",
      "code,pre,kbd,samp,code *,pre *,.monaco-editor,.monaco-editor *,.xterm,.xterm *,.cm-editor,.cm-editor *,[class*='font-mono'],[class*='monospace'],[data-code-block],[data-code-block] *{font-family:var(--font-mono,'JetBrains Mono','Cascadia Code',ui-monospace,SFMono-Regular,Menlo,monospace)!important}",
      skinVarsBlock(':root,html,body,.dark,.dark-theme,.theme-dark,.theme-standalone,html[data-ag-skin="dark"],html[data-ag-skin="dark"] body', PALETTES.dark),
      skinVarsBlock('html[data-ag-skin="light"],html[data-ag-skin="light"] body,html[data-ag-skin="light"] .theme-light,html[data-ag-skin="light"] .dark,html[data-ag-skin="light"] .theme-dark', PALETTES.light),
      skinVarsBlock('html[data-ag-skin="neon"],html[data-ag-skin="neon"] body,html[data-ag-skin="neon"] .dark,html[data-ag-skin="neon"] .theme-dark', PALETTES.neon),
      skinVarsBlock('html[data-ag-skin="mint"],html[data-ag-skin="mint"] body,html[data-ag-skin="mint"] .dark,html[data-ag-skin="mint"] .theme-dark', PALETTES.mint),
      // 1. No home glow / mint haze in any of the 4 themes
      "body[data-agy-home-glow] .agy-sheet:has(.agy-home){background-image:none!important}",
      "html,body{background:var(--background)!important;color:var(--foreground)!important}",
      ".bg-sidebar,.agy-sidebar{background:var(--sidebar)!important;color:var(--sidebar-foreground)!important;border-color:var(--sidebar-border)!important;box-shadow:none!important}",
      ".bg-sidebar .text-foreground,.bg-sidebar .text-sidebar-foreground,.agy-sidebar .text-foreground{color:var(--sidebar-foreground)!important}",
      // 2a. Active sidebar row: flat P.card + crisp 1px outlineBorder (no ::before left stripe)
      'body .agy-sidebar-row{background:transparent!important;border-color:transparent!important;color:var(--sidebar-foreground)!important;box-shadow:none!important}',
      'body .agy-sidebar-row:hover{background:var(--sidebar-muted)!important;--row-bg:var(--sidebar-hover-solid)!important}',
      'body .agy-sidebar-row[data-selected="true"],body .agy-sidebar-row[data-active="true"],body .agy-sidebar-row[aria-current="page"]{background:var(--sidebar-accent)!important;box-shadow:inset 0 0 0 1px var(--sidebar-active-border)!important;color:var(--sidebar-accent-foreground)!important;font-weight:600!important;--row-bg:var(--sidebar-accent)!important}',
      'body .agy-sidebar-row[data-selected="true"] :is(a,span,div,.text-foreground,.text-sidebar-foreground),body .agy-sidebar-row[data-active="true"] :is(a,span,div,.text-foreground,.text-sidebar-foreground),body .agy-sidebar-row[aria-current="page"] :is(a,span,div,.text-foreground,.text-sidebar-foreground){color:var(--sidebar-accent-foreground)!important}',
      'body .agy-sidebar-row[data-selected="true"] :is(.text-muted-foreground,.text-secondary,.text-secondary-foreground),body .agy-sidebar-row[data-active="true"] :is(.text-muted-foreground,.text-secondary,.text-secondary-foreground),body .agy-sidebar-row[aria-current="page"] :is(.text-muted-foreground,.text-secondary,.text-secondary-foreground){color:var(--text-2)!important}',
      // Surface tokens BEFORE user bubble and composer rules
      ".bg-card,.bg-popover{background-color:var(--card)!important;color:var(--foreground)!important;border-color:var(--card-border)!important}",
      ".bg-secondary{background-color:var(--secondary)!important;color:var(--secondary-foreground)!important;border-color:var(--card-border)!important}",
      ".bg-muted{background-color:var(--muted)!important;color:var(--text-2)!important}",
      ".text-primary-foreground{color:var(--primary-foreground)!important}",
      ".text-card-foreground,.text-popover-foreground{color:var(--foreground)!important}",
      ".text-muted-foreground{color:var(--muted-foreground)!important}",
      // 2b. User prompt bubble: flat P.card + 1px outlineBorder + P.text
      "body .agy-user-bubble-frame{background:transparent!important;padding:0!important;border:none!important;border-radius:16px!important;box-shadow:none!important}",
      "body .agy-user-bubble,body .agy-user-bubble.bg-card{background:var(--user-bubble-bg)!important;color:var(--user-bubble-fg)!important;border:1px solid var(--user-bubble-border)!important;border-radius:16px!important;box-shadow:0 4px 14px -4px var(--shadow)!important}",
      "body .agy-user-bubble .text-foreground,body .agy-user-bubble .text-secondary,body .agy-user-bubble .text-secondary-foreground,body .agy-user-bubble .text-muted-foreground,body .agy-user-bubble p,body .agy-user-bubble span,body .agy-user-bubble div,body .agy-user-bubble a{color:var(--user-bubble-fg)!important}",
      "body .agy-user-bubble code{background:var(--user-code-bg)!important;border:1px solid var(--user-code-border)!important;color:var(--user-bubble-fg)!important}",
      // 2c. Rectangular primary buttons: flat card + 1px outlineBorder (excluding .rounded-full & [role="switch"])
      'button.bg-primary:not(.rounded-full):not([role="switch"]),a.bg-primary:not(.rounded-full),.agy-button-primary:not(.rounded-full):not([role="switch"]){background:var(--card)!important;color:var(--foreground)!important;border:1px solid var(--outline-border)!important;border-radius:12px!important}',
      'button.bg-primary:not(.rounded-full):not([role="switch"]) :is(span,svg,.text-primary-foreground),a.bg-primary:not(.rounded-full) :is(span,svg,.text-primary-foreground),.agy-button-primary:not(.rounded-full):not([role="switch"]) :is(span,svg,.text-primary-foreground){color:var(--foreground)!important}',
      'button.bg-primary:not(.rounded-full):not([role="switch"]):hover,a.bg-primary:not(.rounded-full):hover,.agy-button-primary:not(.rounded-full):not([role="switch"]):hover{background:var(--outline-hover-bg)!important;border-color:var(--outline-hover-border)!important}',
      // 2d. Round accent CTA buttons (.rounded-full): compact solid accent fill
      'button.bg-primary.rounded-full,a.bg-primary.rounded-full,.agy-button-primary.rounded-full{background:var(--primary)!important;color:var(--primary-foreground)!important;border:1px solid var(--primary-border)!important}',
      'button.bg-primary.rounded-full :is(span,svg,.text-primary-foreground),a.bg-primary.rounded-full :is(span,svg,.text-primary-foreground),.agy-button-primary.rounded-full :is(span,svg,.text-primary-foreground){color:var(--primary-foreground)!important}',
      'button.bg-primary.rounded-full:hover,a.bg-primary.rounded-full:hover,.agy-button-primary.rounded-full:hover{background:var(--primary-hover)!important;border-color:var(--outline-hover-border)!important}',
      'body .bg-sidebar .bg-primary.rounded-full,body .bg-sidebar .bg-primary.rounded-full *,body .bg-sidebar .bg-sidebar-primary.rounded-full,body .bg-sidebar .bg-sidebar-primary.rounded-full *{color:var(--primary-foreground)!important}',
      // 3. Settings toggle switches [role="switch"]: high-contrast track & thumb in all 4 themes
      'body button[role="switch"][aria-checked="true"],body [role="switch"][aria-checked="true"],body [role="switch"][data-state="checked"]{background:var(--primary)!important;border:1px solid var(--primary-border)!important}',
      'body [role="switch"][aria-checked="true"]>span,body [role="switch"][data-state="checked"]>span,body [role="switch"][data-state="checked"] [data-state="checked"]{background:var(--primary-foreground)!important}',
      'body button[role="switch"][aria-checked="false"],body [role="switch"][aria-checked="false"],body [role="switch"][data-state="unchecked"]{background:var(--active-bg)!important;border:1px solid var(--card-border)!important}',
      'body [role="switch"][aria-checked="false"]>span,body [role="switch"][data-state="unchecked"]>span,body [role="switch"][data-state="unchecked"] [data-state="unchecked"]{background:var(--switch-off-thumb)!important}',
      // Composer & floating surfaces
      "body .surface-composer{background:var(--composer-frame)!important;border:1px solid var(--composer-border)!important;box-shadow:0 8px 24px -6px var(--shadow)!important}",
      "body .surface-composer:focus-within{border-color:var(--composer-focus)!important;box-shadow:0 10px 28px -6px var(--shadow),0 0 0 2px var(--composer-ring)!important}",
      "body .surface-composer>.surface-composer-card,body .surface-composer:focus-within>.surface-composer-card{background:var(--card)!important;color:var(--foreground)!important;border:none!important;box-shadow:none!important}",
      ".surface-glass{background:var(--glass)!important;border-color:var(--card-border)!important}",
      // Code blocks & syntax highlighting
      "pre:has(>.md-code-surface){background:transparent!important;border:none!important;border-radius:0!important;padding:0!important;box-shadow:none!important}",
      ".md-code-surface,pre:not(:has(>.md-code-surface)),[data-code-block],code[class*='language-'],.cm-editor,.monaco-editor{background-color:var(--code-bg)!important;color:var(--code-fg)!important;border-color:var(--code-border)!important}",
      ".md-code-surface>:first-child{background:var(--code-head-bg)!important;border-bottom:1px solid var(--code-border)!important;color:var(--text-2)!important}",
      ":not(pre)>code{background:var(--inline-code-bg)!important;color:var(--inline-code-fg)!important;border:1px solid var(--border)!important;border-radius:6px!important;padding:1px 5px!important}",
      // 4. Shortcut keycaps kbd & table headers th
      "kbd,.agy-shortcut-keycap,body .bg-sidebar kbd,body .bg-sidebar .agy-shortcut-keycap,body .agy-sidebar-row .agy-row-shortcut-badge kbd,body .agy-sidebar-row .agy-shortcut-keycap{background:var(--kbd-bg)!important;color:var(--kbd-fg)!important;border:1px solid var(--kbd-border)!important;border-radius:6px!important}",
      ".agy-shortcut-keycap,body .bg-sidebar .agy-shortcut-keycap,body .agy-sidebar-row .agy-row-shortcut-badge .agy-shortcut-keycap{border-radius:9999px!important}",
      "kbd *,.agy-shortcut-keycap *,[data-shortcut],[data-shortcut] *,body .bg-sidebar .agy-row-shortcut-badge kbd,body .bg-sidebar .agy-row-shortcut-badge kbd *{color:var(--kbd-fg)!important}",
      "table{border-color:var(--border)!important}th{background:var(--secondary)!important;color:var(--secondary-foreground)!important;border-color:var(--border)!important}td{border-color:var(--border)!important}",
      "blockquote{border-left:3px solid var(--active-border)!important;background:var(--muted)!important;color:var(--text-2)!important;border-radius:0 10px 10px 0!important}",
      "hr{border-color:var(--border)!important}",
      ".token.comment,.token.prolog,.token.doctype,.token.cdata{color:var(--syntax-comment)!important}",
      ".token.punctuation{color:var(--syntax-punctuation)!important}",
      ".token.property,.token.variable{color:var(--syntax-property)!important}",
      ".token.deleted{color:var(--syntax-deleted)!important}",
      ".token.inserted,.token.string,.token.attr-value{color:var(--syntax-string)!important}",
      ".token.tag,.token.constant,.token.number{color:var(--syntax-number)!important}",
      ".token.attr-name,.token.class-name{color:var(--syntax-class-name)!important}",
      ".token.builtin,.token.function{color:var(--syntax-function)!important}",
      ".token.operator,.token.keyword{color:var(--syntax-keyword)!important}",
      ".token.regex{color:var(--syntax-regex)!important}",
      "::-webkit-scrollbar-thumb{background:var(--thumb)!important;border:2px solid var(--thumb-border);background-clip:padding-box;border-radius:999px}",
      // 2e. Status pill (#aero-pill / #agarmor-badge): flat card + 1px outlineBorder + outlineBorder dot (no glow)
      "#aero-pill{position:fixed;right:78px;top:max(10px,env(safe-area-inset-top));z-index:2147482990;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;",
      "background:var(--card);color:var(--foreground);border:1px solid var(--outline-border);font-size:11px;font-weight:700;letter-spacing:.35px;cursor:pointer;user-select:none;",
      "box-shadow:0 3px 12px var(--shadow-soft);touch-action:manipulation;transition:background-color .14s ease,border-color .14s ease}",
      "#aero-pill:hover{background:var(--outline-hover-bg);border-color:var(--outline-hover-border)}",
      "#aero-pill .aero-dot{width:6px;height:6px;border-radius:50%;background:var(--outline-border);box-shadow:0 0 0 2px var(--onyx-key)}",
      "#aero-toast{position:fixed;right:12px;top:calc(max(10px,env(safe-area-inset-top)) + 34px);z-index:2147482995;max-width:330px;padding:8px 11px;border-radius:12px;",
      "background:var(--card);border:1px solid var(--outline-border);color:var(--foreground);font-size:10.5px;line-height:1.4;word-break:break-word;box-shadow:0 10px 26px var(--shadow);display:none}",
      "#aero-toast.show{display:block}"
    ].join('');
    document.head.appendChild(st);
  }

  function mountUi() {
    if (!document.body) return;
    injectAeroStyles();
    applySkin(readSkin(), false, false);

    if (!document.getElementById('aero-pill')) {
      var pill = document.createElement('button');
      pill.id = 'aero-pill';
      pill.type = 'button';
      pill.innerHTML = '<span class="aero-dot"></span><span>AgArmor</span>';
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
              rpcHtml = '<br/><span style="color:var(--muted-foreground);font-size:9.5px">' +
                s.recentRpc.map(function (x) {
                  return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
                }).join('<br/>') + '</span>';
            }
            toast.innerHTML =
              '<b>AgArmor Android</b><br/>' +
              'Core: v' + (s.coreVersion || '2.42.0') + ' · Port :' + (s.port || 50100) + ' · Frame: ' + (s.frame || 'auto') + '<br/>' +
              'Steps: Native · Apex: ' + (s.plugins || 0) + ' plugins<br/>' +
              'Shaped: ' + (s.shaped || 0) + ' · Reframed: ' + (s.reframed || 0) + '<br/>' +
              'Retries: ' + (s.probeRetries || 0) + ' · Secrets: ' + (s.secretsMoved || 0) + ' · Hooks: ' + (s.hooksHandled || 0) +
              (s.upstreamIp ? ('<br/>Upstream IP: ' + s.upstreamIp) : '') + rpcHtml;
            toast.classList.add('show');
            clearTimeout(hideTimer);
            hideTimer = setTimeout(function () { toast.classList.remove('show'); }, 8000);
          })
          .catch(function () {
            toast.textContent = 'AgArmor · Active';
            toast.classList.add('show');
            clearTimeout(hideTimer);
            hideTimer = setTimeout(function () { toast.classList.remove('show'); }, 3000);
          });
      });
      document.body.appendChild(pill);
      document.body.appendChild(toast);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
        var t = document.getElementById('aero-toast');
        if (t && t.classList) t.classList.remove('show');
      }
    }, { passive: true });
  }

  try {
    injectAeroStyles();
    applySkin(readSkin(), false, false);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountUi, { once: true, passive: true });
    else mountUi();
  } catch (_) {}
}


})();
