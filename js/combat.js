// Luftkampf: Kanone, Raketen, Täuschkörper, Schaden, Punkte. Reine Rechnung ohne Grafik; meldet Ereignisse über onEvent.
import { _t } from './lang.js';
import * as THREE from './three.js';
import { ground, archDist, startSpots } from './world.js';
import { newJet, step, JETS } from './flight.js';
import { Bot, DIFF } from './bots.js';

export const TYPES = { // Panzerung, Raketen
  pfeil: { name: 'F-16', hp: 72, missiles: 3 }, sturm: { name: 'F/A-18', hp: 100, missiles: 4 }, amboss: { name: 'A-10', hp: 150, missiles: 6 },
  wespe: { name: 'MiG-29', hp: 84, missiles: 4 }, taifun: { name: 'F-14', hp: 120, missiles: 5 }, euro: { name: 'Typhoon', hp: 110, missiles: 6 }, koloss: { name: 'F-15', hp: 185, missiles: 8 },
  licht: { name: 'F-35', hp: 165, missiles: 6 }, blitz: { name: 'F-22', hp: 130, missiles: 6 }, frost: { name: 'Su-57', hp: 150, missiles: 8 }, amsel: { name: 'SR-71', hp: 120, missiles: 4 },
  nacht: { name: 'F-117', hp: 210, missiles: 8 }, spinne: { name: 'YF-23', hp: 240, missiles: 10 }, schatten: { name: 'B-2', hp: 300, missiles: 10 },
};
export const W = {
  gunRate: 14, gunSpeed: 900, gunLife: 1.15, gunDmg: 6, gunRadius: 9, heatShot: .026, cool: .38,
  reload: 12, lockTime: 1.5, lockRange: 1600, lockCone: .21, mSpeed: 500, mTurn: 1.9, mLife: 7, mDmg: 58,
  flareCd: 8, respawn: 3, protect: 3, round: 300,
};
export const BOTS = [[_t('Falke'), 0x3fb7ff], ['Nova', 0xffc83d], [_t('Kobra'), 0x59d67a], [_t('Orkan'), 0xb77bff], [_t('Rabe'), 0x555c78], [_t('Komet'), 0xff7ac0], [_t('Fuchs'), 0xff9a3d]];
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), q = new THREE.Quaternion();
export const forward = (j, out) => out.set(0, 0, -1).applyQuaternion(j.q);

/** Vorhaltepunkt: wohin die Nase zeigen muss, damit die Kugeln treffen */
export function leadPoint(from, to, out) {
  let t = from.pos.distanceTo(to.pos) / W.gunSpeed;
  for (let i = 0; i < 3; i++) { out.copy(to.vel).sub(from.vel).multiplyScalar(t).add(to.pos); t = out.distanceTo(from.pos) / W.gunSpeed; }
  return out;
}
/** Sicht frei? (Berge dazwischen) */
export function clearView(p, r) { for (let t = .08; t < 1; t += .08) { const y = p.y + (r.y - p.y) * t; if (ground(p.x + (r.x - p.x) * t, p.z + (r.z - p.z) * t, y) > y) return false; } return true; }

export class Game {
  constructor({ id = 'ich', name, color, type = 'sturm', team = 0, teams = false, bots = 5, diff = 'mittel', combat = true, onEvent = () => {}, assist = .045 }) {
    this.teams = teams; this.net = null; this.clock = 0; this.gone = []; this.count = 0;
    this.onEvent = onEvent; this.combat = combat; this.time = W.round; this.over = false; this.bullets = []; this.missiles = []; this.flares = []; this.fighters = []; this.assist = assist;
    this.me = this.add({ id, name, color, type, team, local: true });
    if (combat) for (let i = 0; i < bots; i++) this.add({ id: 'b' + i, name: BOTS[i][0], color: BOTS[i][1], type: ['sturm', 'pfeil', 'amboss'][i % 3], local: true, isBot: true, diff });
    for (const f of this.fighters) this.spawn(f);
  }
  add({ id, name, color, type = 'sturm', team = 0, local = false, isBot = false, diff }) {
    const f = { id, ix: this.count++, name, color, type, team, local, isBot, spec: JETS[type], maxHp: TYPES[type].hp, maxMissiles: TYPES[type].missiles, bot: null, kills: 0, deaths: 0, kb: {}, shots: 0, hits: 0, jet: null, dead: false };
    if (diff) this.takeOver(f, diff);
    this.fighters.push(f); this.onEvent('add', { f }); return f;
  }
  takeOver(f, diff) { f.local = true; f.src = null; f.diff = DIFF[diff]; f.bot = new Bot(this, f); f.firing = false; if (f.dead) f.deadT = 1; }
  remove(f, forget) { if (!forget) this.gone.push({ id: f.isBot ? f.id + '#' + this.count++ : f.id, kb: { ...f.kb } }); this.fighters = this.fighters.filter(x => x !== f); f.dead = true; for (const o of this.fighters) if (o.lock === f) { o.lock = null; o.lockT = 0; } for (const m of this.missiles) if (m.target === f) m.target = null; this.onEvent('remove', { f }); }
  byId(id) { return this.fighters.find(f => f.id === id); }
  foe(x, y) { return x !== y && !(this.teams && x.team === y.team); }
  /** Abschüsse ergeben sich aus den Verlustlisten aller Piloten, auch der ausgestiegenen */
  recount() { const n = {}; const ids = new Set(this.fighters.map(f => f.id)); for (const f of [...this.fighters, ...this.gone.filter(x => !ids.has(x.id))]) for (const k in f.kb) n[k] = (n[k] || 0) + f.kb[k]; for (const f of this.fighters) f.kills = n[f.id] || 0; }
  teamKills(t) { return this.fighters.reduce((s, f) => s + (f.team === t ? f.kills : 0), 0); }
  spawn(f) { // möglichst weit weg von allen anderen
    let best, bd = -1;
    startSpots().forEach((s, i) => {
      const [x, z] = s; let d = 1e9; for (const o of this.fighters) if (this.foe(o, f) && o.jet && !o.dead) d = Math.min(d, Math.hypot(o.jet.pos.x - x, o.jet.pos.z - z));
      d = Math.min(d, 3000) + Math.random() * 500; if (f === this.me && !f.jet && i === 3) d += 1e5; if (d > bd) { bd = d; best = s; }
    });
    let [x, z, way, y] = best; const l = Math.hypot(x, z); if (y === null) { y = 200; for (let t = 0; t < 900; t += 25) y = Math.max(y, 200 + ground(x - x / l * t, z - z / l * t)); }
    f.jet = newJet(x, y, z, way);
    this.reset(f); this.onEvent('spawn', { f });
  }
  reset(f) {
    Object.assign(f, { hp: f.maxHp, heat: 0, hot: false, gunT: 0, side: 1, missiles: f.maxMissiles, reloadT: W.reload, flareT: 0, burst: 0, burstT: 0, lock: null, lockT: 0, losT: 0, los: true, dead: false, deadT: 0, protect: W.protect, hitT: 9, lastBy: null, lastByT: 99, smokeT: 0, bumpT: 0, incoming: null, firing: false });
  }
  rank() { return [...this.fighters].sort((x, y) => y.kills - x.kills || x.deaths - y.deaths || x.ix - y.ix); }

  step(dt, input) {
    this.clock += dt; if (this.over) return;
    if (this.combat) this.time = Math.max(0, this.time - dt);
    if (this.combat && this.time <= 0 && (!this.net || this.net.isHost)) { this.time = 0; this.over = true; this.onEvent('end', {}); return; }
    for (const f of this.fighters) f.incoming = null;
    for (const m of this.missiles) if (m.target?.jet) { const d = m.pos.distanceTo(m.target.jet.pos), f = m.target; if (!f.incoming || d < f.incoming.d) f.incoming = { m, d }; }
    for (const f of this.fighters) {
      if (!f.jet) continue;
      if (!f.local) { this.ghost(f, dt); continue; }
      if (f.dead) { if ((f.deadT -= dt) <= 0) this.spawn(f); continue; }
      const inp = f.bot ? f.bot.think(dt) : input, n = Math.max(1, Math.ceil(dt * 90));
      for (let i = 0; i < n && !f.jet.crashed; i++) { step(f.jet, inp, dt / n, f.spec); inp.barrel = 0; }
      f.protect = Math.max(0, f.protect - dt); f.hitT += dt; f.lastByT += dt; f.bumpT -= dt;
      if (f.jet.crashed) { this.destroy(f, f.lastByT < 7 ? f.lastBy : null, 'boden'); continue; }
      if (this.combat) this.weapons(f, inp, dt);
    }
    if (!this.combat) return;
    this.moveFlares(dt); this.moveMissiles(dt); this.moveBullets(dt); this.bump();
  }

  /** Mitspieler: Bewegung kommt aus dem Netz, hier nur sichtbare Schüsse und Täuschkörper */
  ghost(f, dt) {
    f.gunT = Math.max(-.1, f.gunT - dt);
    if (f.firing && !f.dead && f.gunT <= 0) {
      f.gunT += 1 / W.gunRate; f.side *= -1; forward(f.jet, a); a.x += (Math.random() - .5) * .006; a.y += (Math.random() - .5) * .006; a.normalize();
      const pos = V().set(f.side * 1.3, -.2, -7).applyQuaternion(f.jet.q).add(f.jet.pos); this.bullets.push({ by: f, pos, vel: a.clone().multiplyScalar(W.gunSpeed).add(f.jet.vel), life: W.gunLife, ghost: true }); this.onEvent('shot', { f, pos });
    }
    this.dropFlares(f, dt);
  }
  launch(f, target, mid) {
    forward(f.jet, a); const m = { mid, by: f, target, pos: V().set(0, -1.6, -3).applyQuaternion(f.jet.q).add(f.jet.pos), dir: a.clone(), vel: V(), speed: f.jet.speed + 60, life: W.mLife };
    this.missiles.push(m); this.onEvent('missile', { f, m });
  }
  fool(m) { const t = m.target; if (t === this.me) this.onEvent('fooled', {}); this.net?.push('x', m.mid); }

  weapons(f, inp, dt) {
    f.firing = !!inp.fire && !f.hot;
    // Kanone mit Überhitzung
    f.gunT -= dt; f.heat = Math.max(0, f.heat - W.cool * dt * (inp.fire && !f.hot ? .25 : 1)); if (f.hot && f.heat < .3) f.hot = false;
    if (inp.fire && !f.hot && f.gunT <= 0) {
      f.gunT = Math.max(f.gunT + 1 / W.gunRate, 0); f.heat += W.heatShot; if (f.heat >= 1) { f.heat = 1; f.hot = true; }
      forward(f.jet, a);
      if (!f.bot) { // Zielhilfe: knapp daneben wird zum Vorhaltepunkt gezogen
        let bestA = this.assist, hit = null;
        for (const o of this.fighters) if (this.foe(o, f) && !o.dead && o.jet && o.jet.pos.distanceTo(f.jet.pos) < 1000) { leadPoint(f.jet, o.jet, b).sub(f.jet.pos).normalize(); const w = a.angleTo(b); if (w < bestA) { bestA = w; hit = c.copy(b); } }
        if (hit) a.copy(hit);
      }
      const spread = f.bot ? .006 : .0025; a.x += (Math.random() - .5) * spread; a.y += (Math.random() - .5) * spread; a.z += (Math.random() - .5) * spread; a.normalize();
      f.side *= -1; const pos = V().set(f.side * 1.3, -.2, -7).applyQuaternion(f.jet.q).add(f.jet.pos);
      this.bullets.push({ by: f, pos, vel: a.clone().multiplyScalar(W.gunSpeed).add(f.jet.vel), life: W.gunLife }); f.shots++;
      this.onEvent('shot', { f, pos });
    }
    // Raketen laden langsam nach
    if (f.missiles < f.maxMissiles && (f.reloadT -= dt) <= 0) { f.missiles++; f.reloadT = W.reload; }
    this.updateLock(f, dt);
    if (inp.missile && f.missiles > 0 && f.lock && f.lockT >= W.lockTime) {
      f.missiles--; f.lockT = 0; if (f.missiles === f.maxMissiles - 1) f.reloadT = W.reload;
      const mid = (this.net?.uid || 'x') + (this.shotNo = (this.shotNo || 0) + 1); this.launch(f, f.lock, mid); this.net?.push('m', mid, f.id, f.lock.id);
    }
    // Täuschkörper
    f.flareT = Math.max(0, f.flareT - dt);
    if (inp.flare && !f.flareT) { f.flareT = W.flareCd; f.burst = 6; f.burstT = 0; this.net?.push('l', f.id); }
    this.dropFlares(f, dt);
  }
  dropFlares(f, dt) {
    if (f.burst && (f.burstT -= dt) <= 0) {
      f.burst--; f.burstT = .09; const s = f.burst % 2 ? 1 : -1;
      const fl = { pos: f.jet.pos.clone(), vel: V().set(s * (22 + Math.random() * 20), -14, 40).applyQuaternion(f.jet.q).addScaledVector(f.jet.vel, .45), life: 2.6 };
      this.flares.push(fl); this.onEvent('flare', { f, fl });
      if (f.local) for (const m of this.missiles) if (m.target === f && m.pos.distanceTo(f.jet.pos) < 1100 && Math.random() < .55) { this.fool(m); m.target = fl; }
    }
  }
  updateLock(f, dt) {
    forward(f.jet, a); let best = null, bw = 1e9;
    for (const o of this.fighters) {
      if (!this.foe(o, f) || o.dead || !o.jet || o.protect > 0) continue;
      b.copy(o.jet.pos).sub(f.jet.pos); const d = b.length(); if (d > W.lockRange) continue;
      const w = a.angleTo(b); if (w > (o === f.lock ? W.lockCone * 1.35 : W.lockCone)) continue;
      const s = w + d / 9000 - (o === f.lock ? .12 : 0); if (s < bw) { bw = s; best = o; }
    }
    if (best !== f.lock) { f.lock = best; f.lockT = 0; f.losT = 0; }
    if (!best) return;
    if ((f.losT -= dt) <= 0) { f.losT = .2; f.los = clearView(f.jet.pos, best.jet.pos); }
    f.lockT = f.los ? Math.min(W.lockTime, f.lockT + dt) : Math.max(0, f.lockT - dt * 2);
  }
  moveFlares(dt) { this.flares = this.flares.filter(x => { x.life -= dt; x.vel.multiplyScalar(Math.exp(-1.1 * dt)); x.vel.y -= 12 * dt; x.pos.addScaledVector(x.vel, dt); return x.life > 0; }); }
  moveMissiles(dt) {
    this.missiles = this.missiles.filter(m => {
      m.life -= dt; m.speed += (W.mSpeed - m.speed) * (1 - Math.exp(-2.2 * dt));
      const t = m.target, isJet = !!t?.jet, T = isJet ? t.jet : t;
      if (isJet && t.dead || t && !isJet && t.life <= 0) m.target = null;
      if (m.target) {
        const d = m.pos.distanceTo(T.pos);
        if (isJet && t.local && T.rollT && d < 200 && d > 20) { this.fool(m); m.target = null; }
        else if (isJet && !t.local && d < 14) m.life = Math.min(m.life, .4); // Einschlag meldet der Getroffene
        else {
          a.copy(T.vel).multiplyScalar(Math.min(1.2, d / m.speed)).add(T.pos).sub(m.pos).normalize(); b.crossVectors(m.dir, a); const l = b.length();
          if (l > 1e-5) m.dir.applyQuaternion(q.setFromAxisAngle(b.divideScalar(l), Math.min(W.mTurn * dt, Math.atan2(l, m.dir.dot(a))))).normalize();
        }
      }
      m.vel.copy(m.dir).multiplyScalar(m.speed);
      for (const f of this.fighters) if (this.foe(f, m.by) && !f.dead && f.local) { // Annäherungszünder
        const n = this.near(m.pos, m.vel, f.jet, dt); if (n < 12) { this.net?.push('h', m.mid); this.onEvent('boom', { pos: m.pos.clone(), vel: f.jet.vel }); this.damage(f, W.mDmg, m.by, 'rakete'); return false; }
      }
      m.pos.addScaledVector(m.vel, dt);
      if (m.life <= 0 || m.pos.y < Math.max(0, ground(m.pos.x, m.pos.z, m.pos.y)) || archDist(m.pos.x, m.pos.y, m.pos.z) < 0) { this.onEvent('boom', { pos: m.pos.clone(), vel: V() }); return false; }
      return true;
    });
  }
  /** kleinster Abstand während dt, beide bewegt */
  near(p, v, j, dt) { b.copy(p).sub(j.pos).addScaledVector(j.vel, dt); c.copy(v).sub(j.vel); const vv = c.lengthSq() || 1, t = Math.min(dt, Math.max(0, -b.dot(c) / vv)); return b.addScaledVector(c, t).length(); }
  moveBullets(dt) {
    this.bullets = this.bullets.filter(k => {
      k.life -= dt;
      for (const f of this.fighters) if (this.foe(f, k.by) && !f.dead && f.jet && this.near(k.pos, k.vel, f.jet, dt) < W.gunRadius) {
        this.onEvent('spark', { pos: f.jet.pos, vel: f.jet.vel }); if (k.ghost) return false; // Schaden meldet der Schütze
        k.by.hits++; const n = W.gunDmg * (k.by.isBot && k.by.diff && !f.isBot ? k.by.diff.dmg : 1);
        if (f.local) this.damage(f, n, k.by, 'kanone'); else if (!f.protect) { this.net?.push('d', f.id, n, 'kanone', k.by.id); this.onEvent('hit', { by: k.by, to: f, how: 'kanone', n }); }
        return false;
      }
      k.pos.addScaledVector(k.vel, dt);
      if (k.pos.y < Math.max(0, ground(k.pos.x, k.pos.z, k.pos.y))) { this.onEvent('puff', { pos: k.pos }); return false; }
      return k.life > 0;
    });
  }
  bump() {
    const F = this.fighters;
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
      const x = F[i], y = F[j]; if (x.dead || y.dead || !x.jet || !y.jet || !(x.local || y.local) || x.bumpT > 0 || y.bumpT > 0 || x.jet.pos.distanceTo(y.jet.pos) > 10) continue;
      x.bumpT = y.bumpT = 1; this.onEvent('spark', { pos: x.jet.pos, vel: x.jet.vel }); if (x.local) this.damage(x, 40, y, 'ramme'); if (y.local) this.damage(y, 40, x, 'ramme');
    }
  }
  damage(f, n, by, how) {
    if (f.dead || f.protect > 0 || this.over) return;
    f.hp -= n; f.hitT = 0; f.lastBy = by; f.lastByT = 0; this.onEvent('hit', { by, to: f, how, n });
    if (f.hp <= 0) this.destroy(f, by, how);
  }
  destroy(f, by, how) {
    if (f.dead) return; f.dead = true; f.hp = 0; f.deadT = W.respawn; f.deaths++; f.lock = null; f.firing = false; f.killer = by; if (by && this.foe(by, f)) { f.kb[by.id] = (f.kb[by.id] || 0) + 1; } this.recount(); this.net?.push('k', f.id, by?.id || 0, how);
    this.onEvent('kill', { by, to: f, how });
  }
}
