// Karte: Himmel, Dunst, Inseln, Meer, Wolken, Bäume, Felsbögen + Höhenabfrage für Kollisionen
import * as THREE from './three.js';
import { SUN, SUN_COLOR, SKY_GLSL, AIR_U, setTime } from './atmo.js';
import { Clouds } from './clouds.js';
import { erode } from './erosion.js';
import { skyEnvironment, grainShared } from './pbr.js';
import { makeTowns, roofAt, inTown, streetMap, buildCity, copies } from './city.js';
import { Probe, LAYER } from './probe.js';
import { MAPS } from './maps.js';
import { setGrid } from './wfc.js';
import { splatMaps, splatMaterial, shadeU, streetU, townU, LIGHT } from './splat.js';

export const SIZE = 10000, N = 500, CELL = SIZE / N;
/** Fluggebiet: Abstand von der Mitte und Höhe, ab denen der Autopilot zurücklenkt. Je nach Karte verschieden */
export let EDGE = 4300, CEIL = 1700;

/* ---------- Rauschen ---------- */
function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + 1274126177 | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi;
  const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const p = hash(xi, yi), q = hash(xi + 1, yi), r = hash(xi, yi + 1), s = hash(xi + 1, yi + 1);
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
}
export function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

/* ---------- Inseln und Schluchten ---------- */
let MAP = MAPS.inseln, CANYONS = [];
/** Startplätze: Abstand von der Mitte */
export let SPAWN = 3450;

function canyonDist(x, z) {
  if (MAP.canal) { const w = MAP.wrap / 2; return Math.min(Math.abs(x - w * Math.round(x / w)), Math.abs(z - w * Math.round(z / w))) - MAP.canal; } // gerade Kanäle
  let best = 1e9;
  for (const c of CANYONS) for (let i = 1; i < c.pts.length; i++) {
    const a = c.pts[i - 1], b = c.pts[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - c.w;
    if (d < best) best = d;
  }
  return best;
}
/** Grundform: weiche Bergrücken, noch ohne Erosion und Schluchten */
function baseHeight(x, z) {
  const wx = x + (noise(x / 420, z / 420) - 0.5) * 420, wz = z + (noise(x / 420 + 40, z / 420 + 9) - 0.5) * 420;
  let t = -1, peak = 0;
  for (const [ix, iz, r, p] of MAP.isles) {
    const k = (1 - Math.hypot(wx - ix, wz - iz) / r) * r / 1000;
    if (k > t) { t = k; peak = p; }
  }
  // t: Abstand zur Küste in km (positiv = Land)
  let h = Math.max(-40, t * 170);
  if (t > 0 && MAP.mesa) { // Tafelberge: Stufen mit steilen Kanten
    const n = noise(wx / 900 + 3, wz / 900 - 8) * .62 + noise(wx / 330 - 5, wz / 330 + 2) * .3 + noise(wx / 120, wz / 120) * .08, k = sstep(.05, .5, t);
    return Math.min(h, 30) + k * (sstep(.34, .40, n) * 95 + sstep(.50, .55, n) * 105 + sstep(.64, .68, n) * 120 + noise(wx / 150 + 9, wz / 150) * 16);
  }
  if (t > 0) {
    let ridge = 0, amp = 0.62, f = 1 / 760;
    for (let o = 0; o < 3; o++) { const n = 1 - Math.abs(noise(wx * f + o * 17, wz * f - o * 11) * 2 - 1); ridge += n * n * amp; amp *= 0.42; f *= 2.05; }
    h = Math.min(h, 34) + peak * Math.pow(sstep(0.0, 1.15, t), 1.15) * (0.42 + 1.05 * ridge);
  }
  return h;
}
const V = N + 1, H = new Float32Array(V * V), CUT = new Float32Array(V * V); // CUT: -1 = Rinne, +1 = Grat

/* ---------- Erosions-Rauschen ----------
   Wasser fliesst hangabwärts. Darum liegen Wellen quer zum Gefälle: ihre Täler werden zu Rinnen, ihre Kämme zu Graten,
   die den Hang hinunterlaufen. Jede feinere Stufe folgt dem Gefälle, das die gröbere hinterlassen hat, so verzweigen sie sich. */
function gully(x, y, dx, dy) { // dx,dy: Richtung quer zum Hang
  const xi = Math.floor(x), yi = Math.floor(y); let sum = 0, wt = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const px = x - (xi + a + 0.15 + 0.7 * hash(xi + a, yi + b)), py = y - (yi + b + 0.15 + 0.7 * hash(xi + a + 311, yi + b - 97)), w = Math.exp(-2.6 * (px * px + py * py));
    sum += Math.cos((px * dx + py * dy) * 6.2832) * w; wt += w;
  }
  return sum / wt;
}
export let RAIN = null, TOWNS = [], ARCHES = [];
/** Gelände einer Karte ausrechnen, in Häppchen (yield), damit Netz und Anzeige zwischendurch weiterlaufen */
function* shape(map) {
  MAP = map; SPAWN = map.spawn; EDGE = map.edge || 4300; CEIL = map.ceil || 1700; CUT.fill(0); TOWNS = []; ARCHES = [];
  CANYONS = map.canyons.map(c => { const curve = new THREE.CatmullRomCurve3(c.p.map(([x, z]) => new THREE.Vector3(x, 0, z))); return { w: c.w, curve, pts: curve.getSpacedPoints(70) }; });
  for (let j = 0; j < V; j++) { if (j % 170 === 169) yield; for (let i = 0; i < V; i++) H[j * V + i] = baseHeight(i * CELL - SIZE / 2, j * CELL - SIZE / 2); }
for (const [wave, depth] of [[620, 105], [290, 46], [135, 10]]) {
  yield; const S = H.slice();
  for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
    const k = j * V + i, h = S[k]; if (h < 16) continue;
    const gx = (S[k + 1] - S[k - 1]) / (2 * CELL), gz = (S[k + V] - S[k - V]) / (2 * CELL), g = Math.hypot(gx, gz);
    const m = sstep(16, 130, h) * sstep(0.05, 0.45, g); if (m <= 0) continue; // flaches Land und Strand bleiben glatt
    const c = gully((i * CELL) / wave, (j * CELL) / wave, -gz / g, gx / g);
    H[k] = Math.max(12, h + (c - 0.25) * depth * m); // keine Tümpel im Landesinnern
    CUT[k] += c * m * (depth / 130);
  }
}
/* Danach echter Regen: Tropfen für Tropfen simuliert (erosion.js) */
yield; RAIN = erode(H, V); yield;
for (let k = 0; k < H.length; k++) CUT[k] = CUT[k] * 0.55 + Math.max(-0.7, Math.min(0.5, RAIN.cut[k] / 75)); // Farbe folgt dem tatsächlichen Abtrag
/* Schluchten zuletzt, damit sie frei befliegbar bleiben */
for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
  if (!i && j % 170 === 169) yield; const k = j * V + i; if (H[k] <= -14) continue; const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2;
  const d = MAP.canal ? canyonDist(x, z) : canyonDist(x + (noise(x / 90, z / 90) - 0.5) * 46, z + (noise(x / 90 + 7, z / 90 + 3) - 0.5) * 46);
  if (d < 260) { const c = d < 0 ? -16 : -16 + Math.pow(d / 60, 0.8) * 230; if (c < H[k]) { H[k] = c; CUT[k] *= 0.3; } }
}

  yield; setGrid(map.grid, map.tile); TOWNS = yield* makeTowns(terrain, noise, rng, map);
  ARCHES = map.arches.map(([c, t]) => { const p = CANYONS[c].curve.getPointAt(t), d = CANYONS[c].curve.getTangentAt(t); return { x: p.x, y: 10, z: p.z, r: CANYONS[c].w + 42, tube: 17, tx: d.x, tz: d.z }; });
}

/** Geländehöhe, exakt auf den sichtbaren Dreiecken */
export function terrain(x, z) {
  const fx = (x + SIZE / 2) / CELL, fz = (z + SIZE / 2) / CELL, i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= N || j >= N) return -40;
  const u = fx - i, v = fz - j, k = j * V + i, a = H[k], b = H[k + 1], c = H[k + V], d = H[k + V + 1];
  if ((i + j) & 1) return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  return u > v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
}

/* ---------- Städte (Wave Function Collapse) ---------- */
/** Höhe des Hindernisses: Gelände oder Hausdach */
export const ground = (x, z, y) => Math.max(terrain(x, z), roofAt(TOWNS, x, z, y));
/** Startplätze: in der Stadt in den Kanälen, sonst rundum am Rand. Liefert [x, z, Richtung, Höhe oder null] */
export function startSpots() {
  if (!MAP.canal) return Array.from({ length: 12 }, (_, i) => { const w = i / 12 * 6.2832 + .3, x = Math.cos(w) * SPAWN, z = Math.sin(w) * SPAWN; return [x, z, Math.atan2(x, z), null]; });
  const o = [], w = MAP.wrap / 2; for (const l of [-w, 0, w]) o.push([l, SPAWN, 0, 58], [l, -SPAWN, Math.PI, 58], [SPAWN, l, Math.PI / 2, 58], [-SPAWN, l, -Math.PI / 2, 58]); return o;
}

/* ---------- Felsbögen über den Schluchten ---------- */
/** Abstand zum nächsten Felsbogen (negativ = im Fels) */
export function archDist(x, y, z) {
  let best = 1e9;
  for (const a of ARCHES) {
    const dx = x - a.x, dz = z - a.z;
    if (dx * dx + dz * dz > 90000) continue;
    const along = dx * a.tx + dz * a.tz, side = dx * -a.tz + dz * a.tx;
    const ring = Math.hypot(side, Math.max(0, y - a.y)) - a.r;
    best = Math.min(best, Math.hypot(ring, along) - a.tube);
  }
  return best;
}

/** Meeresscheibe: nah am Flugzeug fein, nach aussen immer gröber */
function seaDisc() {
  const n = 144, p = [0, 0, 0], ix = []; let K = 0;
  for (let r = 7; r < 24000; r *= r < 1600 ? 1.052 : 1.35, K++) for (let i = 0; i < n; i++) { const a = (i + (K & 1) * .5) / n * 6.283185; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let k = 0; k < K; k++) for (let i = 0; i < n; i++) {
    const a = 1 + k * n + i, b = 1 + k * n + (i + 1) % n, c = a - n, d = b - n;
    if (!k) ix.push(0, b, a); else if (k & 1) ix.push(c, d, a, a, d, b); else ix.push(c, b, a, c, d, b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
/* Wellen: Richtung x/z, Länge in m, Höhe in m. Lange Dünung läuft schneller als kurze Wellen, wie auf echtem Wasser. */
const WAVES = [[.82, .57, 170, 1.45], [.45, .89, 92, .86], [.99, -.12, 51, .50], [.20, -.98, 29, .27], [-.60, .80, 16.5, .15]].map(([x, z, L, a]) => { const l = Math.hypot(x, z), k = 6.283185 / L; return { x: x / l, z: z / l, k, a, w: Math.sqrt(9.81 * k) }; });
const glf = v => v.toFixed(5), waveCall = f => WAVES.map(w => `${f}(vec2(${glf(w.x)},${glf(w.z)}),${glf(w.k)},${glf(w.a)},${glf(w.w)});`).join('\n        ');

/* ---------- Szene aufbauen ---------- */
export function buildWorld(scene, renderer, detail = true) {
  scene.fog = new THREE.FogExp2(0xffffff, 0.0001); // schaltet die Luftperspektive aus atmo.js in allen Materialien ein
  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight(), fill = new THREE.DirectionalLight(); fill.position.set(-0.75, 0.42, 0.5); scene.add(hemi, sun, fill); // fill: kühles Gegenlicht, damit Rinnen auch im Schatten sichtbar sind

  const time = { value: 0 }, probe = new Probe(renderer, scene); let skyEnv = null; for (const l of [hemi, sun, fill]) l.layers.enable(LAYER);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { time, ...AIR_U },
    vertexShader: `varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p; }`,
    fragmentShader: `varying vec3 d; uniform float time; ${SKY_GLSL}
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
      void main(){ vec3 n = normalize(d); vec3 c = skyCol(n);
        float s = dot(n, SUND);
        c = mix(c, mix(vec3(1., .99, .93), glow.rgb, .18), smoothstep(0.9983, 0.9988, s));
        if (n.y > 0.02) { vec2 q = n.xz / (n.y + 0.12); q = vec2(q.x*0.8 + q.y*0.2, q.y*3.2) + time*0.004;
          float w = n2(q)*0.55 + n2(q*2.3)*0.3 + n2(q*5.1)*0.15;
          float m = smoothstep(0.56, 0.80, w) * smoothstep(0.02, 0.16, n.y) * smoothstep(0.9, 0.4, n.y);
          c = mix(c, mix(c * 1.12 + vec3(0.05,0.02,0.03), mix(vec3(1.), glow.rgb, .6), max(s,0.0) * 0.8), m*0.6); }
        c += (h2(gl_FragCoord.xy) - 0.5) / 255.0; // gegen sichtbare Farbstufen
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky); sky.layers.enable(LAYER);

  let stage = null, streets, maps, fine, plain, tree, city, land = [], now = 'abend'; const dep = new Uint8Array(V * V);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  /** Alte Karte wegräumen, neue bauen */
  function* stageOf(id) {
  if (stage) { scene.remove(stage); stage.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); }); streets.dispose(); for (const t of maps) t.dispose(); fine.dispose(); plain.dispose(); }
  yield* shape(MAPS[id]); yield; stage = new THREE.Group(); stage.visible = false; scene.add(stage);
  streets = streetMap(TOWNS); streetU.value = streets; townU.value = [0, 1, 2, 3].map(i => TOWNS[i] ? new THREE.Vector2(TOWNS[i].cx, TOWNS[i].cz) : new THREE.Vector2(1e6, 1e6)); yield;
  maps = splatMaps(V, CELL, SIZE, H, RAIN, CUT, noise, MAP.snow); fine = splatMaterial(true, maps, V, CELL, SIZE, id, MAP.pal, MAP.wrap); plain = splatMaterial(false, maps, V, CELL, SIZE, id, MAP.pal, MAP.wrap); const mat = detail ? fine : plain; land = [];
  const col = new THREE.Color();
  const CH = 50, L = 255 / LIGHT;
  for (let cj = 0; cj < N; cj += CH) for (let ci = 0; ci < N; ci += CH) {
    if (!ci) yield; const pos = [], cols = [];
    for (let j = cj; j < cj + CH; j++) for (let i = ci; i < ci + CH; i++) {
      const k = j * V + i, q = [k, k + 1, k + V, k + V + 1];
      if (H[q[0]] < -14 && H[q[1]] < -14 && H[q[2]] < -14 && H[q[3]] < -14) continue;
      const tris = (i + j) & 1 ? [[0, 2, 1], [1, 2, 3]] : [[0, 3, 1], [0, 2, 3]];
      for (const t of tris) {
        const P = t.map(c => [(i + (c & 1)) * CELL - SIZE / 2, H[q[c]], (j + (c >> 1)) * CELL - SIZE / 2]);
        const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[2][0] - P[0][0], vy = P[2][1] - P[0][1], vz = P[2][2] - P[0][2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, up = ny / Math.hypot(nx, ny, nz);
        const h = (P[0][1] + P[1][1] + P[2][1]) / 3, r = hash(i * 2 + (t[1] & 1), j), cut = (CUT[q[t[0]]] + CUT[q[t[1]]] + CUT[q[t[2]]]) / 3;
        col.setScalar((0.9 + r * 0.2) * (h > 14 ? 1 + Math.max(-0.42, Math.min(0.34, cut * 0.6)) : 1)); // nur Licht: Rinnen dunkel, Grate hell; die Farbe kommt aus splat.js
        for (const p of P) { pos.push(p[0], p[1], p[2]); cols.push(Math.min(255, col.r * L), Math.min(255, col.g * L), Math.min(255, col.b * L), 255); }
      }
    }
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(cols), 4, true));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; stage.add(m); land.push(m);
  }

  for (const m of land) m.layers.enable(LAYER);
  for (let i = 0; i < dep.length; i++) dep[i] = Math.max(0, Math.min(255, (H[i] + 40) / 50 * 255)); depth.needsUpdate = true; yield;
  /* Felsbögen */
  for (const a of ARCHES) {
    const g = new THREE.TorusGeometry(a.r, a.tube, 6, 13, Math.PI).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = Math.round(p.getX(i)), y = Math.round(p.getY(i)), z = Math.round(p.getZ(i)); p.setXYZ(i, x + (hash(x + 500, y * 3 + z) - .5) * 9, y + (hash(y + 90, x * 5 + z) - .3) * 9, z + (hash(z + 70, x * 7 + y) - .5) * 9); }
    const c = []; for (let i = 0; i < p.count; i += 3) { col.setScalar((1.15 + hash(i, 7) * .3) / LIGHT); for (let q = 0; q < 3; q++) c.push(col.r, col.g, col.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const m = new THREE.Mesh(g, mat); m.position.set(a.x, a.y - 10, a.z); m.rotation.y = Math.atan2(a.tx, a.tz); stage.add(m); land.push(m); m.layers.enable(LAYER);
    const legs = new THREE.CylinderGeometry(a.tube, a.tube * 1.25, 40, 6); // Füsse reichen unter Wasser
    legs.setAttribute('color', new THREE.Float32BufferAttribute(new Array(legs.attributes.position.count).fill([1.2 / LIGHT, 1.2 / LIGHT, 1.2 / LIGHT]).flat(), 3));
    for (const s of [-1, 1]) { const l = new THREE.Mesh(legs, mat); l.position.set(a.x + s * a.r * a.tz, a.y - 28, a.z - s * a.r * a.tx); stage.add(l); land.push(l); l.layers.enable(LAYER); }
  }

  /* Bäume */
  const R = rng(7), spots = [];
  for (let tries = 0; tries < 60000 && spots.length < MAP.trees; tries++) {
    const x = (R() - .5) * 9000, z = (R() - .5) * 9000, h = ground(x, z);
    if (h < 14 || h > 330 || noise(x / 170, z / 170) < 0.48 || inTown(TOWNS, x, z)) continue;
    if (Math.abs(ground(x + 12, z) - h) > 8 || Math.abs(ground(x, z + 12) - h) > 8) continue;
    spots.push([x, h, z]);
  }
  for (const t of TOWNS) for (const [a, b] of copies(TOWNS, t, 2000)) for (const [k, [x, z]] of t.trees.entries()) if (!MAP.wrap || k % 5 < 2) spots.push([x + a, terrain(x, z), z + b, .42]); // Gärten und Parks
  tree = new THREE.InstancedMesh(new THREE.ConeGeometry(6, 20, 5).translate(0, 8, 0), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95, envMapIntensity: 0.8 }), spots.length);
  const [t1, t2] = MAP.treeCol || [0x4f6b3e, 0xc9703f];
  spots.forEach(([x, h, z, small], i) => {
    const s = (0.7 + R() * 0.9) * (small ?? 1); M.compose(P.set(x, h - 1, z), Q.setFromAxisAngle(Y, R() * 6), S.set(s, s * (0.9 + R() * .5), s)); tree.setMatrixAt(i, M);
    tree.setColorAt(i, col.set(R() < .12 ? t2 : t1).multiplyScalar(.75 + R() * .5));
  });
  tree.frustumCulled = false; stage.add(tree); tree.layers.enable(LAYER);

  /* Städte */
  city = buildCity(stage, TOWNS, time, MAP.fill); for (const m of city.meshes) m.layers.enable(LAYER); city.rooms(detail); vol?.setLand(H); world.id = id; world.setTime(now); stage.visible = true;
  }

  /** Schlagschatten der Berge für den aktuellen Sonnenstand */
  function castShadows() {
    const flat = Math.hypot(SUN.x, SUN.z), sx = SUN.x / flat, sz = SUN.z / flat, slope = SUN.y / flat, B = maps[1].image.data;
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const h = H[j * V + i]; if (h < -14) continue; let block = -1e9;
      for (let s = 2; s < 100; s += 1 + s * 0.12) { const a = Math.round(i + sx * s), b = Math.round(j + sz * s); if (a < 0 || b < 0 || a > N || b > N) break; block = Math.max(block, H[b * V + a] - h - s * CELL * slope); }
      B[(j * V + i) * 4 + 3] = sstep(-6, 22, block) * 255;
    }
    maps[1].needsUpdate = true;
  }


  /* Meer */
  const depth = new THREE.DataTexture(dep, V, V, THREE.RedFormat); depth.minFilter = depth.magFilter = THREE.LinearFilter; depth.unpackAlignment = 1; depth.needsUpdate = true;
  const sea = new THREE.Mesh(seaDisc(), new THREE.ShaderMaterial({
    uniforms: { time, depth: { value: depth }, grain: { value: grainShared() }, ...AIR_U },
    vertexShader: `varying vec3 w; varying vec2 p0; varying float lift, calm; uniform float time; uniform sampler2D depth; vec3 q; vec2 P; float far, R;
      // Gerstner-Welle: Punkte kreisen, dadurch werden Kämme spitz und Täler flach
      void wave(vec2 d, float k, float a, float o){ float f = k * dot(d, P) - o * time, s = a * (1. - smoothstep(.25, .75, R * k * .3)); q.y += s * sin(f); q.xz += d * s * .85 * cos(f); }
      void main(){
        vec3 c = (modelMatrix * vec4(position, 1.)).xyz; P = p0 = c.xz; q = vec3(0.); R = length(position.xz) * .052;
        ${waveCall('wave')}
        vec2 uv = (P + ${glf(SIZE / 2)}) / ${glf(SIZE)}; float h = -40.;
        if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) h = texture2D(depth, uv).r * 50. - 40.;
        calm = mix(.12, 1., smoothstep(-2., -26., h)); // am Ufer laufen die Wellen flach aus
        w = c + q * calm; lift = q.y * calm; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: `precision highp float; varying vec3 w; varying vec2 p0; varying float lift, calm; uniform float time; uniform sampler2D depth, grain; ${SKY_GLSL}
      vec2 slope; float fold, lost;
      void wave(vec2 d, float k, float a, float o){ float f = k * dot(d, p0) - o * time, keep = 1. - smoothstep(.8, 2.6, fwidth(f)), s = k * a * calm; slope += d * s * cos(f) * keep; fold += s * .85 * sin(f) * keep; lost += s * s * .5 * (1. - keep * keep); }
      void main(){
        vec3 v = cameraPosition - w; float dist = length(v); v /= dist;
        slope = vec2(0.); fold = 0.; lost = 0.;
        ${waveCall('wave')}
        // feine Kräuselung aus zwei gegeneinander laufenden Rauschbildern
        vec3 r1 = texture2D(grain, p0 / 61. + time * vec2(.013, .009)).xyz, r2 = texture2D(grain, p0.yx / 23. - time * vec2(.021, .016)).xyz, r3 = texture2D(grain, p0 / 340. - time * .003).xyz;
        float patch_ = texture2D(grain, p0 / 2600. + .37).z * .6 + texture2D(grain, p0.yx / 1130.).z * .4, gust = clamp((patch_ - .28) * 2.6, .25, 1.35); slope *= gust; fold *= gust; // Böenfelder: mal glatter, mal rauer
        float near = exp(-dist * .0011); slope += ((r1.xy - .5) * .34 + (r2.xy - .5) * .30) * near + (r3.xy - .5) * .16;
        float rough = clamp(.13 + sqrt(lost) * 1.1 + (1. - near) * .13, .1, .42);
        vec3 n = normalize(vec3(-slope.x, 1. - fold * .5, -slope.y));
        float nv = max(dot(n, v), .02), fr = .02 + .98 * pow(1. - nv, 5.) * (1. - rough * .9); // Fresnel für Wasser
        vec3 r = reflect(-v, n); r.y = abs(r.y) + rough * .35;
        float hgt = 0.; vec2 uv = (p0 + ${glf(SIZE / 2)}) / ${glf(SIZE)};
        if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) hgt = texture2D(depth, uv).r;
        float d = hgt * 50. - 40.;
        vec3 base = mix(vec3(.045,.125,.27), vec3(.15,.44,.50), smoothstep(-34., -3., d));
        base *= .93 + .055 * lift;
        // Licht scheint durch die Wellenkämme
        float back = pow(max(dot(-v, normalize(vec3(SUND.x, .02, SUND.z))), 0.), 3.) * max(lift + .4, 0.) * (1. - nv) ;
        base += vec3(.12,.33,.31) * back * .45 * near + vec3(.02,.065,.07) * max(lift, 0.) * near;
        vec3 c = mix(base, skyCol(r), fr);
        // Sonnenglanz (GGX)
        vec3 hv = normalize(v + SUND); float a2 = rough * rough; a2 *= a2; float nh = max(dot(n, hv), 0.), q = nh * nh * (a2 - 1.) + 1.;
        float ggx = a2 / (3.1416 * q * q) / (4. * max(nv, .12)), F = .02 + .98 * pow(1. - max(dot(hv, v), 0.), 5.);
        c += glow.rgb * vec3(1., 1.05, 1.15) * min(ggx * F * .55, 1.6);
        // Schaum: Kämme, die sich überschlagen, und Brandung am Ufer
        float bub = r2.z * .6 + r1.z * .4, crest = smoothstep(.115, .24, fold + (bub - .5) * .22) * smoothstep(.35, .62, bub) * near;
        float surf = smoothstep(.35, .8, sin(d * 1.05 + time * 1.25 + r3.z * 9. + bub * 2.) * .5 + .5) * smoothstep(-9., -1., d) * smoothstep(.30, .55, bub + smoothstep(-6., -1., d) * .3);
        float foam = max(max(crest * .85, surf), smoothstep(-2.2, -.6, d));
        c = mix(c, mix(vec3(1.), glow.rgb, .3), foam * .68 * exp(-dist * .0003));
        c = air(c, -v, dist, cameraPosition.y);
        gl_FragColor = vec4(c, 1.); }`,
  }));
  sea.frustumCulled = false; scene.add(sea); sea.layers.enable(LAYER);


  /* Wolken */
  const puffs = [], CR = rng(21);
  for (let c = 0; c < 46; c++) {
    const a = CR() * 6.283, r = 500 + Math.sqrt(CR()) * 5200, x = Math.cos(a) * r, z = Math.sin(a) * r, y = 620 + CR() * 560, big = 0.7 + CR() * 0.9, dir = CR() * 3.14;
    for (let i = 0, n = 6 + CR() * 6; i < n; i++) {
      const o = (i / n - .5) * 420 * big, rad = (60 + CR() * 60) * big * (1 - Math.abs(i / n - .5));
      puffs.push([x + Math.cos(dir) * o + (CR() - .5) * 90, y + (CR() - .3) * 36, z + Math.sin(dir) * o + (CR() - .5) * 90, rad]);
    }
  }
  const cloud = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffe3d6, emissive: 0x8f7196, emissiveIntensity: .8, flatShading: true }), puffs.length);
  puffs.forEach(([x, y, z, r], i) => { M.compose(P.set(x, y, z), Q.setFromAxisAngle(Y, i), S.set(r * 1.35, r * .62, r * 1.1)); cloud.setMatrixAt(i, M); });
  cloud.frustumCulled = false; scene.add(cloud); cloud.layers.enable(LAYER); // in Spiegelungen immer die einfachen Wolken, die Volumenwolken wären zu teuer
  let vol = null; const canVol = Clouds.supported(renderer);

  const world = {
    id: null,
    /** Karte wechseln: Generator, wird von load() Stück für Stück abgearbeitet */
    stageOf,
    /** Tageszeit: Himmel, Licht, Spiegelungen und Schatten passen immer zusammen */
    setTime(name) {
      now = name; const T = setTime(name); sun.color.copy(SUN_COLOR); sun.intensity = T.light; sun.position.copy(SUN); hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2]; fill.color.set(T.fill[0]); fill.intensity = T.fill[1];
      shadeU.value.set(T.shade); streets.cast(); city.lights(T.lamps); cloud.material.color.set(T.puff[0]); cloud.material.emissive.set(T.puff[1]); castShadows();
      skyEnv?.dispose(); skyEnv = skyEnvironment(renderer, SKY_GLSL, AIR_U); for (const m of [fine, plain, tree.material, ...city.meshes.map(m => m.material)]) m.envMap = skyEnv.texture; // Landschaft: Himmelslicht, abgedunkelt nach freier Sicht zum Himmel (splat.js)
    },
    setDetail(on) { detail = on; for (const m of land) m.material = on ? fine : plain; city.rooms(on); }, // feine Körnung und Räume hinter den Fenstern an/aus
    /** Volumenwolken an/aus; ohne sie erscheinen die einfachen Wolken */
    setClouds(on) { if (on && canVol && !vol) vol = new Clouds(scene, H, V, SIZE); if (vol) vol.on = on && canVol; if (vol?.on) cloud.layers.disable(0); else cloud.layers.enable(0); },
    /** Spiegelung der echten Umgebung an/aus */
    setProbe(on) { probe.on = on; },
    get clouds() { return vol; },
    prepare(cam, jet) { probe.update(jet, skyEnv.texture); vol?.prepare(renderer, cam, time.value); },
    update(t, cam) { time.value = t; sea.position.set(cam.x, 0, cam.z); },
    /** 0..1: wie tief ein Punkt in einer Wolke steckt */
    inCloud(p) { if (vol?.on) return 0; let m = 0; for (const [x, y, z, r] of puffs) { const a = (p.x - x) / (r * 1.3), b = (p.y - y) / (r * .62), c = (p.z - z) / (r * 1.1), d = a * a + b * b + c * c; if (d < 1.3) m = Math.max(m, 1.3 - d); } return Math.min(1, m); },
  };
  return world;
}

/** Kartenbild für das Radar: 1 Pixel pro Geländezelle */
export function mapImage() {
  const c = document.createElement('canvas'); c.width = c.height = V; const g = c.getContext('2d'), im = g.createImageData(V, V);
  for (let i = 0; i < V * V; i++) {
    const h = H[i], o = i * 4;
    if (h <= 0) continue;
    const l = h < 34 ? 120 : 145 + Math.min(100, h * .2);
    im.data[o] = l; im.data[o + 1] = l * .80; im.data[o + 2] = l * .68; im.data[o + 3] = 235;
  }
  g.putImageData(im, 0, 0); g.fillStyle = '#6b5a63'; for (const t of TOWNS) for (const [x, z] of copies(TOWNS, t, MAP.fill)) for (const b of t.boxes) if (!b.lift || b.w === b.d) g.fillRect((b.x + x - b.w / 2 + SIZE / 2) / CELL, (b.z + z - b.d / 2 + SIZE / 2) / CELL, b.w / CELL, b.d / CELL); return c;
}
