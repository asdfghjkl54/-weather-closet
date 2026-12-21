# 오늘의 코디 · 날씨 연동 비주얼 코디 어플 & 아이폰 위젯

실시간 날씨(체감온도·일교차·강수확률·미세먼지 PM10/PM2.5)와 **실제 보유한 내 옷장**을 연동해 오늘의 옷차림·우산·마스크 여부를 **그림 기반 룩북(실물 사진 + 자동 옷 일러스트)**으로 추천하는 **모바일/PC 겸용 PWA 웹앱**과 **iOS Scriptable 홈 화면 위젯**입니다.

---

## 주요 기능

* **하이브리드 비주얼 코디 보드 (웹앱 + 아이폰 위젯):**
  * 옷 사진을 등록하면 **실물 사진**으로 코디 보드와 위젯에 표시됩니다.
  * 사진이 없어도 옷 종류(롱패딩·울코트·트렌치·바람막이·블레이저·가디건·니트·터틀넥·셔츠·데님·슬랙스·더비·로퍼·스니커즈·머플러·볼캡 등)와 색상을 자동 반영한 **플랫 옷 일러스트**가 그려집니다.
* **현재 PC · 노트북 · 아이폰 · 위젯 실시간 동기화 (Supabase 무료):**
  * 어느 기기에서 옷을 등록·수정하거나 세탁 중 토글을 바꿔도 Supabase DB + Storage(실물 사진)를 통해 모든 기기와 아이폰 위젯에 자동 반영됩니다.
  * **다른 기기 연결 링크(Magic Sync Link)**로 노트북과 아이폰을 1초 만에 연결할 수 있습니다.
* **완전 무료 날씨/미세먼지 & 규칙 기반 코디:**
  * API 키 불필요한 Open-Meteo API + 한국 환경부 미세먼지 기준(PM10/PM2.5) 적용.

---

## 구성 파일

| 파일 | 설명 |
| --- | --- |
| `index.html` | PC·노트북·아이폰 브라우저 겸용 비주얼 코디 보드 + 옷장 관리 + 위젯 미리보기 + 클라우드 동기화 PWA |
| `js/outfit-engine.js` | Open-Meteo 조회 + 환경부 미세먼지/우산 판정 + 규칙 기반 코디 추천 엔진 |
| `js/garment-illustrations.js` | 옷 종류·색상 자동 감지 플랫 SVG 일러스트 렌더러 (실물 사진 우선 하이브리드) |
| `js/cloud-sync.js` | Supabase REST API 동기화 + 사진 Storage 업로드 + 다른 기기 원클릭 연결 링크 생성기 |
| `js/app.js` | 옷장 CRUD, 실시간 일러스트/사진 미리보기, 세탁 중 토글, 자동 클라우드/로컬 저장 |
| `css/styles.css`, `css/font.css` | Taste Skill 기반 린넨·인디고 에디토리얼 UI 및 반응형 룩북/위젯 스타일 |
| `supabase-setup.sql` | Supabase 무료 프로젝트 초기 설정용 SQL (동기화 테이블, RPC 함수, 사진 Storage 버킷) |
| `weather-outfit-widget.js` | **실제 아이폰 Scriptable용 비주얼 위젯** (Supabase 자동 동기화 + 사진 캐시 + DrawContext 옷 일러스트) |
| `wardrobe.json` | 한국 사계절 기본 샘플 옷장 (27벌) |
| `manifest.json`, `sw.js`, `icon.svg` | 아이폰/PC 홈 화면 설치용 PWA 설정 |

---

## 1. Supabase 무료 3기기 실시간 동기화 설정 (최초 1회 · 약 3분)

1. [supabase.com](https://supabase.com)에서 무료 프로젝트를 생성합니다.
2. 좌측 메뉴 **SQL Editor → New query**에 `supabase-setup.sql` 전체 내용을 붙여넣고 **Run**을 누릅니다.
3. 좌측 **Project Settings → API**에서 아래 2가지를 복사합니다:
   * `Project URL` (`https://xxxxx.supabase.co`)
   * `anon public` (또는 `Publishable`) 키
4. 웹앱의 **[클라우드 동기화]** 탭에 URL과 Key를 입력하고, **내 옷장 동기화 코드**를 `자동 생성`한 뒤 **연결 및 동기화**를 누릅니다.
5. `weather-widget` 폴더를 무료 정적 호스팅(GitHub Pages / Cloudflare Pages / Netlify 등)에 배포합니다.
6. 배포된 주소에서 **[다른 기기 연결 링크 복사]**를 눌러 개인 노트북과 아이폰 Safari로 보내 열면, 입력 과정 없이 즉시 3기기가 연결됩니다.
7. 아이폰 Safari 하단 **공유 → 홈 화면에 추가**를 누르면 앱처럼 바로 열어 카메라로 옷을 찍어 등록할 수 있습니다.

---

## 2. 아이폰 홈 화면 비주얼 위젯 적용 (Scriptable · 무료)

1. App Store에서 무료 **Scriptable** 앱을 설치합니다.
2. 웹앱 **[클라우드 동기화]** 탭에서 **Scriptable 설정 파일 저장**을 눌러 `wardrobe-cloud.json`을 받습니다.
3. **`iCloud Drive → Scriptable`** 폴더에 아래 파일을 복사합니다:
   * `weather-outfit-widget.js`
   * `wardrobe-cloud.json` *(클라우드 미사용 시 `wardrobe.json`만 넣어도 동작)*
4. 아이폰 홈 화면 길게 누르기 → 좌측 상단 **+** → **Scriptable** 추가 (`Small`, `Medium`, `Large`) → Script에 `weather-outfit-widget` 선택.
5. (선택) **Parameter** 옵션:
   * `auto` (기본, 날씨별 자동 테마 + 평일 출근/주말 캐주얼 자동)
   * `dark` / `light` (테마 고정), `auto,work` 또는 `dark,casual` (테마 + 스타일 지정)
6. 위젯을 탭하면 Scriptable 내에서 **오늘 코디 확정 / 다른 조합 보기 / 세탁 중 변경 / 클라우드 새로고침**이 가능하며, 변경 내용은 PC·노트북·아이폰 PWA에 자동 동기화됩니다.
