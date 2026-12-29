// Pilotenkonto: Anmeldung auf diesem Gerät, Flugbuch, Aufgaben und freigeschaltete Jets.
// Der Stand liegt doppelt im Speicher des Browsers, auf claude.ai zusätzlich im eigenen Konto. Mit dem Piloten-Code lässt sich der Stand auf ein anderes Gerät mitnehmen.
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
  euro: [
    { t: 'Schiesse 60 Gegner ab', n: 60, of: s => s.kills },
    { t: 'Schaffe 3 Abschüsse, ohne selbst abgeschossen zu werden', n: 3, of: s => s.streak },
    { t: 'Gewinne 3 Runden', n: 3, of: s => s.wins }],
  koloss: [
    { t: 'Schiesse 80 Gegner ab', n: 80, of: s => s.kills },
    { t: 'Schüttle 15 Raketen ab', n: 15, of: s => s.fooled },
    { t: 'Schiesse 20 Gegner auf der Stadt-Karte ab', n: 20, of: s => s.city }],
  licht: [
    { t: 'Schiesse 100 Gegner ab', n: 100, of: s => s.kills },
    { t: 'Triff 20 Gegner tödlich mit Raketen', n: 20, of: s => s.rockets },
    { t: 'Spiele 15 Runden zu Ende', n: 15, of: s => s.rounds }],
  blitz: [
    { t: 'Schiesse 120 Gegner ab', n: 120, of: s => s.kills },
    { t: 'Schaffe 5 Abschüsse, ohne selbst abgeschossen zu werden', n: 5, of: s => s.streak },
    { t: 'Gewinne gegen mindestens 3 schwere Bots', n: 1, of: s => s.hard }],
  frost: [
    { t: 'Schiesse 160 Gegner ab', n: 160, of: s => s.kills },
    { t: 'Schaffe 7 Abschüsse, ohne selbst abgeschossen zu werden', n: 7, of: s => s.streak },
    { t: 'Schüttle 40 Raketen ab', n: 40, of: s => s.fooled }],
  amsel: [
    { t: 'Schiesse 200 Gegner ab', n: 200, of: s => s.kills },
    { t: 'Fliege 150 km im Tiefflug (unter 40 m)', n: 150, unit: 'km', of: s => Math.floor(s.low / 1000) },
    { t: 'Gewinne 10 Runden', n: 10, of: s => s.wins }],
};
/** Diese Jets gibt es nur mit Admin-Code. Der Admin hat immer alle, auch später dazugekommene */
export const SECRET = ['nacht', 'spinne', 'schatten'];
// Admin-Code: hier steht nur sein Prüfwert, daraus lässt sich der Code nicht zurückrechnen
const ADMIN = ['28666875b7d83ae974e446d95816f55036d71db5c981c2731e27dab4588a82d5', '9e6c2a872b32f2816a9332b82abcaa068bb4b806569fea3aee5e92e9f21f4b49'];
const isAdmin = async k => { if (typeof k !== 'string') return false; try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('skybreaker:' + k)); return ADMIN.includes([...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')); } catch { return false; } };
const KEY = 'skybreaker-piloten', COUNT = ['kills', 'low', 'wins', 'rockets', 'fooled', 'city', 'streak', 'hard', 'rounds'];
const clean = s => String(s ?? '').replace(/[^\p{L}\p{N} _.\-!]/gu, '').trim().slice(0, 12);
const fresh = name => ({ id: Math.random().toString(36).slice(2, 10), name, color: null, type: null, stats: Object.assign(Object.fromEntries(COUNT.map(k => [k, 0])), { maps: [] }) });
/** Gespeichertes oder eingetipptes nie blind übernehmen */
function check(p) {
  const name = clean(p?.name); if (name.length < 2 || !p.stats) return null; const o = fresh(name); if (/^[a-z0-9]{1,8}$/.test(p.id)) o.id = p.id;
  if (Number.isInteger(p.color) && p.color >= 0 && p.color <= 0xffffff) o.color = p.color; if (typeof p.type === 'string') o.type = p.type.slice(0, 12);
  if (typeof p.key === 'string') o.key = p.key.slice(0, 40);
  for (const k of COUNT) { const v = p.stats[k]; if (typeof v === 'number' && isFinite(v) && v >= 0) o.stats[k] = Math.min(v, 1e9); } if (Array.isArray(p.stats.maps)) o.stats.maps = [...new Set(p.stats.maps)].filter(m => MAPS[m]); return o;
}
const sum = t => { let h = 7; for (const c of t) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h >>> 0).toString(36); };

/** Zweite Kopie in der Datenbank des Browsers */
const second = (mode, f) => new Promise((ok, no) => { const o = indexedDB.open('skybreaker', 1); o.onupgradeneeded = () => o.result.createObjectStore('stand'); o.onerror = () => no(o.error); o.onsuccess = () => { const db = o.result; try { const t = db.transaction('stand', mode), q = f(t.objectStore('stand')); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; } catch (e) { db.close(); no(e); } }; });

export class Pilots {
  constructor() {
    this.list = []; this.me = null; this.run = 0; this.admin = false; this.where = ''; this.raw = new Map(); this.first = true;
    try { const t = localStorage[KEY]; if (t) { const d = JSON.parse(t); this.take(d.list); this.me = this.list.find(p => p.id === d.active) || null; this.first = false; } } catch { /* kein Speicher oder unlesbar: die zweite Kopie hilft */ }
  }
  /** Fremden Stand dazunehmen: nie etwas verlieren, bei gleichen Piloten zählt immer das Bessere */
  take(list) {
    for (const x of Array.isArray(list) ? list : []) {
      const p = check(x); if (!p) continue; this.raw.set(p.id, { ...this.raw.get(p.id), ...x }); const o = this.list.find(q => q.id === p.id); if (!o) { if (this.list.length < 12) this.list.push(p); continue; }
      for (const k of COUNT) o.stats[k] = Math.max(o.stats[k], p.stats[k]); o.stats.maps = [...new Set([...o.stats.maps, ...p.stats.maps])]; o.key ||= p.key; o.color ??= p.color; o.type ??= p.type;
    }
  }
  /** Was eine neuere Version des Spiels dazugeschrieben hat, bleibt stehen, auch wenn diese hier es nicht kennt */
  data() { return { active: this.me?.id || null, list: this.list.map(p => { const r = this.raw.get(p.id); return { ...r, ...p, stats: { ...r?.stats, ...p.stats, maps: [...new Set([...(Array.isArray(r?.stats?.maps) ? r.stats.maps : []), ...p.stats.maps])] } }; }) }; }
  save() {
    this.dirty = false; try { this.take(JSON.parse(localStorage[KEY] || '{}').list); } catch { /* unlesbar */ } // zuerst holen, was ein anderer Tab inzwischen gespeichert hat
    const d = this.data(); try { const t = JSON.stringify(d); localStorage[KEY] = t; this.local = localStorage[KEY] === t; } catch { this.local = false; }
    second('readwrite', s => s.put(JSON.stringify(d), KEY)).catch(() => {}); this.later();
  }
  /** Beim Start: zweite Kopie im Browser dazunehmen, falls die erste fehlt oder älter ist */
  async restore() {
    try { const t = await Promise.race([second('readonly', s => s.get(KEY)), new Promise(r => setTimeout(r, 1500))]); if (t) { const d = JSON.parse(t); this.take(d.list); if (this.first) this.me = this.list.find(p => p.id === d.active) || null; } } catch { /* keine zweite Kopie */ }
    if (this.list.length) { this.first = false; this.save(); } else try { localStorage[KEY + '-test'] = '1'; this.local = localStorage[KEY + '-test'] === '1'; delete localStorage[KEY + '-test']; } catch { this.local = false; }
  }
  /** Auf claude.ai: dritte Kopie im eigenen Konto, nur für einen selbst lesbar. Gäste ohne Schreibrecht behalten die Kopien im Browser */
  async cloud(changed) {
    if (!window.claude?.use) return; try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]), id = await user?.id(); if (!db || !id) return;
      const doc = db.doc(`data/users/${id}/piloten`), s = await doc.get(); if (!s.exists && s.metadata?.fromCache) return; // nicht sicher gelesen: nichts überschreiben
      if (s.exists) { const d = s.data(); this.take(d.list); if (this.first) this.me = this.list.find(p => p.id === d.active) || null; } this.first = false; this.doc = doc; this.sent = s.exists ? JSON.stringify(s.data().list) : ''; this.onCloud = changed; if (this.list.length) this.save(); changed();
    } catch { /* kein Konto: Browser genügt */ }
  }
  later() {
    if (!this.doc) return; if (this.wait) { this.again = true; return; } this.wait = setTimeout(async () => {
      const d = JSON.parse(JSON.stringify(this.data())), t = JSON.stringify(d.list); try { if (t !== this.sent) { const s = await this.doc.get(); if (s.exists) { this.take(s.data().list); } const n = JSON.parse(JSON.stringify(this.data())); await this.doc.set(n); this.sent = JSON.stringify(n.list); } if (!this.safe) { this.safe = true; this.onCloud?.(); } } catch (e) { if (e?.code !== 'unavailable' && e?.code !== 'resource_exhausted') this.doc = null, this.safe = false, this.onCloud?.(); }
      this.wait = 0; if (this.again) { this.again = false; this.later(); }
    }, 4000);
  }
  /** Wo der Stand gerade liegt, in Worten */
  get place() { return this.safe ? _t('Gespeichert in deinem Claude-Konto und auf diesem Gerät.') : this.local === false ? _t('Dieser Browser speichert nichts, vielleicht wegen eines privaten Fensters. Kopiere dir unten den Piloten-Code.') : _t('Gespeichert auf diesem Gerät. Updates löschen nichts.'); }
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
    if (!this.list.some(x => x.id === p.id) && this.list.length >= 12) throw new Error(_t('Auf diesem Gerät ist kein Platz für weitere Piloten.'));
    this.take([p]); p = this.list.find(x => x.id === p.id); // gleicher Pilot: das Bessere behalten
    this.me = p; this.save();
  }
  /** Drei Start-Jets hat jeder, die anderen muss man sich verdienen */
  has(type) { if (this.admin) return true; if (SECRET.includes(type)) return false; return !TASKS[type] || !!this.me && TASKS[type].every(q => q.of(this.me.stats) >= q.n); }
  progress(type) { const s = this.me.stats; return TASKS[type].map(q => { const v = Math.min(q.n, q.of(s)); return { text: _t(q.t), now: v, goal: q.n, unit: q.unit || '', done: v >= q.n }; }); }
  get next() { return Object.keys(TASKS).find(t => !this.has(t)) || null; }
  /** Flugbuch ändern. Liefert, was dadurch neu geschafft ist */
  note(change) {
    if (!this.me) return []; const state = () => Object.keys(TASKS).flatMap(t => [...this.progress(t).map((q, i) => [t + i, q.done, { text: q.text }]), [t, this.has(t), { jet: t }]]);
    const before = new Map(state().map(([k, d]) => [k, d])); change(this.me.stats); this.dirty = true; return state().filter(([k, d]) => d && !before.get(k)).map(x => x[2]);
  }
}
