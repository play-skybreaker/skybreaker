// Kampfanzeige auf einer 2D-Ebene: Zielrahmen, Vorhaltepunkt, Aufschaltung, Pfeile, Treffer
import { _t } from './lang.js';
import * as THREE from './three.js';
import { W, leadPoint } from './combat.js';
const v = new THREE.Vector3(), CREAM = '#ffe9cf', CORAL = '#ff5a3c', GOLD = '#ffc83d', BLUE = '#7fd6ff';

export class Overlay {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.hit = 0; this.kill = 0; this.hurt = []; this.resize(); }
  resize() { const r = this.r = Math.min(devicePixelRatio || 1, 1.5); this.c.width = innerWidth * r; this.c.height = innerHeight * r; }
  proj(p, cam) { v.copy(p).applyMatrix4(cam.matrixWorldInverse); const front = v.z < 0, sx = v.x, sy = v.y; v.applyMatrix4(cam.projectionMatrix); const x = (v.x * .5 + .5) * innerWidth, y = (.5 - v.y * .5) * innerHeight; return { x, y, on: front && x > 10 && y > 10 && x < innerWidth - 10 && y < innerHeight - 10, a: Math.atan2(-sy, sx) }; }
  arrow(a, col, size, rad) { const g = this.g, R = Math.min(innerWidth, innerHeight) * rad; g.save(); g.translate(innerWidth / 2 + Math.cos(a) * R, innerHeight / 2 + Math.sin(a) * R); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(size, 0); g.lineTo(-size * .6, size * .7); g.lineTo(-size * .25, 0); g.lineTo(-size * .6, -size * .7); g.fill(); g.restore(); }
  clear() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.c.width, this.c.height); }
  draw(game, cam, nose, time, dt) {
    const g = this.g, me = game.me; this.clear(); g.setTransform(this.r, 0, 0, this.r, 0, 0); g.lineJoin = 'round'; g.textAlign = 'center';
    this.hit = Math.max(0, this.hit - dt * 5); this.kill = Math.max(0, this.kill - dt * 1.6);
    let near = null, nd = 1e9;
    if (!me.dead) for (const o of game.fighters) {
      if (o === me || o.dead || !o.jet) continue; const ally = !game.foe(o, me), MARK = ally ? BLUE : CORAL, d = o.jet.pos.distanceTo(me.jet.pos); if (!ally && d < nd) { nd = d; near = o; }
      const p = this.proj(o.jet.pos, cam); if (!p.on) continue;
      const sel = o === me.lock, s = sel ? Math.max(15, Math.min(60, 9000 / d)) : 0;
      g.globalAlpha = sel ? 1 : d < 2500 ? .85 : .45; g.fillStyle = CREAM; g.font = '600 13px "Barlow Semi Condensed",sans-serif';
      const top = p.y - (sel ? s : Math.min(40, 5000 / d)) - 9;
      g.shadowColor = '#2a1238'; g.shadowBlur = 3; if (sel || d < 2500) g.fillText(`${o.name} ${o.stale ? '…' : (d / 1000).toFixed(1)}`, p.x, top - 6); g.shadowBlur = 0;
      if (o.hp < o.maxHp && (sel || d < 2500)) { g.fillStyle = '#2a1238aa'; g.fillRect(p.x - 17, top - 2, 34, 3); g.fillStyle = MARK; g.fillRect(p.x - 17, top - 2, 34 * o.hp / o.maxHp, 3); }
      if (!sel) { g.fillStyle = MARK; g.beginPath(); g.moveTo(p.x, top + 8); g.lineTo(p.x - 5, top + 2); g.lineTo(p.x + 5, top + 2); g.fill(); }
      if (sel) { // Zielrahmen, füllt sich beim Aufschalten
        const full = me.lockT >= W.lockTime; g.strokeStyle = full ? CORAL : CREAM; g.lineWidth = full ? 3 : 2;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(p.x + a * s, p.y + b * s * .55); g.lineTo(p.x + a * s, p.y + b * s); g.lineTo(p.x + a * s * .55, p.y + b * s); g.stroke(); }
        if (me.missiles) { g.strokeStyle = CORAL; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, s * 1.45, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * me.lockT / W.lockTime); g.stroke(); if (full) { g.fillStyle = CORAL; g.font = '700 15px "Barlow Semi Condensed",sans-serif'; g.fillText(_t('Rakete bereit'), p.x, p.y + s * 1.45 + 20); } }
      }
      if (d < 1000 && !ally) { const q = this.proj(leadPoint(me.jet, o.jet, new THREE.Vector3()), cam); if (q.on) { const good = Math.hypot(q.x - nose.x, q.y - nose.y) < 22; g.strokeStyle = GOLD; g.fillStyle = GOLD; g.lineWidth = good ? 3 : 2; g.globalAlpha = 1; g.beginPath(); g.arc(q.x, q.y, 9, 0, 7); g.stroke(); g.beginPath(); g.arc(q.x, q.y, 2, 0, 7); g.fill(); g.globalAlpha = .35; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); } }
      g.globalAlpha = 1;
    }
    if (near && !this.proj(near.jet.pos, cam).on) this.arrow(this.proj(near.jet.pos, cam).a, CORAL, 15, .40);
    if (!me.dead) for (const m of game.missiles) if (m.target === me) { const p = this.proj(m.pos, cam); if (p.on) { g.strokeStyle = GOLD; g.lineWidth = 3; g.strokeRect(p.x - 9, p.y - 9, 18, 18); } else if (Math.sin(time * 22) > -.3) this.arrow(p.a, GOLD, 22, .33); }
    // Trefferanzeige
    const h = Math.max(this.hit, this.kill);
    if (h > 0) { const k = this.kill > 0, a = k ? 12 : 8, b = k ? 26 : 17; g.strokeStyle = k ? CORAL : '#fff'; g.lineWidth = k ? 5 : 3; g.globalAlpha = Math.min(1, h * 1.5); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(nose.x + x * a, nose.y + y * a); g.lineTo(nose.x + x * b, nose.y + y * b); g.stroke(); } g.globalAlpha = 1; }
    // Richtung, aus der man getroffen wird
    this.hurt = this.hurt.filter(x => (x.t -= dt) > 0);
    for (const x of this.hurt) { const p = this.proj(x.from.jet.pos, cam), R = Math.min(innerWidth, innerHeight) * .27, a = p.on ? Math.atan2(p.y - innerHeight / 2, p.x - innerWidth / 2) : p.a; g.globalAlpha = Math.min(1, x.t * 2); g.strokeStyle = CORAL; g.lineWidth = 7; g.beginPath(); g.arc(innerWidth / 2, innerHeight / 2, R, a - .3, a + .3); g.stroke(); g.globalAlpha = 1; }
  }
}
