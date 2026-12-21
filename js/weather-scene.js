/* ============================================================================
 * Real-Time Atmospheric & Celestial Weather Scene Engine (HTML5 Canvas)
 * - Blends Gradient Weather's airy, full-bleed volumetric sky canvas with
 *   Dimension's (DESIGN.md) dusk-lit dark frosted glass horizon.
 * - Uses WeatherAstronomy(lat, lon, now) for live Sun & Moon sky coordinates,
 *   true lunar phase rendering, and dawn/day/dusk/night atmospheric skies.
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

    const pressure = Number(weather.pressureMsl ?? 1013);
    const wind = Number(weather.windSpeed ?? 5);
    const gusts = Number(weather.windGusts ?? 0);
    if (pressure <= 992 || wind >= 62 || (gusts >= 85 && code >= 51)) return 'typhoon';

    if (code >= 95) return 'thunder';
    if (code === 66 || code === 67) return 'sleet';
    if (code === 75 || code === 85 || code === 86) return 'blizzard';
    if (code >= 71 && code <= 77) return 'snow';
    if (code === 65 || code === 82) return 'heavy-rain';
    if (code >= 51 && code <= 57) return 'drizzle';
    if ((code >= 61 && code <= 64) || (code >= 80 && code <= 81)) return 'rain';
    if (dust >= 60 || pm10 >= 145 || aqi >= 150) return 'dust';
    if (code === 45 || code === 48) return 'fog';
    if (code === 3) return 'cloudy';

    const skyPhase = weather.forceSkyPhase || astro?.skyPhase || 'day';
    if (skyPhase === 'night') return 'clear-night';
    if (skyPhase === 'dawn') return 'dawn';
    if (skyPhase === 'dusk') return 'dusk';
    if (code === 1 || code === 2) return 'partly-cloudy';
    return code === 0 && (weather.temp ?? 15) >= 30 ? 'heat' : 'sunny';
  }

  /**
   * Computes full-bleed atmospheric theme metadata for the page shell.
   * prefMode: 'auto' (weather-adaptive light day / dusk dark night) | 'dark' (Dimension Dusk Glass)
   */
  function getAtmosphereSpec(weather, prefMode = 'auto') {
    const astro = getAstronomyForWeather(weather);
    const sceneType = resolveSceneType(weather, astro);
    const skyPhase = weather?.forceSkyPhase || astro?.skyPhase || 'day';

    const isDark =
      prefMode === 'dark' ||
      sceneType === 'clear-night' ||
      sceneType === 'thunder' ||
      sceneType === 'typhoon' ||
      sceneType === 'dusk' ||
      sceneType === 'dawn' ||
      skyPhase === 'night';

    if (isDark) {
      const darkSpecs = {
        dawn: {
          theme: 'dark',
          sceneType,
          pageBg: 'linear-gradient(165deg, #1b1520 0%, #2a202c 38%, #141720 75%, #0a0a0a 100%)',
          heroGlow: 'radial-gradient(ellipse 85% 58% at 50% 0%, rgba(235, 138, 92, 0.28) 0%, rgba(107, 98, 242, 0.18) 48%, rgba(10, 10, 10, 0) 80%)',
          navBg: 'rgba(22, 22, 26, 0.78)',
          navBorder: 'rgba(229, 229, 229, 0.16)',
          accent: '#f0a278',
          themeColor: '#1b1520'
        },
        dusk: {
          theme: 'dark',
          sceneType,
          pageBg: 'linear-gradient(165deg, #18131d 0%, #281c29 36%, #131826 72%, #0a0a0a 100%)',
          heroGlow: 'radial-gradient(ellipse 90% 60% at 50% 0%, rgba(226, 120, 82, 0.3) 0%, rgba(72, 104, 214, 0.22) 52%, rgba(10, 10, 10, 0) 82%)',
          navBg: 'rgba(22, 22, 26, 0.78)',
          navBorder: 'rgba(229, 229, 229, 0.16)',
          accent: '#e69773',
          themeColor: '#18131d'
        },
        thunder: {
          theme: 'dark',
          sceneType,
          pageBg: 'linear-gradient(180deg, #0d1018 0%, #141925 45%, #0a0a0d 100%)',
          heroGlow: 'radial-gradient(ellipse 80% 55% at 50% 0%, rgba(107, 98, 242, 0.24) 0%, rgba(10, 10, 10, 0) 75%)',
          navBg: 'rgba(20, 22, 28, 0.82)',
          navBorder: 'rgba(229, 229, 229, 0.15)',
          accent: '#8f88f8',
          themeColor: '#0d1018'
        },
        typhoon: {
          theme: 'dark',
          sceneType,
          pageBg: 'linear-gradient(180deg, #0b0e14 0%, #151c26 45%, #0a0a0c 100%)',
          heroGlow: 'radial-gradient(ellipse 85% 55% at 50% 0%, rgba(107, 98, 242, 0.22) 0%, rgba(10, 10, 10, 0) 75%)',
          navBg: 'rgba(18, 20, 26, 0.84)',
          navBorder: 'rgba(229, 229, 229, 0.16)',
          accent: '#8f88f8',
          themeColor: '#0b0e14'
        }
      };
      return darkSpecs[sceneType] || {
        theme: 'dark',
        sceneType,
        pageBg: 'linear-gradient(180deg, #0e1017 0%, #11131a 40%, #0a0a0a 100%)',
        heroGlow: 'radial-gradient(ellipse 82% 54% at 50% 0%, rgba(107, 98, 242, 0.2) 0%, rgba(10, 10, 10, 0) 74%)',
        navBg: 'rgba(22, 22, 22, 0.78)',
        navBorder: 'rgba(229, 229, 229, 0.16)',
        accent: '#8f88f8',
        themeColor: '#0e1017'
      };
    }

    // Light Atmospheric Palettes — directly inspired by Gradient Weather app
    const lightSpecs = {
      rain: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #d5e0ec 0%, #dfe7f0 46%, #e7edf4 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(132, 174, 224, 0.28) 0%, rgba(213, 224, 236, 0) 75%)',
        navBg: 'rgba(195, 214, 236, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.65)',
        accent: '#2c6fc4',
        themeColor: '#d5e0ec'
      },
      'heavy-rain': {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #cad6e4 0%, #d7e1ec 46%, #e2e8f0 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(106, 146, 198, 0.3) 0%, rgba(202, 214, 228, 0) 75%)',
        navBg: 'rgba(184, 204, 228, 0.78)',
        navBorder: 'rgba(255, 255, 255, 0.62)',
        accent: '#245ea8',
        themeColor: '#cad6e4'
      },
      drizzle: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #d9e2ec 0%, #e3eaf2 46%, #ebf0f5 100%)',
        heroGlow: 'radial-gradient(ellipse 80% 50% at 50% 0%, rgba(148, 184, 222, 0.24) 0%, rgba(217, 226, 236, 0) 74%)',
        navBg: 'rgba(202, 218, 236, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.68)',
        accent: '#3474c6',
        themeColor: '#d9e2ec'
      },
      cloudy: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #ebd6e2 0%, #efe0e9 46%, #f4eaf0 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(218, 166, 196, 0.26) 0%, rgba(235, 214, 226, 0) 75%)',
        navBg: 'rgba(222, 184, 206, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.66)',
        accent: '#9c3e6f',
        themeColor: '#ebd6e2'
      },
      'partly-cloudy': {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #f3e8db 0%, #f6efe5 48%, #f8f4ee 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(238, 196, 146, 0.28) 0%, rgba(243, 232, 219, 0) 75%)',
        navBg: 'rgba(228, 210, 192, 0.74)',
        navBorder: 'rgba(255, 255, 255, 0.7)',
        accent: '#b66828',
        themeColor: '#f3e8db'
      },
      sunny: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #cfd9cd 0%, #dae2d8 48%, #e4eae2 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(235, 198, 128, 0.26) 0%, rgba(207, 217, 205, 0) 75%)',
        navBg: 'rgba(182, 198, 179, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.66)',
        accent: '#2e6b54',
        themeColor: '#cfd9cd'
      },
      heat: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #f3dfd0 0%, #f7e9de 48%, #fbf3ec 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(242, 152, 86, 0.3) 0%, rgba(243, 223, 208, 0) 75%)',
        navBg: 'rgba(228, 188, 166, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.66)',
        accent: '#c45828',
        themeColor: '#f3dfd0'
      },
      snow: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #dce4ee 0%, #e6ecf4 48%, #eff3f8 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(182, 206, 232, 0.3) 0%, rgba(220, 228, 238, 0) 75%)',
        navBg: 'rgba(204, 218, 234, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.72)',
        accent: '#3b6d9e',
        themeColor: '#dce4ee'
      },
      blizzard: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #d2dce8 0%, #dfe6f0 48%, #eaf0f6 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(164, 192, 224, 0.3) 0%, rgba(210, 220, 232, 0) 75%)',
        navBg: 'rgba(194, 209, 228, 0.78)',
        navBorder: 'rgba(255, 255, 255, 0.7)',
        accent: '#35608f',
        themeColor: '#d2dce8'
      },
      sleet: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #d4dee8 0%, #e0e8f0 48%, #eaf0f5 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(158, 188, 220, 0.28) 0%, rgba(212, 222, 232, 0) 75%)',
        navBg: 'rgba(196, 212, 228, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.68)',
        accent: '#3268a4',
        themeColor: '#d4dee8'
      },
      dust: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #e9dcc7 0%, #f0e6d6 48%, #f6efe3 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(212, 168, 102, 0.32) 0%, rgba(233, 220, 199, 0) 75%)',
        navBg: 'rgba(222, 202, 174, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.64)',
        accent: '#9c6322',
        themeColor: '#e9dcc7'
      },
      fog: {
        theme: 'light',
        sceneType,
        pageBg: 'linear-gradient(180deg, #e0e4e6 0%, #e9ecee 48%, #f1f3f4 100%)',
        heroGlow: 'radial-gradient(ellipse 85% 52% at 50% 0%, rgba(255, 255, 255, 0.45) 0%, rgba(224, 228, 230, 0) 75%)',
        navBg: 'rgba(206, 212, 216, 0.76)',
        navBorder: 'rgba(255, 255, 255, 0.7)',
        accent: '#4a5562',
        themeColor: '#e0e4e6'
      }
    };

    return lightSpecs[sceneType] || lightSpecs.sunny;
  }

  function getSkyGradientStops(sceneType, themeMode, skyPhase) {
    if (themeMode === 'atmospheric-light') {
      // Transparent canvas over the CSS page gradient — only atmospheric clouds/particles/celestial render!
      return null;
    }
    if (themeMode === 'atmospheric-dark') {
      return null;
    }
    if (themeMode === 'light') {
      const lightMap = {
        typhoon: ['#cfd8e4', '#dee5ef'],
        thunder: ['#d4dce8', '#e2e8f1'],
        'heavy-rain': ['#cbd8e6', '#dce5f0'],
        rain: ['#d5e0ec', '#e5ecf4'],
        drizzle: ['#d9e2ec', '#e9eff6'],
        sleet: ['#d4dee8', '#e6edf4'],
        blizzard: ['#d4dee8', '#e7edf5'],
        snow: ['#dce4ee', '#edf1f7'],
        dust: ['#eadcc7', '#f5ede0'],
        fog: ['#e0e4e6', '#eff1f2'],
        cloudy: ['#ebd6e2', '#f3e7ee'],
        'partly-cloudy': ['#f3e8db', '#f8f2ea'],
        'clear-night': ['#d6dcea', '#e6eaf3'],
        dawn: ['#f4e4dc', '#f9eee8'],
        dusk: ['#eedbe2', '#f5e8ed'],
        heat: ['#f4dfd0', '#faf0e8'],
        sunny: ['#cfd9cd', '#e2e9e0']
      };
      return lightMap[sceneType] || ['#cfd9cd', '#e2e9e0'];
    }
    if (themeMode === 'dark') {
      const darkMap = {
        typhoon: ['#0c0f16', '#171d28'],
        thunder: ['#0e111a', '#181e2c'],
        'heavy-rain': ['#0f131b', '#1b2230'],
        rain: ['#11151e', '#1e2634'],
        drizzle: ['#131720', '#212936'],
        sleet: ['#121720', '#202836'],
        blizzard: ['#141922', '#232c3b'],
        snow: ['#151a24', '#252e3d'],
        dust: ['#1c1812', '#2c251b'],
        fog: ['#17191d', '#262a30'],
        cloudy: ['#18151d', '#282230'],
        'partly-cloudy': ['#16181f', '#242834'],
        'clear-night': ['#0a0d14', '#161b29'],
        dawn: ['#1b141e', '#3a2730', '#633c36'],
        dusk: ['#17121c', '#36232e', '#5d3735'],
        heat: ['#221812', '#38261b'],
        sunny: ['#121817', '#1f2b28']
      };
      return darkMap[sceneType] || ['#12141a', '#1d2029'];
    }
    // Auto widget atmospheric tones
    const isNight = skyPhase === 'night';
    const autoMap = {
      typhoon: ['#0d1018', '#1b2230'],
      thunder: ['#10131e', '#1f2538'],
      'heavy-rain': isNight ? ['#10141d', '#1e2534'] : ['#243347', '#384c66'],
      rain: isNight ? ['#121620', '#21293a'] : ['#2b3c52', '#425975'],
      drizzle: isNight ? ['#151a24', '#262f40'] : ['#34465c', '#4d6580'],
      sleet: isNight ? ['#141a24', '#253042'] : ['#354658', '#50667d'],
      blizzard: isNight ? ['#181e28', '#2a3446'] : ['#3e4e60', '#5b6f85'],
      snow: isNight ? ['#1a202b', '#2d3748'] : ['#475769', '#677a8f'],
      dust: isNight ? ['#261f16', '#3c3123'] : ['#5b4934', '#7d6649'],
      fog: isNight ? ['#1c2026', '#2e343d'] : ['#49525a', '#68737d'],
      cloudy: isNight ? ['#191721', '#2b2638'] : ['#4e3f4d', '#6e5a6c'],
      'partly-cloudy': ['#36444a', '#53666d'],
      'clear-night': ['#0b0e17', '#191f33'],
      dawn: ['#2a1d28', '#5b3942', '#9c634e'],
      dusk: ['#231926', '#54323f', '#955847'],
      heat: ['#5b3725', '#8b573b'],
      sunny: ['#294039', '#426358']
    };
    return autoMap[sceneType] || ['#212832', '#36414f'];
  }

  function createParticles(sceneType, w, h, compact, skyPhase, windSpeed = 5, isAmbient = false) {
    const scale = compact ? 0.65 : isAmbient ? 1.1 : 1;
    const list = [];
    const wind = Math.max(0, Number(windSpeed ?? 5));
    const cloudMaxY = isAmbient ? Math.min(h * 0.44, 340) : h * 0.56;

    // 1. Twinkling stars on night / dark clear sky
    if (skyPhase === 'night' && !['thunder', 'heavy-rain', 'fog'].includes(sceneType)) {
      const starCount = Math.round((sceneType === 'clear-night' ? 54 : 24) * scale);
      for (let i = 0; i < starCount; i++) {
        list.push({
          kind: 'star',
          x: Math.random() * w,
          y: Math.random() * (isAmbient ? Math.min(h * 0.55, 420) : h * 0.78),
          r: 0.65 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          speed: 0.018 + Math.random() * 0.036
        });
      }
    }

    // 2. Rain / Drizzle / Heavy Rain / Thunder / Typhoon / Sleet
    if (['drizzle', 'rain', 'heavy-rain', 'thunder', 'typhoon', 'sleet'].includes(sceneType)) {
      const baseCount =
        sceneType === 'typhoon' ? 92
          : sceneType === 'thunder' || sceneType === 'heavy-rain' ? 70
            : sceneType === 'drizzle' ? 32
              : sceneType === 'sleet' ? 30
                : 46;
      const count = Math.round(baseCount * scale);
      const speedMul = sceneType === 'typhoon' ? 1.45 : sceneType === 'drizzle' ? 0.55 : sceneType === 'heavy-rain' || sceneType === 'thunder' ? 1.18 : 0.92;
      const rainHeight = isAmbient ? Math.min(h * 0.65, 520) : h;
      for (let i = 0; i < count; i++) {
        const depth = 0.45 + Math.random() * 0.75;
        list.push({
          kind: 'drop',
          x: Math.random() * (w + 60) - 30,
          y: Math.random() * rainHeight,
          maxY: rainHeight,
          len: (sceneType === 'drizzle' ? 8 + Math.random() * 9 : 14 + Math.random() * 18) * depth,
          vx: -(0.7 + Math.random() * 1.1 + wind * 0.03) * depth,
          vy: (6.4 + Math.random() * 5.2) * depth * speedMul,
          alpha: (sceneType === 'drizzle' ? 0.2 : 0.26) + Math.random() * 0.34 * depth,
          width: (sceneType === 'drizzle' ? 0.75 : 0.95) + depth * 0.55
        });
      }
      if (!isAmbient && sceneType !== 'drizzle') {
        const splashes = Math.round((sceneType === 'heavy-rain' || sceneType === 'thunder' ? 12 : 8) * scale);
        for (let i = 0; i < splashes; i++) {
          list.push({
            kind: 'splash',
            x: Math.random() * w,
            y: h - 3 - Math.random() * 8,
            r: Math.random() * 6,
            maxR: 5 + Math.random() * 6,
            speed: 0.15 + Math.random() * 0.14
          });
        }
      }
      // Volumetric rain clouds
      const cloudCount = isAmbient ? 5 : Math.round(5 * scale);
      for (let i = 0; i < cloudCount; i++) {
        list.push({
          kind: 'volcloud',
          x: (w * (i + 0.15)) / cloudCount + (Math.random() - 0.5) * 80,
          y: 28 + Math.random() * (cloudMaxY * 0.78),
          rx: (isAmbient ? 95 + Math.random() * 95 : 46 + Math.random() * 54) * (compact ? 0.7 : 1),
          ry: (isAmbient ? 36 + Math.random() * 34 : 18 + Math.random() * 18) * (compact ? 0.7 : 1),
          vx: 0.08 + Math.random() * 0.12,
          alpha: sceneType === 'thunder' || sceneType === 'heavy-rain' ? 0.36 : 0.32
        });
      }
    }

    // 3. Snow / Blizzard / Sleet
    if (sceneType === 'snow' || sceneType === 'blizzard' || sceneType === 'sleet') {
      const count = Math.round((sceneType === 'blizzard' ? 84 : sceneType === 'sleet' ? 34 : 56) * scale);
      const isBliz = sceneType === 'blizzard';
      const snowH = isAmbient ? Math.min(h * 0.72, 560) : h;
      for (let i = 0; i < count; i++) {
        const depth = 0.4 + Math.random() * 0.9;
        list.push({
          kind: 'flake',
          x: Math.random() * w,
          y: Math.random() * snowH,
          maxY: snowH,
          r: (1.4 + Math.random() * 2.6) * depth,
          vy: (isBliz ? 1.2 + Math.random() * 1.6 : 0.42 + Math.random() * 1.05) * depth,
          vx: isBliz ? -(1.2 + Math.random() * 1.4) * depth : (Math.random() - 0.35) * 0.42 - wind * 0.02,
          phase: Math.random() * Math.PI * 2,
          sway: isBliz ? 0.5 : 0.25 + Math.random() * 0.6,
          alpha: 0.46 + Math.random() * 0.48
        });
      }
    } else if (sceneType === 'dust') {
      const count = Math.round(42 * scale);
      for (let i = 0; i < count; i++) {
        list.push({
          kind: 'dust',
          x: Math.random() * w,
          y: Math.random() * (isAmbient ? Math.min(h * 0.65, 500) : h),
          r: 1.1 + Math.random() * 2.3,
          vx: 0.35 + Math.random() * 0.8,
          vy: (Math.random() - 0.5) * 0.16,
          alpha: 0.18 + Math.random() * 0.28
        });
      }
      for (let i = 0; i < 4; i++) {
        list.push({
          kind: 'haze',
          x: Math.random() * w,
          y: (cloudMaxY * (i + 0.5)) / 4,
          rx: w * 0.42,
          ry: 28 + Math.random() * 22,
          vx: 0.18 + i * 0.05,
          alpha: 0.16
        });
      }
    } else if (sceneType === 'fog') {
      for (let i = 0; i < Math.round(6 * scale); i++) {
        list.push({
          kind: 'fogband',
          x: Math.random() * (w + 160) - 80,
          y: (cloudMaxY * (i + 0.4)) / 6,
          rx: w * 0.36 + Math.random() * w * 0.24,
          ry: (22 + Math.random() * 24) * (compact ? 0.7 : 1),
          vx: (i % 2 === 0 ? 1 : -1) * (0.1 + Math.random() * 0.12),
          alpha: 0.24 + Math.random() * 0.16
        });
      }
    } else if (sceneType === 'cloudy' || sceneType === 'partly-cloudy') {
      // Signature Gradient Weather dreamy puffy volumetric clouds!
      const cCount = isAmbient ? (sceneType === 'cloudy' ? 6 : 4) : Math.round((sceneType === 'cloudy' ? 7 : 5) * scale);
      for (let i = 0; i < cCount; i++) {
        list.push({
          kind: 'volcloud',
          x: (w * (i + 0.2)) / cCount + (Math.random() - 0.5) * 90,
          y: (isAmbient ? 48 : 16) + Math.random() * (cloudMaxY * 0.72),
          rx: (isAmbient ? 110 + Math.random() * 115 : 48 + Math.random() * 58) * (compact ? 0.7 : 1),
          ry: (isAmbient ? 42 + Math.random() * 38 : 19 + Math.random() * 20) * (compact ? 0.7 : 1),
          vx: (0.07 + Math.random() * 0.12) * (1 + wind * 0.02),
          alpha: sceneType === 'cloudy' ? 0.44 : 0.28
        });
      }
    } else if (['sunny', 'heat', 'dawn', 'dusk'].includes(sceneType)) {
      const cCount = isAmbient ? 3 : Math.round(3 * scale);
      for (let i = 0; i < cCount; i++) {
        list.push({
          kind: 'volcloud',
          x: Math.random() * (w + 120) - 60,
          y: (isAmbient ? 42 : 18) + Math.random() * (cloudMaxY * 0.55),
          rx: (isAmbient ? 90 + Math.random() * 80 : 40 + Math.random() * 44) * (compact ? 0.7 : 1),
          ry: (isAmbient ? 30 + Math.random() * 24 : 14 + Math.random() * 14) * (compact ? 0.7 : 1),
          vx: (0.06 + Math.random() * 0.1) * (1 + wind * 0.015),
          alpha: sceneType === 'sunny' ? 0.18 : 0.22
        });
      }
    }

    // 4. Sweeping wind ribbons when windy
    if (wind >= 15) {
      const windCount = Math.round((wind >= 25 ? 9 : 5) * scale);
      for (let i = 0; i < windCount; i++) {
        list.push({
          kind: 'wind',
          x: Math.random() * (w + 120) - 60,
          y: 24 + Math.random() * (cloudMaxY + 40),
          len: (52 + Math.random() * 72) * (compact ? 0.7 : 1),
          amp: 4 + Math.random() * 6,
          vx: (1.5 + Math.random() * 1.6) * (wind / 18),
          phase: Math.random() * Math.PI * 2,
          alpha: 0.14 + Math.random() * 0.16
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
    const maxY = Math.min(h * 0.65, 420);
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      cx += (Math.random() - 0.5) * (w * 0.15);
      cy = (maxY * i) / steps;
      pts.push({ x: cx, y: cy });
    }
    return pts;
  }

  // Soft volumetric layered cloud puff (Gradient Weather style)
  function drawVolumetricCloud(ctx, x, y, rx, ry, alpha, isLight, sceneType) {
    ctx.save();
    const isStorm = sceneType === 'thunder' || sceneType === 'typhoon';
    const puffs = [
      { dx: -rx * 0.44, dy: ry * 0.16, r: rx * 0.48 },
      { dx: rx * 0.44, dy: ry * 0.2, r: rx * 0.44 },
      { dx: -rx * 0.14, dy: -ry * 0.16, r: rx * 0.54 },
      { dx: rx * 0.18, dy: -ry * 0.08, r: rx * 0.5 },
      { dx: 0, dy: ry * 0.12, r: rx * 0.58 }
    ];

    // Subtle soft shadow underside for volumetric depth
    const baseGrad = ctx.createRadialGradient(x, y + ry * 0.25, rx * 0.08, x, y + ry * 0.25, rx * 0.95);
    if (isLight) {
      const shade = sceneType === 'cloudy' ? `rgba(176, 154, 174, ${alpha * 0.42})` : `rgba(148, 166, 188, ${alpha * 0.34})`;
      baseGrad.addColorStop(0, shade);
      baseGrad.addColorStop(1, 'rgba(160, 170, 186, 0)');
    } else {
      baseGrad.addColorStop(0, isStorm ? `rgba(8, 10, 16, ${alpha * 0.65})` : `rgba(140, 152, 182, ${alpha * 0.14})`);
      baseGrad.addColorStop(1, 'rgba(10, 12, 20, 0)');
    }
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    ctx.ellipse(x, y + ry * 0.28, rx * 0.96, ry * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    // Luminous soft radial puffs
    for (const pf of puffs) {
      const px = x + pf.dx;
      const py = y + pf.dy;
      const pr = pf.r;
      const g = ctx.createRadialGradient(px, py - pr * 0.15, pr * 0.06, px, py, pr);
      if (isLight) {
        g.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.84, alpha * 1.45)})`);
        g.addColorStop(0.55, `rgba(252, 250, 252, ${Math.min(0.52, alpha * 0.85)})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      } else if (isStorm) {
        g.addColorStop(0, `rgba(42, 48, 66, ${alpha * 0.55})`);
        g.addColorStop(0.6, `rgba(26, 30, 44, ${alpha * 0.28})`);
        g.addColorStop(1, 'rgba(18, 20, 30, 0)');
      } else {
        g.addColorStop(0, `rgba(232, 236, 248, ${alpha * 0.28})`);
        g.addColorStop(0.58, `rgba(212, 218, 236, ${alpha * 0.14})`);
        g.addColorStop(1, 'rgba(212, 218, 236, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMoonWithPhase(ctx, mx, my, r, moon, isLight, opacity) {
    ctx.save();
    ctx.globalAlpha = opacity;

    const glow = ctx.createRadialGradient(mx, my, r * 0.5, mx, my, r * 3.1);
    glow.addColorStop(0, isLight ? 'rgba(90, 118, 168, 0.2)' : 'rgba(226, 232, 248, 0.34)');
    glow.addColorStop(1, 'rgba(226, 232, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(mx, my, r * 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.clip();

    const darkFill = isLight ? 'rgba(71, 85, 105, 0.22)' : 'rgba(15, 23, 42, 0.72)';
    const litFill = isLight ? '#475569' : '#f8fafc';
    const phase = moon.phase ?? 0.25;
    const isWaxing = phase < 0.5;
    const isGibbous = phase > 0.25 && phase < 0.75;
    const rx = Math.abs(Math.cos(phase * 2 * Math.PI)) * r;

    ctx.fillStyle = darkFill;
    ctx.fillRect(mx - r - 1, my - r - 1, r * 2 + 2, r * 2 + 2);

    ctx.fillStyle = litFill;
    ctx.beginPath();
    if (isWaxing) {
      ctx.arc(mx, my, r, -Math.PI / 2, Math.PI / 2, false);
    } else {
      ctx.arc(mx, my, r, Math.PI / 2, (3 * Math.PI) / 2, false);
    }
    ctx.closePath();
    ctx.fill();

    if (rx > 0.3) {
      ctx.fillStyle = isGibbous ? litFill : darkFill;
      ctx.beginPath();
      ctx.ellipse(mx, my, rx, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = isLight ? 'rgba(51, 65, 85, 0.32)' : 'rgba(248, 250, 252, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(mx, my, r - 0.4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawSunOrb(ctx, sx, sy, w, h, sceneType, isLight, now, opacity, isAmbient = false) {
    ctx.save();
    ctx.globalAlpha = opacity;
    const isWarm = sceneType === 'dawn' || sceneType === 'dusk' || sceneType === 'heat';
    const pulse = 1 + Math.sin(now * 0.0011) * 0.04;
    const baseSize = isAmbient ? Math.min(w, 420) : Math.min(w, h);
    const maxR = baseSize * (isWarm ? 0.55 : 0.44) * pulse;
    const sunGrad = ctx.createRadialGradient(sx, sy, 4, sx, sy, maxR);
    if (isLight) {
      sunGrad.addColorStop(0, isWarm ? 'rgba(246, 168, 86, 0.36)' : 'rgba(255, 224, 148, 0.42)');
      sunGrad.addColorStop(0.45, isWarm ? 'rgba(242, 164, 96, 0.14)' : 'rgba(255, 226, 160, 0.14)');
      sunGrad.addColorStop(1, 'rgba(255, 226, 160, 0)');
    } else {
      sunGrad.addColorStop(0, isWarm ? 'rgba(244, 164, 108, 0.46)' : 'rgba(248, 222, 162, 0.34)');
      sunGrad.addColorStop(0.45, isWarm ? 'rgba(107, 98, 242, 0.14)' : 'rgba(232, 206, 144, 0.1)');
      sunGrad.addColorStop(1, 'rgba(232, 206, 144, 0)');
    }
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, isAmbient ? Math.min(h, 520) : h);

    if (!isAmbient) {
      ctx.fillStyle = isLight
        ? 'rgba(238, 164, 62, 0.55)'
        : isWarm
          ? 'rgba(255, 222, 188, 0.88)'
          : 'rgba(252, 244, 214, 0.85)';
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(7, Math.min(12, h * 0.09)), 0, Math.PI * 2);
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
      const isAmbient = state.themeMode === 'atmospheric-light' || state.themeMode === 'atmospheric-dark';
      state.particles = createParticles(state.sceneType, w, h, w < 380, state.astro?.skyPhase, state.weather?.windSpeed, isAmbient);
    }
  }

  function drawScene(state, dt, now) {
    resizeCanvas(state);
    if (now - state.astroUpdatedAt > 60000) {
      state.astro = getAstronomyForWeather(state.weather);
      state.astroUpdatedAt = now;
    }

    const { ctx, w, h, dpr, sceneType, themeMode, astro } = state;
    const skyPhase = state.weather?.forceSkyPhase || astro?.skyPhase || 'day';
    const isAmbient = themeMode === 'atmospheric-light' || themeMode === 'atmospheric-dark';
    const isLight = themeMode === 'light' || themeMode === 'atmospheric-light';

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // 1. Sky gradient (skipped for transparent ambient overlay canvas)
    const stops = getSkyGradientStops(sceneType, themeMode, skyPhase);
    if (stops) {
      const grad = ctx.createLinearGradient(0, 0, w * 0.25, h);
      stops.forEach((col, i) => {
        grad.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), col);
      });
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    const isHeavyCloud = ['typhoon', 'thunder', 'heavy-rain', 'rain', 'drizzle', 'snow', 'blizzard', 'sleet', 'fog'].includes(sceneType);
    const skyH = isAmbient ? Math.min(h * 0.48, 360) : h;

    // 2. Real-time Sun glow & Moon orb
    if (astro) {
      if (astro.sun.isUp && !isHeavyCloud) {
        const sx = astro.sun.x * w;
        const sy = Math.min(astro.sun.y * skyH, skyH * 0.72);
        const sunOpacity = sceneType === 'cloudy' ? 0.3 : 0.85;
        drawSunOrb(ctx, sx, sy, w, skyH, sceneType, isLight, now, sunOpacity, isAmbient);
      }

      if (astro.moon.isUp && (!isLight || !isAmbient)) {
        const mx = astro.moon.x * w;
        const my = Math.min(astro.moon.y * skyH, skyH * 0.55);
        const moonR = Math.max(8, Math.min(14, skyH * 0.08));
        const moonOpacity =
          skyPhase === 'night'
            ? isHeavyCloud ? 0.35 : 0.88
            : isHeavyCloud ? 0.1 : 0.28;
        drawMoonWithPhase(ctx, mx, my, moonR, astro.moon, isLight, moonOpacity);
      } else if (skyPhase === 'night' && sceneType === 'clear-night') {
        const moonR = Math.max(8, Math.min(13, skyH * 0.08));
        drawMoonWithPhase(ctx, w * 0.84, skyH * 0.24, moonR, astro.moon, isLight, 0.52);
      }
    }

    // 3. Soft snow drift on widget canvas only
    if (!isAmbient && ['snow', 'blizzard', 'sleet'].includes(sceneType)) {
      ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.55)' : 'rgba(246, 245, 241, 0.12)';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.quadraticCurveTo(w * 0.28, h - 14, w * 0.56, h - 7);
      ctx.quadraticCurveTo(w * 0.82, h, w, h - 12);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Weather particles
    const step = (dt / 16.67) * 0.85;
    for (const p of state.particles) {
      if (p.kind === 'volcloud') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.x - p.rx > w + 60) p.x = -p.rx - 50;
        }
        drawVolumetricCloud(ctx, p.x, p.y, p.rx, p.ry, p.alpha, isLight, sceneType);
      } else if (p.kind === 'drop') {
        const limY = p.maxY || h;
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          p.y += p.vy * step;
          if (p.y > limY + 20 || p.x < -30) {
            p.x = Math.random() * (w + 60) - 10;
            p.y = -18 - Math.random() * 25;
          }
        }
        const fadeOut = isAmbient ? Math.max(0, 1 - Math.max(0, p.y - limY * 0.65) / (limY * 0.35)) : 1;
        ctx.strokeStyle = isLight
          ? `rgba(74, 114, 172, ${(p.alpha * 0.72 * fadeOut).toFixed(3)})`
          : `rgba(218, 230, 248, ${(Math.min(0.75, p.alpha + 0.1) * fadeOut).toFixed(3)})`;
        ctx.lineWidth = p.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.vx * 1.35, p.y + p.len);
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
        ctx.strokeStyle = isLight ? `rgba(74, 114, 172, ${a})` : `rgba(232, 240, 250, ${a})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r, p.r * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'flake') {
        const limY = p.maxY || h;
        if (!REDUCED_MOTION) {
          p.phase += 0.02 * step;
          p.y += p.vy * step;
          p.x += (p.vx + Math.sin(p.phase) * p.sway) * step;
          if (p.y > limY + 8) {
            p.y = -6;
            p.x = Math.random() * w;
          }
          if (p.x > w + 8) p.x = -8;
          if (p.x < -8) p.x = w + 8;
        }
        const fadeOut = isAmbient ? Math.max(0, 1 - Math.max(0, p.y - limY * 0.65) / (limY * 0.35)) : 1;
        ctx.fillStyle = isLight
          ? `rgba(255, 255, 255, ${(Math.min(0.92, p.alpha + 0.15) * fadeOut).toFixed(3)})`
          : `rgba(255, 255, 255, ${(Math.min(0.9, p.alpha) * fadeOut).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'dust') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          p.y += p.vy * step;
          if (p.x > w + 6) {
            p.x = -6;
            p.y = Math.random() * (isAmbient ? Math.min(h * 0.6, 480) : h);
          }
        }
        ctx.fillStyle = isLight ? `rgba(164, 118, 56, ${p.alpha * 0.55})` : `rgba(244, 218, 168, ${p.alpha * 0.7})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'haze') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.x - p.rx > w) p.x = -p.rx;
        }
        ctx.fillStyle = isLight ? `rgba(202, 164, 108, ${p.alpha * 0.35})` : `rgba(232, 204, 152, ${p.alpha * 0.5})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'fogband') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          if (p.vx > 0 && p.x - p.rx > w + 40) p.x = -p.rx - 20;
          if (p.vx < 0 && p.x + p.rx < -40) p.x = w + p.rx + 20;
        }
        ctx.fillStyle = isLight ? `rgba(255, 255, 255, ${Math.min(0.5, p.alpha + 0.16)})` : `rgba(230, 234, 240, ${Math.min(0.24, p.alpha * 0.5)})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'wind') {
        if (!REDUCED_MOTION) {
          p.x += p.vx * step;
          p.phase += 0.032 * step;
          if (p.x - p.len > w + 40) {
            p.x = -p.len - 20;
            p.y = 24 + Math.random() * Math.min(h - 40, 320);
          }
        }
        ctx.save();
        ctx.strokeStyle = isLight ? `rgba(82, 102, 128, ${p.alpha * 0.55})` : `rgba(232, 238, 248, ${p.alpha * 0.65})`;
        ctx.lineWidth = 1.25;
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
        const a = 0.25 + (Math.sin(p.phase) * 0.5 + 0.5) * 0.62;
        ctx.fillStyle = isLight ? `rgba(52, 62, 82, ${a * 0.3})` : `rgba(244, 246, 255, ${a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Thunder / Typhoon lightning bolt
    if (sceneType === 'thunder' || sceneType === 'typhoon') {
      if (!REDUCED_MOTION) {
        if (now >= state.nextLightningAt) {
          state.lightningAlpha = 0.85;
          state.bolt = buildLightningBolt(w, h);
          state.nextLightningAt = now + 3100 + Math.random() * 3800;
        } else if (state.lightningAlpha > 0) {
          state.lightningAlpha = Math.max(0, state.lightningAlpha - 0.05 * step);
        }
      } else if (!state.bolt) {
        state.bolt = buildLightningBolt(w, h);
        state.lightningAlpha = 0.55;
      }

      if (state.lightningAlpha > 0.02 && state.bolt) {
        ctx.fillStyle = `rgba(198, 204, 255, ${state.lightningAlpha * 0.09})`;
        ctx.fillRect(0, 0, w, Math.min(h, 460));

        ctx.save();
        ctx.strokeStyle = `rgba(245, 240, 255, ${state.lightningAlpha * 0.9})`;
        ctx.lineWidth = 2;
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
      if (canvas.offsetParent === null && getComputedStyle(canvas).position !== 'fixed') continue;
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
        if (state.canvas.isConnected) {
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
      if (state.canvas.isConnected) {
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
    getAtmosphereSpec,
    drawMoonWithPhase,
    mount,
    refreshAll
  };
})(window);
