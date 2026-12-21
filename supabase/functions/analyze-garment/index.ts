// ============================================================================
// Supabase Edge Function: analyze-garment
// - Analyzes garment photos, care labels/price tags (OCR), SKU/product codes,
//   or shopping mall URLs using Gemini 2.5 Flash
// - Keeps GEMINI_API_KEY strictly inside Supabase Edge Function Secrets
// - Deploy in Supabase Dashboard -> Edge Functions -> Deploy via Editor
//   * Function name: analyze-garment
//   * Turn OFF "Verify JWT with legacy secret" / "Enforce JWT Verification"
//   * Add Secret: GEMINI_API_KEY = <your Google AI Studio API key>
// ============================================================================

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const VALID_CATEGORIES = ["outer", "top", "bottom", "shoes", "acc"];
const VALID_STYLES = ["출근", "캐주얼", "포멀", "운동", "만능"];
const VALID_COLORS = [
  "black", "white", "cream", "gray", "charcoal", "beige", "navy",
  "brown", "khaki", "denim", "blue", "olive", "burgundy", "green", "pink"
];
const VALID_PATTERNS = ["solid", "stripe", "check", "graphic", "painting", "texture"];
const VALID_SILHOUETTES = [
  "long-padding", "short-padding", "coat", "trench", "windbreaker", "blazer", "cardigan",
  "turtleneck", "knit", "sweatshirt", "shirt", "short-shirt", "long-sleeve", "tshirt",
  "slacks", "denim", "chino", "shorts",
  "derby", "loafer", "boots", "sneakers",
  "scarf", "cap", "bag"
];

const SYSTEM_PROMPT = `당신은 한국 패션·옷장 정리 전문가입니다. 사용자가 제공한 옷 사진, 옷 택/케어라벨 사진, 품번/상품명, 또는 쇼핑몰 메타데이터를 분석해 반드시 아래 JSON 스키마로만 응답하세요. 설명 텍스트나 마크다운 코드블록 없이 순수 JSON 객체만 출력하세요.

{
  "name": "자연스러운 한국어 옷 이름 (예: 네이비 울 싱글 코트, 화이트 옥스포드 셔츠)",
  "category": "outer | top | bottom | shoes | acc 중 정확히 1개",
  "silhouette": "${VALID_SILHOUETTES.join(" | ")} 중 정확히 1개",
  "color": "${VALID_COLORS.join(" | ")} 중 가장 면적이 넓은 바탕색 1개",
  "pattern": "solid(무지) | stripe(스트라이프) | check(체크) | graphic(그래픽·로고·프린팅) | painting(페인팅·워싱·타이다이) | texture(케이블·코듀로이·짜임) 중 1개",
  "style": "출근 | 캐주얼 | 포멀 | 운동 | 만능 중 정확히 1개",
  "minTemp": -20에서 35 사이 정수 (한국 체감온도 기준 적정 최저 기온 °C),
  "maxTemp": 0에서 40 사이 정수 (한국 체감온도 기준 적정 최고 기온 °C, minTemp보다 크거나 같음),
  "rainOk": true 또는 false (울·캐시미어·스웨이드·밝은 면바지·가죽구두는 false, 방수·패딩·바람막이·어두운 슬랙스·데님·스니커즈는 true),
  "isTagPhoto": true 또는 false (사진이 옷 전체가 아니라 가격택·바코드·케어라벨 클로즈업이면 true, 옷 본체 사진이면 false),
  "materialNote": "소재·두께·특징 한 줄 요약 (한국어 35자 이내)"
}

기온 가이드(한국 기준):
- 롱패딩: -20~3, 숏패딩: -10~6, 울코트: -2~10, 트렌치/바람막이/블레이저: 10~20, 가디건: 14~22
- 캐시미어/두꺼운 니트·터틀넥: -15~12, 맨투맨: -8~15, 긴팔 셔츠/긴팔티: 9~24, 반팔/린넨: 22~40
- 울 슬랙스: -15~14, 일반 슬랙스/데님/치노: 4~25, 린넨 팬츠/반바지: 22~40`;

function isSafePublicUrl(rawUrl: string) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === "::1"
    ) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

async function fetchUrlMetadata(rawUrl: string) {
  if (!isSafePublicUrl(rawUrl)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(rawUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8"
      }
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 60000);

    const pickMeta = (prop: string) => {
      const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i");
      const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i");
      return (html.match(re1)?.[1] || html.match(re2)?.[1] || "").trim();
    };
    const titleTag = (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || "").trim();
    const ogTitle = pickMeta("og:title") || titleTag;
    const ogDesc = pickMeta("og:description") || pickMeta("description");
    const ogImage = pickMeta("og:image");

    return { ogTitle, ogDesc, ogImage };
  } catch (_) {
    return null;
  }
}

function extractJsonObject(text: string) {
  const cleaned = String(text || "").trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1));
  }
  return JSON.parse(cleaned);
}

function sanitizeResult(raw: Record<string, unknown>, imageUrl?: string) {
  const category = VALID_CATEGORIES.includes(String(raw.category)) ? String(raw.category) : "top";
  const silhouette = VALID_SILHOUETTES.includes(String(raw.silhouette)) ? String(raw.silhouette) : "";
  const color = VALID_COLORS.includes(String(raw.color)) ? String(raw.color) : "black";
  const pattern = VALID_PATTERNS.includes(String(raw.pattern)) ? String(raw.pattern) : "solid";
  const style = VALID_STYLES.includes(String(raw.style)) ? String(raw.style) : "만능";
  const rawMin = Math.round(Number(raw.minTemp ?? 5));
  const rawMax = Math.round(Number(raw.maxTemp ?? 20));
  const minTemp = Math.max(-25, Math.min(40, Math.min(rawMin, rawMax)));
  const maxTemp = Math.max(-20, Math.min(42, Math.max(rawMin, rawMax)));

  return {
    name: String(raw.name || "새 옷").trim().slice(0, 40),
    category,
    silhouette,
    color,
    pattern,
    style,
    minTemp,
    maxTemp,
    rainOk: Boolean(raw.rainOk),
    isTagPhoto: Boolean(raw.isTagPhoto),
    materialNote: String(raw.materialNote || "").trim().slice(0, 80),
    imageUrl: imageUrl && isSafePublicUrl(imageUrl) ? imageUrl : null
  };
}

let cachedModelId: string | null = null;

async function resolveActiveFlashModel(apiKey: string): Promise<string> {
  if (cachedModelId) return cachedModelId;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (res.ok) {
      const data = await res.json();
      const models = (data.models || [])
        .filter((m: { supportedGenerationMethods?: string[]; name?: string }) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          typeof m.name === "string"
        )
        .map((m: { name: string }) => m.name.replace(/^models\//, ""));

      const preferredOrder = [
        "gemini-flash-latest",
        "gemini-3.5-flash",
        "gemini-3-flash-preview",
        "gemini-3-flash",
        "gemini-3.5-flash-lite",
        "gemini-2.5-flash-lite",
        "gemini-flash-lite-latest"
      ];
      for (const pref of preferredOrder) {
        if (models.includes(pref)) {
          cachedModelId = pref;
          return pref;
        }
      }
      const anyFlash = models.find((id: string) => /gemini.*flash/i.test(id) && !/2\.5-flash$|2\.0-flash$|tts|image|audio|embedding/i.test(id));
      if (anyFlash) {
        cachedModelId = anyFlash;
        return anyFlash;
      }
    }
  } catch (_) {}
  return "gemini-flash-latest";
}

async function callGemini(apiKey: string, parts: unknown[], useSearch = false) {
  const modelId = await resolveActiveFlashModel(apiKey);
  const candidates = [...new Set([modelId, "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.5-flash-lite"])];

  let lastErr = "Gemini 호출 실패";
  for (const mid of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mid)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body: Record<string, unknown> = {
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        ...(useSearch ? {} : { responseMimeType: "application/json" })
      }
    };
    if (useSearch) {
      body.tools = [{ google_search: {} }];
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (res.status === 404 || res.status === 503 || res.status === 429) {
      if (res.status === 404) cachedModelId = null;
      lastErr = `Model ${mid} unavailable (HTTP ${res.status})`;
      continue;
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini HTTP ${res.status} (${mid}): ${errText.slice(0, 140)}`);
    }

    cachedModelId = mid;
    const json = await res.json();
    const cand = json?.candidates?.[0];
    const outText = (cand?.content?.parts || [])
      .map((p: { text?: string }) => p.text || "")
      .join("\n");
    if (!outText) throw new Error("Gemini 응답이 비어 있습니다.");

    // Extract grounded source URLs (if search grounding returned a product page)
    const groundedUrls = (cand?.groundingMetadata?.groundingChunks || [])
      .map((ch: { web?: { uri?: string } }) => ch?.web?.uri)
      .filter((u: unknown): u is string => typeof u === "string" && isSafePublicUrl(u));

    return { parsed: extractJsonObject(outText), groundedUrls };
  }

  throw new Error(lastErr);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const apiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ status: "no-key", error: "서버에 GEMINI_API_KEY Secret이 설정되지 않았습니다." }),
        { status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const mode = body.mode || (body.imageBase64 ? "photo" : "query");

    if (mode === "photo" && body.imageBase64) {
      const rawData = String(body.imageBase64);
      const match = rawData.match(/^data:([^;]+);base64,(.+)$/);
      const mimeType = match ? match[1] : (body.mimeType || "image/jpeg");
      const base64Data = match ? match[2] : rawData;
      const hint = String(body.hintText || "").trim();

      const parts = [
        {
          text:
            "이 옷 사진(또는 옷 택/케어라벨 사진)을 분석해 옷장 등록용 JSON을 만들어 주세요. " +
            "택이나 케어라벨이면 품명·품번·혼용률(울/캐시미어/린넨/나일론/고어텍스 등)을 읽어 정확한 기온대와 비 가능 여부를 판단하고 isTagPhoto를 true로 설정하세요." +
            (hint ? ` 추가 힌트: ${hint}` : "")
        },
        { inline_data: { mime_type: mimeType, data: base64Data } }
      ];

      const { parsed } = await callGemini(apiKey, parts, false);
      return new Response(JSON.stringify({ status: "ok", item: sanitizeResult(parsed) }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    const query = String(body.query || "").trim();
    if (!query) {
      return new Response(JSON.stringify({ status: "error", error: "분석할 사진 또는 품번/상품명을 입력해 주세요." }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    let promptText = `사용자가 입력한 의류 품번·상품명·정보: "${query}"\n이 제품의 정확한 한국어 옷 이름, 카테고리, 실루엣, 색상, 스타일, 적정 기온대, 비 가능 여부를 JSON으로 반환하세요.`;
    let foundImage: string | undefined;

    if (/^https?:\/\//i.test(query)) {
      const meta = await fetchUrlMetadata(query);
      if (meta) {
        foundImage = meta.ogImage || undefined;
        promptText =
          `사용자가 입력한 쇼핑몰 상품 링크: ${query}\n` +
          `페이지 제목: ${meta.ogTitle}\n` +
          `페이지 설명: ${meta.ogDesc}\n` +
          `위 상품 정보를 바탕으로 옷장 등록용 JSON을 반환하세요.`;
      }
    }

    let parsed: Record<string, unknown>;
    let groundedUrls: string[] = [];
    try {
      const r = await callGemini(apiKey, [{ text: promptText }], !foundImage);
      parsed = r.parsed;
      groundedUrls = r.groundedUrls || [];
    } catch (_) {
      const r = await callGemini(apiKey, [{ text: promptText }], false);
      parsed = r.parsed;
    }

    // If text search found grounded shopping pages, try grabbing og:image from the first reachable page
    if (!foundImage && groundedUrls.length > 0) {
      for (const gUrl of groundedUrls.slice(0, 2)) {
        const meta = await fetchUrlMetadata(gUrl);
        if (meta && meta.ogImage && isSafePublicUrl(meta.ogImage)) {
          foundImage = meta.ogImage;
          break;
        }
      }
    }

    return new Response(JSON.stringify({ status: "ok", item: sanitizeResult(parsed, foundImage) }), {
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ status: "error", error: String(err?.message || err) }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
