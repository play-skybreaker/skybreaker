// Jet-Modell (eigenes Design), Nachbrennerflammen und Kondensstreifen
import * as THREE from './three.js';
import { Vortex, Vapor } from './vortex.js';
import { Plume } from './plume.js';
import { Cone } from './cone.js';
import { visualRoll } from './flight.js';
import { plating, markJet, grainShared } from './pbr.js';

/** Rumpf aus Querschnitten [z, Breite, Höhe, Mitte-y]; sechs Ecken ergeben den kantigen Look */
function loft(sec) {
  const ring = ([z, w, h, y]) => [[0, .5], [.5, .16], [.42, -.34], [0, -.5], [-.42, -.34], [-.5, .16]].map(([a, b]) => [a * w, y + b * h, z]);
  const p = [], tri = (a, b, c) => p.push(...a, ...b, ...c);
  for (let i = 1; i < sec.length; i++) { const A = ring(sec[i - 1]), B = ring(sec[i]); for (let k = 0; k < 6; k++) { const n = (k + 1) % 6; tri(A[k], B[k], A[n]); tri(A[n], B[k], B[n]); } }
  const A = ring(sec[0]), B = ring(sec.at(-1)); for (let k = 1; k < 5; k++) { tri(A[0], A[k], A[k + 1]); tri(B[0], B[k + 1], B[k]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
/** Flügelplatte aus Umriss [x, z], aussen dünner */
function plate(pts, th) {
  const xs = pts.map(p => Math.abs(p[0])), mx = Math.max(...xs), p = [], t = pts.map(([x]) => th * (1 - .75 * Math.abs(x) / mx));
  const T = pts.map(([x, z], i) => [x, t[i], z]), B = pts.map(([x, z], i) => [x, -t[i], z]);
  for (let i = 1; i < pts.length - 1; i++) p.push(...T[0], ...T[i], ...T[i + 1], ...B[0], ...B[i + 1], ...B[i]);
  for (let i = 0; i < pts.length; i++) { const n = (i + 1) % pts.length; p.push(...T[i], ...B[i], ...T[n], ...T[n], ...B[i], ...B[n]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
export const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();


/* ---------- echte Vorbilder als Low-Poly, ohne Hoheitszeichen und Firmenlogos. add(Geometrie, Material, x, y, z) ----------
   Die inneren Namen (pfeil, sturm …) bleiben, damit gespeicherte Piloten und Räume weiter passen. */
const V90 = Math.PI / 2;
const SHAPES = {
  // F-16: Einlauf unter dem Bauch, grosse Kanzel, ein Leitwerk, ein Triebwerk
  pfeil({ add, hull, dark, paint, glass }) {
    add(loft([[-7.9, .74, .62, -.08], [-5.6, 1.25, 1.08, 0], [-2.4, 1.6, 1.3, .02], [2, 1.75, 1.35, .02], [6, 1.5, 1.28, .02], [7.7, 1.2, 1.15, .02]]), hull); add(loft([[-9.9, .06, .06, -.16], [-9, .4, .34, -.13], [-7.9, .74, .62, -.08]]), dark); add(loft([[-11, .03, .03, -.17], [-9.8, .06, .06, -.16]]), dark);
    add(loft([[-6.9, .1, .08, .4], [-5.7, .86, .8, .6], [-4.1, 1.02, 1.22, .82], [-2.4, .8, .9, .82], [-1.1, .3, .3, .7]]), glass); add(loft([[-1.8, .5, .3, .72], [2.4, .62, .4, .74], [6.6, .34, .24, .66]]), paint);
    add(loft([[-4.3, 1.15, .72, -.96], [-3.4, 1.36, .95, -.94], [1, 1.5, 1, -.68], [5.4, 1, .5, -.4]]), hull); add(loft([[-4.42, .96, .5, -.98], [-4.2, .96, .5, -.98]]), dark);
    const fin = add(plate([[0, 2.3], [3.7, 6.5], [3.7, 7.9], [0, 7.5]], .13), hull, 0, .6); fin.rotation.z = V90; const tip = add(plate([[2.5, 5.14], [3.76, 6.5], [3.76, 7.95], [2.5, 7.79]], .13), paint, 0, .6); tip.rotation.z = V90;
    for (const s of [-1, 1]) {
      add(plate([[0, -5.4], [s * .55, -4.2], [s * 1.35, -1.2], [0, -1]], .1), hull, s * .6, .06); add(plate([[0, -1.9], [s * 4.9, 2.2], [s * 4.9, 3.4], [0, 3.7]], .14), hull, s * .85, .02); add(plate([[s * 3.7, 1.2], [s * 4.95, 2.2], [s * 4.95, 3.45], [s * 3.7, 3.5]], .13), paint, s * .85, .02);
      add(loft([[.9, .05, .05, 0], [1.5, .2, .2, 0], [4, .2, .2, 0]]), dark, s * 5.85, .02); add(loft([[-.6, .05, .05, 0], [.1, .26, .26, 0], [3.2, .26, .26, 0]]), dark, s * 3.6, -.42);
      const h = add(plate([[0, 5], [s * 2.9, 7.2], [s * 2.9, 8.1], [0, 7.8]], .1), hull, s * .85, -.05); h.rotation.z = -s * .16; const v = add(plate([[0, 4.6], [s * 1.1, 5.5], [s * 1.1, 6.4], [0, 6.6]], .07), hull, s * .55, -.5); v.rotation.z = -s * 1.2;
    }
    add(new THREE.CylinderGeometry(.78, .6, 1.3, 10, 1, true).rotateX(V90), dark, 0, .02, 8.2); return { nozzles: [[0, .02, 8.6, 1.35]], tip: [5.9, 3.6] };
  },
  // F/A-18: lange Vorderkanten-Wurzeln, fast gerade Flügel, zwei schräge Leitwerke weit vorn
  sturm({ add, hull, dark, paint, glass }) {
    add(loft([[-8.6, .66, .6, -.08], [-6, 1.3, 1.2, 0], [-2.5, 1.65, 1.45, .06], [2, 1.9, 1.2, .1], [5.4, 1.7, .9, .08], [7.6, 1.2, .6, .05]]), hull); add(loft([[-10.4, .06, .06, -.16], [-9.5, .38, .34, -.12], [-8.6, .66, .6, -.08]]), dark);
    add(loft([[-7.6, .1, .08, .42], [-6.4, .82, .78, .6], [-4.8, .96, 1.12, .8], [-3, .82, .9, .84], [-1.6, .36, .36, .78]]), glass); add(loft([[-2, .55, .34, .8], [1.6, .7, .42, .74], [6, .3, .2, .5]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -6.4], [s * .75, -4.6], [s * 1.5, -2.2], [s * 1.7, -.5], [0, -.4]], .1), hull, s * .75, .22); add(loft([[-1.9, .95, 1.02, -.36], [-1.1, 1.1, 1.14, -.34], [3.4, 1.2, 1.14, -.16], [7, 1.08, 1.05, .02]]), hull, s * 1.0); add(loft([[-2.02, .74, .8, -.36], [-1.8, .74, .8, -.36]]), dark, s * 1.0);
      add(plate([[0, -.7], [s * 5, 1.25], [s * 5, 3.05], [0, 3.6]], .16), hull, s * 1.5, .16); add(plate([[s * 3.7, .74], [s * 5.05, 1.25], [s * 5.05, 3.1], [s * 3.7, 3.25]], .15), paint, s * 1.5, .16); add(loft([[-.4, .05, .05, 0], [.3, .22, .22, 0], [3.4, .22, .22, 0]]), dark, s * 6.6, .16); add(loft([[-.7, .06, .06, 0], [.2, .34, .34, 0], [3, .34, .34, 0]]), dark, s * 3.9, -.4);
      const fin = add(plate([[0, 2.2], [s * 3.1, 4.6], [s * 3.1, 5.8], [0, 5.5]], .12), hull, s * 1.25, .4); fin.rotation.z = s * 1.2; const tip = add(plate([[s * 2.1, 3.83], [s * 3.15, 4.6], [s * 3.15, 5.85], [s * 2.1, 5.7]], .12), paint, s * 1.25, .4); tip.rotation.z = s * 1.2;
      const h = add(plate([[0, 5.6], [s * 3.1, 7.9], [s * 3.1, 8.8], [0, 7.9]], .1), hull, s * 1.4, -.02); h.rotation.z = -s * .05; add(new THREE.CylinderGeometry(.56, .42, 1.2, 9, 1, true).rotateX(V90), dark, s * .72, .02, 7.5);
    }
    return { nozzles: [[-.72, .02, 7.9, .95], [.72, .02, 7.9, .95]], tip: [6.7, 2.8] };
  },
  // A-10: gerade Flügel, Triebwerke auf dem Rücken, Kanone in der Nase, Doppelleitwerk aussen
  amboss({ add, hull, dark, paint, glass }) {
    add(loft([[-8.9, .55, .6, -.12], [-7.8, 1.15, 1.2, -.05], [-5, 1.5, 1.66, 0], [0, 1.6, 1.66, 0], [4.6, 1.15, 1.2, .12], [8.4, .5, .6, .3]]), hull); add(loft([[-10.4, .2, .2, -.42], [-8.4, .3, .3, -.42]]), dark);
    add(loft([[-7.5, .2, .1, .56], [-6.4, .9, .8, .8], [-4.8, 1.02, 1.1, 1.0], [-3.4, .85, .9, .98], [-2.4, .4, .4, .85]]), glass); add(loft([[-2.6, .6, .36, .84], [1, .7, .4, .84], [5, .4, .3, .66]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -1.1], [s * 3, -1.1], [s * 3, 2], [0, 2]], .26), hull, s * .6, -.42); const o = add(plate([[0, -1.1], [s * 5.7, -.45], [s * 5.9, 1.4], [0, 2]], .2), hull, s * 3.5, -.42); o.rotation.z = s * .12; const e = add(plate([[s * 4.3, -.61], [s * 5.75, -.45], [s * 5.95, 1.45], [s * 4.3, 1.56]], .18), paint, s * 3.5, -.42); e.rotation.z = s * .12;
      add(loft([[-2.4, .1, .1, 0], [-1.6, .62, .62, 0], [1.4, .62, .6, 0], [2.4, .2, .2, 0]]), hull, s * 2.9, -.78); for (const x of [1.7, 4.4, 5.6]) add(loft([[-1.8, .05, .05, 0], [-1.1, .3, .3, 0], [1.6, .3, .3, 0]]), dark, s * x, x > 4 ? -.75 : -1);
      add(loft([[1.1, 1.35, 1.35, 0], [2.2, 1.62, 1.6, 0], [4.6, 1.42, 1.42, 0], [5.7, 1.02, 1.02, 0]]), hull, s * 1.62, 1.32); add(loft([[.98, 1.08, 1.08, 0], [1.3, 1.08, 1.08, 0]]), dark, s * 1.62, 1.32); add(plate([[0, 2.2], [s * .9, 2.4], [s * .9, 4.4], [0, 4.4]], .2), hull, s * .3, .9);
      add(plate([[0, 6.4], [s * 3.5, 6.5], [s * 3.5, 8.3], [0, 8.4]], .14), hull, 0, .36); const fin = add(plate([[0, 6.1], [s * 2.3, 6.9], [s * 2.3, 8.3], [0, 8.6]], .13), hull, s * 3.5, .1); fin.rotation.z = s * V90; const tip = add(plate([[s * 1.5, 6.62], [s * 2.36, 6.9], [s * 2.36, 8.35], [s * 1.5, 8.44]], .13), paint, s * 3.5, .1); tip.rotation.z = s * V90;
      add(new THREE.CylinderGeometry(.5, .4, .7, 9, 1, true).rotateX(V90), dark, s * 1.62, 1.32, 5.9);
    }
    return { nozzles: [[-1.62, 1.32, 6.1, .75], [1.62, 1.32, 6.1, .75]], tip: [9.2, .9] };
  },
  // MiG-29: zwei weit getrennte Triebwerksschächte, runde Flügelwurzeln, zwei hohe Leitwerke
  wespe({ add, hull, dark, paint, glass }) {
    add(loft([[-8.3, .7, .66, -.2], [-5.6, 1.25, 1.2, 0], [-2, 1.5, 1.2, .16], [2, 1.2, .8, .24], [6.8, .6, .4, .2]]), hull); add(loft([[-10, .06, .06, -.36], [-9.2, .38, .36, -.28], [-8.3, .7, .66, -.2]]), dark); add(loft([[-11.3, .03, .03, -.36], [-10, .06, .06, -.36]]), dark);
    add(loft([[-7.2, .1, .08, .34], [-6, .8, .74, .56], [-4.4, .94, 1.08, .78], [-2.6, .6, .7, .8], [-1.4, .3, .3, .74]]), glass); add(loft([[-1.8, .5, .34, .76], [2, .6, .36, .62], [6.6, .24, .2, .4]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -6], [s * .9, -4.2], [s * 1.9, -1.8], [s * 2.2, 4.8], [0, 5.4]], .3), hull, s * .2, .14); add(loft([[-2.6, 1.05, 1.1, -.5], [-1.5, 1.24, 1.34, -.5], [4, 1.32, 1.28, -.32], [7, 1.08, 1.08, -.2]]), hull, s * 1.42); add(loft([[-2.74, .84, .86, -.52], [-2.5, .84, .86, -.52]]), dark, s * 1.42);
      add(plate([[0, -1.6], [s * 4.1, 2.4], [s * 4.1, 3.5], [0, 3.8]], .15), hull, s * 2, .14); add(plate([[s * 3, 1.33], [s * 4.15, 2.4], [s * 4.15, 3.55], [s * 3, 3.58]], .14), paint, s * 2, .14); for (const x of [3.6, 4.9]) add(loft([[-.5, .05, .05, 0], [.1, .22, .22, 0], [3.2, .22, .22, 0]]), dark, s * x, -.22);
      const fin = add(plate([[0, 2.3], [s * 3.1, 5.9], [s * 3.1, 7], [0, 6.6]], .12), hull, s * 2.1, .2); fin.rotation.z = s * 1.46; const tip = add(plate([[s * 2.1, 4.74], [s * 3.15, 5.9], [s * 3.15, 7.05], [s * 2.1, 6.87]], .12), paint, s * 2.1, .2); tip.rotation.z = s * 1.46;
      add(plate([[0, 5], [s * 2.9, 7.3], [s * 2.9, 8.3], [0, 7.7]], .1), hull, s * 1.9, -.05); add(new THREE.CylinderGeometry(.62, .46, 1.2, 9, 1, true).rotateX(V90), dark, s * 1.42, -.2, 7.5);
    }
    return { nozzles: [[-1.42, -.2, 7.9, 1.05], [1.42, -.2, 7.9, 1.05]], tip: [6.1, 3.4] };
  },
  // F-14: lange Doppelkanzel, breiter flacher Rücken, Schwenkflügel halb ausgefahren
  taifun({ add, hull, dark, paint, glass }) {
    add(loft([[-9.7, .72, .72, -.1], [-7, 1.3, 1.35, 0], [-3.4, 1.55, 1.6, .06], [1, 1.35, 1.1, .16], [5, 1.1, .6, .18], [8.6, 1.3, .22, .08]]), hull); add(loft([[-11.6, .06, .06, -.2], [-10.7, .4, .4, -.15], [-9.7, .72, .72, -.1]]), dark);
    add(loft([[-9, .1, .08, .4], [-7.9, .8, .72, .62], [-6.2, .98, 1.1, .88], [-4.2, .98, 1.08, .94], [-2.6, .4, .4, .86]]), glass); add(loft([[-3, .6, .36, .86], [1, .7, .4, .72], [6, .36, .2, .44]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -3.4], [s * 2.3, -1.8], [s * 2.6, 6.6], [0, 7]], .34), hull, 0, .16); add(plate([[0, -5], [s * 3.3, .3], [s * 3.4, 2], [0, 2.4]], .24), hull, s * .5, .2);
      add(loft([[-4.2, 1.2, 1.3, -.4], [-2.8, 1.42, 1.5, -.4], [4, 1.42, 1.36, -.2], [7.8, 1.16, 1.16, -.06]]), hull, s * 1.95); add(loft([[-4.36, .98, 1.04, -.42], [-4.1, .98, 1.04, -.42]]), dark, s * 1.95);
      add(plate([[0, -.3], [s * 6, 3], [s * 6.2, 4.1], [0, 2.7]], .15), hull, s * 3.2, .22); add(plate([[s * 4.6, 2.23], [s * 6.05, 3], [s * 6.25, 4.15], [s * 4.6, 3.79]], .14), paint, s * 3.2, .22);
      const fin = add(plate([[0, 3.6], [s * 3, 6.4], [s * 3, 7.5], [0, 7.4]], .12), hull, s * 2.05, .3); fin.rotation.z = s * 1.48; const tip = add(plate([[s * 2, 5.47], [s * 3.05, 6.4], [s * 3.05, 7.55], [s * 2, 7.47]], .12), paint, s * 2.05, .3); tip.rotation.z = s * 1.48;
      add(plate([[0, 5.6], [s * 3.2, 8.1], [s * 3.2, 9.1], [0, 8.4]], .1), hull, s * 2.4, -.08); for (const x of [.7, 3]) add(loft([[-2.2, .06, .06, 0], [-1.3, .36, .36, 0], [2.4, .36, .36, 0]]), dark, s * x, x < 1 ? -.75 : -.45); add(new THREE.CylinderGeometry(.68, .5, 1.3, 9, 1, true).rotateX(V90), dark, s * 1.95, -.06, 8.3);
    }
    return { nozzles: [[-1.95, -.06, 8.7, 1.15], [1.95, -.06, 8.7, 1.15]], tip: [9.4, 4] };
  },
  // F-15: kastige Einläufe, riesige Flügel, zwei senkrechte Leitwerke, acht Raketen
  koloss({ add, hull, dark, paint, glass }) {
    add(loft([[-9.3, .8, .76, -.12], [-6.6, 1.42, 1.4, 0], [-3, 1.75, 1.7, .08], [2, 1.9, 1.3, .16], [7, 1.5, .7, .1]]), hull); add(loft([[-11.4, .06, .06, -.24], [-10.4, .44, .42, -.18], [-9.3, .8, .76, -.12]]), dark);
    add(loft([[-8.4, .12, .08, .46], [-7.2, .98, .84, .7], [-5.4, 1.14, 1.28, .98], [-3.6, .9, 1, .98], [-2.2, .4, .4, .88]]), glass); add(loft([[-2.8, .7, .36, .9], [1.6, .9, .44, .82], [6.8, .4, .24, .48]]), paint);
    for (const s of [-1, 1]) {
      add(loft([[-5.2, .95, 1.5, .02], [-3.9, 1.2, 1.7, -.1], [2, 1.6, 1.5, -.1], [7.6, 1.24, 1.24, 0]]), hull, s * 1.6); add(loft([[-5.34, .74, 1.2, .02], [-5.1, .74, 1.2, .02]]), dark, s * 1.6);
      add(plate([[0, -3], [s * 4.7, 2.2], [s * 5.5, 3.5], [s * 5.3, 4], [0, 4.3]], .22), hull, s * 1.9, .36); add(plate([[s * 3.7, 1.09], [s * 4.75, 2.2], [s * 5.55, 3.5], [s * 5.35, 4.05], [s * 3.7, 4.1]], .2), paint, s * 1.9, .36);
      const fin = add(plate([[0, 3.6], [s * 3.6, 7], [s * 3.6, 7.9], [0, 7.8]], .13), hull, s * 2.2, .35); fin.rotation.z = s * V90; const tip = add(plate([[s * 2.5, 5.96], [s * 3.65, 7], [s * 3.65, 7.95], [s * 2.5, 7.87]], .13), paint, s * 2.2, .35); tip.rotation.z = s * V90;
      add(plate([[0, 5.5], [s * 1.2, 6.2], [s * 2.8, 7.9], [s * 2.8, 9.3], [0, 8.8]], .12), hull, s * 2.1, -.02); for (const [x, y, z] of [[2.15, -.95, -2.6], [2.15, -.95, 1.8], [4, -.2, .2], [4.9, -.2, .6]]) add(loft([[0, .05, .05, 0], [.7, .28, .28, 0], [3.7, .28, .28, 0]]), dark, s * x, y, z);
      add(new THREE.CylinderGeometry(.66, .48, 1.3, 9, 1, true).rotateX(V90), dark, s * .98, 0, 8.1);
    }
    return { nozzles: [[-.98, 0, 8.5, 1.15], [.98, 0, 8.5, 1.15]], tip: [7.4, 3.8] };
  },
  // F-22: kantige Tarnform, Rautenflügel, weit gespreizte Leitwerke, flache Düsen
  blitz({ add, hull, dark, paint, glass }) {
    add(loft([[-10.8, .08, .05, -.08], [-8.6, 1.05, .6, -.04], [-5.6, 1.95, 1.1, .02], [-1.4, 2.7, 1.3, .06], [3.6, 3.1, 1.15, .06], [7.4, 2.5, .66, .04]]), hull);
    add(loft([[-7.8, .1, .06, .36], [-6.5, .8, .7, .52], [-4.8, .96, 1.02, .74], [-3, .76, .8, .78], [-1.4, .3, .3, .72]]), glass); add(loft([[-1.8, .5, .3, .72], [2, .7, .36, .68], [7, .26, .16, .4]]), paint);
    for (const s of [-1, 1]) {
      add(loft([[-4.2, .8, 1, -.16], [-3.2, 1.05, 1.12, -.16], [2.6, 1.2, 1.1, -.06], [7, 1.05, .7, .02]]), hull, s * 1.42); add(loft([[-4.34, .62, .78, -.17], [-4.1, .62, .78, -.17]]), dark, s * 1.42); add(plate([[0, -6.4], [s * .7, -4.6], [s * 1.4, -2.2], [0, -2]], .1), hull, s * .75, .1);
      add(plate([[0, -2.6], [s * 5.1, 2.3], [s * 5.1, 3], [s * 4.5, 3.7], [0, 5]], .18), hull, s * 1.6, .1); add(plate([[s * 3.9, 1.15], [s * 5.15, 2.3], [s * 5.15, 3.02], [s * 4.52, 3.76], [s * 3.9, 3.93]], .16), paint, s * 1.6, .1);
      const fin = add(plate([[0, 2.6], [s * 3.2, 5.3], [s * 3.2, 6.7], [0, 7.1]], .13), hull, s * 1.95, .32); fin.rotation.z = s * 1.08; const tip = add(plate([[s * 2.2, 4.46], [s * 3.25, 5.3], [s * 3.25, 6.75], [s * 2.2, 6.86]], .13), paint, s * 1.95, .32); tip.rotation.z = s * 1.08;
      add(plate([[0, 5], [s * 3.3, 7.7], [s * 3.3, 8.4], [s * 1.7, 9.7], [0, 8.8]], .12), hull, s * 1.75, .02); add(loft([[6.9, 1.06, .62, .03], [8.3, .96, .24, .03]]), dark, s * .82);
    }
    return { nozzles: [[-.82, .03, 8.2, .95], [.82, .03, 8.2, .95]], tip: [6.7, 2.9] };
  },
  // B-2: reiner Nurflügler mit gezackter Hinterkante, nur mit Admin-Code
  schatten({ add, hull, dark, paint, glass }) {
    add(loft([[-6.1, .5, .16, 0], [-4.7, 1.9, .9, .16], [-2.2, 2.9, 1.7, .3], [1, 2.7, 1.5, .26], [4.2, .8, .3, .06]]), dark); add(loft([[-4.9, .5, .1, .5], [-4.1, 1.5, .4, .74], [-3.2, 1.7, .4, .96], [-2.6, 1.4, .2, 1.04]]), glass);
    for (const s of [-1, 1]) {
      add(plate([[0, -6.3], [s * 13.2, 2.9], [s * 12, 4.5], [s * 7.9, 1.8], [s * 4.1, 4.5], [s * 2, 3.1], [0, 4.6]], .46), dark); add(plate([[s * 12.2, 2.2], [s * 13.3, 2.95], [s * 12.05, 4.6], [s * 11.4, 4.12]], .2), paint);
      add(loft([[-2.7, 1.3, .24, .42], [-1.8, 1.9, .86, .5], [1, 1.9, .8, .46], [3.2, 1.4, .26, .3]]), dark, s * 2.75); add(loft([[-2.86, 1.14, .16, .46], [-2.6, 1.14, .2, .46]]), hull, s * 2.75);
    }
    return { nozzles: [[-2.75, .36, 3.3, .8], [2.75, .36, 3.3, .8]], tip: [13, 3.9] };
  },
  // Eurofighter: grosser Deltaflügel, Entenflügel vorn, kantiger Einlauf unter dem Bauch
  euro({ add, hull, dark, paint, glass }) {
    add(loft([[-8.4, .7, .64, -.06], [-5.8, 1.3, 1.2, .04], [-2.4, 1.6, 1.45, .06], [2, 1.95, 1.35, .02], [6, 1.9, 1.1, 0], [7.7, 1.7, .95, 0]]), hull); add(loft([[-10.4, .06, .06, -.16], [-9.4, .42, .36, -.11], [-8.4, .7, .64, -.06]]), dark);
    add(loft([[-7.4, .1, .08, .4], [-6.2, .84, .8, .6], [-4.5, 1, 1.16, .84], [-2.8, .8, .9, .84], [-1.4, .3, .3, .74]]), glass); add(loft([[-2, .56, .36, .82], [2, .7, .44, .7], [6.6, .4, .24, .56]]), paint);
    add(loft([[-4.7, 1.75, .74, -1], [-3.4, 1.95, .95, -.94], [1, 2, 1, -.62], [5.4, 1.5, .5, -.36]]), hull); for (const s of [-1, 1]) add(loft([[-4.82, .74, .54, -1.02], [-4.6, .74, .54, -1.02]]), dark, s * .42);
    const fin = add(plate([[0, 1.6], [3.9, 6], [3.9, 7.2], [0, 7.2]], .14), hull, 0, .5); fin.rotation.z = V90; const tip = add(plate([[2.7, 4.65], [3.96, 6], [3.96, 7.25], [2.7, 7.25]], .14), paint, 0, .5); tip.rotation.z = V90;
    for (const s of [-1, 1]) {
      add(plate([[0, -3.4], [s * 4.9, 3.6], [s * 4.9, 4.4], [0, 5]], .17), hull, s * .85, -.12); add(plate([[s * 3.7, 1.89], [s * 4.95, 3.6], [s * 4.95, 4.45], [s * 3.7, 4.6]], .16), paint, s * .85, -.12); add(loft([[.9, .06, .06, 0], [1.7, .28, .28, 0], [4.8, .28, .28, 0]]), dark, s * 5.85, -.12);
      const c = add(plate([[0, -6.6], [s * 1.95, -4.9], [s * 1.95, -4.4], [0, -4.9]], .09), paint, s * .55, .08); c.rotation.z = -s * .16; for (const [x, z] of [[2.6, 0], [3.9, 1.6]]) add(loft([[0, .05, .05, 0], [.7, .26, .26, 0], [3.3, .26, .26, 0]]), dark, s * x, -.55, z);
      add(new THREE.CylinderGeometry(.5, .38, 1.1, 9, 1, true).rotateX(V90), dark, s * .5, 0, 8.05);
    }
    return { nozzles: [[-.5, 0, 8.4, .9], [.5, 0, 8.4, .9]], tip: [5.9, 4.4] };
  },
  // F-35: bullig, ein einziges riesiges Triebwerk, schräge Leitwerke
  licht({ add, hull, dark, paint, glass }) {
    add(loft([[-9.6, .08, .06, -.1], [-7.8, 1.05, .74, -.04], [-5, 1.95, 1.55, .04], [-1, 2.5, 1.85, .06], [3.5, 2.5, 1.6, .04], [6.8, 1.75, 1.35, .04]]), hull);
    add(loft([[-7.4, .12, .08, .4], [-6.2, .9, .8, .62], [-4.7, 1.06, 1.16, .9], [-3.1, .84, .84, .94], [-2, .4, .4, .88]]), glass); add(loft([[-2.6, .7, .4, .92], [1.4, .9, .44, .84], [6.4, .4, .24, .6]]), paint);
    for (const s of [-1, 1]) {
      add(loft([[-4.4, .72, 1.2, -.12], [-3.1, 1.05, 1.4, -.12], [2.6, 1.3, 1.25, 0], [6.4, .8, .7, .05]]), hull, s * 1.36); add(loft([[-4.54, .54, .94, -.12], [-4.3, .54, .94, -.12]]), dark, s * 1.36); add(plate([[0, -6], [s * .8, -4.3], [s * 1.2, -1.6], [0, -1.4]], .1), hull, s * .9, .2);
      add(plate([[0, -2], [s * 4.3, 2.1], [s * 4.3, 3.1], [0, 4]], .18), hull, s * 1.55, .12); add(plate([[s * 3.2, 1.05], [s * 4.35, 2.1], [s * 4.35, 3.15], [s * 3.2, 3.38]], .16), paint, s * 1.55, .12);
      const fin = add(plate([[0, 2.8], [s * 2.9, 5.3], [s * 2.9, 6.6], [0, 6.7]], .13), hull, s * 1.5, .36); fin.rotation.z = s * 1.15; const tip = add(plate([[s * 1.95, 4.48], [s * 2.95, 5.3], [s * 2.95, 6.65], [s * 1.95, 6.68]], .13), paint, s * 1.5, .36); tip.rotation.z = s * 1.15;
      add(plate([[0, 5], [s * 2.9, 7.1], [s * 2.9, 8.2], [0, 8.3]], .11), hull, s * 1.45, .02);
    }
    add(new THREE.CylinderGeometry(.9, .7, 1.5, 12, 1, true).rotateX(V90), dark, 0, .04, 7.4); return { nozzles: [[0, .04, 7.9, 1.6]], tip: [5.9, 3] };
  },
  // Su-57: lang und flach, Triebwerke weit auseinander, kleine schräge Leitwerke
  frost({ add, hull, dark, paint, glass }) {
    add(loft([[-10.4, .08, .06, -.1], [-8.4, 1.1, .8, -.02], [-5.4, 1.8, 1.35, .08], [-1.6, 1.9, 1.3, .14], [3, 1.7, .8, .16], [8.4, .6, .4, .1], [10, .1, .1, .1]]), hull);
    add(loft([[-8.2, .12, .08, .4], [-7, .86, .76, .58], [-5.3, 1.02, 1.12, .84], [-3.4, .8, .84, .88], [-2, .34, .34, .8]]), glass); add(loft([[-2.4, .6, .34, .84], [1.4, .74, .4, .66], [7.4, .3, .2, .34]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -6.6], [s * 1.1, -5], [s * 2.6, -2.6], [s * 2.8, 5.4], [0, 6]], .3), hull, s * .3, .16); add(loft([[-3.4, 1.15, 1.1, -.4], [-2, 1.36, 1.3, -.38], [4, 1.36, 1.24, -.16], [7.6, 1.1, 1.1, 0]]), hull, s * 1.95); add(loft([[-3.54, .92, .84, -.4], [-3.3, .92, .84, -.4]]), dark, s * 1.95);
      add(plate([[0, -3.2], [s * 4.7, 2.5], [s * 4.8, 3.3], [s * 4, 4.1], [0, 4.8]], .17), hull, s * 2.3, .14); add(plate([[s * 3.5, 1.04], [s * 4.75, 2.5], [s * 4.85, 3.35], [s * 4.02, 4.16], [s * 3.5, 4.25]], .16), paint, s * 2.3, .14);
      const fin = add(plate([[0, 4.2], [s * 2.7, 6.6], [s * 2.7, 7.7], [0, 7.5]], .12), hull, s * 2.35, .4); fin.rotation.z = s * 1.12; const tip = add(plate([[s * 1.7, 5.71], [s * 2.75, 6.6], [s * 2.75, 7.75], [s * 1.7, 7.66]], .12), paint, s * 2.35, .4); tip.rotation.z = s * 1.12;
      add(plate([[0, 5.6], [s * 3, 8], [s * 3, 8.9], [0, 8.6]], .1), hull, s * 2.3, .02); add(new THREE.CylinderGeometry(.6, .44, 1.3, 10, 1, true).rotateX(V90), dark, s * 1.95, 0, 8.1);
    }
    return { nozzles: [[-1.95, 0, 8.5, 1.1], [1.95, 0, 8.5, 1.1]], tip: [7.1, 3.3] };
  },
  // SR-71: endlos langer schwarzer Rumpf, zwei Riesentriebwerke mit Stachel, Leitwerke nach innen geneigt
  amsel({ add, hull, dark, paint, glass }) {
    add(loft([[-13.6, .08, .06, 0], [-11.4, .9, .56, .04], [-7.6, 1.6, 1.05, .1], [-1, 1.75, 1.2, .1], [5, 1.5, 1.05, .08], [10.4, .16, .14, .06]]), dark); add(loft([[-10.9, .1, .06, .28], [-10, .66, .5, .42], [-8.8, .8, .66, .56], [-7.4, .5, .4, .6]]), glass); add(loft([[-7.2, .3, .16, .62], [-1, .36, .2, .7], [5, .24, .14, .6]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -13.2], [s * .85, -11], [s * 1.5, -7], [s * 1.7, -1], [0, -.8]], .1), dark, 0, .04); add(plate([[0, -1.6], [s * 7.1, 5.6], [s * 6.6, 7], [0, 8]], .24), dark, s * .3, .04); add(plate([[s * 6.1, 4.59], [s * 7.15, 5.6], [s * 6.65, 7.06], [s * 6.1, 7.12]], .14), paint, s * .3, .04);
      add(loft([[-2.6, .05, .05, 0], [-.7, .8, .8, 0], [.2, .9, .9, 0]]), hull, s * 4, .08); add(loft([[-.9, 1.3, 1.3, 0], [1, 1.66, 1.66, 0], [6, 1.6, 1.6, 0], [7.8, 1.3, 1.3, 0]]), dark, s * 4, .08);
      const fin = add(plate([[0, 3.8], [s * 2.5, 5.5], [s * 2.5, 6.9], [0, 7.5]], .14), dark, s * 4, .7); fin.rotation.z = s * 1.84; const tip = add(plate([[s * 1.7, 4.96], [s * 2.55, 5.5], [s * 2.55, 6.95], [s * 1.7, 7.14]], .14), paint, s * 4, .7); tip.rotation.z = s * 1.84;
      add(new THREE.CylinderGeometry(.64, .5, 1, 12, 1, true).rotateX(V90), hull, s * 4, .08, 8.1);
    }
    return { nozzles: [[-4, .08, 8.5, 1.35], [4, .08, 8.5, 1.35]], tip: [7.3, 6.6] };
  },
  // F-117: Tarnkappenjet aus lauter flachen Facetten, V-Leitwerk; nur mit Admin-Code
  nacht({ add, hull, dark, paint, glass }) {
    add(loft([[-9.4, .1, .05, 0], [-6.4, 2, .9, .16], [-4.4, 2.9, 2, .5], [-.6, 3.4, 1.7, .42], [5, 2.6, .4, .1]]), dark); add(loft([[-7.2, .5, .1, .62], [-6.2, 1.1, .6, .86], [-4.8, 1.3, .7, 1.28], [-4.1, .9, .2, 1.44]]), glass); add(loft([[-4.1, .4, .12, 1.48], [-.6, .5, .14, 1.26], [4, .3, .1, .5]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -9.2], [s * 6.9, 4.9], [s * 6, 6.2], [s * 2.2, 3.2], [0, 5]], .26), dark); add(plate([[s * 5.7, 2.45], [s * 6.95, 4.95], [s * 6.02, 6.28], [s * 5.2, 5.63]], .16), paint); add(loft([[-3.9, .9, .5, .5], [-3.2, 1.1, .8, .5], [1, 1.1, .5, .4]]), dark, s * 1.75); add(loft([[-4, .74, .36, .5], [-3.8, .74, .36, .5]]), hull, s * 1.75);
      const fin = add(plate([[0, 3.2], [s * 3.4, 7], [s * 3.5, 8.3], [0, 6]], .13), dark, s * .3, .3); fin.rotation.z = s * .86; const tip = add(plate([[s * 2.5, 5.99], [s * 3.45, 7], [s * 3.55, 8.36], [s * 2.5, 7.64]], .13), paint, s * .3, .3); tip.rotation.z = s * .86;
    }
    return { nozzles: [[-1.4, .16, 4.7, .75], [1.4, .16, 4.7, .75]], tip: [6.6, 5.4] };
  },
  // YF-23: Rautenflügel und zwei riesige schräge Leitwerke; nur mit Admin-Code
  spinne({ add, hull, dark, paint, glass }) {
    add(loft([[-12, .08, .05, -.04], [-9.8, 1, .62, 0], [-6.4, 1.65, 1.2, .1], [-2, 1.8, 1.25, .14], [3, 1.6, .8, .12], [8, 1.2, .24, .06]]), dark); add(loft([[-9.4, .12, .06, .34], [-8.2, .84, .68, .5], [-6.4, 1, 1.02, .78], [-4.6, .78, .76, .82], [-3.2, .34, .3, .76]]), glass); add(loft([[-3.6, .5, .26, .78], [1, .6, .3, .6], [6.4, .3, .14, .26]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -9.6], [s * .8, -7], [s * 1.7, -2.6], [0, -2.4]], .1), dark, s * .3, .04); add(plate([[0, -2.6], [s * 2, -2], [s * 2, 7.4], [0, 7.7]], .16), dark, 0, .08); add(plate([[0, -3.4], [s * 5.6, 1.7], [s * 5.6, 2.5], [0, 6.6]], .2), dark, s * 1.6, .06); add(plate([[s * 4.4, .61], [s * 5.65, 1.7], [s * 5.65, 2.52], [s * 4.4, 3.42]], .16), paint, s * 1.6, .06);
      add(loft([[-2.6, 1.5, .86, -.3], [-1.2, 1.7, 1.2, -.1], [4.6, 1.75, 1.2, .1], [8, 1.3, .36, .1]]), dark, s * 1.95); add(loft([[-2.74, 1.24, .6, -.3], [-2.5, 1.24, .6, -.3]]), hull, s * 1.95);
      const fin = add(plate([[0, 3.4], [s * 4.2, 7], [s * 4.2, 7.8], [0, 8.8]], .15), dark, s * 2.3, .2); fin.rotation.z = s * .84; const tip = add(plate([[s * 3, 5.97], [s * 4.25, 7], [s * 4.25, 7.84], [s * 3, 8.1]], .15), paint, s * 2.3, .2); tip.rotation.z = s * .84;
    }
    return { nozzles: [[-1.95, .2, 7.7, .95], [1.95, .2, 7.7, .95]], tip: [7.2, 2.4] };
  },
};

export class JetModel {
  constructor(scene, color = 0xff5a3c, type = 'sturm') {
    this.type = type;
    this.scene = scene; this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); scene.add(this.root);
    const hull = plating({ color: 0xd9d6de, metalness: .72, roughness: .3, envMapIntensity: 1.45 }), dark = plating({ color: 0x3f3a4c, metalness: .9, roughness: .42, envMapIntensity: 1.3 }, .5), // blankes und dunkles Metall
      paint = plating({ color, metalness: .15, roughness: .42, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.3 }, .7), // Lack mit Klarlack
      glass = markJet(new THREE.MeshStandardMaterial({ color: 0xc79ab0, metalness: 1, roughness: .12, envMapIntensity: 1.3, flatShading: true })); // verspiegelte Kanzel
    const parts = new Map(), add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); if (!parts.has(m)) parts.set(m, []); parts.get(m).push([g.index ? g.toNonIndexed() : g, o]); return o; };
    const shape = (SHAPES[type] || SHAPES.sturm)({ add, hull, dark, paint, glass });
    for (const [m, list] of parts) { // alle Teile eines Materials zu einem Netz verbinden
      const all = []; for (const [g, o] of list) { o.updateMatrix(); g.applyMatrix4(o.matrix); all.push(...g.attributes.position.array); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3)); g.computeVertexNormals(); this.body.add(new THREE.Mesh(g, m));
    }
    this.paint = paint;
    // Flammen
    this.flames = shape.nozzles.map(n => new Plume(this.body, n));
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff8a4a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.glow.position.set(0, .05, 7.6); this.body.add(this.glow);
    this.trails = [new Vortex(scene, -1), new Vortex(scene, 1)]; this.vapor = new Vapor(this.body, shape.tip); this.cone = new Cone(this.body, shape.tip); this.way = 0; this.heat = 0; this.tip = shape.tip;
  }
  setColor(c) { this.paint.color.set(c); }
  set visible(v) { this.root.visible = v; }
  get visible() { return this.root.visible; }
  /** s: Zustand aus flight.js */
  update(s, t, dt, cam) {
    this.root.position.copy(s.pos); this.root.quaternion.copy(s.q);
    this.body.rotation.set(s.sy * .16, -s.sx * .14, visualRoll(s));
    this.heat += ((s.burning ? 1 : s.braking ? .12 : .3) - this.heat) * (1 - Math.exp(-7 * dt));
    const k = this.heat, fl = .88 + Math.sin(t * 71) * .07 + Math.sin(t * 113) * .05;
    for (const f of this.flames) f.update(k, s.pos.y, t);
    this.glow.scale.setScalar((2 + k * k * 4) * fl); this.glow.material.opacity = .22 + k * .22;
    this.root.updateMatrixWorld(true);
    // Je härter und schneller die Kurve, desto mehr Auftrieb, desto stärker Wirbel und Nebel
    const fast = Math.min(1, Math.max(0, (s.speed - 70) / 130)), pull = Math.max(0, Math.hypot(s.sx * .9, s.sy) - .38) * 1.75 * (.35 + .65 * fast), on = this.root.visible ? 1 : 0;
    const str = on * Math.min(1, pull + (s.burning ? .30 : 0) + (s.rollT ? .85 : 0)); this.way += s.speed * dt; d1.set(1, 0, 0).applyQuaternion(this.body.getWorldQuaternion(turn));
    this.trails.forEach((tr, i) => tr.update(this.body.localToWorld(tmp.set(i ? this.tip[0] : -this.tip[0], 0, this.tip[1])), d1, this.way, str, dt, cam));
    this.vapor.update(on * ((pull - .45) * 1.7 + (s.rollT ? .35 : 0)), t, dt); this.cone.update(s.speed, s.pos.y, t, dt, on);
  }
  clearTrails() { this.trails.forEach(t => t.clear()); }
  dispose() { this.scene.remove(this.root); this.body.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); this.trails.forEach(t => t.dispose(this.scene)); }
}
const tmp = new THREE.Vector3(), d1 = new THREE.Vector3(), d2 = new THREE.Vector3(), turn = new THREE.Quaternion();

/** Band, das sich zur Kamera dreht und nach hinten breiter und durchsichtiger wird */
export class Trail {
  constructor(scene, width = .10, alpha = .55) {
    this.w = width; this.al = alpha; const n = this.n = 70; this.pts = []; this.acc = 0;
    const g = new THREE.BufferGeometry(); this.p = new Float32Array(n * 6); this.a = new Float32Array(n * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('al', new THREE.BufferAttribute(this.a, 1)); g.setAttribute('e', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => i % 2 ? -1 : 1), 1));
    const ix = []; for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { grain: { value: grainShared() } },
      vertexShader: 'attribute float al, e; varying float v, x; varying vec3 w; void main(){ v = al; x = e; w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      // Rauch: weicher Rand, unruhige Dichte, und direkt vor der Kamera durchsichtig, damit die eigene Rakete nicht die Sicht versperrt
      fragmentShader: `varying float v, x; varying vec3 w; uniform sampler2D grain; void main(){ float n = texture2D(grain, (w.xz + w.y * .7) / 34.).z * .6 + texture2D(grain, (w.zx - w.y) / 11.).z * .4;
        float a = v * smoothstep(1., .25, abs(x) + (n - .5) * .9) * smoothstep(14., 75., distance(w, cameraPosition)); if (a < .004) discard; gl_FragColor = vec4(mix(vec3(.74, .70, .76), vec3(1., .95, .90), clamp(n * 1.3 - .1 + x * .15, 0., 1.)), a); }` }));
    this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  clear() { this.pts.length = 0; this.mesh.geometry.setDrawRange(0, 0); }
  fade(dt, cam) { const P = this.pts; if (P.length < 2) return this.clear(); this.acc += dt; if (this.acc > .02) { this.acc = 0; P.pop(); } for (const q of P) q.age += dt; this.build(cam); }
  update(pos, str, dt, cam) {
    const P = this.pts; for (const q of P) q.age += dt;
    if (!P.length) P.unshift({ x: pos.x, y: pos.y, z: pos.z, s: str, age: 0 });
    P[0].x = pos.x; P[0].y = pos.y; P[0].z = pos.z; P[0].s = str; P[0].age = 0;
    this.acc += dt; if (this.acc > .032) { this.acc = 0; P.unshift({ ...P[0] }); if (P.length > this.n) P.pop(); }
    this.build(cam);
  }
  build(cam) {
    const P = this.pts, m = P.length;
    for (let i = 0; i < m; i++) {
      const a = P[i], b = P[Math.min(m - 1, i + 1)], c = P[Math.max(0, i - 1)];
      d1.set(c.x - b.x, c.y - b.y, c.z - b.z); d2.set(a.x - cam.x, a.y - cam.y, a.z - cam.z); d1.cross(d2);
      const w = (this.w + a.age * (this.w * 1.2 + .42)) / (d1.length() || 1), o = i * 6;
      this.p[o] = a.x + d1.x * w; this.p[o + 1] = a.y + d1.y * w; this.p[o + 2] = a.z + d1.z * w;
      this.p[o + 3] = a.x - d1.x * w; this.p[o + 4] = a.y - d1.y * w; this.p[o + 5] = a.z - d1.z * w;
      this.a[i * 2] = this.a[i * 2 + 1] = a.s * this.al * Math.max(0, 1 - i / (this.n - 1));
    }
    const g = this.mesh.geometry; g.setDrawRange(0, Math.max(0, m - 1) * 6); g.attributes.position.needsUpdate = g.attributes.al.needsUpdate = true;
  }
}
