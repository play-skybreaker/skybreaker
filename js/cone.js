// Dampfkegel: Kurz vor der Schallgrenze ist die Strömung am Jet stellenweise schon schneller als der Schall. Dort dehnt sich die Luft schlagartig aus
// und kühlt ab, Wasserdampf kondensiert. Der Verdichtungsstoss dahinter erwärmt sie wieder, darum endet der Kegel hinten wie abgeschnitten.
import * as THREE from './three.js';
import { AIR_U } from './atmo.js';
import { grainShared, jetMask } from './pbr.js';
import { LIGHT } from './vortex.js';

export const MACH1 = 247; // m/s im Spiel, auf der Anzeige 1235 km/h
const BOX = new THREE.BoxGeometry(2, 2, 2), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Cone {
  constructor(body, tip) {
    this.wide = tip[0] * .86 + 1; this.k = 0; this.u = { size: { value: new THREE.Vector3() }, wide: { value: 1 }, amount: { value: 0 }, time: { value: 0 }, mid: { value: 0 }, jetMask };
    this.mesh = new THREE.Mesh(BOX, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...AIR_U, ...this.u, grain: { value: grainShared() } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'uniform vec3 size; uniform float mid; varying vec3 p, c, w; void main(){ vec3 o = vec3(0., 0., mid); p = position * size + o; c = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz * size + o; vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
      fragmentShader: `precision highp float; varying vec3 p, c, w; uniform vec3 size, SUND; uniform vec4 glow; uniform float wide, amount, time, mid; uniform sampler2D grain; ${LIGHT}
        float sheet(vec3 q, float z0, float z1, float r0, float r1){ // Mantel eines Kegels von z0 bis z1, vorne weich, hinten scharf
          float s = (q.z - z0) / (z1 - z0); if (s <= 0. || s >= 1.) return 0.; float R = mix(r0, r1, pow(s, .72)), r = length(q.xy), t = .34 + .55 * s;
          return (exp(-pow((r - R) / t, 2.)) + .16 * smoothstep(R, R * .55, r)) * smoothstep(0., .5, s) * smoothstep(1., .94, s) * (.45 + .55 * s); }
        void main(){
          vec3 d = normalize(p - c), a = (vec3(-size.xy, mid - size.z) - c) / d, b = (vec3(size.xy, mid + size.z) - c) / d, lo = min(a, b), hi = max(a, b); float t0 = max(0., max(lo.x, max(lo.y, lo.z))), t1 = min(hi.x, min(hi.y, hi.z)); if (t1 <= t0) discard;
          float st = (t1 - t0) / 26., j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), T = 1., lit = 0.;
          for (int i = 0; i < 26; i++) {
            vec3 q = c + d * (t0 + (float(i) + j) * st); float v = sheet(q, -4.8, 4.6, .9, wide) + .8 * sheet(q, -7.6, -3.4, .4, wide * .34); // grosser Kegel am Flügel, kleiner an der Kanzel
            if (v < .01) continue; vec2 n = texture2D(grain, vec2(q.x * .085 + q.z * .012 - time * .9, q.y * .085 + q.z * .02)).xz; float fz = texture2D(grain, vec2(q.x * .21 - q.z * .03 + time * .6, q.y * .21 + q.z * .05 - time * 1.7)).z; v *= .25 + 1.5 * fz; v *= smoothstep(.95 - amount * .75, 1.15 - amount * .55, n.y + .28);
            float k = 1. - exp(-v * st * .62 * amount); lit += T * k * (.42 + n.y * .7 + .3 * dot(normalize(vec3(q.xy, .1)), vec3(0., 1., 0.))); T *= 1. - k; if (T < .06) break; }
          float al = min(1. - T, .84) * mix(1., .58, pow(abs(d.z), 6.)); // von hinten durchsichtiger, damit man im Kampf nach vorne sieht
          if (al < .006) discard; vec3 col = mist(normalize(w - cameraPosition), clamp(lit / max(1. - T, .01), 0., 1.)); gl_FragColor = vec4(col * al, al); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; body.add(this.mesh);
  }
  /** speed, alt: Zustand des Jets; über dem Meer ist die Luft feuchter */
  update(speed, alt, t, dt, on) {
    const m = speed / MACH1, near = clamp(1 - Math.abs(m - 1.0) / .13, 0, 1), goal = on * Math.min(1, near * 1.8) * (1 - .55 * clamp((alt - 150) / 900, 0, 1));
    this.k += (goal - this.k) * (1 - Math.exp(-(goal > this.k ? 14 : 2.6) * dt)); this.mesh.visible = this.k > .03; if (!this.mesh.visible) return;
    const w = this.wide * (.72 + .28 * this.k), slip = clamp((m - .95) * 9, -.6, 2.2), M = this.mesh.material; // der Stoss wandert mit dem Tempo nach hinten
    M.blendDstAlpha = jetMask.value ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
    this.u.size.value.set(w + 1.4, w + 1.4, 6.3); this.u.mid.value = -1.5; this.u.wide.value = w; this.u.amount.value = this.k; this.u.time.value = t % 100; this.mesh.scale.copy(this.u.size.value); this.mesh.position.set(0, 0, slip - 1.5);
  }
}
