/* ============================================================================
 * Multi-Source Weather Provider & Air Quality / Lifestyle Advisory Engine
 * - Yr (MET Norway Locationforecast 2.0, CORS enabled, No API key required)
 * - KMA (Korea Meteorological Administration apis.data.go.kr, optional free key)
 * - Open-Meteo (Global forecast + Air Quality: US AQI, PM10, PM2.5, Dust)
 * - Evaluates US AQI + Korea MOE 4-tier standards + 5 actionable lifestyle checks:
 *   1) Kids outdoor play  2) Mask  3) Outdoor running  4) Indoor ventilation
 *   5) Yellow dust / China-origin PM & long outdoor stay caution
 * ============================================================================ */
(function (global) {
  'use strict';

  const API_CFG_KEY = 'weather_closet_api_cfg_v1';
  const FORECAST_HIST_KEY = 'weather_closet_fcst_hist_v1';

  function loadForecastHistory() {
    try {
      const raw = localStorage.getItem(FORECAST_HIST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  }

  function saveForecastHistory(map) {
    try {
      // Keep only recent 10 days of records
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 3);
      const cutoffStr = fmtYmdDashed(cutoff);
      const cleaned = {};
      Object.entries(map || {}).forEach(([k, v]) => {
        if (v && v.date && v.date >= cutoffStr) cleaned[k] = v;
      });
      localStorage.setItem(FORECAST_HIST_KEY, JSON.stringify(cleaned));
      return cleaned;
    } catch (_) {
      return map || {};
    }
  }

  function fmtYmdDashed(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function mergeExternalForecastHistory(remoteMap) {
    if (!remoteMap || typeof remoteMap !== 'object') return loadForecastHistory();
    const local = loadForecastHistory();
    const merged = { ...local };
    Object.entries(remoteMap).forEach(([k, rv]) => {
      if (!rv || !rv.date) return;
      const lv = merged[k];
      if (!lv) {
        merged[k] = { ...rv };
      } else {
        // Preserve earliest baseline (lowest seen precip prob) across devices!
        merged[k] = {
          date: rv.date,
          city: rv.city || lv.city,
          firstSeenAt: lv.firstSeenAt < rv.firstSeenAt ? lv.firstSeenAt : rv.firstSeenAt,
          firstProb: lv.firstSeenAt <= rv.firstSeenAt ? lv.firstProb : rv.firstProb,
          firstMm: lv.firstSeenAt <= rv.firstSeenAt ? lv.firstMm : rv.firstMm,
          minSeenProb: Math.min(lv.minSeenProb ?? 100, rv.minSeenProb ?? 100),
          minSeenMm: Math.min(lv.minSeenMm ?? 999, rv.minSeenMm ?? 999),
          lastProb: (lv.lastCheckedAt || '') >= (rv.lastCheckedAt || '') ? lv.lastProb : rv.lastProb,
          lastMm: (lv.lastCheckedAt || '') >= (rv.lastCheckedAt || '') ? lv.lastMm : rv.lastMm,
          lastCheckedAt: (lv.lastCheckedAt || '') >= (rv.lastCheckedAt || '') ? lv.lastCheckedAt : rv.lastCheckedAt
        };
      }
    });
    return saveForecastHistory(merged);
  }

  function evaluateRainAnomalies(cityName, dailyForecast) {
    if (!Array.isArray(dailyForecast) || dailyForecast.length === 0) {
      return { anomalies: [], dailyWithFlags: [] };
    }
    const hist = loadForecastHistory();
    const nowIso = new Date().toISOString();
    const cityKey = String(cityName || '서울').split(' ')[0];
    const anomalies = [];
    const dailyWithFlags = [];

    dailyForecast.forEach((day, idx) => {
      const key = `${cityKey}|${day.date}`;
      const prob = Math.round(day.precipProb ?? 0);
      const mm = Math.round((day.precipMm ?? 0) * 10) / 10;
      const isRainyNow = prob >= 50 || mm >= 2 || (day.weatherCode >= 51 && prob >= 35);
      const existing = hist[key];

      let anomaly = null;
      if (existing) {
        const baselineProb = Math.min(existing.minSeenProb ?? existing.firstProb ?? prob, existing.firstProb ?? prob);
        const baselineMm = Math.min(existing.minSeenMm ?? existing.firstMm ?? mm, existing.firstMm ?? mm);
        const jump = prob - baselineProb;
        // Sudden rain forecast appeared where previously dry (<30% and <1mm)
        if (baselineProb < 30 && baselineMm < 1 && isRainyNow && (jump >= 30 || mm >= 2)) {
          anomaly = {
            date: day.date,
            dayIndex: idx,
            dayLabel: idx === 0 ? '오늘' : idx === 1 ? '내일' : day.date.slice(5),
            severity: idx <= 1 ? 'bad' : 'warn',
            prevProb: baselineProb,
            nowProb: prob,
            jump,
            nowMm: mm,
            firstSeenDate: String(existing.firstSeenAt || '').slice(5, 10),
            message: `${idx === 0 ? '오늘' : idx === 1 ? '내일' : day.date.slice(5)} 예보에 없던 비/눈 예보가 갑자기 생겼습니다 (이전 ${baselineProb}% → 현재 ${prob}%, +${jump}%p · ${mm}mm)`
          };
          anomalies.push(anomaly);
        }
        hist[key] = {
          ...existing,
          minSeenProb: Math.min(existing.minSeenProb ?? prob, prob),
          minSeenMm: Math.min(existing.minSeenMm ?? mm, mm),
          lastProb: prob,
          lastMm: mm,
          lastCheckedAt: nowIso
        };
      } else {
        hist[key] = {
          date: day.date,
          city: cityKey,
          firstSeenAt: nowIso,
          firstProb: prob,
          firstMm: mm,
          minSeenProb: prob,
          minSeenMm: mm,
          lastProb: prob,
          lastMm: mm,
          lastCheckedAt: nowIso
        };
      }

      dailyWithFlags.push({
        ...day,
        dayLabel: idx === 0 ? '오늘' : idx === 1 ? '내일' : formatShortKorDate(day.date),
        anomaly
      });
    });

    saveForecastHistory(hist);
    return { anomalies, dailyWithFlags };
  }

  function formatShortKorDate(dateStr) {
    try {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const wk = ['일', '월', '화', '수', '목', '금', '토'][dt.getDay()];
      return `${m}/${d}(${wk})`;
    } catch (_) {
      return dateStr;
    }
  }

  function loadApiConfig() {
    try {
      const raw = localStorage.getItem(API_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          kmaKey: String(parsed.kmaKey || '').trim(),
          primarySource: parsed.primarySource || 'auto' // 'auto' | 'yr' | 'kma' | 'openMeteo'
        };
      }
    } catch (_) {}
    return { kmaKey: '', primarySource: 'auto' };
  }

  function saveApiConfig(partial) {
    const cur = loadApiConfig();
    const next = {
      kmaKey: partial.kmaKey !== undefined ? String(partial.kmaKey || '').trim() : cur.kmaKey,
      primarySource: partial.primarySource !== undefined ? partial.primarySource : cur.primarySource
    };
    localStorage.setItem(API_CFG_KEY, JSON.stringify(next));
    return next;
  }

  // -------------------- Meteorological Helpers --------------------

  function calcFeelsLike(tempC, humidityPct, windKmh) {
    const t = Number(tempC);
    const rh = Number(humidityPct ?? 50);
    const v = Math.max(0, Number(windKmh ?? 5));
    // Wind chill (<= 10°C and wind > 4.8 km/h)
    if (t <= 10 && v > 4.8) {
      const wc = 13.12 + 0.6215 * t - 11.37 * Math.pow(v, 0.16) + 0.3965 * t * Math.pow(v, 0.16);
      return Math.round(wc * 10) / 10;
    }
    // Heat index (>= 27°C and RH >= 40%)
    if (t >= 27 && rh >= 40) {
      const hi =
        -8.78469475556 +
        1.61139411 * t +
        2.33854883889 * rh -
        0.14611605 * t * rh -
        0.012308094 * t * t -
        0.0164248277778 * rh * rh +
        0.002211732 * t * t * rh +
        0.00072546 * t * rh * rh -
        0.000003582 * t * t * rh * rh;
      return Math.round(hi * 10) / 10;
    }
    return Math.round(t * 10) / 10;
  }

  function formatWindDir(deg) {
    if (deg === null || deg === undefined || Number.isNaN(Number(deg))) return '정보 없음';
    const d = ((Number(deg) % 360) + 360) % 360;
    const dirs = ['북풍', '북북동풍', '북동풍', '동북동풍', '동풍', '동남동풍', '남동풍', '남남동풍', '남풍', '남남서풍', '남서풍', '서남서풍', '서풍', '서북서풍', '북서풍', '북북서풍'];
    return dirs[Math.round(d / 22.5) % 16];
  }

  function isWesterlyInflow(deg) {
    if (deg === null || deg === undefined || Number.isNaN(Number(deg))) return false;
    const d = ((Number(deg) % 360) + 360) % 360;
    // West / Northwest / Southwest winds (225° ~ 335°) typically carry continental dust/PM into Korea
    return d >= 225 && d <= 335;
  }

  // Standard US EPA AQI calculator (fallback for simulations when us_aqi is not fetched)
  function calcUsAqiFromPm(pm25, pm10) {
    const bp25 = [
      [0, 9.0, 0, 50],
      [9.1, 35.4, 51, 100],
      [35.5, 55.4, 101, 150],
      [55.5, 125.4, 151, 200],
      [125.5, 225.4, 201, 300],
      [225.5, 500.4, 301, 500]
    ];
    const bp10 = [
      [0, 54, 0, 50],
      [55, 154, 51, 100],
      [155, 254, 101, 150],
      [255, 354, 151, 200],
      [355, 424, 201, 300],
      [425, 604, 301, 500]
    ];
    const sub = (val, bps) => {
      if (val === null || val === undefined) return 0;
      const c = Math.max(0, Number(val));
      for (const [cl, ch, il, ih] of bps) {
        if (c <= ch) return Math.round(((ih - il) / (ch - cl)) * (c - cl) + il);
      }
      return 500;
    };
    return Math.max(sub(pm25, bp25), sub(pm10, bp10));
  }

  function yrSymbolToWmo(sym) {
    const s = String(sym || '').toLowerCase();
    if (s.includes('thunder')) return 95;
    if (s.includes('snow') || s.includes('sleet')) return 73;
    if (s.includes('rainshowers')) return 80;
    if (s.includes('rain') || s.includes('drizzle')) return 61;
    if (s.includes('fog')) return 45;
    if (s.includes('clearsky')) return 0;
    if (s.includes('fair') || s.includes('partlycloudy')) return 2;
    return 3;
  }

  function kmaSkyPtyToWmo(sky, pty) {
    const p = Number(pty || 0);
    if (p === 1 || p === 5) return 61; // 비 / 빗방울
    if (p === 2 || p === 6) return 71; // 비/눈
    if (p === 3 || p === 7) return 73; // 눈
    if (p === 4) return 80; // 소나기
    const s = Number(sky || 1);
    if (s <= 1) return 0; // 맑음
    if (s <= 3) return 2; // 구름많음
    return 3; // 흐림
  }

  // Official KMA Lambert Conformal Conic projection (lat/lon -> nx/ny)
  function latLonToKmaGrid(lat, lon) {
    const RE = 6371.00877;
    const GRID = 5.0;
    const SLAT1 = 30.0;
    const SLAT2 = 60.0;
    const OLON = 126.0;
    const OLAT = 38.0;
    const XO = 43;
    const YO = 136;
    const DEGRAD = Math.PI / 180.0;

    const re = RE / GRID;
    const slat1 = SLAT1 * DEGRAD;
    const slat2 = SLAT2 * DEGRAD;
    const olon = OLON * DEGRAD;
    const olat = OLAT * DEGRAD;

    let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
    sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
    let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
    sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;
    let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
    ro = (re * sf) / Math.pow(ro, sn);

    let ra = Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5);
    ra = (re * sf) / Math.pow(ra, sn);
    let theta = lon * DEGRAD - olon;
    if (theta > Math.PI) theta -= 2.0 * Math.PI;
    if (theta < -Math.PI) theta += 2.0 * Math.PI;
    theta *= sn;

    return {
      nx: Math.floor(ra * Math.sin(theta) + XO + 0.5),
      ny: Math.floor(ro - ra * Math.cos(theta) + YO + 0.5)
    };
  }

  function getKstNow() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    return new Date(utcMs + 9 * 3600000);
  }

  function fmtYmd(d) {
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  }

  function getKmaNcstBase(kst) {
    const d = new Date(kst.getTime());
    if (d.getMinutes() < 40) d.setHours(d.getHours() - 1);
    return { base_date: fmtYmd(d), base_time: `${String(d.getHours()).padStart(2, '0')}00` };
  }

  function getKmaVilageBase(kst) {
    const d = new Date(kst.getTime());
    const hhmm = d.getHours() * 100 + d.getMinutes();
    const slots = [210, 510, 810, 1110, 1410, 1710, 2010, 2310];
    const bases = ['0200', '0500', '0800', '1100', '1400', '1700', '2000', '2300'];
    let chosen = null;
    for (let i = slots.length - 1; i >= 0; i--) {
      if (hhmm >= slots[i]) {
        chosen = bases[i];
        break;
      }
    }
    if (!chosen) {
      d.setDate(d.getDate() - 1);
      chosen = '2300';
    }
    return { base_date: fmtYmd(d), base_time: chosen };
  }

  // -------------------- Individual Providers --------------------

  async function fetchOpenMeteo(lat, lon) {
    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,uv_index` +
      `&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,uv_index,pressure_msl,wind_gusts_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max` +
      `&timezone=Asia%2FSeoul&forecast_days=5`;

    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
      `&current=us_aqi,pm10,pm2_5,dust,ozone,nitrogen_dioxide&timezone=Asia%2FSeoul`;

    const [wRes, aRes] = await Promise.all([fetch(weatherUrl), fetch(airUrl)]);
    if (!wRes.ok) throw new Error(`Open-Meteo HTTP ${wRes.status}`);
    const wData = await wRes.json();
    const aData = aRes.ok ? await aRes.json() : null;

    const cur = wData.current || {};
    const daily = wData.daily || {};
    const hourly = wData.hourly || {};
    const air = (aData && aData.current) || {};

    // Compute per-day minimum sea-level pressure from hourly series (essential for 5-day cyclone/typhoon watch)
    const minPressureByDate = {};
    (hourly.time || []).forEach((tStr, i) => {
      const dKey = String(tStr).slice(0, 10);
      const pVal = hourly.pressure_msl?.[i];
      if (typeof pVal === 'number' && Number.isFinite(pVal)) {
        if (minPressureByDate[dKey] === undefined || pVal < minPressureByDate[dKey]) {
          minPressureByDate[dKey] = Math.round(pVal);
        }
      }
    });

    const dailyForecast = (daily.time || []).map((dateStr, i) => ({
      date: dateStr,
      weatherCode: daily.weather_code?.[i] ?? 0,
      minTemp: Math.round((daily.temperature_2m_min?.[i] ?? 10) * 10) / 10,
      maxTemp: Math.round((daily.temperature_2m_max?.[i] ?? 18) * 10) / 10,
      precipProb: daily.precipitation_probability_max?.[i] ?? 0,
      precipMm: Math.round((daily.precipitation_sum?.[i] ?? 0) * 10) / 10,
      uvIndexMax: Math.round((daily.uv_index_max?.[i] ?? 2) * 10) / 10,
      windMax: Math.round((daily.wind_speed_10m_max?.[i] ?? 10) * 10) / 10,
      gustMax: Math.round((daily.wind_gusts_10m_max?.[i] ?? 18) * 10) / 10,
      minPressure: minPressureByDate[dateStr] ?? Math.round(cur.pressure_msl ?? 1013)
    }));

    const todayPrefix = daily.time?.[0] || fmtYmdDashed(getKstNow());
    const todayHours = [];
    (hourly.time || []).forEach((tStr, i) => {
      if (!String(tStr).startsWith(todayPrefix)) return;
      const hour = Number(String(tStr).slice(11, 13));
      todayHours.push({
        hour,
        temp: Math.round((hourly.temperature_2m?.[i] ?? cur.temperature_2m ?? 15) * 10) / 10,
        feelsLike: Math.round((hourly.apparent_temperature?.[i] ?? hourly.temperature_2m?.[i] ?? 15) * 10) / 10,
        precipProb: Math.round(hourly.precipitation_probability?.[i] ?? 0),
        precipMm: Math.round((hourly.precipitation?.[i] ?? 0) * 10) / 10,
        weatherCode: hourly.weather_code?.[i] ?? 0,
        uvIndex: Math.round((hourly.uv_index?.[i] ?? 0) * 10) / 10,
        pressureMsl: typeof hourly.pressure_msl?.[i] === 'number' ? Math.round(hourly.pressure_msl[i]) : null
      });
    });

    return {
      id: 'openMeteo',
      name: 'Open-Meteo',
      status: 'ok',
      temp: Math.round((cur.temperature_2m ?? 15) * 10) / 10,
      feelsLike: Math.round((cur.apparent_temperature ?? cur.temperature_2m ?? 15) * 10) / 10,
      minTemp: Math.round((daily.temperature_2m_min?.[0] ?? (cur.temperature_2m - 4)) * 10) / 10,
      maxTemp: Math.round((daily.temperature_2m_max?.[0] ?? (cur.temperature_2m + 4)) * 10) / 10,
      weatherCode: cur.weather_code ?? 0,
      precipProb: daily.precipitation_probability_max?.[0] ?? 0,
      precipMm: Math.round((daily.precipitation_sum?.[0] ?? cur.precipitation ?? 0) * 10) / 10,
      humidity: Math.round(cur.relative_humidity_2m ?? 50),
      windSpeed: Math.round((cur.wind_speed_10m ?? 5) * 10) / 10,
      windDir: cur.wind_direction_10m ?? null,
      windGusts: Math.round((cur.wind_gusts_10m ?? daily.wind_gusts_10m_max?.[0] ?? (cur.wind_speed_10m ?? 5) * 1.4) * 10) / 10,
      pressureMsl: Math.round(cur.pressure_msl ?? 1013),
      uvIndex: Math.round((cur.uv_index ?? daily.uv_index_max?.[0] ?? 2) * 10) / 10,
      uvIndexMax: Math.round((daily.uv_index_max?.[0] ?? cur.uv_index ?? 3) * 10) / 10,
      sunrise: daily.sunrise?.[0] || null,
      sunset: daily.sunset?.[0] || null,
      dailyForecast,
      todayHours,
      air: {
        usAqi: air.us_aqi ?? calcUsAqiFromPm(air.pm2_5, air.pm10),
        pm10: Math.round((air.pm10 ?? 25) * 10) / 10,
        pm25: Math.round((air.pm2_5 ?? 12) * 10) / 10,
        dust: Math.round((air.dust ?? 0) * 10) / 10,
        ozone: air.ozone ?? null,
        no2: air.nitrogen_dioxide ?? null
      }
    };
  }

  async function fetchYrMetNorway(lat, lon) {
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${Number(lat).toFixed(4)}&lon=${Number(lon).toFixed(4)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Yr HTTP ${res.status}`);
    const data = await res.json();
    const series = data?.properties?.timeseries;
    if (!Array.isArray(series) || series.length === 0) throw new Error('Yr 빈 응답');

    const nowEntry = series[0];
    const details = nowEntry.data?.instant?.details || {};
    const temp = Math.round((details.air_temperature ?? 15) * 10) / 10;
    const humidity = Math.round(details.relative_humidity ?? 50);
    const windMs = details.wind_speed ?? 1.5;
    const windKmh = Math.round(windMs * 3.6 * 10) / 10;
    const windDir = details.wind_from_direction ?? null;

    const sym =
      nowEntry.data?.next_1_hours?.summary?.symbol_code ||
      nowEntry.data?.next_6_hours?.summary?.symbol_code ||
      nowEntry.data?.next_12_hours?.summary?.symbol_code ||
      'cloudy';

    // Compute next 24h min/max temp and total precipitation
    const next24 = series.slice(0, 24);
    const temps = next24
      .map((e) => e.data?.instant?.details?.air_temperature)
      .filter((v) => typeof v === 'number');
    const minTemp = temps.length ? Math.round(Math.min(...temps) * 10) / 10 : Math.round((temp - 4) * 10) / 10;
    const maxTemp = temps.length ? Math.round(Math.max(...temps) * 10) / 10 : Math.round((temp + 4) * 10) / 10;

    let precipMm = 0;
    let rainHours = 0;
    next24.forEach((e) => {
      const p1 = e.data?.next_1_hours?.details?.precipitation_amount;
      if (typeof p1 === 'number') {
        precipMm += p1;
        if (p1 >= 0.2) rainHours++;
      }
    });
    precipMm = Math.round(precipMm * 10) / 10;
    const approxProb = precipMm >= 2 ? Math.min(95, 55 + rainHours * 8) : precipMm > 0 ? Math.min(60, 25 + rainHours * 10) : 5;

    return {
      id: 'yr',
      name: 'Yr (MET Norway)',
      status: 'ok',
      temp,
      feelsLike: calcFeelsLike(temp, humidity, windKmh),
      minTemp,
      maxTemp,
      weatherCode: yrSymbolToWmo(sym),
      precipProb: approxProb,
      precipMm,
      humidity,
      windSpeed: windKmh,
      windDir,
      symbolCode: sym
    };
  }

  async function fetchKmaViaProxy(lat, lon) {
    const base = global.CloudSync && global.CloudSync.getPublicSupabaseBase ? global.CloudSync.getPublicSupabaseBase() : null;
    if (!base || !base.url) return null;

    const proxyUrl = `${base.url}/functions/v1/kma-weather?lat=${Number(lat).toFixed(4)}&lon=${Number(lon).toFixed(4)}`;
    const res = await fetch(proxyUrl, {
      headers: base.anonKey ? { apikey: base.anonKey } : {}
    });
    let payload = null;
    try {
      payload = await res.json();
    } catch (_) {}

    if (res.ok && payload && payload.status === 'ok') {
      return payload;
    }
    if (payload && payload.error && String(payload.error).includes('403')) {
      return {
        id: 'kma',
        name: '기상청 (KMA)',
        status: 'error',
        error: '기상청 API 키 승인 반영 대기 중(발급 후 최대 1~2시간) 또는 단기예보 키 확인 필요'
      };
    }
    return null;
  }

  async function fetchKmaDirect(lat, lon, rawKey) {
    const key = String(rawKey || '').trim();
    if (!key) {
      // Try shared Supabase Edge Function proxy first (zero-key experience for all users!)
      try {
        const proxied = await fetchKmaViaProxy(lat, lon);
        if (proxied) return proxied;
      } catch (_) {}
      return { id: 'kma', name: '기상청 (KMA)', status: 'no-key', error: '공공데이터포털 인증키 미설정' };
    }
    const encodedKey = key.includes('%') ? key : encodeURIComponent(key);
    const { nx, ny } = latLonToKmaGrid(lat, lon);
    const kst = getKstNow();
    const ncstBase = getKmaNcstBase(kst);
    const vilBase = getKmaVilageBase(kst);

    const ncstUrl =
      `https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst` +
      `?serviceKey=${encodedKey}&pageNo=1&numOfRows=20&dataType=JSON` +
      `&base_date=${ncstBase.base_date}&base_time=${ncstBase.base_time}&nx=${nx}&ny=${ny}`;

    const vilUrl =
      `https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst` +
      `?serviceKey=${encodedKey}&pageNo=1&numOfRows=260&dataType=JSON` +
      `&base_date=${vilBase.base_date}&base_time=${vilBase.base_time}&nx=${nx}&ny=${ny}`;

    const [nRes, vRes] = await Promise.all([fetch(ncstUrl), fetch(vilUrl)]);
    if (nRes.status === 403) {
      throw new Error('기상청 키 승인 반영 대기 중(발급 후 최대 1~2시간) 또는 단기예보 API 확인 필요');
    }
    if (!nRes.ok) throw new Error(`기상청 실황 HTTP ${nRes.status}`);
    const nJson = await nRes.json();
    const nCode = nJson?.response?.header?.resultCode;
    if (nCode && nCode !== '00') {
      throw new Error(nJson?.response?.header?.resultMsg || `기상청 오류 ${nCode}`);
    }

    const ncstItems = nJson?.response?.body?.items?.item || [];
    const ncstMap = {};
    ncstItems.forEach((it) => {
      ncstMap[it.category] = it.obsrValue;
    });

    const temp = Number(ncstMap.T1H);
    const humidity = Number(ncstMap.REH ?? 50);
    const windMs = Number(ncstMap.WSD ?? 1.5);
    const windKmh = Math.round(windMs * 3.6 * 10) / 10;
    const windDir = ncstMap.VEC !== undefined ? Number(ncstMap.VEC) : null;
    const pty = Number(ncstMap.PTY ?? 0);
    const rn1 = Number(ncstMap.RN1 ?? 0) || 0;

    let minTemp = null;
    let maxTemp = null;
    let maxPop = 0;
    let sky = 1;
    let fcstTemps = [];

    if (vRes.ok) {
      try {
        const vJson = await vRes.json();
        const vItems = vJson?.response?.body?.items?.item || [];
        const todayYmd = fmtYmd(kst);
        vItems.forEach((it) => {
          if (it.fcstDate !== todayYmd) return;
          if (it.category === 'TMN') minTemp = Number(it.fcstValue);
          if (it.category === 'TMX') maxTemp = Number(it.fcstValue);
          if (it.category === 'TMP') fcstTemps.push(Number(it.fcstValue));
          if (it.category === 'POP') maxPop = Math.max(maxPop, Number(it.fcstValue) || 0);
          if (it.category === 'SKY' && sky === 1) sky = Number(it.fcstValue) || 1;
        });
      } catch (_) {}
    }

    if (minTemp === null) {
      minTemp = fcstTemps.length ? Math.min(temp, ...fcstTemps) : temp - 4;
    }
    if (maxTemp === null) {
      maxTemp = fcstTemps.length ? Math.max(temp, ...fcstTemps) : temp + 4;
    }

    return {
      id: 'kma',
      name: '기상청 (KMA)',
      status: 'ok',
      grid: { nx, ny },
      temp: Math.round(temp * 10) / 10,
      feelsLike: calcFeelsLike(temp, humidity, windKmh),
      minTemp: Math.round(minTemp * 10) / 10,
      maxTemp: Math.round(maxTemp * 10) / 10,
      weatherCode: kmaSkyPtyToWmo(sky, pty),
      precipProb: maxPop,
      precipMm: Math.round(rn1 * 10) / 10,
      humidity: Math.round(humidity),
      windSpeed: windKmh,
      windDir
    };
  }

  // Fetch all weather sources in parallel and merge comparison + primary
  async function fetchMultiSourceWeather(lat, lon, cityName, apiCfgOverride = null) {
    const cfg = apiCfgOverride || loadApiConfig();
    const [omSettled, yrSettled, kmaSettled] = await Promise.allSettled([
      fetchOpenMeteo(lat, lon),
      fetchYrMetNorway(lat, lon),
      fetchKmaDirect(lat, lon, cfg.kmaKey)
    ]);

    const openMeteo =
      omSettled.status === 'fulfilled'
        ? omSettled.value
        : { id: 'openMeteo', name: 'Open-Meteo', status: 'error', error: omSettled.reason?.message || '조회 실패' };

    const yr =
      yrSettled.status === 'fulfilled'
        ? yrSettled.value
        : { id: 'yr', name: 'Yr (MET Norway)', status: 'error', error: yrSettled.reason?.message || '조회 실패' };

    const kma =
      kmaSettled.status === 'fulfilled'
        ? kmaSettled.value
        : { id: 'kma', name: '기상청 (KMA)', status: 'error', error: kmaSettled.reason?.message || '조회 실패' };

    const activeSources = [kma, yr, openMeteo].filter((s) => s.status === 'ok');
    if (activeSources.length === 0) {
      throw new Error('모든 날씨 API 조회에 실패했습니다.');
    }

    // Choose primary source based on user setting
    let primary = null;
    if (cfg.primarySource === 'kma' && kma.status === 'ok') primary = kma;
    else if (cfg.primarySource === 'yr' && yr.status === 'ok') primary = yr;
    else if (cfg.primarySource === 'openMeteo' && openMeteo.status === 'ok') primary = openMeteo;
    else {
      // 'auto': prefer KMA if key active, else Yr, else Open-Meteo (with averaged temp metadata)
      primary = kma.status === 'ok' ? kma : yr.status === 'ok' ? yr : openMeteo;
    }

    // Merge best available air quality (Open-Meteo Air Quality)
    const air = (openMeteo.status === 'ok' && openMeteo.air) || {
      usAqi: 42,
      pm10: 25,
      pm25: 12,
      dust: 0
    };

    const temps = activeSources.map((s) => s.temp);
    const avgTemp = Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10;
    const tempSpread = temps.length >= 2 ? Math.round((Math.max(...temps) - Math.min(...temps)) * 10) / 10 : 0;

    // Prefer Open-Meteo's daily precipProb if Yr only approximated it, unless KMA provided real POP
    const precipProb =
      primary.id === 'kma'
        ? primary.precipProb
        : openMeteo.status === 'ok'
          ? Math.max(openMeteo.precipProb || 0, primary.precipProb || 0)
          : primary.precipProb || 0;

    const rawDaily = (openMeteo.status === 'ok' && Array.isArray(openMeteo.dailyForecast)) ? openMeteo.dailyForecast : [];
    // If primary source (e.g., KMA or Yr) reports higher rain prob today than Open-Meteo, reflect it in day 0
    const dailyForecast = rawDaily.map((d, i) =>
      i === 0 ? { ...d, precipProb: Math.max(d.precipProb || 0, precipProb || 0), precipMm: Math.max(d.precipMm || 0, primary.precipMm || 0) } : d
    );
    const { anomalies, dailyWithFlags } = evaluateRainAnomalies(cityName || '현재 위치', dailyForecast);

    return {
      city: cityName || '현재 위치',
      lat,
      lon,
      temp: primary.temp,
      feelsLike: primary.feelsLike,
      minTemp: primary.minTemp,
      maxTemp: primary.maxTemp,
      weatherCode: primary.weatherCode,
      precipProb,
      precipMm: primary.precipMm ?? (openMeteo.status === 'ok' ? openMeteo.precipMm : 0),
      humidity: primary.humidity ?? 50,
      windSpeed: primary.windSpeed ?? 5,
      windDir: primary.windDir ?? (openMeteo.status === 'ok' ? openMeteo.windDir : null),
      windGusts: openMeteo.status === 'ok' ? (openMeteo.windGusts ?? Math.round((primary.windSpeed ?? 5) * 1.4)) : Math.round((primary.windSpeed ?? 5) * 1.4),
      pressureMsl: openMeteo.status === 'ok' ? (openMeteo.pressureMsl ?? 1013) : 1013,
      uvIndex: openMeteo.status === 'ok' ? (openMeteo.uvIndex ?? 2) : 2,
      uvIndexMax: openMeteo.status === 'ok' ? (openMeteo.uvIndexMax ?? 3) : 3,
      pm10: air.pm10,
      pm25: air.pm25,
      usAqi: air.usAqi,
      dust: air.dust ?? 0,
      ozone: air.ozone ?? null,
      no2: air.no2 ?? null,
      primarySourceId: primary.id,
      primarySourceName: primary.name,
      sources: { yr, kma, openMeteo },
      comparison: {
        activeCount: activeSources.length,
        avgTemp,
        tempSpread
      },
      dailyForecast: dailyWithFlags,
      todayHours: (openMeteo.status === 'ok' && Array.isArray(openMeteo.todayHours)) ? openMeteo.todayHours : [],
      rainAnomalies: anomalies,
      fetchedAt: new Date().toISOString(),
      isLive: true
    };
  }

  // -------------------- Air Quality (US AQI + Korea MOE 4-Tier) & 5 Lifestyle Checks --------------------

  function getKoreaAirGrade(pm10, pm25) {
    const g10 = pm10 > 150 ? 4 : pm10 > 80 ? 3 : pm10 > 30 ? 2 : 1;
    const g25 = pm25 > 75 ? 4 : pm25 > 35 ? 3 : pm25 > 15 ? 2 : 1;
    const grade = Math.max(g10, g25);
    const meta = {
      1: { grade: 1, label: '좋음', level: 'ok' },
      2: { grade: 2, label: '보통', level: 'ok' },
      3: { grade: 3, label: '나쁨', level: 'warn' },
      4: { grade: 4, label: '매우나쁨', level: 'bad' }
    };
    return meta[grade];
  }

  function getUsAqiGrade(aqi) {
    const v = Math.round(Number(aqi ?? 40));
    if (v <= 50) return { value: v, label: '좋음 (Good)', short: '좋음', level: 'ok', tier: 1 };
    if (v <= 100) return { value: v, label: '보통 (Moderate)', short: '보통', level: 'ok', tier: 2 };
    if (v <= 150) return { value: v, label: '민감군 주의 (USG)', short: '나쁨(민감군)', level: 'warn', tier: 3 };
    if (v <= 200) return { value: v, label: '나쁨 (Unhealthy)', short: '나쁨', level: 'bad', tier: 4 };
    return { value: v, label: '매우나쁨 (Very Unhealthy)', short: '매우나쁨', level: 'bad', tier: 5 };
  }

  function evaluateAirAndLifestyle(weather) {
    const pm10 = Math.round((weather.pm10 ?? 25) * 10) / 10;
    const pm25 = Math.round((weather.pm25 ?? 12) * 10) / 10;
    const usAqiVal = weather.usAqi !== undefined && weather.usAqi !== null
      ? Math.round(weather.usAqi)
      : calcUsAqiFromPm(pm25, pm10);
    const dust = Math.round((weather.dust ?? 0) * 10) / 10;
    const feels = Math.round(weather.feelsLike ?? weather.temp ?? 15);
    const precipProb = Math.round(weather.precipProb ?? 0);
    const windKmh = Math.round(weather.windSpeed ?? 5);
    const windDirText = formatWindDir(weather.windDir);
    const westerly = isWesterlyInflow(weather.windDir);

    const kr = getKoreaAirGrade(pm10, pm25);
    const us = getUsAqiGrade(usAqiVal);
    // Strict combined severity (worst of Korea MOE 4-tier and US AQI mapped to 4-tier)
    const usMapped4 = us.tier >= 4 ? 4 : us.tier === 3 ? 3 : us.tier === 2 ? 2 : 1;
    const combinedGrade = Math.max(kr.grade, usMapped4);

    // 1. 아이 외출 가능 여부
    let kids;
    if (combinedGrade >= 4 || dust >= 100) {
      kids = {
        key: 'kids',
        title: '아이 외출',
        badge: '외출 자제',
        level: 'bad',
        metric: `AQI ${us.value} · PM2.5 ${pm25} · 체감 ${feels}°C`,
        advice: '고농도 미세먼지·황사로 어린이 실외 활동을 삼가고 실내 놀이로 대체하세요.'
      };
    } else if (combinedGrade === 3 || feels <= -8 || feels >= 33) {
      const reason =
        combinedGrade === 3
          ? '공기질 나쁨/민감군 주의 단계 — 가급적 30분 이내로 줄이고 어린이용 KF80 마스크를 착용하세요.'
          : feels <= -8
            ? `체감 ${feels}°C 강추위 — 방한 완전 무장 후 짧은 외출만 권장합니다.`
            : `체감 ${feels}°C 폭염 — 한낮 외출을 피하고 수분 섭취를 챙기세요.`;
      kids = {
        key: 'kids',
        title: '아이 외출',
        badge: '단시간 주의',
        level: 'warn',
        metric: `AQI ${us.value} · PM2.5 ${pm25} · 체감 ${feels}°C`,
        advice: reason
      };
    } else {
      kids = {
        key: 'kids',
        title: '아이 외출',
        badge: '외출 가능',
        level: 'ok',
        metric: `AQI ${us.value} · PM2.5 ${pm25} · 체감 ${feels}°C`,
        advice:
          kr.grade === 1 && us.tier === 1
            ? '공기가 매우 깨끗해 아이와 야외 산책·놀이터 활동하기 좋은 날입니다.'
            : '공기질 보통 수준으로 아이 외출 무리 없습니다. (호흡기 민감 아이만 장시간 주의)'
      };
    }

    // 2. 마스크 착용 여부
    let mask;
    if (combinedGrade >= 4) {
      mask = {
        key: 'mask',
        title: '마스크 착용',
        badge: 'KF94 필수',
        level: 'bad',
        metric: `환경부 ${kr.label} · AQI ${us.value} (PM10 ${pm10} / PM2.5 ${pm25})`,
        advice: '초미세먼지·US AQI 모두 고농도입니다. 외출 시 KF94 보건용 마스크를 밀착 착용하세요.'
      };
    } else if (combinedGrade === 3) {
      mask = {
        key: 'mask',
        title: '마스크 착용',
        badge: 'KF80+ 권장',
        level: 'warn',
        metric: `환경부 ${kr.label} · AQI ${us.value} (PM10 ${pm10} / PM2.5 ${pm25})`,
        advice: '나쁨·민감군 주의 구간입니다. 출퇴근·도보 이동 시 KF80 이상 마스크 착용을 권장합니다.'
      };
    } else if (combinedGrade === 2) {
      mask = {
        key: 'mask',
        title: '마스크 착용',
        badge: '선택 착용',
        level: 'ok',
        metric: `환경부 ${kr.label} · AQI ${us.value} (PM10 ${pm10} / PM2.5 ${pm25})`,
        advice: '일반인은 착용하지 않아도 됩니다. 비염·천식 등 호흡기 민감군만 예비용으로 챙기세요.'
      };
    } else {
      mask = {
        key: 'mask',
        title: '마스크 착용',
        badge: '착용 불필요',
        level: 'ok',
        metric: `환경부 ${kr.label} · AQI ${us.value} (PM10 ${pm10} / PM2.5 ${pm25})`,
        advice: '한국 환경부·US AQI 모두 좋음 단계로 쾌적합니다. 마스크 없이 외출하세요.'
      };
    }

    // 3. 야외 러닝 가능 여부
    let running;
    const heavyRain = precipProb >= 70 || (weather.precipMm || 0) >= 3;
    if (combinedGrade >= 4 || heavyRain || feels <= -10 || feels >= 32) {
      const why =
        combinedGrade >= 4
          ? '호흡량이 큰 러닝 시 미세먼지 흡입 위험이 큽니다. 실내 트레드밀로 대체하세요.'
          : heavyRain
            ? `강수확률 ${precipProb}%로 노면이 미끄럽습니다. 실내 운동을 권장합니다.`
            : `체감 ${feels}°C 극한 기온으로 체온 조절 부담이 큽니다. 실내 러닝을 권장합니다.`;
      running = {
        key: 'running',
        title: '야외 러닝',
        badge: '실내 권장',
        level: 'bad',
        metric: `AQI ${us.value} · 체감 ${feels}°C · 강수 ${precipProb}%`,
        advice: why
      };
    } else if (combinedGrade === 3 || precipProb >= 40 || feels <= -3 || feels >= 28 || windKmh >= 28) {
      const note =
        combinedGrade === 3
          ? '공기질 나쁨/주의 구간 — 고강도 인터벌은 피하고 30분 이내 저강도 조깅이나 실내 운동 권장.'
          : feels <= -3
            ? `체감 ${feels}°C로 공기가 차갑습니다. 보온 장갑·넥워머 착용 후 충분히 워밍업하세요.`
            : feels >= 28
              ? '더운 날씨 — 이른 아침·해 진 뒤 러닝하고 수분·전해질을 꼭 챙기세요.'
              : '비·바람 변수가 있으니 방수 바람막이나 짧은 코스로 조절하세요.';
      running = {
        key: 'running',
        title: '야외 러닝',
        badge: '강도 조절',
        level: 'warn',
        metric: `AQI ${us.value} · 체감 ${feels}°C · 풍속 ${windKmh}km/h`,
        advice: note
      };
    } else {
      running = {
        key: 'running',
        title: '야외 러닝',
        badge: '러닝 적합',
        level: 'ok',
        metric: `AQI ${us.value} · 체감 ${feels}°C · 강수 ${precipProb}%`,
        advice: '공기질과 기온 모두 야외 러닝하기 쾌적한 조건입니다.'
      };
    }

    // 4. 실내 환기 가능 여부
    let ventilation;
    if (combinedGrade >= 4 || dust >= 80) {
      ventilation = {
        key: 'ventilation',
        title: '실내 환기',
        badge: '환기 자제',
        level: 'bad',
        metric: `PM2.5 ${pm25} · PM10 ${pm10} · 황사 ${dust} µg/m³`,
        advice: '창문을 닫아두고 공기청정기를 강풍~중풍으로 가동하세요. 조리 시에만 레인지후드+1~2분 최소 환기.'
      };
    } else if (combinedGrade === 3 || dust >= 35) {
      ventilation = {
        key: 'ventilation',
        title: '실내 환기',
        badge: '3~5분 짧게',
        level: 'warn',
        metric: `PM2.5 ${pm25} · PM10 ${pm10} · 황사 ${dust} µg/m³`,
        advice: '이산화탄소 배출용으로 3~5분만 짧게 맞통풍 환기한 뒤 바로 창문을 닫고 공기청정기를 켜세요.'
      };
    } else {
      ventilation = {
        key: 'ventilation',
        title: '실내 환기',
        badge: '자연환기 가능',
        level: 'ok',
        metric: `PM2.5 ${pm25} · PM10 ${pm10} · 황사 ${dust} µg/m³`,
        advice:
          kr.grade === 1
            ? '바깥 공기가 매우 좋습니다. 20~30분 이상 충분히 맞통풍 자연환기하세요.'
            : '10~20분 맞통풍 자연환기하기 무난합니다. (환기 후 공기청정기 약풍 유지)'
      };
    }

    // 5. 황사 · 중국발 미세먼지 / 장시간 외출 자제 판단
    let yellowDust;
    const isDustHigh = dust >= 80 || pm10 >= 150;
    const isChinaPmFlow = (westerly && (pm25 > 35 || pm10 > 80 || dust >= 30)) || pm25 > 75;
    if (isDustHigh || combinedGrade >= 4) {
      yellowDust = {
        key: 'yellowDust',
        title: '황사·장시간 외출',
        badge: '장시간 자제',
        level: 'bad',
        metric: `황사 ${dust} µg/m³ · PM10 ${pm10} · PM2.5 ${pm25} · ${windDirText}`,
        advice: westerly
          ? `${windDirText} 타고 황사·중국발 고농도 미세먼지가 유입 중입니다. 장시간 야외 외출을 자제하고 귀가 후 세안하세요.`
          : '황사·초미세먼지 농도가 매우 높습니다. 장시간 실외 체류를 자제하고 실내 활동을 권장합니다.'
      };
    } else if (isChinaPmFlow || dust >= 30 || combinedGrade === 3) {
      yellowDust = {
        key: 'yellowDust',
        title: '황사·장시간 외출',
        badge: '유입 주의',
        level: 'warn',
        metric: `황사 ${dust} µg/m³ · PM10 ${pm10} · PM2.5 ${pm25} · ${windDirText}`,
        advice: westerly
          ? `${windDirText} 계열 바람으로 중국발 미세먼지/황사 유입 가능성이 있습니다. 2시간 이상 장시간 야외 활동을 줄이세요.`
          : '미세먼지 농도가 올라와 있습니다. 장시간 야외 일정은 실내 휴식을 섞어 조절하세요.'
      };
    } else {
      yellowDust = {
        key: 'yellowDust',
        title: '황사·장시간 외출',
        badge: '영향 낮음',
        level: 'ok',
        metric: `황사 ${dust} µg/m³ · PM10 ${pm10} · PM2.5 ${pm25} · ${windDirText}`,
        advice: '황사 및 중국발 초미세먼지 유입 영향이 낮습니다. 장시간 외출·야외 일정에 무리가 없습니다.'
      };
    }

    return {
      korea: kr,
      usAqi: us,
      pm10,
      pm25,
      dust,
      windDirText,
      westerly,
      checks: [kids, mask, running, ventilation, yellowDust]
    };
  }

  // Korean-first free location search (OpenStreetMap Nominatim, CORS: *, supports KR neighborhoods & global cities)
  async function searchLocations(query) {
    const q = String(query || '').trim();
    if (!q) return [];

    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=ko&addressdetails=1&limit=8&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`지역 검색 HTTP ${res.status}`);
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];

    const mapped = rows
      .map((r) => {
        const lat = Math.round(Number(r.lat) * 10000) / 10000;
        const lon = Math.round(Number(r.lon) * 10000) / 10000;
        const addr = r.address || {};
        const cc = String(addr.country_code || '').toLowerCase();
        // Exclude North Korea noise when searching South Korean names
        if (cc === 'kp') return null;

        const shortName =
          r.name ||
          addr.suburb ||
          addr.borough ||
          addr.city ||
          addr.town ||
          addr.county ||
          q;

        const parts = [
          addr.city || addr.county || addr.town,
          addr.borough || addr.suburb,
          addr.state || addr.province,
          cc !== 'kr' ? addr.country : ''
        ].filter((p) => p && p !== shortName);

        const uniqueParts = [...new Set(parts)];
        const sub = uniqueParts.slice(0, 3).join(' · ') || String(r.display_name || '').slice(0, 42);

        return {
          name: shortName,
          sub,
          lat,
          lon,
          isKr: cc === 'kr'
        };
      })
      .filter(Boolean);

    // Sort South Korea results first, deduplicate nearby coords (~3km)
    mapped.sort((a, b) => Number(b.isKr) - Number(a.isKr));
    const dedup = [];
    for (const item of mapped) {
      const dup = dedup.some(
        (d) => Math.abs(d.lat - item.lat) < 0.025 && Math.abs(d.lon - item.lon) < 0.025 && d.name === item.name
      );
      if (!dup) dedup.push(item);
      if (dedup.length >= 6) break;
    }
    return dedup;
  }

  async function reverseGeocodeKorean(lat, lon) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ko&zoom=12&lat=${Number(lat).toFixed(2)}&lon=${Number(lon).toFixed(2)}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const d = await res.json();
      const a = d.address || {};
      const primary = a.borough || a.suburb || a.city || a.county || a.town || a.state || '';
      const parent = [a.city, a.state].filter((x) => x && x !== primary)[0] || '';
      return {
        name: primary || d.name || '내 주변',
        sub: parent ? `${parent} · 근사 위치 (~1km)` : '근사 위치 (~1km)'
      };
    } catch (_) {
      return null;
    }
  }

  async function fetchApproxLocationByIp() {
    const res = await fetch('https://get.geojs.io/v1/ip/geo.json');
    if (!res.ok) throw new Error(`IP 위치 조회 HTTP ${res.status}`);
    const d = await res.json();
    const lat = Math.round(Number(d.latitude) * 100) / 100;
    const lon = Math.round(Number(d.longitude) * 100) / 100;
    if (Number.isNaN(lat) || Number.isNaN(lon)) throw new Error('IP 좌표 파싱 실패');
    const kor = await reverseGeocodeKorean(lat, lon);
    return {
      lat,
      lon,
      name: kor?.name || d.city || '현재 접속 지역',
      sub: kor?.sub || `${d.region || d.country || ''} · IP 근사 (~1km)`
    };
  }

  // Builds 3 customizable commute time slots (default: 출근 08시, 낮 14시, 퇴근 19시) + layering summary
  function buildCommuteTimeline(weather, combo, settings) {
    const sens = Number(settings?.tempSensitivity ?? 0) || 0;
    const inner = settings?.wearInnerwear ? 2.5 : 0;
    const hours = Array.isArray(weather?.todayHours) ? weather.todayHours : [];
    const ch = settings?.commuteHours || {};
    const clampH = (v, fb) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 23 ? Math.round(n) : fb;
    };
    const mHour = clampH(ch.morning, 8);
    const nHour = clampH(ch.noon, 14);
    const eHour = clampH(ch.evening, 19);
    const fmtH = (h) => `${String(h).padStart(2, '0')}시`;
    // Smooth diurnal fallback ratio (min around 05:00 -> 0.05, max around 14:30 -> 0.96)
    const diurnalRatio = (h) => {
      const rad = ((h - 5) / 24) * Math.PI * 2 - Math.PI / 2;
      return Math.max(0.05, Math.min(0.98, 0.5 + 0.46 * Math.sin(rad)));
    };

    const slotDefs = [
      { id: 'morning', label: '출근', timeLabel: fmtH(mHour), targetHour: mHour, fallbackRatio: diurnalRatio(mHour) },
      { id: 'noon', label: '낮·외출', timeLabel: fmtH(nHour), targetHour: nHour, fallbackRatio: diurnalRatio(nHour) },
      { id: 'evening', label: '퇴근', timeLabel: fmtH(eHour), targetHour: eHour, fallbackRatio: diurnalRatio(eHour) }
    ];

    const minT = weather?.minTemp ?? ((weather?.temp ?? 15) - 4);
    const maxT = weather?.maxTemp ?? ((weather?.temp ?? 15) + 4);
    const feelsDiff = (weather?.feelsLike ?? weather?.temp ?? 15) - (weather?.temp ?? 15);
    const nowHour = new Date().getHours();

    const distTo = (h) => {
      const d = Math.abs(nowHour - h);
      return Math.min(d, 24 - d);
    };
    let currentSlotIdx = 0;
    let bestDist = Infinity;
    slotDefs.forEach((d, idx) => {
      const dist = distTo(d.targetHour);
      if (dist < bestDist) {
        bestDist = dist;
        currentSlotIdx = idx;
      }
    });

    const slots = slotDefs.map((def, idx) => {
      const exact = hours.find((h) => h.hour === def.targetHour);
      let temp, feelsLike, precipProb, precipMm, weatherCode;

      if (exact) {
        temp = exact.temp;
        feelsLike = exact.feelsLike;
        precipProb = exact.precipProb;
        precipMm = exact.precipMm;
        weatherCode = exact.weatherCode;
      } else {
        // Synthesize realistic diurnal curve for scenarios or offline mode
        temp = Math.round((minT + (maxT - minT) * def.fallbackRatio) * 10) / 10;
        feelsLike = Math.round((temp + feelsDiff) * 10) / 10;
        precipProb = Math.round(weather?.precipProb ?? 10);
        precipMm = weather?.precipMm ?? 0;
        weatherCode = weather?.weatherCode ?? 0;
        // For suddenRain scenario, simulate morning dry -> evening rain
        if (weather?.id === 'suddenRain') {
          if (def.id === 'morning') { precipProb = 15; precipMm = 0; weatherCode = 2; }
          else if (def.id === 'noon') { precipProb = 45; precipMm = 0.8; weatherCode = 3; }
          else { precipProb = 85; precipMm = 8.4; weatherCode = 63; }
        }
      }

      const effTemp = Math.round((feelsLike + sens + inner) * 10) / 10;
      const isRainy = precipProb >= 45 || precipMm >= 0.5 || weatherCode >= 51;

      let layerAction = '상의 단독';
      let layerTone = 'light';
      if (combo?.outer) {
        if (effTemp <= 15) {
          layerAction = '아우터 착용';
          layerTone = 'warm';
        } else if (effTemp <= 19) {
          layerAction = '가볍게 걸치기';
          layerTone = 'mid';
        } else {
          layerAction = '아우터 벗기';
          layerTone = 'light';
        }
      } else if (effTemp <= 16) {
        layerAction = '겉옷 챙기기';
        layerTone = 'mid';
      } else if (effTemp >= 27) {
        layerAction = '시원한 복장';
        layerTone = 'hot';
      }

      const isCurrent = idx === currentSlotIdx;

      return {
        ...def,
        temp,
        feelsLike,
        effTemp,
        precipProb,
        precipMm,
        weatherCode,
        isRainy,
        layerAction,
        layerTone,
        isCurrent
      };
    });

    // Find first rain onset hour across user's commute window
    let rainStartHour = null;
    const scanStart = Math.min(mHour, nHour, eHour);
    const scanEnd = Math.max(mHour, nHour, eHour, 22);
    if (hours.length > 0) {
      const firstRain = hours.find((h) => h.hour >= scanStart && h.hour <= scanEnd && (h.precipProb >= 50 || h.precipMm >= 0.5 || h.weatherCode >= 51));
      if (firstRain) rainStartHour = firstRain.hour;
    } else if (slots[2].isRainy && !slots[0].isRainy) {
      rainStartHour = Math.max(scanStart + 1, eHour - 1);
    }

    // Build concise 1-line commute layering summary
    const m = slots[0], n = slots[1], e = slots[2];
    const spread = Math.round(Math.max(m.temp, n.temp, e.temp) - Math.min(m.temp, n.temp, e.temp));
    const summaryParts = [];
    if (combo?.outer) {
      if (m.layerTone === 'warm' && n.layerTone === 'light') {
        summaryParts.push(`일교차 ${spread}°C — 출근(${Math.round(m.temp)}°)엔 ${combo.outer.name} 착용, 낮(${Math.round(n.temp)}°)엔 벗고 상의 단독, 퇴근(${Math.round(e.temp)}°)에 다시 걸치세요.`);
      } else if (m.layerTone === 'warm' && n.layerTone === 'mid') {
        summaryParts.push(`아침(${Math.round(m.temp)}°)·퇴근(${Math.round(e.temp)}°)은 쌀쌀하니 ${combo.outer.name} 챙기고, 낮(${Math.round(n.temp)}°)엔 가볍게 오픈 착용하세요.`);
      } else if (m.layerTone === 'warm' && n.layerTone === 'warm') {
        summaryParts.push(`종일 쌀쌀(${Math.round(m.temp)}°~${Math.round(n.temp)}°) — 출근부터 퇴근까지 ${combo.outer.name} 보온 유지하세요.`);
      } else {
        summaryParts.push(`온화한 하루(${Math.round(m.temp)}°~${Math.round(n.temp)}°) — 필요할 때만 겉옷을 가볍게 걸치세요.`);
      }
    } else {
      summaryParts.push(`따뜻한 하루(${Math.round(m.temp)}°~${Math.round(n.temp)}°) — 아우터 없이 가볍게 활동하기 좋습니다.`);
    }

    if (rainStartHour !== null && !m.isRainy) {
      const hrStr = rainStartHour >= 12 ? `오후 ${rainStartHour === 12 ? 12 : rainStartHour - 12}시` : `오전 ${rainStartHour}시`;
      summaryParts.push(`${hrStr}경 비/눈 시작 예보 — 출근할 때 맑아도 우산을 챙기세요.`);
    } else if (m.isRainy || n.isRainy || e.isRainy) {
      summaryParts.push('외출 시간대 강수 예보가 있으니 우산과 방수 아이템을 챙기세요.');
    }

    return {
      slots,
      spread,
      rainStartHour,
      summary: summaryParts.join(' ')
    };
  }

  async function fetchDestinationDailyForecast(lat, lon, days = 5) {
    const dCount = Math.max(2, Math.min(5, Number(days) || 3));
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum` +
      `&timezone=auto&forecast_days=${dCount}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`목적지 예보 조회 실패 (HTTP ${res.status})`);
    const data = await res.json();
    const daily = data.daily || {};
    return (daily.time || []).slice(0, dCount).map((dateStr, i) => {
      const minTemp = Math.round((daily.temperature_2m_min?.[i] ?? 10) * 10) / 10;
      const maxTemp = Math.round((daily.temperature_2m_max?.[i] ?? 18) * 10) / 10;
      const appMin = daily.apparent_temperature_min?.[i] ?? minTemp;
      const appMax = daily.apparent_temperature_max?.[i] ?? maxTemp;
      const avgTemp = Math.round(((minTemp + maxTemp) / 2) * 10) / 10;
      const feelsLike = Math.round(((appMin + appMax) / 2) * 10) / 10;
      return {
        dayNum: i + 1,
        date: dateStr,
        dayLabel: `Day ${i + 1} · ${formatShortKorDate(dateStr)}`,
        weatherCode: daily.weather_code?.[i] ?? 0,
        temp: avgTemp,
        feelsLike,
        minTemp,
        maxTemp,
        precipProb: Math.round(daily.precipitation_probability_max?.[i] ?? 0),
        precipMm: Math.round((daily.precipitation_sum?.[i] ?? 0) * 10) / 10
      };
    });
  }

  function planTravelPacking(wardrobe, dailyList, opts = {}) {
    const Engine = global.WeatherClosetEngine;
    if (!Engine || !Array.isArray(dailyList) || dailyList.length === 0) return null;

    const mode = opts.mode || 'casual';
    const minimizeLuggage = opts.minimizeLuggage !== false;
    const settings = wardrobe.settings || {};

    const packedOuterIds = new Set();
    const packedBottomIds = new Set();
    const packedShoeIds = new Set();
    const usedTopIds = new Set();

    const dayPlans = [];
    const uniqueItemsMap = new Map();
    let needsUmbrella = false;
    let needsInnerwear = false;

    for (const day of dailyList) {
      if (day.precipProb >= 35 || day.precipMm >= 1 || day.weatherCode >= 51) needsUmbrella = true;
      if (day.minTemp <= 3) needsInnerwear = true;

      const dayWeather = {
        temp: day.temp,
        feelsLike: day.feelsLike,
        minTemp: day.minTemp,
        maxTemp: day.maxTemp,
        weatherCode: day.weatherCode,
        precipProb: day.precipProb,
        precipMm: day.precipMm,
        pm10: 25,
        pm25: 12
      };

      const rec = Engine.recommendOutfits(wardrobe, dayWeather, {
        mode,
        avoidYesterday: false,
        tempSensitivity: settings.tempSensitivity ?? 0,
        wearInnerwear: !!settings.wearInnerwear,
        strictRainFilter: settings.strictRainFilter !== false
      });

      let chosen = rec.combos[0] || null;
      if (rec.combos.length > 1) {
        // Score candidate combos for luggage efficiency (reuse outer/bottom/shoes, rotate fresh top)
        let bestScore = -99999;
        for (const c of rec.combos) {
          let s = c.score;
          if (minimizeLuggage) {
            if (c.outer && packedOuterIds.has(c.outer.id)) s += 26;
            if (c.bottom && packedBottomIds.has(c.bottom.id)) s += 20;
            if (c.shoes && packedShoeIds.has(c.shoes.id)) s += 28;
          }
          // Always encourage a fresh top each day!
          if (c.top && usedTopIds.has(c.top.id)) s -= 32;
          if (s > bestScore) {
            bestScore = s;
            chosen = c;
          }
        }
      }

      if (chosen) {
        if (chosen.outer) packedOuterIds.add(chosen.outer.id);
        if (chosen.bottom) packedBottomIds.add(chosen.bottom.id);
        if (chosen.shoes) packedShoeIds.add(chosen.shoes.id);
        if (chosen.top) usedTopIds.add(chosen.top.id);

        [chosen.outer, chosen.top, chosen.bottom, chosen.shoes, chosen.acc].filter(Boolean).forEach((it) => {
          if (!uniqueItemsMap.has(it.id)) {
            uniqueItemsMap.set(it.id, { item: it, days: [] });
          }
          uniqueItemsMap.get(it.id).days.push(day.dayNum);
        });
      }

      dayPlans.push({
        ...day,
        combo: chosen
      });
    }

    const catOrder = { outer: 1, top: 2, bottom: 3, shoes: 4, acc: 5 };
    const packingItems = [...uniqueItemsMap.values()].sort(
      (a, b) => (catOrder[a.item.category] || 9) - (catOrder[b.item.category] || 9)
    );

    const extras = [
      { id: 'extra-underwear', label: `속옷 · 양말 (${dailyList.length}일치 + 여분 1세트)` }
    ];
    if (needsUmbrella) extras.unshift({ id: 'extra-umbrella', label: '접이식 우산 (현지 강수 예보 있음)' });
    if (needsInnerwear) extras.push({ id: 'extra-innerwear', label: '내복 · 히트텍 (현지 아침/밤 최저 3°C 이하)' });

    return {
      daysCount: dailyList.length,
      dayPlans,
      packingItems,
      extras,
      totalClothes: packingItems.length,
      needsUmbrella,
      needsInnerwear
    };
  }

  // -------------------- UV Index & Tropical Cyclone (Typhoon / Hurricane / Cyclone / Willy-Willy) --------------------

  function evaluateUvIndex(weather) {
    const current = Math.max(0, Math.round((Number(weather?.uvIndex ?? 0)) * 10) / 10);
    const max = Math.max(current, Math.round((Number(weather?.uvIndexMax ?? current)) * 10) / 10);
    let peakHour = 13;
    let peakHourVal = -1;
    if (Array.isArray(weather?.todayHours)) {
      weather.todayHours.forEach((h) => {
        if (typeof h.uvIndex === 'number' && h.uvIndex > peakHourVal) {
          peakHourVal = h.uvIndex;
          peakHour = h.hour;
        }
      });
    }
    const ref = max >= current ? max : current;
    let grade = 1, label = '낮음', level = 'ok', color = '#16a34a', advice = '자외선 위험이 낮습니다. 별도 차단 없이 평소대로 외출하셔도 됩니다.';
    if (ref >= 11) {
      grade = 5; label = '위험'; level = 'bad'; color = '#7e22ce';
      advice = '수십 분 내 피부 화상 위험! 한낮 직사광선을 피하고 SPF50+ 선크림·선글라스·양산으로 완전 차단하세요.';
    } else if (ref >= 8) {
      grade = 4; label = '매우 높음'; level = 'bad'; color = '#dc2626';
      advice = '오전 10시~오후 3시 그늘 위주로 이동하고 SPF50+ 선크림·선글라스·모자를 꼭 챙기세요.';
    } else if (ref >= 6) {
      grade = 3; label = '높음'; level = 'warn'; color = '#ea580c';
      advice = '자외선이 강합니다. SPF30+ 선크림을 바르고 선글라스나 모자·양산 착용을 권장합니다.';
    } else if (ref >= 3) {
      grade = 2; label = '보통'; level = 'ok'; color = '#ca8a04';
      advice = '2~3시간 이상 야외 활동 시 선크림을 바르고 모자나 선글라스를 챙기면 좋습니다.';
    }
    const pct = Math.min(100, Math.max(3, Math.round((ref / 11.5) * 100)));
    return { current, max, ref, peakHour, grade, label, level, color, advice, pct };
  }

  function getCycloneRegionInfo(lat, lon) {
    const la = typeof lat === 'number' ? lat : 37.5665;
    const lo = typeof lon === 'number' ? lon : 126.9780;
    if (la >= 0 && lo >= 100 && lo <= 180) {
      return {
        basin: '북서태평양',
        term: '태풍',
        fullTerm: '태풍 (Typhoon)',
        agencyName: '기상청 태풍정보',
        agencyUrl: 'https://www.weather.go.kr/w/typhoon/ko/weather/typhoon_02.jsp'
      };
    }
    if (la >= 0 && (lo < 0 || lo > 180)) {
      return {
        basin: '대서양 · 동태평양',
        term: '허리케인',
        fullTerm: '허리케인 (Hurricane)',
        agencyName: '미국 NHC 허리케인센터',
        agencyUrl: 'https://www.nhc.noaa.gov/'
      };
    }
    if (la < 0 && lo >= 105 && lo <= 165) {
      return {
        basin: '호주 · 남서태평양',
        term: '사이클론 · 윌리윌리',
        fullTerm: '사이클론 / 윌리윌리 (Cyclone · Willy-Willy)',
        agencyName: '호주 기상청 BOM',
        agencyUrl: 'http://www.bom.gov.au/cyclone/'
      };
    }
    return {
      basin: '인도양 · 남반구',
      term: '사이클론',
      fullTerm: '사이클론 (Cyclone)',
      agencyName: 'JTWC 열대저기압센터',
      agencyUrl: 'https://www.metoc.navy.mil/jtwc/jtwc.html'
    };
  }

  function evaluateTropicalCyclone(weather) {
    const region = getCycloneRegionInfo(weather?.lat, weather?.lon);
    const curPressure = Math.round(Number(weather?.pressureMsl ?? 1013));
    const curWind = Math.round(Number(weather?.windSpeed ?? 5));
    const curGust = Math.round(Number(weather?.windGusts ?? Math.round(curWind * 1.4)));
    const curPrecip = Math.round(Number(weather?.precipMm ?? 0) * 10) / 10;

    const candidates = [
      {
        dayIndex: 0,
        dayLabel: '오늘',
        minPressure: curPressure,
        windMax: curWind,
        gustMax: curGust,
        precipMm: curPrecip
      }
    ];

    if (Array.isArray(weather?.dailyForecast)) {
      weather.dailyForecast.forEach((d, idx) => {
        candidates.push({
          dayIndex: idx,
          dayLabel: d.dayLabel || (idx === 0 ? '오늘' : idx === 1 ? '내일' : formatShortKorDate(d.date)),
          minPressure: Math.round(Number(d.minPressure ?? curPressure)),
          windMax: Math.round(Number(d.windMax ?? curWind)),
          gustMax: Math.round(Number(d.gustMax ?? curGust)),
          precipMm: Math.round(Number(d.precipMm ?? 0) * 10) / 10
        });
      });
    }

    let worst = null;
    for (const c of candidates) {
      const isDanger =
        c.minPressure <= 992 ||
        c.windMax >= 62 || // >= 17.2 m/s (WMO Tropical Storm / Typhoon threshold)
        (c.gustMax >= 85 && c.precipMm >= 40);
      const isWatch =
        !isDanger &&
        ((c.minPressure <= 1000 && (c.windMax >= 43 || c.gustMax >= 62)) ||
          (c.windMax >= 50 && c.precipMm >= 30) ||
          (c.gustMax >= 72 && c.precipMm >= 25));

      const rank = isDanger ? 2 : isWatch ? 1 : 0;
      if (rank > 0) {
        if (!worst || rank > worst.rank || (rank === worst.rank && c.minPressure < worst.minPressure)) {
          worst = { ...c, rank };
        }
      }
    }

    const peakWind = Math.max(...candidates.map((c) => c.windMax));
    const peakGust = Math.max(...candidates.map((c) => c.gustMax));
    const lowestPressure = Math.min(...candidates.map((c) => c.minPressure));

    if (worst && worst.rank === 2) {
      const windMs = (worst.windMax / 3.6).toFixed(1);
      return {
        level: 'bad',
        status: 'danger',
        region,
        badge: `${region.term} 경보 · 직접 영향권`,
        title: `${worst.dayLabel} ${region.fullTerm} 접근·강풍 폭우 경보`,
        metric: `최저기압 ${worst.minPressure} hPa · 최대풍속 ${worst.windMax}km/h (${windMs}m/s) · 돌풍 ${worst.gustMax}km/h · 강수 ${worst.precipMm}mm`,
        advice: `열대성 저기압 직접 영향권 수준입니다. 우산 파손 위험이 매우 크므로 방수 레인코트·방수화를 착용하고 가급적 외출을 자제하세요.`,
        targetDay: worst.dayLabel,
        pressureMsl: worst.minPressure,
        peakWind: worst.windMax,
        peakGust: worst.gustMax
      };
    }

    if (worst && worst.rank === 1) {
      const windMs = (worst.windMax / 3.6).toFixed(1);
      return {
        level: 'warn',
        status: 'watch',
        region,
        badge: `${region.term} 예비 주의 · 간접 영향`,
        title: `${worst.dayLabel} 강한 저기압·${region.term} 간접 영향 예보`,
        metric: `예상 최저기압 ${worst.minPressure} hPa · 풍속 ${worst.windMax}km/h (${windMs}m/s) · 돌풍 ${worst.gustMax}km/h · 강수 ${worst.precipMm}mm`,
        advice: `강한 비바람이 예보되어 있습니다. 바람에 강한 방수 아우터와 튼튼한 우산을 준비하고 공식 특보를 확인하세요.`,
        targetDay: worst.dayLabel,
        pressureMsl: worst.minPressure,
        peakWind: worst.windMax,
        peakGust: worst.gustMax
      };
    }

    return {
      level: 'ok',
      status: 'calm',
      region,
      badge: `${region.term} 영향 없음`,
      title: `향후 5일 열대성 저기압(${region.term}) 직접 영향 없음`,
      metric: `현재 기압 ${curPressure} hPa · 5일 최저 ${lowestPressure} hPa · 최대돌풍 ${peakGust}km/h`,
      advice: `${region.basin} 기준(태풍·허리케인·사이클론·윌리윌리) 기압·돌풍·폭우 5일 사전 감시 중이며 현재 특이 징후가 없습니다.`,
      targetDay: null,
      pressureMsl: curPressure,
      peakWind,
      peakGust
    };
  }

  global.WeatherProviders = {
    loadApiConfig,
    saveApiConfig,
    loadForecastHistory,
    mergeExternalForecastHistory,
    evaluateRainAnomalies,
    evaluateUvIndex,
    getCycloneRegionInfo,
    evaluateTropicalCyclone,
    buildCommuteTimeline,
    fetchDestinationDailyForecast,
    planTravelPacking,
    latLonToKmaGrid,
    calcUsAqiFromPm,
    formatWindDir,
    searchLocations,
    reverseGeocodeKorean,
    fetchApproxLocationByIp,
    fetchMultiSourceWeather,
    fetchOpenMeteo,
    fetchYrMetNorway,
    fetchKmaDirect,
    evaluateAirAndLifestyle
  };
})(typeof window !== 'undefined' ? window : globalThis);
