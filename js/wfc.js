// Wave Function Collapse: Städte aus Kacheln und Nachbar-Regeln.
// Jedes Feld könnte am Anfang jede Kachel sein. Immer das Feld mit der kleinsten Auswahl legt sich fest,
// danach verlieren die Nachbarn alles, was nicht mehr dazu passt, und deren Nachbarn wieder. So wächst eine Stadt ohne Widersprüche.
export let TILE = 28, GRID = 26, HALF = TILE * GRID / 2;
export function setGrid(n, tile = 28) { GRID = n; TILE = tile; HALF = TILE * n / 2; }

// Kanten im Uhrzeigersinn ab Norden. r Strasse, k Strassenrand, f Hauseingang, b Hausseite, p Park, n freies Land
const FITS = { r: 'r', k: 'fbpn', f: 'k', b: 'bnpk', p: 'pkbn', n: 'npkb' };
const BASE = [['frei', 'nnnn', 1], ['gerade', 'rkrk', 2], ['kurve', 'rrkk', 4], ['t', 'rrkr', 4], ['kreuz', 'rrrr', 1], ['ende', 'rkkk', 4], ['park', 'pppp', 1], ['haus', 'fbbb', 4], ['block', 'fbbb', 4], ['turm', 'fbbb', 4]];
export const TILES = []; for (const [kind, e, turns] of BASE) for (let t = 0; t < turns; t++) TILES.push({ kind, turn: t, edge: [0, 1, 2, 3].map(s => e[(s - t + 4) % 4]) });
const ALL = 2 ** TILES.length - 1, DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const PASS = [0, 1, 2, 3].map(s => TILES.map(a => TILES.reduce((m, b, i) => FITS[a.edge[s]].includes(b.edge[(s + 2) % 4]) ? m | 1 << i : m, 0))); // Kachel a: was darf in Richtung s daneben?
const roads = new Set(['gerade', 'kurve', 't', 'kreuz', 'ende']), EMPTY = 1;

/** build(i,j): darf hier gebaut werden? core(i,j): 0 Rand bis 1 Zentrum. Liefert je Feld eine Kachel. */
export function collapse(rand, build, core, avenue = false) {
  const n = GRID, W = new Int32Array(n * n), weight = (k, d) => ({ frei: .12, gerade: 5, kurve: .55, t: .8, kreuz: .5, ende: .03, park: .35 + .3 * (1 - d), haus: 2.6 * Math.max(.02, 1 - d * 1.7), block: 2.4 * (.25 + d), turm: 7 * d * d * d })[k];
  for (let attempt = 0; attempt < 60; attempt++) {
    W.fill(ALL); const stack = []; let ok = true;
    const cut = (c, m) => { const v = W[c] & m; if (v === W[c]) return; W[c] = v; if (!v) ok = false; else stack.push(c); };
    const spread = () => { while (stack.length && ok) { const c = stack.pop(), i = c % n, j = c / n | 0; for (let s = 0; s < 4; s++) { const x = i + DX[s], z = j + DZ[s]; if (x < 0 || z < 0 || x >= n || z >= n) continue; let m = 0; for (let t = 0; t < TILES.length; t++) if (W[c] >> t & 1) m |= PASS[s][t]; cut(z * n + x, m); } } };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!i || !j || i === n - 1 || j === n - 1 || !build(i, j)) cut(j * n + i, EMPTY);
    if (avenue) { // eine Allee längs, eine quer: Strasse durchgehend, daneben nur Park oder Querstrassen
      const m = n >> 1, set = f => TILES.reduce((a, t, i) => f(t) ? a | 1 << i : a, 0), ns = set(t => t.edge[0] === 'r' && t.edge[2] === 'r'), ew = set(t => t.edge[1] === 'r' && t.edge[3] === 'r'), side = set(t => t.kind === 'park' || roads.has(t.kind));
      for (let i = 3; i < n - 3; i++) { cut(i * n + m, ns); cut(m * n + i, ew); if (Math.abs(i - m) > 1) for (const o of [-1, 1]) { cut(i * n + m + o, side); cut((m + o) * n + i, side); } }
    }
    spread(); const mid = (n >> 1) * n + (n >> 1), cross = TILES.findIndex(t => t.kind === 'kreuz'); if (ok && W[mid] >> cross & 1) { cut(mid, 1 << cross); spread(); }
    while (ok) {
      let best = -1, low = 1e9; for (let c = 0; c < n * n; c++) { const v = W[c]; if (!(v & v - 1)) continue; let k = 0; for (let x = v; x; x &= x - 1) k++; const e = k + rand() * .5; if (e < low) { low = e; best = c; } }
      if (best < 0) break; const d = core(best % n, best / n | 0); let sum = 0; const w = TILES.map((t, i) => { const q = W[best] >> i & 1 ? weight(t.kind, d) : 0; sum += q; return q; });
      let r = rand() * sum, pick = 0; for (let i = 0; i < w.length; i++) if (w[i]) { pick = i; r -= w[i]; if (r <= 0) break; } cut(best, 1 << pick); spread();
    }
    if (!ok) continue;
    const out = Array.from(W, v => TILES[31 - Math.clz32(v)]);
    // Nur das grösste zusammenhängende Strassennetz behalten, Häuser ohne Strasse werden zu freiem Land
    const net = new Int32Array(n * n).fill(-1), size = []; for (let c = 0; c < n * n; c++) if (net[c] < 0 && roads.has(out[c].kind)) { const q = [c]; net[c] = size.length; let k = 0; while (q.length) { const o = q.pop(); k++; for (let s = 0; s < 4; s++) if (out[o].edge[s] === 'r') { const e = o + DX[s] + DZ[s] * n; if (net[e] < 0) { net[e] = size.length; q.push(e); } } } size.push(k); }
    const main = size.indexOf(Math.max(...size)); if (size[main] < 40 && attempt < 40) continue;
    for (let c = 0; c < n * n; c++) if (roads.has(out[c].kind) && net[c] !== main) out[c] = TILES[0];
    for (let c = 0; c < n * n; c++) { const t = out[c]; if (t.edge.includes('f')) { const s = t.turn, e = c + DX[s] + DZ[s] * n; if (net[e] !== main) out[c] = TILES[0]; } }
    return { tiles: out, attempt };
  }
  return null;
}
