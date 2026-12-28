// Städte: Bauplätze, Gebäude aus den WFC-Kacheln, Kollision, Strassenkarte und Fassaden
import * as THREE from './three.js';
import { collapse, TILE, GRID, HALF } from './wfc.js';
import { SUN, SUN_COLOR } from './atmo.js';
import { ROOMS } from './rooms.js';
import { grainShared } from './pbr.js';

const px = 1024; // Bildpunkte je Stadt
/** Alle Städte berechnen. land(x,z): Geländehöhe */
export function* makeTowns(land, noise, rng, { sites, square, tall = 1, reach = 330, wrap = 0, canal = 0 }) {
  const list = []; for (const site of sites) { const t = oneTown(land, noise, rng, site, { square, tall, reach }); if (t) list.push(t); yield; }
  list.wrap = wrap; list.gates = null; if (canal) list.gates = canalGates(rng(77), wrap, land); return list;
}
const near = (v, w) => w ? v - w * Math.round(v / w) : v; // in die nächste Wiederholung der Stadt schieben
/** Torhäuser über den Kanälen: zwei Beine am Ufer, oben ein Gebäude quer darüber */
function canalGates(rand, wrap, land) {
  const boxes = [], y = land(70, 70) - .5, col = [0x9fb4c4, 0xd9a07c, 0x8796a8, 0xe6cfae, 0xb9795f, 0xcfd6da];
  const gate = (along, x, z) => { const open = 44 + rand() * 26, up = 26 + rand() * 60, deep = 22 + rand() * 16, c = col[rand() * 6 | 0], seed = Math.floor(rand() * 997), add = (o, w, h, lift) => boxes.push({ x: along ? x + o : x, z: along ? z : z + o, w: along ? w : deep, d: along ? deep : w, y: y + lift, h, col: c, roof: 0, turn: 0, seed, lift }); add(-42, 14, open + 1, 0); add(42, 14, open + 1, 0); add(0, 98, up, open); };
  for (const line of [0, wrap / 2]) for (const at of [-760, -320, 330, 770]) { gate(true, line, at + (rand() - .5) * 90); gate(false, at + (rand() - .5) * 90, line); }
  return { cx: 0, cz: 0, boxes };
}
function oneTown(land, noise, rng, [cx, cz, rich, seed], { square, tall, reach }) {
    const rand = rng(seed), at = i => (i + .5) * TILE - HALF, low = (i, j) => { let a = 1e9, b = -1e9; for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const h = land(cx + at(i) + p * (square ? 29 : 13), cz + at(j) + q * (square ? 29 : 13)); a = Math.min(a, h); b = Math.max(b, h); } return [a, b]; };
    const core = (i, j) => { const x = at(i), z = at(j); return Math.max(0, 1 - Math.sqrt(x * x + z * z) / reach) * rich; };
    const ok = []; for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const [a, b] = low(i, j), x = at(i), z = at(j); ok.push(a > 8 && b < 175 && b - a < (square ? 2 : 11) && (square || Math.sqrt(x * x + z * z) < 355 - 120 * noise((cx + x) / 140, (cz + z) / 140))); }
    const res = collapse(rand, (i, j) => ok[j * GRID + i], core, square); if (!res) return null;
    const holes = [], boxes = [], cells = Array.from({ length: GRID * GRID }, () => []), trees = [];
    // Kasten in Kachel-Koordinaten (Eingang zeigt nach -z), wird mit der Kachel gedreht
    const put = (i, j, turn, x, z, w, d, h, col, roof = 0, base = null) => {
      for (let t = 0; t < turn; t++) [x, z, w, d] = [-z, x, d, w]; const X = cx + at(i) + x, Z = cz + at(j) + z; let lo = base; if (base === null) { lo = 1e9; for (const p of [-1, 1]) for (const q of [-1, 1]) lo = Math.min(lo, land(X + p * w / 2, Z + q * d / 2)); lo -= .5; }
      const b = { x: X, z: Z, w, d, y: lo, h, col, roof, turn, seed: Math.floor(rand() * 997) }; boxes.push(b); cells[j * GRID + i].push(b); return b;
    };
    if (square) bigHouses(res.tiles, boxes, cells, trees, rand, core, (i, j) => [cx + at(i), cz + at(j), land(cx + at(i), cz + at(j)) - .5], holes);
    else res.tiles.forEach((t, c) => {
      const i = c % GRID, j = c / GRID | 0, d = core(i, j), r = rand;
      if (t.kind === 'haus') { const k = r() < .55 ? 2 : 1; for (let q = 0; q < k; q++) { const w = 9 + r() * 3; put(i, j, t.turn, k === 2 ? q * 13 - 6.5 : (r() - .5) * 8, -3 + r() * 5, w, 8 + r() * 3, 5.5 + r() * 3, [0xf0dcc0, 0xe8c9a8, 0xf4ead8, 0xd9b79a][r() * 4 | 0], 1); } trees.push([i, j, 6, 10], [i, j, -9, 9]); }
      else if (t.kind === 'block') { const h = 11 + r() * 12 + d * 26, col = [0xd9a07c, 0xe6cfae, 0xb9795f, 0xcfc4b8, 0xa9b0b8][r() * 5 | 0], cut = r() < .45; put(i, j, t.turn, 0, -4, 25, 15, h, col); if (cut) put(i, j, t.turn, r() < .5 ? -7 : 7, 7, 10, 9, h * .7, col); else trees.push([i, j, 5, 9], [i, j, -7, 10]); }
      else if (t.kind === 'turm') {
        const h = 34 + d * d * 95 * tall * (.6 + r() * .7), col = [0x9fb4c4, 0xcfd6da, 0x8796a8, 0xb8a894, 0x6f8296][r() * 5 | 0], w = 15 + r() * 5, a = put(i, j, t.turn, 0, -1, 24, 22, 7 + r() * 5, 0xb4aca6);
        const b = put(i, j, t.turn, 0, -1, w, w, h * (.62 + r() * .3), col, 0, a.y), top = b.y + b.h; if (h > 52) { const q = put(i, j, t.turn, 0, -1, w * .72, w * .72, b.h + h * .28, col, 0, a.y); q.seed = b.seed; if (h > 75) put(i, j, 0, 0, -1, .9, .9, q.h + 16, 0x5c5f68, 3, a.y); } else put(i, j, t.turn, (r() - .5) * 5, 1, 5, 4, b.h + 3, 0x8d8a88, 2, a.y);
      } else if (t.kind === 'park') for (let q = 0; q < 5; q++) trees.push([i, j, (r() - .5) * 22, (r() - .5) * 22]);
    });
    return { cx, cz, tiles: res.tiles, holes, boxes, cells, attempt: res.attempt, trees: trees.map(([i, j, x, z]) => [cx + at(i) + x, cz + at(j) + z]) };
}
const HOLE = 38; // Breite der Durchflüge
/** Grossstadt: jedes Haus ist gross und hat unten eine Öffnung zum Durchfliegen, hohe Türme oben noch eine.
 *  Öffnungen, die auf ein anderes Haus zeigen, gehen dort weiter: man fliegt durch eine ganze Häuserreihe und kommt immer im Freien heraus. */
function bigHouses(tiles, boxes, cells, trees, rand, core, spot, holes) {
  const n = GRID, m = n >> 1, isHouse = c => tiles[c] && ['haus', 'block', 'turm'].includes(tiles[c].kind), pass = new Uint8Array(n * n), H = new Float32Array(n * n), step = [n, 1]; // pass: 1 in z-Richtung offen, 2 in x-Richtung
  tiles.forEach((t, c) => { if (!isHouse(c)) return; const d = core(c % n, c / n | 0); pass[c] = t.turn % 2 ? 2 : 1; H[c] = t.kind === 'haus' ? 58 + rand() * 20 : t.kind === 'block' ? 66 + rand() * 60 : Math.min(310, 100 + d * d * 210 * (.35 + rand() * .9)); });
  for (let more = true; more;) { more = false; for (let c = 0; c < n * n; c++) for (const a of [0, 1]) if (pass[c] >> a & 1) for (const e of [-2, -1, 1, 2].map(k => c + k * step[a])) if (isHouse(e) && !(pass[e] >> a & 1)) { // auch gegenüber der Strasse
        pass[e] |= 1 << a; more = true; } }
  const add = (c, b) => { b = { roof: 0, turn: 0, lift: 0, ...b }; boxes.push(b); cells[c].push(b); return b; };
  // Häuser, die eine Strasse überspannen; die Nachbarn müssen hoch genug sein, um sie zu tragen
  tiles.forEach((t, c) => { const i = c % n, j = c / n | 0; if (t.kind !== 'gerade' || i === m || j === m) return; const along = t.edge[0] === 'r', s = along ? 1 : n; if (!isHouse(c - s) || !isHouse(c + s) || rand() > .3) return;
    const [X, Z, y] = spot(i, j), open = 46 + rand() * 12, h = 12 + rand() * 14; for (const e of [c - s, c + s]) H[e] = Math.max(H[e], 86);
    const b = add(c, { x: X, z: Z, w: along ? 74 : 22, d: along ? 22 : 74, y: y + open, h, col: [0x9fb4c4, 0xcfd6da, 0xd9a07c, 0xe6cfae][rand() * 4 | 0], seed: Math.floor(rand() * 997), lift: open }); cells[c - s].push(b); cells[c + s].push(b); });
  tiles.forEach((t, c) => {
    const i = c % n, j = c / n | 0, [X, Z, y] = spot(i, j); if (t.kind === 'park') for (let q = 0; q < 14; q++) trees.push([i, j, (rand() - .5) * 56, (rand() - .5) * 56]); if (!isHouse(c)) return;
    const col = (t.kind === 'turm' ? [0x9fb4c4, 0xcfd6da, 0x8796a8, 0xb8a894, 0x6f8296] : [0xd9a07c, 0xe6cfae, 0xb9795f, 0xcfc4b8, 0xa9b0b8])[rand() * 5 | 0], seed = Math.floor(rand() * 997), S = 57, h = H[c], tall = h > 100, box = (x, z, w, d, lo, hi, lift, more) => add(c, { x: X + x, z: Z + z, w, d, y: y + lo, h: hi - lo, col, seed, up: lo, lift: lift ? lo : 0, ...more });
    const legs = (p, lo, hi) => { const w = (S - HOLE) / 2, o = (HOLE + w) / 2; if (p === 3) for (const a of [-o, o]) for (const b of [-o, o]) box(a, b, w, w, lo, hi); else for (const a of [-o, o]) p === 1 ? box(a, 0, w, S, lo, hi) : box(0, a, S, w, lo, hi); };
    const open = 36 + rand() * 5; legs(pass[c], 0, open + .5); for (const a of [1, 2]) if (pass[c] & a) holes.push([X, y + 1, Z, a, open]);
    // zweite Öffnung weiter oben, nur wo davor und dahinter kein Haus im Weg steht
    let sky = 0, way = 0; if (h > 150) for (let q = 0; q < 6 && !sky; q++) { const lo = 90 + rand() * (h - 150), a = rand() * 2 | 0; if ([-2, -1, 1, 2].every(k => { const e = H[c + k * step[a]] || 0; return e + (e > 130 ? 56 : 7) < lo; })) { sky = lo; way = 1 << a; } }
    if (sky) { holes.push([X, y + sky, Z, way, 38]); box(0, 0, S, S, open, sky, true, { way: pass[c] }); legs(way, sky - .5, sky + 38.5); box(0, 0, S, S, sky + 38, h, true, { way }); }
    else { const cut = tall && rand() < .6 ? Math.max(88, h * (.5 + rand() * .25)) : h; box(0, 0, S, S, open, cut, true, { way: pass[c] }); if (cut < h) box(0, 0, S * .7, S * .7, cut - .5, h); } // oben schmaler
    if (h > 130) { const top = 14 + rand() * 12; box(0, 0, 26, 26, h - .5, h + top); box(0, 0, 1.4, 1.4, h + top - 1, h + top + 26, false, { col: 0x5c5f68, roof: 3 }); } else box((rand() - .5) * 24, 8, 12, 9, h - .5, h + 5, false, { col: 0x8d8a88, roof: 2 });
  });
  for (const p of [4, 6, 11, 13]) for (const along of [true, false]) { // Tore über der Allee
    const i = along ? m : p, j = along ? p : m, c = j * n + i, s = along ? 1 : n; if (tiles[c - s].kind !== 'park' || tiles[c + s].kind !== 'park') continue; const [X, Z, y] = spot(i, j), open = 56 + rand() * 30, o = { col: [0x9fb4c4, 0xcfd6da, 0xd9a07c, 0x8796a8][rand() * 4 | 0], seed: Math.floor(rand() * 997) };
    const b = add(c, { ...o, x: X, z: Z, w: along ? 90 : 34, d: along ? 34 : 90, y: y + open, h: 34 + rand() * 60, lift: open }); for (const q of [-1, 1]) { cells[c + q * s].push(b); const leg = add(c + q * s, { ...o, x: X + (along ? q * 39 : 0), z: Z + (along ? 0 : q * 39), w: along ? 12 : 34, d: along ? 34 : 12, y, h: open + .5 }); cells[c].push(leg); } }
}
/** Oberkante eines Gebäudes an dieser Stelle, sonst -1e9. Mit y zählen Häuser nicht, unter denen man gerade durchfliegt */
export function roofAt(towns, x, z, y = 1e9) {
  const W = towns.wrap; let top = -1e9;
  if (towns.gates) for (const b of towns.gates.boxes) { let a = x - b.x; a -= W * Math.round(a / W); if (Math.abs(a) >= b.w / 2) continue; let c = z - b.z; c -= W * Math.round(c / W); if (Math.abs(c) < b.d / 2 && y >= b.y - 1.5) top = Math.max(top, b.y + b.h); }
  for (const t of towns) {
    let a = x - t.cx, c = z - t.cz; if (W) { a -= W * Math.round(a / W); c -= W * Math.round(c / W); } const u = a + HALF, v = c + HALF; if (u < 0 || v < 0 || u >= HALF * 2 || v >= HALF * 2) continue;
    const X = t.cx + a, Z = t.cz + c; for (const b of t.cells[(v / TILE | 0) * GRID + (u / TILE | 0)]) if (Math.abs(X - b.x) < b.w / 2 && Math.abs(Z - b.z) < b.d / 2 && y >= b.y - 1.5) top = Math.max(top, b.y + b.h); return top;
  }
  return top;
}
/** Steht hier etwas aus der Stadt? (keine Bäume auf Strassen) */
export const inTown = (towns, x, z) => towns.some(t => { const u = near(x - t.cx, towns.wrap) + HALF, v = near(z - t.cz, towns.wrap) + HALF; return u >= 0 && v >= 0 && u < HALF * 2 && v < HALF * 2 && t.tiles[(v / TILE | 0) * GRID + (u / TILE | 0)].kind !== 'frei'; });
/** Verschiebungen, mit denen sich ein Viertel wiederholt, bis das Gebiet voll ist */
export function copies(towns, t, fill) { const W = towns.wrap; if (!W) return [[0, 0]]; const o = []; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.hypot(Math.max(0, Math.abs(t.cx + a * W) - 430), Math.max(0, Math.abs(t.cz + b * W) - 430)) < fill - 430) o.push([a * W, b * W]); return o; }

/** Strassenkarte: R Asphalt, G Markierung, B Gehweg und Hof, A Schatten der Gebäude */
export function streetMap(towns) {
  const S = px / (GRID * TILE), c = document.createElement('canvas'); c.width = c.height = px * 2; const g = c.getContext('2d', { willReadFrequently: true }), s2 = document.createElement('canvas'); s2.width = s2.height = px * 2; const q = s2.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, px * 2, px * 2);
  towns.forEach((t, k) => t.tiles.forEach((tile, n) => {
    const i = n % GRID, j = n / GRID | 0; g.setTransform(S, 0, 0, S, (k % 2) * px + (i + .5) * TILE * S, (k >> 1) * px + (j + .5) * TILE * S); const big = TILE / 28; g.scale(big, big); const R = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); }, o = 14.05;
    if (tile.kind === 'turm' || tile.kind === 'block') R('#0000ff', -o, -o, o * 2, o * 2); else if (tile.kind === 'haus') { g.rotate(tile.turn * Math.PI / 2); R('#0000c0', -8, -o, 3, 10); R('#0000c0', 5, -o, 3, 10); }
    else if (tile.edge.includes('r')) {
      const arms = [0, 1, 2, 3].filter(s => tile.edge[s] === 'r'), T = f => arms.forEach(s => { g.save(); g.rotate(s * Math.PI / 2); f(); g.restore(); });
      R('#0000ff', -o, -o, o * 2, o * 2); R('#ff0000', -9, -9, 18, 18); T(() => R('#ff0000', -9, -o, 18, o));
      T(() => { g.fillStyle = '#ffff00'; const from = arms.length > 2 ? 11 : 1; for (let y = from; y < 14; y += 6.5 / big) for (const x of big > 1 ? [-4.5, 0, 4.5] : [0]) g.fillRect(x - .35 / Math.sqrt(big), -y - 3.2 / big, .7 / Math.sqrt(big), 3.2 / big); if (arms.length > 2) for (let x = -7.6; x < 8; x += 2.2) g.fillRect(x, -11.6, 1.2, 2.4); }); // Mittellinie, Zebrastreifen
    } else if (tile.kind === 'park') { R('#000090', -1.4, -o, 2.8, o * 2); R('#000090', -o, -1.4, o * 2, 2.8); g.fillStyle = '#0000d0'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); }
  }));
  const base = g.getImageData(0, 0, px * 2, px * 2).data, data = new Uint8Array(base), tex = new THREE.DataTexture(data, px * 2, px * 2); tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8;
  /** Schatten für den aktuellen Sonnenstand */
  tex.cast = () => {
    q.setTransform(1, 0, 0, 1, 0, 0); q.fillStyle = '#000'; q.fillRect(0, 0, px * 2, px * 2); const f = Math.sqrt(SUN.x * SUN.x + SUN.z * SUN.z), sx = -SUN.x / f, sz = -SUN.z / f, len = f / SUN.y;
    towns.forEach((t, k) => { q.save(); q.beginPath(); q.setTransform(1, 0, 0, 1, 0, 0); q.rect((k % 2) * px, (k >> 1) * px, px, px); q.clip(); q.setTransform(S, 0, 0, S, (k % 2) * px + (HALF - t.cx) * S, (k >> 1) * px + (HALF - t.cz) * S);
      for (const b of t.boxes) { if (b.roof === 3) continue; const L = Math.min(150, b.h * len), X = b.w / 2, Z = b.d / 2, dx = sx * L, dz = sz * L, up = Math.min(150, (b.up || b.lift || 0) * len); q.save(); q.translate(sx * up, sz * up); q.fillStyle = '#fff'; q.beginPath(); // Grundriss entlang der Sonne verschoben
        const P = [[-X, -Z], [X, -Z], [X, Z], [-X, Z]]; for (let e = 0; e < 4; e++) { const a = P[e], c = P[(e + 1) % 4]; q.moveTo(b.x + a[0], b.z + a[1]); q.lineTo(b.x + c[0], b.z + c[1]); q.lineTo(b.x + c[0] + dx, b.z + c[1] + dz); q.lineTo(b.x + a[0] + dx, b.z + a[1] + dz); q.closePath(); q.fill(); q.beginPath(); } q.restore(); }
      q.restore(); });
    const s = q.getImageData(0, 0, px * 2, px * 2).data; for (let i = 0; i < s.length; i += 4) data[i + 3] = s[i]; tex.needsUpdate = true;
  };
  tex.cast(); return tex;
}

const lamps = { value: 0 }, inside = { rooms: { value: 1 }, sky: { value: 0 }, sunDir: { value: SUN }, sunCol: { value: SUN_COLOR } };
/** Häuser als Instanzen: Wände mit Fenstern, Dächer, Antennen */
export function buildCity(scene, towns, time, fill = 0) {
  const M = new THREE.Matrix4(), col = new THREE.Color(), meshes = [], mat = new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, envMapIntensity: 1.05 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { lamps, time, ...inside, grain: { value: grainShared() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 dim; varying vec3 vL, vNo, vEye; varying vec4 vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position * dim.xyz; vEye = modelMatrix[3].xyz + instanceMatrix[3].xyz + vL - cameraPosition; vNo = normal; vD = dim;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL, vNo, vEye; varying vec4 vD; uniform float lamps; uniform sampler2D grain; float cR = .85, cM = 0.; vec3 cE = vec3(0.);\nfloat h2(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7); }' + ROOMS)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 n0 = step(.5, abs(vNo)); float way = floor(max(vD.w, 0.) / 2000.), over = mod(way, 2.) * n0.z + step(1.5, way) * n0.x, sd = floor(abs(vD.w) + .2) - way * 2000., house = step(.45, fract(abs(vD.w) + .2)); // + .2 gegen Rundungsflimmern
          vec3 n = abs(vNo); float dirt = texture2D(grain, vec2(vL.x + vL.z + sd, vL.y) / 40.).z;
          if (vD.w < -1.5) diffuseColor.rgb *= .8; else if (vD.w < 0.) { cE = vec3(1., .06, .03) * step(vD.y - 1.6, vL.y) * step(.5, fract(time * .6)) * 3.; } // Antenne mit Blinklicht
          else if (vNo.y < -.5) { diffuseColor.rgb *= .5; vec2 g = abs(fract(vL.xz / 9.5 + .5) - .5) * 9.5, a = fwidth(vL.xz) + .02; float strip = (1. - smoothstep(.45, .45 + a.x, g.x)) * (1. - smoothstep(3.2, 3.2 + a.y, g.y)); cE = vec3(1., .86, .62) * (strip * 2.6 + .10); } // Decke der Durchflüge mit Lampen
          else if (n.y > .5) diffuseColor.rgb = mix(vec3(.30, .29, .30), diffuseColor.rgb, .35) * (.8 + dirt * .4); // Flachdach
          else {
            float u = n.x > .5 ? vL.z + vD.z * .5 : vL.x + vD.x * .5, w = n.x > .5 ? vD.z : vD.x, office = step(.5, fract(sd * .37 + .004)) * (1. - house) * step(24., vD.y);
            float cw = w / max(1., floor(w / mix(3.4, 2.2, office))), ch = mix(3.3, 3.6, office); vec2 c = vec2(u / cw, vL.y / ch), id = floor(c), f = fract(c), aa = fwidth(c) + 1e-4;
            vec2 lo = mix(vec2(.26, .30), vec2(.07, .16), office), hi = mix(vec2(.74, .80), vec2(.93, .92), office), e = smoothstep(lo - aa, lo + aa, f) * (1. - smoothstep(hi - aa, hi + aa, f)); float win = e.x * e.y * step(.5, id.y + .5 - house * .5) * step(vL.y, vD.y - .8);
            float cover = (hi.x - lo.x) * (hi.y - lo.y), far = clamp(max(aa.x, aa.y) * 1.6 - .35, 0., 1.); win = mix(win, cover, far);
            float wide = mix(1., 3., office); vec2 rid = vec2(floor(id.x / wide), id.y); // Büros: ein Raum über drei Fenster
            float side = (n.x > .5 ? 17. : 0.) + (vNo.x + vNo.z > 0. ? 5. : 0.), r = h2(rid + sd * vec2(1.7, 3.1) + side), lit = step(1. - lamps, r), on = mix(lit, lamps, far);
            diffuseColor.rgb *= (.86 + dirt * .28) * (1. - .22 * smoothstep(3., 0., vL.y)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.05, .07, .10), vec3(.10, .17, .24), office), win);
            cR = mix(.85, .12, win); cM = win * .55; cE = mix(vec3(1., .62, .26), vec3(1., .82, .55), fract(r * 7.)) * win * on * (.7 + .6 * fract(r * 13.)) * 1.15;
            float near = rooms * (1. - smoothstep(.10, .24, max(aa.x, aa.y)));
            if (near > .01 && win > .01) { // aus der Nähe: echte Tiefe hinter der Scheibe
              vec3 ray = normalize(vEye), nn = vNo, s = vec3(n.x > .5 ? sunDir.z : sunDir.x, sunDir.y, dot(sunDir, nn)); vec3 v = vec3(n.x > .5 ? ray.z : ray.x, ray.y, max(-dot(ray, nn), .02));
              vec4 B = vec4(rid.x * wide * cw, rid.y * ch, min(w, (rid.x + 1.) * wide * cw), (rid.y + 1.) * ch - .25); float k = fract(r * 61.7 + sd * .013), D = min(mix(4.6, 6.5, office), (n.x > .5 ? vD.x : vD.z) * .8);
              vec2 q = vec2(u, min(vL.y, B.w - .01)), wf = (f - lo) / (hi - lo); vec3 col = room(q, v, B, D, k, lit, office, s, vec2(cw, ch), lo, hi); vec4 cur = blind(wf, h2(id + sd + side + 3.), office, lit, (hi - lo) * vec2(cw, ch)); col = mix(col, cur.rgb, cur.a);
              float glass = .06 + .94 * pow(1. - v.z, 5.); // flach betrachtet spiegelt die Scheibe
              cE = mix(cE, col * win * (1. - glass) * .92, near); cM = mix(cM, 0., near * win); cR = mix(cR, .06, near * win); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02), near * win); }
            cE += vec3(1., .70, .30) * over * (1. - smoothstep(.8, 1.1, vL.y)) * 1.8; // leuchtende Kante zeigt, wo es durchgeht
          } }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cM;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cE;');
  };
  const rg = new THREE.BufferGeometry(), v = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5], [-.5, 1, 0], [.5, 1, 0]], tri = [[0, 4, 5], [0, 5, 1], [2, 5, 4], [2, 4, 3], [3, 4, 0], [1, 5, 2]];
  rg.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat().flatMap(i => v[i]), 3)); rg.computeVertexNormals();
  const tiles = new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), Z = new THREE.Vector3();
  // Jedes Viertel ist ein eigenes Netz (was hinter der Kamera liegt, wird nicht gezeichnet); Wiederholungen teilen sich die Daten
  const place = (first, t, far = first.count) => { for (const [x, z] of copies(towns, t, fill)) { const m = new THREE.InstancedMesh(first.geometry, first.material, 0); m.count = Math.hypot(t.cx + x, t.cz + z) > 2150 ? far : first.count; m.instanceMatrix = first.instanceMatrix; m.instanceColor = first.instanceColor; m.boundingSphere = first.boundingSphere; m.position.set(x, 0, z); m.updateMatrix(); m.matrixAutoUpdate = false; if (m.count) scene.add(m); meshes.push(m); } }; // weit weg nur die hohen Häuser
  for (const t of [...towns, ...(towns.gates ? [towns.gates] : [])]) {
    const all = [...t.boxes].sort((a, b) => b.h - a.h), g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), dim = new Float32Array(all.length * 4), mesh = new THREE.InstancedMesh(g, mat, all.length);
    all.forEach((b, i) => { M.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z); mesh.setMatrixAt(i, M); mesh.setColorAt(i, col.set(b.col)); dim.set([b.w, b.h, b.d, b.roof === 3 ? -1 : b.roof === 2 ? -2 : b.seed + (b.roof ? .5 : 0) + (b.lift ? 2000 * (b.way || (b.w > b.d ? 1 : 2)) : 0)], i * 4); });
    g.setAttribute('dim', new THREE.InstancedBufferAttribute(dim, 4)); mesh.computeBoundingSphere(); place(mesh, t, towns.wrap ? all.filter(b => b.h > 30).length : all.length);
    const h = all.filter(b => b.roof === 1); if (!h.length) continue; const roof = new THREE.InstancedMesh(rg, tiles, h.length);
    h.forEach((b, i) => { const t = b.w < b.d; M.compose(P.set(b.x, b.y + b.h, b.z), Q.setFromAxisAngle(Y, t ? Math.PI / 2 : 0), Z.set((t ? b.d : b.w) + 1.4, 3.6, (t ? b.w : b.d) + 1.6)); roof.setMatrixAt(i, M); roof.setColorAt(i, col.set([0xa8503c, 0xb9634a, 0x8d4a44, 0x6d5560][b.seed % 4])); });
    roof.computeBoundingSphere(); place(roof, t, towns.wrap ? 0 : h.length);
  }
  return { meshes, lights(v) { lamps.value = v; inside.sky.value = Math.min(1, .35 + SUN.y * 1.1); }, rooms(on) { inside.rooms.value = on ? 1 : 0; } };
}
