// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: tshirt;

/* ============================================================================
 * 몇도룩 · 날씨 연동 비주얼 코디 위젯 (iOS Scriptable)
 * - Open-Meteo 무료 API (날씨 + 강수 + 미세먼지 PM10/PM2.5, API 키 불필요)
 * - Supabase 3기기 실시간 동기화 지원 (wardrobe-cloud.json 또는 아래 상수 설정)
 *   → 클라우드 미설정 시 iCloud Drive/Scriptable/wardrobe.json 자동 폴백
 * - 하이브리드 비주얼 코디 카드:
 *   → 실물 사진(photoUrl)이 있으면 캐시 후 실물 사진 표시
 *   → 사진이 없으면 DrawContext 2D 그래픽으로 옷 종류·색상 자동 일러스트 렌더링
 * - Small / Medium / Large 위젯 지원
 * - Widget Parameter 예시: "auto" | "dark" | "light" | "auto,work" | "dark,casual"
 * ============================================================================ */

// (선택) wardrobe-cloud.json 파일 대신 여기에 직접 입력해도 됩니다.
const INLINE_CLOUD_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  syncKey: ""
};

const PWA_APP_URL = "https://asdfghjkl54.github.io/-weather-closet/";
const CLOUD_CONFIG_FILENAME = "wardrobe-cloud.json";
const WARDROBE_FILENAME = "wardrobe.json";
const WEATHER_CACHE_FILENAME = "weather-closet-cache.json";
const FALLBACK_LOCATION = { name: "서울", lat: 37.5665, lon: 126.9780 };

const COLOR_META = {
  black: { label: "블랙", hex: "#1e293b", neutral: true },
  white: { label: "화이트", hex: "#f8fafc", neutral: true },
  cream: { label: "아이보리", hex: "#f5f0e1", neutral: true },
  gray: { label: "그레이", hex: "#94a3b8", neutral: true },
  charcoal: { label: "차콜", hex: "#374151", neutral: true },
  beige: { label: "베이지", hex: "#d6c3a5", neutral: true },
  navy: { label: "네이비", hex: "#1e3a5f", neutral: true },
  brown: { label: "브라운", hex: "#7c4a2d", neutral: false },
  khaki: { label: "카키", hex: "#6b705c", neutral: false },
  denim: { label: "데님", hex: "#4b6cb7", neutral: false },
  blue: { label: "블루", hex: "#3b82f6", neutral: false },
  olive: { label: "올리브", hex: "#556b2f", neutral: false },
  burgundy: { label: "버건디", hex: "#7f1d1d", neutral: false },
  green: { label: "그린", hex: "#15803d", neutral: false },
  pink: { label: "핑크", hex: "#f472b6", neutral: false }
};

const CATEGORY_LABEL = {
  outer: "아우터",
  top: "상의",
  bottom: "하의",
  shoes: "신발",
  acc: "소품"
};

const DEFAULT_WARDROBE = {
  version: 1,
  settings: { mode: "auto", avoidYesterday: true },
  history: [],
  items: [
    { id: "outer-1", name: "블랙 롱패딩", category: "outer", minTemp: -20, maxTemp: 3, rainOk: true, color: "black", style: "만능", available: true },
    { id: "outer-2", name: "네이비 울코트", category: "outer", minTemp: -2, maxTemp: 9, rainOk: false, color: "navy", style: "출근", available: true },
    { id: "outer-4", name: "베이지 트렌치코트", category: "outer", minTemp: 10, maxTemp: 18, rainOk: true, color: "beige", style: "출근", available: true },
    { id: "outer-5", name: "카키 방수 바람막이", category: "outer", minTemp: 11, maxTemp: 21, rainOk: true, color: "khaki", style: "캐주얼", available: true },
    { id: "top-1", name: "아이보리 캐시미어 니트", category: "top", minTemp: -15, maxTemp: 12, rainOk: true, color: "cream", style: "출근", available: true },
    { id: "top-4", name: "화이트 옥스포드 셔츠", category: "top", minTemp: 8, maxTemp: 24, rainOk: true, color: "white", style: "출근", available: true },
    { id: "top-7", name: "화이트 코튼 반팔티", category: "top", minTemp: 22, maxTemp: 40, rainOk: true, color: "white", style: "만능", available: true },
    { id: "bottom-1", name: "차콜 울 슬랙스", category: "bottom", minTemp: -15, maxTemp: 14, rainOk: true, color: "charcoal", style: "출근", available: true },
    { id: "bottom-2", name: "블랙 슬랙스", category: "bottom", minTemp: 5, maxTemp: 26, rainOk: true, color: "black", style: "출근", available: true },
    { id: "bottom-3", name: "중청 스트레이트 데님", category: "bottom", minTemp: -10, maxTemp: 24, rainOk: true, color: "denim", style: "캐주얼", available: true },
    { id: "bottom-5", name: "네이비 린넨 팬츠", category: "bottom", minTemp: 22, maxTemp: 40, rainOk: true, color: "navy", style: "출근", available: true },
    { id: "shoes-1", name: "블랙 레더 더비슈즈", category: "shoes", minTemp: -15, maxTemp: 26, rainOk: false, color: "black", style: "출근", available: true },
    { id: "shoes-2", name: "고어텍스 블랙 스니커즈", category: "shoes", minTemp: -15, maxTemp: 35, rainOk: true, color: "black", style: "만능", available: true }
  ]
};

// -------------------- Cloud & File I/O --------------------

function getWardrobeFM() {
  try {
    return FileManager.iCloud();
  } catch (_) {
    return FileManager.local();
  }
}

async function loadCloudConfig() {
  if (INLINE_CLOUD_CONFIG.supabaseUrl && INLINE_CLOUD_CONFIG.supabaseAnonKey && INLINE_CLOUD_CONFIG.syncKey) {
    return {
      url: INLINE_CLOUD_CONFIG.supabaseUrl.replace(/\/+$/, ""),
      anonKey: INLINE_CLOUD_CONFIG.supabaseAnonKey.trim(),
      syncKey: INLINE_CLOUD_CONFIG.syncKey.trim()
    };
  }
  const fm = getWardrobeFM();
  const path = fm.joinPath(fm.documentsDirectory(), CLOUD_CONFIG_FILENAME);
  try {
    if (fm.fileExists(path)) {
      if (fm.isFileStoredIniCloud(path) && !fm.isFileDownloaded(path)) {
        await fm.downloadFileFromiCloud(path);
      }
      const parsed = JSON.parse(fm.readString(path));
      if (parsed && parsed.supabaseUrl && parsed.supabaseAnonKey && parsed.syncKey) {
        return {
          url: String(parsed.supabaseUrl).replace(/\/+$/, ""),
          anonKey: String(parsed.supabaseAnonKey).trim(),
          syncKey: String(parsed.syncKey).trim()
        };
      }
    }
  } catch (e) {
    console.log("Cloud config load error: " + e);
  }
  return null;
}

async function fetchCloudWardrobe(cfg) {
  if (!cfg) return null;
  try {
    const req = new Request(`${cfg.url}/rest/v1/rpc/get_wardrobe`);
    req.method = "POST";
    req.timeoutInterval = 8;
    req.headers = {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      "Content-Type": "application/json"
    };
    req.body = JSON.stringify({ p_sync_key: cfg.syncKey });
    const rows = await req.loadJSON();
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (row && row.data && Array.isArray(row.data.items)) {
      row.data.updatedAt = row.updated_at || row.data.updatedAt || new Date().toISOString();
      return row.data;
    }
  } catch (e) {
    console.log("Cloud pull failed (using local cache): " + e);
  }
  return null;
}

async function pushCloudWardrobe(cfg, data) {
  if (!cfg) return false;
  try {
    const req = new Request(`${cfg.url}/rest/v1/rpc/upsert_wardrobe`);
    req.method = "POST";
    req.timeoutInterval = 8;
    req.headers = {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      "Content-Type": "application/json"
    };
    req.body = JSON.stringify({ p_sync_key: cfg.syncKey, p_data: data });
    await req.loadJSON();
    return true;
  } catch (e) {
    console.log("Cloud push failed: " + e);
    return false;
  }
}

async function loadLocalWardrobe() {
  const fm = getWardrobeFM();
  const path = fm.joinPath(fm.documentsDirectory(), WARDROBE_FILENAME);
  try {
    if (fm.fileExists(path)) {
      if (fm.isFileStoredIniCloud(path) && !fm.isFileDownloaded(path)) {
        await fm.downloadFileFromiCloud(path);
      }
      const parsed = JSON.parse(fm.readString(path));
      if (parsed && Array.isArray(parsed.items)) return parsed;
    }
  } catch (e) {
    console.log("Local wardrobe load error: " + e);
  }
  return null;
}

function saveLocalWardrobe(data) {
  const fm = getWardrobeFM();
  const path = fm.joinPath(fm.documentsDirectory(), WARDROBE_FILENAME);
  data.updatedAt = data.updatedAt || new Date().toISOString();
  try {
    fm.writeString(path, JSON.stringify(data, null, 2));
  } catch (e) {
    console.log("Local wardrobe save error: " + e);
  }
}

async function loadWardrobe(cloudCfg) {
  const [cloudData, localData] = await Promise.all([
    fetchCloudWardrobe(cloudCfg),
    loadLocalWardrobe()
  ]);

  if (cloudData) {
    saveLocalWardrobe(cloudData);
    return cloudData;
  }
  if (localData) return localData;
  return JSON.parse(JSON.stringify(DEFAULT_WARDROBE));
}

async function saveWardrobe(data, cloudCfg) {
  data.updatedAt = new Date().toISOString();
  saveLocalWardrobe(data);
  if (cloudCfg) {
    await pushCloudWardrobe(cloudCfg, data);
  }
}

function loadWeatherCache() {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.cacheDirectory(), WEATHER_CACHE_FILENAME);
  try {
    if (fm.fileExists(path)) return JSON.parse(fm.readString(path));
  } catch (_) {}
  return null;
}

function saveWeatherCache(weather) {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.cacheDirectory(), WEATHER_CACHE_FILENAME);
  try {
    fm.writeString(path, JSON.stringify(weather));
  } catch (_) {}
}

// -------------------- Location & Weather --------------------

async function resolveLocation(wardrobe, forceFixed) {
  // Resolve user's saved default city from Supabase-synced wardrobe.customCities
  let savedFallback = FALLBACK_LOCATION;
  if (wardrobe && Array.isArray(wardrobe.customCities) && wardrobe.customCities.length > 0) {
    const defId = wardrobe.settings && wardrobe.settings.defaultCity;
    const found = wardrobe.customCities.find((c) => c.id === defId) || wardrobe.customCities[0];
    if (found && typeof found.lat === "number" && typeof found.lon === "number") {
      savedFallback = { name: found.name || "내 지역", lat: found.lat, lon: found.lon };
    }
  }

  if (forceFixed) return savedFallback;

  try {
    Location.setAccuracyToThreeKilometers();
    const loc = await Location.current();
    // Round to ~1km neighborhood precision for privacy
    const lat = Math.round(loc.latitude * 100) / 100;
    const lon = Math.round(loc.longitude * 100) / 100;
    let cityName = savedFallback.name;
    try {
      const geo = await Location.reverseGeocode(lat, lon);
      if (geo && geo[0]) {
        cityName = geo[0].locality || geo[0].subAdministrativeArea || geo[0].administrativeArea || savedFallback.name;
      }
    } catch (_) {}
    return { name: cityName, lat, lon };
  } catch (_) {
    return savedFallback;
  }
}

async function fetchWeather(wardrobe, cloudCfg, forceFixed) {
  const loc = await resolveLocation(wardrobe, forceFixed);
  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,uv_index` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max` +
    `&timezone=Asia%2FSeoul&forecast_days=3`;

  const airUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.lat}&longitude=${loc.lon}` +
    `&current=us_aqi,pm10,pm2_5,dust&timezone=Asia%2FSeoul`;

  const yrUrl =
    `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${Number(loc.lat).toFixed(4)}&lon=${Number(loc.lon).toFixed(4)}`;

  try {
    const wReq = new Request(weatherUrl);
    wReq.timeoutInterval = 10;
    const wData = await wReq.loadJSON();

    let aData = null;
    try {
      const aReq = new Request(airUrl);
      aReq.timeoutInterval = 8;
      aData = await aReq.loadJSON();
    } catch (_) {}

    let yrTemp = null;
    try {
      const yReq = new Request(yrUrl);
      yReq.timeoutInterval = 6;
      yReq.headers = { "User-Agent": "TodayCoordiWidget/1.0 github.com/asdfghjkl54" };
      const yData = await yReq.loadJSON();
      const t = yData?.properties?.timeseries?.[0]?.data?.instant?.details?.air_temperature;
      if (typeof t === "number") yrTemp = Math.round(t * 10) / 10;
    } catch (_) {}

    let kmaData = null;
    if (cloudCfg && cloudCfg.url) {
      try {
        const kReq = new Request(`${cloudCfg.url}/functions/v1/kma-weather?lat=${Number(loc.lat).toFixed(4)}&lon=${Number(loc.lon).toFixed(4)}`);
        kReq.timeoutInterval = 6;
        if (cloudCfg.anonKey) kReq.headers = { apikey: cloudCfg.anonKey };
        const parsed = await kReq.loadJSON();
        if (parsed && parsed.status === "ok") kmaData = parsed;
      } catch (_) {}
    }

    const cur = wData.current || {};
    const daily = wData.daily || {};
    const air = (aData && aData.current) || {};

    const weather = {
      city: loc.name,
      lat: loc.lat,
      lon: loc.lon,
      temp: kmaData ? kmaData.temp : Math.round((cur.temperature_2m ?? 15) * 10) / 10,
      yrTemp,
      feelsLike: kmaData ? kmaData.feelsLike : Math.round((cur.apparent_temperature ?? cur.temperature_2m ?? 15) * 10) / 10,
      minTemp: kmaData ? kmaData.minTemp : Math.round((daily.temperature_2m_min?.[0] ?? (cur.temperature_2m - 4)) * 10) / 10,
      maxTemp: kmaData ? kmaData.maxTemp : Math.round((daily.temperature_2m_max?.[0] ?? (cur.temperature_2m + 4)) * 10) / 10,
      weatherCode: kmaData ? kmaData.weatherCode : (cur.weather_code ?? 0),
      precipProb: kmaData ? kmaData.precipProb : (daily.precipitation_probability_max?.[0] ?? 0),
      precipMm: kmaData ? kmaData.precipMm : (daily.precipitation_sum?.[0] ?? cur.precipitation ?? 0),
      windSpeed: kmaData ? kmaData.windSpeed : Math.round((cur.wind_speed_10m ?? 5) * 10) / 10,
      windDir: kmaData && kmaData.windDir !== null ? kmaData.windDir : (cur.wind_direction_10m ?? null),
      windGusts: Math.round((cur.wind_gusts_10m ?? daily.wind_gusts_10m_max?.[0] ?? 10) * 10) / 10,
      pressureMsl: Math.round(cur.pressure_msl ?? 1013),
      uvIndexMax: Math.round((daily.uv_index_max?.[0] ?? cur.uv_index ?? 2) * 10) / 10,
      cycloneAlert:
        (cur.pressure_msl && cur.pressure_msl <= 992) ||
        (cur.wind_speed_10m && cur.wind_speed_10m >= 62) ||
        ((daily.wind_speed_10m_max || []).some((w) => w >= 62)) ||
        ((daily.wind_gusts_10m_max || []).some((g) => g >= 85)),
      pm10: Math.round((air.pm10 ?? 25) * 10) / 10,
      pm25: Math.round((air.pm2_5 ?? 12) * 10) / 10,
      usAqi: Math.round(air.us_aqi ?? 42),
      dust: Math.round((air.dust ?? 0) * 10) / 10,
      fetchedAt: new Date().toISOString()
    };
    saveWeatherCache(weather);
    return weather;
  } catch (e) {
    const cached = loadWeatherCache();
    if (cached) {
      cached.city = `${cached.city} (캐시)`;
      return cached;
    }
    return {
      city: "서울 (오프라인)",
      lat: FALLBACK_LOCATION.lat,
      lon: FALLBACK_LOCATION.lon,
      temp: 14,
      yrTemp: null,
      feelsLike: 13,
      minTemp: 8,
      maxTemp: 18,
      weatherCode: 1,
      precipProb: 15,
      precipMm: 0,
      windSpeed: 6,
      windDir: null,
      pm10: 30,
      pm25: 15,
      usAqi: 52,
      dust: 0
    };
  }
}

// -------------------- Weather & Outfit Rule Engine --------------------

function getWeatherInfo(code) {
  if (code === 0) return { label: "맑음", icon: "☀️", theme: "sunny" };
  if (code <= 2) return { label: "구름 조금", icon: "⛅", theme: "sunny" };
  if (code === 3) return { label: "흐림", icon: "☁️", theme: "cloudy" };
  if (code === 45 || code === 48) return { label: "안개", icon: "🌫️", theme: "cloudy" };
  if (code >= 51 && code <= 67) return { label: "비", icon: "🌧️", theme: "rain" };
  if (code >= 71 && code <= 77) return { label: "눈", icon: "❄️", theme: "snow" };
  if (code >= 80 && code <= 82) return { label: "소나기", icon: "🌦️", theme: "rain" };
  if (code >= 85 && code <= 86) return { label: "눈보라", icon: "🌨️", theme: "snow" };
  if (code >= 95) return { label: "천둥번개", icon: "⛈️", theme: "rain" };
  return { label: "흐림", icon: "☁️", theme: "cloudy" };
}

function judgeUmbrella(w) {
  const prob = w.precipProb || 0;
  const mm = w.precipMm || 0;
  if (prob >= 60 || mm >= 2 || w.weatherCode >= 51) {
    return { needed: true, level: "high", title: "우산 필수", short: "우산 챙김", icon: "☂️" };
  }
  if (prob >= 30 || mm > 0) {
    return { needed: true, level: "medium", title: "접이식 우산", short: "작은 우산", icon: "🌂" };
  }
  return { needed: false, level: "low", title: "우산 불필요", short: "우산 없음", icon: "☀️" };
}

function judgeMask(w) {
  const pm10 = w.pm10 ?? 25;
  const pm25 = w.pm25 ?? 12;
  const aqi = w.usAqi ?? 45;
  const g10 = pm10 > 150 ? 4 : pm10 > 80 ? 3 : pm10 > 30 ? 2 : 1;
  const g25 = pm25 > 75 ? 4 : pm25 > 35 ? 3 : pm25 > 15 ? 2 : 1;
  const gAqi = aqi > 150 ? 4 : aqi > 100 ? 3 : aqi > 50 ? 2 : 1;
  const grade = Math.max(g10, g25, gAqi);

  if (grade === 4) return { needed: true, grade, gradeText: "매우나쁨", title: `KF94 필수 · AQI ${aqi}`, short: `KF94 · AQI ${aqi}`, icon: "😷" };
  if (grade === 3) return { needed: true, grade, gradeText: "나쁨", title: `마스크 권장 · AQI ${aqi}`, short: `마스크 · AQI ${aqi}`, icon: "😷" };
  if (grade === 2) return { needed: false, grade, gradeText: "보통", title: `보통 · AQI ${aqi}`, short: `AQI ${aqi} 보통`, icon: "🙂" };
  return { needed: false, grade, gradeText: "좋음", title: `좋음 · AQI ${aqi}`, short: `AQI ${aqi} 좋음`, icon: "🌿" };
}

function summarizeLifestyle(w, mask) {
  const feels = Math.round(w.feelsLike ?? w.temp ?? 15);
  const dust = Math.round(w.dust ?? 0);
  const g = mask.grade || 2;
  const kids = g >= 4 || dust >= 100 ? "자제" : (g === 3 || feels <= -8 || feels >= 33) ? "단시간 주의" : "가능";
  const run = g >= 4 || (w.precipProb || 0) >= 70 || feels <= -10 || feels >= 32 ? "실내 권장" : (g === 3 || feels <= -3 || feels >= 28) ? "강도 조절" : "가능";
  const vent = g >= 4 || dust >= 80 ? "환기 자제" : (g === 3 || dust >= 35) ? "3~5분 짧게" : "자연환기 가능";
  const yellow = dust >= 80 || g >= 4 ? "장시간 외출 자제" : (dust >= 30 || g === 3) ? "유입 주의" : "영향 낮음";
  return { kids, run, vent, yellow, dust };
}

function formatDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getTargetStyle(mode) {
  if (mode === "work" || mode === "출근") return "출근";
  if (mode === "casual" || mode === "캐주얼") return "캐주얼";
  if (mode === "date" || mode === "데이트") return "데이트";
  if (mode === "wedding" || mode === "하객" || mode === "하객룩") return "하객";
  if (mode === "sport" || mode === "운동") return "운동";
  const day = new Date().getDay();
  return (day === 0 || day === 6) ? "캐주얼" : "출근";
}

function getYesterdayIds(history) {
  const ids = new Set();
  if (!Array.isArray(history)) return ids;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yKey = formatDateKey(y);
  for (const h of history) {
    if (h.date === yKey && Array.isArray(h.itemIds)) {
      for (const id of h.itemIds) ids.add(id);
    }
  }
  return ids;
}

function scoreItem(item, weather, targetStyle, isRainy, yesterdayIds, effTempOverride) {
  if (!item || item.available === false || item.archived === true) return -9999;
  const effTemp = effTempOverride !== undefined ? effTempOverride : (weather.feelsLike ?? weather.temp);
  let score = 50;

  if (effTemp >= item.minTemp && effTemp <= item.maxTemp) {
    const center = (item.minTemp + item.maxTemp) / 2;
    const halfSpan = Math.max(1, (item.maxTemp - item.minTemp) / 2);
    score += 30 + (1 - Math.min(1, Math.abs(effTemp - center) / halfSpan)) * 15;
  } else {
    const dist = effTemp < item.minTemp ? item.minTemp - effTemp : effTemp - item.maxTemp;
    if (dist > 7) return -500 - dist * 10;
    score -= dist * 14;
  }

  if (isRainy) score += item.rainOk ? 16 : -32;

  if (targetStyle === "데이트") {
    if (item.style === "데이트") score += 22;
    else if (item.style === "포멀" || item.style === "출근" || item.style === "만능") score += 14;
    else if (item.style === "캐주얼") score += 10;
    else if (item.style === "운동") score -= 18;
  } else if (targetStyle === "하객") {
    if (item.style === "하객" || item.style === "포멀") score += 24;
    else if (item.style === "출근") score += 18;
    else if (item.style === "만능") score += 10;
    else if (item.style === "캐주얼") score -= 12;
    else if (item.style === "운동") score -= 28;
  } else if (targetStyle === "운동") {
    if (item.style === "운동") score += 24;
    else if (item.style === "캐주얼") score += 12;
    else if (item.style === "만능") score += 8;
    else if (item.style === "출근") score -= 14;
    else if (item.style === "포멀" || item.style === "하객") score -= 26;
  } else if (item.style === targetStyle) score += 18;
  else if (item.style === "만능") score += 12;
  else if (targetStyle === "출근" && (item.style === "포멀" || item.style === "하객")) score += 14;
  else if (targetStyle === "캐주얼" && (item.style === "운동" || item.style === "데이트")) score += 10;
  else score -= 8;

  if (yesterdayIds.has(item.id)) score -= 22;
  return score;
}

function scoreColorHarmony(items) {
  const colors = items.filter(Boolean).map((i) => i.color || "black");
  if (colors.length <= 1) return 10;
  const nonNeutral = new Set();
  for (const c of colors) {
    if (COLOR_META[c] && !COLOR_META[c].neutral) nonNeutral.add(c);
  }
  let score = nonNeutral.size <= 1 ? 14 : nonNeutral.size === 2 ? 4 : -12;
  const uniq = new Set(colors);
  if (uniq.size >= 2 && uniq.size <= 3) score += 8;
  const has = (c) => colors.includes(c);
  if ((has("navy") && has("beige")) || (has("navy") && has("white")) || (has("navy") && has("cream"))) score += 6;
  if ((has("charcoal") && has("cream")) || (has("black") && has("white")) || (has("beige") && has("white"))) score += 6;
  return score;
}

function detectPattern(item) {
  if (!item) return "solid";
  if (item.pattern) return item.pattern;
  const low = String(item.name || "").toLowerCase();
  if (/(페인팅|페인트|스플래터|타이다이|워싱|디스트로이드)/.test(low)) return "painting";
  if (/(프린팅|프린트|그래픽|로고|레터링)/.test(low)) return "graphic";
  if (/(체크|타탄|글렌|깅엄|아가일)/.test(low)) return "check";
  if (/(스트라이프|줄무늬|단가라)/.test(low)) return "stripe";
  if (/(케이블|코듀로이|골지|트위드|헤링본)/.test(low)) return "texture";
  return "solid";
}

function scorePatternHarmony(items) {
  const stmt = items.filter((it) => it && ["outer", "top", "bottom"].includes(it.category) && ["stripe", "check", "graphic", "painting"].includes(detectPattern(it)));
  if (stmt.length === 0) return 6;
  if (stmt.length === 1) return 10;
  if (stmt.length === 2) return -20;
  return -35;
}

function recommendOutfits(wardrobe, weather, modeOverride) {
  const settings = wardrobe.settings || {};
  const targetStyle = getTargetStyle(modeOverride || settings.mode || "auto");
  const avoidYesterday = settings.avoidYesterday !== false;
  const tempSensitivity = Number(settings.tempSensitivity ?? 0) || 0;
  const wearInnerwear = !!settings.wearInnerwear;
  const strictRainFilter = settings.strictRainFilter !== false;

  const yesterdayIds = avoidYesterday ? getYesterdayIds(wardrobe.history) : new Set();
  const favoriteSigs = new Set((wardrobe.favorites || []).map((f) => f.signature).filter(Boolean));
  const blockedSigs = new Set((wardrobe.blockedCombos || []).map((b) => b.signature).filter(Boolean));

  const baseFeels = weather.feelsLike ?? weather.temp;
  const effTemp = Math.round((baseFeels + tempSensitivity + (wearInnerwear ? 2.5 : 0)) * 10) / 10;
  const diurnalRange = (weather.maxTemp ?? baseFeels) - (weather.minTemp ?? baseFeels);
  const umbrella = judgeUmbrella(weather);
  const mask = judgeMask(weather);
  const isRainy = umbrella.level === "high" || (weather.precipProb || 0) >= 50;
  const needsOuter = effTemp <= 20 || (effTemp <= 22 && diurnalRange >= 10);

  const avail = (wardrobe.items || []).filter((i) => i.available !== false && i.archived !== true);
  const filterByRain = (arr) => {
    if (!isRainy || !strictRainFilter) return arr;
    const rainSafe = arr.filter((it) => !!it.rainOk);
    return rainSafe.length > 0 ? rainSafe : arr;
  };
  const rank = (cat) =>
    filterByRain(avail.filter((i) => i.category === cat))
      .map((item) => ({ item, score: scoreItem(item, weather, targetStyle, isRainy, yesterdayIds, effTemp) }))
      .filter((x) => x.score > -200)
      .sort((a, b) => b.score - a.score);

  const outers = needsOuter ? rank("outer").slice(0, 5) : [];
  const tops = rank("top").slice(0, 5);
  const bottoms = rank("bottom").slice(0, 5);
  const shoes = rank("shoes").slice(0, 4);
  const accs = rank("acc").filter((x) => x.score >= 55).slice(0, 1);

  const oCand = outers.length ? outers : [{ item: null, score: 0 }];
  const tCand = tops.length ? tops : [{ item: null, score: 0 }];
  const bCand = bottoms.length ? bottoms : [{ item: null, score: 0 }];
  const sCand = shoes.length ? shoes : [{ item: null, score: 0 }];
  const bestAcc = accs.length ? accs[0].item : null;

  const combos = [];
  for (const o of oCand) {
    for (const t of tCand) {
      for (const b of bCand) {
        for (const s of sCand) {
          const list = [o.item, t.item, b.item, s.item].filter(Boolean);
          if (!list.length) continue;
          const sig = [o.item?.id || "", t.item?.id || "", b.item?.id || "", s.item?.id || ""].join("|");
          if (blockedSigs.has(sig)) continue;
          const favBonus = favoriteSigs.has(sig) ? 28 : 0;
          const total = o.score + t.score + b.score + s.score + scoreColorHarmony(list) + scorePatternHarmony(list) + favBonus;
          combos.push({
            signature: sig,
            outer: o.item,
            top: t.item,
            bottom: b.item,
            shoes: s.item,
            acc: bestAcc,
            score: Math.round(total),
            targetStyle
          });
        }
      }
    }
  }
  combos.sort((a, b) => b.score - a.score);

  const diverse = [];
  const seen = new Set();
  for (const c of combos) {
    const key = `${c.outer?.id || ""}|${c.top?.id || ""}|${c.bottom?.id || ""}`;
    if (!seen.has(key)) {
      seen.add(key);
      diverse.push(c);
    }
    if (diverse.length >= 6) break;
  }

  return { targetStyle, umbrella, mask, combos: diverse };
}

// -------------------- Hybrid Visual Garment Renderer (Photo + DrawContext) --------------------

function detectSilhouette(item) {
  if (!item) return "tshirt";
  if (item.silhouette) return item.silhouette;
  const name = String(item.name || "").toLowerCase();
  const cat = item.category || "top";

  if (cat === "outer") {
    if (name.includes("롱패딩") || (name.includes("롱") && name.includes("패딩"))) return "long-padding";
    if (name.includes("패딩") || name.includes("다운") || name.includes("푸퍼")) return "short-padding";
    if (name.includes("트렌치")) return "trench";
    if (name.includes("블레이저") || name.includes("수트") || name.includes("재킷")) return "blazer";
    if (name.includes("가디건") || name.includes("카디건")) return "cardigan";
    if (name.includes("바람막이") || name.includes("아노락") || name.includes("점퍼") || name.includes("자켓")) return "windbreaker";
    return "coat";
  }
  if (cat === "top") {
    if (name.includes("터틀넥") || name.includes("목폴라")) return "turtleneck";
    if (name.includes("반팔") && (name.includes("셔츠") || name.includes("남방"))) return "short-shirt";
    if (name.includes("셔츠") || name.includes("남방") || name.includes("블라우스")) return "shirt";
    if (name.includes("니트") || name.includes("스웨터") || name.includes("캐시미어")) return "knit";
    if (name.includes("맨투맨") || name.includes("후드") || name.includes("스웻")) return "sweatshirt";
    if (name.includes("긴팔")) return "long-sleeve";
    return "tshirt";
  }
  if (cat === "bottom") {
    if (name.includes("반바지") || name.includes("쇼츠")) return "shorts";
    if (name.includes("데님") || name.includes("청바지") || name.includes("진")) return "denim";
    if (name.includes("치노") || name.includes("면바지")) return "chino";
    return "slacks";
  }
  if (cat === "shoes") {
    if (name.includes("로퍼")) return "loafer";
    if (name.includes("부츠") || name.includes("첼시")) return "boots";
    if (name.includes("더비") || name.includes("구두")) return "derby";
    return "sneakers";
  }
  if (cat === "acc") {
    if (name.includes("캡") || name.includes("모자") || name.includes("비니")) return "cap";
    if (name.includes("가방") || name.includes("백")) return "bag";
    return "scarf";
  }
  return "tshirt";
}

function hexLuminance(hex) {
  const c = String(hex || "#475569").replace("#", "");
  const n = parseInt(c.length === 3 ? c.split("").map((x) => x + x).join("") : c, 16) || 0;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function makePolyPath(pts) {
  const p = new Path();
  p.move(new Point(pts[0][0], pts[0][1]));
  for (let i = 1; i < pts.length; i++) {
    p.addLine(new Point(pts[i][0], pts[i][1]));
  }
  p.closeSubpath();
  return p;
}

function strokeLine(dc, x1, y1, x2, y2, color, width) {
  const p = new Path();
  p.move(new Point(x1, y1));
  p.addLine(new Point(x2, y2));
  dc.addPath(p);
  dc.setStrokeColor(color);
  dc.setLineWidth(width);
  dc.strokePath();
}

function fillAndStroke(dc, pts, fillCol, strokeCol, lineW) {
  const p1 = makePolyPath(pts);
  dc.addPath(p1);
  dc.setFillColor(fillCol);
  dc.fillPath();
  const p2 = makePolyPath(pts);
  dc.addPath(p2);
  dc.setStrokeColor(strokeCol);
  dc.setLineWidth(lineW || 2.4);
  dc.strokePath();
}

function drawGarmentIllustration(item) {
  const dc = new DrawContext();
  dc.size = new Size(120, 120);
  dc.opaque = false;
  dc.respectScreenScale = true;

  const hex = COLOR_META[item?.color]?.hex || "#475569";
  const lum = hexLuminance(hex);
  const isDark = lum < 0.34;
  const isLight = lum > 0.78;

  const fillCol = new Color(hex);
  const strokeCol = isLight ? new Color("#64748b") : isDark ? new Color("#0b0f14") : new Color("#1e293b", 0.78);
  const detailCol = isDark ? new Color("#ffffff", 0.34) : new Color("#0f172a", 0.3);
  const shadeCol = isDark ? new Color("#000000", 0.25) : new Color("#000000", 0.14);
  const btnCol = isDark ? new Color("#cbd5e1") : new Color("#334155");

  const type = detectSilhouette(item);

  if (type === "long-padding" || type === "short-padding") {
    const bottomY = type === "long-padding" ? 106 : 92;
    fillAndStroke(dc, [
      [42, 16], [60, 22], [78, 16], [99, 28], [108, 72], [95, 75], [88, 46],
      [88, bottomY], [32, bottomY], [32, 46], [25, 75], [12, 72], [21, 28]
    ], fillCol, strokeCol, 2.5);
    dc.setFillColor(shadeCol);
    dc.fillRect(new Rect(45, 11, 30, 8));
    strokeLine(dc, 60, 21, 60, bottomY, detailCol, 2.2);
    const ys = type === "long-padding" ? [38, 54, 70, 86] : [42, 58, 74];
    for (const y of ys) strokeLine(dc, 33, y, 87, y, detailCol, 1.8);
  } else if (type === "coat" || type === "trench") {
    fillAndStroke(dc, [
      [44, 16], [60, 22], [76, 16], [97, 27], [106, 74], [94, 76], [87, 46],
      [89, 105], [31, 105], [33, 46], [26, 76], [14, 74], [23, 27]
    ], fillCol, strokeCol, 2.5);
    fillAndStroke(dc, [[44, 16], [60, 44], [48, 46], [39, 26]], shadeCol, strokeCol, 1.4);
    fillAndStroke(dc, [[76, 16], [60, 44], [72, 46], [81, 26]], shadeCol, strokeCol, 1.4);
    strokeLine(dc, 60, 44, 60, 105, detailCol, 1.8);
    if (type === "trench") {
      dc.setFillColor(shadeCol);
      dc.fillRect(new Rect(31, 61, 58, 7));
      dc.setStrokeColor(btnCol);
      dc.setLineWidth(1.8);
      dc.strokeRect(new Rect(55, 60, 10, 9));
    } else {
      dc.setFillColor(btnCol);
      dc.fillEllipse(new Rect(53, 55, 5, 5));
      dc.fillEllipse(new Rect(53, 68, 5, 5));
    }
  } else if (type === "windbreaker") {
    fillAndStroke(dc, [
      [43, 22], [60, 27], [77, 22], [98, 33], [107, 75], [94, 78], [87, 50],
      [87, 94], [33, 94], [33, 50], [26, 78], [13, 75], [22, 33]
    ], fillCol, strokeCol, 2.5);
    fillAndStroke(dc, [[46, 22], [50, 12], [70, 12], [74, 22]], shadeCol, strokeCol, 1.8);
    strokeLine(dc, 60, 27, 60, 94, detailCol, 2.2);
    strokeLine(dc, 34, 50, 86, 50, detailCol, 1.6);
  } else if (type === "blazer" || type === "cardigan") {
    fillAndStroke(dc, [
      [44, 19], [60, 48], [76, 19], [97, 30], [105, 76], [93, 78], [87, 48],
      [87, 95], [33, 95], [33, 48], [27, 78], [15, 76], [23, 30]
    ], fillCol, strokeCol, 2.5);
    if (type === "blazer") {
      fillAndStroke(dc, [[44, 19], [60, 50], [48, 49], [40, 28]], shadeCol, strokeCol, 1.4);
      fillAndStroke(dc, [[76, 19], [60, 50], [72, 49], [80, 28]], shadeCol, strokeCol, 1.4);
    }
    strokeLine(dc, 60, 48, 60, 95, detailCol, 1.8);
    dc.setFillColor(btnCol);
    dc.fillEllipse(new Rect(57, 58, 5, 5));
    dc.fillEllipse(new Rect(57, 71, 5, 5));
  } else if (type === "turtleneck" || type === "knit" || type === "sweatshirt" || type === "long-sleeve") {
    fillAndStroke(dc, [
      [44, 21], [60, 28], [76, 21], [97, 32], [106, 78], [93, 80], [87, 50],
      [87, 95], [33, 95], [33, 50], [27, 80], [14, 78], [23, 32]
    ], fillCol, strokeCol, 2.5);
    if (type === "turtleneck") {
      dc.setFillColor(fillCol);
      dc.fillRect(new Rect(46, 12, 28, 12));
      dc.setStrokeColor(strokeCol);
      dc.setLineWidth(2);
      dc.strokeRect(new Rect(46, 12, 28, 12));
    }
    dc.setFillColor(shadeCol);
    dc.fillRect(new Rect(34, 88, 52, 6));
  } else if (type === "shirt" || type === "short-shirt") {
    const pts = type === "short-shirt"
      ? [[45, 19], [60, 25], [75, 19], [96, 31], [104, 54], [88, 59], [84, 46], [84, 96], [36, 96], [36, 46], [32, 59], [16, 54], [24, 31]]
      : [[45, 19], [60, 25], [75, 19], [97, 30], [105, 78], [93, 80], [86, 49], [86, 96], [34, 96], [34, 49], [27, 80], [15, 78], [23, 30]];
    fillAndStroke(dc, pts, fillCol, strokeCol, 2.5);
    fillAndStroke(dc, [[45, 19], [60, 29], [51, 36], [42, 25]], shadeCol, strokeCol, 1.4);
    fillAndStroke(dc, [[75, 19], [60, 29], [69, 36], [78, 25]], shadeCol, strokeCol, 1.4);
    strokeLine(dc, 60, 29, 60, 96, detailCol, 1.8);
    dc.setFillColor(btnCol);
    for (const y of [42, 55, 68, 81]) dc.fillEllipse(new Rect(58, y, 4, 4));
  } else if (type === "tshirt") {
    fillAndStroke(dc, [
      [45, 21], [60, 30], [75, 21], [96, 32], [105, 55], [89, 60], [84, 47],
      [84, 96], [36, 96], [36, 47], [31, 60], [15, 55], [24, 32]
    ], fillCol, strokeCol, 2.5);
  } else if (type === "shorts") {
    fillAndStroke(dc, [
      [32, 24], [88, 24], [94, 84], [64, 84], [60, 58], [56, 84], [26, 84]
    ], fillCol, strokeCol, 2.5);
    dc.setFillColor(shadeCol);
    dc.fillRect(new Rect(33, 24, 54, 8));
  } else if (type === "slacks" || type === "denim" || type === "chino") {
    fillAndStroke(dc, [
      [35, 16], [85, 16], [89, 104], [65, 104], [60, 48], [55, 104], [31, 104]
    ], fillCol, strokeCol, 2.5);
    dc.setFillColor(shadeCol);
    dc.fillRect(new Rect(36, 16, 48, 8));
    const stitchCol = type === "denim" ? new Color("#f59e0b", 0.85) : detailCol;
    strokeLine(dc, 60, 24, 60, 44, stitchCol, 1.8);
    if (type === "denim") {
      strokeLine(dc, 34, 97, 55, 97, stitchCol, 1.8);
      strokeLine(dc, 65, 97, 86, 97, stitchCol, 1.8);
    } else {
      strokeLine(dc, 45, 36, 43, 98, detailCol, 1.4);
      strokeLine(dc, 75, 36, 77, 98, detailCol, 1.4);
    }
  } else if (type === "derby" || type === "loafer" || type === "boots") {
    const topY = type === "boots" ? 26 : 46;
    fillAndStroke(dc, [
      [22, 80], [24, topY], [48, topY], [58, 56], [94, 65], [102, 74], [100, 80]
    ], fillCol, strokeCol, 2.5);
    dc.setFillColor(shadeCol);
    dc.fillRect(new Rect(22, 79, 79, 7));
    strokeLine(dc, 50, 54, 62, 58, detailCol, 2.2);
  } else if (type === "sneakers") {
    fillAndStroke(dc, [
      [20, 78], [24, 46], [46, 46], [62, 57], [96, 66], [102, 75], [100, 78]
    ], fillCol, strokeCol, 2.5);
    dc.setFillColor(isLight ? new Color("#cbd5e1") : new Color("#f8fafc"));
    dc.fillRect(new Rect(19, 77, 83, 9));
    dc.setStrokeColor(strokeCol);
    dc.setLineWidth(1.8);
    dc.strokeRect(new Rect(19, 77, 83, 9));
    strokeLine(dc, 50, 53, 59, 50, detailCol, 2.2);
    strokeLine(dc, 57, 58, 66, 55, detailCol, 2.2);
  } else if (type === "scarf") {
    dc.setFillColor(fillCol);
    dc.fillRect(new Rect(30, 24, 60, 20));
    dc.fillRect(new Rect(36, 42, 20, 48));
    dc.fillRect(new Rect(64, 42, 20, 38));
    dc.setStrokeColor(strokeCol);
    dc.setLineWidth(2.4);
    dc.strokeRect(new Rect(30, 24, 60, 20));
    dc.strokeRect(new Rect(36, 42, 20, 48));
    dc.strokeRect(new Rect(64, 42, 20, 38));
  } else if (type === "cap") {
    dc.setFillColor(fillCol);
    dc.fillEllipse(new Rect(22, 30, 72, 66));
    dc.setStrokeColor(strokeCol);
    dc.setLineWidth(2.4);
    dc.strokeEllipse(new Rect(22, 30, 72, 66));
    fillAndStroke(dc, [[22, 66], [96, 66], [108, 76], [22, 74]], shadeCol, strokeCol, 2.2);
  } else {
    dc.setFillColor(fillCol);
    dc.fillRect(new Rect(28, 38, 64, 56));
    dc.setStrokeColor(strokeCol);
    dc.setLineWidth(2.4);
    dc.strokeRect(new Rect(28, 38, 64, 56));
  }

  return dc.getImage();
}

function simpleHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

async function resolveGarmentImage(item) {
  if (item && item.photoUrl && typeof item.photoUrl === "string") {
    const isCutout = /\.png(\?|$)/i.test(item.photoUrl);
    const ext = isCutout ? "png" : "jpg";
    const fm = FileManager.local();
    const cacheFile = fm.joinPath(fm.cacheDirectory(), `closet-img-${simpleHash(item.photoUrl)}.${ext}`);
    try {
      if (fm.fileExists(cacheFile)) {
        const cached = Image.fromFile(cacheFile);
        if (cached) return { image: cached, isPhoto: true, isCutout };
      }
      const req = new Request(item.photoUrl);
      req.timeoutInterval = 5;
      const img = await req.loadImage();
      if (img) {
        try {
          if (isCutout) fm.write(cacheFile, Data.fromPNG(img));
          else fm.writeImage(cacheFile, img);
        } catch (_) {}
        return { image: img, isPhoto: true, isCutout };
      }
    } catch (e) {
      console.log("Photo fetch fallback to illustration: " + e);
    }
  }
  return { image: drawGarmentIllustration(item), isPhoto: false, isCutout: false };
}

// -------------------- Widget UI Builder --------------------

function getThemeColors(themeParam, weatherTheme) {
  if (themeParam === "light") {
    return {
      grad: [new Color("#d5e0ec"), new Color("#e7edf4")],
      text: new Color("#161616"),
      muted: new Color("#4f5660"),
      pillBg: new Color("#ffffff", 0.66),
      pillWarnBg: new Color("#b85334", 0.16),
      pillWarnText: new Color("#913d22"),
      pillOkBg: new Color("#256450", 0.15),
      pillOkText: new Color("#1c5240"),
      tileBg: new Color("#ffffff", 0.62),
      tileLeadBg: new Color("#ffffff", 0.72),
      stageBg: new Color("#ffffff", 0.94)
    };
  }
  if (themeParam === "dark") {
    return {
      grad: [new Color("#0e1017"), new Color("#1a1d28")],
      text: new Color("#ededed"),
      muted: new Color("#c2c2c2"),
      pillBg: new Color("#d4d4d4", 0.14),
      pillWarnBg: new Color("#e68a63", 0.24),
      pillWarnText: new Color("#ffd4bf"),
      pillOkBg: new Color("#7ad3b2", 0.2),
      pillOkText: new Color("#c5f2e0"),
      tileBg: new Color("#d4d4d4", 0.1),
      tileLeadBg: new Color("#d4d4d4", 0.14),
      stageBg: new Color("#ffffff", 0.94)
    };
  }
  const palettes = {
    sunny: [new Color("#294039"), new Color("#426358")],
    rain: [new Color("#243448"), new Color("#3b5370")],
    snow: [new Color("#435365"), new Color("#63778c")],
    cloudy: [new Color("#473a49"), new Color("#69556a")]
  };
  return {
    grad: palettes[weatherTheme] || palettes.cloudy,
    text: new Color("#ffffff"),
    muted: new Color("#ededed", 0.8),
    pillBg: new Color("#ffffff", 0.18),
    pillWarnBg: new Color("#c45838", 0.88),
    pillWarnText: new Color("#ffffff"),
    pillOkBg: new Color("#256450", 0.84),
    pillOkText: new Color("#ffffff"),
    tileBg: new Color("#ffffff", 0.14),
    tileLeadBg: new Color("#ffffff", 0.19),
    stageBg: new Color("#ffffff", 0.95)
  };
}

function addPill(stack, text, colors, fontSize, tone) {
  const pill = stack.addStack();
  pill.backgroundColor =
    tone === "warn" ? colors.pillWarnBg : tone === "ok" ? colors.pillOkBg : colors.pillBg;
  pill.cornerRadius = 10;
  pill.setPadding(3, 8, 3, 8);
  const t = pill.addText(text);
  t.font = Font.semiboldSystemFont(fontSize || 10);
  t.textColor =
    tone === "warn" ? colors.pillWarnText : tone === "ok" ? colors.pillOkText : colors.text;
  t.lineLimit = 1;
}

function addVisualTile(parent, item, visual, colors, opts) {
  const tile = parent.addStack();
  tile.layoutVertically();
  tile.centerAlignContent();
  tile.backgroundColor = colors.tileBg;
  tile.cornerRadius = opts.cornerRadius || 12;
  tile.setPadding(opts.padV || 5, opts.padH || 4, opts.padV || 5, opts.padH || 4);
  tile.spacing = opts.spacing || 3;
  if (opts.tileWidth) tile.size = new Size(opts.tileWidth, opts.tileHeight || 0);

  const stage = tile.addStack();
  stage.backgroundColor = colors.stageBg;
  stage.cornerRadius = 8;
  stage.centerAlignContent();
  const stagePad = (visual.isPhoto && !visual.isCutout) ? 0 : 3;
  stage.setPadding(stagePad, stagePad, stagePad, stagePad);
  const imgW = opts.imgSize;
  const imgH = opts.imgHeight || opts.imgSize;
  stage.size = new Size(imgW + stagePad * 2, imgH + stagePad * 2);

  const imgEl = stage.addImage(visual.image);
  imgEl.imageSize = new Size(imgW, imgH);
  imgEl.cornerRadius = (visual.isPhoto && !visual.isCutout) ? 6 : 4;
  if (visual.isPhoto && !visual.isCutout) imgEl.applyFillingContentMode();
  else imgEl.applyFittingContentMode();

  if (opts.showCategory) {
    const catT = tile.addText(CATEGORY_LABEL[item.category] || "");
    catT.font = Font.mediumSystemFont(8.5);
    catT.textColor = colors.muted;
    catT.lineLimit = 1;
  }

  const labelT = tile.addText(item.name);
  labelT.font = Font.semiboldSystemFont(opts.fontSize || 9.5);
  labelT.textColor = colors.text;
  labelT.lineLimit = 1;
  labelT.minimumScaleFactor = 0.8;
}

function addLeadHorizontalTile(parent, item, visual, colors) {
  const card = parent.addStack();
  card.layoutHorizontally();
  card.centerAlignContent();
  card.backgroundColor = colors.tileLeadBg;
  card.cornerRadius = 14;
  card.setPadding(8, 10, 8, 10);
  card.spacing = 10;

  const stage = card.addStack();
  stage.backgroundColor = colors.stageBg;
  stage.cornerRadius = 8;
  stage.centerAlignContent();
  const stagePad = (visual.isPhoto && !visual.isCutout) ? 0 : 4;
  stage.setPadding(stagePad, stagePad, stagePad, stagePad);
  stage.size = new Size(64, 70);

  const imgEl = stage.addImage(visual.image);
  imgEl.imageSize = new Size(64 - stagePad * 2, 70 - stagePad * 2);
  imgEl.cornerRadius = (visual.isPhoto && !visual.isCutout) ? 6 : 4;
  if (visual.isPhoto && !visual.isCutout) imgEl.applyFillingContentMode();
  else imgEl.applyFittingContentMode();

  const meta = card.addStack();
  meta.layoutVertically();
  meta.spacing = 2.5;
  const colorLabel = (COLOR_META[item.color] && COLOR_META[item.color].label) || item.color || "";
  const catT = meta.addText(`${CATEGORY_LABEL[item.category] || "메인"} · ${colorLabel}`);
  catT.font = Font.semiboldSystemFont(9.5);
  catT.textColor = colors.muted;
  catT.lineLimit = 1;

  const nameT = meta.addText(item.name);
  nameT.font = Font.boldSystemFont(13);
  nameT.textColor = colors.text;
  nameT.lineLimit = 1;
  nameT.minimumScaleFactor = 0.85;

  const specT = meta.addText(`적정 ${item.minTemp}~${item.maxTemp}°C · ${item.style || "데일리"}${item.rainOk === false ? " · 비 주의" : ""}`);
  specT.font = Font.mediumSystemFont(9.5);
  specT.textColor = colors.muted;
  specT.lineLimit = 1;

  card.addSpacer();
}

function computeAstronomy(lat, lon) {
  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const DAY_MS = 86400000;
  const now = new Date();
  const d = now.getTime() / DAY_MS - 0.5 + 2440588 - 2451545;
  const obl = 23.4397 * RAD;
  const lw = -(lon ?? 126.978) * RAD;
  const phi = (lat ?? 37.5665) * RAD;
  const sid = RAD * (280.16 + 360.9856235 * d) - lw;

  // Sun
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  const sDec = Math.asin(Math.sin(obl) * Math.sin(L));
  const sRa = Math.atan2(Math.sin(L) * Math.cos(obl), Math.cos(L));
  const sH = sid - sRa;
  const sAlt = Math.asin(Math.sin(phi) * Math.sin(sDec) + Math.cos(phi) * Math.cos(sDec) * Math.cos(sH)) * DEG;
  const sAz = ((Math.atan2(Math.sin(sH), Math.cos(sH) * Math.sin(phi) - Math.tan(sDec) * Math.cos(phi)) + Math.PI) * DEG + 360) % 360;

  // Moon position & synodic phase
  const mL = RAD * (218.316 + 13.176396 * d);
  const mM = RAD * (134.963 + 13.064993 * d);
  const mF = RAD * (93.272 + 13.229350 * d);
  const ml = mL + RAD * 6.289 * Math.sin(mM);
  const mb = RAD * 5.128 * Math.sin(mF);
  const mRa = Math.atan2(Math.sin(ml) * Math.cos(obl) - Math.tan(mb) * Math.sin(obl), Math.cos(ml));
  const mDec = Math.asin(Math.sin(mb) * Math.cos(obl) + Math.cos(mb) * Math.sin(obl) * Math.sin(ml));
  const mH = sid - mRa;
  const mAlt = Math.asin(Math.sin(phi) * Math.sin(mDec) + Math.cos(phi) * Math.cos(mDec) * Math.cos(mH)) * DEG;
  const mAz = ((Math.atan2(Math.sin(mH), Math.cos(mH) * Math.sin(phi) - Math.tan(mDec) * Math.cos(phi)) + Math.PI) * DEG + 360) % 360;

  const SYNODIC = 29.53058867;
  const diffDays = (now.getTime() - Date.UTC(2000, 0, 6, 18, 14, 0)) / DAY_MS;
  const phase = (((diffDays % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC;

  let skyPhase = "night";
  if (sAlt > 8) skyPhase = "day";
  else if (sAlt >= -5) skyPhase = sAz < 180 ? "dawn" : "dusk";

  const toXY = (az, alt) => ({
    x: Math.max(0.08, Math.min(0.92, (az - 60) / 240)),
    y: 0.8 - Math.max(0, Math.min(1, alt / 72)) * 0.62
  });

  return {
    skyPhase,
    sun: { isUp: sAlt > -1, alt: sAlt, ...toXY(sAz, Math.max(0, sAlt)) },
    moon: { isUp: mAlt > -2, alt: mAlt, phase, ...toXY(mAz, Math.max(0, mAlt)) }
  };
}

function detectTodayRainAnomaly(wardrobe, weather) {
  const snaps = wardrobe && wardrobe.forecastSnapshots;
  if (!snaps || typeof snaps !== "object") return null;
  const todayStr = formatDateKey(new Date());
  const cityKey = String(weather.city || "서울").split(" ")[0];
  const rec = snaps[`${cityKey}|${todayStr}`] || Object.values(snaps).find((v) => v && v.date === todayStr);
  if (!rec) return null;
  const baseProb = Math.min(rec.minSeenProb ?? rec.firstProb ?? 100, rec.firstProb ?? 100);
  const nowProb = Math.round(weather.precipProb ?? 0);
  const nowMm = Math.round((weather.precipMm ?? 0) * 10) / 10;
  if (baseProb < 30 && (nowProb >= 50 || nowMm >= 2) && (nowProb - baseProb >= 30 || nowMm >= 2)) {
    return { prevProb: baseProb, nowProb, jump: nowProb - baseProb };
  }
  return null;
}

function resolveSceneType(weather, astro) {
  const code = Number(weather.weatherCode ?? 0);
  const dust = Number(weather.dust ?? 0);
  const pm10 = Number(weather.pm10 ?? 0);
  const aqi = Number(weather.usAqi ?? 0);
  if (code >= 95) return "thunder";
  if (code === 66 || code === 67) return "sleet";
  if (code === 75 || code === 85 || code === 86) return "blizzard";
  if (code >= 71 && code <= 77) return "snow";
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return "rain";
  if (dust >= 60 || pm10 >= 145 || aqi >= 150) return "dust";
  if (code === 45 || code === 48) return "fog";
  if (code === 3) return "cloudy";
  if (astro && astro.skyPhase === "night") return "clear-night";
  if (astro && astro.skyPhase === "dawn") return "dawn";
  if (astro && astro.skyPhase === "dusk") return "dusk";
  return "sunny";
}

function lerpHex(hexA, hexB, t) {
  const parse = (h) => {
    const c = h.replace("#", "");
    const n = parseInt(c, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const ch = (a, b) => Math.round(a + (b - a) * t).toString(16).padStart(2, "0");
  return `#${ch(r1, r2)}${ch(g1, g2)}${ch(b1, b2)}`;
}

function drawWeatherBackground(weather, sizeName, themeParam) {
  const dims = sizeName === "small" ? [340, 340] : sizeName === "large" ? [720, 740] : [720, 340];
  const [W, H] = dims;
  const astro = computeAstronomy(weather.lat, weather.lon);
  const scene = resolveSceneType(weather, astro);
  const isLight = themeParam === "light";
  const isNight = astro.skyPhase === "night";

  const skyPairs = isLight
    ? {
        thunder: ["#d4dce8", "#e2e8f1"],
        rain: ["#d5e0ec", "#e5ecf4"],
        sleet: ["#d4dee8", "#e6edf4"],
        blizzard: ["#d2dce8", "#e7edf5"],
        snow: ["#dce4ee", "#edf1f7"],
        dust: ["#e9dcc7", "#f5ede0"],
        fog: ["#e0e4e6", "#eff1f2"],
        cloudy: ["#ebd6e2", "#f3e7ee"],
        "clear-night": ["#d6dcea", "#e6eaf3"],
        dawn: ["#f4e4dc", "#f9eee8"],
        dusk: ["#eedbe2", "#f5e8ed"],
        sunny: ["#cfd9cd", "#e2e9e0"]
      }
    : themeParam === "dark"
      ? {
          thunder: ["#0e111a", "#181e2c"],
          rain: ["#11151e", "#1e2634"],
          sleet: ["#121720", "#202836"],
          blizzard: ["#141922", "#232c3b"],
          snow: ["#151a24", "#252e3d"],
          dust: ["#1c1812", "#2c251b"],
          fog: ["#17191d", "#262a30"],
          cloudy: ["#18151d", "#282230"],
          "clear-night": ["#0a0d14", "#161b29"],
          dawn: ["#1b141e", "#5b3942"],
          dusk: ["#17121c", "#54323f"],
          sunny: ["#121817", "#1f2b28"]
        }
      : {
          thunder: ["#10131e", "#1f2538"],
          rain: isNight ? ["#121620", "#21293a"] : ["#2b3c52", "#425975"],
          sleet: isNight ? ["#141a24", "#253042"] : ["#354658", "#50667d"],
          blizzard: isNight ? ["#181e28", "#2a3446"] : ["#3e4e60", "#5b6f85"],
          snow: isNight ? ["#1a202b", "#2d3748"] : ["#475769", "#677a8f"],
          dust: isNight ? ["#261f16", "#3c3123"] : ["#5b4934", "#7d6649"],
          fog: isNight ? ["#1c2026", "#2e343d"] : ["#49525a", "#68737d"],
          cloudy: isNight ? ["#191721", "#2b2638"] : ["#4e3f4d", "#6e5a6c"],
          "clear-night": ["#0b0e17", "#191f33"],
          dawn: ["#2a1d28", "#9c634e"],
          dusk: ["#231926", "#955847"],
          sunny: ["#294039", "#426358"]
        };

  const [topHex, botHex] = skyPairs[scene] || ["#33433f", "#52665f"];
  const dc = new DrawContext();
  dc.size = new Size(W, H);
  dc.opaque = true;
  dc.respectScreenScale = false;

  // Smooth banded gradient sky
  const bands = 24;
  const bandH = Math.ceil(H / bands) + 1;
  for (let i = 0; i < bands; i++) {
    dc.setFillColor(new Color(lerpHex(topHex, botHex, i / (bands - 1))));
    dc.fillRect(new Rect(0, Math.floor((H * i) / bands), W, bandH));
  }

  let seed = (Math.round((weather.temp || 0) * 10) + (weather.weatherCode || 0) * 31 + W) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const drawCloud = (cx, cy, rw, rh, col) => {
    dc.setFillColor(col);
    dc.fillEllipse(new Rect(cx - rw, cy - rh, rw * 2, rh * 2));
    dc.fillEllipse(new Rect(cx - rw * 1.4, cy - rh * 0.65, rw * 1.3, rh * 1.5));
    dc.fillEllipse(new Rect(cx + rw * 0.15, cy - rh * 0.7, rw * 1.25, rh * 1.45));
  };

  // Draw real-time Sun at actual sky coordinates when above horizon
  const isHeavy = ["thunder", "rain", "sleet", "blizzard", "snow", "fog"].includes(scene);
  if (astro.sun.isUp && !isHeavy) {
    const sx = astro.sun.x * W;
    const sy = astro.sun.y * H;
    const isWarm = scene === "dawn" || scene === "dusk";
    const sunCol = isLight ? "#f59e0b" : isWarm ? "#fdba74" : "#fef08a";
    for (const [r, a] of [[145, 0.12], [95, 0.18], [54, 0.28], [24, 0.5]]) {
      dc.setFillColor(new Color(sunCol, a));
      dc.fillEllipse(new Rect(sx - r, sy - r, r * 2, r * 2));
    }
  }

  // Draw real-time Moon with true lunar phase at actual sky coordinates
  if (astro.moon.isUp || scene === "clear-night") {
    const mx = astro.moon.isUp ? astro.moon.x * W : W * 0.84;
    const my = astro.moon.isUp ? astro.moon.y * H : H * 0.22;
    const mr = sizeName === "small" ? 20 : 26;
    const mAlpha = isNight ? (isHeavy ? 0.45 : 0.92) : 0.35;
    dc.setFillColor(new Color("#e2e8f0", 0.14 * mAlpha));
    dc.fillEllipse(new Rect(mx - mr * 2.2, my - mr * 2.2, mr * 4.4, mr * 4.4));
    // Moon base disc & lit/shadow phase shift
    dc.setFillColor(new Color(isLight ? "#475569" : "#f8fafc", mAlpha));
    dc.fillEllipse(new Rect(mx - mr, my - mr, mr * 2, mr * 2));
    // Approximate shadow disc offset from phase (0=new, 0.5=full)
    const p = astro.moon.phase;
    const distFromFull = Math.abs(p - 0.5) * 2; // 0 at full, 1 at new
    if (distFromFull > 0.08) {
      const shiftDir = p < 0.5 ? -1 : 1; // waxing: shadow on left; waning: shadow on right
      const offset = (1 - distFromFull) * mr * 1.9;
      dc.setFillColor(new Color(topHex, isNight ? 0.92 : 0.6));
      dc.fillEllipse(new Rect(mx - mr + shiftDir * offset, my - mr, mr * 2, mr * 2));
    }
  }

  if (isNight && scene !== "thunder") {
    const sc = scene === "clear-night" ? 42 : 18;
    for (let i = 0; i < sc; i++) {
      const r = 1.5 + rand() * 3;
      dc.setFillColor(new Color(isLight ? "#334155" : "#f8fafc", 0.25 + rand() * 0.65));
      dc.fillEllipse(new Rect(rand() * W, rand() * H * 0.75, r, r));
    }
  }

  if (scene === "sunny" || scene === "dawn" || scene === "dusk") {
    const cCol = new Color("#ffffff", isLight ? 0.5 : 0.16);
    drawCloud(W * 0.22, H * 0.22, 72, 26, cCol);
    drawCloud(W * 0.62, H * 0.34, 88, 28, new Color("#ffffff", isLight ? 0.4 : 0.12));
  } else if (scene === "fog") {
    for (let i = 0; i < 6; i++) {
      dc.setFillColor(new Color("#e2e8f0", isLight ? 0.36 : 0.18));
      dc.fillEllipse(new Rect(-60 + (i % 2) * 90, H * (0.12 + i * 0.15), W * 0.9, 44));
    }
  } else if (scene === "cloudy") {
    for (let i = 0; i < 6; i++) {
      drawCloud(
        W * (0.1 + i * 0.18),
        H * (0.14 + (i % 3) * 0.16),
        75 + rand() * 45,
        24 + rand() * 14,
        new Color("#ffffff", isLight ? 0.48 : 0.15)
      );
    }
  } else if (scene === "rain" || scene === "thunder") {
    const cloudCol = new Color(isLight ? "#475569" : "#0f172a", scene === "thunder" ? 0.36 : 0.24);
    for (let i = 0; i < 6; i++) {
      drawCloud(W * (0.08 + i * 0.18), H * 0.12, 85, 30, cloudCol);
    }
    const dropCount = scene === "thunder" ? 72 : 58;
    for (let i = 0; i < dropCount; i++) {
      const x = rand() * (W + 80) - 20;
      const y = rand() * H;
      const len = 18 + rand() * 26;
      const p = new Path();
      p.move(new Point(x, y));
      p.addLine(new Point(x - len * 0.28, y + len));
      dc.addPath(p);
      dc.setStrokeColor(new Color(isLight ? "#3a3e44" : "#f2f4f6", 0.28 + rand() * 0.4));
      dc.setLineWidth(1.8 + rand() * 1.4);
      dc.strokePath();
    }
    if (scene === "thunder") {
      const bx = W * 0.66;
      const pts = [
        [bx, 0],
        [bx - 24, H * 0.2],
        [bx + 8, H * 0.24],
        [bx - 30, H * 0.48],
        [bx - 2, H * 0.51],
        [bx - 34, H * 0.72]
      ];
      // Warm ivory subtle glow
      const gp = new Path();
      gp.move(new Point(pts[0][0], pts[0][1]));
      for (let i = 1; i < pts.length; i++) gp.addLine(new Point(pts[i][0], pts[i][1]));
      dc.addPath(gp);
      dc.setStrokeColor(new Color("#f4e8c8", 0.32));
      dc.setLineWidth(9);
      dc.strokePath();
      // Core bolt
      const cp = new Path();
      cp.move(new Point(pts[0][0], pts[0][1]));
      for (let i = 1; i < pts.length; i++) cp.addLine(new Point(pts[i][0], pts[i][1]));
      dc.addPath(cp);
      dc.setStrokeColor(new Color("#fef6d4", 0.94));
      dc.setLineWidth(3.2);
      dc.strokePath();
    }
  } else if (scene === "snow" || scene === "blizzard" || scene === "sleet") {
    // Bottom snowdrift curve
    dc.setFillColor(new Color("#f6f5f1", isLight ? 0.5 : 0.16));
    dc.fillEllipse(new Rect(-W * 0.1, H - 46, W * 0.75, 90));
    dc.fillEllipse(new Rect(W * 0.45, H - 38, W * 0.7, 82));
    const flakeCount = scene === "blizzard" ? 95 : scene === "sleet" ? 40 : 65;
    for (let i = 0; i < flakeCount; i++) {
      const r = 3 + rand() * 7;
      dc.setFillColor(new Color(isLight ? "#4d5054" : "#ffffff", isLight ? 0.22 + rand() * 0.28 : 0.4 + rand() * 0.52));
      dc.fillEllipse(new Rect(rand() * W, rand() * H, r, r));
    }
    if (scene === "sleet") {
      for (let i = 0; i < 32; i++) {
        const x = rand() * W;
        const y = rand() * H;
        const p = new Path();
        p.move(new Point(x, y));
        p.addLine(new Point(x - 5, y + 18));
        dc.addPath(p);
        dc.setStrokeColor(new Color(isLight ? "#3a3e44" : "#f2f4f6", 0.34));
        dc.setLineWidth(1.5);
        dc.strokePath();
      }
    }
  } else if (scene === "dust") {
    for (let i = 0; i < 4; i++) {
      dc.setFillColor(new Color(isLight ? "#b4823e" : "#f5d698", 0.12));
      dc.fillEllipse(new Rect(-40 + i * (W * 0.25), H * (0.15 + i * 0.2), W * 0.65, 56));
    }
    for (let i = 0; i < 55; i++) {
      const r = 2.5 + rand() * 4.5;
      dc.setFillColor(new Color(isLight ? "#92622a" : "#fde6b2", 0.2 + rand() * 0.35));
      dc.fillEllipse(new Rect(rand() * W, rand() * H, r, r));
    }
  }

  // Sweeping breeze streaks when windy
  if ((weather.windSpeed || 0) >= 15) {
    const wc = (weather.windSpeed || 0) >= 25 ? 8 : 5;
    for (let i = 0; i < wc; i++) {
      const x = rand() * (W * 0.65);
      const y = 30 + rand() * (H - 60);
      const len = 85 + rand() * 90;
      const wp = new Path();
      wp.move(new Point(x, y));
      wp.addCurve(new Point(x + len, y - 4), new Point(x + len * 0.35, y - 14), new Point(x + len * 0.7, y + 12));
      dc.addPath(wp);
      dc.setStrokeColor(new Color(isLight ? "#1e3a5f" : "#f1f5f9", 0.22));
      dc.setLineWidth(2.2);
      dc.strokePath();
    }
  }

  return dc.getImage();
}

async function buildWidget(weather, rec, comboIndex, sizeName, themeParam, wardrobe) {
  const info = getWeatherInfo(weather.weatherCode);
  const colors = getThemeColors(themeParam, info.theme);
  const combo = rec.combos[comboIndex] || null;
  const items = combo ? [combo.outer, combo.top, combo.bottom, combo.shoes, combo.acc].filter(Boolean) : [];
  const rainAnom = detectTodayRainAnomaly(wardrobe, weather);

  const maxVisible = sizeName === "small" ? 2 : 4;
  const visibleItems = items.slice(0, maxVisible);
  const visuals = await Promise.all(visibleItems.map((it) => resolveGarmentImage(it)));

  const w = new ListWidget();
  w.url =
    typeof weather.lat === "number" && typeof weather.lon === "number"
      ? `${PWA_APP_URL}?lat=${weather.lat}&lon=${weather.lon}&loc=${encodeURIComponent(weather.city || "")}`
      : PWA_APP_URL;
  w.backgroundImage = drawWeatherBackground(weather, sizeName, themeParam);
  w.setPadding(12, 13, 12, 13);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  if (sizeName === "small") {
    const top = w.addStack();
    top.layoutHorizontally();
    top.topAlignContent();

    const left = top.addStack();
    left.layoutVertically();
    const cityT = left.addText(weather.city.split(" ")[0]);
    cityT.font = Font.boldSystemFont(10.5);
    cityT.textColor = colors.muted;
    const tempT = left.addText(`${Math.round(weather.temp)}°`);
    tempT.font = Font.boldSystemFont(24);
    tempT.textColor = colors.text;

    top.addSpacer();
    const pills = top.addStack();
    pills.layoutVertically();
    pills.spacing = 3;
    addPill(pills, rec.umbrella.needed ? "우산 챙김" : info.label, colors, 9, rec.umbrella.needed ? "warn" : "neutral");
    addPill(pills, `공기 ${rec.mask.gradeText}`, colors, 9, rec.mask.needed ? "warn" : "ok");

    w.addSpacer(6);
    const row = w.addStack();
    row.layoutHorizontally();
    row.spacing = 6;
    for (let i = 0; i < visibleItems.length; i++) {
      addVisualTile(row, visibleItems[i], visuals[i], colors, {
        imgSize: 36,
        imgHeight: 42,
        fontSize: 9,
        tileWidth: 62,
        padV: 4,
        padH: 3
      });
    }
    return w;
  }

  if (sizeName === "medium") {
    const header = w.addStack();
    header.layoutHorizontally();
    header.topAlignContent();

    const left = header.addStack();
    left.layoutVertically();
    const locT = left.addText(`${weather.city} · ${info.label} · ${rec.targetStyle}`);
    locT.font = Font.semiboldSystemFont(11);
    locT.textColor = colors.muted;

    const tempRow = left.addStack();
    tempRow.layoutHorizontally();
    tempRow.bottomAlignContent();
    tempRow.spacing = 5;
    const tempT = tempRow.addText(`${Math.round(weather.temp)}°`);
    tempT.font = Font.boldSystemFont(24);
    tempT.textColor = colors.text;
    const feelsT = tempRow.addText(`체감 ${Math.round(weather.feelsLike)}° (${Math.round(weather.minTemp)}°/${Math.round(weather.maxTemp)}°)`);
    feelsT.font = Font.mediumSystemFont(10);
    feelsT.textColor = colors.muted;

    header.addSpacer();
    const right = header.addStack();
    right.layoutVertically();
    right.spacing = 3;
    const umbAlert = weather.cycloneAlert || !!rainAnom || rec.umbrella.needed;
    const umbText = weather.cycloneAlert
      ? "열대성 저기압 경보"
      : rainAnom
        ? `이상 · 비 ${rainAnom.nowProb}%`
        : rec.umbrella.short;
    addPill(right, umbText, colors, 9.5, umbAlert ? "warn" : "neutral");
    const uvHigh = !rec.mask.needed && (weather.uvIndexMax || 0) >= 6;
    const secondPill = uvHigh
      ? `UV ${weather.uvIndexMax} 자외선 주의`
      : rec.mask.short;
    addPill(right, secondPill, colors, 9.5, (rec.mask.needed || uvHigh) ? "warn" : "ok");

    w.addSpacer(7);
    const row = w.addStack();
    row.layoutHorizontally();
    row.spacing = 6;
    const tileW = visibleItems.length <= 3 ? 96 : 72;
    const imgS = visibleItems.length <= 3 ? 44 : 40;
    const imgH = visibleItems.length <= 3 ? 50 : 46;
    for (let i = 0; i < visibleItems.length; i++) {
      addVisualTile(row, visibleItems[i], visuals[i], colors, {
        imgSize: imgS,
        imgHeight: imgH,
        fontSize: 9.5,
        tileWidth: tileW,
        padV: 5,
        padH: 4
      });
    }
    return w;
  }

  // Large (4x4): Asymmetric Editorial Lookbook (Full-width Lead Garment + Compact 3-Col Rack)
  const header = w.addStack();
  header.layoutHorizontally();
  header.topAlignContent();

  const left = header.addStack();
  left.layoutVertically();
  const titleT = left.addText(`${weather.city} · ${rec.targetStyle}룩`);
  titleT.font = Font.semiboldSystemFont(12);
  titleT.textColor = colors.muted;

  const tempLine = left.addStack();
  tempLine.layoutHorizontally();
  tempLine.bottomAlignContent();
  tempLine.spacing = 6;
  const tempT = tempLine.addText(`${Math.round(weather.temp)}°`);
  tempT.font = Font.boldSystemFont(34);
  tempT.textColor = colors.text;
  const feelsT = tempLine.addText(`체감 ${Math.round(weather.feelsLike)}°`);
  feelsT.font = Font.mediumSystemFont(12);
  feelsT.textColor = colors.muted;

  const subT = left.addText(`최저 ${Math.round(weather.minTemp)}° / 최고 ${Math.round(weather.maxTemp)}° · ${info.label}`);
  subT.font = Font.mediumSystemFont(11);
  subT.textColor = colors.muted;

  header.addSpacer();
  const right = header.addStack();
  right.layoutVertically();
  right.spacing = 4;
  const umbLarge = rainAnom ? `이상 · 비 급변 (${rainAnom.prevProb}%→${rainAnom.nowProb}%)` : rec.umbrella.title;
  addPill(right, umbLarge, colors, 10, (rainAnom || rec.umbrella.needed) ? "warn" : "neutral");
  addPill(right, rec.mask.title, colors, 10, rec.mask.needed ? "warn" : "ok");

  w.addSpacer(10);

  if (visibleItems.length > 0) {
    // 1st Piece: Lead horizontal feature card
    addLeadHorizontalTile(w, visibleItems[0], visuals[0], colors);
    w.addSpacer(8);

    // Supporting Pieces (2nd..4th): Compact 3-column horizontal rack
    const subItems = visibleItems.slice(1, 4);
    if (subItems.length > 0) {
      const subRow = w.addStack();
      subRow.layoutHorizontally();
      subRow.spacing = 7;
      const subTileW = subItems.length === 2 ? 148 : 96;
      for (let i = 0; i < subItems.length; i++) {
        addVisualTile(subRow, subItems[i], visuals[i + 1], colors, {
          imgSize: 50,
          imgHeight: 58,
          fontSize: 10,
          tileWidth: subTileW,
          padV: 6,
          padH: 6,
          showCategory: true
        });
      }
    }
  }

  w.addSpacer();
  const life = summarizeLifestyle(weather, rec.mask);
  const foot = w.addText(`AQI ${weather.usAqi ?? "--"} · PM2.5 ${Math.round(weather.pm25)} · 황사 ${life.dust} · 아이 ${life.kids} · 환기 ${life.vent}`);
  foot.font = Font.regularSystemFont(9.5);
  foot.textColor = colors.muted;
  foot.lineLimit = 1;

  return w;
}

// -------------------- Interactive App Menu (when tapped) --------------------

async function runInteractiveMenu(wardrobe, weather, rec, themeParam, cloudCfg) {
  let idx = 0;
  while (true) {
    const combo = rec.combos[idx];
    const items = combo ? [combo.outer, combo.top, combo.bottom, combo.shoes, combo.acc].filter(Boolean) : [];
    const life = summarizeLifestyle(weather, rec.mask);
    const yrCompare = weather.yrTemp !== null && weather.yrTemp !== undefined ? ` | Yr ${weather.yrTemp}°` : "";
    const alert = new Alert();
    alert.title = `${weather.city} ${Math.round(weather.temp)}°${yrCompare} (${rec.targetStyle}룩)`;
    alert.message =
      `${rec.umbrella.icon} ${rec.umbrella.title} | ${rec.mask.icon} ${rec.mask.title}\n` +
      `아이외출: ${life.kids} · 러닝: ${life.run} · 환기: ${life.vent} · 황사: ${life.yellow}(${life.dust})\n` +
      `${cloudCfg ? "☁️ Supabase 클라우드 연결됨" : "📁 iCloud 로컬 파일 모드"}\n\n` +
      `[추천 코디 ${idx + 1}/${Math.max(1, rec.combos.length)}]\n` +
      items.map((i) => `• ${CATEGORY_LABEL[i.category] || ""}: ${i.name}`).join("\n");

    alert.addAction("✅ 오늘 이 코디로 입기 (기록 저장)");
    alert.addAction("🔀 다른 코디 조합 보기");
    alert.addAction("🧺 옷 세탁 중 상태 변경");
    alert.addAction("📱 비주얼 위젯 미리보기 (Medium)");
    alert.addAction("📱 비주얼 위젯 미리보기 (Large)");
    alert.addAction("🔔 아침 브리핑 알림 지금 테스트");
    if (cloudCfg) alert.addAction("☁️ 클라우드에서 옷장 새로고침");
    alert.addCancelAction("닫기");

    const choice = await alert.presentSheet();
    if (choice === -1) break;

    if (choice === 0 && combo) {
      const todayKey = formatDateKey(new Date());
      wardrobe.history = (wardrobe.history || []).filter((h) => h.date !== todayKey);
      wardrobe.history.unshift({
        date: todayKey,
        temp: Math.round(weather.temp),
        style: rec.targetStyle,
        itemIds: items.map((i) => i.id),
        names: items.map((i) => i.name)
      });
      wardrobe.history = wardrobe.history.slice(0, 30);
      await saveWardrobe(wardrobe, cloudCfg);
      const done = new Alert();
      done.title = "저장 완료";
      done.message = cloudCfg
        ? "오늘의 착용 코디를 클라우드에 기록했습니다. PC·노트북·아이폰에 모두 반영됩니다!"
        : "오늘의 착용 코디로 기록했습니다. 내일은 중복되지 않게 추천합니다!";
      done.addAction("확인");
      await done.presentAlert();
      break;
    } else if (choice === 1) {
      if (rec.combos.length > 1) idx = (idx + 1) % rec.combos.length;
    } else if (choice === 2) {
      const picker = new Alert();
      picker.title = "세탁 중 토글할 옷 선택";
      for (const it of wardrobe.items) {
        picker.addAction(`${it.available !== false ? "✅" : "🧺"} ${it.name}`);
      }
      picker.addCancelAction("취소");
      const pIdx = await picker.presentSheet();
      if (pIdx >= 0 && wardrobe.items[pIdx]) {
        wardrobe.items[pIdx].available = wardrobe.items[pIdx].available === false;
        await saveWardrobe(wardrobe, cloudCfg);
        rec = recommendOutfits(wardrobe, weather, null);
        idx = 0;
      }
    } else if (choice === 3) {
      const w = await buildWidget(weather, rec, idx, "medium", themeParam, wardrobe);
      await w.presentMedium();
    } else if (choice === 4) {
      const w = await buildWidget(weather, rec, idx, "large", themeParam, wardrobe);
      await w.presentLarge();
    } else if (choice === 5) {
      await sendMorningBriefingNotification(wardrobe, weather, rec, idx);
      const ok = new Alert();
      ok.title = "알림 전송됨";
      ok.message = "잠시 후 상단 알림 배너로 아침 외출 브리핑이 도착합니다!";
      ok.addAction("확인");
      await ok.presentAlert();
    } else if (choice === 6 && cloudCfg) {
      const fresh = await fetchCloudWardrobe(cloudCfg);
      if (fresh) {
        wardrobe = fresh;
        saveLocalWardrobe(fresh);
        rec = recommendOutfits(wardrobe, weather, null);
        idx = 0;
      }
    }
  }
}

async function sendMorningBriefingNotification(wardrobe, weather, rec, comboIdx) {
  const combo = rec.combos[comboIdx || 0] || null;
  const items = combo ? [combo.outer, combo.top, combo.bottom, combo.shoes].filter(Boolean) : [];
  const life = summarizeLifestyle(weather, rec.mask);
  const rainAnom = detectTodayRainAnomaly(wardrobe, weather);
  const outfitLine = items.length ? items.map((i) => i.name).join(" + ") : "오늘 기온에 맞춰 가볍게 입으세요";

  const title = rainAnom
    ? `⚠️ [비 예보 이상] ${weather.city} ${Math.round(weather.temp)}° (${rainAnom.prevProb}%→${rainAnom.nowProb}%)`
    : `🧥 몇도룩 · ${weather.city} ${Math.round(weather.temp)}° (체감 ${Math.round(weather.feelsLike)}°)`;

  const body =
    `추천: ${outfitLine}\n` +
    `${rec.umbrella.icon} ${rec.umbrella.short} | ${rec.mask.icon} ${rec.mask.short} · 황사 ${life.yellow}\n` +
    `아이 외출 ${life.kids} · 환기 ${life.vent} · 러닝 ${life.run}`;

  const n = new Notification();
  n.title = title;
  n.body = body;
  n.sound = "default";
  n.openURL = PWA_APP_URL;
  n.threadIdentifier = "today-coordi-morning-briefing";
  await n.schedule();

  return `${title}\n${body}`;
}

// -------------------- Main --------------------

async function main() {
  const shortcutStr = String(args.shortcutParameter || (Array.isArray(args.plainTexts) ? args.plainTexts.join(",") : "") || "").toLowerCase();
  const rawParam = (args.widgetParameter || shortcutStr || "auto").toLowerCase().trim();
  const parts = rawParam.split(",").map((s) => s.trim()).filter(Boolean);
  const themeParam = ["auto", "dark", "light"].includes(parts[0]) ? parts[0] : "auto";
  const modeOverride = parts.find((p) => ["work", "casual", "출근", "캐주얼"].includes(p)) || null;
  const forceFixed = parts.includes("fixed");
  const isBriefing = parts.includes("briefing") || shortcutStr.includes("briefing") || config.runsWithSiri;

  const cloudCfg = await loadCloudConfig();
  const wardrobe = await loadWardrobe(cloudCfg);
  const weather = await fetchWeather(wardrobe, cloudCfg, forceFixed);
  const rec = recommendOutfits(wardrobe, weather, modeOverride);

  if (config.runsInWidget) {
    const sizeName = config.widgetFamily || "medium";
    const widget = await buildWidget(weather, rec, 0, sizeName, themeParam, wardrobe);
    Script.setWidget(widget);
  } else if (isBriefing) {
    const summaryText = await sendMorningBriefingNotification(wardrobe, weather, rec, 0);
    if (Script.setShortcutOutput) Script.setShortcutOutput(summaryText);
  } else {
    await runInteractiveMenu(wardrobe, weather, rec, themeParam, cloudCfg);
  }
  Script.complete();
}

await main();
