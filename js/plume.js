// Nachbrenner mit Shock Diamonds: Der Abgasstrahl ist schneller als der Schall und verlässt die Düse mit falschem Druck.
// Er schiesst abwechselnd zu weit nach aussen und wieder zusammen. Wo sich die Stosswellen in der Mitte treffen, wird das Gas heiss und leuchtet: die Diamanten.
// Der Strahl wird im Pixel-Shader als leuchtendes Volumen durchlaufen, dadurch stimmt er aus jeder Richtung.
import * as THREE from './three.js';
import { jetMask } from './pbr.js';

const BOX = new THREE.BoxGeometry(2, 2, 1).translate(0, 0, .5), WIDE = 1.7;
export class Plume {
  constructor(body, [x, y, z, size]) {
    this.R = .78 * size; this.u = { size: { value: new THREE.Vector3() }, R: { value: this.R }, burn: { value: 0 }, heat: { value: 0 }, time: { value: 0 }, cell: { value: 2.3 }, jetMask };
    this.mesh = new THREE.Mesh(BOX, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'uniform vec3 size; varying vec3 p, c; void main(){ p = position * size; c = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `precision highp float; varying vec3 p, c; uniform vec3 size; uniform float R, burn, heat, time, cell, jetMask;
        vec3 fire(vec3 q){ // Leuchten an einem Punkt; Längen in Düsenradien
          float r = length(q.xy) / R, z = q.z / R, len = size.z / R, e = z / len; if (e < 0. || e > 1.) return vec3(0.);
          float u = z / cell; u += u * u * .010 + sin(time * 47. + u * 2.) * .018; // Zellen werden nach hinten kürzer und zittern
          float i = floor(u), h = u - i, calm = exp(-u * .20), wob = sin(z * 1.7 - time * 38.) * .06 * e * e + sin(z * 3.1 - time * 61.) * .04 * e;
          float edge = (.90 - .15 * cos(6.2832 * u) * calm * burn) * (1. - .55 * e * e) + wob; // der Rand bläht sich auf und zieht sich zusammen
          float in_ = smoothstep(edge, edge * .35, r), rim = exp(-pow((r - edge * .82) / .16, 2.));
          float side = abs(h - .56) / (h < .56 ? .34 : .50), gem = smoothstep(1., .08, side + r / (edge * .72)); // Diamant: vorne steil, hinten lang
          float disk = exp(-pow((h - .34) / .05, 2.)) * smoothstep(.46, .10, r); // Mach-Scheibe vor dem Diamanten
          float fade = pow(1. - e, 1.4), on = burn * calm * smoothstep(0., .5, u);
          vec3 cool = mix(vec3(.34, .32, 1.), vec3(1., .40, .12), smoothstep(0., .30, e)); // an der Düse blau-violett, weiter hinten orange
          vec3 col = cool * (in_ * .62 + rim * .34) * fade * mix(1.6, 1.25, burn);
          col += (mix(vec3(1., .74, .42), vec3(1., .93, .78), gem) * gem * 2.9 + vec3(1., .95, .9) * disk * .8) * on * smoothstep(1., .55, e);
          return col + vec3(1., .62, .30) * exp(-z * mix(.55, 1.1, burn)) * in_ * (1.3 + heat * .9); }
        void main(){
          vec3 d = normalize(p - c); float a = dot(d.xy, d.xy), b = dot(p.xy, d.xy), k = dot(p.xy, p.xy) - R * R * ${(1.25 * 1.25).toFixed(3)}, D = b * b - a * k; if (D <= 0.) discard;
          float s = sqrt(D) / max(a, 1e-5), m = -b / max(a, 1e-5), t0 = max(0., m - s), t1 = m + s, za = -p.z / d.z, zb = (size.z - p.z) / d.z; // Zylinder und beide Enden
          t0 = max(t0, min(za, zb)); t1 = min(t1, max(za, zb)); if (t1 <= t0) discard;
          float st = (t1 - t0) / 24., j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec3 sum = vec3(0.);
          for (int i = 0; i < 24; i++) sum += fire(p + d * (t0 + (float(i) + j) * st));
          sum *= st / R * .62; vec3 o = 1. - exp(-sum); gl_FragColor = vec4(o, max(o.r, max(o.g, o.b)) * (1. - jetMask)); }` }));
    this.mesh.position.set(x, y, z); this.mesh.frustumCulled = false; body.add(this.mesh);
  }
  /** heat: 0..1 Triebwerk, alt: Höhe in m, t: Zeit */
  update(heat, alt, t) {
    const b = Math.max(0, Math.min(1, (heat - .42) / .5)), burn = b * b * (3 - 2 * b), len = this.R * (2.2 + heat * 4 + burn * 13.5), s = this.u.size.value.set(this.R * WIDE, this.R * WIDE, len);
    this.mesh.scale.copy(s); this.u.burn.value = burn; this.u.heat.value = heat; this.u.time.value = t % 100; this.u.cell.value = 2.75 + Math.max(0, alt) / 1600; // oben ist die Luft dünner: grössere Zellen
  }
}
