// Alle Klänge werden im Browser erzeugt, keine Dateien.
let ctx, out, noise, eng, muted = false, beepT = 0, lockT = 0;
export const isMuted = () => muted;
export function setMuted(v) { muted = v; if (out) out.gain.setTargetAtTime(v ? 0 : .8, ctx.currentTime, .03); }
export function unlock() { // nur nach einem Klick erlaubt
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)(); const comp = ctx.createDynamicsCompressor(); out = ctx.createGain(); out.gain.value = muted ? 0 : .8; out.connect(comp); comp.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = () => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(); return s; }, G = v => { const g = ctx.createGain(); g.gain.value = v; return g; }, F = (t, f, q = 1) => { const x = ctx.createBiquadFilter(); x.type = t; x.frequency.value = f; x.Q.value = q; return x; };
      eng = { all: G(0), rush: F('bandpass', 500, .7), rushG: G(.2), low: F('lowpass', 130, 1), lowG: G(.5), o1: ctx.createOscillator(), o2: ctx.createOscillator(), oG: G(.04), burn: F('lowpass', 420, .8), burnG: G(0) };
      src().connect(eng.rush).connect(eng.rushG).connect(eng.all); src().connect(eng.low).connect(eng.lowG).connect(eng.all); src().connect(eng.burn).connect(eng.burnG).connect(eng.all);
      eng.o1.type = eng.o2.type = 'sawtooth'; const of = F('lowpass', 900); eng.o1.connect(of); eng.o2.connect(of); of.connect(eng.oG).connect(eng.all); eng.o1.start(); eng.o2.start(); eng.all.connect(out);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { ctx = null; }
}
const set = (p, v, t = .08) => p.setTargetAtTime(v, ctx.currentTime, t);
/** jede Bildberechnung: Triebwerk und Warntöne; me = null heisst still */
export function engine(me, dt) {
  if (!ctx || !eng) return; if (!me || me.dead) { set(eng.all.gain, 0, .15); return; }
  const j = me.jet, k = Math.min(1, j.speed / 340), pull = Math.hypot(j.sx, j.sy);
  set(eng.all.gain, .5); set(eng.rush.frequency, 350 + k * 1500 + pull * 300); set(eng.rushG.gain, .05 + k * k * .30 + pull * .05); set(eng.lowG.gain, .55); set(eng.o1.frequency, 62 + k * 95); set(eng.o2.frequency, 63.5 + k * 143); set(eng.burnG.gain, j.burning ? .9 : 0, j.burning ? .05 : .2);
  beepT -= dt; lockT -= dt;
  if (me.incoming) { if (beepT <= 0) { beepT = Math.max(.09, Math.min(.42, me.incoming.d / 1500)); tone(1350, .06, .16, 'square'); } }
  else if (j.warn && beepT <= 0) { beepT = .34; tone(640, .12, .13, 'square'); tone(480, .12, .13, 'square', .13); }
  if (me.lock && me.missiles && lockT <= 0 && !me.incoming) { const full = me.lockT >= 1.5; if (full || me.lockT > .1) { lockT = full ? .13 : .36; tone(full ? 1050 : 780, .05, .045, 'triangle'); } }
}
function tone(f, len, vol, type = 'sine', at = 0, to = f) { const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + .02); }
function burst(len, vol, type, f0, f1, q = .8, pan = 0) { const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f).connect(g); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out); s.start(t, Math.random()); s.stop(t + len + .02); }
let guns = 0;
/** near: 0..1 Lautstärke nach Entfernung, pan: -1..1 */
export function play(name, near = 1, pan = 0) {
  if (!ctx || muted || near < .03) return; const n = near;
  if (name === 'gun') { const t = ctx.currentTime; if (n < 1 && t - guns < .05) return; guns = t; burst(.09, .32 * n, 'bandpass', 1500, 400, .7, pan); tone(150, .06, .22 * n, 'square', 0, 60); }
  else if (name === 'missile') { burst(1.1, .5 * n, 'bandpass', 500, 2600, .8, pan); burst(.35, .5 * n, 'lowpass', 500, 120, 1, pan); }
  else if (name === 'boom') { burst(1.7, 1.0 * n, 'lowpass', 1200, 60, .7, pan); burst(.25, .6 * n, 'highpass', 1200, 500, .5, pan); tone(90, .8, .6 * n, 'sine', 0, 28); }
  else if (name === 'knall') { burst(.5, .75 * n, 'lowpass', 900, 70, .7, pan); tone(74, .32, .55 * n, 'sine', 0, 34); tone(66, .4, .45 * n, 'sine', .11, 30); } // Überschallknall: zwei Stösse, Bug und Heck
  else if (name === 'flare') burst(.28, .25 * n, 'highpass', 3500, 1500, .6, pan);
  else if (name === 'hit') tone(1900, .045, .12, 'square');
  else if (name === 'hurt') { burst(.13, .55, 'bandpass', 900, 250, 1.2, pan); tone(200, .1, .2, 'square', 0, 90); }
  else if (name === 'kill') { tone(660, .12, .16, 'triangle'); tone(990, .22, .16, 'triangle', .1); }
  else if (name === 'roll') burst(.6, .3, 'bandpass', 500, 1700, 1.2);
  else if (name === 'fly') burst(.8, .55 * n, 'bandpass', 1700, 350, .9, pan);
  else if (name === 'click') tone(520, .05, .08, 'triangle');
  else if (name === 'spawn') tone(330, .35, .12, 'triangle', 0, 660);
  else if (name === 'end') [523, 659, 784].forEach((f, i) => tone(f, .4, .16, 'triangle', i * .14));
}
