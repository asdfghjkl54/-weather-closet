// ============================================================================
// Supabase Edge Function: kma-weather
// - Secure server-side proxy for Korea Meteorological Administration (KMA) API
// - Keeps KMA_API_KEY strictly inside Supabase Edge Function Secrets
// - Includes 10-minute in-memory cache per (nx, ny) grid cell to protect quota
// - Deploy in Supabase Dashboard -> Edge Functions -> Deploy via Editor
//   * Function name: kma-weather
//   * Turn OFF "Enforce JWT Verification" (public read-only weather proxy)
//   * Add Secret: KMA_API_KEY = <your data.go.kr KMA service key>
// ============================================================================

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes per grid cell
const gridCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

function latLonToKmaGrid(lat: number, lon: number) {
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
  return new Date(now.getTime() + 9 * 3600000);
}

function fmtYmd(d: Date) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

function getKmaNcstBase(kst: Date) {
  const d = new Date(kst.getTime());
  if (d.getUTCMinutes() < 40) d.setUTCHours(d.getUTCHours() - 1);
  return { base_date: fmtYmd(d), base_time: `${String(d.getUTCHours()).padStart(2, "0")}00` };
}

function getKmaVilageBase(kst: Date) {
  const d = new Date(kst.getTime());
  const hhmm = d.getUTCHours() * 100 + d.getUTCMinutes();
  const slots = [210, 510, 810, 1110, 1410, 1710, 2010, 2310];
  const bases = ["0200", "0500", "0800", "1100", "1400", "1700", "2000", "2300"];
  let chosen: string | null = null;
  for (let i = slots.length - 1; i >= 0; i--) {
    if (hhmm >= slots[i]) {
      chosen = bases[i];
      break;
    }
  }
  if (!chosen) {
    d.setUTCDate(d.getUTCDate() - 1);
    chosen = "2300";
  }
  return { base_date: fmtYmd(d), base_time: chosen };
}

function calcFeelsLike(tempC: number, humidityPct: number, windKmh: number) {
  const t = Number(tempC);
  const rh = Number(humidityPct ?? 50);
  const v = Math.max(0, Number(windKmh ?? 5));
  if (t <= 10 && v > 4.8) {
    return Math.round((13.12 + 0.6215 * t - 11.37 * Math.pow(v, 0.16) + 0.3965 * t * Math.pow(v, 0.16)) * 10) / 10;
  }
  if (t >= 27 && rh >= 40) {
    const hi =
      -8.78469475556 + 1.61139411 * t + 2.33854883889 * rh - 0.14611605 * t * rh -
      0.012308094 * t * t - 0.0164248277778 * rh * rh + 0.002211732 * t * t * rh +
      0.00072546 * t * rh * rh - 0.000003582 * t * t * rh * rh;
    return Math.round(hi * 10) / 10;
  }
  return Math.round(t * 10) / 10;
}

function kmaSkyPtyToWmo(sky: number, pty: number) {
  if (pty === 1 || pty === 5) return 61;
  if (pty === 2 || pty === 6) return 71;
  if (pty === 3 || pty === 7) return 73;
  if (pty === 4) return 80;
  if (sky <= 1) return 0;
  if (sky <= 3) return 2;
  return 3;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const rawKey = (Deno.env.get("KMA_API_KEY") || "").trim();
    if (!rawKey) {
      return new Response(
        JSON.stringify({ status: "no-key", error: "서버에 KMA_API_KEY Secret이 설정되지 않았습니다." }),
        { status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const url = new URL(req.url);
    const lat = Number(url.searchParams.get("lat") ?? 37.5665);
    const lon = Number(url.searchParams.get("lon") ?? 126.9780);
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      return new Response(JSON.stringify({ error: "Invalid lat/lon" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    const { nx, ny } = latLonToKmaGrid(lat, lon);
    const cacheKey = `${nx},${ny}`;
    const cached = gridCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return new Response(JSON.stringify({ ...cached.payload, cached: true }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "public, max-age=300" }
      });
    }

    const encodedKey = rawKey.includes("%") ? rawKey : encodeURIComponent(rawKey);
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
    if (!nRes.ok) {
      throw new Error(`KMA 실황 HTTP ${nRes.status}`);
    }
    const nJson = await nRes.json();
    const nCode = nJson?.response?.header?.resultCode;
    if (nCode && nCode !== "00") {
      throw new Error(nJson?.response?.header?.resultMsg || `KMA 오류 ${nCode}`);
    }

    const ncstItems = nJson?.response?.body?.items?.item || [];
    const ncstMap: Record<string, string> = {};
    for (const it of ncstItems) ncstMap[it.category] = it.obsrValue;

    const temp = Number(ncstMap.T1H);
    const humidity = Number(ncstMap.REH ?? 50);
    const windMs = Number(ncstMap.WSD ?? 1.5);
    const windKmh = Math.round(windMs * 3.6 * 10) / 10;
    const windDir = ncstMap.VEC !== undefined ? Number(ncstMap.VEC) : null;
    const pty = Number(ncstMap.PTY ?? 0);
    const rn1 = Number(ncstMap.RN1 ?? 0) || 0;

    let minTemp: number | null = null;
    let maxTemp: number | null = null;
    let maxPop = 0;
    let sky = 1;
    const fcstTemps: number[] = [];

    if (vRes.ok) {
      try {
        const vJson = await vRes.json();
        const vItems = vJson?.response?.body?.items?.item || [];
        const todayYmd = fmtYmd(kst);
        for (const it of vItems) {
          if (it.fcstDate !== todayYmd) continue;
          if (it.category === "TMN") minTemp = Number(it.fcstValue);
          if (it.category === "TMX") maxTemp = Number(it.fcstValue);
          if (it.category === "TMP") fcstTemps.push(Number(it.fcstValue));
          if (it.category === "POP") maxPop = Math.max(maxPop, Number(it.fcstValue) || 0);
          if (it.category === "SKY" && sky === 1) sky = Number(it.fcstValue) || 1;
        }
      } catch (_) {}
    }

    if (minTemp === null) minTemp = fcstTemps.length ? Math.min(temp, ...fcstTemps) : temp - 4;
    if (maxTemp === null) maxTemp = fcstTemps.length ? Math.max(temp, ...fcstTemps) : temp + 4;

    const payload = {
      id: "kma",
      name: "기상청 (KMA)",
      status: "ok",
      viaProxy: true,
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
      windDir,
      fetchedAt: new Date().toISOString()
    };

    gridCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });

    return new Response(JSON.stringify(payload), {
      headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "public, max-age=300" }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ id: "kma", name: "기상청 (KMA)", status: "error", error: String(err?.message || err) }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
