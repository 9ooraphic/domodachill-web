/* 얼레 3D — 연줄을 감아 두는 플라스틱 회전얼레.

   사진 속 회전얼레를 본떠 WebGL 로 직접 빚는다 (그림 파일 없이 숫자로만).
     · 양옆 판 : 비치는 청록 플라스틱. 가장자리를 따라 길쭉한 구멍이 빙 둘러 뚫려 있다
     · 실     : 판 사이에 노란 실이 감겨 있고, 안쪽 판 가까이에 초록 실이 한 겹 있다
     · 몸통   : 가운데는 하얀 플라스틱 심
     · 손잡이 : 축에서 민트색 손잡이가 앞으로 튀어나온다. 얼레가 돌아도 손잡이는 안 돈다

   얼레 좌표 : 축이 +z (손잡이 쪽), 판의 반지름이 1.
   makeReel3D(canvas) → { resize(css 크기), draw({ yaw, pitch, roll, spin }) } 또는 null
     yaw·pitch·roll : 얼레가 기운 각 (라디안), spin : 실패가 축 둘레로 돈 각 (라디안) */
(() => {
  const TAU = Math.PI * 2;

  /* 모양 (반지름 1 기준) */
  const R = {
    face:  .30,   // 판이 놓인 깊이 (±)
    lip:   .035,  // 판 두께의 절반 — 가장자리 띠의 폭
    open:  .58,   // 앞 판 가운데 뚫린 구멍 = 실패 몸통의 반지름
    wound: .77,   // 감긴 실의 바깥 반지름
    green: -.17,  // 이보다 안쪽(뒤 판 쪽) 실은 초록
    core:  -.06,  // 하얀 심이 놓인 깊이
    holes: 26     // 판에 뚫린 구멍 수
  };
  /* 색 (rgb 0 ~ 1, a = 비치는 정도) */
  const C = {
    plate:  [.30, .86, .83, .52],
    thread: [.97, .88, .24, 1],
    green:  [.33, .83, .45, 1],
    core:   [.95, .96, .97, 1],
    grip:   [.63, .91, .81, 1]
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
  const persp = (fov, near, far) => {
    const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return new Float32Array([f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  };

  /* 조각 만들기 — 꼭짓점 하나 = 자리(3) · 법선(3) · uv(2)
     uv : 원판은 (반지름, 각), 원통은 (깊이, 각) */
  const ring = (r0, r1, z, nz, seg = 104, rs = 8) => {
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
  const tube = (r, z0, z1, out, seg = 104) => {
    const v = [];
    const P = (t, z) => [r * Math.cos(t), r * Math.sin(t), z, out * Math.cos(t), out * Math.sin(t), 0, z, t];
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * TAU, t1 = (i + 1) / seg * TAU;
      v.push(...P(t0, z0), ...P(t1, z0), ...P(t1, z1), ...P(t0, z0), ...P(t1, z1), ...P(t0, z1));
    }
    return v;
  };
  // 옆모습 [반지름, 깊이] 를 축 둘레로 돌려 빚는다 (손잡이)
  const lathe = (prof, seg = 48) => {
    const nrm = prof.map((p, k) => {
      const a = prof[Math.max(0, k - 1)], b = prof[Math.min(prof.length - 1, k + 1)];
      const dr = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dr, dz) || 1;
      return [dz / l, -dr / l];
    });
    const v = [];
    const P = (t, k) => {
      const [r, z] = prof[k], [nr, nz] = nrm[k];
      return [r * Math.cos(t), r * Math.sin(t), z, nr * Math.cos(t), nr * Math.sin(t), nz, z, t];
    };
    for (let i = 0; i < seg; i++)
      for (let k = 0; k < prof.length - 1; k++) {
        const t0 = i / seg * TAU, t1 = (i + 1) / seg * TAU;
        v.push(...P(t0, k), ...P(t1, k), ...P(t1, k + 1), ...P(t0, k), ...P(t1, k + 1), ...P(t0, k + 1));
      }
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
  /* kind : 0 손잡이, 1 판(구멍), 2 실, 3 하얀 심, 4 판 가장자리 띠 */
  const FS = `
    precision mediump float;
    varying vec3 vN, vP; varying vec2 vUV;
    uniform vec4 uColor; uniform float uKind;
    const vec3 L = vec3(-.42, .66, .62);
    void main() {
      vec3 n = normalize(vN);
      if (!gl_FrontFacing) n = -n;
      vec3 V = normalize(-vP), l = normalize(L), H = normalize(l + V);
      float dif = max(dot(n, l), 0.);
      float spec = pow(max(dot(n, H), 0.), 42.);
      float fres = pow(1. - abs(dot(n, V)), 2.);
      vec3 col = uColor.rgb;
      float a = uColor.a;
      if (uKind > .5 && uKind < 1.5) {
        /* 판 : 가장자리를 따라 길쭉한 구멍이 빙 둘러 있다. 구멍 둘레와
           판의 안팎 테두리는 플라스틱이 두꺼워 더 진하고 밝게 비친다 */
        float r = vUV.x;
        float cell = fract(vUV.y / 6.2831853 * ${R.holes.toFixed(1)}) - .5;
        float arc = cell * 6.2831853 * r / ${R.holes.toFixed(1)};
        float e = length(vec2((r - .815) / .1, arc / .043));
        float hole = 1. - smoothstep(.92, 1.04, e);
        float edge = smoothstep(.96, 1.06, e) * (1. - smoothstep(1.12, 1.5, e));
        float rim = smoothstep(.95, .99, r) + 1. - smoothstep(${(R.open + .005).toFixed(3)}, ${(R.open + .04).toFixed(3)}, r);
        float thick = clamp(edge * .9 + rim * .6, 0., 1.);
        a = mix(a, .88, thick);
        col = mix(col, col * 1.18 + .06, thick);
        a *= 1. - hole;
        if (a < .02) discard;
      } else if (uKind > 1.5 && uKind < 2.5) {
        // 실 : 둘레로 감긴 가는 결과, 꼬인 실이 비스듬히 반짝이는 결
        float wind = sin(vUV.x * 210. + vUV.y * 2.) * .5 + .5;
        float twist = sin(vUV.y * 140. - vUV.x * 60.) * .5 + .5;
        col *= .9 + .08 * wind + .06 * twist;
      } else if (uKind > 2.5 && uKind < 3.5) {
        // 하얀 심 : 축 둘레로 얕은 홈 하나
        col *= 1. - .07 * (1. - smoothstep(0., .035, abs(vUV.x - .3)));
      }
      vec3 lit = col * (.52 + .55 * dif) + spec * (uKind < .5 || uKind > 3.5 || (uKind > .5 && uKind < 1.5) ? .55 : .22);
      if ((uKind > .5 && uKind < 1.5) || uKind > 3.5) {
        lit += fres * .22;
        a = min(1., a + fres * .3);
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
    const part = (verts, kind, color, spool, z = 0) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      return { buf, count: verts.length / 8, kind, color, spool, z };
    };
    const F = R.face, Lp = R.lip;
    // 안 비치는 것 (먼저 그린다)
    const solid = [
      part(tube(R.wound, -F + Lp, F - Lp, 1), 2, C.thread, true),
      part(tube(R.wound + .002, -F + Lp, R.green, 1), 2, C.green, true),
      part(ring(R.open, R.wound, F - Lp, 1), 2, C.thread, true),
      part(ring(R.open, R.wound, -F + Lp, -1), 2, C.green, true),
      part(tube(R.open, R.core, F - Lp, -1), 3, C.core, true),
      part(ring(0, R.open, R.core, 1), 3, C.core, true),
      part(lathe([[.001, R.core], [.17, R.core], [.17, .02], [.12, .06], [.12, .64], [.15, .68],
                  [.22, .74], [.27, .81], [.285, .89], [.27, .97], [.22, 1.03], [.13, 1.07],
                  [.001, 1.09]]), 0, C.grip, false)
    ];
    // 비치는 판 두 장 (멀리 있는 것부터 그린다)
    const plate = z => [
      part(ring(z > 0 ? R.open : 0, 1, z, z > 0 ? 1 : -1), 1, C.plate, true, z),
      part(tube(1, z - Lp, z + Lp, 1), 4, C.plate, true, z)
    ];
    const plates = [plate(F), plate(-F)];

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(loc.uProj, false, persp(FOV, .5, 20));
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
      draw({ yaw = 0, pitch = 0, roll = 0, spin = 0 }) {
        if (!size || gl.isContextLost()) return;
        gl.viewport(0, 0, size, size);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const body = mul(mul(rotZ(roll), rotY(yaw)), rotX(pitch));
        const spool = mul(body, rotZ(spin));
        gl.disable(gl.CULL_FACE);
        gl.depthMask(true);
        for (const p of solid) drawPart(p, p.spool ? spool : body);
        // 판은 비치므로 깊이를 남기지 않고, 카메라에서 먼 판부터 그린다
        gl.depthMask(false);
        const zOf = z => body[10] * z;                       // 판 가운데가 카메라 쪽으로 나온 정도
        const order = zOf(R.face) < zOf(-R.face) ? [0, 1] : [1, 0];
        for (const k of order) for (const p of plates[k]) drawPart(p, spool);
        gl.depthMask(true);
      }
    };
  };
})();
