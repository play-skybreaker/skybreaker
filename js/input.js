// Eingabe: Maus (mit oder ohne Mausfang), Tastatur, Touch. Liefert immer dasselbe Lenksignal.
export const isTouch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const keys = new Set(), stick = { x: 0, y: 0 }, touch = { x: 0, y: 0, burn: false, brake: false, fire: false };
const mouse = { fire: false }; let missile = false, flare = false;
export const opts = { invert: false, sens: 1 };
let barrel = 0, lastTap = { KeyA: -9, KeyD: -9 }, canvas, onPause = () => {};
export const locked = () => document.pointerLockElement === canvas;

export function init(cv, pauseCb) {
  canvas = cv; onPause = pauseCb;
  addEventListener('keydown', e => {
    if (e.target.matches?.('input:not([type=checkbox]):not([type=radio])') && e.code !== 'Escape') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return; keys.add(e.code);
    if (e.code in lastTap) { const t = performance.now(); if (t - lastTap[e.code] < 280) { barrel = e.code === 'KeyA' ? -1 : 1; lastTap[e.code] = -9; } else lastTap[e.code] = t; }
    if (e.code === 'KeyQ') barrel = -1; if (e.code === 'KeyE') barrel = 1;
    if (e.code === 'Space') flare = true; if (e.code === 'KeyF') missile = true;
    if (e.code === 'Escape' || e.code === 'KeyP') onPause();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('mousedown', e => { if (isTouch) return; if (e.button === 0) mouse.fire = true; if (e.button === 2) missile = true; });
  addEventListener('mouseup', e => { if (e.button === 0) mouse.fire = false; });
  addEventListener('blur', () => { keys.clear(); mouse.fire = touch.fire = false; touch.burn = touch.brake = false; });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (locked()) { const R = 330 / opts.sens; stick.x += e.movementX / R; stick.y -= e.movementY / R; }
    else { const R = Math.min(innerWidth, innerHeight) * .42 / opts.sens; stick.x = (e.clientX - innerWidth / 2) / R; stick.y = -(e.clientY - innerHeight / 2) / R; }
    const l = Math.hypot(stick.x, stick.y); if (l > 1) { stick.x /= l; stick.y /= l; }
  });
  document.addEventListener('pointerlockchange', () => { stick.x = stick.y = 0; if (!locked()) onPause(true); });
}
export function capture() { stick.x = stick.y = 0; mouse.fire = missile = flare = false; barrel = 0; if (isTouch) return; try { const p = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* dann lenkt die Cursorposition */ } }
export function release() { keys.clear(); if (locked()) document.exitPointerLock(); }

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
export function read() {
  const k = c => keys.has(c), kx = (k('ArrowRight') - k('ArrowLeft')), ky = (k('ArrowUp') - k('ArrowDown'));
  const src = isTouch || touch.x || touch.y ? touch : stick, b = barrel, mi = missile, fl = flare; barrel = 0; missile = flare = false;
  const y = ky || shape(src.y);
  return { x: kx || shape(src.x), y: opts.invert ? -y : y, roll: k('KeyD') - k('KeyA'), thr: (k('KeyW') - (k('KeyS') || touch.brake)), burn: k('ShiftLeft') || k('ShiftRight') || touch.burn, barrel: b, fire: mouse.fire || touch.fire, missile: mi, flare: fl, sx: src.x, sy: src.y };
}
