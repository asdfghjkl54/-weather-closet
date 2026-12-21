# 몇도룩 (MyeotdoLook) — Design System Master
> **Atmospheric & Glassmorphism** — Fusion of **Dimension (`DESIGN.md`)** × **Gradient Weather**

## 1. Visual Identity & Core Direction
- **Full-Bleed Live Atmospheric Canvas:** The entire viewport renders the live weather atmosphere with soft volumetric clouds, angled rain streaks, snow, solar glow, and real-time lunar phases — no boxed header borders cutting off the sky.
- **Dual Weather-Adaptive Surface Modes (`자동 대기` / `다크 글래스`):**
  - **Daytime Atmospheric Pastel Glass (Gradient Weather):** Soft misty glacier blue (rain `#d5e0ec`), calm sage sky (clear `#cfd9cd`), dusty mauve-lavender (overcast `#ebd6e2`), warm sand-apricot (partly cloudy `#f3e8db`) with translucent frosted cards (`rgba(255, 255, 255, 0.58)` + `backdrop-filter: blur(22px) saturate(145%)` + `1px` crisp white hairline).
  - **Dusk / Night / Dark Glass (`DESIGN.md` Dimension Tokens):** Deep matte `#0a0a0a` void canvas with dusk amber-to-cobalt / violet (`#6b62f2`) horizon wash, `#161616` elevated chrome, `rgba(212, 212, 212, 0.08)` frosted glass cards, `#ededed` Bone body ink, `#ffffff` inverted White Pill CTAs.

## 2. Typography & Geometry (`DESIGN.md`)
- **Primary Display & UI:** `DM Sans` (fallback: `Public Sans`, `Pretendard`, `Apple SD Gothic Neo`). Hero temperature uses **weight 500** (`-0.045em` tight tracking) for whisper-weight geometric clarity.
- **Section Headings:** `Geist` (500–600, `-0.02em` tracking).
- **Radii:** `9999px` full pills (buttons, floating nav, location pill, badges, segmented toggles), `24px` main frosted cards, `14–18px` inner glass tiles, `10px` form controls.

## 3. Signature Components
1. **Centered Frosted Location Pill (`서울 ✎`)** + circular `38px` frosted utility buttons (GPS, Refresh, Auto/Dark Glass toggle).
2. **Open-Air Atmospheric Hero:** Centered weather SVG glyph, giant weight-500 temperature, condition & feels-like line, and frosted telemetry bar.
3. **Detached Floating Frosted Pill Navigation:** Fixed `18px` above the viewport bottom edge (`9999px` pill, weather-tinted frosted blur, active crisp white inner pill).
4. **Smooth Hourly Curve & 5-Day Range Pill Rows:** Continuous SVG bezier temperature curve above commute slots + horizontal min–max temperature range bars for 5-day forecast.
5. **Asymmetric Editorial Lookbook:** Full-width lead garment card paired with 2-column compact rack below, rendered inside frosted inner tiles.
