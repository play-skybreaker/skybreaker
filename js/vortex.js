// Randwirbel: Unter dem Flügel ist der Druck höher als darüber, an der Flügelspitze strömt die Luft darum herum und rollt sich zu einem Wirbel auf.
// Im Kern sinken Druck und Temperatur, Wasserdampf kondensiert. Sichtbar wird das vor allem, wenn der Jet hart zieht.
import * as THREE from './three.js';
import { AIR_U } from './atmo.js';
import { grainShared } from './pbr.js';

const N = 84, a_ = new THREE.Vector3(), b_ = new THREE.Vector3();
export const LIGHT = `vec3 mist(vec3 dir, float shade){ // Nebel streut Sonnenlicht vor allem nach vorn: gegen die Sonne leuchtet er
  float s = max(dot(dir, SUND), 0.); return mix(vec3(.80, .83, .92), mix(vec3(1.), glow.rgb, .22), shade) * (.90 + .22 * s * s * s * s); }`;

/** Ein Wirbel. side: -1 links, 1 rechts; beide drehen gegeneinander, innen immer nach unten */
export class Vortex {
  constructor(scene, side) {
    this.side = side; this.pts = []; this.acc = 0; const g = new THREE.BufferGeometry(), at = (k, n) => { const v = new Float32Array(N * 2 * n); g.setAttribute(k, new THREE.BufferAttribute(v, n)); return v; };
    this.p = at('position', 3); this.d = at('dat', 4); // dat: quer (-1..1), Weg in m, Alter in s, Stärke
    const ix = []; for (let i = 0; i < N - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...AIR_U, grain: { value: grainShared() }, turn: { value: side } },
      vertexShader: 'attribute vec4 dat; varying vec4 v; varying vec3 w; void main(){ v = dat; w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec4 v; varying vec3 w; uniform sampler2D grain; uniform float turn; uniform vec3 SUND; uniform vec4 glow; ${LIGHT}
        void main(){
          float x = v.x, L = v.y, age = v.z, k = 6.2832 / 7.5, far = clamp(1.4 - fwidth(L) * k * .9, 0., 1.); // weit weg wird die Spirale zu fein: glatter Schlauch
          float ph = L * k + turn * age * 5.; vec2 n = texture2D(grain, vec2(L / 38., x * .13 + age * .05 + turn)).xz; float r = .62 + (n.x - .5) * .5, wob = (n.y - .5) * .5 * smoothstep(.2, 1.6, age);
          float body = exp(-x * x * 5.) * .42, core = exp(-pow((x + wob * .4) / .13, 2.)) * exp(-age * 2.2), strand = 0.;
          for (int i = 0; i < 3; i++) { float t = ph + float(i) * 2.0944, y = sin(t) * r + wob, f = .5 + .5 * cos(t); strand += exp(-pow((x - y) / (.16 + age * .07), 2.)) * (.25 + .75 * f); } // vorne hell, hinten schwach
          float d = mix(body * 1.35, body * .55 + strand * .62, far) + core * .9;
          float tear = smoothstep(.22, .62, n.y + .42 - age * .24); d *= mix(1., tear, smoothstep(.5, 1.5, age)); // zerreisst mit der Zeit
          float al = clamp(d * v.w, 0., .92) * smoothstep(1., .72, abs(x)) * smoothstep(0., .035, age); if (al < .004) discard;
          gl_FragColor = vec4(mist(normalize(w - cameraPosition), clamp(.35 + strand * .6 + core, 0., 1.)), al); }` }));
    this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  clear() { this.pts.length = 0; this.mesh.geometry.setDrawRange(0, 0); }
  /** pos: Flügelspitze, right: nach aussen rechts, L: geflogener Weg, str: 0..1 */
  update(pos, right, L, str, dt, cam) {
    const P = this.pts; for (const q of P) q.age += dt; const q0 = P[0] || (P.unshift({}), P[0]);
    q0.x = pos.x; q0.y = pos.y; q0.z = pos.z; q0.rx = right.x; q0.ry = right.y; q0.rz = right.z; q0.L = L; q0.s = str; q0.age = 0;
    this.acc += dt; if (this.acc > .028) { this.acc = 0; P.unshift({ ...q0 }); if (P.length > N) P.pop(); }
    this.build(cam);
  }
  /** Wirbelpaar: sinkt gemeinsam ab, schwingt immer stärker und zieht sich zusammen (Crow-Instabilität) */
  at(q, o) { const t = q.age, g = Math.min(1, Math.max(0, (t - .5) / 1.6)), k = q.L * .085, m = this.side * g * g * (Math.sin(k) * 1.5 - .7) + g * Math.sin(k * 2.3 + 1) * .25; return o.set(q.x + q.rx * m, q.y + q.ry * m - 1.5 * t + g * Math.cos(k) * .9, q.z + q.rz * m); }
  build(cam) {
    const P = this.pts, m = P.length; let any = false;
    for (let i = 0; i < m; i++) {
      const q = P[i]; this.at(P[Math.max(0, i - 1)], a_); this.at(P[Math.min(m - 1, i + 1)], b_); a_.sub(b_); this.at(q, b_); const x = b_.x, y = b_.y, z = b_.z; b_.set(x - cam.x, y - cam.y, z - cam.z); a_.cross(b_);
      const w = (.10 + .62 * Math.sqrt(q.age) + .28 * q.age) / (a_.length() || 1), o = i * 6, e = i * 8, s = q.s * Math.max(0, 1 - i / (N - 1)) ** 1.3 / (1 + q.age * .35); any ||= s > .01;
      this.p[o] = x + a_.x * w; this.p[o + 1] = y + a_.y * w; this.p[o + 2] = z + a_.z * w; this.p[o + 3] = x - a_.x * w; this.p[o + 4] = y - a_.y * w; this.p[o + 5] = z - a_.z * w;
      const d = this.d; d[e] = 1; d[e + 4] = -1; d[e + 1] = d[e + 5] = q.L; d[e + 2] = d[e + 6] = q.age; d[e + 3] = d[e + 7] = s;
    }
    const g = this.mesh.geometry; g.setDrawRange(0, any ? Math.max(0, m - 1) * 6 : 0); g.attributes.position.needsUpdate = g.attributes.dat.needsUpdate = true;
  }
  dispose(scene) { scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Nebel über den Flügeln bei hartem Ziehen: dort ist der Unterdruck am grössten. Drei Schichten, damit es Tiefe hat. */
export class Vapor {
  constructor(body, [tx, tz]) {
    const p = [], q = [], ix = []; let k = 0;
    for (const s of [-1, 1]) for (let l = 0; l < 4; l++) { const y = .3 + l * .42, r = 1.02 - l * .1, z = l * .5; p.push(s * .7, y, -3 + z, s * .7, y + .5, 9 + z, s * tx * r, y * .7, tz - 3 + z, s * tx * r, y * .7 + .4, tz + 4.5 + z); q.push(0, 0, l, 0, 1, l, 1, 0, l, 1, 1, l); ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); k += 4; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(ix); this.u = { amount: { value: 0 }, time: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...AIR_U, ...this.u, grain: { value: grainShared() } },
      vertexShader: 'attribute vec3 q; varying vec3 v, w; void main(){ v = q; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 v, w; uniform sampler2D grain; uniform float amount, time; uniform vec3 SUND; uniform vec4 glow; ${LIGHT}
        void main(){ float a = texture2D(grain, vec2(v.x * .42 + v.z * .31, v.y * .13 - time * 1.3)).z, b = texture2D(grain, vec2(v.x * 1.15 + v.z * .17, v.y * .30 - time * 2.6)).z, n = a * .55 + b * .45; // schnell nach hinten gezogene Fetzen
          float edge = smoothstep(0., .22, v.x) * smoothstep(1., .60, v.x) * smoothstep(0., .30, v.y) * smoothstep(1., .30, v.y);
          float d = smoothstep(.70 - amount * .26, .98 - amount * .20, n + edge * .20) * edge * amount; if (d < .005) discard;
          gl_FragColor = vec4(mist(normalize(w - cameraPosition), .4 + n * .6), d * .60); }` }));
    this.mesh.renderOrder = 1; body.add(this.mesh); this.k = 0;
  }
  update(load, t, dt) { this.k += (Math.min(1, Math.max(0, load)) - this.k) * (1 - Math.exp(-(load > this.k ? 9 : 5) * dt)); this.u.amount.value = this.k; this.u.time.value = t % 100; this.mesh.visible = this.k > .03; }
}
