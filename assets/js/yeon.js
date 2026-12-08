/* domodachill — 연 (project page)
 *
 * 움직임 원칙 (자연스러움을 위해)
 *  1. 사인 스택 대신 '값 잡음(fBm)' 으로 흘러간다 → 반복되는 티가 없다.
 *  2. 스프링(언더댐핑)을 쓰지 않는다 → 튕기거나 덜컹이지 않는다.
 *     위치는 임계 감쇠 평활(SmoothDamp)로만 따라간다. 오버슈트가 구조적으로 없다.
 *  3. 모든 감쇠는 dt 기반 지수 감쇠라 프레임 수에 흔들리지 않는다.
 *  4. 자세(눕기·기울기)는 따로 흔드는 게 아니라 '실제 속도'에서 나온다.
 *  5. 손을 놓으면 바람이 아주 천천히 연을 정면으로 돌려놓는다 (과감쇠, 왕복 없음).
 *  6. 가만히 있을 때도 돌풍(느린 세기 × 잔 떨림)이 연과 꼬리를 같이 때린다.
 *     떨림은 궤적·손과 따로 계산해 그림에만 더하므로 조작감을 흐리지 않는다.
 * ------------------------------------------------------------------ */

(() => {
  'use strict';

  const sky     = document.getElementById('sky');
  const stage   = document.getElementById('stage');
  const kite    = document.getElementById('kite');
  const kiteToggle = document.getElementById('kiteToggle');
  // 안내 문구는 빼 두었다. 다시 넣어도 그대로 돌아가도록 없으면 흉내만 낸다
  const hint    = document.getElementById('hint') ||
                  { classList: { add() {}, remove() {} }, textContent: '' };

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 포커스 테두리는 키보드로 다닐 때만 그린다.
     작품 창을 닫으면 포커스가 맨 앞 연 버튼(#kiteToggle)으로 돌아가는데,
     브라우저는 창의 ✕ 가 테두리를 달고 있었으면 돌아간 자리에도 테두리를
     이어 그린다. 그 테두리가 연을 따라 3D 로 기울어 흰 네모처럼 보였다
     (모바일 Safari 에서 잘 보인다). 손가락·마우스로 누르면 html 에
     .by-pointer 를 달아 테두리를 숨기고(yeon.css), 키를 누르면 뗀다. */
  const rootEl = document.documentElement;
  window.addEventListener('pointerdown', () => rootEl.classList.add('by-pointer'),
                          { capture: true, passive: true });
  window.addEventListener('keydown', e => {
    if (!e.metaKey && !e.ctrlKey && !e.altKey) rootEl.classList.remove('by-pointer');
  }, true);

  const menu = sky.querySelector('.yeon-menu');
  const menuToggle = document.getElementById('menuToggle');
  const mobileMenu = window.matchMedia('(max-width: 760px)');
  // 천이 떨어지고 끌려 나가는 모션은 화면 폭과 상관없이 쓴다 (피씨도 같게).
  // 멈춰 서는 자리는 각자 css 가 정한다 — 모바일은 가운데, 피씨는 오른쪽 끝.
  const flagMotion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const setMobileMenu = open => {
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    menu.inert = mobileMenu.matches && (!open || Boolean(sky.querySelector('.info-panel:not([inert])')));
  };
  const closeMobileMenu = () => {
    menuToggle.focus({ preventScroll: true });
    setMobileMenu(false);
  };
  setMobileMenu(false);
  mobileMenu.addEventListener('change', () => setMobileMenu(false));
  menuToggle.addEventListener('click', () => {
    const open = menuToggle.getAttribute('aria-expanded') !== 'true';
    if (open) setMobileMenu(true);
    else {
      closeMobileMenu();
      selectMenu(null);
    }
  });
  const panelToggles = menu.querySelectorAll('[aria-expanded][aria-controls]');
  const galleryToggle = document.getElementById('galleryToggle');
  const infoPanels = sky.querySelectorAll('.info-panel');
  const flagFlights = new Map();
  // transform 을 읽어 올 때 'none' 을 DOMMatrix 에 넣으면 터진다
  const matrixOf = value =>
    value && value !== 'none' ? new DOMMatrix(value) : new DOMMatrix();
  // 잘라내는 면의 아래 가장자리 = polygon 세 번째 점의 y (숫자만 훑는다)
  const clipHem = value => {
    if (!value || value === 'none') return null;
    const numbers = value.match(/-?[\d.]+/g);
    return numbers && numbers.length >= 6 ? parseFloat(numbers[5]) : null;
  };
  // 모바일 펼침 때 잘라내는 면은 천 여백(--cloth-padding 140px)을 덮을 만큼 넓게 잡는다
  const CLOTH_MARGIN = 160;
  function flyFlag(panel, opening) {
    const previous = flagFlights.get(panel);
    /* 제 왼쪽 끝에서 화면 오른쪽 끝까지. 가운데에 선 모바일도, 오른쪽
       가장자리에 선 피씨도 이 식 하나로 맞는다 (예전 식은 가운데에 있다고
       치고 재서, 피씨에서는 필요한 거리의 두 배 가까이 날아갔다). */
    const distance = sky.clientWidth - panel.offsetLeft + 112;
    const rise = Math.max(24, sky.clientHeight * .062);
    const width = panel.offsetWidth, height = panel.offsetHeight;
    /* 위쪽 끝을 top, 아래쪽 끝을 bottom 에서 자르는 면. 좌우는 천 여백까지 열어 둔다.
       아랫단은 곧은 자가 아니다 — 떨어지는 동안(bow) 가운데가 처지고, 붙들린
       오른쪽보다 왼쪽이 조금 늦게 내려온다. 점 개수는 어느 때나 같아야
       구간 사이가 매끄럽게 이어진다. */
    const HEM = 8;
    const band = (top, bottom, bow = 0) => {
      const points = [`${-CLOTH_MARGIN}px ${top}px`, `${width + CLOTH_MARGIN}px ${top}px`];
      for (let i = HEM; i >= 0; i--) {
        const f = i / HEM;                       // 1 = 집게 쪽(오른쪽), 0 = 왼쪽
        const x = -CLOTH_MARGIN + f * (width + 2 * CLOTH_MARGIN);
        const dip = bow * (.8 * Math.sin(Math.PI * f) - .55 * (1 - f));
        points.push(`${x.toFixed(1)}px ${(bottom + dip).toFixed(1)}px`);
      }
      return `polygon(${points.join(', ')})`;
    };
    const full = band(-CLOTH_MARGIN, height + CLOTH_MARGIN);
    // 이어 붙일 자리는 반드시 취소 '전에' 읽어 둔다 (취소하면 원위치로 돌아간다)
    const style = getComputedStyle(panel);
    const resumeFrom = previous && style.transform !== 'none' ? style.transform : null;
    const resumeClip = previous && style.clipPath !== 'none' ? style.clipPath : null;
    previous?.cancel();
    panel.classList.toggle('flag-exiting', !opening);

    let frames, duration, easing = 'linear';
    if (opening && resumeClip) {
      // 닫는 중 다시 열면 현재 위치와 펼쳐진 모양에서 이어 간다.
      frames = [
        { transform: resumeFrom || 'none', clipPath: resumeClip },
        { transform: 'none', clipPath: full }
      ];
      duration = 460;
      easing = 'cubic-bezier(.21,.63,.35,1)';
    } else if (opening) {
      /* 들어올 때 : 위쪽 가장자리는 손에 붙들린 채, 말아 쥐고 있던 아랫단을
         놓아 버린다. 그래서 처음엔 느리고 떨어질수록 빨라진다 (중력).
         끝에서 브레이크를 밟지 않는다 — 멎는 건 천이 팽팽해져서다.
         다 내려온 뒤에도 조금 더 열어 두는 건, 제 무게로 늘어난 밑단이
         잘리지 않게 하려는 것이다. 늘어지고 출렁이는 몫은 천이 직접 한다
         (아래 sag 스프링과 shiver). */
      frames = [
        /* 두 구간이지만 이어 보면 하나의 포물선(자유낙하)이다. 중간 키프레임은
           그 포물선이 그 시각에 가 있을 자리에 두고, 가감속도 거기 맞춰 잇는다.
           (이어진 자리에서 속도가 꺾이면 '툭' 걸리는 게 바로 보인다) */
        { clipPath: band(0, 0), easing: 'cubic-bezier(.17,.02,.5,.04)' },
        { offset: .34, clipPath: band(0, height * .3, 26),
          easing: 'cubic-bezier(.4,.28,.65,.55)' },
        // 다 내려온 자리에서 천이 팽팽해지며 멎는다 (멎는 충격은 sag 스프링이 받는다)
        { offset: .62, clipPath: band(0, height + 92, 9), easing: 'cubic-bezier(.3,.6,.4,1)' },
        { clipPath: full }
      ];
      duration = 1060;
    } else {
      /* 나갈 때 : 패널의 transform 은 천 전체가 아니라 '집게(오른쪽 위 X)' 의 궤적이다.
         (transform-origin 이 그 자리에 있다. 몸통이 뒤로 늘어나며 따라오는 건
          아래 drag 스프링이 천 스스로 하게 한다)
         손은 한 번 잡으면 멈추지 않는다 — 쥐고, 당기고, 빠져나갈 때까지
         한 동작이다. 그래서 구간을 나누지 않고 가감속 하나로만 간다.
         (채고 → 멈칫 → 다시 가면 그 멈칫하는 데서 툭 끊겨 보인다)
         돌림은 적게 둔다. 많이 돌릴수록 뒤쪽 귀퉁이가 왼쪽으로 뻗쳐서
         화면 밖으로 나가는 데 그만큼 더 걸린다. */
      const away = `translate(${distance * 1.6}px, ${-rise * 1.15}px) rotate(8deg)`;
      const path = [
        { transform: resumeFrom || 'translate(0px, 0px) rotate(0deg)' },
        { transform: away }
      ];
      // 펼쳐지던 중에 접으면, 펼쳐진 만큼에서 시작해 전체 모습으로 되돌린 뒤 날린다
      frames = path.map(frame => ({ ...frame, clipPath: full }));
      if (resumeClip) frames[0].clipPath = resumeClip;
      duration = resumeFrom ? 760 : 1020;
      /* 처음부터 바로 움직이고(멈칫하지 않는다), 가운데에서 가장 빠르다.
         끝의 완만한 구간은 이미 화면 밖이라 보이지 않는다 — 대신 그만큼
         일찍 거리를 벌어 두는 셈이라, 사라지기 전에 여유 있게 빠져나간다. */
      easing = 'cubic-bezier(.33,.12,.5,.82)';
    }
    const animation = panel.animate(frames, { duration, easing, fill: 'both' });
    flagFlights.set(panel, animation);
    animation.onfinish = () => {
      if (flagFlights.get(panel) !== animation) return;
      panel.classList.remove('flag-exiting');
      flagFlights.delete(panel);
      animation.cancel();
    };
  }

  const stopFlagFlights = () => {
    for (const animation of flagFlights.values()) animation.cancel();
    flagFlights.clear();
    infoPanels.forEach(panel => panel.classList.remove('flag-exiting'));
  };
  flagMotion.addEventListener('change', stopFlagFlights);
  mobileMenu.addEventListener('change', stopFlagFlights);

  const selectMenu = button => {
    panelToggles.forEach(toggle => {
      const expanded = toggle === button;
      toggle.setAttribute('aria-expanded', String(expanded));
      const panel = document.getElementById(toggle.getAttribute('aria-controls'));
      if (panel.inert === expanded) {
        if (flagMotion.matches && panel.animate) flyFlag(panel, expanded);
        panel.inert = !expanded;
      }
    });
    if (mobileMenu.matches) {
      setMobileMenu(menuToggle.getAttribute('aria-expanded') === 'true');
    }
  };

  const closeMenuPanel = () => {
    const activeToggle = menu.querySelector('[aria-expanded="true"]');
    if (!activeToggle) return;
    selectMenu(null);
    const target = mobileMenu.matches && menu.inert ? menuToggle : activeToggle;
    target.focus({ preventScroll: true });
  };

  menu.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) {
      if (mobileMenu.matches) closeMobileMenu();
      return;
    }
    if (button === galleryToggle) {
      selectMenu(null);
      if (mobileMenu.matches) closeMobileMenu();
      loadPosters();
      openWork(0, mobileMenu.matches ? menuToggle : galleryToggle);
      return;
    }
    const opening = button.getAttribute('aria-expanded') !== 'true';
    selectMenu(opening ? button : null);
    const panelId = button.getAttribute('aria-controls');
    if (opening) document.getElementById(panelId).querySelector('.info-close').focus({ preventScroll: true });
  });
  sky.querySelectorAll('.info-close').forEach(button => {
    button.addEventListener('click', closeMenuPanel);
  });

  /* 꼬리는 yeon.html 에서 뺐다. 그 svg 가 없으면 꼬리에 관한 것은
     만들지도, 계산하지도, 그리지도, 잡히지도 않는다.
     마크업을 되살리면 아래 코드가 그대로 다시 돈다. */
  const HAS_TAIL = !!document.getElementById('tail');

  /* 조절값 --------------------------------------------------------- */
  const CFG = {
    /* 비행 */
    /* 화면 안에서 흘러다니는 폭. 연이 한자리에 붙어 있으면 떠 있는 것처럼
       안 보이지만, 너무 크면 가운데를 자꾸 비운다 */
    roamX: 0.034,     // 화면 가로의 ±3.4% 안에서 흘러다닌다
    roamY: 0.021,
    roamZ: 90,        // 앞뒤로도 오가서 크기가 미묘하게 변한다
    flow:  0.052,     // 궤적이 흘러가는 속도 (작을수록 느긋)

    /* 손 */
    holdTime: 0.12,   // 잡았을 때 손을 따라오는 시간 (짧을수록 딱 붙는다). 공기에 밀려 살짝 늦게 따라온다
    letGo:    2.6,    // 놓은 자리에서 제 궤적으로 돌아오는 시간 (길수록 느긋)
    hoverScale: 1.045,

    /* 커서가 올라가면 만지는 쪽으로 기운다 (letter.html 의 봉투와 같은 방식) */
    touchLean: 0.055, // 커서 쪽으로 따라가는 거리 (연 폭 대비)
    touchTiltX: 4.6,  // 위아래로 눌리는 각도 (도)
    touchTiltY: 5.4,  // 좌우로 눌리는 각도
    touchEase:  0.16, // 따라붙는 더딤

    /* 꼬리를 원단처럼 집기 */
    grabR:    340,    // 천에서 이만큼 안이면 집힌다 (꼬리 좌표 단위)
    tailHold: 0.42,   // 천이 팽팽해진 뒤 연이 끌려오는 더딤
    tailTug:  1,      // 팽팽해지면 천이 손끝에 닿을 때까지 연이 딸려온다
    tailSpin: 0.3,    // 천을 끌 때는 연이 덜 돈다
    tailFling: 80,    // 천을 놓을 때 남는 회전 기세 (도/초) — 팽이처럼 돌지 않게

    /* 회전 — 바람이 정면으로 되돌린다 */
    spinPerPx: 0.42,  // 가로로 1px 끌 때 돌아가는 각도
    spinDecay: 0.62,  // 돌던 기세가 줄어드는 시간상수 (공기 저항)
    faceTorque: 0.35,  // 정면으로 돌려놓는 힘 (과감쇠가 되도록 작게)

    /* 자세 */
    bank: 0.055,      // 가는 방향으로 눕는 정도 (px/s 당 도)
    tilt: 0.035,
    pitchBias: -13,    // 늘 살짝 숙여서 책 윗면(종이 단면)이 보이게

    /* 바람결 — 가만히 있어도 천천히, 살짝씩 흔들린다 */
    gustSlow:  0.19,   // 바람 세기가 바뀌는 빠르기
    gustRate:  0.55,   // 흔들리는 빠르기 (한 번에 2~4초)
    gustFloor: 0.45,   // 잔잔할 때도 남아 있는 움직임
    gustEase:  0.42,   // 흔들림이 각도에 묻어나는 시간 (클수록 뭉근하다)
    jitterX:   0.075,  // 연 폭 대비 흔들리는 폭
    jitterY:   0.060,
    lift:      0.055,  // 바람이 받치면 살짝 떠오른다 (연 폭 대비)
    gustYaw:   4.6,    // 바람결에 기우는 각도 (도)
    gustRoll:  5.2,
    gustPitch: 3.0,
    gustWind:  0.16,   // 같은 바람결이 꼬리에도 전해진다
    holdCalm:  0.4,    // 손에 쥐고 있으면 덜 움직인다

    /* 팔랑임 — 종이 한 장이 바람에 떠는 느낌. 가운데를 축으로 아주 얕게 */
    flutRate: 3.0,     // 팔랑이는 빠르기 (한 번 오가는 데 1초 남짓)
    flutYaw:  0.7,     // 좌우로 팔랑이는 각도 (도) — 휘는 결이 본체라 아주 조금만
    flutRoll: 0.5,     // 비스듬히 떠는 각도

    /* 바람·꼬리 */
    windDir:  1,      // +1 = 왼쪽에서 오른쪽으로
    ribPush:  1.70,   // 연줄(띠)이 바람에 밀리는 정도
    ribWave:  1.80,   // 연줄이 물결치듯 휘청이는 정도

    gravity:  3.0,
    wind:     4.0,   // 끈이 가늘어 예전만큼 세게 밀 필요가 없다
    flap:     2.6,
    tailDrag: 0.085,
    damp:     0.972,
    zGain:    0.85,   // 앞뒤(z)로 펄럭이는 비중
    zPull:    0.004,  // 너무 멀리 나가지 않게 당기는 힘
    twist:    0.8     // 띠가 비틀리는 각도 (rad)
  };

  /* 꼬리 기하 — tail.svg 와 동일
     끈 3가닥(x = 0 / 982 / 1964)에 자음이 420.31 간격으로 매달린다 */
  const TAIL = {
    len: 2772, svgW: 1964,
    x: [0, 982, 1964],                 // 끈 위치 (연 왼끝 / 가운데 / 오른끝)
    font: 748.19, first: 100, step: 420.31,
    cols: [['ㄱ', 'ㄱ', 'ㄷ', 'ㅇ', 'ㅇ', 'ㅇ', 'ㅊ'],
           ['ㄴ', 'ㅁ', 'ㅎ', 'ㅅ', 'ㅇ', 'ㅇ', 'ㅅ'],
           ['ㅇ', 'ㅈ', 'ㅇ', 'ㅇ', 'ㅇ', 'ㅈ', 'ㅂ']]
  };
  const N    = 22;
  const SEG  = TAIL.len / (N - 1);
  const SVGNS = 'http://www.w3.org/2000/svg';

  /* 부드러운 잡음 : 값 잡음 + fBm (사인 스택보다 자연스럽다) ------- */
  const rnd = i => {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  };
  const noise = (x, seed) => {
    const i = Math.floor(x), f = x - i;
    const u = f * f * f * (f * (f * 6 - 15) + 10);   // smootherstep : 꺾임이 없다
    return rnd(i + seed * 97) * (1 - u) + rnd(i + 1 + seed * 97) * u;
  };
  const fbm = (x, seed) => noise(x, seed) * 0.62
                         + noise(x * 2.03 + 11.3, seed + 3) * 0.26
                         + noise(x * 4.11 + 7.7, seed + 6) * 0.12;

  /* 바람 한 갈래 : 느린 두 겹만 쓴다. fbm 의 빠른 옥타브를 넣으면
     잔떨림이 섞여 '오류 난 것처럼' 보인다. 자르지 않고 눌러서 -1~1 로. */
  const gust = (x, seed) => {
    const v = (noise(x, seed) * 0.78 + noise(x * 1.93 + 5.1, seed + 3) * 0.22) * 1.7;
    return v / Math.sqrt(1 + v * v);
  };

  /* 돌풍 한 프레임치. 시각을 받는 함수라 '지난 시각의 같은 돌풍' 도 다시
     구할 수 있다 — 줄연 칸마다 조금씩 늦게 도착한 같은 바람을 먹이려면
     그게 필요하다. 맨 앞 연과 뒤 칸이 각자 제 잡음으로 떨면, 바람이 부는
     순간에 같이 움찔하지 않아서 '바람' 으로 읽히지 않는다. */
  const gustAt = t => {
    if (reduce) return [0, 0];
    const env = (CFG.gustFloor + (1 - CFG.gustFloor) * (0.5 + 0.5 * fbm(t * CFG.gustSlow, 21)))
              * Math.sqrt(windGain);
    return [gust(t * CFG.gustRate, 22) * env,
            gust(t * CFG.gustRate * 1.83 + 4.4, 23) * env];
  };

  /* 임계 감쇠 평활 : 목표를 지나치지 않고 부드럽게 붙는다 ---------- */
  const V = {};
  const smooth = (cur, target, time, dt, key) => {
    if (time <= 0) return target;
    const w = 2 / time;
    const x = w * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = cur - target;
    const temp = ((V[key] || 0) + w * change) * dt;
    V[key] = ((V[key] || 0) - w * temp) * e;
    return target + (change + temp) * e;
  };

  /* 상태 ----------------------------------------------------------- */
  const S = {
    x: 0, y: 0, z: 0,            // 화면상의 현재 위치
    offX: 0, offY: 0,            // 궤적에서 벗어난 양 (손으로 끌어낸 만큼)
    vxs: 0, vys: 0,              // 다듬은 속도 (px/s) — 자세를 여기서 뽑는다
    rotY: 0, vRotY: 0, rotZ: 0, rotX: 0,
    jx: 0, jy: 0,                // 바람결에 흔들리는 양 (궤적·손과 섞지 않는다)
    jYaw: 0, jRoll: 0, jPitch: 0,
    open: false, sp: 0,          // 줄연을 펼쳤나 / 펼쳐진 정도
    pick: -1,                    // 커서가 올라가 있는 뒤 연 (-1 = 없음)
    hx: 0, hy: 0, hrx: 0, hry: 0, // 커서를 따라 만져지는 양
    fYaw: 0, fRoll: 0, bflip: false, // 종이가 팔랑이는 양
    cx: 0, cy: 0,                // 펼친 만큼 맨 앞 연이 비켜 주는 양
    gx: 0, gy: 0,                // 뒤 연을 끌면 줄에 끌려 딸려 오는 양
    spinIn: 0, vIn: 0,           // 줄을 타고 건너오는 비틀림 (아직 덜 도착한 몫)
    scale: 1, hover: false,
    grab: null
  };

  let unit = 8, vw = 1200, vh = 800, kwPx = 200, lift = 0;
  const measure = () => {
    kwPx = kite.offsetWidth || 200;
    // css 에서 연을 위로 올려 둔 양 (펼칠 때 그만큼 되돌려야 한다)
    lift = (parseFloat(getComputedStyle(document.documentElement)
             .getPropertyValue('--lift')) || 0) * kwPx * 1.4114;
    unit = TAIL.svgW / Math.max(1, kite.offsetWidth);
    vw = window.innerWidth;
    vh = window.innerHeight;
    measureTrain();
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* 바깥 바람 — weather.js 가 실제 풍속을 알려 주면 그만큼 세게 분다.
     weather.js 가 없거나 날씨를 못 받아 오면 1 로 남아, 지금까지와
     똑같이 움직인다. 움직임을 줄이도록 설정한 기기에서는 쓰지 않는다.

       잔잔(0km/h) 0.55배 — 보통(12km/h) 1배 — 거셈(35km/h↑) 1.9배 */
  /* 받아 온 풍속(km/h)을 '바람 배수' 로 바꾼다. 아래 값들이 전부 여기에
     매달려 있다 — 천이 펄럭이는 깊이, 연줄이 밀리고 휘청이는 정도,
     연이 너울거리는 폭.
       0km/h 0.45 · 6 0.77 · 12 1.08 · 25 1.77 · 40↑ 2.60 */
  const windOf = w => (w ? clamp(0.45 + (w.wind || 0) / 19, 0.45, 2.6) : 1);

  let windGain = 1, windWant = 1;
  /* 천의 시계 — 바람이 셀수록 빨리 간다. 시간에 곱하지 않고 쌓아 가야
     바람이 바뀔 때 결이 툭 튀지 않는다. */
  let clothClock = 0;
  if (!reduce) {
    /* 이미 받아 둔 날씨가 있으면 그걸로 시작한다 (불러오는 순서와 무관하게) */
    if (window.WEATHER && window.WEATHER.now()) {
      windWant = windGain = windOf(window.WEATHER.now());
    }
    window.addEventListener('sky:weather', e => { windWant = windOf(e.detail); });
  }

  /* 꼬리 : 3D verlet 줄 3가닥 -------------------------------------
     마디마다 z 를 가진다. 바람이 결(접선) 둘레를 돌며 때리기 때문에
     끈이 화면 안팎으로 넘실대고, 매달린 글자도 같이 뒤집힌다. */
  const ropes = TAIL.x.map(x0 => {
    const r = [];
    for (let i = 0; i < N; i++)
      r.push({ x: x0, y: i * SEG, z: 0, ox: x0, oy: i * SEG, oz: 0 });
    return r;
  });

  // 가닥마다 끈 하나 + 글자 일곱
  const strands = !HAS_TAIL ? [] : TAIL.x.map((x0, idx) => {
    const g = document.getElementById('strand' + idx);
    const line = document.createElementNS(SVGNS, 'path');
    line.setAttribute('class', 'string');
    g.appendChild(line);
    const letters = TAIL.cols[idx].map(ch => {
      const t = document.createElementNS(SVGNS, 'text');
      t.setAttribute('class', 'letter');
      t.textContent = ch;
      g.appendChild(t);
      return t;
    });
    return { line, letters };
  });

  // 그릴 때 구한 마디의 꼬리 좌표 (집을 자리를 찾을 때 그대로 쓴다)
  const PR = ropes.map(() => Array.from({ length: N }, () => [0, 0]));

  const stepRope = (rope, idx, t, wind, facing, dragX, dragY, pin, tip) => {
    // 뿌리 두 점은 연에 붙어 있다
    for (let i = 0; i < 2; i++) {
      const p = rope[i];
      p.x = TAIL.x[idx];  p.y = i * SEG;  p.z = 0;
      p.ox = p.x;  p.oy = p.y;  p.oz = p.z;
    }

    for (let i = 2; i < N; i++) {
      const p = rope[i], q = rope[i - 1];

      if (i === pin) {                                  // 손끝에 집힌 자리
        p.ox = p.x;  p.oy = p.y;  p.oz = p.z;           // 손의 속도를 그대로 갖는다
        p.x  = tip[0];  p.y = tip[1];
        continue;
      }

      const vx = (p.x - p.ox) * CFG.damp;
      const vy = (p.y - p.oy) * CFG.damp;
      const vz = (p.z - p.oz) * CFG.damp;
      p.ox = p.x;  p.oy = p.y;  p.oz = p.z;

      const s = i / (N - 1);
      const grip = 0.06 + 0.94 * Math.pow(s, 1.25);     // 뿌리는 뻣뻣, 끝은 하늘하늘
      const push = wind * CFG.wind * 0.95 * grip;

      let fx = (push * CFG.windDir + dragX * Math.pow(s, 1.15)) * facing;
      let fy = CFG.gravity * (1 - 0.2 * wind) + dragY * Math.pow(s, 1.15);
      let fz = -p.z * CFG.zPull;                        // 너무 멀리 나가지 않게

      // 결에 수직인 두 축 : a 는 화면 안, b 는 앞뒤
      let tx = p.x - q.x, ty = p.y - q.y, tz = p.z - q.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;  ty /= tl;  tz /= tl;
      let ax = ty, ay = -tx;
      const al = Math.hypot(ax, ay) || 1;
      ax /= al;  ay /= al;
      const bx = -tz * ay, by = tz * ax, bz = tx * ay - ty * ax;

      // 파동이 결 둘레를 돌면서 지나간다 → 앞뒤로도 펄럭인다
      const beat = (Math.sin(t * 0.0039 - i * 0.92 + idx * 1.3)
                  + 0.5 * Math.sin(t * 0.0076 - i * 1.62 + idx * 0.7))
                 * CFG.flap * wind * (0.1 + 0.9 * Math.pow(s, 1.35));
      const spin = t * 0.0015 - i * 0.5 + idx * 2.1;
      const ca = Math.cos(spin), sa = Math.sin(spin) * CFG.zGain;

      fx += (ax * ca + bx * sa) * beat;
      fy += (ay * ca + by * sa) * beat;
      fz += (            bz * sa) * beat;

      p.x += vx + fx;  p.y += vy + fy;  p.z += vz + fz;
    }

    for (let k = 0; k < 5; k++) {                       // 길이 제약 (3D)
      for (let i = 1; i < N - 1; i++) {
        // 연에 붙은 뿌리와 손끝에 집힌 자리는 꿈쩍 않는다
        const wa = (i <= 1 || i === pin) ? 0 : 1;
        const wb = (i + 1 === pin) ? 0 : 1;
        const sum = wa + wb;
        if (!sum) continue;
        const a = rope[i], b = rope[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const d  = Math.hypot(dx, dy, dz) || 1;
        const f  = (d - SEG) / d;
        const ka = f * wa / sum, kb = f * wb / sum;
        a.x += dx * ka;  a.y += dy * ka;  a.z += dz * ka;
        b.x -= dx * kb;  b.y -= dy * kb;  b.z -= dz * kb;
      }
    }
  };

  /* 그리기 : 원근 투영 + 빛 --------------------------------------- */
  const F = 2600, PCX = 982;                            // 초점거리 / 투영 중심
  const LIGHT = [-0.33, -0.63, 0.70];                   // 왼쪽 위 앞에서 오는 빛

  const proj = (x, y, z) => {
    const s = F / (F - z);
    return [PCX + (x - PCX) * s, y * s, s];
  };

  // 길이 L 지점의 위치와 결
  const along = (rope, L) => {
    const f = clamp(L / SEG, 0, N - 1.001);
    const i = Math.floor(f), u = f - i;
    const a = rope[i], b = rope[i + 1];
    return {
      i,
      x: a.x + (b.x - a.x) * u,
      y: a.y + (b.y - a.y) * u,
      z: a.z + (b.z - a.z) * u,
      tx: b.x - a.x, ty: b.y - a.y, tz: b.z - a.z
    };
  };

  const drawStrand = (rope, idx, t) => {
    const { line, letters } = strands[idx];

    // 1) 끈
    let d = '';
    for (let i = 0; i < N; i++) {
      const p = proj(rope[i].x, rope[i].y, rope[i].z);
      PR[idx][i][0] = p[0];  PR[idx][i][1] = p[1];
      d += (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1);
    }
    line.setAttribute('d', d);

    // 2) 매달린 글자 : 끈을 따라 서고, 바람에 뒤집힌다
    for (let k = 0; k < letters.length; k++) {
      const L = TAIL.first + k * TAIL.step;
      const a = along(rope, L);
      const tl = Math.hypot(a.tx, a.ty, a.tz) || 1;
      const tx = a.tx / tl, ty = a.ty / tl, tz = a.tz / tl;

      // 종이 면의 방향 (결 둘레로 천천히 비틀린다)
      let nx = ty, ny = -tx;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;  ny /= nl;
      const bx = -tz * ny, by = tz * nx, bz = tx * ny - ty * nx;
      const ph = Math.sin(t * 0.0013 - L * 0.0021 + idx * 1.7) * CFG.twist;
      const cp = Math.cos(ph), sp = Math.sin(ph);

      // 폭 방향 : 앞뒤로 돌면 화면에서 납작해진다 (뒤집히면 뒷면이 보인다)
      const wx = nx * cp + bx * sp;
      const wy = ny * cp + by * sp;
      const wz =           bz * sp;

      const [px, py, sc] = proj(a.x, a.y, a.z);
      // 글자는 원본처럼 서 있고, 끈이 기운 만큼만 살짝 따라 기운다
      const deg = Math.atan2(wy, wx) * 180 / Math.PI * 0.28;
      const flat = Math.hypot(wx, wy);                  // 앞뒤로 돌수록 0 에 가까워짐
      const size = TAIL.font * sc;

      // 면 법선으로 밝기
      const mx = ty * wz - tz * wy, my = tz * wx - tx * wz, mz = tx * wy - ty * wx;
      const ml = Math.hypot(mx, my, mz) || 1;
      const lam = Math.abs((mx * LIGHT[0] + my * LIGHT[1] + mz * LIGHT[2]) / ml);
      const v = Math.round(34 + 46 * lam);

      letters[k].setAttribute('transform',
        `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${flat.toFixed(3)} 1)`);
      letters[k].setAttribute('font-size', size.toFixed(1));
      letters[k].setAttribute('fill', `rgb(${v},${v},${v + 1})`);
    }
  };

  /* 화면 ↔ 꼬리 좌표 ------------------------------------------------
     꼬리는 3D 로 기울어 비치는 평면이라 단순 비례로는 어긋난다
     (아래로 갈수록 20% 넘게 벌어진다). 네 모서리에 보이지 않는 점을
     심어 두고 그 화면 위치로 사영변환 여덟 계수를 매 프레임 맞춘다. */
  const tailSvg = document.getElementById('tail');
  const cal = !HAS_TAIL ? [] :
    [[0, 0], [TAIL.svgW, 0], [0, TAIL.len], [TAIL.svgW, TAIL.len]].map(([u, v]) => {
    const r = document.createElementNS(SVGNS, 'rect');
    r.setAttribute('x', u - 0.5);  r.setAttribute('y', v - 0.5);
    r.setAttribute('width', 1);    r.setAttribute('height', 1);
    r.setAttribute('fill', 'none');
    tailSvg.appendChild(r);
    return { el: r, u, v };
  });

  const solve = (A, b, n) => {                          // 가우스 소거
    for (let i = 0; i < n; i++) {
      let pv = i;
      for (let r = i + 1; r < n; r++)
        if (Math.abs(A[r][i]) > Math.abs(A[pv][i])) pv = r;
      if (Math.abs(A[pv][i]) < 1e-12) return null;      // 연이 모로 서면 풀리지 않는다
      if (pv !== i) {
        const t = A[pv]; A[pv] = A[i]; A[i] = t;
        const u = b[pv]; b[pv] = b[i]; b[i] = u;
      }
      for (let r = i + 1; r < n; r++) {
        const f = A[r][i] / A[i][i];
        if (!f) continue;
        for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let v = b[i];
      for (let c = i + 1; c < n; c++) v -= A[i][c] * x[c];
      x[i] = v / A[i][i];
    }
    return x;
  };

  let H = null;
  const calibrate = () => {
    if (!HAS_TAIL) return false;
    const A = [], b = [];
    for (const c of cal) {
      const r = c.el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      A.push([x, y, 1, 0, 0, 0, -x * c.u, -y * c.u]);  b.push(c.u);
      A.push([0, 0, 0, x, y, 1, -x * c.v, -y * c.v]);  b.push(c.v);
    }
    H = solve(A, b, 8);
    return !!H;
  };

  const toCloth = (x, y) => {                           // 화면 → 꼬리 좌표
    if (!H) return null;
    const w = H[6] * x + H[7] * y + 1;
    if (Math.abs(w) < 1e-9) return null;
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  };

  /* 천 위에서 집을 자리 찾기 : 끈에서 가장 가까운 마디 */
  const tailHit = (x, y) => {
    if (!HAS_TAIL) return null;                  // 잡을 꼬리가 없다
    if (!calibrate()) return null;
    const uv = toCloth(x, y);
    if (!uv) return null;
    const [u, v] = uv;
    if (v < -TAIL.len * 0.1 || v > TAIL.len * 1.2) return null;
    let best = null;
    for (let r = 0; r < PR.length; r++) {
      const P = PR[r];
      for (let i = 1; i < N - 1; i++) {
        const ax = P[i][0], ay = P[i][1];
        const dx = P[i + 1][0] - ax, dy = P[i + 1][1] - ay;
        const L2 = dx * dx + dy * dy || 1;
        let t = ((u - ax) * dx + (v - ay) * dy) / L2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + dx * t - u, ay + dy * t - v);
        if (!best || d < best.d)
          best = { rope: r, node: clamp(i + (t > 0.5 ? 1 : 0), 2, N - 1), d };
      }
    }
    return best && best.d < CFG.grabR ? best : null;
  };

  /* 집은 자리를 손끝으로 끌고 간다.
     줄 길이를 넘기면 더 늘어나지 않고, 넘긴 만큼 연이 딸려온다
     (팽팽해진 천을 당기면 연이 끌려오는 것과 같다). */
  const aimTail = () => {
    const g = S.grab;
    if (!calibrate()) return;
    const uv = toCloth(g.cx, g.cy);
    if (!uv) return;

    const p  = ropes[g.rope][g.node];
    const sc = F / (F - p.z);                           // 내가 준 원근을 되돌린다
    let tx = PCX + (uv[0] - PCX) / sc, ty = uv[1] / sc;

    const dx = tx - TAIL.x[g.rope], dy = ty - SEG;      // 연에 붙어 있는 자리에서
    const d  = Math.hypot(dx, dy) || 1;
    const lim = (g.node - 1) * SEG * 0.999;           // 줄이 닿는 끝까지
    let ex = 0, ey = 0;
    if (d > lim) {
      ex = dx * (d - lim) / d;  ey = dy * (d - lim) / d;
      tx -= ex;  ty -= ey;
    }

    // 모자란 만큼을 늘 '지금 자리 + 남은 거리' 로 둔다 → 당기는 동안
    // 연이 계속 끌려오다가 천이 손끝에 닿으면 저절로 멎는다
    g.tip = [tx, ty];
    g.tx  = S.x + ex / unit * CFG.tailTug;
    g.ty  = S.y + ey / unit * CFG.tailTug;
  };

  /* 책에 드는 빛 : 면의 법선을 연의 자세로 돌려 밝기를 구한다 ----- */
  const DEG = Math.PI / 180;
  const faces = [
    ['.face.front', 0, 0,  1],
    ['.face.back',  0, 0, -1],
    ['.spine',     -1, 0,  0],
    ['.fore',       1, 0,  0],
    ['.cap-top',    0, -1, 0],
    ['.cap-bot',    0,  1, 0]
  ].map(([sel, x, y, z]) => ({ sel, el: kite.querySelector(sel), n: [x, y, z] }))
   .filter(f => f.el);

  const lightFaces = (rx, ry, rz) => {
    const sx = Math.sin(rx * DEG), cx = Math.cos(rx * DEG);
    const sy = Math.sin(ry * DEG), cy = Math.cos(ry * DEG);
    const sz = Math.sin(rz * DEG), cz = Math.cos(rz * DEG);
    for (const f of faces) {
      const [x0, y0, z0] = f.n;
      const x1 = cz * x0 - sz * y0, y1 = sz * x0 + cz * y0, z1 = z0;   // Rz
      const x2 = cy * x1 + sy * z1, y2 = y1, z2 = -sy * x1 + cy * z1;  // Ry
      const y3 = cx * y2 - sx * z2, z3 = sx * y2 + cx * z2;            // Rx
      const lam = Math.max(0, x2 * LIGHT[0] + y3 * LIGHT[1] + z3 * LIGHT[2]);
      f.el.style.setProperty('--b', (0.825 + 0.25 * lam).toFixed(3));
    }
  };

  /* ------------------------------------------------------------------ */
  /* 줄연 : 눌러서 펼치면 연들이 한 줄에 이어 달린다                        */
  /* ------------------------------------------------------------------ */

  const train = document.getElementById('train');

  // poster2·3 은 원본에 7000px 짜리 비트맵이 박혀 있어 웹용으로 줄인 사본을 쓴다
  // 맨 끝의 backcover 는 책 뒤표지다. 줄연의 마지막 칸으로 달린다.
  const POSTERS = ['yeon/poster1.svg', 'yeon/poster2_web.svg', 'yeon/poster3_web.svg',
                   'yeon/poster4.svg', 'yeon/poster5.svg', 'yeon/poster6.svg',
                   'yeon/poster7.svg', 'backcover.svg'];

  /* tail1~7 : 포스터마다 아래에 매달리는 꼬리 그림. 포스터와 같은 폭(210.59)이고
     왼쪽 절반과 오른쪽 절반에 한 가닥씩 그려져 있다 (구슬, 비눗방울, 털, 별 …).
     null = 꼬리도 설명창도 없는 칸 (뒤표지) */
  const TAILS = ['yeon/tail1.svg', 'yeon/tail2.svg', 'yeon/tail3.svg', 'yeon/tail4.svg',
                 'yeon/tail5.svg', 'yeon/tail6.svg', 'yeon/tail7.svg', null];
  // bw·x : 그림을 다 굽기 전, 또는 굽지 못했을 때 가닥이 매달리는 자리
  const RIB = { w: 210.59, h: 257.59, bw: 20.7, x: [0, 189.89] };
  /* 꼬리 그림은 줄(rope)을 따라 휘어 매달린다. 마디 사이를 RSUB 조각으로 더 잘게
     나눠, 조각마다 그림의 가로 한 칸을 그 자리의 기울기대로 붙인다.
     꺾이는 이음매가 벌어져 보이지 않게 조각끼리 OV 만큼 겹친다. */
  const RSUB = 3, OV = 1.2;
  const TAIL_PX = 4;        // 꼬리 그림을 비트맵으로 구울 때 단위당 픽셀 (화면에서 흐려지지 않을 만큼)
  /* 띠가 비틀려 가장 납작해질 때 남는 폭. 천 띠일 때는 .26 까지 줄였는데,
     구슬·별·하트가 그만큼 눌리면 그림이 거의 사라져서 덜 줄인다 */
  const TAIL_TWIST = .45;
  const TUCK = 24;          // 맨 윗마디를 천 속으로 물려 두는 깊이 (연이 휘어도 틈이 안 뜬다)
  const PERSP = 1500;                                 // yeon.css 의 perspective 와 같게
  const RN = 9, RSEG = RIB.h / (RN - 1);
  const RIM = 2;            // 띠를 천 끝에서 들여 두는 몫 (폭의 1%)

  const CAR = {
    /* 한 장이 나가는 시간과 다음 장이 따라 나가는 간격.
       둘을 합친 SPAN 이 펼침 전체 길이다 (= open + stagger × 7).
         0.85 + 0.07  → 1.34초. 처음 눌렀을 때 훅 하고 터져 나왔다
         1.25 + 0.105 → 1.99초. 지금 값. 같은 비율로 늘려서 장 사이의
                        리듬은 그대로 두고 속도만 느긋해졌다 */
    open:   1.25,   // 한 장이 튀어 나가는 시간 (초)
    /* 접힘은 펼침보다 조금 느긋하게 두던 값(0.74)인데, 펼침을 늘리면서
       그대로 두면 접는 데 2.7초가 걸려 답답하다. 예전 접힘 길이(1.8초)에
       가깝게 되돌린다 */
    closeRate: 0.95, // 펼침 대비 접힘 재생 속도
    settle: 0.55,   // 다 접힌 뒤 늦게 따라오는 칸들을 거두는 시간 (초)
    reel:   0.18,   // 그 동안 줄을 바투 당기는 정도 (작을수록 바짝 당긴다)
    stagger: 0.105, // 다음 장이 따라 나가는 간격
    /* 칸마다 '바로 앞 칸' 을 쫓아간다. 더딤이 칸마다 쌓이므로, 이 값이
       크면 머리만 달아나고 뒤쪽은 제자리에 남는다 — 줄로 이어진 게
       아니라 따로 노는 종이처럼 보인다. 팽팽한 줄에 꿰인 것처럼 보이려면
       머리에서 꼬리까지 전해지는 데 0.4초쯤이면 된다.
         0.12 + 0.090 → 꼬리까지 3.5초 (3번 칸부터 아예 안 따라왔다)
         0.026 + 0.006 → 꼬리까지 0.38초 (줄이 팽팽하게 끌려온다) */
    lag:    0.026,  // 바로 앞 칸을 따라가는 더딤
    lagAdd: 0.006,  // 한 칸 뒤로 갈 때마다 더 늦어지는 양
    /* 맨 앞 연을 손으로(또는 얼레로) 끌어낸 몫은 위의 팽팽한 더딤과 따로,
       줄을 타고 한 칸씩 늦게 뒤로 전해진다. 실에 꿰여 바람에 떠 있는 연들이라
       앞 연이 움직이면 바로 뒤 칸이 조금 늦게, 그 뒤 칸이 또 늦게 끌려온다.
         lag 값 그대로 (0.026) → 앞 연과 똑같이 움직여 한 장처럼 보였다
         0.09 + 0.012 → 꼬리까지 1초 남짓. 끈 쪽으로 줄이 물결처럼 휘었다 펴진다 */
    tow:    0.09,   // 끌어낸 몫이 바로 뒤 칸에 닿는 더딤 (초)
    towAdd: 0.012,  // 한 칸 뒤로 갈 때마다 더 늦어지는 양
    sway:   0.16,   // 연마다 제멋대로 흔들리는 정도
    pickScale: 1.02,// 호버하면 아주 살짝 커진다 (나오는 건 SLIDE 가 맡는다)
    flutRate: 1.8,  // 포스터가 팔랑이는 빠르기
    /* 팔랑이는 각도. 실제로는 아래 tiltCap(앞뒤 칸을 안 뚫는 한계)이
       더 좁게 묶으므로, 여기는 그 한계까지 열어 두는 값이면 된다.
         1.1 → 맨 앞 연은 2~4도씩 기우는데 뒤 칸은 1도도 안 움직여서
               혼자 뻣뻣해 보였다 */
    flutTilt: 3.6,
    stepX:  0.58,   // 한 칸 간격 (연 폭 대비)
    stepY: -0.47,
    zHead:  0.95,   // 맨 앞 연 뒤로 물러나는 깊이 (연 폭 대비)
    zStep:  0.13,   // 그 뒤로 한 장씩 더 물러나는 깊이

    /* 접혀 있을 때 뒤 연들이 표지 뒤에서 부채처럼 비어져 나오는 각도 (도).
       이제 뒤 칸이 표지와 같은 크기로 책 안에 붙어 있어서 조금만 기울어도
       모서리가 표지 옆으로 드러난다 (예전엔 원근 때문에 1~2 할 작아서
       4.2 / 1.6 은 기울여야 했다). 같은 쪽에서 한 장 뒤로 갈 때마다
       fanStep 씩 더 벌어져야 바로 앞 장보다 바깥으로 나온다. */
    fanBase: 2.2,
    fanStep: .9,
    fanSway: 3.2,   // 바람결에 부채가 이쪽저쪽으로 일렁이는 폭 (도)

    letGo:  1.3     // 뒤 연을 끌었다 놓으면 제 자리로 돌아가는 시간 (초)
  };

  /* 모바일 : 펼치면 연들이 사선 한 줄로 늘어선다. 앞(왼쪽 아래)에서 뒤(오른쪽
     위)로 한 칸마다 x·y 만큼 비키고 z 만큼 물러난다 (연 폭 대비).
     위아래로 쓸면 그 줄을 따라 앞으로 다가오거나 뒤로 물러난다 — 카메라가
     줄을 타고 미끄러지는 것과 같다. 원근은 브라우저가 그대로 그린다. */
  const LINE = {
    x: .31, y: -.47, z: .63,
    yaw: 22,        // 연마다 오른쪽이 뒤로 가게 돌려 세우는 각도 (도)
    baseX: -.12,    // 맨 앞 칸이 서는 자리 (화면 가운데에서 폭·높이 대비)
    baseY: .15,
    perCard: 120,   // 손가락으로 이만큼(px) 쓸면 한 칸 넘어간다
    coast: .32      // 손을 떼고 미끄러지는 기세가 잦아드는 시간 (초)
  };
  /* 커서(손가락)가 올라간 뒤 연은 줄에서 옆으로 빼 들듯 오른쪽 위로 살짝 나온다.
     제 면을 따라 나오므로 돌려 세운 줄에서는 비스듬히 뒤로 빠진다 (연 폭 대비) */
  const SLIDE = { x: .36, y: .08 };

  /* 연살 : 뒤 연(포스터)마다 뒷면에 대나무 살을 붙인다.
     가운데 세로살 하나, 위 반달살(위 두 모서리에서 내려와 가운데에서
     만난다), 아래 반달살(아래 두 모서리에서 올라와 가운데에서 만난다).
     살이 교차하는 두 군데는 실로 감아 묶는다.
     길이는 모두 연 폭 단위다.
       top·bottom : 반달살이 가운데에서 내려오는/올라오는 깊이 (연 높이 대비)
       rod        : 살 굵기의 절반
       grip       : 천이 살에 착 붙어 꼼짝 않는 폭 (살 한가운데에서) — 딱 살 굵기만큼
       hold       : 살에서 이만큼만 떨어지면 천이 바람을 다 받는다.
                    살 바로 바깥부터 흔들리도록 살 굵기 남짓으로 좁게 둔다
       back       : 천이 살 쪽(뒤)으로 젖혀질 때만 쓰는 더 넓은 폭. 살은 천 뒤에
                    붙어 있어서, 살 바로 옆 천이 살보다 뒤로 젖혀지면 앞에서
                    살이 천을 뚫고 비쳐 보인다. 앞으로는 hold, 뒤로는 back 에서 다 받는다
     천이 휘는 식(CLOTH)은 메시(셰이더)와 띠(pageWave)가 똑같이 쓴다. */
  const SPAR = { top: .26, bottom: .30, rod: .0105, grip: .0105, hold: .03, back: .075 };
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // 타원까지의 거리 (부호 있음 — 안쪽이 음수). 살 가까이에서만 쓰므로 1차 근사로 충분하다
  const arcDist = (px, py, cx, cy, rx, ry) => {
    const qx = (px - cx) / rx, qy = (py - cy) / ry;
    const k = Math.max(Math.hypot(qx, qy), 1e-3);
    return (k - 1) / Math.max(Math.hypot(qx / rx, qy / ry) / k, 1e-3);
  };
  // 이 자리의 천이 바람을 얼마나 받는지 — 살이 붙은 자리(grip) 0, 살에서 hold 만큼 떨어지면 1
  const sparFree = (u, v, aspect) => {
    const px = u - .5, py = (v - .5) * aspect, ax = .5 - SPAR.rod * 1.3;
    return smoothstep(SPAR.grip, SPAR.hold, Math.abs(px))
         * smoothstep(SPAR.grip, SPAR.hold, Math.abs(arcDist(px, py, 0, -.5 * aspect, ax, SPAR.top * aspect)))
         * smoothstep(SPAR.grip, SPAR.hold, Math.abs(arcDist(px, py, 0, .5 * aspect, ax, SPAR.bottom * aspect)));
  };
  /* 천의 결 — 연살에 매달린 천이 바람에 펄럭이는 모양 (결의 세기 단위).
     포스터 메시·표지 메시 셰이더(CLOTH_GLSL)와 띠(pageWave·coverSurface)가 같은 식을 쓴다.
       살이 붙은 자리의 천만 착 붙들려 꼼짝 않고 (sparFree), 살 바로 옆부터는
       다 흔들린다. 살에서 멀수록 더 크게 흔들려 (reach) — 가운데살에서 가장 먼
       양옆 가장자리가 살에 매달린 채 제일 크게 펄럭인다.
       물결은 가운데살에서 양옆 가장자리로 흘러 나간다. 큰 물결(swell) 위에
       잔물결(chop)과 가장자리를 훑는 떨림(snap)이 얹힌다. 잔물결과 떨림은
       바람이 셀수록(gust 0 ~ 1) 커진다.
       살 사이 칸은 바람을 받아 뒤로 부푼다 (billow).
       펄럭이는 가장자리는 옆으로도 오므라들었다 풀렸다 한다 (shift) —
       정면에서 봐도 천의 윤곽이 흔들려 보이도록.
       연을 잡고 끌면(drag) 공기에 떠밀린다 — 살 사이 천이 바람을 안고 뒤로
       불룩하게 밀리고(push), 끌려오는 쪽 끝은 뒤로 말려 젖혀지며(curl),
       (이 불룩함은 살에서 belly 만큼 떨어지며 천천히 차오른다 — 살 옆이 꺾이지 않게)
       움직임 반대쪽으로 조금 끌리고(trail), 끌려오는 쪽 끝으로 갈수록 세지는
       물결이 앞에서 뒤로 훑고 지나간다 (wake).
       drag = { x, y : 천이 끌리는 쪽 (연에 붙은 좌표, 단위 벡터), s : 세기 0 ~ 1 }
     ph 는 천의 시계(clothClock) * 3 + 연마다 다른 seed (+ 끌 때 더 빨리 가는 몫). */
  const CLOTH = { reach: 1.2, billow: .55, chop: .3, snap: .4, trail: .3, push: .85, curl: .6, wake: .75, belly: .24 };
  const NO_DRAG = { x: 0, y: 0, s: 0 };
  const clothWave = (u, v, ph, gust, aspect, drag = NO_DRAG) => {
    const px = u - .5, py = (v - .5) * aspect, ax = .5 - SPAR.rod * 1.3;
    const dx = Math.abs(px);
    const dt = Math.abs(arcDist(px, py, 0, -.5 * aspect, ax, SPAR.top * aspect));
    const db = Math.abs(arcDist(px, py, 0, .5 * aspect, ax, SPAR.bottom * aspect));
    const free = smoothstep(SPAR.grip, SPAR.hold, dx) * smoothstep(SPAR.grip, SPAR.hold, dt) * smoothstep(SPAR.grip, SPAR.hold, db);
    const back = smoothstep(SPAR.grip, SPAR.back, dx) * smoothstep(SPAR.grip, SPAR.back, dt) * smoothstep(SPAR.grip, SPAR.back, db);
    const belly = smoothstep(SPAR.grip, CLOTH.belly, dx) * smoothstep(SPAR.grip, CLOTH.belly, dt) * smoothstep(SPAR.grip, CLOTH.belly, db);
    const reach = .75 + CLOTH.reach * Math.min(dx, dt, db, .4);
    const hang = free * reach;
    const side = px < 0 ? -1 : 1, outer = dx * 2;
    const swell = dx * 9 + v * 1.6 - ph + side * .9;
    const chop = Math.sin(dx * 15 - v * 5 - ph * 1.8 + side * 2.3);
    const snap = Math.sin(dx * 26 + v * 10 - ph * 3.1) * (.55 + .45 * Math.sin(ph * .53 + v * 2.7 + side));
    const breathe = .7 + .3 * Math.sin(ph * .41 + v * 2 + side * .6);
    // 끌려가는 천 — 끌려가는 쪽(along)으로 갈수록 세게, 앞에서 뒤로 훑는 물결
    const along = px * drag.x + py * drag.y;
    const tail = smoothstep(-.7, .7, along);
    const wake = drag.s * CLOTH.wake * (.2 + .8 * tail) * Math.sin(along * 6 - ph * 2);
    const trail = drag.s * CLOTH.trail * (.3 + .7 * tail);
    const press = drag.s * (CLOTH.push * (.6 + .4 * tail) + CLOTH.curl * tail * tail);
    const flap = (.6 + .5 * outer) * (Math.sin(swell) + CLOTH.chop * (.6 + .9 * gust) * chop)
               + CLOTH.snap * gust * outer * snap + wake;
    // 앞으로(+) 나올 땐 살 바로 옆부터, 살 쪽 뒤로(-) 젖혀질 땐 살을 비켜서부터
    const lean = reach * flap - CLOTH.billow * breathe;
    return {
      depth: lean * (lean > 0 ? free : back) - press * belly,
      rise:  hang * ((.3 + .7 * outer) * (.2 * Math.sin(swell + .85) + .05 * gust * snap) + drag.y * trail),
      shift: hang * (side * outer * (.22 * Math.sin(swell + 1.7) - .06) + drag.x * trail)
    };
  };
  // 포스터 천의 결 (px) — 메시 셰이더의 wave() 와 같은 식
  const pageWave = (u, v, ph, amp, gust, aspect, drag) => {
    const c = clothWave(u, v, ph, gust, aspect, drag);
    return { depth: amp * c.depth, rise: amp * c.rise };
  };
  /* 잡고 끌면 천이 끌리며 펄럭인다. 연마다 화면에서 얼마나 빨리 움직였는지
     재서(연 폭 / 초) 부드럽게 거르고, 연에 붙은 좌표로 돌려 천의 결(drag)에 넘긴다.
     꼭짓점은 늘지 않고 셰이더에 값 몇 개만 더 넘기므로 거의 무겁지 않다.
       still : 이보다 느린 흐름(바람에 흔들리는 정도)은 무시 (연 폭 / 초)
       full  : 이만큼 빠르면 다 받는다 (연 폭 / 초)
       ease  : 속도를 거르는 시간(초) — 놓아도 천이 잠깐 더 펄럭이다 잦아든다
       boost : 다 받았을 때 결의 세기(power)에 더하는 몫
       fret  : 다 받았을 때 거센 정도(gust)에 더하는 몫 — 크면 잔물결이 많아 구겨진 종이처럼 보인다
       speed : 다 받았을 때 천의 시계가 더 빨리 가는 몫
       lean  : 공기 저항으로 연이 움직이는 쪽으로 얼굴을 돌리는 최대 각(도).
               앞장선 가장자리가 공기에 밀려 뒤로 젖혀지고, 돌아선 얼굴에
               바람이 안겨 천이 뒤로 불룩해진다 (CLOTH 의 push) */
  const MOTION = { still: .2, full: 2.4, ease: .18, boost: .45, fret: .25, speed: 1.5, lean: 20 };
  /* 사선 줄을 스크롤하는 동안엔 연이 화면에서 빨리 지나가도 손으로 끈 게
     아니므로 공기 저항(끌림·기울기·띠 날림)을 조금만 받는다 (0 ~ 1). */
  const SCROLL_CALM = .25;
  let motionCalm = 1;
  const motionNew = () => ({ px: 0, py: 0, t: -1e9, vx: 0, vy: 0, x: 0, y: 0, s: 0, ph: 0,
                             yaw: 0, pitch: 0 });
  const trackMotion = (m, x, y, rotDeg, width, now, dt) => {
    // 한동안 안 쟀으면(접혀 있다 다시 펼칠 때 등) 그 사이 건너뛴 거리는 속도로 치지 않는다
    const fresh = now - m.t < 150 && dt > 0;
    const vx = fresh ? (x - m.px) / dt : 0, vy = fresh ? (y - m.py) / dt : 0;
    m.px = x; m.py = y; m.t = now;
    const k = fresh ? 1 - Math.exp(-dt / MOTION.ease) : 1;
    m.vx += (vx - m.vx) * k;
    m.vy += (vy - m.vy) * k;
    // 연이 기운 만큼 되돌려 연에 붙은 좌표로 (연 폭 단위)
    const a = rotDeg * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    const lx = (c * m.vx + sn * m.vy) / width, ly = (c * m.vy - sn * m.vx) / width;
    const speed = Math.hypot(lx, ly);
    m.s = smoothstep(MOTION.still, MOTION.full, speed) * motionCalm;
    if (speed > 1e-6) { m.x = -lx / speed; m.y = -ly / speed; }
    m.ph += dt * 3 * MOTION.speed * m.s;
    /* 화면에서 움직이는 쪽으로 얼굴을 돌린다 — 오른쪽으로 끌면 오른쪽 가장자리가,
       위로 끌면 위 가장자리가 공기에 밀려 뒤로 젖혀진다. 빠를수록 더 돌지만
       끝없이 돌지는 않는다. 느린 흐름(still 아래)에서는 돌지 않는다. */
    const sx = m.vx / width, sy = m.vy / width,
          on = smoothstep(MOTION.still, MOTION.still * 3, speed) * motionCalm;
    m.yaw = on * MOTION.lean * sx / (1.2 + Math.abs(sx));
    m.pitch = -on * MOTION.lean * sy / (1.2 + Math.abs(sy));
    return m;
  };
  /* 바람 세기 → 천이 펄럭이는 세기(power)와 거센 정도(gust 0 ~ 1).
     포스터 메시·표지 메시·띠가 모두 같은 프레임의 같은 값을 쓴다.
       잔잔(0km/h)   power ≈ 0.5
       보통(6~12km/h) power ≈ 1.0 ~ 1.3
       셈(25km/h)    power ≈ 2.7
       거셈(35km/h↑) power → 3.3 */
  const clothPower = (wind, level) => Math.min(3.3, (.45 + 1.05 * wind) * (.7 + 1.05 * level));
  const clothGust = wind => clamp((wind - .35) / 1.6, 0, 1);
  /* 표지 천의 결 (표지 메시 셰이더의 surfaceAt() 과 같은 식, px).
     책 표지가 통째로 휘는 몫 위에, 연살(grow)이 붙어 있으면 살에 매달린
     천의 결(cloth px)이 얹힌다. 지금 표지는 늘 grow 1 이다. */
  const coverSurface = (u, v, cw) => {
    const ph = u * 7 + v * 1.8 - cw.time * 2.8;
    const arch = Math.sin(Math.PI * u), edge = (u - .5) * (u - .5);
    const free = cw.grow > 0 ? sparFree(u, v, cw.aspect) : 1;
    const held = 1 + (free - 1) * cw.grow;
    const c = cw.grow > 0 ? clothWave(u, v, cw.phase, cw.gust, cw.aspect, cw.drag) : { depth: 0, rise: 0 };
    return {
      depth: cw.flex * cw.w * (arch * .10 + (.032 * arch + .18 * edge) * Math.sin(ph) * cw.wind * held)
           + cw.grow * cw.cloth * c.depth,
      rise:  cw.flex * cw.w * .02 * (u - .5) * Math.cos(ph) * held + cw.grow * cw.cloth * c.rise
    };
  };
  /* 뒤 연(포스터)의 연살이 얼마나 나와 있는지 (0 ~ 1). 접힌 책 안에선 없고
     펼치면서 자라난다. 표지 뒷면의 연살은 늘 붙어 있다 (makeCoverMesh). */
  const sparGrow = () => smoothstep(.04, .4, S.sp);

  /* 연살 3D — 대나무 살을 둥근 막대(원통)로 세워 종이 뒷면에 붙인다.
     표지 메시와 포스터 메시가 같은 살 모양·같은 셰이더 조각을 쓴다.
     살 자리 계산은 GLSL 과 위 JS(sparFree) 가 같은 식이다. */
  const glNum = x => x.toFixed(5);
  /* 살이 엇갈린 두 자리를 실로 X 자로 감아 묶는다 (길이는 살 굵기 단위).
       strands : 대각선 하나에 나란히 감긴 가닥 수 (대각선 둘이라 두 배)
       thread  : 실 굵기의 절반
       reach   : 엇갈린 자리 한가운데에서 실이 꺾여 내려가는 모서리까지
       along·around : 가닥 하나를 나누는 마디 수 · 둘레 수 */
  const LASH = { strands: 4, thread: .3, reach: 1.95, along: 36, around: 6 };
  const SPAR_GLSL = `
        uniform mediump float aspect;
        const float ROD = ${glNum(SPAR.rod)};
        const float SPAR_TOP = ${glNum(SPAR.top)}, SPAR_BOTTOM = ${glNum(SPAR.bottom)};
        float arcDist(vec2 p, vec2 c, vec2 r) {
          vec2 q = (p - c) / r;
          float k = max(length(q), 1e-3);
          return (k - 1.) / max(length(q / r) / k, 1e-3);
        }
        vec3 sparDists(vec2 t) {            // (가운데살, 위 반달살, 아래 반달살), 연 폭 단위
          vec2 p = (t - .5) * vec2(1., aspect);
          float ax = .5 - ROD * 1.3;
          return vec3(p.x,
            arcDist(p, vec2(0., -.5*aspect), vec2(ax, SPAR_TOP*aspect)),
            arcDist(p, vec2(0.,  .5*aspect), vec2(ax, SPAR_BOTTOM*aspect)));
        }
        // 이 자리의 천이 바람을 얼마나 받는지 — 살이 붙은 자리 0, 살에서 조금만 떨어져도 1
        float sparFree(vec2 t) {
          vec3 d = abs(sparDists(t));
          float grip = ${glNum(SPAR.grip)}, hold = ${glNum(SPAR.hold)};
          return smoothstep(grip, hold, d.x) * smoothstep(grip, hold, d.y) * smoothstep(grip, hold, d.z);
        }
        // 살이 종이에 드리운 그림자 (살보다 살짝 아래로, 넓고 흐리게)
        float sparShadow(vec2 t) {
          vec3 d = abs(sparDists(t - vec2(ROD * .8, ROD * 2.4) / vec2(1., aspect)));
          vec3 g = exp(-(d * d) / (ROD * ROD * 10.24));
          return max(max(g.x, g.y), g.z);
        }`;
  // 천의 결 — clothWave() (JS) 와 같은 식. SPAR_GLSL 뒤에 붙인다.
  // (x: 깊이, y: 위아래로 밀림, z: 옆으로 밀림)
  const CLOTH_GLSL = `
        vec3 clothWave(vec2 t, float ph, float gust, vec3 drag) {
          vec3 d = abs(sparDists(t));
          float grip = ${glNum(SPAR.grip)}, hold = ${glNum(SPAR.hold)};
          float free = smoothstep(grip, hold, d.x) * smoothstep(grip, hold, d.y) * smoothstep(grip, hold, d.z);
          float back = ${glNum(SPAR.back)};
          back = smoothstep(grip, back, d.x) * smoothstep(grip, back, d.y) * smoothstep(grip, back, d.z);
          float belly = ${glNum(CLOTH.belly)};
          belly = smoothstep(grip, belly, d.x) * smoothstep(grip, belly, d.y) * smoothstep(grip, belly, d.z);
          float reach = .75 + ${glNum(CLOTH.reach)} * min(min(d.x, min(d.y, d.z)), .4);
          float hang = free * reach;
          float side = t.x < .5 ? -1. : 1.;
          float outer = d.x * 2.;
          float swell = d.x*9. + t.y*1.6 - ph + side*.9;
          float chop = sin(d.x*15. - t.y*5. - ph*1.8 + side*2.3);
          float snap = sin(d.x*26. + t.y*10. - ph*3.1) * (.55 + .45*sin(ph*.53 + t.y*2.7 + side));
          float breathe = .7 + .3*sin(ph*.41 + t.y*2. + side*.6);
          // 끌려가는 천 (drag.xy : 끌리는 쪽, drag.z : 세기)
          float along = dot((t - .5) * vec2(1., aspect), drag.xy);
          float tail = smoothstep(-.7, .7, along);
          float wake = drag.z * ${glNum(CLOTH.wake)} * (.2 + .8*tail) * sin(along*6. - ph*2.);
          float trail = drag.z * ${glNum(CLOTH.trail)} * (.3 + .7*tail);
          float press = drag.z * (${glNum(CLOTH.push)} * (.6 + .4*tail) + ${glNum(CLOTH.curl)} * tail*tail);
          float flap = (.6 + .5*outer) * (sin(swell) + ${glNum(CLOTH.chop)}*(.6 + .9*gust)*chop)
                     + ${glNum(CLOTH.snap)} * gust * outer * snap + wake;
          float lean = reach*flap - ${glNum(CLOTH.billow)}*breathe;
          return vec3(lean * (lean > 0. ? free : back) - press*belly,
                      hang*((.3 + .7*outer)*(.2*sin(swell + .85) + .05*gust*snap) + drag.y*trail),
                      hang*(side*outer*(.22*sin(swell + 1.7) - .06) + drag.x*trail));
        }`;

  /* 살 한 줄 = 원통. 마디마다 둘레를 돌아가며 꼭짓점을 찍고, 양 끝은
     반지름 0 인 고리로 막아 뚜껑을 씌운다.
     꼭짓점 하나 = (살을 따라 0~1, 둘레 각, 어느 살, 끝 -1·0·+1)
     어느 살 : 0 가운데살, 1 위 반달살, 2 아래 반달살,
               3·4 위·아래로 살이 엇갈린 자리를 감은 실.
     실은 가닥마다 닫힌 고리 하나다. 끝 자리에 10 + 가닥 번호를 적는다. */
  const SPAR_TUBE = (() => {
    const verts = [], idx = [];
    const tube = (which, rings, around) => {
      const base = verts.length / 4;
      for (const [t, cap] of rings)
        for (let a = 0; a <= around; a++) verts.push(t, a / around * Math.PI * 2, which, cap);
      for (let r = 0; r < rings.length - 1; r++)
        for (let a = 0; a < around; a++) {
          const p = base + r * (around + 1) + a, q = p + around + 1;
          idx.push(p, q, p + 1, p + 1, q, q + 1);
        }
    };
    // 살마다 굵기·결이 길이를 따라 바뀌므로 길이 방향으로 잘게 나눈다
    for (const [which, along] of [[0, 48], [1, 64], [2, 64]]) {
      const rings = [[0, -1]];
      for (let s = 0; s <= along; s++) rings.push([s / along, 0]);
      rings.push([1, 1]);
      tube(which, rings, 14);
    }
    for (const which of [3, 4])
      for (let k = 0; k < LASH.strands * 2; k++) {
        const rings = [];
        for (let s = 0; s <= LASH.along; s++) rings.push([s / LASH.along, 10 + k]);
        tube(which, rings, LASH.around);
      }
    return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
  })();

  const linkProgram = (gl, vertex, fragment) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    // 못 그리면 조용히 예전 방식(그림 한 장)으로 물러난다. 원인은 콘솔에 남긴다
    if (!gl.isContextLost()) console.warn('yeon: shader', gl.getProgramInfoLog(program));
    return null;
  };

  /* head 는 메시마다 다른 몫이다. 다음 넷을 GLSL 로 적어 넘긴다.
       vec3 surfaceAt(vec2 uv) : 종이 위 그 자리 (메시 좌표, px)
       float unitPx()          : 연 폭 한 단위가 몇 px 인지
       vec4 project(vec3 m)    : 메시 좌표 → 화면 (gl_Position)
       vec3 turn(vec3 n)       : 방향(법선) → 화면 방향 */
  /* 깎아 만든 대나무 살의 들쭉날쭉함 — 살 모양(정점)과 결(색)이 같이 쓴다.
     s 는 살을 따라 잰 길이 (연 폭 단위), seed 는 살마다 다른 값. */
  const BAMBOO_GLSL = `
        float bambooHash(float n) { return fract(sin(n) * 43758.5453); }
        float bambooNoise(float x) {
          float i = floor(x), f = fract(x);
          return mix(bambooHash(i), bambooHash(i + 1.), f*f*(3. - 2.*f));
        }`;
  function makeSparTubes(gl, head) {
    const vertex = `attribute vec4 spar;
        uniform float grow, lift;          // grow : 살 굵기 0~1,  lift : 종이 면에서 더 띄울 px
        varying vec3 tubeNormal;
        varying vec3 tubeMark;             // (어느 살, 살을 따라 잰 길이, 둘레 각)
        ${SPAR_GLSL}
        ${head}
        const float PI = 3.14159265;
        const float GAP = .003;            // 종이와 살 사이 실틈 (연 폭 단위)
        // 살 한가운데 줄의 자리 (uv)
        vec2 axisAt(float which, float t) {
          vec2 p;
          if (which < .5) {
            // 세로살 : 위아래 끝은 종이 가장자리에서 살 굵기만큼 들여 앞면으로 삐져나오지 않게
            float y = .5*aspect - ROD;
            p = vec2(0., mix(-y, y, t));
          } else {
            // 반달살 : 위(아래) 두 모서리에서 내려와(올라와) 가운데에서 만난다
            float dir = which < 1.5 ? 1. : -1.;
            float r = (which < 1.5 ? SPAR_TOP : SPAR_BOTTOM) * aspect;
            float lead = asin(min(ROD / r, 1.));
            float a = mix(lead, PI - lead, t);
            p = vec2((.5 - ROD*1.3)*cos(a), dir*(-.5*aspect + r*sin(a)));
          }
          return p / vec2(1., aspect) + .5;
        }
        ${BAMBOO_GLSL}
        /* 실 한 가닥이 감기는 길 — 그 자리의 종이 기준으로 (대각선 쪽, 종이에서
           뒤로 잰 깊이). 엇갈린 자리를 대각선으로 넘어가 모서리에서 종이 쪽으로
           내려가고, 살 밑으로 돌아 나온다. 모서리가 둥근 네모꼴이라 위는
           살 등에 착 붙어 평평하다. */
        vec2 lashLoop(float th, float a, float lo, float hi) {
          float c = cos(th), s = sin(th);
          return vec2(a * sign(c) * pow(abs(c), .55), mix(lo, hi, .5 + .5 * sign(s) * pow(abs(s), .55)));
        }
        void main() {
          float t = spar.x, ang = spar.y, which = spar.z, cap = spar.w;
          if (which > 2.5) {
            /* 살이 엇갈린 자리를 무명실로 X 자로 감아 묶었다. 대각선마다 몇 가닥이
               나란히 감기고, 나중에 감은 대각선이 먼저 감은 것 위로 올라탄다.
               손으로 감아서 가닥마다 각도·자리·당김이 조금씩 다르다. */
            float k = cap - 10.;
            float diag = k < ${glNum(LASH.strands - .5)} ? 1. : -1.;
            float lane = mod(k, ${glNum(LASH.strands)}) - ${glNum((LASH.strands - 1) / 2)};
            float jit = bambooHash(which * 31.7 + k * 7.13) - .5;
            float y0 = which < 3.5 ? (SPAR_TOP - .5)*aspect : (.5 - SPAR_BOTTOM)*aspect;
            vec2 c0 = vec2(0., y0) / vec2(1., aspect) + .5;
            float e = .003;
            vec3 du = normalize(surfaceAt(c0 + vec2(e, 0.)) - surfaceAt(c0 - vec2(e, 0.)));
            vec3 dv = normalize(surfaceAt(c0 + vec2(0., e)) - surfaceAt(c0 - vec2(0., e)));
            vec3 n = normalize(cross(du, dv));
            float tilt = .785 + .14 * jit;                 // 꼭 45도로 감기진 않는다
            vec3 D = normalize(cos(tilt) * du + diag * sin(tilt) * dv);
            vec3 B = normalize(cross(n, D));
            float px = unitPx();
            float thr = ROD * ${glNum(LASH.thread)} * grow;
            float lo = GAP * grow + thr;                     // 살 밑, 종이 바로 뒤
            float hi = (GAP + ROD * 1.75) * grow + thr * (diag > 0. ? 2.7 : 1.);
            float a = ROD * (${glNum(LASH.reach)} + .25 * jit) * grow;
            float th = t * 2. * PI;
            vec2 q = lashLoop(th, a, lo, hi);
            vec2 q1 = lashLoop(th - .02, a, lo, hi), q2 = lashLoop(th + .02, a, lo, hi);
            vec3 start = surfaceAt(c0) - n * lift + B * (lane * 2.05 + .4 * jit) * thr * px;
            vec3 center = start + (D * q.x - n * q.y) * px;
            vec3 T = normalize(D * (q2.x - q1.x) - n * (q2.y - q1.y));
            vec3 Q = normalize(cross(T, B));
            vec3 radial = cos(ang) * B + sin(ang) * Q;
            gl_Position = project(center + radial * thr * px);
            tubeNormal = turn(radial);
            tubeMark = vec3(which, k * 8. + th, ang);
            return;
          }
          /* 손으로 깎은 살 — 빨대처럼 고르지 않다.
             굵기가 길이를 따라 들쭉날쭉하고, 양 끝으로 갈수록 가늘게 깎여 있다.
             단면은 납작하고(종이 쪽으로 얇고 옆으로 넓다) 그 납작한 결이
             군데군데 조금씩 비틀린다. 살도 곧지 않고 옆으로 아주 살짝 굽이친다. */
          float seed = which * 17.31 + 3.7;
          float s = t * (which < .5 ? aspect : 1.3);
          float shave = bambooNoise(s*13. + seed) - .5;
          float taper = mix(which < .5 ? .82 : .62, 1., smoothstep(0., .22, min(t, 1. - t)));
          float r = ROD * grow * (1. + .3*shave) * taper;
          float wide = 1.2, thin = .7;
          float twist = .5 * (bambooNoise(s*4. + seed*2.3) - .5);
          float bend = .7 * (bambooNoise(s*3.2 + seed*1.7) - .5);
          vec2 uv = axisAt(which, t);
          float e = .003;
          vec3 along = normalize(surfaceAt(axisAt(which, t + e)) - surfaceAt(axisAt(which, t - e)));
          vec3 n = normalize(cross(surfaceAt(uv + vec2(e, 0.)) - surfaceAt(uv - vec2(e, 0.)),
                                   surfaceAt(uv + vec2(0., e)) - surfaceAt(uv - vec2(0., e))));
          vec3 side = normalize(cross(n, along));
          float px = unitPx();
          // 납작한 단면의 두 축 (조금 비틀려 있다)
          vec3 e1 = cos(twist) * side - sin(twist) * n;
          vec3 e2 = sin(twist) * side + cos(twist) * n;
          // 종이 뒷면에 닿아 붙어 있다 — 한가운데가 종이에서 (틈 + 종이 쪽 두께) 만큼 뒤
          float reachN = r * length(vec2(wide * sin(twist), thin * cos(twist)));
          vec3 center = surfaceAt(uv) - n * (lift + (GAP*grow + reachN) * px)
                      + side * bend * ROD * px;
          vec3 radial = wide * cos(ang) * e1 - thin * sin(ang) * e2;
          vec3 normalDir = normalize(cos(ang) / wide * e1 - sin(ang) / thin * e2);
          bool rim = abs(cap) < .5;
          gl_Position = project(rim ? center + radial * r * px : center);
          tubeNormal = turn(rim ? normalDir : along * cap);
          tubeMark = vec3(which, s, ang);
        }`;
    const fragment = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying vec3 tubeNormal;
        varying vec3 tubeMark;
        ${BAMBOO_GLSL}
        void main() {
          vec3 n = normalize(tubeNormal);
          vec3 light = normalize(vec3(.62,-.24,.76));
          vec3 halfway = normalize(light + vec3(0., 0., 1.));
          float wrap = .5 + .5*dot(n, light);          // 그늘 쪽도 아주 깜깜하진 않게
          float which = tubeMark.x, s = tubeMark.y, ang = tubeMark.z;
          vec3 col;
          if (which > 2.5) {
            /* 무명실 — 꼰 실이라 비스듬한 결이 가닥을 따라 돌고, 가닥마다
               색이 조금씩 다르다 (가닥 번호 k, 고리를 도는 각 th) */
            float k = floor(s / 8.), th = s - k * 8.;
            float ply = .5 + .5 * sin(th * 30. + ang * 2.);
            float tint = bambooHash(k * 3.7 + which * 11.);
            col = mix(vec3(.82,.77,.64), vec3(.94,.90,.80), tint)
                * (.84 + .16 * ply) * (.5 + .55 * wrap);
          } else {
            /* 깎은 대나무 — 윤기 없는 나뭇결.
               섬유는 살을 따라 길게 난다: 둘레를 따라선 촘촘히 바뀌고
               (각은 정수 배로만 써야 이음매가 안 생긴다), 길이를 따라선 느리게
               흔들린다. 길이를 따라 옅게 얼룩이 진다 — 살을 가로지르는 진한
               줄(마디·점)은 두지 않는다.
               종이 반대쪽(바깥)은 겉껍질이라 조금 더 누렇고 아주 옅게 윤이 난다. */
            float seed = which * 17.31 + 3.7;
            float fiber = .5 + .5 * sin(ang * 7. + 2.6 * bambooNoise(s * 9. + seed));
            float fine = .5 + .5 * sin(ang * 13. + 3. * bambooNoise(s * 23. + seed * 1.9));
            float blotch = bambooNoise(s * 7. + seed * 3.1);
            float skin = smoothstep(.2, .9, sin(ang));
            vec3 pale = vec3(.88,.79,.60), straw = vec3(.78,.64,.40), dark = vec3(.58,.44,.27);
            col = mix(straw, pale, .25 + .45*blotch + .2*fiber - .15*fine);
            col = mix(col, dark, .35*(1. - fiber)*fine);
            col = mix(col, col * vec3(.94,.92,.80), skin * .6);            // 겉껍질
            float spec = pow(max(0., dot(n, halfway)), 9.) * (.02 + .05*skin);
            col = col * (.48 + .6*wrap) + vec3(1.,.95,.82) * spec;
          }
          gl_FragColor = vec4(col, 1.);
        }`;
    const program = linkProgram(gl, vertex, fragment);
    if (!program) return null;
    const vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, SPAR_TUBE.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, SPAR_TUBE.idx, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'spar');
    const found = new Map();
    const u = name => {
      if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name));
      return found.get(name);
    };
    // set(u) 에서 이번에 쓸 uniform 을 채운다 (u('이름') 이 자리를 준다)
    return set => {
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      set(u);
      gl.drawElements(gl.TRIANGLES, SPAR_TUBE.idx.length, gl.UNSIGNED_SHORT, 0);
    };
  }


  const cars = POSTERS.map((src, i) => {
    const bare = !TAILS[i];                     // 뒤표지 : 띠 없음, 눌러도 설명 없음

    const el = document.createElement('div');
    el.className = 'car';
    // 앞 번호가 뒤 번호를 덮고, 마지막 뒤표지는 항상 맨 아래에 둔다.
    el.style.zIndex = String(POSTERS.length - i);

    const img = document.createElement('img');
    img.className = 'sheet';
    img.alt = '';
    img.draggable = false;
    img.dataset.src = src;
    el.appendChild(img);

    /* dx·dy : 손으로 끌어낸 양,  spin·vSpin : 손으로 돌린 각도와 그 기세,
       lx·ly·lrx·lry : 커서가 닿은 쪽으로 눌리듯 기우는 양 (맨 앞 연과 같은 손맛),
       mag : 화면에 찍히는 배율 (끈 거리를 제 깊이의 좌표로 되돌릴 때 쓴다) */
    // gx·gy : 이웃 연이 끌려서 같이 딸려 온 양,  spinIn·vIn : 줄을 타고 건너오는 비틀림
    // out : 커서가 올라가 줄에서 옆으로 빠져나온 정도 (0 ~ 1)
    const hand = { dx: 0, dy: 0, spin: 0, vSpin: 0, lx: 0, ly: 0, lrx: 0, lry: 0, mag: 1,
                   gx: 0, gy: 0, spinIn: 0, vIn: 0, out: 0, towX: 0, towY: 0 };

    if (bare) {
      train.appendChild(el);
      return { el, img, ribs: [], bare: true, x: 0, y: 0, z: 0, rotZ: 0,
               hov: 1, fx: 0, fy: 0, seed: i * 7.31, ...hand };
    }

    /* 띠는 한 가닥마다 따로 <svg> 를 쓴다. 연이 펄럭이면 띠가 매달린
       자리도 같이 출렁이는데(아래 ribWarp), 그 양이 왼쪽 가닥과 오른쪽
       가닥이 서로 달라서 — 결이 가로로 흐르니까 — 한 면에 같이 올려
       두면 한쪽은 반드시 어긋난다.
       가닥 하나는 조각(parts) 여럿으로 이뤄진다. 조각마다 꼬리 그림의
       가로 한 칸만 보이게 잘라 두고(안쪽 <svg> 의 뷰포트), 바깥 <g> 를
       줄의 그 자리에 맞춰 기울인다. 0번 조각은 천 속으로 물려 두는 몫이다.
       그림을 다 굽기 전에는 가려 둔다 (bakeTail · dressRib). */
    const ribs = RIB.x.map((x0, k) => {
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('class', 'rib');
      svg.setAttribute('viewBox', `0 0 ${RIB.w} ${RIB.h}`);
      svg.style.visibility = 'hidden';
      const parts = [];
      for (let m = 0; m <= RSUB * (RN - 1); m++) {
        const g = document.createElementNS(SVGNS, 'g');
        const view = document.createElementNS(SVGNS, 'svg');
        const image = document.createElementNS(SVGNS, 'image');
        image.setAttribute('preserveAspectRatio', 'none');
        view.appendChild(image);
        g.appendChild(view);
        svg.appendChild(g);
        parts.push({ g, view, image });
      }
      el.appendChild(svg);
      const cx = x0 + RIB.bw / 2, rope = [], node = [];
      for (let n = 0; n < RN; n++) {
        rope.push({ x: cx, y: n * RSEG, ox: cx, oy: n * RSEG });
        node.push({ x: 0, y: 0, nx: 1, ny: 0, w: 1 });
      }
      return { svg, parts, rope, node, cx };
    });
    train.appendChild(el);
    return { el, img, ribs, bare: false, x: 0, y: 0, z: 0, rotZ: 0, hov: 1,
             fx: 0, fy: 0, seed: i * 7.31, ...hand };
  });

  /* 꼬리 그림 굽기 ---------------------------------------------------
     svg 를 띠 조각마다 그대로 그리면 (tail3 은 다각형이 4천 개다) 매 프레임
     수십 번 다시 그려야 해서 무겁다. 한 번 비트맵으로 구워 두고, 왼쪽·오른쪽
     가닥이 실제로 그려진 폭을 재서 그 한가운데를 줄이 매달릴 자리(cx)로 쓴다.
     가닥마다 { href, ix0, ix1 : 비트맵이 놓이는 가로 범위,
                x0, x1 : 보이게 둘 가로 범위,  cx : 매달리는 자리 } (꼬리 좌표) */
  const bakeTail = async src => {
    const pw = Math.round(RIB.w * TAIL_PX), ph = Math.round(RIB.h * TAIL_PX);
    const doc = new DOMParser().parseFromString(await (await fetch(src)).text(), 'image/svg+xml');
    // 크기가 박혀 있지 않은 svg 는 캔버스에 못 그리거나 작게 그려 흐려지는 브라우저가 있다
    doc.documentElement.setAttribute('width', pw);
    doc.documentElement.setAttribute('height', ph);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)],
                                             { type: 'image/svg+xml' }));
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      const cv = document.createElement('canvas');
      cv.width = pw;  cv.height = ph;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(im, 0, 0, pw, ph);
      const px = ctx.getImageData(0, 0, pw, ph).data;
      const inked = new Uint8Array(pw);
      for (let o = 3, x = 0; o < px.length; o += 4, x = x + 1 === pw ? 0 : x + 1)
        if (px[o] > 8) inked[x] = 1;
      const pad = 2 * TAIL_PX;
      return Promise.all([[0, pw >> 1], [pw >> 1, pw]].map(async ([from, to]) => {
        let a = -1, b = -1;
        for (let x = from; x < to; x++) if (inked[x]) { if (a < 0) a = x;  b = x + 1; }
        if (a < 0) return null;                          // 이쪽에는 가닥이 없다
        const cx = (a + b) / 2 / TAIL_PX;
        a = Math.max(0, a - pad);  b = Math.min(pw, b + pad);
        const side = document.createElement('canvas');
        side.width = b - a;  side.height = ph;
        side.getContext('2d').drawImage(cv, a, 0, b - a, ph, 0, 0, b - a, ph);
        const blob = await new Promise(done => side.toBlob(done));
        const x0 = a / TAIL_PX, x1 = b / TAIL_PX;
        return { href: URL.createObjectURL(blob), ix0: x0, ix1: x1, x0, x1, cx };
      }));
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  // 굽지 못하면 (그림을 캔버스에서 읽지 못하는 브라우저) svg 를 그대로 반씩 잘라 쓴다
  const rawTail = src => RIB.x.map((x0, k) => ({
    href: src, ix0: 0, ix1: RIB.w, x0: k * RIB.w / 2, x1: (k + 1) * RIB.w / 2,
    cx: x0 + RIB.bw / 2
  }));

  // 구운 그림을 가닥에 입힌다. 조각마다 그림의 가로 한 칸만 보이게 잘라 둔다
  const dressRib = (r, side) => {
    if (!side) return;                                   // 가닥이 없는 쪽은 계속 가려 둔다
    r.cx = side.cx;
    r.rope.forEach((p, n) => { p.x = p.ox = side.cx;  p.y = p.oy = n * RSEG; });
    const len = RSEG / RSUB;
    r.parts.forEach(({ view, image }, m) => {
      // 0번 조각은 맨 윗줄 한 가닥(.6)만 천 속으로 늘여 물린다
      const top = m ? (m - 1) * len : 0;
      const bottom = m ? Math.min(RIB.h, m * len + OV) : .6;
      const box = [side.x0, top, side.x1 - side.x0, bottom - top];
      ['x', 'y', 'width', 'height'].forEach((key, j) => view.setAttribute(key, box[j]));
      view.setAttribute('viewBox', box.join(' '));
      image.setAttribute('href', side.href);
      image.setAttribute('x', side.ix0);
      image.setAttribute('y', 0);
      image.setAttribute('width', side.ix1 - side.ix0);
      image.setAttribute('height', RIB.h);
    });
    r.svg.style.visibility = '';
  };

  /* 꼬리는 접혀 있을 때부터 표지 밑으로 보이므로 포스터를 기다리지 않고
     한 장씩 차례로 굽는다 */
  const dressTails = async () => {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.bare) continue;
      let sides;
      try {
        sides = await bakeTail(TAILS[i]);
      } catch (err) {
        sides = rawTail(TAILS[i]);
      }
      c.ribs.forEach((r, k) => dressRib(r, sides[k]));
    }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(dressTails, { timeout: 1500 });
  else setTimeout(dressTails, 800);

  /* 접혀 있을 때 뒤 연들이 표지 뒤에서 살짝씩 비어져 나와 흔들린다.
     움직임을 줄이도록 설정한 기기에서는 바람도 없으니 예전처럼 감춰 둔다. */
  const PEEK = !reduce;
  let peekIn = 0;              // 포스터가 다 받아진 뒤 0 → 1 로 천천히 나온다
  let carGrab = null;          // 손에 잡힌 뒤 연 (맨 앞 연의 S.grab 에 해당)
  let pickRect = null;         // 커서가 올라간 뒤 연의 화면 영역 (기울 쪽을 정한다)

  /* 한 줄로 이어진 연 ---------------------------------------------
     연들은 한 줄에 꿰여 있다. 어느 연을 만지든 줄을 타고 맨 앞 연과
     나머지 연이 다 같이 움직인다 — 끌면 딸려 오고, 돌리면 같이 비틀리고,
     누르면 같이 기운다.
     번호는 맨 앞 연이 -1, 뒤 연이 0 ~ 7. 손이 닿은 연에서 한 칸 멀어질
     때마다 아래 비율만큼 덜 따라오고, delay 만큼 늦게 닿는다.
     (맨 앞 연을 끌 때 뒤 연들이 통째로 따라오는 건 원래 줄연이 하던
      일이라 여기서 따로 하지 않는다) */
  const LINK = {
    ahead:  .74,   // 앞쪽(맨 앞 연 쪽)이 끌려오는 몫. 맨 앞 연은 줄에 매여 있어 덜 온다
    behind: .88,   // 뒤쪽 꼬리가 딸려 오는 몫. 끝이 풀려 있어 거의 다 따라온다
    spin:   .68,   // 돌리면 이웃이 같이 비틀리는 몫
    lean:   .62,   // 누르면 이웃이 같이 기우는 몫
    delay:  .055   // 한 칸 건널 때마다 늦게 닿는 시간 (초)
  };
  const linkPos = (j, s) => j === s ? 1
    : j < s ? Math.pow(LINK.ahead, s - j) : Math.pow(LINK.behind, j - s);
  const linkLag = (j, s) => .06 + LINK.delay * Math.abs(j - s);
  let linkSrc = -1;                                       // 마지막으로 손이 닿은 연
  const lean = { src: null, x: 0, y: 0, rx: 0, ry: 0 };   // 손이 닿은 연이 기우는 양

  /* 돌린 각도(delta)와 놓을 때의 기세(vel)를 줄을 타고 이웃에 나눠 준다.
     바로 더하지 않고 받을 몫(spinIn·vIn)에 쌓아 두었다가 매 프레임
     조금씩 꺼내 쓰므로, 먼 연일수록 늦게 따라 돈다 (absorbSpin). */
  const passSpin = (src, delta, vel) => {
    const give = (o, j) => {
      const w = Math.pow(LINK.spin, Math.abs(j - src));
      o.spinIn += delta * w;
      o.vIn += vel * w;
    };
    if (src !== -1) give(S, -1);
    cars.forEach((c, j) => { if (j !== src) give(c, j); });
  };
  const absorbSpin = (o, j, dt) => {
    const k = 1 - Math.exp(-dt / linkLag(j, linkSrc));
    const d = o.spinIn * k, v = o.vIn * k;
    o.spinIn -= d;  o.vIn -= v;
    return [d, v];
  };

  /* 줄에 매인 연은 한 바퀴 돌지 못한다.
     펼쳐서 연들이 실로 이어져 있으면, 정면에서 멀어질수록 실이 당겨
     버티므로 손끝만큼 다 돌지 않고(고무줄처럼) max 도에서 멈춘다.
     놓으면 팽팽한 실이 정면으로 끌어당긴다 — pull 이 당기는 힘,
     damp 가 그 출렁임을 잡는 몫이라 살짝 지나쳤다가 제자리를 찾는다.
     접힌 책은 실에 매이지 않았으므로 예전처럼 한 바퀴 돌릴 수 있다. */
  const TETHER = { max: 50, pull: 6, damp: 2 };
  let tie = 0;                       // 실에 매인 정도 (접힘 0 ~ 펼침 1), 매 프레임 S.sp 로 정한다
  const tetherLimit = () => 180 - (180 - TETHER.max) * tie;
  // 가장 가까운 정면을 기준으로 inc 만큼 돌린다. 정면에서 멀어지는 쪽으로는 실이 버틴다
  const tetherTurn = (angle, inc) => {
    if (tie <= 0) return angle + inc;
    const front = Math.round(angle / 360) * 360, lim = tetherLimit();
    let rel = angle - front;
    if (inc * rel > 0) {
      const room = clamp(1 - Math.abs(rel) / lim, 0, 1);
      inc *= room * Math.sqrt(room);
    }
    return front + clamp(rel + inc, -lim, lim);
  };
  /* 손을 놓은 연의 돌림. 바람이 정면으로 돌려놓고, 실에 매여 있으면
     실이 더 세게 당긴다. 실이 버텨 못 나간 몫의 기세는 실이 먹는다. */
  const spinFree = (angle, vel, dt) => {
    const front = Math.round(angle / 360) * 360;
    vel += (front - angle) * (CFG.faceTorque + TETHER.pull * tie) * dt;
    vel *= Math.exp(-dt / CFG.spinDecay - TETHER.damp * tie * dt);
    const next = tetherTurn(angle, vel * dt);
    if (tie > 0 && vel * (angle - front) > 0 && dt > 0) vel = (next - angle) / dt;
    return [next, vel];
  };

  /* 포스터는 무거우니 첫 화면을 방해하지 않게 한가해질 때 받아 둔다 */
  const pageMode = document.getElementById('pageMode');
  const pageModeStatus = document.getElementById('pageModeStatus');
  const artwork = cars.filter(car => !car.bare);
  const posterImages = artwork.map(car => car.img);
  const textImages = [];
  const imageLoadError = '이미지를 불러오지 못했습니다. 다시 눌러 주세요.';
  let textMode = false, requestedTextMode = false, modeChange = 0;

  const pageImageSrc = (index, showText) => showText ? `yeon/booktext${index + 1}.svg` : POSTERS[index];

  const loadPageImage = async (index, showText) => {
    const images = showText ? textImages : posterImages;
    let img = images[index];
    if (!img) {
      const current = artwork[index].img;
      img = new Image();
      img.className = current.className;
      img.style.cssText = current.style.cssText;
      img.alt = current.alt;
      img.draggable = false;
      img.src = pageImageSrc(index, showText);
      images[index] = img;
    }
    try {
      await img.decode();
      return img;
    } catch (error) {
      if (images[index] === img) images[index] = null;
      throw error;
    }
  };

  pageMode.addEventListener('click', async () => {
    const change = ++modeChange;
    const next = requestedTextMode = !requestedTextMode;
    pageMode.setAttribute('aria-checked', String(next));
    pageModeStatus.textContent = '';
    if (next === textMode) {
      pageMode.removeAttribute('aria-busy');
      return;
    }

    pageMode.setAttribute('aria-busy', 'true');
    try {
      const images = await Promise.all(artwork.map((_, index) => loadPageImage(index, next)));
      if (change !== modeChange) return;
      // 같은 프레임에 전부 교체한다. 파일을 받는 동안에는 이전 버전이 보인다.
      artwork.forEach((car, index) => {
        car.img.replaceWith(images[index]);
        car.img = images[index];
        if (car.sheet) car.sheet.img = car.img;
      });
      textMode = next;
    } catch {
      if (change !== modeChange) return;
      requestedTextMode = textMode;
      pageMode.setAttribute('aria-checked', String(textMode));
      pageModeStatus.textContent = imageLoadError;
    } finally {
      if (change === modeChange) pageMode.removeAttribute('aria-busy');
    }
  });

  let posted = false;
  const loadPosters = () => {
    if (posted) return;
    posted = true;
    for (const c of cars) c.img.src = c.img.dataset.src;
    // 접혀 있어도 뒤 연이 비어져 나오므로 포스터를 늘 그려 둔다
    if (PEEK) train.classList.add('live');
  };
  if ('requestIdleCallback' in window) requestIdleCallback(loadPosters, { timeout: 4000 });
  else setTimeout(loadPosters, 2500);

  /* 간격 : 화면 안에 다 들어오도록 방향은 두고 크기만 줄인다 */
  let stepX = 0, stepY = 0, zHead = 0, zStep = 0, tiltCap = 0, yawCap = 0, pitchCap = 0;
  /* 맨 앞 연이 화면 밖으로 나가지 않게 줄 전체를 좁혀 쓸 때가 있다.
     그때 실제로 쓰는 간격 (stepX/stepY 에 squeeze 를 곱한 값) */
  let stepXe = 0, stepYe = 0, squeeze = 1;
  /* 모바일 사선 줄에서 지금 몇 칸째가 맨 앞 자리에 와 있는지 (0 = 표지).
     runTarget 은 손가락이 가리키는 곳, runShown 은 그리로 부드럽게 따라가는 값 */
  let runTarget = 0, runShown = 0, runVel = 0;
  const lineMode = () => vw <= 760;
  const runMax = () => cars.length;
  const measureTrain = () => {
    const n = cars.length;
    const idealX = CAR.stepX * kwPx, idealY = -CAR.stepY * kwPx;
    const roomX = Math.max(60, vw * 0.88 - kwPx);
    const roomY = Math.max(60, vh * 0.88 - kwPx * 1.41 * 1.15);
    // 가로·세로 각각 남는 만큼 벌린다. 다만 너무 납작해지지 않게 바닥을 둔다.
    const kx = Math.min(1, roomX / (idealX * n));
    const ky = Math.max(Math.min(1, roomY / (idealY * n)), kx * 0.38);
    stepX = idealX * kx;
    stepY = -idealY * ky;
    // 맨 앞 연은 두께와 기울기가 있어 그만큼은 비켜 줘야 안 닿는다
    zHead = CAR.zHead * kwPx;
    zStep = CAR.zStep * kwPx;
    if (lineMode()) {
      // 사선 줄 : 칸 사이가 모두 같다 (표지와 1번 사이도)
      stepX = LINE.x * kwPx;
      stepY = LINE.y * kwPx;
      zHead = zStep = LINE.z * kwPx;
    } else {
      runTarget = runShown = runVel = 0;
    }
    stepXe = stepX;  stepYe = stepY;

    /* 기울이면 종이 끝이 앞뒤로 삐져나온다. 그 양이 칸 사이 깊이 간격을
       넘으면 서로 뚫고 들어간다.
       다만 좌우로 도는 것(yaw)은 '폭의 절반' 만, 앞뒤로 눕는 것(pitch)은
       '높이의 절반' 만 앞으로 나온다. 둘을 더한 거리 하나로 묶어 버리면
       좌우 회전이 실제 필요한 것보다 2 배 넘게 눌린다 — 맨 앞 연은 5 도씩
       도는데 뒤 칸만 2 도에 묶여 혼자 뻣뻣해 보이던 까닭이다.
       축마다 제 거리로 묶되 예산을 0.22 씩만 써서, 마주 보고 기운 두 칸을
       합쳐도(0.22 × 2) 간격의 0.88 배 안에 들게 남겨 둔다. */
    const budget = zStep * 0.22;
    yawCap   = Math.min(CAR.flutTilt,
                        Math.asin(Math.min(1, budget / (kwPx * 0.5))) * 180 / Math.PI);
    pitchCap = Math.min(CAR.flutTilt,
                        Math.asin(Math.min(1, budget / (kwPx * 1.41 * 0.5))) * 180 / Math.PI);
    tiltCap = Math.min(yawCap, pitchCap);

    // 접혀 있는 동안에도 제 깊이에 가 있게 해 둔다 (첫 프레임부터 순서가 맞게)
    for (let i = 0; i < cars.length; i++) cars[i].z = -(zHead + zStep * i);
  };

  /* 펼치기 / 접기 */
  const SPAN = CAR.open + CAR.stagger * (cars.length - 1);
  const easeOut = p => 1 - Math.pow(1 - p, 3);
  /* 연줄과 얼레 — 책(맨 앞 연)이 얼레에 매여 있다는 것을 보여 준다.
     책 아래 매듭(.kite-knot)에서 왼쪽 아래 얼레까지 노란 연줄이 처져 바람에
     흔들린다. 얼레는 파란 플라스틱 회전얼레 (reel.js) — 실이 풀리고 감기는 만큼
     실패가 돈다. 테두리의 빨간 줄 고리는 돌지 않고 책 쪽으로 돌아서며, 줄은 그
     고리에서 풀려 나간다. 잡는 자리에 따라 하는 일이 다르다.
       테두리 돌리기 : 접혀 있을 때 얼레 테두리(또는 그 바깥)를 잡고 오른쪽(시계 방향)으로
                       돌리면 실이 풀려 연이 하늘 위·멀리로 날아가며 작아지고, 왼쪽(반시계
                       방향)으로 돌리면 실이 감겨 가까이 끌려온다. 손가락이 얼레 가운데를
                       도는 각만큼 실패가 그대로 돌고, 톱니가 걸릴 때마다 손끝이 드르륵
                       떨린다 (휴대폰). 다 감았거나 다 풀었으면 더 돌지 않는다.
                       키보드로는 → ↑ 풀기, ← ↓ 감기
       가운데 끌기   : 가운데 실패를 잡고 끌면 얼레가 손가락을 조금 늦게 따라오며 움직이는
                       쪽으로 기울고, 줄에 끌려 책이 (펼쳐져 있으면 뒤 연들까지 줄줄이)
                       따라온다. 책 쪽으로 밀면 줄이 느슨해지니 덜 따라온다. 놓으면 둘 다
                       제자리로. 접혀 있을 때 책 반대쪽으로 휙 잡아채며 놓아도 날린다
       톡 누르기     : 접혀 있으면 실패가 휙 풀리며 책이 펼쳐지고, 펼쳐져 있으면 휙 감으며 접힌다
     눌러 보라는 알림 (.reel.invite) : 얼레와 연이 숨 쉬듯 커졌다 작아지고, 커지기 시작할
     때마다 얼레 가운데에서 동그란 물결이 하나 퍼진다. 접혀 있을 때 잠깐 가만히 있으면
     나온다 (다 풀었으면 더 빨리). 펼쳤다 접고 돌아와도 똑같이 나온다.
     돌리는 방향 화살표 (data-turn) : 접혀 있는 동안 늘, 지금 돌릴 수 있는 쪽 하나만 —
     감겨 있으면 오른쪽(풀기), 다 풀었으면 왼쪽(감기). 펼쳐져 있을 땐 걷는다.
     얼레는 손에 쥔 것처럼 화면 왼쪽 아래에 있다. 펼친 뒤 줄을 따라 넘기면(모바일) 얼레도
     장면과 함께 화면 밖으로 밀려나고, 처음 자리로 돌아오면 다시 들어온다. 피씨에서
     확대하면 화면 가운데에서 바깥으로 밀려난다 (카메라가 다가가는 것과 같다).
     매듭 자리는 프레임 첫머리에 읽는다 — 앞 프레임이 이미 그려진 뒤라
     스타일을 다시 계산하게 만들지 않는다.
       size : 얼레 반지름 / 캔버스 폭 (reel.js 의 카메라 거리로 정해진다)
       grip : 이 반지름(얼레 반지름 대비) 안을 잡으면 끌기, 바깥을 잡으면 돌리기
       thread : 감긴 실의 반지름 / 얼레 반지름 — 연이 흘러다니며 줄이 늘고 줄 때 도는 양
       yaw·pitch : 가만히 있을 때 기운 각 (라디안) — 거의 정면, 손잡이가 오른쪽 아래
       sway : 손에 들려 살랑이는 폭 (라디안), tilt : 끌 때 기우는 정도 (라디안 / (px/초))
       hold·back : 끌 때 따라오는 시간 · 놓았을 때 돌아가는 시간 (초)
       tug : 얼레를 끈 만큼 책이 따라오는 몫, slack : 책 쪽으로 민 몫 중 덜 따라오는 몫
       lag : 책이 얼레를 따라오는 늦음 (초), aim : 줄 고리가 책 쪽으로 돌아서는 시간 (초)
       yank : 책 반대쪽으로 이만큼 빠르게 (px/초) 휙 잡아채며 놓으면 날린다
       show : 줄이 나타나는 시간(초), delay : 처음 나타나기까지(초)
       kick : 펼치고 접을 때 실패가 풀리고 감기는 빠르기 (라디안/초)
       unwind : 푸는 방향 (-1 = 앞에서 보아 시계 방향)
       hub : 얼레 가운데에서 이만큼(px) 안쪽은 도는 방향을 읽지 않는다
       teeth : 한 바퀴에 톱니가 걸리는 수 (손끝 진동 · 톱니 소리), buzz · stop : 톱니 · 끝에 닿을 때 진동 (ms)
       frame : 줄을 따라 넘긴 만큼 얼레가 밀려나는 배율 (1 = 표지가 움직이는 만큼)
       pulse : 다 풀었을 때 커지는 몫 (얼레, 연), beat : 한 번 숨 쉬는 시간 (초)
       invite · inviteFull : 이만큼(초) 가만히 있으면 눌러 보라고 알린다 (다 풀었으면 더 빨리) */
  const reel = document.getElementById('reel');
  const kiteLine = document.getElementById('kiteLine');
  const linePath = kiteLine && kiteLine.querySelector('path');
  const knot = kite.querySelector('.kite-knot');
  const reelCanvas = reel && reel.querySelector('.reel-3d');
  const reel3d = reelCanvas && window.makeReel3D ? window.makeReel3D(reelCanvas) : null;
  if (reel && !reel3d) reel.hidden = true;           // WebGL 이 없으면 얼레도 줄도 없이 (책을 눌러도 펼쳐진다)
  const REEL = { size: .3, grip: .62, thread: .88, yaw: .3, pitch: .1, sway: .06, tilt: .0009,
                 hold: .06, back: .45, tug: .75, slack: .6, lag: .25, aim: .3, yank: 350,
                 show: .35, delay: .6, kick: 24, unwind: -1, hub: 6,
                 teeth: 18, buzz: 9, stop: 28, frame: 1.15,
                 pulse: [.09, .045], beat: 1.25, invite: 2.4, inviteFull: .8 };
  /* 실 풀기·감기 — fly 는 풀린 정도 (0 = 손 가까이, 1 = 다 풀었다). 펼치면 다 감아 들인다.
       depth : 다 풀었을 때 물러나는 깊이 (px, 원근 1500 기준 — 크기가 절반쯤)
       rise·drift : 그때 화면에서 올라가는 높이 (화면 높이 대비) · 바람 따라 비키는 폭 (화면 폭 대비)
       ease : 풀린 만큼 연이 따라가는 시간 (초), hold : 얼레를 돌리는 동안엔 이만큼 바짝
       turns : 다 풀 때까지 얼레가 도는 바퀴 수
       step : 키보드 한 번에 풀고 감는 몫
       wind : 높이 올라가면 바람을 이만큼 더 받는다 (다 풀었을 때 몫)
     멀리 날수록 긴 줄 끝에서 바람에 크게 날린다 (moveFly).
       swing·bob : 좌우로 쓸리는 폭 (화면 폭 대비) · 위아래로 들썩이는 폭 (화면 높이 대비)
       dip : 옆으로 쓸려 갈수록 내려앉는 몫 (화면 높이 대비) — 바람 창 가장자리는 낮다
       rate : 쓸리는 빠르기, bank : 쓸려 간 쪽으로 기우는 각 (도)
       carry · carryTime : 실을 풀어 주는 동안 바람에 실려 더 밀려가는 폭 (화면 폭 대비) · 잦아드는 시간 (초) */
  const FLY = { depth: 1500, rise: .13, drift: .05, ease: .45, hold: .08, turns: 2.5, step: .08, wind: .25,
                swing: .1, bob: .03, dip: .045, rate: .09, bank: 9, carry: .07, carryTime: .9 };
  let fly = 0, flyTarget = 0, flyZ = 0, flyMag = 1, flyLast = 0, flyCarry = 0;
  let lineShown = 0, reelSpinAt = 0, reelLen = -1, reelSpin = 0, reelAway = null;
  let reelHome = null, skyAt = null, reelCss = 0, reelHold = null, reelTug = null, reelGuide = null;
  let reelPulse = 0, kitePulse = 1, reelScale = 1;
  const reelShift = { x: 0, y: 0 };                   // 장면과 함께 밀려난 몫 (px)
  const reelOff = { x: 0, y: 0, vx: 0, vy: 0 };       // 손으로 끌어낸 몫 (px)
  const reelMoved = { x: 0, y: 0 };                   // 지금 얼레에 걸린 transform (밀린 몫 + 끈 몫)
  // 펼칠 땐 풀고(dir 1) 접을 땐 감는다(dir -1).
  // 푸는 쪽은 앞에서 보아 시계 방향 (REEL.unwind) — 오른쪽으로 돌리면 풀린다
  const flyReel = dir => { reelSpin = REEL.kick * dir * REEL.unwind; };

  /* 손끝 느낌 — 얼레 톱니가 걸리는 '드드득'.
     안드로이드는 진동 (navigator.vibrate). 아이폰 사파리는 웹페이지에 진동을 내주지
     않아서 대신 아주 작은 톱니 소리를 낸다 — 걸러 낸 잡음을 3 밀리초쯤 톡 튀긴다.
     소리는 사용자가 화면을 톡 누를 때만 깨울 수 있어서 (손가락을 뗄 때), 처음 돌리는
     한 번은 조용할 수 있다. 무음 모드에선 들리지 않는다. 피씨(마우스)는 아무것도 없다 */
  const canVibrate = typeof navigator.vibrate === 'function';
  const clicker = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (canVibrate || !AC) return null;
    let ctx = null, grain = null;
    const wake = () => {
      try {
        if (!ctx) {
          ctx = new AC();
          // 톡 : 3~4 밀리초 만에 잦아드는 잡음 한 알
          const n = Math.round(ctx.sampleRate * .03);
          grain = ctx.createBuffer(1, n, ctx.sampleRate);
          const d = grain.getChannelData(0);
          for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * .12));
        }
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
      } catch (_) { /* 소리를 못 내는 환경이면 조용히 */ }
    };
    // strong : 끝까지 풀거나 감아 멈출 때 — 낮고 조금 큰 '탁'
    const play = strong => {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = grain;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = strong ? 1100 : 2800 + Math.random() * 900;   // 톱니마다 조금씩 다르게
      band.Q.value = strong ? 1 : 1.4;
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(strong ? .9 : .5, t);
      amp.gain.exponentialRampToValueAtTime(.001, t + (strong ? .07 : .035));
      src.connect(band).connect(amp).connect(ctx.destination);
      src.start(t);
      src.stop(t + .08);
    };
    // 어디든 손가락을 뗄 때 소리를 깨워 둔다
    document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') wake(); }, true);
    document.addEventListener('touchend', wake, { capture: true, passive: true });
    return { wake, play };
  })();
  let tickAt = 0;
  const tick = (strong, gap) => {
    const now = performance.now();
    if (now - tickAt < gap) return;                  // 너무 촘촘하면 뭉개진다
    tickAt = now;
    if (clicker) { clicker.play(strong);  return; }
    if (!canVibrate) return;
    // 크롬은 화면을 한 번이라도 톡 누르기 전엔 진동을 막고 콘솔에 오류를 남긴다 — 그 전엔 부르지 않는다
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(strong ? REEL.stop : REEL.buzz); } catch (_) { /* 막혀 있으면 조용히 */ }
  };

  /* 눌러 보라는 알림과 돌리는 방향 화살표 — 접혀 있는 동안 */
  let pokedAt = performance.now(), inviting = false, turnCue = null;
  const poke = () => { pokedAt = performance.now(); };
  for (const type of ['pointerdown', 'pointerup', 'wheel', 'keydown'])
    window.addEventListener(type, poke, { capture: true, passive: true });

  const drawKiteLine = (T, dt) => {
    reelTug = null;
    if (!reel3d || !linePath || !knot) return;
    const want = T > REEL.delay;
    lineShown += ((want ? 1 : 0) - lineShown) * (1 - Math.exp(-dt / REEL.show));
    if (reelAway !== !want) {
      reelAway = !want;
      reel.classList.toggle('away', reelAway);
      reel.tabIndex = reelAway ? -1 : 0;
    }
    if (!want) return;
    if (!skyAt) {
      // 밀려나 있거나 끌려 나가 있어도 제자리를 재도록 그 몫을 뺀다 (커진 몫은 가운데라 상관없다)
      const a = reelCanvas.getBoundingClientRect(), b = sky.getBoundingClientRect();
      reelCss = a.width / reelScale;
      reelHome = [a.left + a.width / 2 - reelMoved.x, a.top + a.height / 2 - reelMoved.y];
      skyAt = [b.left, b.top];
      reel3d.resize(reelCss);
    }
    /* 장면이 움직이면 얼레도 같이 밀려난다 — 줄을 따라 넘긴 만큼(모바일),
       확대한 만큼(피씨). 확대는 .stage 의 소실점(--flight-origin : 가운데에서
       8svh 위)에서 바깥으로 벌어지므로 얼레도 그 점에서 멀어진다 */
    const run = lineMode() ? runShown * S.sp : 0;
    let shiftX = -run * stepX * REEL.frame, shiftY = -run * stepY * REEL.frame;
    if (zoom !== 1) {
      const st = stage.getBoundingClientRect();
      shiftX += (reelHome[0] - (st.left + st.width / 2)) * (zoom - 1);
      shiftY += (reelHome[1] - (st.top + st.height / 2 - vh * .08)) * (zoom - 1);
    }
    if (Math.abs(shiftX) < .3 && Math.abs(shiftY) < .3) shiftX = shiftY = 0;
    reelShift.x = shiftX;  reelShift.y = shiftY;
    // 얼레 : 가운데를 잡혀 있으면 손가락을 조금 늦게, 놓으면 제자리로 천천히
    const dragging = reelHold?.mode === 'move';
    const px = reelOff.x, py = reelOff.y;
    reelOff.x = smooth(reelOff.x, dragging ? reelHold.tx : 0, dragging ? REEL.hold : REEL.back, dt, 'reelx');
    reelOff.y = smooth(reelOff.y, dragging ? reelHold.ty : 0, dragging ? REEL.hold : REEL.back, dt, 'reely');
    if (!dragging && Math.abs(reelOff.x) < .05 && Math.abs(reelOff.y) < .05) reelOff.x = reelOff.y = 0;
    reelOff.vx += ((reelOff.x - px) / dt - reelOff.vx) * (1 - Math.exp(-dt / .12));
    reelOff.vy += ((reelOff.y - py) / dt - reelOff.vy) * (1 - Math.exp(-dt / .12));
    const mx = reelShift.x + reelOff.x, my = reelShift.y + reelOff.y;
    if (mx !== reelMoved.x || my !== reelMoved.y) {
      reelMoved.x = mx;  reelMoved.y = my;
      reel.style.transform = mx || my ? `translate3d(${mx.toFixed(1)}px,${my.toFixed(1)}px,0)` : '';
    }
    /* 눌러 보라는 알림 : 얼레와 연이 숨 쉬듯 커졌다 작아지고 물결이 퍼진다.
       다 접혀 있을 때 잠깐 가만히 있으면 (다 풀었으면 더 빨리).
       돌리고 있거나 끌고 있을 땐 쉰다 */
    const full = flyTarget >= 1 && fly > .97;
    const quiet = (performance.now() - pokedAt) / 1000;          // 아무것도 안 만진 지 (초)
    const invite = !S.open && S.sp === 0 && !reelHold && !S.grab
                && quiet > (full ? REEL.inviteFull : REEL.invite);
    if (invite !== inviting) {
      inviting = invite;
      // 물결은 얼레가 커지기 시작할 때마다 하나씩 — css 애니메이션의 박자를 맞춰 준다
      if (invite) reel.style.setProperty('--beat-at', `${(-(T % REEL.beat)).toFixed(3)}s`);
      reel.classList.toggle('invite', invite);
    }
    reelPulse = smooth(reelPulse, invite && !reduce ? 1 : 0, .35, dt, 'reelPulse');
    if (reelPulse < 1e-3 && !invite) reelPulse = 0;
    // 돌리는 방향 화살표 : 다 접혀 있는 동안 늘, 지금 돌릴 수 있는 쪽 하나만
    const cue = S.open || S.sp > 0 ? '' : flyTarget >= 1 ? 'in' : 'out';
    if (cue !== turnCue) {
      turnCue = cue;
      reel.dataset.turn = cue;
    }
    const beat = .5 - .5 * Math.cos(T * Math.PI * 2 / REEL.beat);
    const scale = 1 + REEL.pulse[0] * reelPulse * beat;
    kitePulse = 1 + REEL.pulse[1] * reelPulse * beat;
    if (Math.abs(scale - reelScale) > 1e-4 || (scale === 1 && reelScale !== 1)) {
      reelScale = scale;
      reel.style.setProperty('--pulse', scale === 1 ? '' : scale.toFixed(4));
    }

    const k = knot.getBoundingClientRect();
    const rx = reelHome[0] + reelMoved.x - skyAt[0], ry = reelHome[1] + reelMoved.y - skyAt[1];
    const x1 = k.left - skyAt[0], y1 = k.top - skyAt[1];
    const ux = x1 - rx, uy = y1 - ry, ul = Math.hypot(ux, uy) || 1;
    // 잡고 끌면 줄에 끌려 책이 따라온다 — 책 쪽으로 민 몫은 줄이 느슨해져 덜 따라온다
    if (dragging) {
      const toward = Math.max(0, (reelOff.x * ux + reelOff.y * uy) / ul) * REEL.slack;
      // 멀리 날아가 있으면 원근만큼 더 옮겨야 화면에서 같은 만큼 따라온다
      reelTug = { x: (reelOff.x - ux / ul * toward) * REEL.tug / (zoom * flyMag),
                  y: (reelOff.y - uy / ul * toward) * REEL.tug / (zoom * flyMag) };
    }
    /* 실패는 실이 풀리고 감긴 만큼 돈다. 얼레를 돌린 몫(fly)은 그 각 그대로 —
       손가락을 따라 돈다. 연이 흘러다니며 줄이 늘고 준 몫은 감긴 실 둘레로 나눠서
       (얼레를 돌리는 동안엔 손가락만 따르게 이 몫은 뺀다) */
    const wound = reelCss * REEL.size * REEL.thread;
    if (reelLen >= 0 && wound > 0) {
      const drift = reelHold?.mode === 'crank' ? 0 : (ul - reelLen) / wound;
      reelSpinAt += REEL.unwind * (drift + (fly - flyLast) * FLY.turns * Math.PI * 2);
    }
    flyLast = fly;
    reelLen = ul;
    reelSpinAt = (reelSpinAt + reelSpin * dt) % (Math.PI * 2);
    reelSpin *= Math.exp(-dt * 2.2);
    // 손에 들려 살랑이고, 끌면 움직이는 쪽으로 기운다
    const idle = reduce ? 0 : REEL.sway;
    const tiltX = clamp(reelOff.vx * REEL.tilt, -.55, .55), tiltY = clamp(reelOff.vy * REEL.tilt, -.5, .5);
    const roll = idle * .5 * Math.sin(T * .37 + 2) - tiltX * .4;
    // 줄 고리는 책 쪽으로 돌아선다 (화면은 y 가 아래로, 얼레는 위로)
    const aim = Math.atan2(-uy, ux) - roll;
    if (reelGuide === null) reelGuide = aim;
    let turn = aim - reelGuide;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    reelGuide += turn * (1 - Math.exp(-dt / REEL.aim));
    const eye = reel3d.draw({
      yaw:   REEL.yaw + idle * Math.sin(T * .5) + tiltX,
      pitch: REEL.pitch + idle * .7 * Math.sin(T * .7 + 1) + tiltY,
      roll,
      spin:  reelSpinAt,
      guide: reelGuide
    });
    // 줄은 빨간 고리에서 풀려 나간다 (숨 쉬듯 커진 만큼 고리도 바깥으로)
    const x0 = rx + (eye.x - .5) * reelCss * reelScale, y0 = ry + (eye.y - .5) * reelCss * reelScale;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    // 줄은 땅 쪽으로 처진다. 바람이 세면 팽팽해지고, 바람결에 살짝 출렁인다
    let nx = -dy / len, ny = dx / len;
    if (ny < 0) { nx = -nx; ny = -ny; }
    const sway = reduce ? 0 : Math.sin(T * .9) * .6 + Math.sin(T * 2.3 + 1) * .4;
    const sag = len * (.06 + .02 * sway) / (.8 + .2 * windGain) * (dragging ? .6 : 1);
    const cx = (x0 + x1) / 2 + nx * sag + CFG.windDir * windGain * len * .012 * sway;
    const cy = (y0 + y1) / 2 + ny * sag;
    linePath.setAttribute('d', `M${x0.toFixed(1)},${y0.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`);
    kiteLine.style.opacity = lineShown.toFixed(3);
  };

  /* 멀리 날수록 바람에 날린다 — 긴 줄 끝의 연은 바람 창 안을 좌우로 크게 쓸려
     다니며(가장자리로 갈수록 내려앉고, 쓸려 간 쪽으로 기운다) 돌풍에 들썩인다.
     실을 풀어 주는 동안엔 바람에 실려 바람 쪽으로 더 밀려갔다가 천천히 돌아온다.
     화면에서 그만큼 움직이도록 원근 배율(flyMag)로 나눠 둔다. 돌려주는 값은
     맨 앞 연의 자리에 더할 x · y (px) 와 기울기 (도) */
  const flyWind = { x: 0, y: 0, roll: 0 };
  const moveFly = (T, dt, g1) => {
    const speed = Math.max(0, (fly - (moveFly.last ?? fly)) / dt);      // 풀려 나가는 빠르기 (1/초)
    moveFly.last = fly;
    flyCarry = smooth(flyCarry, Math.min(1, speed * 1.6), FLY.carryTime, dt, 'flyCarry');
    const far = fly * fly * (3 - 2 * fly);              // 가까이선 거의 안 날리고 멀수록 크게
    const s = reduce ? 0 : clamp(fbm(T * FLY.rate, 41) * 1.35 + .25 * g1, -1, 1);
    const b = reduce ? 0 : fbm(T * FLY.rate * 1.7 + 3.1, 42) + .5 * g1;
    const dir = CFG.windDir;
    flyWind.x = (dir * FLY.drift * fly + FLY.swing * s * far + dir * FLY.carry * flyCarry) * vw / flyMag;
    flyWind.y = (-FLY.rise * fly + (FLY.bob * b + FLY.dip * s * s) * far) * vh / flyMag;
    flyWind.roll = FLY.bank * s * far + dir * FLY.bank * .5 * flyCarry;
    return flyWind;
  };

  // 얼레를 돌린 몫만큼 실을 풀고(+) 감는다(-). 접혀 있을 때만. 실제로 풀리고 감긴 몫을 돌려준다
  const crank = amount => {
    if (S.open || !amount) return 0;
    const before = flyTarget;
    flyTarget = clamp(flyTarget + amount, 0, 1);
    hint.classList.add('gone');
    return flyTarget - before;
  };
  if (reel3d) {
    // 테두리 돌리기 · 가운데 끌기 · 톡 누르기 · 휙 잡아채기
    reel.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || reelAway) return;
      e.preventDefault();
      e.stopPropagation();
      try { reel.setPointerCapture(e.pointerId); } catch (_) { /* 포인터가 이미 떠난 경우 */ }
      const c = reelCanvas.getBoundingClientRect();
      const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
      const px = e.clientX - cx, py = e.clientY - cy, r = Math.hypot(px, py);
      const now = performance.now();
      if (clicker && e.pointerType !== 'mouse') clicker.wake();   // 아이폰이 받아 주면 이번부터 소리
      reelHold = {
        id: e.pointerId, touch: e.pointerType !== 'mouse',
        mode: r < c.width * REEL.size * REEL.grip ? 'move' : 'crank',
        sx: e.clientX, sy: e.clientY, t0: now, moved: 0,
        // 돌리기 : 얼레 가운데와 손가락이 이루는 각, 걸린 톱니
        cx, cy, a: r < REEL.hub ? null : Math.atan2(py, px),
        tooth: Math.round(flyTarget * FLY.turns * REEL.teeth),
        // 끌기 : 잡은 자리, 손가락 빠르기 (잡아채기를 알아보려고)
        ox: reelOff.x, oy: reelOff.y, tx: reelOff.x, ty: reelOff.y,
        lx: e.clientX, ly: e.clientY, lt: now, vx: 0, vy: 0
      };
      reel.classList.add('held', reelHold.mode === 'move' ? 'moving' : 'cranking');
    });
    reel.addEventListener('pointermove', e => {
      if (!reelHold || e.pointerId !== reelHold.id) return;
      const h = reelHold;
      const mx = e.clientX - h.sx, my = e.clientY - h.sy;
      h.moved = Math.max(h.moved, Math.hypot(mx, my));
      if (h.mode === 'move') {
        h.tx = h.ox + mx;
        h.ty = h.oy + my;
        const now = performance.now(), gap = Math.max(now - h.lt, 1) / 1000;
        const k = 1 - Math.exp(-gap / .03);
        h.vx += ((e.clientX - h.lx) / gap - h.vx) * k;
        h.vy += ((e.clientY - h.ly) / gap - h.vy) * k;
        h.lx = e.clientX;  h.ly = e.clientY;  h.lt = now;
        return;
      }
      // 한가운데에선 도는 방향을 읽을 수 없다 — 벗어난 자리부터 다시 잰다
      const px = e.clientX - h.cx, py = e.clientY - h.cy;
      if (Math.hypot(px, py) < REEL.hub) { h.a = null;  return; }
      const a = Math.atan2(py, px);
      if (h.a === null) { h.a = a;  return; }
      let d = a - h.a;
      d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      h.a = a;
      // 화면은 y 가 아래라 각이 커지는 쪽이 시계 방향 = 오른쪽으로 돌리기 = 풀기
      const got = crank(d / (FLY.turns * Math.PI * 2));
      if (!h.touch || !got) return;
      // 톱니가 하나 걸릴 때마다 톡, 끝까지 풀거나 감으면 묵직하게 한 번
      const tooth = Math.round(flyTarget * FLY.turns * REEL.teeth);
      if (flyTarget === 0 || flyTarget === 1) tick(true, 0);
      else if (tooth !== h.tooth) tick(false, 32);
      h.tooth = tooth;
    });
    const letGo = e => {
      if (!reelHold || e.pointerId !== reelHold.id) return;
      const h = reelHold;
      reelHold = null;
      reel.classList.remove('held', 'moving', 'cranking');
      if (e.type !== 'pointerup') return;
      const tap = h.moved < 8 && performance.now() - h.t0 < 450;
      if (tap) { toggleTrain();  return; }
      if (h.mode !== 'move' || S.open) return;
      // 책 반대쪽으로 휙 — 접혀 있고, 손을 떼기 직전까지 움직이고 있었을 때만
      const k = knot.getBoundingClientRect(), c = reelCanvas.getBoundingClientRect();
      const ax = c.left + c.width / 2 - k.left, ay = c.top + c.height / 2 - k.top, al = Math.hypot(ax, ay) || 1;
      const fresh = performance.now() - h.lt < 90;
      if (fresh && (h.vx * ax + h.vy * ay) / al > REEL.yank) toggleTrain();
    };
    reel.addEventListener('pointerup', letGo);
    reel.addEventListener('pointercancel', letGo);
    // 키보드 : Enter · Space 는 펼치기/접기, 화살표는 돌리기
    reel.addEventListener('click', e => { if (e.detail === 0) toggleTrain(); });
    reel.addEventListener('keydown', e => {
      const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!dir || S.open) return;
      e.preventDefault();
      crank(dir * FLY.step);
    });
  }
  window.addEventListener('resize', () => { skyAt = null; });

  let hintTimer = 0;
  let zoom = 1, targetZoom = 1, cameraDepth = 0;

  const toggleTrain = () => {
    S.open = !S.open;
    kiteToggle.setAttribute('aria-label', S.open ? '책 덮기' : '책 펼치기');
    if (reel) reel.setAttribute('aria-label', S.open ? '책 덮기' : '책 펼치기');
    if (!S.open) targetZoom = 1;
    pageMode.hidden = !S.open;
    if (!S.open) pageModeStatus.textContent = '';
    flyReel(S.open ? 1 : -1);                      // 얼레가 풀리고 감긴다
    if (S.open) {
      if (menu.querySelector('[aria-expanded="true"]')) selectMenu(null);
      loadPosters();
      train.classList.add('live');                  // 이때만 포스터를 레이어로
      if (S.sp === 0) aimCenter();                    // 방향만 되돌릴 때는 현재 보정을 이어 간다
    }
    if (S.open) flyTarget = 0;                       // 펼치면 실을 다 감아 들인다
    if (reel) reel.classList.toggle('open', S.open);  // 펼쳐져 있으면 돌리기 화살표를 걷는다
    hint.textContent = !S.open ? '얼레를 돌려 실을 풀고 감아보세요'
      : lineMode() ? '위아래로 쓸어 넘겨보세요' : '앞 연을 잡고 움직여보세요';
    hint.classList.remove('gone');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.add('gone'), 4500);
  };
  kiteToggle.addEventListener('click', toggleTrain);

  /* 띠 한 줄 : 바람에 날리고 결 둘레로 비틀린다.
     띠도 연의 천과 같은 세기로 펄럭인다 — 천이 쓰는 결의 세기(power)와
     거센 정도(gust)를 그대로 받고, 천의 시계를 따라 바람이 셀수록 빨리
     물결친다. 연을 잡고 끌면(mot) 공기에 밀려 끌리는 쪽으로 날린다.
       wave  : 결의 세기(power) 1 일 때 물결치는 정도 (CFG.ribWave 에 곱한다)
       snap  : 거센 바람에 끝자락이 파르르 떠는 정도
       drag  : 다 받을 만큼 빨리 끌 때 띠를 뒤로 미는 힘 (무게 ≈ 4)
       boost : 다 받을 만큼 빨리 끌 때 물결이 커지는 몫
       clock : 천의 시계(clothClock) 1 에 물결이 가는 각 */
  const RIBFLAP = { wave: .8, snap: .9, drag: 5.5, boost: 1.1, clock: 3.8 };
  const stepRib = (r, t, wind, i, k, power = 1, gust = 0, mot = null) => {
    r.rope[0].x = r.cx;  r.rope[0].y = 0;
    r.rope[0].ox = r.cx; r.rope[0].oy = 0;
    const ms = mot ? mot.s : 0;
    r.ph = clothClock * RIBFLAP.clock + (mot ? mot.ph : 0);
    const amp = CFG.ribWave * RIBFLAP.wave * power * (1 + RIBFLAP.boost * ms);

    for (let n = 1; n < RN; n++) {
      const p = r.rope[n], q = r.rope[n - 1];
      const vx = (p.x - p.ox) * 0.955, vy = (p.y - p.oy) * 0.955;
      p.ox = p.x;  p.oy = p.y;

      const s = n / (RN - 1);
      /* 뿌리(연 밑동)는 바람을 거의 받지 않는다. 여기가 밀리면 띠가 연
         아래에서 곧장 옆으로 튀어 나가, 매달린 게 아니라 떨어져 나간
         것처럼 보인다. 아래로 내려갈수록 바람을 온전히 받아 크게 난다. */
      const grip = 0.02 + 0.98 * Math.pow(s, 1.9);
      let fx = wind * CFG.ribPush * grip * CFG.windDir;
      /* 바람이 세다고 무게까지 가벼워지면 띠가 밑동에 붙어 있지 못하고
         떠오른다. 가벼워지는 몫에 뚜껑을 씌운다. */
      let fy = 4.2 * (1 - 0.12 * Math.min(wind, 1.4));
      /* 끌면 맞바람이 띠를 끌리는 쪽(연에 붙은 좌표)으로 민다. 밑동도
         조금은 받아야 띠가 연 아래에서 꺾이지 않고 곧게 뒤로 눕는다. */
      if (ms) {
        const pull = RIBFLAP.drag * ms * (.25 + .75 * grip);
        fx += mot.x * pull;
        fy += mot.y * pull;
      }

      let tx = p.x - q.x, ty = p.y - q.y;
      const tl = Math.hypot(tx, ty) || 1;
      // 큰 물결 위에, 바람이 거셀수록 끝자락으로 갈수록 잔떨림이 얹힌다
      const beat = (Math.sin(r.ph - n * 1.02 + i * 1.7 + k * 2.3)
                  + RIBFLAP.snap * gust * s * s * Math.sin(r.ph * 2.3 - n * 2.1 + i + k * 1.3))
                 * amp * grip;
      fx += ( ty / tl) * beat;
      fy += (-tx / tl) * beat;

      p.x += vx + fx;  p.y += vy + fy;
    }

    for (let it = 0; it < 3; it++) {
      for (let n = 0; n < RN - 1; n++) {
        const a = r.rope[n], b = r.rope[n + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        const f = (d - RSEG) / d;
        if (n === 0) { b.x -= dx * f;  b.y -= dy * f; }
        else {
          a.x += dx * f * 0.5;  a.y += dy * f * 0.5;
          b.x -= dx * f * 0.5;  b.y -= dy * f * 0.5;
        }
      }
    }
  };

  const drawRib = (r, t, i, k, spread, warp, fitK, fitShift, fan = 0) => {
    /* 포개져 있을 때도 띠는 표지의 양 끝에 매달려 있어야 한다.

       지금은 접혀 있는 칸이 표지와 같은 깊이·같은 크기로 책 안에 붙어
       있어서 fitK 는 1, fitShift 는 0 이다 — 띠는 제 칸의 밑동 양 끝,
       곧 표지의 양 끝에 그대로 매달린다. 책을 돌려도 칸과 함께 돈다.
       (예전처럼 칸이 표지보다 뒤에 서서 작게 찍히는 경우를 위해, 두 배율의
        비만큼 매단 자리를 바깥으로 미는 셈은 남겨 둔다.
        다 펼쳐지면 (1 - spread) 가 0 이라 제 자리 그대로다.) */
    const mid = RIB.w / 2;
    const foldedX = mid + (r.cx - mid) * fitK + fitShift;
    /* 띠는 천의 양 끝에 딱 붙어 있다. 다만 꼭 끝에 맞춰 두면 원근 때문에
       한두 픽셀씩 옆으로 비어져 나오는 프레임이 생긴다 (재 보니 0.8~1.6px).
       그 한 줄이 천 밖으로 나오는 순간 띠 머리가 드러나 연에서 떨어져
       나온 것처럼 보이므로, 그만큼만 — 폭의 1% — 안으로 들여 둔다. */
    const offset = (foldedX - r.cx) * (1 - spread) + (k === 0 ? RIM : -RIM);
    /* 연이 펄럭이는 만큼 띠도 통째로 따라간다. 매달린 자리가 어디로
       갔는지는 포스터를 그리는 메시와 똑같은 식으로 구한다 — 깊이(z)
       까지 같이 줘야 원근까지 맞아서, 뒤쪽 칸에서도 안 뜬다.
       결은 띠 한가운데가 아니라 '바깥쪽 모서리' 에서 읽는다. 한가운데에서
       읽으면 바로 그 바깥 모서리가 천 끝과 어긋나는데, 어긋나는 몫을
       안쪽 모서리로 옮겨 두면 거기는 천 속으로 20 넘게 물려 있어 안 보인다. */
    let tilt = 0;
    if (warp) {
      const w = warp(((k === 0 ? 0 : RIB.w) + offset) / RIB.w);
      r.svg.style.transform = `translate3d(0,${w.rise.toFixed(2)}px,${w.depth.toFixed(2)}px)`;
      tilt = w.tilt;
    } else if (r.svg.style.transform) {
      r.svg.style.transform = '';
    }
    if (r.svg.style.transformOrigin) r.svg.style.transformOrigin = '';
    /* 접혀 있을 때 칸이 부채처럼 기운 만큼 띠는 거꾸로 돌려 세운다.
       띠는 매달린 천이라 칸을 따라 같이 기울면 막대처럼 뻣뻣해 보인다.
       조금(1.5 할)만 남겨 바람결에 칸과 함께 흔들리는 맛은 둔다. */
    tilt -= fan * .85;
    /* 천이 기운 만큼 띠도 기운다. 축은 '매달린 그 점' 이다.
       다만 천 속으로 물려 둔 윗마디(y < 0)까지 같이 돌리면 안 된다 —
       24 만큼 올라가 있어서, 10도만 기울어도 모서리가 천 옆구리 밖으로
       4 (폭의 2%) 나 비어져 나온다. 바깥쪽 띠는 천 끝에 딱 붙여 둔
       터라 그 길로 띠 머리가 드러나고, 머리가 보이는 순간 띠는 연에서
       뚝 떨어져 나온 것처럼 보인다 (재 보니 거센 바람에 다섯 칸 중
       한두 칸이 매 프레임의 절반 가까이 그랬다).
       그래서 돌리는 건 천 아래로 나온 몫뿐이고, 물려 둔 몫은 거기서
       곧게 위로만 세운다. 어차피 천에 가려 보이지 않는 자리다. */
    const rad = tilt * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
    const ax = r.cx + offset;
    /* 마디마다 : 줄이 지나는 자리(x·y), 그림의 가로축(nx·ny), 비틀려 줄어든 폭(w).
       가로축은 줄에 수직이되, 맨 윗마디는 천의 솔기를 따라 평평하게 두었다가
       세 마디에 걸쳐 풀어 준다 (그 아래부터 비틀린다). 그리고 천이 기운
       만큼 매달린 점(ax, 0)을 축으로 같이 돌린다. */
    const node = r.node;
    for (let n = 0; n < RN; n++) {
      const a = r.rope[Math.max(0, n - 1)], b = r.rope[Math.min(RN - 1, n + 1)];
      const tx = b.x - a.x, ty = b.y - a.y;
      const tl = Math.hypot(tx, ty) || 1;
      const freedom = clamp(n / 3, 0, 1);
      const nx = 1 + (ty / tl - 1) * freedom, ny = -tx / tl * freedom;
      // 비틀리면 화면에서 납작해진다 → 띠가 뒤집히는 느낌
      const twist = TAIL_TWIST + (1 - TAIL_TWIST)
                  * Math.abs(Math.cos(r.ph * .42 - n * 0.52 + i * 1.3 + k * 2.1));
      const p = r.rope[n], d = p.x + offset - ax, h = Math.max(p.y, 0);
      const o = node[n];
      o.x = ax + d * cs - h * sn;
      o.y = d * sn + h * cs + (p.y - h);
      o.nx = nx * cs - ny * sn;
      o.ny = nx * sn + ny * cs;
      o.w = 1 + (twist - 1) * freedom;
    }
    /* 마디 사이는 Catmull-Rom 으로 이어 매끈하게 휜다. s 는 마디 번호 (소수) */
    let qx = 0, qy = 0, qnx = 0, qny = 0, qw = 0;
    const along = s => {
      const n = Math.min(RN - 2, Math.floor(s)), t = s - n, t2 = t * t, t3 = t2 * t;
      const p0 = node[Math.max(0, n - 1)], p1 = node[n], p2 = node[n + 1],
            p3 = node[Math.min(RN - 1, n + 2)];
      const cr = (a, b, c, d) =>
        .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      qx = cr(p0.x, p1.x, p2.x, p3.x);
      qy = cr(p0.y, p1.y, p2.y, p3.y);
      qnx = p1.nx + (p2.nx - p1.nx) * t;
      qny = p1.ny + (p2.ny - p1.ny) * t;
      qw = p1.w + (p2.w - p1.w) * t;
    };
    /* 조각 하나 = 그림의 가로 한 칸 [top, top + len] 을 줄의 두 점 사이에 붙인다.
       그림 좌표 (gx, gy) → 화면 :  시작점 + (gy - top) × 진행 방향 + (gx - cx) × 가로축 */
    const fx = v => v.toFixed(4), fp = v => v.toFixed(2);
    const put = (part, a, b, c, d, e, f) =>
      part.g.setAttribute('transform', `matrix(${fx(a)} ${fx(b)} ${fx(c)} ${fx(d)} ${fp(e)} ${fp(f)})`);
    along(0);
    // 0번 조각 : 맨 윗줄을 천 속으로 곧게 늘여 물린다 (연이 휘고 기울어도 틈이 안 뜬다)
    {
      const a = qnx * qw, b = qny * qw, dy = TUCK / .6;
      put(r.parts[0], a, b, 0, dy, qx - r.cx * a, qy - r.cx * b - TUCK);
    }
    const len = RSEG / RSUB;
    for (let m = 1; m < r.parts.length; m++) {
      const sx = qx, sy = qy, snx = qnx, sny = qny, sw = qw;
      along(m / RSUB);
      const a = (snx + qnx) / 2 * (sw + qw) / 2, b = (sny + qny) / 2 * (sw + qw) / 2;
      const c = (qx - sx) / len, d = (qy - sy) / len, top = (m - 1) * len;
      put(r.parts[m], a, b, c, d, sx - r.cx * a - top * c, sy - r.cx * b - top * d);
    }
  };

  /* 다 펼쳤을 때 줄 전체가 화면 한가운데 오게 맞춘다.

     칸마다 깊이가 달라 원근으로 크기가 다르고, 저마다 기울어 있기까지 해서
     어디까지가 '전체' 인지는 계산으로 딱 떨어지지 않는다. 그래서 실제로
     그려진 범위를 이따금 재서 어긋난 만큼 되민다.
     연이 흘러다니는 몫(roam)은 빼고 재므로, 한가운데에 묶여 버리지 않고
     여전히 제 궤적대로 떠다닌다. */
  /* 보정은 목표(midTX·midTY)로 두고, 그림에는 매 프레임 조금씩 흘려
     넣는다. 예전처럼 잰 자리에서 바로 더해 버리면 0.45 초 간격으로 한
     걸음씩 '툭, 툭' 들어가는 게 그대로 보인다. */
  /* 표지가 지금 어떻게 휘어 있는지. 띠(연꼬리)가 그 결을 타고 같이
     움직이려면 알아야 한다 (접혀 있을 때는 띠가 표지에 매달려 있다). */
  let coverWave = null;

  let midX = 0, midY = 0, midTX = 0, midTY = 0, midAt = 0, steadyAt = 0;

  const recenter = now => {
    if (vw <= 760 || zoom !== 1) return;
    /* 아직 펼쳐지는 중에 재면 안 된다. 재는 사이에도 줄이 자라고 있어서
       가운데가 계속 옮겨 가는데, 그 움직이는 과녁을 쫓아가며 되밀면
       그림 전체가 좌우로 출렁인다 — 재 보니 맨 뒤 칸이 1162 → 929 →
       1053 px 로 오갔다. ('훅 나갔다가 제자리를 찾아가는' 게 이것이다)
       그래서 다 펴지고 줄이 멎은 뒤에야 잰다. 그때 필요한 보정은 20px
       안팎이라 눈에 띄지 않고, 한 번 구한 값은 그대로 남으므로 다음에
       펼칠 때는 처음부터 맞은 자리로 날아간다. */
    if (S.sp < 1) { steadyAt = 0; return; }
    /* 뒤 연을 손으로 끌어내 있거나 만지는 중이면 재지 않는다. 그 연이
       나가 있는 만큼을 '줄이 치우쳤다' 로 읽고 줄 전체를 되밀어 버린다. */
    if (carGrab || S.pick >= 0 || S.hover || Math.abs(S.offX) + Math.abs(S.offY) > 0.5 ||
        cars.some(c => Math.abs(c.dx) + Math.abs(c.dy) + Math.abs(c.gx) + Math.abs(c.gy) > 0.5
                       || Math.abs(c.towX - S.offX) + Math.abs(c.towY - S.offY) > 0.5
                       || c.spin)) return;
    if (!steadyAt) { steadyAt = now; return; }
    if (now - steadyAt < 500 || now - midAt < 450) return;
    midAt = now;

    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    const add = el => {
      const q = el.getBoundingClientRect();
      if (!q.width) return;
      if (q.left   < l) l = q.left;
      if (q.right  > r) r = q.right;
      if (q.top    < t) t = q.top;
      if (q.bottom > b) b = q.bottom;
    };
    add(kite);                                      // 맨 앞 연
    for (const c of cars) add(c.el);                // 포스터와 뒤표지
    if (!isFinite(l)) return;                       // 아직 아무것도 안 그려졌다

    // 띠(꼬리 리본)는 넣지 않는다 — 넣으면 그림이 화면 위로 밀려 올라간다
    /* ↓ 여기 숫자가 '자리를 찾아가며 앞뒤로 오가는 정도' 다.
         0.8  처음에 넣었던 값 — 눈에 띄게 왔다갔다 한다
         0.6  그 다음 값 — 한두 번 가볍게 오간다
         0.3  지금 값 — 거의 안 오가고 한 번에 다가간다
         0.15 아예 안 오가는 대신 느릿느릿 기어간다 */
    /* 상한을 둔다. 줄을 좁히면(squeeze) 그림이 움직이고, 그러면 이 보정이
       또 커지고, 그래서 더 좁혀지는 되먹임이 생긴다. 그냥 두면 보정값이
       한없이 커지면서(재 보니 -202 → -418) 결국 표지가 화면 밖으로 나간다. */
    const cap = vw * 0.25;
    midTX = clamp(midTX - 0.8 * ((l + r) / 2 - vw / 2 - (S.x + S.jx)), -cap, cap);
    midTY = clamp(midTY - 0.8 * ((t + b) / 2 - vh / 2 - (S.y + S.jy)), -vh * 0.25, vh * 0.25);
  };

  /* 줄 전체를 화면에 맞춰 좁히는 계산 (아래 프레임 쪽과 aimCenter 가 같이 쓴다).
     맨 앞 연이 화면 밖으로 나가지 않게 한계선을 두되, 한계에 '턱' 부딪히지
     않도록 65% 부터는 완만히 다가가게 한다. 넘친 비율만큼 칸 간격도 같이
     줄여 줄 전체를 좁게 편다 (앞만 당기면 간격이 벌어져 어색하다). */
  const fitLine = mid => {
    const edgeX = Math.max(60, vw / 2 - kwPx * 0.62 - vw * CFG.roamX);
    const wantX = -stepX * cars.length * 0.5 + mid;
    const KNEE = 0.65;
    const ratio = Math.abs(wantX) / edgeX;
    let holdX = wantX;
    if (ratio > KNEE) {
      const t = (ratio - KNEE) / (1 - KNEE);
      holdX = Math.sign(wantX) * edgeX * (KNEE + (1 - KNEE) * t / (1 + t));
    }
    return { wantX, squeeze: wantX ? holdX / wantX : 1 };
  };

  /* 펼치기 전에 '다 펼친 자리' 를 미리 셈해 가운데 보정을 잡아 둔다.
     다 편 뒤에 재서 되미는 방식은, 그 보정이 들어오는 동안 그림이 옆으로
     미끄러진다 (재 보니 85px). 미리 잡아 두면 줄이 처음부터 제 가운데를
     향해 펴지므로, 다 펴진 뒤에 자리를 찾아갈 일이 없다.
     칸이 기운 각도는 넣지 않은 어림이라 20px 안쪽이 남는데, 그건 멎은 뒤
     recenter 가 소리 없이 다듬는다. */
  const aimCenter = () => {
    if (vw <= 760 || zoom !== 1 || !cars.length) return;
    const n = cars.length, coverH = kwPx * 1.4170, sheetH = kwPx * 1.41033;
    for (let pass = 0; pass < 3; pass++) {       // 보정 → 좁힘 → 보정
      const fit = fitLine(midTX);
      const sx = stepX * fit.squeeze, sy = stepY * fit.squeeze;
      let px = fit.wantX * fit.squeeze;          // 다 펼쳤을 때 표지가 설 자리
      let py = -stepY * n * 0.5 * fit.squeeze + lift + midTY * fit.squeeze;
      let pw = 1;
      let l = px - kwPx / 2, r = px + kwPx / 2, t = py - coverH / 2, b = py + coverH / 2;
      for (let i = 0; i < n; i++) {
        const wide = 1 + (zHead + zStep * i) / PERSP;
        px = (px / pw + sx) * wide;
        py = (py / pw + sy) * wide;
        pw = wide;
        const mag = 1 / wide;                    // 뒤로 물러난 만큼 작아 보인다
        l = Math.min(l, px - kwPx * mag / 2);  r = Math.max(r, px + kwPx * mag / 2);
        t = Math.min(t, py - sheetH * mag / 2); b = Math.max(b, py + sheetH * mag / 2);
      }
      midTX = clamp(midTX - (l + r) / 2, -vw * 0.25, vw * 0.25);   // 화면 한가운데가 0
      midTY = clamp(midTY - (t + b) / 2, -vh * 0.25, vh * 0.25);
    }
    midX = midTX;  midY = midTY;        // 아직 접혀 있어 보이지 않으니 바로 반영
  };

  /* 줄연 한 프레임 : 맨 앞 연 뒤로 한 칸씩, 앞을 따라가며 */
  let shutT = 0;                                    // 다 접힌 뒤 기다린 시간
  const stepTrain = (now, T, dt, wind, hx, hy, rx, ry, rz, run) => {
    const line = lineMode();
    if (S.sp <= 0 && !S.open) {
      /* 접는 동작은 끝났어도 뒤쪽 칸들은 아직 날아 들어오는 중이다.
         (연이 늘 흔들리므로 '다 닿았다' 는 순간은 오지 않는다 —
          가장 늦은 칸이 따라올 만큼만 더 그려 주고 끈다.)
         바로 꺼 버리면 날아 들어오던 포스터가 공중에서 뚝 사라진다. */
      shutT += dt;
      if (!PEEK && shutT > CAR.settle && train.classList.contains('live')) {
        train.classList.remove('live');             // 접혀 있으면 레이어도 놓아준다
      }
    } else {
      shutT = 0;
    }

    /* 줄에 꿰인 연들은 같은 바람을 맞는다. 다만 그 바람이 줄을 타고
       한 칸씩 늦게 뒤로 전해진다 — 맨 앞 연이 먼저 기울고 그 다음 칸이,
       또 그 다음 칸이 차례로 따라 기운다. 칸마다 제 잡음만 쓰면 서로
       아무 상관 없이 떨어서 '한 줄에 꿰여 있다' 는 느낌이 사라진다. */
    const gustLevel = clamp((windGain - .45) / 2.15, 0, 1);   // 0 잔잔 ~ 1 거셈
    const swayGain = .55 + 2.7 * gustLevel;   // 바람이 셀수록 크게 흔들린다
    const flutGain = .45 + .55 * gustLevel;   // 포스터가 팔랑이는 폭도 같이
    /* 한 칸 뒤로 전해지는 데 걸리는 시간(초).
       이 값만 키워서는 소용이 없다 — 흔들림이 느릿한 물결이면 0.1초쯤
       늦어 봐야 눈에 안 띈다. 그래서 '천천히 오가는 흐름' 위에 '빠르게
       훑고 가는 돌풍' 을 따로 얹고, 늦는 건 둘 다에 걸어 둔다. */
    const RELAY = .16;

    /* 포스터를 그리는 메시가 쓰는 것과 똑같은 결의 세기. 같은 프레임의
       같은 T·wind 로 다시 구하므로 값이 어긋날 일이 없다. */
    const meshOn = train.classList.contains('has-mesh');
    const wavePower = clothPower(wind, gustLevel), waveGust = clothGust(wind);

    /* 맨 앞 연을 손으로 끌어낸 몫(S.offX·offY)은 빼 두고 줄을 세운 뒤,
       칸마다 줄을 타고 늦게 전해진 몫(towX·towY)을 따로 더한다 (CAR.tow) */
    let px = hx - S.offX, py = hy - S.offY, psx = 0, psy = 0, pw = 1;   // pw : 앞 칸의 원근 배율
    let towX = S.offX, towY = S.offY;                  // 바로 앞 칸까지 전해진 몫

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      // 차례는 펼칠 때와 접을 때가 같다. 그래야 접히는 게 펼쳐지는 것을
      // 그대로 되감은 것처럼 보이고, 둘이 따로 노는 느낌이 없다.
      const t0 = CAR.stagger * i / SPAN;
      const phase = clamp((S.sp - t0) / (CAR.open / SPAN), 0, 1);

      /* 가속 곡선도 펼칠 때와 접을 때가 같다.
         예전에는 펼칠 때만 easeOut 에 smoothstep 을 섞고 접을 때는
         easeOut 만 썼는데, phase 가 거꾸로 흐르다 보니 접히는 쪽은
         '처음엔 굼뜨다가 끝에 훅 빨려 들어가는' 전혀 다른 움직임이 됐다.
         같은 식을 쓰면 접히는 게 펼쳐지는 것을 그대로 되감은 모양이 된다. */
      /* 두 곡선의 비율이 '처음 튀어 나가는 기세' 를 정한다.
         easeOut 은 0 에서 기울기가 3 이라 시작하자마자 최고 속도로 튀고,
         smoothstep 은 0 에서 기울기가 0 이라 스르르 떠난다.
           .7 / .3  → 시작 기울기 2.1. 눌리자마자 훅 튀어 나왔다
           .35/ .65 → 시작 기울기 1.05. 지금 값. 가만히 있다가 미끄러지듯
                      나가고, 끝에서 멎는 느낌은 그대로다 */
      /* 다 펴지는 끝에서 한 칸 간격의 3% 만큼 지나쳤다 돌아온다 — 줄이
         팽팽해지며 멎는 몫. 칸마다 제 차례에 겪으므로 앞에서 뒤로 훑고
         지나가고, phase 가 1 이면 0 이라 멈추는 자리는 그대로다. */
      const snap = .03 * Math.sin(Math.PI * clamp((phase - .6) / .4, 0, 1));
      const g = .35 * easeOut(phase) + .65 * phase * phase * (3 - 2 * phase) + snap;

      // 제자리에서만 조금씩 흔들린다. 앞 연의 흔들림은 빼고 더해야
      // 뒤로 갈수록 쌓여서 줄 전체가 밀려 나가지 않는다.
      /* 흔들림의 8할은 '줄 전체가 함께 타는 물결' 이고 나머지가 칸마다
         제멋대로 떠는 몫이다. 함께 타는 쪽은 앞 칸보다 RELAY 만큼 늦은
         바람을 읽는다 — 같은 물결이 앞에서 뒤로 흘러가는 것처럼 보인다.
         뒤로 갈수록 폭이 조금 커진다 (줄 끝이 더 크게 휘둘린다). */
      const relay = T - RELAY * i;
      /* 맨 앞 연을 민 '바로 그 돌풍' 이 i 칸만큼 늦게 이 칸에 닿는다.
         섞는 비율은 맨 앞 연과 같게 둔다 (CFG.jitterX·gustYaw·gustRoll 쪽
         식과 짝이 맞아야 같은 바람을 맞은 것처럼 보인다). */
      const [cg1, cg2] = gustAt(relay);
      const shove  = cg1 * .62 + cg2 * .38;    // 옆으로 미는 힘
      const heave  = cg2 * .58 + cg1 * .24;    // 위아래로 띄우는 힘
      const gYaw   = cg1 * .68 + cg2 * .32;    // 좌우로 돌리는 힘
      const gRoll  = cg2 * .66 + cg1 * .34;    // 비스듬히 기울이는 힘
      const gPitch = cg1 * .58 + cg2 * .42;    // 앞뒤로 눕히는 힘
      const sw = CAR.sway * stepXe * .15 * swayGain * (1 + .14 * i);
      // 돌풍이 본체, 느린 흐름과 제 잡음은 거들기만 한다
      const sx = (shove * .95 + fbm(relay * .31, 30) * .5
                  + fbm(T * .46 + c.seed, 30 + i) * .2) * sw * g;
      const sy = (heave * .8 + fbm(relay * .27, 40) * .5
                  + fbm(T * .39 + c.seed, 40 + i) * .2) * sw * .8 * g;
      // 뒤로 갈수록 원근 때문에 화면에서 좁아 보인다.
      // 앞 칸이 '화면에서' 서 있는 자리(px/pw)를 기준으로 한 칸 띄운 뒤,
      // 제 깊이의 좌표로 되돌린다(× wide). 이렇게 해야 맨 앞 연과 1번
      // 사이도 포스터끼리의 간격과 똑같이 보인다.
      const wide = 1 + (zHead + zStep * i) / PERSP;
      /* 앞 칸이 흔들린 몫을 전부 빼면 칸들이 서로에 대해 꼼짝하지 않는다
         (재 보니 바로 앞 칸 대비 0.7~2px 뿐이었다 — 줄이 빗처럼 통째로
         미끄러질 뿐이라 '각자 흔들린다' 로 안 보였다). 그래서 일부는
         줄을 타고 그대로 전한다. 전부 넘기면 뒤로 갈수록 쌓여서 줄이
         통째로 밀려 나가므로, 넘기는 몫은 3 할 남짓으로 묶는다. */
      const PASS = .40;
      let tx, ty;
      if (line) {
        /* 사선 줄 : 표지(hx·hy, 이미 줄을 따라 옮겨진 자리)에서 i + 1 칸.
           원근을 되돌리지 않고 3D 좌표 그대로 놓는다 — 뒤로 갈수록 간격이
           좁아지며 한 점으로 모이는 진짜 줄이 된다. */
        tx = hx - S.offX + stepX * (i + 1) * g + sx;
        ty = hy - S.offY + stepY * (i + 1) * g + sy;
        c.z = -zStep * (i + 1) + run * zStep;
      } else {
        tx = ((px - psx * (1 - PASS)) / pw + stepXe * g) * wide + sx;
        ty = ((py - psy * (1 - PASS)) / pw + stepYe * g) * wide + sy;
        // 깊이는 아예 움직이지 않는다. 접혀 있을 때도 제 깊이에 가 있고
        // (안 보일 뿐) 펼쳐질 때 앞뒤로 오갈 일이 없으니 스칠 수가 없다.
        c.z = -(zHead + zStep * i);
      }

      /* 따라오는 더딤은 펼칠 때와 접을 때가 같다 (한쪽만 느슨하면 이질감이 든다).

         다만 다 접힌 뒤(sp 가 0 에 닿은 뒤)에는 줄을 바투 당겨 품 안에
         거둔다. 그러지 않으면 연은 바람에 계속 흘러다니는데 칸들은
         더딤 때문에 뒤처져서, 한 번 모였다가 도로 멀어진다
         (재 보니 39px 까지 모였다가 73px 로 다시 벌어졌다).
         그 1초 동안 포스터가 책 뒤에서 어른거리는 게 '닫히는 게 열리는
         것과 다르다' 고 느껴지던 꼬리였다.
         이 구간은 이미 보이는 움직임이 끝난 뒤라 대칭을 해치지 않는다. */
      const reel = (!S.open && S.sp <= 0)
                 ? Math.max(CAR.reel, 1 - shutT / CAR.settle) : 1;
      const lag = (CAR.lag + CAR.lagAdd * i) * (0.35 + 0.65 * S.sp) * reel;
      const x0 = c.x;
      c.x = smooth(c.x, tx, lag, dt, 'cx' + i);
      c.y = smooth(c.y, ty, lag, dt, 'cy' + i);
      // 끌어낸 몫은 바로 앞 칸을 늦게 쫓는다. 원근 칸에선 제 깊이의 좌표로 (× wide)
      const towLag = CAR.tow + CAR.towAdd * i, towK = line ? 1 : wide, tow0 = c.towX;
      c.towX = smooth(c.towX, towX, towLag, dt, 'ctx' + i);
      c.towY = smooth(c.towY, towY, towLag, dt, 'cty' + i);
      towX = c.towX;  towY = c.towY;

      const vx = (c.x - x0 + (c.towX - tow0) * towK) / dt;
      /* 기우는 것도 같은 물결을 탄다. 앞 칸이 기울고 나서 이 칸이 기운다.
         맨 앞 연이 3~4도씩 구르니 뒤 칸도 그만큼은 흔들려야 한 줄로 보인다.
         구르는 건 제 평면 안에서 도는 거라 앞뒤 칸을 뚫을 일이 없어서
         각도를 넉넉히 줘도 된다 (앞뒤로 눕는 fx·fy 는 tiltCap 에 묶인다).
         따라가는 더딤도 0.6 → 0.22 초로 줄였다. 늦게 따라가면 물결이
         뭉개져서 아무리 키워도 제자리에 서 있는 것처럼 보인다. */
      const tiltWave = (gRoll * .95 + fbm(relay * .22, 50) * .45
                        + fbm(T * .2 + c.seed, 50 + i) * .25)
                     * 2.0 * (.55 + .85 * gustLevel);
      c.rotZ = smooth(c.rotZ, clamp(-vx * 0.012, -3, 3) + tiltWave, 0.22, dt, 'cb' + i);

      // 커서가 올라간 연만 살짝 커지고, 줄에서 옆으로 빠져나온다
      c.hov = smooth(c.hov, S.pick === i ? CAR.pickScale : 1, 0.17, dt, 'ch' + i);
      c.out = smooth(c.out, S.pick === i ? 1 : 0, 0.2, dt, 'cout' + i);

      /* 손으로 만지기 — 맨 앞 연과 같은 손맛이다.
         커서(손가락)가 닿으면 그 자리가 눌리듯 기울고, 잡고 끌면 손을 따라오고,
         옆으로 끌면 돈다. 놓으면 줄의 제 자리로 돌아가고, 바람이 정면으로
         천천히 돌려놓는다 (과감쇠라 왕복하지 않는다). */
      const held = carGrab !== null && carGrab.i === i;
      if (held) {
        c.dx = smooth(c.dx, carGrab.tx, CFG.holdTime, dt, 'cdx' + i);
        c.dy = smooth(c.dy, carGrab.ty, CFG.holdTime, dt, 'cdy' + i);
      } else {
        c.dx = smooth(c.dx, 0, CAR.letGo, dt, 'cdx' + i);
        c.dy = smooth(c.dy, 0, CAR.letGo, dt, 'cdy' + i);
        const front = Math.round(c.spin / 360) * 360;
        [c.spin, c.vSpin] = spinFree(c.spin, c.vSpin, dt);
        // 다 돌아왔으면 한 바퀴 돈 몫은 버린다 (접을 때 그만큼 되감기지 않게)
        if (Math.abs(c.vSpin) < 0.05 && Math.abs(front - c.spin) < 0.05) {
          c.spin = 0;  c.vSpin = 0;
        }
      }
      /* 줄을 타고 건너온 비틀림 — 이웃 연(맨 앞 연 포함)을 돌리면 같이 돈다 */
      const [spinGot, vGot] = absorbSpin(c, i, dt);
      c.spin = tetherTurn(c.spin, spinGot);  c.vSpin += vGot;

      /* 줄에 끌려 딸려 오기 — 다른 뒤 연을 끌어낸 만큼, 떨어진 칸 수에 따라
         덜 따라온다. 끌어낸 양은 화면 px 로 모아서 제 깊이의 좌표로 되돌린다 */
      let tugX = 0, tugY = 0;
      for (let k = 0; k < cars.length; k++) {
        if (k === i) continue;
        const w = linkPos(i, k);
        tugX += w * cars[k].dx * cars[k].mag;
        tugY += w * cars[k].dy * cars[k].mag;
      }
      const tugLag = linkLag(i, linkSrc);
      c.gx = smooth(c.gx, tugX / (c.mag || 1), tugLag, dt, 'cgx' + i);
      c.gy = smooth(c.gy, tugY / (c.mag || 1), tugLag, dt, 'cgy' + i);

      /* 누르면 기운다. 손이 닿은 연이 다 기울고, 이웃은 칸 수만큼 덜 기운다 */
      let tlx = 0, tly = 0, ttx = 0, tty = 0, leanLag = CFG.touchEase;
      if (lean.src !== null) {
        const far = Math.abs(i - lean.src);
        const w = Math.pow(LINK.lean, far);
        tlx = lean.x * w;  tly = lean.y * w;  ttx = lean.rx * w;  tty = lean.ry * w;
        leanLag += LINK.delay * far;
      }
      c.lx  = smooth(c.lx,  tlx, leanLag, dt, 'clx'  + i);
      c.ly  = smooth(c.ly,  tly, leanLag, dt, 'cly'  + i);
      c.lrx = smooth(c.lrx, ttx, leanLag, dt, 'clrx' + i);
      c.lry = smooth(c.lry, tty, leanLag, dt, 'clry' + i);

      // 포스터도 얕게 팔랑인다. 각도는 tiltCap 으로 묶여 있어
      // 아무리 떨어도 앞뒤 연을 뚫고 들어가지 않는다.
      /* 돌리는 각도도 같은 돌풍이 민다. 합친 값을 ±1 로 묶어 두므로
         어떤 경우에도 축마다의 상한(yawCap·pitchCap)을 넘지 않는다 —
         상한은 옆 칸을 뚫지 않기 위한 선이라 반드시 지켜야 한다. */
      const yawMix = clamp(gYaw * .72 + fbm(relay * CAR.flutRate, 70) * .3
                           + fbm(T * CAR.flutRate + c.seed, 70 + i) * .2, -1, 1);
      const pitchMix = clamp(gPitch * .62 + fbm(relay * CAR.flutRate * 1.63, 80) * .3
                             + fbm(T * CAR.flutRate * 1.63 + c.seed * 1.7, 80 + i) * .2, -1, 1);
      const fy = yawMix * yawCap * flutGain;
      const fx = pitchMix * pitchCap * flutGain;
      c.fy = smooth(c.fy, fy, 0.12, dt, 'cfy' + i);
      c.fx = smooth(c.fx, fx, 0.12, dt, 'cfx' + i);

      // Near the cover, match its full pose, including hover, depth and scale.
      /* 이 구간 동안 칸이 '표지와 똑같은 자세' 에서 '제 자리·제 깊이' 로
         건너간다. 표지 깊이에서 출발하니 처음 한순간은 표지만큼 크게
         보이다가 뒤로 물러나며 작아지는데, 이 구간이 짧으면 그 크기 변화가
         한꺼번에 일어나 눈앞으로 훅 다가왔다 빠지는 것처럼 보인다.
         0.5 → 0.62 로 넓혀 그 변화를 길게 눕혔다. */
      const progress = clamp(S.sp / .62, 0, 1);
      const spread = progress * progress * (3 - 2 * progress);
      const blend = (closed, open) => closed + (open - closed) * spread;
      const foldedYaw = Math.round(ry / 360) * 360;
      /* 접혀 있을 때 뒤 칸들은 책 안의 종이다. 표지와 같은 깊이·같은 크기로
         표지에 딱 붙어 있고(아래 translateZ 는 표지 면 기준으로 종이 한
         장씩 뒤), 표지가 돌면 책째로 같이 돈다.
         예전에는 표지에서 한참 뒤(연 폭의 0.9 배 남짓)의 화면 깊이에 서
         있었다. 앞에서 볼 땐 표지 뒤에 숨어 몰랐지만, 책을 옆으로 돌리면
         종이들이 제자리에서 따로 돌아 옆으로 줄줄이 늘어서 보이고 띠도
         떨어져 나와 보였다.
         펼치는 동안에는 이 자리에서 제 자리·제 깊이로 건너가며 작아진다.
         자리를 잡는 순간에만 아주 살짝 앞으로 나왔다 들어가게 둔다 —
         그게 없으면 툭 멈추는 것처럼 보인다. */
      const coverRun = line ? run * zStep : 0;          // 표지가 줄을 따라 나와 있는 깊이
      const rebound = Math.sin(Math.PI * clamp((phase - .55) / .45, 0, 1)) * kwPx * .10;
      const scale = blend(S.scale, c.hov);
      const depth = blend(S.z + coverRun + flyZ, c.z) + rebound + cameraDepth;
      c.mag = PERSP / (PERSP - depth);

      /* 접혀 있을 때 : 뒤 연들이 표지 뒤에서 살짝씩 비어져 나와 바람에 흔들린다.
         밑동(아래 가운데)을 축으로 부채처럼 기울어서 위쪽 모서리만 표지 옆으로
         드러나고, 띠가 매달린 밑동은 표지 뒤에 그대로 숨어 있다.
         오른쪽·왼쪽에 번갈아 서고, 뒤 칸일수록 조금 더 벌어진다.
         같은 돌풍이 한 칸씩 늦게 닿으므로 바람이 불면 한쪽 부채는 펴지고
         다른 쪽은 접히며 차례로 일렁인다. 펼칠수록 사라진다 (1 - spread). */
      let fan = 0;
      if (peekIn > 0 && !c.bare && spread < 1) {
        const side = i % 2 ? -1 : 1;
        const open = CAR.fanBase + CAR.fanStep * (i >> 1);
        const breathe = gRoll * .75 + fbm(T * .3 + c.seed, 90 + i) * .45;
        fan = (side * open + breathe * CAR.fanSway * (.7 + .6 * gustLevel))
            * (1 - spread) * peekIn;
      }
      const scaleY = scale * blend(1.417 / 1.41033, 1);
      const pivot = kwPx * 1.41033 * .5 * scaleY;       // 가운데에서 밑동까지

      // 손으로 끌고 돌리고 기울인 몫은 펼쳐져 있을 때만 쓴다 (blend 의 열린 쪽)
      const lineYaw = line ? LINE.yaw : 0;
      const outX = c.out * SLIDE.x * kwPx * spread, outY = -c.out * SLIDE.y * kwPx * spread;
      const carX = blend(hx + S.hx + S.gx, c.x + c.towX * towK + c.dx + c.gx + c.lx);
      const carY = blend(hy + S.hy + S.gy, c.y + c.towY * towK + c.dy + c.gy + c.ly);
      const carRot = blend(rz, c.rotZ);
      // 이 연이 얼마나 빨리 움직였는지 — 끌면 천이 끌리며 펄럭인다 (trackMotion)
      trackMotion(c.mot || (c.mot = motionNew()), carX, carY, carRot, kwPx * scale, now, dt);
      c.el.style.transform =
        `translate3d(${carX}px, ` +
        `${carY}px, ${depth}px) ` +
        `rotateX(${blend(rx, c.fx + c.lrx + c.mot.pitch)}deg) ` +
        `rotateY(${blend(ry, foldedYaw + lineYaw + c.fy + c.spin + c.lry + c.mot.yaw)}deg) ` +
        `rotateZ(${carRot}deg) translateZ(${-(1 - spread) * (i + 1) * .15}px) ` +
        (outX || outY ? `translate(${outX}px, ${outY}px) ` : '') +
        (fan ? `translateY(${pivot}px) rotate(${fan}deg) translateY(${-pivot}px) ` : '') +
        `scale(${scale}, ${scaleY})`;
      // 투명도는 쓰지 않는다. 포스터는 맨 앞 연 뒤에 포개져 있다가
      // 그대로 날아 나오고, 접으면 그대로 뒤로 빨려 들어간다.
      // 아래 가장자리(v=1)가 결 때문에 어디로 밀려났는지 — 메시의 식 그대로
      const amp = meshOn && c.sheet
        ? c.sheet.w * .061 * (wavePower + MOTION.boost * c.mot.s) * Math.min(1, S.sp * 2) : 0;
      const carGust = Math.min(1, waveGust + MOTION.fret * c.mot.s);
      const sheetW = c.sheet ? c.sheet.w : 1;
      /* 띠는 '펄럭이는 천에 붙어 있는 것' 처럼 움직여야 한다. 매달린 자리가
         어디로 밀렸는지(rise·depth)만 따라가면 띠는 뻣뻣한 막대처럼 제자리에
         매달려 있을 뿐이다. 그 자리에서 천이 얼마나 기울었는지(slope)까지
         받아, 매달린 그 점을 축으로 띠도 같이 기운다.
         접혀 있을 땐 표지의 결을, 펼친 뒤엔 제 포스터의 결을 탄다. */
      const warp = (amp || coverWave) ? u => {
        let rise = 0, depth = 0, slope = 0;
        if (coverWave && spread < 1) {
          // 표지 메시와 같은 식 (펼치며 표지에 연살이 붙는 몫까지)
          const k = 1 - spread, e = .01;
          const here = coverSurface(u, 1, coverWave);
          rise  += k * here.rise;
          depth += k * here.depth;
          slope += k * (coverSurface(u + e, 1, coverWave).rise
                      - coverSurface(u - e, 1, coverWave).rise) / (2 * e * coverWave.w);
        }
        if (amp) {
          // 띠는 아래 모서리, 곧 아래 반달살 끝에 매달려 있어 거의 붙들려 있다
          const ph = clothClock * 3 + c.seed + c.mot.ph, aspect = c.sheet.h / sheetW, e = .01;
          const here = pageWave(u, 1, ph, amp, carGust, aspect, c.mot);
          const riseL = pageWave(u - e, 1, ph, amp, carGust, aspect, c.mot).rise;
          const riseR = pageWave(u + e, 1, ph, amp, carGust, aspect, c.mot).rise;
          rise  += spread * here.rise;
          depth += spread * here.depth;
          slope += spread * (riseR - riseL) / (2 * e * sheetW);
        }
        // 기우는 각도는 절반만 받고 묶어 둔다 (띠가 통째로 누우면 과하다)
        return { rise, depth, tilt: clamp(Math.atan(slope) * 180 / Math.PI * .55, -10, 10) };
      } : null;
      /* 접혀 있는 동안 이 칸이 표지보다 얼마나 작게 찍히는지 (화면 배율의 비).
         매단 자리를 그만큼 바깥으로 밀어야 띠가 표지의 양 끝에 가 붙는다.
         shift 는 원근의 중심이 화면 복판이라 생기는 몫이다 — 연이 복판에서
         벗어나 있으면 배율 차가 가장자리뿐 아니라 자리까지 밀어낸다. */
      const mCar = scale * PERSP / (PERSP - depth);
      const fitK = mCar > 0 ? (S.scale * PERSP / (PERSP - (S.z + cameraDepth + flyZ))) / mCar : 1;
      const fitShift = (hx + S.hx) * (fitK - 1) * RIB.w / kwPx;
      for (let k = 0; k < c.ribs.length; k++) {
        stepRib(c.ribs[k], now, wind, i, k, wavePower, waveGust, c.mot);
        drawRib(c.ribs[k], now, i, k, spread, warp, fitK, fitShift, fan);
      }

      px = c.x;  py = c.y;  psx = sx;  psy = sy;  pw = wide;
    }
  };

  /* ------------------------------------------------------------------ */
  /* 작품 설명창 : 뒤 연을 누르면 그 포스터가 커지면서 열린다              */
  /* ------------------------------------------------------------------ */

  const WORKS = Array.isArray(window.WORKS) ? window.WORKS : [];
  const work      = document.getElementById('work');
  const workSheet = document.getElementById('workSheet');
  const workNo    = document.getElementById('workNo');
  const workTitle = document.getElementById('workTitle');
  const workInstagram = document.getElementById('workInstagram');
  const workLead  = document.getElementById('workLead');
  const workX     = document.getElementById('workX');
  const workPrev  = document.getElementById('workPrev');
  const workNext  = document.getElementById('workNext');
  const workMode = document.getElementById('workMode');
  const workModeStatus = document.getElementById('workModeStatus');
  const workRow   = work && work.querySelector('.work-row');

  let openIdx = -1;
  let openedAt = 0, navAnim = null, navBusy = false;
  let workSession = 0, workTrigger = null;
  let workTextMode = false, workModeRequest = 0;

  const resetWorkMode = () => {
    ++workModeRequest;
    workMode.setAttribute('aria-checked', String(workTextMode));
    workMode.removeAttribute('aria-busy');
    workModeStatus.textContent = '';
  };

  workMode.addEventListener('click', async () => {
    if (!work.open || openIdx < 0 || navBusy) return;
    const next = workMode.getAttribute('aria-checked') !== 'true';
    const request = ++workModeRequest;
    const index = openIdx;
    workMode.setAttribute('aria-checked', String(next));
    workModeStatus.textContent = '';
    if (next === workTextMode) {
      workMode.removeAttribute('aria-busy');
      return;
    }

    workMode.setAttribute('aria-busy', 'true');
    try {
      await loadPageImage(index, next);
      if (request !== workModeRequest) return;
      workSheet.src = pageImageSrc(index, next);
      workSheet.alt = '';
      workTextMode = next;
    } catch {
      if (request !== workModeRequest) return;
      workMode.setAttribute('aria-checked', String(workTextMode));
      workModeStatus.textContent = imageLoadError;
    } finally {
      if (request === workModeRequest) workMode.removeAttribute('aria-busy');
    }
  });

  /* 연의 화면 모양 ----------------------------------------------
     연은 비스듬히 돌려 세워져 있어서 화면에는 사다리꼴로 찍힌다.
     getBoundingClientRect 는 그 사다리꼴을 감싸는 네모를 돌려주는데,
     줄연은 서로 겹쳐 서 있어서 앞 연 네모의 빈 모서리가 뒤 연의 보이는
     자리를 가로챈다 (뒤 연에 커서를 올려도 앞 연이 반응한다).
     그래서 네 모서리를 부모의 원근(perspective)으로 직접 투영해 짚는다.
     부모(box)는 2D 로만 옮겨져 있어야 한다 (.stage 는 translateY 뿐이다). */
  const viewOf = box => {
    const cs = getComputedStyle(box), at = box.getBoundingClientRect();
    const [ox, oy] = cs.perspectiveOrigin.split(' ').map(parseFloat);
    return { d: parseFloat(cs.perspective) || 0, ox, oy, left: at.left, top: at.top };
  };
  // 판(el) 안의 l·t·r·b 영역(px, 왼쪽 위 = 0)이 화면에 찍히는 네 꼭짓점. 판의 transform-origin 은 가운데다
  const quadOf = (el, v, l = 0, t = 0, r = el.offsetWidth, b = el.offsetHeight) => {
    const hw = el.offsetWidth / 2, hh = el.offsetHeight / 2;
    const persp = new DOMMatrix([1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, v.d ? -1 / v.d : 0,  0, 0, 0, 1]);
    const m = new DOMMatrix().translate(v.ox, v.oy).multiply(persp)
      .translate(el.offsetLeft + hw - v.ox, el.offsetTop + hh - v.oy)
      .multiply(el.style.transform ? new DOMMatrix(el.style.transform) : new DOMMatrix())
      .translate(-hw, -hh);
    const q = [];
    for (const [x, y] of [[l, t], [r, t], [r, b], [l, b]]) {
      const p = m.transformPoint(new DOMPoint(x, y, 0, 1));
      if (p.w <= 0) return null;                      // 눈 뒤로 넘어갔다
      q.push([v.left + p.x / p.w, v.top + p.y / p.w]);
    }
    return q;
  };
  // 점이 볼록 사각형 안에 있나 (뒤집혀 보여 꼭짓점 순서가 거꾸로 돌아도 된다)
  const inQuad = (x, y, q) => {
    if (!q) return false;
    let sign = 0;
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = q[k], [bx, by] = q[(k + 1) % 4];
      const s = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
      if (!s) continue;
      if (sign && s !== sign) return false;
      sign = s;
    }
    return sign !== 0;
  };
  const boxOf = q => {
    const xs = q.map(p => p[0]), ys = q.map(p => p[1]);
    const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };

  /* 지금 커서 밑에 있는 뒤 연 (앞에서부터 찾는다 — 앞 연이 뒤를 가리므로)

     커서가 올라간 연은 오른쪽 위로 빠져나오며 바로 뒤 연의 보이는 자리를
     덮는다. 그 빠져나온 모습으로 짚으면, 뒤 연으로 옮겨 가려는 커서를
     빠져나온 연이 계속 붙잡아서 다음 연이 잘 안 잡힌다. 그래서 모든 연을
     빠져나오기 전의 '제자리' 로 짚는다. 제자리는 누가 집혔든 그대로라서
     커서가 가만히 있으면 집힌 연도 바뀌지 않는다 (들락날락 떨지 않는다).
     어느 제자리에도 없지만 빠져나온 연 위에 있으면 그 연을 계속 쥔다
     — 맨 뒤 연처럼 뒤에 아무것도 없는 쪽으로 나온 자리다. */
  const carAt = (x, y) => {
    if (S.sp < 0.9 || openIdx >= 0 || !work) return -1;
    const v = viewOf(train);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], el = c.el, w = el.offsetWidth, h = el.offsetHeight;
      // 빠져나온 양은 scale 앞에서 옮기므로 판 안의 좌표로는 배율로 나눈다
      const s = c.hov || 1;
      const sx = c.out * SLIDE.x * kwPx / s, sy = c.out * SLIDE.y * kwPx / s;
      const home = quadOf(el, v, -sx, sy, w - sx, h + sy);
      if (inQuad(x, y, home)) {
        pickRect = boxOf(home);            // 손이 닿은 쪽으로 기울 때 쓴다
        return i;
      }
    }
    if (S.pick >= 0 && cars[S.pick].out > .02) {
      const q = quadOf(cars[S.pick].el, v);
      if (inQuad(x, y, q)) {
        pickRect = boxOf(q);
        return S.pick;
      }
    }
    return -1;
  };

  /* 아래 두 숫자는 yeon.css 의 workUp / workDown 길이와 같아야 한다 */
  const OPEN_MS = 600, CLOSE_MS = 400;

  /* 이름 앞에 쪽 번호(#1 ~ #7)를 단다. 줄연 앞에서부터 센 포스터 순서다.
     그 밑에 글 내용(lead)을 싣는다. 작품 설명(body)은 화면에 내지 않는다
     — works.js 에는 남겨 둔다. */
  const fillWork = i => {
    const w = WORKS[i] || {};
    workNo.textContent = '#' + (i + 1);
    workTitle.textContent = w.title || '';
    workInstagram.textContent = w.instagram || '';
    workInstagram.hidden = !workInstagram.textContent;
    // 주소가 있으면 누르면 새 탭에서 인스타그램이 열린다. 없으면 href 를 빼 그냥 글자로 둔다
    if (w.instagramUrl) {
      workInstagram.href = w.instagramUrl;
      workInstagram.setAttribute('aria-label', `${w.title || ''} 인스타그램 ${w.instagram || ''} (새 창)`.trim());
    } else {
      workInstagram.removeAttribute('href');
      workInstagram.removeAttribute('aria-label');
    }
    workLead.textContent = w.lead || '';
    workLead.hidden = !workLead.textContent;
  };

  /* 양옆 화살표를 포스터 세로 가운데에 맞춘다.
     (좁은 화면에서는 글이 포스터 밑에 붙어서 화면 가운데와 어긋난다.
      offsetTop 은 올라오는 애니메이션의 transform 을 무시하므로 제자리 기준이다) */
  const placeNav = () => {
    if (!work.open) return;
    // .work-row 가 transform 을 가져서 브라우저에 따라 offsetParent 가 되므로 .work 까지 더해 올라간다
    let y = workSheet.offsetHeight / 2;
    for (let el = workSheet; el && el !== work; el = el.offsetParent) y += el.offsetTop;
    work.style.setProperty('--nav-y', y + 'px');
  };

  const openWork = async (i, trigger = kiteToggle) => {
    if (openIdx >= 0 || work.open || !cars[i] || cars[i].bare) return;
    const session = ++workSession;
    openIdx = i;
    workTextMode = textMode;
    resetWorkMode();

    // 그림이 다 풀린 뒤에 띄운다. 바로 띄우면 한두 프레임이 비어 깜빡인다.
    const src = pageImageSrc(i, workTextMode);
    if (workSheet.getAttribute('src') !== src) workSheet.src = src;
    await workSheet.decode().catch(() => {});
    if (session !== workSession) return;

    fillWork(i);
    workSheet.alt = workSheet.naturalWidth ? '' : '포스터를 불러오지 못했습니다.';
    workLead.scrollTop = 0;
    workTrigger = trigger;
    work.showModal();
    void work.offsetWidth;              // 올라오기 전 자리를 한 번 굳힌다
    placeNav();
    work.classList.add('on');           // 화면 밑에서 쫀득하게 올라온다
    openedAt = performance.now();

    S.pick = -1;
    sky.classList.remove('over', 'pick');
  };

  /* 작품 넘기기 : 양옆 화살표 · ← → 키 · 손가락으로 옆으로 쓸기.
     뒤표지(설명 없는 칸)는 건너뛰고, 끝에서 넘기면 처음으로 돌아간다. */
  const NAV_SHIFT = 56;                 // 옆으로 밀려나는 거리(px)
  const stepWork = async dir => {
    if (!work || openIdx < 0 || navBusy || !work.classList.contains('on')) return;
    if (flagMotion.matches && performance.now() - openedAt < OPEN_MS) return;
    const list = cars.map((c, i) => (c.bare ? -1 : i)).filter(i => i >= 0);
    if (list.length < 2) return;
    const j = list[(list.indexOf(openIdx) + dir + list.length) % list.length];

    navBusy = true;
    resetWorkMode();
    workMode.setAttribute('aria-disabled', 'true');
    const session = workSession;
    const src = pageImageSrc(j, workTextMode);
    const pre = new Image();
    pre.src = src;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || !workRow.animate;
    const out = still ? null : workRow.animate(
      [{ transform: 'translateX(0)', opacity: 1 },
       { transform: `translateX(${-dir * NAV_SHIFT}px)`, opacity: 0 }],
      { duration: 170, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
    navAnim = out;
    await Promise.all([pre.decode().catch(() => {}), out && out.finished.catch(() => {})]);

    if (session !== workSession) return;
    workSheet.src = src;
    await workSheet.decode().catch(() => {});
    if (session !== workSession) return;
    openIdx = j;
    fillWork(j);
    workSheet.alt = workSheet.naturalWidth ? '' : '포스터를 불러오지 못했습니다.';
    workLead.scrollTop = 0;
    placeNav();

    if (!still) {
      const inn = workRow.animate(
        [{ transform: `translateX(${dir * NAV_SHIFT}px)`, opacity: 0 },
         { transform: 'translateX(0)', opacity: 1 }],
        { duration: 300, easing: 'cubic-bezier(.2, .7, .3, 1)' });
      if (out) out.cancel();
      navAnim = inn;
      await inn.finished.catch(() => {});
      if (session !== workSession) return;
    }
    navAnim = null;
    navBusy = false;
    workMode.removeAttribute('aria-disabled');
  };

  const closeWork = () => {
    if (!work || openIdx < 0) return;
    ++workSession;
    openIdx = -1;
    navAnim?.cancel();
    navAnim = null;
    navBusy = false;
    resetWorkMode();
    workMode.removeAttribute('aria-disabled');
    if (!work.open) return;

    work.classList.remove('on');
    work.classList.add('out');          // 살짝 치켰다가 아래로 내려간다

    const finishClose = () => {
      work.close();
      work.classList.remove('out');
      const fromGallery = workTrigger === galleryToggle || workTrigger === menuToggle;
      const trigger = fromGallery ? (mobileMenu.matches ? menuToggle : galleryToggle) : workTrigger;
      trigger?.focus({ preventScroll: true });
      workTrigger = null;
    };
    if (flagMotion.matches) setTimeout(finishClose, CLOSE_MS);
    else finishClose();
  };

  if (work) {
    workX.addEventListener('click', closeWork);
    work.addEventListener('cancel', e => {
      e.preventDefault();
      closeWork();
    });
    workPrev.addEventListener('click', () => stepWork(-1));
    workNext.addEventListener('click', () => stepWork(1));

    /* 옆으로 쓸면 작품을 넘기고, 위아래로 쓸면 긴 글을 읽는다. */
    let swipe = null, swipedAt = -Infinity;
    work.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || !e.isPrimary || e.target.closest('button')) return;
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    work.addEventListener('pointerup', e => {
      if (!swipe || e.pointerId !== swipe.id) return;
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      swipedAt = performance.now();
      stepWork(dx < 0 ? 1 : -1);
    });
    work.addEventListener('pointercancel', () => { swipe = null; });

    work.addEventListener('click', e => {
      if (performance.now() - swipedAt < 400) return;      // 쓸어 넘긴 손가락은 닫기가 아니다
      if (!e.target.closest('.work-sheet, .work-text, .work-nav, .page-mode')) closeWork();
    });
    window.addEventListener('resize', placeNav);
    window.addEventListener('keydown', e => {
      if (work.open && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        stepWork(e.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      if (e.key !== 'Escape' || work.open) return;
      if (openIdx >= 0) closeWork();
      else if (menu.querySelector('[aria-expanded="true"]')) closeMenuPanel();
      else if (menuToggle.getAttribute('aria-expanded') === 'true') closeMobileMenu();
    });
  }

  /* ------------------------------------------------------------------ */
  /* 종이가 휘는 것                                                        */
  /*                                                                      */
  /*  면을 통째로 돌리면 판판한 널빤지가 기운 것으로만 보인다.            */
  /*  그래서 면을 세로로 여러 조각 내어, 조각마다 기울기를 다르게 준       */
  /*  '휜 곡면' 으로 다시 그린다. 굽은 쪽은 폭이 줄고 빛도 덜 받으니       */
  /*  얇은 천이 세로로 접히며 팔랑이는 것처럼 보인다.                      */
  /*  (요소 자체는 납작한 채라 깊이·순서·그림자가 그대로 유지된다)        */
  /* ------------------------------------------------------------------ */

  const SLICE = 20;                                   // 세로로 자르는 조각 수
  const DPR   = Math.min(2, window.devicePixelRatio || 1);
  const sheets = [];

  const BEND = {
    amp:   0.56,   // 결이 가장 많이 꺾이는 각도 (rad)
    rate:  0.55,   // 물결이 지나가는 빠르기 (초당 횟수)
    wave:  1.15,   // 면 안에 들어가는 물결 수
    root:  0.34,   // 매달린 쪽(위)은 덜 휜다
    light: 0.45,   // 빛이 비껴 드는 각도 (rad)
    shade: 0.36    // 휜 만큼 밝기가 벌어지는 폭
  };

  /* img 자리에 같은 크기의 canvas 를 세우고, 원본은 그리기용으로만 둔다 */
  const makeSheet = (img, seed, fit) => {
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');
    const off = document.createElement('canvas');
    const print = off.getContext('2d');
    if (!ctx || !print) return null;
    cv.className = img.className;
    cv.setAttribute('aria-hidden', 'true');
    img.after(cv);
    img.className = '';                               // 자리는 canvas 가 맡는다
    img.style.display = 'none';
    // fit : 폭을 붙들어 둘지. 나는 책은 제본된 표지라 테두리(두께 면)에
    //       딱 맞아야 하므로 폭이 줄지 않고 안쪽만 휜다.
    const sh = { img, cv, ctx, off, print, source: '', revision: 0,
                 w: 0, h: 0, seed, fit: !!fit, ready: false };
    sheets.push(sh);
    return sh;
  };

  /* 원본을 화면 크기에 맞춰 한 번만 비트맵으로 떠 둔다 (매 프레임 다시
     svg 를 그리면 너무 무겁다) */
  const syncSheet = sh => {
    const w = sh.cv.offsetWidth, h = sh.cv.offsetHeight;
    const img = sh.img;
    if (!w || !h || !img.complete || !img.naturalWidth) return false;
    const source = img.currentSrc || img.src;
    if (sh.w !== w || sh.h !== h) {
      sh.w = w;  sh.h = h;
      sh.cv.width  = sh.off.width  = Math.round(w * DPR);
      sh.cv.height = sh.off.height = Math.round(h * DPR);
    } else if (sh.ready && sh.source === source) {
      return true;
    }
    sh.print.clearRect(0, 0, sh.off.width, sh.off.height);
    sh.print.drawImage(img, 0, 0, sh.off.width, sh.off.height);
    sh.source = source;
    sh.revision++;
    sh.ready = true;
    return true;
  };

  const seg = new Float64Array(SLICE + 1);

  const drawSheet = (sh, T, power) => {
    if (!syncSheet(sh)) return;
    const { ctx, off } = sh;
    const W = sh.cv.width, H = sh.cv.height;
    ctx.clearRect(0, 0, W, H);

    const amp = BEND.amp * power;
    const ph  = T * BEND.rate + sh.seed;

    // 결 기울기 → 물결이 가로로 흘러간다 (s = 0~1, 면을 가로지르는 자리)
    const angS = s => amp * Math.sin(2 * Math.PI * (s * BEND.wave + ph))
                          * (BEND.root + (1 - BEND.root) * s);
    const ang = i => angS((i + 0.5) / SLICE);

    // 기울어진 만큼 가로로 줄어든다 → 그 합이 휜 면의 폭
    let acc = 0;
    seg[0] = 0;
    for (let i = 0; i < SLICE; i++) { acc += Math.cos(ang(i)) / SLICE;  seg[i + 1] = acc; }

    // 폭을 붙들면 줄어든 만큼 되늘려서 양 끝이 늘 제자리에 온다 → 두께 면과
    // 어긋나지 않는다. 안 붙들면 휜 만큼 좁아진 채 가운데에 놓인다.
    const k  = sh.fit ? 1 / acc : 1;
    const x0 = sh.fit ? 0 : (1 - acc) / 2;
    const at = i => x0 + seg[i] * k;

    for (let i = 0; i < SLICE; i++) {
      const dx = at(i) * W;
      const dw = (at(i + 1) - at(i)) * W + 0.6;      // 조각 사이 실틈 막기
      ctx.drawImage(off, (i / SLICE) * W, 0, W / SLICE, H, dx, 0, dw, H);
    }

    /* 결이 돌아간 만큼 밝기가 달라진다 (빛을 등진 쪽이 어둡다).
       조각마다 따로 칠하면 명암이 띠처럼 끊겨 보이므로, 조각 경계를
       색 마디로 삼은 그러데이션 한 장으로 덮어 부드럽게 잇는다. */
    const base = Math.cos(BEND.light);
    const lit = ctx.createLinearGradient(0, 0, W, 0);
    const dim = ctx.createLinearGradient(0, 0, W, 0);
    let prev = -1;
    for (let i = 0; i <= SLICE; i++) {
      const b = (Math.cos(angS(i / SLICE) + BEND.light) - base) * BEND.shade;
      let pos = at(i);
      pos = pos < 0 ? 0 : pos > 1 ? 1 : pos;
      if (pos <= prev) pos = Math.min(1, prev + 1e-4);
      prev = pos;
      lit.addColorStop(pos, `rgba(255,255,255,${(b > 0 ? Math.min(0.55, b) : 0).toFixed(3)})`);
      dim.addColorStop(pos, `rgba(0,0,0,${(b < 0 ? Math.min(0.55, -b) : 0).toFixed(3)})`);
    }
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = lit;  ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = dim;  ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  };

  // Render a continuous, two-sided cover. Shared vertices and interpolated
  // normals keep both the printed texture and the lighting continuous.
  function makeCoverMesh() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
    if (!gl) return;
    /* 표지 천의 모양. 연살 원통도 이 함수로 종이 위 자리를 찾는다.
       coverSurface() (JS, 띠가 같이 타는 식) 와 같은 식이다. */
    const head = `
        uniform mat4 rotation;
        uniform vec2 size;
        uniform float time, flex, wind, sparOn, cloth, clothPhase, gust;
        uniform vec3 drag;
        ${CLOTH_GLSL}
        vec3 surfaceAt(vec2 uv) {
          float u = uv.x, v = uv.y;
          float arch = sin(3.14159*u);
          float phase = u*7.0 + v*1.8 - time*2.8;
          float edge = (u-.5)*(u-.5);
          // 연살이 붙어 있으면 살 자리는 붙들리고, 살에 매달린 천이 펄럭이며 부푼다
          float free = sparFree(uv);
          float held = mix(1., free, sparOn);
          vec3 c = sparOn * cloth * clothWave(uv, clothPhase, gust, drag);
          float depth = arch*.10 + (.032*arch+.18*edge)*sin(phase)*wind*held;
          vec3 point = vec3((uv-.5)*size + vec2(c.z, 0.), flex*size.x*depth + c.x);
          point.y += flex*size.x*.02*(u-.5)*cos(phase)*held + c.y;
          return point;
        }
        float unitPx() { return size.x; }
        vec4 project(vec3 m) {
          vec3 posed = (rotation*vec4(m, 0.)).xyz;
          return vec4(posed.x/size.x, -posed.y/size.y, -posed.z/1000., 1.0 - posed.z/1500.0);
        }
        vec3 turn(vec3 n) { return mat3(rotation)*n; }`;
    const program = linkProgram(gl,
      `attribute vec3 vertex;
        uniform float halfThickness;
        varying vec2 ink;
        varying vec3 surfaceNormal;
        ${SPAR_GLSL}
        ${head}
        void main() {
          vec2 uv = vertex.xy;
          float e = 1./96.;
          vec3 point = surfaceAt(uv);
          vec3 normal = normalize(cross(surfaceAt(uv + vec2(e,0.)) - surfaceAt(uv - vec2(e,0.)),
                                        surfaceAt(uv + vec2(0.,e)) - surfaceAt(uv - vec2(0.,e))));
          point += vertex.z*halfThickness*normal;
          gl_Position = project(point);
          ink = uv;
          surfaceNormal = turn(normal);
        }`,
      `precision mediump float;
        uniform sampler2D frontInk, backInk;
        uniform float spread, sideWall, shadowOn;
        varying vec2 ink;
        varying vec3 surfaceNormal;
        ${SPAR_GLSL}
        void main() {
          vec4 color = texture2D(frontInk,ink);
          vec3 paper = mix(vec3(1.),color.rgb,color.a);
          if (!gl_FrontFacing) {
            /* 뒷면 : 뒤 연들처럼 흰 종이 뒷면에 연살이 붙어 있다.
               접혀 있을 땐 책의 뒤 — 맨 뒷장(뒤표지)의 뒷면이라 뒤표지 그림이
               거울처럼 아주 옅게 비친다. 펼치면 표지 안쪽이라 비치는 그림이 없다. */
            vec4 through = texture2D(backInk,ink);
            paper = mix(vec3(.975,.97,.955), mix(vec3(1.),through.rgb,through.a), .16*(1.-spread));
            paper *= 1. - .16 * shadowOn * sparShadow(ink);
          }
          vec3 normal = normalize(surfaceNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          vec3 light = normalize(vec3(.62,-.24,.76));
          float diffuse = max(0.0,dot(normal,light));
          float shade = .66 + .42*diffuse;      // 천 주름이 또렷이 보이게 명암을 조금 세게
          gl_FragColor = vec4(mix(paper,vec3(.88,.875,.86),sideWall)*shade,1.);
        }`);
    if (!program) return;
    gl.useProgram(program);
    const tubes = makeSparTubes(gl, head);
    const cols = 80, rows = 80, coords = [], indices = [];
    const layerSize = (rows + 1) * (cols + 1);
    for (const layer of [0, 1]) {
      for (let y = 0; y <= rows; y++) {
        for (let x = 0; x <= cols; x++) {
          coords.push(x / cols, y / rows, layer ? -1 : 1);
          if (x === cols || y === rows) continue;
          const i = layer * layerSize + y * (cols + 1) + x, j = i + cols + 1;
          // Both layers use the same winding for front/back ink selection.
          indices.push(i,j,i+1,i+1,j,j+1);
        }
      }
    }
    const surfaceCount = indices.length;
    const joinEdge = (a, b) => indices.push(a, b, b+layerSize, a, b+layerSize, a+layerSize);
    for (let x = 0; x < cols; x++) {
      joinEdge(x, x+1);
      const bottom = rows*(cols+1)+x;
      joinEdge(bottom, bottom+1);
    }
    for (let y = 0; y < rows; y++) {
      const left = y*(cols+1), right = left+cols;
      joinEdge(left, left+cols+1);
      joinEdge(right, right+cols+1);
    }
    const coverVBO = gl.createBuffer(), coverIBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, coverVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(coords), gl.STATIC_DRAW);
    const uv = gl.getAttribLocation(program,'vertex');
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, coverIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
    const uniforms = Object.fromEntries(['rotation','size','time','flex','wind','spread','sideWall',
      'halfThickness','aspect','sparOn','shadowOn','cloth','clothPhase','gust','drag'].map(
      name => [name, gl.getUniformLocation(program,name)]));
    let loaded = 0;
    for (const [unit, file] of ['bookcover.svg','backcover.svg'].entries()) {
      const texture = gl.createTexture(), image = new Image();
      image.onload = () => {
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        const print = document.createElement('canvas');
        print.width = 768; print.height = 1088;
        print.getContext('2d').drawImage(image,0,0,print.width,print.height);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,print);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.useProgram(program);          // 연살 쪽 프로그램이 켜져 있을 수 있다
        gl.uniform1i(gl.getUniformLocation(program,unit ? 'backInk':'frontInk'),unit);
        loaded++;
      };
      image.src = file;
    }
    gl.enable(gl.DEPTH_TEST);
    canvas.className = 'cover-mesh';
    canvas.setAttribute('aria-hidden','true');
    kite.append(canvas);
    let flex = 0;
    return (time,dt,wind,rx,ry,rz,power,gust) => {
      const idleFlex = .50 + .26 * S.sp;
      const targetFlex = S.grab ? 1 : idleFlex;
      flex += (targetFlex - flex) * (1 - Math.exp(-dt * 7));
      // Keep the same projection as the cover settles back to a flat book.
      // Switching to the CSS faces at a flex threshold shifts the silhouette.
      const active = loaded === 2 && !gl.isContextLost();
      kite.classList.toggle('flexing',active);
      if (!active) return;
      const w = kite.offsetWidth, h = kite.offsetHeight;
      const pixelWidth = Math.round(2*w*DPR), pixelHeight = Math.round(2*h*DPR);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth; canvas.height = pixelHeight;
        gl.viewport(0,0,pixelWidth,pixelHeight);
      }
      canvas.style.transform = `rotateZ(${-rz}deg) rotateY(${-ry}deg) rotateX(${-rx}deg)`;
      const matrix = new DOMMatrix().rotateAxisAngle(1,0,0,rx)
        .rotateAxisAngle(0,1,0,ry).rotateAxisAngle(0,0,1,rz);
      const rotation = matrix.toFloat32Array();
      /* 표지 뒷면의 연살은 접혀 있을 때도 늘 붙어 있다 (책을 뒤집으면 보인다).
         살 자리는 늘 붙들리고 살 사이 칸만 펄럭인다. */
      const grow = 1;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, coverVBO);
      gl.enableVertexAttribArray(uv);
      gl.vertexAttribPointer(uv,3,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, coverIBO);
      gl.uniformMatrix4fv(uniforms.rotation,false,rotation);
      gl.uniform2f(uniforms.size,w,h);
      gl.uniform1f(uniforms.time,time);
      gl.uniform1f(uniforms.flex,flex);
      /* 1.4 에서 자르고 있어서 아무리 센 바람이 불어도 천은 거기까지만
         펄럭였다. 넉넉히 열어 둬야 바람 세기가 천에 드러난다. */
      const windNow = Math.min(2.8, wind);
      gl.uniform1f(uniforms.wind, windNow);
      gl.uniform1f(uniforms.aspect, h / w);
      gl.uniform1f(uniforms.sparOn, grow);
      gl.uniform1f(uniforms.shadowOn, grow);
      /* 살에 매달린 천의 결 (px). 뒤 연과 같은 세기 — 접혀 있을 땐 책이라
         조금만, 펼치면 다 받는다. 손에 쥐어 흔들면(flex) 더 크게 펄럭인다. */
      // 잡고 끌면 그만큼 더 세게·빨리 펄럭이고 끌리는 쪽으로 천이 딸려 간다 (trackMotion)
      const mot = S.mot || NO_DRAG, open = Math.min(1, S.sp * 2);
      const cloth = w * .061 * (power * (.35 + .65 * open) + MOTION.boost * mot.s * (.5 + .5 * open))
                  * flex / .76;
      const clothPhase = time * 3 + (mot.ph || 0);
      const flapGust = Math.min(1, gust + MOTION.fret * mot.s);
      const drag = { x: mot.x, y: mot.y, s: mot.s };
      gl.uniform1f(uniforms.cloth, cloth);
      gl.uniform1f(uniforms.clothPhase, clothPhase);
      gl.uniform1f(uniforms.gust, flapGust);
      gl.uniform3f(uniforms.drag, drag.x, drag.y, drag.s);
      // 띠가 같이 타도록 (coverSurface)
      coverWave = { flex, wind: windNow, time, w, aspect: h / w, grow, cloth, phase: clothPhase,
                    gust: flapGust, drag };
      gl.uniform1f(uniforms.spread,Math.min(1,S.sp*6));
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      /* 책은 부피감 없이 종이 한 장이다. 다만 두께가 딱 0 이면 앞표지와
         뒤표지 면이 같은 평면에 놓여 깊이 비교가 엎치락뒤치락한다
         (z-fighting) — 한 삼각형은 앞면, 옆 삼각형은 뒷면이 찍혀 표지가
         찢어진 것처럼 보인다. 그래서 두 면만 눈에 안 띌 만큼(연 폭의 0.2%)
         떼어 두고, 그 사이를 잇는 옆면(sideWall)은 그리지 않는다. */
      gl.uniform1f(uniforms.halfThickness, w * .002);
      gl.uniform1f(uniforms.sideWall, 0);
      gl.drawElements(gl.TRIANGLES,surfaceCount,gl.UNSIGNED_SHORT,0);
      /* 표지에도 다른 연들처럼 뒷면에 연살이 붙는다.
         뒤표지 면(halfThickness)보다 뒤에 붙인다. */
      if (tubes)
        tubes(u => {
          gl.uniformMatrix4fv(u('rotation'), false, rotation);
          gl.uniform2f(u('size'), w, h);
          gl.uniform1f(u('time'), time);
          gl.uniform1f(u('flex'), flex);
          gl.uniform1f(u('wind'), windNow);
          gl.uniform1f(u('sparOn'), grow);
          gl.uniform1f(u('cloth'), cloth);
          gl.uniform1f(u('clothPhase'), clothPhase);
          gl.uniform1f(u('gust'), flapGust);
          gl.uniform3f(u('drag'), drag.x, drag.y, drag.s);
          gl.uniform1f(u('aspect'), h / w);
          gl.uniform1f(u('grow'), grow);
          gl.uniform1f(u('lift'), w * .002);
        });
    };
  }
  const bendCover = !reduce && makeCoverMesh();
  /* 움직임을 줄이도록 설정한 기기에서는 결을 그리는 쪽이 아예 돌지 않는다
     (아래 루프의 drawTrainMesh 도 drawSheet 도 !reduce 안에 묶여 있다).
     그런데 makeSheet 는 원본 <img> 를 감추고 그 자리에 canvas 를 세우므로,
     그대로 두면 아무도 칠하지 않는 빈 canvas 만 남아 포스터가 통째로
     사라진다. 그래서 그럴 때는 바꾸지 않고 원본 그림을 그대로 쓴다. */
  if (!reduce)
    for (let i = 0; i < cars.length; i++)
      cars[i].sheet = makeSheet(cars[i].img, 0.19 * (i + 1));

  // The linked kites share one canvas, grid and shader. Each image is
  // uploaded only when its source or display dimensions change.
  function makeTrainMesh() {
    const canvas = document.createElement('canvas');
    /* 깊이 버퍼는 연살 원통과 제 종이 사이 앞뒤를 가리는 데만 쓴다.
       연끼리의 앞뒤는 예전처럼 뒤 칸부터 그려 덮는 순서로 정한다
       (칸마다 깊이를 비우고 그린다). */
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true });
    if (!gl) return;
    // 포스터 한 장의 자리와 화면으로 옮기는 식. 연살 원통도 같이 쓴다
    const head = `
        uniform mat4 pose;
        uniform vec2 sheet, viewportSize, origin;
        // 살 자리에서는 천이 붙들려 결이 0 이므로 평평한 종이 위에 붙인다
        vec3 surfaceAt(vec2 uv) { return vec3((uv - .5) * sheet, 0.); }
        float unitPx() { return sheet.x; }
        vec4 project(vec3 m) {
          vec3 point = (pose * vec4(m, 1.)).xyz;
          float w = 1.0 - point.z / 1500.0;
          vec2 projected = (point.xy - origin) + origin*w;
          return vec4(projected.x*2.0/viewportSize.x, -projected.y*2.0/viewportSize.y,
                      -point.z/6000.*w, w);
        }
        vec3 turn(vec3 n) { return normalize(mat3(pose) * n); }`;
    const program = linkProgram(gl,
      `attribute vec2 uv;
        uniform float phase, amplitude, gust;
        uniform vec3 drag;
        varying vec2 ink;
        varying float shade, shadeBack;
        ${SPAR_GLSL}
        ${CLOTH_GLSL}
        ${head}
        /* 천의 결 — pageWave() 와 같은 식. 살이 붙은 자리는 붙들려 있고
           살에 매달린 천이 펄럭이며 바람에 뒤로 부푼다. (x: 깊이, y: 위아래, z: 옆) */
        vec3 wave(vec2 t) { return amplitude * clothWave(t, phase, gust, drag); }
        void main() {
          vec3 here = wave(uv);
          float e = 1./48.;
          float slopeX = (wave(uv + vec2(e,0.)).x - wave(uv - vec2(e,0.)).x) / (2.*e*sheet.x);
          float slopeY = (wave(uv + vec2(0.,e)).x - wave(uv - vec2(0.,e)).x) / (2.*e*sheet.y);
          gl_Position = project(vec3((uv-.5)*sheet + here.zy, here.x));
          ink = uv;
          vec3 normal = turn(vec3(-slopeX,-slopeY,1.));
          vec3 light = normalize(vec3(.62,-.24,.76));
          // 천 주름이 또렷이 보이게 명암을 조금 세게
          shade = .66 + .42*max(0.,dot(normal,light));
          shadeBack = .66 + .42*max(0.,dot(-normal,light));   // 뒤집혔을 때 보이는 면
        }`,
      `precision mediump float;
        uniform sampler2D artwork;
        uniform float shadowOn;
        varying vec2 ink;
        varying float shade, shadeBack;
        ${SPAR_GLSL}
        void main() {
          vec4 color = texture2D(artwork,ink);
          vec3 paper = mix(vec3(1.),color.rgb,color.a);
          float lit = shade;
          if (!gl_FrontFacing) {
            // 뒷면 : 흰 종이 너머로 그림이 아주 옅게 비치고, 붙은 연살이 그림자를 드리운다
            paper = mix(vec3(.975,.97,.955), paper, .16);
            paper *= 1. - .16 * shadowOn * sparShadow(ink);
            lit = shadeBack;
          }
          gl_FragColor = vec4(paper*lit,1.);
        }`);
    if (!program) return;
    gl.useProgram(program);
    const tubes = makeSparTubes(gl, head);
    gl.enable(gl.DEPTH_TEST);

    // 살이 붙든 자리와 부푼 칸이 또렷이 갈리도록 결을 촘촘히 나눈다
    const columns = 56, rows = 78;
    const points = [], triangles = [];
    for (let y = 0; y <= rows; y++) {
      for (let x = 0; x <= columns; x++) {
        points.push(x / columns, y / rows);
        if (x === columns || y === rows) continue;
        const a = y * (columns + 1) + x, b = a + columns + 1;
        triangles.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const pageVBO = gl.createBuffer(), pageIBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pageVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    const uv = gl.getAttribLocation(program, 'uv');
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pageIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
    const uniforms = Object.fromEntries(['pose', 'sheet', 'viewportSize', 'origin', 'phase', 'amplitude',
                                         'aspect', 'shadowOn', 'gust', 'drag']
      .map(name => [name, gl.getUniformLocation(program, name)]));
    const pages = cars.map(car => ({ car, texture: gl.createTexture(), revision: 0 }));
    canvas.className = 'train-mesh';
    canvas.setAttribute('aria-hidden', 'true');
    train.append(canvas);
    canvas.addEventListener('webglcontextlost', () => train.classList.remove('has-mesh'));

    return (time, power, gust) => {
      // 접혀 있을 때도 그린다 — 뒤 연들이 표지 옆으로 비어져 나오므로 (PEEK)
      const ready = (S.sp > .02 || PEEK) && !gl.isContextLost()
        && pages.every(({ car }) => syncSheet(car.sheet));
      train.classList.toggle('has-mesh', ready);
      if (!ready) return false;

      const density = Math.min(1.25, window.devicePixelRatio || 1);
      const width = Math.round(vw * density), height = Math.round(vh * density);
      gl.useProgram(program);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = vw + 'px';
        canvas.style.height = vh + 'px';
        gl.viewport(0, 0, width, height);
        gl.uniform2f(uniforms.viewportSize, vw, vh);
      }
      gl.uniform2f(uniforms.origin, 0, -vh * .08);
      const grow = sparGrow();
      gl.uniform1f(uniforms.shadowOn, grow);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // Paint the back cover first so lower-numbered pages always overlap it.
      for (let i = pages.length - 1; i >= 0; i--) {
        const page = pages[i], { car } = page, { sheet } = car;
        gl.clear(gl.DEPTH_BUFFER_BIT);            // 앞 칸은 뒤 칸을 늘 덮는다
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, pageVBO);
        gl.enableVertexAttribArray(uv);
        gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pageIBO);
        gl.bindTexture(gl.TEXTURE_2D, page.texture);
        if (sheet.revision !== page.revision) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet.off);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          page.revision = sheet.revision;
        }
        const y = (sheet.h - kite.offsetHeight) / 2;
        const pose = new DOMMatrix().translate(0, y).multiply(new DOMMatrix(car.el.style.transform))
          .toFloat32Array();
        gl.uniformMatrix4fv(uniforms.pose, false, pose);
        gl.uniform2f(uniforms.sheet, sheet.w, sheet.h);
        gl.uniform1f(uniforms.aspect, sheet.h / sheet.w);
        // 잡고 끌면 그만큼 더 세게·빨리 펄럭이고 끌리는 쪽으로 천이 딸려 간다 (trackMotion)
        const mot = car.mot || NO_DRAG;
        gl.uniform1f(uniforms.phase, time * 3 + car.seed + (mot.ph || 0));
        gl.uniform1f(uniforms.amplitude,
                     sheet.w * .061 * (power + MOTION.boost * mot.s) * Math.min(1, S.sp * 2));
        gl.uniform1f(uniforms.gust, Math.min(1, gust + MOTION.fret * mot.s));
        gl.uniform3f(uniforms.drag, mot.x, mot.y, mot.s);
        gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
        // 그 뒷면에 붙은 연살 (앞면이 보이면 종이에 가려진다)
        if (tubes && grow > .001)
          tubes(u => {
            gl.uniformMatrix4fv(u('pose'), false, pose);
            gl.uniform2f(u('sheet'), sheet.w, sheet.h);
            gl.uniform2f(u('viewportSize'), vw, vh);
            gl.uniform2f(u('origin'), 0, -vh * .08);
            gl.uniform1f(u('aspect'), sheet.h / sheet.w);
            gl.uniform1f(u('grow'), grow);
            gl.uniform1f(u('lift'), 0);
          });
      }
      return true;
    };
  }
  const drawTrainMesh = !reduce && cars.every(car => car.sheet) && makeTrainMesh();

  // 밝기는 이제 canvas 에 걸어야 한다
  for (const f of faces) f.el = kite.querySelector(f.sel) || f.el;

  /* 루프 ----------------------------------------------------------- */
  let raf = 0, last = 0, air0 = null, spLast = -1;

  // A shared grid keeps the printed artwork attached to the cloth as it twists.
  function createFabricPanel(clothPanel) {
    const clothContent = clothPanel.querySelector('.info-content');
    const columns = 24, rows = 14, stride = columns + 1;
    const vertices = new Float32Array(stride * (rows + 1) * 5);
    let patchWidth = 0, patchHeight = 0;
    let drawFabric;
    if (!reduce) {
      drawFabric = setupFabric();
    }

    function setupFabric() {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
      if (!gl) return;
      const program = gl.createProgram();
      const shaders = [
        [gl.VERTEX_SHADER, `attribute vec2 position, uv;
          attribute float shade;
          uniform vec2 size;
          uniform float padding;
          varying vec2 printUV;
          varying float shadow;
          void main() {
            vec2 xy = (position + padding) / size;
            gl_Position = vec4(xy.x * 2.0 - 1.0, 1.0 - xy.y * 2.0, 0.0, 1.0);
            printUV = uv;
            shadow = shade;
          }`],
        [gl.FRAGMENT_SHADER, `precision mediump float;
          uniform sampler2D ink;
          varying vec2 printUV;
          varying float shadow;
          void main() {
            vec3 color = texture2D(ink, printUV).rgb;
            gl_FragColor = vec4(color * (1.0 - shadow * 0.8), 1.0);
          }`]
      ];
      for (const [kind, source] of shaders) {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      const mesh = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
      gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
      for (const [name, count, offset] of [['position', 2, 0], ['uv', 2, 8], ['shade', 1, 16]]) {
        const loc = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, count, gl.FLOAT, false, 20, offset);
      }
      const indices = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < columns; x++) {
          const i = y * stride + x;
          indices.push(i, i + 1, i + stride, i + stride, i + 1, i + stride + 1);
        }
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, param, gl.LINEAR);
      for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, param, gl.CLAMP_TO_EDGE);
      const size = gl.getUniformLocation(program, 'size');
      const padding = gl.getUniformLocation(program, 'padding');
      canvas.className = 'cloth-surface';
      canvas.setAttribute('aria-hidden', 'true');
      clothPanel.append(canvas);

      const paper = document.createElement('canvas');
      const ctx = paper.getContext('2d');
      if (!ctx) return;
      const logo = clothContent.querySelector('img');
      const paragraph = clothContent.querySelector('p');
      let dirty = true, printed = false;
      const invalidate = () => { dirty = true; };
      new ResizeObserver(invalidate).observe(clothContent);
      mobileMenu.addEventListener('change', invalidate);
      logo.addEventListener('load', invalidate);
      document.fonts.ready.then(invalidate);
      document.fonts.addEventListener('loadingdone', invalidate);
      canvas.addEventListener('webglcontextlost', () => clothPanel.classList.remove('has-cloth'));

      // Read line breaks from the original accessible paragraph and print them
      // into the cloth, so the words bend and shade with every fold.
      function updatePrint() {
        const w = clothPanel.offsetWidth, h = clothPanel.offsetHeight;
        const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
        patchWidth = w / columns;
        patchHeight = h / rows;
        paper.width = Math.ceil(w * dpr);
        paper.height = Math.ceil(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#fffefa';
        ctx.fillRect(0, 0, w, h);
        const origin = clothContent.getBoundingClientRect();
        const image = logo.getBoundingClientRect();
        if (logo.naturalWidth) ctx.drawImage(logo, image.left - origin.left, image.top - origin.top, image.width, image.height);
        const font = getComputedStyle(paragraph);
        ctx.font = font.fontWeight + ' ' + font.fontSize + ' ' + font.fontFamily;
        ctx.fillStyle = font.color;
        const metrics = ctx.measureText('한글');
        const ascent = metrics.fontBoundingBoxAscent ?? parseFloat(font.fontSize);
        const descent = metrics.fontBoundingBoxDescent ?? 0;
        const node = paragraph.firstChild;
        const range = document.createRange();
        let offset = 0;
        for (const char of node.textContent) {
          range.setStart(node, offset);
          offset += char.length;
          range.setEnd(node, offset);
          if (/^[\s\u200b]$/.test(char)) continue;
          const r = range.getBoundingClientRect();
          const baseline = r.top - origin.top + (r.height + ascent - descent) / 2;
          // 캔버스 글꼴이 조금 넓게 나와도 옆 글자를 덮지 않게 제 칸 너비에 맞춘다.
          ctx.fillText(char, r.left - origin.left, baseline, r.width + .5);
        }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, paper);
        const margin = parseFloat(getComputedStyle(canvas).getPropertyValue('--cloth-padding'));
        const canvasWidth = w + 2 * margin, canvasHeight = h + 2 * margin;
        canvas.width = Math.ceil(canvasWidth * dpr);
        canvas.height = Math.ceil(canvasHeight * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(size, canvasWidth, canvasHeight);
        gl.uniform1f(padding, margin);
        printed = true;
        dirty = false;
      }

      // 돌아가며 날아가는 동안 잰 글자 자리는 비뚤어지니, 제자리에 있을 때 다시 찍는다.
      const level = () => getComputedStyle(clothPanel).transform === 'none';
      const draw = () => {
        if (gl.isContextLost()) return;
        if (dirty && (!printed || level())) updatePrint();
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
        clothPanel.classList.add('has-cloth');
      };
      // 닫혀 있는 동안 미리 찍어 두면 날아 들어오는 첫 장면부터 글이 천에 있다.
      draw.prepare = () => {
        if (dirty && !gl.isContextLost() && level()) updatePrint();
      };
      return draw;
    }

    let trailingWind = 0, lastFrame = 0, gripX = null, drag = 0, dragRate = 0;
    let hemY = null, sag = 0, sagRate = 0, shiver = 0, shiverPhase = 0;
    return (time, strength) => {
      const flight = flagFlights.get(clothPanel);
      if (!drawFabric || !flagMotion.matches || (clothPanel.inert && !flight) ||
          clothContent.scrollHeight > clothContent.clientHeight) {
        clothPanel.classList.remove('has-cloth');
        trailingWind = 0;
        lastFrame = 0;
        gripX = hemY = null;
        drag = dragRate = sag = sagRate = shiver = 0;
        drawFabric?.prepare();
        return;
      }
      const dt = lastFrame ? Math.min(time - lastFrame, .05) : 0;
      lastFrame = time;
      const pinCorner = mobileMenu.matches;
      patchWidth = clothPanel.offsetWidth / columns;
      patchHeight = clothPanel.offsetHeight / rows;
      const width = patchWidth * columns, height = patchHeight * rows;
      // 날고 있을 때만 한 번 읽는다 (집게가 간 자리와 잘라내는 면을 같이 본다)
      const style = flight ? getComputedStyle(clothPanel) : null;
      /* 천을 휘게 하는 건 '지금 집게가 얼마나 빨리 가고 있는가' 하나뿐이다.
         타임라인의 진행도가 아니라 패널이 실제로 가 있는 자리를 읽는다.
         그래야 가속·감속·멈춤이 전부 천 모양에 그대로 나타난다. */
      const gripNow = style ? matrixOf(style.transform).e : null;
      const speed = dt && gripX !== null && gripNow !== null ? (gripNow - gripX) / dt : 0;
      gripX = gripNow;
      /* 집게에서 먼 실은 장력이 닿을 때까지 제자리에 남는다 → 끌려가는 동안
         몸통이 뒤로 늘어나고, 집게가 멎으면 늘어난 만큼 한 번 앞질러 갔다가
         느슨하게 돌아와 멎는다. 과감쇠가 아닌 건 천이라서다 (연과 다르다). */
      const stretch = clamp(-speed * .13, -95, 95);   // 천 여백(--cloth-padding) 안에서만 늘어난다
      const omega = 10.5, damping = .58;
      dragRate += (omega * omega * (stretch - drag) - 2 * damping * omega * dragRate) * dt;
      drag += dragRate * dt;
      /* 놓아 버린 천 : 아랫단이 떨어지는 속도만큼 제 무게로 늘어난다.
         아랫단이 다 내려와 멎으면 늘어나 있던 길이가 되돌아오는데, 천은
         연과 달리 한 번에 멎지 않는다 — 몇 번 출렁이고서야 가라앉는다.
         (감쇠를 일부러 약하게 둔 이유다) */
      const hemNow = style ? clipHem(style.clipPath) : null;
      // 아랫단이 패널 끝에 닿은 뒤 여백까지 더 열리는 건 '떨어짐'이 아니다
      const hemFell = hemNow === null ? null : Math.min(hemNow, height);
      // 손을 펴는 순간 : 붙들려 있던 천이 한 번 움찔하고 처진다
      if (flight?.opening && hemY === null && hemFell !== null) {
        shiver = Math.max(shiver, .5);
        sagRate += 120;
      }
      // 되돌아올 때처럼 잘라내는 면이 건너뛰면 속도로 세지 않는다
      const jumped = hemY !== null && hemFell !== null && Math.abs(hemFell - hemY) > height * .45;
      const hemSpeed = dt && !jumped && hemY !== null && hemFell !== null ? (hemFell - hemY) / dt : 0;
      hemY = hemFell;
      const weight = clamp(hemSpeed * .022, 0, 34);
      const fallOmega = 8.4, fallDamp = .3;
      sagRate += (fallOmega * fallOmega * (weight - sag) - 2 * fallDamp * fallOmega * sagRate) * dt;
      sag += sagRate * dt;
      // 떨어지며 쌓인 기세는 잔물결로 남아 위에서 아래로 훑고 지나간다
      shiver = Math.max(shiver * Math.exp(-dt * 2.1), Math.min(1, Math.abs(hemSpeed) / 1400));
      shiverPhase += dt * 8.6;
      // 맞바람의 세기도 속도에서 나온다 → 멈추면 저절로 잦아든다
      const rush = Math.min(1, Math.abs(speed) / 1150);
      trailingWind += (rush - trailingWind) * (1 - Math.exp(-dt * 7));
      const breeze = Math.sqrt(windGain) * (.88 + .17 * strength) * (pinCorner ? .44 : 1);
      const phase = time * 2.55 + .48 * Math.sin(time * .71);
      const pinX = width - 27, pinY = 29;
      const originX = pinCorner ? pinX : width / 2;
      const originY = pinCorner ? pinY : height / 2;
      for (let row = 0; row <= rows; row++) {
        const v = row / rows;
        const fromPinY = (row * patchHeight - pinY) / height;
        let x = width;
        let z = pinCorner ? 8 * fromPinY * Math.sin(phase - v * 3.4) : 0;
        for (let step = 0; step <= columns; step++) {
          const col = columns - step;
          const u = col / columns;
          const free = pinCorner ? Math.min(1, Math.hypot(u - pinX / width, .75 * fromPinY)) : step / columns;
          // Angles propagate away from the seam. Integrating along each yarn
          // shortens its projected length when a fold rolls towards the viewer.
          const wave = free * 8.4 - phase + 1.6 * v + .7 * Math.sin(3.8 * v - .55 * time);
          // A broad diagonal billow rolls away from the leading corner.
          const lag = free * trailingWind;
          const roll = 5.2 * free + 1.3 * v - time * 3.1;
          const bend = .68 * lag * Math.sin(roll) + breeze * Math.pow(free, .72) * (
            .69 * Math.sin(wave) + .22 * Math.sin(1.8 * wave - 3.4 * v + .37 * time)
            + .12 * Math.sin(3.3 * wave + 4.1 * v)
          );
          const lift = free * (pinCorner ? .46 : 1) * (8 * Math.sin(wave - .8) + 5 * Math.sin(4 * v + .86 * time));
          const depth = pinCorner ? Math.min(z, 80) : z;
          const perspective = 790 / (790 - depth);
          const index = (row * stride + col) * 5;
          // 집게에 가까운 실은 거의 바로 따라오고, 먼 실일수록 늦게 끌려온다.
          const gripDistance = Math.hypot(col * patchWidth - pinX, row * patchHeight - pinY);
          const reach = -Math.expm1(-gripDistance / 185);
          const pullLag = drag * reach;
          /* 놓인 천 : 위는 붙들려 있으니 아래로 갈수록 크게 늘어지고,
             집게 반대쪽(왼쪽)이 조금 더 늦게 따라온다. 잔물결은 붙들린
             자리에서 밑단 쪽으로 흘러 내려간다. */
          const hang = v * (1 + .22 * (1 - u));
          const ripple = shiver * hang * Math.sin(7.5 * v - shiverPhase);
          // 좌우로도 추처럼 한두 번 흔들리고 멎는다 (위는 붙들려 있으니 아래만)
          vertices[index] = originX + (x - originX) * perspective - 19 * lag + pullLag
            + 12 * shiver * hang * Math.sin(shiverPhase * .76 + 1.2);
          vertices[index + 1] = originY + (row * patchHeight + lift - originY) * perspective
            + lag * (8 + 11 * Math.cos(roll)) - .17 * pullLag + sag * hang + 11 * ripple;
          vertices[index + 2] = u;
          vertices[index + 3] = v;
          vertices[index + 4] = Math.max(0, .09 + .19 * Math.sin(bend) + .035 * (1 - Math.cos(bend))
            + .16 * shiver * hang * Math.max(0, Math.cos(7.5 * v - shiverPhase)));
          x -= patchWidth * Math.cos(bend);
          z += patchWidth * Math.sin(bend);
        }
      }

      drawFabric();
    };
  }

  const fabricPanels = Array.from(sky.querySelectorAll('.info-panel'), createFabricPanel);

  const frame = now => {
    const dt = clamp((now - (last || now)) / 1000, 0.001, 0.05);
    last = now;
    const T = now / 1000;
    drawKiteLine(T, dt);                            // 앞 프레임이 그려진 자리를 먼저 읽는다
    if (zoom !== targetZoom) {
      zoom += (targetZoom - zoom) * (reduce ? 1 : 1 - Math.exp(-dt * 12));
      if (Math.abs(targetZoom - zoom) < .001) zoom = targetZoom;
      // Move the scene towards the eye while retaining each kite's own depth.
      cameraDepth = PERSP * (1 - 1 / zoom);
    }
    /* 실 풀기 : 얼레를 돌리는 동안엔 손을 바짝 따른다. 펼쳐져 있으면 다 감는다 */
    if (S.open) flyTarget = 0;
    fly = smooth(fly, flyTarget, reelHold?.mode === 'crank' && !S.open ? FLY.hold : FLY.ease, dt, 'fly');
    if (Math.abs(fly - flyTarget) < 1e-4 && Math.abs(V.fly || 0) < 1e-3) { fly = flyTarget;  V.fly = 0; }
    flyZ = -FLY.depth * fly;
    flyMag = PERSP / (PERSP - flyZ);
    S.sp = clamp(S.sp + dt * (S.open ? 1 : -CAR.closeRate) / SPAN, 0, 1);
    tie = smoothstep(.04, .35, S.sp);               // 펼쳐 연들이 실로 이어질수록 덜 돈다

    /* 모바일 사선 줄 : 손을 뗀 뒤에도 기세만큼 더 미끄러지다 멎는다.
       다 접히면 처음(표지가 맨 앞)으로 되돌려 둔다 */
    if ((!S.open && S.sp === 0) || !lineMode()) {
      runTarget = runShown = runVel = 0;
    } else if (runVel && !mobileSwipe?.scrolling) {
      runTarget = clamp(runTarget + runVel * dt, 0, runMax());
      runVel *= Math.exp(-dt / LINE.coast);
      if (Math.abs(runVel) < .02 || runTarget === 0 || runTarget === runMax()) runVel = 0;
    }
    runShown = smooth(runShown, runTarget, 0.16, dt, 'run');
    const run = runShown * S.sp;               // 접히는 동안은 줄과 함께 제자리로
    // 스크롤로 줄이 흘러가는 중이면 공기 저항을 줄인다 (천천히 바뀐다)
    const scrolling = lineMode() && !S.grab && !carGrab
                    && (Math.abs(runTarget - runShown) > .02 || Math.abs(runVel) > .05);
    motionCalm += ((scrolling ? SCROLL_CALM : 1) - motionCalm) * (1 - Math.exp(-dt / .25));

    /* 펼쳐진 정도를 css 에 넘긴다. 꼬리가 나타나는 것, 책 두께가 걷히는 것,
       연이 가운데에서 위로 올라가는 것이 전부 여기에 매달려 있다 */
    if (S.sp !== spLast) {
      stage.style.setProperty('--sp', S.sp.toFixed(4));
      spLast = S.sp;
    }

    /* 0. 돌풍 : 느리게 세기가 바뀌는 바람 × 잘게 떠는 성분.
          연과 꼬리가 같은 돌풍을 맞으므로 함께 움찔한다. */
    // 바람이 아주 멎는 순간은 없다 (바닥을 깔아 둬야 멈춰 보이지 않는다)
    // 날씨가 바뀌어도 바람은 천천히 바뀐다 (툭 세지면 고장 난 것처럼 보인다)
    windGain += (windWant - windGain) * (1 - Math.exp(-dt / 2.5));

    const [g1, g2] = gustAt(T);   // 줄연 칸들도 같은 돌풍을 늦게 받아 쓴다
    const flown = moveFly(T, dt, g1);              // 실을 풀어 멀리 날수록 바람에 날린다
    for (const animate of fabricPanels) animate(T, g1);
    /* 펼치면 연의 비행 움직임을 많이 줄인다 — 다만 바람이 불면
       그만큼은 남겨 둔다. 다 펼친 채 돌처럼 굳어 있으면 어색하고,
       진짜 연이라면 바람을 타고 느릿느릿 흔들리고 있어야 한다.
       앞 숫자가 '바람이 없어도 남는 양', 뒤 숫자가 '바람이 더해 주는 양'.
         잔잔(0km/h)  0.38
         보통(12km/h) 0.58
         거셈(35km/h) 0.98   접혀 있을 때만큼 너울거린다 */
    const windSway = 0.38 + 0.60 * clamp((windGain - 0.45) / 2.15, 0, 1);
    const flightMotion = 1 - (1 - windSway) * S.sp;
    const calm = (S.grab ? CFG.holdCalm : 1) * flightMotion;

    const wind = (reduce ? 0.45
               : Math.max(0.22, (0.62 + 0.3 * fbm(T * 0.1, 11)
                                 + CFG.gustWind * g1) * windGain))
               * (1 + FLY.wind * fly);                // 높이 날수록 바람을 더 받는다
    clothClock += dt * (0.7 + 0.5 * Math.min(wind, 2.4));

    /* 1. 연이 흘러다니는 궤적 — 느린 잡음.
          첫 프레임 값을 빼 두면 늘 화면 한가운데에서 시작한다. */
    const raw = reduce ? { x: 0, y: 0, z: 0 } : {
      x: fbm(T * CFG.flow,        1),
      y: fbm(T * CFG.flow * 1.27, 2),
      z: fbm(T * CFG.flow * 0.83, 3)
    };
    if (!air0) air0 = raw;
    /* 다 펼친 그림은 '화면 한가운데 놓인 한 장' 으로 읽혀야 한다. 흘러다니는
       몫(roam)을 그대로 두면 좌우 여백이 ±60px 씩 천천히 오가서 가운데에
       있지 않은 것처럼 보인다. 그래서 펼친 만큼 그 몫을 줄인다.
       돌풍에 움찔하는 몫(S.jx)과 칸마다의 흔들림은 그대로라 굳지 않는다. */
    const roamHold = 1 - .75 * S.sp;
    const air = {
      x: (raw.x - air0.x) * CFG.roamX * vw * flightMotion * roamHold,
      y: (raw.y - air0.y) * CFG.roamY * vh * flightMotion * roamHold,
      z: (raw.z - air0.z) * CFG.roamZ * flightMotion
    };

    /* 2. 손으로 끌어낸 양만 따로 다룬다 (놓으면 천천히 0 으로 녹는다) */
    if (S.grab && S.grab.kind === 'tail') aimTail();
    if (S.grab) {
      const ht = S.grab.kind === 'tail' ? CFG.tailHold : CFG.holdTime;
      S.offX = smooth(S.offX, S.grab.tx - air.x, ht, dt, 'ox');
      S.offY = smooth(S.offY, S.grab.ty - air.y, ht, dt, 'oy');
    } else if (reelTug) {
      // 얼레를 잡고 끌면 줄에 끌려 따라온다 (drawKiteLine 이 이번 프레임에 구해 둔다)
      S.offX = smooth(S.offX, reelTug.x, REEL.lag, dt, 'ox');
      S.offY = smooth(S.offY, reelTug.y, REEL.lag, dt, 'oy');
    } else {
      S.offX = smooth(S.offX, 0, CFG.letGo, dt, 'ox');
      S.offY = smooth(S.offY, 0, CFG.letGo, dt, 'oy');
    }

    const nx = air.x + S.offX, ny = air.y + S.offY;
    const ivx = (nx - S.x) / dt, ivy = (ny - S.y) / dt;      // 실제 속도 (px/s)
    S.x = nx;  S.y = ny;
    S.z = smooth(S.z, air.z, 0.9, dt, 'z');

    // 자세용으로 속도를 다듬는다 (튀는 값이 자세로 새지 않게)
    const a = 1 - Math.exp(-dt / 0.22);
    S.vxs += (ivx - S.vxs) * a;
    S.vys += (ivy - S.vys) * a;

    /* 2-b. 돌풍에 잘게 떤다. 궤적·손과 따로 두고 그림에만 더하기 때문에
            아무리 떨어도 손을 따라오는 느낌이 흐트러지지 않는다. */
    S.jx = smooth(S.jx, (g1 * 0.62 + g2 * 0.38) * CFG.jitterX * kwPx * calm,
                  0.34, dt, 'jx');
    S.jy = smooth(S.jy, ((g2 * 0.58 + g1 * 0.24) * CFG.jitterY
                         - Math.max(0, g1) * CFG.lift) * kwPx * calm,
                  0.38, dt, 'jy');

    /* 3. 회전 — 돌던 기세는 공기 저항으로 줄고, 바람이 정면으로 되돌린다.
          과감쇠로 맞춰 두어 왕복(흔들림)이 생기지 않는다.
          뒤 연을 돌리면 그 비틀림이 줄을 타고 건너와 맨 앞 연도 같이 돈다. */
    const [spinGot, vGot] = absorbSpin(S, -1, dt);
    S.rotY = tetherTurn(S.rotY, spinGot);  S.vRotY += vGot;
    if (!S.grab) {
      const front = Math.round(S.rotY / 360) * 360;
      [S.rotY, S.vRotY] = spinFree(S.rotY, S.vRotY, dt);
      if (Math.abs(S.vRotY) < 0.05 && Math.abs(front - S.rotY) < 0.05) {
        S.rotY = front;  S.vRotY = 0;
      }
    }

    /* 4. 자세는 '지금 가고 있는 방향'에서 나온다 (따로 흔들지 않는다) */
    const sway  = reduce ? 0 : fbm(T * 0.067 + 3.1, 4) * 3.2;   // 바람에 비스듬히
    const roll  = clamp(-S.vxs * CFG.bank, -14, 14) + (reduce ? 0 : fbm(T * 0.079, 5) * 2.6);
    const pitch = CFG.pitchBias + clamp( S.vys * CFG.tilt, -9, 9)
                + (reduce ? 0 : fbm(T * 0.073 + 5.7, 6) * 2.2);
    S.rotZ = smooth(S.rotZ, roll,  0.68, dt, 'rz');
    S.rotX = smooth(S.rotX, pitch, 0.76, dt, 'rx');

    /* 4-b. 바람결에 기우는 각도. 잡음을 그대로 각도에 쓰면 덜덜 떠는 것처럼
            보이므로, 여기서도 한 번 더 완만하게 눌러서 더한다. */
    const ge = CFG.gustEase;
    S.jYaw   = smooth(S.jYaw,   (g1 * 0.68 + g2 * 0.32) * CFG.gustYaw   * calm, ge, dt, 'jy1');
    S.jRoll  = smooth(S.jRoll,  (g2 * 0.66 + g1 * 0.34) * CFG.gustRoll  * calm, ge, dt, 'jr');
    S.jPitch = smooth(S.jPitch, (g1 * 0.58 + g2 * 0.42) * CFG.gustPitch * calm, ge, dt, 'jp');

    let rx = S.rotX * flightMotion + S.jPitch;
    // 모바일 사선 줄에서는 표지도 다른 연들처럼 오른쪽이 뒤로 가게 돌려 선다
    let ry = S.rotY + sway * flightMotion + S.jYaw + (lineMode() ? LINE.yaw * S.sp : 0);
    let rz = S.rotZ * flightMotion + S.jRoll + flown.roll;

    /* 5. 호버 */
    hitTest();
    S.scale = smooth(S.scale, (S.hover || S.grab) ? CFG.hoverScale : 1, 0.2, dt, 'sc');

    /* 5-b. 커서가 올라가면 만지는 쪽이 눌리듯 기운다.
            연 한가운데를 0, 가장자리를 ±1 로 보고 그만큼 기울이고 끌어당긴다. */
    /* 손이 닿은 연(맨 앞 연이든 뒤 연이든)이 얼마나 기울지 구해 둔다.
       뒤 연들은 이 값을 받아 칸 수만큼 덜 기운다 (stepTrain). */
    const pressAt = r => {
      const nx = clamp((ptr.x - (r.left + r.width  / 2)) / (r.width  / 2 || 1), -1, 1);
      const ny = clamp((ptr.y - (r.top  + r.height / 2)) / (r.height / 2 || 1), -1, 1);
      // letter.html 의 봉투와 같게 — 손이 닿은 자리가 뒤로 눌려 들어간다.
      // 부호를 뒤집으면 닿은 자리가 앞으로 들린다.
      lean.x  =  nx * kwPx * CFG.touchLean;
      lean.y  =  ny * kwPx * CFG.touchLean * 0.82;
      lean.rx = -ny * CFG.touchTiltX;
      lean.ry =  nx * CFG.touchTiltY;
    };
    lean.src = null;
    if (ptr.on && (S.hover || S.grab)) {
      lean.src = -1;
      pressAt(kite.getBoundingClientRect());
    } else if (ptr.on && S.pick >= 0 && pickRect) {
      lean.src = S.pick;
      pressAt(pickRect);
    }
    // 맨 앞 연은 제가 눌리면 다 기울고, 뒤 연이 눌리면 줄을 타고 덜 기운다
    let tlx = 0, tly = 0, ttx = 0, tty = 0, leanLag = CFG.touchEase;
    if (lean.src !== null) {
      const far = lean.src + 1;
      const w = Math.pow(LINK.lean, far);
      tlx = lean.x * w;  tly = lean.y * w;  ttx = lean.rx * w;  tty = lean.ry * w;
      leanLag += LINK.delay * far;
    }
    S.hx  = smooth(S.hx,  tlx, leanLag, dt, 'hvx');
    S.hy  = smooth(S.hy,  tly, leanLag, dt, 'hvy');
    S.hrx = smooth(S.hrx, ttx, leanLag, dt, 'hvrx');
    S.hry = smooth(S.hry, tty, leanLag, dt, 'hvry');

    // 지금 손이 닿아 있는 연 — 줄을 타고 퍼지는 늦음(delay)을 여기서부터 센다
    if (carGrab) linkSrc = carGrab.i;
    else if (S.grab) linkSrc = -1;
    else if (lean.src !== null) linkSrc = lean.src;

    rx += S.hrx;
    ry += S.hry;

    /* 5-c. 종이 한 장이 바람에 떠는 팔랑임. 바람이 셀수록 더 떤다. */
    const fw = 0.45 + 0.55 * wind;
    const fa = reduce ? 0 : gust(T * CFG.flutRate + 31.7, 61);
    const fb = reduce ? 0 : gust(T * CFG.flutRate * 1.57 + 8.3, 62);
    S.fYaw  = smooth(S.fYaw,  fa * CFG.flutYaw  * fw, 0.10, dt, 'fy');
    S.fRoll = smooth(S.fRoll, fb * CFG.flutRoll * fw, 0.10, dt, 'fr');
    ry += S.fYaw * flightMotion;
    rz += S.fRoll * flightMotion;
    // 끌고 다니면 공기에 밀려 움직이는 쪽으로 얼굴을 돌린다 (trackMotion — 앞 프레임 값)
    if (S.mot) { rx += S.mot.pitch; ry += S.mot.yaw; }

    lightFaces(rx, ry, rz);

    /* 5-b. 펼치면 줄 전체가 화면 가운데 오도록 맨 앞 연이 비켜 준다 */
    // 접혀 있을 때는 꼬리를 생각해 조금 위. 펼치면 그 보정을 되돌리고
    // 줄 전체가 화면 가운데 오도록 맨 앞 연이 비켜 준다
    const half = cars.length * 0.5;
    const up = lift;                                // css 에서 올려 둔 만큼
    recenter(now);                                  // 전체가 한가운데 오도록 보정
    /* 맨 앞 연(책 표지)이 화면 밖으로 나가지 않게 한다.
       펼치면 연은 왼쪽으로 비켜서는데, 중앙 보정(midX)까지 더해지면
       화면을 넘어가 버린다. 넘어가려 하면 한계선에서 멈추고,
       넘친 비율만큼 한 칸 간격도 같이 줄여 줄 전체를 좁게 편다.
       (앞만 당기고 뒤는 그대로 두면 간격이 벌어져 어색하다) */
    // 가운데 보정은 한 걸음씩 '툭' 들어가지 않고 계속 흘러 들어간다
    midX = smooth(midX, midTX, 0.5, dt, 'mx');
    midY = smooth(midY, midTY, 0.5, dt, 'my');
    const fit = fitLine(midX);
    const wantX = fit.wantX;
    /* 좁히는 비율은 펼침보다 먼저 자리를 잡아야 한다. 1.0 초(≈3 초면 수렴)
       로 두면 줄이 다 펴진 뒤에도 19% 가 더 좁혀지면서, 맨 뒤 칸이 150px
       나 되돌아온다 — '훅 나갔다가 제자리를 찾아가는' 게 이것이었다.
       0.3 초면 펼치는 동안(≈2 초)에 이미 다 좁혀져서, 칸들이 처음부터
       제 자리로 곧장 날아간다. */
    squeeze = smooth(squeeze, fit.squeeze, 0.3, dt, 'sqz');
    const line = lineMode();
    stepXe = line ? stepX : stepX * squeeze;
    stepYe = line ? stepY : stepY * squeeze;

    // 모바일 : 표지는 화면 왼쪽 아래의 '맨 앞 자리' 에 서고, 줄은 거기서 오른쪽 위로 간다
    S.cx = smooth(S.cx, (line ? vw * LINE.baseX : wantX * squeeze) * S.sp, 0.32, dt, 'ccx');
    const trainCenterY = line ? vh * LINE.baseY : -stepY * half * squeeze + up + midY * squeeze;
    S.cy = smooth(S.cy, trainCenterY * S.sp,
                  0.32, dt, 'ccy');
    /* 줄을 따라 run 칸만큼 앞으로 나온다. 표지를 옮기면 뒤 연들은 표지에서
       한 칸씩 이어지므로 줄 전체가 같이 다가온다 (카메라가 줄을 타는 것과 같다) */
    /* 실을 풀어 날린 만큼 하늘 위·바람 쪽으로 가서 바람에 날린다 (moveFly).
       깊이(flyZ)만큼 원근에 줄어드니 화면에서 그만큼 움직이도록 배율로 나눠 두었다 */
    const flyX = flown.x, flyY = flown.y;
    const hx = S.x + S.jx + S.cx - run * stepX + flyX, hy = S.y + S.jy + S.cy - run * stepY + flyY;

    const coverDepth = S.z + cameraDepth + flyZ + (line ? run * zStep : 0);

    /* 뒤 연을 끌어내면 줄에 매인 맨 앞 연도 그쪽으로 딸려 온다 (멀수록 덜).
       뒤 연들의 자리를 정하는 hx·hy 에는 넣지 않는다 — 넣으면 뒤 연들이
       줄연 규칙으로 한 번 더 통째로 따라와서 두 번 끌려간다. */
    let tugX = 0, tugY = 0;
    for (let i = 0; i < cars.length; i++) {
      const w = linkPos(-1, i);
      tugX += w * cars[i].dx * cars[i].mag;
      tugY += w * cars[i].dy * cars[i].mag;
    }
    const kiteMag = PERSP / (PERSP - coverDepth);         // 화면 px → 제 깊이의 좌표
    S.gx = smooth(S.gx, tugX / kiteMag, linkLag(-1, linkSrc), dt, 'sgx');
    S.gy = smooth(S.gy, tugY / kiteMag, linkLag(-1, linkSrc), dt, 'sgy');

    kite.style.transform =
      `translate3d(${(hx + S.hx + S.gx).toFixed(2)}px, ${(hy + S.hy + S.gy).toFixed(2)}px, ${coverDepth.toFixed(2)}px) ` +
      `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) ` +
      `scale(${(S.scale * kitePulse).toFixed(4)})`;      // 실을 다 풀면 숨 쉬듯 커졌다 작아진다
    // 표지가 얼마나 빨리 움직였는지 — 끌면 천이 끌리며 펄럭인다 (trackMotion)
    // 실을 풀어 멀어지는 건 손으로 휘두르는 게 아니라 천이 끌려 펄럭일 일이 아니다 (fly 몫은 뺀다)
    trackMotion(S.mot || (S.mot = motionNew()), hx - flyX + S.hx + S.gx, hy - flyY + S.hy + S.gy, rz,
                kwPx * S.scale, now, dt);

    /* 6. 꼬리 */
    const facing = Math.cos(ry * Math.PI / 180) >= 0 ? 1 : -1;
    const dragX  = clamp(-S.vxs / 60 * unit * CFG.tailDrag, -9, 9);
    const dragY  = clamp(-S.vys / 60 * unit * CFG.tailDrag * 0.8, -7, 7);

    if (HAS_TAIL) {
      const grabbed = S.grab && S.grab.kind === 'tail' && S.grab.tip;
      let steps = Math.max(1, Math.min(2, Math.round(dt / 0.0167)));
      while (steps-- > 0) {
        for (let r = 0; r < 3; r++)
          stepRope(ropes[r], r, now, wind, facing, dragX, dragY,
                   grabbed && S.grab.rope === r ? S.grab.node : -1,
                   grabbed ? S.grab.tip : null);
      }
      for (let r = 0; r < 3; r++) drawStrand(ropes[r], r, now);
    }

    /* 7. 줄연 */
    stepTrain(now, T, dt, wind, hx, hy, rx, ry, rz, run);

    /* 8. 종이가 휘는 결. 결이 느리게 흐르므로 두 프레임에 한 번만 다시
          그려도 눈에는 똑같고, 그리는 값은 절반으로 준다. */
    const windLevel = clamp((windGain - 0.45) / 2.15, 0, 1);
    const waveGain = 0.5 + 0.8 * windLevel;
    const power = clothPower(wind, windLevel), flapGust = clothGust(wind);
    if (bendCover) bendCover(clothClock, dt, wind * waveGain, rx, ry, rz, power, flapGust);
    S.bflip = !S.bflip;
    if (!reduce) {
      const drawn = drawTrainMesh && drawTrainMesh(clothClock, power, flapGust);
      // Keep each sheet's projected segments facing forward in strong gusts.
      if (!drawn && S.bflip && (S.sp > 0.02 || PEEK))
        for (const car of cars) {
          if (car.sheet) drawSheet(car.sheet, T, Math.min(2.55, power));
        }
    }

    /* 포스터가 다 받아져 그려지기 시작하면 뒤 연들을 표지 뒤에서 천천히
       꺼낸다. 받아지자마자 툭 튀어나오지 않게 1 초 남짓 걸려 나온다. */
    const postersReady = PEEK && posted && cars.every(({ img, sheet }) =>
      img.complete && (!sheet || !img.naturalWidth || sheet.ready));
    peekIn = smooth(peekIn, postersReady ? 1 : 0, 0.55, dt, 'peek');

    raf = requestAnimationFrame(frame);
  };

  /* 잡기 ----------------------------------------------------------- */
  const centerOf = () => {
    const r = stage.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };

  // 연이 움직이는 동안에도 호버가 어긋나지 않게 매 프레임 직접 짚어본다
  // (브라우저의 enter/leave 는 포인터가 멈춰 있으면 갱신되지 않는다)
  const onMove = e => {
    if (mobileSwipe?.id === e.pointerId) {
      const dx = e.clientX - mobileSwipe.x, dy = e.clientY - mobileSwipe.y;
      if (!mobileSwipe.scrolling && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
        if (Math.abs(dy) < Math.abs(dx)) mobileSwipe = null;
        else {
          mobileSwipe.scrolling = true;
          if (!sky.hasPointerCapture(e.pointerId)) sky.setPointerCapture(e.pointerId);
          S.grab = null;
          carGrab = null;                           // 쥐었던 뒤 연은 제 자리로 돌아간다
          sky.classList.remove('held');
        }
      }
      if (mobileSwipe?.scrolling) {
        // 손가락을 위로 올리면 줄이 앞으로 다가온다 (다음 연이 맨 앞 자리로)
        const step = -(e.clientY - mobileSwipe.lastY) / LINE.perCard;
        runTarget = clamp(runTarget + step, 0, runMax());
        const nowT = performance.now();
        const dtm = Math.max(8, nowT - mobileSwipe.t);
        mobileSwipe.v = mobileSwipe.v * .5 + step / (dtm / 1000) * .5;
        mobileSwipe.t = nowT;
        mobileSwipe.lastY = e.clientY;
        return;
      }
    }
    /* 뒤 연을 쥐고 있으면 그 연이 손을 따라온다. 끈 거리는 화면의 px 이라
       제 깊이의 좌표로 되돌려 준다 (뒤에 있을수록 작게 찍히므로 더 움직여야
       손끝에 붙는다). 옆으로 끈 만큼 돈다 — 맨 앞 연과 같은 비율이다. */
    if (carGrab && e.pointerId === carGrab.id) {
      const c = cars[carGrab.i];
      const m = c.mag || 1;
      carGrab.tx = carGrab.ox + (e.clientX - carGrab.sx) / m;
      carGrab.ty = carGrab.oy + (e.clientY - carGrab.sy) / m;
      carGrab.moved = Math.max(carGrab.moved,
        Math.hypot(e.clientX - carGrab.sx, e.clientY - carGrab.sy));
      const nowT = performance.now();
      const dtm  = Math.max(8, nowT - carGrab.last);
      carGrab.last = nowT;
      const dx = e.clientX - carGrab.px;
      carGrab.px = e.clientX;
      // 실에 매여 있어 끝까지 돌리면 버틴다 — 실제로 돈 만큼만 이웃에 전한다
      const before = c.spin;
      c.spin = tetherTurn(c.spin, dx * CFG.spinPerPx);
      const turned = c.spin - before;
      passSpin(carGrab.i, turned, 0);                 // 이웃 연과 맨 앞 연도 같이 비틀린다
      carGrab.spin = carGrab.spin * 0.7 + turned / (dtm / 1000) * 0.3;
      return;
    }
    if (!S.grab || e.pointerId !== S.grab.id) return;
    S.grab.cx = e.clientX;  S.grab.cy = e.clientY;

    if (S.grab.kind === 'body') {                     // 연을 쥐면 연이 따라온다
      const [cx, cy] = centerOf();
      // 멀리 날아가 있으면 원근에 줄어든 만큼 더 옮겨야 손가락 밑에 붙어 있다
      S.grab.tx = S.grab.bx + ((e.clientX - cx) / zoom - S.grab.offX - S.grab.bx) / flyMag;
      S.grab.ty = S.grab.by + ((e.clientY - cy) / zoom - S.grab.offY - S.grab.by) / flyMag;
    }                                                 // 천을 쥐면 aimTail 이 맡는다

    S.grab.moved = Math.max(S.grab.moved,
      Math.hypot(e.clientX - S.grab.sx, e.clientY - S.grab.sy));

    const nowT = performance.now();
    const dtm  = Math.max(8, nowT - S.grab.last);
    S.grab.last = nowT;
    const dx = e.clientX - S.grab.px;
    S.grab.px = e.clientX;

    const k = S.grab.kind === 'tail' ? CFG.tailSpin : 1;
    // 손끝 그대로 돈다. 펼쳐져 있으면 실에 매여 끝까지는 못 돈다
    const before = S.rotY;
    S.rotY = tetherTurn(S.rotY, dx * CFG.spinPerPx * k);
    const turned = S.rotY - before;
    // 펼쳐져 있으면 뒤 연들도 줄을 타고 같이 비틀린다 (접혀 있을 땐 원래 같이 돈다)
    if (S.open) passSpin(-1, turned, 0);
    const w = turned / (dtm / 1000);                  // 도/초
    S.grab.spin = S.grab.spin * 0.7 + w * 0.3;        // 놓을 때 남길 기세
  };

  const ptr = { x: -1, y: -1, on: false };
  window.addEventListener('pointermove', e => {
    if (!e.isPrimary) return;
    ptr.x = e.clientX;  ptr.y = e.clientY;  ptr.on = true;
    onMove(e);
  }, { passive: true });
  /* 손가락은 움직이기 전엔 pointermove 가 없다. 닿는 순간부터 그 자리가
     눌리듯 기울어야 '만져지는' 느낌이 나므로 누를 때도 자리를 잡는다. */
  window.addEventListener('pointerdown', e => {
    if (!e.isPrimary) return;
    ptr.x = e.clientX;  ptr.y = e.clientY;  ptr.on = true;
  }, { passive: true, capture: true });
  /* 잡히는 곳은 연 그 자체 + 꼬리 천.
     (3D 변환된 요소는 브라우저 히트테스트에 사각지대가 있어 직접 짚는다) */
  const onBody = (x, y) => {
    /* 펼친 연은 납작한 한 장이라 제 모양(비스듬한 사다리꼴)으로 짚는다 — 감싸는
       네모로 짚으면 바로 뒤 첫 포스터의 보이는 자리까지 맨 앞 연이 가져간다.
       접힌 책은 두께가 있고 돌리면 옆면이 보이므로 감싸는 네모로 짚는다. */
    if (S.sp >= 0.9) return inQuad(x, y, quadOf(kite, viewOf(stage)));
    const r = kite.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const onKite = (x, y) => onBody(x, y) || !!tailHit(x, y);
  const hitTest = () => {
    if (!ptr.on) return;
    if (openIdx >= 0) {                              // 설명창이 열려 있으면 쉰다
      S.hover = false;  S.pick = -1;
      sky.classList.remove('over', 'pick');
      return;
    }
    if (carGrab) {                                   // 뒤 연을 쥐고 있는 동안은 그 연만 본다
      S.hover = false;
      S.pick = carGrab.i;
      pickRect = cars[carGrab.i].el.getBoundingClientRect();
    } else {
      S.hover = S.grab ? true : onKite(ptr.x, ptr.y);
      // 모바일에서 줄을 위아래로 훑는 중이면 손가락 밑 연을 만지는 게 아니다
      S.pick  = (S.hover || S.grab || mobileSwipe?.scrolling) ? -1 : carAt(ptr.x, ptr.y);
    }
    sky.classList.toggle('over', S.hover && !S.grab);
    sky.classList.toggle('pick', S.pick >= 0 && !carGrab);
  };

  /* 손가락을 떼면 '커서가 올라가 있는' 상태도 같이 끝난다.
     (마우스와 달리 떼고 나면 화면 위에 남아 있는 손이 없다) */
  const liftTouch = e => {
    if (e.pointerType === 'mouse') return;
    ptr.on = false;
    S.hover = false;  S.pick = -1;
    sky.classList.remove('over', 'pick');
  };

  let mobileSwipe = null;

  sky.addEventListener('wheel', e => {
    if (!S.open || S.grab || carGrab || openIdx >= 0 || e.ctrlKey) return;
    if (!lineMode() && S.sp < 1) return;
    if (e.target.closest('.menu-toggle, .yeon-menu, .info-panel, .page-mode, .work')) return;
    if (menu.querySelector('[aria-expanded="true"]') || !e.deltaY) return;
    e.preventDefault();
    const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh : 1;
    if (lineMode()) {
      runVel = 0;
      runTarget = clamp(runTarget + e.deltaY * units / LINE.perCard, 0, runMax());
      return;
    }
    const delta = clamp(e.deltaY * units, -160, 160);
    targetZoom = clamp(targetZoom * Math.exp(-delta * .0018), 1, 2.4);
  }, { passive: false });

  sky.addEventListener('click', e => {
    if (!menu.querySelector('[aria-expanded="true"]') || openIdx >= 0) return;
    if (e.target.closest('.menu-toggle, .yeon-menu, .info-panel, .page-mode, .work')) return;
    const overMobileMenu = mobileMenu.matches && menuToggle.getAttribute('aria-expanded') === 'true';
    if (!overMobileMenu && (onKite(e.clientX, e.clientY) || carAt(e.clientX, e.clientY) >= 0)) return;
    closeMenuPanel();
  });

  sky.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || S.grab || carGrab || mobileSwipe) return;
    if (openIdx >= 0 || e.target.closest('.menu-toggle, .yeon-menu, .info-panel, .page-mode, .reel')) return;
    if (menuToggle.getAttribute('aria-expanded') === 'true') return;
    if (lineMode() && S.open) {
      runVel = 0;                                   // 미끄러지던 줄은 손이 닿으면 멎는다
      mobileSwipe = { id: e.pointerId, x: e.clientX, y: e.clientY, lastY: e.clientY,
                      t: performance.now(), v: 0, scrolling: false };
    }
    const body = onBody(e.clientX, e.clientY);
    const hit  = body ? null : tailHit(e.clientX, e.clientY);
    if (!body && !hit) {
      const ci = carAt(e.clientX, e.clientY);        // 뒤 연을 눌렀나
      if (ci >= 0) {
        // 톡 누르면 설명창, 쥐고 끌면 맨 앞 연처럼 손을 따라온다
        const c = cars[ci];
        const now = performance.now();
        carGrab = {
          i: ci, id: e.pointerId,
          sx: e.clientX, sy: e.clientY, px: e.clientX,
          ox: c.dx, oy: c.dy, tx: c.dx, ty: c.dy,  // 돌아가던 중에 다시 잡아도 그 자리에서
          spin: 0, last: now, t0: now, moved: 0
        };
        c.vSpin = 0;
        S.pick = ci;
        try { sky.setPointerCapture(e.pointerId); } catch (_) { /* 포인터가 이미 떠난 경우 */ }
        sky.classList.add('held');
        e.preventDefault();
      }
      return;
    }
    e.preventDefault();
    try { sky.setPointerCapture(e.pointerId); } catch (_) { /* 포인터가 이미 떠난 경우 */ }
    sky.classList.add('held');
    const [cx, cy] = centerOf();
    S.grab = {
      id: e.pointerId,
      kind: body ? 'body' : 'tail',
      px: e.clientX,
      cx: e.clientX, cy: e.clientY,
      offX: (e.clientX - cx) / zoom - (S.x + S.jx),
      offY: (e.clientY - cy) / zoom - (S.y + S.jy),
      tx: S.x, ty: S.y,
      bx: S.x + S.jx, by: S.y + S.jy,
      rope: hit ? hit.rope : 0,
      node: hit ? hit.node : 0,
      tip: null, spin: 0, last: performance.now(),
      t0: performance.now(), sx: e.clientX, sy: e.clientY, moved: 0
    };
    S.vRotY = 0;
    hint.classList.add('gone');
  });

  const onUp = e => {
    if (!e.isPrimary) return;
    liftTouch(e);
    const released = e.type === 'pointerup';
    if (mobileSwipe?.id === e.pointerId) {
      const { scrolling, v, t } = mobileSwipe;
      mobileSwipe = null;
      if (scrolling) {
        // 멈췄다 뗀 손가락은 기세가 없다
        runVel = released && performance.now() - t < 90 ? clamp(v, -14, 14) : 0;
        return;
      }
    }
    if (carGrab && e.pointerId === carGrab.id) {     // 쥐었던 뒤 연을 놓는다
      const { i, sx, sy, moved, t0 } = carGrab;
      const c = cars[i];
      c.vSpin = released ? clamp(carGrab.spin, -220, 220) : 0;
      passSpin(i, 0, c.vSpin);                      // 놓을 때의 기세도 줄을 타고 나눈다
      // 손에서 떠난 기세는 조금만 남긴다 (휙 날아가 버리지 않게)
      V['cdx' + i] = (V['cdx' + i] || 0) * 0.45;
      V['cdy' + i] = (V['cdy' + i] || 0) * 0.45;
      carGrab = null;
      sky.classList.remove('held');
      const distance = Math.max(moved, Math.hypot(e.clientX - sx, e.clientY - sy));
      // 뒤표지는 책을 덮는 자리다 — 누르면 줄연이 접힌다
      if (released && distance < 8 && performance.now() - t0 < 450) {
        if (c.bare) toggleTrain();
        else openWork(i);
      }
      return;
    }
    if (!S.grab || e.pointerId !== S.grab.id) return;

    // 끌지 않고 톡 누른 거라면 펼치기 / 접기
    if (released && S.grab.kind === 'body' && S.grab.moved < 7 &&
        performance.now() - S.grab.t0 < 350) toggleTrain();

    const cap = S.grab.kind === 'tail' ? CFG.tailFling : 220;
    S.vRotY = released ? clamp(S.grab.spin, -cap, cap) : 0;
    if (S.open) passSpin(-1, 0, S.vRotY);
    // 손에서 떠난 기세는 조금만 남긴다 (휙 날아가 버리지 않게)
    V.ox = (V.ox || 0) * 0.45;
    V.oy = (V.oy || 0) * 0.45;
    S.grab  = null;
    sky.classList.remove('held');
  };

  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  sky.addEventListener('lostpointercapture', e => {
    // 터치 시작점에서 .sky 로 캡처를 옮길 때도 자식의 이벤트가 올라온다.
    if (e.target === sky) onUp(e);
  });
  sky.addEventListener('dragstart', e => e.preventDefault());

  /* 탭이 가려지면 멈춘다. 배경에서 계속 그리면 브라우저가 메모리를 회수하면서
     페이지를 통째로 다시 불러오는 일이 생긴다. */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      last = 0;                                     // 돌아왔을 때 dt 가 튀지 않게
      raf = requestAnimationFrame(frame);
    }
  });

  window.addEventListener('resize', measure);
  setTimeout(() => hint.classList.add('gone'), 8000);

  /* 개발용 */
  window.__yeon = { S, CFG, CAR, ptr, ropes, PR, cars, calibrate, toCloth, tailHit,
                    turn(d) { S.vRotY = d; },
                    toggle() { toggleTrain(); },
                    carAt, openWork, closeWork, sheets, drawSheet, BEND,
                    get openIdx() { return openIdx; },
                    get fly() { return { fly, flyTarget, flyZ, flyMag }; },
                    get step() { return [stepX, stepY, zHead, zStep, tiltCap]; } };

  measure();
  raf = requestAnimationFrame(frame);
})();
