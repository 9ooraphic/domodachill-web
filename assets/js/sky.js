/* domodachill — 하늘
 * ══════════════════════════════════════════════════════════════════
 * 시간에 따라 색이 바뀌는 하늘 그라디언트.
 *
 *  · 외부 API·네트워크·권한을 하나도 쓰지 않는다.
 *    위치는 브라우저가 이미 알고 있는 시간대(Asia/Seoul …)에서 꺼내 쓰고,
 *    해의 높이는 그 위경도로 직접 계산한다.
 *
 *  · 시계가 아니라 '태양 고도' 로 색을 고른다. 그래서 겨울엔 5시에 노을이
 *    지고 여름엔 7시에도 환하다 — 계절이 저절로 따라온다.
 *
 *  · 색을 고치고 싶으면 아래 RISE / SET 표의 색만 바꾸면 된다.
 * ══════════════════════════════════════════════════════════════════ */

(() => {
  'use strict';

  /* 조절값 --------------------------------------------------------- */
  const CFG = {
    glow:   true,   // 박명에 해가 뜨고 지는 쪽 아래가 따뜻하게 물드는 빛
    every:  60      // 실제 시각을 따라갈 때 몇 초마다 다시 칠할지
  };

  /* ------------------------------------------------------------------ */
  /* 1. 여기가 어디인가 — 네트워크도 권한 팝업도 쓰지 않는다                  */
  /*                                                                      */
  /*    브라우저는 자기가 어느 시간대에 있는지 이미 알고 있다. 하늘색을       */
  /*    고르는 데는 도시 단위면 충분하므로 그걸 좌표로 바꿔 쓴다.            */
  /* ------------------------------------------------------------------ */

  const ZONES = {
    'Asia/Seoul': [37.6, 127.0],      'Asia/Tokyo': [35.7, 139.7],
    'Asia/Shanghai': [31.2, 121.5],   'Asia/Hong_Kong': [22.3, 114.2],
    'Asia/Taipei': [25.0, 121.6],     'Asia/Singapore': [1.4, 103.8],
    'Asia/Bangkok': [13.8, 100.5],    'Asia/Jakarta': [-6.2, 106.8],
    'Asia/Manila': [14.6, 121.0],     'Asia/Kolkata': [22.6, 88.4],
    'Asia/Calcutta': [22.6, 88.4],    'Asia/Dubai': [25.2, 55.3],
    'Asia/Karachi': [24.9, 67.0],     'Asia/Jerusalem': [31.8, 35.2],
    'Asia/Istanbul': [41.0, 29.0],    'Europe/Istanbul': [41.0, 29.0],
    'Europe/London': [51.5, -0.1],    'Europe/Dublin': [53.3, -6.3],
    'Europe/Paris': [48.9, 2.4],      'Europe/Berlin': [52.5, 13.4],
    'Europe/Madrid': [40.4, -3.7],    'Europe/Lisbon': [38.7, -9.1],
    'Europe/Rome': [41.9, 12.5],      'Europe/Amsterdam': [52.4, 4.9],
    'Europe/Brussels': [50.8, 4.4],   'Europe/Zurich': [47.4, 8.5],
    'Europe/Vienna': [48.2, 16.4],    'Europe/Prague': [50.1, 14.4],
    'Europe/Warsaw': [52.2, 21.0],    'Europe/Stockholm': [59.3, 18.1],
    'Europe/Oslo': [59.9, 10.8],      'Europe/Copenhagen': [55.7, 12.6],
    'Europe/Helsinki': [60.2, 24.9],  'Europe/Athens': [38.0, 23.7],
    'Europe/Moscow': [55.8, 37.6],    'Europe/Kyiv': [50.5, 30.5],
    'America/New_York': [40.7, -74.0],    'America/Toronto': [43.7, -79.4],
    'America/Chicago': [41.9, -87.6],     'America/Denver': [39.7, -105.0],
    'America/Phoenix': [33.4, -112.1],    'America/Los_Angeles': [34.1, -118.2],
    'America/Vancouver': [49.3, -123.1],  'America/Mexico_City': [19.4, -99.1],
    'America/Bogota': [4.7, -74.1],       'America/Lima': [-12.0, -77.0],
    'America/Sao_Paulo': [-23.5, -46.6],  'America/Argentina/Buenos_Aires': [-34.6, -58.4],
    'America/Santiago': [-33.4, -70.7],
    'Australia/Sydney': [-33.9, 151.2],   'Australia/Melbourne': [-37.8, 145.0],
    'Australia/Brisbane': [-27.5, 153.0], 'Australia/Perth': [-31.9, 115.9],
    'Pacific/Auckland': [-36.8, 174.8],   'Pacific/Honolulu': [21.3, -157.9],
    'Africa/Cairo': [30.0, 31.2],         'Africa/Lagos': [6.5, 3.4],
    'Africa/Nairobi': [-1.3, 36.8],       'Africa/Johannesburg': [-26.2, 28.0],
    'UTC': [37.6, 0]
  };

  /* 전시장처럼 '여기가 어디인지' 를 딱 집어 줘야 할 때 쓰는 표.
     시간대는 나라 단위라 천안에서 열어도 서울이 나오기 때문이다.

       yeon.html?city=cheonan     ← 이렇게 주소 뒤에 붙이면 그 도시가 된다
       yeon.html?lat=36.82&lon=127.15

     전시가 길면 아래 FIXED 에 도시 이름을 박아 두는 쪽이 편하다.
     (주소에 아무것도 안 붙여도 그 도시로 고정된다) */
  const FIXED = '';            // 예 : '천안'

  /* 구·동 단위까지 넣어 두면 날씨도 그만큼 가까운 곳 값이 온다.
     (Open-Meteo 격자가 1~11km 라 구끼리도 값이 달라진다)
     주소에 ?city=용산 또는 ?city=yongsan 처럼 붙이면 된다. */
  const CITIES = {
    /* ── 서울 25개 구 ───────────────────────────────────────────── */
    '종로': [37.573, 126.979],   jongno:      [37.573, 126.979],
    '중구': [37.564, 126.998],   junggu:      [37.564, 126.998],
    '용산': [37.532, 126.990],   yongsan:     [37.532, 126.990],
    '성동': [37.563, 127.037],   seongdong:   [37.563, 127.037],
    '광진': [37.538, 127.082],   gwangjin:    [37.538, 127.082],
    '동대문': [37.574, 127.040], dongdaemun:  [37.574, 127.040],
    '중랑': [37.606, 127.093],   jungnang:    [37.606, 127.093],
    '성북': [37.589, 127.017],   seongbuk:    [37.589, 127.017],
    '강북': [37.640, 127.026],   gangbuk:     [37.640, 127.026],
    '도봉': [37.669, 127.047],   dobong:      [37.669, 127.047],
    '노원': [37.654, 127.056],   nowon:       [37.654, 127.056],
    '은평': [37.603, 126.929],   eunpyeong:   [37.603, 126.929],
    '서대문': [37.579, 126.937], seodaemun:   [37.579, 126.937],
    '마포': [37.566, 126.902],   mapo:        [37.566, 126.902],
    '양천': [37.517, 126.867],   yangcheon:   [37.517, 126.867],
    '강서': [37.551, 126.850],   gangseo:     [37.551, 126.850],
    '구로': [37.495, 126.887],   guro:        [37.495, 126.887],
    '금천': [37.457, 126.896],   geumcheon:   [37.457, 126.896],
    '영등포': [37.526, 126.896], yeongdeungpo:[37.526, 126.896],
    '동작': [37.512, 126.939],   dongjak:     [37.512, 126.939],
    '관악': [37.478, 126.952],   gwanak:      [37.478, 126.952],
    '서초': [37.484, 127.033],   seocho:      [37.484, 127.033],
    '강남': [37.517, 127.047],   gangnam:     [37.517, 127.047],
    '송파': [37.515, 127.106],   songpa:      [37.515, 127.106],
    '강동': [37.530, 127.124],   gangdong:    [37.530, 127.124],

    /* ── 그 밖의 구·신도시 ──────────────────────────────────────── */
    '천안동남': [36.810, 127.148], cheonan_dongnam: [36.810, 127.148],
    '천안서북': [36.851, 127.141], cheonan_seobuk:  [36.851, 127.141],
    '분당': [37.383, 127.119],   bundang:   [37.383, 127.119],
    '일산': [37.658, 126.770],   ilsan:     [37.658, 126.770],
    '영통': [37.252, 127.072],   yeongtong: [37.252, 127.072],
    '송도': [37.383, 126.656],   songdo:    [37.383, 126.656],
    '해운대': [35.163, 129.164], haeundae:  [35.163, 129.164],
    '수성': [35.858, 128.630],   suseong:   [35.858, 128.630],

    /* ── 시 단위 (구를 안 적었을 때) ────────────────────────────── */
    '서울': [37.57, 126.98],   seoul:    [37.57, 126.98],
    '천안': [36.81, 127.15],   cheonan:  [36.81, 127.15],
    '인천': [37.46, 126.71],   incheon:  [37.46, 126.71],
    '수원': [37.26, 127.03],   suwon:    [37.26, 127.03],
    '대전': [36.35, 127.38],   daejeon:  [36.35, 127.38],
    '세종': [36.48, 127.29],   sejong:   [36.48, 127.29],
    '청주': [36.64, 127.49],   cheongju: [36.64, 127.49],
    '공주': [36.45, 127.12],   gongju:   [36.45, 127.12],
    '아산': [36.79, 127.00],   asan:     [36.79, 127.00],
    '대구': [35.87, 128.60],   daegu:    [35.87, 128.60],
    '부산': [35.18, 129.08],   busan:    [35.18, 129.08],
    '울산': [35.54, 129.31],   ulsan:    [35.54, 129.31],
    '창원': [35.23, 128.68],   changwon: [35.23, 128.68],
    '광주': [35.16, 126.85],   gwangju:  [35.16, 126.85],
    '전주': [35.82, 127.15],   jeonju:   [35.82, 127.15],
    '목포': [34.81, 126.39],   mokpo:    [34.81, 126.39],
    '여수': [34.76, 127.66],   yeosu:    [34.76, 127.66],
    '강릉': [37.75, 128.90],   gangneung:[37.75, 128.90],
    '춘천': [37.88, 127.73],   chuncheon:[37.88, 127.73],
    '원주': [37.34, 127.92],   wonju:    [37.34, 127.92],
    '포항': [36.02, 129.37],   pohang:   [36.02, 129.37],
    '경주': [35.86, 129.22],   gyeongju: [35.86, 129.22],
    '제주': [33.50, 126.53],   jeju:     [33.50, 126.53],
    '파주': [37.76, 126.78],   paju:     [37.76, 126.78],
    '고양': [37.66, 126.83],   goyang:   [37.66, 126.83],
    '성남': [37.42, 127.13],   seongnam: [37.42, 127.13]
  };

  function where() {
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { /* 아주 옛날 브라우저 */ }

    /* ① 주소에 좌표를 직접 적었으면 그게 1순위 */
    let q = null;
    try { q = new URLSearchParams(location.search); } catch (_) { /* file:// 등 */ }
    if (q) {
      const la = parseFloat(q.get('lat')), lo = parseFloat(q.get('lon'));
      if (isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
        return { lat: la, lon: lo, tz: tz, place: la.toFixed(2) + ', ' + lo.toFixed(2), how: '주소로 지정' };
      }
    }

    /* ② 도시 이름 — 주소의 ?city= 가 먼저, 없으면 위에 박아 둔 FIXED.
       주소에서 온 값이라 표에 '진짜로 들어 있는' 이름인지만 받는다
       (모르는 이름이면 그냥 무시하고 아래로 내려간다) */
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const key = ((q && q.get('city')) || FIXED || '').trim().toLowerCase();
    if (key && has(CITIES, key)) {
      return { lat: CITIES[key][0], lon: CITIES[key][1], tz: tz, place: key, how: '도시 지정' };
    }

    /* ③ 아무것도 없으면 브라우저 시간대에서 — 네트워크도 권한도 안 쓴다 */
    if (has(ZONES, tz)) {
      return { lat: ZONES[tz][0], lon: ZONES[tz][1], tz: tz, place: tz, how: '시간대' };
    }

    /* ④ 표에 없는 시간대 : 경도는 UTC 와의 시차에서 15°/시간으로 환산하고,
       위도는 알 길이 없으므로 중위도로 둔다 */
    const off = -new Date().getTimezoneOffset() / 60;
    return {
      lat: 37.6, lon: Math.max(-180, Math.min(180, off * 15)),
      tz: tz || 'UTC', place: tz || 'UTC', how: '시차로 어림'
    };
  }

  const LOC = where();

  /* ------------------------------------------------------------------ */
  /* 2. 해의 높이와 방위 — 천문 표준 근사식 (오차 1분 이내)                  */
  /* ------------------------------------------------------------------ */

  const RAD = Math.PI / 180;

  function sun(date, lat, lon) {
    const d   = date.getTime() / 86400000 - 10957.5;            // J2000 부터 지난 날수
    const M   = RAD * (357.5291 + 0.98560028 * d);              // 평균근점이각
    const C   = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const L   = M + C + RAD * 102.9372 + Math.PI;               // 황경
    const e   = RAD * 23.4397;                                  // 자전축 기울기
    const dec = Math.asin(Math.sin(e) * Math.sin(L));           // 적위
    const ra  = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
    const th  = RAD * (280.16 + 360.9856235 * d) + RAD * lon;   // 항성시
    const H   = th - ra;                                        // 시간각
    const phi = RAD * lat;

    return {
      alt: Math.asin(Math.sin(phi) * Math.sin(dec) +
                     Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / RAD,
      az:  Math.atan2(Math.sin(H),
                      Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / RAD
    };
  }

  /* ------------------------------------------------------------------ */
  /* 3. 하늘색 표                                                         */
  /*                                                                      */
  /*    a : 해의 높이(도). -90 은 한밤, 0 은 수평선, 90 은 머리 위.         */
  /*    c : 위 / 가운데 / 아래 색.                                         */
  /*    g : 아래쪽이 따뜻하게 물드는 빛의 세기 (0 이면 없음).               */
  /*                                                                      */
  /*    해가 뜰 때와 질 때는 같은 높이라도 색이 다르다 (노을이 더 붉다).     */
  /*    그래서 표를 두 벌 둔다.                                            */
  /* ------------------------------------------------------------------ */

  const RISE = [                                             /* 해가 올라오는 중 */
    { a: -90, c: ['#0b1026', '#151c3c', '#232a52'], g: 0   },  // 한밤
    { a: -18, c: ['#0d1430', '#1a2246', '#2d3360'], g: 0   },  // 천문박명
    { a: -12, c: ['#152048', '#2b3570', '#4c5c93'], g: .10 },  // 항해박명
    { a:  -6, c: ['#23306a', '#5168a6', '#9e9fae'], g: .26 },  // 시민박명
    { a:  -2, c: ['#2b3672', '#6a85bb', '#cfae92'], g: .38 },  // 해 뜨기 직전
    { a:   0, c: ['#33468a', '#7d93c2', '#e3bb90'], g: .42 },  // 일출
    { a:   4, c: ['#3a56a4', '#8cb3dd', '#eacfab'], g: .30 },
    { a:  10, c: ['#4760bc', '#8cb3dd', '#d8e0ee'], g: .12 },  // 아침
    { a:  22, c: ['#5361cc', '#8b9ae0', '#c7cbe8'], g: 0   },
    { a:  45, c: ['#6b63d6', '#8f9ae6', '#cdd3ee'], g: 0   },  // 한낮
    { a:  90, c: ['#6f64da', '#919ce8', '#d0d6f0'], g: 0   }
  ];

  const SET = [                                              /* 해가 내려가는 중 */
    { a: -90, c: ['#0b1026', '#151c3c', '#232a52'], g: 0   },  // 한밤
    { a: -18, c: ['#0d1430', '#1a2246', '#2d3360'], g: 0   },  // 천문박명
    { a: -12, c: ['#141a40', '#2a2a5e', '#4a3f6d'], g: .14 },  // 항해박명
    { a:  -6, c: ['#1d1b4c', '#43345f', '#8a6a78'], g: .34 },  // 땅거미
    { a:  -2, c: ['#2a2150', '#6d5668', '#c89b72'], g: .48 },  // 해 지고 바로
    { a:   0, c: ['#2e2a5e', '#8a6a78', '#e2a776'], g: .52 },  // 일몰
    { a:   4, c: ['#3b3f7e', '#9a7f92', '#eabb8e'], g: .36 },
    { a:  10, c: ['#4a55a6', '#9aa2cf', '#ddd3dd'], g: .14 },  // 늦은 오후
    { a:  22, c: ['#5361cc', '#8b9ae0', '#c7cbe8'], g: 0   },
    { a:  45, c: ['#6b63d6', '#8f9ae6', '#cdd3ee'], g: 0   },  // 한낮
    { a:  90, c: ['#6f64da', '#919ce8', '#d0d6f0'], g: 0   }
  ];

  const GLOW_RISE = '#ffb48a';      // 여명은 분홍빛이 돈다
  const GLOW_SET  = '#ff9a55';      // 노을은 주황빛이 짙다

  /* ------------------------------------------------------------------ */
  /* 4. 색 섞기 — sRGB 에서 바로 섞으면 중간이 탁해진다. OKLab 을 거친다     */
  /* ------------------------------------------------------------------ */

  const lin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  const srg = v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;

  function toLab(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = lin(((n >> 16) & 255) / 255);
    const g = lin(((n >>  8) & 255) / 255);
    const b = lin(( n        & 255) / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }

  function toCss(L) {
    const l = Math.pow(L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2], 3);
    const m = Math.pow(L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2], 3);
    const s = Math.pow(L[0] - 0.0894841775 * L[1] - 1.2914855480 * L[2], 3);
    const q = v => Math.max(0, Math.min(255, Math.round(srg(v) * 255)));
    return 'rgb(' + q( 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) + ' '
                  + q(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) + ' '
                  + q(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s) + ')';
  }

  const CACHE = new Map();
  const lab = hex => {
    let v = CACHE.get(hex);
    if (!v) CACHE.set(hex, v = toLab(hex));
    return v;
  };

  const mix = (A, B, t) => [A[0] + (B[0] - A[0]) * t,
                            A[1] + (B[1] - A[1]) * t,
                            A[2] + (B[2] - A[2]) * t];

  /* 표에서 해의 높이에 맞는 칸을 찾아 사이를 메운다 */
  function sample(ramp, alt) {
    let i = 1;
    while (i < ramp.length - 1 && alt > ramp[i].a) i++;
    const a = ramp[i - 1], b = ramp[i];
    let t = (alt - a.a) / (b.a - a.a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    t = t * t * (3 - 2 * t);                      // 칸 경계가 티 나지 않게
    return {
      c: [0, 1, 2].map(k => mix(lab(a.c[k]), lab(b.c[k]), t)),
      g: a.g + (b.g - a.g) * t
    };
  }

  /* ------------------------------------------------------------------ */
  /* 5. 칠하기                                                            */
  /* ------------------------------------------------------------------ */

  const root  = document.documentElement;
  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

  function read(date) {
    const now  = sun(date, LOC.lat, LOC.lon);
    const past = sun(new Date(date.getTime() - 600000), LOC.lat, LOC.lon);

    /* 뜨는 중이면 1, 지는 중이면 0. 해가 가장 높고 낮은 순간에는 고도가
       거의 멈추므로 그 언저리에서 두 표가 부드럽게 섞인다 (툭 끊기지 않게) */
    const w = 0.5 + 0.5 * clamp((now.alt - past.alt) / 0.2, -1, 1);

    return { alt: now.alt, az: now.az, rise: w };
  }

  function name(alt, w) {
    const up = w >= 0.5;
    if (alt < -18)   return '한밤';
    if (alt < -12)   return '천문박명';
    if (alt <  -6)   return '항해박명';
    if (alt <  -0.8) return up ? '여명' : '땅거미';
    if (alt <   5)   return up ? '일출' : '일몰';
    if (alt <  15)   return up ? '이른 아침' : '늦은 오후';
    if (alt <  35)   return up ? '오전' : '오후';
    return '한낮';
  }

  /* ------------------------------------------------------------------ */
  /* 5-1. 날씨가 하늘을 누르는 정도                                        */
  /*                                                                      */
  /*     날씨는 색을 새로 정하지 않는다. 시간이 정해 놓은 색을              */
  /*     '구름 낀 만큼' 눌러 줄 뿐이다. 그래서 흐린 날에도 아침은           */
  /*     아침답고 노을은 노을답게 남는다.                                   */
  /* ------------------------------------------------------------------ */

  const WX = { cloud: 0, wet: 0, kind: 'clear' };   // weather.js 가 채운다

  function dull(c, cloud, wet, alt) {
    if (cloud <= 0 && wet <= 0) return c;

    /* 구름이 끼면 위아래 색 차이가 줄고(평탄해지고), 색기가 빠진다.
       낮에는 전체가 밝은 회색으로 들뜨고, 밤에는 반대로 가라앉는다 */
    const day  = clamp((alt + 6) / 12, 0, 1);
    const mean = (c[0][0] + c[1][0] + c[2][0]) / 3;
    const lift = (day * 0.13 - (1 - day) * 0.05) * cloud;

    return c.map(v => {
      let L = v[0] + (mean - v[0]) * 0.55 * cloud + lift;
      let A = v[1] * (1 - 0.72 * cloud);
      let B = v[2] * (1 - 0.72 * cloud);
      if (wet > 0) {                       // 비·눈이 오면 한 겹 더 어둡고 탁하게
        L -= 0.07 * wet;
        A *= 1 - 0.35 * wet;
        B *= 1 - 0.35 * wet;
      }
      return [L, A, B];
    });
  }

  /* 그 시각의 하늘색을 계산만 한다 (화면은 건드리지 않는다).
     시간바의 24시간 미리보기 띠도 이걸 쓴다 */
  function colors(date) {
    const s = read(date);
    const r = sample(RISE, s.alt);
    const f = sample(SET,  s.alt);

    const raw = [0, 1, 2].map(k => mix(f.c[k], r.c[k], s.rise));
    const c   = dull(raw, WX.cloud, WX.wet, s.alt);

    /* 구름이 두꺼우면 노을빛도 가린다 */
    let g = CFG.glow ? f.g + (r.g - f.g) * s.rise : 0;
    g *= 1 - 0.85 * WX.cloud;

    return {
      alt:   s.alt,
      az:    s.az,
      rise:  s.rise,
      phase: name(s.alt, s.rise),
      wx:    WX.kind,
      lum:   c[1][0],
      css:   c.map(toCss),
      glow:  g,
      glowC: toCss(mix(lab(GLOW_SET), lab(GLOW_RISE), s.rise)),
      /* 해가 뜨는 쪽(동녘)이 왼쪽, 지는 쪽(서녘)이 오른쪽 — 남쪽을 보고 선 셈 */
      glowX: (50 + clamp(s.az, -95, 95) / 95 * 50).toFixed(1) + '%'
    };
  }

  /* weather.js 가 날씨를 받아 오면 이걸 부른다.
     한 번도 안 불리면 WX 가 0 이라 맑은 하늘 그대로다 */
  function weather(w) {
    WX.cloud = clamp(w && w.cloud || 0, 0, 1);
    WX.wet   = clamp(w && w.wet   || 0, 0, 1);
    WX.kind  = (w && w.kind) || 'clear';
    paint(held || new Date());
  }

  let lum = 0.68;            // 지금 하늘 가운데의 밝기 (0 깜깜 ~ 1 새하양)

  function paint(date) {
    const c = colors(date);
    for (let k = 0; k < 3; k++) root.style.setProperty('--sky-' + (k + 1), c.css[k]);
    root.style.setProperty('--glow-a', c.glow.toFixed(3));
    root.style.setProperty('--glow-c', c.glowC);
    root.style.setProperty('--glow-x', c.glowX);
    lum = c.lum;
    if (window.SKY) window.SKY.lum = lum;
    lastColors = c;
    edges();
    return c;
  }

  /* ------------------------------------------------------------------ */
  /* 5-1. iOS Safari 위·아래 막대 색                                        */
  /*                                                                      */
  /*    iOS 26 Safari 는 상태바 쪽과 아래 주소창 둘레를 '단색' 으로 칠한다.  */
  /*    그 색은 화면 맨 위·맨 아래에 붙은 position: fixed 요소의            */
  /*    background-color 에서 가져온다 (그라디언트는 읽지 않는다).           */
  /*    그래서 하늘 위끝·아래끝 색을 띤 얇은 띠를 양쪽 끝에 붙여 둔다.       */
  /*                                                                      */
  /*     · 띠는 화면 밖으로 8px 빠져 있어서 4px 만 보이고, 그 자리 하늘과    */
  /*       같은 색이라 눈에는 안 띈다.                                       */
  /*     · Safari 는 fixed 요소가 붙거나 떨어질 때만 색을 다시 읽는다.       */
  /*       그래서 색이 바뀌면 띠를 새 노드로 갈아 끼운다.                    */
  /*     · 메뉴·작품 설명처럼 하늘을 어둡게 덮는 막이 열리면 그만큼 같이     */
  /*       어둡게 칠한다.                                                   */
  /* ------------------------------------------------------------------ */

  let lastColors = null;
  let edgeBot = null, edgeKey = '';
  /* 아래 띠는 iOS Safari 만 읽는다. 다른 브라우저에서는 붙이지 않는다
     (-webkit-touch-callout 은 iOS WebKit 에만 있다) */
  const touchSafari = !!(window.CSS && CSS.supports && CSS.supports('-webkit-touch-callout', 'none'));

  const rgbOf = s => (String(s).match(/[\d.]+/g) || []).map(Number);
  const rgbCss = v => 'rgb(' + v.map(x => Math.round(Math.max(0, Math.min(255, x)))).join(' ') + ')';

  /* 아래 노을빛(.sky-bg::after, mix-blend-mode: screen)을 아래끝 색에 얹는다.
     빛은 가운데가 진하고 양옆으로 옅어지므로 가로 평균쯤(0.65)만 얹는다 */
  const screen = (base, over, a) => base.map((b, k) => b + a * over[k] * (255 - b) / 255);
  const cover  = (base, over, a) => base.map((b, k) => b * (1 - a) + over[k] * a);

  /* 지금 하늘 위에 깔린 어두운 막들 (화면 전체를 덮는 것만) */
  function dimmers() {
    const out = [];
    const sky = document.getElementById('sky');
    if (!sky) return out;
    try {
      if (sky.matches(':has(.menu-toggle[aria-expanded="true"], .info-panel:not([inert]))')) {
        const v = rgbOf(getComputedStyle(sky, '::after').backgroundColor);
        if (v.length === 4 && v[3] > 0) out.push(v);
      }
    } catch (_) { /* :has 를 모르는 브라우저 */ }
    const work = document.getElementById('work');
    if (work && !work.hidden && work.classList.contains('on')) {
      const v = rgbOf(getComputedStyle(work).backgroundColor);
      if (v.length === 4 && v[3] > 0) out.push(v);
    }
    return out;
  }

  function makeEdge(side) {
    const el = document.createElement('div');
    el.className = 'safari-edge safari-edge--' + side;
    el.setAttribute('aria-hidden', 'true');
    return el;
  }

  function edges() {
    const c = lastColors;
    if (!c || !document.body) return;

    let top = rgbOf(c.css[0]);
    let bot = screen(rgbOf(c.css[2]), rgbOf(c.glowC), c.glow * 0.65);
    /* 하늘 아래끝을 이 색 하나로 모아 준다 (.sky-bg-fade). 노을빛은 한쪽만
       진해서, 그대로 두면 Safari 의 단색 막대와 반대쪽에서 이음매가 보인다 */
    root.style.setProperty('--sky-edge-b', rgbCss(bot));
    for (const d of dimmers()) {
      top = cover(top, d, d[3]);
      bot = cover(bot, d, d[3]);
    }
    const t = rgbCss(top), b = rgbCss(bot);
    /* 작품 창(<dialog>)은 showModal 로 맨 위 층(top layer)에 뜬다. 그러면 body 에
       붙은 아래 띠가 창 밑에 깔리고, Safari 는 창의 반투명 바탕색을 대신 읽어
       주소창 둘레를 창 아래끝과 다른 색으로 칠한다. 창이 떠 있는 동안에는 띠를
       창 안에 넣어 맨 위 층에 같이 올린다 (색 b 에는 창의 막이 이미 얹혀 있다).
       닫힐 때도 창이 내려가는 동안(0.4초)은 맨 위 층에 남는다. 그동안 띠를 body 로
       내리면 Safari 가 창이 다 닫힐 때까지 어두운 막 색을 붙들고 있다가 늦게 돌아온다.
       그래서 창이 열려 있는 한 띠는 창 안에 두고, 닫기 시작하면('on' 이 빠지면)
       막을 뺀 원래 색으로 바로 갈아 끼운다 */
    const work = document.getElementById('work');
    const host = work && work.open ? work : document.body;
    const key = t + b + (host === document.body ? '' : '|work');
    if (key === edgeKey && (!touchSafari || (edgeBot && edgeBot.parentNode === host))) return;
    edgeKey = key;

    /* 맥 Safari 탭 막대, iOS 18 이하 Safari 상태바, 안드로이드 Chrome 주소창은
       theme-color 로 칠한다. 하늘 맨 위 색과 같게 두어 화면 위끝에 띠가 안 보이게 한다 */
    let theme = document.querySelector('meta[name="theme-color"]');
    if (!theme) {
      theme = document.createElement('meta');
      theme.name = 'theme-color';
      document.head.append(theme);
    }
    theme.content = '#' + top.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');

    /* 위끝에는 띠를 두지 않는다 — 화면 위 4px 를 덮어 연·포스터 머리가
       잘려 보였다. 대신 페이지 바탕색을 하늘 맨 위 색으로 맞춘다.
       위에 붙은 고정 요소가 없으면 iOS 26 Safari 는 이 바탕색으로 상태바를 칠한다 */
    root.style.backgroundColor = t;

    if (!touchSafari) return;
    const nb = makeEdge('bottom');
    nb.style.backgroundColor = b;
    if (edgeBot) edgeBot.remove();
    host.append(nb);
    edgeBot = nb;
  }

  /* 메뉴·설명·작품 창이 열리고 닫힐 때 다시 칠한다 */
  let edgeRaf = 0;
  const edgesSoon = () => {
    if (edgeRaf) return;
    edgeRaf = requestAnimationFrame(() => { edgeRaf = 0; edges(); });
  };
  const skyEl = document.getElementById('sky');
  if (skyEl && window.MutationObserver) {
    new MutationObserver(edgesSoon).observe(skyEl, {
      subtree: true, attributes: true,
      attributeFilter: ['class', 'hidden', 'inert', 'aria-expanded', 'open']
    });
  }
  window.addEventListener('resize', edgesSoon);   // 좁은 화면 ↔ 넓은 화면에서 막 색이 다르다

  /* ------------------------------------------------------------------ */
  /* 6. 실제 시각 따라가기                                                 */
  /* ------------------------------------------------------------------ */

  let timer = 0;
  let held  = null;                                 // 시간바가 붙들고 있는 시각

  function follow() {
    clearInterval(timer);
    timer = setInterval(() => { if (!held) paint(new Date()); }, CFG.every * 1000);
  }

  function show(date) {
    held = date || null;
    return paint(held || new Date());
  }

  show(null);
  follow();

  /* ------------------------------------------------------------------ */
  /* 7. 방문자가 '정말로' 있는 곳 묻기                                      */
  /*                                                                      */
  /*    시간대는 나라 단위라 한국에서 열면 누구나 서울이 된다. 온라인에      */
  /*    열어 두면 방문자마다 제 동네 날씨가 나와야 하므로, 브라우저에       */
  /*    위치를 물어본다. 이것 말고 정확한 위치를 아는 길은 남의 회사에      */
  /*    방문자 IP 를 넘기는 방법뿐이라 그쪽은 쓰지 않는다.                  */
  /*                                                                      */
  /*     · 하늘은 이미 시간대 기준으로 칠해 둔 뒤라, 물어보는 동안에도      */
  /*       화면은 멀쩡하다. 거절해도 그대로 둔다.                           */
  /*     · 받은 좌표는 소수점 두 자리(약 1km)로 뭉개서 쓴다. 구 단위를      */
  /*       가리기에는 충분하고, 그보다 정밀한 값은 어디에도 보내지 않는다.  */
  /*     · 한 번 거절하면 다시 묻지 않는다.                                 */
  /*     · 주소에 ?city= 나 ?lat= 를 적었으면 그쪽이 우선이다.              */
  /*       물어보는 것 자체를 끄려면 ?geo=0 을 붙이면 된다.                  */
  /* ------------------------------------------------------------------ */

  const DENIED = 'domodachill.sky.geoDenied';

  function askWhere() {
    if (LOC.how !== '시간대' && LOC.how !== '시차로 어림') return;   // 직접 지정이 우선
    if (!navigator.geolocation) return;
    let q = null;
    try { q = new URLSearchParams(location.search); } catch (_) { /* file:// 등 */ }
    if (q && q.get('geo') === '0') return;
    try { if (localStorage.getItem(DENIED)) return; } catch (_) { /* 사생활 보호 모드 */ }

    navigator.geolocation.getCurrentPosition(
      pos => {
        LOC.lat   = +pos.coords.latitude.toFixed(2);     // 1km 단위로 뭉갠다
        LOC.lon   = +pos.coords.longitude.toFixed(2);
        LOC.how   = '기기 위치';
        LOC.place = LOC.lat.toFixed(2) + ', ' + LOC.lon.toFixed(2);
        paint(held || new Date());                       // 해 높이부터 다시 계산
        window.dispatchEvent(new CustomEvent('sky:where', { detail: LOC }));
      },
      () => {                                            // 거절했거나 못 찾았다
        try { localStorage.setItem(DENIED, '1'); } catch (_) {}
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60 * 1000 }
    );
  }

  askWhere();

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !held) paint(new Date());
  });

  /* 임시 시간바(sky-debug.js)가 쓰는 창구. 시간바를 지워도 아무 문제 없다 */
  window.SKY = {
    show: show, colors: colors, read: read, name: name,
    weather: weather, wx: WX, where: LOC, cfg: CFG, lum: lum
  };
  paint(held || new Date());          // lum 을 한 번 더 채워 둔다
})();
