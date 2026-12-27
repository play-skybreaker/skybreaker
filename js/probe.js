// Image Based Lighting: Der Jet wird von einem Rundumbild seiner echten Umgebung beleuchtet und spiegelt sie.
// Pro Bild wird eine von sechs Richtungen klein aufgenommen. Sind alle da, entsteht daraus die Beleuchtung für jede Rauheit (PMREM).
import * as THREE from './three.js';
import { AIR_U, SKY_GLSL } from './atmo.js';

const S = 64, T = 1.04; // Kantenlänge der Aufnahmen; T: etwas mehr als 90 Grad, damit an den Kanten keine Naht entsteht
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]].map(f => new THREE.Vector3(...f)), UP = i => i < 4 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, i === 4 ? 1 : -1);
export const LAYER = 1; // was in der Aufnahme erscheint: Landschaft und Himmel, aber keine Jets und Effekte

export class Probe {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene; this.on = false; this.i = 0; this.wait = 0; this.gen = new THREE.PMREMGenerator(renderer); this.size = new THREE.Vector2(); this.vp = new THREE.Vector4();
    this.cam = new THREE.PerspectiveCamera(Math.atan(T) * 360 / Math.PI, 1, 2, 16000); this.cam.layers.set(LAYER);
    this.tex = FACES.map(() => { const t = new THREE.FramebufferTexture(S, S); t.minFilter = t.magFilter = THREE.LinearFilter; return t; });
    const pick = FACES.map((f, i) => { const u = UP(i), r = f.clone().cross(u), g = v => `vec3(${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`; return `if (m == ${i}) return texture2D(f${i}, vec2(dot(d, ${g(r)}), dot(d, ${g(u)})) / dot(d, ${g(f)}) * ${(.5 / T).toFixed(5)} + .5).rgb;`; }).join('\n');
    this.room = new THREE.Scene(); this.room.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...AIR_U, ...Object.fromEntries(this.tex.map((t, i) => ['f' + i, { value: t }])) },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform sampler2D f0, f1, f2, f3, f4, f5; ${SKY_GLSL}
        vec3 shot(vec3 d){ vec3 a = abs(d); int m = a.x > a.y && a.x > a.z ? (d.x > 0. ? 0 : 1) : a.z > a.y ? (d.z > 0. ? 2 : 3) : (d.y > 0. ? 4 : 5); ${pick} return vec3(0.); }
        void main(){ vec3 n = normalize(d), s = shot(n), c = pow(s, vec3(2.2)); float k = max(dot(n, SUND), 0.);
          float free = smoothstep(.45, .8, dot(s, vec3(.4, .4, .2)) / max(dot(skyCol(n), vec3(.4, .4, .2)), .2)) * step(0., n.y); // steht ein Berg vor der Sonne, blendet sie nicht
          c += glow.rgb * vec3(1., .89, .75) * (smoothstep(.985, .999, k) * 4.5 + pow(k, 24.) * .8) * free;
          gl_FragColor = vec4(c, 1.); }` })));
  }
  /** Eine Richtung aufnehmen; gibt true zurück, wenn neues Umgebungslicht bereit ist */
  shoot(pos) {
    const r = this.r, c = this.cam, i = this.i, k = r.getPixelRatio(); if (r.getDrawingBufferSize(this.size).x < S || this.size.y < S) return false;
    c.position.copy(pos); c.up.copy(UP(i)); c.lookAt(pos.x + FACES[i].x, pos.y + FACES[i].y, pos.z + FACES[i].z); c.updateMatrixWorld();
    r.getViewport(this.vp); r.setViewport(0, 0, S / k, S / k); r.setScissor(0, 0, S / k, S / k); r.setScissorTest(true);
    r.render(this.scene, c); r.copyFramebufferToTexture(this.tex[i]); r.setScissorTest(false); r.setViewport(this.vp);
    this.i = (i + 1) % 6; return !this.i;
  }
  bake() { const old = this.out; this.out = this.gen.fromScene(this.room, 0, .1, 50); this.scene.environment = this.out.texture; old?.dispose(); }
  /** Alles auf einmal, nach Tageszeitwechsel oder Sprung an einen anderen Ort */
  all(pos) { this.i = 0; for (let k = 0; k < 6; k++) this.shoot(pos); this.bake(); }
  /** sky: Himmelslicht ohne Umgebung, wenn die Spiegelungen aus sind */
  update(pos, sky) {
    if (!this.on) { if (this.scene.environment !== sky) this.scene.environment = sky; return; }
    if (this.fresh !== sky || !this.out || this.last.distanceToSquared(pos) > 250000) { this.fresh = sky; this.last = pos.clone(); this.all(pos); return; }
    this.last.copy(pos); if (this.shoot(pos)) this.bake(); else if (this.scene.environment !== this.out.texture) this.scene.environment = this.out.texture;
  }
}
