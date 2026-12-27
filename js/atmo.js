// Atmosphärische Streuung: Himmelsfarbe und Luftperspektive aus der Physik des Lichts
//  Rayleigh = Luftmoleküle (streuen Blau stärker als Rot), Mie = Dunst (heller Schein um die Sonne), Ozon (schluckt Gelbgrün, macht den Zenit violett)
import * as THREE from './three.js';

export const SUN = new THREE.Vector3(0.34, 0.17, -0.92).normalize();
const AIR = {
  thick: 3.6,                                   // dichtere Luft als auf der Erde: Abendrot schon bei höherer Sonne
  ray: [5.8e-6, 13.5e-6, 33.1e-6], hr: 8000,    // Rayleigh pro Meter, Skalenhöhe
  mie: 9e-6, mieAbs: 1.1, hm: 1300, g: 0.78,  // Dunst
  ozone: [5.6e-6, 9.1e-6, 0.42e-6],               // mehr als in echt, für kräftiges Violett
 
  sun: [1.0, 0.94, 0.86], power: 21,
};
const RP = 6.36e6, RA = 6.43e6, W = 128, H = 80;

/** Himmel für jede Blickrichtung vorberechnen. u = Winkel zur Sonne, v = Höhe über dem Horizont (unten feiner) */
function computeSky() {
  const out = new Uint16Array(W * H * 4), S = [Math.hypot(SUN.x, SUN.z), SUN.y], half = THREE.DataUtils.toHalfFloat;
  const exit = (r, mu) => { const b = r * mu, d = b * b - r * r + RA * RA; return -b + Math.sqrt(Math.max(0, d)); };
  const dens = h => [Math.exp(-h / AIR.hr), Math.exp(-h / AIR.hm), Math.max(0, 1 - Math.abs(h - 25000) / 15000)];
  // optische Tiefe Richtung Sonne, nach Höhe und Sonnenwinkel tabelliert
  const TH = 48, TM = 64, tab = new Float32Array(TH * TM * 3);
  for (let i = 0; i < TH; i++) for (let j = 0; j < TM; j++) {
    const h = (i / (TH - 1)) ** 2 * 70000, r = RP + h, mu = -0.25 + 1.25 * j / (TM - 1), L = exit(r, mu), n = 28; let a = 0, b = 0, c = 0;
    for (let k = 0; k < n; k++) { const t = ((k + .5) / n) ** 1.6 * L, dt = (((k + 1) / n) ** 1.6 - (k / n) ** 1.6) * L, hh = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * mu) - RP), d = dens(hh); a += d[0] * dt; b += d[1] * dt; c += d[2] * dt; }
    tab.set([a, b, c], (i * TM + j) * 3);
  }
  const look = (h, mu, o) => { const x = Math.min(TH - 1.001, Math.sqrt(Math.max(0, h) / 70000) * (TH - 1)), y = Math.min(TM - 1.001, Math.max(0, (mu + .25) / 1.25 * (TM - 1))), i = x | 0, j = y | 0, u = x - i, v = y - j; for (let c = 0; c < 3; c++) { const p = q => tab[q * 3 + c]; o[c] = (p(i * TM + j) * (1 - v) + p(i * TM + j + 1) * v) * (1 - u) + (p((i + 1) * TM + j) * (1 - v) + p((i + 1) * TM + j + 1) * v) * u; } };
  const tau = (od, c) => AIR.thick * (AIR.ray[c] * od[0] + AIR.mie * AIR.mieAbs * od[1] + AIR.ozone[c] * od[2]), sd = [0, 0, 0], acc = [0, 0, 0], col = [0, 0, 0], ms = [0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const az = 2 * Math.asin(x / (W - 1)), up = Math.max(.002, (y / (H - 1)) ** 2), ho = Math.sqrt(1 - up * up), cs = ho * Math.cos(az) * S[0] + up * S[1];
    const r0 = RP + 250, L = exit(r0, up), n = 28, pr = .0597 * (1 + cs * cs), g = AIR.g, pm = .1194 * (1 - g * g) * (1 + cs * cs) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * cs, 1.5));
    acc.fill(0); col.fill(0); ms.fill(0);
    for (let k = 0; k < n; k++) {
      const t = ((k + .5) / n) ** 2 * L, dt = (((k + 1) / n) ** 2 - (k / n) ** 2) * L, px = ho * Math.cos(az) * t, pz = ho * Math.sin(az) * t, py = r0 + up * t, r = Math.hypot(px, py, pz), h = r - RP, d = dens(Math.max(0, h));
      look(h, (px * S[0] + py * S[1]) / r, sd);
      for (let c = 0; c < 3; c++) {
        const od = tau(acc, c) + .5 * tau([d[0] * dt, d[1] * dt, d[2] * dt], c), T = Math.exp(-od), sunT = Math.exp(-tau(sd, c)), sr = AIR.thick * AIR.ray[c] * d[0] * dt, sm = AIR.thick * AIR.mie * d[1] * dt;
        col[c] += T * sunT * (sr * pr + sm * pm); ms[c] += T * Math.pow(sunT, .45) * (sr + sm) * .0796; // zweite Streuung, vereinfacht
      }
      acc[0] += d[0] * dt; acc[1] += d[1] * dt; acc[2] += d[2] * dt;
    }
    const o = (y * W + x) * 4; let lum = 0; const q = [0, 0, 0];
    for (let c = 0; c < 3; c++) q[c] = AIR.sun[c] * AIR.power * (col[c] + ms[c] * .9);
    for (let c = 0; c < 3; c++) q[c] = Math.pow(1 - Math.exp(-q[c]), 1 / 2.2); // Belichtung wie bei einer Kamera
    lum = q[0] * .3 + q[1] * .55 + q[2] * .15; for (let c = 0; c < 3; c++) out[o + c] = half(Math.max(0, Math.min(1, lum + (q[c] - lum) * 1.32)));
    out[o + 3] = half(1);
  }
  look(0, S[1], sd); const sun = [0, 1, 2].map(c => AIR.sun[c] * Math.exp(-tau(sd, c)));
  return { out, sun };
}
const sky = computeSky();
/** Farbe des direkten Sonnenlichts nach dem Weg durch die Luft, auf Helligkeit 1 gebracht */
export const SUN_COLOR = (() => { const m = Math.max(...sky.sun); return new THREE.Color().setRGB(...sky.sun.map(v => v / m), THREE.LinearSRGBColorSpace); })();
export const skyLUT = new THREE.DataTexture(sky.out, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
skyLUT.minFilter = skyLUT.magFilter = THREE.LinearFilter; skyLUT.wrapS = skyLUT.wrapT = THREE.ClampToEdgeWrapping; skyLUT.needsUpdate = true;

const f = v => v.toFixed(5);
export const SKY_GLSL = `
uniform sampler2D skyLUT;
const vec3 SUND = vec3(${f(SUN.x)},${f(SUN.y)},${f(SUN.z)});
vec3 skyCol(vec3 d){ // Himmel in Blickrichtung
  d = normalize(d); float c = dot(normalize(d.xz + vec2(1e-5)), vec2(${f(SUN.x / Math.hypot(SUN.x, SUN.z))},${f(SUN.z / Math.hypot(SUN.x, SUN.z))}));
  vec2 uv = vec2(sqrt(clamp(.5 - .5 * c, 0., 1.)), sqrt(max(d.y, 0.)));
  return texture2D(skyLUT, uv * vec2(${f((W - 1) / W)},${f((H - 1) / H)}) + vec2(${f(.5 / W)},${f(.5 / H)})).rgb;
}
/* Luftperspektive: Licht geht auf dem Weg zum Auge verloren (blau zuerst) und gestreutes Himmelslicht kommt dazu.
   Dunst liegt tief, darum wird die Sicht mit der Höhe klarer. y0 = Augenhöhe, dir normiert */
vec3 air(vec3 col, vec3 dir, float dist, float y0){
  float y1 = y0 + dir.y * dist, dy = y1 - y0;
  vec2 hs = vec2(3200., 520.), a = exp(-max(vec2(y0), 0.) / hs), b = exp(-max(vec2(y1), 0.) / hs);
  vec2 od = abs(dy) > 1. ? hs * abs(a - b) / abs(dy) * dist : a * dist;
  vec3 T = exp(-(vec3(.022,.046,.092) * od.x + vec3(.088,.092,.100) * od.y) * .001) * exp(-pow(dist / 11500., 4.));
  float s = max(dot(dir, SUND), 0.);
  vec3 haze = skyCol(vec3(dir.x, max(dir.y, 0.) * .5 + .012, dir.z));
  haze += vec3(1.,.62,.30) * pow(s, 9.) * .10; // Dunst leuchtet zur Sonne hin
  return sqrt(mix(haze * haze, col * col, T));
}`;

/* Alle eingebauten Three.js-Materialien bekommen dieselbe Luft */
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogDir;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\nvFogDir = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogDir;\n${SKY_GLSL}\n#endif`;
C.fog_fragment = '#ifdef USE_FOG\n{ float fd = length(vFogDir); gl_FragColor.rgb = air(gl_FragColor.rgb, vFogDir / fd, fd, cameraPosition.y); }\n#endif';
for (const k in THREE.ShaderLib) if (THREE.ShaderLib[k].uniforms.fogColor) THREE.ShaderLib[k].uniforms.skyLUT = { value: skyLUT };
