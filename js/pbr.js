// Physikalisch basierte Materialien (PBR): Metall/Rauheit, Himmelsspiegelung, prozedurale Oberflächen
import * as THREE from './three.js';

/** Himmel als Umgebungslicht vorberechnen; skyGLSL liefert skyCol(richtung) in Bildschirmfarben */
export function skyEnvironment(renderer, skyGLSL, lut) {
  const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { skyLUT: { value: lut } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; ${skyGLSL}
      void main(){ vec3 n = normalize(d); vec3 c = pow(skyCol(vec3(n.x, max(n.y, 0.), n.z)), vec3(2.2));
        vec3 low = mix(vec3(0.045,0.05,0.10), c * vec3(0.30,0.26,0.34), smoothstep(-0.55, 0.0, n.y)); // Meer und Land von unten
        c = mix(low, c, smoothstep(-0.04, 0.03, n.y));
        c += vec3(1.0,0.55,0.22) * (smoothstep(0.985, 0.999, dot(n, SUND)) * 4.5 + pow(max(dot(n, SUND), 0.), 24.) * 0.8);
        gl_FragColor = vec4(c, 1.); }` }));
  s.add(m); const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0, 0.1, 50).texture; g.dispose(); m.geometry.dispose(); m.material.dispose(); return t;
}

/** Kachelbares Rauschen: R,G = Gefälle (für Unebenheiten), B = Höhe (für Farbe und Rauheit) */
let grainTex;
export const grainShared = () => grainTex ||= grainTexture();
function grainTexture() {
  const n = 256, h = new Float32Array(n * n), R = i => { let x = Math.imul(i ^ 0x5bd1e995, 0x27d4eb2d); x ^= x >>> 15; x = Math.imul(x, 0x85ebca6b); return ((x ^ x >>> 13) >>> 0) / 4294967296; };
  for (const [f, a] of [[8, .42], [16, .28], [32, .17], [64, .13]]) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n * f, v = y / n * f, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, S = s * s * (3 - 2 * s), T = t * t * (3 - 2 * t), g = (p, q) => R((p % f) + (q % f) * 977 + f * 131071);
    h[y * n + x] += a * ((g(i, j) * (1 - S) + g(i + 1, j) * S) * (1 - T) + (g(i, j + 1) * (1 - S) + g(i + 1, j + 1) * S) * T);
  }
  const d = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + (x + n) % n], c = v => Math.max(0, Math.min(255, v));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; d[o] = c(128 + (at(x + 1, y) - at(x - 1, y)) * 900); d[o + 1] = c(128 + (at(x, y + 1) - at(x, y - 1)) * 900); d[o + 2] = c(h[y * n + x] * 255); d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Gelände: Rauheit steckt im Alphakanal der Eckfarbe, dazu Körnung von drei Seiten (keine UV nötig) */
export function terrainMaterial(detail) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .9, metalness: 0, envMapIntensity: .75 });
  if (!detail) { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', ROUGH); }; m.customProgramCacheKey = () => 'land'; return m; }
  const grain = { value: grainShared() };
  m.onBeforeCompile = s => {
    s.uniforms.grain = grain;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D grain; float gH = 0.5, gF = 0.0; vec3 gN = vec3(0.0);')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 fn = normalize(cross(dFdx(vW), dFdy(vW))); vec3 w = abs(fn); w = w * w * w; w /= w.x + w.y + w.z;
          gF = exp(-vViewPosition.z * 0.0016);
          vec3 a = texture2D(grain, vW.zy / 46.0).xyz, b = texture2D(grain, vW.xz / 46.0).xyz, c = texture2D(grain, vW.xy / 46.0).xyz;
          vec3 b2 = texture2D(grain, vW.xz / 11.0 + vW.y / 23.0).xyz;
          gH = mix(a.z * w.x + b.z * w.y + c.z * w.z, b2.z, 0.35);
          a.xy -= .5; b.xy -= .5; c.xy -= .5; b2.xy -= .5;
          gN = vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z + vec3(b2.x, 0., b2.y) * 0.4;
          diffuseColor.rgb *= mix(1.0, 0.62 + gH * 0.76, 0.35 + 0.65 * gF); }`)
      .replace('#include <roughnessmap_fragment>', ROUGH + '\nroughnessFactor = clamp(roughnessFactor + (gH - 0.5) * 0.45, 0.08, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - (viewMatrix * vec4(gN, 0.)).xyz * 1.5 * gF);');
  };
  m.customProgramCacheKey = () => 'land-fein'; return m;
}
const ROUGH = `float roughnessFactor = roughness;
#ifdef USE_COLOR_ALPHA
roughnessFactor = vColor.a;
#endif`;

/** 0 = Jets im Alphakanal markieren, damit die Nachbearbeitung sie scharf lässt; 1 = normal */
export const jetMask = { value: 1 };
export function markJet(m) {
  const old = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.uniforms.jetMask = jetMask; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float jetMask;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = jetMask;'); };
  m.customProgramCacheKey = () => 'jet' + key.call(m); return m;
}
/** Jet-Oberfläche mit Blechstössen und leichter Abnutzung, in Modellkoordinaten berechnet */
export function plating(opts, seam = 1) {
  const m = new (opts.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ flatShading: true, side: THREE.DoubleSide, ...opts });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO; float pH(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float seamLine(float v, float w){ float d = abs(fract(v) - .5); float f = fwidth(v); return smoothstep(.5 - w - f, .5 - w * .3, d) * clamp(.16 / max(f, 1e-4) * .35, 0., 1.); }
      float pSeam = 0., pTone = 0.;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float z = vO.z * .42, x = abs(vO.x) * .62 + .5; pSeam = max(seamLine(z, .014), seamLine(x + floor(z + .5) * .37, .018)); pTone = pH(vec2(floor(z + .5), floor(x + .5))) - .5;
          diffuseColor.rgb *= (1. - pSeam * ${(0.5 * seam).toFixed(2)}) * (1. + pTone * ${(0.14 * seam).toFixed(3)}); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + pTone * .22 + pSeam * .3 + smoothstep(4., 8., vO.z) * .12, .05, 1.);`);
  };
  m.customProgramCacheKey = () => 'blech' + seam + !!opts.clearcoat; return markJet(m);
}
