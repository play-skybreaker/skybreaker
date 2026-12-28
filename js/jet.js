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


/* ---------- drei eigene Formen: add(Geometrie, Material, x, y, z) ---------- */
const SHAPES = {
  sturm({ add, hull, dark, paint, glass }) {
    add(loft([[-9.2, .12, .12, -.1], [-7.4, .75, .62, -.05], [-4.6, 1.45, 1.25, 0], [-1.5, 1.9, 1.5, .05], [3, 2.3, 1.45, .05], [6.2, 1.9, 1.15, .05]]), hull);
    add(loft([[-9.7, .05, .05, -.1], [-9.2, .13, .13, -.1]]), dark);
    add(loft([[-6.1, .1, .1, .5], [-4.9, .85, .85, .62], [-3.4, .95, 1.05, .72], [-1.2, .45, .5, .72]]), glass);
    add(loft([[-1.4, .5, .5, .72], [1.5, .55, .55, .72], [5.4, .2, .2, .55]]), paint); // Rückenwulst
    for (const s of [-1, 1]) {
      add(loft([[-2.6, 1.0, 1.15, -.12], [-1.9, 1.15, 1.3, -.1], [4.5, 1.25, 1.2, 0], [6.6, 1.05, 1.05, .05]]), hull, s * 1.35);
      add(loft([[-2.72, .8, .92, -.12], [-2.5, .8, .92, -.12]]), dark, s * 1.35); // Lufteinlass
      add(plate([[0, -2.6], [s * 5.9, 3.1], [s * 5.9, 4.5], [s * 3.6, 4.1], [0, 5]], .17), hull, s * 1.5, -.05);
      add(plate([[s * 4.3, 1.45], [s * 5.95, 3.08], [s * 5.95, 4.55], [s * 4.3, 4.3]], .15), paint, s * 1.5, -.05);
      add(plate([[0, -4.9], [s * 1.1, -2.2], [0, -2]], .08), hull, s * .8, -.02); // Vorflügelwurzel
      add(plate([[0, 5.2], [s * 2.8, 7.3], [s * 2.8, 8.2], [0, 7.4]], .1), hull, s * 1.7, 0);
      const fin = add(plate([[0, 3.4], [s * 3, 6.6], [s * 3, 7.7], [0, 6.7]], .1), hull, s * 1.55, .45); fin.rotation.z = s * 1.12;
      const tip = add(plate([[s * 2.1, 5.65], [s * 3.02, 6.6], [s * 3.02, 7.72], [s * 2.1, 7.4]], .1), paint, s * 1.55, .45); tip.rotation.z = s * 1.12;
      const noz = add(new THREE.CylinderGeometry(.62, .5, 1, 8, 1, true).rotateX(Math.PI / 2), dark, s * 1.0, .05, 6.9); noz.scale.set(1, 1, 1);
      const rail = add(loft([[2, .1, .1, 0], [2.6, .22, .22, 0], [5, .22, .22, 0]]), dark, s * 7.4, -.05); rail.scale.setScalar(1);
    }
    return { nozzles: [[-1, .05, 7.2, 1], [1, .05, 7.2, 1]], tip: [7.4, 4.6] };
  },
  // Leicht: schlanker Einstrahler, Deltaflügel mit Entenflügeln, ein Leitwerk
  pfeil({ add, hull, dark, paint, glass }) {
    add(loft([[-10, .1, .1, -.05], [-8, .6, .55, 0], [-4.8, 1.15, 1.1, .05], [-1, 1.5, 1.35, .05], [4, 1.55, 1.4, .05], [6.6, 1.25, 1.2, .05]]), hull);
    add(loft([[-10.6, .04, .04, -.05], [-10, .1, .1, -.05]]), dark);
    add(loft([[-6.6, .1, .1, .42], [-5.4, .7, .75, .52], [-3.8, .78, .9, .62], [-1.6, .35, .4, .62]]), glass);
    add(loft([[-1.8, .4, .45, .66], [2, .5, .6, .74], [6, .25, .3, .62]]), paint);
    add(plate([[0, 1.2], [0, 6.6], [.02, 7.4], [2.7, 7.6], [2.7, 6.4]], .1), hull, 0, .55).rotation.z = Math.PI / 2;
    add(plate([[1.7, 5.05], [1.7, 7.5], [2.72, 7.62], [2.72, 6.38]], .13), paint, 0, .55).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      add(loft([[-3.2, .6, .9, -.15], [-2.4, .75, 1.05, -.12], [3, .7, 1, 0]]), hull, s * .85);
      add(loft([[-3.32, .45, .7, -.15], [-3.1, .45, .7, -.15]]), dark, s * .85);
      add(plate([[0, -2.2], [s * 4.6, 4.9], [s * 4.6, 5.8], [0, 5.6]], .14), hull, s * .9, -.1);
      add(plate([[s * 3.1, 2.6], [s * 4.65, 4.9], [s * 4.65, 5.85], [s * 3.1, 5.75]], .13), paint, s * .9, -.1);
      add(plate([[0, -5.2], [s * 2.1, -3.9], [s * 2.1, -3.4], [0, -3.7]], .08), paint, s * .6, .2);
    }
    add(new THREE.CylinderGeometry(.8, .62, 1.1, 8, 1, true).rotateX(Math.PI / 2), dark, 0, .05, 7);
    return { nozzles: [[0, .05, 7.4, 1.3]], tip: [5.5, 5.5] };
  },
  // Schwer: breiter Rumpf, gerade Flügel mit Raketenträgern, vier Düsen
  amboss({ add, hull, dark, paint, glass }) {
    add(loft([[-8.4, .5, .4, -.15], [-7, 1.5, 1.1, -.1], [-4, 2.3, 1.7, 0], [2, 3.4, 1.9, .05], [6.4, 3, 1.4, .1]]), hull);
    add(loft([[-6.4, .2, .1, .55], [-5.2, 1.25, .95, .72], [-3.6, 1.3, 1.1, .85], [-1.6, .6, .5, .85]]), glass);
    add(loft([[-1.8, .8, .5, .95], [3, 1, .7, 1], [6, .5, .3, .8]]), paint);
    for (const s of [-1, 1]) {
      add(loft([[-3.4, 1.5, 1.5, -.15], [-2.4, 1.7, 1.7, -.1], [4.6, 1.8, 1.6, 0], [6.8, 1.6, 1.3, .05]]), hull, s * 2.1);
      add(loft([[-3.55, 1.2, 1.2, -.15], [-3.3, 1.2, 1.2, -.15]]), dark, s * 2.1);
      add(plate([[0, -2], [s * 6, 1.2], [s * 6, 3.8], [0, 4.6]], .26), hull, s * 2.4, .05);
      add(plate([[s * 4.6, .45], [s * 6.05, 1.2], [s * 6.05, 3.85], [s * 4.6, 4.05]], .22), paint, s * 2.4, .05);
      for (const x of [3.6, 5.2, 6.8]) add(loft([[-1.4, .08, .08, 0], [-.7, .36, .36, 0], [2.8, .36, .36, 0]]), dark, s * x, -.42);
      const fin = add(plate([[0, 3.6], [s * 2.9, 5.8], [s * 2.9, 7.4], [0, 7]], .15), hull, s * 2.3, .6); fin.rotation.z = s * 1.3;
      const top = add(plate([[s * 2, 5.1], [s * 2.95, 5.8], [s * 2.95, 7.45], [s * 2, 7.3]], .15), paint, s * 2.3, .6); top.rotation.z = s * 1.3;
      add(plate([[0, 5.2], [s * 2.6, 6.8], [s * 2.6, 7.8], [0, 7.6]], .13), hull, s * 2.7, 0);
      for (const x of [.75, 2.1]) add(new THREE.CylinderGeometry(.58, .46, 1, 8, 1, true).rotateX(Math.PI / 2), dark, s * x, .05, 6.9);
    }
    return { nozzles: [[-2.1, .05, 7.2, .85], [-.75, .05, 7.2, .85], [.75, .05, 7.2, .85], [2.1, .05, 7.2, .85]], tip: [8.4, 3.9] };
  },
  // Wespe: nach vorn gepfeilte Flügel, spitzer Rumpf, zwei schräge Leitwerke
  wespe({ add, hull, dark, paint, glass }) {
    add(loft([[-10.8, .08, .08, -.1], [-8.4, .55, .5, -.03], [-5, 1.1, 1.05, .05], [-1, 1.35, 1.25, .05], [3.6, 1.7, 1.3, .05], [6.8, 1.3, 1.1, .05]]), hull);
    add(loft([[-11.9, .03, .03, -.1], [-10.8, .09, .09, -.1]]), dark);
    add(loft([[-7, .1, .1, .4], [-5.6, .66, .75, .5], [-3.6, .72, .9, .62], [-1.2, .3, .4, .62]]), glass);
    add(loft([[-1.4, .35, .4, .64], [2.4, .5, .6, .74], [6.6, .2, .25, .55]]), paint);
    for (const s of [-1, 1]) {
      add(loft([[-2.4, .7, .95, -.1], [-1.6, .85, 1.1, -.08], [3.4, .85, 1.05, 0], [6, .5, .7, .05]]), hull, s * 1.05); add(loft([[-2.52, .52, .74, -.1], [-2.3, .52, .74, -.1]]), dark, s * 1.05);
      add(plate([[0, 1.6], [s * 5.4, -1.6], [s * 5.4, -.4], [s * 2.6, 3.6], [0, 5.4]], .15), hull, s * 1, -.05); add(plate([[s * 4.1, -.85], [s * 5.45, -1.65], [s * 5.45, -.35], [s * 4.1, 1.6]], .14), paint, s * 1, -.05);
      add(plate([[0, -5.6], [s * 1.9, -4.6], [s * 1.9, -4.1], [0, -4.2]], .08), paint, s * .55, .15);
      const fin = add(plate([[0, 3.8], [s * 2.5, 7], [s * 2.5, 8], [0, 7]], .1), hull, s * 1.1, .4); fin.rotation.z = s * .85; const tip = add(plate([[s * 1.6, 5.85], [s * 2.55, 7], [s * 2.55, 8.05], [s * 1.6, 7.7]], .11), paint, s * 1.1, .4); tip.rotation.z = s * .85;
    }
    add(new THREE.CylinderGeometry(.82, .6, 1.2, 8, 1, true).rotateX(Math.PI / 2), dark, 0, .05, 7.2); return { nozzles: [[0, .05, 7.6, 1.35]], tip: [6.4, -.6] };
  },
  // Taifun: grosser Doppeldelta mit Knick, Entenflügel, zwei Triebwerke
  taifun({ add, hull, dark, paint, glass }) {
    add(loft([[-10, .12, .12, -.12], [-8, .8, .65, -.05], [-5, 1.5, 1.3, .02], [-1, 2.1, 1.55, .05], [4, 2.7, 1.4, .05], [7, 2.2, 1.1, .05]]), hull); add(loft([[-10.7, .04, .04, -.12], [-10, .13, .13, -.12]]), dark);
    add(loft([[-6.8, .1, .1, .48], [-5.4, .9, .9, .62], [-3.6, 1, 1.1, .75], [-1, .45, .5, .75]]), glass); add(loft([[-1.2, .6, .5, .78], [2.6, .7, .6, .82], [6.8, .3, .25, .6]]), paint);
    for (const s of [-1, 1]) {
      add(loft([[-3.2, 1.1, 1.3, -.15], [-2.4, 1.3, 1.45, -.12], [5, 1.35, 1.25, 0], [7.2, 1.1, 1.1, .05]]), hull, s * 1.5); add(loft([[-3.34, .86, 1.04, -.15], [-3.1, .86, 1.04, -.15]]), dark, s * 1.5);
      add(plate([[0, -5], [s * 2.2, .6], [s * 6.6, 4.6], [s * 6.6, 5.6], [0, 6.2]], .18), hull, s * 1.4, -.05); add(plate([[s * 4.6, 2.8], [s * 6.65, 4.6], [s * 6.65, 5.65], [s * 4.6, 5.8]], .16), paint, s * 1.4, -.05);
      add(plate([[0, -6.6], [s * 2.6, -5], [s * 2.6, -4.4], [0, -5]], .09), hull, s * .8, .2);
      const fin = add(plate([[0, 3], [s * 3.3, 6.6], [s * 3.3, 7.9], [0, 7]], .12), hull, s * 1.8, .5); fin.rotation.z = s * 1.02; const tip = add(plate([[s * 2.2, 5.4], [s * 3.35, 6.6], [s * 3.35, 7.95], [s * 2.2, 7.6]], .12), paint, s * 1.8, .5); tip.rotation.z = s * 1.02;
      add(new THREE.CylinderGeometry(.68, .54, 1.1, 8, 1, true).rotateX(Math.PI / 2), dark, s * 1.15, .05, 7.4); add(loft([[2.6, .1, .1, 0], [3.3, .24, .24, 0], [6, .24, .24, 0]]), dark, s * 8, -.05);
    }
    return { nozzles: [[-1.15, .05, 7.8, 1.1], [1.15, .05, 7.8, 1.1]], tip: [8, 5.7] };
  },
  // Koloss: fliegende Festung, breiter Nurflügel mit vier Düsen und acht Raketen
  koloss({ add, hull, dark, paint, glass }) {
    add(loft([[-8.8, .7, .5, -.1], [-7, 2, 1.3, -.05], [-3, 3.4, 2, .05], [3, 4.6, 2.1, .1], [6.8, 4, 1.4, .1]]), hull); add(loft([[-6.8, .25, .1, .6], [-5.4, 1.5, 1, .8], [-3.4, 1.6, 1.2, .98], [-1, .8, .5, .98]]), glass); add(loft([[-1.2, 1.1, .5, 1.05], [3.4, 1.4, .8, 1.12], [6.6, .7, .3, .85]]), paint);
    for (const s of [-1, 1]) {
      add(loft([[-4, 1.7, 1.6, -.2], [-2.8, 2, 1.9, -.15], [5, 2.1, 1.8, 0], [7.2, 1.8, 1.4, .05]]), hull, s * 2.6); add(loft([[-4.15, 1.4, 1.25, -.2], [-3.9, 1.4, 1.25, -.2]]), dark, s * 2.6);
      add(plate([[0, -3.4], [s * 7, 2], [s * 7, 4.6], [s * 4, 4.2], [0, 6.4]], .32), hull, s * 2.6, .05); add(plate([[s * 5.2, .6], [s * 7.05, 2], [s * 7.05, 4.65], [s * 5.2, 4.4]], .26), paint, s * 2.6, .05);
      for (const x of [4.2, 5.6, 7, 8.4]) add(loft([[-1, .08, .08, 0], [-.3, .38, .38, 0], [3.4, .38, .38, 0]]), dark, s * x, -.5);
      const fin = add(plate([[0, 3.4], [s * 3.2, 6], [s * 3.2, 7.9], [0, 7.4]], .18), hull, s * 3.4, .7); fin.rotation.z = s * 1.2; const top = add(plate([[s * 2.1, 5.1], [s * 3.25, 6], [s * 3.25, 7.95], [s * 2.1, 7.7]], .18), paint, s * 3.4, .7); top.rotation.z = s * 1.2;
      for (const x of [.95, 2.7]) add(new THREE.CylinderGeometry(.7, .55, 1.1, 8, 1, true).rotateX(Math.PI / 2), dark, s * x, .05, 7.3);
    }
    return { nozzles: [[-2.7, .05, 7.7, 1], [-.95, .05, 7.7, 1], [.95, .05, 7.7, 1], [2.7, .05, 7.7, 1]], tip: [9.6, 4.6] };
  },
  // Blitz: flacher Rautenflügel, lange Nase, viel Farbe
  blitz({ add, hull, dark, paint, glass }) {
    add(loft([[-12, .1, .08, -.08], [-9, .8, .5, -.03], [-5.4, 1.7, 1.1, .02], [-.5, 2.6, 1.35, .05], [4.4, 3, 1.2, .05], [7.4, 2, .9, .05]]), hull); add(loft([[-13, .03, .03, -.08], [-12, .11, .09, -.08]]), paint);
    add(loft([[-7.6, .1, .08, .36], [-6, .8, .72, .46], [-3.8, .9, .88, .58], [-.8, .4, .4, .6]]), glass); add(loft([[-1, .5, .4, .62], [3, .7, .5, .64], [7.2, .2, .2, .45]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -7.5], [s * 1.2, -4.4], [s * 6.2, 2.6], [s * 6.2, 3.4], [s * 2.6, 6.4], [0, 6.6]], .2), hull, s * .9, -.03); add(plate([[s * 3.6, -1.05], [s * 6.25, 2.6], [s * 6.25, 3.45], [s * 3.6, 5.6]], .18), paint, s * .9, -.03); add(plate([[0, -7.5], [s * 1.2, -4.4], [s * 1.2, -3.4], [0, -5.6]], .22), paint, s * .9, 0);
      add(loft([[-2.6, .9, .8, -.2], [-1.8, 1.1, .95, -.18], [4, 1.1, .95, -.05], [7, .8, .8, .02]]), hull, s * 1.45); add(loft([[-2.74, .7, .58, -.2], [-2.5, .7, .58, -.2]]), dark, s * 1.45);
      const fin = add(plate([[0, 3.2], [s * 3, 6.8], [s * 3, 7.6], [0, 7.4]], .1), paint, s * 1.9, .3); fin.rotation.z = s * .75;
      add(new THREE.CylinderGeometry(.66, .5, 1.2, 8, 1, true).rotateX(Math.PI / 2), dark, s * .95, .03, 7.6);
    }
    return { nozzles: [[-.95, .03, 8, 1.2], [.95, .03, 8, 1.2]], tip: [7.1, 3.4] };
  },
  // Schatten: dunkler Tarnkappen-Nurflügler mit gezackter Hinterkante, nur für den Admin
  schatten({ add, hull, dark, paint, glass }) {
    add(loft([[-7.2, .3, .15, -.02], [-5.4, 2.2, .9, .1], [-2.4, 3.6, 1.7, .22], [1.6, 3.4, 1.5, .2], [5.4, 1, .4, .05]]), dark);
    add(loft([[-5.2, .2, .1, .5], [-4.1, 1.5, .62, .72], [-2.8, 1.7, .7, .92], [-1.4, .9, .3, .98]]), glass); add(loft([[-1.2, .3, .16, 1.05], [1.6, .5, .2, .98], [4.8, .14, .1, .4]]), paint);
    for (const s of [-1, 1]) {
      add(plate([[0, -7.2], [s * 13.2, 4.6], [s * 12.2, 6.3], [s * 7.8, 3.5], [s * 4.3, 6.4], [s * 2.1, 4.7], [0, 6.6]], .5), dark);
      add(plate([[s * 9.2, 1.02], [s * 13.3, 4.65], [s * 12.25, 6.4], [s * 9.2, 4.45]], .3), hull); add(plate([[s * 11.6, 3.17], [s * 13.35, 4.7], [s * 12.3, 6.45], [s * 11.6, 6]], .3), paint);
      add(loft([[-2.6, .9, .3, .5], [-1.8, 1.5, .8, .55], [2.4, 1.5, .7, .5], [4.6, 1, .3, .3]]), dark, s * 2.7); add(loft([[-2.75, .7, .18, .55], [-2.5, .7, .22, .55]]), hull, s * 2.7);
      const fin = add(plate([[0, 3.6], [s * 1.3, 5], [s * 1.3, 5.7], [0, 5.5]], .08), paint, s * 6.2, .1); fin.rotation.z = s * .9;
    }
    return { nozzles: [[-2.7, .42, 5, .95], [2.7, .42, 5, .95]], tip: [13.2, 5.4] };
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
