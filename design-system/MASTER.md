# 몇도룩 (MyeotdoLook) Design System — MASTER

> **Single Source of Truth** for the `몇도룩` Weather · Outfit · Wardrobe PWA (`C:\Users\user\AI\weather-widget\`).
> Synthesized from **ui-ux-pro-max** (`Minimalism & Swiss Style` + `Minimalist Monochrome` + WCAG/UX guidelines), **Taste Skill 2.6** (`Switchboard` + `Everyday Workspaces` + `redesign-skill` rules), and calibrated to a **calm, uncluttered, Weather Fit-inspired quiet editorial tone**.
>
> **Target Stack:** Vanilla HTML5 + Pure CSS3 (Custom Properties, zero framework) + Vanilla ES6+ JS + HTML5 Canvas (`weather-scene.js`) + Inline SVG Garments (`garment-illustrations.js`) + PWA (`sw.js`, `manifest.json`) + Scriptable iOS Widget Simulator.

---

## 1. Design Dials & Core Principles

| Dial / Axis | Value | Rule |
|---|---|---|
| **Style Direction** | **Quiet Editorial Monochrome (Weather Fit Calm)** | Serene warm-stone & pure-white surfaces, quiet charcoal ink, delicate `1px` hairlines, uncluttered vertical rhythm so garments and weather data breathe naturally without shouting. |
| **VISUAL_DENSITY** | **6 / 10** (Balanced & Scannable) | Orderly data-rich layout with 8/12/16/24px spacing rhythm; high scannability via quiet tabular rows instead of noisy boxed cards; ≥44px mobile touch targets. |
| **MOTION_INTENSITY** | **2 / 10** (Calm Utilitarian) | Restrained `130ms–170ms cubic-bezier(0.2, 0, 0, 1)` transitions on color/border/opacity only. No bounce, no parallax, no hover card-lift jitter. Full `prefers-reduced-motion: reduce` support (pauses canvas loop & disables transitions). |
| **LAYOUT_VARIANCE** | **6 / 10** (Soft Asymmetric Editorial) | Intentional size hierarchy (featured lead garment + compact supporting garment rack; asymmetric weather masthead; hairline-divided telemetry rail) without chaotic fragmentation. |

### Strict Exclusions (Anti-Patterns Eliminated)
1. **No Cliché Blue Gradients:** Zero sky-blue / navy-blue gradients (`#254a70`, `#275d8c → #1d4163`, `#edf3f9` blue washes).
2. **No Glassmorphism:** Zero `backdrop-filter: blur(...)` across all surfaces, pills, overlays, and modals.
3. **No Uniform Equal-Sized Square Card Grids:** Replace identical `1:1` square lookbook cards and repetitive box-in-box grids with soft asymmetric framing and quiet hairline-divided data rows.
4. **No Structural UI Emojis:** Replace structural emojis (`🌀`, `☀️`, `⏱`, `🥶`, `👌`, `🥵`, `📦`, `🧹`, `✨`, `📋`, `🛍️`, `🔔`) with unified `1.5px` stroke monochrome SVGs (`aria-hidden="true"` when beside text).
5. **No Loud / Flashy Colors:** No neon, no saturated primary reds/blues/purples, no heavy drop shadows, no harsh high-contrast border clutter.

---

## 2. Color System (92% Calm Monochrome + 2 Understated Point Colors)

Inspired by **Weather Fit's serene clarity** and Swiss editorial print:
- **Primary Action & Focus:** Quiet Deep Charcoal (`#1E2022`) — clean, timeless, never loud.
- **Point Color 1 — Muted Sage Pine (`#2E5E4E`, tint `#EFF5F2`):** Calm active/optimal/synced/comfortable indicator.
- **Point Color 2 — Muted Terracotta Clay (`#A65337`, tint `#FAF2EE`):** Gentle thermal/highlight/attention accent without harsh redness.

### Design Tokens (`:root`)
```css
:root {
  /* Calm Monochrome Surfaces (Warm Stone Paper & Matte White) */
  --bg-canvas: #F6F5F1;          /* Primary page ground — serene warm stone */
  --bg-surface: #FFFFFF;         /* Clean quiet sheet */
  --bg-subtle: #EFEDE7;          /* Quiet secondary rail / recessed surface */
  --bg-elevated: #FAF9F6;        /* Soft garment stage / subtle row fill */
  --bg-inverse: #1E2022;         /* Primary CTA / active segmented state / toast */

  /* Quiet Charcoal Ink Scale (All WCAG AA/AAA verified) */
  --ink-primary: #1C1D1F;        /* 16.9:1 on white, 15.6:1 on canvas */
  --ink-secondary: #4D5054;      /* 8.1:1 on white, 7.5:1 on canvas */
  --ink-muted: #6C6F73;          /* 5.0:1 on white, 4.6:1 on canvas */
  --ink-inverse: #F8F7F4;

  /* Delicate Structural Hairlines (Never harsh or busy) */
  --border-hairline: #E6E3DB;    /* Quiet row & table separators */
  --border-medium: #D2CEC3;      /* Inputs & secondary button outlines */
  --border-strong: #1E2022;      /* Active underline / focus rule */

  /* Point Color 1: Muted Sage Pine (Calm Optimal / Verified / Synced) */
  --accent-sage: #2E5E4E;        /* 7.5:1 on white, 6.8:1 on tint */
  --accent-sage-hover: #23493C;
  --accent-sage-tint: #EFF5F2;
  --accent-sage-line: #C5DBD2;

  /* Point Color 2: Muted Terracotta Clay (Warm Highlight / Attention) */
  --accent-clay: #A65337;        /* 5.4:1 on white, 4.9:1 on tint */
  --accent-clay-hover: #8C442C;
  --accent-clay-tint: #FAF2EE;
  --accent-clay-line: #E8C9BC;

  /* Semantic Status (Muted, Calm, High-Contrast) */
  --status-ok: #2E5E4E;
  --status-ok-bg: #EFF5F2;
  --status-ok-line: #C5DBD2;

  --status-warn: #8F5216;        /* 6.2:1 on warn-bg */
  --status-warn-bg: #FBF4EA;
  --status-warn-line: #E9D2B3;

  --status-danger: #A63636;      /* 5.7:1 on danger-bg */
  --status-danger-bg: #FBF0F0;
  --status-danger-line: #E8C1C1;

  /* Soft Tactile Geometry (Weather Fit Calm — Neither Brutalist 0px nor Bubbly Pills) */
  --radius-xs: 4px;              /* Small tags, meters, inline badges */
  --radius-sm: 6px;              /* Inputs, buttons, rows */
  --radius-md: 10px;             /* Main panels, editorial hero, modals */
  --radius-lg: 18px;             /* iOS widget simulator shell only */

  /* Shadows (Ultra-subtle structural hairline only — no heavy drop shadows) */
  --shadow-none: none;
  --shadow-subtle: 0 1px 2px rgba(28, 29, 31, 0.04);
  --shadow-modal: 0 16px 40px rgba(28, 29, 31, 0.14);

  /* Spacing Scale (VISUAL_DENSITY = 6, 4/8px rhythm) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-gutter: clamp(14px, 2.5vw, 28px);

  /* Motion Tokens (MOTION_INTENSITY = 2) */
  --dur-fast: 130ms;
  --dur-base: 170ms;
  --ease-ui: cubic-bezier(0.2, 0, 0, 1);
}
```

---

## 3. Typography System

- **Font Stack:** Local bundled `"Public Sans"` (`css/font.css` + `css/OFL.txt`) + `"Pretendard"`, `"Apple SD Gothic Neo"`, `"Malgun Gothic"`, `system-ui, sans-serif`.
- **Tabular Numerals:** `font-variant-numeric: tabular-nums` enforced on all temperatures, ranges, AQI, PM10/PM2.5, UV, wind, humidity, pressure (`hPa`), probabilities, and clock/date readouts.
- **Calm Hierarchy:** Generous contrast between the hero temperature (`clamp(2.4rem, 4vw, 3.3rem)`, weight `680`, tracking `-0.03em`) and quiet body metadata (`0.84rem–0.88rem`), without loud uppercase eyebrows or decorative numbers.

---

## 4. Layout & Component Architecture

### 4.1 Atmospheric Weather Hero (Weather Fit-Inspired Matte Dark Canvas Plate)
- Uses a **deep matte editorial atmospheric canvas** (wet charcoal-ink for rain, winter pewter-graphite for snow, muted deep sage-slate for clear day, warm terracotta-plum for dusk/dawn, velvet ink for night, ochre-umber for yellow dust) so rain streaks, splashes, snowflakes, stars, clouds, sun glow, and lunar phases are **unmistakably visible at a glance**, with **zero cliché cyan/sky-blue gradients** and **zero `backdrop-filter: blur`**.
- High-contrast warm-ivory typography (`#FAF9F6` / `#FFFFFF`) with solid subtle dark-charcoal metadata pills and clean 60/40 asymmetric telemetry split.

### 4.2 Uncluttered Navigation (`nav.tools`)
- Clean bottom hairline (`1px solid var(--border-hairline)`) with quiet underline tab bar (`2px solid var(--ink-primary)` on active tab). No pill-in-pill clutter.

### 4.3 View 1 — Today's Outfit (`#view-home`)
**Asymmetric 2-Column Workspace (`minmax(0, 1.48fr) minmax(310px, 1fr)`, gap `24px`):**
1. **Left — Visual Lookbook & Layering Board (`#FFFFFF` matte sheet, `1px` hairline border):**
   - **Asymmetric Editorial Lookbook Grid (Zero Uniform Square Cards):**
     - **1st Piece (Lead Garment — Outer or Primary Top):** Featured horizontal/editorial focal tile spanning full top width (`grid-column: 1 / -1`) with a generous portrait garment stage (`148×148px` on left) and calm typographic breakdown on right (category tag, garment name, temp range, style, subtle color bar) — giving immediate Weather Fit-style focal clarity.
     - **Supporting Pieces (2nd–5th items):** Arranged cleanly below in a compact 2-column horizontal rack (`72×84px` portrait stage left + concise metadata right), creating clear hierarchy without identical square tiles.
   - **Quiet Controls:** Minimal segmented TPO switcher, soft recessed fit-tuning strip, single dark-charcoal primary CTA (`오늘 이 코디 입기`), quiet hairline secondary actions.
   - **Commute Time-Slot Strip:** Unified 3-column hairline-divided horizontal strip (`출근 / 낮 / 퇴근`) with subtle top accent border on selected slot (no floating blue cards).
   - **Thermal Feedback Bar:** Flat 3-option row with `1.5px` monochrome SVG icons.

2. **Right — Quiet Swiss Data Ledger (`aside.panel-warm`, `--bg-subtle` rail):**
   - Replaces 10+ nested rounded cards with a **calm, flat, hairline-divided vertical ledger** separated by `1px solid var(--border-hairline)` and quiet section headings.
   - **Calm Cyclone Watch:** Single concise status line when clear (`state-ok`); expands emphasis cleanly only on watch/warning.
   - **Umbrella & Mask Split:** Clean 2-column hairline-divided verdict block with soft semantic text color (no loud pastel fill boxes unless warning/danger).
   - **UV Index Strip:** Minimalist 5px segmented bar (sage → ochre → clay → crimson) with crisp charcoal marker needle.
   - **Outdoor Essentials:** Compact 2-column hairline checklist with monochrome SVG icons.
   - **5-Point Lifestyle & Air Guide:** Clean hairline-divided rows (title + subtle status pill + right-aligned metric + calm 1-line advice).
   - **3-Source API Comparison & 5-Day Forecast:** Hairline-divided tabular strips (active source marked with `2px solid var(--accent-sage)` top rule).
   - **Sun & Moon Row + Inline Widget Preview:** Clean matte framing.

### 4.4 Views 2, 3, 4 & Modals
- Consistent calm monochrome + sage/clay tokens across Closet List, Shopping Match Tester, Calendar/Report, Travel Packing, Widget Simulator (`w-auto-*` updated to serene matte stone/slate/charcoal tones), Settings, and Modals (opaque `rgba(28, 29, 31, 0.48)` backdrop, zero blur).

---

## 5. Verification Checklist
- [ ] Zero `backdrop-filter` / `backdrop-blur` anywhere.
- [ ] Zero cliché blue gradients (`#254a70`, `#275d8c`, `#edf3f9`).
- [ ] Zero uniform equal-sized `1:1` square lookbook grids.
- [ ] Zero structural UI emojis (all replaced with `1.5px` monochrome SVGs).
- [ ] Calm, uncluttered, low-noise visual hierarchy (Weather Fit tone).
- [ ] Desktop (`1280×800`) & Mobile (`390×844`) Playwright verification across all 4 tabs + modals: 0 console errors, 0 horizontal overflow.
