/* Gas & Aero Power: 3D turbine blade, rendered once to assets/img/blade-3d.webp.

   The website shows only the finished picture; this file and render-blade.html
   are kept so the picture can be rendered again after a change (see README).

   Axes: Y up the blade (root at the bottom), X along the engine axis (gas flows
   towards +X), Z around the engine. Units are roughly centimetres. */

import * as THREE from '../assets/js/vendor/three.module.min.js';

const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

/* ---------- airfoil ---------- */

const N = 64;                                   // points per surface
const SPAN = [3.58, 8.72];                      // platform top to shroud underside
const STACK = 0.4;                              // stacking point, fraction of chord

// One section at span fraction t (0 hub, 1 tip): closed ring of [x, z] points,
// suction side from trailing edge to leading edge, then pressure side back.
function sectionRing(t) {
  const chord = lerp(3.0, 2.55, t);
  const tmax = lerp(0.27, 0.13, t);
  const camber = lerp(0.19, 0.11, t);
  const pos = 0.36;
  const stagger = lerp(24, 50, t) * DEG;
  const fillet = t < 0.06 ? 1 + 0.35 * (1 - t / 0.06) ** 2 : 1;   // flare into the platform
  const pts = [];
  const at = (u, side) => {
    const yt = 5 * tmax * fillet * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4) + 0.006 * u;
    const yc = u < pos ? camber / pos ** 2 * (2 * pos * u - u * u) : camber / (1 - pos) ** 2 * (1 - 2 * pos + 2 * pos * u - u * u);
    const dy = u < pos ? 2 * camber / pos ** 2 * (pos - u) : 2 * camber / (1 - pos) ** 2 * (pos - u);
    const th = Math.atan(dy);
    const a = (u - side * yt * Math.sin(th) - STACK) * chord;
    const b = (yc + side * yt * Math.cos(th) - camber * 0.55) * chord;
    // rotate by stagger in the X-Z plane (camber bulges towards -Z: suction side faces the viewer)
    return [a * Math.cos(stagger) - b * Math.sin(stagger), -(a * Math.sin(stagger) + b * Math.cos(stagger))];
  };
  const us = Array.from({ length: N }, (_, k) => (1 - Math.cos(Math.PI * k / (N - 1))) / 2);
  for (let k = N - 1; k >= 0; k--) pts.push(at(us[k], 1));          // suction side, TE -> LE
  for (let k = 1; k < N; k++) pts.push(at(us[k], -1));               // pressure side, LE -> TE
  return pts;
}
const RING = 2 * N - 1;
const LE = N - 1;                                                     // index of the leading edge

function airfoilGeometry(K = 40) {
  const pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j <= K; j++) {
    const t = j / K;
    const y = lerp(SPAN[0] - 0.08, SPAN[1] + 0.05, t);
    const ring = sectionRing(t);
    ring.forEach(([x, z], i) => {
      pos.push(x, y, z); uv.push(i / RING * 4, t * 3);
      // faint heat tint: warmer and darker towards the tip and the trailing edge
      const edge = Math.abs(i - LE) / LE;
      const k = 1 - 0.16 * t ** 1.5 - 0.06 * edge ** 3;
      col.push(k, k * (1 - 0.05 * t), k * (1 - 0.1 * t));
    });
  }
  for (let j = 0; j < K; j++) {
    for (let i = 0; i < RING; i++) {
      const a = j * RING + i, b = j * RING + (i + 1) % RING, c = a + RING, d = b + RING;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g, K };
}

/* ---------- solid parts from 2D outlines ---------- */

const chaikin = (pts, n = 3) => {
  for (let r = 0; r < n; r++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
};
const shapeOf = pts => { const s = new THREE.Shape(); s.moveTo(...pts[0]); pts.slice(1).forEach(p => s.lineTo(...p)); s.closePath(); return s; };
const extrude = (pts, depth, bevel = 0.03) => new THREE.ExtrudeGeometry(shapeOf(pts), {
  depth, steps: 1, curveSegments: 6, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3,
});

// Outline drawn in the X-Z plane (top view), extruded upwards from y0 to y1.
function plate(xz, y0, y1, bevel) {
  const g = extrude(xz.map(([x, z]) => [x, -z]), y1 - y0 - 2 * bevel, bevel);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + bevel, 0);
  return g;
}
// Outline drawn in the Z-Y plane (looking along the engine axis), extruded along X.
function sideways(zy, x0, x1, bevel) {
  const g = extrude(zy.map(([z, y]) => [-z, y]), x1 - x0 - 2 * bevel, bevel);
  g.rotateY(Math.PI / 2);
  g.translate(x0 + bevel, 0, 0);
  return g;
}
// Outline drawn in the X-Y plane (looking around the engine), extruded along Z.
function across(xy, z0, z1, bevel) {
  const g = extrude(xy, z1 - z0 - 2 * bevel, bevel);
  g.translate(0, 0, z0 + bevel);
  return g;
}

/* ---------- materials ---------- */

function grain(size = 256, seed = 7) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); const img = x.createImageData(size, size);
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * size; i++) { const v = 150 + rnd() * 70; img.data.set([v, v, v, 255], i * 4); }
  x.putImageData(img, 0, 0);
  x.filter = 'blur(1px)'; x.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
  return t;
}

function materials() {
  const g = grain();
  return {
    // nickel superalloy, airfoil and shroud: warm, slightly heat-tinted satin
    alloy: new THREE.MeshPhysicalMaterial({ color: 0xc8b597, metalness: 0.72, roughness: 0.38, roughnessMap: g, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
    // machined root and platform: cooler, brighter
    machined: new THREE.MeshPhysicalMaterial({ color: 0xc4c9cf, metalness: 0.9, roughness: 0.36, roughnessMap: g }),
    hole: new THREE.MeshStandardMaterial({ color: 0x1d1a17, roughness: 0.95, metalness: 0.1 }),
    // tip shroud: same alloy, duller, so its flat faces don't mirror the studio
    shroud: new THREE.MeshPhysicalMaterial({ color: 0xbcaa8c, metalness: 0.6, roughness: 0.55, roughnessMap: g }),
  };
}

function studio(renderer) {
  const env = new THREE.Scene();
  // sky dome with a vertical gradient, so flat metal faces show a soft falloff instead of one flat colour
  const dome = new THREE.SphereGeometry(30, 48, 24);
  const cols = [], P = dome.attributes.position;
  const top = new THREE.Color(0xb1b5bb), mid = new THREE.Color(0x5d6878), low = new THREE.Color(0x16243a), c = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const h = P.getY(i) / 30;
    if (h > 0) c.copy(mid).lerp(top, Math.pow(h, 0.8)); else c.copy(mid).lerp(low, Math.pow(-h, 0.6));
    cols.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  env.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (w, h, hex, k, p) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(0, 0, 0); env.add(m);
  };
  panel(20, 7, 0xffffff, 2.8, [-3, 17, 6]);      // overhead softbox
  panel(8, 16, 0xfff1de, 3.0, [-15, 4, 12]);     // tall warm strip, front left
  panel(5, 16, 0x9cc8f5, 2.4, [15, 2, -10]);     // cool rim, back right
  panel(9, 12, 0xffffff, 1.6, [14, 0, 13]);      // front-right fill
  panel(12, 3, 0xffffff, 1.2, [0, -3, 18]);      // low card in front
  panel(4, 10, 0xffffff, 1.0, [-12, -2, -14]);   // kicker, back left
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  return tex;
}

/* ---------- the blade ---------- */

function buildBlade(M) {
  const blade = new THREE.Group();
  const add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; blade.add(o); return o; };

  // airfoil
  const { geometry: foil, K } = airfoilGeometry();
  const foilMat = M.alloy.clone(); foilMat.vertexColors = true;
  add(foil, foilMat);

  // bounds of the hub and tip sections, to size the platform and shroud around them
  const bounds = ring => ring.reduce((b, [x, z]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)], [9, -9, 9, -9]);
  const hub = bounds(sectionRing(0)), tip = bounds(sectionRing(1));

  // platform: parallelogram, slash faces parallel to the hub section's mean line
  const px0 = hub[0] - 0.32, px1 = hub[1] + 0.32, skew = 0.38;
  const pz0 = hub[2] - 0.3, pz1 = hub[3] + 0.3;
  add(plate([[px0, pz0 + skew], [px1, pz0 - skew], [px1, pz1 - skew], [px0, pz1 + skew]], 3.32, SPAN[0], 0.035), M.machined);

  // shank under the platform
  const sx0 = px0 + 0.22, sx1 = px1 - 0.22;
  add(plate([[sx0, -0.5], [sx1, -0.5], [sx1, 0.5], [sx0, 0.5]], 2.2, 3.36, 0.03), M.machined);
  // angel-wing seals, front and back
  const wing = (x, dir) => add(across([[x, 2.86], [x + dir * 0.55, 2.97], [x + dir * 0.58, 3.03], [x, 3.08]], -0.5, 0.5, 0.012), M.machined);
  wing(sx0, -1); wing(sx1, 1);

  // fir-tree root: three lobes each side, smoothed, extruded along the engine axis
  const half = chaikin([
    [0.5, 2.24], [0.5, 2.1], [0.98, 1.9], [0.98, 1.78], [0.6, 1.6],
    [0.86, 1.42], [0.86, 1.3], [0.5, 1.12], [0.72, 0.95], [0.72, 0.84], [0.4, 0.66], [0.34, 0.46], [0.0, 0.4],
  ], 3);
  const outline = [...half, ...half.slice(0, -1).reverse().map(([z, y]) => [-z, y])];
  add(sideways(outline, sx0, sx1, 0.025), M.machined);

  // tip shroud with a Z-notch and two knife-edge seal rails
  const tx0 = tip[0] - 0.22, tx1 = tip[1] + 0.22, tz0 = tip[2] - 0.38, tz1 = tip[3] + 0.38, notch = 0.32;
  const tmid = (tx0 + tx1) / 2;
  add(plate([
    [tx0, tz0 + 0.5], [tmid - 0.1, tz0 + 0.5], [tmid + 0.1, tz0], [tx1, tz0],
    [tx1, tz1 - 0.5], [tmid + 0.1, tz1 - 0.5], [tmid - 0.1, tz1], [tx0, tz1],
  ], SPAN[1], SPAN[1] + 0.24, 0.04), M.shroud);
  const rail = x => add(across([[x - 0.07, SPAN[1] + 0.22], [x + 0.07, SPAN[1] + 0.22], [x + 0.015, SPAN[1] + 0.6], [x - 0.015, SPAN[1] + 0.6]], tz0 + 0.06, tz1 - 0.06, 0.008), M.shroud);
  rail(lerp(tx0, tx1, 0.3)); rail(lerp(tx0, tx1, 0.72));

  // cooling holes: three showerhead rows on the leading edge, film rows on the suction
  // side and trailing-edge slots on the pressure side
  const P = foil.attributes.position, Nn = foil.attributes.normal;
  const holes = [];
  const hole = (j, i, sx = 1, sy = 1) => holes.push({ j, i, sx, sy });
  for (let j = 3; j <= K - 3; j += 2) {
    hole(j, LE, 1, 1); hole(j, LE - 3, 1, 1); hole(j, LE + 3, 1, 1);             // showerhead
    if (j % 4 === 1) hole(j, LE - 14, 1.2, 0.9);                                 // suction-side film row
    hole(j, RING - 8, 2.6, 0.75);                                               // pressure-side TE slots
  }
  const disc = new THREE.CircleGeometry(0.034, 12);
  const holeMesh = new THREE.InstancedMesh(disc, M.hole, holes.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), n = new THREE.Vector3(), s = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0), tang = new THREE.Vector3();
  holes.forEach((h, k) => {
    const v = h.j * RING + h.i;
    p.fromBufferAttribute(P, v); n.fromBufferAttribute(Nn, v).normalize();
    q.setFromUnitVectors(zAxis, n);
    // stretch slots along the chord: rotate the disc so its x axis follows the surface around the section
    tang.crossVectors(up, n).normalize();
    const xNow = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const twist = new THREE.Quaternion().setFromUnitVectors(xNow, tang);
    q.premultiply(twist);
    p.addScaledVector(n, 0.004);
    m4.compose(p, q, s.set(h.sx, h.sy, 1));
    holeMesh.setMatrixAt(k, m4);
  });
  blade.add(holeMesh);

  // label anchors
  const vtx = (j, i) => new THREE.Vector3().fromBufferAttribute(P, j * RING + i);
  const anchors = {
    shroud: new THREE.Vector3(lerp(tx0, tx1, 0.85), SPAN[1] + 0.12, tz1 - 0.2),
    holes: vtx(Math.round(K * 0.18), LE),
    airfoil: vtx(Math.round(K * 0.55), LE - 26),
    platform: new THREE.Vector3(px1 - 0.25, 3.45, pz1 - skew - 0.05),
    root: new THREE.Vector3(sx1 - 0.3, 1.42, 0.86),
  };
  return { blade, anchors };
}

/* ---------- render ---------- */

export function render({ width = 1200, height = 1400, yaw = 60, pitch = 17, roll = 0, dist = 30 } = {}) {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  scene.environmentIntensity = 1.0;

  const M = materials();
  const { blade, anchors } = buildBlade(M);
  blade.rotation.z = roll * DEG;
  scene.add(blade);

  const key = new THREE.DirectionalLight(0xfff4e6, 3.0);
  key.position.set(-8, 14, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 8, bottom: -8, near: 1, far: 50 });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02;
  key.target.position.set(0, 4.6, 0);
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xb7d5f2, 2.0);   // edge light from behind
  rim.position.set(3, 5, -13);
  scene.add(rim);
  const low = new THREE.DirectionalLight(0xdfe9f5, 1.1);   // lifts the root out of the dark
  low.position.set(6, -2, 14);
  scene.add(low);
  scene.add(new THREE.HemisphereLight(0xe6ebf0, 0x1b3355, 0.7));

  const target = new THREE.Vector3(0.05, 4.65, 0);
  const camera = new THREE.PerspectiveCamera(19, width / height, 1, 100);
  camera.position.set(
    target.x + dist * Math.cos(pitch * DEG) * Math.sin(yaw * DEG),
    target.y + dist * Math.sin(pitch * DEG),
    target.z + dist * Math.cos(pitch * DEG) * Math.cos(yaw * DEG),
  );
  camera.lookAt(target);
  renderer.render(scene, camera);

  blade.updateMatrixWorld(true);
  const labels = Object.fromEntries(Object.entries(anchors).map(([k, v]) => {
    const w = v.clone().applyMatrix4(blade.matrixWorld).project(camera);
    return [k, [+((w.x + 1) * 50).toFixed(2), +((1 - w.y) * 50).toFixed(2)]];
  }));
  return { canvas, labels };
}
