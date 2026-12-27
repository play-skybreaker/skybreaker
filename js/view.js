// Grafik zum Kampf: Leuchtspuren, Raketen, Täuschkörper
import * as THREE from './three.js';
import { Trail, glowTex } from './jet.js';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), D = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), C = new THREE.Color();
export class CombatView {
  constructor(scene) {
    this.scene = scene; this.n = 320;
    this.tr = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), this.n); this.tr.frustumCulled = false; this.tr.setColorAt(0, C.set(0xffffff)); scene.add(this.tr);
    this.rockets = Array.from({ length: 14 }, () => {
      const g = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, 4.4, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf4eef2, metalness: .5, roughness: .35, flatShading: true })), n = new THREE.Mesh(new THREE.ConeGeometry(.32, 1, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff5a3c, roughness: .4 })); n.position.z = 2.7;
      const s = this.sprite(0xffb060, 7); s.position.z = -2.6; g.add(m, n, s); g.visible = false; scene.add(g); return { g, trail: new Trail(scene, 1.6, .75), of: null };
    });
    this.fl = Array.from({ length: 48 }, () => { const s = this.sprite(0xfff0b0, 8); s.visible = false; scene.add(s); return s; });
  }
  sprite(c, k) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.scale.setScalar(k); return s; }
  update(game, t, dt, cam) {
    const B = game ? game.bullets : [], n = Math.min(this.n, B.length);
    for (let i = 0; i < n; i++) { const k = B[B.length - 1 - i]; D.copy(k.vel).normalize(); const w = .28 + k.pos.distanceTo(cam) * .0011; this.tr.setMatrixAt(i, M.compose(k.pos, Q.setFromUnitVectors(Z, D), S.set(w, w, 20))); this.tr.setColorAt(i, C.set(k.by === game.me ? 0xffe08a : 0xff6a4a)); }
    this.tr.count = n; this.tr.instanceMatrix.needsUpdate = true; this.tr.instanceColor.needsUpdate = true;
    const ms = game ? game.missiles : [];
    for (const r of this.rockets) if (r.of && !ms.includes(r.of)) { r.of = null; r.g.visible = false; }
    for (const m of ms) if (!this.rockets.some(r => r.of === m)) { const r = this.rockets.find(r => !r.of); if (r) { r.of = m; r.trail.clear(); } }
    for (const r of this.rockets) {
      if (r.of) { r.g.visible = true; r.g.position.copy(r.of.pos); r.g.quaternion.setFromUnitVectors(Z, r.of.dir); r.trail.update(r.of.pos, 1, dt, cam); }
      else r.trail.fade(dt, cam);
    }
    const F = game ? game.flares : []; this.fl.forEach((s, i) => { const f = F[i]; s.visible = !!f; if (f) { s.position.copy(f.pos); s.scale.setScalar((5 + Math.sin(t * 60 + i) * 1.6) * Math.min(1, f.life * 1.5)); } });
  }
}
