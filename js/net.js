// Verbindungen. Beide Wege bieten dasselbe: jeder sendet laufend seinen ganzen Zustand, alle anderen empfangen den neuesten.
//  - auf claude.ai: Echtzeit-Raum der Seite (Mitspieler brauchen ein Claude-Konto und eine Einladung)
//  - selbst gehostet: direkte Browser-Verbindungen über PeerJS/WebRTC (kein Konto nötig), sonst der Umweg aus relay.js
import { _t } from './lang.js';
import { Relay } from './relay.js';
export const onClaude = () => !!window.claude?.use;
/** in eine fremde Seite eingebettet, zum Beispiel auf itch.io */
export const framed = () => !onClaude() && (window.self !== window.top || /\.itch\.zone$/.test(location.hostname));
export const makeCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
// Offene Kämpfe haben feste Räume. O und 0 kommen in normalen Codes nicht vor, darum trifft niemand sie aus Versehen. v: Fassung des Protokolls
export const openCode = (v, n) => `O${v}O${n}`; const isOpen = code => /^O.O\d$/.test(code);
const wait = ms => new Promise(r => setTimeout(r, ms));

let roomP; // Echtzeit-Raum nur einmal anfordern
const getRoom = () => roomP ||= Promise.race([window.claude.use('room').catch(() => null), wait(20000).then(() => null)]);

export async function available() {
  if (!onClaude()) return { ok: true, text: framed() ? _t('Online bereit. Handy, Tablet und Laptop spielen zusammen. Freunde öffnen diese Seite und geben deinen Raumcode ein.') : _t('Online bereit. Handy, Tablet und Laptop spielen zusammen. Freunde brauchen nur den Link.') };
  const room = await getRoom();
  const no = { ok: false, text: _t('Online geht hier nur angemeldet und mit persönlicher Einladung zu dieser Seite. Solo geht immer.'), out: true };
  if (!room) return no;
  return new Promise(res => { let end = v => { end = () => {}; res(v); }; room.onConnection(c => c && end({ ok: true, text: _t('Online bereit.') }), () => end(no)); setTimeout(() => end(no), 15000); });
}

class ClaudeLink {
  async open(code) {
    const room = await getRoom(); if (!room) throw new Error(_t('Online ist hier nicht verfügbar.'));
    try { this.r = await room.join('sb-' + code.toLowerCase()); }
    catch (e) { throw new Error(e.code === 'not_permitted' || e.code === 'not_granted' ? _t('Dieses Konto darf hier nicht online spielen.') : _t('Der Raum antwortet nicht. Versuch es nochmal.')); }
    this.off = this.r.onPeers(c => { for (const p of [...c.joined, ...c.updated]) if (!p.sameTab && p.kind === 'viewer' && p.presence.d) this.onData(p.peer, p.presence.d); for (const p of c.left) this.onGone(p.peer); }, () => { this.dead = true; });
  }
  send(d) { this.r.presence({ d }).catch(() => {}); }
  get connected() { return !this.dead && this.r.connected(); }
  close() { this.off?.(); this.r?.leave().catch(() => {}); }
}

let libP;
const loadPeer = () => libP ||= new Promise((ok, no) => { if (window.Peer) return ok(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'; s.onload = ok; s.onerror = () => { libP = null; no(new Error(_t('Die Online-Bibliothek konnte nicht geladen werden.'))); }; document.head.append(s); });
// Vermittler: STUN findet den direkten Weg, TURN leitet um, wenn ein Netz ihn sperrt (öffentliche Server von PeerJS)
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }], sdpSemantics: 'unified-plan' };
class PeerLink { // acht feste Plätze pro Code; wer kommt, nimmt den ersten freien und verbindet sich mit allen anderen
  constructor() { this.conns = new Map(); this.tries = new Map(); this.pend = new Map(); this.miss = new Set(); this.heard = new Map(); this.delay = 2000; }
  name(code, n) { return `skybreaker-v1-${code}-${n}`; }
  claim(id) {
    return new Promise((ok, no) => {
      let up = false; const p = new window.Peer(id, { debug: 0, config: ICE, ...(window.SKY_PEER || {}) }), t = setTimeout(() => { p.destroy(); no(new Error(_t('Der Vermittlungsserver antwortet nicht. Vielleicht blockiert dein Netz die Verbindung.'))); }, 9000);
      p.on('open', () => { up = true; this.delay = 2000; clearTimeout(t); ok(p); });
      p.on('error', e => { if (e.type === 'peer-unavailable') this.miss.add(+String(e.message).split('-').pop()); if (up) return; // war schon verbunden: weiter versuchen statt aufgeben
        if (e.type === 'unavailable-id') { clearTimeout(t); p.destroy(); ok(null); } else if (e.type !== 'peer-unavailable') { clearTimeout(t); p.destroy(); no(new Error(_t('Keine Verbindung zum Vermittlungsserver.'))); } });
    });
  }
  async open(code, create) {
    this.code = code; this.relay = new Relay(code, { data: (k, d) => this.onData('r' + k, d), gone: k => this.onGone('r' + k), direct: n => this.conns.has(n) && performance.now() - this.heard.get(n) < 3000 });
    try { await this.claimSlot(code, create); } catch (e) { for (let i = 0; i < 40 && !e.taken && !e.full && !this.relay.ok; i++) await wait(100); if (e.taken || e.full || !this.relay.ok) { this.relay.close(); throw e; } this.p = null; this.slot = -1; return; } // ohne direkte Leitung geht es über den Umweg
    this.relay.slot = this.slot; if (create !== true) this.search();
  }
  async claimSlot(code, create) {
    if (window.SKY_RELAY_ONLY || isOpen(code)) throw new Error(_t('Dein Netz blockiert den Online-Server. Schalte das WLAN aus und probiere es mit mobilen Daten.')); await loadPeer(); // offene Kämpfe nie direkt: Fremde sollen keine IP-Adressen sehen
    // Platz 0 gehört dem Host. Gäste nehmen ihn nur, wenn sonst nichts frei ist, sonst kommt er nach einem Aussetzer nicht mehr zurück
    for (this.slot of create ? [0] : [1, 2, 3, 4, 5, 6, 7, 0]) { this.p = await this.claim(this.name(code, this.slot)); if (this.p) break; }
    if (!this.p) throw Object.assign(new Error(create ? _t('Code ist schon vergeben.') : _t('Der Raum ist voll.')), { taken: create, full: !create });
    this.p.on('connection', c => this.adopt(+c.peer.split('-').pop(), c));
    this.p.on('disconnected', () => { if (!this.closed) setTimeout(() => { try { if (!this.closed && !this.p.destroyed) this.p.reconnect(); } catch { /* nächster Versuch folgt */ } }, this.delay); this.delay = 2000; });
  }
  /** Alle Plätze anrufen, die noch nicht verbunden sind. Wird beim Beitreten wiederholt, bis jemand antwortet */
  search() {
    if (!this.p) return;
    for (let n = 0; n < 8; n++) {
      if (n === this.slot || this.conns.has(n)) continue; const o = this.pend.get(n), age = o ? performance.now() - o.t : 1e9, talks = o?.c.peerConnection?.remoteDescription;
      if (talks) this.answered = true; if (o && !this.miss.has(n) && age < (talks ? 12000 : 6000)) continue;
      if (this.conns.size && this.miss.has(n)) continue; // Raum gefunden, dieser Platz ist einfach leer
      this.miss.delete(n); try { o?.c.close(); } catch { /* schon zu */ } this.dial(n);
    }
  }
  /** Zurück aus dem Hintergrund: Handys trennen die Leitung still, darum neu anmelden */
  wake() { this.relay?.wake(); if (this.closed || !this.p || this.p.destroyed) return; if (this.p.disconnected) { try { this.p.reconnect(); } catch { /* läuft schon */ } } else { this.delay = 100; this.p.disconnect(); } }
  dial(n) { if (this.closed || this.p.disconnected) return; const c = this.p.connect(this.name(this.code, n), { reliable: false, serialization: 'json' }); if (c) this.pend.set(n, { c, t: performance.now() }); this.adopt(n, c); }
  adopt(n, c) {
    if (!c || !(n >= 0 && n < 8)) return;
    c.on('open', () => { this.conns.set(n, c); this.heard.set(n, performance.now()); this.pend.delete(n); this.tries.set(n, 0); if (this.last) c.send(this.last); });
    c.on('data', d => { this.heard.set(n, performance.now()); this.onData(n, d); });
    const gone = () => { if (this.conns.get(n) !== c) return; this.conns.delete(n); this.onGone(n); const k = (this.tries.get(n) || 0) + 1; this.tries.set(n, k); if (k < 4) setTimeout(() => { if (!this.conns.has(n)) this.dial(n); }, 1500 * k); };
    c.on('close', gone); c.on('error', gone); c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') gone(); });
  }
  send(d) { this.last = d; this.relay.send(d); for (const c of this.conns.values()) if (c.open && (c.dataChannel?.bufferedAmount || 0) < 24000) c.send(d); }
  get connected() { return !this.closed && (this.conns.size > 0 || this.relay.ok || !!this.p && !this.p.disconnected); }
  /** Für die Lobby: wie die anderen erreicht werden */
  get via() { return this.relay?.needed ? _t('Verbindung über einen Vermittlungsserver.') : this.conns.size ? _t('Direkt verbunden.') : ''; }
  close() { this.closed = true; this.relay?.close(); this.p?.destroy(); }
}
export const newLink = () => onClaude() ? new ClaudeLink() : new PeerLink();
