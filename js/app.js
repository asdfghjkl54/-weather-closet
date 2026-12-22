(function () {
  'use strict';

  const Engine = window.WeatherClosetEngine;
  const Astro = window.WeatherAstronomy;
  const Providers = window.WeatherProviders;
  const Scene = window.WeatherScene;
  const Visuals = window.GarmentVisuals;
  const Cloud = window.CloudSync;
  const STORAGE_KEY = 'weather_closet_data_v1';
  const SURFACE_THEME_KEY = 'weather_closet_surface_theme_v1';
  let surfaceThemeMode = (() => {
    try {
      return localStorage.getItem(SURFACE_THEME_KEY) === 'dark' ? 'dark' : 'auto';
    } catch (_) {
      return 'auto';
    }
  })();

  // Security-first default: Consumer/Friend mode is ALWAYS the default.
  // Admin UI (Advanced Settings / Developer Controls) unlocks ONLY after Supabase server verification.
  let isAdminVerified = false;
  let isShareMode = true;

  function applyShareModeUI() {
    isShareMode = !isAdminVerified;
    const adv = $('advancedSettingsDetails');
    if (adv) {
      adv.hidden = !isAdminVerified;
      if (!isAdminVerified) adv.open = false;
    }
    const headerPill = $('headerSyncPill');
    if (headerPill) {
      headerPill.hidden = !isAdminVerified;
    }
  }

  function openAdminAuthModal() {
    if (isAdminVerified) {
      switchView('sync');
      const adv = $('advancedSettingsDetails');
      if (adv) adv.open = true;
      showToast('이미 관리자 모드로 인증되어 있습니다.');
      return;
    }
    const modal = $('adminAuthModal');
    if (!modal) return;
    if ($('adminPasscodeInput')) $('adminPasscodeInput').value = '';
    if ($('adminAuthStatus')) {
      $('adminAuthStatus').textContent = '';
      $('adminAuthStatus').className = 'ai-auto-status';
    }
    modal.classList.add('open');
    $('adminPasscodeInput')?.focus();
  }

  function closeAdminAuthModal() {
    $('adminAuthModal')?.classList.remove('open');
  }

  async function initAdminSession() {
    // 1. Check secret hash entry (#admin-key=...) and immediately strip from URL bar
    const hash = location.hash || '';
    if (hash.startsWith('#admin-key=')) {
      const rawPass = decodeURIComponent(hash.slice('#admin-key='.length)).trim();
      if (history && history.replaceState) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      if (rawPass && Cloud && Cloud.loginAdmin) {
        const res = await Cloud.loginAdmin(rawPass);
        if (res && res.ok) {
          isAdminVerified = true;
          applyShareModeUI();
          renderWeatherComparison();
          showToast('관리자 서버 인증이 완료되었습니다.');
          return;
        }
        showToast(res?.error || '관리자 인증에 실패했습니다.');
      }
      return;
    }

    // 2. Otherwise silently verify existing signed admin token against Supabase server
    if (Cloud && Cloud.loadAdminToken && Cloud.loadAdminToken()) {
      const res = await Cloud.verifyAdminToken();
      if (res && res.ok && res.valid) {
        isAdminVerified = true;
        applyShareModeUI();
        renderWeatherComparison();
      }
    }
  }

  // Privacy-safe 3-stage one-shot location lookup (~1km neighborhood precision, NEVER tracks)
  // Designed specifically for iOS Standalone PWA (Web.app):
  //  - Must be called synchronously inside a user tap handler before any await/storage write
  //  - Stage 1: Fast indoor Wi-Fi/Cell fix (enableHighAccuracy:false, 6s) — resolves in <0.5s indoors
  //  - Stage 2: High-accuracy GPS retry on code 2/3 (10s)
  //  - Stage 3: watchPosition fallback (clears on first fix, 7s) for WebKit getCurrentPosition bug
  function requestOneShotApproxLocation() {
    if (!navigator.geolocation) {
      return Promise.reject({ code: 'unsupported', rawCode: 0, message: '이 브라우저에서는 GPS 위치 기능을 지원하지 않습니다.' });
    }

    const roundCoords = (pos) => ({
      lat: Math.round(pos.coords.latitude * 100) / 100,
      lon: Math.round(pos.coords.longitude * 100) / 100
    });

    const formatErr = (err) => {
      const rawCode = err?.code ?? 0;
      const rawMsg = err?.message ? ` (${rawCode}: ${err.message})` : ` (코드 ${rawCode})`;
      if (rawCode === 1) {
        return { code: 'denied', rawCode: 1, short: '코드 1: 권한 차단', message: `위치 접근 권한이 차단되어 있습니다${rawMsg}` };
      }
      if (rawCode === 3) {
        return { code: 'timeout', rawCode: 3, short: '코드 3: 시간 초과', message: `실내 GPS 신호 확인 시간이 초과되었습니다${rawMsg}` };
      }
      return { code: 'unavailable', rawCode: rawCode || 2, short: `코드 ${rawCode || 2}: 위치 불가`, message: `현재 위치 정보를 확인할 수 없습니다${rawMsg}` };
    };

    const tryGetCurrent = (opts) =>
      new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve(roundCoords(pos)),
          (err) => reject(err),
          opts
        );
      });

    const tryWatchOnce = (timeoutMs = 7000) =>
      new Promise((resolve, reject) => {
        let done = false;
        let wid = null;
        const finish = (fn, val) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (wid !== null) {
            try { navigator.geolocation.clearWatch(wid); } catch (_) {}
          }
          fn(val);
        };
        const timer = setTimeout(() => {
          finish(reject, { code: 3, message: 'watchPosition timeout' });
        }, timeoutMs);
        wid = navigator.geolocation.watchPosition(
          (pos) => finish(resolve, roundCoords(pos)),
          (err) => finish(reject, err),
          { enableHighAccuracy: false, maximumAge: 300000, timeout: timeoutMs }
        );
      });

    // Stage 1 starts synchronously inside the click gesture!
    return tryGetCurrent({ enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 })
      .catch((err1) => {
        if (err1 && err1.code === 1) throw formatErr(err1);
        // Stage 2: High-accuracy GPS retry
        return tryGetCurrent({ enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }).catch((err2) => {
          if (err2 && err2.code === 1) throw formatErr(err2);
          // Stage 3: watchPosition fallback (bypasses occasional iOS Web.app getCurrentPosition stall)
          return tryWatchOnce(7000).catch((err3) => {
            throw formatErr(err3 || err2 || err1);
          });
        });
      });
  }

  function showGpsPermissionGuide(errObj) {
    const help = $('gpsPermissionHelp');
    if (!help) return;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const reason = errObj?.message || '위치 권한이 허용되지 않았습니다.';
    help.hidden = false;
    help.innerHTML = isIos
      ? `
        <strong>${escapeHtml(reason)}</strong><br/>
        • iOS 홈 화면 앱(PWA)은 Safari와 위치 권한이 분리되어 있어 차단될 수 있습니다.<br/>
        • <b>바로 해결:</b> 위 <b>[GPS 없이 현재 지역 저장]</b> 또는 맨 위 <b>지역 검색</b>(예: 판교, 분당)을 누르면 권한 없이 1초 만에 추가됩니다.<br/>
        • GPS 자체를 켜려면: iPhone <b>설정 → 개인정보 보호 및 보안 → 위치 서비스 → Safari 웹사이트 → '앱을 사용하는 동안'</b> 확인 후 Safari에서 직접 열어주세요.
      `
      : `
        <strong>${escapeHtml(reason)}</strong><br/>
        • 브라우저 주소창 왼쪽 자물쇠/설정 아이콘 → <b>위치 권한 허용</b> 후 다시 시도해 주세요.<br/>
        • <b>팁:</b> GPS 없이도 <b>[GPS 없이 현재 지역 저장]</b> 또는 위 <b>지역 검색</b>으로 바로 추가할 수 있습니다.
      `;
  }

  let wardrobe = loadWardrobe();
  let currentScenario = 'live';
  let currentWeather = { ...Engine.SCENARIOS.spring, city: '서울', isLive: false };
  let currentRecommendation = null;
  let comboIndex = 0;
  let pinnedFavoriteCombo = null;
  let activeTimelineSlotId = null; // null = live current time; 'morning' | 'noon' | 'evening'
  let lastTimelineSlots = [];
  let closetSubView = 'list'; // 'list' | 'report'
  let calViewYear = new Date().getFullYear();
  let calViewMonth = new Date().getMonth(); // 0..11
  let selectedCalDate = null;
  let widgetSize = 'medium';
  let widgetTheme = 'auto';
  let linkedFileHandle = null;
  let pendingPhotoDataUrl = null;
  let pendingPhotoUrl = null;
  let offeredPhotoCandidate = null; // { src, isDataUrl }
  let userManuallyPickedColor = false;
  let userManuallyPickedPattern = false;
  let lastFocusedEl = null;
  let cloudSyncTimer = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2700);
  }

  function setCloudBadge(state, text) {
    const headerPill = $('headerSyncPill');
    const panelBadge = $('cloudSyncBadge');
    const cls = `sync-pill${state ? ' ' + state : ''}`;
    if (headerPill) {
      headerPill.className = cls;
      headerPill.textContent = text;
    }
    if (panelBadge) {
      panelBadge.className = cls;
      panelBadge.textContent = text;
    }
  }

  function loadWardrobe() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) return parsed;
      }
    } catch (e) {
      console.warn('localStorage load failed:', e);
    }
    return JSON.parse(JSON.stringify(Engine.DEFAULT_WARDROBE));
  }

  function getDefaultCitiesArray() {
    return Object.entries(Engine.CITIES).map(([id, c]) => ({
      id,
      name: c.name,
      sub: '기본 지역',
      lat: c.lat,
      lon: c.lon
    }));
  }

  function getSavedCities() {
    if (!Array.isArray(wardrobe.customCities) || wardrobe.customCities.length === 0) {
      wardrobe.customCities = getDefaultCitiesArray();
    }
    return wardrobe.customCities;
  }

  function findCityById(id) {
    const list = getSavedCities();
    return list.find((c) => c.id === id) || list[0];
  }

  function renderCitySelect() {
    const sel = $('citySelect');
    if (!sel) return;
    const list = getSavedCities();
    const activeId = wardrobe.settings?.defaultCity || list[0]?.id || 'seoul';
    sel.innerHTML = list
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
      .join('');
    sel.value = list.some((c) => c.id === activeId) ? activeId : list[0].id;
    const travelSel = $('travelDestSelect');
    if (travelSel) {
      const prev = travelSel.value;
      travelSel.innerHTML = list
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
        .join('');
      travelSel.value = list.some((c) => c.id === prev) ? prev : (list.find((c) => c.id === 'jeju')?.id || list[0].id);
    }
  }

  let editingCityId = null;

  function renderSavedCitiesModalList() {
    const listEl = $('savedCitiesList');
    const countEl = $('savedCityCount');
    if (!listEl) return;
    const list = getSavedCities();
    const activeId = $('citySelect')?.value;
    if (countEl) countEl.textContent = list.length;

    listEl.innerHTML = list
      .map((c, idx) => {
        const isEditing = editingCityId === c.id;
        return `
        <div class="city-row ${c.id === activeId ? 'is-active' : ''}">
          <div class="city-order-btns">
            <button type="button" class="order-btn move-city-up" data-idx="${idx}" title="위로 이동" aria-label="위로 이동" ${idx === 0 ? 'disabled' : ''}>▲</button>
            <button type="button" class="order-btn move-city-down" data-idx="${idx}" title="아래로 이동" aria-label="아래로 이동" ${idx === list.length - 1 ? 'disabled' : ''}>▼</button>
          </div>
          <div class="city-row-info">
            ${
              isEditing
                ? `<input type="text" class="field-input city-rename-input" data-id="${escapeHtml(c.id)}" value="${escapeHtml(c.name)}" placeholder="새 별명 입력 (예: 집, 회사)" autocomplete="off" />`
                : `<div class="city-row-name">${escapeHtml(c.name)}</div>`
            }
            <div class="city-row-sub">${escapeHtml(c.sub || `${c.lat.toFixed(3)}, ${c.lon.toFixed(3)}`)}</div>
          </div>
          <div class="city-row-actions">
            ${
              isEditing
                ? `<button type="button" class="ts-button sm save-city-rename-btn" data-id="${escapeHtml(c.id)}">저장</button>
                   <button type="button" class="ts-button secondary sm cancel-city-rename-btn">취소</button>`
                : `<button type="button" class="ts-button secondary sm rename-city-btn" data-id="${escapeHtml(c.id)}">이름</button>
                   <button type="button" class="ts-button secondary sm pick-city-btn" data-id="${escapeHtml(c.id)}">선택</button>
                   <button type="button" class="ts-button danger sm del-city-btn" data-id="${escapeHtml(c.id)}">삭제</button>`
            }
          </div>
        </div>
      `;
      })
      .join('');

    if (editingCityId) {
      const inp = listEl.querySelector('.city-rename-input');
      if (inp) {
        inp.focus();
        inp.select();
      }
    }
  }

  function renameSavedCity(cityId, rawName) {
    const cleanName = String(rawName || '').trim();
    if (!cleanName) {
      showToast('지역 이름을 입력해 주세요.');
      return;
    }
    const list = getSavedCities();
    const target = list.find((c) => c.id === cityId);
    if (!target) return;
    const prevName = target.name;
    target.name = cleanName;
    if (prevName && prevName !== cleanName && target.sub && !target.sub.includes(prevName)) {
      target.sub = `${prevName} · ${target.sub}`;
    }
    wardrobe.customCities = list;
    editingCityId = null;
    renderCitySelect();
    renderSavedCitiesModalList();
    if ($('citySelect')?.value === cityId && currentWeather) {
      currentWeather.city = cleanName;
      renderAll();
    }
    saveWardrobe();
    showToast(`지역 이름을 "${cleanName}"(으)로 변경했습니다.`);
  }

  function openCityModal() {
    editingCityId = null;
    $('citySearchInput').value = '';
    if ($('cityCustomLabelInput')) $('cityCustomLabelInput').value = '';
    $('citySearchResults').innerHTML = '';
    $('gpsLabelInput').value = '';
    if ($('gpsPermissionHelp')) {
      $('gpsPermissionHelp').hidden = true;
      $('gpsPermissionHelp').innerHTML = '';
    }
    renderSavedCitiesModalList();
    $('cityModal').classList.add('open');
    $('citySearchInput').focus();
  }

  function closeCityModal() {
    $('cityModal').classList.remove('open');
  }

  function addCustomCity({ name, sub, lat, lon }) {
    const list = getSavedCities();
    const cleanName = String(name || '').trim();
    if (!cleanName) return;
    const id = `city-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const entry = {
      id,
      name: cleanName,
      sub: sub || `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`,
      lat: Math.round(Number(lat) * 10000) / 10000,
      lon: Math.round(Number(lon) * 10000) / 10000
    };
    list.unshift(entry);
    wardrobe.customCities = list;
    wardrobe.settings = wardrobe.settings || {};
    wardrobe.settings.defaultCity = entry.id;
    renderCitySelect();
    $('citySelect').value = entry.id;
    renderSavedCitiesModalList();
    saveWardrobe();
    loadLiveWeather(false);
    showToast(`"${entry.name}" 지역을 추가하고 날씨를 불러옵니다.`);
  }

  function buildExportPayload(includeBase64Photos) {
    return {
      version: 1,
      updatedAt: wardrobe.updatedAt || new Date().toISOString(),
      settings: wardrobe.settings || { mode: 'auto', avoidYesterday: true, defaultCity: 'seoul', tempSensitivity: 0, wearInnerwear: false, strictRainFilter: true },
      favorites: Array.isArray(wardrobe.favorites) ? wardrobe.favorites : [],
      blockedCombos: Array.isArray(wardrobe.blockedCombos) ? wardrobe.blockedCombos : [],
      history: (wardrobe.history || []).slice(0, 180),
      forecastSnapshots: Providers ? Providers.loadForecastHistory() : {},
      customCities: getSavedCities(),
      items: wardrobe.items.map((it) => {
        const copy = { ...it };
        if (!includeBase64Photos) delete copy.photo;
        return copy;
      })
    };
  }

  async function saveWardrobe(autoSync = true) {
    wardrobe.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wardrobe));
    } catch (e) {
      showToast('브라우저 저장 공간이 부족합니다. 클라우드 동기화를 연결하거나 사진을 줄여 주세요.');
    }

    if (autoSync && linkedFileHandle) {
      try {
        await writeToLinkedFile();
      } catch (e) {
        console.warn('Linked file write failed:', e);
        $('linkedFileStatus').textContent = `파일 자동 저장 실패 (${linkedFileHandle.name}) · 다시 연결해 주세요.`;
      }
    }

    if (autoSync && Cloud && Cloud.isConfigured()) {
      scheduleCloudPush();
    }
  }

  function scheduleCloudPush() {
    clearTimeout(cloudSyncTimer);
    setCloudBadge('syncing', '동기화 중...');
    cloudSyncTimer = setTimeout(async () => {
      try {
        await Cloud.migrateLocalPhotos(wardrobe);
        await Cloud.pushWardrobe(buildExportPayload(false));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(wardrobe));
        const t = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
        setCloudBadge('connected', '클라우드 연결됨');
        $('cloudSyncStatus').textContent = `Supabase 클라우드에 자동 저장됨 · ${t} (${wardrobe.items.length}벌)`;
      } catch (err) {
        console.warn('Cloud push error:', err);
        setCloudBadge('error', '동기화 오류');
        $('cloudSyncStatus').textContent = `클라우드 저장 실패: ${err.message}`;
      }
    }, 350);
  }

  async function syncWithCloud(opts = { silent: false, preferRemoteOnTie: false }) {
    if (!Cloud || !Cloud.isConfigured()) {
      setCloudBadge('', '로컬 저장');
      updateCloudFormUI();
      return;
    }

    setCloudBadge('syncing', '동기화 중...');
    try {
      const remote = await Cloud.pullWardrobe();
      const localTs = Date.parse(wardrobe.updatedAt || 0) || 0;
      const remoteTs = remote?.updatedAt ? Date.parse(remote.updatedAt) || 0 : 0;

      if (remote && remote.data && Array.isArray(remote.data.items)) {
        if (Providers && remote.data.forecastSnapshots) {
          Providers.mergeExternalForecastHistory(remote.data.forecastSnapshots);
        }
        const shouldUseRemote =
          remoteTs > localTs ||
          (opts.preferRemoteOnTie && remoteTs >= localTs) ||
          (localTs === 0 && remote.data.items.length > 0);

        if (shouldUseRemote) {
          wardrobe = {
            version: 1,
            updatedAt: remote.updatedAt || remote.data.updatedAt || new Date().toISOString(),
            settings: remote.data.settings || wardrobe.settings || { mode: 'auto', avoidYesterday: true, defaultCity: 'seoul', tempSensitivity: 0, wearInnerwear: false, strictRainFilter: true },
            favorites: Array.isArray(remote.data.favorites) ? remote.data.favorites : (wardrobe.favorites || []),
            blockedCombos: Array.isArray(remote.data.blockedCombos) ? remote.data.blockedCombos : (wardrobe.blockedCombos || []),
            history: Array.isArray(remote.data.history) ? remote.data.history : [],
            customCities: Array.isArray(remote.data.customCities) && remote.data.customCities.length ? remote.data.customCities : getSavedCities(),
            items: remote.data.items
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(wardrobe));
          renderCitySelect();
          renderAll();
          const t = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
          setCloudBadge('connected', '클라우드 연결됨');
          $('cloudSyncStatus').textContent = `클라우드에서 최신 옷장(${wardrobe.items.length}벌)을 불러왔습니다 · ${t}`;
          if (!opts.silent) showToast(`클라우드에서 ${wardrobe.items.length}벌을 동기화했습니다.`);
          return;
        }
      }

      // Remote empty or local is newer -> migrate local photos & push local
      const migrated = await Cloud.migrateLocalPhotos(wardrobe);
      await Cloud.pushWardrobe(buildExportPayload(false));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wardrobe));
      const t = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      setCloudBadge('connected', '클라우드 연결됨');
      $('cloudSyncStatus').textContent =
        `현재 옷장(${wardrobe.items.length}벌)을 클라우드에 업로드했습니다 · ${t}` +
        (migrated > 0 ? ` (사진 ${migrated}장 클라우드 이전)` : '');
      if (!opts.silent) showToast('클라우드 동기화가 완료되었습니다.');
    } catch (err) {
      console.warn('Cloud sync failed:', err);
      setCloudBadge('error', '동기화 오류');
      $('cloudSyncStatus').textContent = `클라우드 연결 오류: ${err.message}`;
      if (!opts.silent) showToast('클라우드 동기화에 실패했습니다. URL/Key 및 SQL 설정을 확인해 주세요.');
    } finally {
      updateCloudFormUI();
    }
  }

  function updateCloudFormUI() {
    const cfg = Cloud ? Cloud.loadConfig() : null;
    if (cfg) {
      $('sbUrl').value = cfg.url;
      $('sbAnonKey').value = cfg.anonKey;
      $('sbSyncKey').value = cfg.syncKey;
      $('multiDeviceTools').hidden = false;
    } else {
      $('multiDeviceTools').hidden = true;
      setCloudBadge('', '로컬 저장');
    }
    if (Providers) {
      const apiCfg = Providers.loadApiConfig();
      if ($('primaryWeatherSource')) $('primaryWeatherSource').value = apiCfg.primarySource || 'auto';
      if ($('kmaApiKeyInput')) $('kmaApiKeyInput').value = apiCfg.kmaKey || '';
      if ($('kmaKeyStatus')) {
        $('kmaKeyStatus').textContent = apiCfg.kmaKey
          ? '기상청 API 키가 저장되어 있습니다. Yr · 기상청 · Open-Meteo 3개 소스를 실시간 비교합니다.'
          : '기상청 키 미입력 — 현재 Yr (MET Norway) + Open-Meteo 2개 소스로 실시간 비교 중입니다.';
      }
    }
  }

  async function writeToLinkedFile() {
    if (!linkedFileHandle) return;
    const writable = await linkedFileHandle.createWritable();
    await writable.write(JSON.stringify(buildExportPayload(false), null, 2));
    await writable.close();
    $('linkedFileStatus').textContent = `연결된 파일(${linkedFileHandle.name})에 자동 저장됨 · ${new Date().toLocaleTimeString('ko-KR')}`;
  }

  // Weather loading (supports prestarted synchronous GPS promise & native widget coord handoff)
  async function loadLiveWeather(useGps = false, prestartedGpsPromise = null, directCoords = null) {
    const cityKey = $('citySelect').value || 'seoul';
    if (!useGps && !directCoords) {
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.defaultCity = cityKey;
      saveWardrobe(false);
    }

    $('weatherStatusLine').textContent = useGps
      ? '현재 위치(GPS)와 실시간 날씨를 확인하는 중입니다...'
      : '실시간 날씨와 미세먼지를 불러오는 중입니다...';

    const gpsBtn = $('gpsBtn');
    if (useGps && gpsBtn) gpsBtn.disabled = true;

    try {
      let lat, lon, cityName;
      if (directCoords && typeof directCoords.lat === 'number' && typeof directCoords.lon === 'number') {
        lat = Math.round(directCoords.lat * 100) / 100;
        lon = Math.round(directCoords.lon * 100) / 100;
        if (directCoords.name) {
          cityName = directCoords.name;
        } else {
          const kor = Providers && Providers.reverseGeocodeKorean ? await Providers.reverseGeocodeKorean(lat, lon) : null;
          cityName = kor?.name || '현재 위치';
        }
      } else if (useGps) {
        try {
          const approx = await (prestartedGpsPromise || requestOneShotApproxLocation());
          lat = approx.lat;
          lon = approx.lon;
          const kor = Providers && Providers.reverseGeocodeKorean ? await Providers.reverseGeocodeKorean(lat, lon) : null;
          cityName = kor?.name || '내 주변 (~1km)';
          showToast(`현재 위치(${cityName})로 날씨를 불러왔습니다.`);
        } catch (gpsErr) {
          const errTag = gpsErr?.short || `코드 ${gpsErr?.rawCode ?? '?'}`;
          // Graceful privacy-safe IP approximate fallback (especially helpful if iOS Web.app blocks GPS)
          if (Providers && Providers.fetchApproxLocationByIp) {
            try {
              const ipLoc = await Providers.fetchApproxLocationByIp();
              lat = ipLoc.lat;
              lon = ipLoc.lon;
              cityName = `${ipLoc.name} (근사)`;
              showToast(`GPS 실패(${errTag}) → 접속 지역(${ipLoc.name})으로 조회했습니다.`);
            } catch (_) {
              openCityModal();
              showGpsPermissionGuide(gpsErr);
              showToast(`GPS 실패(${errTag}) · 지역 관리 창을 열었습니다.`);
              return;
            }
          } else {
            openCityModal();
            showGpsPermissionGuide(gpsErr);
            return;
          }
        }
      } else {
        const c = findCityById(cityKey);
        lat = c.lat;
        lon = c.lon;
        cityName = c.name;
      }

      if (Providers) {
        currentWeather = await Providers.fetchMultiSourceWeather(lat, lon, cityName);
      } else {
        currentWeather = await Engine.fetchLiveWeather(lat, lon, cityName);
      }
      currentScenario = 'live';
      $('scenarioSelect').value = 'live';
      comboIndex = 0;
      activeTimelineSlotId = null;
      pinnedFavoriteCombo = null;
      const timeStr = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      const srcTag = currentWeather.primarySourceName ? `${currentWeather.primarySourceName} 기준` : 'Open-Meteo 기준';
      $('weatherStatusLine').textContent = `실시간 ${srcTag} (${timeStr} 갱신) · 보유 옷장 ${wardrobe.items.length}벌 연동`;
      renderAll();
    } catch (err) {
      console.warn('Live weather fallback:', err);
      const cCoords = findCityById(cityKey);
      const fallbackCity = cCoords?.name || '서울';
      currentWeather = { ...Engine.SCENARIOS.spring, city: `${fallbackCity} (샘플)`, lat: cCoords.lat, lon: cCoords.lon, isLive: false };
      $('weatherStatusLine').textContent = '네트워크 조회에 실패해 봄 일교차 샘플 날씨로 표시 중입니다.';
      renderAll();
    } finally {
      if (gpsBtn) gpsBtn.disabled = false;
    }
  }

  function applyScenario(scenarioId) {
    currentScenario = scenarioId;
    if (scenarioId === 'live') {
      loadLiveWeather(false);
      return;
    }
    const sc = Engine.SCENARIOS[scenarioId];
    if (sc) {
      currentWeather = { ...sc, isLive: false };
      comboIndex = 0;
      activeTimelineSlotId = null;
      pinnedFavoriteCombo = null;
      $('weatherStatusLine').textContent = `시뮬레이션 모드: ${sc.label} 조건으로 비주얼 코디와 위젯을 시험 중입니다.`;
      renderAll();
    }
  }

  function switchView(viewName) {
    document.querySelectorAll('.view-tab').forEach((tab) => {
      const active = tab.dataset.view === viewName;
      tab.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.view').forEach((panel) => {
      panel.hidden = panel.id !== `view-${viewName}`;
    });
    if (Scene) {
      requestAnimationFrame(() => Scene.refreshAll());
    }
  }

  // Rendering
  function getActiveCombo() {
    if (pinnedFavoriteCombo) return pinnedFavoriteCombo;
    return currentRecommendation?.combos?.[comboIndex] || null;
  }

  function getEffectiveWeatherForOutfit() {
    if (!activeTimelineSlotId) return currentWeather;
    const slot = lastTimelineSlots.find((s) => s.id === activeTimelineSlotId);
    if (!slot) return currentWeather;
    return {
      ...currentWeather,
      temp: slot.temp,
      feelsLike: slot.feelsLike,
      precipProb: slot.precipProb,
      precipMm: slot.precipMm,
      weatherCode: slot.weatherCode
    };
  }

  function renderAll() {
    const outfitWeather = getEffectiveWeatherForOutfit();
    currentRecommendation = Engine.recommendOutfits(wardrobe, outfitWeather, {
      mode: wardrobe.settings?.mode || 'auto',
      avoidYesterday: wardrobe.settings?.avoidYesterday !== false,
      tempSensitivity: wardrobe.settings?.tempSensitivity ?? 0,
      wearInnerwear: !!wardrobe.settings?.wearInnerwear,
      strictRainFilter: wardrobe.settings?.strictRainFilter !== false
    });
    if (comboIndex >= currentRecommendation.combos.length) comboIndex = 0;

    $('tabClosetCount').textContent = wardrobe.items.length;
    renderScope();
    renderHomeView();
    renderCommuteTimeline();
    renderClosetGrid();
    renderClosetReport();
    renderWidgetInto($('inlineWidgetPreview'), 'medium', widgetTheme);
    renderWidgetInto($('iosWidgetPreview'), widgetSize, widgetTheme);
    renderHistory();
    renderFavoritesAndBlocked();
    syncSettingsUI();
  }

  function populateCommuteHourSelects() {
    const ids = ['commuteMorningHour', 'commuteNoonHour', 'commuteEveningHour'];
    const opts = Array.from({ length: 24 }, (_, h) => {
      const label = `${String(h).padStart(2, '0')}:00`;
      return `<option value="${h}">${label}</option>`;
    }).join('');
    ids.forEach((id) => {
      const el = $(id);
      if (el && el.options.length === 0) el.innerHTML = opts;
    });
    syncCommuteHourInputs();
  }

  function syncCommuteHourInputs() {
    const ch = wardrobe.settings?.commuteHours || { morning: 8, noon: 14, evening: 19 };
    if ($('commuteMorningHour')) $('commuteMorningHour').value = String(ch.morning ?? 8);
    if ($('commuteNoonHour')) $('commuteNoonHour').value = String(ch.noon ?? 14);
    if ($('commuteEveningHour')) $('commuteEveningHour').value = String(ch.evening ?? 19);
  }

  function renderCommuteTimeline() {
    const grid = $('commuteTimelineGrid');
    const summaryEl = $('commuteTimelineSummary');
    const resetBtn = $('resetTimelineSlotBtn');
    if (!grid || !Providers || !Providers.buildCommuteTimeline) return;

    const baseCombo = currentRecommendation?.combos?.[0] || getActiveCombo();
    const tl = Providers.buildCommuteTimeline(currentWeather, baseCombo, wardrobe.settings || {});
    lastTimelineSlots = tl.slots;

    if (resetBtn) resetBtn.hidden = !activeTimelineSlotId;
    if (summaryEl) summaryEl.textContent = tl.summary;

    renderCommuteCurve(tl.slots);

    grid.innerHTML = tl.slots
      .map((s) => {
        const wInfo = Engine.getWeatherInfo(s.weatherCode);
        const selected = activeTimelineSlotId === s.id;
        return `
          <button type="button" class="commute-slot ${selected ? 'is-selected' : ''}" data-slot="${s.id}" title="클릭하면 ${s.label}(${s.timeLabel}) 기준 코디 미리보기">
            <div class="commute-slot-head">
              <span class="commute-slot-label">${s.label} ${s.timeLabel}</span>
              ${selected ? '<span class="commute-now-tag">미리보기</span>' : s.isCurrent ? '<span class="commute-now-tag">현재</span>' : ''}
            </div>
            <div class="commute-temp-row">
              <span class="commute-temp">${Math.round(s.temp)}°</span>
              <span class="commute-feels">체감 ${Math.round(s.feelsLike)}° · ${wInfo.label}</span>
            </div>
            <span class="commute-action-chip tone-${s.layerTone}">${escapeHtml(s.layerAction)}</span>
            ${s.isRainy ? `<span class="commute-rain-note">강수 ${Math.round(s.precipProb)}%</span>` : ''}
          </button>
        `;
      })
      .join('');
  }

  function renderCommuteCurve(slots) {
    const wrap = $('commuteCurveWrap');
    if (!wrap) return;
    if (!Array.isArray(slots) || slots.length < 2) {
      wrap.innerHTML = '';
      return;
    }
    const temps = slots.map((s) => Math.round(s.temp));
    const minT = Math.min(...temps);
    const maxT = Math.max(...temps);
    const span = Math.max(4, maxT - minT);
    const W = 360;
    const H = 74;
    const padX = 56;
    const stepX = (W - padX * 2) / Math.max(1, slots.length - 1);

    const pts = slots.map((s, idx) => {
      const t = Math.round(s.temp);
      const x = padX + idx * stepX;
      const norm = (t - minT) / span;
      const y = 52 - norm * 24;
      return { x, y, t, label: `${s.label} ${s.timeLabel}`, selected: activeTimelineSlotId === s.id };
    });

    let pathD = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      pathD += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    const areaD = `${pathD} L ${pts[pts.length - 1].x} ${H - 4} L ${pts[0].x} ${H - 4} Z`;

    wrap.innerHTML = `
      <svg class="commute-curve-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="commuteAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--atmo-accent)" stop-opacity="0.24" />
            <stop offset="100%" stop-color="var(--atmo-accent)" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        <path d="${areaD}" fill="url(#commuteAreaGrad)" />
        <path d="${pathD}" fill="none" stroke="var(--atmo-accent)" stroke-width="2.2" stroke-linecap="round" />
        ${pts
          .map(
            (p) => `
          <text x="${p.x}" y="13" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)" font-weight="500">${escapeHtml(p.label)}</text>
          <circle cx="${p.x}" cy="${p.y}" r="${p.selected ? 4.5 : 3.5}" fill="var(--atmo-accent)" stroke="var(--ink-inverse)" stroke-width="1.6" />
          <text x="${p.x}" y="${p.y + 15}" text-anchor="middle" font-size="11" fill="var(--ink)" font-weight="600">${p.t}°</text>
        `
          )
          .join('')}
      </svg>
    `;
  }

  function getHeroWeatherGlyph(sceneType) {
    if (['rain', 'heavy-rain', 'drizzle', 'sleet'].includes(sceneType)) {
      return {
        tone: 'tone-rain',
        svg: '<svg viewBox="0 0 48 48"><path d="M15 29h19a8 8 0 0 0 1-15.9A11 11 0 0 0 13.7 16 7 7 0 0 0 15 29Z"/><path d="M18 35l-2 5M25 35l-2 5M32 35l-2 5"/></svg>'
      };
    }
    if (['thunder', 'typhoon'].includes(sceneType)) {
      return {
        tone: 'tone-storm',
        svg: '<svg viewBox="0 0 48 48"><path d="M15 27h19a8 8 0 0 0 1-15.9A11 11 0 0 0 13.7 14 7 7 0 0 0 15 27Z"/><path d="M25 27l-5 8h6l-3 7"/></svg>'
      };
    }
    if (['snow', 'blizzard'].includes(sceneType)) {
      return {
        tone: 'tone-snow',
        svg: '<svg viewBox="0 0 48 48"><path d="M15 28h19a8 8 0 0 0 1-15.9A11 11 0 0 0 13.7 15 7 7 0 0 0 15 28Z"/><circle cx="17" cy="35" r="1.6" fill="currentColor" stroke="none"/><circle cx="24" cy="38" r="1.6" fill="currentColor" stroke="none"/><circle cx="31" cy="35" r="1.6" fill="currentColor" stroke="none"/></svg>'
      };
    }
    if (sceneType === 'clear-night') {
      return {
        tone: 'tone-night',
        svg: '<svg viewBox="0 0 48 48"><path d="M34.5 29.5A13.5 13.5 0 0 1 18.5 13.5a13.5 13.5 0 1 0 16 16Z"/><path d="M33 11v4M31 13h4"/></svg>'
      };
    }
    if (sceneType === 'cloudy' || sceneType === 'fog') {
      return {
        tone: 'tone-cloud',
        svg: '<svg viewBox="0 0 48 48"><path d="M14 33h21a8.5 8.5 0 0 0 1.2-16.9A11.5 11.5 0 0 0 13.6 19 7.5 7.5 0 0 0 14 33Z"/></svg>'
      };
    }
    if (sceneType === 'partly-cloudy' || sceneType === 'dawn' || sceneType === 'dusk') {
      return {
        tone: 'tone-sun',
        svg: '<svg viewBox="0 0 48 48"><circle cx="19" cy="18" r="6"/><path d="M19 7v3M8 18h3M11.2 10.2l2.1 2.1M26.8 10.2l-2.1 2.1"/><path d="M18 35h17a7 7 0 0 0 .8-13.9A9.5 9.5 0 0 0 17.5 23a6 6 0 0 0 .5 12Z"/></svg>'
      };
    }
    if (sceneType === 'dust') {
      return {
        tone: 'tone-dust',
        svg: '<svg viewBox="0 0 48 48"><path d="M9 19h22a4 4 0 1 0-4-4M9 26h28a4 4 0 1 1-4 4M9 33h18"/></svg>'
      };
    }
    return {
      tone: 'tone-sun',
      svg: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="9.5"/><path d="M24 6v4.5M24 37.5V42M6 24h4.5M37.5 24H42M11.3 11.3l3.2 3.2M33.5 33.5l3.2 3.2M11.3 36.7l3.2-3.2M33.5 14.5l3.2-3.2"/></svg>'
    };
  }

  function updateThemeToggleButtonUI() {
    const btn = $('themeModeToggleBtn');
    if (!btn) return;
    const isDarkLocked = surfaceThemeMode === 'dark';
    btn.setAttribute('aria-pressed', String(isDarkLocked));
    btn.title = isDarkLocked ? '다크 글래스 고정 중 (누르면 자동 대기로 전환)' : '실시간 자동 대기 모드 (누르면 다크 글래스로 전환)';
    btn.innerHTML = isDarkLocked
      ? '<svg class="mono-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
      : '<svg class="mono-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  }

  function renderScope() {
    const info = Engine.getWeatherInfo(currentWeather.weatherCode);
    const airEval = Providers ? Providers.evaluateAirAndLifestyle(currentWeather) : null;
    const activeCityObj = findCityById($('citySelect')?.value || 'seoul');
    const lat = typeof currentWeather.lat === 'number' ? currentWeather.lat : (activeCityObj?.lat || 37.5665);
    const lon = typeof currentWeather.lon === 'number' ? currentWeather.lon : (activeCityObj?.lon || 126.9780);
    const astro = Astro ? Astro.getAstronomySnapshot(lat, lon, new Date()) : null;
    const anomalies = Array.isArray(currentWeather.rainAnomalies) ? currentWeather.rainAnomalies : [];
    const rec = currentRecommendation;

    $('scopeCity').textContent = currentWeather.city || '서울';
    $('scopeTemp').textContent = `${Math.round(currentWeather.temp)}°`;
    $('scopeRange').textContent = `체감 ${Math.round(currentWeather.feelsLike)}° · 최저 ${Math.round(currentWeather.minTemp)}° / 최고 ${Math.round(currentWeather.maxTemp)}°`;
    if ($('heroWeatherBadge')) {
      const srcSuffix = currentWeather.primarySourceName ? ` · ${currentWeather.primarySourceName}` : '';
      $('heroWeatherBadge').textContent = `${info.label}${srcSuffix}`;
    }
    if ($('heroAnomalyPill')) {
      if (anomalies.length > 0) {
        const first = anomalies[0];
        $('heroAnomalyPill').hidden = false;
        $('heroAnomalyPill').textContent = `이상 · ${first.dayLabel} 비 예보 급변 (${first.prevProb}%→${first.nowProb}%)`;
      } else {
        $('heroAnomalyPill').hidden = true;
      }
    }
    if ($('heroCyclonePill')) {
      const cyc = Providers && Providers.evaluateTropicalCyclone ? Providers.evaluateTropicalCyclone({ ...currentWeather, lat, lon }) : null;
      if (cyc && (cyc.status === 'danger' || cyc.status === 'watch')) {
        $('heroCyclonePill').hidden = false;
        $('heroCyclonePill').textContent = cyc.badge;
      } else {
        $('heroCyclonePill').hidden = true;
      }
    }
    const uvEval = Providers && Providers.evaluateUvIndex ? Providers.evaluateUvIndex(currentWeather) : null;
    if (airEval) {
      $('scopeAir').textContent = `US AQI ${airEval.usAqi.value} (${airEval.usAqi.short}) · 환경부 ${airEval.korea.label}`;
      const condStr = `${info.label} · 습도 ${Math.round(currentWeather.humidity || 50)}% · ${airEval.windDirText} ${Math.round(currentWeather.windSpeed || 5)}km/h`;
      $('weatherConditionText').textContent = condStr;
      const uvHeroPart = uvEval ? ` · UV ${uvEval.current}` : '';
      if ($('heroWindMeta')) $('heroWindMeta').textContent = `습도 ${Math.round(currentWeather.humidity || 50)}% · ${airEval.windDirText} ${Math.round(currentWeather.windSpeed || 5)}km/h · 강수 ${Math.round(currentWeather.precipProb || 0)}%${uvHeroPart}`;
    } else {
      $('scopeAir').textContent = `미세먼지 ${rec.mask.gradeText} (PM10 ${Math.round(currentWeather.pm10)} · PM2.5 ${Math.round(currentWeather.pm25)})`;
      $('weatherConditionText').textContent = `${info.label} · 습도 ${Math.round(currentWeather.humidity || 50)}% · 풍속 ${Math.round(currentWeather.windSpeed || 5)}km/h`;
      if ($('heroWindMeta')) $('heroWindMeta').textContent = `습도 ${Math.round(currentWeather.humidity || 50)}% · 풍속 ${Math.round(currentWeather.windSpeed || 5)}km/h`;
    }
    if (astro && $('heroAstroLine')) {
      $('heroAstroLine').textContent =
        `일출 ${astro.sun.sunriseText} · 일몰 ${astro.sun.sunsetText} · ${astro.moon.name} ${astro.moon.illumination}%`;
    }

    // Apply live Atmospheric Glassmorphism theme (Gradient Weather pastel day / Dimension Dusk dark)
    const enrichedWeather = { ...currentWeather, lat, lon };
    if (Scene && Scene.getAtmosphereSpec) {
      const spec = Scene.getAtmosphereSpec(enrichedWeather, surfaceThemeMode);
      const prevTheme = document.body.dataset.theme;
      if (prevTheme && prevTheme !== spec.theme) {
        document.body.classList.add('is-theme-switching');
      }
      document.documentElement.dataset.theme = spec.theme;
      document.body.dataset.theme = spec.theme;
      document.body.dataset.atmosphere = spec.sceneType;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--atmo-page-bg', spec.pageBg);
      rootStyle.setProperty('--atmo-hero-glow', spec.heroGlow);
      rootStyle.setProperty('--atmo-nav-bg', spec.navBg);
      rootStyle.setProperty('--atmo-nav-border', spec.navBorder);
      rootStyle.setProperty('--atmo-accent', spec.accent);
      if (prevTheme && prevTheme !== spec.theme) {
        void document.body.offsetHeight;
        document.body.classList.remove('is-theme-switching');
      }
      const meta = $('themeColorMeta');
      if (meta) meta.setAttribute('content', spec.themeColor);

      const iconEl = $('heroWeatherIcon');
      if (iconEl) {
        const glyph = getHeroWeatherGlyph(spec.sceneType);
        iconEl.className = `hero-weather-icon ${glyph.tone}`;
        iconEl.innerHTML = glyph.svg;
      }

      if ($('heroWeatherCanvas')) {
        Scene.mount($('heroWeatherCanvas'), enrichedWeather, spec.theme === 'dark' ? 'atmospheric-dark' : 'atmospheric-light');
      }
    }
    updateThemeToggleButtonUI();
  }

  function renderRainAnomalyAndForecast() {
    const banner = $('rainAnomalyBanner');
    const strip = $('forecastStrip');
    const noteEl = $('forecastTrackNote');
    const anomalies = Array.isArray(currentWeather.rainAnomalies) ? currentWeather.rainAnomalies : [];
    const daily = Array.isArray(currentWeather.dailyForecast) ? currentWeather.dailyForecast : [];

    if (banner) {
      if (anomalies.length > 0) {
        banner.hidden = false;
        banner.innerHTML = `
          <div class="anomaly-head">
            <span class="anomaly-tag">이상</span>
            <span class="anomaly-title">기존 예보에 없던 비·눈 예보가 갑자기 생겼습니다</span>
          </div>
          ${anomalies.map((a) => `<div class="anomaly-item">• ${escapeHtml(a.message)}</div>`).join('')}
        `;
      } else {
        banner.hidden = true;
        banner.innerHTML = '';
      }
    }

    if (noteEl) {
      noteEl.textContent =
        anomalies.length > 0
          ? `급변 이상 ${anomalies.length}건 감지`
          : daily.length > 0
            ? '이전 기록 대비 갑작스런 비 이상 없음'
            : '실시간 날씨 조회 시 5일 예보 자동 추적';
    }

    if (strip) {
      if (daily.length === 0) {
        strip.innerHTML = `<div style="font-size:0.78rem; color:var(--ink-muted); padding:0.4rem 0;">상단 [실시간 날씨] 또는 [갑작스런 비 예보 (이상)] 시뮬레이션에서 5일 예보 변동을 확인할 수 있습니다.</div>`;
      } else {
        const slice = daily.slice(0, 5);
        const globalMin = Math.min(...slice.map((d) => Number(d.minTemp ?? 0)));
        const globalMax = Math.max(...slice.map((d) => Number(d.maxTemp ?? 20)));
        const span = Math.max(4, globalMax - globalMin);
        strip.innerHTML = slice
          .map((d) => {
            const wInfo = Engine.getWeatherInfo(d.weatherCode);
            const hasAnom = !!d.anomaly;
            const dMin = Math.round(d.minTemp);
            const dMax = Math.round(d.maxTemp);
            const leftPct = Math.max(0, Math.min(92, ((dMin - globalMin) / span) * 100));
            const widthPct = Math.max(12, Math.min(100 - leftPct, ((dMax - dMin) / span) * 100));
            const prob = Math.round(d.precipProb || 0);
            return `
              <div class="fcst-day ${hasAnom ? 'has-anomaly' : ''}" title="${hasAnom ? `이전 ${d.anomaly.prevProb}% → 현재 ${d.anomaly.nowProb}%` : wInfo.label}">
                <span class="fcst-label">${escapeHtml(d.dayLabel)}</span>
                <span class="fcst-cond">${wInfo.label}</span>
                <span class="fcst-prob">${prob > 0 ? `${prob}%` : '—'}</span>
                <div class="fcst-range-wrap">
                  <span class="fcst-min">${dMin}°</span>
                  <div class="fcst-bar-track"><div class="fcst-bar-fill" style="left:${leftPct.toFixed(1)}%; width:${widthPct.toFixed(1)}%;"></div></div>
                  <span class="fcst-max">${dMax}°</span>
                  ${hasAnom ? '<span class="fcst-anomaly-pill">이상</span>' : ''}
                </div>
              </div>
            `;
          })
          .join('');
      }
    }
  }

  function renderAstronomyCard() {
    const card = $('astroCard');
    const phaseEl = $('astroSkyPhaseText');
    if (!card || !Astro) return;
    const activeCityObj = findCityById($('citySelect')?.value || 'seoul');
    const lat = typeof currentWeather.lat === 'number' ? currentWeather.lat : (activeCityObj?.lat || 37.5665);
    const lon = typeof currentWeather.lon === 'number' ? currentWeather.lon : (activeCityObj?.lon || 126.9780);
    const a = Astro.getAstronomySnapshot(lat, lon, new Date());

    const skyKor = { dawn: '여명 (일출 무렵)', day: '낮 (태양 하늘 위)', dusk: '노을 (일몰 무렵)', night: '밤하늘' }[a.skyPhase] || '낮';
    if (phaseEl) phaseEl.textContent = `${skyKor} · 실시간`;

    const sunPct = Math.round(a.sun.daylightProgress * 100);
    card.innerHTML = `
      <div class="astro-col">
        <div class="astro-title">태양 위치 · ${a.sun.isUp ? `고도 ${a.sun.altitudeDeg}°` : '지평선 아래'}</div>
        <div class="astro-val">일출 ${a.sun.sunriseText} · 일몰 ${a.sun.sunsetText}</div>
        <div class="astro-val">방위 ${Math.round(a.sun.azimuthDeg)}° · 낮 진행 ${sunPct}%</div>
        <div class="sun-progress-bar"><div class="sun-progress-fill" style="width:${sunPct}%;"></div></div>
      </div>
      <div class="astro-col">
        <div class="astro-moon-row">
          <canvas id="moonPhaseMiniCanvas" class="moon-mini-canvas" width="76" height="76"></canvas>
          <div>
            <div class="astro-title">${a.moon.name} (${a.moon.illumination}%)</div>
            <div class="astro-val">월령 ${a.moon.ageDays}일 · ${a.moon.isUp ? `고도 ${a.moon.altitudeDeg}°` : '지평선 아래'}</div>
            <div class="astro-val">방위 ${Math.round(a.moon.azimuthDeg)}° (${a.moon.isWaxing ? '차오르는 중' : '기우는 중'})</div>
          </div>
        </div>
      </div>
    `;

    const mc = $('moonPhaseMiniCanvas');
    if (mc && Scene && Scene.drawMoonWithPhase) {
      const mctx = mc.getContext('2d');
      mctx.clearRect(0, 0, 76, 76);
      Scene.drawMoonWithPhase(mctx, 38, 38, 24, a.moon, false, 1);
    }
  }

  function renderWeatherComparison() {
    const box = $('weatherCompareBox');
    const deltaEl = $('compareDeltaText');
    if (!box) return;

    if (!currentWeather.isLive || !currentWeather.sources) {
      deltaEl.textContent = '시뮬레이션 모드 (실시간 날씨 선택 시 비교)';
      box.innerHTML = `
        <div class="api-card is-primary">
          <div class="api-card-head"><span class="api-card-name">시뮬레이션</span><span class="api-card-tag">기준</span></div>
          <div class="api-card-temp">${Math.round(currentWeather.temp)}°</div>
          <div class="api-card-meta">최저 ${Math.round(currentWeather.minTemp)}° / 최고 ${Math.round(currentWeather.maxTemp)}°</div>
        </div>
        <div class="api-card">
          <div class="api-card-head"><span class="api-card-name">Yr (MET Norway)</span></div>
          <div class="api-card-meta">상단 [실시간 날씨]에서 Yr 실측·예보와 자동 비교됩니다.</div>
        </div>
        <div class="api-card">
          <div class="api-card-head"><span class="api-card-name">기상청 (KMA)</span></div>
          <div class="api-card-meta">공공데이터 API 키 입력 시 실황·단기예보 비교 활성화</div>
        </div>
      `;
      return;
    }

    const { yr, kma, openMeteo } = currentWeather.sources;
    const comp = currentWeather.comparison || {};
    deltaEl.textContent =
      comp.activeCount >= 2
        ? `평균 ${comp.avgTemp}°C · 소스 간 차이 ${comp.tempSpread}°C`
        : `${currentWeather.primarySourceName || '단일 소스'} 조회 중`;

    const ordered = [
      { key: 'yr', data: yr, shortName: 'Yr (노르웨이)' },
      { key: 'kma', data: kma, shortName: '기상청 (KMA)' },
      { key: 'openMeteo', data: openMeteo, shortName: 'Open-Meteo' }
    ];

    box.innerHTML = ordered
      .map(({ key, data, shortName }) => {
        const isPrimary = currentWeather.primarySourceId === key;
        if (!data || data.status === 'no-key') {
          return `
            <div class="api-card">
              <div class="api-card-head"><span class="api-card-name">${shortName}</span></div>
              <div class="api-card-meta">${isShareMode ? '일시적으로 조회할 수 없습니다.' : '서버 프록시 또는 개인 API 키 설정 시 비교됩니다.'}</div>
              ${isShareMode ? '' : '<button type="button" class="api-card-btn jump-kma-btn">고급 설정</button>'}
            </div>
          `;
        }
        if (data.status !== 'ok') {
          return `
            <div class="api-card">
              <div class="api-card-head"><span class="api-card-name">${shortName}</span></div>
              <div class="api-card-meta">${escapeHtml(data.error || '조회 실패')}</div>
            </div>
          `;
        }
        const wInfo = Engine.getWeatherInfo(data.weatherCode);
        return `
          <div class="api-card ${isPrimary ? 'is-primary' : ''}">
            <div class="api-card-head">
              <span class="api-card-name">${shortName}</span>
              ${isPrimary ? '<span class="api-card-tag">기준</span>' : ''}
            </div>
            <div class="api-card-temp">${data.temp}°</div>
            <div class="api-card-meta">${wInfo.label} · ${Math.round(data.minTemp)}°/${Math.round(data.maxTemp)}°</div>
            <div class="api-card-meta">체감 ${Math.round(data.feelsLike)}° · 강수 ${Math.round(data.precipProb || 0)}%</div>
            ${isPrimary ? '' : `<button type="button" class="api-card-btn set-src-btn" data-src="${key}">이 소스 기준</button>`}
          </div>
        `;
      })
      .join('');
  }

  function renderHomeView() {
    const rec = currentRecommendation;
    const combo = getActiveCombo();
    const airEval = Providers ? Providers.evaluateAirAndLifestyle(currentWeather) : null;

    const umb = rec.umbrella;
    const umbBox = $('umbrellaBox');
    umbBox.className = `evidence-box ${umb.level === 'high' ? 'state-bad' : umb.level === 'medium' ? 'state-warn' : 'state-ok'}`;
    umbBox.innerHTML = `
      <div class="evidence-label">우산</div>
      <div class="evidence-decision">${umb.title}</div>
      <div class="evidence-metric">강수확률 ${Math.round(currentWeather.precipProb || 0)}% · ${Number(currentWeather.precipMm || 0).toFixed(1)}mm</div>
    `;

    const mskBox = $('maskBox');
    if (airEval) {
      const boxState = airEval.korea.level === 'bad' || airEval.usAqi.level === 'bad'
        ? 'state-bad'
        : airEval.korea.level === 'warn' || airEval.usAqi.level === 'warn'
          ? 'state-warn'
          : 'state-ok';
      mskBox.className = `evidence-box ${boxState}`;
      mskBox.innerHTML = `
        <div class="evidence-label">공기질 (US AQI · 환경부 4단계)</div>
        <div class="evidence-decision">AQI ${airEval.usAqi.value} · ${airEval.korea.label}</div>
        <div class="evidence-metric">PM10 ${airEval.pm10} · PM2.5 ${airEval.pm25} · 황사 ${airEval.dust}</div>
      `;

      const listEl = $('lifestyleList');
      if (listEl) {
        listEl.innerHTML = airEval.checks
          .map(
            (c) => `
            <div class="lifestyle-row state-${c.level}">
              <div class="lifestyle-top">
                <div class="lifestyle-title-wrap">
                  <span class="lifestyle-title">${escapeHtml(c.title)}</span>
                  <span class="lifestyle-badge">${escapeHtml(c.badge)}</span>
                </div>
                <span class="lifestyle-metric">${escapeHtml(c.metric)}</span>
              </div>
              <div class="lifestyle-advice">${escapeHtml(c.advice)}</div>
            </div>
          `
          )
          .join('');
      }
    } else {
      const msk = rec.mask;
      mskBox.className = `evidence-box ${msk.level === 'very-bad' ? 'state-bad' : msk.level === 'bad' ? 'state-warn' : 'state-ok'}`;
      mskBox.innerHTML = `
        <div class="evidence-label">마스크 (환경부 기준)</div>
        <div class="evidence-decision">${msk.title} (${msk.gradeText})</div>
        <div class="evidence-metric">PM10 ${Math.round(currentWeather.pm10)} · PM2.5 ${Math.round(currentWeather.pm25)} µg/m³</div>
      `;
    }

    renderWeatherComparison();
    renderRainAnomalyAndForecast();
    renderAstronomyCard();
    renderCycloneAndUvCards();
    renderEssentialsStrip();
    renderWearFeedbackBar();

    $('generalTipText').textContent = `기온 기준 일반 가이드: ${rec.generalTip}`;

    const favBtn = $('favComboBtn');
    const blockBtn = $('blockComboBtn');
    const listEl = $('outfitList');
    if (!combo) {
      $('outfitReason').textContent = '현재 조건에 맞는 착용 가능한 옷이 부족합니다. 민감도를 조정하거나 [내 옷장]·금지 조합을 확인해 주세요.';
      listEl.innerHTML = '';
      if (favBtn) favBtn.disabled = true;
      if (blockBtn) blockBtn.disabled = true;
      return;
    }

    if (favBtn) {
      favBtn.disabled = false;
      const sig = combo.signature || Engine.buildComboSignature(combo);
      const isFav = (wardrobe.favorites || []).some((f) => f.signature === sig);
      favBtn.classList.toggle('is-fav', isFav);
      favBtn.textContent = isFav ? '최애 저장됨' : '최애 코디';
    }
    if (blockBtn) blockBtn.disabled = false;

    const activeSlot = activeTimelineSlotId ? lastTimelineSlots.find((s) => s.id === activeTimelineSlotId) : null;
    const slotPrefix = activeSlot ? `[${activeSlot.label} ${activeSlot.timeLabel} 기준 미리보기] ` : '';
    $('outfitReason').textContent = pinnedFavoriteCombo
      ? `내 최애 코디 적용 중 · ${combo.reason || '저장된 즐겨찾기 조합'}`
      : `${slotPrefix}${combo.reason} (추천 조합 ${comboIndex + 1} / ${rec.combos.length})`;

    const slotOrder = [
      { key: 'outer', label: '아우터' },
      { key: 'top', label: '상의' },
      { key: 'bottom', label: '하의' },
      { key: 'shoes', label: '신발' },
      { key: 'acc', label: '소품' }
    ];

    const activePieces = slotOrder.filter((s) => combo[s.key]);
    listEl.innerHTML = activePieces
      .map((s, idx) => {
        const item = combo[s.key];
        const catMeta = Engine.CATEGORY_META[item.category] || { label: s.label };
        const colorMeta = Engine.COLOR_META[item.color] || { label: item.color, hex: '#57606a' };
        const patKey = Engine.detectPattern ? Engine.detectPattern(item) : 'solid';
        const patSuffix = patKey !== 'solid' && Engine.PATTERN_META?.[patKey] ? ` · ${Engine.PATTERN_META[patKey].label}` : '';
        const hasPhoto = !!Visuals.getItemVisualSrc(item);
        const visualMarkup = Visuals.renderItemVisualHtml(item);
        const isLead = idx === 0 && activePieces.length >= 2;
        const rainText = item.rainOk === false ? '비 오는 날 주의' : '강수 대응 가능';

        return `
          <article class="lookbook-card ${isLead ? 'is-lead' : 'is-sub'}">
            <div class="lookbook-stage ${hasPhoto ? 'has-photo' : ''}">
              ${visualMarkup}
            </div>
            <div class="lookbook-caption">
              <div class="lookbook-kicker">
                <span class="lookbook-cat-tag">${catMeta.label}</span>
                <span class="lookbook-color-dot" style="background:${colorMeta.hex};" title="${colorMeta.label}"></span>
                <span class="lookbook-color-name">${colorMeta.label}${patSuffix}</span>
              </div>
              <div class="lookbook-name">${escapeHtml(item.name)}</div>
              <div class="lookbook-meta">${item.minTemp}~${item.maxTemp}°C${item.style ? ` · ${escapeHtml(item.style)}` : ''}${isLead ? ` · ${rainText}` : ''}</div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderCycloneAndUvCards() {
    const activeCityObj = findCityById($('citySelect')?.value || 'seoul');
    const lat = typeof currentWeather.lat === 'number' ? currentWeather.lat : (activeCityObj?.lat || 37.5665);
    const lon = typeof currentWeather.lon === 'number' ? currentWeather.lon : (activeCityObj?.lon || 126.9780);

    // 1. Tropical Cyclone 5-Day Watch Card
    const cycCard = $('cycloneAlertCard');
    if (cycCard && Providers && Providers.evaluateTropicalCyclone) {
      const cyc = Providers.evaluateTropicalCyclone({ ...currentWeather, lat, lon });
      cycCard.className = `cyclone-card state-${cyc.level}`;
      if ($('cycloneBadge')) $('cycloneBadge').textContent = cyc.badge;
      if ($('cycloneHeadline')) $('cycloneHeadline').textContent = cyc.title;
      if ($('cycloneMetric')) $('cycloneMetric').textContent = cyc.metric;
      if ($('cycloneAdvice')) {
        const linkHtml =
          cyc.status !== 'calm' && cyc.region?.agencyUrl
            ? `<a class="cyclone-agency-link" href="${escapeHtml(cyc.region.agencyUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cyc.region.agencyName)} 특보 보기 ↗</a>`
            : '';
        $('cycloneAdvice').innerHTML = `${escapeHtml(cyc.advice)}${linkHtml}`;
      }
    }

    // 2. Dedicated UV Index Card
    const uvCard = $('uvIndexCard');
    if (uvCard && Providers && Providers.evaluateUvIndex) {
      const uv = Providers.evaluateUvIndex(currentWeather);
      uvCard.className = `uv-card state-${uv.level}`;
      const badge = $('uvGradeBadge');
      if (badge) {
        badge.textContent = `${uv.ref} · ${uv.label}`;
        const quietUvColor =
          uv.level === 'bad'
            ? '#A63636'
            : uv.level === 'warn'
              ? '#A65337'
              : '#2E5E4E';
        badge.style.background = quietUvColor;
      }
      if ($('uvMetricText')) {
        $('uvMetricText').textContent = `현재 UV ${uv.current} · 오늘 최고 UV ${uv.max} (${String(uv.peakHour).padStart(2, '0')}시경)`;
      }
      if ($('uvMeterDot')) {
        $('uvMeterDot').style.left = `${uv.pct}%`;
      }
      if ($('uvAdviceText')) {
        $('uvAdviceText').textContent = uv.advice;
      }
    }
  }

  function getEssentialSvg(id) {
    const icons = {
      umbrella: '<path d="M12 3v1M4 13a8 8 0 0 1 16 0H4zM12 13v6a2 2 0 0 1-4 0"/>',
      mask: '<rect x="5" y="9" width="14" height="8" rx="3"/><path d="M5 11.5c-2 0-2.5 3.5 0 3.5M19 11.5c2 0 2.5 3.5 0 3.5M9 13h6"/>',
      uv: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
      wind: '<path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h8"/>',
      cold: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/>',
      heat: '<path d="M12 3v10a3 3 0 1 0 4 2.8V5a2 2 0 0 0-4-2z"/>',
      dry: '<path d="M12 3.5C8.5 8 6.5 11 6.5 14a5.5 5.5 0 0 0 11 0c0-3-2-6-5.5-10.5z"/>',
      light: '<path d="M5 13l4 4L19 7"/>'
    };
    const path = icons[id] || icons.light;
    return `<svg class="mono-icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  }

  function renderEssentialsStrip() {
    const el = $('essentialsStrip');
    if (!el || !Engine.judgeEssentials) return;
    const list = Engine.judgeEssentials(currentWeather);
    const metaEl = $('essentialsMetaText');
    if (metaEl) {
      const uv = Number(currentWeather.uvIndexMax ?? currentWeather.uvIndex ?? 2);
      metaEl.textContent = `UV ${uv.toFixed(1)} · 풍속 ${Math.round(currentWeather.windSpeed ?? 5)}km/h · 습도 ${Math.round(currentWeather.humidity ?? 50)}%`;
    }
    el.innerHTML = list
      .map(
        (item) => `
        <div class="essential-chip state-${item.level}">
          <span class="essential-icon" aria-hidden="true">${getEssentialSvg(item.id)}</span>
          <div class="essential-body">
            <div class="essential-label">${escapeHtml(item.label)}</div>
            <div class="essential-detail">${escapeHtml(item.detail)}</div>
          </div>
        </div>
      `
      )
      .join('');
  }

  function renderWearFeedbackBar() {
    const box = $('wearFeedbackBox');
    const statusEl = $('wearFeedbackStatus');
    if (!box || !statusEl) return;
    const todayKey = Engine.formatDateKey(new Date());
    const todayEntry = (wardrobe.history || []).find((h) => h.date === todayKey);
    const fb = todayEntry?.feedback || '';
    box.querySelectorAll('.feedback-chip').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.fb === fb);
    });
    if (todayEntry?.feedbackSummary) {
      statusEl.textContent = `학습 완료 · ${todayEntry.feedbackSummary}`;
    } else {
      statusEl.textContent = '버튼을 누르면 오늘 옷의 적정 기온과 민감도가 자동 보정됩니다.';
    }
  }

  function renderClosetGrid() {
    const query = ($('closetSearch').value || '').trim().toLowerCase();
    const catFilter = $('categoryFilter').value;
    const seasonBoxFilter = $('seasonBoxFilter')?.value || 'active';
    const onlyAvail = $('onlyAvailableChk').checked;

    const total = wardrobe.items.length;
    const archivedCount = wardrobe.items.filter((i) => i.archived === true).length;
    const sampleCount = Engine.isSampleItem ? wardrobe.items.filter((i) => Engine.isSampleItem(i)).length : 0;
    const activeItems = wardrobe.items.filter((i) => i.archived !== true);
    const laundryCount = activeItems.filter((i) => i.available === false).length;

    const unarchiveBtn = $('unarchiveAllBtn');
    if (unarchiveBtn) {
      unarchiveBtn.hidden = archivedCount === 0;
      unarchiveBtn.textContent = `보관함 모두 꺼내기 (${archivedCount})`;
    }
    const clearSamplesBtn = $('clearSamplesBtn');
    if (clearSamplesBtn) {
      clearSamplesBtn.hidden = sampleCount === 0;
      clearSamplesBtn.textContent = `샘플 옷 ${sampleCount}벌 정리`;
    }

    const filtered = wardrobe.items.filter((item) => {
      if (seasonBoxFilter === 'active' && item.archived === true) return false;
      if (seasonBoxFilter === 'archived' && item.archived !== true) return false;
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (onlyAvail && item.available === false) return false;
      if (query) {
        const colorLabel = Engine.COLOR_META[item.color]?.label || item.color || '';
        const hay = `${item.name} ${item.style} ${colorLabel} ${item.category}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    $('closetReconcile').textContent =
      `표시 ${filtered.length}벌 / 전체 ${total}벌 (활성 ${activeItems.length}벌 · 보관함 ${archivedCount}벌 · 세탁 중 ${laundryCount}벌)`;

    const grid = $('closetGrid');
    if (filtered.length === 0) {
      grid.innerHTML = `<div class="panel-warm" style="grid-column:1/-1; text-align:center; color:var(--ink-muted);">조건에 맞는 옷이 없습니다. 필터를 바꾸거나 [새 옷 추가]로 등록해 주세요.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((item) => {
        const cat = Engine.CATEGORY_META[item.category] || { label: item.category };
        const col = Engine.COLOR_META[item.color] || { label: item.color, hex: '#475569' };
        const patKey = Engine.detectPattern ? Engine.detectPattern(item) : 'solid';
        const patLabel = patKey !== 'solid' && Engine.PATTERN_META?.[patKey] ? ` · ${Engine.PATTERN_META[patKey].label}` : '';
        const isArchived = item.archived === true;
        const isSample = Engine.isSampleItem ? Engine.isSampleItem(item) : false;
        const hasPhoto = !!Visuals.getItemVisualSrc(item);
        const visualMarkup = Visuals.renderItemVisualHtml(item);

        return `
          <article class="closet-card ${item.available === false ? 'is-laundry' : ''} ${isArchived ? 'is-archived' : ''}" data-id="${item.id}">
            <div class="closet-card-top">
              <div class="garment-swatch ${hasPhoto ? 'has-photo' : ''}" title="${col.label}">${visualMarkup}</div>
              <div style="min-width:0; flex:1;">
                <div class="garment-cat">${cat.label} · ${col.label}${patLabel} · ${item.style}${isArchived ? '<span class="archive-pill">보관함</span>' : ''}${isSample ? '<span class="sample-pill">샘플</span>' : ''}</div>
                <div class="garment-name" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.name)}</div>
                <div class="garment-meta">적정 ${item.minTemp}~${item.maxTemp}°C · ${item.rainOk ? '비 가능' : '맑음 전용'}</div>
              </div>
            </div>
            <div class="closet-card-footer">
              <label class="check-label">
                <input type="checkbox" class="avail-toggle" data-id="${item.id}" ${item.available !== false ? 'checked' : ''} />
                ${item.available !== false ? '착용 가능' : '세탁 중'}
              </label>
              <div class="action-row" style="gap:0.3rem;">
                <button type="button" class="ts-button secondary sm archive-btn" data-id="${item.id}" title="${isArchived ? '보관함에서 꺼내 활성 옷장에 표시' : '비시즌 계절 보관함으로 숨기기'}">${isArchived ? '꺼내기' : '보관'}</button>
                <button type="button" class="ts-button secondary sm dup-btn" data-id="${item.id}" title="같은 조건으로 복제">복제</button>
                <button type="button" class="ts-button secondary sm edit-btn" data-id="${item.id}">수정</button>
                <button type="button" class="ts-button danger sm del-btn" data-id="${item.id}">삭제</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderWidgetVisualTile(item, showCategory = false) {
    const hasPhoto = !!Visuals.getItemVisualSrc(item);
    const cat = Engine.CATEGORY_META[item.category]?.label || '';
    const shortName = item.name.length > 9 ? item.name.slice(0, 9) : item.name;
    return `
      <div class="w-visual-tile" title="${escapeHtml(item.name)}">
        <div class="w-visual-thumb ${hasPhoto ? 'has-photo' : ''}">
          ${Visuals.renderItemVisualHtml(item)}
        </div>
        ${showCategory ? `<div class="w-visual-sub">${cat}</div>` : ''}
        <div class="w-visual-label">${escapeHtml(showCategory ? item.name : shortName)}</div>
      </div>
    `;
  }

  function renderWidgetInto(el, size, theme) {
    if (!el) return;
    const info = Engine.getWeatherInfo(currentWeather.weatherCode);
    const rec = currentRecommendation;
    const combo = getActiveCombo();

    let themeClass = 'w-dark';
    if (theme === 'light') themeClass = 'w-light';
    else if (theme === 'auto') {
      themeClass = `w-auto-${info.theme === 'partly' ? 'sunny' : info.theme}`;
    }

    el.className = `ios-widget size-${size} ${themeClass}`;
    const items = combo ? [combo.outer, combo.top, combo.bottom, combo.shoes, combo.acc].filter(Boolean) : [];
    let bodyHtml = '';

    if (size === 'small') {
      bodyHtml = `
        <div class="w-row">
          <div>
            <div style="font-size:10.5px; font-weight:600;">${escapeHtml(currentWeather.city.split(' ')[0])}</div>
            <div style="font-size:23px; font-weight:700; line-height:1.05;">${Math.round(currentWeather.temp)}°</div>
          </div>
          <div style="display:flex; flex-direction:column; gap:3px; align-items:flex-end;">
            <span class="w-chip" style="font-size:9.5px; padding:2px 6px;">${rec.umbrella.needed ? '우산' : '맑음'}</span>
            <span class="w-chip" style="font-size:9.5px; padding:2px 6px;">${rec.mask.gradeText}</span>
          </div>
        </div>
        <div class="w-visual-row" style="margin-top:6px;">
          ${items.slice(0, 2).map((it) => renderWidgetVisualTile(it, false)).join('') || `<div class="w-muted">${escapeHtml(rec.generalTip)}</div>`}
        </div>
      `;
    } else if (size === 'medium') {
      bodyHtml = `
        <div class="w-row">
          <div>
            <div style="font-size:11px; font-weight:600;">${escapeHtml(currentWeather.city)} · ${info.label} · ${rec.targetStyle}</div>
            <div style="font-size:24px; font-weight:700; line-height:1.12;">${Math.round(currentWeather.temp)}° <span class="w-muted" style="font-size:11px;">체감 ${Math.round(currentWeather.feelsLike)}° (${Math.round(currentWeather.minTemp)}°/${Math.round(currentWeather.maxTemp)}°)</span></div>
          </div>
          <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-end;">
            <span class="w-chip">${rec.umbrella.short}</span>
            <span class="w-chip">${rec.mask.short}</span>
          </div>
        </div>
        <div class="w-visual-row">
          ${items.slice(0, 4).map((it) => renderWidgetVisualTile(it, false)).join('') || `<div class="w-line">${escapeHtml(rec.generalTip)}</div>`}
        </div>
      `;
    } else {
      // Large 4x4
      bodyHtml = `
        <div>
          <div class="w-row">
            <div>
              <div style="font-size:12px; font-weight:600;">${escapeHtml(currentWeather.city)} · ${rec.targetStyle}룩</div>
              <div style="font-size:34px; font-weight:700; line-height:1.05;">${Math.round(currentWeather.temp)}° <span class="w-muted" style="font-size:12px;">체감 ${Math.round(currentWeather.feelsLike)}°</span></div>
              <div class="w-muted">최저 ${Math.round(currentWeather.minTemp)}° / 최고 ${Math.round(currentWeather.maxTemp)}° · ${info.label}</div>
            </div>
            <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-end;">
              <span class="w-chip">${rec.umbrella.title}</span>
              <span class="w-chip">${rec.mask.title}</span>
            </div>
          </div>
        </div>

        <div class="w-visual-grid-large">
          ${items.slice(0, 4).map((it) => renderWidgetVisualTile(it, true)).join('') || `<div class="w-line">${escapeHtml(rec.generalTip)}</div>`}
        </div>

        <div class="w-muted" style="font-size:10.5px; margin-top:8px;">
          PM10 ${Math.round(currentWeather.pm10)} · PM2.5 ${Math.round(currentWeather.pm25)}${combo?.acc ? ` · 소품: ${escapeHtml(combo.acc.name)}` : ''}
        </div>
      `;
    }

    el.innerHTML = `<canvas class="scene-canvas" aria-hidden="true"></canvas><div class="widget-content">${bodyHtml}</div>`;
    if (Scene) {
      const canvas = el.querySelector('.scene-canvas');
      if (canvas) Scene.mount(canvas, currentWeather, theme);
    }
  }

  function switchClosetSubView(sub) {
    closetSubView = sub === 'report' ? 'report' : sub === 'travel' ? 'travel' : sub === 'shop' ? 'shop' : 'list';
    document.querySelectorAll('#closetSubTabGroup .seg-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.sub === closetSubView));
    });
    if ($('closetListPane')) $('closetListPane').hidden = closetSubView !== 'list';
    if ($('closetShopPane')) $('closetShopPane').hidden = closetSubView !== 'shop';
    if ($('closetReportPane')) $('closetReportPane').hidden = closetSubView !== 'report';
    if ($('closetTravelPane')) $('closetTravelPane').hidden = closetSubView !== 'travel';
    if (closetSubView === 'shop') updateShopVisualPreview();
    if (closetSubView === 'report') renderClosetReport();
    if (closetSubView === 'travel') renderCitySelect();
  }

  // -------------------- Shopping Match Tester ("살까 말까 체크") --------------------
  let shopPendingPhotoDataUrl = null;
  let shopPendingPhotoUrl = null;
  let shopLastCandidate = null;

  function buildShopColorPalette() {
    const pal = $('shopColorPalette');
    if (!pal) return;
    pal.innerHTML = Object.entries(Engine.COLOR_META)
      .map(
        ([key, meta]) => `
        <button type="button" class="color-swatch-btn" data-color="${key}" title="${meta.label}" aria-label="${meta.label}" style="background:${meta.hex};"></button>
      `
      )
      .join('');
    pal.addEventListener('click', (e) => {
      const btn = e.target.closest('.color-swatch-btn');
      if (btn) {
        selectShopColor(btn.dataset.color);
        updateShopVisualPreview();
      }
    });
    selectShopColor($('shopItemColor')?.value || 'navy');
  }

  function selectShopColor(colorKey) {
    if ($('shopItemColor')) $('shopItemColor').value = colorKey;
    document.querySelectorAll('#shopColorPalette .color-swatch-btn').forEach((b) => {
      b.classList.toggle('selected', b.dataset.color === colorKey);
    });
    if ($('shopColorLabel')) {
      $('shopColorLabel').textContent = Engine.COLOR_META[colorKey]?.label || colorKey;
    }
  }

  function getShopCandidateDraft() {
    const minT = Number($('shopItemMinTemp')?.value ?? 10);
    const maxT = Number($('shopItemMaxTemp')?.value ?? 22);
    return {
      name: ($('shopItemName')?.value || '').trim() || '쇼핑 후보 아이템',
      category: $('shopItemCategory')?.value || 'top',
      color: $('shopItemColor')?.value || 'navy',
      pattern: $('shopItemPattern')?.value || 'solid',
      style: $('shopItemStyle')?.value || '캐주얼',
      minTemp: Math.min(minT, maxT),
      maxTemp: Math.max(minT, maxT),
      rainOk: true,
      photo: shopPendingPhotoDataUrl || '',
      photoUrl: shopPendingPhotoUrl || ''
    };
  }

  function updateShopVisualPreview() {
    const box = $('shopVisualPreview');
    const clearBtn = $('shopClearPhotoBtn');
    if (!box) return;
    const src = shopPendingPhotoDataUrl || shopPendingPhotoUrl;
    if (clearBtn) clearBtn.hidden = !src;
    if (src) {
      const isCutout = Visuals && Visuals.isCutoutImage ? Visuals.isCutoutImage(src) : false;
      box.className = 'photo-preview-stage has-photo';
      box.innerHTML = `<img class="${isCutout ? 'is-cutout' : ''}" src="${escapeHtml(src)}" alt="쇼핑 후보 미리보기" />`;
    } else {
      box.className = 'photo-preview-stage';
      box.innerHTML = Visuals.renderGarmentSvg(getShopCandidateDraft());
    }
  }

  function renderShopMatchResult() {
    const out = $('shopTestOutput');
    if (!out || !Engine.evaluateShoppingCandidate) return;
    const draft = getShopCandidateDraft();
    shopLastCandidate = draft;
    const res = Engine.evaluateShoppingCandidate(wardrobe, draft);

    const dupHtml =
      res.similarItems.length > 0
        ? res.similarItems
            .map(({ item, similarity, reasons }) => {
              const col = Engine.COLOR_META[item.color]?.label || item.color;
              return `
                <div class="shop-dup-row">
                  <div class="shop-dup-thumb">${Visuals.renderItemVisualHtml(item)}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="font-size:0.84rem; font-weight:630; color:var(--ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.name)}</div>
                    <div style="font-size:0.74rem; color:var(--ink-muted);">${col} · ${item.minTemp}~${item.maxTemp}°C · ${escapeHtml(reasons.join(', '))}</div>
                  </div>
                  <span style="font-size:0.76rem; font-weight:700; color:${similarity >= 75 ? 'var(--signal-bad)' : 'var(--signal-warn)'}; white-space:nowrap;">유사 ${similarity}%</span>
                </div>
              `;
            })
            .join('')
        : `<div style="font-size:0.82rem; color:var(--signal-ok); padding:0.55rem 0.7rem; background:var(--signal-ok-bg); border-radius:9px;">내 옷장에 겹치는 비슷한 아이템이 없습니다!</div>`;

    const combosHtml =
      res.topCombos.length > 0
        ? res.topCombos
            .map((c, idx) => {
              const pieces = [c.outer, c.top, c.bottom, c.shoes].filter(Boolean);
              const tiles = pieces
                .map((p) => {
                  const isCand = p.id === '__shop_candidate__';
                  return `
                    <div class="shop-mini-tile ${isCand ? 'is-candidate' : ''}" title="${escapeHtml(p.name)}">
                      <div class="shop-mini-stage">${Visuals.renderItemVisualHtml(p)}</div>
                      <div class="shop-mini-name">${isCand ? '★ ' : ''}${escapeHtml(p.name)}</div>
                    </div>
                  `;
                })
                .join('');
              return `
                <div class="shop-combo-card">
                  <div class="shop-combo-head">
                    <strong>추천 조합 ${idx + 1}</strong>
                    <span>${escapeHtml(c.reason)}</span>
                  </div>
                  <div class="shop-mini-lookbook">${tiles}</div>
                </div>
              `;
            })
            .join('')
        : `<div style="font-size:0.82rem; color:var(--ink-muted); padding:0.7rem; background:var(--surface); border-radius:9px; border:1px solid var(--line);">현재 옷장에서 기온·스타일이 겹치는 짝꿍 아이템이 부족합니다.</div>`;

    out.innerHTML = `
      <div class="shop-verdict-banner state-${res.verdict.level}">
        <span class="shop-verdict-badge">${escapeHtml(res.verdict.badge)}</span>
        <div class="shop-verdict-headline">${escapeHtml(res.verdict.headline)}</div>
        <div class="shop-verdict-advice">${escapeHtml(res.verdict.advice)}</div>
      </div>

      <div class="shop-metrics-row">
        <div class="shop-metric-card">
          <div class="shop-metric-label">기존 옷과 가능한 코디</div>
          <div class="shop-metric-val">${res.totalGoodCombos}가지</div>
        </div>
        <div class="shop-metric-card">
          <div class="shop-metric-label">내 옷장 유사·중복 옷</div>
          <div class="shop-metric-val">${res.similarItems.length}벌</div>
        </div>
      </div>

      <div class="section-subhead" style="margin-bottom:0.4rem;">
        <h3>비슷한 기존 옷 체크</h3>
        <span class="section-submeta">카테고리 · 색상 · 기온 비교</span>
      </div>
      <div class="shop-dup-list">${dupHtml}</div>

      <div class="section-subhead" style="margin-bottom:0.4rem;">
        <h3>사면 바로 입을 수 있는 조합 (★ = 후보)</h3>
        <span class="section-submeta">상위 ${res.topCombos.length}개 미리보기</span>
      </div>
      <div class="shop-combo-list">${combosHtml}</div>

      <div class="action-row" style="justify-content:flex-end;">
        <button id="addTestedItemToClosetBtn" type="button" class="ts-button sm">이 옷 내 옷장에 바로 등록</button>
      </div>
    `;
  }

  async function runShopAiFill(payload) {
    const statusEl = $('shopAiStatus');
    const btn = $('shopAiAnalyzeBtn');
    if (statusEl) {
      statusEl.className = 'ai-auto-status';
      statusEl.textContent = '✨ AI가 상품 정보를 분석하고 옷장 궁합을 계산하는 중...';
    }
    if (btn) btn.disabled = true;
    try {
      let item = null;
      try {
        item = await callAnalyzeGarmentApi(payload);
      } catch (_) {
        item = guessGarmentLocally(payload.query || payload.hintText || '새 옷');
      }
      if (item) {
        if ($('shopItemName')) $('shopItemName').value = item.name || '';
        if ($('shopItemCategory')) $('shopItemCategory').value = item.category || 'top';
        if ($('shopItemPattern')) $('shopItemPattern').value = item.pattern || (Engine.detectPattern ? Engine.detectPattern(item) : 'solid');
        if ($('shopItemStyle')) $('shopItemStyle').value = item.style || '캐주얼';
        if ($('shopItemMinTemp')) $('shopItemMinTemp').value = item.minTemp ?? 10;
        if ($('shopItemMaxTemp')) $('shopItemMaxTemp').value = item.maxTemp ?? 22;
        if (item.color && Engine.COLOR_META[item.color]) selectShopColor(item.color);
        if (item.imageUrl && !shopPendingPhotoDataUrl) {
          shopPendingPhotoUrl = item.imageUrl;
        }
        updateShopVisualPreview();
        renderShopMatchResult();
        if (statusEl) {
          statusEl.className = 'ai-auto-status ok';
          statusEl.textContent = `✨ "${item.name}" 분석 완료 — 오른쪽에서 내 옷장 궁합을 확인하세요!`;
        }
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderTravelPlan(destName, plan) {
    const out = $('travelPlanOutput');
    if (!out || !plan) return;

    const daysHtml = plan.dayPlans
      .map((d) => {
        const wInfo = Engine.getWeatherInfo(d.weatherCode);
        const slots = d.combo ? [d.combo.outer, d.combo.top, d.combo.bottom, d.combo.shoes, d.combo.acc].filter(Boolean) : [];
        const chips = slots
          .map(
            (it) => `
            <span class="cal-detail-chip">
              <span class="cal-detail-chip-thumb">${Visuals.renderItemVisualHtml(it)}</span>
              ${escapeHtml(it.name)}
            </span>
          `
          )
          .join('');
        return `
          <div class="travel-day-card">
            <div class="travel-day-head">
              <span class="travel-day-title">${escapeHtml(d.dayLabel)}</span>
              <span class="travel-day-weather">${wInfo.label} · ${Math.round(d.minTemp)}°/${Math.round(d.maxTemp)}° · 강수 ${d.precipProb}%</span>
            </div>
            <div class="cal-detail-thumbs">${chips || '<span style="font-size:0.8rem; color:var(--ink-muted);">조건에 맞는 옷이 부족합니다.</span>'}</div>
          </div>
        `;
      })
      .join('');

    const packHtml = plan.packingItems
      .map(({ item, days }) => {
        const cat = Engine.CATEGORY_META[item.category]?.label || '';
        const dayTag = days.length > 1 ? `Day ${days.join(',')} 공용` : `Day ${days[0]}`;
        return `
          <label class="pack-check-row">
            <input type="checkbox" class="pack-item-chk" />
            <div class="stat-thumb">${Visuals.renderItemVisualHtml(item)}</div>
            <div class="stat-info">
              <div class="stat-name">${escapeHtml(item.name)}</div>
              <div class="stat-sub">${cat} · ${dayTag}</div>
            </div>
          </label>
        `;
      })
      .join('');

    const extrasHtml = plan.extras
      .map(
        (ex) => `
        <label class="pack-check-row">
          <input type="checkbox" class="pack-item-chk" />
          <div class="stat-info"><div class="stat-name">${escapeHtml(ex.label)}</div></div>
        </label>
      `
      )
      .join('');

    out.innerHTML = `
      <div class="travel-summary-banner">
        <strong>${escapeHtml(destName)} ${plan.daysCount}일 짐 싸기 플랜</strong> ·
        총 <strong>${plan.totalClothes}벌</strong>만 챙기면 완성!
        ${plan.needsUmbrella ? ' · ☂️ 현지 비 예보 있음 (우산 필수)' : ' · ☀️ 뚜렷한 비 예보 없음'}
      </div>
      <div class="travel-split">
        <div>
          <div class="section-subhead">
            <h3>일자별 추천 코디</h3>
            <span class="section-submeta">현지 기온·강수 기준</span>
          </div>
          <div class="travel-days-list">${daysHtml}</div>
        </div>
        <div class="travel-checklist-card">
          <div class="section-subhead">
            <h3>챙길 짐 체크리스트</h3>
            <span id="packProgressBadge" class="section-submeta">0 / ${plan.totalClothes + plan.extras.length} 완료</span>
          </div>
          <div id="travelChecklistRows" class="stats-list" style="max-height:420px;">
            ${packHtml}
            ${extrasHtml}
          </div>
        </div>
      </div>
    `;
  }

  function renderClosetReport() {
    const summaryEl = $('reportSummaryBar');
    const calGrid = $('wearCalendarGrid');
    const monthLbl = $('calMonthLabel');
    const topEl = $('topWornList');
    const unwornEl = $('unwornList');
    if (!calGrid || !topEl || !unwornEl) return;

    const history = Array.isArray(wardrobe.history) ? wardrobe.history : [];
    const itemsById = new Map(wardrobe.items.map((i) => [i.id, i]));
    const histByDate = new Map();
    history.forEach((h) => {
      if (h && h.date) histByDate.set(h.date, h);
    });

    // 1. Summary KPIs
    const monthPrefix = `${calViewYear}-${String(calViewMonth + 1).padStart(2, '0')}-`;
    const monthCount = history.filter((h) => String(h.date || '').startsWith(monthPrefix)).length;

    const nowMs = Date.now();
    const wornLast30Ids = new Set();
    const wearCounts = new Map();
    history.forEach((h) => {
      const hMs = Date.parse(h.date || '');
      const isRecent30 = !Number.isNaN(hMs) && nowMs - hMs <= 30 * 86400000;
      (h.itemIds || []).forEach((id) => {
        wearCounts.set(id, (wearCounts.get(id) || 0) + 1);
        if (isRecent30) wornLast30Ids.add(id);
      });
    });

    const activeItems = wardrobe.items.filter((i) => i.available !== false);
    const unwornItems = activeItems.filter((i) => !wornLast30Ids.has(i.id));
    const usagePct = activeItems.length > 0 ? Math.round(((activeItems.length - unwornItems.length) / activeItems.length) * 100) : 0;

    if (summaryEl) {
      summaryEl.innerHTML = `
        <div class="report-kpi">
          <div class="report-kpi-label">${calViewMonth + 1}월 코디 기록</div>
          <div class="report-kpi-val">${monthCount}일</div>
        </div>
        <div class="report-kpi">
          <div class="report-kpi-label">최근 30일 옷장 활용률</div>
          <div class="report-kpi-val">${usagePct}% (${activeItems.length - unwornItems.length}/${activeItems.length}벌)</div>
        </div>
        <div class="report-kpi">
          <div class="report-kpi-label">30일 미착용 옷</div>
          <div class="report-kpi-val">${unwornItems.length}벌</div>
        </div>
      `;
    }

    // 2. Monthly Calendar
    if (monthLbl) monthLbl.textContent = `${calViewYear}년 ${calViewMonth + 1}월`;
    const firstDow = new Date(calViewYear, calViewMonth, 1).getDay();
    const daysInMonth = new Date(calViewYear, calViewMonth + 1, 0).getDate();
    const todayStr = Engine.formatDateKey(new Date());

    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push('<div class="cal-cell is-empty"></div>');

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${calViewYear}-${String(calViewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const rec = histByDate.get(dateStr);
      const isToday = dateStr === todayStr;
      const isSelected = dateStr === selectedCalDate;

      if (rec) {
        const repItem = (rec.itemIds || []).map((id) => itemsById.get(id)).find(Boolean);
        const thumbHtml = repItem ? `<div class="cal-thumb">${Visuals.renderItemVisualHtml(repItem)}</div>` : '';
        cells.push(`
          <button type="button" class="cal-cell has-record ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}" data-date="${dateStr}" title="${dateStr}: ${escapeHtml((rec.names || []).join(' + '))}">
            <span class="cal-day-num">${d}</span>
            ${thumbHtml}
            <span class="cal-temp-tiny">${rec.temp !== undefined ? `${rec.temp}°` : ''}</span>
          </button>
        `);
      } else {
        cells.push(`
          <div class="cal-cell ${isToday ? 'is-today' : ''}">
            <span class="cal-day-num">${d}</span>
          </div>
        `);
      }
    }
    calGrid.innerHTML = cells.join('');

    // Selected Calendar Day Detail
    const detailBox = $('calSelectedDetail');
    if (detailBox) {
      const selRec = selectedCalDate ? histByDate.get(selectedCalDate) : null;
      if (selRec) {
        detailBox.hidden = false;
        const chips = (selRec.itemIds || [])
          .map((id, idx) => {
            const it = itemsById.get(id);
            const nm = it ? it.name : (selRec.names?.[idx] || '삭제된 옷');
            return `
              <span class="cal-detail-chip">
                ${it ? `<span class="cal-detail-chip-thumb">${Visuals.renderItemVisualHtml(it)}</span>` : ''}
                ${escapeHtml(nm)}
              </span>
            `;
          })
          .join('');
        detailBox.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
            <strong style="font-size:0.84rem;">${selRec.date} 착장 (${selRec.temp ?? '--'}°C · ${escapeHtml(selRec.style || '')})</strong>
          </div>
          <div class="cal-detail-thumbs">${chips || `<span style="font-size:0.8rem;">${escapeHtml((selRec.names || []).join(' + '))}</span>`}</div>
        `;
      } else {
        detailBox.hidden = true;
        detailBox.innerHTML = '';
      }
    }

    // 3. Most Worn TOP 5
    const topRanked = [...wearCounts.entries()]
      .map(([id, count]) => ({ item: itemsById.get(id), count }))
      .filter((x) => x.item)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    if (topRanked.length === 0) {
      topEl.innerHTML = `<div style="font-size:0.8rem; color:var(--ink-muted);">아직 착용 기록이 없습니다. [오늘 코디]에서 [오늘 이 코디 입기]를 누르면 자동 집계됩니다.</div>`;
    } else {
      topEl.innerHTML = topRanked
        .map(({ item, count }, idx) => {
          const cat = Engine.CATEGORY_META[item.category]?.label || '';
          return `
            <div class="stat-row">
              <div class="stat-thumb">${Visuals.renderItemVisualHtml(item)}</div>
              <div class="stat-info">
                <div class="stat-name">${idx + 1}. ${escapeHtml(item.name)}</div>
                <div class="stat-sub">${cat} · ${item.style} · ${item.minTemp}~${item.maxTemp}°C</div>
              </div>
              <span class="stat-count-pill">${count}회</span>
            </div>
          `;
        })
        .join('');
    }

    // 4. Unworn in Last 30 Days
    if ($('unwornCountBadge')) $('unwornCountBadge').textContent = `${unwornItems.length}벌`;
    if (unwornItems.length === 0) {
      unwornEl.innerHTML = `<div style="font-size:0.8rem; color:var(--signal-ok); font-weight:600;">최근 30일 동안 모든 착용 가능 옷을 고루 입으셨습니다!</div>`;
    } else {
      unwornEl.innerHTML = unwornItems
        .slice(0, 15)
        .map((item) => {
          const cat = Engine.CATEGORY_META[item.category]?.label || '';
          return `
            <div class="stat-row">
              <div class="stat-thumb">${Visuals.renderItemVisualHtml(item)}</div>
              <div class="stat-info">
                <div class="stat-name">${escapeHtml(item.name)}</div>
                <div class="stat-sub">${cat} · 적정 ${item.minTemp}~${item.maxTemp}°C</div>
              </div>
              <button type="button" class="ts-button secondary sm report-edit-btn" data-id="${escapeHtml(item.id)}">수정</button>
            </div>
          `;
        })
        .join('');
    }
  }

  function renderHistory() {
    const list = $('historyList');
    const hist = wardrobe.history || [];
    if (hist.length === 0) {
      list.innerHTML = `<div style="font-size:0.88rem; color:var(--ink-muted);">아직 기록이 없습니다. [오늘 코디]에서 [오늘 이 코디 입기]를 눌러 기록할 수 있습니다.</div>`;
      return;
    }
    list.innerHTML = hist
      .slice(0, 12)
      .map((h) => `
        <div class="history-row">
          <strong>${h.date}</strong> <span style="color:var(--ink-muted);">(${h.temp ?? '--'}°C · ${h.style || ''})</span>
          <div style="margin-top:2px;">${escapeHtml((h.names || []).join(' + '))}</div>
        </div>
      `)
      .join('');
  }

  function renderFavoritesAndBlocked() {
    const favs = Array.isArray(wardrobe.favorites) ? wardrobe.favorites : [];
    const favSec = $('favoritesSection');
    const favList = $('favoritesList');
    const favCount = $('favoritesCountText');
    if (favSec && favList) {
      favSec.hidden = favs.length === 0;
      if (favCount) favCount.textContent = `${favs.length}개`;
      favList.innerHTML = favs
        .map(
          (f) => `
          <div class="saved-combo-row">
            <div class="saved-combo-text"><strong>★</strong> ${escapeHtml((f.names || []).join(' + '))}</div>
            <div class="action-row" style="gap:0.35rem; flex-shrink:0;">
              <button type="button" class="ts-button secondary sm apply-fav-btn" data-sig="${escapeHtml(f.signature)}">적용</button>
              <button type="button" class="ts-button danger sm del-fav-btn" data-sig="${escapeHtml(f.signature)}">삭제</button>
            </div>
          </div>
        `
        )
        .join('');
    }

    const blocked = Array.isArray(wardrobe.blockedCombos) ? wardrobe.blockedCombos : [];
    const blkList = $('blockedCombosList');
    const blkCount = $('blockedComboCount');
    if (blkCount) blkCount.textContent = blocked.length;
    if (blkList) {
      if (blocked.length === 0) {
        blkList.innerHTML = `<div style="font-size:0.84rem; color:var(--ink-muted);">금지된 조합이 없습니다. [오늘 코디]에서 [이 조합 금지]를 누르면 여기에 표시됩니다.</div>`;
      } else {
        blkList.innerHTML = blocked
          .map(
            (b) => `
            <div class="saved-combo-row" style="background:var(--surface);">
              <div class="saved-combo-text">${escapeHtml((b.names || []).join(' + '))}</div>
              <button type="button" class="ts-button secondary sm unblock-btn" data-sig="${escapeHtml(b.signature)}">해제</button>
            </div>
          `
          )
          .join('');
      }
    }
  }

  function formatSensitivityLabel(val) {
    const n = Number(val) || 0;
    if (n < 0) return `추위 많이 탐 (${n}°C)`;
    if (n > 0) return `더위 많이 탐 (+${n}°C)`;
    return '보통 (0°C)';
  }

  function syncSettingsUI() {
    const mode = wardrobe.settings?.mode || 'auto';
    document.querySelectorAll('#modeGroup .seg-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    });
    $('avoidYesterdayChk').checked = wardrobe.settings?.avoidYesterday !== false;
    syncCommuteHourInputs();
    const sens = Number(wardrobe.settings?.tempSensitivity ?? 0) || 0;
    if ($('tempSensitivityRange')) $('tempSensitivityRange').value = String(sens);
    if ($('tempSensitivityLabel')) $('tempSensitivityLabel').textContent = formatSensitivityLabel(sens);
    if ($('wearInnerwearChk')) $('wearInnerwearChk').checked = !!wardrobe.settings?.wearInnerwear;
    if ($('strictRainFilterChk')) $('strictRainFilterChk').checked = wardrobe.settings?.strictRainFilter !== false;
    renderCitySelect();
  }

  // Modal & Form
  function buildColorPalette() {
    const pal = $('colorPalette');
    pal.innerHTML = Object.entries(Engine.COLOR_META)
      .map(([key, meta]) => `
        <button type="button" class="color-swatch-btn" data-color="${key}" title="${meta.label}" aria-label="${meta.label}" style="background:${meta.hex};"></button>
      `)
      .join('');
    pal.addEventListener('click', (e) => {
      const btn = e.target.closest('.color-swatch-btn');
      if (btn) {
        userManuallyPickedColor = true;
        selectModalColor(btn.dataset.color);
        updatePhotoPreview();
      }
    });
  }

  function selectModalColor(colorKey) {
    $('itemColor').value = colorKey;
    document.querySelectorAll('#colorPalette .color-swatch-btn').forEach((b) => {
      b.classList.toggle('selected', b.dataset.color === colorKey);
    });
    const lbl = $('selectedColorLabel');
    if (lbl) {
      lbl.textContent = Engine.COLOR_META[colorKey]?.label || colorKey;
    }
  }

  function clearPhotoOffer() {
    offeredPhotoCandidate = null;
    const box = $('aiPhotoOfferBox');
    if (box) {
      box.hidden = true;
      box.innerHTML = '';
    }
  }

  function showPhotoOffer({ src, isDataUrl, message, searchQuery }) {
    const box = $('aiPhotoOfferBox');
    if (!box) return;
    if (src) {
      offeredPhotoCandidate = { src, isDataUrl: !!isDataUrl };
      box.hidden = false;
      box.innerHTML = `
        <img src="${escapeHtml(src)}" alt="감지된 상품 사진" />
        <div class="ai-photo-offer-body">
          <div>${escapeHtml(message || '상품 사진을 찾았습니다. 이 사진을 옷장에 추가할까요?')}</div>
          <div class="action-row" style="margin-top:0.35rem; gap:0.4rem;">
            <button type="button" class="ts-button sm accept-offer-photo-btn">사진 추가</button>
            <button type="button" class="ts-button secondary sm decline-offer-photo-btn">일러스트 유지</button>
          </div>
        </div>
      `;
    } else if (searchQuery) {
      offeredPhotoCandidate = null;
      const qEnc = encodeURIComponent(searchQuery);
      box.hidden = false;
      box.innerHTML = `
        <div class="ai-photo-offer-body">
          <div>자동으로 가져올 수 있는 공개 상품 사진이 없습니다. 사진도 함께 넣으시려면 아래에서 이미지를 저장해 첨부하세요.</div>
          <div class="action-row" style="margin-top:0.35rem; gap:0.4rem;">
            <a class="ts-button secondary sm" style="text-decoration:none;" href="https://search.shopping.naver.com/search/all?query=${qEnc}" target="_blank" rel="noopener">네이버 쇼핑에서 찾기</a>
            <a class="ts-button secondary sm" style="text-decoration:none;" href="https://www.google.com/search?tbm=isch&q=${qEnc}" target="_blank" rel="noopener">구글 이미지 찾기</a>
          </div>
        </div>
      `;
    } else {
      clearPhotoOffer();
    }
  }

  // Samples the central 46% x 46% garment area of an uploaded photo and maps to closest COLOR_META key
  function extractDominantGarmentColor(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const size = 64;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, size, size);
          const start = Math.floor(size * 0.27);
          const span = Math.floor(size * 0.46);
          const pixels = ctx.getImageData(start, start, span, span).data;

          let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
          let rAll = 0, gAll = 0, bAll = 0, cntAll = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], a = pixels[i + 3];
            if (a < 180) continue;
            rAll += r; gAll += g; bAll += b; cntAll++;
            // Skip near-pure studio white background if garment isn't purely white
            if (!(r > 246 && g > 246 && b > 246)) {
              rSum += r; gSum += g; bSum += b; cnt++;
            }
          }
          const useAll = cnt < cntAll * 0.15;
          const ar = useAll ? rAll / Math.max(1, cntAll) : rSum / Math.max(1, cnt);
          const ag = useAll ? gAll / Math.max(1, cntAll) : gSum / Math.max(1, cnt);
          const ab = useAll ? bAll / Math.max(1, cntAll) : bSum / Math.max(1, cnt);

          let bestKey = 'black';
          let bestDist = Infinity;
          Object.entries(Engine.COLOR_META).forEach(([key, meta]) => {
            const hex = String(meta.hex || '#1e293b').replace('#', '');
            const n = parseInt(hex, 16);
            const mr = (n >> 16) & 255, mg = (n >> 8) & 255, mb = n & 255;
            const d = (ar - mr) ** 2 * 0.3 + (ag - mg) ** 2 * 0.59 + (ab - mb) ** 2 * 0.11;
            if (d < bestDist) {
              bestDist = d;
              bestKey = key;
            }
          });
          resolve(bestKey);
        } catch (_) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function detectColorFromText(text) {
    const low = String(text || '').toLowerCase();
    const rules = [
      ['네이비|남색|navy', 'navy'],
      ['화이트|흰색|백색|white', 'white'],
      ['아이보리|크림|에크루|ivory|cream', 'cream'],
      ['차콜|진회색|먹색|charcoal', 'charcoal'],
      ['그레이|회색|멜란지|gray|grey', 'gray'],
      ['베이지|샌드|오트밀|탄|beige', 'beige'],
      ['브라운|갈색|카멜|초코|brown', 'brown'],
      ['카키|khaki', 'khaki'],
      ['올리브|olive', 'olive'],
      ['데님|중청|연청|진청|청바지|인디고|denim', 'denim'],
      ['블루|스카이|파랑|소라|blue', 'blue'],
      ['버건디|와인|레드|자주|burgundy', 'burgundy'],
      ['그린|초록|카키그린|green', 'green'],
      ['핑크|분홍|pink', 'pink'],
      ['블랙|검정|검은|black', 'black']
    ];
    for (const [pat, key] of rules) {
      if (new RegExp(pat, 'i').test(low)) return key;
    }
    return null;
  }

  function openItemModal(item = null, triggerEl = null) {
    lastFocusedEl = triggerEl || document.activeElement;
    pendingPhotoDataUrl = item?.photo || null;
    pendingPhotoUrl = item?.photoUrl || null;
    userManuallyPickedColor = !!item;
    userManuallyPickedPattern = !!item;
    clearPhotoOffer();
    $('editItemId').value = item ? item.id : '';
    $('modalTitle').textContent = item ? '옷 정보 수정' : '새 옷 추가';
    $('itemName').value = item ? item.name : '';
    $('itemCategory').value = item ? item.category : 'outer';
    $('itemSilhouette').value = item?.silhouette || '';
    if ($('itemPattern')) $('itemPattern').value = item ? (Engine.detectPattern ? Engine.detectPattern(item) : (item.pattern || 'solid')) : 'solid';
    $('itemStyle').value = item ? item.style : '출근';
    $('itemMinTemp').value = item ? item.minTemp : 5;
    $('itemMaxTemp').value = item ? item.maxTemp : 18;
    $('itemRainOk').checked = item ? !!item.rainOk : true;
    $('itemAvailable').checked = item ? item.available !== false : true;
    if ($('itemArchived')) $('itemArchived').checked = item ? item.archived === true : false;
    $('itemPhotoInput').value = '';
    if ($('aiScanPhotoInput')) $('aiScanPhotoInput').value = '';
    if ($('aiQueryInput')) $('aiQueryInput').value = '';
    if ($('aiAutoStatus')) {
      $('aiAutoStatus').className = 'ai-auto-status';
      $('aiAutoStatus').textContent = '옷 사진, 가격택·케어라벨 사진, 품번 또는 쇼핑몰 링크를 넣으면 이름·종류·색상·적정 기온이 자동 입력됩니다.';
    }
    selectModalColor(item ? item.color : 'black');
    updatePhotoPreview();
    $('itemModal').classList.add('open');
    $('itemName').focus();
  }

  function closeItemModal() {
    $('itemModal').classList.remove('open');
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
    }
  }

  function updatePhotoPreview() {
    const box = $('photoPreview');
    const rmBtn = $('removePhotoBtn');
    const aiCurBtn = $('aiAnalyzeCurrentPhotoBtn');
    const hint = $('visualPreviewHint');
    const activeSrc = pendingPhotoDataUrl || pendingPhotoUrl;

    if (activeSrc) {
      const isCutout = Visuals && Visuals.isCutoutImage ? Visuals.isCutoutImage(activeSrc) : false;
      box.className = 'photo-preview-stage has-photo';
      box.innerHTML = `<img class="${isCutout ? 'is-cutout' : ''}" src="${escapeHtml(activeSrc)}" alt="선택한 옷 사진 미리보기" />`;
      rmBtn.style.display = 'inline-flex';
      if (aiCurBtn) aiCurBtn.style.display = pendingPhotoDataUrl ? 'inline-flex' : 'none';
      hint.textContent = isCutout
        ? '✨ 투명 누끼 PNG가 적용되었습니다! 룩북과 위젯에 깔끔하게 표시됩니다.'
        : Cloud && Cloud.isConfigured()
          ? '실물 사진이 선택되었습니다. 저장 시 클라우드에 자동 업로드됩니다.'
          : '실물 사진이 선택되었습니다. 코디 보드와 위젯에 이 사진이 표시됩니다.';
    } else {
      const draftItem = {
        name: $('itemName').value.trim() || '새 옷',
        category: $('itemCategory').value,
        silhouette: $('itemSilhouette').value || undefined,
        pattern: $('itemPattern')?.value || 'solid',
        color: $('itemColor').value || 'black'
      };
      const detected = Visuals.detectSilhouette(draftItem);
      const label = Visuals.SILHOUETTE_LABELS[detected] || detected;
      box.className = 'photo-preview-stage';
      box.innerHTML = Visuals.renderGarmentSvg(draftItem);
      rmBtn.style.display = 'none';
      if (aiCurBtn) aiCurBtn.style.display = 'none';
      hint.textContent = `자동 일러스트 미리보기 (${label}) · 사진을 올리면 실물 사진으로 바뀝니다.`;
    }
  }

  // Local keyword fallback if AI Edge Function isn't configured yet
  function guessGarmentLocally(query) {
    const t = String(query || '').trim();
    const low = t.toLowerCase();
    let category = 'top';
    let minTemp = 10;
    let maxTemp = 23;
    let rainOk = true;
    let style = '만능';
    let color = 'black';

    if (/(패딩|코트|트렌치|바람막이|블레이저|가디건|자켓|재킷|점퍼|야상)/.test(low)) {
      category = 'outer';
      if (low.includes('롱패딩')) { minTemp = -20; maxTemp = 3; rainOk = true; }
      else if (low.includes('패딩') || low.includes('다운')) { minTemp = -12; maxTemp = 6; rainOk = true; }
      else if (low.includes('트렌치')) { minTemp = 10; maxTemp = 18; rainOk = true; style = '출근'; }
      else if (low.includes('코트')) { minTemp = -2; maxTemp = 10; rainOk = false; style = '출근'; }
      else if (low.includes('블레이저') || low.includes('재킷')) { minTemp = 12; maxTemp = 21; rainOk = false; style = '출근'; }
      else if (low.includes('가디건')) { minTemp = 14; maxTemp = 22; rainOk = true; }
      else { minTemp = 10; maxTemp = 21; rainOk = true; style = '캐주얼'; }
    } else if (/(슬랙스|데님|청바지|치노|면바지|반바지|쇼츠|팬츠|바지)/.test(low)) {
      category = 'bottom';
      if (low.includes('반바지') || low.includes('쇼츠')) { minTemp = 24; maxTemp = 40; style = '캐주얼'; }
      else if (low.includes('린넨')) { minTemp = 22; maxTemp = 40; style = '출근'; }
      else if (low.includes('울')) { minTemp = -15; maxTemp = 14; style = '출근'; }
      else if (low.includes('데님') || low.includes('청바지')) { minTemp = -8; maxTemp = 24; style = '캐주얼'; }
      else if (low.includes('치노') || low.includes('면바지')) { minTemp = 8; maxTemp = 25; rainOk = false; }
      else { minTemp = 5; maxTemp = 26; style = '출근'; }
    } else if (/(구두|더비|로퍼|스니커즈|운동화|부츠|워커|샌들)/.test(low)) {
      category = 'shoes';
      if (low.includes('더비') || low.includes('구두') || low.includes('로퍼')) { minTemp = -5; maxTemp = 28; rainOk = false; style = '출근'; }
      else if (low.includes('고어텍스') || low.includes('방수')) { minTemp = -15; maxTemp = 35; rainOk = true; }
      else { minTemp = 0; maxTemp = 35; rainOk = !low.includes('스웨이드'); style = '캐주얼'; }
    } else if (/(머플러|목도리|스카프|볼캡|모자|비니|가방|백)/.test(low)) {
      category = 'acc';
      if (low.includes('머플러') || low.includes('목도리') || low.includes('비니')) { minTemp = -20; maxTemp = 5; }
      else { minTemp = 10; maxTemp = 40; style = '캐주얼'; }
    } else {
      if (low.includes('반팔') || low.includes('린넨')) { minTemp = 22; maxTemp = 40; }
      else if (low.includes('터틀넥') || low.includes('캐시미어') || low.includes('니트')) { minTemp = -15; maxTemp = 13; }
      else if (low.includes('맨투맨') || low.includes('후드')) { minTemp = -8; maxTemp = 15; style = '캐주얼'; }
      else if (low.includes('셔츠')) { minTemp = 9; maxTemp = 25; style = '출근'; }
    }

    const colorRules = [
      ['네이비|남색|navy', 'navy'],
      ['화이트|흰색|백색|white', 'white'],
      ['아이보리|크림|ivory|cream', 'cream'],
      ['차콜|진회색|charcoal', 'charcoal'],
      ['그레이|회색|gray|grey', 'gray'],
      ['베이지|샌드|오트밀|beige', 'beige'],
      ['브라운|갈색|카멜|brown', 'brown'],
      ['카키|khaki', 'khaki'],
      ['올리브|olive', 'olive'],
      ['데님|청|인디고|denim', 'denim'],
      ['블루|스카이|파랑|소라|blue', 'blue'],
      ['버건디|와인|레드|burgundy', 'burgundy'],
      ['그린|초록|green', 'green'],
      ['핑크|분홍|pink', 'pink'],
      ['블랙|검정|검은|black', 'black']
    ];
    for (const [pat, key] of colorRules) {
      if (new RegExp(pat, 'i').test(low)) {
        color = key;
        break;
      }
    }

    const draft = { name: t || '새 옷', category, color };
    return {
      name: t || '새 옷',
      category,
      silhouette: Visuals ? Visuals.detectSilhouette(draft) : '',
      color,
      pattern: Engine.detectPattern ? Engine.detectPattern({ name: t }) : 'solid',
      style,
      minTemp,
      maxTemp,
      rainOk,
      isTagPhoto: false,
      materialNote: '키워드 자동 추정 (Gemini AI 키 연결 시 사진·택·품번 정밀 인식 활성화)'
    };
  }

  function applyAnalyzedGarmentToForm(item, sourcePhotoDataUrl, originQuery) {
    if (!item) return;
    $('itemName').value = item.name || '';
    $('itemCategory').value = item.category || 'top';
    $('itemSilhouette').value = item.silhouette || '';
    if ($('itemPattern')) {
      $('itemPattern').value = item.pattern || (Engine.detectPattern ? Engine.detectPattern(item) : 'solid');
    }
    $('itemStyle').value = item.style || '만능';
    $('itemMinTemp').value = item.minTemp ?? 5;
    $('itemMaxTemp').value = item.maxTemp ?? 20;
    $('itemRainOk').checked = item.rainOk !== false;
    selectModalColor(item.color || 'black');

    if (sourcePhotoDataUrl) {
      if (item.isTagPhoto) {
        // Care label / price tag photo -> keep clean auto-illustration, ask if user wants to keep photo
        pendingPhotoDataUrl = null;
        pendingPhotoUrl = null;
        showPhotoOffer({
          src: sourcePhotoDataUrl,
          isDataUrl: true,
          message: '가격택·케어라벨 사진으로 인식했습니다. 자동 일러스트 대신 이 사진을 저장할까요?'
        });
      } else {
        // Actual garment photo -> ask/offer clearly if user wants to keep it or use illustration
        pendingPhotoDataUrl = sourcePhotoDataUrl;
        pendingPhotoUrl = null;
        showPhotoOffer({
          src: sourcePhotoDataUrl,
          isDataUrl: true,
          message: '촬영/선택한 실물 옷 사진이 자동 반영되었습니다. 일러스트로 바꾸려면 오른쪽 버튼을 누르세요.'
        });
      }
    } else if (item.imageUrl) {
      // Found product photo from shopping mall URL or search grounding -> ask before adding!
      showPhotoOffer({
        src: item.imageUrl,
        isDataUrl: false,
        message: '상품 대표 사진을 찾았습니다! 이 사진을 옷장에 추가할까요?'
      });
    } else if (originQuery) {
      showPhotoOffer({
        src: null,
        searchQuery: item.name || originQuery
      });
    } else {
      clearPhotoOffer();
    }

    updatePhotoPreview();
  }

  async function callAnalyzeGarmentApi(payload) {
    const base = Cloud && Cloud.getPublicSupabaseBase ? Cloud.getPublicSupabaseBase() : null;
    if (!base || !base.url) {
      throw new Error('Supabase 연결 정보가 없습니다.');
    }
    const res = await fetch(`${base.url}/functions/v1/analyze-garment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(base.anonKey ? { apikey: base.anonKey } : {})
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.status !== 'ok' || !data.item) {
      const err = new Error(data.error || `AI 분석 오류 (HTTP ${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data.item;
  }

  async function runAiPhotoAnalysis(dataUrl) {
    const statusEl = $('aiAutoStatus');
    const scanBtn = $('aiScanPhotoBtn');
    const curBtn = $('aiAnalyzeCurrentPhotoBtn');
    if (statusEl) {
      statusEl.className = 'ai-auto-status';
      statusEl.textContent = '✨ Gemini Vision AI가 사진(옷/택)을 분석하는 중입니다...';
    }
    if (scanBtn) scanBtn.style.pointerEvents = 'none';
    if (curBtn) curBtn.disabled = true;

    try {
      const item = await callAnalyzeGarmentApi({
        mode: 'photo',
        imageBase64: dataUrl,
        hintText: $('itemName')?.value?.trim() || ''
      });
      applyAnalyzedGarmentToForm(item, dataUrl);
      if (statusEl) {
        statusEl.className = 'ai-auto-status ok';
        statusEl.textContent =
          (item.isTagPhoto ? '✨ 택/케어라벨 인식 완료(자동 일러스트 유지)' : '✨ 옷 사진 인식 완료') +
          (item.materialNote ? ` · ${item.materialNote}` : '');
      }
      showToast(`"${item.name}" 정보를 자동으로 채웠습니다! 확인 후 저장해 주세요.`);
    } catch (err) {
      console.warn('AI photo analysis error:', err);
      // Still keep the photo in preview so user can save manually
      pendingPhotoDataUrl = dataUrl;
      pendingPhotoUrl = null;
      updatePhotoPreview();
      if (statusEl) {
        statusEl.className = 'ai-auto-status warn';
        statusEl.textContent =
          err.status === 503 || err.status === 404
            ? 'AI 분석 함수(analyze-garment) 또는 GEMINI_API_KEY가 아직 미설정 상태입니다. 사진은 첨부되었으니 이름만 입력해 저장하세요.'
            : `AI 분석 실패: ${err.message}`;
      }
      showToast('AI 사진 분석에 실패했습니다. 사진은 유지됩니다.');
    } finally {
      if (scanBtn) scanBtn.style.pointerEvents = '';
      if (curBtn) curBtn.disabled = false;
    }
  }

  async function runAiQueryAnalysis(query) {
    const q = String(query || '').trim();
    if (!q) {
      showToast('품번, 상품명 또는 쇼핑몰 링크를 먼저 입력해 주세요.');
      return;
    }
    const statusEl = $('aiAutoStatus');
    const btn = $('aiQueryBtn');
    if (statusEl) {
      statusEl.className = 'ai-auto-status';
      statusEl.textContent = `✨ "${q.slice(0, 32)}" 정보를 분석하는 중입니다...`;
    }
    if (btn) {
      btn.disabled = true;
      btn.textContent = '분석 중...';
    }

    try {
      const item = await callAnalyzeGarmentApi({ mode: 'query', query: q });
      applyAnalyzedGarmentToForm(item, null, q);
      if (statusEl) {
        statusEl.className = 'ai-auto-status ok';
        statusEl.textContent = `✨ AI 자동 채우기 완료${item.materialNote ? ` · ${item.materialNote}` : ''}`;
      }
      showToast(`"${item.name}" 정보를 자동으로 채웠습니다!`);
    } catch (err) {
      console.warn('AI query fallback to local keywords:', err);
      const fallback = guessGarmentLocally(q);
      applyAnalyzedGarmentToForm(fallback, null, q);
      if (statusEl) {
        statusEl.className = 'ai-auto-status warn';
        statusEl.textContent = fallback.materialNote;
      }
      showToast('키워드 기반으로 기본 정보를 채웠습니다. 확인 후 저장해 주세요.');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '자동 채우기';
      }
    }
  }

  function resizeImageToDataUrl(file, maxSize = 480) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const ratio = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Detect alpha transparency (e.g., iOS cutout sticker / transparent PNG) so we preserve PNG alpha!
          let hasAlpha = false;
          const mime = String(file.type || '').toLowerCase();
          if (mime.includes('png') || mime.includes('webp') || !mime) {
            try {
              const data = ctx.getImageData(0, 0, w, h).data;
              let transparentCount = 0;
              const step = Math.max(4, Math.floor(data.length / 4 / 2000) * 4);
              for (let i = 3; i < data.length; i += step) {
                if (data[i] < 245) {
                  transparentCount++;
                  if (transparentCount >= 8) {
                    hasAlpha = true;
                    break;
                  }
                }
              }
            } catch (_) {}
          }

          if (hasAlpha) {
            // Slightly tighter cap (420px) for transparent PNG cutouts to stay fast & light
            if (Math.max(w, h) > 420) {
              const r2 = 420 / Math.max(w, h);
              const c2 = document.createElement('canvas');
              c2.width = Math.max(1, Math.round(w * r2));
              c2.height = Math.max(1, Math.round(h * r2));
              c2.getContext('2d').drawImage(canvas, 0, 0, c2.width, c2.height);
              resolve(c2.toDataURL('image/png'));
              return;
            }
            resolve(canvas.toDataURL('image/png'));
            return;
          }
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function attachPhotoBlob(blob, sourceLabel = '사진') {
    const dataUrl = await resizeImageToDataUrl(blob, 480);
    pendingPhotoDataUrl = dataUrl;
    pendingPhotoUrl = null;
    clearPhotoOffer();
    const isCutout = Visuals && Visuals.isCutoutImage ? Visuals.isCutoutImage(dataUrl) : false;
    if (!userManuallyPickedColor) {
      const detectedColor = await extractDominantGarmentColor(dataUrl);
      if (detectedColor) {
        selectModalColor(detectedColor);
        showToast(
          isCutout
            ? `✨ 투명 누끼 스티커 적용 완료! 대표 색상(${Engine.COLOR_META[detectedColor]?.label || detectedColor}) 자동 선택`
            : `${sourceLabel}에서 대표 색상(${Engine.COLOR_META[detectedColor]?.label || detectedColor})을 자동 선택했습니다.`
        );
        updatePhotoPreview();
        return;
      }
    }
    updatePhotoPreview();
    showToast(isCutout ? '✨ 투명 누끼 스티커를 붙여넣었습니다!' : `${sourceLabel}을(를) 적용했습니다.`);
  }

  function downloadJson(payload, filename) {
    const content = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindEvents() {
    document.querySelectorAll('.view-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });

    $('jumpWidgetBtn').addEventListener('click', () => switchView('widget'));
    $('headerSyncPill').addEventListener('click', () => switchView('sync'));

    // City, Custom City Manager, GPS, Refresh, Scenario
    $('citySelect').addEventListener('change', () => loadLiveWeather(false));
    $('manageCitiesBtn')?.addEventListener('click', openCityModal);
    $('closeCityModalBtn')?.addEventListener('click', closeCityModal);
    $('cityModal')?.addEventListener('click', (e) => {
      if (e.target === $('cityModal')) closeCityModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('cityModal')?.classList.contains('open')) closeCityModal();
    });

    let lastSearchHits = [];
    $('citySearchForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = ($('citySearchInput')?.value || '').trim();
      if (!q || !Providers || !Providers.searchLocations) return;
      const box = $('citySearchResults');
      const btn = $('citySearchBtn');
      btn.disabled = true;
      btn.textContent = '검색 중...';
      box.innerHTML = `<div style="font-size:0.8rem; color:var(--ink-muted);">"${escapeHtml(q)}" 지역 좌표를 찾는 중입니다...</div>`;
      try {
        lastSearchHits = await Providers.searchLocations(q);
        if (lastSearchHits.length === 0) {
          box.innerHTML = `<div style="font-size:0.8rem; color:var(--ink-muted);">검색 결과가 없습니다. 시/구/동 이름으로 다시 검색해 주세요.</div>`;
        } else {
          box.innerHTML = lastSearchHits
            .map(
              (h, idx) => `
              <div class="city-row">
                <div class="city-row-info">
                  <div class="city-row-name">${escapeHtml(h.name)}</div>
                  <div class="city-row-sub">${escapeHtml(h.sub)} (${h.lat.toFixed(3)}, ${h.lon.toFixed(3)})</div>
                </div>
                <button type="button" class="ts-button sm add-search-city-btn" data-idx="${idx}">+ 추가</button>
              </div>
            `
            )
            .join('');
        }
      } catch (err) {
        box.innerHTML = `<div style="font-size:0.8rem; color:var(--signal-bad);">지역 검색 실패: ${escapeHtml(err.message)}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = '검색';
      }
    });

    $('citySearchResults')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.add-search-city-btn');
      if (!btn) return;
      const hit = lastSearchHits[Number(btn.dataset.idx)];
      if (!hit) return;
      const customAlias = ($('cityCustomLabelInput')?.value || '').trim();
      const subText = customAlias && hit.name && !(hit.sub || '').includes(hit.name)
        ? `${hit.name}${hit.sub ? ` · ${hit.sub}` : ''}`
        : hit.sub;
      addCustomCity({
        name: customAlias || hit.name,
        sub: subText,
        lat: hit.lat,
        lon: hit.lon
      });
      closeCityModal();
    });

    $('saveGpsCityBtn')?.addEventListener('click', () => {
      // Trigger geolocation synchronously inside tap handler before DOM/async work
      const gpsPromise = requestOneShotApproxLocation();
      const btn = $('saveGpsCityBtn');
      const help = $('gpsPermissionHelp');
      if (help) help.hidden = true;
      btn.disabled = true;
      btn.textContent = 'GPS 확인 중...';
      gpsPromise
        .then(async (approx) => {
          const customLabel = ($('gpsLabelInput')?.value || '').trim();
          const kor = Providers && Providers.reverseGeocodeKorean ? await Providers.reverseGeocodeKorean(approx.lat, approx.lon) : null;
          addCustomCity({
            name: customLabel || kor?.name || '내 주변',
            sub: kor?.sub || `1회성 근사 위치 (~1km · ${approx.lat.toFixed(2)}, ${approx.lon.toFixed(2)})`,
            lat: approx.lat,
            lon: approx.lon
          });
          closeCityModal();
        })
        .catch((err) => {
          showGpsPermissionGuide(err);
          showToast(`GPS 실패(${err?.short || '제한'}) — 아래 안내 또는 [GPS 없이 현재 지역 저장]을 이용해 보세요.`);
        })
        .finally(() => {
          btn.disabled = false;
          btn.textContent = 'GPS로 현재 위치 저장';
        });
    });

    $('saveIpCityBtn')?.addEventListener('click', async () => {
      if (!Providers || !Providers.fetchApproxLocationByIp) return;
      const btn = $('saveIpCityBtn');
      btn.disabled = true;
      btn.textContent = '지역 확인 중...';
      try {
        const ipLoc = await Providers.fetchApproxLocationByIp();
        const customLabel = ($('gpsLabelInput')?.value || '').trim();
        addCustomCity({
          name: customLabel || ipLoc.name,
          sub: ipLoc.sub,
          lat: ipLoc.lat,
          lon: ipLoc.lon
        });
        closeCityModal();
      } catch (err) {
        showToast('현재 접속 지역 확인에 실패했습니다. 위 지역 검색을 이용해 주세요.');
      } finally {
        btn.disabled = false;
        btn.textContent = 'GPS 없이 현재 지역 저장';
      }
    });

    $('savedCitiesList')?.addEventListener('click', (e) => {
      const upBtn = e.target.closest('.move-city-up');
      if (upBtn) {
        const idx = Number(upBtn.dataset.idx);
        const list = getSavedCities();
        if (idx > 0 && idx < list.length) {
          [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
          wardrobe.customCities = list;
          renderCitySelect();
          renderSavedCitiesModalList();
          saveWardrobe();
        }
        return;
      }
      const downBtn = e.target.closest('.move-city-down');
      if (downBtn) {
        const idx = Number(downBtn.dataset.idx);
        const list = getSavedCities();
        if (idx >= 0 && idx < list.length - 1) {
          [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
          wardrobe.customCities = list;
          renderCitySelect();
          renderSavedCitiesModalList();
          saveWardrobe();
        }
        return;
      }
      const renameBtn = e.target.closest('.rename-city-btn');
      if (renameBtn) {
        editingCityId = renameBtn.dataset.id;
        renderSavedCitiesModalList();
        return;
      }
      const saveRenameBtn = e.target.closest('.save-city-rename-btn');
      if (saveRenameBtn) {
        const inp = $('savedCitiesList')?.querySelector('.city-rename-input');
        renameSavedCity(saveRenameBtn.dataset.id, inp ? inp.value : '');
        return;
      }
      const cancelRenameBtn = e.target.closest('.cancel-city-rename-btn');
      if (cancelRenameBtn) {
        editingCityId = null;
        renderSavedCitiesModalList();
        return;
      }
      const pickBtn = e.target.closest('.pick-city-btn');
      if (pickBtn) {
        const id = pickBtn.dataset.id;
        $('citySelect').value = id;
        closeCityModal();
        loadLiveWeather(false);
        return;
      }
      const delBtn = e.target.closest('.del-city-btn');
      if (delBtn) {
        const list = getSavedCities();
        if (list.length <= 1) {
          showToast('최소 1개 지역은 남아 있어야 합니다.');
          return;
        }
        const target = list.find((c) => c.id === delBtn.dataset.id);
        wardrobe.customCities = list.filter((c) => c.id !== delBtn.dataset.id);
        if (wardrobe.settings?.defaultCity === delBtn.dataset.id) {
          wardrobe.settings.defaultCity = wardrobe.customCities[0].id;
        }
        if (editingCityId === delBtn.dataset.id) editingCityId = null;
        renderCitySelect();
        renderSavedCitiesModalList();
        saveWardrobe();
        if (target) showToast(`"${target.name}" 지역을 삭제했습니다.`);
      }
    });

    $('savedCitiesList')?.addEventListener('keydown', (e) => {
      const inp = e.target.closest('.city-rename-input');
      if (!inp) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        renameSavedCity(inp.dataset.id, inp.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        editingCityId = null;
        renderSavedCitiesModalList();
      }
    });

    $('resetCitiesBtn')?.addEventListener('click', () => {
      wardrobe.customCities = getDefaultCitiesArray();
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.defaultCity = 'seoul';
      renderCitySelect();
      renderSavedCitiesModalList();
      saveWardrobe();
      loadLiveWeather(false);
      showToast('기본 8개 도시 목록으로 복원했습니다.');
    });

    $('refreshWeatherBtn').addEventListener('click', () => loadLiveWeather(false));
    $('gpsBtn').addEventListener('click', () => {
      // Call geolocation synchronously on tap (critical for iOS standalone PWA user gesture)
      const gpsPromise = requestOneShotApproxLocation();
      loadLiveWeather(true, gpsPromise);
    });
    $('scenarioSelect').addEventListener('change', (e) => applyScenario(e.target.value));

    // Mode group
    $('modeGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.mode = btn.dataset.mode;
      comboIndex = 0;
      saveWardrobe();
      renderAll();
    });

    // Commute timeline slot click preview
    $('commuteTimelineGrid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.commute-slot');
      if (!btn) return;
      const slotId = btn.dataset.slot;
      activeTimelineSlotId = activeTimelineSlotId === slotId ? null : slotId;
      pinnedFavoriteCombo = null;
      comboIndex = 0;
      renderAll();
    });

    $('resetTimelineSlotBtn')?.addEventListener('click', () => {
      activeTimelineSlotId = null;
      pinnedFavoriteCombo = null;
      comboIndex = 0;
      renderAll();
    });

    $('toggleCommuteEditBtn')?.addEventListener('click', () => {
      const ed = $('commuteHoursEditor');
      const btn = $('toggleCommuteEditBtn');
      if (!ed) return;
      populateCommuteHourSelects();
      ed.hidden = !ed.hidden;
      if (btn) btn.textContent = ed.hidden ? '⏱ 시간 설정' : '닫기';
    });

    $('saveCommuteHoursBtn')?.addEventListener('click', () => {
      const m = Number($('commuteMorningHour')?.value ?? 8);
      const n = Number($('commuteNoonHour')?.value ?? 14);
      const e = Number($('commuteEveningHour')?.value ?? 19);
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.commuteHours = {
        morning: Number.isFinite(m) ? m : 8,
        noon: Number.isFinite(n) ? n : 14,
        evening: Number.isFinite(e) ? e : 19
      };
      activeTimelineSlotId = null;
      if ($('commuteHoursEditor')) $('commuteHoursEditor').hidden = true;
      if ($('toggleCommuteEditBtn')) $('toggleCommuteEditBtn').textContent = '⏱ 시간 설정';
      saveWardrobe();
      renderAll();
      showToast(`출퇴근 시간을 ${String(m).padStart(2, '0')}시 · ${String(n).padStart(2, '0')}시 · ${String(e).padStart(2, '0')}시로 저장했습니다.`);
    });

    // Personal fit tuning: sensitivity slider, innerwear, strict rain filter
    $('tempSensitivityRange')?.addEventListener('input', (e) => {
      const val = Number(e.target.value) || 0;
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.tempSensitivity = val;
      pinnedFavoriteCombo = null;
      comboIndex = 0;
      if ($('tempSensitivityLabel')) $('tempSensitivityLabel').textContent = formatSensitivityLabel(val);
      renderAll();
    });
    $('tempSensitivityRange')?.addEventListener('change', () => saveWardrobe());

    $('wearInnerwearChk')?.addEventListener('change', (e) => {
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.wearInnerwear = e.target.checked;
      pinnedFavoriteCombo = null;
      comboIndex = 0;
      saveWardrobe();
      renderAll();
      showToast(e.target.checked ? '내복·히트텍 보온 (+2.5°C)을 적용했습니다.' : '내복·히트텍 보온을 해제했습니다.');
    });

    $('strictRainFilterChk')?.addEventListener('change', (e) => {
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.strictRainFilter = e.target.checked;
      pinnedFavoriteCombo = null;
      comboIndex = 0;
      saveWardrobe();
      renderAll();
      showToast(e.target.checked ? '비 오는 날 맑음 전용 옷을 완전히 제외합니다.' : '비 오는 날 감점 추천 모드로 전환했습니다.');
    });

    // Shuffle, Wear Today, Favorite & Block Combo
    $('shuffleOutfitBtn').addEventListener('click', () => {
      pinnedFavoriteCombo = null;
      if (!currentRecommendation || currentRecommendation.combos.length <= 1) {
        showToast('조건에 맞는 다른 조합이 없습니다.');
        return;
      }
      comboIndex = (comboIndex + 1) % currentRecommendation.combos.length;
      renderHomeView();
      renderWidgetInto($('inlineWidgetPreview'), 'medium', widgetTheme);
      renderWidgetInto($('iosWidgetPreview'), widgetSize, widgetTheme);
    });

    $('wearTodayBtn').addEventListener('click', () => {
      const combo = getActiveCombo();
      if (!combo) return;
      const items = [combo.outer, combo.top, combo.bottom, combo.shoes, combo.acc].filter(Boolean);
      const todayKey = Engine.formatDateKey(new Date());
      wardrobe.history = (wardrobe.history || []).filter((h) => h.date !== todayKey);
      wardrobe.history.unshift({
        date: todayKey,
        temp: Math.round(currentWeather.temp),
        style: combo.targetStyle || currentRecommendation?.targetStyle || '',
        itemIds: items.map((i) => i.id),
        names: items.map((i) => i.name)
      });
      wardrobe.history = wardrobe.history.slice(0, 180);
      saveWardrobe();
      renderHistory();
      renderClosetReport();
      renderWearFeedbackBar();
      showToast('오늘의 착용 코디로 기록했습니다.');
    });

    // Temperature Feedback Auto-Learning ("오늘 추웠어요 / 딱 좋았어요 / 더웠어요")
    $('wearFeedbackBox')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.feedback-chip');
      if (!btn || !Engine.applyWearFeedback) return;
      const fb = btn.dataset.fb;
      const todayKey = Engine.formatDateKey(new Date());
      let todayEntry = (wardrobe.history || []).find((h) => h.date === todayKey);

      if (!todayEntry) {
        const combo = getActiveCombo();
        if (!combo) {
          showToast('피드백을 기록할 추천 코디가 없습니다.');
          return;
        }
        const items = [combo.outer, combo.top, combo.bottom, combo.shoes, combo.acc].filter(Boolean);
        todayEntry = {
          date: todayKey,
          temp: Math.round(currentWeather.temp),
          style: combo.targetStyle || currentRecommendation?.targetStyle || '',
          itemIds: items.map((i) => i.id),
          names: items.map((i) => i.name)
        };
        wardrobe.history = (wardrobe.history || []).filter((h) => h.date !== todayKey);
        wardrobe.history.unshift(todayEntry);
        wardrobe.history = wardrobe.history.slice(0, 180);
      }

      const effTemp = currentRecommendation?.effTemp ?? currentWeather.feelsLike ?? currentWeather.temp;
      const learned = Engine.applyWearFeedback(wardrobe, fb, effTemp, todayEntry.itemIds);
      if (learned) {
        todayEntry.feedback = fb;
        todayEntry.feedbackSummary = learned.summary;
        // Sync sensitivity slider UI
        const sensVal = Number(wardrobe.settings?.tempSensitivity ?? 0);
        if ($('tempSensitivityRange')) $('tempSensitivityRange').value = String(sensVal);
        if ($('tempSensitivityLabel')) $('tempSensitivityLabel').textContent = formatSensitivityLabel(sensVal);
        saveWardrobe();
        renderAll();
        showToast(`자동 온도 학습 완료: ${learned.summary}`);
      }
    });

    $('favComboBtn')?.addEventListener('click', () => {
      const combo = getActiveCombo();
      if (!combo) return;
      const sig = combo.signature || Engine.buildComboSignature(combo);
      wardrobe.favorites = Array.isArray(wardrobe.favorites) ? wardrobe.favorites : [];
      const existsIdx = wardrobe.favorites.findIndex((f) => f.signature === sig);
      if (existsIdx >= 0) {
        wardrobe.favorites.splice(existsIdx, 1);
        pinnedFavoriteCombo = null;
        saveWardrobe();
        renderAll();
        showToast('최애 코디 즐겨찾기에서 해제했습니다.');
      } else {
        const slots = [combo.outer, combo.top, combo.bottom, combo.shoes].filter(Boolean);
        wardrobe.favorites.unshift({
          signature: sig,
          itemIds: {
            outer: combo.outer?.id || null,
            top: combo.top?.id || null,
            bottom: combo.bottom?.id || null,
            shoes: combo.shoes?.id || null
          },
          names: slots.map((i) => i.name),
          createdAt: new Date().toISOString()
        });
        saveWardrobe();
        renderAll();
        showToast('★ 최애 코디로 저장했습니다! 앞으로 이 조합이 우선 추천됩니다.');
      }
    });

    $('blockComboBtn')?.addEventListener('click', () => {
      const combo = getActiveCombo();
      if (!combo) return;
      const sig = combo.signature || Engine.buildComboSignature(combo);
      const slots = [combo.outer, combo.top, combo.bottom, combo.shoes].filter(Boolean);
      wardrobe.blockedCombos = Array.isArray(wardrobe.blockedCombos) ? wardrobe.blockedCombos : [];
      if (!wardrobe.blockedCombos.some((b) => b.signature === sig)) {
        wardrobe.blockedCombos.unshift({
          signature: sig,
          names: slots.map((i) => i.name),
          createdAt: new Date().toISOString()
        });
      }
      // Also remove from favorites if previously favorited
      wardrobe.favorites = (wardrobe.favorites || []).filter((f) => f.signature !== sig);
      pinnedFavoriteCombo = null;
      comboIndex = 0;
      saveWardrobe();
      renderAll();
      showToast('이 조합을 금지 목록에 추가했습니다. ([설정 · 공유]에서 언제든 해제 가능)');
    });

    $('favoritesList')?.addEventListener('click', (e) => {
      const applyBtn = e.target.closest('.apply-fav-btn');
      if (applyBtn) {
        const fav = (wardrobe.favorites || []).find((f) => f.signature === applyBtn.dataset.sig);
        if (!fav) return;
        const byId = (id) => (id ? wardrobe.items.find((i) => i.id === id) || null : null);
        pinnedFavoriteCombo = {
          signature: fav.signature,
          isFavorite: true,
          outer: byId(fav.itemIds?.outer),
          top: byId(fav.itemIds?.top),
          bottom: byId(fav.itemIds?.bottom),
          shoes: byId(fav.itemIds?.shoes),
          acc: currentRecommendation?.combos?.[0]?.acc || null,
          targetStyle: currentRecommendation?.targetStyle || '최애',
          reason: (fav.names || []).join(' + ')
        };
        renderHomeView();
        renderWidgetInto($('inlineWidgetPreview'), 'medium', widgetTheme);
        renderWidgetInto($('iosWidgetPreview'), widgetSize, widgetTheme);
        showToast('★ 선택한 최애 코디를 적용했습니다.');
        return;
      }
      const delBtn = e.target.closest('.del-fav-btn');
      if (delBtn) {
        wardrobe.favorites = (wardrobe.favorites || []).filter((f) => f.signature !== delBtn.dataset.sig);
        if (pinnedFavoriteCombo?.signature === delBtn.dataset.sig) pinnedFavoriteCombo = null;
        saveWardrobe();
        renderAll();
        showToast('최애 코디를 삭제했습니다.');
      }
    });

    $('blockedCombosList')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.unblock-btn');
      if (!btn) return;
      wardrobe.blockedCombos = (wardrobe.blockedCombos || []).filter((b) => b.signature !== btn.dataset.sig);
      saveWardrobe();
      renderAll();
      showToast('조합 금지를 해제했습니다.');
    });

    $('clearBlockedBtn')?.addEventListener('click', () => {
      if (!(wardrobe.blockedCombos || []).length) return;
      if (!confirm('금지된 코디 조합을 모두 해제할까요?')) return;
      wardrobe.blockedCombos = [];
      saveWardrobe();
      renderAll();
      showToast('금지된 조합을 모두 해제했습니다.');
    });

    // Closet sub-tabs & Wear Calendar / Report controls
    $('closetSubTabGroup')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (btn) switchClosetSubView(btn.dataset.sub);
    });

    $('calPrevMonthBtn')?.addEventListener('click', () => {
      calViewMonth--;
      if (calViewMonth < 0) { calViewMonth = 11; calViewYear--; }
      selectedCalDate = null;
      renderClosetReport();
    });

    $('calNextMonthBtn')?.addEventListener('click', () => {
      calViewMonth++;
      if (calViewMonth > 11) { calViewMonth = 0; calViewYear++; }
      selectedCalDate = null;
      renderClosetReport();
    });

    $('wearCalendarGrid')?.addEventListener('click', (e) => {
      const cell = e.target.closest('.cal-cell.has-record');
      if (!cell) return;
      selectedCalDate = selectedCalDate === cell.dataset.date ? null : cell.dataset.date;
      renderClosetReport();
    });

    $('unwornList')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.report-edit-btn');
      if (!btn) return;
      const item = wardrobe.items.find((i) => i.id === btn.dataset.id);
      if (item) openItemModal(item, btn);
    });

    // Travel Packing Planner form & checklist toggle
    $('travelPlanForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!Providers || !Providers.fetchDestinationDailyForecast) return;
      const btn = $('generateTravelBtn');
      const customQuery = ($('travelDestSearch')?.value || '').trim();
      const days = Number($('travelDaysSelect')?.value || 3);
      const mode = $('travelStyleSelect')?.value || 'casual';
      const minimizeLuggage = $('travelMinLuggageChk')?.checked !== false;

      btn.disabled = true;
      btn.textContent = '예보 분석 중...';
      try {
        let lat, lon, destName;
        if (customQuery) {
          const hits = await Providers.searchLocations(customQuery);
          if (!hits || hits.length === 0) {
            showToast(`"${customQuery}" 목적지를 찾지 못했습니다. 도시명으로 다시 입력해 주세요.`);
            return;
          }
          lat = hits[0].lat;
          lon = hits[0].lon;
          destName = hits[0].name;
        } else {
          const city = findCityById($('travelDestSelect')?.value);
          lat = city.lat;
          lon = city.lon;
          destName = city.name;
        }

        const daily = await Providers.fetchDestinationDailyForecast(lat, lon, days);
        const plan = Providers.planTravelPacking(wardrobe, daily, { mode, minimizeLuggage });
        renderTravelPlan(destName, plan);
        showToast(`${destName} ${days}일 짐 싸기 코디표를 생성했습니다!`);
      } catch (err) {
        showToast(`짐 싸기 플랜 생성 실패: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = '현지 예보로 짐 싸기 생성';
      }
    });

    $('travelPlanOutput')?.addEventListener('change', (e) => {
      const chk = e.target.closest('.pack-item-chk');
      if (!chk) return;
      chk.closest('.pack-check-row')?.classList.toggle('is-packed', chk.checked);
      const all = document.querySelectorAll('#travelChecklistRows .pack-item-chk');
      const done = [...all].filter((c) => c.checked).length;
      if ($('packProgressBadge')) $('packProgressBadge').textContent = `${done} / ${all.length} 완료`;
    });

    // Closet controls (Search, Category, Season Archive Box, Sample Cleanup)
    $('closetSearch').addEventListener('input', renderClosetGrid);
    $('categoryFilter').addEventListener('change', renderClosetGrid);
    $('seasonBoxFilter')?.addEventListener('change', renderClosetGrid);
    $('onlyAvailableChk').addEventListener('change', renderClosetGrid);

    $('autoArchiveOffSeasonBtn')?.addEventListener('click', () => {
      if (!Engine.isOffSeasonForTemp) return;
      const refTemp = currentWeather?.feelsLike ?? currentWeather?.temp ?? 15;
      let count = 0;
      wardrobe.items.forEach((it) => {
        if (it.archived !== true && Engine.isOffSeasonForTemp(it, refTemp)) {
          it.archived = true;
          count++;
        }
      });
      if (count === 0) {
        showToast(`현재 기온(${Math.round(refTemp)}°C) 기준으로 새로 숨길 비시즌 옷이 없습니다.`);
        return;
      }
      saveWardrobe();
      renderAll();
      showToast(`비시즌 옷 ${count}벌을 계절 보관함으로 숨겼습니다. (언제든 꺼낼 수 있어요)`);
    });

    $('unarchiveAllBtn')?.addEventListener('click', () => {
      let count = 0;
      wardrobe.items.forEach((it) => {
        if (it.archived === true) {
          it.archived = false;
          count++;
        }
      });
      if (count === 0) return;
      saveWardrobe();
      renderAll();
      showToast(`계절 보관함에서 ${count}벌을 모두 꺼냈습니다.`);
    });

    $('clearSamplesBtn')?.addEventListener('click', () => {
      if (!Engine.isSampleItem) return;
      const samples = wardrobe.items.filter((i) => Engine.isSampleItem(i));
      const userOwnCount = wardrobe.items.length - samples.length;
      if (samples.length === 0) return;
      const msg =
        userOwnCount > 0
          ? `기본 샘플 옷 ${samples.length}벌을 한 번에 삭제할까요?\n(직접 등록한 내 옷 ${userOwnCount}벌은 그대로 유지됩니다.)`
          : `기본 샘플 옷 ${samples.length}벌을 모두 비우고 빈 옷장에서 시작할까요?`;
      if (!confirm(msg)) return;
      wardrobe.items = wardrobe.items.filter((i) => !Engine.isSampleItem(i));
      saveWardrobe();
      renderAll();
      showToast(`샘플 옷 ${samples.length}벌을 깔끔하게 정리했습니다.`);
    });

    // Shopping Match Tester ("살까 말까 체크") events
    $('shopTestForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      renderShopMatchResult();
    });

    ['shopItemName', 'shopItemCategory', 'shopItemPattern', 'shopItemStyle', 'shopItemMinTemp', 'shopItemMaxTemp'].forEach((id) => {
      $(id)?.addEventListener('input', () => {
        if (id === 'shopItemName') {
          const val = $('shopItemName').value;
          const autoCol = detectColorFromText(val);
          if (autoCol) selectShopColor(autoCol);
          if ($('shopItemPattern') && Engine.detectPattern) {
            $('shopItemPattern').value = Engine.detectPattern({ name: val });
          }
        }
        updateShopVisualPreview();
      });
      $(id)?.addEventListener('change', updateShopVisualPreview);
    });

    $('shopPhotoInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await resizeImageToDataUrl(file, 480);
        shopPendingPhotoDataUrl = dataUrl;
        shopPendingPhotoUrl = null;
        const detCol = await extractDominantGarmentColor(dataUrl);
        if (detCol) selectShopColor(detCol);
        updateShopVisualPreview();
        await runShopAiFill({ mode: 'photo', imageBase64: dataUrl, hintText: $('shopItemName')?.value?.trim() || '' });
      } catch (_) {
        showToast('사진을 불러오지 못했습니다.');
      }
      e.target.value = '';
    });

    $('shopPastePhotoBtn')?.addEventListener('click', async () => {
      try {
        if (!navigator.clipboard || !navigator.clipboard.read) {
          showToast('이 브라우저에서는 Ctrl+V로 직접 붙여넣어 주세요.');
          return;
        }
        const items = await navigator.clipboard.read();
        for (const ci of items) {
          const imgType = ci.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await ci.getType(imgType);
            const dataUrl = await resizeImageToDataUrl(blob, 480);
            shopPendingPhotoDataUrl = dataUrl;
            shopPendingPhotoUrl = null;
            const detCol = await extractDominantGarmentColor(dataUrl);
            if (detCol) selectShopColor(detCol);
            updateShopVisualPreview();
            await runShopAiFill({ mode: 'photo', imageBase64: dataUrl, hintText: $('shopItemName')?.value?.trim() || '' });
            return;
          }
        }
        showToast('클립보드에 복사된 이미지가 없습니다.');
      } catch (_) {
        showToast('클립보드 이미지를 읽지 못했습니다. Ctrl+V를 눌러보세요.');
      }
    });

    $('shopClearPhotoBtn')?.addEventListener('click', () => {
      shopPendingPhotoDataUrl = null;
      shopPendingPhotoUrl = null;
      updateShopVisualPreview();
    });

    $('shopAiAnalyzeBtn')?.addEventListener('click', () => {
      const q = ($('shopQueryInput')?.value || '').trim();
      if (!q) {
        showToast('쇼핑몰 링크나 상품명을 입력해 주세요.');
        $('shopQueryInput')?.focus();
        return;
      }
      runShopAiFill({ mode: 'query', query: q });
    });

    $('shopTestOutput')?.addEventListener('click', async (e) => {
      const addBtn = e.target.closest('#addTestedItemToClosetBtn');
      if (!addBtn || !shopLastCandidate) return;
      addBtn.disabled = true;
      addBtn.textContent = '등록 중...';
      try {
        const id = `item-${Date.now()}`;
        const newItem = {
          id,
          name: shopLastCandidate.name,
          category: shopLastCandidate.category,
          color: shopLastCandidate.color,
          pattern: shopLastCandidate.pattern || 'solid',
          style: shopLastCandidate.style || '캐주얼',
          minTemp: shopLastCandidate.minTemp,
          maxTemp: shopLastCandidate.maxTemp,
          rainOk: true,
          available: true,
          archived: false
        };
        if (shopPendingPhotoDataUrl) {
          if (Cloud && Cloud.isConfigured()) {
            try {
              newItem.photoUrl = await Cloud.uploadGarmentPhoto(id, shopPendingPhotoDataUrl);
            } catch (_) {
              newItem.photo = shopPendingPhotoDataUrl;
            }
          } else {
            newItem.photo = shopPendingPhotoDataUrl;
          }
        } else if (shopPendingPhotoUrl) {
          newItem.photoUrl = shopPendingPhotoUrl;
        }
        wardrobe.items.unshift(newItem);
        await saveWardrobe();
        renderAll();
        switchClosetSubView('list');
        showToast(`"${newItem.name}"을(를) 내 옷장에 바로 등록했습니다!`);
      } finally {
        addBtn.disabled = false;
        addBtn.textContent = '이 옷 내 옷장에 바로 등록';
      }
    });

    $('addItemBtn').addEventListener('click', (e) => openItemModal(null, e.currentTarget));
    $('closeModalBtn').addEventListener('click', closeItemModal);
    $('cancelModalBtn').addEventListener('click', closeItemModal);
    $('itemModal').addEventListener('click', (e) => {
      if (e.target === $('itemModal')) closeItemModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('itemModal').classList.contains('open')) {
        closeItemModal();
      }
    });

    // Live SVG preview & auto color/pattern keyword detection when editing name
    $('itemName').addEventListener('input', () => {
      const val = $('itemName').value;
      if (!userManuallyPickedColor) {
        const autoCol = detectColorFromText(val);
        if (autoCol) selectModalColor(autoCol);
      }
      if (!userManuallyPickedPattern && $('itemPattern') && Engine.detectPattern) {
        $('itemPattern').value = Engine.detectPattern({ name: val });
      }
      updatePhotoPreview();
    });
    $('itemCategory').addEventListener('change', updatePhotoPreview);
    $('itemSilhouette').addEventListener('change', updatePhotoPreview);
    $('itemPattern')?.addEventListener('change', () => {
      userManuallyPickedPattern = true;
      updatePhotoPreview();
    });

    // Quick AI fill directly from typed garment name
    $('aiFillFromNameBtn')?.addEventListener('click', () => {
      const nameVal = ($('itemName')?.value || '').trim();
      if (!nameVal) {
        showToast('먼저 옷 이름을 입력해 주세요. (예: 네이비 울코트)');
        $('itemName')?.focus();
        return;
      }
      runAiQueryAnalysis(nameVal);
    });

    // Photo offer confirmation buttons (Accept / Keep Illustration)
    $('aiPhotoOfferBox')?.addEventListener('click', (e) => {
      if (e.target.closest('.accept-offer-photo-btn') && offeredPhotoCandidate) {
        if (offeredPhotoCandidate.isDataUrl) {
          pendingPhotoDataUrl = offeredPhotoCandidate.src;
          pendingPhotoUrl = null;
        } else {
          pendingPhotoUrl = offeredPhotoCandidate.src;
          pendingPhotoDataUrl = null;
        }
        clearPhotoOffer();
        updatePhotoPreview();
        showToast('상품 사진을 옷장에 추가했습니다.');
        return;
      }
      if (e.target.closest('.decline-offer-photo-btn')) {
        pendingPhotoDataUrl = null;
        pendingPhotoUrl = null;
        clearPhotoOffer();
        updatePhotoPreview();
        showToast('사진 대신 자동 옷 일러스트를 유지합니다.');
      }
    });

    // AI Smart Auto-Fill events (Photo / Care Tag & SKU / Mall URL)
    $('aiScanPhotoInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        // Higher resolution (768px) for reading small care-label / price tag text accurately
        const scanUrl = await resizeImageToDataUrl(file, 768);
        await runAiPhotoAnalysis(scanUrl);
      } catch (err) {
        showToast('사진을 불러오지 못했습니다.');
      }
      e.target.value = '';
    });

    $('aiAnalyzeCurrentPhotoBtn')?.addEventListener('click', async () => {
      if (!pendingPhotoDataUrl) return;
      await runAiPhotoAnalysis(pendingPhotoDataUrl);
    });

    $('aiQueryBtn')?.addEventListener('click', () => {
      runAiQueryAnalysis($('aiQueryInput')?.value);
    });

    $('aiQueryInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runAiQueryAnalysis($('aiQueryInput')?.value);
      }
    });

    $('itemPhotoInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await attachPhotoBlob(file, '사진');
      } catch (err) {
        showToast('사진을 불러오지 못했습니다.');
      }
    });

    // One-tap iPhone cutout sticker / clipboard image paste button
    $('pasteClipboardPhotoBtn')?.addEventListener('click', async () => {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        showToast('이 브라우저는 버튼 붙여넣기를 지원하지 않습니다. Ctrl+V로 붙여넣거나 [사진 촬영 / 선택]을 이용해 주세요.');
        return;
      }
      const btn = $('pasteClipboardPhotoBtn');
      btn.disabled = true;
      btn.textContent = '붙여넣는 중...';
      try {
        const items = await navigator.clipboard.read();
        let imgBlob = null;
        for (const item of items) {
          // Prefer PNG first so transparent iPhone cutout stickers keep full alpha!
          const preferred = item.types.find((t) => t === 'image/png') || item.types.find((t) => t.startsWith('image/'));
          if (preferred) {
            imgBlob = await item.getType(preferred);
            break;
          }
        }
        if (!imgBlob) {
          showToast('클립보드에 복사된 이미지가 없습니다. 아이폰 사진 앱에서 옷을 길게 눌러 [복사]한 뒤 다시 눌러주세요.');
        } else {
          await attachPhotoBlob(imgBlob, '클립보드 누끼 사진');
        }
      } catch (err) {
        if (err && err.name === 'NotAllowedError') {
          showToast('붙여넣기 권한이 취소되었습니다. 다시 누른 뒤 팝업에서 [붙여넣기]를 허용해 주세요.');
        } else {
          showToast('클립보드 이미지를 읽지 못했습니다. PC에서는 모달 안에서 Ctrl+V로 바로 붙여넣을 수 있습니다.');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = '📋 누끼 사진 붙여넣기';
      }
    });

    // PC Ctrl+V / native paste event inside Add/Edit Garment Modal or Shopping Match Tester
    document.addEventListener('paste', async (e) => {
      const inModal = $('itemModal')?.classList.contains('open');
      const inShop = !$('view-closet')?.hidden && closetSubView === 'shop';
      if (!inModal && !inShop) return;
      const cd = e.clipboardData;
      if (!cd || !cd.items) return;
      for (const item of cd.items) {
        if (item.type && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            try {
              if (inModal) {
                await attachPhotoBlob(blob, '클립보드 사진');
              } else {
                const dataUrl = await resizeImageToDataUrl(blob, 480);
                shopPendingPhotoDataUrl = dataUrl;
                shopPendingPhotoUrl = null;
                const detCol = await extractDominantGarmentColor(dataUrl);
                if (detCol) selectShopColor(detCol);
                updateShopVisualPreview();
                await runShopAiFill({ mode: 'photo', imageBase64: dataUrl, hintText: $('shopItemName')?.value?.trim() || '' });
              }
            } catch (_) {
              showToast('붙여넣은 사진을 처리하지 못했습니다.');
            }
          }
          break;
        }
      }
    });

    $('removePhotoBtn').addEventListener('click', () => {
      pendingPhotoDataUrl = null;
      pendingPhotoUrl = null;
      $('itemPhotoInput').value = '';
      updatePhotoPreview();
    });

    $('itemForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = $('saveItemSubmitBtn');
      const id = $('editItemId').value || `item-${Date.now()}`;
      const minT = Number($('itemMinTemp').value);
      const maxT = Number($('itemMaxTemp').value);
      const silhouetteVal = $('itemSilhouette').value;
      const patternVal = $('itemPattern')?.value || 'solid';

      const newItem = {
        id,
        name: $('itemName').value.trim(),
        category: $('itemCategory').value,
        minTemp: Math.min(minT, maxT),
        maxTemp: Math.max(minT, maxT),
        rainOk: $('itemRainOk').checked,
        color: $('itemColor').value || 'black',
        pattern: patternVal,
        style: $('itemStyle').value,
        available: $('itemAvailable').checked,
        archived: $('itemArchived') ? $('itemArchived').checked : false
      };
      if (silhouetteVal) newItem.silhouette = silhouetteVal;

      submitBtn.disabled = true;
      submitBtn.textContent = '저장 중...';

      try {
        if (pendingPhotoDataUrl) {
          if (Cloud && Cloud.isConfigured()) {
            try {
              newItem.photoUrl = await Cloud.uploadGarmentPhoto(id, pendingPhotoDataUrl);
            } catch (uploadErr) {
              console.warn('Cloud photo upload fallback:', uploadErr);
              newItem.photo = pendingPhotoDataUrl;
              showToast('사진 클라우드 업로드 실패 — 로컬에 임시 저장했습니다.');
            }
          } else {
            newItem.photo = pendingPhotoDataUrl;
          }
        } else if (pendingPhotoUrl) {
          newItem.photoUrl = pendingPhotoUrl;
        }

        const idx = wardrobe.items.findIndex((i) => i.id === id);
        if (idx >= 0) wardrobe.items[idx] = newItem;
        else wardrobe.items.unshift(newItem);

        await saveWardrobe();
        closeItemModal();
        renderAll();
        showToast(idx >= 0 ? '옷 정보를 수정했습니다.' : '새 옷을 추가했습니다.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = '옷 저장하기';
      }
    });

    $('closetGrid').addEventListener('click', (e) => {
      const archiveBtn = e.target.closest('.archive-btn');
      if (archiveBtn) {
        const item = wardrobe.items.find((i) => i.id === archiveBtn.dataset.id);
        if (item) {
          item.archived = !item.archived;
          saveWardrobe();
          renderAll();
          showToast(item.archived ? `"${item.name}"을(를) 계절 보관함으로 숨겼습니다.` : `"${item.name}"을(를) 활성 옷장으로 꺼냈습니다.`);
        }
        return;
      }
      const dupBtn = e.target.closest('.dup-btn');
      if (dupBtn) {
        const item = wardrobe.items.find((i) => i.id === dupBtn.dataset.id);
        if (item) {
          const copy = { ...item, id: `item-${Date.now()}`, name: `${item.name} (복사)` };
          delete copy.photo;
          delete copy.photoUrl;
          wardrobe.items.unshift(copy);
          saveWardrobe();
          renderAll();
          openItemModal(copy, dupBtn);
          showToast('옷을 복제했습니다. 색상과 이름을 수정해 저장하세요.');
        }
        return;
      }
      const editBtn = e.target.closest('.edit-btn');
      if (editBtn) {
        const item = wardrobe.items.find((i) => i.id === editBtn.dataset.id);
        if (item) openItemModal(item, editBtn);
        return;
      }
      const delBtn = e.target.closest('.del-btn');
      if (delBtn) {
        const item = wardrobe.items.find((i) => i.id === delBtn.dataset.id);
        if (item && confirm(`"${item.name}"을(를) 옷장에서 삭제할까요?`)) {
          wardrobe.items = wardrobe.items.filter((i) => i.id !== item.id);
          saveWardrobe();
          renderAll();
          showToast('옷을 삭제했습니다.');
        }
      }
    });

    // Weather API comparison card actions (switch source or jump to KMA key setup)
    $('weatherCompareBox')?.addEventListener('click', (e) => {
      const kmaBtn = e.target.closest('.jump-kma-btn');
      if (kmaBtn) {
        switchView('sync');
        const adv = $('advancedSettingsDetails');
        if (adv && !adv.hidden) adv.open = true;
        setTimeout(() => $('kmaApiKeyInput')?.focus(), 80);
        return;
      }
      const srcBtn = e.target.closest('.set-src-btn');
      if (srcBtn && Providers) {
        Providers.saveApiConfig({ primarySource: srcBtn.dataset.src });
        updateCloudFormUI();
        loadLiveWeather(false);
        showToast('기준 날씨 API 소스를 변경했습니다.');
      }
    });

    // Primary weather source dropdown (in main clean settings card)
    $('primaryWeatherSource')?.addEventListener('change', (e) => {
      if (!Providers) return;
      Providers.saveApiConfig({ primarySource: e.target.value });
      loadLiveWeather(false);
      showToast('날씨 기준 소스를 변경했습니다.');
    });

    // PWA 1-Second Magic Link Paste Connect
    $('applyMagicLinkBtn')?.addEventListener('click', async () => {
      const raw = ($('magicLinkPasteInput')?.value || '').trim();
      if (!raw) {
        showToast('복사한 다른 기기 연결 링크를 먼저 붙여넣어 주세요.');
        return;
      }
      try {
        const applied = Cloud.applyMagicLinkText(raw);
        if (Providers && (applied.kmaKey || applied.primarySource)) {
          Providers.saveApiConfig({
            kmaKey: applied.kmaKey || undefined,
            primarySource: applied.primarySource || undefined
          });
        }
        $('magicLinkPasteInput').value = '';
        updateCloudFormUI();
        await syncWithCloud({ silent: false, preferRemoteOnTie: true });
        if (applied.kmaKey) loadLiveWeather(false);
      } catch (err) {
        showToast(err.message);
      }
    });

    // Weather API Config Form (KMA key + Primary source)
    $('weatherApiForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!Providers) return;
      Providers.saveApiConfig({
        primarySource: $('primaryWeatherSource').value,
        kmaKey: $('kmaApiKeyInput').value
      });
      updateCloudFormUI();
      loadLiveWeather(false);
      showToast('날씨 API 설정을 저장하고 실시간 비교를 다시 불러옵니다.');
    });

    $('clearKmaKeyBtn')?.addEventListener('click', () => {
      if (!Providers) return;
      Providers.saveApiConfig({ kmaKey: '' });
      $('kmaApiKeyInput').value = '';
      updateCloudFormUI();
      loadLiveWeather(false);
      showToast('기상청 API 키를 삭제했습니다.');
    });

    $('closetGrid').addEventListener('change', (e) => {
      const toggle = e.target.closest('.avail-toggle');
      if (!toggle) return;
      const item = wardrobe.items.find((i) => i.id === toggle.dataset.id);
      if (!item) return;
      item.available = toggle.checked;
      saveWardrobe();
      renderAll();
      showToast(item.available ? `${item.name}: 착용 가능으로 변경` : `${item.name}: 세탁 중으로 제외`);
    });

    // Widget controls
    $('widgetSizeGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      widgetSize = btn.dataset.size;
      document.querySelectorAll('#widgetSizeGroup .seg-btn').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderWidgetInto($('iosWidgetPreview'), widgetSize, widgetTheme);
    });

    $('widgetThemeGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      widgetTheme = btn.dataset.theme;
      document.querySelectorAll('#widgetThemeGroup .seg-btn').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderWidgetInto($('inlineWidgetPreview'), 'medium', widgetTheme);
      renderWidgetInto($('iosWidgetPreview'), widgetSize, widgetTheme);
    });

    // Hidden 5-tap gesture on app title ("몇도룩") or Settings heading ("앱 설정 및 공유")
    let titleTapCount = 0;
    let titleTapResetTimer = null;
    const handleSecretAdminTap = () => {
      titleTapCount++;
      clearTimeout(titleTapResetTimer);
      titleTapResetTimer = setTimeout(() => {
        titleTapCount = 0;
      }, 2400);
      if (titleTapCount >= 5) {
        titleTapCount = 0;
        openAdminAuthModal();
      }
    };
    $('brandTitleTap')?.addEventListener('click', handleSecretAdminTap);
    $('settingsTitleTap')?.addEventListener('click', handleSecretAdminTap);

    $('closeAdminAuthModalBtn')?.addEventListener('click', closeAdminAuthModal);
    $('cancelAdminAuthBtn')?.addEventListener('click', closeAdminAuthModal);
    $('adminAuthModal')?.addEventListener('click', (e) => {
      if (e.target === $('adminAuthModal')) closeAdminAuthModal();
    });

    $('adminAuthForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('adminPasscodeInput');
      const statusEl = $('adminAuthStatus');
      const submitBtn = $('submitAdminAuthBtn');
      const passcode = (input?.value || '').trim();
      if (!passcode || !Cloud || !Cloud.loginAdmin) return;

      if (submitBtn) submitBtn.disabled = true;
      if (statusEl) {
        statusEl.className = 'ai-auto-status';
        statusEl.textContent = 'Supabase 서버에서 관리자 암호를 확인하는 중...';
      }

      const res = await Cloud.loginAdmin(passcode);
      if (submitBtn) submitBtn.disabled = false;

      if (res && res.ok) {
        isAdminVerified = true;
        applyShareModeUI();
        renderWeatherComparison();
        closeAdminAuthModal();
        switchView('sync');
        const adv = $('advancedSettingsDetails');
        if (adv) adv.open = true;
        showToast('관리자 서버 인증 완료 · 고급 설정이 열렸습니다.');
      } else {
        if (statusEl) {
          statusEl.className = 'ai-auto-status warn';
          statusEl.textContent = res?.error || '관리자 인증에 실패했습니다.';
        }
        input?.select();
      }
    });

    $('adminLogoutBtn')?.addEventListener('click', () => {
      if (Cloud && Cloud.clearAdminToken) Cloud.clearAdminToken();
      isAdminVerified = false;
      applyShareModeUI();
      renderWeatherComparison();
      showToast('관리자 모드를 잠갔습니다.');
    });

    // Surface Theme Toggle (Auto Weather-Adaptive Light/Dusk <-> Dimension Dark Glass)
    $('themeModeToggleBtn')?.addEventListener('click', () => {
      surfaceThemeMode = surfaceThemeMode === 'dark' ? 'auto' : 'dark';
      try {
        localStorage.setItem(SURFACE_THEME_KEY, surfaceThemeMode);
      } catch (_) {}
      renderScope();
      showToast(
        surfaceThemeMode === 'dark'
          ? 'Dimension 다크 글래스 모드로 전환했습니다.'
          : '실시간 날씨 연동 자동 대기 모드로 전환했습니다.'
      );
    });

    // Cloud Sync Form
    $('genSyncKeyBtn').addEventListener('click', () => {
      $('sbSyncKey').value = Cloud.generateSyncKey();
      showToast('새 옷장 동기화 코드를 생성했습니다.');
    });

    $('cloudConfigForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        Cloud.saveConfig({
          url: $('sbUrl').value,
          anonKey: $('sbAnonKey').value,
          syncKey: $('sbSyncKey').value
        });
        await syncWithCloud({ silent: false, preferRemoteOnTie: true });
      } catch (err) {
        showToast(err.message);
      }
    });

    $('syncNowBtn').addEventListener('click', async () => {
      if (!Cloud.isConfigured()) {
        showToast('먼저 Supabase URL, Key, 동기화 코드를 입력하고 연결해 주세요.');
        return;
      }
      await syncWithCloud({ silent: false, preferRemoteOnTie: true });
    });

    $('disconnectCloudBtn').addEventListener('click', () => {
      if (!Cloud.isConfigured()) return;
      if (!confirm('이 기기의 Supabase 클라우드 연결을 해제할까요? (클라우드 데이터는 유지됩니다)')) return;
      Cloud.clearConfig();
      $('sbUrl').value = '';
      $('sbAnonKey').value = '';
      $('sbSyncKey').value = '';
      $('cloudSyncStatus').textContent = '클라우드 연결이 해제되었습니다. 로컬 저장소 모드로 동작합니다.';
      updateCloudFormUI();
      showToast('클라우드 연결을 해제했습니다.');
    });

    $('copyMagicLinkBtn').addEventListener('click', async () => {
      const apiCfg = Providers ? Providers.loadApiConfig() : null;
      const link = Cloud.buildMagicLink(null, apiCfg);
      if (!link) return;
      if (location.protocol === 'file:') {
        showToast('로컬 file:// 주소입니다. 호스팅(GitHub/Cloudflare Pages) 후 복사하면 다른 기기에서 바로 열립니다.');
      }
      try {
        await navigator.clipboard.writeText(link);
        showToast('다른 기기 연결 링크를 복사했습니다. 노트북/아이폰에서 열거나 [1초 연결]에 붙여넣으세요.');
      } catch (_) {
        prompt('아래 링크를 복사해 다른 기기에서 여세요:', link);
      }
    });

    $('copyFriendLinkBtn')?.addEventListener('click', async () => {
      const link = Cloud.buildFriendShareLink();
      try {
        await navigator.clipboard.writeText(link);
        showToast('지인·타인 공유 링크를 복사했습니다. (내 옷장·개인 키는 포함되지 않습니다)');
      } catch (_) {
        prompt('지인에게 공유할 앱 주소:', link);
      }
    });

    $('downloadWidgetCloudBtn').addEventListener('click', () => {
      const cfgJson = Cloud.buildScriptableConfigJson();
      if (!cfgJson) return;
      downloadJson(cfgJson, 'wardrobe-cloud.json');
      showToast('wardrobe-cloud.json을 저장했습니다. iCloud Drive/Scriptable/ 폴더에 넣어주세요.');
    });

    $('copySqlBtn').addEventListener('click', async () => {
      try {
        const res = await fetch('./supabase-setup.sql');
        if (!res.ok) throw new Error('fetch failed');
        const sql = await res.text();
        await navigator.clipboard.writeText(sql);
        showToast('supabase-setup.sql 내용을 클립보드에 복사했습니다.');
      } catch (_) {
        showToast('weather-widget/supabase-setup.sql 파일을 직접 열어 복사해 주세요.');
      }
    });

    // Local Backup & Settings
    $('avoidYesterdayChk').addEventListener('change', (e) => {
      wardrobe.settings = wardrobe.settings || {};
      wardrobe.settings.avoidYesterday = e.target.checked;
      saveWardrobe();
      renderAll();
    });

    $('clearHistoryBtn').addEventListener('click', () => {
      if (!confirm('착용 기록을 모두 삭제할까요?')) return;
      wardrobe.history = [];
      saveWardrobe();
      renderAll();
      showToast('착용 기록을 비웠습니다.');
    });

    $('exportJsonBtn').addEventListener('click', () => {
      downloadJson(buildExportPayload(false), 'wardrobe.json');
      showToast('Scriptable용 wardrobe.json을 저장했습니다.');
    });

    $('exportFullJsonBtn').addEventListener('click', () => {
      downloadJson(buildExportPayload(true), 'wardrobe-full-backup.json');
      showToast('사진 포함 전체 백업 JSON을 저장했습니다.');
    });

    $('importJsonBtn').addEventListener('click', () => $('importFileInput').click());
    $('importFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || !Array.isArray(parsed.items)) throw new Error('Invalid');
        wardrobe = {
          version: 1,
          updatedAt: new Date().toISOString(),
          settings: parsed.settings || wardrobe.settings || { mode: 'auto', avoidYesterday: true, defaultCity: 'seoul' },
          history: Array.isArray(parsed.history) ? parsed.history : [],
          items: parsed.items
        };
        await saveWardrobe();
        renderAll();
        showToast(`${wardrobe.items.length}벌의 옷장을 불러왔습니다.`);
      } catch (err) {
        showToast('올바른 wardrobe.json 형식이 아닙니다.');
      }
      e.target.value = '';
    });

    $('linkFileBtn').addEventListener('click', async () => {
      if (!window.showOpenFilePicker) {
        showToast('이 브라우저에서는 직접 파일 연결을 지원하지 않습니다. Supabase 클라우드 동기화를 이용해 주세요.');
        return;
      }
      try {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'Wardrobe JSON', accept: { 'application/json': ['.json'] } }]
        });
        linkedFileHandle = handle;
        const text = await (await handle.getFile()).text();
        let parsed = null;
        if (text.trim()) {
          try {
            const candidate = JSON.parse(text);
            if (candidate && Array.isArray(candidate.items)) parsed = candidate;
          } catch (_) {
            parsed = null;
          }
        }
        if (parsed) {
          const loadFromFile = confirm(
            `선택한 파일(${handle.name})에 ${parsed.items.length}벌의 옷장이 있습니다.\n\n[확인] 파일 내용 불러오기\n[취소] 현재 브라우저 옷장(${wardrobe.items.length}벌)을 이 파일에 덮어쓰기`
          );
          if (loadFromFile) {
            wardrobe = {
              version: 1,
              updatedAt: parsed.updatedAt || new Date().toISOString(),
              settings: parsed.settings || wardrobe.settings || { mode: 'auto', avoidYesterday: true, defaultCity: 'seoul' },
              history: Array.isArray(parsed.history) ? parsed.history : [],
              items: parsed.items
            };
            await saveWardrobe(false);
            $('linkedFileStatus').textContent = `연결됨: ${handle.name} (파일에서 불러옴 · 수정 시 자동 저장)`;
            renderAll();
            showToast(`${handle.name}에서 ${wardrobe.items.length}벌을 불러와 연결했습니다.`);
            return;
          }
        }
        await writeToLinkedFile();
        renderAll();
        showToast(`현재 옷장을 ${handle.name}에 저장하고 연결했습니다.`);
      } catch (err) {
        if (err.name !== 'AbortError') showToast('파일 연결에 실패했습니다.');
      }
    });

    $('resetSampleBtn').addEventListener('click', () => {
      if (!confirm('현재 옷장을 한국 사계절 기본 샘플(27벌)로 복원할까요?')) return;
      wardrobe = JSON.parse(JSON.stringify(Engine.DEFAULT_WARDROBE));
      saveWardrobe();
      renderAll();
      showToast('기본 샘플 옷장으로 복원했습니다.');
    });

    // Auto-pull latest wardrobe when returning to the app on another device
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Cloud && Cloud.isConfigured()) {
        syncWithCloud({ silent: true, preferRemoteOnTie: false });
      }
    });
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  buildColorPalette();
  buildShopColorPalette();
  populateCommuteHourSelects();
  bindEvents();
  applyShareModeUI();
  initAdminSession();

  // Check if opened via Magic Sync Link (#sync=...)
  const appliedMagic = Cloud ? Cloud.tryApplyMagicLinkFromHash() : null;
  if (appliedMagic && Providers && (appliedMagic.kmaKey || appliedMagic.primarySource)) {
    Providers.saveApiConfig({
      kmaKey: appliedMagic.kmaKey || undefined,
      primarySource: appliedMagic.primarySource || undefined
    });
  }
  const autoConn = !appliedMagic && Cloud && Cloud.ensureAutoConnected ? Cloud.ensureAutoConnected() : { config: null, autoCreated: false };
  updateCloudFormUI();
  syncSettingsUI();

  // Support native GPS coordinate handoff from iOS Scriptable widget or iOS Shortcuts (?lat=..&lon=..&loc=..)
  const initialDirectCoords = (() => {
    try {
      const sp = new URLSearchParams(location.search);
      const lat = Number(sp.get('lat'));
      const lon = Number(sp.get('lon'));
      if (sp.has('lat') && sp.has('lon') && Number.isFinite(lat) && Number.isFinite(lon)) {
        const name = (sp.get('loc') || '').trim();
        if (history && history.replaceState) {
          history.replaceState(null, '', location.pathname + location.hash);
        }
        return { lat, lon, name };
      }
    } catch (_) {}
    return null;
  })();
  loadLiveWeather(false, null, initialDirectCoords);

  if (appliedMagic) {
    showToast('클라우드 연결 설정을 자동 적용했습니다. 최신 옷장을 불러오는 중...');
    syncWithCloud({ silent: false, preferRemoteOnTie: true });
  } else if (autoConn.autoCreated) {
    syncWithCloud({ silent: true, preferRemoteOnTie: false });
  } else if (Cloud && Cloud.isConfigured()) {
    syncWithCloud({ silent: true, preferRemoteOnTie: false });
  }

  // Keep real-time Sun & Moon sky coordinates and lunar phase fresh every minute
  setInterval(() => {
    if (!document.hidden && currentRecommendation) {
      renderScope();
      renderAstronomyCard();
    }
  }, 60000);
})();
