# Antigravity Liquid Glass Pro

Ultra-lightweight **Apple Liquid Glass (iOS 26 / visionOS)** custom theme for the **Antigravity** desktop app — **100% offline/local (0 AI tokens, zero external requests)**, seamlessly integrated topbar `Themes` button, **Pure Liquid Glass Dynamic Island**, **Live Prompt Typing Interaction**, and **7 Interactive ASCII Wallpapers**.

## Features

- **Real Optical Refraction (`liquid-glass-engine.js`)**
  - Uses genuine SVG `feDisplacementMap` optical bending + specular rim highlights + spring physics (`createSpring`), keeping startup overhead minimal (**only 1 SVG filter at startup**, lazy-mounted controls inside Themes Studio, zero heavy workspace `backdrop-filter: blur()`).
- **Native Topbar `Themes` Button (`Ctrl + Alt + G`)**
  - Sits cleanly inside Antigravity's top-right toolbar next to `⋮` and automatically shifts alongside `Restart to Update →` when an update is available.
  - Turning off *Aktifkan Liquid Glass* restores the default UI immediately while keeping the `Themes` button accessible.
- **Pure Liquid Glass Dynamic Island**
  - Compact iPhone-scale translucent glass capsule (`112×25 px` when idle) that adapts to Dark & Light Mode and smoothly morphs with elastic spring physics for **Hover**, **Typing (`• • •`)**, **AI Thinking (`Thinking · 2.4s` + equalizer)**, and **Completion (`Done ✓`)**.
- **Live Prompt Typing Interaction**
  - Typing in the chat/prompt composer activates a subtle luminous composer border pulse, Dynamic Island `Typing` animation, and gentle upward ASCII sparks (`< 0.05 ms` overhead per keystroke, toggleable in Themes Studio).
- **8 Vivid Color Templates (Dark & Light)**
  - *Deep Ocean Glass*, *Apple Intelligence*, *Sequoia Sunset*, *Emerald Aurora*, *visionOS Obsidian*, *Daylight Pearl*, *Sonoma Warm Cream*, and *Sakura Blossom*, plus real-time **Color Vibrancy**, **Refraction Bend**, **Glass & Text Contrast**, and **Wallpaper Density** sliders.
- **7 Live ASCII Wallpapers + Bokeh + Clean Glass**
  - *ASCII Rain City*, *ASCII Koi*, *ASCII Snow*, *ASCII Jellyfish*, *ASCII Lava Lamp*, *ASCII Matrix*, *ASCII Stars*, *Liquid Bokeh*, and *Clean Glass* (`1×` DPR, throttled ~20 FPS, auto-sleeps when hidden or on *Clean Glass*).

## Security & Privacy

- **100% Local & Open Source**: Zero telemetry, zero network calls (`fetch`/`XMLHttpRequest`), zero AI token usage, zero obfuscation.
- **Verified Backup & Restore**: `theme-patcher.cjs` checks Electron's ASAR integrity fuse, verifies SHA-256 hashes before/after patching, and saves a verified backup so you can restore the original app anytime.

## Live Preview (No Patching Required)

On Windows, double-click **`buka-preview.bat`** (requires [Node.js](https://nodejs.org)) to preview the theme interactively in your browser at `http://127.0.0.1:4210/preview.html`.

## Installation

### Windows (One-Click)
1. **Close Antigravity completely.**
2. Make sure [Node.js](https://nodejs.org) is installed.
3. Download/clone this repository and double-click **`pasang-tema.bat`**.
4. Reopen **Antigravity**, then click **`Themes`** in the top-right bar or press **`Ctrl + Alt + G`**.

### macOS / Linux (CLI)
1. Close Antigravity completely.
2. Run:
   ```bash
   node theme-patcher.cjs install
   ```
   *(Or pass a custom path: `node theme-patcher.cjs install "/path/to/app.asar"`)*

## Restore Original Antigravity Theme

1. **Close Antigravity completely.**
2. Windows: double-click **`hapus-tema.bat`** — or via CLI:
   ```bash
   node theme-patcher.cjs restore
   ```

## Credits & Inspiration

- Optical refraction engine based on the **liquid-glass-web** (`liquidglass.dev`) SVG `feDisplacementMap` model.
- Live ASCII wallpaper concepts inspired by [erlttt0/antigravity-ascii-wallpapers](https://github.com/erlttt0/antigravity-ascii-wallpapers).

## License

MIT License — see [LICENSE](./LICENSE).
