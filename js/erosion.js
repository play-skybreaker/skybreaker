// Hydraulische Erosion: Regentropfen laufen über das Gelände, nehmen am steilen Hang Gestein mit und legen es im Flachen wieder ab.
// WICHTIG für Online: Alle müssen dieselben Berge bekommen. Darum fester Zufall, gerundete Starthöhen und nur Grundrechenarten und
// Wurzeln (die rechnet jeder Browser bitgenau gleich, sin/pow/exp nicht).
const UNIT = 400; // Höhen intern in 400-m-Einheiten

export function erode(H, V, { drops = 120000, seed = 1234567, floor = 10, cap = .38, take: bite = .28, drop = .05, steep = 2.7, size = 1.5 } = {}) {
  let s = seed >>> 0; const rnd = () => { s = s + 0x6D2B79F5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const n = V * V, h = new Float64Array(n), flow = new Float32Array(n), laid = new Float32Array(n), low = floor / UNIT, start = [];
  for (let i = 0; i < n; i++) { h[i] = Math.round(H[i] * 64) / 64 / UNIT; if (H[i] > 40) start.push(i); }
  // Pinsel: Abtrag verteilt sich auf die Nachbarn, sonst entstehen Nadellöcher
  const brush = []; let sum = 0; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const w = size - Math.sqrt(x * x + y * y); if (w > 0) { brush.push([y * V + x, w]); sum += w; } } for (const b of brush) b[1] /= sum;
  for (let d = 0; d < drops && start.length; d++) { // flache Karten haben keine Hänge
    const c = start[Math.floor(rnd() * start.length)]; let x = c % V + rnd(), y = Math.floor(c / V) + rnd(), dx = 0, dy = 0, speed = 1, water = 1, load = 0;
    for (let k = 0; k < 64; k++) {
      const ix = Math.floor(x), iy = Math.floor(y); if (ix < 3 || iy < 3 || ix > V - 5 || iy > V - 5) break;
      const u = x - ix, v = y - iy, i = iy * V + ix, a = h[i], b = h[i + 1], e = h[i + V], f = h[i + V + 1];
      const here = (a * (1 - u) + b * u) * (1 - v) + (e * (1 - u) + f * u) * v, gx = (b - a) * (1 - v) + (f - e) * v, gy = (e - a) * (1 - u) + (f - b) * u;
      dx = dx * .12 - gx * .88; dy = dy * .12 - gy * .88; const l = Math.sqrt(dx * dx + dy * dy); if (l < 1e-9) break; dx /= l; dy /= l; x += dx; y += dy;
      const jx = Math.floor(x), jy = Math.floor(y); if (jx < 3 || jy < 3 || jx > V - 5 || jy > V - 5) break;
      const p = x - jx, q = y - jy, j = jy * V + jx, next = (h[j] * (1 - p) + h[j + 1] * p) * (1 - q) + (h[j + V] * (1 - p) + h[j + V + 1] * p) * q, fall = here - next; // > 0: bergab
      flow[i] += water;
      const room = Math.max(fall, .0012) * speed * water * cap; // so viel Gestein kann der Tropfen tragen
      if (load > room || fall < 0) { // ablagern: Mulde füllen oder Überschuss abgeben
        const put = fall < 0 ? Math.min(load, -fall) : (load - room) * drop; load -= put;
        h[i] += put * (1 - u) * (1 - v); h[i + 1] += put * u * (1 - v); h[i + V] += put * (1 - u) * v; h[i + V + 1] += put * u * v; laid[i] += put;
      } else { // abtragen
        const take = Math.min((room - load) * bite, fall * .8); for (const [o, w] of brush) { const t = Math.min(take * w, Math.max(0, h[i + o] - low)); h[i + o] -= t; load += t; }
      }
      speed = Math.sqrt(Math.max(.02, speed * speed + fall * 14)); if (speed > 3.2) speed = 3.2; water *= .985;
      if (next < low) break; // am Meer angekommen
    }
  }
  // Hangrutsch: zu steile Nadeln und Stufen brechen nach
  const talus = steep * 20 / UNIT;
  for (let r = 0; r < 3; r++) for (let y = 1; y < V - 1; y++) for (let x = 1; x < V - 1; x++) {
    const i = y * V + x; if (h[i] < low * 2) continue; let k = -1, m = talus; for (const o of [1, -1, V, -V]) { const g = h[i] - h[i + o]; if (g > m) { m = g; k = i + o; } }
    if (k >= 0) { const t = (m - talus) * .42; h[i] -= t; h[k] += t; }
  }
  const cut = new Float32Array(n);
  for (let i = 0; i < n; i++) { const o = h[i] * UNIT; if (H[i] > 14) { cut[i] = o - H[i]; H[i] = Math.max(floor, o); } }
  return { cut, flow, laid }; // cut: Höhenänderung in m, flow: durchgeflossenes Wasser, laid: Ablagerung
}
