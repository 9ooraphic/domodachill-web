/* domodachill — 날씨
 * ══════════════════════════════════════════════════════════════════
 * 지금 그곳 날씨를 받아서 하늘을 눌러 주고, 비·눈을 내린다.
 *
 *  · Open-Meteo 를 쓴다. 가입도 API 키도 결제 수단도 없는 서비스라
 *    유출될 키가 없고 청구서가 날아올 경로도 없다.
 *  · 보내는 것은 도시 단위로 반올림한 좌표 하나뿐이다. 방문자의 실제
 *    위치는 묻지도 보내지도 않는다 (위치 권한 팝업이 뜨지 않는다).
 *  · 받아 온 값은 15분 동안 재사용한다. 못 받아 오면 아무 일도 없었던
 *    것처럼 시간만으로 칠한 하늘이 그대로 남는다.
 *
 * 날씨를 아예 끄고 싶으면 yeon.html 에서 이 파일을 부르는 줄만 지우면
 * 된다. sky.js 는 이 파일이 없어도 혼자 잘 돈다.
 * ══════════════════════════════════════════════════════════════════ */

(() => {
  'use strict';
  if (!window.SKY) return;

  const CFG = {
    cache:  15,     // 받아 온 날씨를 몇 분 동안 다시 쓸지
    retry:  10,     // 실패했을 때 몇 분 뒤에 다시 해볼지
    wait:   6000,   // 응답을 몇 ms 까지 기다릴지 (넘으면 포기하고 폴백)
    drops:  true    // 비·눈 입자를 그릴지
  };

  const KEY   = 'domodachill.sky.weather';
  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
  const quiet = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ */
  /* 1. 날씨 코드 읽기 (WMO 표준 코드 → 하늘을 누르는 정도)                 */
  /* ------------------------------------------------------------------ */

  function decode(code, cloudPct) {
    const c = clamp((cloudPct || 0) / 100, 0, 1);
    const at = (kind, wet, cloud, label, rate) =>
      ({ kind: kind, wet: wet, cloud: Math.max(cloud, c * 0.9), label: label,
         rate: rate || 0, code: code });   // code : 시간바의 바람 버튼이 날씨를 그대로 두고
                                          //        바람만 바꿀 때 쓴다

    if (code >= 95) return at('rain',  1.00, 1.00, '뇌우',       1.0);
    if (code >= 85) return at('snow',  0.90, 0.95, '소낙눈',     0.9);
    if (code >= 80) return at('rain',  0.85, 0.92, '소나기',     0.9);
    if (code >= 77) return at('snow',  0.70, 0.90, '싸락눈',     0.5);
    if (code >= 71) return at('snow',  0.75, 0.92, '눈',         0.7);
    if (code >= 66) return at('snow',  0.80, 0.95, '진눈깨비',   0.6);
    if (code >= 61) return at('rain',  0.80, 0.92, '비',         0.8);
    if (code >= 56) return at('rain',  0.55, 0.90, '어는 이슬비', 0.4);
    if (code >= 51) return at('rain',  0.45, 0.85, '이슬비',     0.35);
    if (code >= 45) return at('fog',   0.25, 0.95, '안개',       0);
    if (code === 3) return at('cloud', 0,    0.80, '흐림',       0);
    if (code === 2) return at('cloud', 0,    0.45, '구름 많음',   0);
    if (code === 1) return at('cloud', 0,    0.20, '구름 조금',   0);
    return           at('clear', 0,    c * 0.3, '맑음',       0);
  }

  /* ------------------------------------------------------------------ */
  /* 2. 받아 오기 — 실패해도 조용히 지나간다                               */
  /* ------------------------------------------------------------------ */

  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (_) { /* 사생활 보호 모드 */ } }
  };

  function fresh(hit, lat, lon) {
    if (!hit || hit.lat !== lat || hit.lon !== lon) return false;
    const age = (Date.now() - hit.t) / 60000;
    return age < (hit.fail ? CFG.retry : CFG.cache);
  }

  async function fetchNow(lat, lon) {
    const url = 'https://api.open-meteo.com/v1/forecast'
              + '?latitude='  + lat
              + '&longitude=' + lon
              + '&current=weather_code,cloud_cover,wind_speed_10m,is_day';

    const stop = new AbortController();
    const bell = setTimeout(() => stop.abort(), CFG.wait);
    try {
      const res = await fetch(url, { signal: stop.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      const c = j && j.current;
      if (!c) throw new Error('모양이 다름');
      return {
        code:  +c.weather_code || 0,
        cloud: +c.cloud_cover  || 0,
        wind:  +c.wind_speed_10m || 0
      };
    } finally {
      clearTimeout(bell);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 3. 비·눈 — 연 앞뒤의 깊이에 따라 원근을 적용한다                      */
  /* ------------------------------------------------------------------ */

  const fx = (() => {
    const host = document.getElementById('sky');
    if (!host || !CFG.drops || quiet) return { set() {} };

    const layers = ['far', 'near'].map(depth => {
      const canvas = document.createElement('canvas');
      canvas.className = 'sky-fx sky-fx--' + depth;
      canvas.setAttribute('aria-hidden', 'true');
      host.append(canvas);
      return { canvas, ctx: canvas.getContext('2d') };
    });
    if (layers.some(layer => !layer.ctx)) return { set() {} };

    // Cache the soft snow sprite once. Gaussian opacity avoids a hard rim
    // without running a blur filter for every particle on every frame.
    const snowflake = document.createElement('canvas');
    const spriteSize = 48;
    snowflake.width = snowflake.height = spriteSize;
    const paint = snowflake.getContext('2d');
    if (!paint) return { set() {} };
    const core = spriteSize / 2;
    const halo = paint.createRadialGradient(core, core, 0, core, core, core);
    for (let i = 0; i <= 8; i++) {
      const radius = i / 8;
      const alpha = Math.exp(-5 * radius * radius);
      halo.addColorStop(radius, `rgba(255,255,255,${i === 8 ? 0 : alpha})`);
    }
    paint.fillStyle = halo;
    paint.fillRect(0, 0, spriteSize, spriteSize);

    const perspective = 1500;
    let W = 0, H = 0;
    let kind = 'clear', rate = 0, wind = 0;
    let bits = [], raf = 0, last = 0;

    function size() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = layers[0].canvas.clientWidth;
      H = layers[0].canvas.clientHeight;
      for (const { canvas, ctx } of layers) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      bits = [];
      fill();
      run(rate > 0 && !document.hidden);
    }

    function fill() {
      const want = rate <= 0 ? 0
        : Math.min(Math.round(W * H / (kind === 'snow' ? 2600 : 3600) * rate), 460);
      while (bits.length > want) bits.pop();
      while (bits.length < want) bits.push(born(true));
    }

    function born(anywhere) {
      const snow = kind === 'snow';
      const near = Math.random() < .29;
      const z = near ? 140 + Math.random() * 680 : -120 - Math.random() * 2500;
      const scale = perspective / (perspective - z);
      const v = snow ? 28 + Math.random() * 28 : 680 + Math.random() * 480;
      return {
        layer: near ? 1 : 0,
        scale,
        x: (Math.random() * (W + 100) - 50 - W / 2) / scale,
        y: ((anywhere ? Math.random() * H : -52) - H * .42) / scale,
        v,
        r: snow ? 2.1 + Math.random() * 2.2 : v / 49,
        a: snow ? .43 + Math.random() * .4 : .22 + Math.random() * .24,
        phase: Math.random() * Math.PI * 2,
        drift: .4 + Math.random() * .9
      };
    }

    function step(now) {
      const dt = Math.min((now - last) / 1000, .05);
      last = now;
      const snow = kind === 'snow';
      const lean = clamp(wind / 42, -.55, .55);
      const pale = (window.SKY.lum || .68) > .6;
      for (const { ctx } of layers) {
        ctx.clearRect(0, 0, W, H);
        ctx.strokeStyle = pale ? 'rgb(58 72 96)' : 'rgb(222 232 246)';
        ctx.lineCap = 'round';
      }

      for (const b of bits) {
        b.y += b.v * dt;
        b.phase += dt * b.drift;
        b.x += (snow ? Math.sin(b.phase) * 16 + lean * 60 : b.v * lean) * dt;
        let x = W / 2 + b.x * b.scale;
        const y = H * .42 + b.y * b.scale;
        if (y > H + 30) {
          Object.assign(b, born(false));
          continue;
        }
        if (x < -50 || x > W + 50) {
          x += x < 0 ? W + 100 : -W - 100;
          b.x = (x - W / 2) / b.scale;
        }
        const { ctx } = layers[b.layer];
        ctx.globalAlpha = b.a * (b.layer ? .86 : .48 + b.scale * .37)
          * (!snow && pale ? 1.25 : 1);
        const radius = b.r * b.scale;
        if (snow) {
          ctx.drawImage(snowflake, x - radius, y - radius, radius * 2, radius * 2);
        } else {
          ctx.lineWidth = Math.max(.38, (pale ? 1.45 : 1.05) * b.scale);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - radius * lean, y - radius);
          ctx.stroke();
        }
      }
      for (const { ctx } of layers) ctx.globalAlpha = 1;
      raf = requestAnimationFrame(step);
    }

    function run(on) {
      if (on && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(step);
      }
      if (!on && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        for (const { ctx } of layers) ctx.clearRect(0, 0, W, H);
      }
    }

    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', () => run(!document.hidden && rate > 0));
    size();

    return {
      set(w) {
        if (kind !== w.kind) bits = [];
        kind = w.kind; rate = w.rate || 0; wind = w.wind || 0;
        fill();
        run(rate > 0 && !document.hidden);
      }
    };
  })();

  /* ------------------------------------------------------------------ */
  /* 4. 굴리기                                                            */
  /* ------------------------------------------------------------------ */

  let shown  = null;
  let shownAt = null;
  let manual = false;      // 시간바에서 날씨를 흉내 내는 중이면 자동 갱신이 덮지 않는다
  let lastRequest = 0;
  let pendingAt = null;

  function apply(raw, from, locationKey = null) {
    const w = raw && { ...decode(raw.code, raw.cloud), wind: raw.wind, from };
    shown = w;
    shownAt = locationKey;
    window.SKY.weather(w);
    fx.set(w || { kind: 'clear' });
    window.dispatchEvent(new CustomEvent('sky:weather', { detail: w }));
    return w;
  }

  async function refresh(force) {
    if (force) manual = false;
    if (manual) return;

    const lat = +window.SKY.where.lat.toFixed(2);
    const lon = +window.SKY.where.lon.toFixed(2);
    const locationKey = lat + ',' + lon;
    if (!force && pendingAt === locationKey) return;
    const request = ++lastRequest;
    pendingAt = null;

    const hit = store.get();
    if (!force && fresh(hit, lat, lon)) {
      if (!hit.fail) apply(hit.raw, '저장해 둔 값', locationKey);
      else if (shownAt !== locationKey) apply(null);
      return;
    }

    pendingAt = locationKey;
    try {
      const raw = await fetchNow(lat, lon);
      if (request !== lastRequest) return;
      store.set({ t: Date.now(), lat: lat, lon: lon, raw: raw });
      apply(raw, '방금 받아 옴', locationKey);
    } catch (err) {
      if (request !== lastRequest) return;
      /* 못 받아 왔다 — 하늘은 시간만으로 칠한 그대로 둔다.
         잠깐 쉬었다 다시 해 본다 (계속 두드리지 않는다) */
      store.set({ t: Date.now(), lat: lat, lon: lon, fail: true });
      if (shownAt !== locationKey) apply(null);
    } finally {
      if (request === lastRequest) pendingAt = null;
    }
  }

  /* 저장해 둔 날씨가 있으면 refresh 가 그 자리에서 알림을 쏘는데, 그러면
     아직 로드되지 않은 yeon.js 가 그 알림을 놓친다. 한 박자 늦춘다 */
  setTimeout(() => refresh(false), 0);

  /* 방문자가 위치 권한을 주면 좌표가 바뀐다 → 그곳 날씨를 새로 받는다.
     (저장해 둔 값은 좌표가 다르면 어차피 안 쓴다) */
  window.addEventListener('sky:where', () => refresh(false));
  setInterval(() => refresh(false), CFG.cache * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(false); });

  /* 시간바가 날씨를 흉내 내 볼 때 쓰는 창구 */
  window.WEATHER = {
    now:     () => shown,
    refresh: refresh,
    decode:  decode,
    fake(code, cloud, wind) {               // 실제로 받아 오지 않고 그려만 본다
      manual = true;
      ++lastRequest;
      pendingAt = null;
      return apply({ code: code, cloud: cloud == null ? 100 : cloud, wind: wind == null ? 12 : wind }, '흉내');
    },
    cfg: CFG
  };
})();
