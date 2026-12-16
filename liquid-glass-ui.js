/**
 * Antigravity Liquid Glass Pro v2.4 — Ultra-Lightweight Theme, Native Topbar "Themes" Button,
 * Pure Liquid Glass Dynamic Island & Live Prompt Typing Interaction
 * Perbaikan & Fitur v2.4:
 * - Fix tombol "+ New Conversation" gelap di Light Mode & fix blok gradien hitam di belakang badge Ctrl+1..8
 * - Fix titleBarOverlay memakai hex 6-digit (bukan #00000000 yang jadi hitam di Windows Electron)
 * - Tombol "Themes" menyatu native ke flex bar kanan atas (tanpa Liquid Glass, tidak melayang/kegeser sendiri,
 *   otomatis ikut bergeser rapi bersama tombol Restart to Update)
 * - Dynamic Island murni animasi & status interaktif (tanpa popup klik), hanya 1 filter SVG saat startup!
 * - Fitur baru: Interaksi Mengetik di kolom chat/prompt (Dynamic Island morph + Typing dots + glow composer +
 *   percikan partikel halus dari composer saat mengetik — ultra-ringan <0.05ms per ketikan!)
 */
'use strict';

(() => {
  if (globalThis.__AGY_LG_PRO_LOADED__) return;
  globalThis.__AGY_LG_PRO_LOADED__ = true;

  const ENGINE = globalThis.__AGY_LG_ENGINE__;
  const THEMES = Array.isArray(globalThis.__AGY_LG_THEMES__) ? globalThis.__AGY_LG_THEMES__ : [];
  const WALLPAPERS = Array.isArray(globalThis.__AGY_LG_WALLPAPERS__) ? globalThis.__AGY_LG_WALLPAPERS__ : [];
  if (!ENGINE || !THEMES.length) return;

  const { createGlass, createSpring, reducedMotion } = ENGINE;
  const STORAGE_KEY = 'agy_liquid_glass_pro_v24';

  const DEFAULT_STATE = {
    enabled: true,
    themeId: 'ios-liquid-dark',
    wallpaperId: 'ascii-rain-city',
    vibrancy: 75,
    followSystem: false,
    lastDarkId: 'ios-liquid-dark',
    lastLightId: 'ios-liquid-light',
    animEnabled: true,
    agentReactive: true,
    typingReactive: true,
    dynamicIsland: true,
    refraction: 20,
    opacity: 0.78,
    density: 55,
  };

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('agy_liquid_glass_pro_v23');
      if (!raw) return { ...DEFAULT_STATE };
      const p = JSON.parse(raw);
      return {
        enabled: p.enabled !== false,
        themeId: THEMES.some((t) => t.id === p.themeId) ? p.themeId : DEFAULT_STATE.themeId,
        wallpaperId: WALLPAPERS.some((w) => w.id === p.wallpaperId) ? p.wallpaperId : DEFAULT_STATE.wallpaperId,
        vibrancy: clamp(Number(p.vibrancy) ?? DEFAULT_STATE.vibrancy, 0, 100),
        followSystem: Boolean(p.followSystem),
        lastDarkId: THEMES.some((t) => t.id === p.lastDarkId && t.mode === 'dark') ? p.lastDarkId : 'ios-liquid-dark',
        lastLightId: THEMES.some((t) => t.id === p.lastLightId && t.mode === 'light') ? p.lastLightId : 'ios-liquid-light',
        animEnabled: p.animEnabled !== false,
        agentReactive: p.agentReactive !== false,
        typingReactive: p.typingReactive !== false,
        dynamicIsland: p.dynamicIsland !== false,
        refraction: clamp(Number(p.refraction) || DEFAULT_STATE.refraction, 4, 32),
        opacity: clamp(Number(p.opacity) || DEFAULT_STATE.opacity, 0.35, 0.96),
        density: clamp(Number(p.density) ?? DEFAULT_STATE.density, 0, 100),
      };
    } catch {
      return { ...DEFAULT_STATE };
    }
  }

  let state = loadState();
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Color Utilities                                                                                 */
  /* ---------------------------------------------------------------------------------------------- */

  function hexToRgb(hex) {
    const clean = String(hex || '#38bdf8').replace('#', '').trim();
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16) || 0x38bdf8;
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function rgbToHex(r, g, b) {
    const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function mixHex(hexA, hexB, t) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    return rgbToHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  }

  function rgba(hex, alpha) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${Number(alpha).toFixed(3)})`;
  }

  function getActiveTheme() {
    let base;
    if (state.followSystem && typeof window.matchMedia === 'function') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const targetId = prefersDark ? state.lastDarkId : state.lastLightId;
      base = THEMES.find((t) => t.id === targetId) || THEMES[0];
    } else {
      base = THEMES.find((t) => t.id === state.themeId) || THEMES[0];
    }

    const vib = state.vibrancy / 100;
    return {
      ...base,
      bg: mixHex(base.bg, base.glowA, vib * 0.10),
      bgMid: mixHex(base.bgMid, base.glowA, vib * 0.14),
      sidebar: mixHex(base.sidebar, base.glowA, vib * 0.08),
    };
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Agent Activity & Live Prompt Typing Interaction                                                 */
  /* ---------------------------------------------------------------------------------------------- */

  let ipcActiveCount = 0;
  let domBusy = false;
  let simBusyUntil = 0;
  let lastDomScan = 0;
  let agentEnergy = 0;
  let prevBusy = false;
  let busyStartedAt = 0;
  let doneToastUntil = 0;
  let shockwave = 0;

  // Typing interaction state
  let typingUntil = 0;
  let typingIdleTimer = 0;
  let typingPulse = 0;
  let lastSparkTime = 0;
  const typingSparks = [];
  const SPARK_CHARS = ['·', '✦', '+', '*', '°'];

  function isPromptInput(el) {
    if (!el || (overlayRoot && overlayRoot.contains(el))) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT' && (!el.type || el.type === 'text' || el.type === 'search')) {
      return Boolean(el.closest('.surface-composer, .surface-composer-card, form, [class*="composer"], [class*="Composer"]'));
    }
    if (el.isContentEditable) return true;
    return false;
  }

  function spawnTypingSparks(el) {
    if (!state.enabled || !state.typingReactive || reducedMotion.matches) return;
    const now = performance.now();
    if (now - lastSparkTime < 55) return; // Cap spark rate so fast typing stays effortless
    lastSparkTime = now;

    const composer = el.closest('.surface-composer, .surface-composer-card, form.composer-card, form') || el;
    const r = composer.getBoundingClientRect();
    if (!r || r.width < 40) return;

    const count = 2;
    for (let i = 0; i < count; i++) {
      const sx = r.left + 24 + Math.random() * Math.max(20, r.width - 48);
      const sy = r.top + 4;
      typingSparks.push({
        x: sx,
        y: sy,
        vx: (Math.random() - 0.5) * 28,
        vy: -(24 + Math.random() * 34),
        life: 1,
        ch: SPARK_CHARS[Math.floor(Math.random() * SPARK_CHARS.length)],
        tone: Math.floor(Math.random() * 3),
      });
    }
    if (typingSparks.length > 26) typingSparks.splice(0, typingSparks.length - 26);
  }

  function onPromptTyping(e) {
    if (!state.enabled || !state.typingReactive) return;
    if (!isPromptInput(e.target)) return;

    const now = performance.now();
    // Ignore bare modifier keys
    if (e.type === 'keydown' && (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Shift' || e.key === 'Escape' || e.key === 'Tab')) {
      return;
    }

    // Pressing Enter without Shift ends typing state cleanly
    if (e.type === 'keydown' && e.key === 'Enter' && !e.shiftKey) {
      typingUntil = 0;
      document.documentElement.setAttribute('data-agy-typing', '0');
      updateIslandState(now);
      return;
    }

    typingUntil = now + 1450;
    typingPulse = Math.min(1, typingPulse + 0.45);
    document.documentElement.setAttribute('data-agy-typing', '1');
    spawnTypingSparks(e.target);

    if (canvasEl && canvasEl.style.display === 'none') {
      canvasEl.style.display = 'block';
    }
    ensureLoopRunning();
    updateIslandState(now);

    if (typingIdleTimer) clearTimeout(typingIdleTimer);
    typingIdleTimer = setTimeout(() => {
      typingIdleTimer = 0;
      if (performance.now() >= typingUntil - 20) {
        document.documentElement.setAttribute('data-agy-typing', '0');
        updateIslandState(performance.now());
      }
    }, 1500);
  }

  document.addEventListener('input', onPromptTyping, true);
  document.addEventListener('keydown', onPromptTyping, true);

  function isUserTyping(now = performance.now()) {
    return state.typingReactive && now < typingUntil;
  }

  try {
    const ipc = typeof electron_1 !== 'undefined' && electron_1 && electron_1.ipcRenderer;
    if (ipc && typeof ipc.emit === 'function' && !ipc.emit.__lgProWrapped) {
      const origEmit = ipc.emit.bind(ipc);
      const wrappedEmit = function (channel, ...args) {
        if (channel === 'agent:update-active-count' || channel === 'antigravity.agent.progress') {
          const val = Number(args[0]) || 0;
          if (val < ipcActiveCount && val === 0) triggerCompletionBurst();
          ipcActiveCount = val;
          ensureLoopRunning();
          updateIslandState(performance.now());
        }
        return origEmit(channel, ...args);
      };
      wrappedEmit.__lgProWrapped = true;
      ipc.emit = wrappedEmit;
    }
  } catch {}

  function scanAgentDom(now) {
    if (now - lastDomScan < 1400) return;
    lastDomScan = now;
    try {
      const candidates = document.querySelectorAll(
        '.surface-composer button, [aria-label*="Stop" i], [aria-label*="Cancel" i], [data-agy-sim-busy="1"]'
      );
      let active = false;
      for (const el of candidates) {
        if (el.getAttribute('data-agy-sim-busy') === '1') { active = true; break; }
        const label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).trim();
        if (/\b(stop|cancel|generating|thinking)\b/i.test(label)) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) { active = true; break; }
        }
      }
      domBusy = active;
    } catch {
      domBusy = false;
    }
  }

  function isAgentBusy(now = performance.now()) {
    if (!state.agentReactive) return false;
    return ipcActiveCount > 0 || domBusy || now < simBusyUntil;
  }

  function triggerCompletionBurst() {
    shockwave = 1;
    doneToastUntil = performance.now() + 2300;
    ensureLoopRunning();
    updateIslandState(performance.now());
  }

  function triggerAgentDemo(durationMs = 3600) {
    simBusyUntil = performance.now() + durationMs;
    busyStartedAt = performance.now();
    ensureLoopRunning();
    updateIslandState(performance.now());
  }

  globalThis.__AGY_LG_API__ = {
    triggerAgentDemo,
    toggleStudio: () => toggleDrawer(),
    setTheme: (id) => {
      const t = THEMES.find((x) => x.id === id);
      if (!t) return;
      state.followSystem = false;
      state.themeId = t.id;
      if (t.mode === 'dark') state.lastDarkId = t.id;
      else state.lastLightId = t.id;
      saveState();
      applyTheme();
    },
    setWallpaper: (id) => {
      if (!WALLPAPERS.some((w) => w.id === id)) return;
      state.wallpaperId = id;
      saveState();
      applyTheme();
    },
  };

  /* ---------------------------------------------------------------------------------------------- */
  /* Native Topbar "Themes" Button Mounting (In-Flow Flex Sibling — Never Jumps Randomly!)           */
  /* ---------------------------------------------------------------------------------------------- */

  let themesBtn = null;

  function createThemesButton() {
    const btn = document.createElement('button');
    btn.id = 'agy-lg-themes-btn';
    btn.type = 'button';
    btn.title = 'Themes (Ctrl+Alt+G)';
    btn.innerHTML = `<span class="agy-lg-themes-dot" aria-hidden="true"></span><span>Themes</span>`;
    btn.onclick = (e) => {
      e.stopPropagation();
      toggleDrawer();
    };
    return btn;
  }

  function findTopRightToolbarContainer() {
    const W = window.innerWidth || width || 1280;
    // Find actual top-right toolbar buttons (⋮, Overview, Layout, Restart to Update) inside the titlebar
    const candidates = document.querySelectorAll('header button, [class*="titlebar" i] button, [class*="topbar" i] button, body button');
    let bestBtn = null;
    let bestLeft = Infinity;

    for (const el of candidates) {
      if (el.id === 'agy-lg-themes-btn') continue;
      if (overlayRoot && overlayRoot.contains(el)) continue;
      const r = el.getBoundingClientRect();
      // Must be strictly inside the top titlebar strip (y <= 34, height <= 36) and on the right third of the window
      if (r.width < 14 || r.height < 14 || r.height > 36 || r.top < 0 || r.top > 34 || r.bottom > 48) continue;
      if (r.left < W * 0.62) continue;
      if (r.left < bestLeft) {
        bestLeft = r.left;
        bestBtn = el;
      }
    }

    if (!bestBtn || !bestBtn.parentElement) return null;

    // Walk up 1 level if bestBtn is wrapped in a single-child tooltip/trigger span so we insert into the real flex row
    let anchor = bestBtn;
    let parent = bestBtn.parentElement;
    if (parent && parent.children.length === 1 && parent.parentElement) {
      const pStyle = getComputedStyle(parent.parentElement);
      if (pStyle.display.includes('flex')) {
        anchor = parent;
        parent = parent.parentElement;
      }
    }
    return { parent, anchor };
  }

  function mountNativeTopbarThemesButton() {
    if (!document.body) return;
    if (!themesBtn) themesBtn = createThemesButton();

    const target = findTopRightToolbarContainer();
    if (target && target.parent && target.anchor) {
      themesBtn.classList.remove('is-fallback');
      // Only move DOM node if not already directly before the leftmost top-right toolbar item
      if (themesBtn.parentElement !== target.parent || themesBtn.nextElementSibling !== target.anchor) {
        target.parent.insertBefore(themesBtn, target.anchor);
      }
    } else if (!themesBtn.isConnected) {
      // Fallback fixed top-right only if topbar isn't rendered yet
      themesBtn.classList.add('is-fallback');
      if (overlayRoot && overlayRoot.isConnected) overlayRoot.appendChild(themesBtn);
      else document.body.appendChild(themesBtn);
    }
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Antigravity DOM Helpers                                                                         */
  /* ---------------------------------------------------------------------------------------------- */

  let lastClipPath = '';

  function markShellAncestors() {
    if (!document.body) return;
    document.querySelectorAll('.agy-shell, .agy-sheet, [data-main-content-body]').forEach((el) => {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        if (!cur.hasAttribute('role') && cur.getAttribute('data-agy-shell-wrap') !== '1') {
          cur.setAttribute('data-agy-shell-wrap', '1');
        }
        cur = cur.parentElement;
      }
    });
  }

  function syncThemeModeClasses(mode) {
    const addCls = mode === 'dark' ? 'dark' : 'light';
    const remCls = mode === 'dark' ? 'light' : 'dark';
    [document.documentElement, document.body, document.getElementById('root')].filter(Boolean).forEach((el) => {
      if (el.classList.contains(remCls)) el.classList.remove(remCls);
      if (!el.classList.contains(addCls)) el.classList.add(addCls);
    });
  }

  function updateWebviewCutout() {
    if (!backdropEl) return;
    if (!state.enabled) {
      backdropEl.style.display = 'none';
      return;
    }
    backdropEl.style.display = 'block';
    let clip = '';
    const side = document.querySelector('[data-side-panel-body]');
    if (side) {
      const hasDoc = Boolean(side.querySelector('.monaco-editor, .monaco-diff-editor, article, .prose, h1, h2, h3, table'));
      const hasWebview = Boolean(side.querySelector('webview, iframe'));
      if (hasWebview || !hasDoc) {
        const r = side.getBoundingClientRect();
        if (r && r.width > 40 && r.height > 40) {
          const W = window.innerWidth || width || 1280;
          const H = window.innerHeight || height || 800;
          const x1 = Math.max(0, Math.floor(r.left));
          const y1 = Math.max(0, Math.floor(r.top));
          const x2 = Math.min(W, Math.ceil(r.right));
          const y2 = Math.min(H, Math.ceil(r.bottom));
          if (x2 - x1 > 40 && y2 - y1 > 40) {
            clip = `polygon(evenodd, 0px 0px, ${W}px 0px, ${W}px ${H}px, 0px ${H}px, 0px 0px, ${x1}px ${y1}px, ${x1}px ${y2}px, ${x2}px ${y2}px, ${x2}px ${y1}px, ${x1}px ${y1}px)`;
          }
        }
      }
    }
    if (clip !== lastClipPath) {
      lastClipPath = clip;
      backdropEl.style.clipPath = clip;
      if (canvasEl) canvasEl.style.clipPath = clip;
    }
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* SPLIT CSS GENERATORS                                                                            */
  /* ---------------------------------------------------------------------------------------------- */

  function buildOverlayCss(theme) {
    const isLight = theme.mode === 'light';
    const specTop = isLight ? 'rgba(255, 255, 255, 0.96)' : rgba(theme.specular, 0.42);
    const borderCol = isLight ? 'rgba(15, 23, 42, 0.14)' : rgba(theme.specular, 0.22);
    const overlayText = isLight ? '#0f172a' : '#f8fafc';
    const overlayMuted = isLight ? '#475569' : '#94a3b8';
    const overlayTrack = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)';
    const overlaySurface = isLight ? '#eef4fb' : '#121a2d';

    // True translucent Liquid Glass Dynamic Island
    const islandText = isLight ? theme.fg : '#f8fafc';
    const islandMuted = isLight ? rgba(theme.fg, 0.72) : 'rgba(248, 250, 252, 0.76)';
    const islandBgIdle = isLight
      ? `linear-gradient(145deg, rgba(255, 255, 255, 0.56) 0%, ${rgba(theme.bgMid, 0.34)} 55%, ${rgba(theme.primary, 0.14)} 100%)`
      : `linear-gradient(145deg, rgba(255, 255, 255, 0.16) 0%, ${rgba(theme.card, 0.32)} 55%, ${rgba(theme.primary, 0.14)} 100%)`;
    const islandRim = isLight
      ? `inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(15,23,42,0.08), 0 8px 24px -6px rgba(15,23,42,0.18), 0 0 0 1px rgba(255,255,255,0.72)`
      : `inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -1px 0 rgba(255,255,255,0.10), 0 10px 28px -6px rgba(0,0,0,0.48), 0 0 0 1px rgba(255,255,255,0.22)`;

    return `
@keyframes agyLgPrismBorder {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}

@keyframes agyLgWave {
  0%, 100% { transform: scaleY(0.32); }
  50% { transform: scaleY(1); }
}

@keyframes agyLgTypingBounce {
  0%, 80%, 100% { transform: translateY(0); opacity: 0.45; }
  40% { transform: translateY(-2.5px); opacity: 1; }
}

/* Native Topbar "Themes" Button — Clean, flat, seamlessly integrated into Antigravity's top bar */
#agy-lg-themes-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
  font-size: 12px;
  font-weight: 500;
  height: 26px;
  padding: 0 9px;
  margin-right: 4px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  opacity: 0.85;
  -webkit-app-region: no-drag;
  transition: background-color 0.15s ease, opacity 0.15s ease, border-color 0.15s ease;
}
#agy-lg-themes-btn:hover {
  opacity: 1;
  background-color: ${isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.10)'};
  border-color: ${isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.10)'};
}
#agy-lg-themes-btn.is-off {
  opacity: 0.58;
}
#agy-lg-themes-btn.is-fallback {
  position: fixed;
  top: 6px;
  right: 210px;
  z-index: 2147483644;
  color: ${overlayText};
}
.agy-lg-themes-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${theme.primary};
  flex: none;
}
#agy-lg-themes-btn.is-off .agy-lg-themes-dot {
  background: currentColor;
  opacity: 0.5;
}

#agy-lg-overlay-root {
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", system-ui, sans-serif;
  color: ${overlayText};
}
#agy-lg-overlay-root *, #agy-lg-overlay-root *::before, #agy-lg-overlay-root *::after {
  box-sizing: border-box;
}

/* Pure Liquid Glass Dynamic Island (Non-clickable ambient pill + elastic morph animations) */
#agy-lg-island-wrap {
  position: fixed;
  top: 7px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483645;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

#agy-lg-island {
  position: relative;
  pointer-events: auto;
  overflow: hidden;
  border-radius: 13px;
  color: ${islandText};
  cursor: default;
  user-select: none;
  box-shadow: ${islandRim};
  transition: box-shadow 0.28s ease;
}

#agy-lg-island.is-typing {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.65),
    0 0 18px -2px ${rgba(theme.primary, 0.45)},
    0 8px 22px rgba(0, 0, 0, ${isLight ? '0.16' : '0.42'}),
    0 0 0 1.2px ${rgba(theme.primary, 0.72)};
}

#agy-lg-island.is-busy {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.65),
    0 0 22px -2px ${rgba(theme.glowA, 0.58)},
    0 0 34px -4px ${rgba(theme.glowB, 0.42)},
    0 10px 26px rgba(0, 0, 0, ${isLight ? '0.18' : '0.48'}),
    0 0 0 1.4px ${rgba(theme.primary, 0.85)};
}

#agy-lg-island.is-done {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.65),
    0 0 20px -2px rgba(16, 185, 129, 0.52),
    0 10px 24px rgba(0, 0, 0, ${isLight ? '0.16' : '0.44'}),
    0 0 0 1.4px rgba(16, 185, 129, 0.85);
}

.agy-lg-island-glass {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: ${islandBgIdle};
  pointer-events: none;
  z-index: 0;
}

.agy-lg-island-sheen {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, ${isLight ? '0.54' : '0.25'}) 0%,
    rgba(255, 255, 255, 0.02) 48%,
    rgba(255, 255, 255, ${isLight ? '0.15' : '0.07'}) 100%
  );
}

.agy-lg-island-prism {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  opacity: 0;
  pointer-events: none;
  z-index: 1;
  background: linear-gradient(
    115deg,
    ${rgba(theme.glowA, 0.28)},
    ${rgba(theme.glowB, 0.26)},
    ${rgba(theme.glowC, 0.28)},
    ${rgba(theme.glowA, 0.28)}
  );
  background-size: 260% 260%;
  animation: agyLgPrismBorder 3.8s ease infinite;
  transition: opacity 0.28s ease;
}
#agy-lg-island.is-busy .agy-lg-island-prism { opacity: 1; }

.agy-lg-island-compact {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  padding: 0 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.agy-lg-island-left { display: flex; align-items: center; gap: 6px; min-width: 0; }

.agy-lg-orb {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
  background: radial-gradient(circle at 35% 35%, #ffffff 0%, ${theme.primary} 55%, ${theme.secondary} 100%);
  box-shadow: 0 0 8px ${theme.primary};
  transition: transform 0.2s ease;
}
#agy-lg-island.is-typing .agy-lg-orb {
  transform: scale(1.18);
  box-shadow: 0 0 11px ${theme.primary};
}
#agy-lg-island.is-busy .agy-lg-orb {
  width: 8px;
  height: 8px;
  background: radial-gradient(circle at 35% 35%, #ffffff 0%, #f472b6 50%, #38bdf8 100%);
  box-shadow: 0 0 11px #f472b6;
  animation: agyLgWave 0.85s ease-in-out infinite;
}
#agy-lg-island.is-done .agy-lg-orb { background: #10b981; box-shadow: 0 0 10px #10b981; }

.agy-lg-island-title { overflow: hidden; text-overflow: ellipsis; color: ${islandText}; }

.agy-lg-island-right {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  color: ${islandMuted};
  font-variant-numeric: tabular-nums;
}

.agy-lg-eq { display: inline-flex; align-items: center; gap: 2px; height: 11px; }
.agy-lg-eq i {
  display: block;
  width: 2px;
  height: 11px;
  border-radius: 99px;
  background: ${theme.primary};
  animation: agyLgWave 0.8s ease-in-out infinite;
}
.agy-lg-eq i:nth-child(2) { animation-delay: 0.15s; background: ${theme.secondary}; }
.agy-lg-eq i:nth-child(3) { animation-delay: 0.30s; background: #ec4899; }
.agy-lg-eq i:nth-child(4) { animation-delay: 0.45s; background: ${theme.primary}; }

.agy-lg-typing-dots { display: inline-flex; align-items: center; gap: 3px; height: 10px; }
.agy-lg-typing-dots i {
  display: block;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: ${theme.primary};
  animation: agyLgTypingBounce 1s ease-in-out infinite;
}
.agy-lg-typing-dots i:nth-child(2) { animation-delay: 0.16s; }
.agy-lg-typing-dots i:nth-child(3) { animation-delay: 0.32s; }

/* Scrim & Control Center Drawer */
#agy-lg-scrim {
  position: fixed;
  inset: 0;
  z-index: 2147483646;
  background: rgba(2, 6, 23, 0.28);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
}
#agy-lg-scrim.open { opacity: 1; pointer-events: auto; }

#agy-lg-drawer {
  position: fixed;
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: 368px;
  max-width: calc(100vw - 24px);
  z-index: 2147483647;
  border-radius: 26px;
  background: ${isLight
    ? 'linear-gradient(165deg, rgba(255,255,255,0.95) 0%, rgba(238,244,251,0.98) 100%)'
    : 'linear-gradient(165deg, rgba(20,26,42,0.95) 0%, rgba(10,14,24,0.98) 100%)'};
  border: 1px solid ${borderCol};
  box-shadow: inset 0 1px 0 ${specTop}, 0 22px 56px rgba(0, 0, 0, ${isLight ? '0.18' : '0.62'});
  color: ${overlayText};
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translateX(calc(100% + 28px));
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}
#agy-lg-drawer.open { transform: translateX(0); }

.agy-lg-drawer-head {
  padding: 16px 18px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid ${borderCol};
}
.agy-lg-drawer-head h2 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: -0.02em; }
.agy-lg-drawer-head small { display: block; font-size: 11px; color: ${overlayMuted}; margin-top: 2px; }
.agy-lg-close-btn {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid ${borderCol};
  background: ${overlayTrack};
  color: ${overlayText};
  cursor: pointer;
  font-size: 13px;
}

.agy-lg-drawer-body {
  padding: 14px 16px 24px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.agy-lg-sec-label {
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: ${overlayMuted};
  margin-bottom: 7px;
}

/* Segmented Control (Real Liquid Glass Refraction) */
.agy-lg-seg {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 4px;
  gap: 4px;
  border-radius: 14px;
  background: ${overlayTrack};
}
.agy-lg-seg-btn {
  position: relative;
  z-index: 2;
  height: 34px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: ${overlayMuted};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.agy-lg-seg-btn[aria-checked="true"] { color: ${overlayText}; }
.agy-lg-seg .agy-lg-refract {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 4px;
  gap: 4px;
  border-radius: 14px;
  background: ${isLight ? '#ffffff' : '#1e293b'};
  pointer-events: none;
  z-index: 1;
}
.agy-lg-seg .agy-lg-refract span {
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${theme.primary};
}
.agy-lg-seg .agy-lg-lens-shadow {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  z-index: 0;
  box-shadow: 0 4px 12px rgba(0, 0, 0, ${isLight ? '0.12' : '0.35'});
}

/* Theme & Wallpaper Grids */
.agy-lg-theme-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 9px;
}
.agy-lg-theme-card {
  min-width: 0;
  overflow: hidden;
  text-align: left;
  padding: 8px;
  border-radius: 15px;
  border: 1px solid ${borderCol};
  background: ${isLight ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.05)'};
  color: ${overlayText};
  cursor: pointer;
  transition: transform 0.16s ease, border-color 0.16s ease;
}
.agy-lg-theme-card:hover { transform: translateY(-1px); border-color: ${rgba(theme.primary, 0.50)}; }
.agy-lg-theme-card.active {
  border-color: ${theme.primary};
  background: ${rgba(theme.primary, isLight ? 0.14 : 0.20)};
  box-shadow: 0 0 0 1px ${theme.primary};
}
.agy-lg-swatch {
  height: 36px;
  border-radius: 9px;
  position: relative;
  margin-bottom: 6px;
  border: 1px solid rgba(255,255,255,0.22);
}
.agy-lg-badge {
  position: absolute;
  right: 5px;
  bottom: 5px;
  font-size: 9px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(0,0,0,0.55);
  color: #ffffff;
}
.agy-lg-card-title { font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.agy-lg-card-sub { font-size: 10px; color: ${overlayMuted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }

.agy-lg-wp-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.agy-lg-wp-pill {
  appearance: none;
  border: 1px solid ${borderCol};
  background: ${isLight ? 'rgba(255,255,255,0.74)' : 'rgba(255,255,255,0.06)'};
  color: ${overlayText};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  padding: 5px 10px;
  border-radius: 999px;
  cursor: pointer;
}
.agy-lg-wp-pill.active {
  background: ${rgba(theme.primary, isLight ? 0.18 : 0.28)};
  border-color: ${theme.primary};
  color: ${isLight ? theme.primaryHi : '#ffffff'};
}

/* Control Module Boxes */
.agy-lg-box {
  padding: 13px;
  border-radius: 18px;
  background: ${isLight ? 'rgba(255,255,255,0.70)' : 'rgba(255,255,255,0.045)'};
  border: 1px solid ${borderCol};
  display: flex;
  flex-direction: column;
  gap: 11px;
}

/* Real Refractive Liquid Glass Switch */
.agy-lg-sw-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.agy-lg-sw-ctrl { --p: 0; position: relative; flex: none; width: 56px; height: 26px; }
.agy-lg-sw-ctrl input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 5; }
.agy-lg-sw-track, .agy-lg-sw-fill {
  border-radius: 13px;
  background: color-mix(in srgb, ${overlayTrack}, ${theme.primary} calc(var(--p) * 100%));
}
.agy-lg-sw-track { position: absolute; inset: 0; }
.agy-lg-sw-ctrl .agy-lg-refract {
  position: absolute;
  left: -14px;
  top: -14px;
  width: 84px;
  height: 54px;
  background: ${overlaySurface};
  pointer-events: none;
  z-index: 1;
}
.agy-lg-sw-fill { position: absolute; left: 14px; top: 14px; width: 56px; height: 26px; }
.agy-lg-sw-thumb { position: absolute; left: 0; top: 0; background: #ffffff; box-shadow: 0 2px 6px rgba(0,0,0,0.22); pointer-events: none; z-index: 3; }
.agy-lg-sw-shadow { position: absolute; left: 0; top: 0; box-shadow: 0 6px 16px rgba(0,0,0,0.30); pointer-events: none; z-index: 2; opacity: 0; }

/* Real Refractive Liquid Glass Slider */
.agy-lg-sl-row { display: flex; flex-direction: column; gap: 3px; }
.agy-lg-sl-head { display: flex; justify-content: space-between; font-size: 12px; color: ${overlayMuted}; }
.agy-lg-sl-head strong { color: ${overlayText}; font-variant-numeric: tabular-nums; }
.agy-lg-sl-ctrl { --t: 0; position: relative; height: 32px; }
.agy-lg-sl-ctrl input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 5; }
.agy-lg-sl-ctrl input::-webkit-slider-thumb { -webkit-appearance: none; width: 32px; height: 32px; }
.agy-lg-sl-track { position: absolute; left: 0; right: 0; top: 13px; height: 6px; border-radius: 99px; background: ${overlayTrack}; overflow: hidden; }
.agy-lg-sl-fill { position: absolute; left: 0; top: 0; bottom: 0; width: calc(16px + var(--t) * (100% - 32px)); background: linear-gradient(90deg, ${theme.primary}, ${theme.secondary}); }
.agy-lg-sl-ctrl .agy-lg-refract { position: absolute; inset: -14px; background: ${overlaySurface}; pointer-events: none; z-index: 1; }
.agy-lg-sl-ctrl .agy-lg-refract .agy-lg-sl-track { left: 14px; right: 14px; top: 27px; }
.agy-lg-sl-thumb { position: absolute; left: 0; top: 0; background: #ffffff; box-shadow: 0 2px 8px rgba(0,0,0,0.24); pointer-events: none; z-index: 3; }
.agy-lg-sl-shadow { position: absolute; left: 0; top: 0; box-shadow: 0 6px 16px rgba(0,0,0,0.32); pointer-events: none; z-index: 2; opacity: 0; }
`;
  }

  function buildWorkspaceThemeCss(theme) {
    const isLight = theme.mode === 'light';
    const op = state.opacity;
    const vib = state.vibrancy / 100;

    const sidebarAlpha = isLight ? Math.min(0.92, op * 0.94) : Math.min(0.86, op * 0.80);
    const panelAlpha = isLight ? Math.min(0.96, op * 0.96) : Math.min(0.92, op * 0.86);
    const cardAlpha = isLight ? Math.min(0.95, op * 0.94) : Math.min(0.86, op * 0.78);

    const g1 = (isLight ? 0.16 : 0.14) + vib * (isLight ? 0.34 : 0.36);
    const g2 = (isLight ? 0.14 : 0.12) + vib * (isLight ? 0.30 : 0.32);
    const g3 = (isLight ? 0.10 : 0.10) + vib * (isLight ? 0.24 : 0.26);

    const specTop = isLight ? 'rgba(255, 255, 255, 0.95)' : rgba(theme.specular, 0.28);
    const specBottom = isLight ? 'rgba(15, 23, 42, 0.08)' : rgba(theme.specular, 0.08);
    const borderCol = isLight ? rgba(theme.primary, 0.15 + vib * 0.10) : rgba(theme.primary, 0.16 + vib * 0.12);
    const borderHover = rgba(theme.primary, isLight ? 0.55 : 0.65);
    const shadowSoft = isLight
      ? '0 10px 26px -8px rgba(15, 23, 42, 0.11), 0 2px 8px -2px rgba(15, 23, 42, 0.05)'
      : '0 14px 34px -10px rgba(0, 0, 0, 0.52), 0 4px 12px -4px rgba(0, 0, 0, 0.30)';

    const sidebarHoverTint = mixHex(theme.sidebar, theme.primary, isLight ? 0.12 : 0.18);
    const sidebarMutedBg = mixHex(theme.sidebar, theme.panel, 0.5);

    const readVeilMid = isLight ? rgba('#ffffff', Math.min(0.76, op * 0.72)) : rgba('#040812', Math.min(0.62, op * 0.56));
    const readVeilEdge = isLight ? rgba('#ffffff', Math.min(0.56, op * 0.50)) : rgba('#040812', Math.min(0.42, op * 0.36));

    const tokens = [
      ['background', theme.bg],
      ['foreground', theme.fg],
      ['card', rgba(theme.card, cardAlpha)],
      ['card-foreground', theme.fg],
      ['card-border', borderCol],
      ['border', borderCol],
      ['popover', rgba(theme.panel, Math.min(0.98, panelAlpha + 0.05))],
      ['popover-foreground', theme.fg],
      ['primary', theme.primary],
      ['primary-foreground', theme.primaryFg],
      ['secondary', rgba(theme.card, isLight ? 0.88 : 0.80)],
      ['secondary-foreground', theme.fg],
      ['muted', rgba(theme.panel, isLight ? 0.82 : 0.72)],
      ['muted-foreground', theme.mutedFg],
      ['accent', rgba(theme.primary, isLight ? 0.16 : 0.24)],
      ['accent-foreground', theme.fg],
      ['cta', theme.primary],
      ['cta-hover', theme.primaryHi],
      ['cta-foreground', theme.primaryFg],
      ['inverse', isLight ? '#0f172a' : '#f8fafc'],
      ['inverse-foreground', isLight ? '#ffffff' : '#0f172a'],
      ['input', rgba(theme.panel, panelAlpha)],
      ['ring', theme.primary],
      ['focus-ring-color', rgba(theme.primary, 0.50)],
      ['surface', rgba(theme.panel, isLight ? 0.86 : 0.78)],
      ['surface-base', 'transparent'],
      ['surface-elevated', rgba(theme.card, isLight ? 0.94 : 0.86)],
      ['surface-1', rgba(theme.sidebar, sidebarAlpha)],
      ['surface-2', rgba(theme.panel, panelAlpha)],
      ['surface-3', rgba(theme.card, Math.min(0.96, cardAlpha + 0.06))],
      ['surface-hover', rgba(theme.primary, isLight ? 0.12 : 0.18)],
      ['surface-active', rgba(theme.primary, isLight ? 0.20 : 0.28)],
      ['sidebar', rgba(theme.sidebar, sidebarAlpha)],
      ['sidebar-background', rgba(theme.sidebar, sidebarAlpha)],
      ['sidebar-foreground', theme.fg],
      ['sidebar-primary', theme.primary],
      ['sidebar-primary-foreground', theme.primaryFg],
      ['sidebar-muted', sidebarMutedBg],
      ['sidebar-secondary', sidebarHoverTint],
      ['sidebar-accent', sidebarHoverTint],
      ['sidebar-accent-foreground', theme.fg],
      ['sidebar-border', borderCol],
      ['editor-code-block-background', rgba(theme.codeBg, isLight ? 0.92 : 0.88)],
      ['code-foreground', theme.primaryHi],
      ['editor-selection-background', rgba(theme.primary, 0.30)],
      ['glass', rgba(theme.panel, isLight ? 0.86 : 0.78)],
      ['glass-border', borderCol],
      ['titlebar-background', theme.bg],
      ['titlebar-foreground', theme.fg],
    ];

    const tokenBlock = tokens
      .map(([k, v]) => `--${k}: ${v} !important; --color-${k}: ${v} !important;`)
      .join('\n  ');

    return `
html[data-agy-lg="1"] {
  background-color: transparent !important;
  background-image: none !important;
  color-scheme: ${theme.mode} !important;
}

/* Vivid, Static GPU-Free Liquid Glass Backdrop */
#agy-lg-backdrop {
  position: fixed;
  inset: 0;
  z-index: -2;
  pointer-events: none;
  background-color: ${theme.bg};
  background-image:
    radial-gradient(66% 58% at 14% 12%, ${rgba(theme.glowA, g1)} 0%, transparent 72%),
    radial-gradient(60% 56% at 88% 18%, ${rgba(theme.glowB, g2)} 0%, transparent 72%),
    radial-gradient(68% 60% at 50% 96%, ${rgba(theme.glowC, g3)} 0%, transparent 74%),
    linear-gradient(155deg, ${theme.bgMid} 0%, ${theme.bg} 50%, ${theme.bgDeep} 100%);
}

body[data-agy-lg="1"],
body[data-agy-lg="1"] #root,
body[data-agy-lg="1"] #root .dark,
body[data-agy-lg="1"] #root .light,
body[data-agy-lg="1"] .agy-shell {
  ${tokenBlock}
  color-scheme: ${theme.mode} !important;
  color: ${theme.fg} !important;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", system-ui, sans-serif;
}

body[data-agy-lg="1"],
body[data-agy-lg="1"] #root,
body[data-agy-lg="1"] [data-agy-shell-wrap="1"],
body[data-agy-lg="1"] .agy-shell,
body[data-agy-lg="1"] .agy-inset-shell,
body[data-agy-lg="1"] .agy-sheet,
body[data-agy-lg="1"] .bg-sidebar:not(nav):not([aria-label="Sidebar"]),
body[data-agy-lg="1"] .md-sticky-message-bleed,
body[data-agy-lg="1"] .md-sticky-message-bleed::before,
body[data-agy-lg="1"] .md-sticky-message-bleed::after {
  background: transparent !important;
  background-color: transparent !important;
}

/* Soft Readability Backing behind Main Chat Text (0% GPU blur cost) */
body[data-agy-lg="1"] [data-main-content-body],
body[data-agy-lg="1"] .agy-sheet[data-sheet-inset] [data-main-content-body] {
  background-color: transparent !important;
  background-image: linear-gradient(
    90deg,
    transparent 0%,
    ${readVeilEdge} 10%,
    ${readVeilMid} 50%,
    ${readVeilEdge} 90%,
    transparent 100%
  ) !important;
}

body[data-agy-lg="1"] .agy-sheet [class*="bottom-0"][class*="pointer-events-none"] {
  background-image: none !important;
  background: transparent !important;
}

body[data-agy-lg="1"] ::selection {
  background: ${rgba(theme.primary, 0.34)} !important;
  color: ${theme.fg} !important;
}
body[data-agy-lg="1"] input, body[data-agy-lg="1"] textarea, body[data-agy-lg="1"] [contenteditable="true"] {
  caret-color: ${theme.primary} !important;
}

/* Sidebar */
body[data-agy-lg="1"] [aria-label="Sidebar"],
body[data-agy-lg="1"] nav.bg-sidebar,
body[data-agy-lg="1"] aside.app-sidebar,
body[data-agy-lg="1"] .agy-inset-shell > div:first-child > div:first-child {
  background: linear-gradient(
    180deg,
    ${rgba(theme.sidebar, sidebarAlpha)} 0%,
    ${rgba(theme.bgDeep, isLight ? sidebarAlpha * 0.86 : sidebarAlpha * 0.92)} 100%
  ) !important;
  backdrop-filter: none !important;
  border-right: 1px solid ${borderCol} !important;
  box-shadow: inset -1px 0 0 0 ${specBottom} !important;
}

/* FIX 1: Ensure "+ New Conversation" and all Sidebar Buttons match Light & Dark Mode (NEVER black bar in Light Mode!) */
body[data-agy-lg="1"] [aria-label="Sidebar"] button:not(#agy-lg-themes-btn),
body[data-agy-lg="1"] nav.bg-sidebar button:not(#agy-lg-themes-btn) {
  background-color: transparent !important;
  background-image: none !important;
  color: ${theme.fg} !important;
}
body[data-agy-lg="1"] [aria-label="Sidebar"] button:not(#agy-lg-themes-btn):hover,
body[data-agy-lg="1"] nav.bg-sidebar button:not(#agy-lg-themes-btn):hover {
  background-color: ${rgba(theme.primary, isLight ? 0.14 : 0.20)} !important;
}
/* Primary "+ New Conversation" pill button in Sidebar */
body[data-agy-lg="1"] [aria-label="Sidebar"] button[class*="border"]:not(.agy-sidebar-row),
body[data-agy-lg="1"] [aria-label="Sidebar"] button[class*="rounded-lg"]:first-of-type,
body[data-agy-lg="1"] [aria-label="Sidebar"] button[class*="rounded-xl"]:first-of-type,
body[data-agy-lg="1"] nav.bg-sidebar button[class*="border"]:not(.agy-sidebar-row) {
  background: ${rgba(theme.panel, isLight ? 0.80 : 0.56)} !important;
  border: 1px solid ${borderCol} !important;
  box-shadow: inset 0 1px 0 ${specTop} !important;
  color: ${theme.fg} !important;
}
body[data-agy-lg="1"] [aria-label="Sidebar"] button[class*="border"]:not(.agy-sidebar-row):hover,
body[data-agy-lg="1"] nav.bg-sidebar button[class*="border"]:not(.agy-sidebar-row):hover {
  background: ${rgba(theme.primary, isLight ? 0.16 : 0.24)} !important;
  border-color: ${rgba(theme.primary, 0.45)} !important;
}

/* FIX 2: Eliminate dark/black gradient mask behind Ctrl+1..8 shortcut badges & hover actions in Sidebar! */
body[data-agy-lg="1"] [aria-label="Sidebar"] :has(> kbd),
body[data-agy-lg="1"] [aria-label="Sidebar"] :has(> [class*="kbd"]),
body[data-agy-lg="1"] [aria-label="Sidebar"] [class*="gradient"],
body[data-agy-lg="1"] [aria-label="Sidebar"] [class*="from-"],
body[data-agy-lg="1"] [aria-label="Sidebar"] [class*="via-"],
body[data-agy-lg="1"] [aria-label="Sidebar"] [style*="gradient"],
body[data-agy-lg="1"] nav.bg-sidebar :has(> kbd),
body[data-agy-lg="1"] nav.bg-sidebar [class*="gradient"],
body[data-agy-lg="1"] nav.bg-sidebar [class*="from-"],
body[data-agy-lg="1"] nav.bg-sidebar [style*="gradient"] {
  background-image: none !important;
  background-color: transparent !important;
  background: transparent !important;
}

/* Crisp High-Contrast Keyboard Shortcut Badges (Ctrl+1..8) — target leaf <kbd> only so outer wrappers stay invisible */
body[data-agy-lg="1"] kbd {
  background-color: ${isLight ? 'rgba(255, 255, 255, 0.94)' : rgba(theme.panel, 0.94)} !important;
  color: ${theme.fg} !important;
  border: 1px solid ${isLight ? 'rgba(15, 23, 42, 0.22)' : rgba(theme.primary, 0.38)} !important;
  box-shadow: 0 2px 6px rgba(0, 0, 0, ${isLight ? '0.10' : '0.32'}) !important;
  opacity: 1 !important;
}

/* Clean Sidebar Rows */
body[data-agy-lg="1"] .agy-sidebar-row {
  background: transparent !important;
  border: 1px solid transparent !important;
  border-radius: 10px !important;
  color: ${theme.fg} !important;
  transition: background 0.14s ease, border-color 0.14s ease !important;
}
body[data-agy-lg="1"] .agy-sidebar-row:hover:not(.bg-sidebar-secondary) {
  background: ${rgba(theme.primary, isLight ? 0.12 : 0.18)} !important;
  border-color: ${rgba(theme.primary, isLight ? 0.22 : 0.26)} !important;
}
body[data-agy-lg="1"] .agy-sidebar-row.bg-sidebar-secondary,
body[data-agy-lg="1"] .agy-sidebar-row[data-active="true"],
body[data-agy-lg="1"] .agy-sidebar-row[data-selected="true"],
body[data-agy-lg="1"] .agy-sidebar-row[aria-current="page"] {
  background: linear-gradient(
    135deg,
    ${rgba(theme.primary, isLight ? 0.20 : 0.30)} 0%,
    ${rgba(theme.secondary, isLight ? 0.14 : 0.20)} 100%
  ) !important;
  border: 1px solid ${rgba(theme.primary, isLight ? 0.38 : 0.46)} !important;
  box-shadow: inset 0 1px 0 ${specTop} !important;
}

/* Send Button & Topbar Icons Contrast */
body[data-agy-lg="1"] .surface-composer button[type="submit"],
body[data-agy-lg="1"] .surface-composer-card button[type="submit"],
body[data-agy-lg="1"] form.composer-card button[type="submit"] {
  background: linear-gradient(135deg, ${theme.primaryHi} 0%, ${theme.primary} 100%) !important;
  color: ${theme.primaryFg} !important;
  border: 1px solid rgba(255, 255, 255, 0.28) !important;
}
body[data-agy-lg="1"] .surface-composer button[type="submit"]:disabled,
body[data-agy-lg="1"] .surface-composer-card button[type="submit"]:disabled {
  background: ${rgba(theme.primary, isLight ? 0.24 : 0.28)} !important;
  color: ${isLight ? theme.fg : '#ffffff'} !important;
  opacity: 0.72 !important;
}
body[data-agy-lg="1"] .surface-composer button svg,
body[data-agy-lg="1"] .surface-composer-card button svg,
body[data-agy-lg="1"] .agy-shell header button svg,
body[data-agy-lg="1"] [aria-label="Sidebar"] button svg {
  color: inherit !important;
}

/* Right Side Panel */
body[data-agy-lg="1"] .agy-inset-shell [data-side-panel-body] {
  --background: ${theme.panel} !important;
  --color-background: ${theme.panel} !important;
  --surface-base: ${theme.panel} !important;
  --color-surface-base: ${theme.panel} !important;
  --surface: ${rgba(theme.panel, 0.96)} !important;
  --color-surface: ${rgba(theme.panel, 0.96)} !important;
  --surface-1: ${theme.sidebar} !important;
  --color-surface-1: ${theme.sidebar} !important;
  --surface-2: ${theme.panel} !important;
  --color-surface-2: ${theme.panel} !important;
  border-left: 1px solid ${borderCol} !important;
}
body[data-agy-lg="1"] .agy-inset-shell [data-side-panel-body]:has(.monaco-editor, .monaco-diff-editor, article, .prose, h1, h2, h3, table):not(:has(webview, iframe)) {
  background: linear-gradient(180deg, ${rgba(theme.panel, 0.94)} 0%, ${rgba(theme.bgDeep, 0.96)} 100%) !important;
}

/* User Chat Bubble & Composer (ZERO backdrop-filter blur -> ultra-lightweight!) */
body[data-agy-lg="1"] .agy-user-bubble,
body[data-agy-lg="1"] .message-card {
  background: linear-gradient(
    145deg,
    ${rgba(theme.glassTint, isLight ? 0.86 : 0.11)} 0%,
    ${rgba(theme.card, cardAlpha)} 55%,
    ${rgba(theme.glassTint, isLight ? 0.70 : 0.05)} 100%
  ) !important;
  backdrop-filter: none !important;
  border: 1px solid ${borderCol} !important;
  box-shadow: inset 0 1px 0 0 ${specTop}, inset 0 -1px 0 0 ${specBottom}, ${shadowSoft} !important;
  border-radius: 18px !important;
  color: ${theme.fg} !important;
}

body[data-agy-lg="1"] .surface-composer,
body[data-agy-lg="1"] .surface-composer-card,
body[data-agy-lg="1"] form.composer-card {
  background: linear-gradient(
    165deg,
    ${rgba(theme.glassTint, isLight ? 0.92 : 0.11)} 0%,
    ${rgba(theme.panel, panelAlpha)} 100%
  ) !important;
  backdrop-filter: none !important;
  border: 1px solid ${borderCol} !important;
  box-shadow: inset 0 1px 0 0 ${specTop}, ${shadowSoft} !important;
  border-radius: 22px !important;
  transition: border-color 0.2s ease, box-shadow 0.22s ease !important;
}

body[data-agy-lg="1"] .surface-composer:focus-within,
body[data-agy-lg="1"] .surface-composer-card:focus-within,
body[data-agy-lg="1"] form.composer-card:focus-within {
  border-color: ${borderHover} !important;
  box-shadow: inset 0 1px 0 0 ${specTop}, 0 0 0 2.5px ${rgba(theme.primary, isLight ? 0.18 : 0.26)}, ${shadowSoft} !important;
}

/* NEW: Living Luminous Glow while Typing in Prompt/Chat Box */
html[data-agy-typing="1"] body[data-agy-lg="1"] .surface-composer,
html[data-agy-typing="1"] body[data-agy-lg="1"] .surface-composer-card,
html[data-agy-typing="1"] body[data-agy-lg="1"] form.composer-card {
  border-color: ${rgba(theme.primary, 0.85)} !important;
  box-shadow:
    inset 0 1px 0 0 ${specTop},
    0 0 0 2.5px ${rgba(theme.primary, isLight ? 0.22 : 0.30)},
    0 0 24px -4px ${rgba(theme.glowA, isLight ? 0.34 : 0.46)},
    ${shadowSoft} !important;
}

html[data-agy-agent-busy="1"] body[data-agy-lg="1"] .surface-composer,
html[data-agy-agent-busy="1"] body[data-agy-lg="1"] .surface-composer-card,
html[data-agy-agent-busy="1"] body[data-agy-lg="1"] form.composer-card {
  border-color: ${rgba(theme.primary, 0.78)} !important;
  box-shadow:
    inset 0 1px 0 0 ${specTop},
    0 0 24px -2px ${rgba(theme.glowA, 0.45)},
    0 0 38px -6px ${rgba(theme.glowB, 0.34)},
    ${shadowSoft} !important;
}

/* Code Blocks & Subtle Inline Code */
body[data-agy-lg="1"] pre,
body[data-agy-lg="1"] .monaco-editor {
  background: ${rgba(theme.codeBg, isLight ? 0.94 : 0.88)} !important;
  border: 1px solid ${borderCol} !important;
  border-radius: 12px !important;
}
body[data-agy-lg="1"] :not(pre) > code {
  background: ${rgba(theme.primary, isLight ? 0.12 : 0.18)} !important;
  color: ${theme.primaryHi} !important;
  border: 1px solid ${rgba(theme.primary, isLight ? 0.24 : 0.30)} !important;
  border-radius: 6px !important;
  padding: 1px 5px !important;
}

/* Popovers, Menus & Dialogs */
body[data-agy-lg="1"] .surface-opaque,
body[data-agy-lg="1"] .border-menu-border,
body[data-agy-lg="1"] [role="menu"]:not([class*="agy-lg-"]),
body[data-agy-lg="1"] [role="listbox"]:not([class*="agy-lg-"]),
body[data-agy-lg="1"] [role="dialog"]:not(.agy-lg-drawer),
body[data-agy-lg="1"] [data-radix-menu-content],
body[data-agy-lg="1"] [data-radix-popper-content-wrapper] > div {
  background: linear-gradient(
    165deg,
    ${rgba(theme.panel, isLight ? 0.97 : 0.95)} 0%,
    ${rgba(theme.bgDeep, isLight ? 0.96 : 0.97)} 100%
  ) !important;
  border: 1px solid ${borderCol} !important;
  box-shadow: inset 0 1px 0 ${specTop}, ${shadowSoft} !important;
  color: ${theme.fg} !important;
  backdrop-filter: none !important;
}

body[data-agy-lg="1"] ::-webkit-scrollbar { width: 6px; height: 6px; }
body[data-agy-lg="1"] ::-webkit-scrollbar-track { background: transparent; }
body[data-agy-lg="1"] ::-webkit-scrollbar-thumb { background: ${rgba(theme.fg, 0.22)}; border-radius: 999px; }
body[data-agy-lg="1"] ::-webkit-scrollbar-thumb:hover { background: ${rgba(theme.fg, 0.38)}; }
`;
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Ultra-Lightweight ASCII & Liquid Wallpaper + Typing Sparks Canvas (1x DPR, ~20 FPS)             */
  /* ---------------------------------------------------------------------------------------------- */

  let overlayStyleEl = null;
  let themeStyleEl = null;
  let backdropEl = null;
  let canvasEl = null;
  let ctx = null;
  let rafId = 0;
  let width = window.innerWidth || 1280;
  let height = window.innerHeight || 800;
  let winFocused = true;

  window.addEventListener('focus', () => { winFocused = true; ensureLoopRunning(); }, { passive: true });
  window.addEventListener('blur', () => { winFocused = false; }, { passive: true });

  let rainDrops = [];
  let cityBuildings = [];
  function resetCityRain() {
    rainDrops = Array.from({ length: 75 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vy: 170 + Math.random() * 140,
      ch: Math.random() > 0.3 ? '/' : '|',
      splash: 0,
    }));
    cityBuildings = [];
    for (let x = 0; x < width; x += 44) {
      cityBuildings.push({ x, w: 34 + (x % 18), h: 36 + ((x * 37) % 86) });
    }
  }

  const snowFlakes = Array.from({ length: 70 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    vy: 14 + Math.random() * 24,
    phase: Math.random() * Math.PI * 2,
    ch: ['*', '·', '+', '°'][i % 4],
  }));

  const jellies = Array.from({ length: 6 }, (_, i) => ({
    x: (i + 0.5) / 6,
    y: Math.random(),
    vy: -(12 + Math.random() * 14),
    phase: Math.random() * Math.PI * 2,
    tone: i % 3,
  }));

  const lavaBlobs = Array.from({ length: 5 }, (_, i) => ({
    x: 0.15 + (i / 5) * 0.7,
    y: Math.random(),
    vx: (Math.random() - 0.5) * 0.04,
    vy: (i % 2 === 0 ? 1 : -1) * (0.04 + Math.random() * 0.03),
    r: 0.14 + (i % 3) * 0.04,
  }));

  const koiFish = Array.from({ length: 6 }, (_, i) => ({
    x: Math.random() * 1200,
    y: 120 + (i / 6) * 560,
    vx: (i % 2 === 0 ? 1 : -1) * (24 + Math.random() * 18),
    vy: (Math.random() - 0.5) * 5,
    phase: Math.random() * Math.PI * 2,
    tone: i % 3,
  }));

  const MATRIX_CHARS = '01░▒▓·:+*#@λ∑∞<>';
  let matrixCols = [];
  function resetMatrixCols() {
    const step = 30;
    const count = Math.ceil(width / step);
    matrixCols = Array.from({ length: count }, (_, i) => ({
      x: i * step + 15,
      y: Math.random() * height,
      speed: 26 + Math.random() * 54,
      len: 6 + (i % 7),
      seed: i * 17,
    }));
  }

  const stars = Array.from({ length: 85 }, (_, i) => ({
    x: (Math.random() - 0.5) * 2,
    y: (Math.random() - 0.5) * 2,
    z: Math.random(),
    ch: ['.', '+', '*', '✦'][i % 4],
  }));

  const bokeh = Array.from({ length: 36 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    vx: (Math.random() - 0.5) * 10,
    vy: -(5 + Math.random() * 9),
    r: 2.2 + (i % 4) * 1.1,
    phase: Math.random() * Math.PI * 2,
    tone: i % 3,
  }));

  function ensureCanvasLayers() {
    if (!document.body) return;
    if (!backdropEl || !backdropEl.isConnected) {
      backdropEl = document.createElement('div');
      backdropEl.id = 'agy-lg-backdrop';
      document.body.insertBefore(backdropEl, document.body.firstChild);
    }
    if (!canvasEl || !canvasEl.isConnected) {
      canvasEl = document.createElement('canvas');
      canvasEl.id = 'agy-lg-particles';
      Object.assign(canvasEl.style, {
        position: 'fixed',
        inset: '0',
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: '-1',
      });
      document.body.insertBefore(canvasEl, backdropEl.nextSibling);
      ctx = canvasEl.getContext('2d', { alpha: true });
      resizeCanvas();
    }
  }

  function resizeCanvas() {
    if (!canvasEl) return;
    width = window.innerWidth || 1280;
    height = window.innerHeight || 800;
    canvasEl.width = width;
    canvasEl.height = height;
    resetCityRain();
    resetMatrixCols();
    updateWebviewCutout();
  }
  window.addEventListener('resize', resizeCanvas, { passive: true });

  function drawAsciiRainCity(dt, theme, isLight) {
    const count = Math.round((state.density / 100) * rainDrops.length);
    const speedMult = 1 + agentEnergy * 1.4;
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';

    ctx.fillStyle = rgba(theme.primary, isLight ? 0.14 : 0.13);
    for (let i = 0; i < cityBuildings.length; i++) {
      const b = cityBuildings[i];
      const topY = height - b.h;
      ctx.fillText('┌───┐', b.x + 18, topY);
      for (let y = topY + 14; y < height; y += 14) {
        ctx.fillText(y % 28 === 0 ? '│▪ ▪│' : '│   │', b.x + 18, y);
      }
    }

    for (let i = 0; i < count; i++) {
      const d = rainDrops[i];
      d.y += d.vy * speedMult * dt;
      d.x -= d.vy * 0.18 * speedMult * dt;
      if (d.y > height - 12) {
        d.splash = 1;
        d.y = -12;
        d.x = Math.random() * (width + 160);
      }
      if (d.x < -10) d.x = width + 10;
      ctx.fillStyle = rgba(i % 3 === 0 ? theme.primaryHi : theme.glowA, isLight ? 0.34 : 0.32);
      ctx.fillText(d.ch, d.x, d.y);

      if (d.splash > 0) {
        d.splash = Math.max(0, d.splash - dt * 3);
        ctx.fillStyle = rgba(theme.primary, d.splash * 0.40);
        ctx.fillText('~', d.x, height - 8);
      }
    }
  }

  function drawAsciiSnow(dt, tSec, theme, isLight) {
    const count = Math.round((state.density / 100) * snowFlakes.length);
    const speedMult = 1 + agentEnergy * 1.3;
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';

    for (let i = 0; i < count; i++) {
      const f = snowFlakes[i];
      f.y += ((f.vy * speedMult) / height) * dt;
      f.x += (Math.sin(tSec * 0.9 + f.phase) * 14 / width) * dt;
      if (f.y > 1.04) { f.y = -0.04; f.x = Math.random(); }
      if (f.x < -0.03) f.x = 1.03;
      if (f.x > 1.03) f.x = -0.03;
      const alpha = (isLight ? 0.34 : 0.38) + 0.2 * Math.sin(tSec * 2 + f.phase);
      ctx.fillStyle = rgba(i % 3 === 0 ? theme.primaryHi : theme.fg, alpha);
      ctx.fillText(f.ch, f.x * width, f.y * height);
    }
  }

  function drawAsciiJellyfish(dt, tSec, theme, isLight) {
    const count = Math.max(2, Math.round((state.density / 100) * jellies.length));
    const speedMult = 1 + agentEnergy * 1.2;
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';

    for (let i = 0; i < count; i++) {
      const j = jellies[i];
      const pulse = Math.sin(tSec * 2.2 + j.phase);
      j.y += ((j.vy * (0.7 + 0.5 * Math.max(0, pulse)) * speedMult) / height) * dt;
      j.x += (Math.sin(tSec * 0.6 + j.phase) * 8 / width) * dt;
      if (j.y < -0.14) { j.y = 1.12; j.x = 0.1 + Math.random() * 0.8; }

      const px = j.x * width;
      const py = j.y * height;
      const col = j.tone === 0 ? theme.primary : j.tone === 1 ? theme.glowB : theme.glowC;
      ctx.fillStyle = rgba(col, isLight ? 0.52 : 0.50);
      ctx.fillText(pulse > 0 ? ' .-^-.' : ' .---.', px, py);
      ctx.fillText(pulse > 0 ? '(_____)' : ' (___)', px, py + 13);
      ctx.fillStyle = rgba(col, isLight ? 0.34 : 0.32);
      ctx.fillText(pulse > 0 ? ' / | \\ ' : ' \\ | / ', px, py + 26);
      ctx.fillText(pulse > 0 ? ' ~ | ~ ' : ' | ~ | ', px, py + 39);
    }
  }

  function drawAsciiLava(dt, theme, isLight) {
    const speedMult = 0.8 + agentEnergy * 1.6;
    for (const b of lavaBlobs) {
      b.x += b.vx * speedMult * dt;
      b.y += b.vy * speedMult * dt;
      if (b.x < 0.08 || b.x > 0.92) b.vx *= -1;
      if (b.y < 0.08 || b.y > 0.92) b.vy *= -1;
    }

    const step = 32;
    const ramp = [' ', '·', ':', '+', '*', '#'];
    const thresh = 1.15 - (state.density / 100) * 0.45;
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';

    for (let y = 20; y < height; y += step) {
      const ny = y / height;
      for (let x = 20; x < width; x += step) {
        const nx = x / width;
        let field = 0;
        for (let k = 0; k < lavaBlobs.length; k++) {
          const b = lavaBlobs[k];
          const dx = nx - b.x;
          const dy = (ny - b.y) * (height / width);
          field += (b.r * b.r) / (dx * dx + dy * dy + 0.004);
        }
        if (field < thresh) continue;
        const idx = Math.min(ramp.length - 1, Math.floor((field - thresh) * 2.2) + 1);
        const alpha = Math.min(0.55, (idx / ramp.length) * (isLight ? 0.42 : 0.44));
        ctx.fillStyle = rgba(idx >= 4 ? theme.primary : idx >= 2 ? theme.glowB : theme.glowA, alpha);
        ctx.fillText(ramp[idx], x, y);
      }
    }
  }

  function drawAsciiKoi(dt, tSec, theme, isLight) {
    const densityFactor = Math.max(0.2, state.density / 100);
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';

    const rows = Math.max(4, Math.round(8 * densityFactor));
    const waveChars = ['~', '≈', '·', '-'];
    for (let r = 0; r < rows; r++) {
      const baseY = ((r + 0.6) / rows) * height;
      for (let x = 32; x < width; x += 68) {
        const wy = baseY + Math.sin(x * 0.008 + tSec * (1.1 + agentEnergy * 1.2) + r) * 8;
        const ch = waveChars[(r + Math.floor(x / 68 + tSec * 1.3)) % waveChars.length];
        ctx.fillStyle = rgba(theme.glowA, isLight ? 0.22 : 0.16);
        ctx.fillText(ch, x, wy);
      }
    }

    const fishCount = Math.max(2, Math.round(koiFish.length * densityFactor));
    for (let i = 0; i < fishCount; i++) {
      const f = koiFish[i];
      f.vy += Math.sin(tSec * 1.8 + f.phase) * 8 * dt;
      f.vy *= 0.98;
      f.x += f.vx * (1 + agentEnergy * 0.85) * dt;
      f.y += f.vy * dt;
      if (f.x < -80) f.x = width + 70;
      if (f.x > width + 80) f.x = -70;
      if (f.y < 60) { f.y = 60; f.vy = Math.abs(f.vy); }
      if (f.y > height - 60) { f.y = height - 60; f.vy = -Math.abs(f.vy); }

      const wag = Math.sin(tSec * 5.5 + f.phase) > 0;
      const glyph = f.vx >= 0 ? (wag ? '><(((º>' : '>==(((º>') : (wag ? '<º)))><' : '<º)))==<');
      const col = f.tone === 0 ? theme.primary : f.tone === 1 ? theme.glowB : theme.glowC;
      ctx.fillStyle = rgba(col, isLight ? 0.62 : 0.58);
      ctx.fillText(glyph, f.x, f.y);
    }
  }

  function drawAsciiMatrix(dt, tSec, theme, isLight) {
    const keepRatio = Math.max(0.15, state.density / 100);
    const speedMult = 1 + agentEnergy * 1.8;
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';

    for (let i = 0; i < matrixCols.length; i++) {
      if ((i % 10) / 10 > keepRatio) continue;
      const col = matrixCols[i];
      col.y += col.speed * speedMult * dt;
      if (col.y - col.len * 20 > height) { col.y = -20; }
      for (let k = 0; k < col.len; k++) {
        const gy = col.y - k * 20;
        if (gy < -20 || gy > height + 20) continue;
        const ch = MATRIX_CHARS[(col.seed + k + Math.floor(tSec * 2.5)) % MATRIX_CHARS.length];
        const fade = 1 - k / col.len;
        ctx.fillStyle = k === 0
          ? rgba(theme.primaryHi, isLight ? 0.58 : 0.62)
          : rgba(theme.glowA, (isLight ? 0.24 : 0.22) * fade);
        ctx.fillText(ch, col.x, gy);
      }
    }
  }

  function drawAsciiStars(dt, theme, isLight) {
    const count = Math.round((state.density / 100) * stars.length);
    const cx = width * 0.5;
    const cy = height * 0.5;
    const speed = 0.07 + agentEnergy * 0.45;
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';

    for (let i = 0; i < count; i++) {
      const s = stars[i];
      const prevZ = s.z;
      s.z -= speed * dt;
      if (s.z <= 0.03) {
        s.x = (Math.random() - 0.5) * 2;
        s.y = (Math.random() - 0.5) * 2;
        s.z = 1;
        continue;
      }
      const px = cx + (s.x / s.z) * (width * 0.45);
      const py = cy + (s.y / s.z) * (height * 0.45);
      const alpha = Math.min(0.75, (1 - s.z) * (isLight ? 0.52 : 0.68));
      const col = i % 3 === 0 ? theme.primary : i % 3 === 1 ? theme.glowB : theme.fg;
      if (agentEnergy > 0.2) {
        const ox = cx + (s.x / prevZ) * (width * 0.45);
        const oy = cy + (s.y / prevZ) * (height * 0.45);
        ctx.strokeStyle = rgba(col, alpha);
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(px, py); ctx.stroke();
      } else {
        ctx.fillStyle = rgba(col, alpha);
        ctx.fillText(s.ch, px, py);
      }
    }
  }

  function drawBokeh(dt, tSec, theme, isLight) {
    const count = Math.round((state.density / 100) * bokeh.length);
    const speedMult = 1 + agentEnergy * 1.5;
    for (let i = 0; i < count; i++) {
      const p = bokeh[i];
      p.y += ((p.vy * speedMult) / height) * dt;
      p.x += ((p.vx + Math.sin(tSec * 0.7 + p.phase) * 8) / width) * dt;
      if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
      if (p.x < -0.05) p.x = 1.05;
      if (p.x > 1.05) p.x = -0.05;

      const px = p.x * width;
      const py = p.y * height;
      const pulse = 0.5 + 0.5 * Math.sin(tSec * 1.5 + p.phase);
      const alpha = (isLight ? 0.24 : 0.22) + pulse * 0.22 + agentEnergy * 0.20;
      const col = p.tone === 0 ? theme.glowA : p.tone === 1 ? theme.glowB : theme.primaryHi;
      ctx.fillStyle = rgba(col, alpha * 0.30);
      ctx.beginPath(); ctx.arc(px, py, p.r * 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(col, alpha);
      ctx.beginPath(); ctx.arc(px, py, p.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawTypingSparks(dt, theme, isLight) {
    if (!typingSparks.length) return;
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    for (let i = typingSparks.length - 1; i >= 0; i--) {
      const sp = typingSparks[i];
      sp.life -= dt * 1.45;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy *= 0.96;
      if (sp.life <= 0) {
        typingSparks.splice(i, 1);
        continue;
      }
      const col = sp.tone === 0 ? theme.primary : sp.tone === 1 ? theme.glowB : theme.primaryHi;
      ctx.fillStyle = rgba(col, sp.life * (isLight ? 0.78 : 0.85));
      ctx.fillText(sp.ch, sp.x, sp.y);
    }
  }

  function needsAnimationFrame(now) {
    if (!state.enabled || document.hidden) return false;
    if (isAgentBusy(now) || shockwave > 0.01 || now < doneToastUntil || typingSparks.length > 0 || isUserTyping(now)) return true;
    return state.animEnabled && !reducedMotion.matches && state.wallpaperId !== 'minimal';
  }

  let lastDraw = 0;
  let lastFrame = performance.now();

  function renderLoop(now) {
    if (!needsAnimationFrame(now)) {
      if (ctx) ctx.clearRect(0, 0, width, height);
      rafId = 0;
      return;
    }

    const targetMs = winFocused ? (typingSparks.length > 0 ? 33 : 50) : 120;
    if (now - lastDraw < targetMs) {
      rafId = requestAnimationFrame(renderLoop);
      return;
    }
    lastDraw = now;

    const dt = Math.min((now - lastFrame) / 1000, 0.08);
    lastFrame = now;
    const tSec = now / 1000;

    scanAgentDom(now);
    const busy = isAgentBusy(now);
    if (busy && !prevBusy) busyStartedAt = now;
    if (prevBusy && !busy) triggerCompletionBurst();
    prevBusy = busy;

    const busyAttr = busy ? '1' : '0';
    if (document.documentElement.getAttribute('data-agy-agent-busy') !== busyAttr) {
      document.documentElement.setAttribute('data-agy-agent-busy', busyAttr);
    }

    agentEnergy += ((busy ? 1 : 0) - agentEnergy) * Math.min(1, dt * 3.2);
    if (typingPulse > 0) typingPulse = Math.max(0, typingPulse - dt * 2.5);
    if (shockwave > 0) shockwave = Math.max(0, shockwave - dt * 0.95);
    if (busy || now < doneToastUntil || isUserTyping(now)) updateIslandState(now);

    if (ctx && !reducedMotion.matches) {
      ctx.clearRect(0, 0, width, height);
      const theme = getActiveTheme();
      const isLight = theme.mode === 'light';
      if (state.animEnabled) {
        const wp = state.wallpaperId;
        if (wp === 'ascii-rain-city') drawAsciiRainCity(dt, theme, isLight);
        else if (wp === 'ascii-snow') drawAsciiSnow(dt, tSec, theme, isLight);
        else if (wp === 'ascii-jellyfish') drawAsciiJellyfish(dt, tSec, theme, isLight);
        else if (wp === 'ascii-lava') drawAsciiLava(dt, theme, isLight);
        else if (wp === 'ascii-koi') drawAsciiKoi(dt, tSec, theme, isLight);
        else if (wp === 'ascii-matrix') drawAsciiMatrix(dt, tSec, theme, isLight);
        else if (wp === 'ascii-stars') drawAsciiStars(dt, theme, isLight);
        else if (wp === 'aurora') drawBokeh(dt, tSec, theme, isLight);
      }

      drawTypingSparks(dt, theme, isLight);

      if (shockwave > 0.01) {
        const wave = Math.sin(shockwave * Math.PI);
        const maxR = Math.max(width, height) * (0.14 + (1 - shockwave) * 0.48);
        ctx.strokeStyle = rgba(theme.primary, wave * (isLight ? 0.34 : 0.44));
        ctx.lineWidth = 2.6 * wave + 0.8;
        ctx.beginPath(); ctx.arc(width * 0.5, height * 0.45, maxR, 0, Math.PI * 2); ctx.stroke();
      }
    }

    rafId = requestAnimationFrame(renderLoop);
  }

  function ensureLoopRunning() {
    if (!rafId && needsAnimationFrame(performance.now())) {
      lastFrame = performance.now();
      lastDraw = 0;
      rafId = requestAnimationFrame(renderLoop);
    }
  }

  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else ensureLoopRunning();
  });

  setInterval(() => {
    if (!document.hidden && state.enabled) {
      scanAgentDom(performance.now());
      updateIslandState(performance.now());
      if (isAgentBusy()) ensureLoopRunning();
    }
  }, 5000);

  /* ---------------------------------------------------------------------------------------------- */
  /* Pure Liquid Glass Dynamic Island (Ambient Only — Idle / Hover / Typing / Thinking / Done)       */
  /* ---------------------------------------------------------------------------------------------- */

  let overlayRoot = null;
  let islandEl = null;
  let islandGlassLayer = null;
  let islandGlass = null;
  let drawerOpen = false;
  let drawerControlsMounted = false;
  let islandHover = false;
  let islandCurW = 112;
  let islandCurH = 25;
  let islandCurR = 13;
  let lastIslandSig = '';
  let lastGeomMode = '';

  const islandW = createSpring(112, (v) => { islandCurW = v; applyIslandGeom(); }, { stiffness: 390, damping: 24 });
  const islandH = createSpring(25, (v) => { islandCurH = v; applyIslandGeom(); }, { stiffness: 390, damping: 24 });
  const islandR = createSpring(13, (v) => { islandCurR = v; applyIslandGeom(); }, { stiffness: 390, damping: 24 });

  function applyIslandGeom() {
    if (!islandEl) return;
    islandEl.style.width = `${islandCurW.toFixed(1)}px`;
    islandEl.style.height = `${islandCurH.toFixed(1)}px`;
    islandEl.style.borderRadius = `${islandCurR.toFixed(1)}px`;
    if (islandGlass) {
      islandGlass.update({
        radius: Math.round(islandCurR),
        refraction: state.refraction,
      });
    }
  }

  function updateIslandState(now = performance.now()) {
    if (!overlayRoot || !islandEl) return;
    const wrap = overlayRoot.querySelector('#agy-lg-island-wrap');
    const visible = state.enabled && state.dynamicIsland;
    if (wrap) wrap.style.display = visible ? 'flex' : 'none';
    if (!visible) return;

    const busy = isAgentBusy(now);
    const typing = !busy && isUserTyping(now);
    const showDone = !busy && !typing && now < doneToastUntil;
    const geomMode = busy
      ? 'busy'
      : typing
        ? 'typing'
        : showDone
          ? 'done'
          : (islandHover ? 'idle-hover' : 'idle');

    if (geomMode !== lastGeomMode) {
      lastGeomMode = geomMode;
      if (geomMode === 'busy') { islandW.set(224); islandH.set(30); islandR.set(15); }
      else if (geomMode === 'typing') { islandW.set(156); islandH.set(27); islandR.set(14); }
      else if (geomMode === 'done') { islandW.set(148); islandH.set(28); islandR.set(14); }
      else if (geomMode === 'idle-hover') { islandW.set(126); islandH.set(27); islandR.set(14); }
      else { islandW.set(112); islandH.set(25); islandR.set(13); }
    }

    islandEl.classList.toggle('is-busy', busy);
    islandEl.classList.toggle('is-typing', typing);
    islandEl.classList.toggle('is-done', showDone);

    const clock = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const titleStr = busy
      ? `Thinking · ${Math.max(0.1, (now - busyStartedAt) / 1000).toFixed(1)}s`
      : typing
        ? 'Typing'
        : showDone
          ? 'Done ✓'
          : 'Idle';

    const sig = `${titleStr}|${clock}|${busy}|${typing}|${showDone}`;
    if (sig === lastIslandSig) return;
    lastIslandSig = sig;

    const titleEl = overlayRoot.querySelector('#agy-lg-island-title');
    const rightEl = overlayRoot.querySelector('#agy-lg-island-right');

    if (titleEl) titleEl.textContent = titleStr;
    if (rightEl) {
      if (busy) rightEl.innerHTML = `<span class="agy-lg-eq"><i></i><i></i><i></i><i></i></span>`;
      else if (typing) rightEl.innerHTML = `<span class="agy-lg-typing-dots"><i></i><i></i><i></i></span>`;
      else rightEl.textContent = clock;
    }
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Lazy-Mounted Liquid Glass Studio Controls                                                       */
  /* ---------------------------------------------------------------------------------------------- */

  const activeControls = [];

  function setDrawerFiltersHidden(hidden) {
    activeControls.forEach((c) => c.setHidden && c.setHidden(hidden));
  }

  function initGlassSwitch(ctrlEl, getVal, onToggle) {
    const input = ctrlEl.querySelector('input');
    const refract = ctrlEl.querySelector('.agy-lg-refract');
    const shadow = ctrlEl.querySelector('.agy-lg-sw-shadow');
    const thumb = ctrlEl.querySelector('.agy-lg-sw-thumb');
    const bleed = 14;
    const glass = createGlass(refract, {
      clip: true, refraction: 10, bezel: 0.9, curvature: 3, chroma: 0.16, specular: 0.72, specularWidth: 1.5, mapScale: 1,
    });

    let x = getVal() ? 1 : 0;
    let v = 0;
    let p = 0;
    const lerp = (a, b, t) => a + (b - a) * t;

    function render() {
      const stretch = Math.min(8, Math.abs(v) * 1.4);
      const w = lerp(32, 46, p) + stretch;
      const h = lerp(22, 32, p) - stretch * 0.18;
      const left = 18 + 20 * x - w / 2;
      const top = 13 - h / 2;
      ctrlEl.style.setProperty('--p', x.toFixed(3));
      glass.update({ x: left + bleed, y: top + bleed, width: w, height: h, radius: h / 2 });
      for (const el of [thumb, shadow]) {
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        el.style.borderRadius = `${h / 2}px`;
        el.style.transform = `translate(${left}px, ${top}px)`;
      }
      thumb.style.opacity = String(1 - p);
      shadow.style.opacity = String(p);
    }

    const xs = createSpring(x, (val, vel) => { x = val; v = vel; render(); }, { stiffness: 420, damping: 30 });
    const ps = createSpring(0, (val) => { p = val; render(); }, { stiffness: 600, damping: 36 });

    input.checked = Boolean(getVal());
    input.addEventListener('pointerdown', () => ps.set(1));
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => input.addEventListener(ev, () => ps.set(0)));
    input.addEventListener('change', () => {
      xs.set(input.checked ? 1 : 0);
      onToggle(input.checked);
    });
    render();

    activeControls.push({
      sync() {
        const next = Boolean(getVal());
        if (input.checked !== next) input.checked = next;
        xs.set(next ? 1 : 0);
      },
      setHidden: (h) => glass.update({ hidden: h }),
    });
  }

  function initGlassSlider(ctrlEl, min, max, getVal, onInput) {
    const input = ctrlEl.querySelector('input');
    const refract = ctrlEl.querySelector('.agy-lg-refract');
    const shadow = ctrlEl.querySelector('.agy-lg-sl-shadow');
    const thumb = ctrlEl.querySelector('.agy-lg-sl-thumb');
    const bleed = 14;
    const glass = createGlass(refract, {
      clip: true, refraction: 6, bezel: 0.9, curvature: 3, chroma: 0.12, specular: 0.72, specularWidth: 1.5, mapScale: 1,
    });

    const norm = (val) => clamp((val - min) / (max - min), 0, 1);
    let t = norm(getVal());
    let v = 0;
    let p = 0;
    const lerp = (a, b, k) => a + (b - a) * k;

    function render() {
      const cw = ctrlEl.clientWidth || 300;
      const stretch = Math.min(8, Math.abs(v) * 1.4);
      const w = lerp(30, 44, p) + stretch;
      const h = lerp(20, 30, p) - stretch * 0.16;
      const cx = 16 + t * (cw - 32);
      const left = cx - w / 2;
      const top = 16 - h / 2;
      ctrlEl.style.setProperty('--t', t.toFixed(4));
      glass.update({ x: left + bleed, y: top + bleed, width: w, height: h, radius: h / 2 });
      for (const el of [thumb, shadow]) {
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        el.style.borderRadius = `${h / 2}px`;
        el.style.transform = `translate(${left}px, ${top}px)`;
      }
      thumb.style.opacity = String(1 - p);
      shadow.style.opacity = String(p);
    }

    const ts = createSpring(t, (val, vel) => { t = val; v = vel; render(); }, { stiffness: 460, damping: 34 });
    const ps = createSpring(0, (val) => { p = val; render(); }, { stiffness: 600, damping: 36 });

    input.min = String(min);
    input.max = String(max);
    input.value = String(getVal());
    input.addEventListener('pointerdown', () => ps.set(1));
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => input.addEventListener(ev, () => ps.set(0)));
    input.addEventListener('input', () => {
      const val = Number(input.value);
      ts.set(norm(val));
      onInput(val);
    });
    new ResizeObserver(render).observe(ctrlEl);
    render();

    activeControls.push({
      sync() {
        const val = getVal();
        input.value = String(val);
        ts.set(norm(val));
      },
      setHidden: (h) => glass.update({ hidden: h }),
    });
  }

  function initGlassSegmented(segEl, getIndex, onSelect) {
    const btns = Array.from(segEl.querySelectorAll('.agy-lg-seg-btn'));
    const refract = segEl.querySelector('.agy-lg-refract');
    const shadow = segEl.querySelector('.agy-lg-lens-shadow');
    const glass = createGlass(refract, {
      clip: true, refraction: 5, bezel: 0.35, curvature: 4, chroma: 0.12, specular: 0.62, mapScale: 1,
    });

    let cur = getIndex();
    function render() {
      const b0 = btns[0];
      const b1 = btns[1];
      if (!b0 || !b1) return;
      const w0 = b0.offsetWidth || 150;
      const w1 = b1.offsetWidth || 150;
      const x = b0.offsetLeft + (b1.offsetLeft - b0.offsetLeft) * cur;
      const w = w0 + (w1 - w0) * cur;
      const y = b0.offsetTop || 4;
      const h = b0.offsetHeight || 34;
      glass.update({ x, y, width: w, height: h, radius: 10 });
      shadow.style.width = `${w}px`;
      shadow.style.height = `${h}px`;
      shadow.style.borderRadius = '10px';
      shadow.style.transform = `translate(${x}px, ${y}px)`;
    }

    const sp = createSpring(cur, (v) => { cur = v; render(); }, { stiffness: 420, damping: 32 });
    btns.forEach((b, i) => {
      b.onclick = () => {
        btns.forEach((x, j) => x.setAttribute('aria-checked', String(j === i)));
        sp.set(i);
        onSelect(i);
      };
    });
    new ResizeObserver(render).observe(segEl);
    render();

    activeControls.push({
      sync() {
        const next = getIndex();
        btns.forEach((x, j) => x.setAttribute('aria-checked', String(j === next)));
        sp.set(next);
      },
      setHidden: (h) => glass.update({ hidden: h }),
    });
  }

  function ensureDrawerControlsMounted() {
    if (drawerControlsMounted || !overlayRoot) return;
    drawerControlsMounted = true;

    initGlassSegmented(
      overlayRoot.querySelector('#agy-lg-mode-seg'),
      () => (getActiveTheme().mode === 'dark' ? 0 : 1),
      (i) => {
        state.followSystem = false;
        state.themeId = i === 0 ? state.lastDarkId : state.lastLightId;
        saveState();
        applyTheme();
      }
    );

    initGlassSlider(overlayRoot.querySelector('#agy-sl-vibrancy'), 0, 100, () => state.vibrancy, (v) => {
      state.vibrancy = Math.round(v);
      saveState();
      applyTheme();
    });
    initGlassSlider(overlayRoot.querySelector('#agy-sl-refract'), 4, 32, () => state.refraction, (v) => {
      state.refraction = Math.round(v);
      saveState();
      applyIslandGeom();
      syncAllControls();
    });
    initGlassSlider(overlayRoot.querySelector('#agy-sl-opacity'), 35, 96, () => Math.round(state.opacity * 100), (v) => {
      state.opacity = v / 100;
      saveState();
      applyTheme();
    });
    initGlassSlider(overlayRoot.querySelector('#agy-sl-density'), 0, 100, () => state.density, (v) => {
      state.density = Math.round(v);
      saveState();
      syncAllControls();
    });

    initGlassSwitch(overlayRoot.querySelector('#agy-sw-enabled'), () => state.enabled, (v) => {
      state.enabled = v;
      saveState();
      applyTheme();
    });
    initGlassSwitch(overlayRoot.querySelector('#agy-sw-island'), () => state.dynamicIsland, (v) => {
      state.dynamicIsland = v;
      saveState();
      updateIslandState(performance.now());
    });
    initGlassSwitch(overlayRoot.querySelector('#agy-sw-typing'), () => state.typingReactive, (v) => {
      state.typingReactive = v;
      saveState();
      applyTheme();
    });
    initGlassSwitch(overlayRoot.querySelector('#agy-sw-anim'), () => state.animEnabled, (v) => {
      state.animEnabled = v;
      saveState();
      applyTheme();
    });
    initGlassSwitch(overlayRoot.querySelector('#agy-sw-reactive'), () => state.agentReactive, (v) => {
      state.agentReactive = v;
      saveState();
      applyTheme();
    });
    initGlassSwitch(overlayRoot.querySelector('#agy-sw-system'), () => state.followSystem, (v) => {
      state.followSystem = v;
      saveState();
      applyTheme();
    });
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Mount Overlay UI                                                                                */
  /* ---------------------------------------------------------------------------------------------- */

  function toggleDrawer(force) {
    drawerOpen = typeof force === 'boolean' ? force : !drawerOpen;
    if (drawerOpen) {
      ensureDrawerControlsMounted();
      setDrawerFiltersHidden(false);
    } else {
      setDrawerFiltersHidden(true);
    }
    syncAllControls();
  }

  function syncAllControls() {
    if (!overlayRoot) return;
    const theme = getActiveTheme();
    const drawer = overlayRoot.querySelector('#agy-lg-drawer');
    const scrim = overlayRoot.querySelector('#agy-lg-scrim');
    if (drawer) drawer.classList.toggle('open', drawerOpen);
    if (scrim) scrim.classList.toggle('open', drawerOpen);
    if (themesBtn) themesBtn.classList.toggle('is-off', !state.enabled);

    if (drawerOpen) activeControls.forEach((c) => c.sync());

    const setLbl = (id, text) => {
      const el = overlayRoot.querySelector(`#${id}`);
      if (el) el.textContent = text;
    };
    setLbl('agy-val-vibrancy', `${state.vibrancy}%`);
    setLbl('agy-val-refract', `${state.refraction}px`);
    setLbl('agy-val-opacity', `${Math.round(state.opacity * 100)}%`);
    setLbl('agy-val-density', `${state.density}%`);

    overlayRoot.querySelectorAll('.agy-lg-theme-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.id === theme.id);
    });
    overlayRoot.querySelectorAll('.agy-lg-wp-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.wp === state.wallpaperId);
    });
  }

  function switchRowHtml(id, label) {
    return `
      <label class="agy-lg-sw-row">
        <span>${label}</span>
        <span class="agy-lg-sw-ctrl" id="${id}">
          <input type="checkbox" role="switch" aria-label="${label}" />
          <span class="agy-lg-sw-track" aria-hidden="true"></span>
          <span class="agy-lg-refract" aria-hidden="true"><span class="agy-lg-sw-fill"></span></span>
          <span class="agy-lg-sw-shadow" aria-hidden="true"></span>
          <span class="agy-lg-sw-thumb" aria-hidden="true"></span>
        </span>
      </label>
    `;
  }

  function sliderRowHtml(id, label, valId, initText) {
    return `
      <div class="agy-lg-sl-row">
        <div class="agy-lg-sl-head"><span>${label}</span><strong id="${valId}">${initText}</strong></div>
        <div class="agy-lg-sl-ctrl" id="${id}">
          <input type="range" aria-label="${label}" />
          <div class="agy-lg-sl-track" aria-hidden="true"><div class="agy-lg-sl-fill"></div></div>
          <div class="agy-lg-refract" aria-hidden="true">
            <div class="agy-lg-sl-track"><div class="agy-lg-sl-fill"></div></div>
          </div>
          <div class="agy-lg-sl-shadow" aria-hidden="true"></div>
          <div class="agy-lg-sl-thumb" aria-hidden="true"></div>
        </div>
      </div>
    `;
  }

  function mountUi() {
    if (!document.body || (overlayRoot && overlayRoot.isConnected)) return;

    overlayRoot = document.createElement('div');
    overlayRoot.id = 'agy-lg-overlay-root';

    const themeCardsHtml = THEMES.map((t) => `
      <button class="agy-lg-theme-card" data-id="${t.id}" type="button">
        <div class="agy-lg-swatch" style="background: linear-gradient(135deg, ${t.swatch[0]} 0%, ${t.swatch[1]} 55%, ${t.swatch[2]} 100%);">
          <span class="agy-lg-badge">${t.mode === 'dark' ? 'Dark' : 'Light'}</span>
        </div>
        <div class="agy-lg-card-title">${t.name}</div>
        <div class="agy-lg-card-sub">${t.subtitle}</div>
      </button>
    `).join('');

    const wpPillsHtml = WALLPAPERS.map((w) => `
      <button class="agy-lg-wp-pill" data-wp="${w.id}" type="button" title="${w.desc}">${w.name}</button>
    `).join('');

    overlayRoot.innerHTML = `
      <div id="agy-lg-island-wrap">
        <div id="agy-lg-island" role="status" aria-live="polite" aria-label="Dynamic Island">
          <div class="agy-lg-island-glass" aria-hidden="true"></div>
          <div class="agy-lg-island-sheen" aria-hidden="true"></div>
          <div class="agy-lg-island-prism" aria-hidden="true"></div>
          <div class="agy-lg-island-compact">
            <div class="agy-lg-island-left">
              <span class="agy-lg-orb"></span>
              <span class="agy-lg-island-title" id="agy-lg-island-title">Idle</span>
            </div>
            <div class="agy-lg-island-right" id="agy-lg-island-right">12:00</div>
          </div>
        </div>
      </div>

      <div id="agy-lg-scrim"></div>

      <aside id="agy-lg-drawer" class="agy-lg-drawer" role="dialog" aria-label="Themes Studio">
        <div class="agy-lg-drawer-head">
          <div>
            <h2>Themes Studio</h2>
            <small>Shortcut: Ctrl + Alt + G</small>
          </div>
          <button class="agy-lg-close-btn" id="agy-lg-close" type="button">✕</button>
        </div>

        <div class="agy-lg-drawer-body">
          <div class="agy-lg-seg" id="agy-lg-mode-seg" role="radiogroup" aria-label="Mode Tema">
            <button class="agy-lg-seg-btn" role="radio" aria-checked="true" type="button">☾ Dark Glass</button>
            <button class="agy-lg-seg-btn" role="radio" aria-checked="false" type="button">☀ Light Glass</button>
            <div class="agy-lg-lens-shadow" aria-hidden="true"></div>
            <div class="agy-lg-refract" aria-hidden="true">
              <span>☾ Dark Glass</span>
              <span>☀ Light Glass</span>
            </div>
          </div>

          <div>
            <div class="agy-lg-sec-label">Color Templates</div>
            <div class="agy-lg-theme-grid">${themeCardsHtml}</div>
          </div>

          <div>
            <div class="agy-lg-sec-label">ASCII & Live Wallpapers</div>
            <div class="agy-lg-wp-grid">${wpPillsHtml}</div>
          </div>

          <div class="agy-lg-box">
            <div class="agy-lg-sec-label" style="margin:0;">Liquid Glass Optics</div>
            ${sliderRowHtml('agy-sl-vibrancy', 'Color Vibrancy', 'agy-val-vibrancy', '75%')}
            ${sliderRowHtml('agy-sl-refract', 'Refraction Bend', 'agy-val-refract', '20px')}
            ${sliderRowHtml('agy-sl-opacity', 'Glass & Text Contrast', 'agy-val-opacity', '78%')}
            ${sliderRowHtml('agy-sl-density', 'Wallpaper Density', 'agy-val-density', '55%')}
          </div>

          <div class="agy-lg-box">
            <div class="agy-lg-sec-label" style="margin:0;">Features</div>
            ${switchRowHtml('agy-sw-enabled', 'Aktifkan Liquid Glass')}
            ${switchRowHtml('agy-sw-island', 'Dynamic Island')}
            ${switchRowHtml('agy-sw-typing', 'Interaksi Mengetik')}
            ${switchRowHtml('agy-sw-anim', 'Live Wallpaper')}
            ${switchRowHtml('agy-sw-reactive', 'Reaksi AI Thinking')}
            ${switchRowHtml('agy-sw-system', 'Auto Dark/Light Ikuti OS')}
          </div>
        </div>
      </aside>
    `;

    document.body.appendChild(overlayRoot);

    islandEl = overlayRoot.querySelector('#agy-lg-island');
    islandGlassLayer = overlayRoot.querySelector('.agy-lg-island-glass');

    // ONLY 1 lightweight SVG filter at startup (Dynamic Island)!
    islandGlass = createGlass(islandGlassLayer, {
      mode: 'backdrop',
      fit: true,
      radius: 13,
      refraction: state.refraction,
      bezel: 0.84,
      curvature: 3,
      chroma: 0.16,
      specular: 0.85,
      specularWidth: 2,
      blur: 2,
      mapScale: 1,
      extraBackdrop: 'saturate(1.7)',
      fallback: 'blur(14px) saturate(1.7)',
    });

    // Subtle hover breath on Dynamic Island (no click popup!)
    islandEl.addEventListener('pointerenter', () => {
      islandHover = true;
      updateIslandState(performance.now());
    });
    islandEl.addEventListener('pointerleave', () => {
      islandHover = false;
      updateIslandState(performance.now());
    });

    overlayRoot.querySelector('#agy-lg-close').onclick = () => toggleDrawer(false);
    overlayRoot.querySelector('#agy-lg-scrim').onclick = () => toggleDrawer(false);

    overlayRoot.querySelectorAll('.agy-lg-theme-card').forEach((card) => {
      card.onclick = () => {
        const chosen = THEMES.find((t) => t.id === card.dataset.id);
        if (!chosen) return;
        state.followSystem = false;
        state.themeId = chosen.id;
        if (chosen.mode === 'dark') state.lastDarkId = chosen.id;
        else state.lastLightId = chosen.id;
        saveState();
        applyTheme();
      };
    });

    overlayRoot.querySelectorAll('.agy-lg-wp-pill').forEach((pill) => {
      pill.onclick = () => {
        state.wallpaperId = pill.dataset.wp;
        saveState();
        applyTheme();
      };
    });

    mountNativeTopbarThemesButton();
    applyIslandGeom();
    syncAllControls();
    updateIslandState(performance.now());
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Apply Theme                                                                                     */
  /* ---------------------------------------------------------------------------------------------- */

  function applyTheme() {
    if (!document.head || !document.body) return;

    if (!overlayStyleEl || !overlayStyleEl.isConnected) {
      overlayStyleEl = document.createElement('style');
      overlayStyleEl.id = 'agy-lg-overlay-style';
      document.head.appendChild(overlayStyleEl);
    }
    if (!themeStyleEl || !themeStyleEl.isConnected) {
      themeStyleEl = document.createElement('style');
      themeStyleEl.id = 'agy-lg-theme-style';
      document.head.appendChild(themeStyleEl);
    }

    const theme = getActiveTheme();
    overlayStyleEl.textContent = buildOverlayCss(theme);
    mountNativeTopbarThemesButton();

    if (!state.enabled) {
      document.documentElement.removeAttribute('data-agy-lg');
      document.documentElement.removeAttribute('data-agy-typing');
      document.body.removeAttribute('data-agy-lg');
      themeStyleEl.textContent = '';
      if (backdropEl) backdropEl.style.display = 'none';
      if (canvasEl) canvasEl.style.display = 'none';
      stopLoop();
      syncAllControls();
      updateIslandState(performance.now());
      return;
    }

    markShellAncestors();
    syncThemeModeClasses(theme.mode);

    document.documentElement.setAttribute('data-agy-lg', '1');
    document.body.setAttribute('data-agy-lg', '1');

    themeStyleEl.textContent = buildWorkspaceThemeCss(theme);
    ensureCanvasLayers();
    updateWebviewCutout();

    if (backdropEl) backdropEl.style.display = 'block';
    if (canvasEl) {
      const showCanvas = state.animEnabled && state.wallpaperId !== 'minimal';
      canvasEl.style.display = showCanvas || shockwave > 0 || typingSparks.length > 0 ? 'block' : 'none';
    }

    // Valid 6-digit hex for Windows Electron titleBarOverlay (avoids black box bug caused by 8-digit #00000000!)
    try {
      globalThis.electronWindow && globalThis.electronWindow.setTitleBarOverlay && globalThis.electronWindow.setTitleBarOverlay({
        color: theme.bg,
        symbolColor: theme.fg,
      });
    } catch {}

    if (needsAnimationFrame(performance.now())) ensureLoopRunning();
    else stopLoop();

    syncAllControls();
    lastIslandSig = '';
    updateIslandState(performance.now());
  }

  /* ---------------------------------------------------------------------------------------------- */
  /* Keyboard Shortcuts & Bootstrap                                                                  */
  /* ---------------------------------------------------------------------------------------------- */

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'g') {
      e.preventDefault();
      toggleDrawer();
    } else if (e.key === 'Escape' && drawerOpen) {
      toggleDrawer(false);
    }
  });

  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.followSystem) applyTheme();
    });
  }

  let observerTimer = 0;
  function bootstrap() {
    if (document.body && document.head) {
      mountUi();
      applyTheme();
      setTimeout(mountNativeTopbarThemesButton, 400);
    }
    const target = document.getElementById('root') || document.body;
    if (!target) return;
    new MutationObserver(() => {
      if (observerTimer) return;
      observerTimer = setTimeout(() => {
        observerTimer = 0;
        if (!overlayRoot || !overlayRoot.isConnected) mountUi();
        mountNativeTopbarThemesButton();
        if (state.enabled) {
          markShellAncestors();
          syncThemeModeClasses(getActiveTheme().mode);
          updateWebviewCutout();
          if (document.documentElement.getAttribute('data-agy-lg') !== '1') applyTheme();
        }
      }, 420);
    }).observe(target, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
