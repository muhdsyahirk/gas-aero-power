/* Gas & Aero Power: 3D gas turbine for the hero.

   The whole machine is built here in code with three.js (assets/js/vendor),
   so there are no model files to download. main.js loads this module after
   the page has finished loading. Until then, and on devices that ask for
   reduced motion, the still image assets/img/turbine-3d.webp is shown. That
   image is rendered from this same scene, so the swap is invisible.

   Layout: the shaft runs along X (inlet on the left, exhaust on the right).
   Angles around the shaft are measured from +Z (towards the viewer) to +Y (up).
   The casing quarter between those two directions is cut away. */

import * as THREE from './vendor/three.module.min.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.min(1, Math.max(0, t));
const smooth = t => t * t * (3 - 2 * t);
const smoothstep = (a, b, x) => smooth(clamp01((x - a) / (b - a)));

/* ---------- gas path ---------- */

const C0 = -3.55, C1 = -0.05;   // compressor
const T0 = 1.85, T1 = 3.45;     // turbine
const E1 = 5.55;                // exhaust end

const ct = x => clamp01((x - C0) / (C1 - C0));
const tt = x => clamp01((x - T0) / (T1 - T0));
const compHub = x => lerp(0.62, 0.98, smooth(ct(x)));
const compTip = x => lerp(1.52, 1.14, ct(x));
const turbHub = x => lerp(1.0, 0.96, tt(x));
const turbTip = x => lerp(1.34, 1.8, tt(x));
const exhInner = x => lerp(1.83, 2.12, clamp01((x - T1) / (E1 - T1)));
const coneR = x => { // exhaust tail cone
  const pts = [[3.45, 0.96], [4.3, 0.92], [4.95, 0.72], [5.3, 0.46], [5.5, 0.16]];
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, r0] = pts[i - 1], [x1, r1] = pts[i];
    return lerp(r0, r1, (x - x0) / (x1 - x0));
  }
  return 0.1;
};

/* outside of the casing, used for the horizontal joint flange */
const outerAt = x => {
  if (x < C1) return compTip(x) + 0.2;
  if (x < 0) return 1.46;
  if (x < 0.74) return lerp(1.3, 2.08, x / 0.74);
  if (x < T0) return 2.08;
  if (x < T1) return lerp(2.08, 2.16, tt(x));
  return exhInner(x) + 0.2;
};

/* the cut-away quarter, from +Z (0) to +Y (pi/2) */
const CUT0 = 0, CUT1 = Math.PI / 2;
const norm = a => ((a % TAU) + TAU) % TAU;
const inCut = (a, margin = 0) => { a = norm(a); return a < CUT1 + margin || a > TAU - margin; };

/* ---------- geometry helpers ---------- */

/* Flip any triangle whose winding disagrees with its vertex normals. */
function orientFaces(g) {
  const p = g.attributes.position.array, nn = g.attributes.normal.array, ix = g.index.array;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const sx = nn[a] + nn[b] + nn[c], sy = nn[a + 1] + nn[b + 1] + nn[c + 1], sz = nn[a + 2] + nn[b + 2] + nn[c + 2];
    if (fx * sx + fy * sy + fz * sz < 0) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
  }
  return g;
}

function dedupe(profile) {
  const out = [];
  for (const p of profile) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5) out.push(p);
  }
  const f = out[0], l = out[out.length - 1];
  if (out.length > 1 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-5) out.pop();
  return out;
}

/* Revolve a closed profile [[x, r], ...] around the shaft from angle a0 to a1.
   Corners sharper than `crease` degrees stay sharp; gentler ones are smoothed. */
function revolve(profile, a0 = 0, a1 = TAU, seg = 96, crease = 38, shade = false) {
  profile = dedupe(profile);
  const n = profile.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x1, r1] = profile[i], [x2, r2] = profile[(i + 1) % n];
    area += x1 * r2 - x2 * r1;
  }
  const sgn = area > 0 ? 1 : -1;
  const en = [];
  for (let i = 0; i < n; i++) {
    const [x1, r1] = profile[i], [x2, r2] = profile[(i + 1) % n];
    const l = Math.hypot(x2 - x1, r2 - r1) || 1;
    en.push([sgn * (r2 - r1) / l, -sgn * (x2 - x1) / l]); // outward (nx, nr)
  }
  const cosC = Math.cos(crease * Math.PI / 180);
  const vn = (i, e) => {
    const p = en[(i - 1 + n) % n], q = en[i % n];
    if (p[0] * q[0] + p[1] * q[1] >= cosC) {
      const sx = p[0] + q[0], sr = p[1] + q[1], l = Math.hypot(sx, sr) || 1;
      return [sx / l, sr / l];
    }
    return en[e];
  };
  const pos = [], nor = [], col = [], idx = [], cols = seg + 1;
  for (let e = 0; e < n; e++) {
    const i1 = (e + 1) % n, base = pos.length / 3;
    for (const [[x, r], [nx, nr]] of [[profile[e], vn(e, e)], [profile[i1], vn(i1, e)]]) {
      for (let s = 0; s <= seg; s++) {
        const a = a0 + (a1 - a0) * s / seg, sa = Math.sin(a), ca = Math.cos(a);
        pos.push(x, r * sa, r * ca);
        nor.push(nx, nr * sa, nr * ca);
        if (shade) { const k = nr < -0.35 ? 0.42 : 1; col.push(k, k, k); }
      }
    }
    for (let s = 0; s < seg; s++) {
      const a = base + s, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (shade) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return orientFaces(g);
}

/* Flat face that closes a revolved profile at angle a. `side` = +1 when
   the open space is at larger angles, -1 when it is at smaller ones. */
function capFace(profile, a, side) {
  profile = dedupe(profile);
  const tris = THREE.ShapeUtils.triangulateShape(profile.map(([x, r]) => new THREE.Vector2(x, r)), []);
  const sa = Math.sin(a), ca = Math.cos(a);
  const ny = side * ca, nz = -side * sa;
  const pos = [], nor = [], idx = [];
  for (const [x, r] of profile) { pos.push(x, r * sa, r * ca); nor.push(0, ny, nz); }
  for (const t of tris) idx.push(t[0], t[1], t[2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return orientFaces(g);
}

/* Profile of a casing section between xa and xb, with bolting flanges. */
function shellProfile(xa, xb, inner, outer, { flangeA = true, flangeB = true, fw = 0.09, fh = 0.12, steps = 14 } = {}) {
  const pts = [];
  for (let k = 0; k <= steps; k++) { const x = lerp(xa, xb, k / steps); pts.push([x, inner(x)]); }
  const oa = flangeA ? xa + fw : xa, ob = flangeB ? xb - fw : xb;
  if (flangeB) pts.push([xb, outer(xb) + fh], [ob, outer(xb) + fh]);
  for (let k = steps; k >= 0; k--) { const x = lerp(oa, ob, k / steps); pts.push([x, outer(x)]); }
  if (flangeA) pts.push([oa, outer(xa) + fh], [xa, outer(xa) + fh]);
  else pts.push([xa, outer(xa)]);
  return pts;
}

/* Airfoil blade, chord along X (-0.5..0.5), span along Y (0..1). */
function bladeGeometry({ camber = 0.05, thick = 0.07, twist = 20, taper = 0.85, sections = 5, k = 8 } = {}) {
  const up = [], lo = [];
  for (let i = 0; i <= k; i++) {
    const c = (1 - Math.cos(Math.PI * i / k)) / 2;
    const yc = camber * 4 * c * (1 - c);
    const yt = 5 * thick * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
    up.push([c - 0.5, yc + yt]);
    lo.push([c - 0.5, yc - yt]);
  }
  const loop = [...up.slice().reverse(), ...lo.slice(1, -1)];
  const L = loop.length, pos = [], idx = [];
  const ring = s => {
    const tw = twist * (s - 0.5) * Math.PI / 180, sc = lerp(1, taper, s), cs = Math.cos(tw), sn = Math.sin(tw);
    return loop.map(([x, z]) => [(x * cs - z * sn) * sc, s, (x * sn + z * cs) * sc]);
  };
  for (let j = 0; j < sections; j++) for (const p of ring(j / (sections - 1))) pos.push(...p);
  for (let j = 0; j < sections - 1; j++) for (let i = 0; i < L; i++) {
    const a = j * L + i, b = j * L + (i + 1) % L, c = a + L, d = b + L;
    idx.push(a, b, c, b, d, c);
  }
  const base = pos.length / 3; // separate tip cap so its normals stay flat
  for (const p of ring(1)) pos.push(...p);
  for (const t of THREE.ShapeUtils.triangulateShape(ring(1).map(([x, , z]) => new THREE.Vector2(x, z)), [])) {
    idx.push(base + t[0], base + t[2], base + t[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();
const at = (x, r, a) => new THREE.Vector3(x, r * Math.sin(a), r * Math.cos(a));

/* One instanced mesh holding every blade of the given rows. */
function bladeRings(geo, mat, rows, skipCut = false) {
  const list = [];
  for (const row of rows) for (let i = 0; i < row.n; i++) {
    const a = (i + (row.phase || 0)) / row.n * TAU;
    if (skipCut && inCut(a, row.margin ?? 0.05)) continue;
    list.push([row, a]);
  }
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach(([row, a], i) => {
    _qa.setFromAxisAngle(X, Math.PI / 2 - a);
    _qb.setFromAxisAngle(Y, row.stagger);
    _q.multiplyQuaternions(_qa, _qb);
    _p.set(row.x, row.r0 * Math.sin(a), row.r0 * Math.cos(a));
    _s.set(row.chord, row.span, row.chord);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/* Instanced cylinders between pairs of points. */
function rods(geo, mat, list, { radial = true } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach(([p0, p1, r], i) => {
    _d.subVectors(p1, p0);
    const len = _d.length();
    _q.setFromUnitVectors(Y, _d.normalize());
    _p.addVectors(p0, p1).multiplyScalar(0.5);
    _s.set(radial ? r : 1, len, radial ? r : 1);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
  });
  return mesh;
}

/* ---------- materials ---------- */

function materials() {
  const std = o => new THREE.MeshStandardMaterial(o);
  return {
    casing: std({ color: 0xb3bdc8, metalness: 0.55, roughness: 0.42 }),
    cut: std({ color: 0xdfe9f4, metalness: 0.25, roughness: 0.55 }),
    inner: std({ color: 0x7e8c9d, metalness: 0.7, roughness: 0.45 }),
    steel: std({ color: 0xcfd7e0, metalness: 1, roughness: 0.24 }),
    blade: std({ color: 0xe3e9f0, metalness: 1, roughness: 0.2, side: THREE.DoubleSide }),
    stator: std({ color: 0xaeb9c6, metalness: 1, roughness: 0.3, side: THREE.DoubleSide }),
    bucket: std({ color: 0xd9b27a, metalness: 1, roughness: 0.28, side: THREE.DoubleSide }),
    nozzle: std({ color: 0xbf9561, metalness: 1, roughness: 0.34, side: THREE.DoubleSide }),
    liner: std({ color: 0xc9c4bc, metalness: 0.9, roughness: 0.36, emissive: 0xff6a2a, emissiveIntensity: 0.07 }),
    can: std({ color: 0x9fadbd, metalness: 0.65, roughness: 0.38 }),
    bolt: std({ color: 0x7f8c9b, metalness: 0.9, roughness: 0.35 }),
    pipe: std({ color: 0xbcc6d1, metalness: 1, roughness: 0.28 }),
    base: std({ color: 0x31476a, metalness: 0.4, roughness: 0.55 }),
    shell: std({ color: 0xb3bdc8, metalness: 0.55, roughness: 0.42, vertexColors: true }),
    hotShell: std({ color: 0xa3abb4, metalness: 0.6, roughness: 0.46, vertexColors: true }),
    innerShell: std({ color: 0x7e8c9d, metalness: 0.7, roughness: 0.45, vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  };
}

/* Soft studio reflections, tinted to sit on the navy page. */
function studio(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0d2140, side: THREE.BackSide })));
  const panel = (w, h, hex, k, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(22, 7, 0xffffff, 3.2, [0, 16, 3]);      // overhead softbox
  panel(8, 10, 0xffffff, 2.2, [-16, 5, 12]);    // key, front left
  panel(10, 8, 0x8ec1f2, 2.6, [16, 4, -10]);    // cool rim, back right
  panel(30, 4, 0x2b5288, 1.2, [0, -12, 8]);     // floor bounce
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  return tex;
}

/* ---------- the machine ---------- */

function buildTurbine(M) {
  const machine = new THREE.Group();
  const rotor = new THREE.Group();
  machine.add(rotor);

  const solid = (geo, mat, parent = machine, shadows = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = shadows;
    parent.add(m);
    return m;
  };
  /* casing part with the front-top quarter removed and its cut faces filled */
  const cutShell = (profile, mat = M.shell) => {
    solid(revolve(profile, CUT1, TAU, 96, 38, true), mat);
    solid(capFace(profile, CUT1, -1), M.cut);
    solid(capFace(profile, TAU, 1), M.cut);
  };

  /* --- rotor: shaft, coupling, drum --- */
  solid(revolve([[-5.95, 0.02], [-5.95, 0.24], [-5.62, 0.24], [-5.62, 0.62], [-5.48, 0.62], [-5.48, 0.28], [-4.55, 0.28], [-4.55, 0.02]], 0, TAU, 64), M.steel, rotor);
  const drum = [[-3.62, 0.25], [-3.62, compHub(C0)]];
  for (let k = 0; k <= 24; k++) { const x = lerp(C0, C1, k / 24); drum.push([x, compHub(x)]); }
  drum.push([0.05, 0.98], [0.2, 0.82], [1.6, 0.82], [1.78, 0.99]);
  for (let k = 0; k <= 8; k++) { const x = lerp(T0, T1, k / 8); drum.push([x, turbHub(x) - 0.01]); }
  drum.push([3.52, 0.72], [3.6, 0.5], [3.6, 0.25]);
  solid(revolve(drum, 0, TAU, 96), M.steel, rotor);

  const bolt = new THREE.CylinderGeometry(1, 1, 1, 6);
  const coupling = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    coupling.push([at(-5.69, 0.47, a), at(-5.41, 0.47, a), 0.035]);
  }
  rotor.add(rods(bolt, M.bolt, coupling));

  /* --- compressor blades --- */
  const compGeo = bladeGeometry({ camber: 0.05, thick: 0.07, twist: 24, taper: 0.8 });
  const rotorRows = [], statorRows = [];
  for (let s = 0; s < 16; s++) {
    const t = s / 15, xr = -3.25 + s * 0.2, xs = xr + 0.1;
    const chord = lerp(0.15, 0.07, t);
    rotorRows.push({ x: xr, r0: compHub(xr) - 0.01, span: compTip(xr) - compHub(xr), chord, n: Math.round(lerp(32, 66, t)), stagger: 0.78, phase: s * 0.37 });
    statorRows.push({ x: xs, r0: compHub(xs) + 0.015, span: compTip(xs) + 0.03 - compHub(xs) - 0.015, chord: chord * 0.9, n: Math.round(lerp(40, 80, t)), stagger: -0.62 });
  }
  statorRows.push({ x: -3.45, r0: compHub(-3.45) + 0.015, span: compTip(-3.45) + 0.03 - compHub(-3.45) - 0.015, chord: 0.17, n: 40, stagger: -0.22 }); // inlet guide vanes
  rotor.add(bladeRings(compGeo, M.blade, rotorRows));
  machine.add(bladeRings(compGeo, M.stator, statorRows, true));

  /* --- turbine blades --- */
  const bucketGeo = bladeGeometry({ camber: 0.15, thick: 0.15, twist: 26, taper: 0.88 });
  const nozzleGeo = bladeGeometry({ camber: 0.17, thick: 0.17, twist: 8, taper: 0.95 });
  const buckets = [], nozzles = [];
  for (let i = 0; i < 3; i++) {
    const xn = 1.98 + i * 0.52, xb = xn + 0.26;
    nozzles.push({ x: xn, r0: turbHub(xn) - 0.01, span: turbTip(xn) + 0.03 - turbHub(xn) + 0.01, chord: 0.22 + i * 0.03, n: [38, 44, 48][i], stagger: -0.8 });
    buckets.push({ x: xb, r0: turbHub(xb) - 0.01, span: turbTip(xb) - turbHub(xb) - 0.005, chord: 0.2 + i * 0.035, n: [60, 64, 68][i], stagger: 0.7, phase: i * 0.4 });
    if (i > 0) { // interlocking tip shrouds on the later buckets
      const r = turbTip(xb) - 0.015, w = (0.2 + i * 0.035) * 0.42;
      solid(revolve([[xb - w, r], [xb + w, r], [xb + w, r + 0.04], [xb - w, r + 0.04]], 0, TAU, 96), M.bucket, rotor);
    }
  }
  rotor.add(bladeRings(bucketGeo, M.bucket, buckets));
  machine.add(bladeRings(nozzleGeo, M.nozzle, nozzles, true));

  /* --- inlet: bellmouth (whole), nose, struts --- */
  const bell = [];
  for (let k = 0; k <= 10; k++) { const t = k / 10; bell.push([lerp(-3.57, -4.25, t), 1.55 + 0.2 * t ** 2.2]); }
  const lc = [-4.25, 1.93], lr = 0.18;
  for (let k = 1; k <= 14; k++) { const th = -Math.PI / 2 - k / 14 * (Math.PI * 1.17); bell.push([lc[0] + lr * Math.cos(th), lc[1] + lr * Math.sin(th)]); }
  for (let k = 1; k <= 8; k++) { const t = k / 8; bell.push([lerp(-4.1, -3.57, t), lerp(2.03, 1.78, smooth(t))]); }
  solid(revolve(bell, 0, TAU, 96, 38, true), M.shell);
  solid(revolve([[-4.6, 0.02], [-4.6, 0.3], [-4.45, 0.42], [-4.1, 0.56], [-3.75, 0.62], [-3.63, 0.62], [-3.63, 0.02]], 0, TAU, 64), M.inner);
  const strutGeo = bladeGeometry({ camber: 0, thick: 0.2, twist: 0, taper: 1, sections: 2 });
  machine.add(bladeRings(strutGeo, M.casing, [{ x: -4.02, r0: 0.5, span: 1.15, chord: 0.3, n: 8, stagger: 0, phase: 0.5 }]));

  /* --- casing --- */
  cutShell(shellProfile(-3.57, -1.8, x => compTip(x) + 0.03, x => compTip(x) + 0.2));
  cutShell(shellProfile(-1.8, C1, x => compTip(x) + 0.03, x => compTip(x) + 0.2));
  cutShell([[-0.05, 1.17], [0.05, 1.17], [0.8, 1.95], [1.85, 1.95], [1.85, 2.2], [1.76, 2.2], [1.76, 2.08], [0.74, 2.08], [0, 1.3], [0, 1.46], [-0.05, 1.46]]);
  cutShell([[-0.05, 0.99], [1.85, 0.99], [1.85, 1.07], [0.2, 1.07], [-0.05, 1.04]], M.innerShell); // inner barrel
  cutShell(shellProfile(T0, T1, x => turbTip(x) + 0.03, x => lerp(2.08, 2.16, tt(x)), { fh: 0.1 }), M.hotShell);
  solid(revolve(shellProfile(T1, E1, exhInner, x => exhInner(x) + 0.2, { fh: 0.1 }), 0, TAU, 120, 38, true), M.hotShell); // exhaust stays whole
  const cone = [[3.45, 0.02], [3.45, 0.96]];
  for (let k = 1; k <= 12; k++) { const x = lerp(3.45, 5.5, k / 12); cone.push([x, coneR(x)]); }
  cone.push([5.52, 0.02]);
  solid(revolve(cone, 0, TAU, 64), M.inner);
  for (const x of [4.2, 4.9]) { const r = exhInner(x) + 0.2; solid(revolve([[x - 0.05, r - 0.02], [x + 0.05, r - 0.02], [x + 0.05, r + 0.07], [x - 0.05, r + 0.07]], 0, TAU, 120), M.can); }
  machine.add(bladeRings(strutGeo, M.inner, [{ x: 3.98, r0: 0.9, span: 1.05, chord: 0.5, n: 8, stagger: 0.1, phase: 0.5 }]));

  /* hot gas glow at the first turbine nozzle */
  machine.add(new THREE.Mesh(revolve([[1.8, 1.0], [1.95, 1.0], [1.95, 1.36], [1.8, 1.36]], 0, TAU, 96), M.glow));

  /* --- combustion cans: 14 around the casing --- */
  const cans = { shell: [], cover: [], boss: [], liner: [], tp: [], pipes: [] };
  for (let k = 0; k < 14; k++) {
    const a = Math.PI / 14 + k / 14 * TAU;
    const cut = inCut(a, 0.2);
    const O = at(-0.35, 2.28, a), I = at(1.2, 1.45, a), T = at(1.8, 1.17, a);
    const dir = new THREE.Vector3().subVectors(I, O).normalize();
    const W = O.clone().lerp(I, 0.7);
    cans.shell.push([O, W, 0.27]);
    cans.liner.push([O.clone().lerp(I, 0.6), I, 0.19]);
    cans.tp.push([I, T, 1]);
    cans.cover.push([O.clone().addScaledVector(dir, -0.1), O.clone().addScaledVector(dir, 0.02), 0.34]);
    const B = O.clone().addScaledVector(dir, -0.24);
    cans.boss.push([B, O.clone().addScaledVector(dir, -0.08), 0.17]);
    if (!cut) cans.pipes.push([B, at(-0.62, 2.42, a), 0.04]);
  }
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 32);
  const tpGeo = new THREE.CylinderGeometry(0.15, 0.19, 1, 28);
  for (const [list, geo, mat, radial] of [
    [cans.shell, cyl, M.can, true], [cans.cover, cyl, M.can, true], [cans.boss, cyl, M.pipe, true],
    [cans.liner, cyl, M.liner, true], [cans.tp, tpGeo, M.liner, false], [cans.pipes, cyl, M.pipe, true],
  ]) {
    const mesh = rods(geo, mat, list, { radial });
    mesh.castShadow = mesh.receiveShadow = true;
    machine.add(mesh);
  }
  const tube = []; // fuel manifold, stopped short of the cut-away quarter
  for (let k = 0; k < 14; k++) { const th = k / 14 * TAU; tube.push([-0.62 + 0.055 * Math.cos(th), 2.42 + 0.055 * Math.sin(th)]); }
  solid(revolve(tube, CUT1 + 0.3, TAU - 0.3, 120, 60), M.pipe);
  solid(capFace(tube, CUT1 + 0.3, -1), M.pipe);
  solid(capFace(tube, TAU - 0.3, 1), M.pipe);

  /* --- flange bolts --- */
  const bolts = [];
  const joints = [[-3.57, 1.78], [-1.8, 1.59], [-0.025, 1.4], [1.85, 2.14], [T1, 2.1], [E1 - 0.045, 2.37]];
  for (const [x, r] of joints) {
    const n = Math.round(TAU * r / 0.17), whole = x > T1 + 0.5;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * TAU;
      if (!whole && inCut(a, 0.02)) continue;
      bolts.push([at(x - 0.14, r, a), at(x + 0.14, r, a), 0.034]);
    }
  }
  /* horizontal joint flange along the front, where the lower half meets the cut */
  const top = [], bot = [];
  for (let k = 0; k <= 160; k++) { const x = lerp(-3.48, E1 - 0.1, k / 160); bot.push(new THREE.Vector2(x, outerAt(x) - 0.06)); top.push(new THREE.Vector2(x, outerAt(x) + 0.13)); }
  const shape = new THREE.Shape([...bot, ...top.reverse()]);
  const hj = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false, curveSegments: 1 });
  hj.rotateX(Math.PI / 2);
  solid(hj, M.casing);
  for (let x = -3.3; x < E1 - 0.2; x += 0.27) {
    if (Math.abs(x - 0) < 0.12 || Math.abs(x - T0) < 0.1) continue;
    const z = outerAt(x) + 0.06;
    bolts.push([new THREE.Vector3(x, -0.02, z), new THREE.Vector3(x, 0.07, z), 0.036]);
  }
  machine.add(rods(bolt, M.bolt, bolts));

  /* --- supports and base skid --- */
  const box = (w, h, d, x, y, z, mat = M.base) => {
    const m = solid(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  };
  box(0.24, 1.2, 1.9, -3.15, -2.1, 0, M.casing);
  box(0.3, 0.7, 2.5, 4.95, -2.32, 0, M.casing);
  box(0.24, 0.6, 2.2, 1.3, -2.32, 0, M.casing);
  box(9.4, 0.22, 2.7, 0.9, -2.78, 0);
  box(9.4, 0.16, 0.16, 0.9, -2.6, 1.27);
  box(9.4, 0.16, 0.16, 0.9, -2.6, -1.27);

  return { machine, rotor };
}

/* ---------- airflow ---------- */

function flowBand(x) {
  if (x < C0) { const t = clamp01((x + 4.4) / (C0 + 4.4)); return [lerp(0.45, 0.66, t), lerp(1.85, 1.5, t)]; }
  if (x < C1) return [compHub(x) + 0.02, compTip(x) - 0.02];
  if (x < T0) { const t = (x - C1) / (T0 - C1), s = Math.sin(Math.PI * t) * 0.5; return [lerp(1.0, 1.02, t) + s, lerp(1.14, 1.32, t) + s]; }
  if (x < T1) return [turbHub(x) + 0.03, turbTip(x) - 0.03];
  return [coneR(x) + 0.05, exhInner(x) - 0.05];
}
const flowSpeed = x => (x < C0 ? 0.55 : x < C1 ? 0.5 : x < T0 ? 0.34 : x < T1 ? 0.95 : 0.8);
const flowSwirl = x => (x < C0 ? 0 : x < C1 ? 0.35 : x < T0 ? 0.05 : x < T1 ? -0.3 : -0.08);

function airflow(count = 420) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const parts = Array.from({ length: count }, () => ({
    x: lerp(-4.45, 5.3, Math.random()), f: Math.random(), a: lerp(-0.25, 2.7, Math.random()),
  }));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.PointsMaterial({
    size: 0.14, map: tex, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const cold = new THREE.Color(0x8ec1f2), hot = new THREE.Color(0xff9a4d), tmp = new THREE.Color();
  const update = dt => {
    parts.forEach((p, i) => {
      p.x += flowSpeed(p.x) * dt;
      p.a += flowSwirl(p.x) * dt;
      if (p.x > 5.3) { p.x = -4.45 + Math.random() * 0.2; p.f = Math.random(); p.a = lerp(-0.25, 2.7, Math.random()); }
      const [h, t] = flowBand(p.x), r = lerp(h, t, p.f);
      pos[i * 3] = p.x; pos[i * 3 + 1] = r * Math.sin(p.a); pos[i * 3 + 2] = r * Math.cos(p.a);
      const fade = smoothstep(-4.45, -3.9, p.x) * (1 - smoothstep(4.6, 5.3, p.x));
      tmp.copy(cold).lerp(hot, smoothstep(0.3, 1.6, p.x)).multiplyScalar(fade * 0.95);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    });
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };
  update(0);
  return { points, update, material: mat };
}

/* ---------- camera and labels ---------- */

const VIEW = { yaw: -0.4, pitch: 0.32, dist: 18.2, fov: 24, target: new THREE.Vector3(0.55, -0.38, 0) };
const ANCHORS = {
  inlet: at(-4.3, 2.08, 0.62),
  compressor: at(-2.15, 1.18, 0.95),
  combustor: at(0.2, 2.0, Math.PI / 14 + TAU / 14),
  turbine: at(2.5, 1.5, 0.95),
  exhaust: at(4.7, 2.27, 0.55),
};

function placeCamera(camera, yaw, pitch) {
  const { dist, target } = VIEW;
  camera.position.set(
    target.x + dist * Math.sin(yaw) * Math.cos(pitch),
    target.y + dist * Math.sin(pitch),
    target.z + dist * Math.cos(yaw) * Math.cos(pitch),
  );
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

/* ---------- public ---------- */

export function mount(stage, { still = false, pixelRatio } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'turbine-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: still });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // only the rotor moves, so one shadow pass is enough

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  scene.environmentIntensity = 0.9;

  const M = materials();
  const { machine, rotor } = buildTurbine(M);
  scene.add(machine);

  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-5, 11, 7);
  key.target.position.set(0.5, -0.8, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -7.5, right: 7.5, top: 6, bottom: -6, near: 2, far: 32 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x8ec1f2, 1.6);
  rim.position.set(6, 4, -8);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xc4d9f2, 0x0a1d3a, 0.55));
  const fire = new THREE.PointLight(0xff7a2e, 5, 4, 2);
  fire.position.copy(at(1.45, 1.45, 0.75));
  scene.add(fire);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: 0x020a18, opacity: 0.45 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.895;
  floor.receiveShadow = true;
  scene.add(floor);

  const flow = still ? null : airflow();
  if (flow) scene.add(flow.points);

  const camera = new THREE.PerspectiveCamera(VIEW.fov, 1340 / 720, 0.5, 80);
  placeCamera(camera, VIEW.yaw, VIEW.pitch);

  const tags = [...stage.querySelectorAll('[data-part]')];
  const tagPos = new Map();
  const v = new THREE.Vector3();
  const labels = () => Object.fromEntries(Object.entries(ANCHORS).map(([k, p]) => {
    v.copy(p).project(camera);
    return [k, [+((v.x + 1) * 50).toFixed(2), +((1 - v.y) * 50).toFixed(2)]];
  }));
  const moveTags = () => {
    const l = labels();
    for (const el of tags) {
      const p = l[el.dataset.part];
      if (!p) continue;
      const last = tagPos.get(el);
      if (last && Math.abs(last[0] - p[0]) < 0.03 && Math.abs(last[1] - p[1]) < 0.03) continue;
      tagPos.set(el, p);
      el.style.setProperty('--x', p[0] + '%');
      el.style.setProperty('--y', p[1] + '%');
    }
  };

  const size = () => {
    const w = stage.clientWidth || 1340, h = stage.clientHeight || 720;
    renderer.setPixelRatio(pixelRatio || Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  size();
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);

  if (still) return { canvas, renderer, labels };

  stage.appendChild(canvas);
  moveTags();
  requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.add('is-live')));

  /* motion: rotor spin, airflow, gentle sway, and a small tilt towards the
     mouse while it is over the hero (it eases back to rest when the mouse leaves) */
  let visible = true, running = false, last = 0, t = 0, fadeIn = 0;
  let aimYaw = 0, aimPitch = 0, yaw = 0, pitch = 0;
  const area = stage.closest('.hero') || stage;
  area.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = area.getBoundingClientRect();
    aimYaw = ((e.clientX - r.left) / r.width - 0.5) * 0.16;
    aimPitch = ((e.clientY - r.top) / r.height - 0.5) * -0.07;
  }, { passive: true });
  area.addEventListener('pointerleave', () => { aimYaw = aimPitch = 0; });

  const frame = now => {
    if (!visible || document.hidden) { running = false; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    rotor.rotation.x += dt * 0.35;
    fadeIn = Math.min(1, fadeIn + dt / 2.5);
    flow.material.opacity = smooth(fadeIn) * 0.9;
    flow.update(dt);
    const sway = Math.sin(t * TAU / 18) * 0.035;
    const k = 1 - Math.exp(-dt * 2.5);
    yaw += (aimYaw + sway - yaw) * k;
    pitch += (aimPitch - pitch) * k;
    placeCamera(camera, VIEW.yaw + yaw, VIEW.pitch + pitch);
    renderer.render(scene, camera);
    moveTags();
    requestAnimationFrame(frame);
  };
  const play = () => {
    if (running || !visible || document.hidden) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; play(); }).observe(stage);
  document.addEventListener('visibilitychange', play);
  new ResizeObserver(() => { size(); if (!running) renderer.render(scene, camera); }).observe(stage);
  setTimeout(play, 700); // start moving once the cross-fade from the still image is done

  return { canvas, renderer, labels };
}
