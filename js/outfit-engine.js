/* ============================================================================
 * Weather Closet Engine (Shared logic for Web App & Scriptable reference)
 * - Open-Meteo Weather & Air Quality API (No API key required)
 * - Korea Ministry of Environment PM10/PM2.5 mask standards
 * - Rule-based outfit recommender: temp, diurnal range, rain, style, colors, history
 * ============================================================================ */

(function (global) {
  'use strict';

  const CITIES = {
    seoul: { name: '서울', lat: 37.5665, lon: 126.9780 },
    incheon: { name: '인천', lat: 37.4563, lon: 126.7052 },
    suwon: { name: '수원', lat: 37.2636, lon: 127.0286 },
    busan: { name: '부산', lat: 35.1796, lon: 129.0756 },
    daegu: { name: '대구', lat: 35.8714, lon: 128.6014 },
    daejeon: { name: '대전', lat: 36.3504, lon: 127.3845 },
    gwangju: { name: '광주', lat: 35.1595, lon: 126.8526 },
    jeju: { name: '제주', lat: 33.4996, lon: 126.5312 }
  };

  const SCENARIOS = {
    typhoon: {
      id: 'typhoon',
      label: '태풍 · 열대성 저기압',
      city: '서울 (시뮬레이션)',
      lat: 37.5665,
      lon: 126.9780,
      temp: 22,
      feelsLike: 19,
      minTemp: 19,
      maxTemp: 24,
      weatherCode: 95,
      precipProb: 98,
      precipMm: 94.5,
      pm10: 12,
      pm25: 6,
      usAqi: 24,
      dust: 0,
      humidity: 96,
      windSpeed: 78,
      windGusts: 112,
      windDir: 165,
      pressureMsl: 982,
      uvIndex: 1.2,
      uvIndexMax: 2.4,
      dailyForecast: [
        { date: '오늘', dayLabel: '오늘', weatherCode: 95, minTemp: 19, maxTemp: 24, precipProb: 98, precipMm: 94.5, minPressure: 982, windMax: 78, gustMax: 112, uvIndexMax: 2.4 },
        { date: '내일', dayLabel: '내일', weatherCode: 63, minTemp: 18, maxTemp: 25, precipProb: 75, precipMm: 38.0, minPressure: 996, windMax: 46, gustMax: 68, uvIndexMax: 4.5 },
        { date: '+2일', dayLabel: '+2일', weatherCode: 2, minTemp: 17, maxTemp: 27, precipProb: 20, precipMm: 0, minPressure: 1009, windMax: 18, gustMax: 28, uvIndexMax: 7.2 },
        { date: '+3일', dayLabel: '+3일', weatherCode: 0, minTemp: 18, maxTemp: 28, precipProb: 10, precipMm: 0, minPressure: 1014, windMax: 12, gustMax: 19, uvIndexMax: 8.6 },
        { date: '+4일', dayLabel: '+4일', weatherCode: 1, minTemp: 19, maxTemp: 28, precipProb: 15, precipMm: 0, minPressure: 1015, windMax: 11, gustMax: 18, uvIndexMax: 8.1 }
      ]
    },
    sunset: {
      id: 'sunset',
      label: '일몰 · 노을빛',
      city: '서울 (시뮬레이션)',
      temp: 16,
      feelsLike: 15,
      minTemp: 10,
      maxTemp: 19,
      weatherCode: 1,
      forceSkyPhase: 'dusk',
      precipProb: 10,
      precipMm: 0,
      pm10: 26,
      pm25: 13,
      usAqi: 46,
      dust: 0,
      humidity: 52,
      windSpeed: 10,
      windDir: 260,
      uvIndex: 1.5,
      uvIndexMax: 4.5
    },
    clearNight: {
      id: 'clearNight',
      label: '맑은 밤 · 별빛',
      city: '서울 (시뮬레이션)',
      temp: 7,
      feelsLike: 5,
      minTemp: 4,
      maxTemp: 14,
      weatherCode: 0,
      forceSkyPhase: 'night',
      precipProb: 5,
      precipMm: 0,
      pm10: 20,
      pm25: 10,
      usAqi: 38,
      dust: 0,
      humidity: 48,
      windSpeed: 6,
      windDir: 310,
      uvIndex: 0,
      uvIndexMax: 3
    },
    fog: {
      id: 'fog',
      label: '안개 · 실안개',
      city: '서울 (시뮬레이션)',
      temp: 9,
      feelsLike: 8,
      minTemp: 6,
      maxTemp: 14,
      weatherCode: 45,
      precipProb: 20,
      precipMm: 0,
      pm10: 44,
      pm25: 22,
      usAqi: 68,
      dust: 5,
      humidity: 94,
      windSpeed: 4,
      windDir: 200,
      uvIndex: 1.2,
      uvIndexMax: 2.5
    },
    windy: {
      id: 'windy',
      label: '강풍 · 바람결',
      city: '서울 (시뮬레이션)',
      temp: 12,
      feelsLike: 8,
      minTemp: 7,
      maxTemp: 15,
      weatherCode: 2,
      precipProb: 15,
      precipMm: 0,
      pm10: 16,
      pm25: 8,
      usAqi: 32,
      dust: 0,
      humidity: 34,
      windSpeed: 32,
      windDir: 295,
      uvIndex: 4.2,
      uvIndexMax: 5.2
    },
    cold: {
      id: 'cold',
      label: '한파',
      city: '서울 (시뮬레이션)',
      temp: -6,
      feelsLike: -11,
      minTemp: -10,
      maxTemp: -2,
      weatherCode: 0,
      precipProb: 10,
      precipMm: 0,
      pm10: 28,
      pm25: 14,
      usAqi: 55,
      dust: 2,
      humidity: 42,
      windSpeed: 18,
      windDir: 330,
      uvIndex: 2,
      uvIndexMax: 2.8
    },
    rain: {
      id: 'rain',
      label: '비 오는 날',
      city: '서울 (시뮬레이션)',
      lat: 37.5665,
      lon: 126.9780,
      temp: 13,
      feelsLike: 11,
      minTemp: 10,
      maxTemp: 15,
      weatherCode: 63,
      precipProb: 85,
      precipMm: 12.4,
      pm10: 18,
      pm25: 9,
      usAqi: 38,
      dust: 0,
      humidity: 88,
      windSpeed: 14,
      windDir: 140
    },
    suddenRain: {
      id: 'suddenRain',
      label: '갑작스런 비 예보 (이상)',
      city: '서울 (시뮬레이션)',
      lat: 37.5665,
      lon: 126.9780,
      temp: 15,
      feelsLike: 13,
      minTemp: 11,
      maxTemp: 17,
      weatherCode: 61,
      precipProb: 80,
      precipMm: 9.2,
      pm10: 22,
      pm25: 11,
      usAqi: 44,
      dust: 0,
      humidity: 84,
      windSpeed: 15,
      windDir: 210,
      rainAnomalies: [
        {
          date: '오늘',
          dayIndex: 0,
          dayLabel: '오늘',
          severity: 'bad',
          prevProb: 10,
          nowProb: 80,
          jump: 70,
          nowMm: 9.2,
          firstSeenDate: '2일 전',
          message: '오늘 예보에 없던 비 예보가 갑자기 생겼습니다 (이전 10% → 현재 80%, +70%p · 9.2mm)'
        }
      ],
      dailyForecast: [
        { date: '오늘', dayLabel: '오늘', weatherCode: 61, minTemp: 11, maxTemp: 17, precipProb: 80, precipMm: 9.2, anomaly: { severity: 'bad', prevProb: 10, nowProb: 80, jump: 70 } },
        { date: '내일', dayLabel: '내일', weatherCode: 2, minTemp: 9, maxTemp: 18, precipProb: 15, precipMm: 0, anomaly: null },
        { date: '+2일', dayLabel: '+2일', weatherCode: 0, minTemp: 8, maxTemp: 19, precipProb: 5, precipMm: 0, anomaly: null },
        { date: '+3일', dayLabel: '+3일', weatherCode: 61, minTemp: 10, maxTemp: 16, precipProb: 65, precipMm: 4.5, anomaly: { severity: 'warn', prevProb: 15, nowProb: 65, jump: 50 } },
        { date: '+4일', dayLabel: '+4일', weatherCode: 1, minTemp: 9, maxTemp: 18, precipProb: 10, precipMm: 0, anomaly: null }
      ]
    },
    snow: {
      id: 'snow',
      label: '눈 오는 날',
      city: '서울 (시뮬레이션)',
      temp: -2,
      feelsLike: -6,
      minTemp: -6,
      maxTemp: 0,
      weatherCode: 73,
      precipProb: 80,
      precipMm: 5.2,
      pm10: 20,
      pm25: 10,
      usAqi: 41,
      dust: 0,
      humidity: 78,
      windSpeed: 12,
      windDir: 340
    },
    thunder: {
      id: 'thunder',
      label: '천둥번개·소나기',
      city: '서울 (시뮬레이션)',
      temp: 19,
      feelsLike: 18,
      minTemp: 16,
      maxTemp: 23,
      weatherCode: 95,
      precipProb: 95,
      precipMm: 28.5,
      pm10: 15,
      pm25: 8,
      usAqi: 32,
      dust: 0,
      humidity: 92,
      windSpeed: 26,
      windDir: 215,
      uvIndex: 2,
      uvIndexMax: 4
    },
    dust: {
      id: 'dust',
      label: '미세먼지·황사 최악',
      city: '서울 (시뮬레이션)',
      temp: 16,
      feelsLike: 15,
      minTemp: 9,
      maxTemp: 19,
      weatherCode: 2,
      precipProb: 15,
      precipMm: 0,
      pm10: 165,
      pm25: 84,
      usAqi: 176,
      dust: 138,
      humidity: 48,
      windSpeed: 11,
      windDir: 295
    },
    spring: {
      id: 'spring',
      label: '일교차 큰 봄',
      city: '서울 (시뮬레이션)',
      temp: 14,
      feelsLike: 13,
      minTemp: 4,
      maxTemp: 19,
      weatherCode: 1,
      precipProb: 20,
      precipMm: 0,
      pm10: 52,
      pm25: 26,
      usAqi: 80,
      dust: 18,
      humidity: 50,
      windSpeed: 9,
      windDir: 260,
      uvIndex: 5.5,
      uvIndexMax: 6.8
    },
    heat: {
      id: 'heat',
      label: '폭염',
      city: '서울 (시뮬레이션)',
      temp: 33,
      feelsLike: 36,
      minTemp: 26,
      maxTemp: 35,
      weatherCode: 0,
      precipProb: 35,
      precipMm: 0.4,
      pm10: 34,
      pm25: 17,
      usAqi: 61,
      dust: 3,
      humidity: 72,
      windSpeed: 6,
      windDir: 190,
      uvIndex: 9.2,
      uvIndexMax: 10.4
    }
  };

  const COLOR_META = {
    black: { label: '블랙', hex: '#1e293b', neutral: true },
    white: { label: '화이트', hex: '#f8fafc', neutral: true },
    cream: { label: '아이보리', hex: '#f5f0e1', neutral: true },
    gray: { label: '그레이', hex: '#94a3b8', neutral: true },
    charcoal: { label: '차콜', hex: '#374151', neutral: true },
    beige: { label: '베이지', hex: '#d6c3a5', neutral: true },
    navy: { label: '네이비', hex: '#1e3a5f', neutral: true },
    brown: { label: '브라운', hex: '#7c4a2d', neutral: false },
    khaki: { label: '카키', hex: '#6b705c', neutral: false },
    denim: { label: '데님', hex: '#4b6cb7', neutral: false },
    blue: { label: '블루', hex: '#3b82f6', neutral: false },
    olive: { label: '올리브', hex: '#556b2f', neutral: false },
    burgundy: { label: '버건디', hex: '#7f1d1d', neutral: false },
    green: { label: '그린', hex: '#15803d', neutral: false },
    pink: { label: '핑크', hex: '#f472b6', neutral: false }
  };

  const CATEGORY_META = {
    outer: { label: '아우터', icon: '🧥' },
    top: { label: '상의', icon: '👕' },
    bottom: { label: '하의', icon: '👖' },
    shoes: { label: '신발', icon: '👟' },
    acc: { label: '소품', icon: '🧣' }
  };

  const STYLE_OPTIONS = ['출근', '캐주얼', '포멀', '데이트', '하객', '운동', '만능'];

  const TPO_MODES = {
    auto: { label: '자동', desc: '평일 출근 · 주말 캐주얼' },
    work: { label: '출근', desc: '단정한 비즈니스·오피스' },
    casual: { label: '캐주얼', desc: '편안한 일상·주말' },
    date: { label: '데이트', desc: '깔끔하고 포인트 있는 무드' },
    wedding: { label: '하객룩', desc: '포멀·세미정장 (올화이트 회피)' },
    sport: { label: '운동', desc: '활동성 좋은 러닝·액티브' }
  };

  const SEASON_META = {
    all: { label: '사계절' },
    'spring-fall': { label: '봄·가을' },
    summer: { label: '여름' },
    winter: { label: '겨울' }
  };

  function inferItemSeason(item) {
    if (!item) return 'all';
    if (item.season && SEASON_META[item.season]) return item.season;
    const minT = Number(item.minTemp ?? 5);
    const maxT = Number(item.maxTemp ?? 22);
    if (maxT <= 11) return 'winter';
    if (minT >= 20) return 'summer';
    if (minT <= 2 && maxT >= 24) return 'all';
    if (maxT <= 16 && minT <= 0) return 'winter';
    if (minT >= 6 && maxT <= 25) return 'spring-fall';
    return 'all';
  }

  function isOffSeasonForTemp(item, refTemp) {
    if (!item) return false;
    const t = Number(refTemp ?? 15);
    const s = inferItemSeason(item);
    if (s === 'all') return false;
    if (t <= 8 && s === 'summer') return true;
    if (t >= 22 && s === 'winter') return true;
    if (t <= 6 && Number(item.minTemp ?? 0) >= 18) return true;
    if (t >= 24 && Number(item.maxTemp ?? 30) <= 10) return true;
    return false;
  }

  const PATTERN_META = {
    solid: { label: '무지', isStatement: false },
    texture: { label: '짜임·텍스처', isStatement: false },
    stripe: { label: '스트라이프', isStatement: true },
    check: { label: '체크', isStatement: true },
    graphic: { label: '그래픽·로고', isStatement: true },
    painting: { label: '페인팅·워싱', isStatement: true }
  };

  function detectPattern(item) {
    if (!item) return 'solid';
    if (item.pattern && PATTERN_META[item.pattern]) return item.pattern;
    const low = String(item.name || '').toLowerCase();
    if (/(페인팅|페인트|스플래터|타이다이|워싱|디스트로이드|브러시)/.test(low)) return 'painting';
    if (/(프린팅|프린트|그래픽|로고|레터링|타이포|나염)/.test(low)) return 'graphic';
    if (/(체크|타탄|글렌|하운드투스|깅엄|아가일)/.test(low)) return 'check';
    if (/(스트라이프|줄무늬|단가라)/.test(low)) return 'stripe';
    if (/(케이블|코듀로이|골지|트위드|부클|헤링본|와플|퀼팅)/.test(low)) return 'texture';
    return 'solid';
  }

  const DEFAULT_WARDROBE = {
    version: 1,
    updatedAt: new Date().toISOString(),
    settings: {
      mode: 'auto',
      avoidYesterday: true,
      defaultCity: 'seoul',
      tempSensitivity: 0,
      wearInnerwear: false,
      strictRainFilter: true,
      commuteHours: { morning: 8, noon: 14, evening: 19 }
    },
    favorites: [],
    blockedCombos: [],
    history: [],
    items: [
      { id: 'outer-1', name: '블랙 롱패딩', category: 'outer', minTemp: -20, maxTemp: 3, rainOk: true, color: 'black', style: '만능', available: true },
      { id: 'outer-2', name: '네이비 울코트', category: 'outer', minTemp: -2, maxTemp: 9, rainOk: false, color: 'navy', style: '출근', available: true },
      { id: 'outer-3', name: '차콜 숏패딩', category: 'outer', minTemp: -10, maxTemp: 6, rainOk: true, color: 'charcoal', style: '캐주얼', available: true },
      { id: 'outer-4', name: '베이지 트렌치코트', category: 'outer', minTemp: 10, maxTemp: 18, rainOk: true, color: 'beige', style: '출근', available: true },
      { id: 'outer-5', name: '카키 방수 바람막이', category: 'outer', minTemp: 11, maxTemp: 21, rainOk: true, color: 'khaki', style: '캐주얼', available: true },
      { id: 'outer-6', name: '네이비 블레이저', category: 'outer', minTemp: 13, maxTemp: 21, rainOk: false, color: 'navy', style: '출근', available: true },
      { id: 'outer-7', name: '그레이 가디건', category: 'outer', minTemp: 15, maxTemp: 22, rainOk: true, color: 'gray', style: '만능', available: true },
      { id: 'top-1', name: '아이보리 캐시미어 니트', category: 'top', minTemp: -15, maxTemp: 12, rainOk: true, color: 'cream', style: '출근', available: true },
      { id: 'top-2', name: '블랙 터틀넥 니트', category: 'top', minTemp: -15, maxTemp: 10, rainOk: true, color: 'black', style: '만능', available: true },
      { id: 'top-3', name: '그레이 기모 맨투맨', category: 'top', minTemp: -10, maxTemp: 14, rainOk: true, color: 'gray', style: '캐주얼', available: true },
      { id: 'top-4', name: '화이트 옥스포드 셔츠', category: 'top', minTemp: 8, maxTemp: 24, rainOk: true, color: 'white', style: '출근', available: true },
      { id: 'top-5', name: '스카이블루 스트라이프 셔츠', category: 'top', minTemp: 10, maxTemp: 25, rainOk: true, color: 'blue', style: '출근', available: true },
      { id: 'top-6', name: '네이비 긴팔 티셔츠', category: 'top', minTemp: 12, maxTemp: 22, rainOk: true, color: 'navy', style: '캐주얼', available: true },
      { id: 'top-7', name: '화이트 코튼 반팔티', category: 'top', minTemp: 22, maxTemp: 40, rainOk: true, color: 'white', style: '만능', available: true },
      { id: 'top-8', name: '린넨 반팔 셔츠', category: 'top', minTemp: 23, maxTemp: 40, rainOk: true, color: 'beige', style: '출근', available: true },
      { id: 'bottom-1', name: '차콜 울 슬랙스', category: 'bottom', minTemp: -15, maxTemp: 14, rainOk: true, color: 'charcoal', style: '출근', available: true },
      { id: 'bottom-2', name: '블랙 슬랙스', category: 'bottom', minTemp: 5, maxTemp: 26, rainOk: true, color: 'black', style: '출근', available: true },
      { id: 'bottom-3', name: '중청 스트레이트 데님', category: 'bottom', minTemp: -10, maxTemp: 24, rainOk: true, color: 'denim', style: '캐주얼', available: true },
      { id: 'bottom-4', name: '베이지 치노 팬츠', category: 'bottom', minTemp: 8, maxTemp: 26, rainOk: false, color: 'beige', style: '만능', available: true },
      { id: 'bottom-5', name: '네이비 린넨 팬츠', category: 'bottom', minTemp: 22, maxTemp: 40, rainOk: true, color: 'navy', style: '출근', available: true },
      { id: 'bottom-6', name: '블랙 나일론 반바지', category: 'bottom', minTemp: 25, maxTemp: 40, rainOk: true, color: 'black', style: '캐주얼', available: true },
      { id: 'shoes-1', name: '블랙 레더 더비슈즈', category: 'shoes', minTemp: -15, maxTemp: 26, rainOk: false, color: 'black', style: '출근', available: true },
      { id: 'shoes-2', name: '고어텍스 블랙 스니커즈', category: 'shoes', minTemp: -15, maxTemp: 35, rainOk: true, color: 'black', style: '만능', available: true },
      { id: 'shoes-3', name: '화이트 레더 스니커즈', category: 'shoes', minTemp: 5, maxTemp: 35, rainOk: false, color: 'white', style: '캐주얼', available: true },
      { id: 'shoes-4', name: '브라운 로퍼', category: 'shoes', minTemp: 8, maxTemp: 30, rainOk: false, color: 'brown', style: '출근', available: true },
      { id: 'acc-1', name: '캐시미어 그레이 머플러', category: 'acc', minTemp: -20, maxTemp: 4, rainOk: true, color: 'gray', style: '만능', available: true },
      { id: 'acc-2', name: '블랙 볼캡', category: 'acc', minTemp: 10, maxTemp: 40, rainOk: true, color: 'black', style: '캐주얼', available: true }
    ]
  };

  function getWeatherInfo(code) {
    if (code === 0) return { label: '맑음', icon: '☀️', theme: 'sunny' };
    if (code <= 2) return { label: '구름 조금', icon: '⛅', theme: 'partly' };
    if (code === 3) return { label: '흐림', icon: '☁️', theme: 'cloudy' };
    if (code === 45 || code === 48) return { label: '안개', icon: '🌫️', theme: 'cloudy' };
    if (code >= 51 && code <= 67) return { label: '비', icon: '🌧️', theme: 'rain' };
    if (code >= 71 && code <= 77) return { label: '눈', icon: '❄️', theme: 'snow' };
    if (code >= 80 && code <= 82) return { label: '소나기', icon: '🌦️', theme: 'rain' };
    if (code >= 85 && code <= 86) return { label: '눈보라', icon: '🌨️', theme: 'snow' };
    if (code >= 95) return { label: '천둥번개', icon: '⛈️', theme: 'rain' };
    return { label: '흐림', icon: '☁️', theme: 'cloudy' };
  }

  function judgeUmbrella(weather) {
    const prob = weather.precipProb || 0;
    const mm = weather.precipMm || 0;
    const isRainCode = weather.weatherCode >= 51;
    if (prob >= 60 || mm >= 2 || isRainCode) {
      return {
        needed: true,
        level: 'high',
        title: '우산 필수',
        short: '우산 꼭 챙기기',
        detail: `강수확률 ${Math.round(prob)}%`,
        icon: '☂️'
      };
    }
    if (prob >= 30 || mm > 0) {
      return {
        needed: true,
        level: 'medium',
        title: '접이식 우산',
        short: '작은 우산 권장',
        detail: `강수확률 ${Math.round(prob)}%`,
        icon: '🌂'
      };
    }
    return {
      needed: false,
      level: 'low',
      title: '우산 불필요',
      short: '우산 없어도 됨',
      detail: `강수확률 ${Math.round(prob)}%`,
      icon: '☀️'
    };
  }

  // Korea Ministry of Environment standards:
  // PM10: <=30 좋음, <=80 보통, <=150 나쁨, >150 매우나쁨
  // PM2.5: <=15 좋음, <=35 보통, <=75 나쁨, >75 매우나쁨
  function judgeMask(weather) {
    const pm10 = weather.pm10 ?? 25;
    const pm25 = weather.pm25 ?? 12;

    const g10 = pm10 > 150 ? 4 : pm10 > 80 ? 3 : pm10 > 30 ? 2 : 1;
    const g25 = pm25 > 75 ? 4 : pm25 > 35 ? 3 : pm25 > 15 ? 2 : 1;
    const grade = Math.max(g10, g25);

    if (grade === 4) {
      return {
        needed: true,
        level: 'very-bad',
        gradeText: '매우나쁨',
        title: 'KF94 필수',
        short: 'KF94 꼭 착용',
        detail: `PM10 ${Math.round(pm10)} · PM2.5 ${Math.round(pm25)}`,
        icon: '😷'
      };
    }
    if (grade === 3) {
      return {
        needed: true,
        level: 'bad',
        gradeText: '나쁨',
        title: '마스크 권장',
        short: 'KF80/94 권장',
        detail: `PM10 ${Math.round(pm10)} · PM2.5 ${Math.round(pm25)}`,
        icon: '😷'
      };
    }
    if (grade === 2) {
      return {
        needed: false,
        level: 'moderate',
        gradeText: '보통',
        title: '마스크 선택',
        short: '민감군만 착용',
        detail: `PM10 ${Math.round(pm10)} · PM2.5 ${Math.round(pm25)}`,
        icon: '🙂'
      };
    }
    return {
      needed: false,
      level: 'good',
      gradeText: '좋음',
      title: '마스크 불필요',
      short: '공기 상쾌함',
      detail: `PM10 ${Math.round(pm10)} · PM2.5 ${Math.round(pm25)}`,
      icon: '🌿'
    };
  }

  function getGeneralOutfitTip(weather) {
    const t = weather.feelsLike ?? weather.temp;
    const range = (weather.maxTemp ?? t) - (weather.minTemp ?? t);
    let base = '';
    if (t <= 4) base = '패딩·두꺼운 코트 + 목도리 완전 방한';
    else if (t <= 8) base = '울코트·히트텍·두꺼운 니트 조합';
    else if (t <= 11) base = '트렌치코트·자켓 + 니트/맨투맨';
    else if (t <= 16) base = '자켓·가디건 + 셔츠/긴팔티';
    else if (t <= 19) base = '얇은 가디건·맨투맨·긴바지';
    else if (t <= 22) base = '긴팔 셔츠·얇은 니트·슬랙스';
    else if (t <= 27) base = '반팔·얇은 셔츠·통풍 좋은 하의';
    else base = '린넨·민소매·반바지 시원한 복장';

    if (range >= 10) {
      base += ' (일교차 큼·겉옷 레이어드)';
    }
    return base;
  }

  function getTargetStyle(mode, dateObj) {
    if (mode === 'work' || mode === '출근') return '출근';
    if (mode === 'casual' || mode === '캐주얼') return '캐주얼';
    if (mode === 'date' || mode === '데이트') return '데이트';
    if (mode === 'wedding' || mode === '하객' || mode === '하객룩') return '하객';
    if (mode === 'sport' || mode === '운동') return '운동';
    const d = dateObj || new Date();
    const day = d.getDay(); // 0=Sun, 6=Sat
    return (day === 0 || day === 6) ? '캐주얼' : '출근';
  }

  function judgeEssentials(weather) {
    if (!weather) return [];
    const list = [];
    const umb = judgeUmbrella(weather);
    const msk = judgeMask(weather);
    const wind = Number(weather.windSpeed ?? 5);
    const humidity = Number(weather.humidity ?? 50);
    const feels = Number(weather.feelsLike ?? weather.temp ?? 15);
    const uv = Number(weather.uvIndexMax ?? weather.uvIndex ?? 2);
    const isRainy = umb.level === 'high' || (weather.weatherCode >= 51);

    if (umb.needed) {
      list.push({
        id: 'umbrella',
        icon: umb.icon,
        label: umb.title,
        detail: umb.detail,
        level: umb.level === 'high' ? 'bad' : 'warn'
      });
    }
    if (msk.needed) {
      list.push({
        id: 'mask',
        icon: msk.icon,
        label: msk.title,
        detail: `미세먼지 ${msk.gradeText}`,
        level: msk.level === 'very-bad' ? 'bad' : 'warn'
      });
    }
    if (!isRainy && uv >= 6) {
      list.push({
        id: 'uv',
        icon: '🕶️',
        label: '선크림 · 선글라스',
        detail: `자외선 높음 (UV ${uv.toFixed(1)})`,
        level: uv >= 8 ? 'bad' : 'warn'
      });
    } else if (!isRainy && uv >= 3.5) {
      list.push({
        id: 'uv',
        icon: '🧴',
        label: '선크림 권장',
        detail: `자외선 보통 (UV ${uv.toFixed(1)})`,
        level: 'ok'
      });
    }
    if (wind >= 22) {
      list.push({
        id: 'wind',
        icon: '💨',
        label: '강풍 주의 · 바람막이',
        detail: `풍속 ${Math.round(wind)}km/h (우산 파손 주의)`,
        level: 'warn'
      });
    } else if (wind >= 16) {
      list.push({
        id: 'wind',
        icon: '🌬️',
        label: '바람 강함',
        detail: `풍속 ${Math.round(wind)}km/h · 체감 하락`,
        level: 'ok'
      });
    }
    if (feels <= 2) {
      list.push({
        id: 'cold',
        icon: '🧤',
        label: '장갑 · 목도리 · 핫팩',
        detail: `체감 ${Math.round(feels)}°C 강추위`,
        level: feels <= -5 ? 'bad' : 'warn'
      });
    } else if (feels >= 28) {
      list.push({
        id: 'heat',
        icon: '🪭',
        label: '양산 · 물병 · 손풍기',
        detail: `체감 ${Math.round(feels)}°C 무더위`,
        level: feels >= 33 ? 'bad' : 'warn'
      });
    }
    if (humidity <= 35) {
      list.push({
        id: 'dry',
        icon: '💧',
        label: '립밤 · 핸드크림',
        detail: `습도 ${Math.round(humidity)}% 건조함`,
        level: 'ok'
      });
    }
    if (list.length === 0) {
      list.push({
        id: 'light',
        icon: '✨',
        label: '가벼운 외출 가능',
        detail: '우산·마스크·특이 소지품 불필요',
        level: 'ok'
      });
    }
    return list;
  }

  function getYesterdayIds(history) {
    if (!Array.isArray(history) || history.length === 0) return new Set();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = formatDateKey(yesterday);
    const ids = new Set();
    history.forEach((entry) => {
      if (entry.date === yStr && Array.isArray(entry.itemIds)) {
        entry.itemIds.forEach((id) => ids.add(id));
      }
    });
    return ids;
  }

  function formatDateKey(d) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function buildComboSignature(combo) {
    return [combo.outer?.id || '', combo.top?.id || '', combo.bottom?.id || '', combo.shoes?.id || ''].join('|');
  }

  function scoreItem(item, weather, targetStyle, isRainy, yesterdayIds, effTempOverride) {
    if (!item || item.available === false || item.archived === true) return -9999;

    const effTemp = effTempOverride !== undefined ? effTempOverride : (weather.feelsLike ?? weather.temp);
    let score = 50;

    // 1. Temperature fit
    if (effTemp >= item.minTemp && effTemp <= item.maxTemp) {
      const center = (item.minTemp + item.maxTemp) / 2;
      const halfSpan = Math.max(1, (item.maxTemp - item.minTemp) / 2);
      const closeness = 1 - Math.min(1, Math.abs(effTemp - center) / halfSpan);
      score += 30 + closeness * 15;
    } else {
      const dist = effTemp < item.minTemp ? item.minTemp - effTemp : effTemp - item.maxTemp;
      if (dist > 7) return -500 - dist * 10;
      score -= dist * 14;
    }

    // 2. Rain compatibility
    if (isRainy) {
      if (item.rainOk) score += 16;
      else score -= 32;
    }

    // 3. Style / TPO match
    if (targetStyle === '데이트') {
      if (item.style === '데이트') score += 22;
      else if (item.style === '포멀' || item.style === '출근' || item.style === '만능') score += 14;
      else if (item.style === '캐주얼') score += 10;
      else if (item.style === '운동') score -= 18;
    } else if (targetStyle === '하객') {
      if (item.style === '하객' || item.style === '포멀') score += 24;
      else if (item.style === '출근') score += 18;
      else if (item.style === '만능') score += 10;
      else if (item.style === '캐주얼') score -= 12;
      else if (item.style === '운동') score -= 28;
      // Wedding etiquette: avoid bright white outer/top statement if possible
      if (item.category === 'outer' && (item.color === 'white' || item.color === 'cream')) score -= 14;
      if (item.category === 'bottom' && /(반바지|쇼츠|조거)/.test(item.name || '')) score -= 24;
    } else if (targetStyle === '운동') {
      if (item.style === '운동') score += 24;
      else if (item.style === '캐주얼') score += 12;
      else if (item.style === '만능') score += 8;
      else if (item.style === '출근') score -= 14;
      else if (item.style === '포멀' || item.style === '하객') score -= 26;
      if (item.category === 'shoes' && /(스니커즈|운동화|러닝)/.test(item.name || '')) score += 14;
    } else if (item.style === targetStyle) {
      score += 18;
    } else if (item.style === '만능') {
      score += 12;
    } else if (targetStyle === '출근' && (item.style === '포멀' || item.style === '하객')) {
      score += 14;
    } else if (targetStyle === '캐주얼' && (item.style === '운동' || item.style === '데이트')) {
      score += 10;
    } else {
      score -= 8;
    }

    // 4. Avoid yesterday's worn clothes
    if (yesterdayIds && yesterdayIds.has(item.id)) {
      score -= 22;
    }

    return score;
  }

  function scoreColorHarmony(items) {
    const colors = items.filter(Boolean).map((it) => it.color || 'black');
    if (colors.length <= 1) return 10;

    let nonNeutralCount = 0;
    const uniqueNonNeutral = new Set();
    colors.forEach((c) => {
      const meta = COLOR_META[c];
      if (meta && !meta.neutral) {
        nonNeutralCount++;
        uniqueNonNeutral.add(c);
      }
    });

    let score = 0;
    // 0 or 1 accent color + neutrals is classic and harmonious
    if (uniqueNonNeutral.size <= 1) score += 14;
    else if (uniqueNonNeutral.size === 2) score += 4;
    else score -= 12;

    // Slight bonus for contrast (not all identical color)
    const uniqueAll = new Set(colors);
    if (uniqueAll.size >= 2 && uniqueAll.size <= 3) score += 8;
    if (uniqueAll.size === 1 && colors.length >= 3) score -= 4;

    // Classic nice pairings
    const has = (c) => colors.includes(c);
    if ((has('navy') && has('beige')) || (has('navy') && has('white')) || (has('navy') && has('cream'))) score += 6;
    if ((has('charcoal') && has('cream')) || (has('black') && has('white')) || (has('beige') && has('white'))) score += 6;
    if ((has('khaki') && has('black')) || (has('denim') && has('white'))) score += 5;

    return score;
  }

  function scorePatternHarmony(items) {
    const core = items.filter((it) => it && ['outer', 'top', 'bottom'].includes(it.category));
    if (core.length <= 1) return 0;
    const statements = core.filter((it) => PATTERN_META[detectPattern(it)]?.isStatement);
    if (statements.length === 0) return 6;
    if (statements.length === 1) return 10; // Clean 1-point pattern styling with solid anchors
    if (statements.length === 2) return -20; // Prevent pattern-on-pattern clash
    return -35;
  }

  function buildReason(combo, weather, targetStyle, isRainy, needsOuter, diurnalRange, meta) {
    const parts = [];
    const baseFeels = Math.round(weather.feelsLike ?? weather.temp);
    const effTemp = Math.round(meta?.effTemp ?? baseFeels);
    if (meta?.isFavorite) parts.push('★ 최애 코디');
    if (effTemp !== baseFeels) {
      parts.push(`체감 ${baseFeels}°C → 보정 ${effTemp}°C`);
    } else {
      parts.push(`체감 ${effTemp}°C`);
    }
    if (meta?.wearInnerwear) parts.push('내복 보온');
    if (diurnalRange >= 10) parts.push(`일교차 ${Math.round(diurnalRange)}°C 레이어드`);
    if (isRainy) parts.push(meta?.strictRainFilter ? '비 전용 완전 필터링' : '비 대응 우선');
    parts.push(`${targetStyle} 무드`);

    const colors = [combo.outer, combo.top, combo.bottom].filter(Boolean).map((i) => (COLOR_META[i.color]?.label || i.color));
    const uniqueColors = [...new Set(colors)];
    if (uniqueColors.length >= 2) {
      parts.push(`${uniqueColors.slice(0, 2).join('·')} 배색`);
    }
    const stmtItems = [combo.outer, combo.top, combo.bottom].filter((it) => it && PATTERN_META[detectPattern(it)]?.isStatement);
    if (stmtItems.length === 1) {
      const pLbl = PATTERN_META[detectPattern(stmtItems[0])]?.label;
      if (pLbl) parts.push(`${pLbl} 포인트`);
    }
    if (!needsOuter && !combo.outer) {
      parts.push('아우터 없이 가볍게');
    }
    return parts.join(' · ');
  }

  function recommendOutfits(wardrobeData, weather, options) {
    const opts = options || {};
    const items = (wardrobeData && Array.isArray(wardrobeData.items)) ? wardrobeData.items : [];
    const settings = (wardrobeData && wardrobeData.settings) || {};
    const mode = opts.mode || settings.mode || 'auto';
    const targetStyle = getTargetStyle(mode, opts.date);
    const avoidYesterday = opts.avoidYesterday !== undefined ? opts.avoidYesterday : (settings.avoidYesterday !== false);
    const tempSensitivity = Number(opts.tempSensitivity !== undefined ? opts.tempSensitivity : (settings.tempSensitivity ?? 0)) || 0;
    const wearInnerwear = opts.wearInnerwear !== undefined ? !!opts.wearInnerwear : !!settings.wearInnerwear;
    const strictRainFilter = opts.strictRainFilter !== undefined ? !!opts.strictRainFilter : (settings.strictRainFilter !== false);

    const yesterdayIds = avoidYesterday ? getYesterdayIds(wardrobeData && wardrobeData.history) : new Set();
    const favoriteSigs = new Set(
      ((wardrobeData && wardrobeData.favorites) || []).map((f) => f.signature).filter(Boolean)
    );
    const blockedSigs = new Set(
      ((wardrobeData && wardrobeData.blockedCombos) || []).map((b) => b.signature).filter(Boolean)
    );

    const baseFeels = weather.feelsLike ?? weather.temp;
    const effTemp = Math.round((baseFeels + tempSensitivity + (wearInnerwear ? 2.5 : 0)) * 10) / 10;
    const diurnalRange = (weather.maxTemp ?? baseFeels) - (weather.minTemp ?? baseFeels);
    const umbrella = judgeUmbrella(weather);
    const isRainy = umbrella.level === 'high' || (weather.precipProb || 0) >= 50;
    const needsOuter = effTemp <= 20 || (effTemp <= 22 && diurnalRange >= 10);

    const availableItems = items.filter((it) => it.available !== false && it.archived !== true);
    const filterByRain = (arr) => {
      if (!isRainy || !strictRainFilter) return arr;
      const rainSafe = arr.filter((it) => !!it.rainOk);
      // Safety fallback: only relax if closet has zero rain-safe items in this category
      return rainSafe.length > 0 ? rainSafe : arr;
    };

    const byCat = {
      outer: filterByRain(availableItems.filter((i) => i.category === 'outer')),
      top: filterByRain(availableItems.filter((i) => i.category === 'top')),
      bottom: filterByRain(availableItems.filter((i) => i.category === 'bottom')),
      shoes: filterByRain(availableItems.filter((i) => i.category === 'shoes')),
      acc: filterByRain(availableItems.filter((i) => i.category === 'acc'))
    };

    const rank = (arr) =>
      arr
        .map((item) => ({ item, score: scoreItem(item, weather, targetStyle, isRainy, yesterdayIds, effTemp) }))
        .filter((x) => x.score > -200)
        .sort((a, b) => b.score - a.score);

    const outers = needsOuter ? rank(byCat.outer).slice(0, 5) : [];
    const tops = rank(byCat.top).slice(0, 5);
    const bottoms = rank(byCat.bottom).slice(0, 5);
    const shoesList = rank(byCat.shoes).slice(0, 4);
    const accs = rank(byCat.acc).filter((x) => x.score >= 55).slice(0, 2);

    const outerCandidates = outers.length > 0 ? outers : [{ item: null, score: 0 }];
    const topCandidates = tops.length > 0 ? tops : [{ item: null, score: 0 }];
    const bottomCandidates = bottoms.length > 0 ? bottoms : [{ item: null, score: 0 }];
    const shoeCandidates = shoesList.length > 0 ? shoesList : [{ item: null, score: 0 }];
    const bestAcc = accs.length > 0 ? accs[0].item : null;

    const combos = [];
    for (const o of outerCandidates) {
      for (const t of topCandidates) {
        for (const b of bottomCandidates) {
          for (const s of shoeCandidates) {
            const list = [o.item, t.item, b.item, s.item].filter(Boolean);
            if (list.length === 0) continue;
            const sig = buildComboSignature({ outer: o.item, top: t.item, bottom: b.item, shoes: s.item });
            if (blockedSigs.has(sig)) continue;
            const isFavorite = favoriteSigs.has(sig);
            const harmony = scoreColorHarmony(list) + scorePatternHarmony(list);
            const favBonus = isFavorite ? 28 : 0;
            const totalScore = o.score + t.score + b.score + s.score + harmony + favBonus;
            const combo = {
              signature: sig,
              isFavorite,
              outer: o.item,
              top: t.item,
              bottom: b.item,
              shoes: s.item,
              acc: bestAcc,
              score: Math.round(totalScore),
              targetStyle,
              needsOuter,
              reason: buildReason(
                { outer: o.item, top: t.item, bottom: b.item, shoes: s.item },
                weather,
                targetStyle,
                isRainy,
                needsOuter,
                diurnalRange,
                { effTemp, wearInnerwear, strictRainFilter, isFavorite }
              )
            };
            combos.push(combo);
          }
        }
      }
    }

    combos.sort((a, b) => b.score - a.score);

    const diverse = [];
    const seen = new Set();
    for (const c of combos) {
      const key = `${c.outer?.id || ''}|${c.top?.id || ''}|${c.bottom?.id || ''}`;
      if (!seen.has(key) || c.isFavorite) {
        seen.add(key);
        diverse.push(c);
      }
      if (diverse.length >= 8) break;
    }

    return {
      targetStyle,
      needsOuter,
      isRainy,
      effTemp,
      umbrella,
      mask: judgeMask(weather),
      generalTip: getGeneralOutfitTip({ ...weather, feelsLike: effTemp }),
      combos: diverse
    };
  }

  async function fetchLiveWeather(lat, lon, cityName) {
    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum` +
      `&timezone=Asia%2FSeoul&forecast_days=1`;

    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
      `&current=pm10,pm2_5&timezone=Asia%2FSeoul`;

    const [wRes, aRes] = await Promise.all([fetch(weatherUrl), fetch(airUrl)]);
    if (!wRes.ok) throw new Error('날씨 API 응답 오류');
    const wData = await wRes.json();
    const aData = aRes.ok ? await aRes.json() : null;

    const cur = wData.current || {};
    const daily = wData.daily || {};
    const air = (aData && aData.current) || {};

    return {
      city: cityName || '현재 위치',
      temp: Math.round((cur.temperature_2m ?? 15) * 10) / 10,
      feelsLike: Math.round((cur.apparent_temperature ?? cur.temperature_2m ?? 15) * 10) / 10,
      minTemp: Math.round((daily.temperature_2m_min?.[0] ?? (cur.temperature_2m - 4)) * 10) / 10,
      maxTemp: Math.round((daily.temperature_2m_max?.[0] ?? (cur.temperature_2m + 4)) * 10) / 10,
      weatherCode: cur.weather_code ?? 0,
      precipProb: daily.precipitation_probability_max?.[0] ?? 0,
      precipMm: daily.precipitation_sum?.[0] ?? cur.precipitation ?? 0,
      pm10: air.pm10 ?? 25,
      pm25: air.pm2_5 ?? 12,
      humidity: cur.relative_humidity_2m ?? 50,
      windSpeed: cur.wind_speed_10m ?? 5,
      fetchedAt: new Date().toISOString(),
      isLive: true
    };
  }

  const SAMPLE_ITEM_IDS = new Set(DEFAULT_WARDROBE.items.map((i) => i.id));

  function isSampleItem(item) {
    return !!(item && SAMPLE_ITEM_IDS.has(item.id));
  }

  function applyWearFeedback(wardrobeData, feedbackType, effTemp, itemIds) {
    if (!wardrobeData || !Array.isArray(wardrobeData.items)) return null;
    const ids = new Set(Array.isArray(itemIds) ? itemIds : []);
    const targetItems = wardrobeData.items.filter(
      (it) => ids.has(it.id) && ['outer', 'top', 'bottom'].includes(it.category)
    );
    const changes = [];
    const curSens = Number(wardrobeData.settings?.tempSensitivity ?? 0);
    let nextSens = curSens;

    if (feedbackType === 'cold') {
      // Felt cold -> worn clothes need slightly warmer weather (+1~2°C minTemp) & nudge sensitivity -1°C
      targetItems.forEach((it) => {
        const beforeMin = Number(it.minTemp);
        const nextMin = Math.min(Number(it.maxTemp) - 2, beforeMin + 2);
        if (nextMin !== beforeMin) {
          it.minTemp = nextMin;
          changes.push(`${it.name} 최저 ${beforeMin}→${nextMin}°C`);
        }
      });
      nextSens = Math.max(-5, curSens - 1);
      if (wardrobeData.settings) wardrobeData.settings.tempSensitivity = nextSens;
    } else if (feedbackType === 'hot') {
      // Felt hot -> worn clothes get too warm earlier (-1~2°C maxTemp) & nudge sensitivity +1°C
      targetItems.forEach((it) => {
        const beforeMax = Number(it.maxTemp);
        const nextMax = Math.max(Number(it.minTemp) + 2, beforeMax - 2);
        if (nextMax !== beforeMax) {
          it.maxTemp = nextMax;
          changes.push(`${it.name} 최고 ${beforeMax}→${nextMax}°C`);
        }
      });
      nextSens = Math.min(5, curSens + 1);
      if (wardrobeData.settings) wardrobeData.settings.tempSensitivity = nextSens;
    }

    const sensChanged = nextSens !== curSens;
    const sensText = sensChanged ? `민감도 ${curSens > 0 ? `+${curSens}` : curSens}°C → ${nextSens > 0 ? `+${nextSens}` : nextSens}°C` : '';
    const summary =
      feedbackType === 'just-right'
        ? `체감 ${Math.round(effTemp)}°C에서 딱 맞음 기록 완료 (현재 기온 설정 유지)`
        : [...changes.slice(0, 3), sensText].filter(Boolean).join(' · ') || '학습 기록 완료';

    return {
      feedback: feedbackType,
      effTemp: Math.round(effTemp),
      adjustedCount: changes.length,
      sensBefore: curSens,
      sensAfter: nextSens,
      summary
    };
  }

  function evaluateShoppingCandidate(wardrobeData, rawCand) {
    const items = (wardrobeData && Array.isArray(wardrobeData.items) ? wardrobeData.items : []).filter(
      (it) => it && it.archived !== true
    );
    const cand = {
      id: '__shop_candidate__',
      name: String(rawCand.name || '새 쇼핑 후보').trim(),
      category: rawCand.category || 'top',
      color: rawCand.color || 'navy',
      pattern: rawCand.pattern || detectPattern(rawCand),
      silhouette: rawCand.silhouette || '',
      style: rawCand.style || '캐주얼',
      minTemp: Number(rawCand.minTemp ?? 10),
      maxTemp: Number(rawCand.maxTemp ?? 22),
      rainOk: rawCand.rainOk !== false,
      photo: rawCand.photo || '',
      available: true
    };

    // 1. Find similar / duplicate items in the same category
    const sameCat = items.filter((it) => it.category === cand.category);
    const similarItems = sameCat
      .map((it) => {
        let sim = 0;
        const reasons = [];
        if (it.color === cand.color) {
          sim += 38;
          reasons.push('같은 색상');
        } else if (COLOR_META[it.color]?.neutral && COLOR_META[cand.color]?.neutral) {
          sim += 12;
        }
        const candPat = detectPattern(cand);
        const itPat = detectPattern(it);
        if (itPat === candPat) {
          sim += 14;
          if (candPat !== 'solid') reasons.push('같은 패턴');
        }
        if (cand.silhouette && it.silhouette && cand.silhouette === it.silhouette) {
          sim += 24;
          reasons.push('같은 실루엣');
        } else {
          const w1 = String(cand.name || '').split(/\s+/).filter((w) => w.length >= 2);
          const overlapWord = w1.find((w) => String(it.name || '').includes(w));
          if (overlapWord) {
            sim += 18;
            reasons.push(`유사 품목(${overlapWord})`);
          }
        }
        // Temp range overlap
        const ovStart = Math.max(cand.minTemp, Number(it.minTemp ?? -10));
        const ovEnd = Math.min(cand.maxTemp, Number(it.maxTemp ?? 30));
        const union = Math.max(1, Math.max(cand.maxTemp, Number(it.maxTemp ?? 30)) - Math.min(cand.minTemp, Number(it.minTemp ?? -10)));
        const tempOv = ovEnd > ovStart ? (ovEnd - ovStart) / union : 0;
        if (tempOv >= 0.55) {
          sim += Math.round(tempOv * 24);
          reasons.push('계절·기온 겹침');
        }
        return { item: it, similarity: Math.min(100, sim), reasons };
      })
      .filter((x) => x.similarity >= 45)
      .sort((a, b) => b.similarity - a.similarity);

    // 2. Simulate outfit pairings with existing wardrobe items across candidate's temp band
    const midTemp = Math.round((cand.minTemp + cand.maxTemp) / 2);
    const compatibleInCat = (cat) =>
      items.filter((it) => {
        if (it.category !== cat) return false;
        const ovStart = Math.max(cand.minTemp - 3, Number(it.minTemp ?? -10));
        const ovEnd = Math.min(cand.maxTemp + 3, Number(it.maxTemp ?? 30));
        return ovEnd >= ovStart;
      });

    const outers = cand.category === 'outer' ? [cand] : midTemp <= 20 ? compatibleInCat('outer').slice(0, 6) : [null];
    const tops = cand.category === 'top' ? [cand] : compatibleInCat('top').slice(0, 6);
    const bottoms = cand.category === 'bottom' ? [cand] : compatibleInCat('bottom').slice(0, 6);
    const shoes = cand.category === 'shoes' ? [cand] : compatibleInCat('shoes').slice(0, 4);

    const outerPool = outers.length ? outers : [null];
    const topPool = tops.length ? tops : [null];
    const bottomPool = bottoms.length ? bottoms : [null];
    const shoePool = shoes.length ? shoes : [null];

    const matchedCombos = [];
    let totalGoodCombos = 0;

    outerPool.forEach((o) => {
      topPool.forEach((t) => {
        bottomPool.forEach((b) => {
          shoePool.forEach((s) => {
            const pieces = [o, t, b, s].filter(Boolean);
            if (pieces.length < 2) return;
            const colorScore = scoreColorHarmony(pieces);
            const patternScore = scorePatternHarmony(pieces);
            let styleBonus = 0;
            const nonCand = pieces.filter((p) => p.id !== cand.id);
            nonCand.forEach((p) => {
              if (p.style === cand.style || p.style === '만능' || cand.style === '만능') styleBonus += 8;
              else styleBonus -= 3;
            });
            const total = 60 + colorScore + patternScore + styleBonus;
            if (total >= 72) {
              totalGoodCombos++;
              matchedCombos.push({
                outer: o,
                top: t,
                bottom: b,
                shoes: s,
                score: Math.round(total),
                reason: [
                  patternScore >= 10 ? '패턴 포인트 조화' : patternScore < 0 ? '패턴 주의' : '깔끔한 밸런스',
                  colorScore >= 18 ? '배색 베스트' : '무난한 배색',
                  `${midTemp}°C 전후 착용`
                ].join(' · ')
              });
            }
          });
        });
      });
    });

    matchedCombos.sort((a, b) => b.score - a.score);
    // Diversify top 4 preview combos so we don't show nearly identical sets
    const topCombos = [];
    const seenPairs = new Set();
    for (const c of matchedCombos) {
      const key = `${c.outer?.id || ''}|${c.top?.id || ''}|${c.bottom?.id || ''}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      topCombos.push(c);
      if (topCombos.length >= 4) break;
    }

    const maxSim = similarItems[0]?.similarity || 0;
    let verdict = { level: 'ok', badge: '추천 · 활용도 높음', headline: '', advice: '' };
    if (maxSim >= 76) {
      verdict = {
        level: 'bad',
        badge: '중복 주의 · 살까 말까 재고',
        headline: `옷장에 매우 비슷한 옷이 이미 ${similarItems.length}벌 있습니다 (유사도 ${maxSim}%)`,
        advice: `기존 "${similarItems[0].item.name}"와 역할이 겹칩니다. 핏·소재가 확실히 다르거나 교체 목적이 아니라면 보류를 추천해요.`
      };
    } else if (totalGoodCombos >= 6 && maxSim < 65) {
      verdict = {
        level: 'ok',
        badge: '강력 추천 · 뽕 뽑는 아이템',
        headline: `기존 옷들과 바로 입을 수 있는 조합이 ${totalGoodCombos}가지 생깁니다`,
        advice: `옷장 중복은 적고 색상·패턴 궁합이 뛰어나 손이 자주 갈 아이템입니다.`
      };
    } else if (totalGoodCombos >= 3) {
      verdict = {
        level: 'warn',
        badge: '무난 · 취향 따라 선택',
        headline: `추천 코디 ${totalGoodCombos}가지 가능 · 유사 아이템 ${similarItems.length}벌`,
        advice: similarItems.length > 0
          ? `"${similarItems[0].item.name}"와 일부 겹치지만, 기존 옷들과 ${totalGoodCombos}가지 코디를 만들 수 있습니다.`
          : `중복 없이 무난하게 어울립니다. 자주 입는 계절 기온(${cand.minTemp}~${cand.maxTemp}°C)인지 확인해 보세요.`
      };
    } else {
      verdict = {
        level: 'warn',
        badge: '매치 부족 · 단품 주의',
        headline: `현재 옷장과 매치되는 조합이 ${totalGoodCombos}가지로 적습니다`,
        advice: `색상·패턴 또는 적정 기온이 기존 옷들과 다소 다릅니다. 함께 입을 하의/상의가 있는지 확인하세요.`
      };
    }

    return {
      candidate: cand,
      similarItems: similarItems.slice(0, 4),
      totalGoodCombos,
      topCombos,
      verdict
    };
  }

  global.WeatherClosetEngine = {
    CITIES,
    SCENARIOS,
    COLOR_META,
    CATEGORY_META,
    STYLE_OPTIONS,
    TPO_MODES,
    SEASON_META,
    PATTERN_META,
    SAMPLE_ITEM_IDS,
    isSampleItem,
    inferItemSeason,
    isOffSeasonForTemp,
    detectPattern,
    DEFAULT_WARDROBE,
    getWeatherInfo,
    judgeUmbrella,
    judgeMask,
    judgeEssentials,
    getGeneralOutfitTip,
    getTargetStyle,
    formatDateKey,
    buildComboSignature,
    recommendOutfits,
    applyWearFeedback,
    evaluateShoppingCandidate,
    fetchLiveWeather
  };
})(typeof window !== 'undefined' ? window : globalThis);
