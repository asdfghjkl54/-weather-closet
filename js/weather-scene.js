/* ============================================================================
 * Real-Time Animated Weather & Celestial Scene Engine (HTML5 Canvas)
 * - Uses WeatherAstronomy(lat, lon, now) for live Sun & Moon sky coordinates,
 *   true lunar phase rendering (waxing/waning crescent, quarter, gibbous, full),
 *   and dawn/day/dusk/night atmospheric skies.
 * - Renders Apple Weather-inspired particles: rain + splashes, 3-depth snow,
 *   thunder clouds + lightning bolts, yellow-dust haze, clouds, twinkling stars.
 * ============================================================================ */
(function (global) {
  'use strict';

  const scenes = new Map(); // canvas -> state
  let rafId = null;
  let lastTs = 0;

  const REDUCED_MOTION =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getAstronomyForWeather(weather) {
    if (!global.WeatherAstronomy) return null;
    const lat = typeof weather?.lat === 'number' ? weather.lat : 37.5665;
    const lon = typeof weather?.lon === 'number' ? weather.lon : 126.9780;
    const snap = global.WeatherAstronomy.getAstronomySnapshot(lat, lon, new Date());
    if (weather?.forceSkyPhase && snap) {
      const forced = weather.forceSkyPhase;
      return {
        ...snap,
        skyPhase: forced,
        sun: forced === 'night'
          ? { ...snap.sun, isUp: false }
          : forced === 'dusk' || forced === 'dawn'
            ? { ...snap.sun, isUp: true, x: forced === 'dusk' ? 0.82 : 0.18, y: 0.72 }
            : snap.sun,
        moon: forced === 'night'
          ? { ...snap.moon, isUp: true, x: 0.78, y: 0.28 }
          : snap.moon
      };
    }
    return snap;
  }

  function resolveSceneType(weather, astro) {
    if (!weather) return 'sunny';
    const code = Number(weather.weatherCode ?? 0);
    const dust = Number(weather.dust ?? 0);
    const pm10 = Number(weather.pm10 ?? 0);
    const aqi = Number(weather.usAqi ?? 0);

    // 0. Tropical Cyclone (Typhoon / Hurricane / Cyclone / Willy-Willy)
    const pressure = Number(weather.pressureMsl ?? 1013);
    const wind = Number(weather.windSpeed ?? 5);
    const gusts = Number(weather.windGusts ?? 0);
    if (pressure <= 992 || wind >= 62 || (gusts >= 85 && code >= 51)) return 'typhoon';

    // 1. Thunder / Heavy Rain / Rain / Drizzle
    if (code >= 95) return 'thunder';
    if (code === 66 || code === 67) return 'sleet';
    if (code === 75 || code === 85 || code === 86) return 'blizzard';
    if (code >= 71 && code <= 77) return 'snow';
    if (code === 65 || code === 82) return 'heavy-rain';
    if (code >= 51 && code <= 57) return 'drizzle';
    if ((code >= 61 && code <= 64) || (code >= 80 && code <= 81)) return 'rain';
    // 2. Dust / Fog & Mist / Cloudy
    if (dust >= 60 || pm10 >= 145 || aqi >= 150) return 'dust';
    if (code === 45 || code === 48) return 'fog';
    if (code === 3) return 'cloudy';

    // 3. Clear / Partly Cloudy / Sunrise & Sunset / Night
    const skyPhase = weather.forceSkyPhase || astro?.skyPhase || 'day';
    if (skyPhase === 'night') return 'clear-night';
    if (skyPhase === 'dawn') return 'dawn';
    if (skyPhase === 'dusk') return 'dusk';
    if (code === 1 || code === 2) return 'partly-cloudy';
    return code === 0 && (weather.temp ?? 15) >= 30 ? 'heat' : 'sunny';
  }

  function getSkyGradientStops(sceneType, themeMode, skyPhase) {
    if (themeMode === 'editorial') {
      // Rich matte editorial atmospheric skies — high-visibility particles & celestial bodies,
      // zero cliché saturated cyan/sky-blue gradients, cohesive with warm-stone monochrome UI.
      const isNight = skyPhase === 'night';
      const editorialMap = {
        typhoon: ['#111418', '#22272e', '#323942'],
        thunder: ['#13161b', '#262b33'],
        'heavy-rain': isNight ? ['#13171d', '#222831'] : ['#1b2026', '#2f3740'],
        rain: isNight ? ['#161a20', '#262c35'] : ['#222830', '#37404a'],
        drizzle: isNight ? ['#1a1f26', '#2b323c'] : ['#2d343d', '#454f5a'],
        sleet: isNight ? ['#1a2028', '#2c3440'] : ['#2d3540', '#485360'],
        blizzard: isNight ? ['#1e242c', '#313a46'] : ['#323a44', '#505a66'],
        snow: isNight ? ['#1f252d', '#333c48'] : ['#38404a', '#57626e'],
        dust: isNight ? ['#2e261b', '#473a29'] : ['#4e402c', '#766143'],
        fog: isNight ? ['#252a30', '#3a4047'] : ['#495057', '#6c757c'],
        cloudy: isNight ? ['#1b2027', '#2d343e'] : ['#363d44', '#525b63'],
        'partly-cloudy': ['#354043', '#526164'],
        'clear-night': ['#11141b', '#1d222e', '#282f3e'],
        dawn: ['#2a262c', '#5b4342', '#9e6c54'],
        dusk: ['#242029', '#56393b', '#9c5d45'],
        heat: ['#573927', '#865b3d'],
        sunny: isNight ? ['#141820', '#242a36'] : ['#33433f', '#52665f']
      };
      return editorialMap[sceneType] || ['#2a3136', '#434d53'];
    }
    if (themeMode === 'light') {
      const lightMap = {
        typhoon: ['#dcdad4', '#c5c2ba'],
        thunder: ['#e0ded8', '#cbc8c0'],
        'heavy-rain': ['#e5e3dd', '#d2cfc7'],
        rain: ['#eae8e2', '#d9d6ce'],
        drizzle: ['#eeece7', '#dfdcd5'],
        sleet: ['#eae9e5', '#d9d7d1'],
        blizzard: ['#eeeeea', '#dfdfda'],
        snow: ['#f3f2ee', '#e6e4de'],
        dust: ['#f2eadc', '#e2d4bc'],
        fog: ['#f0efe9', '#e2e0d9'],
        cloudy: ['#eeece6', '#e0ddd5'],
        'partly-cloudy': ['#f5f4ef', '#eae7df'],
        'clear-night': ['#e5e4df', '#d7d5ce'],
        dawn: ['#f4eee6', '#eaded2'],
        dusk: ['#f1ebe5', '#e5d8ce'],
        heat: ['#f8f0e4', '#eedcc7'],
        sunny: ['#f7f6f1', '#ece9e1']
      };
      return lightMap[sceneType] || ['#f4f3ee', '#e8e5dc'];
    }
    if (themeMode === 'dark') {
      const darkMap = {
        typhoon: ['#131518', '#1f2226'],
        thunder: ['#15171a', '#22252a'],
        'heavy-rain': ['#17191c', '#25282d'],
        rain: ['#191b1e', '#272a2f'],
        drizzle: ['#1c1e21', '#2a2d32'],
        sleet: ['#1b1e21', '#2a2e33'],
        blizzard: ['#1d2024', '#2c3036'],
        snow: ['#1c1f23', '#2b2f35'],
        dust: ['#25211a', '#352f24'],
        fog: ['#202225', '#303338'],
        cloudy: ['#1c1e21', '#2a2d32'],
        'partly-cloudy': ['#1b1d20', '#292c31'],
        'clear-night': ['#141619', '#212429'],
        dawn: ['#232022', '#372e2b'],
        dusk: ['#221f22', '#382c2a'],
        heat: ['#26201a', '#382d23'],
        sunny: ['#1a1c1f', '#282b30']
      };
      return darkMap[sceneType] || ['#181a1d', '#25282d'];
    }
    // Auto quiet editorial atmospheric tones (no saturated blue gradients)
    const isNight = skyPhase === 'night';
    const autoMap = {
      typhoon: ['#1b1e22', '#2d3238'],
      thunder: ['#1d2024', '#2e333a'],
      'heavy-rain': isNight ? ['#1b1e22', '#2a2e34'] : ['#2b2f34', '#3d4248'],
      rain: isNight ? ['#1e2125', '#2d3137'] : ['#32373c', '#464c52'],
      drizzle: isNight ? ['#212428', '#31353b'] : ['#3d4247', '#53585e'],
      sleet: isNight ? ['#222529', '#33383e'] : ['#3e4348', '#555b62'],
      blizzard: isNight ? ['#25282d', '#373c42'] : ['#44494f', '#5d636a'],
      snow: isNight ? ['#26292e', '#3a3f46'] : ['#4c5157', '#666c73'],
      dust: isNight ? ['#342d23', '#4a4031'] : ['#5c503e', '#7a6b54'],
      fog: isNight ? ['#282b2f', '#3c4046'] : ['#52565a', '#6d7276'],
      cloudy: isNight ? ['#212428', '#33373d'] : ['#45494e', '#5d6268'],
      'partly-cloudy': ['#3a4046', '#545b62'],
      'clear-night': ['#17191d', '#262930'],
      dawn: ['#3c3536', '#69554d', '#9a7a69'],
      dusk: ['#342f33', '#614a46', '#926b5a'],
      heat: ['#6d523b', '#8d6c4e'],
      sunny: ['#31393f', '#4b555c']
    };
    return autoMap[sceneType] || ['#2e3338', '#454b52'];
  }

  function createParticles(sceneType, w, h, compact, skyPhase, windSpeed = 5) {
    const scale = compact ? 0.65 : 1;
    const list = [];
    const wind = Math.max(0, Number(windSpeed ?? 5));

    // 1. Twinkling stars + occasional shooting star on night sky
    if (skyPhase === 'night' && sceneType !== 'thunder' && sceneType !== 'heavy-rain' && sceneType !== 'fog') {
      const starCount = Math.round((sceneType === 'clear-night' ? 48 : 20) * scale);
      for (let i = 0; i < starCount; i++) {
        list.push({
          kind: 'star',
          x: Math.random() * w,
          y: Math.random() * (h * 0.78),
          r: 0.65 + Math.random() * 1.45,
          phase: Math.random() * Math.PI * 2,
          speed: 0.02 + Math.random() * 0.04
        });
      }
    }

    // 2. Rain / Heavy Rain / Drizzle / Thunder / Typhoon / Sleet raindrops
    if (['drizzle', 'rain', 'heavy-rain', 'thunder', 'typhoon', 'sleet'].includes(sceneType)) {
      const baseCount =
        sceneType === 'typhoon' ? 105
          : sceneType === 'thunder' || sceneType === 'heavy-rain' ? 84
            : sceneType === 'drizzle' ? 44
              : sceneType === 'sleet' ? 36
                : 58;
      const count = Math.round(baseCount * scale);
      const speedMul = sceneType === 'typhoon' ? 1.55 : sceneType === 'drizzle' ? 0.55 : sceneType === 'heavy-rain' || sceneType === 'thunder' ? 1.25 : 1;
      for (let i = 0; i < count; i++) {
        const depth = 0.45 + Math.random() * 0.75;
        list.push({
          kind: 'drop',
          x: Math.random() * (w + 60) - 30,
          y: Math.random() * h,
          len: (sceneType === 'drizzle' ? 6 + Math.random() * 7 : 10 + Math.random() * 15) * depth,
          vx: -(1.2 + Math.random() * 1.5 + wind * 0.04) * depth,
          vy: (7.5 + Math.random() * 6) * depth * speedMul,
          alpha: (sceneType === 'drizzle' ? 0.18 : 0.25) + Math.random() * 0.42 * depth,
          width: (sceneType === 'drizzle' ? 0.6 : 0.8) + depth * 0.65
        });
      }
      if (sceneType !== 'drizzle') {
        const splashes = Math.round((sceneType === 'heavy-rain' || sceneType === 'thunder' ? 15 : 10) * scale);
        for (let i = 0; i < splashes; i++) {
          list.push({
            kind: 'splash',
            x: Math.random() * w,
            y: h - 3 - Math.random() * 8,
            r: Math.random() * 6,
            maxR: 5 + Math.random() * 6,
            speed: 0.16 + Math.random() * 0.16
          });
        }
      }
      for (let i = 0; i < Math.round(6 * scale); i++) {
        list.push({
          kind: 'cloud',
          x: Math.random() * (w + 120) - 60,
          y: 6 + Math.random() * (h * 0.28),
          rx: (42 + Math.random() * 54) * scale,
          ry: (16 + Math.random() * 18) * scale,
          vx: 0.14 + Math.random() * 0.18,
          alpha: sceneType === 'thunder' || sceneType === 'heavy-rain' ? 0.3 : 0.2
        });
      }
    }

    // 3. Snow / Blizzard / Sleet snowflakes
    if (sceneType === 'snow' || sceneType === 'blizzard' || sceneType === 'sleet') {
      const count = Math.round((sceneType === 'blizzard' ? 92 : sceneType === 'sleet' ? 38 : 64) * scale);
      const isBliz = sceneType === 'blizzard';
      for (let i = 0; i < count; i++) {
        const depth = 0.4 + Math.random() * 0.9;
        list.push({
          kind: 'flake',
          x: Math.random() * w,
          y: Math.random() * h,
          r: (1.2 + Math.random() * 2.5) * depth,
          vy: (isBliz ? 1.3 + Math.random() * 1.8 : 0.45 + Math.random() * 1.15) * depth,
          vx: isBliz ? -(1.4 + Math.random() * 1.6) * depth : (Math.random() - 0.35) * 0.45 - wind * 0.02,
          phase: Math.random() * Math.PI * 2,
          sway: isBliz ? 0.55 : 0.25 + Math.random() * 0.65,
          alpha: 0.42 + Math.random() * 0.54
        });
      }
    } else if (sceneType === 'dust') {
      const count = Math.round(45 * scale);
      for (let i = 0; i < count; i++) {
        list.push({
          kind: 'dust',
          x: Math.random() * w,
          y: Math.random() * h,
          r: 1 + Math.random() * 2.4,
          vx: 0.4 + Math.random() * 0.9,
          vy: (Math.random() - 0.5) * 0.18,
          alpha: 0.18 + Math.random() * 0.32
        });
      }
      for (let i = 0; i < 4; i++) {
        list.push({
          kind: 'haze',
          x: Math.random() * w,
          y: (h * (i + 0.5)) / 4,
          rx: w * 0.45,
          ry: 24 + Math.random() * 18,
          vx: 0.22 + i * 0.06,
          alpha: 0.14
        });
      }
    } else if (sceneType === 'fog') {
      // Drifting mist / low-visibility fog veil layers
      for (let i = 0; i < Math.round(7 * scale); i++) {
        list.push({
          kind: 'fogband',
          x: Math.random() * (w + 160) - 80,
          y: (h * (i + 0.4)) / Math.max(4, Math.round(7 * scale)),
          rx: (w * 0.38 + Math.random() * w * 0.25),
          ry: (16 + Math.random() * 20) * scale,
          vx: (i % 2 === 0 ? 1 : -1) * (0.12 + Math.random() * 0.14),
          alpha: 0.18 + Math.random() * 0.16
        });
      }
    } else if (sceneType === 'cloudy' || sceneType === 'partly-cloudy') {
      const cCount = sceneType === 'cloudy' ? 9 : 6;
      for (let i = 0; i < Math.round(cCount * scale); i++) {
        list.push({
          kind: 'cloud',
          x: Math.random() * (w + 140) - 70,
          y: 12 + Math.random() * (h * 0.58),
          rx: (44 + Math.random() * 64) * scale,
          ry: (17 + Math.random() * 22) * scale,
          vx: (0.12 + Math.random() * 0.2) * (1 + wind * 0.025),
          alpha: (sceneType === 'cloudy' ? 0.2 : 0.14) + Math.random() * 0.14
        });
      }
    } else if (sceneType === 'sunny' || sceneType === 'heat' || sceneType === 'dawn' || sceneType === 'dusk') {
      for (let i = 0; i < Math.round(4 * scale); i++) {
        list.push({
          kind: 'cloud',
          x: Math.random() * (w + 120) - 60,
          y: 18 + Math.random() * (h * 0.42),
          rx: (38 + Math.random() * 48) * scale,
          ry: (13 + Math.random() * 15) * scale,
          vx: (0.09 + Math.random() * 0.14) * (1 + wind * 0.02),
          alpha: sceneType === 'sunny' ? 0.11 + Math.random() * 0.08 : 0.16 + Math.random() * 0.1
        });
      }
    }

    // 4. Sweeping wind streaks / breeze ribbons when windSpeed >= 15 km/h
    if (wind >= 15) {
      const windCount = Math.round((wind >= 25 ? 11 : 6) * scale);
      for (let i = 0; i < windCount; i++) {
        list.push({
          kind: 'wind',
          x: Math.random() * (w + 120) - 60,
          y: 14 + Math.random() * (h - 28),
          len: (45 + Math.random() * 68) * scale,
          amp: 4 + Math.random() * 6,
          vx: (1.6 + Math.random() * 1.8) * (wind / 18),
          phase: Math.random() * Math.PI * 2,
          alpha: 0.16 + Math.random() * 0.2
        });
      }
    }

    return list;
  }

  function buildLightningBolt(w, h) {
    const startX = w * (0.22 + Math.random() * 0.56);
    const pts = [{ x: startX, y: 0 }];
    let cx = startX;
    let cy = 0;
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      cx += (Math.random() - 0.5) * (w * 0.16);
      cy = (h * 0.72 * i) / steps;
      pts.push({ x: cx, y: cy });
    }
    return pts;
  }

  // Draws mathematically exact Northern-Hemisphere lunar phase disc
  function drawMoonWithPhase(ctx, mx, my, r, moon, isLight, opacity) {
    ctx.save();
    ctx.globalAlpha = opacity;

    // Soft lunar halo
    const glow = ctx.createRadialGradient(mx, my, r * 0.5, mx, my, r * 3.1);
    glow.addColorStop(0, isLight ? 'rgba(59, 130, 246, 0.2)' : 'rgba(226, 232, 240, 0.36)');
    glow.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(mx, my, r * 3.1, 0, Math.PI * 2);
    ctx.fill();

    // Clip to moon disc
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.clip();

    const darkFill = isLight ? 'rgba(71, 85, 105, 0.22)' : 'rgba(15, 23, 42, 0.72)';
    const litFill = isLight ? '#475569' : '#f8fafc';
    const phase = moon.phase ?? 0.25;
    const isWaxing = phase < 0.5;
    const isGibbous = phase > 0.25 && phase < 0.75;
    const rx = Math.abs(Math.cos(phase * 2 * Math.PI)) * r;

    // 1. Base shadowed disc
    ctx.fillStyle = darkFill;
    ctx.fillRect(mx - r - 1, my - r - 1, r * 2 + 2, r * 2 + 2);

    // 2. Lit hemisphere (Right half when waxing, Left half when waning)
    ctx.fillStyle = litFill;
    ctx.beginPath();
    if (isWaxing) {
      ctx.arc(mx, my, r, -Math.PI / 2, Math.PI / 2, false);
    } else {
      ctx.arc(mx, my, r, Math.PI / 2, (3 * Math.PI) / 2, false);
    }
    ctx.closePath();
    ctx.fill();

    // 3. Terminator ellipse (adds light if gibbous, carves shadow if crescent)
    if (rx > 0.3) {
      ctx.fillStyle = isGibbous ? litFill : darkFill;
      ctx.beginPath();
      ctx.ellipse(mx, my, rx, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle lunar rim
    ctx.strokeStyle = isLight ? 'rgba(51, 65, 85, 0.35)' : 'rgba(248, 250, 252, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(mx, my, r - 0.4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawSunOrb(ctx, sx, sy, w, h, sceneType, isLight, now, opacity, isEditorial = false) {
    ctx.save();
    ctx.globalAlpha = opacity;
    const isWarm = sceneType === 'dawn' || sceneType === 'dusk' || sceneType === 'heat';
    const pulse = 1 + Math.sin(now * 0.0012) * 0.04;
    const maxR = Math.min(w, h) * (isWarm ? 0.52 : 0.42) * pulse;
    const sunGrad = ctx.createRadialGradient(sx, sy, 3, sx, sy, maxR);
    if (isLight) {
      sunGrad.addColorStop(0, isWarm ? 'rgba(180, 90, 52, 0.34)' : 'rgba(196, 152, 74, 0.32)');
      sunGrad.addColorStop(0.5, 'rgba(196, 152, 74, 0.1)');
      sunGrad.addColorStop(1, 'rgba(196, 152, 74, 0)');
    } else if (isEditorial) {
      sunGrad.addColorStop(0, isWarm ? 'rgba(244, 178, 128, 0.68)' : 'rgba(246, 224, 168, 0.56)');
      sunGrad.addColorStop(0.42, isWarm ? 'rgba(218, 134, 88, 0.24)' : 'rgba(232, 206, 144, 0.18)');
      sunGrad.addColorStop(1, 'rgba(232, 206, 144, 0)');
    } else {
      sunGrad.addColorStop(0, isWarm ? 'rgba(235, 178, 134, 0.56)' : 'rgba(244, 224, 174, 0.48)');
      sunGrad.addColorStop(0.45, isWarm ? 'rgba(218, 148, 102, 0.18)' : 'rgba(244, 224, 174, 0.14)');
      sunGrad.addColorStop(1, 'rgba(244, 224, 174, 0)');
    }
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = isLight
      ? 'rgba(180, 128, 60, 0.65)'
      : isWarm
        ? 'rgba(255, 226, 198, 0.92)'
        : 'rgba(252, 244, 214, 0.9)';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(7, Math.min(12, h * 0.095)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function resizeCanvas(state) {
    const canvas = state.canvas;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || canvas.clientWidth || 320));
    const h = Math.max(80, Math.round(rect.height || canvas.clientHeight || 160));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (state.w !== w || state.h !== h || state.dpr !== dpr) {
      state.w = w;
      state.h = h;
      state.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      state.particles = createParticles(state.sceneType, w, h, w < 380, state.astro?.skyPhase, state.weather?.windSpeed);
    }
  }

  function drawScene(state, dt, now) {
    resizeCanvas(state);
    // Refresh astronomy coordinates every 60s
    if (now - state.astroUpdatedAt > 60000) {
      state.astro = getAstronomyForWeather(state.weather);
      state.astroUpdatedAt = now;
    }

    const { ctx, w, h, dpr, sceneType, themeMode, astro } = state;
    const skyPhase = state.weather?.forceSkyPhase || astro?.skyPhase || 'day';
    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Multi-stop atmospheric sky gradient
    const stops = getSkyGradientStops(sceneType, themeMode, skyPhase);
    const grad = ctx.createLinearGradient(0, 0, w * 0.28, h);
    stops.forEach((col, i) => {
      grad.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), col);
    });
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const isEditorial = themeMode === 'editorial';
    const isLight = themeMode === 'light';
    const isHeavyCloud = ['typhoon', 'thunder', 'heavy-rain', 'rain', 'drizzle', 'snow', 'blizzard', 'sleet', 'fog'].includes(sceneType);

    // 2. Subtle celestial arc on wide hero banner
    if (astro && w >= 420 && !isHeavyCloud) {
      ctx.save();
      ctx.strokeStyle = isLight ? 'rgba(60, 62, 66, 0.14)' : 'rgba(255, 255, 255, 0.15)';
      ctx.setLineDash([2, 5]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h * 0.85);
      ctx.quadraticCurveTo(w * 0.5, h * 0.06, w * 0.92, h * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Real-time Sun & Moon positioned by user's actual lat/lon & current time
    if (astro) {
      if (astro.sun.isUp) {
        const sx = astro.sun.x * w;
        const sy = astro.sun.y * h;
        const sunOpacity = isHeavyCloud ? 0.24 : sceneType === 'cloudy' ? 0.48 : 0.96;
        drawSunOrb(ctx, sx, sy, w, h, sceneType, isLight, now, sunOpacity, isEditorial);
      }

      if (astro.moon.isUp) {
        const mx = astro.moon.x * w;
        const my = astro.moon.y * h;
        const moonR = Math.max(8, Math.min(13, h * 0.105));
        const moonOpacity =
          skyPhase === 'night'
            ? isHeavyCloud ? 0.42 : 0.94
            : isHeavyCloud ? 0.12 : 0.34;
        drawMoonWithPhase(ctx, mx, my, moonR, astro.moon, isLight, moonOpacity);
      } else if (skyPhase === 'night' && sceneType === 'clear-night') {
        const moonR = Math.max(7, Math.min(11, h * 0.09));
        drawMoonWithPhase(ctx, w * 0.86, h * 0.26, moonR, astro.moon, isLight, 0.4);
      }
    }

    if (sceneType === 'snow' || sceneType === 'blizzard' || sceneType === 'sleet') {
      ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.55)' : 'rgba(246, 245, 241, 0.16)';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.quadraticCurveTo(w * 0.28, h - 15, w * 0.56, h - 7);
      ctx.quadraticCurveTo(w * 0.82, h, w, h - 12);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    // Soft atmospheric visibility veil for Fog / Mist
    if (sceneType === 'fog') {
      const fogWash = ctx.createLinearGradient(0, 0, 0, h);
      fogWash.addColorStop(0, isLight ? 'rgba(255,255,255,0.2)' : 'rgba(240, 239, 234, 0.1)');
      fogWash.addColorStop(1, isLight ? 'rgba(255,255,255,0.46)' : 'rgba(240, 239, 234, 0.3)');
      ctx.fillStyle = fogWash;
      ctx.fillRect(0, 0, w, h);
    }

    // 4. Weather particles (clear, unmistakable visibility at calm pace)
    const step = (dt / 16.67) * (isEditorial ? 0.85 : 0.9);
    for (const p of state.particles) {
      if (p.kind === 'cloud') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.x - p.rx > w + 40) p.x = -p.rx - 30;
        }
        const cloudColor =
          sceneType === 'thunder'
            ? isLight ? `rgba(62, 66, 70, ${p.alpha * 0.5})` : `rgba(14, 17, 22, ${p.alpha + 0.16})`
            : isLight ? `rgba(255, 255, 255, ${Math.min(0.55, p.alpha + 0.25)})` : `rgba(244, 243, 238, ${p.alpha * 0.95})`;
        ctx.fillStyle = cloudColor;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.ellipse(p.x - p.rx * 0.45, p.y + p.ry * 0.2, p.rx * 0.65, p.ry * 0.8, 0, 0, Math.PI * 2);
        ctx.ellipse(p.x + p.rx * 0.45, p.y + p.ry * 0.18, p.rx * 0.6, p.ry * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'drop') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          p.y += p.vy * step;
          if (p.y > h + 20 || p.x < -30) {
            p.x = Math.random() * (w + 60) - 10;
            p.y = -15 - Math.random() * 25;
          }
        }
        ctx.strokeStyle = isLight ? `rgba(52, 56, 62, ${p.alpha * 0.65})` : `rgba(242, 244, 246, ${Math.min(0.85, p.alpha + 0.14)})`;
        ctx.lineWidth = p.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.vx * 1.45, p.y + p.len);
        ctx.stroke();
      } else if (p.kind === 'splash') {
        if (!REDUCED_MOTION) {
          p.r += p.speed * step;
          if (p.r > p.maxR) {
            p.r = 0.5;
            p.x = Math.random() * w;
            p.y = h - 3 - Math.random() * 8;
          }
        }
        const a = Math.max(0, 1 - p.r / p.maxR) * 0.38;
        ctx.strokeStyle = isLight ? `rgba(52, 56, 62, ${a})` : `rgba(242, 244, 246, ${a})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r, p.r * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'flake') {
        if (!REDUCED_MOTION) {
          p.phase += 0.022 * step;
          p.y += p.vy * step;
          p.x += (p.vx + Math.sin(p.phase) * p.sway) * step;
          if (p.y > h + 8) {
            p.y = -6;
            p.x = Math.random() * w;
          }
          if (p.x > w + 8) p.x = -8;
          if (p.x < -8) p.x = w + 8;
        }
        ctx.fillStyle = isLight ? `rgba(74, 78, 84, ${p.alpha * 0.5})` : `rgba(255, 255, 255, ${Math.min(0.95, p.alpha + 0.08)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'dust') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          p.y += p.vy * step;
          if (p.x > w + 6) {
            p.x = -6;
            p.y = Math.random() * h;
          }
        }
        ctx.fillStyle = isLight ? `rgba(143, 102, 52, ${p.alpha * 0.65})` : `rgba(246, 224, 178, ${Math.min(0.85, p.alpha + 0.12)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'haze') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.x - p.rx > w) p.x = -p.rx;
        }
        ctx.fillStyle = isLight ? `rgba(166, 128, 76, ${p.alpha * 0.4})` : `rgba(232, 204, 152, ${p.alpha * 0.85})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'fogband') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.vx > 0 && p.x - p.rx > w + 40) p.x = -p.rx - 20;
          if (p.vx < 0 && p.x + p.rx < -40) p.x = w + p.rx + 20;
        }
        ctx.fillStyle = isLight ? `rgba(255, 255, 255, ${Math.min(0.5, p.alpha + 0.2)})` : `rgba(240, 240, 236, ${Math.min(0.45, p.alpha + 0.08)})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'wind') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          p.phase += 0.035 * step;
          if (p.x - p.len > w + 40) {
            p.x = -p.len - 20;
            p.y = 14 + Math.random() * (h - 28);
          }
        }
        ctx.save();
        ctx.strokeStyle = isLight ? `rgba(58, 62, 68, ${p.alpha * 0.65})` : `rgba(244, 245, 246, ${Math.min(0.8, p.alpha + 0.15)})`;
        ctx.lineWidth = 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.bezierCurveTo(
          p.x + p.len * 0.35,
          p.y - Math.sin(p.phase) * p.amp,
          p.x + p.len * 0.7,
          p.y + Math.cos(p.phase) * p.amp,
          p.x + p.len,
          p.y - 2
        );
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'star') {
        if (!REDUCED_MOTION) p.phase += p.speed * step;
        const a = 0.28 + (Math.sin(p.phase) * 0.5 + 0.5) * 0.62;
        ctx.fillStyle = isLight ? `rgba(52, 56, 62, ${a * 0.45})` : `rgba(250, 249, 244, ${a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Thunder / Typhoon lightning bolt
    if (sceneType === 'thunder' || sceneType === 'typhoon') {
      if (!REDUCED_MOTION) {
        if (now >= state.nextLightningAt) {
          state.lightningAlpha = 0.9;
          state.bolt = buildLightningBolt(w, h);
          state.nextLightningAt = now + 2900 + Math.random() * 3600;
        } else if (state.lightningAlpha > 0) {
          state.lightningAlpha = Math.max(0, state.lightningAlpha - 0.05 * step);
        }
      } else if (!state.bolt) {
        state.bolt = buildLightningBolt(w, h);
        state.lightningAlpha = 0.7;
      }

      if (state.lightningAlpha > 0.02 && state.bolt) {
        ctx.fillStyle = `rgba(246, 245, 241, ${state.lightningAlpha * 0.16})`;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.strokeStyle = `rgba(254, 246, 212, ${state.lightningAlpha})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        state.bolt.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function tick(now) {
    if (document.hidden) {
      rafId = null;
      return;
    }
    const dt = lastTs ? Math.min(50, now - lastTs) : 16.67;
    lastTs = now;

    for (const [canvas, state] of scenes.entries()) {
      if (!canvas.isConnected) {
        scenes.delete(canvas);
        continue;
      }
      if (canvas.offsetParent === null) continue;
      drawScene(state, dt, now);
    }

    if (scenes.size > 0 && !REDUCED_MOTION) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  }

  function ensureRunning() {
    if (REDUCED_MOTION) {
      const now = performance.now();
      for (const state of scenes.values()) {
        if (state.canvas.isConnected && state.canvas.offsetParent !== null) {
          drawScene(state, 16.67, now);
        }
      }
      return;
    }
    if (!rafId && scenes.size > 0 && !document.hidden) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function mount(canvas, weather, themeMode = 'auto') {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const astro = getAstronomyForWeather(weather);
    const sceneType = resolveSceneType(weather, astro);
    const existing = scenes.get(canvas);

    const windBucket = Number(weather?.windSpeed ?? 0) >= 25 ? 2 : Number(weather?.windSpeed ?? 0) >= 15 ? 1 : 0;
    if (
      existing &&
      existing.sceneType === sceneType &&
      existing.themeMode === themeMode &&
      existing.windBucket === windBucket &&
      existing.astro?.skyPhase === astro?.skyPhase
    ) {
      existing.weather = weather;
      existing.astro = astro;
      ensureRunning();
      return;
    }

    const state = {
      canvas,
      ctx,
      weather,
      astro,
      astroUpdatedAt: performance.now(),
      sceneType,
      windBucket,
      themeMode: themeMode || 'auto',
      w: 0,
      h: 0,
      dpr: 1,
      particles: [],
      nextLightningAt: performance.now() + 900 + Math.random() * 1400,
      lightningAlpha: 0,
      bolt: null
    };
    scenes.set(canvas, state);
    resizeCanvas(state);
    drawScene(state, 16.67, performance.now());
    ensureRunning();
  }

  function refreshAll() {
    const now = performance.now();
    for (const state of scenes.values()) {
      if (state.canvas.isConnected && state.canvas.offsetParent !== null) {
        resizeCanvas(state);
        drawScene(state, 16.67, now);
      }
    }
    ensureRunning();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ensureRunning();
    });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => refreshAll());
  }

  global.WeatherScene = {
    resolveSceneType,
    drawMoonWithPhase,
    mount,
    refreshAll
  };
})(window);
