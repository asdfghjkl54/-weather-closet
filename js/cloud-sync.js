/* ============================================================================
 * Supabase Cloud Sync Client (Zero-dependency REST API)
 * - Syncs wardrobe JSON across PC, Laptop, iPhone PWA, and iPhone Scriptable
 * - Uploads garment photos to Supabase Storage ("wardrobe-photos" bucket)
 * - Supports one-click Magic Sync Link (#sync=...) for instant multi-device setup
 * ============================================================================ */
(function (global) {
  'use strict';

  const CONFIG_KEY = 'weather_closet_supabase_cfg_v1';
  const ADMIN_TOKEN_KEY = 'weather_closet_admin_token_v1';
  const PHOTO_BUCKET = 'wardrobe-photos';

  // Built-in public Supabase endpoint (Publishable/Anon key is client-safe;
  // each user gets an isolated private syncKey, and KMA key stays hidden in Edge Function Secrets)
  const BUILT_IN_SUPABASE = {
    url: 'https://vhecmnzslekbytxmlgai.supabase.co',
    anonKey: 'sb_publishable_Ch0ng524Wtv0t7ACWSN0fw_Y0J6lnp8'
  };

  function getPublicSupabaseBase() {
    const saved = loadConfig();
    if (saved && saved.url && saved.anonKey) {
      return { url: saved.url, anonKey: saved.anonKey };
    }
    if (BUILT_IN_SUPABASE.url && BUILT_IN_SUPABASE.anonKey) {
      return { url: BUILT_IN_SUPABASE.url, anonKey: BUILT_IN_SUPABASE.anonKey };
    }
    return null;
  }

  function hasBuiltInSupabase() {
    return !!(BUILT_IN_SUPABASE.url && BUILT_IN_SUPABASE.anonKey);
  }

  // For new visitors (friends/family): auto-assign an isolated personal syncKey using built-in Supabase
  function ensureAutoConnected() {
    const existing = loadConfig();
    if (existing) return { config: existing, autoCreated: false };
    if (!hasBuiltInSupabase()) return { config: null, autoCreated: false };
    const created = saveConfig({
      url: BUILT_IN_SUPABASE.url,
      anonKey: BUILT_IN_SUPABASE.anonKey,
      syncKey: generateSyncKey()
    });
    return { config: created, autoCreated: true };
  }

  // Clean base URL is now strictly Friend/Consumer mode by default!
  // Admin access is unlocked ONLY via server-side Supabase Edge Function verification.
  function buildFriendShareLink() {
    return `${location.origin}${location.pathname}`;
  }

  function loadAdminToken() {
    try {
      return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function saveAdminToken(token) {
    try {
      if (token) localStorage.setItem(ADMIN_TOKEN_KEY, String(token));
    } catch (_) {}
  }

  function clearAdminToken() {
    try {
      localStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch (_) {}
  }

  async function callAdminAuth(payload) {
    const base = getPublicSupabaseBase();
    if (!base) {
      return { ok: false, error: 'Supabase 서버 주소가 설정되지 않았습니다.' };
    }
    try {
      const res = await fetch(`${base.url}/functions/v1/admin-auth`, {
        method: 'POST',
        headers: {
          apikey: base.anonKey,
          Authorization: `Bearer ${base.anonKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          configured: data.configured,
          error: data.error || (res.status === 404 ? 'Supabase에 admin-auth 함수가 아직 배포되지 않았습니다.' : `인증 실패 (${res.status})`)
        };
      }
      return data;
    } catch (err) {
      return { ok: false, networkError: true, error: '인증 서버 연결에 실패했습니다. 네트워크를 확인해 주세요.' };
    }
  }

  async function loginAdmin(passcode) {
    const res = await callAdminAuth({ action: 'login', passcode: String(passcode || '').trim() });
    if (res && res.ok && res.token) {
      saveAdminToken(res.token);
    }
    return res;
  }

  async function verifyAdminToken(tokenOverride = null) {
    const token = tokenOverride !== null ? tokenOverride : loadAdminToken();
    if (!token) return { ok: false, valid: false };
    const res = await callAdminAuth({ action: 'verify', token });
    if (res && !res.ok && !res.networkError && (res.status === 401 || res.valid === false)) {
      clearAdminToken();
    }
    return res;
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return null;
      const cfg = JSON.parse(raw);
      if (cfg && cfg.url && cfg.anonKey && cfg.syncKey) {
        return normalizeConfig(cfg);
      }
    } catch (_) {}
    return null;
  }

  function normalizeConfig(cfg) {
    return {
      url: String(cfg.url || '').trim().replace(/\/+$/, ''),
      anonKey: String(cfg.anonKey || '').trim(),
      syncKey: String(cfg.syncKey || '').trim()
    };
  }

  function saveConfig(cfg) {
    const norm = normalizeConfig(cfg);
    if (!norm.url || !norm.anonKey || !norm.syncKey) {
      throw new Error('Supabase URL, Anon Key, 내 옷장 동기화 코드를 모두 입력해 주세요.');
    }
    if (norm.syncKey.length < 8) {
      throw new Error('내 옷장 동기화 코드는 8자 이상으로 설정해 주세요.');
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify(norm));
    return norm;
  }

  function clearConfig() {
    localStorage.removeItem(CONFIG_KEY);
  }

  function isConfigured() {
    return !!loadConfig();
  }

  function generateSyncKey() {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(12);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let out = 'closet-';
    for (let i = 0; i < bytes.length; i++) {
      out += chars[bytes[i] % chars.length];
    }
    return out;
  }

  function buildHeaders(cfg, extra = {}) {
    return {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      ...extra
    };
  }

  async function pullWardrobe(cfgOverride = null) {
    const cfg = cfgOverride ? normalizeConfig(cfgOverride) : loadConfig();
    if (!cfg) return null;

    const res = await fetch(`${cfg.url}/rest/v1/rpc/get_wardrobe`, {
      method: 'POST',
      headers: buildHeaders(cfg, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ p_sync_key: cfg.syncKey })
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`클라우드 조회 실패 (${res.status}): ${text.slice(0, 140)}`);
    }

    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row || !row.data) return null;
    return {
      data: row.data,
      updatedAt: row.updated_at || row.data.updatedAt || null
    };
  }

  async function pushWardrobe(wardrobePayload, cfgOverride = null) {
    const cfg = cfgOverride ? normalizeConfig(cfgOverride) : loadConfig();
    if (!cfg) return null;

    const res = await fetch(`${cfg.url}/rest/v1/rpc/upsert_wardrobe`, {
      method: 'POST',
      headers: buildHeaders(cfg, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        p_sync_key: cfg.syncKey,
        p_data: wardrobePayload
      })
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`클라우드 저장 실패 (${res.status}): ${text.slice(0, 140)}`);
    }

    const updatedAt = await res.json().catch(() => new Date().toISOString());
    return { updatedAt };
  }

  function dataUrlToBlob(dataUrl) {
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = meta.match(/data:([^;]+);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const bin = atob(base64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  async function uploadGarmentPhoto(itemId, dataUrl, cfgOverride = null) {
    const cfg = cfgOverride ? normalizeConfig(cfgOverride) : loadConfig();
    if (!cfg) throw new Error('Supabase가 연결되어 있지 않습니다.');

    const blob = dataUrlToBlob(dataUrl);
    const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
    const safeSync = cfg.syncKey.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeItem = String(itemId || 'item').replace(/[^a-zA-Z0-9_-]/g, '_');
    const objectPath = `${safeSync}/${safeItem}-${Date.now()}.${ext}`;

    const res = await fetch(`${cfg.url}/storage/v1/object/${PHOTO_BUCKET}/${objectPath}`, {
      method: 'POST',
      headers: buildHeaders(cfg, {
        'Content-Type': blob.type,
        'x-upsert': 'true'
      }),
      body: blob
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`사진 업로드 실패 (${res.status}): ${text.slice(0, 140)}`);
    }

    return `${cfg.url}/storage/v1/object/public/${PHOTO_BUCKET}/${objectPath}`;
  }

  // Migrates any local base64 item.photo into Supabase Storage URLs
  async function migrateLocalPhotos(wardrobe, cfgOverride = null) {
    const cfg = cfgOverride ? normalizeConfig(cfgOverride) : loadConfig();
    if (!cfg || !wardrobe || !Array.isArray(wardrobe.items)) return 0;

    let migrated = 0;
    for (const item of wardrobe.items) {
      if (item.photo && item.photo.startsWith('data:image/') && !item.photoUrl) {
        try {
          item.photoUrl = await uploadGarmentPhoto(item.id, item.photo, cfg);
          delete item.photo;
          migrated++;
        } catch (err) {
          console.warn('Photo migration skipped for', item.id, err);
        }
      }
    }
    return migrated;
  }

  function buildMagicLink(cfgOverride = null, extraApiCfg = null) {
    const cfg = cfgOverride ? normalizeConfig(cfgOverride) : loadConfig();
    if (!cfg) return '';
    const payload = { u: cfg.url, k: cfg.anonKey, s: cfg.syncKey };
    if (extraApiCfg && extraApiCfg.kmaKey) payload.kma = extraApiCfg.kmaKey;
    if (extraApiCfg && extraApiCfg.primarySource) payload.src = extraApiCfg.primarySource;
    const json = JSON.stringify(payload);
    const encoded = btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const base = `${location.origin}${location.pathname}`;
    return `${base}#sync=${encoded}`;
  }

  function decodeMagicToken(rawInput) {
    const str = String(rawInput || '').trim();
    if (!str) return null;
    const idx = str.indexOf('#sync=');
    const token = idx >= 0 ? str.slice(idx + 6).trim() : str.startsWith('sync=') ? str.slice(5).trim() : str;
    if (!token) return null;
    let b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const parsed = JSON.parse(decodeURIComponent(escape(atob(b64))));
    if (parsed && parsed.u && parsed.k && parsed.s) {
      return {
        url: parsed.u,
        anonKey: parsed.k,
        syncKey: parsed.s,
        kmaKey: parsed.kma || '',
        primarySource: parsed.src || ''
      };
    }
    return null;
  }

  function applyMagicLinkText(rawInput) {
    const decoded = decodeMagicToken(rawInput);
    if (!decoded) {
      throw new Error('올바른 연결 링크 형식이 아닙니다. [다른 기기 연결 링크 복사]로 받은 링크를 붙여넣어 주세요.');
    }
    const saved = saveConfig({ url: decoded.url, anonKey: decoded.anonKey, syncKey: decoded.syncKey });
    return {
      ...saved,
      kmaKey: decoded.kmaKey,
      primarySource: decoded.primarySource
    };
  }

  function tryApplyMagicLinkFromHash() {
    const hash = location.hash || '';
    if (!hash.startsWith('#sync=')) return null;
    try {
      const result = applyMagicLinkText(hash);
      if (history && history.replaceState) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      return result;
    } catch (e) {
      console.warn('Invalid magic sync link:', e);
    }
    return null;
  }

  function buildScriptableConfigJson(cfgOverride = null) {
    const cfg = cfgOverride ? normalizeConfig(cfgOverride) : loadConfig();
    if (!cfg) return '';
    return JSON.stringify(
      {
        supabaseUrl: cfg.url,
        supabaseAnonKey: cfg.anonKey,
        syncKey: cfg.syncKey
      },
      null,
      2
    );
  }

  global.CloudSync = {
    BUILT_IN_SUPABASE,
    hasBuiltInSupabase,
    getPublicSupabaseBase,
    ensureAutoConnected,
    buildFriendShareLink,
    loadAdminToken,
    saveAdminToken,
    clearAdminToken,
    loginAdmin,
    verifyAdminToken,
    loadConfig,
    saveConfig,
    clearConfig,
    isConfigured,
    generateSyncKey,
    pullWardrobe,
    pushWardrobe,
    uploadGarmentPhoto,
    migrateLocalPhotos,
    buildMagicLink,
    applyMagicLinkText,
    tryApplyMagicLinkFromHash,
    buildScriptableConfigJson
  };
})(window);
