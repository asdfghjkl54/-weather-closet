/* ============================================================================
 * Real-Time Solar & Lunar Astronomy Engine (Zero External API Required)
 * - Computes sun altitude, azimuth, sunrise/sunset, sky phase (dawn/day/dusk/night),
 *   and normalized sky arc coordinates (x, y) for any (lat, lon, Date)
 * - Computes exact lunar synodic phase (0..1), illumination %, lunar age, Korean name,
 *   plus approximate local moon altitude, azimuth, and sky arc position (x, y)
 * ============================================================================ */
(function (global) {
  'use strict';

  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const DAY_MS = 86400000;
  const J1970 = 2440588;
  const J2000 = 2451545;
  const OBLIQUITY = 23.4397 * RAD;

  function toDays(date) {
    return date.getTime() / DAY_MS - 0.5 + J1970 - J2000;
  }

  function rightAscension(l, b) {
    return Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
  }

  function declination(l, b) {
    return Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
  }

  function siderealTime(d, lw) {
    return RAD * (280.16 + 360.9856235 * d) - lw;
  }

  function azimuth(H, phi, dec) {
    // Returns compass bearing 0=N, 90=E, 180=S, 270=W (in radians from North)
    const azFromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
    return (azFromSouth + Math.PI) % (2 * Math.PI);
  }

  function altitude(H, phi, dec) {
    return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  }

  function solarMeanAnomaly(d) {
    return RAD * (357.5291 + 0.98560028 * d);
  }

  function eclipticLongitude(M) {
    const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const P = RAD * 102.9372; // perihelion of Earth
    return M + C + P + Math.PI;
  }

  function getSunPosition(date, lat, lon) {
    const lw = -lon * RAD;
    const phi = lat * RAD;
    const d = toDays(date);
    const M = solarMeanAnomaly(d);
    const L = eclipticLongitude(M);
    const dec = declination(L, 0);
    const ra = rightAscension(L, 0);
    const H = siderealTime(d, lw) - ra;

    const alt = altitude(H, phi, dec);
    const az = azimuth(H, phi, dec);
    return {
      altitudeDeg: Math.round(alt * DEG * 10) / 10,
      azimuthDeg: Math.round(((az * DEG) + 360) % 360 * 10) / 10,
      declination: dec
    };
  }

  // Approximate sunrise & sunset for local date using solar hour angle
  function getSunTimes(date, lat, lon) {
    const noonLocal = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
    const lw = -lon * RAD;
    const phi = lat * RAD;
    const d = toDays(noonLocal);
    const M = solarMeanAnomaly(d);
    const L = eclipticLongitude(M);
    const dec = declination(L, 0);

    // Equation of time approximation (minutes)
    const B = (2 * Math.PI * (dayOfYear(date) - 81)) / 365;
    const eotMin = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const tzOffsetMin = -date.getTimezoneOffset(); // +540 for KST
    const solarNoonMin = 720 - 4 * lon - eotMin + tzOffsetMin;

    const h0 = -0.833 * RAD; // standard refraction + solar radius
    const cosH = (Math.sin(h0) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    const clamped = Math.max(-1, Math.min(1, cosH));
    const halfDayMin = (Math.acos(clamped) * DEG) * 4;

    const sunriseMin = solarNoonMin - halfDayMin;
    const sunsetMin = solarNoonMin + halfDayMin;

    const baseDayMs = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0).getTime();
    return {
      sunrise: new Date(baseDayMs + sunriseMin * 60000),
      sunset: new Date(baseDayMs + sunsetMin * 60000),
      solarNoon: new Date(baseDayMs + solarNoonMin * 60000),
      sunriseText: formatHm(new Date(baseDayMs + sunriseMin * 60000)),
      sunsetText: formatHm(new Date(baseDayMs + sunsetMin * 60000))
    };
  }

  function dayOfYear(d) {
    const start = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d - start) / DAY_MS);
  }

  function formatHm(d) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function getMoonPosition(date, lat, lon) {
    const lw = -lon * RAD;
    const phi = lat * RAD;
    const d = toDays(date);

    // Meeus simplified lunar coordinates
    const L = RAD * (218.316 + 13.176396 * d); // ecliptic longitude
    const M = RAD * (134.963 + 13.064993 * d); // mean anomaly
    const F = RAD * (93.272 + 13.229350 * d);  // mean distance

    const l = L + RAD * 6.289 * Math.sin(M);
    const b = RAD * 5.128 * Math.sin(F);

    const ra = rightAscension(l, b);
    const dec = declination(l, b);
    const H = siderealTime(d, lw) - ra;
    const alt = altitude(H, phi, dec);
    const az = azimuth(H, phi, dec);

    return {
      altitudeDeg: Math.round(alt * DEG * 10) / 10,
      azimuthDeg: Math.round(((az * DEG) + 360) % 360 * 10) / 10
    };
  }

  function getMoonPhaseInfo(date) {
    // Reference new moon: 2000-01-06 18:14 UTC
    const SYNODIC = 29.53058867;
    const refMs = Date.UTC(2000, 0, 6, 18, 14, 0);
    const diffDays = (date.getTime() - refMs) / DAY_MS;
    const ageDays = ((diffDays % SYNODIC) + SYNODIC) % SYNODIC;
    const phase = ageDays / SYNODIC; // 0=new, 0.25=first quarter, 0.5=full, 0.75=last quarter
    const illumination = Math.round(((1 - Math.cos(phase * 2 * Math.PI)) / 2) * 100);

    let name = '초승달';
    let icon = '🌒';
    if (phase < 0.03 || phase >= 0.97) {
      name = '삭 (신월)';
      icon = '🌑';
    } else if (phase < 0.22) {
      name = '초승달';
      icon = '🌒';
    } else if (phase < 0.28) {
      name = '상현달';
      icon = '🌓';
    } else if (phase < 0.47) {
      name = '차오르는 달';
      icon = '🌔';
    } else if (phase < 0.53) {
      name = '보름달';
      icon = '🌕';
    } else if (phase < 0.72) {
      name = '기우는 달';
      icon = '🌖';
    } else if (phase < 0.78) {
      name = '하현달';
      icon = '🌗';
    } else {
      name = '그믐달';
      icon = '🌘';
    }

    return {
      phase,
      ageDays: Math.round(ageDays * 10) / 10,
      illumination,
      name,
      icon,
      isWaxing: phase < 0.5
    };
  }

  // Maps compass azimuth (East ~90 -> South ~180 -> West ~270) & altitude to canvas normalized coords
  function skyCoordsFromAzAlt(azimuthDeg, altitudeDeg) {
    // Map East(60°) -> 0.08, South(180°) -> 0.50, West(300°) -> 0.92
    let rel = (azimuthDeg - 60) / 240;
    rel = Math.max(0.08, Math.min(0.92, rel));
    // Map altitude 0° -> y=0.84 (near horizon), 75° -> y=0.16 (high in sky)
    const altNorm = Math.max(0, Math.min(1, altitudeDeg / 72));
    const y = 0.82 - altNorm * 0.64;
    return { x: rel, y };
  }

  function getAstronomySnapshot(lat, lon, dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const safeLat = typeof lat === 'number' && !Number.isNaN(lat) ? lat : 37.5665;
    const safeLon = typeof lon === 'number' && !Number.isNaN(lon) ? lon : 126.9780;

    const sunPos = getSunPosition(d, safeLat, safeLon);
    const sunTimes = getSunTimes(d, safeLat, safeLon);
    const moonPos = getMoonPosition(d, safeLat, safeLon);
    const moonPhase = getMoonPhaseInfo(d);

    const nowMs = d.getTime();
    const srMs = sunTimes.sunrise.getTime();
    const ssMs = sunTimes.sunset.getTime();
    const daySpan = Math.max(1, ssMs - srMs);
    const daylightProgress = Math.max(0, Math.min(1, (nowMs - srMs) / daySpan));

    // Sky phase: dawn / day / dusk / night
    let skyPhase = 'night';
    const minToSunrise = (nowMs - srMs) / 60000;
    const minToSunset = (nowMs - ssMs) / 60000;
    if (Math.abs(minToSunrise) <= 35) skyPhase = 'dawn';
    else if (Math.abs(minToSunset) <= 40) skyPhase = 'dusk';
    else if (sunPos.altitudeDeg > 0) skyPhase = 'day';
    else skyPhase = 'night';

    const sunCoords = skyCoordsFromAzAlt(sunPos.azimuthDeg, Math.max(0, sunPos.altitudeDeg));
    // Also refine sun X directly from daylightProgress for smooth East->West arc during daytime
    if (sunPos.altitudeDeg > -6) {
      sunCoords.x = 0.08 + daylightProgress * 0.84;
    }

    const moonCoords = skyCoordsFromAzAlt(moonPos.azimuthDeg, Math.max(0, moonPos.altitudeDeg));

    return {
      lat: safeLat,
      lon: safeLon,
      timestamp: d.toISOString(),
      skyPhase,
      sun: {
        ...sunPos,
        isUp: sunPos.altitudeDeg > -1,
        sunriseText: sunTimes.sunriseText,
        sunsetText: sunTimes.sunsetText,
        daylightProgress,
        x: sunCoords.x,
        y: sunCoords.y
      },
      moon: {
        ...moonPos,
        ...moonPhase,
        isUp: moonPos.altitudeDeg > -2,
        x: moonCoords.x,
        y: moonCoords.y
      }
    };
  }

  global.WeatherAstronomy = {
    getAstronomySnapshot,
    getSunPosition,
    getSunTimes,
    getMoonPosition,
    getMoonPhaseInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
