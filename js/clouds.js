// Volumenwolken: Lichtstrahlen laufen schrittweise durch ein 3D-Rauschfeld (Raymarching).
// Gerechnet wird in einem Drittel der Auflösung, danach weich vergrössert und mit Tiefe ins Bild gesetzt, damit Berge und Jets sie richtig verdecken.
import * as THREE from './three.js';
import { SUN_COLOR, SKY_GLSL, AIR_U, CLOUD_GAIN } from './atmo.js';

const Y0 = 610, Y1 = 1260, N = 64, SHAPE = 1500, DETAIL = 310, COVER = 8200; // Wolkenschicht in m, Kachelgrössen in m

/** Kachelbares 3D-Rauschen: R = Wolkenform, G = feine Ausfransung, B = grossräumige Bedeckung */
function noiseVolume() {
  const hash = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1103515245); h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b); return ((h ^ h >>> 15) >>> 0) / 4294967295; };
  const value = (f, s) => { // weiches Rauschen mit f Zellen pro Kachel
    const g = new Float32Array(f * f * f); for (let i = 0; i < g.length; i++) g[i] = hash(i % f, (i / f | 0) % f, i / f / f | 0, s);
    const ax = Array.from({ length: N }, (_, i) => { const u = i / N * f, a = u | 0, t = u - a; return [a, (a + 1) % f, t * t * (3 - 2 * t)]; }), o = new Float32Array(N * N * N); let k = 0;
    for (const [z0, z1, w] of ax) for (const [y0, y1, v] of ax) { const a = (z0 * f + y0) * f, b = (z0 * f + y1) * f, c = (z1 * f + y0) * f, d = (z1 * f + y1) * f; for (const [x0, x1, u] of ax) { const L = (p) => g[p + x0] + (g[p + x1] - g[p + x0]) * u, A = L(a), C = L(c); o[k++] = (A + (L(b) - A) * v) * (1 - w) + (C + (L(d) - C) * v) * w; } } return o;
  };
  const worley = (f, s) => { // runde Bäusche: Abstand zum nächsten Zufallspunkt
    const P = new Float32Array(f * f * f * 3); for (let i = 0; i < f * f * f; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = hash(i % f, (i / f | 0) % f, i / f / f | 0, s + c * 7);
    const o = new Float32Array(N * N * N); let k = 0;
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = x / N * f, py = y / N * f, pz = z / N * f, ix = px | 0, iy = py | 0, iz = pz | 0; let m = 9;
      for (let c = -1; c < 2; c++) { const zz = ((iz + c + f) % f) * f; for (let b = -1; b < 2; b++) { const yy = (zz + (iy + b + f) % f) * f; for (let a = -1; a < 2; a++) { const i = (yy + (ix + a + f) % f) * 3, dx = ix + a + P[i] - px, dy = iy + b + P[i + 1] - py, dz = iz + c + P[i + 2] - pz, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; } } }
      o[k++] = Math.max(0, 1 - Math.sqrt(m));
    } return o;
  };
  const v4 = value(4, 1), v8 = value(8, 2), v16 = value(16, 3), w4 = worley(4, 11), w8 = worley(8, 12), w16 = worley(16, 13), c3 = value(5, 21), c6 = value(10, 22), out = new Uint8Array(N * N * N * 4);
  for (let i = 0; i < N * N * N; i++) {
    const p = v4[i] * .5 + v8[i] * .32 + v16[i] * .18, w = w4[i] * .62 + w8[i] * .26 + w16[i] * .12;
    out[i * 4] = 255 * Math.min(1, Math.max(0, (p * .55 + w * .75) * 1.25 - .28)); out[i * 4 + 1] = 255 * (w8[i] * .6 + w16[i] * .4); out[i * 4 + 2] = 255 * Math.min(1, Math.max(0, (c3[i] * .68 + c6[i] * .32 - .5) * 1.9 + .5)); out[i * 4 + 3] = 255;
  }
  return out;
}

const f = v => v.toFixed(4);
const DENSITY = `
float cover(vec2 p){ return smoothstep(.50, .86, texture(vol, vec3(p.x, 3100., p.y) / ${f(COVER)}).b); }
float density(vec3 p, bool fine){
  float h = (p.y - ${f(Y0)}) / ${f(Y1 - Y0)}; if (h <= 0. || h >= 1.) return 0.;
  float c = cover(p.xz); if (c < .02) return 0.;
  float top = mix(.30, 1., c), g = smoothstep(0., .10, h) * smoothstep(top, top * .45, h); // flacher Boden, runde Kuppe
  float d = texture(vol, p / ${f(SHAPE)}).r * g - (1. - c) * .55 - .30; if (d <= 0.) return 0.;
  if (fine) d -= (1. - texture(vol, p / ${f(DETAIL)} + vec3(0., -time * .004, time * .002)).g) * .30 * (1. - smoothstep(.06, .42, d));
  return clamp(d * 4.6, 0., 1.);
}`;

export class Clouds {
  static supported(renderer) { return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'); }
  constructor(scene, heights, V, size) {
    this.data = noiseVolume(); const vol = new THREE.Data3DTexture(this.data, N, N, N); vol.format = THREE.RGBAFormat; vol.minFilter = vol.magFilter = THREE.LinearFilter; vol.wrapS = vol.wrapT = vol.wrapR = THREE.RepeatWrapping; vol.unpackAlignment = 4; vol.needsUpdate = true;
    const hh = new Uint16Array(V * V); for (let i = 0; i < hh.length; i++) hh[i] = THREE.DataUtils.toHalfFloat(heights[i]);
    const land = new THREE.DataTexture(hh, V, V, THREE.RedFormat, THREE.HalfFloatType); land.minFilter = land.magFilter = THREE.LinearFilter; land.unpackAlignment = 2; land.needsUpdate = true;
    this.setLand = h => { for (let i = 0; i < hh.length; i++) hh[i] = THREE.DataUtils.toHalfFloat(h[i]); land.needsUpdate = true; }; // andere Karte
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const cam = { camW: { value: new THREE.Matrix4() }, lens: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector3() } }, time = this.time = { value: 0 }; this.cam = cam;
    const vert = 'out vec2 s; void main(){ s = position.xy; gl_Position = vec4(position.xy, 0., 1.); }';
    // 1) Raymarching. Ergebnis: R = Sonnenlicht, G = Himmelslicht, B = Entfernung, A = Deckkraft (alles mit A gewichtet)
    this.march = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { vol: { value: vol }, land: { value: land }, time, SUND: AIR_U.SUND, ...cam }, vertexShader: vert,
      fragmentShader: `precision highp float; precision highp sampler3D; in vec2 s; out vec4 o; uniform sampler3D vol; uniform sampler2D land; uniform float time; uniform mat4 camW; uniform vec2 lens; uniform vec3 eye;
        uniform vec3 SUND; ${DENSITY}
        float hg(float c, float g){ return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5); }
        float shade(vec3 p){ // wie viel Wolke liegt zwischen hier und der Sonne
          float t = 0.; t += density(p + SUND * 22., false) * 40.; t += density(p + SUND * 68., false) * 62.; t += density(p + SUND * 150., false) * 110.; t += density(p + SUND * 320., false) * 200.; return t * .020; }
        void main(){
          vec3 d = normalize(mat3(camW) * vec3(s * lens, -1.)); o = vec4(0.);
          float a = 0., b = 8800.;
          if (abs(d.y) > 1e-4) { float p = (${f(Y0)} - eye.y) / d.y, q = (${f(Y1)} - eye.y) / d.y; a = max(0., min(p, q)); b = min(b, max(p, q)); } else if (eye.y < ${f(Y0)} || eye.y > ${f(Y1)}) return;
          if (b <= a) return;
          ivec2 px = ivec2(gl_FragCoord.xy) & 3; int B[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float j = (float(B[px.y * 4 + px.x]) + .5) / 16.; // 4x4-Muster, wird beim Vergrössern weggemittelt
          float c = dot(d, SUND), ph = mix(hg(c, .62), hg(c, -.18), .55), T = 1., t = a, sunL = 0., skyL = 0., dist = 0.; t += j * max(15., t * .036); bool inside = false;
          for (int i = 0; i < 84; i++) {
            if (t > b || T < .02) break; vec3 p = eye + d * t; float st = max(15., t * .036);
            if (p.y < texture(land, (p.xz + ${f(size / 2)}) / ${f(size)}).r) break; // Berg erreicht
            float den = density(p, t < 5200.);
            if (den > 0. && !inside) { inside = true; t -= st * .7; continue; } // Rand genau treffen statt überspringen
            if (den <= 0.) inside = false;
            else {
              st *= .62; float k = 1. - exp(-den * st * .017 * smoothstep(0., 420., t)) /* nah am Jet durchsichtiger, damit man im Kampf etwas sieht */, tau = shade(p), h = (p.y - ${f(Y0)}) / ${f(Y1 - Y0)};
              float e = exp(-tau) * ph + .42 * exp(-tau * .28) * mix(1., ph, .35); // zweiter Anteil: mehrfach gestreutes Licht
              e *= mix(1., 1. - exp(-den * 5.), .35);
              sunL += T * k * e; skyL += T * k * (.42 + .75 * h); dist += T * k * t; T *= 1. - k;
            }
            t += st;
          }
          float far = 1. - smoothstep(6000., 8600., dist / max(1. - T, 1e-3)); o = vec4(sunL, skyL, dist * .001, 1. - T) * far; }` }));
    this.march.frustumCulled = false; this.pass = new THREE.Scene(); this.pass.add(this.march); this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // 2) Ins Bild setzen
    this.quad = new THREE.Mesh(this.march.geometry, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { map: { value: this.rt.texture }, texel: { value: new THREE.Vector2() }, vp: { value: new THREE.Matrix4() }, sun: { value: SUN_COLOR }, gain: CLOUD_GAIN, ...AIR_U, ...cam }, vertexShader: vert,
      fragmentShader: `precision highp float; in vec2 s; out vec4 o; uniform sampler2D map; uniform vec2 texel; uniform mat4 vp, camW; uniform vec2 lens; uniform vec3 eye, sun; uniform float gain; ${SKY_GLSL.replaceAll('texture2D', 'texture')}
        void main(){
          vec2 uv = s * .5 + .5; vec4 c = (texture(map, uv + texel * vec2(-.9, -.9)) + texture(map, uv + texel * vec2(.9, -.9)) + texture(map, uv + texel * vec2(-.9, .9)) + texture(map, uv + texel * vec2(.9, .9))) * .25;
          if (c.a < .012) discard;
          vec3 d = normalize(mat3(camW) * vec3(s * lens, -1.)); float t = c.b / c.a * 1000.;
          vec3 up = pow(skyCol(vec3(d.x, .55, d.z)), vec3(2.2)), lit = sun * (c.r / c.a) * 1.35 + (up * .85 + vec3(.05,.03,.06)) * (c.g / c.a);
          vec3 col = pow(1. - exp(-lit * 1.25 * gain), vec3(1. / 2.2)); col = air(col, d, t, eye.y);
          vec4 q = vp * vec4(eye + d * t, 1.); gl_FragDepth = clamp(q.z / q.w * .5 + .5, 0., 1.);
          o = vec4(col * c.a, c.a); }` }));
    this.quad.frustumCulled = false; this.quad.renderOrder = -5; scene.add(this.quad); this.size = new THREE.Vector2();
  }
  set on(v) { this.quad.visible = v; } get on() { return this.quad.visible; }
  prepare(renderer, camera, t) {
    if (!this.on) return; renderer.getDrawingBufferSize(this.size); const w = Math.max(64, Math.ceil(this.size.x / 3)), h = Math.max(36, Math.ceil(this.size.y / 3));
    if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); this.quad.material.uniforms.texel.value.set(1 / w, 1 / h); }
    camera.updateMatrixWorld(); const y = Math.tan(camera.fov * Math.PI / 360) / camera.zoom; this.cam.camW.value.copy(camera.matrixWorld); this.cam.lens.value.set(y * camera.aspect, y); this.cam.eye.value.setFromMatrixPosition(camera.matrixWorld); this.time.value = t;
    this.quad.material.uniforms.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    renderer.setRenderTarget(this.rt); renderer.render(this.pass, this.flat); renderer.setRenderTarget(null);
  }
}
