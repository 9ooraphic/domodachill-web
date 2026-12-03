/* 얼레 3D — 연줄을 감아 두는 파란 플라스틱 회전얼레.

   전시장에 걸린 얼레 사진을 본떠 WebGL 로 직접 빚는다 (그림 파일 없이 숫자로만).
     · 파란 판   : 양옆에 하나씩. 가장자리를 따라 작은 타원 구멍이 빙 둘러 뚫려
                   감긴 노란 실이 비쳐 보이고, 안쪽엔 점선이 한 바퀴 새겨져 있다
     · 하얀 심   : 가운데 크림색 판. 손가락을 넣어 쥐는 물결 모양 큰 구멍과
                   작은 구멍 둘이 뚫려 있어 뒤가 들여다보인다
     · 노란 실   : 두 판 사이에 두툼하게 감겨 옆에서 보인다
     · 줄 고리   : 테두리에 달린 파란 받침과 빨간 고리. 줄이 여기로 풀려 나간다.
                   고리는 실패와 같이 돌지 않고, 연이 있는 쪽으로 돌아선다
     · 감는 손잡이 : 오른쪽 아래, 투명한 받침에 파란 손잡이가 앞으로 튀어나온다.
                   실패와 함께 돈다

   얼레 좌표 : 축이 +z (앞면), 판의 반지름이 1.
   makeReel3D(canvas) → { resize(css 크기), draw({ yaw, pitch, roll, spin, guide }) } 또는 null
     yaw·pitch·roll : 얼레가 기운 각, spin : 실패가 돈 각, guide : 줄 고리가 선 각 (모두 라디안)
     draw() 는 빨간 고리가 캔버스의 어디에 찍혔는지 돌려준다 ({ x, y } : 0 ~ 1) */
(() => {
  const TAU = Math.PI * 2;

  /* 모양 (반지름 1 기준) */
  const R = {
    face:   .25,   // 판 앞면의 깊이 (±)
    plate:  .05,   // 판 두께
    hub:    .62,   // 하얀 심 = 실패 몸통의 반지름
    wound:  .88,   // 감긴 실의 바깥 반지름
    holes:  26,    // 판의 구멍 수
    eyelet: 1.19,  // 빨간 고리가 달린 반지름
    crank:  -.78   // 감는 손잡이가 달린 각 (오른쪽 아래)
  };
  /* 색 (rgb 0 ~ 1, a = 비치는 정도) */
  const C = {
    blue:   [.14, .40, .80, 1],
    cream:  [.93, .90, .83, 1],
    drum:   [.74, .71, .64, 1],
    thread: [.97, .87, .22, 1],
    red:    [.80, .17, .17, 1],
    clear:  [.85, .91, .97, .30]
  };
  const FOV = 30 * Math.PI / 180;
  const DIST = 6.2;          // 카메라에서 얼레까지 — 반지름이 캔버스 절반의 0.6 쯤으로 보인다

  /* 4×4 행렬 (열 우선) */
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    return o;
  };
  const rotX = t => { const c = Math.cos(t), s = Math.sin(t);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const rotY = t => { const c = Math.cos(t), s = Math.sin(t);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotZ = t => { const c = Math.cos(t), s = Math.sin(t);
    return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
  const PROJ = (() => {
    const f = 1 / Math.tan(FOV / 2), near = .5, far = 20, nf = 1 / (near - far);
    return new Float32Array([f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  })();
  // 얼레 좌표의 한 점이 캔버스 어디에 찍히는지 (0 ~ 1)
  const project = (m, x, y, z) => {
    const px = m[0] * x + m[4] * y + m[8] * z + m[12];
    const py = m[1] * x + m[5] * y + m[9] * z + m[13];
    const pz = m[2] * x + m[6] * y + m[10] * z + m[14] - DIST;
    const cx = PROJ[0] * px, cy = PROJ[5] * py, cw = -pz;
    return { x: (cx / cw + 1) / 2, y: (1 - cy / cw) / 2 };
  };

  /* 조각 만들기 — 꼭짓점 하나 = 자리(3) · 법선(3) · uv(2)
     uv : 원판은 (반지름, 각), 원통은 (깊이, 각), 나머지는 쓰지 않는다 */
  const ring = (r0, r1, z, nz, seg = 112, rs = 8) => {
    const v = [];
    const P = (r, t) => [r * Math.cos(t), r * Math.sin(t), z, 0, 0, nz, r, t];
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < rs; j++) {
        const t0 = i / seg * TAU, t1 = (i + 1) / seg * TAU;
        const a = r0 + (r1 - r0) * j / rs, b = r0 + (r1 - r0) * (j + 1) / rs;
        v.push(...P(a, t0), ...P(b, t0), ...P(b, t1), ...P(a, t0), ...P(b, t1), ...P(a, t1));
      }
    return v;
  };
  const tube = (r, z0, z1, out, seg = 112) => {
    const v = [];
    const P = (t, z) => [r * Math.cos(t), r * Math.sin(t), z, out * Math.cos(t), out * Math.sin(t), 0, z, t];
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * TAU, t1 = (i + 1) / seg * TAU;
      v.push(...P(t0, z0), ...P(t1, z0), ...P(t1, z1), ...P(t0, z0), ...P(t1, z1), ...P(t0, z1));
    }
    return v;
  };
  // 옆모습 [반지름, 깊이] 를 (ox, oy) 에 선 축 둘레로 돌려 빚는다
  const lathe = (prof, ox = 0, oy = 0, seg = 28) => {
    const nrm = prof.map((p, k) => {
      const a = prof[Math.max(0, k - 1)], b = prof[Math.min(prof.length - 1, k + 1)];
      const dr = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dr, dz) || 1;
      return [dz / l, -dr / l];
    });
    const v = [];
    const P = (t, k) => {
      const [r, z] = prof[k], [nr, nz] = nrm[k];
      return [ox + r * Math.cos(t), oy + r * Math.sin(t), z, nr * Math.cos(t), nr * Math.sin(t), nz, 0, 0];
    };
    for (let i = 0; i < seg; i++)
      for (let k = 0; k < prof.length - 1; k++) {
        const t0 = i / seg * TAU, t1 = (i + 1) / seg * TAU;
        v.push(...P(t0, k), ...P(t1, k), ...P(t1, k + 1), ...P(t0, k), ...P(t1, k + 1), ...P(t0, k + 1));
      }
    return v;
  };
  // 상자 : 각 a 로 뻗은 반지름 방향(u)·둘레 방향(v)·깊이(z) 에 맞춘다
  const box = (a, r, z, hu, hv, hz) => {
    const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
    const cx = ux * r, cy = uy * r;
    const P = (su, sv, sz) => [cx + ux * su * hu + vx * sv * hv, cy + uy * su * hu + vy * sv * hv, z + sz * hz];
    const v = [];
    const face = (n, a0, a1, a2, a3) => {
      for (const p of [a0, a1, a2, a0, a2, a3]) v.push(...p, ...n, 0, 0);
    };
    face([ux, uy, 0],   P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1));
    face([-ux, -uy, 0], P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1));
    face([vx, vy, 0],   P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1));
    face([-vx, -vy, 0], P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1));
    face([0, 0, 1],     P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1));
    face([0, 0, -1],    P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1));
    return v;
  };
  // 고리 (축은 z) — 빨간 줄 고리
  const torus = (cx, cy, z, big, small, seg = 24, side = 10) => {
    const v = [];
    const P = (i, j) => {
      const t = i / seg * TAU, s = j / side * TAU;
      const nx = Math.cos(s) * Math.cos(t), ny = Math.cos(s) * Math.sin(t), nz = Math.sin(s);
      return [cx + (big + small * Math.cos(s)) * Math.cos(t), cy + (big + small * Math.cos(s)) * Math.sin(t),
              z + small * nz, nx, ny, nz, 0, 0];
    };
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < side; j++)
        v.push(...P(i, j), ...P(i + 1, j), ...P(i + 1, j + 1), ...P(i, j), ...P(i + 1, j + 1), ...P(i, j + 1));
    return v;
  };

  const VS = `
    attribute vec3 aP; attribute vec3 aN; attribute vec2 aUV;
    uniform mat4 uModel, uProj;
    varying vec3 vN, vP; varying vec2 vUV;
    void main() {
      vec4 p = uModel * vec4(aP, 1.);
      p.z -= ${DIST.toFixed(2)};
      vP = p.xyz;
      vN = (uModel * vec4(aN, 0.)).xyz;
      vUV = aUV;
      gl_Position = uProj * p;
    }`;
  /* kind : 0 그냥 칠한 것, 1 파란 판 (구멍·점선), 2 실, 3 하얀 심 (쥐는 구멍),
            5 투명 플라스틱 */
  const FS = `
    precision mediump float;
    varying vec3 vN, vP; varying vec2 vUV;
    uniform vec4 uColor; uniform float uKind;
    const vec3 L = vec3(-.3, .55, .8);
    float capsule(vec2 p, vec2 a, vec2 b, float r) {
      vec2 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
      return length(pa - ba * h) - r;
    }
    float oval(vec2 p, vec2 c, vec2 rr, float ang) {
      vec2 q = p - c;
      float cs = cos(ang), sn = sin(ang);
      q = vec2(cs * q.x + sn * q.y, -sn * q.x + cs * q.y);
      return (length(q / rr) - 1.) * min(rr.x, rr.y);
    }
    // 하얀 심에 뚫린 구멍 (음수면 구멍 안) — 손가락이 들어가는 물결 모양 큰 구멍과 작은 구멍 둘
    float grip(vec2 p) {
      vec2 a = vec2(-.36, .25), b = vec2(.13, .05);
      vec2 dir = normalize(b - a), nrm = vec2(-dir.y, dir.x);
      float d = capsule(p, a, b, .115);
      float s = dot(p - a, dir), up = dot(p - a, nrm);
      d += step(0., up) * .028 * sin(s * 27. + 1.2) * smoothstep(-.05, .1, s) * (1. - smoothstep(.45, .55, s));
      d = min(d, oval(p, vec2(.28, .07), vec2(.055, .085), .35));
      d = min(d, oval(p, vec2(.0, -.33), vec2(.175, .11), -.22));
      return d;
    }
    void main() {
      vec3 n = normalize(vN);
      if (!gl_FrontFacing) n = -n;
      vec3 V = normalize(-vP), l = normalize(L), H = normalize(l + V);
      float dif = max(dot(n, l), 0.);
      float spec = pow(max(dot(n, H), 0.), 36.);
      float fres = pow(1. - abs(dot(n, V)), 2.);
      vec3 col = uColor.rgb;
      float a = uColor.a, shine = .35;
      if (uKind > .5 && uKind < 1.5) {
        // 파란 판 : 작은 타원 구멍이 빙 둘러 있고, 안쪽에 점선이 한 바퀴
        float r = vUV.x;
        float cell = fract(vUV.y / 6.2831853 * ${R.holes.toFixed(1)}) - .5;
        float arc = cell * 6.2831853 * r / ${R.holes.toFixed(1)};
        float e = length(vec2((r - .8) / .052, arc / .03));
        if (e < 1.) discard;
        col *= mix(.62, 1., smoothstep(1., 1.45, e));           // 구멍 둘레의 그늘
        float dash = step(.42, fract(vUV.y / 6.2831853 * 80.));
        col *= 1. - .38 * dash * (1. - smoothstep(.003, .008, abs(r - .675)));
        col *= 1. + .18 * smoothstep(.955, .995, r);             // 바깥 테 모서리가 빛을 받는다
      } else if (uKind > 1.5 && uKind < 2.5) {
        // 실 : 둘레로 감긴 가는 결
        float wind = sin(vUV.x * 230. + vUV.y * 2.) * .5 + .5;
        float twist = sin(vUV.y * 150. - vUV.x * 70.) * .5 + .5;
        col *= .88 + .08 * wind + .07 * twist;
        shine = .18;
      } else if (uKind > 2.5 && uKind < 3.5) {
        vec2 p = vUV.x * vec2(cos(vUV.y), sin(vUV.y));
        float d = grip(p);
        if (d < 0.) discard;
        col *= mix(.72, 1., smoothstep(0., .022, d));           // 구멍 가장자리의 두께
        col *= 1. - .06 * smoothstep(.5, .62, vUV.x);            // 테두리 쪽 살짝 그늘
        shine = .25;
      }
      vec3 lit = col * (.5 + .58 * dif) + spec * shine;
      if (uKind > 4.5) {
        lit = col * (.6 + .4 * dif) + spec * .8 + fres * .3;
        a = min(1., a + fres * .4);
      }
      gl_FragColor = vec4(lit * a, a);
    }`;

  window.makeReel3D = canvas => {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) return null;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const loc = {
      aP: gl.getAttribLocation(prog, 'aP'), aN: gl.getAttribLocation(prog, 'aN'),
      aUV: gl.getAttribLocation(prog, 'aUV'),
      uModel: gl.getUniformLocation(prog, 'uModel'), uProj: gl.getUniformLocation(prog, 'uProj'),
      uColor: gl.getUniformLocation(prog, 'uColor'), uKind: gl.getUniformLocation(prog, 'uKind')
    };
    const part = (verts, kind, color) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      return { buf, count: verts.length / 8, kind, color };
    };
    const F = R.face, Pt = R.plate, ca = R.crank;
    // 실패 (같이 돈다)
    const spool = [
      part(ring(R.hub, 1, F, 1), 1, C.blue),                       // 앞 판
      part(ring(R.wound - .02, 1, F - Pt, -1), 1, C.blue),         // 앞 판 안쪽 면 (옆에서 보인다)
      part(tube(1, F - Pt, F, 1), 0, C.blue),                      // 앞 판 테두리
      part(ring(R.hub, 1, -F, -1), 1, C.blue),                     // 뒤 판
      part(ring(R.wound - .02, 1, -F + Pt, 1), 1, C.blue),
      part(tube(1, -F, -F + Pt, 1), 0, C.blue),
      part(tube(R.wound, -F + Pt, F - Pt, 1), 2, C.thread),        // 감긴 실
      part(ring(R.hub, R.wound, F - Pt - .002, 1), 2, C.thread),   // 구멍으로 비치는 실
      part(ring(R.hub, R.wound, -F + Pt + .002, -1), 2, C.thread),
      part(tube(R.hub, -F, F, -1), 0, C.drum),                     // 심 안쪽 벽 (구멍으로 보인다)
      part(ring(0, R.hub, F + .003, 1), 3, C.cream),               // 하얀 심 앞
      part(ring(0, R.hub, -F - .003, -1), 3, C.cream),             // 하얀 심 뒤
      part(lathe([[.001, F + .02], [.06, F + .02], [.06, F + .3], [.084, F + .33], [.092, F + .39],
                  [.08, F + .44], [.044, F + .47], [.001, F + .475]],
                 Math.cos(ca) * .92, Math.sin(ca) * .92), 0, C.blue)   // 감는 손잡이
    ];
    const spoolClear = [part(box(ca, .9, F + .03, .12, .1, .03), 5, C.clear)];   // 손잡이 받침
    // 줄 고리 (돌지 않는다 — 0 각에 만들어 두고 guide 만큼 돌려 세운다)
    const guide = [
      part(box(0, 1.06, F - .07, .1, .065, .06), 0, C.blue),
      part(box(0, 1.15, F - .07, .04, .035, .035), 0, C.blue),
      part(torus(R.eyelet, 0, F - .07, .05, .017), 0, C.red)
    ];

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(loc.uProj, false, PROJ);
    gl.enableVertexAttribArray(loc.aP);
    gl.enableVertexAttribArray(loc.aN);
    gl.enableVertexAttribArray(loc.aUV);

    const drawPart = (p, model) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, p.buf);
      gl.vertexAttribPointer(loc.aP, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(loc.aN, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(loc.aUV, 2, gl.FLOAT, false, 32, 24);
      gl.uniformMatrix4fv(loc.uModel, false, model);
      gl.uniform4fv(loc.uColor, p.color);
      gl.uniform1f(loc.uKind, p.kind);
      gl.drawArrays(gl.TRIANGLES, 0, p.count);
    };

    let size = 0;
    return {
      resize(css) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const px = Math.round(css * dpr);
        if (px === size) return;
        size = px;
        canvas.width = canvas.height = px;
      },
      draw({ yaw = 0, pitch = 0, roll = 0, spin = 0, guide: g = 0 }) {
        const body = mul(mul(rotZ(roll), rotY(yaw)), rotX(pitch));
        const guideM = mul(body, rotZ(g));
        const eye = project(guideM, R.eyelet, 0, F - .07);
        if (!size || gl.isContextLost()) return eye;
        gl.viewport(0, 0, size, size);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const spoolM = mul(body, rotZ(spin));
        gl.depthMask(true);
        for (const p of spool) drawPart(p, spoolM);
        for (const p of guide) drawPart(p, guideM);
        // 투명한 받침은 깊이를 남기지 않고 맨 나중에
        gl.depthMask(false);
        for (const p of spoolClear) drawPart(p, spoolM);
        gl.depthMask(true);
        return eye;
      }
    };
  };
})();
