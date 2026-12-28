// Pilotenkonto: Anmeldung auf diesem Gerät, Flugbuch, Aufgaben und freigeschaltete Jets.
// Alles liegt im Speicher des Browsers. Mit dem Piloten-Code lässt sich der Stand auf ein anderes Gerät mitnehmen.
import { _t } from './lang.js';
import { MAPS } from './maps.js';

/** Welche Jets man verdienen muss und womit. of(s): Stand aus dem Flugbuch */
export const TASKS = {
  wespe: [
    { t: 'Schiesse 15 Gegner ab', n: 15, of: s => s.kills },
    { t: 'Fliege 30 km im Tiefflug (unter 40 m)', n: 30, unit: 'km', of: s => Math.floor(s.low / 1000) },
    { t: 'Gewinne eine Runde', n: 1, of: s => s.wins }],
  taifun: [
    { t: 'Schiesse 40 Gegner ab', n: 40, of: s => s.kills },
    { t: 'Triff 8 Gegner tödlich mit Raketen', n: 8, of: s => s.rockets },
    { t: 'Spiele auf jeder Karte eine Runde zu Ende', n: Object.keys(MAPS).length, of: s => s.maps.length }],
  koloss: [
    { t: 'Schiesse 80 Gegner ab', n: 80, of: s => s.kills },
    { t: 'Schüttle 15 Raketen ab', n: 15, of: s => s.fooled },
    { t: 'Schiesse 20 Gegner auf der Stadt-Karte ab', n: 20, of: s => s.city }],
  blitz: [
    { t: 'Schiesse 120 Gegner ab', n: 120, of: s => s.kills },
    { t: 'Schaffe 5 Abschüsse, ohne selbst abgeschossen zu werden', n: 5, of: s => s.streak },
    { t: 'Gewinne gegen mindestens 3 schwere Bots', n: 1, of: s => s.hard }],
};
// Admin-Code: hier steht nur sein Prüfwert, daraus lässt sich der Code nicht zurückrechnen
const ADMIN = ['28666875b7d83ae974e446d95816f55036d71db5c981c2731e27dab4588a82d5', '9e6c2a872b32f2816a9332b82abcaa068bb4b806569fea3aee5e92e9f21f4b49'];
const isAdmin = async k => { if (typeof k !== 'string') return false; try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('skybreaker:' + k)); return ADMIN.includes([...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')); } catch { return false; } };
const KEY = 'skybreaker-piloten', COUNT = ['kills', 'low', 'wins', 'rockets', 'fooled', 'city', 'streak', 'hard', 'rounds'];
const clean = s => String(s ?? '').replace(/[^\p{L}\p{N} _.\-!]/gu, '').trim().slice(0, 12);
const fresh = name => ({ id: Math.random().toString(36).slice(2, 10), name, color: null, type: null, stats: Object.assign(Object.fromEntries(COUNT.map(k => [k, 0])), { maps: [] }) });
/** Gespeichertes oder eingetipptes nie blind übernehmen */
function check(p) {
  const name = clean(p?.name); if (name.length < 2 || !p.stats) return null; const o = fresh(name); if (/^[a-z0-9]{4,8}$/.test(p.id)) o.id = p.id;
  if (Number.isInteger(p.color) && p.color >= 0 && p.color <= 0xffffff) o.color = p.color; if (typeof p.type === 'string') o.type = p.type.slice(0, 12);
  if (typeof p.key === 'string') o.key = p.key.slice(0, 40);
  for (const k of COUNT) { const v = p.stats[k]; if (typeof v === 'number' && isFinite(v) && v >= 0) o.stats[k] = Math.min(v, 1e9); } if (Array.isArray(p.stats.maps)) o.stats.maps = [...new Set(p.stats.maps)].filter(m => MAPS[m]); return o;
}
const sum = t => { let h = 7; for (const c of t) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h >>> 0).toString(36); };

export class Pilots {
  constructor() {
    this.list = []; this.me = null; this.run = 0; this.admin = false;
    try { const d = JSON.parse(localStorage[KEY] || '{}'); this.list = (d.list || []).map(check).filter(Boolean).slice(0, 12); this.me = this.list.find(p => p.id === d.active) || null; } catch { /* kein Speicher: dann nur für diese Sitzung */ }
  }
  save() { this.dirty = false; try { localStorage[KEY] = JSON.stringify({ active: this.me?.id || null, list: this.list }); } catch { /* egal */ } }
  create(name) { name = clean(name); if (name.length < 2) throw new Error(_t('Der Name braucht mindestens zwei Zeichen.')); if (this.list.some(p => p.name.toLowerCase() === name.toLowerCase())) throw new Error(_t('Diesen Piloten gibt es hier schon. Tippe ihn oben an.')); if (this.list.length >= 12) throw new Error(_t('Auf diesem Gerät ist kein Platz für weitere Piloten.')); this.me = fresh(name); this.admin = false; this.list.push(this.me); this.save(); }
  /** Gehört dem angemeldeten Piloten der Admin-Code? Nach jedem Anmelden prüfen */
  async verify() { const p = this.me, ok = await isAdmin(p?.key); if (p === this.me) this.admin = ok; }
  async unlock(code) { const k = String(code).trim().toUpperCase(); if (!this.me || !await isAdmin(k)) throw new Error(_t('Dieser Code stimmt nicht.')); this.me.key = k; this.admin = true; this.save(); }
  enter(id) { this.me = this.list.find(p => p.id === id) || null; this.run = 0; this.save(); }
  leave() { this.me = null; this.admin = false; this.save(); }
  /** Stand als Text zum Mitnehmen */
  code() { const j = JSON.stringify(this.me), b = btoa(String.fromCharCode(...new TextEncoder().encode(j))); return `SKY1.${b}.${sum(b)}`; }
  redeem(text) {
    const [v, b, s] = String(text).replace(/\s/g, '').split('.'); let p = null; if (v === 'SKY1' && b && sum(b) === s) try { p = check(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0))))); } catch { /* unlesbar */ }
    if (!p) throw new Error(_t('Dieser Piloten-Code ist nicht vollständig. Kopiere ihn nochmal ganz.'));
    const old = this.list.find(x => x.id === p.id); if (old) { for (const k of COUNT) old.stats[k] = Math.max(old.stats[k], p.stats[k]); old.stats.maps = [...new Set([...old.stats.maps, ...p.stats.maps])]; if (p.key) old.key = p.key; p = old; } else { if (this.list.length >= 12) throw new Error(_t('Auf diesem Gerät ist kein Platz für weitere Piloten.')); this.list.push(p); } // gleicher Pilot: das Bessere behalten
    this.me = p; this.save();
  }
  /** Drei Start-Jets hat jeder, die anderen muss man sich verdienen */
  has(type) { if (this.admin) return true; if (type === 'schatten') return false; return !TASKS[type] || !!this.me && TASKS[type].every(q => q.of(this.me.stats) >= q.n); }
  progress(type) { const s = this.me.stats; return TASKS[type].map(q => { const v = Math.min(q.n, q.of(s)); return { text: _t(q.t), now: v, goal: q.n, unit: q.unit || '', done: v >= q.n }; }); }
  get next() { return Object.keys(TASKS).find(t => !this.has(t)) || null; }
  /** Flugbuch ändern. Liefert, was dadurch neu geschafft ist */
  note(change) {
    if (!this.me) return []; const state = () => Object.keys(TASKS).flatMap(t => [...this.progress(t).map((q, i) => [t + i, q.done, { text: q.text }]), [t, this.has(t), { jet: t }]]);
    const before = new Map(state().map(([k, d]) => [k, d])); change(this.me.stats); this.dirty = true; return state().filter(([k, d]) => d && !before.get(k)).map(x => x[2]);
  }
}
