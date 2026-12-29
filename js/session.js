// Online-Raum: Lobby, Runden, Mitspieler glätten, Host-Wechsel, Bots auffüllen.
// Jeder rechnet seinen eigenen Jet; der Host zusätzlich die Bots und die Uhr. Punkte zählt, wer abgeschossen wurde.
import { _t } from './lang.js';
import * as THREE from './three.js';
import { newLink, makeCode, openCode } from './net.js';
import { newJet } from './flight.js';
import { BOTS, TYPES, W } from './combat.js';
import { MAPS } from './maps.js';
const VER = 6, HUMANS = 8, PAUSE = 12; // Fassung, Plätze im offenen Kampf, Sekunden zwischen seinen Runden
const uidOf = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');
const num = (v, lo, hi, d = 0) => typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const r1 = v => Math.round(v * 10) / 10, clean = s => String(s ?? '').replace(/[^\p{L}\p{N} _.\-!]/gu, '').trim().slice(0, 12) || 'Pilot';
const A = new THREE.Vector3(), B = new THREE.Vector3(), HOWS = ['kanone', 'rakete', 'ramme', 'boden'];
const DEAD = 1, BURN = 2, SAFE = 4, FIRE = 8, BRAKE = 16;

export class Session {
  constructor(profile, hooks) { this.uid = uidOf(); this.p = profile; this.h = hooks; this.peers = new Map(); this.byLink = new Map(); this.team = 0; this.he = 0; this.maxHe = 0; this.away = false; this.seq = 0; this.ev = []; this.eid = 0; this.hits = new Map(); this.game = null; this.rid = 0; this.cfg = { ph: 'lobby', rid: 0, left: 0, mode: 'ffa', fill: 6, diff: 'mittel', map: 'inseln' }; this.lostT = 0; this.mids = 0; }
  get isHost() { return this.hosting; }

  /** Nach dem Neuladen (Handys werfen Seiten im Hintergrund weg) in den eigenen Raum zurück: ist er leer, wieder als Host */
  async restore(code) {
    this.code = code; for (let i = 0; ; i++) try { await this.dial('back'); break; } catch (e) { if (!e.taken || i > 3) throw e; await new Promise(r => setTimeout(r, 1500)); }
    this.begin(); for (let i = 0; i < 35 && !this.synced && !this.closed; i++) await new Promise(r => setTimeout(r, 100));
    if (!this.synced) { this.he = this.maxHe = this.maxHe + 1; this.hosting = this.synced = true; }
  }
  async create() {
    for (let i = 0; i < 5; i++) { this.code = makeCode(); try { await this.dial(true); break; } catch (e) { if (!e.taken || i === 4) throw e; } }
    this.he = this.maxHe = 1; this.hosting = true; this.synced = true; this.begin();
  }
  async join(code) {
    this.code = code; await this.dial(false); this.begin();
    const t0 = performance.now(), max = 180000; // lange warten: Der Host ist oft kurz in WhatsApp, um den Code zu schicken, und sein Handy hält das Spiel dann an
    let mixed = 0; let next = t0 + 3000, now;
    while ((now = performance.now()) - t0 < max && !this.synced && !this.closed) { await new Promise(r => setTimeout(r, 100)); if (now > next && this.link.search) { next = now + 2000; this.link.search(); }
      if (now - t0 > 5000 && !(this.said > now - 1000)) { this.said = now; this.h.wait?.(!!this.link.conns?.size || !!this.link.relay?.members.size); }
      if (this.odd && (mixed ||= now) && now - mixed > 1500) break; }
    if (this.closed) throw new Error(_t('Abgebrochen.'));
    if (!this.synced) { const l = this.link; this.leave(); throw new Error(this.odd ? _t('Ihr habt verschiedene Fassungen. Ladet beide die Seite neu und erstellt einen neuen Raum.')
      : l.answered ? _t('Raum gefunden, aber eure Netze lassen keine direkte Verbindung zu. Geht beide ins gleiche WLAN oder probiert ein anderes Netz, zum Beispiel einen Hotspot.')
      : _t('Kein offener Raum mit dem Code {0} gefunden. Der Host muss Skybreaker offen auf dem Bildschirm haben. Sonst soll er einen neuen Raum erstellen.', code)); }
    if (this.peers.size >= 8) { this.leave(); throw new Error(_t('Der Raum ist voll.')); }
    const n = [0, 0]; for (const q of this.peers.values()) n[q.team]++; this.team = n[1] < n[0] ? 1 : 0; this.flush();
  }
  /** Offener Kampf ohne Code: in den ersten Raum mit freiem Platz. Ist dort niemand, selbst anfangen */
  async quick() {
    this.open = this.probing = true; // erst mitspielen, wenn klar ist, dass hier Platz ist
    for (this.room = 1; this.room < 10; this.room++) {
      this.code = openCode(VER, this.room); await this.dial(false); this.begin(); const t0 = performance.now(); while (performance.now() - t0 < 4500 && !this.synced && !this.closed) await new Promise(r => setTimeout(r, 80));
      if (this.synced) await new Promise(r => setTimeout(r, 700)); // bis sich alle gemeldet haben
      if (this.closed) throw new Error(_t('Abgebrochen.'));
      if (!this.synced) { this.cfg = { ...this.cfg, rid: 1 + Math.floor(Math.random() * 9e5) }; this.he = this.maxHe = Math.max(1, this.maxHe); this.hosting = this.synced = true; this.probing = false; return; } // zufällige Rundennummer: treffen sich zwei Anfänger, wechselt einer sicher in die Runde des anderen
      if (this.humans <= HUMANS) { this.probing = false; return; }
      clearInterval(this.timer); this.link.onData = this.link.onGone = () => {}; this.link.close(); this.peers.clear(); this.byLink.clear(); this.synced = this.hosting = false; this.hostRef = null; this.game = null; this.rid = this.he = this.maxHe = 0; // voll: nächster Raum
    }
    throw new Error(_t('Gerade sind alle Plätze besetzt. Versuch es gleich nochmal.'));
  }
  get humans() { return [...this.peers.values()].filter(q => !q.away).length + (this.away ? 0 : 1); }
  /** Sekunden bis zur nächsten Runde im offenen Kampf */
  get pause() { return this.endAt ? Math.max(0, Math.ceil(PAUSE - (performance.now() - this.endAt) / 1000)) : PAUSE; }
  /** Offener Kampf: Runden laufen von selbst weiter, jedes Mal auf der nächsten Karte */
  autoplay() {
    if (this.game && this.cfg.ph !== 'end') return; if (!this.game) { if (!this.h.map || this.h.map(this.cfg.map)) this.startRound(); return; }
    if (this.pause < PAUSE - 3 && this.mapFor !== this.cfg.rid) { this.mapFor = this.cfg.rid; const m = Object.keys(MAPS); this.cfg = { ...this.cfg, map: m[(m.indexOf(this.cfg.map) + 1) % m.length] }; }
    if (this.mapFor === this.cfg.rid && (!this.h.map || this.h.map(this.cfg.map)) && this.pause <= 0) this.startRound();
  }
  async dial(create) { this.link = newLink(); this.link.onData = (k, d) => { try { this.receive(k, d); } catch { /* fehlerhafte Nachricht verwerfen */ } }; this.link.onGone = k => { const q = this.byLink.get(k); this.byLink.delete(k); if (q) q.gone = performance.now(); }; await this.link.open(this.code, create); }
  begin() { this.timer = setInterval(() => this.beat(), 50); this.beat(); }
  leave() { if (this.closed) return; this.closed = true; clearInterval(this.timer); this.link?.close(); }

  /* ---------- Senden ---------- */
  push(...e) { // Ereignisse reisen 1,5 s lang in jedem Paket mit, so geht keines verloren
    if (e[0] === 'd') { const k = e[1] + e[3] + e[4], o = this.hits.get(k); if (o) { o[2] += e[2]; return; } this.hits.set(k, e); return; }
    this.ev.push({ t: performance.now(), e: [++this.eid, ...e] });
  }
  pack(f) {
    const j = f.jet, fl = (f.dead ? DEAD : 0) | (j.burning ? BURN : 0) | (f.protect > 0 ? SAFE : 0) | (f.firing ? FIRE : 0) | (j.braking ? BRAKE : 0);
    return [f.id, r1(j.pos.x), r1(j.pos.y), r1(j.pos.z), ...[j.q.x, j.q.y, j.q.z, j.q.w].map(v => Math.round(v * 2000)), Math.round(j.vel.x), Math.round(j.vel.y), Math.round(j.vel.z), Math.round(j.sx * 50), Math.round(j.sy * 50), Math.round(j.rollT * 100) * j.rollDir, fl, Math.max(0, Math.ceil(f.hp)), f.deaths, f.kb, f.team];
  }
  flush() {
    const now = performance.now(), g = this.game;
    for (const e of this.hits.values()) this.ev.push({ t: now, e: [++this.eid, ...e] }); this.hits.clear(); this.ev = this.ev.filter(x => now - x.t < 1500);
    const d = { v: VER, q: ++this.seq, u: this.uid, n: this.p.name, c: this.p.color, k: this.p.type, m: this.team, h: this.he, a: this.away ? 1 : 0, r: g ? this.rid : 0, t: g ? Math.round(g.clock * 1000) : 0, f: [], e: this.ev.map(x => x.e) };
    if (this.hosting) d.g = { ...this.cfg, left: g ? r1(g.time) : 0 };
    if (g && !this.away) for (const f of g.fighters) if (f.local) d.f.push(this.pack(f));
    while (d.e.length && JSON.stringify(d).length > 3700) d.e.shift();
    this.link.send(d);
  }

  /* ---------- Empfangen (alles prüfen, nichts blind übernehmen) ---------- */
  receive(key, d) {
    if (d && Number.isInteger(d.v) && d.v !== VER) this.odd = d.v; if (!d || d.v !== VER || typeof d.u !== 'string' || !/^[a-z0-9]{6}$/.test(d.u) || d.u === this.uid) return;
    let q = this.peers.get(d.u); if (!q) { q = { uid: d.u, seq: 0, eid: -1, off: null, delay: 120, clock: -1 }; this.peers.set(d.u, q); if (this.open && this.synced && !this.probing) this.h.note?.(_t('{0} ist dabei', clean(d.n))); }
    if (d.q <= q.seq) return;
    this.byLink.set(key, q); q.gone = 0; q.min = key[0] === 'r' ? 200 : 100; /* über den Umweg kommen Pakete seltener: mehr Puffer */ q.seq = num(d.q, 0, 1e12); q.at = performance.now(); q.name = clean(d.n); q.color = Math.round(num(d.c, 0, 0xffffff, 0xffffff)); q.type = Object.hasOwn(TYPES, d.k) ? d.k : 'sturm'; q.team = d.m === 1 ? 1 : 0; q.he = num(d.h, 0, 1e6); q.away = !!d.a; q.rid = num(d.r, 0, 1e6); this.maxHe = Math.max(this.maxHe, q.he);
    if (d.g && typeof d.g === 'object') { q.cfg = { ph: ['lobby', 'play', 'end'].includes(d.g.ph) ? d.g.ph : 'lobby', rid: num(d.g.rid, 0, 1e6), left: num(d.g.left, 0, W.round), mode: d.g.mode === 'team' ? 'team' : 'ffa', fill: num(d.g.fill, 0, 8), diff: ['leicht', 'mittel', 'schwer'].includes(d.g.diff) ? d.g.diff : 'mittel', map: Object.hasOwn(MAPS, d.g.map) ? d.g.map : 'inseln' }; q.cfgAt = q.at; if (q.he > 0) this.synced = true; }
    q.packs = Array.isArray(d.f) ? d.f.slice(0, 9).filter(a => Array.isArray(a) && a.length >= 19 && (a[0] === q.uid || /^b[0-7]$/.test(a[0]))) : [];
    const g = this.game, live = g && q.rid === this.rid && !q.away;
    if (g && q.away) { const f = g.byId(q.uid); if (f) g.remove(f); }
    if (live) this.fighters(q, num(d.t, 0, 1e9));
    const ev = Array.isArray(d.e) ? d.e.slice(0, 80) : [];
    if (q.eid < 0) q.eid = ev.length ? num(ev.at(-1)[0], 0, 1e9) : 0; // Altes beim ersten Kontakt überspringen
    else for (const e of ev) if (e[0] > q.eid) { q.eid = e[0]; if (live) this.event(q, e); }
  }
  owns(q, id) { return id === q.uid || /^b[0-7]$/.test(id) && q === this.hostPeer(); }
  fighters(q, t) {
    const g = this.game, now = performance.now(), fresh = t !== q.clock; q.clock = t;
    const lag = now - t; if (q.off === null || Math.abs(lag - q.off) > 2000) q.off = lag; else q.off = lag < q.off ? lag : q.off + (lag - q.off) * .03;
    const seen = new Set();
    for (const a of q.packs) {
      if (!this.owns(q, a[0])) continue; seen.add(a[0]);
      let f = g.byId(a[0]); if (f?.local) continue;
      if (!f) f = g.add(a[0][0] === 'b' && a[0].length === 2 ? this.botInfo(+a[0][1], a[18]) : { id: q.uid, name: q.name, color: q.color, type: q.type, team: q.team });
      if (f.src !== q) { f.buf = []; f.src = q; } const fl = num(a[14], 0, 255), first = !f.jet;
      const s = { t, p: new THREE.Vector3(num(a[1], -2e4, 2e4), num(a[2], -200, 9e3, 300), num(a[3], -2e4, 2e4)), q: new THREE.Quaternion(num(a[4], -2100, 2100), num(a[5], -2100, 2100), num(a[6], -2100, 2100), num(a[7], -2100, 2100, 1)).normalize(), v: new THREE.Vector3(num(a[8], -900, 900), num(a[9], -900, 900), num(a[10], -900, 900)), sx: num(a[11], -50, 50) / 50, sy: num(a[12], -50, 50) / 50, roll: num(a[13], -100, 100) / 100, fl };
      if (first) { f.jet = newJet(s.p.x, s.p.y, s.p.z); f.jet.q.copy(s.q); g.reset(f); }
      const last = f.buf.at(-1); if (last && last.p.distanceTo(s.p) > 500) f.buf.length = 0;
      if (fresh || first) { f.buf.push(s); if (f.buf.length > 24) f.buf.shift(); }
      f.hp = num(a[15], 0, 400); f.deaths = num(a[16], 0, 999); f.protect = fl & SAFE ? 1 : 0; f.team = a[18] === 1 ? 1 : 0;
      f.kb = {}; if (a[17] && typeof a[17] === 'object') for (const k of Object.keys(a[17]).slice(0, 24)) f.kb[k] = num(a[17][k], 0, 999);
      const dead = !!(fl & DEAD); if (dead && !f.dead) { f.dead = true; f.lock = null; f.killAt = now; g.onEvent('vanish', { f }); } else if (!dead && f.dead && now - (f.killAt || 0) > 400) { f.dead = false; f.buf = [s]; f.jet.pos.copy(s.p); g.onEvent('spawn', { f }); }
      if (first) g.onEvent('spawn', { f });
    }
    for (const f of [...g.fighters]) if (f.src === q && !f.local && !seen.has(f.id)) g.remove(f);
    g.recount();
  }
  event(q, [, type, a, b, c, d]) {
    const g = this.game, F = id => typeof id === 'string' ? g.byId(id) : null;
    if (type === 'd') { const f = F(a), by = F(d); if (f?.local && by && this.owns(q, by.id)) g.damage(f, num(b, 0, 120), by, HOWS.includes(c) ? c : 'kanone'); }
    else if (type === 'k') { const f = F(a); if (f && !f.local && this.owns(q, f.id)) { f.dead = true; f.killAt = performance.now(); f.killer = F(b); g.onEvent('kill', { by: f.killer, to: f, how: HOWS.includes(c) ? c : 'kanone' }); } }
    else if (type === 'm') { const by = F(b), t = F(c); if (by && !by.local && t && g.missiles.length < 40) g.launch(by, t, String(a).slice(0, 14)); }
    else if (type === 'l') { const f = F(a); if (f && !f.local) { f.burst = 6; f.burstT = 0; } }
    else if (type === 'x') { const m = g.missiles.find(m => m.mid === a); if (m) m.target = null; }
    else if (type === 'h') { const i = g.missiles.findIndex(m => m.mid === a); if (i >= 0) { g.onEvent('boom', { pos: g.missiles[i].target?.jet?.pos.clone() || g.missiles[i].pos, vel: A.set(0, 0, 0) }); g.missiles.splice(i, 1); } }
  }

  /* ---------- Glätten: jeden Gegner leicht verzögert zwischen zwei Meldungen zeigen ---------- */
  apply(dt) {
    const g = this.game, now = performance.now();
    for (const f of g.fighters) {
      if (f.local || !f.buf?.length) continue; const q = f.src, b = f.buf, T = now - q.off - q.delay, j = f.jet;
      let i = b.length - 1; while (i > 0 && b[i].t > T) i--;
      const s = b[i], n = b[i + 1];
      if (n && T >= s.t) {
        const h = Math.max(.001, (n.t - s.t) / 1000), u = Math.min(1, (T - s.t) / 1000 / h), u2 = u * u, u3 = u2 * u;
        j.pos.copy(s.p).multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(s.v, h * (u3 - 2 * u2 + u)).addScaledVector(n.p, 3 * u2 - 2 * u3).addScaledVector(n.v, h * (u3 - u2));
        j.q.copy(s.q).slerp(n.q, u); j.vel.lerpVectors(s.v, n.v, u); j.sx = s.sx + (n.sx - s.sx) * u; j.sy = s.sy + (n.sy - s.sy) * u;
        const same = n.roll * s.roll >= 0 && Math.abs(n.roll) >= Math.abs(s.roll); this.roll(j, same ? s.roll + (n.roll - s.roll) * u : s.roll);
        q.delay = q.delay < q.min ? Math.min(q.min, q.delay + dt * 160) : Math.max(q.min, q.delay - dt * 3);
      } else { // nichts Neues da: kurz weiterfliegen lassen und Puffer vergrössern
        const e = Math.max(0, Math.min(.35, (T - s.t) / 1000)); A.copy(s.p).addScaledVector(s.v, e); j.pos.lerp(A, 1 - Math.exp(-25 * dt)); j.q.slerp(s.q, 1 - Math.exp(-20 * dt)); j.vel.copy(s.v); j.sx = s.sx; j.sy = s.sy; this.roll(j, s.roll);
        if (T > s.t + 15 && now - q.at < 600) q.delay = Math.min(q.min + 220, q.delay + dt * 160);
      }
      const L = b[Math.min(b.length - 1, i + 1)].fl; j.speed = j.vel.length(); j.burning = !!(L & BURN); j.braking = !!(L & BRAKE); f.firing = !!(L & FIRE) && !f.dead; f.stale = now - q.at > 1200;
      j.bank += (-j.sx * 1.2 - j.bank) * (1 - Math.exp(-6 * dt)); j.spray = j.pos.y < 12;
    }
  }
  roll(j, r) { j.rollT = Math.abs(r); if (r) j.rollDir = Math.sign(r); }

  /* ---------- Takt: Host bestimmen, Runde und Teilnehmer abgleichen ---------- */
  hostPeer() { return this.hostRef; }
  beat() {
    if (this.closed) return; const now = performance.now();
    for (const [u, q] of this.peers) if (now - q.at > 7000 || q.gone && now - q.gone > 2500) { this.peers.delete(u); if (this.game) for (const f of [...this.game.fighters]) if (f.id === u) this.game.remove(f); this.h.note?.(_t('{0} ist weg', q.name)); }
    if (!this.link.connected) { this.lostT ||= now; } else this.lostT = 0;
    this.trouble = this.lostT && now - this.lostT > 2500 || this.peersBefore > 0 && [...this.peers.values()].every(q => now - q.at > 2500) && this.peers.size > 0;
    if (this.synced) this.elect(now);
    if (this.open) {
      if (this.cfg.ph === 'end') this.endAt ||= now; else this.endAt = 0;
      if (this.hosting && this.he === 1 && this.peers.size) { if (now - (this.metAt ||= now) > 2000) this.he = this.maxHe = Math.max(2, this.maxHe); } else this.metAt = 0; // wer schon Mitspieler hat, bleibt Host, wenn ein einzelner Anfänger dazukommt
      if (this.room > 1 && this.endAt && this.pause <= 2 && this.h.again) { this.h.again(); return; } // Nebenräume lösen sich zwischen den Runden auf und füllen zuerst Raum 1
    }
    if (this.hosting) this.lead(); else this.follow(); if (this.closed) return;
    this.flush(); this.peersBefore = this.peers.size; this.h.lobby?.();
  }
  elect(now) {
    let c = [...this.peers.values()].filter(q => !q.away && now - q.at < 4000).map(q => ({ he: q.he, id: q.uid, q })); if (!this.away || !c.length) c.push({ he: this.he, id: this.uid, q: null });
    c.sort((x, y) => y.he - x.he || (x.id < y.id ? -1 : 1)); const top = c[0]; const old = this.hostRef; if (top.q) this.hostRef = top.q; 
    if (!top.q && !this.hosting) { // übernehmen: letzte Einstellungen und Bots weiterführen
      if (old?.cfg) this.cfg = { ...old.cfg }; this.he = ++this.maxHe; this.hosting = true; this.hostRef = null;
      if (this.game) for (const f of this.game.fighters) if (f.id.length === 2 && !f.local) this.game.takeOver(f, this.cfg.diff);
      this.h.note?.(_t('Du bist jetzt Host'));
    } else if (top.q && this.hosting) { this.hosting = false; this.he = 0; if (this.game) for (const f of [...this.game.fighters]) if (f.id.length === 2) this.game.remove(f, true); }
  }
  follow() {
    const q = this.hostRef; if (!q?.cfg || this.probing) return; const c = this.cfg = q.cfg;
    if (this.h.map && !this.h.map(c.map)) return; // zuerst dieselbe Karte bauen wie der Host
    if (c.ph === 'play' && c.rid !== this.rid) this.enter(c);
    else if (c.ph === 'play' && this.game) { const t = c.left - (performance.now() - q.cfgAt) / 1000; if (Math.abs(this.game.time - t) > .4) this.game.time = Math.max(0, t); }
    else if (c.ph === 'end' && this.game && !this.game.over && c.rid === this.rid) { this.game.over = true; this.game.time = 0; this.game.onEvent('end', {}); }
  }
  lead() {
    if (this.open) this.autoplay();
    const g = this.game; if (!g || g.over || this.cfg.ph !== 'play') { if (g?.over && this.cfg.ph === 'play') this.cfg.ph = 'end'; return; }
    const humans = [...this.peers.values()].filter(q => !q.away).length + (this.away ? 0 : 1), want = Math.max(0, Math.min(7, this.cfg.fill - humans)), bots = g.fighters.filter(f => f.id.length === 2);
    if (bots.length > want) g.remove(bots.at(-1));
    else if (bots.length < want) { let i = 0; while (g.byId('b' + i)) i++; const n = [0, 0]; for (const f of g.fighters) n[f.team]++; for (const q of this.peers.values()) if (!g.byId(q.uid) && !q.away) n[q.team]++; g.spawn(g.add({ ...this.botInfo(i, n[1] < n[0] ? 1 : 0), local: true, diff: this.cfg.diff })); }
  }
  botInfo(i, team) { return { id: 'b' + i, name: BOTS[i % 7][0], color: BOTS[i % 7][1], type: ['sturm', 'pfeil', 'amboss'][i % 3], team: team === 1 ? 1 : 0, isBot: true }; }
  startRound() { if (!this.hosting) return; this.cfg = { ...this.cfg, ph: 'play', rid: this.cfg.rid + 1, left: W.round }; this.enter(this.cfg); }
  enter(c) { this.rid = c.rid; this.ev = []; this.hits.clear(); this.game = null; for (const q of this.peers.values()) { q.off = null; q.clock = -1; } this.game = this.h.round(c); this.game.net = this; if (c.left) this.game.time = c.left; }
  setAway(v) { if (this.away === v) return; this.away = v; if (!v && this.game && !this.game.over) this.game.spawn(this.game.me); this.beat(); }
  roster() { return [{ uid: this.uid, name: this.p.name, type: this.p.type, color: this.p.color, team: this.team, me: true, host: this.hosting }, ...[...this.peers.values()].map(q => ({ uid: q.uid, name: q.name, type: q.type, color: q.color, team: q.team, away: q.away, host: !this.hosting && q === this.hostRef }))]; }
}
