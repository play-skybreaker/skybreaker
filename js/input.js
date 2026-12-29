// Eingabe: Tastatur (WASD oder Pfeiltasten), Maustasten zum Schiessen und Touch. Liefert immer dasselbe Lenksignal.
// Nicht nach «any-pointer: fine» fragen: Samsung-Handys melden das wegen des S Pen und bekämen sonst keine Knöpfe
const phone = navigator.maxTouchPoints > 0 && (/Android|iPhone|iPad|iPod|Mobile|Tizen/i.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export let isTouch = phone || matchMedia('(pointer: coarse)').matches;
/** Umschalten, sobald jemand anders spielt als erkannt: Finger zeigt die Knöpfe, Lenktaste blendet sie aus */
function useTouch(on) { if (isTouch === on) return; isTouch = on; document.documentElement.classList.toggle('touch', on); keys.clear(); touch.x = touch.y = 0; touch.fire = touch.burn = touch.brake = false; }
const keys = new Set(), touch = { x: 0, y: 0, burn: false, brake: false, fire: false }, axis = { x: 0, y: 0 };
const LEFT = ['KeyA', 'ArrowLeft'], RIGHT = ['KeyD', 'ArrowRight'], UP = ['KeyW', 'ArrowUp'], DOWN = ['KeyS', 'ArrowDown'], STEER = [...LEFT, ...RIGHT, ...UP, ...DOWN];
export const opts = { invert: false, sens: 1 };
let missile = false, flare = false, barrel = 0, active = false, straight = 0, onPause = () => {};

export function init(pauseCb) {
  onPause = pauseCb;
  addEventListener('keydown', e => {
    if (e.target.matches?.('input:not([type=checkbox]):not([type=radio])') && e.code !== 'Escape') return;
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) onPause(); return; }
    if (!active || e.ctrlKey || e.metaKey) return; // im Menü gehören die Tasten der Seite
    if (e.code === 'Space' || e.code === 'Enter' || STEER.includes(e.code)) e.preventDefault();
    if (e.repeat) return; if (STEER.includes(e.code)) useTouch(false); keys.add(e.code);
    if (e.code === 'KeyQ') barrel = -1; if (e.code === 'KeyE') barrel = 1;
    if (e.code === 'KeyF' || e.code === 'Enter') missile = true; if (e.code === 'KeyC') flare = true;
  });
  addEventListener('keyup', e => keys.delete(e.code));
  // Die Maus lenkt nicht, sie schiesst nur: links Kanone (halten), rechts Rakete
  addEventListener('mousedown', e => {
    if (!active || isTouch || e.target.closest?.('button')) return; e.preventDefault();
    if (e.button === 0) keys.add('Mouse'); if (e.button === 2) missile = true;
  });
  addEventListener('mouseup', e => { if (e.button === 0) keys.delete('Mouse'); });
  addEventListener('blur', () => { keys.clear(); touch.fire = touch.burn = touch.brake = false; if (active && !isTouch) onPause(true); });
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') useTouch(true); }, true);
  addEventListener('contextmenu', e => e.preventDefault());
  noZoom();
}
/* Safari am iPhone ignoriert user-scalable=no: zwei Daumen gelten dort als Zoomgeste, schnelles Tippen als Doppeltipp */
const zoomed = () => (window.visualViewport?.scale || 1) > 1.01;
let unzoomAt = -1e9;
/** Ist die Seite schon gezoomt, die Viewport-Angabe neu setzen: das stellt den Massstab zurück */
function unzoom() {
  const m = document.querySelector('meta[name=viewport]'), now = performance.now(); if (!m || !zoomed() || now - unzoomAt < 1000) return;
  unzoomAt = now; const c = m.content; m.content = c.replace('initial-scale=1', 'initial-scale=1.0001').replace(/maximum-scale=[\d.]+/, 'maximum-scale=1.0001'); requestAnimationFrame(() => { m.content = c; });
}
function noZoom() {
  const o = { passive: false }, stop = e => { if (e.cancelable) e.preventDefault(); };
  for (const n of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(n, stop, o);
  // Im Flug gehört jede Berührung dem Spiel; Pause und Ton brauchen ihren Klick. Im Menü bleibt Scrollen mit einem Finger möglich
  const own = e => active && !e.target.closest?.('#tPause,#mute,#menu,#end');
  for (const n of ['touchstart', 'touchmove', 'touchend']) document.addEventListener(n, e => { if (own(e) || e.touches.length > 1) stop(e); }, o);
  window.visualViewport?.addEventListener('resize', () => { if (active) unzoom(); });
}
export function capture() { unzoom(); active = true; keys.clear(); axis.x = axis.y = 0; missile = flare = false; barrel = 0; document.activeElement?.blur?.(); }
export function release() { active = false; keys.clear(); }

export function initTouch(pad, knob, map) {
  let id = null, ox, oy; const R = 58;
  const move = e => { let x = (e.clientX - ox) / R, y = (e.clientY - oy) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } touch.x = x; touch.y = -y; knob.style.transform = `translate(${x * R}px,${y * R}px)`; };
  pad.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; pad.setPointerCapture(id); const b = pad.querySelector('i'); ox = e.clientX; oy = e.clientY; const r = pad.getBoundingClientRect(); b.style.left = ox - r.left + 'px'; b.style.top = oy - r.top + 'px'; b.classList.add('on'); move(e); });
  pad.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const up = e => { if (e.pointerId !== id) return; id = null; touch.x = touch.y = 0; knob.style.transform = ''; pad.querySelector('i').classList.remove('on'); };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  for (const [el, name] of map) {
    const set = v => e => { e.preventDefault(); el.classList.toggle('on', v); if (name === 'roll') { if (v) barrel = touch.x < 0 ? -1 : 1; } else if (name === 'missile') { if (v) missile = true; } else if (name === 'flare') { if (v) flare = true; } else touch[name] = v; };
    el.addEventListener('pointerdown', set(true)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, set(false));
  }
}
const shape = v => { const a = Math.abs(v); return a < .05 ? 0 : Math.sign(v) * Math.pow((a - .05) / .95, 1.35); };
const held = list => list.some(c => keys.has(c));
/** Tasten kennen nur an und aus: kurz tippen lenkt fein, gedrückt halten lenkt nach und nach voll ein */
function ramp(name, dir, dt) {
  let v = axis[name]; if (!dir) v *= Math.exp(-14 * dt); else { if (v * dir < .14) v = .14 * dir; v += dir * dt * 2.7 * opts.sens; }
  return axis[name] = Math.abs(v) < .01 ? 0 : Math.max(-1, Math.min(1, v));
}
export function read(dt = 1 / 60) {
  const kx = ramp('x', held(RIGHT) - held(LEFT), dt), ky = ramp('y', held(UP) - held(DOWN), dt), b = barrel, mi = missile, fl = flare; barrel = 0; missile = flare = false;
  straight = kx || ky ? 0 : straight + dt;
  const x = kx || shape(touch.x), y = ky || shape(touch.y), brake = keys.has('KeyX') || touch.brake;
  // Schub läuft bei der Tastatur von selbst: nach kurzem Geradeausflug volles Tempo, in Kurven weniger, damit sie eng bleiben
  return { x, y: opts.invert ? -y : y, roll: 0, thr: brake ? -1 : isTouch ? 0 : straight > .7 ? 1 : 0, burn: keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.burn, barrel: b, fire: keys.has('Space') || keys.has('Mouse') || touch.fire, missile: mi, flare: fl, sx: x, sy: y };
}
