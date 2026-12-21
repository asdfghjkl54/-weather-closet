// ============================================================================
// Supabase Edge Function: admin-auth
// - Server-side passcode verification for MyeotdoLook Admin / Advanced Settings
// - Keeps ADMIN_PASSCODE strictly inside Supabase Edge Function Secrets
//   (Zero passwords and zero password hashes stored in public GitHub code!)
// - Issues HMAC-SHA256 signed 30-day tokens; rotating ADMIN_PASSCODE in
//   Supabase Secrets immediately revokes all previously issued admin sessions.
// - Deploy in Supabase Dashboard -> Edge Functions -> Deploy via Editor:
//   * Function name: admin-auth
//   * Turn OFF "Enforce JWT Verification" (verified via ADMIN_PASSCODE secret)
//   * Add Secret: ADMIN_PASSCODE = <your strong secret passcode>
// ============================================================================

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_FAILS = 5;
const LOCK_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const failTracker = new Map<string, { count: number; resetAt: number }>();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(digest);
}

// Constant-time comparison via equal-length SHA-256 digests
async function safeEqual(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  if (da.length !== db.length) return false;
  let diff = 0;
  for (let i = 0; i < da.length; i++) {
    diff |= da[i] ^ db[i];
  }
  return diff === 0;
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(`myeotdolook-admin-v1:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return toHex(sig);
}

async function issueToken(secret: string): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const nonceBytes = new Uint8Array(8);
  crypto.getRandomValues(nonceBytes);
  const nonce = toHex(nonceBytes.buffer);
  const payload = `${expiresAt}.${nonce}`;
  const sig = await signPayload(payload, secret);
  return { token: `${payload}.${sig}`, expiresAt };
}

async function verifyToken(token: string, secret: string): Promise<boolean> {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  if (!nonce || !sig || sig.length !== 64) return false;
  const expected = await signPayload(`${expStr}.${nonce}`, secret);
  return await safeEqual(sig, expected);
}

function getClientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "global";
  return fwd.split(",")[0].trim() || "global";
}

function jsonResp(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResp({ ok: false, error: "Method not allowed" }, 405);
  }

  const secret = (Deno.env.get("ADMIN_PASSCODE") || "").trim();
  if (!secret || secret.length < 6) {
    return jsonResp(
      { ok: false, configured: false, error: "서버에 ADMIN_PASSCODE Secret(6자 이상)이 아직 설정되지 않았습니다." },
      503
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch (_) {
    return jsonResp({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const action = String(body.action || "verify");

  if (action === "verify") {
    const token = String(body.token || "");
    const valid = await verifyToken(token, secret);
    if (!valid) {
      return jsonResp({ ok: false, valid: false }, 401);
    }
    return jsonResp({ ok: true, valid: true }, 200);
  }

  if (action === "login") {
    const clientKey = getClientKey(req);
    const now = Date.now();
    const rec = failTracker.get(clientKey);
    if (rec && rec.resetAt > now && rec.count >= MAX_FAILS) {
      const waitSec = Math.ceil((rec.resetAt - now) / 1000);
      return jsonResp(
        { ok: false, error: `시도 횟수를 초과했습니다. ${waitSec}초 후 다시 시도해 주세요.` },
        429
      );
    }

    const passcode = String(body.passcode || "").trim();
    if (!passcode) {
      return jsonResp({ ok: false, error: "관리자 암호를 입력해 주세요." }, 400);
    }

    const matched = await safeEqual(passcode, secret);
    if (!matched) {
      const nextCount = rec && rec.resetAt > now ? rec.count + 1 : 1;
      failTracker.set(clientKey, { count: nextCount, resetAt: now + LOCK_WINDOW_MS });
      // Small constant delay on failure to deter brute-force attempts
      await new Promise((r) => setTimeout(r, 450));
      return jsonResp({ ok: false, error: "관리자 암호가 올바르지 않습니다." }, 401);
    }

    failTracker.delete(clientKey);
    const { token, expiresAt } = await issueToken(secret);
    return jsonResp({ ok: true, token, expiresAt }, 200);
  }

  return jsonResp({ ok: false, error: "Unknown action" }, 400);
});
