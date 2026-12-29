// Flugmodell. Rechnet nur mit Daten (kein Rendering), damit Spieler, Bots und Online-Gegner dasselbe benutzen.
import * as THREE from './three.js';
import { ground, archDist, EDGE, CEIL } from './world.js';

export const JETS = { // drei Start-Jets, danach die verdienten
  pfeil:  { min: 92, cruise: 168, max: 235, burn: 368, pitch: 1.68, yaw: 1.26, burnTime: 4.8, refill: 7 },
  sturm:  { min: 85, cruise: 155, max: 215, burn: 340, pitch: 1.45, yaw: 1.08, burnTime: 4.5, refill: 8 },
  amboss: { min: 78, cruise: 142, max: 192, burn: 300, pitch: 1.22, yaw: .92, burnTime: 4.0, refill: 9 },
  wespe:  { min: 96, cruise: 176, max: 250, burn: 390, pitch: 1.76, yaw: 1.32, burnTime: 5.4, refill: 6.5 },
  taifun: { min: 88, cruise: 165, max: 230, burn: 362, pitch: 1.56, yaw: 1.16, burnTime: 5.2, refill: 7 },
  koloss: { min: 80, cruise: 150, max: 206, burn: 322, pitch: 1.32, yaw: 1, burnTime: 4.8, refill: 7.5 },
  blitz:  { min: 95, cruise: 178, max: 252, burn: 400, pitch: 1.72, yaw: 1.29, burnTime: 6, refill: 6 },
  euro:   { min: 92, cruise: 172, max: 244, burn: 384, pitch: 1.86, yaw: 1.4, burnTime: 5.2, refill: 6.8 },
  licht:  { min: 88, cruise: 170, max: 240, burn: 372, pitch: 1.62, yaw: 1.22, burnTime: 5.8, refill: 6 },
  frost:  { min: 94, cruise: 182, max: 260, burn: 408, pitch: 1.9, yaw: 1.42, burnTime: 6.2, refill: 5.8 },
  amsel:  { min: 120, cruise: 230, max: 340, burn: 540, pitch: 1.3, yaw: .98, burnTime: 10, refill: 6 }, // hängt Raketen ab, wendet aber schlecht
  nacht:  { min: 82, cruise: 168, max: 238, burn: 376, pitch: 1.98, yaw: 1.5, burnTime: 7, refill: 5 }, // ab hier nur mit Admin-Code
  spinne: { min: 96, cruise: 196, max: 290, burn: 460, pitch: 1.96, yaw: 1.48, burnTime: 9, refill: 4.5 },
  schatten: { min: 90, cruise: 186, max: 284, burn: 430, pitch: 1.8, yaw: 1.36, burnTime: 9, refill: 5 },
};
export const SPEC = JETS.sturm;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), a = new THREE.Vector3(), q = new THREE.Quaternion();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export function newJet(x, y, z, heading = 0) {
  const s = { pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), q: new THREE.Quaternion().setFromAxisAngle(Y, heading), speed: SPEC.cruise,
    energy: 1, empty: false, burning: false, sx: 0, sy: 0, bank: 0, tilt: 0, rollT: 0, rollDir: 1, rollCd: 0, warn: 0, edge: 0, spray: false, crashed: false, g: 0, braking: false };
  s.vel.set(0, 0, -s.speed).applyQuaternion(s.q);
  return s;
}
function steerTo(s, dir, max) { // Nase höchstens um «max» Radiant Richtung «dir» drehen
  f.set(0, 0, -1).applyQuaternion(s.q); a.crossVectors(f, dir); const l = a.length(); if (l < 1e-4) return;
  s.q.premultiply(q.setFromAxisAngle(a.divideScalar(l), Math.min(max, Math.atan2(l, f.dot(dir)))));
}
export const ROLL_TIME = 0.75;

/** inp: x,y Lenkung (-1..1, y+ = Nase hoch), roll, thr (-1..1), burn, barrel (-1/0/1) */
export function step(s, inp, dt, spec = SPEC) {
  // weiche Steuerung
  s.sx += (inp.x - s.sx) * ease(7.5, dt); s.sy += (inp.y - s.sy) * ease(7.5, dt); s.tilt += ((inp.roll || 0) - s.tilt) * ease(9, dt);
  f.set(0, 0, -1).applyQuaternion(s.q);

  // Nachbrenner: leer heisst kurz gesperrt, bis wieder 25 % da sind
  s.burning = !!inp.burn && !s.empty && s.energy > 0;
  s.energy = clamp(s.energy + (s.burning ? -dt / spec.burnTime : dt / spec.refill), 0, 1);
  if (s.energy === 0) s.empty = true; else if (s.energy > 0.25) s.empty = false;

  // Tempo; Sturzflug beschleunigt, Steigflug bremst
  const thr = inp.thr || 0; s.braking = thr < 0 && !s.burning;
  let goal = s.burning ? spec.burn : thr >= 0 ? spec.cruise + (spec.max - spec.cruise) * thr : spec.cruise + (spec.cruise - spec.min) * thr;
  goal -= f.y * 48;
  s.speed += (goal - s.speed) * ease(s.burning ? 1.7 : thr < 0 ? 1.5 : 0.85, dt);

  // Drehen: langsam = enger, schnell = weiter
  const agile = clamp(1.32 - (s.speed - spec.min) / (spec.burn - spec.min) * 0.72, 0.5, 1.35);
  s.q.multiply(q.setFromAxisAngle(X, s.sy * spec.pitch * agile * dt));
  s.q.multiply(q.setFromAxisAngle(Y, -s.sx * spec.yaw * agile * dt));
  s.q.multiply(q.setFromAxisAngle(Z, -s.tilt * 2.6 * dt));

  // Horizont sanft wieder gerade ziehen (nicht während Rolle oder Looping)
  r.set(1, 0, 0).applyQuaternion(s.q); u.set(0, 1, 0).applyQuaternion(s.q);
  const lean = Math.atan2(r.y, u.y), free = (1 - f.y * f.y) * (1 - Math.min(1, Math.abs(s.tilt) * 1.5)) * (1 - 0.85 * clamp((Math.abs(s.sy) - 0.45) / 0.4, 0, 1));
  s.q.multiply(q.setFromAxisAngle(Z, -clamp(lean * 2, -1.7, 1.7) * free * dt));
  s.bank += (-s.sx * 1.2 - s.tilt * 0.35 - s.bank) * ease(6, dt);

  // Fassrolle
  s.rollCd = Math.max(0, s.rollCd - dt);
  if (inp.barrel && !s.rollT && !s.rollCd) { s.rollT = 1e-3; s.rollDir = inp.barrel; }
  let slide = 0;
  if (s.rollT) { s.rollT += dt / ROLL_TIME; slide = Math.sin(Math.min(1, s.rollT) * Math.PI) * 125 * s.rollDir; if (s.rollT >= 1) { s.rollT = 0; s.rollCd = 0.9; } }

  // Kartenrand und Flughöhe: sanft zurücklenken
  const R = Math.hypot(s.pos.x, s.pos.z); s.edge = clamp((R - EDGE) / 700, 0, 1);
  if (s.edge > 0) { // waagrecht zur Kartenmitte drehen
    const off = Math.atan2(f.x * -s.pos.z - f.z * -s.pos.x, -(f.x * s.pos.x + f.z * s.pos.z));
    if (Math.abs(off) > 0.7) s.q.premultiply(q.setFromAxisAngle(Y, -Math.sign(off) * (0.25 + s.edge * 2.2) * dt));
  }
  if (!s.free && s.pos.y > CEIL && f.y > -0.1) { u.set(f.x, -0.25, f.z).normalize(); steerTo(s, u.clone(), clamp((s.pos.y - CEIL) / 250, 0, 1) * 2.4 * dt); }

  // Flugbahn folgt der Nase mit leichtem Nachrutschen
  f.set(0, 0, -1).applyQuaternion(s.q); r.set(1, 0, 0).applyQuaternion(s.q);
  a.copy(f).multiplyScalar(s.speed); s.g = a.distanceTo(s.vel) / 60;
  s.vel.lerp(a, ease(s.burning ? 3.2 : 4.6, dt));
  s.pos.addScaledVector(s.vel, dt).addScaledVector(r, slide * dt);

  // Boden, Wasser, Felsbögen
  s.spray = false;
  const nx = s.pos.x + f.x * 7, ny = s.pos.y + f.y * 7, nz = s.pos.z + f.z * 7;
  const h = Math.max(ground(s.pos.x, s.pos.z, s.pos.y), ground(nx, nz, ny));
  if (h > 0 && Math.min(s.pos.y, ny) < h + 1.5) s.crashed = true;
  else if (s.pos.y < 5) {
    if (s.vel.y < -58) s.crashed = true; // steil ins Wasser
    else { s.pos.y = 5; s.vel.y = Math.max(0, s.vel.y); u.set(f.x, 0.12, f.z).normalize(); steerTo(s, u.clone(), 3 * dt); s.spray = true; } // flach: gleiten
  } else if (s.pos.y < 12) s.spray = true;
  if (archDist(s.pos.x, s.pos.y, s.pos.z) < 3) s.crashed = true;

  // Vorausschau: Sekunden bis zum Aufprall (0 = frei)
  s.warn = 0;
  for (let t = 0.3; t < 2.5; t += 0.14) {
    const x = s.pos.x + s.vel.x * t, y = s.pos.y + s.vel.y * t, z = s.pos.z + s.vel.z * t, g = ground(x, z, y);
    if ((g > 0 && y < g + 5) || (y < 0 && s.vel.y < -50) || archDist(x, y, z) < 5) { s.warn = t; break; }
  }
}
/** Sichtbare Neigung des Modells: Kurvenlage plus Fassrolle */
export function visualRoll(s) { const t = s.rollT; return s.bank - (t ? (t * t * (3 - 2 * t)) * Math.PI * 2 * s.rollDir : 0); }
