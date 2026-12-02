/* domodachill — intro motion
 * ⑦ 배지가 화면 왼쪽에서 베이스라인을 따라 굴러 들어오고,
 * 지나가는 자리마다 글자가 하나씩 통통 튀어 올라온다.
 * 글자가 다 차면 공이 살짝 눌렸다가 점프해서 로고 속 제자리(오른쪽 위)로 올라간다.
 * ------------------------------------------------------------------ */

(() => {
  'use strict';

  const svg     = document.getElementById('logo');
  const ball    = document.getElementById('ball');
  const shadow  = document.getElementById('shadow');
  const word    = document.getElementById('word');
  const stage   = document.getElementById('stage');
  const letters = Array.from(word.querySelectorAll('.ltr'));
  const root    = document.documentElement;

  const VB_W = 403;                       // viewBox 가로 (유저 단위)

  /* 타이밍 (ms) --------------------------------------------------- */
  const T = {
    roll: 1350,   // 왼쪽에서 굴러 들어오는 시간
    gap:   170,   // 다 굴러온 뒤 숨 고르는 틈
    ant:   160,   // 점프 전 웅크리기
    hop:   640,   // 점프해서 제자리에 안착
    tail:  280    // 마무리 여운
  };

  /* 로고에서 뽑아낸 실제 좌표 ------------------------------------- */
  const bb     = ball.getBBox();
  const R      = bb.width / 2;            // 공 반지름 (18.03)
  const homeX  = bb.x + R;                // 제자리 x (383.15)
  const homeY  = bb.y + R;                // 제자리 y (18.35)
  const mBB    = letters[2].getBBox();    // 'm' → 평평한 베이스라인
  const baseY  = mBB.y + mBB.height;
  const rollY  = baseY - R;               // 구르는 동안의 중심 y (바닥에 닿은 상태)
  const dropY  = rollY - homeY;           // 제자리에서 바닥까지의 거리 (점프 높이)

  // 글자마다 "공이 여기를 지나가면 튀어나와라" 지점
  const trig = letters.map(el => {
    const b = el.getBBox();
    return b.x + b.width * 0.38;
  });

  shadow.setAttribute('cx', homeX);
  shadow.setAttribute('cy', (baseY + 2.2).toFixed(2));
  shadow.setAttribute('rx', (R * 0.86).toFixed(2));
  shadow.setAttribute('ry', (R * 0.17).toFixed(2));

  /* 유틸 ----------------------------------------------------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const r3    = n => Math.round(n * 1000) / 1000;

  // 굴러오는 감속 (빠르게 들어와서 부드럽게 멈춤)
  const rollEase = p => 1 - Math.pow(1 - p, 2.3);

  // 살짝 넘어갔다 돌아오는 탄성 (점프 착지용)
  const damped = (p, freq, decay) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    const norm = 1 - Math.exp(-decay) * Math.cos(freq * 2 * Math.PI);
    return (1 - Math.exp(-decay * p) * Math.cos(freq * 2 * Math.PI * p)) / norm;
  };

  const easeInOut = p => (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

  const setBall = (dx, dy, rot, sx, sy) => {
    ball.setAttribute('transform',
      `translate(${r3(dx)} ${r3(dy)}) translate(${r3(homeX)} ${r3(homeY)}) ` +
      `rotate(${r3(rot)}) scale(${r3(sx)} ${r3(sy)}) translate(${r3(-homeX)} ${r3(-homeY)})`);
  };

  const setShadow = (dx, s, o) => {
    shadow.setAttribute('transform',
      `translate(${r3(dx)} 0) translate(${r3(homeX)} 0) scale(${r3(s)} 1) translate(${r3(-homeX)} 0)`);
    shadow.setAttribute('opacity', r3(o));
  };

  /* 시작 지점 : 화면 왼쪽 밖, 그리고 "정확히 n바퀴"만큼 떨어진 곳
     (바퀴 수를 정수로 맞춰야 도착했을 때 7이 똑바로 선다) ---------- */
  let startX = 0;
  const computeStart = () => {
    const rect  = svg.getBoundingClientRect();
    const scale = rect.width / VB_W;
    if (!scale) return false;                       // 아직 자리를 안 잡았다
    const homePageX = rect.left + homeX * scale;
    const offPageX  = -(R * scale) - 40;            // 화면 왼쪽 바깥
    const need      = Math.abs((offPageX - homePageX) / scale);
    const turn      = 2 * Math.PI * R;              // 한 바퀴 구르는 거리
    startX = -Math.ceil(need / turn) * turn;

    // 화면이 넓을수록 더 멀리서 오므로 구르는 시간도 같이 늘려준다
    T.roll = clamp(880 + Math.abs(startX) * scale * 0.58, 1150, 1900);
    return true;
  };

  const totalRot = () => (-startX / R) * 180 / Math.PI;

  /* 재생 ----------------------------------------------------------- */
  let raf = 0, t0 = 0, prevDy = 0, prevT = 0, kicked = false, revealed = false;
  const shown = new Array(letters.length).fill(false);

  const render = (t, now) => {

    /* 1) 굴러 들어오기 */
    const p   = clamp(t / T.roll, 0, 1);
    const dx  = startX * (1 - rollEase(p));
    const rot = ((dx - startX) / R) * 180 / Math.PI;   // 미끄러짐 없는 진짜 구름

    /* 2) 지나간 자리마다 글자 하나씩 */
    const lead = homeX + dx + R * 0.5;
    for (let i = 0; i < letters.length; i++) {
      if (!shown[i] && lead > trig[i]) {
        shown[i] = true;
        letters[i].classList.add('in');
      }
    }

    /* 3) 웅크렸다가 제자리로 점프 */
    let dy = dropY, sx = 1, sy = 1;
    const th = t - T.roll - T.gap;

    if (th > 0) {
      if (th < T.ant) {                               // 웅크리기
        const q = th / T.ant;
        dy = dropY + 3.4 * easeInOut(q);
        sx = 1 + 0.17 * q;
        sy = 1 - 0.16 * q;
      } else {                                        // 도약 + 착지 (dy 0 = 로고 속 제자리)
        const q = clamp((th - T.ant) / T.hop, 0, 1);
        dy = (dropY + 3.4) * (1 - damped(q, 1, 4.2));

        const dt  = Math.max(1, now - prevT);
        const v   = (dy - prevDy) / dt;               // 음수 = 위로
        const k   = clamp(-v * 0.62, -0.17, 0.22);    // 속도만큼 늘어나고 눌림
        const ant = Math.max(0, 1 - q * 4);           // 웅크림 → 스트레치 연결
        sx = 1 + 0.17 * ant - k * 0.8;
        sy = 1 - 0.16 * ant + k;

        if (!kicked) { kicked = true; word.classList.add('kick'); }
        if (!revealed && q > 0.45) { revealed = true; root.classList.add('is-done'); }
      }
    }

    prevDy = dy;
    prevT  = now;

    const lift = clamp(1 - dy / dropY, 0, 1);
    setBall(dx, dy, rot, sx, sy);
    setShadow(dx, 1 - 0.55 * lift, 0.11 * (1 - lift));

    return th > T.ant + T.hop + T.tail;
  };

  const frame = now => {
    if (!t0) { t0 = now; prevT = now; }
    if (render(now - t0, now)) { finish(); return; }
    raf = requestAnimationFrame(frame);
  };

  const finish = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    setBall(0, 0, totalRot(), 1, 1);
    setShadow(0, 0.45, 0);
    letters.forEach(el => el.classList.add('in'));
    root.classList.add('is-done');
  };

  const play = () => {
    cancelAnimationFrame(raf);
    t0 = 0; prevDy = dropY; prevT = 0; kicked = false; revealed = false;
    shown.fill(false);
    letters.forEach(el => el.classList.remove('in'));
    word.classList.remove('kick');
    root.classList.remove('is-done');
    // 숨은 탭 등으로 폭이 0 이면 한 프레임 기다렸다 다시 잰다
    if (!computeStart()) { raf = requestAnimationFrame(play); return; }
    setBall(startX, dropY, 0, 1, 1);
    setShadow(startX, 1, 0.11);
    void svg.getBoundingClientRect();                 // reflow → 애니메이션 리셋
    root.classList.add('is-ready');
    raf = requestAnimationFrame(frame);
  };

  /* 개발용 : 콘솔에서 window.__intro.seek(1500) 으로 특정 시점 정지 */
  window.__intro = {
    play,
    T,
    seek(ms) {
      cancelAnimationFrame(raf);
      raf = 0;
      shown.fill(false);
      letters.forEach(el => el.classList.remove('in'));
      word.classList.remove('kick');
      computeStart();
      prevDy = dropY;
      prevT  = 0;
      root.classList.add('is-ready', 'is-frozen');
      render(ms, ms);
    }
  };

  /* 시작 ----------------------------------------------------------- */
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.classList.add('no-motion', 'is-ready');
    computeStart();
    finish();
  } else {
    play();
    stage.addEventListener('click', play);            // 클릭하면 다시 재생
  }
})();
