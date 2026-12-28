// Bots: fliegen mit denselben Steuersignalen wie ein Mensch, also ohne Sonderkräfte.
import * as THREE from './three.js';
import { ground, archDist, EDGE, CEIL } from './world.js';
import { leadPoint, forward, clearView, W } from './combat.js';

export const DIFF = { // turn: Lenkeinschlag, err: Zielfehler, react: Reaktionszeit, flare: Chance auf Täuschkörper, rocket: Raketen pro Sekunde bei Aufschaltung, dmg: Schaden gegen Spieler
  leicht: { turn: .55, err: .060, react: 1.6, flare: .30, rocket: .10, burst: .55, range: 520, dmg: .5, crowd: 2600 },
  mittel: { turn: .78, err: .028, react: .9, flare: .65, rocket: .30, burst: 1.0, range: 680, dmg: .75, crowd: 1500 },
  schwer: { turn: 1, err: .010, react: .45, flare: .92, rocket: .75, burst: 1.7, range: 850, dmg: 1, crowd: 800 },
};
const V = () => new THREE.Vector3(), f = V(), d = V(), l = V(), t1 = V(), Y = new THREE.Vector3(0, 1, 0), iq = new THREE.Quaternion();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), rnd = (x, y) => x + Math.random() * (y - x);

export class Bot {
  constructor(game, me) { this.g = game; this.me = me; this.target = null; this.pickT = 0; this.breakT = 0; this.breakDir = V(); this.jinkT = 0; this.fireT = 0; this.restT = 0; this.seen = null; this.seenT = 0; this.wob = rnd(0, 99); this.t = 0; this.way = V(); }

  pick() {
    const { g, me } = this; forward(me.jet, f); let best = null, bs = 1e9;
    for (const o of g.fighters) {
      if (!g.foe(o, me) || o.dead || !o.jet) continue;
      let s = o.jet.pos.distanceTo(me.jet.pos); d.copy(o.jet.pos).sub(me.jet.pos); s += f.angleTo(d) * 450 + rnd(0, 700);
      for (const x of g.fighters) if (x !== me && x.bot && !x.dead && x.bot.target === o) s += me.diff.crowd; // nicht alle auf einen
      if (o === me.lastBy && me.lastByT < 6) s -= 900; if (o.protect > 0) s += 1500;
      if (s < bs) { bs = s; best = o; }
    }
    this.target = best; this.pickT = rnd(4, 8);
  }
  think(dt) {
    const { g, me } = this, j = me.jet, D = me.diff, inp = { x: 0, y: 0, roll: 0, thr: 0, burn: false, barrel: 0, fire: false, missile: false, flare: false };
    this.t += dt; this.pickT -= dt; this.breakT -= dt; this.jinkT -= dt; this.fireT -= dt; this.restT -= dt;
    if (this.pickT <= 0 || !this.target || this.target.dead || !g.fighters.includes(this.target)) this.pick();
    forward(j, f); let turn = D.turn, urgent = false;

    const T = this.target, dist = T ? T.jet.pos.distanceTo(j.pos) : 1e9;
    if (T) {
      leadPoint(j, T.jet, d); const w = this.t * 1.3 + this.wob, e = D.err * dist; // Zielfehler wandert langsam
      d.x += Math.sin(w) * e; d.y += Math.sin(w * 1.37 + 2) * e; d.z += Math.cos(w * .83) * e; d.y = Math.max(d.y, 40); d.sub(j.pos).normalize();
      const off = f.angleTo(d); t1.copy(j.vel).sub(T.jet.vel);
      const closing = t1.dot(l.copy(T.jet.pos).sub(j.pos)) / Math.max(1, dist);
      if (this.breakT <= 0 && dist < Math.max(130, closing * .75)) { // nicht rammen: seitlich wegziehen
        this.breakT = rnd(.8, 1.5); this.breakDir.crossVectors(f, Y).multiplyScalar(Math.random() < .5 ? -1 : 1).addScaledVector(Y, rnd(.1, .7)).add(f).normalize();
      }
      if (dist > 800 && off < .7 && j.energy > .35 || this.burning && j.energy > .05 && dist > 500) inp.burn = this.burning = true; else this.burning = false;
      inp.thr = dist < 260 && closing > 0 ? -1 : off > 1.1 ? -.7 : dist > 450 ? 1 : .2;
      if (off < .035 + 9 / dist + D.err && dist < D.range && this.restT <= 0 && T.protect <= 0 && !me.hot) { if (this.fireT <= 0) this.fireT = D.burst * rnd(.6, 1.3); inp.fire = true; }
      if (inp.fire && this.fireT < dt * 1.5) { this.restT = rnd(.4, 1.1) / D.burst; this.fireT = 0; }
      if (me.lock && me.lockT >= W.lockTime && dist > 220 && Math.random() < D.rocket * dt && !g.missiles.some(m => m.by === me)) inp.missile = true;
    }
    if (this.breakT > 0) { d.copy(this.breakDir); turn = Math.max(turn, .75); inp.thr = 1; }

    // Unter Beschuss: Haken schlagen
    if (me.hitT < .1 && this.jinkT <= 0 && Math.random() < .5) { this.jinkT = rnd(.9, 1.9); this.breakDir.crossVectors(f, Y).multiplyScalar(Math.random() < .5 ? -1 : 1).addScaledVector(Y, rnd(-.3, .7)).addScaledVector(f, .4).normalize(); if (Math.random() < D.flare * .6) inp.barrel = Math.random() < .5 ? -1 : 1; }
    if (this.jinkT > 0) d.copy(this.breakDir);

    // Rakete im Anflug: nach Reaktionszeit einmal entscheiden
    if (me.incoming) {
      if (this.seen !== me.incoming.m) { this.seen = me.incoming.m; this.seenT = D.react * rnd(.7, 1.4); this.will = Math.random() < D.flare; }
      this.seenT -= dt;
      if (this.seenT <= 0) {
        if (this.will && me.incoming.d < 700) { inp.flare = true; if (me.incoming.d < 230 && me.flareT < W.flareCd - 1) inp.barrel = 1; }
        l.copy(me.incoming.m.dir).cross(Y).normalize(); if (l.dot(f) < 0) l.negate(); d.lerp(l, .75).normalize(); turn = Math.max(turn, .8);
      }
    } else this.seen = null;

    // Am Kartenrand rechtzeitig umkehren
    const R = Math.hypot(j.pos.x, j.pos.z); if (R > EDGE - 250) d.lerp(l.set(-j.pos.x / R, 0, -j.pos.z / R), .8).normalize();
    if (j.pos.y > (CEIL < 1000 ? 320 : 1350)) d.y = Math.min(d.y, -.15);

    // Gelände: droht ein Aufprall, den günstigsten freien Kurs suchen
    this.escT = Math.max(0, (this.escT || 0) - dt); const tight = CEIL < 1000; if (!tight || (this.lookT = (this.lookT || 0) - dt) <= 0) { this.lookT = .06 + Math.random() * .02; this.wall = this.blocked(j.vel, tight ? 2.6 : 3.4, 30); this.bend = tight && !this.wall && this.blocked(t1.copy(d).multiplyScalar(Math.max(j.speed, 120)), 1.6, 30); this.fresh = true; } const wall = this.wall, first = this.fresh; this.fresh = false;
    if (wall || tight && this.escT > 0) { if (tight) { if (wall && first && this.escT < .36) this.weave(d); else if (this.escT > 0) d.copy(this.esc); } else this.escape(d); turn = 1; urgent = true; inp.burn = false; inp.thr = tight ? wall && wall < 1.6 ? -1 : -.4 : Math.min(inp.thr, 0); }
    else if (this.bend && first) { this.weave(d); turn = 1; } // nicht um die Ecke in ein Haus lenken
    l.copy(d).applyQuaternion(iq.copy(j.q).invert());
    if (l.z > 0) { const n = Math.hypot(l.x, l.y) || 1; l.x /= n; l.y /= n; if (!urgent && l.y < -.3) l.y = -.3; }
    const k = urgent ? 5 : 3.4; inp.x = clamp(l.x * k, -1, 1) * turn; inp.y = clamp(l.y * k, -1, 1) * turn;
    return inp;
  }
  /** Zeit bis zum Hindernis auf geradem Kurs, 0 = frei */
  blocked(v, sec, margin) {
    const p = this.me.jet.pos, tight = CEIL < 1000, h = Math.hypot(v.x, v.z) || 1, sx = -v.z / h * 12, sz = v.x / h * 12; // zwischen Häusern: feiner und auch links und rechts prüfen
    for (let t = tight ? .1 : .25; t < sec; t += tight ? .11 : .22) { const x = p.x + v.x * t, y = p.y + v.y * t, z = p.z + v.z * t; if (tight ? this.solid(x, y, z, sx, sz, 9) : y < Math.max(0, ground(x, z, y)) + margin * Math.min(1, .35 + t * .5) || archDist(x, y, z) < 14) return t; }
    return 0;
  }
  solid(x, y, z, sx, sz, gap) { return y < Math.max(3, ground(x, z, y + gap), ground(x + sx, z + sz, y + gap), ground(x - sx, z - sz, y + gap)) + gap; }
  /** Ausweichen in der Stadt: viele Kurse durchrechnen, den mit der längsten freien Bahn nehmen und kurz dabei bleiben */
  weave(want) {
    const j = this.me.jet, sp = Math.max(j.speed, 110), yaw0 = Math.atan2(f.x, -f.z), pit0 = Math.asin(clamp(f.y, -1, 1)), rate = 1.15; let best = -1e9; const out = t1.copy(f);
    for (const y of [0, -.22, .22, -.5, .5, -.9, .9, -1.4, 1.4, -2, 2]) for (const p of [-.25, -.05, .15, .45, .85]) {
      const yw = yaw0 + y, ang = Math.hypot(y * Math.cos(p), p - pit0), lag = ang / rate; let x = j.pos.x, yy = j.pos.y, z = j.pos.z, free = 3.4;
      for (let t = .1; t < 3.4; t += .13) { const m = Math.min(1, t / (lag + .01)), a = yaw0 + y * m, b = pit0 + (p - pit0) * m, c = Math.cos(b), X = Math.sin(a), Z = -Math.cos(a); x += X * c * sp * .13; yy += Math.sin(b) * sp * .13; z += Z * c * sp * .13; if (yy > CEIL + 30) yy = CEIL + 30; if (this.solid(x, yy, z, -Z * 11, X * 11, 7)) { free = t; break; } }
      l.set(Math.sin(yw) * Math.cos(p), Math.sin(p), -Math.cos(yw) * Math.cos(p)); const s = Math.min(free, 3) * 3 - ang * .35 + l.dot(want) * .7 + (this.escT > 0 ? l.dot(this.esc) * 1.1 : 0); if (s > best) { best = s; out.copy(l); }
    }
    this.escT = .5; (this.esc ||= new THREE.Vector3()).copy(out); want.copy(out);
  }
  escape(want) {
    const j = this.me.jet, sp = Math.max(j.speed, 120), yaw0 = Math.atan2(f.x, -f.z), pit0 = Math.asin(clamp(f.y, -1, 1)); let best = -1e9; const out = t1.set(0, 1, 0);
    for (const y of [0, -.4, .4, -.85, .85, -1.4, 1.4]) for (const p of [.05, .4, .8, 1.2]) {
      const pit = clamp(Math.max(pit0, -.1) + p, -.2, 1.35), yw = yaw0 + y; l.set(Math.sin(yw) * Math.cos(pit), Math.sin(pit), -Math.cos(yw) * Math.cos(pit));
      // Kurve braucht Zeit: erst alter, dann neuer Kurs
      const ang = Math.hypot(y * Math.cos(pit), pit - pit0), lag = ang / 1.5; let free = 3.6;
      for (let t = .2; t < 3.6; t += .24) { const m = Math.min(1, t / (lag + .01)), A = t * (1 - m * .5), B = t * m * .5 + Math.max(0, t - lag) * .5; const x = j.pos.x + (f.x * A + l.x * B) * sp, yy = j.pos.y + (f.y * A + l.y * B) * sp, z = j.pos.z + (f.z * A + l.z * B) * sp; if (yy < Math.max(0, ground(x, z, yy)) + 14 || archDist(x, yy, z) < 10) { free = t; break; } }
      const s = free * 3 - ang * .5 + l.dot(want) * .8; if (s > best) { best = s; out.copy(l); }
    }
    want.copy(out);
  }
}
