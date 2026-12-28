// Texture Splatting: sechs Bodenarten (Sand, Gras, Geröll, Schnee, Erde, Fels) mit eigener Oberfläche.
// Eine Karte sagt an jeder Stelle, wie viel wovon liegt; am Rand setzt sich durch, was höher herausragt.
import * as THREE from './three.js';
import { grainShared } from './pbr.js';
import { HALF } from './wfc.js';

const n = 256, TAU = 6.283185307;
/** Oberflächen: R,G = Gefälle, B = Höhe, A = Farbton. Alle kacheln nahtlos. */
function layers() {
  const R = (x, y, f, s) => { let k = Math.imul((x % f + f) % f + ((y % f + f) % f) * 977 + s * 131071 ^ 0x5bd1e995, 0x27d4eb2d); k ^= k >>> 15; k = Math.imul(k, 0x85ebca6b); return ((k ^ k >>> 13) >>> 0) / 4294967296; };
  const no = (u, v, f, s) => { u *= f; v *= f; const i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (R(i, j, f, s) * (1 - a) + R(i + 1, j, f, s) * a) * (1 - b) + (R(i, j + 1, f, s) * (1 - a) + R(i + 1, j + 1, f, s) * a) * b; };
  const cell = (u, v, f, s) => { u *= f; v *= f; const i = Math.floor(u), j = Math.floor(v); let a = 9, b = 9, id = 0; for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) { const dx = i + x + R(i + x, j + y, f, s) * .9 - u, dy = j + y + R(i + x, j + y, f, s + 1) * .9 - v, d = Math.sqrt(dx * dx + dy * dy); if (d < a) { b = a; a = d; id = R(i + x, j + y, f, s + 2); } else if (d < b) b = d; } return [a, b, id]; };
  const make = [
    (u, v) => { const w = no(u, v, 4, 1), r = .5 + .5 * Math.sin(TAU * (v * 9 + u * 2 + (w - .5) * 1.5)); return [.2 + r * .5 + no(u, v, 64, 2) * .22, .3 + w * .4 + r * .2, 700]; }, // Sand: Windrippel
    (u, v) => { const [a, , id] = cell(u, v, 18, 11), [c] = cell(u, v, 42, 14), w = no(u, v, 6, 17); return [(1 - a) * .55 + (1 - c) * .4, id * .45 + w * .55, 620]; }, // Gras: Büschel
    (u, v) => { const [a, b, id] = cell(u, v, 13, 21), [c, d] = cell(u, v, 31, 24), p = Math.min(1, (b - a) * 2.4), q = Math.min(1, (d - c) * 2.2); return [p * .55 * (.6 + id * .4) + q * .3, id * .7 + q * .3, 900]; }, // Geröll: Brocken
    (u, v) => [no(u, v, 4, 31) * .6 + no(u, v, 10, 32) * .3 + no(u, v, 90, 33) * .1, no(u, v, 5, 34), 420], // Schnee: weiche Verwehungen
    (u, v) => { const [a, b] = cell(u, v, 9, 41), k = Math.min(1, (b - a) * 5); return [k * .45 + no(u, v, 16, 43) * .35 + no(u, v, 60, 44) * .2, no(u, v, 8, 45) * .7 + k * .3, 620]; }, // Erde: Risse
    (u, v) => { const w = no(u, v, 5, 51), a = u + (no(u, v, 7, 55) - .5) * .09, b = v + (w - .5) * .1, [c, d, id] = cell(a, b * 2, 6, 52), [e, f] = cell(a, b * 3, 11, 56); // v = Höhe an der Wand: flache, breite Platten
      const p = Math.min(1, (d - c) * 5), q = Math.min(1, (f - e) * 4), l = (b * 14 + w * 2) % 1; return [p * .16 + id * .3 + q * .12 + l * .16 + no(u, v, 40, 53) * .16 + no(u, v, 96, 54) * .1, id * .5 + w * .3 + l * .2, 760]; }, // Fels: Platten, Bänke und Klüfte
  ];
  const d = new Uint8Array(n * n * 4 * make.length), H = new Float32Array(n * n), T = new Float32Array(n * n), c = v => Math.max(0, Math.min(255, v));
  make.forEach((f, L) => {
    let k = 0, sh = 0, st = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = f(x / n, y / n); H[y * n + x] = r[0]; T[y * n + x] = r[1]; k = r[2]; sh += r[0]; st += r[1]; }
    sh = .5 - sh / n / n; st = .5 - st / n / n; // Mittelwert 0,5: aus der Ferne bleibt der Farbton gleich
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (L * n * n + y * n + x) * 4, h = (a, b) => H[((b + n) % n) * n + (a + n) % n]; d[o] = c(128 + (h(x + 1, y) - h(x - 1, y)) * k * .55); d[o + 1] = c(128 + (h(x, y + 1) - h(x, y - 1)) * k * .55); d[o + 2] = c((h(x, y) + sh) * 255); d[o + 3] = c((T[y * n + x] + st) * 255); }
  });
  const t = new THREE.DataArrayTexture(d, n, n, make.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Karte aus Höhe, Steigung und Regen-Simulation: A = Sand, Gras, Geröll, Schnee; B = Erde, Bach, freie Sicht zum Himmel, Schlagschatten (kommt aus world.js) */
export function splatMaps(V, CELL, SIZE, H, RAIN, CUT, noise, snowAt = 400) {
  const A = new Uint8Array(V * V * 4), B = new Uint8Array(V * V * 4), S = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // Wie viel Himmel sieht der Boden? Horizont in acht Richtungen abtasten
  const DIR = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].map(([a, b]) => [a, b, Math.hypot(a, b) * CELL]), STEPS = [1, 2, 4, 7, 12, 20];
  const open = (i, j, h) => { let sum = 0; for (const [a, b, l] of DIR) { let t = 0; for (const n of STEPS) { const x = i + a * n, y = j + b * n; if (x < 0 || y < 0 || x >= V || y >= V) break; t = Math.max(t, (Math.max(0, H[y * V + x]) - Math.max(0, h)) / (l * n)); } sum += 1 / (1 + t * t); } return sum / 8; }; // cos² des Horizontwinkels
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const k = j * V + i, h = H[k]; if (h < -14) { A[k * 4] = 255; continue; }
    const l = H[j * V + Math.max(0, i - 1)], r = H[j * V + Math.min(V - 1, i + 1)], o = H[Math.max(0, j - 1) * V + i], u = H[Math.min(V - 1, j + 1) * V + i], up = 1 / Math.hypot((r - l) / CELL / 2, (u - o) / CELL / 2, 1);
    const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2, m = noise(x / 260, z / 260), q = noise(x / 95 + 40, z / 95 - 17), silt = RAIN.laid[k] * 400, cut = CUT[k];
    const land = S(13, 26, h);
    let sand = S(19 + m * 8, 7 + m * 7, h) * S(.62, .8, up);
    const snow = S(snowAt + m * 140, snowAt + 90 + m * 140, h - Math.max(-40, Math.min(40, cut * 60))) * S(.24, .44, up);
    let grass = (1 - sand) * (1 - snow) * Math.min(1, S(.7, .85, up) + (cut < -.12 ? S(.55, .7, up) * .6 : 0)) * S(470 + m * 140, 320 + m * 140, h);
    let scree = land * (1 - snow) * (S(.55, .68, up) * S(.88, .76, up) * (.35 + q * .5) + S(.62, .8, up) * S(330 + m * 140, 450 + m * 140, h) * .9 + S(9, 40, silt) * .45 * S(.62, .78, up));
    const flow = RAIN.flow[k], brook = land * S(110, 260, flow) * S(2, -12, RAIN.cut[k]);
    const earth = land * (1 - snow) * Math.min(1, S(14, 60, silt) * .55 * S(.7, .85, up) + S(.62, .8, q) * .75 * S(.72, .84, up) + S(40, 160, flow) * .5 * S(.6, .8, up));
    grass *= 1 - earth * .75; scree *= 1 - grass * .45; sand *= 1 - snow;
    const c = v => Math.round(Math.max(0, Math.min(1, v)) * 255);
    A[k * 4] = c(sand); A[k * 4 + 1] = c(grass); A[k * 4 + 2] = c(scree); A[k * 4 + 3] = c(snow); B[k * 4] = c(earth); B[k * 4 + 1] = c(brook); B[k * 4 + 2] = c(open(i, j, h)); 
  }
  return [A, B].map(d => { const t = new THREE.DataTexture(d, V, V); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; });
}

const v3 = h => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
// Je Bodenart zwei Farben, die Oberfläche mischt dazwischen
const PAL = { sand: [0xe8b880, 0xf8d29c], grass: [0x66793a, 0xa3a450], scree: [0x8c5a50, 0xc69072], snow: [0xf3d4d2, 0xfff1e6], earth: [0x7d6038, 0xbd9a58], rock: [0x98515a, 0xc97560], band: [0xd98e68, 0x84464f] };

/** Material fürs Gelände. Die Eckfarbe ist nur noch Licht (Schatten, Rinnen, Facetten), geteilt durch LIGHT. */
export const LIGHT = 1.7;
let tex;
export const streetU = { value: null }, townU = { value: null }; // Strassenkarte und Mittelpunkte der Städte (city.js)
export const shadeU = { value: new THREE.Color() }; // Farbton im Schlagschatten
export function splatMaterial(detail, maps, V, CELL, SIZE, id = '', own = {}, wrap = 0) {
  const P = { ...PAL, ...own }, C = (k, t) => `mix(${v3(P[k][0])}, ${v3(P[k][1])}, ${t})`;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .9, metalness: 0, envMapIntensity: 1.05 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { splatA: { value: maps[0] }, splatB: { value: maps[1] }, grain: { value: grainShared() }, shadeU, streetU, townU }); if (detail) s.uniforms.ground = { value: tex ||= layers() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D splatA, splatB, grain; uniform vec3 shadeU; uniform sampler2D streetU; uniform vec2 townU[4]; float gR = .9, gF = 0., gO = 1.; vec3 gN = vec3(0.);
      ${detail ? `uniform mediump sampler2DArray ground;
      // Zwei Kachelgrössen übereinander, damit sich nichts sichtbar wiederholt
      vec4 lay2(vec2 p, vec2 dx, vec2 dy){ vec4 a = textureGrad(ground, vec3(p, 5.), dx, dy), b = textureGrad(ground, vec3(p * .27 + .31, 5.), dx * .27, dy * .27); return vec4(a.xy - .5 + (b.xy - .5) * 1.1, mix(a.zw, b.zw, .5)); }
      vec4 lay(vec2 p, vec2 dx, vec2 dy, float l){ vec4 a = textureGrad(ground, vec3(p, l), dx, dy), b = textureGrad(ground, vec3(p.yx * .23 + .31, l), dx.yx * .23, dy.yx * .23); return vec4(a.xy - .5 + (b.yx - .5) * .7, mix(a.zw, b.zw, .42)); }` : ''}`)
      .replace('#include <color_fragment>', `{
        vec3 fn = normalize(cross(dFdx(vW), dFdy(vW))); vec2 suv = ((vW.xz + ${(SIZE / 2).toFixed(1)}) / ${CELL.toFixed(1)} + .5) / ${V.toFixed(1)};
        vec4 A = texture2D(splatA, suv); vec4 B4 = texture2D(splatB, suv); vec3 B = B4.xyz; gO = mix(1., pow(B4.z, 1.5), smoothstep(-2., 10., vW.y)); float big = texture2D(grain, vW.xz / 1900.).z, mid = ${detail ? 'texture2D(grain, vW.zx / 420. + .4).z' : 'big'};
        float steep = smoothstep(.80, .60, abs(fn.y)); gF = exp(-vViewPosition.z * .0011);
        A.xy *= 1. - steep * .85; A.x *= smoothstep(48., 32., vW.y); B.x *= 1. - steep * .7; A.w *= 1. - smoothstep(.36, .2, abs(fn.y));
        float rock = max(max(0., 1. - A.x - A.y - A.z - A.w - B.x), steep * .85 * (1. - A.w * .92));
        // Fels: Gesteinsschichten folgen der Höhe und sind leicht gewellt
        float t = vW.y + (big - .5) * 130. + (mid - .5) * 34., st = texture2D(grain, vec2(t / 420., .37)).z, st2 = ${detail ? 'texture2D(grain, vec2(t / 95., .71)).z' : 'st'};
        float brk = ${detail ? 'smoothstep(.3, .62, texture2D(grain, vec2(vW.x + vW.z, vW.y * 2.5) / 760.).z)' : '.6'}; // Schichten brechen ab
        float bandA = smoothstep(.50, .60, st * .65 + st2 * .35), bandB = smoothstep(.46, .37, st * .6 + st2 * .4);
        vec4 Ls = vec4(0., 0., .5, .5), Lg = Ls, Lc = Ls, Lw = Ls, Le = Ls, Lr = Ls; vec3 nR = vec3(0.);
        ${detail ? `
        vec2 p = vW.xz / 34., dx = dFdx(p), dy = dFdy(p); vec3 bw = abs(fn); bw = bw * bw; bw *= bw; bw /= bw.x + bw.y + bw.z;
        vec2 px = vW.zy / 64., py = vW.xz / 64., pz = vW.xy / 64., pxx = dFdx(px), pxy = dFdy(px), pyx = dFdx(py), pyy = dFdy(py), pzx = dFdx(pz), pzy = dFdy(pz);
        if (A.x > .03) Ls = lay(p * 1.5, dx * 1.5, dy * 1.5, 0.);
        if (A.y > .03) Lg = lay(p * 1.2, dx * 1.2, dy * 1.2, 1.);
        if (A.z > .03) Lc = lay(p, dx, dy, 2.);
        if (A.w > .03) Lw = lay(p * .6, dx * .6, dy * .6, 3.);
        if (B.x > .03) Le = lay(p, dx, dy, 4.);
        if (rock > .03) { Lr = vec4(0.); // von drei Seiten, sonst verzerrt es an Wänden
          if (bw.x > .02) { vec4 q = lay2(px, pxx, pxy); Lr += q * bw.x; nR += vec3(0., q.y, q.x) * bw.x; }
          if (bw.y > .02) { vec4 q = lay2(py, pyx, pyy); Lr += q * bw.y; nR += vec3(q.x, 0., q.y) * bw.y; }
          if (bw.z > .02) { vec4 q = lay2(pz, pzx, pzy); Lr += q * bw.z; nR += vec3(q.x, q.y, 0.) * bw.z; } }` : ''}
        // Höhenabgleich: Steine schauen durchs Gras, Sand füllt die Ritzen
        float jag = (mid - .5) * .5;
        vec4 a = A + step(.01, A) * (vec4(Ls.z, Lg.z, Lc.z, Lw.z) - .5) * .95 + step(.01, A) * vec4(jag, -jag, jag * .6, -jag); vec2 b = vec2(B.x, rock) + step(.01, vec2(B.x, rock)) * (vec2(Le.z, Lr.z) - .5) * .95;
        float top = max(max(max(a.x, a.y), max(a.z, a.w)), max(b.x, b.y)) - .22; a = max(a - top, 0.); b = max(b - top, 0.); float sum = 1. / (a.x + a.y + a.z + a.w + b.x + b.y); a *= sum; b *= sum;
        vec3 rk = ${C('rock', 'clamp(Lr.w * 1.4 - .2, 0., 1.)')}; rk = mix(rk, ${v3(P.band[0])}, bandA * .5 * brk); rk = mix(rk, ${v3(P.band[1])}, bandB * .5 * (1.2 - brk));
        vec3 c = ${C('sand', 'Ls.w')} * a.x + ${C('grass', 'clamp(Lg.w * .8 + (big - .5) * 2.2 + (mid - .5) * .9 + .1, 0., 1.)')} * a.y + ${C('scree', 'Lc.w')} * a.z + ${C('snow', 'Lw.w')} * a.w + ${C('earth', 'Le.w')} * b.x + rk * b.y;
        float hh = Ls.z * a.x + Lg.z * a.y + Lc.z * a.z + Lw.z * a.w + Le.z * b.x + Lr.z * b.y;
        c *= mix(1., .55 + hh * .9, a.w > .5 ? .35 : .9); // Ritzen dunkler
        gR = .95 * a.x + 1. * a.y + .92 * a.z + .46 * a.w + .94 * b.x + .86 * b.y + (hh - .5) * .3;
        gN = vec3(Ls.x, 0., Ls.y) * a.x * .5 + vec3(Lg.x, 0., Lg.y) * a.y * .9 + vec3(Lc.x, 0., Lc.y) * a.z * 1.2 + vec3(Lw.x, 0., Lw.y) * a.w * .6 + vec3(Le.x, 0., Le.y) * b.x + nR * b.y * 1.25;
        float shore = smoothstep(6.5, 1.5, vW.y + (hh - .5) * 2.), wet = max(shore, B.y * smoothstep(.75, .35, hh * .6 + .2)); // Nässe sammelt sich in Vertiefungen
        c *= 1. - wet * .38; gR = mix(gR, .34, wet * .8); c = mix(c, ${v3(0x3f6f86)}, smoothstep(.45, .95, B.y) * .6); c = mix(c, ${v3(0x3c6f78)}, smoothstep(1., -3., vW.y));
        // Strassen, Höfe und Gebäudeschatten
        float dim = B4.w; for (int i = 0; i < 4; i++) { vec2 q = vW.xz - townU[i]; ${wrap ? `q -= ${wrap.toFixed(1)} * floor(q / ${wrap.toFixed(1)} + .5);` : ''} if (max(abs(q.x), abs(q.y)) < ${(HALF - 1).toFixed(1)}) {
          vec4 t = textureGrad(streetU, (q / ${(HALF * 2).toFixed(1)} + .5 + vec2(i & 1, i >> 1)) * .5, dFdx(vW.xz) / ${(HALF * 4).toFixed(1)}, dFdy(vW.xz) / ${(HALF * 4).toFixed(1)}); float wear = .82 + mid * .36, m = max(t.r, t.b);
          c = mix(c, vec3(.42, .38, .35) * wear, t.b * .9); c = mix(c, vec3(.075, .075, .085) * wear * 1.15, t.r); c = mix(c, vec3(.80, .74, .60), t.g * .85); gR = mix(gR, .82, m); gN *= 1. - m * .85; dim = max(dim, t.a * .95); } }
        diffuseColor.rgb *= c * mix(vec3(1.), shadeU, dim * .75) * vColor.rgb * ${LIGHT.toFixed(2)}; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR, .08, 1.);')
      // Umgebungslicht: verdeckter Himmel fehlt, dafür kommt Licht von den Nachbarwänden zurück
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(vec3(.24) + diffuseColor.rgb * .9, vec3(1.), gO); reflectedLight.indirectSpecular *= gO;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - (viewMatrix * vec4(gN, 0.)).xyz * 1.7 * gF);');
  };
  m.customProgramCacheKey = () => 'splat' + detail + id; return m;
}
