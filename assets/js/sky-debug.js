/* domodachill — 하늘 시간바 (임시 테스트용)
 * ══════════════════════════════════════════════════════════════════
 * 하루 24시간 동안 하늘이 어떻게 변하는지 눈으로 보려고 붙인 도구입니다.
 * 띠를 끌면 그 시각의 하늘이 바로 화면에 칠해집니다.
 *
 *   지금  — 실제 시각으로 돌아갑니다
 *   ▶     — 하루를 20초에 돌려 봅니다
 *   H 키  — 바를 숨겼다 꺼냅니다
 *
 * 다 보셨으면 yeon.html 에서 이 파일을 부르는 <script> 한 줄만 지우면
 * 흔적 없이 사라집니다. 다른 파일은 이 도구를 전혀 모릅니다.
 * ══════════════════════════════════════════════════════════════════ */

(() => {
  'use strict';
  if (!window.SKY) return;

  const PLAY = 20;    // 재생할 때 하루가 몇 초에 지나가는지
  const STEP = 10;    // 미리보기 띠를 몇 분 간격으로 찍을지

  const pad   = n => (n < 10 ? '0' : '') + n;
  const hhmm  = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
  const dayAt = m => {
    const d = new Date();
    d.setHours(0, m, 0, 0);
    return d;
  };
  const nowMin = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  };

  /* ── 모양 ──────────────────────────────────────────────────────── */

  const css = `
.skydbg {
  position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%);
  z-index: 9999; width: min(700px, calc(100vw - 32px));
  padding: 10px 12px 9px;
  border-radius: 14px;
  background: rgba(14, 18, 34, .72);
  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 10px 40px rgba(0, 0, 0, .35), inset 0 0 0 1px rgba(255, 255, 255, .10);
  color: #fff; font-size: 13px; line-height: 1.4;
  user-select: none; transition: opacity .2s ease, transform .2s ease;
}
.skydbg[hidden] { display: none; }
.skydbg.off { opacity: 0; transform: translateX(-50%) translateY(14px); pointer-events: none; }

.skydbg-head { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
.skydbg-tag {
  font-size: 9.5px; letter-spacing: .04em; padding: 2px 6px; border-radius: 999px;
  background: rgba(255, 180, 90, .18); color: #ffc98a;
  box-shadow: inset 0 0 0 1px rgba(255, 180, 90, .3);
}
.skydbg-head button {
  font: inherit; font-size: 10.5px; color: #fff; cursor: pointer;
  padding: 2.5px 8.5px; border: 0; border-radius: 999px;
  background: rgba(255, 255, 255, .12); transition: background .15s ease;
}
.skydbg-head button:hover { background: rgba(255, 255, 255, .22); }
.skydbg-head button, .skydbg-tag, .skydbg-read { white-space: nowrap; }
.skydbg-head button.on    { background: #fff; color: #16203a; }
.skydbg-read { margin-left: auto; display: flex; align-items: baseline; gap: 10px; }
.skydbg-time { font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.skydbg-sun  { font-size: 11.5px; color: rgba(255, 255, 255, .62); font-variant-numeric: tabular-nums; }
.skydbg-ph   { font-size: 12px; color: #ffd9a8; min-width: 4.5em; text-align: right; }

/* 하루치 하늘을 가로로 눕힌 띠 — 위/가운데/아래 세 칸이 그대로 하늘이다 */
.skydbg-strip { position: relative; height: 32px; border-radius: 6px; overflow: hidden; }
.skydbg-strip i { display: block; height: 33.34%; }
.skydbg-strip input {
  position: absolute; inset: 0; width: 100%; height: 100%;
  margin: 0; padding: 0; background: none; -webkit-appearance: none; appearance: none;
  cursor: ew-resize;
}
.skydbg-strip input::-webkit-slider-thumb {
  -webkit-appearance: none; width: 3px; height: 32px; border-radius: 2px;
  background: #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, .45), 0 0 10px rgba(0, 0, 0, .5);
}
.skydbg-strip input::-moz-range-thumb {
  width: 3px; height: 32px; border: 0; border-radius: 2px;
  background: #fff; box-shadow: 0 0 0 1px rgba(0, 0, 0, .45), 0 0 10px rgba(0, 0, 0, .5);
}
.skydbg-strip input:focus-visible { outline: 2px solid #ffc98a; outline-offset: 2px; }

.skydbg-foot {
  display: flex; justify-content: space-between; margin-top: 5px;
  font-size: 10.5px; color: rgba(255, 255, 255, .42); font-variant-numeric: tabular-nums;
}
.skydbg-where { margin-top: 6px; font-size: 10.5px; color: rgba(255, 255, 255, .38); }

.skydbg-wx { display: flex; align-items: center; gap: 5px; margin-top: 8px; }
.skydbg-wind { margin-top: 6px; }
.skydbg-wx > span:first-child { font-size: 11px; color: rgba(255, 255, 255, .45); margin-right: 1px; }
.skydbg-wx button {
  font: inherit; font-size: 10.5px; color: #fff; cursor: pointer; white-space: nowrap;
  padding: 2.5px 8px; border: 0; border-radius: 999px;
  background: rgba(255, 255, 255, .10); transition: background .15s ease;
}
.skydbg-wx button:hover { background: rgba(255, 255, 255, .2); }
.skydbg-wx button.on { background: #fff; color: #16203a; }
.skydbg-got { margin-left: auto; font-size: 11px; color: rgba(255, 255, 255, .55); white-space: nowrap; }

/* 닫기(x) 와, 닫혀 있을 때 다시 꺼내는 작은 단추 */
.skydbg-x {
  width: 20px; height: 20px; flex: none; margin-left: 2px; padding: 0;
  border: 0; border-radius: 999px; cursor: pointer;
  background: rgba(255, 255, 255, .10); color: rgba(255, 255, 255, .65);
  font: inherit; font-size: 11px; line-height: 1;
  transition: background .15s ease, color .15s ease;
}
.skydbg-x:hover { background: rgba(255, 255, 255, .22); color: #fff; }

.skydbg-open {
  position: fixed; right: 16px; bottom: 16px; z-index: 9999;
  padding: 6px 12px; border: 0; border-radius: 999px; cursor: pointer;
  background: rgba(14, 18, 34, .72);
  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 6px 24px rgba(0, 0, 0, .3), inset 0 0 0 1px rgba(255, 255, 255, .10);
  color: rgba(255, 255, 255, .8);
  font: inherit; font-size: 11.5px; line-height: 1;
  opacity: 0; pointer-events: none; transition: opacity .2s ease, transform .2s ease;
  transform: translateY(8px);
}
.skydbg-open.on { opacity: 1; pointer-events: auto; transform: none; }
.skydbg-open:hover { color: #fff; }

/* 좁은 화면에서는 줄이 접히지 않게 덜 중요한 것부터 뺀다 */
@media (max-width: 460px) {
  .skydbg { padding: 10px 11px 9px; bottom: 12px; }
  .skydbg-head { gap: 6px; }
  .skydbg-tag, .skydbg-sun { display: none; }
  .skydbg-head button { padding: 3.5px 9px; font-size: 11px; }
  .skydbg-read { gap: 8px; }
  .skydbg-time { font-size: 15px; }
  .skydbg-ph { min-width: 0; font-size: 11.5px; }
  .skydbg-foot { font-size: 9.5px; }
  .skydbg-where { font-size: 9.5px; }
  .skydbg-wx { gap: 5px; margin-top: 8px; flex-wrap: wrap; }
  .skydbg-wx > span:first-child { display: none; }
  .skydbg-wx button { padding: 3.5px 9px; font-size: 11px; }
  .skydbg-got { width: 100%; margin-left: 0; text-align: right; }
}`;

  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  /* ── 뼈대 ──────────────────────────────────────────────────────── */

  const box = document.createElement('div');
  box.className = 'skydbg';
  box.innerHTML =
    '<div class="skydbg-head">' +
      '<span class="skydbg-tag">임시</span>' +
      '<button type="button" data-now>지금</button>' +
      '<button type="button" data-play>▶ 하루 보기</button>' +
      '<span class="skydbg-read">' +
        '<span class="skydbg-time"></span>' +
        '<span class="skydbg-sun"></span>' +
        '<span class="skydbg-ph"></span>' +
      '</span>' +
      '<button type="button" class="skydbg-x" data-hide aria-label="시간바 닫기">✕</button>' +
    '</div>' +
    '<div class="skydbg-strip"><i></i><i></i><i></i>' +
      '<input type="range" min="0" max="1439" step="1" aria-label="시각">' +
    '</div>' +
    '<div class="skydbg-foot">' +
      '<span>0시</span><span>4시</span><span>8시</span>' +
      '<span>12시</span><span>16시</span><span>20시</span><span>24시</span>' +
    '</div>' +
    '<div class="skydbg-wx">' +
      '<span>날씨</span>' +
      '<button type="button" data-wx="auto">자동</button>' +
      '<button type="button" data-wx="0">맑음</button>' +
      '<button type="button" data-wx="2">구름</button>' +
      '<button type="button" data-wx="3">흐림</button>' +
      '<button type="button" data-wx="63">비</button>' +
      '<button type="button" data-wx="73">눈</button>' +
      '<span class="skydbg-got"></span>' +
    '</div>' +
    '<div class="skydbg-wx skydbg-wind">' +
      '<span>바람</span>' +
      '<button type="button" data-wd="0">잔잔</button>' +
      '<button type="button" data-wd="6">산들</button>' +
      '<button type="button" data-wd="14">보통</button>' +
      '<button type="button" data-wd="25">셈</button>' +
      '<button type="button" data-wd="40">거셈</button>' +
      '<span class="skydbg-got skydbg-windnow"></span>' +
    '</div>' +
    '<div class="skydbg-where"></div>';
  document.body.appendChild(box);

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'skydbg-open';
  pill.textContent = '시간바';
  document.body.appendChild(pill);

  const rows  = box.querySelectorAll('.skydbg-strip i');
  const range = box.querySelector('input');
  const elT   = box.querySelector('.skydbg-time');
  const elS   = box.querySelector('.skydbg-sun');
  const elP   = box.querySelector('.skydbg-ph');
  const bNow  = box.querySelector('[data-now]');
  const bPlay = box.querySelector('[data-play]');

  /* 위치는 나중에 바뀔 수 있다 — 방문자가 위치 권한을 주면
     시간대로 어림잡던 것이 실제 기기 위치로 갈아끼워진다 */
  const whereLine = box.querySelector('.skydbg-where');
  const showWhere = () => {
    const w = window.SKY.where;
    whereLine.textContent =
      w.place + ' (' + w.how + ') · ' +
      Math.abs(w.lat).toFixed(2) + '°' + (w.lat < 0 ? 'S' : 'N') + ' ' +
      Math.abs(w.lon).toFixed(2) + '°' + (w.lon < 0 ? 'W' : 'E') +
      ' · 고정하려면 ?city=용산 / 안 묻게 하려면 ?geo=0 · ✕ 또는 H 키로 숨기기';
  };
  showWhere();
  window.addEventListener('sky:where', showWhere);

  /* ── 하루치 미리보기 띠 ────────────────────────────────────────── */

  function paintStrip() {
    const g = [[], [], []];
    for (let m = 0; m <= 1440; m += STEP) {
      const c = window.SKY.colors(dayAt(Math.min(m, 1439)));
      const p = (m / 14.4).toFixed(2) + '%';
      for (let k = 0; k < 3; k++) g[k].push(c.css[k] + ' ' + p);
    }
    for (let k = 0; k < 3; k++) {
      rows[k].style.background = 'linear-gradient(to right, ' + g[k].join(', ') + ')';
    }
  }
  paintStrip();

  /* ── 움직임 ────────────────────────────────────────────────────── */

  let live = true;
  let play = 0;

  function draw(min, keepLive) {
    const d = dayAt(min);
    const c = window.SKY.show(keepLive ? null : d);
    range.value = min;
    elT.textContent = hhmm(min);
    elS.textContent = '해 ' + (c.alt >= 0 ? '+' : '') + c.alt.toFixed(1) + '°';
    elP.textContent = c.phase;
    bNow.classList.toggle('on', !!keepLive);
  }

  function goLive() {
    live = true;
    stopPlay();
    draw(nowMin(), true);
  }

  function stopPlay() {
    if (!play) return;
    cancelAnimationFrame(play);
    play = 0;
    bPlay.textContent = '▶ 하루 보기';
    bPlay.classList.remove('on');
  }

  function startPlay() {
    live = false;
    bPlay.textContent = '❚❚ 멈춤';
    bPlay.classList.add('on');
    let m = +range.value, last = performance.now();
    const speed = 1440 / PLAY;                     // 분 / 초
    const step = t => {
      m = (m + (t - last) / 1000 * speed) % 1440;
      last = t;
      draw(Math.floor(m), false);
      play = requestAnimationFrame(step);
    };
    play = requestAnimationFrame(step);
  }

  range.addEventListener('input', () => {
    live = false;
    stopPlay();
    draw(+range.value, false);
  });

  bNow.addEventListener('click', goLive);
  bPlay.addEventListener('click', () => (play ? stopPlay() : startPlay()));

  /* 여닫기 — 바 오른쪽 위의 ✕, 닫혀 있을 때 나오는 '시간바' 단추, H 키 */
  function shut(hide) {
    const hadFocus = (hide ? box : pill).contains(document.activeElement);
    box.classList.toggle('off', hide);
    pill.classList.toggle('on', hide);
    box.inert = hide;
    pill.inert = !hide;
    if (hadFocus) (hide ? pill : bNow).focus({ preventScroll: true });
  }
  shut(false);
  box.querySelector('[data-hide]').addEventListener('click', () => shut(true));
  pill.addEventListener('click', () => shut(false));

  window.addEventListener('keydown', e => {
    if ((e.key !== 'h' && e.key !== 'H') || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.work[open]')) return;
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    shut(!box.classList.contains('off'));
  });

  /* ── 날씨 흉내 ─────────────────────────────────────────────────
     비 오는 날을 기다리지 않고도 어떻게 보이는지 확인할 수 있다.
     '자동' 은 실제 날씨를 다시 받아 온다. */

  const wxRow = box.querySelector('.skydbg-wx');
  const wxGot = box.querySelector('.skydbg-got');

  if (!window.WEATHER) {
    wxRow.style.display = 'none';                 // weather.js 를 뺐을 때
  } else {
    const CLOUD = { '0': 5, '2': 55, '3': 95, '63': 95, '73': 95 };

    wxRow.addEventListener('click', e => {
      const b = e.target.closest('[data-wx]');
      if (!b) return;
      const v = b.dataset.wx;
      wxRow.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      if (v === 'auto') window.WEATHER.refresh(true);
      else window.WEATHER.fake(+v, CLOUD[v], 14);
    });

    /* 바람만 바꿔 본다 — 날씨(맑음/비/눈)는 그대로 두고 세기만 갈아끼운다.
       비 오는 날을 기다리지 않아도 되듯, 센 바람도 기다릴 필요가 없다. */
    const windRow = box.querySelector('.skydbg-wind');
    const windNow = box.querySelector('.skydbg-windnow');

    windRow.addEventListener('click', e => {
      const b = e.target.closest('[data-wd]');
      if (!b) return;
      const w = window.WEATHER.now() || {};
      windRow.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      window.WEATHER.fake(w.code || 0, Math.round((w.cloud || 0) * 100), +b.dataset.wd);
    });

    const showWeather = w => {
      wxGot.textContent = w
        ? '받은 값 : ' + w.label + ' · ' + w.from
        : '받아오지 못함 — 시간만으로 칠한 하늘 그대로';
      /* 연이 얼마나 세게 흔들리는지까지 같이 적어 둔다 (0.55 ~ 1.90 배) */
      /* 배수 식은 yeon.js 의 windOf 와 같아야 한다 */
      windNow.textContent = w
        ? Math.round(w.wind || 0) + 'km/h · 바람 '
          + Math.min(2.6, 0.45 + (w.wind || 0) / 19).toFixed(2) + '배'
        : '';
      if (!w || w.from !== '흉내') {
        wxRow.querySelectorAll('button').forEach(x =>
          x.classList.toggle('on', x.dataset.wx === 'auto'));
      }
      paintStrip();                                // 띠도 날씨를 반영해 다시 칠한다
      draw(+range.value, live);
    };
    window.addEventListener('sky:weather', e => showWeather(e.detail));
    if (window.WEATHER.now()) showWeather(window.WEATHER.now());
  }

  /* 실제 시각을 따라가는 동안에는 바늘도 같이 움직인다 */
  setInterval(() => { if (live && !play) draw(nowMin(), true); }, 20000);

  goLive();
})();
