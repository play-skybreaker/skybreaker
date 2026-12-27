// Strahlenbüschel (crepuscular rays): Was Berge, Wolken und Jets vom hellen Himmel um die Sonne übrig lassen,
// wird von der Sonne weg verwischt. So entstehen Strahlen dort, wo das Licht durchkommt, und Schatten dazwischen.
import * as THREE from './three.js';
import { SUN, AIR_U } from './atmo.js';

const VERT = 'varying vec2 s; void main(){ s = position.xy; gl_Position = vec4(position.xy, 0., 1.); }';
export class Rays {
  constructor() {
    this.scene = new THREE.Scene(); this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.a = rt(); this.b = rt(); this.p = new THREE.Vector4(); this.on = true;
    const mat = (uniforms, fragmentShader, more) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: VERT, fragmentShader: 'precision highp float; varying vec2 s;\n' + fragmentShader, ...more });
    this.sunAt = { value: new THREE.Vector2() }; this.power = { value: 0 };
    this.mask = mat({ map: { value: null }, camW: { value: null }, lens: { value: null }, SUND: AIR_U.SUND, glow: AIR_U.glow, cloud: { value: null }, cloudy: { value: 0 } }, `uniform sampler2D map, cloud; uniform float cloudy; uniform mat4 camW; uniform vec2 lens; uniform vec3 SUND; uniform vec4 glow;
      void main(){ vec4 c = texture2D(map, s * .5 + .5); vec3 d = normalize(mat3(camW) * vec3(s * lens, -1.)); float k = max(dot(d, SUND), 0.);
        float open = smoothstep(.56 - (1. - glow.a) * .5, .86 - (1. - glow.a) * .75, dot(c.rgb, vec3(.4, .4, .2))) * smoothstep(.4, .9, c.a) * smoothstep(-.012, .004, d.y); // heller Himmel (am Tag ist er blau und dunkler), kein Jet, nicht das Meer
        if (cloudy > 0.) open *= 1. - .9 * smoothstep(.25, .95, texture2D(cloud, s * .5 + .5).a);
        float fall = pow(k, 30.) + .26 * pow(k, 7.);
        /* R: was durchkommt, G: was ohne Hindernis käme */ gl_FragColor = vec4(open * fall, fall, 0., 1.); }`);
    this.smear = mat({ map: { value: null }, sun: this.sunAt, span: { value: 1 }, fade: { value: 1 } }, `uniform sampler2D map; uniform vec2 sun; uniform float span, fade;
      void main(){ vec2 uv = s * .5 + .5, st = (sun * .5 + .5 - uv) * span / 8.; vec2 sum = vec2(0.); float w = 1., n = 0.; for (int i = 0; i < 8; i++) { vec2 q = uv + st * float(i); if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1.) sum += texture2D(map, q).rg * w; n += w; w *= fade; } gl_FragColor = vec4(sum / n, 0., 1.); }`);
  }
  size(z) { const w = Math.max(32, Math.ceil(z.x / 4)), h = Math.max(32, Math.ceil(z.y / 4)); if (this.a.width !== w || this.a.height !== h) for (const t of [this.a, this.b]) t.setSize(w, h); }
  run(r, m, to) { this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.flat); }
  /** pic: fertiges Bild, camera, u: Kamerawerte der Nachbearbeitung, clouds: Volumenwolken oder null */
  draw(r, pic, camera, u, z, clouds) {
    this.power.value = 0; if (!this.on) return; this.size(z);
    // nur wenn die Sonne ungefähr im Blickfeld ist
    const p = this.p.set(SUN.x, SUN.y, SUN.z, 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    if (p.w > .05) {
      const x = p.x / p.w, y = p.y / p.w, off = Math.max(Math.abs(x), Math.abs(y)), k = Math.min(1, Math.max(0, (1.9 - off) / .8)); this.power.value = k * k * (3 - 2 * k);
      if (k > 0) { this.sunAt.value.set(x, y); const M = this.mask.uniforms, S = this.smear.uniforms; M.map.value = pic; M.cloudy.value = clouds?.on ? 1 : 0; M.cloud.value = clouds?.rt.texture ?? null; M.camW = u.camW; M.lens = u.lens; this.run(r, this.mask, this.a); S.map.value = this.a.texture; S.span.value = .125; S.fade.value = 1; this.run(r, this.smear, this.b); S.map.value = this.b.texture; S.span.value = 1; S.fade.value = .94; this.run(r, this.smear, this.a); }
    }
    r.setRenderTarget(null);
  }
}
