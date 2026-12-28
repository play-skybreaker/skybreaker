// Umweg, wenn zwei Geräte sich nicht direkt erreichen (Handy mit mobilen Daten, Schul- oder Firmennetz): Nachrichten laufen über
// einen öffentlichen MQTT-Vermittler. Verbindung über WebSocket mit TLS, das lässt fast jedes Netz durch. Kleiner eigener Client, keine Bibliothek.
// Verschickt werden nur Spieldaten (Flugzustand, Pilotenname). Wer den Raumcode kennt, könnte mitlesen.
const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const enc = new TextEncoder(), dec = new TextDecoder(), str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, head, body) {
  const n = head.length + (body ? body.length : 0), len = []; let r = n; do { let b = r % 128; r = Math.floor(r / 128); if (r) b |= 128; len.push(b); } while (r);
  const out = new Uint8Array(1 + len.length + n); out[0] = type; out.set(len, 1); out.set(head, 1 + len.length); if (body) out.set(body, 1 + len.length + head.length); return out;
}
class Line { // eine Leitung zu einem Vermittler
  constructor(url, topic, id, onMsg) { Object.assign(this, { url, topic, id, onMsg, ok: false, wait: 1000 }); this.dial(); }
  dial() {
    if (this.closed) return; clearTimeout(this.retry); let ws; const again = () => { if (this.ws !== ws) return; this.ok = false; clearInterval(this.ping); if (!this.closed) { this.retry = setTimeout(() => this.dial(), this.wait); this.wait = Math.min(this.wait * 2, 15000); } };
    try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch { return; }
    ws.binaryType = 'arraybuffer'; let buf = new Uint8Array(0);
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 40, ...str('sky' + this.id + Math.random().toString(36).slice(2, 8))]));
    ws.onclose = again; ws.onerror = () => { try { ws.close(); } catch { /* schon zu */ } };
    ws.onmessage = e => {
      const a = new Uint8Array(e.data), m = new Uint8Array(buf.length + a.length); m.set(buf); m.set(a, buf.length); let i = 0;
      while (i + 2 <= m.length) { // Pakete können geteilt oder zusammen ankommen
        let n = 0, k = 1, j = i + 1, b; do { if (j >= m.length) { n = -1; break; } b = m[j++]; n += (b & 127) * k; k *= 128; } while (b & 128 && k < 3e8);
        if (n < 0 || j + n > m.length) break; const t = m[i] >> 4, p = m.subarray(j, j + n); i = j + n;
        if (t === 2 && p[1] === 0) { this.ok = true; this.wait = 1000; ws.send(packet(0x82, [0, 1, ...str(this.topic + '/+'), 0])); clearInterval(this.ping); this.ping = setInterval(() => { if (ws.readyState === 1) ws.send(packet(0xC0, [])); }, 25000); }
        else if (t === 3 && n < 9000) { try { this.onMsg(JSON.parse(dec.decode(p.subarray(2 + (p[0] << 8 | p[1]))))); } catch { /* unbrauchbar */ } }
      }
      buf = m.slice(i); if (buf.length > 60000) buf = new Uint8Array(0);
    };
  }
  send(text) { if (this.ok && this.ws.readyState === 1 && this.ws.bufferedAmount < 24000) this.ws.send(packet(0x30, str(this.topic + '/' + this.id), enc.encode(text))); }
  redial() { const w = this.ws; this.ws = null; this.ok = false; clearInterval(this.ping); try { w?.close(); } catch { /* schon zu */ } this.wait = 1000; this.dial(); }
  close() { this.closed = true; clearTimeout(this.retry); clearInterval(this.ping); const w = this.ws; setTimeout(() => { try { w?.close(); } catch { /* schon zu */ } }, 150); }
}

export class Relay {
  /** direct(platz) sagt, ob zu diesem Platz eine lebende direkte Leitung besteht; dann läuft über den Umweg nur ein Lebenszeichen */
  constructor(code, hooks) {
    this.id = Math.random().toString(36).slice(2, 10).padEnd(8, '0'); this.h = hooks; this.slot = -1; this.members = new Map(); this.sent = 0; this.hello = 0;
    this.lines = (window.SKY_RELAY || BROKERS).map((u, i) => new Line(u, 'skybreaker-spiel/v1/' + code, this.id, m => this.take(i, m)));
  }
  get ok() { return this.lines.some(l => l.ok); }
  take(i, m) {
    if (!m || typeof m.i !== 'string' || !/^[a-z0-9]{8}$/.test(m.i) || m.i === this.id) return;
    if (m.x) { if (this.members.delete(m.i)) this.h.gone(m.i); return; }
    let q = this.members.get(m.i); if (!q) { if (this.members.size > 11) return; this.members.set(m.i, q = { heard: [] }); this.hello = 0; }
    q.at = q.heard[i] = performance.now(); q.slot = Number.isInteger(m.s) && m.s >= 0 && m.s < 8 ? m.s : -1; q.asks = Array.isArray(m.n) && m.n.includes(this.id); if (m.d && this.lacks(q)) this.h.data(m.i, m.d); // wer direkt verbunden ist, braucht den langsameren Weg nicht
  }
  lacks(q) { return q.slot < 0 || !this.h.direct(q.slot); }
  get needed() { for (const q of this.members.values()) if (this.lacks(q) || q.asks) return true; return false; }
  send(d) {
    const now = performance.now(), n = []; let need = false;
    for (const [id, q] of this.members) { if (now - q.at > 6000) { this.members.delete(id); this.h.gone(id); continue; } const l = this.lacks(q); if (l) n.push(id); if (l || q.asks) need = true; }
    if (need ? now - this.sent < 75 : now - this.hello < 1000) return; const full = need; this.sent = this.hello = now;
    const text = JSON.stringify({ i: this.id, s: this.slot, n, ...(full ? { d } : {}) }), all = [...this.members.values()], one = full && this.lines.find((l, i) => l.ok && all.every(q => now - (q.heard[i] || 0) < 4000));
    if (!one) for (const l of this.lines) l.send(text); else { one.send(text); if (now - (this.other || 0) > 1000) { this.other = now; for (const l of this.lines) if (l !== one) l.send(text); } } // Lebenszeichen immer auf allen Wegen
  }
  wake() { for (const l of this.lines) l.redial(); }
  close() { for (const l of this.lines) { l.send(JSON.stringify({ i: this.id, x: 1 })); l.close(); } }
}
