/* ============================================================================
 * Garment Flat-Lay SVG Illustration Engine (Hybrid Visual Lookbook)
 * - Automatically detects garment silhouette from category + name (or explicit type)
 * - Dynamically colors each flat-lay illustration using COLOR_META hex values
 * - Adds subtle garment details (puffer quilting, coat lapels, shirt stripes, denim seams)
 * ============================================================================ */
(function (global) {
  'use strict';

  const SILHOUETTE_LABELS = {
    'long-padding': '롱패딩',
    'short-padding': '숏패딩',
    coat: '코트',
    trench: '트렌치코트',
    windbreaker: '바람막이/자켓',
    blazer: '블레이저',
    cardigan: '가디건',
    turtleneck: '터틀넥',
    knit: '니트/스웨터',
    sweatshirt: '맨투맨/후드',
    shirt: '긴팔 셔츠',
    'short-shirt': '반팔 셔츠',
    'long-sleeve': '긴팔 티',
    tshirt: '반팔 티',
    slacks: '슬랙스',
    denim: '데님/청바지',
    chino: '치노/면바지',
    shorts: '반바지',
    derby: '더비/구두',
    loafer: '로퍼',
    boots: '부츠',
    sneakers: '스니커즈',
    scarf: '머플러/스카프',
    cap: '볼캡/모자',
    bag: '가방'
  };

  function detectSilhouette(item) {
    if (!item) return 'tshirt';
    if (item.silhouette && SILHOUETTE_LABELS[item.silhouette]) return item.silhouette;

    const name = String(item.name || '').toLowerCase();
    const cat = item.category || 'top';

    if (cat === 'outer') {
      if (name.includes('롱패딩') || (name.includes('롱') && name.includes('패딩'))) return 'long-padding';
      if (name.includes('패딩') || name.includes('다운') || name.includes('푸퍼')) return 'short-padding';
      if (name.includes('트렌치')) return 'trench';
      if (name.includes('블레이저') || name.includes('수트') || name.includes('재킷')) return 'blazer';
      if (name.includes('가디건') || name.includes('카디건')) return 'cardigan';
      if (name.includes('바람막이') || name.includes('아노락') || name.includes('점퍼') || name.includes('자켓') || name.includes('블루종') || name.includes('야상')) return 'windbreaker';
      return 'coat';
    }

    if (cat === 'top') {
      if (name.includes('터틀넥') || name.includes('목폴라') || name.includes('폴라')) return 'turtleneck';
      if (name.includes('반팔') && (name.includes('셔츠') || name.includes('남방'))) return 'short-shirt';
      if (name.includes('셔츠') || name.includes('남방') || name.includes('블라우스')) return 'shirt';
      if (name.includes('니트') || name.includes('스웨터') || name.includes('캐시미어')) return 'knit';
      if (name.includes('맨투맨') || name.includes('후드') || name.includes('스웻')) return 'sweatshirt';
      if (name.includes('긴팔') || name.includes('롱슬리브')) return 'long-sleeve';
      if (name.includes('반팔') || name.includes('티셔츠') || name.includes('티')) return 'tshirt';
      return 'knit';
    }

    if (cat === 'bottom') {
      if (name.includes('반바지') || name.includes('쇼츠') || name.includes('버뮤다')) return 'shorts';
      if (name.includes('데님') || name.includes('청바지') || name.includes('진')) return 'denim';
      if (name.includes('치노') || name.includes('면바지') || name.includes('코튼') || name.includes('카고')) return 'chino';
      return 'slacks';
    }

    if (cat === 'shoes') {
      if (name.includes('로퍼')) return 'loafer';
      if (name.includes('부츠') || name.includes('첼시') || name.includes('워커')) return 'boots';
      if (name.includes('더비') || name.includes('구두') || name.includes('옥스포드') || name.includes('몽크')) return 'derby';
      return 'sneakers';
    }

    if (cat === 'acc') {
      if (name.includes('캡') || name.includes('모자') || name.includes('비니') || name.includes('버킷')) return 'cap';
      if (name.includes('가방') || name.includes('백') || name.includes('토트')) return 'bag';
      return 'scarf';
    }

    return 'tshirt';
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#475569').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return { r: 71, g: 85, b: 105 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  function mixHex(hex, targetHex, weight) {
    const a = hexToRgb(hex);
    const b = hexToRgb(targetHex);
    return rgbToHex(
      a.r + (b.r - a.r) * weight,
      a.g + (b.g - a.g) * weight,
      a.b + (b.b - a.b) * weight
    );
  }

  function getLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function getPalette(hex) {
    const lum = getLuminance(hex);
    const isDark = lum < 0.34;
    const isLight = lum > 0.78;
    const fill = hex;
    const shade = isDark ? mixHex(hex, '#000000', 0.28) : mixHex(hex, '#000000', 0.14);
    const inner = isDark ? mixHex(hex, '#ffffff', 0.12) : mixHex(hex, '#000000', 0.22);
    const stroke = isLight ? '#7c8590' : isDark ? '#11161d' : mixHex(hex, '#000000', 0.38);
    const detail = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.28)';
    const highlight = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.45)';
    const button = isDark ? '#cbd5e1' : '#334155';
    return { fill, shade, inner, stroke, detail, highlight, button, isDark, isLight };
  }

  function getGarmentHex(item) {
    const engineMeta = global.WeatherClosetEngine?.COLOR_META;
    const hex = engineMeta?.[item?.color]?.hex;
    return hex || '#475569';
  }

  function buildBodyMarkup(type, p, item) {
    const name = String(item?.name || '').toLowerCase();
    const isStriped = name.includes('스트라이프') || name.includes('줄무늬');

    switch (type) {
      case 'long-padding':
        return `
          <path d="M42 15 L52 19 L60 22 L68 19 L78 15 L99 28 L108 72 L95 75 L88 45 L88 106 L32 106 L32 45 L25 75 L12 72 L21 28 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M44 15 Q60 26 76 15 L73 10 Q60 15 47 10 Z" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <line x1="60" y1="21" x2="60" y2="106" stroke="${p.detail}" stroke-width="2"/>
          <line x1="33" y1="38" x2="87" y2="38" stroke="${p.detail}" stroke-width="1.5"/>
          <line x1="33" y1="54" x2="87" y2="54" stroke="${p.detail}" stroke-width="1.5"/>
          <line x1="33" y1="70" x2="87" y2="70" stroke="${p.detail}" stroke-width="1.5"/>
          <line x1="33" y1="86" x2="87" y2="86" stroke="${p.detail}" stroke-width="1.5"/>
          <line x1="18" y1="44" x2="29" y2="46" stroke="${p.detail}" stroke-width="1.4"/>
          <line x1="15" y1="58" x2="27" y2="60" stroke="${p.detail}" stroke-width="1.4"/>
          <line x1="91" y1="46" x2="102" y2="44" stroke="${p.detail}" stroke-width="1.4"/>
          <line x1="93" y1="60" x2="105" y2="58" stroke="${p.detail}" stroke-width="1.4"/>
        `;

      case 'short-padding':
        return `
          <path d="M42 20 L60 27 L78 20 L100 32 L109 74 L95 77 L88 49 L88 92 L32 92 L32 49 L25 77 L11 74 L20 32 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M44 20 Q60 30 76 20 L73 14 Q60 19 47 14 Z" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <line x1="60" y1="26" x2="60" y2="92" stroke="${p.detail}" stroke-width="2"/>
          <line x1="33" y1="44" x2="87" y2="44" stroke="${p.detail}" stroke-width="1.6"/>
          <line x1="33" y1="60" x2="87" y2="60" stroke="${p.detail}" stroke-width="1.6"/>
          <line x1="33" y1="76" x2="87" y2="76" stroke="${p.detail}" stroke-width="1.6"/>
          <line x1="17" y1="48" x2="29" y2="50" stroke="${p.detail}" stroke-width="1.4"/>
          <line x1="91" y1="50" x2="103" y2="48" stroke="${p.detail}" stroke-width="1.4"/>
        `;

      case 'coat':
        return `
          <path d="M44 16 L60 22 L76 16 L97 27 L106 74 L94 76 L87 46 L89 105 L31 105 L33 46 L26 76 L14 74 L23 27 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <polygon points="44,16 60,44 48,46 39,26" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
          <polygon points="76,16 60,44 72,46 81,26" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
          <line x1="60" y1="44" x2="60" y2="105" stroke="${p.detail}" stroke-width="1.6"/>
          <circle cx="55" cy="56" r="2.2" fill="${p.button}"/>
          <circle cx="55" cy="69" r="2.2" fill="${p.button}"/>
          <line x1="38" y1="74" x2="50" y2="74" stroke="${p.detail}" stroke-width="1.8" stroke-linecap="round"/>
          <line x1="70" y1="74" x2="82" y2="74" stroke="${p.detail}" stroke-width="1.8" stroke-linecap="round"/>
        `;

      case 'trench':
        return `
          <path d="M44 16 L60 22 L76 16 L97 27 L106 74 L94 76 L87 46 L91 105 L29 105 L33 46 L26 76 L14 74 L23 27 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <polygon points="44,16 60,42 46,43 38,24" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
          <polygon points="76,16 60,42 74,43 82,24" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
          <rect x="31" y="61" width="58" height="6" rx="2" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.4"/>
          <rect x="55" y="60" width="10" height="8" rx="1.5" fill="none" stroke="${p.button}" stroke-width="1.7"/>
          <circle cx="52" cy="49" r="2" fill="${p.button}"/>
          <circle cx="68" cy="49" r="2" fill="${p.button}"/>
          <circle cx="52" cy="75" r="2" fill="${p.button}"/>
          <circle cx="68" cy="75" r="2" fill="${p.button}"/>
        `;

      case 'windbreaker':
        return `
          <path d="M43 22 L60 27 L77 22 L98 33 L107 75 L94 78 L87 50 L87 94 L33 94 L33 50 L26 78 L13 75 L22 33 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M45 22 C45 11, 75 11, 75 22 Z" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.7"/>
          <line x1="60" y1="27" x2="60" y2="94" stroke="${p.detail}" stroke-width="2"/>
          <path d="M33 48 Q60 54 87 48" fill="none" stroke="${p.detail}" stroke-width="1.5"/>
          <line x1="40" y1="68" x2="46" y2="80" stroke="${p.detail}" stroke-width="1.8" stroke-linecap="round"/>
          <line x1="80" y1="68" x2="74" y2="80" stroke="${p.detail}" stroke-width="1.8" stroke-linecap="round"/>
        `;

      case 'blazer':
        return `
          <path d="M44 19 L60 26 L76 19 L97 30 L105 76 L93 78 L87 48 L87 95 L63 95 L60 88 L57 95 L33 95 L33 48 L27 78 L15 76 L23 30 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <polygon points="44,19 60,52 48,50 40,28" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
          <polygon points="76,19 60,52 72,50 80,28" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
          <circle cx="60" cy="60" r="2.2" fill="${p.button}"/>
          <circle cx="60" cy="72" r="2.2" fill="${p.button}"/>
          <line x1="70" y1="45" x2="80" y2="45" stroke="${p.detail}" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="39" y1="76" x2="51" y2="76" stroke="${p.detail}" stroke-width="1.7" stroke-linecap="round"/>
          <line x1="69" y1="76" x2="81" y2="76" stroke="${p.detail}" stroke-width="1.7" stroke-linecap="round"/>
        `;

      case 'cardigan':
        return `
          <path d="M44 20 L60 48 L76 20 L97 31 L105 77 L93 79 L87 50 L87 94 L33 94 L33 50 L27 79 L15 77 L23 31 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <line x1="60" y1="48" x2="60" y2="94" stroke="${p.detail}" stroke-width="1.8"/>
          <circle cx="56" cy="56" r="2" fill="${p.button}"/>
          <circle cx="56" cy="68" r="2" fill="${p.button}"/>
          <circle cx="56" cy="80" r="2" fill="${p.button}"/>
          <rect x="33" y="88" width="54" height="6" fill="${p.shade}" opacity="0.5"/>
        `;

      case 'turtleneck':
        return `
          <path d="M47 13 L73 13 L74 25 L97 34 L106 79 L93 81 L87 51 L87 96 L33 96 L33 51 L27 81 L14 79 L23 34 L46 25 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="46" y="13" width="28" height="12" rx="3" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6"/>
          <line x1="52" y1="14" x2="52" y2="24" stroke="${p.detail}" stroke-width="1.2"/>
          <line x1="60" y1="14" x2="60" y2="24" stroke="${p.detail}" stroke-width="1.2"/>
          <line x1="68" y1="14" x2="68" y2="24" stroke="${p.detail}" stroke-width="1.2"/>
          <rect x="33" y="89" width="54" height="7" fill="${p.shade}" opacity="0.55"/>
        `;

      case 'knit':
        return `
          <path d="M44 21 Q60 31 76 21 L97 32 L106 78 L93 80 L87 50 L87 95 L33 95 L33 50 L27 80 L14 78 L23 32 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M45 22 Q60 33 75 22" fill="none" stroke="${p.detail}" stroke-width="3.2" stroke-linecap="round"/>
          <line x1="40" y1="46" x2="80" y2="46" stroke="${p.highlight}" stroke-width="1.2" stroke-dasharray="3 4"/>
          <line x1="40" y1="62" x2="80" y2="62" stroke="${p.highlight}" stroke-width="1.2" stroke-dasharray="3 4"/>
          <rect x="33" y="88" width="54" height="7" fill="${p.shade}" opacity="0.55"/>
        `;

      case 'sweatshirt':
        return `
          <path d="M43 21 Q60 30 77 21 L98 33 L107 79 L93 81 L87 51 L87 95 L33 95 L33 51 L27 81 L13 79 L22 33 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M45 22 Q60 32 75 22" fill="none" stroke="${p.detail}" stroke-width="2.5"/>
          <polygon points="54,28 66,28 60,36" fill="${p.shade}" opacity="0.7" stroke="${p.detail}" stroke-width="1.1"/>
          <rect x="33" y="88" width="54" height="7" fill="${p.shade}" opacity="0.6"/>
        `;

      case 'shirt':
      case 'short-shirt': {
        const isShort = type === 'short-shirt';
        const bodyPath = isShort
          ? 'M45 19 L60 25 L75 19 L96 31 L104 54 L88 59 L84 46 L84 96 L36 96 L36 46 L32 59 L16 54 L24 31 Z'
          : 'M45 19 L60 25 L75 19 L97 30 L105 78 L93 80 L86 49 L86 96 L34 96 L34 49 L27 80 L15 78 L23 30 Z';
        const stripes = isStriped
          ? `<g opacity="0.28" stroke="${p.isDark ? '#ffffff' : '#1e3a5f'}" stroke-width="1.6">
              <line x1="42" y1="30" x2="42" y2="95"/><line x1="50" y1="30" x2="50" y2="95"/>
              <line x1="70" y1="30" x2="70" y2="95"/><line x1="78" y1="30" x2="78" y2="95"/>
            </g>`
          : '';
        return `
          <path d="${bodyPath}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          ${stripes}
          <polygon points="45,19 60,29 51,36 42,25" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.4" stroke-linejoin="round"/>
          <polygon points="75,19 60,29 69,36 78,25" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.4" stroke-linejoin="round"/>
          <line x1="60" y1="29" x2="60" y2="96" stroke="${p.detail}" stroke-width="1.5"/>
          <circle cx="60" cy="43" r="1.6" fill="${p.button}"/>
          <circle cx="60" cy="56" r="1.6" fill="${p.button}"/>
          <circle cx="60" cy="69" r="1.6" fill="${p.button}"/>
          <circle cx="60" cy="82" r="1.6" fill="${p.button}"/>
          <rect x="68" y="44" width="12" height="13" rx="1.5" fill="none" stroke="${p.detail}" stroke-width="1.4"/>
        `;
      }

      case 'long-sleeve':
        return `
          <path d="M45 21 Q60 31 75 21 L96 32 L105 78 L93 80 L86 49 L86 95 L34 95 L34 49 L27 80 L15 78 L24 32 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M46 22 Q60 32 74 22" fill="none" stroke="${p.detail}" stroke-width="2.2"/>
        `;

      case 'tshirt':
        return `
          <path d="M45 21 Q60 32 75 21 L96 32 L105 55 L89 60 L84 47 L84 96 L36 96 L36 47 L31 60 L15 55 L24 32 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M46 22 Q60 33 74 22" fill="none" stroke="${p.detail}" stroke-width="2.4"/>
          <line x1="36" y1="90" x2="84" y2="90" stroke="${p.detail}" stroke-width="1.2"/>
        `;

      case 'slacks':
        return `
          <path d="M35 16 L85 16 L89 104 L65 104 L60 48 L55 104 L31 104 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="35" y="16" width="50" height="8" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6"/>
          <line x1="60" y1="24" x2="60" y2="43" stroke="${p.detail}" stroke-width="1.6"/>
          <line x1="45" y1="36" x2="43" y2="98" stroke="${p.highlight}" stroke-width="1.4"/>
          <line x1="75" y1="36" x2="77" y2="98" stroke="${p.highlight}" stroke-width="1.4"/>
        `;

      case 'denim':
        return `
          <path d="M35 16 L85 16 L89 104 L65 104 L60 47 L55 104 L31 104 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="35" y="16" width="50" height="8" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6"/>
          <circle cx="60" cy="20" r="2" fill="#d97706"/>
          <path d="M36 28 Q46 34 49 24" fill="none" stroke="#f59e0b" stroke-width="1.4" opacity="0.8"/>
          <path d="M84 28 Q74 34 71 24" fill="none" stroke="#f59e0b" stroke-width="1.4" opacity="0.8"/>
          <line x1="60" y1="24" x2="60" y2="44" stroke="#f59e0b" stroke-width="1.4" opacity="0.75"/>
          <line x1="33" y1="98" x2="55" y2="98" stroke="#f59e0b" stroke-width="1.3" opacity="0.7"/>
          <line x1="65" y1="98" x2="87" y2="98" stroke="#f59e0b" stroke-width="1.3" opacity="0.7"/>
        `;

      case 'chino':
        return `
          <path d="M35 16 L85 16 L88 104 L65 104 L60 48 L55 104 L32 104 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="35" y="16" width="50" height="8" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6"/>
          <line x1="40" y1="26" x2="36" y2="40" stroke="${p.detail}" stroke-width="1.6"/>
          <line x1="80" y1="26" x2="84" y2="40" stroke="${p.detail}" stroke-width="1.6"/>
          <line x1="60" y1="24" x2="60" y2="44" stroke="${p.detail}" stroke-width="1.5"/>
        `;

      case 'shorts':
        return `
          <path d="M32 24 L88 24 L94 84 L64 84 L60 58 L56 84 L26 84 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="32" y="24" width="56" height="9" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6"/>
          <line x1="56" y1="33" x2="54" y2="42" stroke="${p.highlight}" stroke-width="1.7" stroke-linecap="round"/>
          <line x1="64" y1="33" x2="66" y2="42" stroke="${p.highlight}" stroke-width="1.7" stroke-linecap="round"/>
        `;

      case 'derby':
        return `
          <path d="M22 68 L24 44 L44 44 C52 55 68 58 92 64 C101 66 105 74 102 80 L22 80 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M22 79 L102 79 L102 86 L46 86 L46 83 L38 83 L38 86 L22 86 Z" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6" stroke-linejoin="round"/>
          <line x1="50" y1="53" x2="62" y2="57" stroke="${p.detail}" stroke-width="2" stroke-linecap="round"/>
          <line x1="53" y1="58" x2="65" y2="61" stroke="${p.detail}" stroke-width="2" stroke-linecap="round"/>
        `;

      case 'loafer':
        return `
          <path d="M22 68 L25 48 C34 54 44 54 52 50 C62 56 76 60 95 65 C103 67 105 75 101 80 L22 80 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M51 54 L65 59 L62 67 L48 63 Z" fill="${p.shade}" stroke="${p.detail}" stroke-width="1.4" stroke-linejoin="round"/>
          <path d="M22 79 L101 79 L101 85 L44 85 L44 82 L36 82 L36 85 L22 85 Z" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6" stroke-linejoin="round"/>
        `;

      case 'boots':
        return `
          <path d="M26 24 L54 24 L56 54 C66 58 80 62 95 66 C103 68 104 76 100 81 L26 81 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="33" y="34" width="14" height="24" rx="5" fill="${p.shade}" stroke="${p.detail}" stroke-width="1.3"/>
          <rect x="26" y="80" width="75" height="8" rx="2" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.6"/>
        `;

      case 'sneakers':
        return `
          <path d="M20 71 L24 46 C32 52 40 52 46 45 L62 57 C74 60 88 61 98 67 C103 70 104 76 100 79 L20 79 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <rect x="19" y="77" width="83" height="9" rx="4" fill="${p.isLight ? '#e2e8f0' : '#f8fafc'}" stroke="${p.stroke}" stroke-width="1.6"/>
          <line x1="50" y1="53" x2="58" y2="50" stroke="${p.detail}" stroke-width="2" stroke-linecap="round"/>
          <line x1="56" y1="57" x2="64" y2="54" stroke="${p.detail}" stroke-width="2" stroke-linecap="round"/>
          <line x1="63" y1="61" x2="71" y2="58" stroke="${p.detail}" stroke-width="2" stroke-linecap="round"/>
          <path d="M32 69 Q54 64 76 72" fill="none" stroke="${p.highlight}" stroke-width="2"/>
        `;

      case 'scarf':
        return `
          <rect x="30" y="24" width="60" height="22" rx="11" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2"/>
          <path d="M36 42 L56 42 L56 92 L36 92 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M64 42 L84 42 L84 82 L64 82 Z" fill="${p.shade}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <line x1="39" y1="92" x2="39" y2="102" stroke="${p.stroke}" stroke-width="2" stroke-linecap="round"/>
          <line x1="46" y1="92" x2="46" y2="102" stroke="${p.stroke}" stroke-width="2" stroke-linecap="round"/>
          <line x1="53" y1="92" x2="53" y2="102" stroke="${p.stroke}" stroke-width="2" stroke-linecap="round"/>
          <line x1="68" y1="82" x2="68" y2="91" stroke="${p.stroke}" stroke-width="2" stroke-linecap="round"/>
          <line x1="74" y1="82" x2="74" y2="91" stroke="${p.stroke}" stroke-width="2" stroke-linecap="round"/>
          <line x1="80" y1="82" x2="80" y2="91" stroke="${p.stroke}" stroke-width="2" stroke-linecap="round"/>
        `;

      case 'cap':
        return `
          <path d="M22 68 C22 38, 42 26, 62 26 C82 26, 94 40, 94 66 Z" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M22 67 C48 64, 80 65, 108 75 C94 81, 60 80, 22 72 Z" fill="${p.shade}" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>
          <circle cx="59" cy="25" r="3" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.5"/>
          <path d="M59 27 C55 42, 54 55, 54 66" fill="none" stroke="${p.detail}" stroke-width="1.5"/>
        `;

      case 'bag':
      default:
        return `
          <path d="M44 38 C44 20, 76 20, 76 38" fill="none" stroke="${p.stroke}" stroke-width="3.5" stroke-linecap="round"/>
          <rect x="26" y="38" width="68" height="58" rx="8" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2"/>
          <line x1="26" y1="54" x2="94" y2="54" stroke="${p.detail}" stroke-width="1.6"/>
          <rect x="53" y="49" width="14" height="10" rx="2" fill="${p.shade}" stroke="${p.stroke}" stroke-width="1.4"/>
        `;
    }
  }

  function buildPatternOverlay(type, p, item) {
    const engine = global.WeatherClosetEngine;
    const pat = engine && engine.detectPattern ? engine.detectPattern(item) : (item?.pattern || 'solid');
    if (!pat || pat === 'solid') return '';
    // Skip shoes & small accessories for torso-centric patterns except painting/texture
    const isBottom = ['slacks', 'denim', 'chino', 'shorts'].includes(type);
    const isShoesOrAcc = ['derby', 'loafer', 'boots', 'sneakers', 'scarf', 'cap', 'bag'].includes(type);
    if (isShoesOrAcc && pat !== 'painting') return '';

    const lineCol = p.isDark ? 'rgba(255,255,255,0.34)' : 'rgba(15,23,42,0.28)';
    const accentA = p.isDark ? '#f8fafc' : '#1f4e79';
    const accentB = p.isDark ? '#f59e0b' : '#c2410c';

    // Clipping bounds tailored for torso vs pants/shorts
    const yTop = isBottom ? 27 : 34;
    const yBot = type === 'shorts' ? 80 : isBottom ? 98 : 88;
    const xL = 37;
    const xR = 83;

    if (pat === 'stripe') {
      const lines = [];
      if (isBottom) {
        for (const x of [42, 48, 54, 66, 72, 78]) {
          lines.push(`<line x1="${x}" y1="${yTop}" x2="${x}" y2="${yBot}" stroke="${lineCol}" stroke-width="1.6"/>`);
        }
      } else {
        for (let y = yTop + 4; y <= yBot; y += 9) {
          lines.push(`<line x1="${xL}" y1="${y}" x2="${xR}" y2="${y}" stroke="${lineCol}" stroke-width="1.9"/>`);
        }
      }
      return `<g opacity="0.88">${lines.join('')}</g>`;
    }

    if (pat === 'check') {
      const lines = [];
      for (let x = xL + 4; x <= xR - 4; x += 11) {
        lines.push(`<line x1="${x}" y1="${yTop}" x2="${x}" y2="${yBot}" stroke="${lineCol}" stroke-width="1.5"/>`);
      }
      for (let y = yTop + 5; y <= yBot - 3; y += 11) {
        lines.push(`<line x1="${xL}" y1="${y}" x2="${xR}" y2="${y}" stroke="${lineCol}" stroke-width="1.5"/>`);
      }
      return `<g opacity="0.85">${lines.join('')}</g>`;
    }

    if (pat === 'graphic') {
      if (isBottom) {
        return `<g opacity="0.72">
          <rect x="41" y="42" width="11" height="11" rx="2" fill="none" stroke="${accentA}" stroke-width="1.6"/>
          <line x1="43" y1="47.5" x2="50" y2="47.5" stroke="${accentA}" stroke-width="1.4"/>
        </g>`;
      }
      return `<g opacity="0.78">
        <rect x="46" y="41" width="28" height="20" rx="3" fill="${p.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(31,78,121,0.12)'}" stroke="${accentA}" stroke-width="1.5"/>
        <circle cx="55" cy="50" r="3.4" fill="${accentA}"/>
        <line x1="62" y1="48" x2="70" y2="48" stroke="${accentA}" stroke-width="1.7" stroke-linecap="round"/>
        <line x1="62" y1="53" x2="68" y2="53" stroke="${accentA}" stroke-width="1.5" stroke-linecap="round"/>
      </g>`;
    }

    if (pat === 'painting') {
      return `<g opacity="0.82">
        <path d="M42 ${yTop + 14} Q54 ${yTop + 8} 64 ${yTop + 17} T80 ${yTop + 15}" fill="none" stroke="${accentA}" stroke-width="2.4" stroke-linecap="round" opacity="0.65"/>
        <path d="M44 ${yTop + 30} Q58 ${yTop + 37} 75 ${yTop + 26}" fill="none" stroke="${accentB}" stroke-width="2.1" stroke-linecap="round" opacity="0.75"/>
        <circle cx="48" cy="${yTop + 22}" r="2.2" fill="${accentB}" opacity="0.85"/>
        <circle cx="71" cy="${yTop + 19}" r="1.8" fill="${accentA}" opacity="0.85"/>
        <circle cx="62" cy="${yTop + 39}" r="2.3" fill="${accentA}" opacity="0.7"/>
        <circle cx="51" cy="${yTop + 44}" r="1.6" fill="${accentB}" opacity="0.75"/>
      </g>`;
    }

    if (pat === 'texture') {
      const marks = [];
      for (let x = xL + 6; x <= xR - 6; x += 10) {
        marks.push(`<line x1="${x}" y1="${yTop + 2}" x2="${x}" y2="${yBot - 2}" stroke="${lineCol}" stroke-width="1.3" stroke-dasharray="4 3"/>`);
      }
      return `<g opacity="0.75">${marks.join('')}</g>`;
    }

    return '';
  }

  function renderGarmentSvg(item, className = 'garment-svg') {
    const type = detectSilhouette(item);
    const hex = getGarmentHex(item);
    const p = getPalette(hex);
    const body = buildBodyMarkup(type, p, item);
    const overlay = buildPatternOverlay(type, p, item);
    return `<svg class="${className}" viewBox="0 0 120 120" role="img" aria-label="${escapeAttr(item?.name || '의류 일러스트')}" xmlns="http://www.w3.org/2000/svg">${body}${overlay}</svg>`;
  }

  function getItemVisualSrc(item) {
    if (!item) return null;
    if (item.photoUrl && typeof item.photoUrl === 'string') return item.photoUrl;
    if (item.photo && typeof item.photo === 'string') return item.photo;
    return null;
  }

  function isCutoutImage(src) {
    if (!src || typeof src !== 'string') return false;
    return src.startsWith('data:image/png') || /\.png(\?|$)/i.test(src);
  }

  function renderItemVisualHtml(item, opts = {}) {
    const imgSrc = getItemVisualSrc(item);
    if (imgSrc) {
      const cutoutCls = isCutoutImage(imgSrc) ? ' is-cutout' : '';
      return `<img class="garment-photo${cutoutCls}" src="${escapeAttr(imgSrc)}" alt="${escapeAttr(item?.name || '')}" loading="lazy" />`;
    }
    return renderGarmentSvg(item, opts.svgClass || 'garment-svg');
  }

  function escapeAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  global.GarmentVisuals = {
    SILHOUETTE_LABELS,
    detectSilhouette,
    renderGarmentSvg,
    renderItemVisualHtml,
    getItemVisualSrc,
    isCutoutImage
  };
})(window);
