// Partikel (Explosion, Gischt) und Fahrtwind-Striche
import * as THREE from './three.js';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), A = new THREE.Vector3(), C = new THREE.Color();

export class Particles {
  constructor(scene, n = 900) {
    this.n = n; this.i = 0; this.list = Array.from({ length: n }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: Math.random() * 6 }));
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: .92 }), n);
    this.mesh.frustumCulled = false; for (let i = 0; i < n; i++) { this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); this.mesh.setColorAt(i, C.set(0xffffff)); } scene.add(this.mesh);
  }
  emit(p, v, o) { const k = this.i; this.i = (k + 1) % this.n; const q = this.list[k]; q.p.copy(p); q.v.copy(v); q.life = q.max = o.life; q.a = o.size; q.b = o.end; q.g = o.g || 0; q.drag = o.drag || 0; this.mesh.setColorAt(k, C.set(o.color)); this.mesh.instanceColor.needsUpdate = true; }
  explode(p, v, size = 1) {
    const w = new THREE.Vector3(), out = (s) => w.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(s * (.3 + Math.random()));
    for (let i = 0; i < 12; i++) this.emit(p, out(26 * size).addScaledVector(v, .15), { life: .35 + Math.random() * .3, size: 9 * size, end: 2, color: i % 2 ? 0xffe9b8 : 0xffb84d, drag: 2 });
    for (let i = 0; i < 24; i++) this.emit(p, out(48 * size).addScaledVector(v, .2), { life: .7 + Math.random() * .6, size: 6 * size, end: 0, color: [0xff7a2f, 0xf2502e, 0xffa63d][i % 3], drag: 1.8 });
    for (let i = 0; i < 22; i++) this.emit(p, out(30 * size).addScaledVector(v, .1), { life: 1.6 + Math.random() * 1.2, size: 4 * size, end: 13 * size, color: i % 2 ? 0x4a3a50 : 0x64506a, drag: 1.6, g: -7 });
    for (let i = 0; i < 16; i++) this.emit(p, out(95 * size).addScaledVector(v, .25), { life: 1 + Math.random() * .8, size: .9, end: .3, color: 0x2b2335, g: 45 });
  }
  update(dt) {
    this.list.forEach((q, k) => {
      if (q.life <= 0) return; q.life -= dt;
      q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt);
      const t = 1 - Math.max(0, q.life) / q.max, fade = Math.min(1, (1 - t) * 3), s = q.life <= 0 ? 0 : (q.a + (q.b - q.a) * t) * fade;
      this.mesh.setMatrixAt(k, M.compose(q.p, Q.setFromAxisAngle(A.set(.6, .8, 0), q.r + t * 3), S.setScalar(s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
export class Wind {
  constructor(scene, n = 150) {
    this.n = n; this.o = Array.from({ length: n }, () => new THREE.Vector3((Math.random() - .5) * 160, (Math.random() - .5) * 90, (Math.random() - .5) * 260));
    const g = new THREE.BufferGeometry(); this.p = new Float32Array(n * 6); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xfff0e2, transparent: true, opacity: 0, fog: false, depthWrite: false })); this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  update(cam, vel, speed) {
    const wrap = (d, r) => d - Math.round(d / r) * r, l = Math.min(.075, .015 + Math.max(0, speed - 120) * .00035);
    this.o.forEach((o, i) => {
      // Punkte stehen in der Welt und werden um die Kamera herum umgebrochen
      const x = cam.x + wrap(o.x - cam.x, 160), y = cam.y + wrap(o.y - cam.y, 90), z = cam.z + wrap(o.z - cam.z, 260), k = i * 6;
      const near = Math.hypot(x - cam.x, y - cam.y, z - cam.z) < 14 ? 0 : l;
      this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.p[k + 3] = x - vel.x * near; this.p[k + 4] = y - vel.y * near; this.p[k + 5] = z - vel.z * near;
    });
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.material.opacity = Math.min(.34, Math.max(0, (speed - 110) / 600));
  }
}
