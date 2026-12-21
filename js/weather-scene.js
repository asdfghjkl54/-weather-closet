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
    return global.WeatherAstronomy.getAstronomySnapshot(lat, lon, new Date());
  }

  function resolveSceneType(weather, astro) {
    if (!weather) return 'sunny';
    const code = Number(weather.weatherCode ?? 0);
    const dust = Number(weather.dust ?? 0);
    const pm10 = Number(weather.pm10 ?? 0);
    const aqi = Number(weather.usAqi ?? 0);

    if (code >= 95) return 'thunder';
    if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) return 'snow';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if (dust >= 60 || pm10 >= 145 || aqi >= 150) return 'dust';
    if (code === 3 || code === 45 || code === 48) return 'cloudy';

    const skyPhase = astro?.skyPhase || 'day';
    if (skyPhase === 'night') return 'clear-night';
    if (skyPhase === 'dawn') return 'dawn';
    if (skyPhase === 'dusk') return 'dusk';
    return code === 0 && (weather.temp ?? 15) >= 30 ? 'heat' : 'sunny';
  }

  function getSkyGradientColors(sceneType, themeMode, skyPhase) {
    if (themeMode === 'light') {
      const lightMap = {
        thunder: ['#cbd5e1', '#94a3b8'],
        rain: ['#dce5ee', '#b9c9d8'],
        snow: ['#e2ebf5', '#cbd8e6'],
        dust: ['#efe3ce', '#d9c5a0'],
        cloudy: ['#e6ecf2', '#cfd9e3'],
        'clear-night': ['#d8e2f3', '#b9c8e3'],
        dawn: ['#f6dfd2', '#d7e2f2'],
        dusk: ['#eed8cf', '#c6d1e8'],
        heat: ['#fbf0dc', '#f2d9b1'],
        sunny: ['#e3f0fb', '#c5dff4']
      };
      return lightMap[sceneType] || ['#eef2f6', '#dbe3ec'];
    }
    if (themeMode === 'dark') {
      const darkMap = {
        thunder: ['#0e131d', '#1c2436'],
        rain: ['#111924', '#1f2c3c'],
        snow: ['#162030', '#253449'],
        dust: ['#292219', '#3d3222'],
        cloudy: ['#171e29', '#273242'],
        'clear-night': ['#0b1324', '#182642'],
        dawn: ['#1d243b', '#4d3230'],
        dusk: ['#191f38', '#4a2b34'],
        heat: ['#261c17', '#3b281c'],
        sunny: ['#132338', '#1e3857']
      };
      return darkMap[sceneType] || ['#141a24', '#212b38'];
    }
    // Auto atmospheric skies (also darkens rain/snow/cloudy slightly at night!)
    const isNight = skyPhase === 'night';
    const autoMap = {
      thunder: ['#121826', '#242e42'],
      rain: isNight ? ['#131d2b', '#233346'] : ['#233244', '#374a5f'],
      snow: isNight ? ['#1e2d42', '#354b66'] : ['#3b506b', '#5d7491'],
      dust: isNight ? ['#3b3022', '#594833'] : ['#6e593d', '#927954'],
      cloudy: isNight ? ['#192536', '#2c3d52'] : ['#3f5368', '#5c7288'],
      'clear-night': ['#0d1830', '#1d335a'],
      dawn: ['#344a72', '#c87e58'],
      dusk: ['#24335e', '#b9644d'],
      heat: ['#c77b2e', '#2e6ea6'],
      sunny: ['#25639a', '#4b8bc4']
    };
    return autoMap[sceneType] || ['#25639a', '#3d74a8'];
  }

  function createParticles(sceneType, w, h, compact, skyPhase) {
    const scale = compact ? 0.65 : 1;
    const list = [];

    // Add background twinkling stars when night sky is visible
    if (skyPhase === 'night' && sceneType !== 'thunder') {
      const starCount = Math.round((sceneType === 'clear-night' ? 42 : 18) * scale);
      for (let i = 0; i < starCount; i++) {
        list.push({
          kind: 'star',
          x: Math.random() * w,
          y: Math.random() * (h * 0.72),
          r: 0.7 + Math.random() * 1.35,
          phase: Math.random() * Math.PI * 2,
          speed: 0.02 + Math.random() * 0.035
        });
      }
    }

    if (sceneType === 'rain' || sceneType === 'thunder') {
      const count = Math.round((sceneType === 'thunder' ? 75 : 58) * scale);
      for (let i = 0; i < count; i++) {
        const depth = 0.45 + Math.random() * 0.75;
        list.push({
          kind: 'drop',
          x: Math.random() * (w + 60) - 30,
          y: Math.random() * h,
          len: (10 + Math.random() * 14) * depth,
          vx: -(1.4 + Math.random() * 1.4) * depth,
          vy: (8 + Math.random() * 6) * depth,
          alpha: 0.25 + Math.random() * 0.45 * depth,
          width: 0.8 + depth * 0.7
        });
      }
      const splashes = Math.round(10 * scale);
      for (let i = 0; i < splashes; i++) {
        list.push({
          kind: 'splash',
          x: Math.random() * w,
          y: h - 3 - Math.random() * 8,
          r: Math.random() * 6,
          maxR: 5 + Math.random() * 6,
          speed: 0.16 + Math.random() * 0.15
        });
      }
      for (let i = 0; i < Math.round(6 * scale); i++) {
        list.push({
          kind: 'cloud',
          x: Math.random() * (w + 120) - 60,
          y: 6 + Math.random() * (h * 0.28),
          rx: (42 + Math.random() * 54) * scale,
          ry: (16 + Math.random() * 18) * scale,
          vx: 0.14 + Math.random() * 0.18,
          alpha: sceneType === 'thunder' ? 0.28 : 0.2
        });
      }
    } else if (sceneType === 'snow') {
      const count = Math.round(64 * scale);
      for (let i = 0; i < count; i++) {
        const depth = 0.4 + Math.random() * 0.9;
        list.push({
          kind: 'flake',
          x: Math.random() * w,
          y: Math.random() * h,
          r: (1.3 + Math.random() * 2.5) * depth,
          vy: (0.45 + Math.random() * 1.15) * depth,
          vx: (Math.random() - 0.35) * 0.45,
          phase: Math.random() * Math.PI * 2,
          sway: 0.25 + Math.random() * 0.65,
          alpha: 0.4 + Math.random() * 0.55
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
    } else if (sceneType === 'cloudy') {
      for (let i = 0; i < Math.round(8 * scale); i++) {
        list.push({
          kind: 'cloud',
          x: Math.random() * (w + 140) - 70,
          y: 12 + Math.random() * (h * 0.55),
          rx: (46 + Math.random() * 64) * scale,
          ry: (18 + Math.random() * 22) * scale,
          vx: 0.12 + Math.random() * 0.2,
          alpha: 0.16 + Math.random() * 0.14
        });
      }
    } else if (sceneType === 'sunny' || sceneType === 'heat' || sceneType === 'dawn' || sceneType === 'dusk') {
      for (let i = 0; i < Math.round(5 * scale); i++) {
        list.push({
          kind: 'cloud',
          x: Math.random() * (w + 120) - 60,
          y: 18 + Math.random() * (h * 0.45),
          rx: (40 + Math.random() * 52) * scale,
          ry: (14 + Math.random() * 16) * scale,
          vx: 0.1 + Math.random() * 0.15,
          alpha: 0.16 + Math.random() * 0.12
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

  function drawSunOrb(ctx, sx, sy, w, h, sceneType, isLight, now, opacity) {
    ctx.save();
    ctx.globalAlpha = opacity;
    const pulse = 1 + Math.sin(now * 0.0014) * 0.06;
    const isWarm = sceneType === 'dawn' || sceneType === 'dusk' || sceneType === 'heat';
    const maxR = Math.min(w, h) * (isWarm ? 0.56 : 0.44) * pulse;
    const sunGrad = ctx.createRadialGradient(sx, sy, 3, sx, sy, maxR);
    if (isLight) {
      sunGrad.addColorStop(0, isWarm ? 'rgba(234, 88, 12, 0.48)' : 'rgba(251, 191, 36, 0.45)');
      sunGrad.addColorStop(0.45, 'rgba(251, 191, 36, 0.16)');
      sunGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    } else {
      sunGrad.addColorStop(0, isWarm ? 'rgba(253, 186, 116, 0.72)' : 'rgba(254, 240, 138, 0.64)');
      sunGrad.addColorStop(0.38, isWarm ? 'rgba(251, 146, 60, 0.28)' : 'rgba(253, 224, 71, 0.22)');
      sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    }
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    // Core sun disc
    ctx.fillStyle = isLight ? 'rgba(245, 158, 11, 0.78)' : isWarm ? 'rgba(255, 237, 213, 0.92)' : 'rgba(254, 249, 195, 0.92)';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(6, Math.min(12, h * 0.09)), 0, Math.PI * 2);
    ctx.fill();

    // Gentle diagonal sunbeams
    ctx.translate(sx, sy);
    ctx.rotate(Math.sin(now * 0.0003) * 0.05);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(0.45);
      ctx.fillStyle = isLight ? 'rgba(251, 191, 36, 0.07)' : 'rgba(255, 255, 255, 0.06)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-11, maxR * 1.25);
      ctx.lineTo(11, maxR * 1.25);
      ctx.closePath();
      ctx.fill();
    }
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
      state.particles = createParticles(state.sceneType, w, h, w < 380, state.astro?.skyPhase);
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
    const skyPhase = astro?.skyPhase || 'day';
    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Sky gradient
    const [c1, c2] = getSkyGradientColors(sceneType, themeMode, skyPhase);
    const grad = ctx.createLinearGradient(0, 0, w * 0.35, h);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const isLight = themeMode === 'light';
    const isHeavyCloud = sceneType === 'thunder' || sceneType === 'rain' || sceneType === 'snow';

    // 2. Subtle celestial arc (like Apple Weather sun/moon sky path) on wide hero banner
    if (astro && w >= 420 && !isHeavyCloud) {
      ctx.save();
      ctx.strokeStyle = isLight ? 'rgba(30, 58, 95, 0.14)' : 'rgba(255, 255, 255, 0.14)';
      ctx.setLineDash([3, 5]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h * 0.85);
      ctx.quadraticCurveTo(w * 0.5, h * 0.02, w * 0.92, h * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Real-time Sun & Moon positioned by user's actual lat/lon & current time
    if (astro) {
      if (astro.sun.isUp) {
        const sx = astro.sun.x * w;
        const sy = astro.sun.y * h;
        const sunOpacity = isHeavyCloud ? 0.25 : sceneType === 'cloudy' ? 0.5 : 1;
        drawSunOrb(ctx, sx, sy, w, h, sceneType, isLight, now, sunOpacity);
      }

      if (astro.moon.isUp) {
        const mx = astro.moon.x * w;
        const my = astro.moon.y * h;
        const moonR = Math.max(8, Math.min(14, h * 0.11));
        const moonOpacity =
          skyPhase === 'night'
            ? isHeavyCloud ? 0.45 : 0.96
            : isHeavyCloud ? 0.12 : 0.38; // Subtle daytime moon when above horizon!
        drawMoonWithPhase(ctx, mx, my, moonR, astro.moon, isLight, moonOpacity);
      } else if (skyPhase === 'night' && sceneType === 'clear-night') {
        // If moon is currently below horizon at night, show a subtle faint phase reference high right
        const moonR = Math.max(7, Math.min(11, h * 0.09));
        drawMoonWithPhase(ctx, w * 0.86, h * 0.26, moonR, astro.moon, isLight, 0.32);
      }
    }

    if (sceneType === 'snow') {
      ctx.fillStyle = isLight ? 'rgba(255,255,255,0.55)' : 'rgba(241, 245, 249, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.quadraticCurveTo(w * 0.28, h - 16, w * 0.56, h - 7);
      ctx.quadraticCurveTo(w * 0.82, h, w, h - 13);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Weather particles
    const step = dt / 16.67;
    for (const p of state.particles) {
      if (p.kind === 'cloud') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.x - p.rx > w + 40) p.x = -p.rx - 30;
        }
        const cloudColor =
          sceneType === 'thunder'
            ? isLight ? `rgba(51, 65, 85, ${p.alpha})` : `rgba(15, 23, 42, ${p.alpha + 0.14})`
            : isLight ? `rgba(255, 255, 255, ${p.alpha + 0.35})` : `rgba(241, 245, 249, ${p.alpha})`;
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
        ctx.strokeStyle = isLight ? `rgba(30, 64, 110, ${p.alpha})` : `rgba(219, 234, 254, ${p.alpha})`;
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
        const a = Math.max(0, 1 - p.r / p.maxR) * 0.32;
        ctx.strokeStyle = isLight ? `rgba(30, 64, 110, ${a})` : `rgba(224, 242, 254, ${a})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r, p.r * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'flake') {
        if (!REDUCED_MOTION) {
          p.phase += 0.024 * step;
          p.y += p.vy * step;
          p.x += (p.vx + Math.sin(p.phase) * p.sway) * step;
          if (p.y > h + 8) {
            p.y = -6;
            p.x = Math.random() * w;
          }
          if (p.x > w + 8) p.x = -8;
          if (p.x < -8) p.x = w + 8;
        }
        ctx.fillStyle = isLight ? `rgba(51, 82, 118, ${p.alpha * 0.55})` : `rgba(255, 255, 255, ${p.alpha})`;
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
        ctx.fillStyle = isLight ? `rgba(146, 98, 42, ${p.alpha})` : `rgba(253, 230, 178, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'haze') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.x - p.rx > w) p.x = -p.rx;
        }
        ctx.fillStyle = isLight ? `rgba(180, 130, 62, ${p.alpha * 0.7})` : `rgba(245, 214, 152, ${p.alpha})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'star') {
        if (!REDUCED_MOTION) p.phase += p.speed * step;
        const a = 0.25 + (Math.sin(p.phase) * 0.5 + 0.5) * 0.65;
        ctx.fillStyle = isLight ? `rgba(30, 58, 95, ${a * 0.45})` : `rgba(248, 250, 252, ${a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Thunder lightning flash & bolt
    if (sceneType === 'thunder') {
      if (!REDUCED_MOTION) {
        if (now >= state.nextLightningAt) {
          state.lightningAlpha = 1;
          state.bolt = buildLightningBolt(w, h);
          state.nextLightningAt = now + 2600 + Math.random() * 3400;
        } else if (state.lightningAlpha > 0) {
          state.lightningAlpha = Math.max(0, state.lightningAlpha - 0.055 * step);
        }
      } else if (!state.bolt) {
        state.bolt = buildLightningBolt(w, h);
        state.lightningAlpha = 0.75;
      }

      if (state.lightningAlpha > 0.02 && state.bolt) {
        ctx.fillStyle = `rgba(224, 242, 254, ${state.lightningAlpha * 0.22})`;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.strokeStyle = `rgba(254, 249, 195, ${state.lightningAlpha})`;
        ctx.lineWidth = 2.4;
        ctx.shadowColor = 'rgba(186, 230, 253, 0.95)';
        ctx.shadowBlur = 12;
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

    if (
      existing &&
      existing.sceneType === sceneType &&
      existing.themeMode === themeMode &&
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
