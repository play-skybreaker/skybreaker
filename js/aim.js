// Zielhilfe für die Tastatur: Tasten kennen kein halbes Lenken. Ist ein Gegner fast im Visier, bremst sie das Einlenken ab und zieht sanft nach.
// Wer vom Gegner weglenkt, wird nicht festgehalten.
import * as THREE from './three.js';
import { leadPoint, clearView } from './combat.js';

const p = new THREE.Vector3(), q = new THREE.Quaternion(), FAR = 1050, CONE = .30, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function help(game, me, inp) {
  if (!game.combat || me.dead || inp.barrel || me.jet.rollT) return; const j = me.jet; q.copy(j.q).invert(); let best = CONE, ex = 0, ey = 0;
  for (const o of game.fighters) {
    if (o === me || o.dead || !o.jet || !game.foe(me, o)) continue; const d = o.jet.pos.distanceTo(j.pos); if (d > FAR || d < 25) continue;
    leadPoint(j, o.jet, p).sub(j.pos).applyQuaternion(q); if (p.z >= 0) continue; const x = Math.atan2(p.x, -p.z), y = Math.atan2(p.y, Math.hypot(p.x, p.z)), w = Math.hypot(x, y);
    if (w < best && clearView(j.pos, o.jet.pos)) { best = w; ex = x; ey = y; }
  }
  if (best >= CONE) return; const fade = clamp((CONE - best) / (CONE * .5), 0, 1);
  if (inp.thr > 0) inp.thr = 0; // hinter dem Gegner bleiben
  const turn = (v, e) => { const pull = clamp(e / .10, -1, 1) * .9 * fade; return Math.abs(v) < .05 ? pull : v * e > 0 ? Math.sign(v) * Math.min(Math.abs(v), Math.max(Math.abs(pull), 1 - fade) + .06) : v; };
  inp.x = turn(inp.x, ex); inp.y = turn(inp.y, ey);
}
