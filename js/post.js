// Nachbearbeitung in einem Durchgang: Bewegungsunschärfe und Farbkorrektur.
// Das fertige Bild (mit Kantenglättung) wird kopiert und veredelt zurückgeschrieben. Im Alphakanal steht, wo Jets sind: die bleiben scharf.
import * as THREE from './three.js';
import { jetMask } from './pbr.js';

const LOOKS = { // Kontrast, Sättigung, Randabdunklung, dann Tönung für Schatten und Lichter
  aus: null,
  kino: { mix: [1.13, 1.05, .26], low: [-.012, .010, .034], high: [1.045, 1.0, .925] },   // kühle Schatten, warme Lichter
  kraftig: { mix: [1.10, 1.30, .10], low: [.004, -.002, .012], high: [1.02, 1.0, .985] }, // satte Farben
};
export class Post {
  constructor(renderer) {
    this.r = renderer; this.blur = true; this.look = 'kino'; this.size = new THREE.Vector2(); this.prev = new THREE.Matrix4(); this.last = new THREE.Vector3(1e9, 0, 0); this.vp = new THREE.Matrix4(); this.pos = new THREE.Vector3(); this.p = new THREE.Vector4();
    const u = this.u = { map: { value: null }, camW: { value: new THREE.Matrix4() }, lens: { value: new THREE.Vector2() }, eye: { value: new THREE.Vector3() }, prev: { value: new THREE.Matrix4() }, shut: { value: 0 }, rush: { value: 0 }, focus: { value: new THREE.Vector2() }, grade: { value: new THREE.Vector3(1, 1, 0) }, low: { value: new THREE.Vector3() }, high: { value: new THREE.Vector3(1, 1, 1) }, aspect: { value: 1 } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u,
      vertexShader: 'varying vec2 s; void main(){ s = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; varying vec2 s; uniform sampler2D map; uniform mat4 camW, prev; uniform vec2 lens, focus; uniform vec3 eye, grade, low, high; uniform float shut, rush, aspect;
        void main(){
          vec2 uv = s * .5 + .5; vec4 c = texture2D(map, uv); vec3 col = c.rgb;
          if (shut > 0. && c.a > .02) {
            // Wo war dieser Punkt im letzten Bild? Entfernung geschätzt: Meeresebene unter dem Horizont, sonst weit weg
            vec3 d = normalize(mat3(camW) * vec3(s * lens, -1.)); float t = d.y < -.004 ? clamp(eye.y / -d.y, 20., 5000.) : 5000.;
            vec4 q = prev * vec4(eye + d * t, 1.); vec2 v = q.w > 0. ? (s - q.xy / q.w) * .5 * shut : vec2(0.);
            vec2 r = s - focus; v += r * dot(r, r) * rush; // Tempo zieht den Bildrand vom Fluchtpunkt weg
            float l = length(v * vec2(aspect, 1.)); if (l > .045) v *= .045 / l;
            if (l > .0008) {
              float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; vec3 sum = col; float w = 1.;
              for (int i = 0; i < 9; i++) { vec4 k = texture2D(map, uv - v * ((float(i) + .5 + j) / 9. - .5)); float a = smoothstep(.6, 1., k.a); sum += k.rgb * a; w += a; } // Jets schmieren nicht in den Hintergrund
              col = mix(col, sum / w, smoothstep(.3, 1., c.a));
            }
          }
          float y = dot(col, vec3(.299, .587, .114));
          col = mix(vec3(y), col, 1. + (grade.y - 1.) * (1. - .5 * (max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b))))); // blasse Farben stärker anheben als satte
          vec3 x = clamp(col, 0., 1.), S = x * x * (3. - 2. * x); col = mix(col, S, (grade.x - 1.) * 2.2); // sanfte S-Kurve
          col = col * mix(vec3(1.), high, smoothstep(.25, .95, y)) + low * (1. - smoothstep(0., .55, y));
          vec2 e = s * vec2(.92, .80); col *= 1. - grade.z * smoothstep(.35, 1.45, dot(e, e));
          gl_FragColor = vec4(col + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - .5) / 255., 1.); }` }));
    m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.set(this.look);
  }
  set(look) { this.look = LOOKS[look] !== undefined ? look : 'kino'; const L = LOOKS[this.look]; this.u.grade.value.set(...(L ? L.mix : [1, 1, 0])); this.u.low.value.set(...(L ? L.low : [0, 0, 0])); this.u.high.value.set(...(L ? L.high : [1, 1, 1])); }
  /** vel: Flugrichtung, speed: Tempo, dt: Zeit seit dem letzten Bild */
  render(scene, camera, vel, speed, dt) {
    const on = this.blur || this.look !== 'aus'; jetMask.value = on ? 0 : 1; this.r.render(scene, camera); if (!on) return;
    const u = this.u, z = this.r.getDrawingBufferSize(this.size); if (!this.tex || this.tex.image.width !== z.x || this.tex.image.height !== z.y) { this.tex?.dispose(); this.tex = new THREE.FramebufferTexture(z.x, z.y); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; u.map.value = this.tex; }
    this.r.copyFramebufferToTexture(this.tex);
    this.pos.setFromMatrixPosition(camera.matrixWorld); this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const y = Math.tan(camera.fov * Math.PI / 360);
    const jump = this.pos.distanceTo(this.last) > 60 || !dt; u.shut.value = this.blur && !jump ? Math.min(1.2, .0085 / dt) : this.blur ? 1e-6 : 0; u.rush.value = jump ? 0 : Math.max(0, Math.min(1, (speed - 170) / 170)) * .022;
    u.prev.value.copy(jump ? this.vp : this.prev); u.camW.value.copy(camera.matrixWorld); u.lens.value.set(y * camera.aspect, y); u.eye.value.copy(this.pos); u.aspect.value = camera.aspect;
    this.p.set(this.pos.x + vel.x * 20, this.pos.y + vel.y * 20, this.pos.z + vel.z * 20, 1).applyMatrix4(this.vp); if (this.p.w > 1) u.focus.value.set(this.p.x / this.p.w, this.p.y / this.p.w).clampScalar(-1, 1); else u.focus.value.set(0, 0);
    this.prev.copy(this.vp); this.last.copy(this.pos); this.r.render(this.scene, this.flat);
  }
}
