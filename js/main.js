// Skybreaker – Hauptschleife, Menü, Anzeige
import * as THREE from './three.js';
import { MAPS } from './maps.js';
import { Pilots, TASKS, SECRET } from './pilot.js';
import { buildWorld, ground, terrain, mapImage, SIZE, EDGE, CEIL } from './world.js';
import { newJet, step, SPEC } from './flight.js';
import { Game, W, TYPES } from './combat.js';
import { Session } from './session.js';
import * as audio from './audio.js';
import { TIMES } from './atmo.js';
import { Post } from './post.js';
import { CombatView } from './view.js';
import { Overlay } from './hud.js';
import { JetModel } from './jet.js';
import { MACH1 } from './cone.js';
import { Particles, Wind } from './fx.js';
import * as input from './input.js';
import { help } from './aim.js';
import { available, onClaude, framed } from './net.js';
import { _t, lang, setLang } from './lang.js';
const codeOnly = () => onClaude() || framed(); // eingebettet (claude.ai, itch.io) führt der Link nicht hierher
const TEAM = [_t('Rot'), _t('Blau')];

const $ = id => document.getElementById(id), root = document.documentElement;
const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch { $('load').textContent = _t('Dieser Browser kann kein WebGL anzeigen. Schalte die Hardwarebeschleunigung ein oder nimm einen anderen Browser.'); throw new Error('WebGL fehlt'); }
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(66, 1, 1, 26000);
const world = buildWorld(scene, renderer, false), fx = new Particles(scene), wind = new Wind(scene), view = new CombatView(scene), over = new Overlay($('over'));

/* ---------- Einstellungen ---------- */
const store = { get: () => { try { return JSON.parse(localStorage.skybreaker || '{}'); } catch { return {}; } }, set: v => { try { localStorage.skybreaker = JSON.stringify(v); } catch { /* egal */ } } };
const pref = Object.assign({ diff: 'mittel', bots: 5, name: 'Pilot', color: 0xff5a3c, type: 'sturm', play: 'solo', map: 'inseln', muted: false }, store.get().pref); if (!Object.hasOwn(TYPES, pref.type)) pref.type = 'sturm'; if (!Object.hasOwn(MAPS, pref.map)) pref.map = 'inseln';
const pilots = new Pilots(); await pilots.restore(); await pilots.verify(); if (pilots.me) { pref.name = pilots.me.name; if (pilots.me.color !== null) pref.color = pilots.me.color; if (pilots.me.type && Object.hasOwn(TYPES, pilots.me.type)) pref.type = pilots.me.type; } if (!pilots.has(pref.type)) pref.type = 'sturm';
for (const _ of world.stageOf(pref.map)) await new Promise(r => setTimeout(r)); // erste Karte, in Häppchen
let model = new JetModel(scene, pref.color, pref.type);
Object.assign(input.opts, store.get().opts); $('invert').checked = input.opts.invert; $('sens').value = input.opts.sens;
$('fine').checked = pref.fine ?? !input.isTouch; world.setDetail($('fine').checked); const post = new Post(renderer), calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let blurOff = false;
post.blur = $('blur').checked = pref.blur ?? !(input.isTouch || calm); $('blur').onchange = () => { post.blur = pref.blur = $('blur').checked; blurOff = false; save(); };
post.set(pref.look ?? (input.isTouch ? 'aus' : 'kraftig')); for (const e of document.querySelectorAll('[name=look]')) { e.checked = e.value === post.look; e.onchange = () => { pref.look = e.value; post.set(e.value); save(); }; }
if (!TIMES[pref.time]) pref.time = 'abend'; world.setTime(pref.time); for (const e of document.querySelectorAll('[name=time]')) { e.checked = e.value === pref.time; e.onchange = () => { pref.time = e.value; world.setTime(e.value); save(); }; }
post.rays.on = $('rays').checked = pref.rays ?? !input.isTouch; let raysOff = false; $('rays').onchange = () => { post.rays.on = pref.rays = $('rays').checked; raysOff = false; save(); };
$('aid').checked = pref.aid ?? true; $('aid').onchange = () => { pref.aid = $('aid').checked; save(); };
$('refl').checked = pref.refl ?? !input.isTouch; world.setProbe($('refl').checked); let reflOff = false; $('refl').onchange = () => { pref.refl = $('refl').checked; reflOff = false; world.setProbe(pref.refl); save(); };
$('vol').checked = pref.vol ?? !input.isTouch; world.setClouds($('vol').checked); let fineOff = false, volOff = false; // Handy: standardmässig aus
$('vol').onchange = () => { pref.vol = $('vol').checked; volOff = false; world.setClouds(pref.vol); save(); };
$('fine').onchange = () => { pref.fine = $('fine').checked; fineOff = false; world.setDetail(pref.fine); save(); };
const save = () => { input.opts.invert = $('invert').checked; input.opts.sens = +$('sens').value; store.set({ opts: input.opts, pref }); };
for (const k of ['diff', 'bots']) for (const e of document.querySelectorAll(`[name=${k}]`)) { e.checked = e.value === String(pref[k]); e.onchange = () => { pref[k] = k === 'bots' ? +e.value : e.value; save(); }; }
$('invert').onchange = $('sens').oninput = save;

/* ---------- Bildgrösse und automatische Auflösung ---------- */
let ratio = Math.min(devicePixelRatio || 1, 1.75), slow = 0, fast = 0;
function resize() { if (window.visualViewport?.scale > 1.01) return; /* gezoomte Seite meldet falsche Masse */ const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); over.resize(); }
addEventListener('resize', resize); resize();
function tuneQuality(ms) { // zu langsam: weniger Pixel; dauerhaft flüssig: langsam zurück
  if (ms > 21) { slow++; fast = 0; } else { fast++; slow = Math.max(0, slow - 1); }
  if (slow > 45 && ratio < .85 && $('vol').checked && !volOff) { volOff = true; world.setClouds(false); slow = 0; } // zuerst die teuren Wolken aus
  else if (slow > 45 && ratio < .85 && post.rays.on && !raysOff) { raysOff = true; post.rays.on = false; slow = 0; }
  else if (slow > 45 && ratio < .85 && $('refl').checked && !reflOff) { reflOff = true; world.setProbe(false); slow = 0; }
  else if (slow > 45 && ratio < .85 && post.blur && !blurOff) { blurOff = true; post.blur = false; slow = 0; }
  else if (slow > 45 && ratio < .8 && $('fine').checked && !fineOff) { fineOff = true; world.setDetail(false); slow = 0; } // ruckelt es weiter, feine Oberflächen für diese Sitzung aus
  else if (slow > 45 && ratio > .6) { ratio = Math.max(.6, ratio * .85); slow = 0; resize(); }
  else if (fast > 900 && ratio < Math.min(devicePixelRatio || 1, 1.75)) { ratio = Math.min(ratio * 1.12, devicePixelRatio, 1.75); fast = 0; resize(); }
}

/* ---------- Spielzustand ---------- */
const menuJet = () => { if (CEIL < 1000) { const j = newJet(0, 560, 1300, .3); j.free = true; return j; } /* über der Stadt kreisen */ let y = 0; for (let t = 0; t < 1500; t += 40) y = Math.max(y, ground(1100 - Math.sin(.6) * t, 3300 - Math.cos(.6) * t)); return newJet(1100, Math.max(420, y + 200), 3300, .6); };
let mode = 'menu', jet = menuJet(), shake = 0, time = 0;
const camPos = new THREE.Vector3(), camQ = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), m4 = new THREE.Matrix4(); let camBack = 22, fov = 66;
function snapCamera() { camQ.copy(jet.q); camBack = 22; }
function setMode(m) {
  mode = m; root.dataset.mode = m; const pause = m === 'pause'; $('menu').hidden = m !== 'menu' && !pause; $('end').hidden = m !== 'end'; $('hud').hidden = m !== 'fly';
  $('hangar').hidden = pause || !pilots.me; if (m === 'menu') drawJets(); $('pauseBox').hidden = !pause; $('quit').textContent = net ? _t('Raum verlassen') : _t('Zum Menü'); $('pauseHint').textContent = net ? _t('Online läuft die Runde weiter.') : ''; if (m === 'menu' || m === 'end') over.clear(); if (m !== 'fly') audio.engine(null, 0);
}
let net = null; // Online-Raum, sonst null
let game = null, me = null, rolling = 0; const models = new Map();
function clearGame() { for (const [f, m] of models) if (m !== model) m.dispose(); models.clear(); game = me = null; $('feed').textContent = ''; }
function launchGame(o) {
  clearGame(); model.clearTrails(); note = ''; earned = []; pilots.run = 0; over.hurt.length = 0;
  const kick = []; let ready = false; // Ereignisse aus dem Aufbau erst danach verarbeiten
  const g = new Game({ name: pref.name, color: pref.color, type: pref.type, onEvent: (t, e) => ready ? onEvent(t, e) : kick.push([t, e]), assist: .075, ...o });
  game = g; me = g.me; jet = me.jet; ready = true; for (const [t, e] of kick) onEvent(t, e);
  model.visible = true; snapCamera(); $('hud').classList.toggle('peace', !g.combat); $('hud').classList.toggle('teams', g.teams); boardKey = ''; $('mis').replaceChildren(...Array.from({ length: me.maxMissiles }, () => document.createElement('b')));
  $('end').hidden = true; input.capture(); setMode('fly'); return g;
}
const newGame = combat => { audio.unlock(); const go = () => launchGame({ bots: pref.bots, diff: pref.diff, combat }); if (world.id === pref.map && !loading) go(); else loadMap(pref.map).then(go); };
function resume() { save(); audio.unlock(); input.capture(); setMode('fly'); }
function toMenu() { input.release(); clearGame(); jet = menuJet(); model.clearTrails(); model.visible = true; setMode('menu'); }

/* ---------- Karte wechseln ---------- */
let loading = null, wanted = pref.map;
function loadMap(id) {
  wanted = id; if (loading || world.id === id) return loading || Promise.resolve();
  if (mode !== 'menu') toMenu(); $('load').hidden = false;
  const next = new MessageChannel(), rest = () => new Promise(r => { next.port1.onmessage = r; next.port2.postMessage(0); }); // läuft auch im Hintergrund weiter
  return loading = (async () => {
    while (world.id !== wanted) { $('load').textContent = _t('Karte «{0}» wird gebaut …', MAPS[wanted].name); await new Promise(r => setTimeout(r, 40)); for (const _ of world.stageOf(wanted)) await rest(); }
    map = mapImage(); jet = menuJet(); snapCamera(); model.clearTrails(); $('load').hidden = true; loading = null; next.port1.close(); lobbyKey = '';
  })();
}
for (const [name, set] of [['map', id => { pref.map = id; save(); loadMap(id); }], ['nmap', id => { if (net?.isHost && !loading) { net.cfg = { ...net.cfg, map: id }; loadMap(id); } }]]) {
  $(name + 's').replaceChildren(...Object.entries(MAPS).map(([id, m]) => { const l = document.createElement('label'), r = document.createElement('input'); r.type = 'radio'; r.name = name; r.value = id; r.checked = id === pref.map; r.onchange = () => set(id); l.append(r, m.name); return l; }));
}

/* ---------- Pilot: Name, Jet, Farbe ---------- */
function paintJet() { if (model.type !== pref.type) { model.dispose(); model = new JetModel(scene, pref.color, pref.type); } model.setColor(pref.color); }
const COLORS = [0xff5a3c, 0xffc83d, 0x59d67a, 0x3fb7ff, 0x5a6cff, 0xb77bff, 0xff7ac0, 0xf4f1ee, 0x2f2a3c];
$('colors').replaceChildren(...COLORS.map((c, i) => { const l = document.createElement('label'), r = document.createElement('input'); r.type = 'radio'; r.name = 'color'; r.checked = pref.color === c; r.ariaLabel = [_t('Rot'), _t('Gelb'), _t('Grün'), _t('Hellblau'), _t('Blau'), _t('Violett'), 'Pink', _t('Weiss'), _t('Schwarz')][i]; l.style.background = '#' + c.toString(16).padStart(6, '0'); r.onchange = () => setColor(c); l.append(r); return l; }));
const hex = c => '#' + c.toString(16).padStart(6, '0'); $('anyColor').value = hex(pref.color); $('anyColor').oninput = () => setColor(parseInt($('anyColor').value.slice(1), 16));
function setColor(c) { pref.color = c; if (pilots.me) { pilots.me.color = c; pilots.save(); } $('anyColor').value = hex(c); [...$('colors').children].forEach((l, i) => { l.firstChild.checked = COLORS[i] === c; }); paintJet(); save(); }
const ABOUT = { pfeil: _t('leicht, schnell und wendig, aber dünn gepanzert'), sturm: _t('ausgeglichen, gut für den Anfang'), amboss: _t('langsam und träge, dafür extrem zäh'), wespe: _t('schneller und zäher als die F-16'), taifun: _t('in allem besser als die F/A-18'), koloss: _t('schwer gepanzert, acht Raketen'), blitz: _t('Tarnkappenjet: schnell, wendig und zäh'), euro: _t('der Eurofighter, extrem wendig mit Deltaflügel'), licht: _t('zäher Tarnkappenjet mit einem Riesentriebwerk'), frost: _t('der beste Jet für den Kurvenkampf'), amsel: _t('der schnellste von allen, hängt sogar Raketen ab, wendet aber schlecht'), nacht: _t('kantiger Tarnkappenjet, dreht am engsten, nur für den Admin'), spinne: _t('seltener Prototyp, schnell und wendig, nur für den Admin'), schatten: _t('Tarnkappen-Nurflügler, nur für den Admin') };
function pickJet(t) { pref.type = t; pilots.me.type = t; pilots.save(); paintJet(); save(); drawJets(); }
const bar = q => { const li = document.createElement('li'), t = document.createElement('span'), n = document.createElement('b'), i = document.createElement('i'); if (q.done) li.className = 'done'; t.textContent = q.text; n.textContent = q.done ? _t('geschafft') : `${q.now} / ${q.goal}${q.unit ? ' ' + q.unit : ''}`; i.style.setProperty('--p', q.now / q.goal); li.append(t, n, i); return li; };
function drawJets() {
  if (!pilots.me) return;
  $('jets').replaceChildren(...Object.keys(TYPES).filter(t => !SECRET.includes(t) || pilots.admin).map(t => {
    const l = document.createElement('label'), r = document.createElement('input'), b = document.createElement('b'), d = document.createElement('span'), own = pilots.has(t); r.type = 'radio'; r.name = 'type'; r.value = t; r.checked = t === pref.type; r.disabled = !own; r.onchange = () => { pickJet(t); audio.unlock(); audio.play('click'); };
    b.textContent = TYPES[t].name; d.textContent = own ? _t('{0} Raketen', TYPES[t].missiles) : _t('Aufgaben {0}/3', pilots.progress(t).filter(q => q.done).length); l.title = ABOUT[t]; if (!own) l.className = 'shut'; l.append(r, b, d); return l; }));
  $('about').textContent = `${TYPES[pref.type].name}: ${ABOUT[pref.type]}.`;
  const n = pilots.next; $('nextJet').textContent = n ? _t('Aufgaben für den Jet «{0}»', TYPES[n].name) : _t('Alle Jets freigeschaltet'); $('nextTasks').replaceChildren(...(n ? pilots.progress(n).map(bar) : []));
  $('allTasks').replaceChildren(...Object.keys(TASKS).filter(t => t !== n).flatMap(t => { const h = document.createElement('h3'), u = document.createElement('ul'); h.textContent = pilots.has(t) ? _t('{0}, freigeschaltet', TYPES[t].name) : TYPES[t].name; u.className = 'tasks'; u.append(...pilots.progress(t).map(bar)); return [h, u]; }));
}

/* ---------- Sprache ---------- */
for (const b of document.querySelectorAll('.lang')) { b.textContent = lang === 'de' ? 'English' : 'Deutsch'; b.lang = lang === 'de' ? 'en' : 'de'; b.onclick = () => { if (setLang(b.lang)) location.reload(); else location.search = '?lang=' + b.lang; }; }
if (framed()) $('keep').textContent = _t('Lass Skybreaker offen, bis alle da sind. Am Handy: Code verschicken und gleich hierher zurückkommen.');

/* ---------- Anmelden ---------- */
const loginErr = t => { $('loginErr').textContent = t || ''; };
function showPilot() {
  const p = pilots.me; $('login').hidden = !!p; $('hangar').hidden = !p || mode === 'pause'; root.classList.toggle('out', !p);
  $('saved').textContent = pilots.place; if (p) { $('who').textContent = p.name; pref.name = p.name; if (p.color !== null && p.color !== pref.color) setColor(p.color); if (p.type && Object.hasOwn(TYPES, p.type)) pref.type = p.type; if (!pilots.has(pref.type)) pref.type = 'sturm'; paintJet(); save(); drawJets(); return; }
  $('pilots').replaceChildren(...pilots.list.map(q => { const b = document.createElement('button'); b.className = 'big alt'; b.textContent = q.name; b.onclick = async () => { pilots.enter(q.id); await pilots.verify(); showPilot(); }; return b; })); $('known').hidden = !pilots.list.length; if (!pilots.list.length && pref.name !== 'Pilot') $('newName').value = pref.name;
}
const signIn = async f => { try { f(); try { navigator.storage?.persist?.().catch(() => {}); } catch { /* egal */ } // Browser bitten, den Stand nicht wegzuräumen
  await pilots.verify(); loginErr(''); $('newName').value = $('oldCode').value = ''; audio.unlock(); showPilot(); } catch (e) { loginErr(e.message); } };
$('signUp').onclick = () => signIn(() => pilots.create($('newName').value)); $('newName').onkeydown = e => { if (e.key === 'Enter') $('signUp').click(); };
$('redeem').onclick = () => signIn(() => pilots.redeem($('oldCode').value)); $('signOut').onclick = () => { if (!net) { pilots.leave(); showPilot(); } };
$('adminGo').onclick = async () => { try { await pilots.unlock($('adminCode').value); $('adminCode').value = ''; $('adminMsg').textContent = _t('Alle Jets sind frei, auch die geheimen.'); pickJet('schatten'); audio.unlock(); audio.play('kill'); } catch (e) { $('adminMsg').textContent = e.message; } };
$('takeCode').onclick = async () => { const c = pilots.code(); try { await navigator.clipboard.writeText(c); $('takeCode').textContent = _t('Kopiert'); } catch { $('codeText').hidden = false; $('codeText').value = c; $('codeText').select(); $('takeCode').textContent = _t('Bitte selbst kopieren'); } setTimeout(() => $('takeCode').textContent = _t('Piloten-Code kopieren'), 2500); };

/* ---------- Flugbuch und Aufgaben ---------- */
let earned = [];
function logbook(change) { for (const x of pilots.note(change)) { const t = x.jet ? _t('Neuer Jet: {0}!', TYPES[x.jet].name) : _t('Aufgabe geschafft: {0}', x.text); earned.push(t); say(t, 4); audio.play('kill'); } }
setInterval(() => { if (pilots.dirty) pilots.save(); }, 2000); addEventListener('pagehide', () => pilots.dirty && pilots.save()); document.addEventListener('visibilitychange', () => document.hidden && pilots.dirty && pilots.save());
pilots.cloud(async () => { await pilots.verify(); if (mode === 'menu') showPilot(); });
for (const e of document.querySelectorAll('[name=play]')) { e.checked = e.value === pref.play; e.onchange = () => { pref.play = e.value; save(); showPlay(); }; }
function showPlay() { $('solo').hidden = pref.play !== 'solo'; $('online').hidden = pref.play !== 'online'; }

/* ---------- Online-Raum ---------- */
let busy = false, lobbyKey = '';
const fail = t => { $('netErr').textContent = t || ''; };
const keepRoom = s => { try { if (s && !s.open && !onClaude()) sessionStorage.setItem('sky-room', JSON.stringify({ code: s.code, host: s.isHost, t: Date.now() })); else sessionStorage.removeItem('sky-room'); } catch { /* ohne Speicher geht es auch */ } };
async function openRoom(code, back, open) {
  if (busy || !pilots.me) return; busy = true; audio.unlock(); fail(''); $('create').disabled = $('join').disabled = $('fight').disabled = true; $('netErr').textContent = open ? _t('Gegner werden gesucht …') : code ? _t('Raum wird gesucht …') : _t('Raum wird erstellt …');
  if (await outdated(code)) return; // veraltete Seite: neu laden und dann selbst weitermachen
  $('stopJoin').hidden = !code; const s = new Session(pref, { map: id => { if (world.id === id && !loading) return true; loadMap(id); return false; }, round: c => { const g = launchGame({ id: s.uid, team: s.team, teams: c.mode === 'team', bots: 0 }); if (s.open) say(s.humans > 1 ? _t('{0} Spieler online', s.humans) : _t('Du bist der Erste. Bots kämpfen mit, bis jemand kommt.'), 5); return g; }, again: () => { if (busy || net !== s) return; s.leave(); net = null; openRoom(null, false, true); }, lobby: () => s === net && drawLobby(), note: t => { if (mode === 'fly') say(t, 2.5); }, wait: () => { if (busy) fail(_t('Raum {0}: Der Host antwortet noch nicht. Er muss Skybreaker offen auf dem Bildschirm haben. Sobald er da ist, bist du drin.', s.code)); } });
  s.cfg.map = world.id || pref.map; try { if (open) { net = s; await s.quick(); } else if (back) { net = s; await s.restore(code); } else if (code) { net = s; await s.join(code); } else { await s.create(); net = s; } fail(''); keepRoom(s); } catch (e) { s.leave(); if (net === s) net = null; if (mode === 'fly') toMenu(); fail(e.message); }
  $('stopJoin').hidden = true; busy = false; $('create').disabled = $('join').disabled = $('fight').disabled = false; lobbyKey = ''; drawLobby();
}
function leaveRoom() { keepRoom(null); net?.leave(); net = null; lobbyKey = ''; drawLobby(); toMenu(); loadMap(pref.map); }
$('stopJoin').onclick = () => net?.leave();
/** Handys behalten eine offene Seite tagelang. Gibt es eine neuere Fassung, frisch laden, sonst passen die Spieler nicht zusammen */
async function outdated(code) {
  if (onClaude()) return false; try {
    const mine = document.querySelector('meta[name=build]').content, t = await Promise.race([fetch(location.pathname, { cache: 'no-store' }).then(r => r.ok ? r.text() : ''), new Promise(r => setTimeout(r, 2500, ''))]), now = /name="build" content="(\d+)"/.exec(t)?.[1];
    if (!now || +now <= +mine || sessionStorage.skyBuild === now) return false; sessionStorage.skyBuild = now; if (code) sessionStorage.setItem('sky-room', JSON.stringify({ code, join: true, t: Date.now() })); if (pilots.dirty) pilots.save();
    await Promise.all([location.href.split('#')[0], ...performance.getEntriesByType('resource').map(r => r.name).filter(n => /\/js\/[a-z]+\.js$/.test(n))].map(u => fetch(u, { cache: 'reload' }))); location.reload(); return true;
  } catch { return false; }
}
$('fight').onclick = () => openRoom(null, false, true); $('create').onclick = () => openRoom(null); $('join').onclick = () => { const c = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 4) return fail(_t('Der Code hat vier Zeichen.')); openRoom(c); };
$('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); }; $('leave').onclick = leaveRoom;
$('copy').onclick = async () => { const link = codeOnly() ? net.code : location.href.split('#')[0] + '#' + net.code; try { await navigator.clipboard.writeText(link); $('copy').textContent = _t('Kopiert'); } catch { $('copy').textContent = _t('Bitte abtippen'); } setTimeout(() => $('copy').textContent = copyText(), 1800); };
const copyText = () => codeOnly() ? _t('Code kopieren') : _t('Link kopieren'); $('copy').textContent = copyText();
$('swap').onclick = () => { net.team = 1 - net.team; if (me) me.team = net.team; };
$('startNet').onclick = () => { if (loading) return; audio.unlock(); net.startRound(); };
for (const k of ['mode', 'fill', 'ndiff']) for (const e of document.querySelectorAll(`[name=${k}]`)) e.onchange = () => { if (net?.isHost) net.cfg = { ...net.cfg, [k === 'ndiff' ? 'diff' : k]: k === 'fill' ? +e.value : e.value }; };
let seen = null;
function drawLobby() {
  if (net?.open && mode === 'end') put($('nextIn'), _t('Nächste Runde in {0} s', net.pause));
  const c = net?.cfg, list = net ? net.roster() : [], key = net && !busy ? JSON.stringify([list, c.mode, c.fill, c.diff, c.ph, c.map, net.isHost, net.trouble, net.link?.via]) : 'aus' + busy; if (key === lobbyKey) return; lobbyKey = key;
  const inRoom = !!net && !busy; $('gate').hidden = inRoom; $('lobby').hidden = !inRoom; $('modeRow').hidden = $('tasksBox').hidden = $('mapRow').hidden = $('signOut').hidden = inRoom; for (const b of document.querySelectorAll('.lang')) b.hidden = inRoom; if (!inRoom) return; $('lobby').classList.toggle('open', !!net.open); if (seen !== net) { seen = net; requestAnimationFrame(() => $('lobby').scrollIntoView({ block: 'start' })); } // zeigen, dass man drin ist
  $('roomCode').textContent = net.code; $('players').replaceChildren(...list.map(p => { const li = document.createElement('li'), dot = document.createElement('i'); dot.style.background = hex(p.color); li.append(dot, `${p.name}${p.me ? _t(' (du)') : ''}, ${TYPES[p.type].name}${c.mode === 'team' ? ', Team ' + TEAM[p.team] : ''}${p.host ? ', Host' : ''}${p.away ? _t(', gerade weg') : ''}`); return li; }));
  for (const [k, v] of [['mode', c.mode], ['fill', c.fill], ['ndiff', c.diff], ['nmap', c.map]]) for (const e of document.querySelectorAll(`[name=${k}]`)) { e.checked = e.value === String(v); e.disabled = !net.isHost || k === 'nmap' && c.ph === 'play'; }
  $('swap').hidden = c.mode !== 'team' || c.ph === 'play'; $('swap').textContent = _t('Zu Team {0} wechseln', TEAM[1 - net.team]); $('startNet').hidden = !net.isHost; $('waitNet').hidden = net.isHost && !net.open; $('waitNet').textContent = net.trouble ? _t('Verbindung unterbrochen, wird wiederhergestellt …') : net.open ? _t('Gleich geht es los …') : _t('Der Host startet die Runde.');
  $('again').hidden = !net.isHost || !!net.open; $('via').textContent = net.link?.via || '';
}
available().then(a => { $('net').textContent = a.text; $('net').className = a.ok ? 'ok' : 'no'; if (a.out) { const l = document.createElement('a'); l.href = 'https://play-skybreaker.github.io/skybreaker/'; l.target = '_blank'; l.rel = 'noopener'; l.textContent = _t('Ohne Konto online spielen'); l.style.cssText = 'display:block;margin-top:8px;color:#ffc98a'; $('net').append(l); } if (!a.ok) $('create').disabled = $('join').disabled = $('fight').disabled = true; });
{ const h = location.hash.slice(1).toUpperCase(); if (/^[A-Z0-9]{4}$/.test(h)) { $('code').value = h; pref.play = 'online'; for (const e of document.querySelectorAll('[name=play]')) e.checked = e.value === 'online'; } }
{ // Seite wurde neu geladen, während man in einem Raum war
  let k = null; try { k = JSON.parse(sessionStorage.getItem('sky-room')); } catch { /* nichts gemerkt */ }
  if (k && !onClaude() && /^[A-Z0-9]{4}$/.test(k.code) && Date.now() - k.t < 9e5 && (location.hash.length < 5 || location.hash.slice(1).toUpperCase() === k.code)) { pref.play = 'online'; for (const e of document.querySelectorAll('[name=play]')) e.checked = e.value === 'online'; $('code').value = k.code; openRoom(k.code, !k.join && k.host); }
}
showPlay(); addEventListener('pagehide', () => net?.leave()); addEventListener('pageshow', e => { if (e.persisted && net?.closed) location.reload(); });
let hidAt = 0; const awake = () => { if (hidAt && performance.now() - hidAt > 6000) net?.link?.wake?.(); if (hidAt && performance.now() - hidAt > 60000 && !net && !busy && mode === 'menu') outdated(); hidAt = 0; };
document.addEventListener('visibilitychange', () => { if (document.hidden) hidAt = performance.now(); else awake(); }); addEventListener('online', () => net?.link?.wake?.());
let lock = null; const stayOn = async () => { try { if (net && !document.hidden && (!lock || lock.released)) lock = await navigator.wakeLock?.request('screen'); else if (!net && lock) { lock.release(); lock = null; } } catch { /* Handy erlaubt es gerade nicht */ } }; setInterval(stayOn, 4000); // Bildschirm im Raum anlassen
setInterval(() => { if (net && !busy && !net.closed) keepRoom(net); }, 20000);

$('go').onclick = () => newGame(true); $('free').onclick = () => newGame(false); $('resume').onclick = resume; $('quit').onclick = () => net ? leaveRoom() : toMenu();
$('again').onclick = () => net ? $('startNet').click() : newGame(true); $('toMenu').onclick = () => net?.open ? leaveRoom() : toMenu();
const drawMute = () => { $('mute').setAttribute('aria-pressed', audio.isMuted()); $('mute').textContent = audio.isMuted() ? _t('Ton aus') : _t('Ton an'); };
const toggleMute = () => { audio.unlock(); audio.setMuted(!audio.isMuted()); pref.muted = audio.isMuted(); save(); drawMute(); }; $('mute').onclick = e => { toggleMute(); e.currentTarget.blur(); };
audio.setMuted(!!pref.muted); drawMute(); addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat && !e.target.matches?.('input')) toggleMute(); });
input.init(fromLock => { if (mode === 'fly') { input.release(); setMode('pause'); } else if (mode === 'pause' && !fromLock) resume(); });
document.addEventListener('visibilitychange', () => { net?.setAway(document.hidden); if (document.hidden && mode === 'fly') { input.release(); setMode('pause'); } });
if (input.isTouch) root.classList.add('touch'); $('upright').onclick = () => root.classList.add('upright');
input.initTouch($('pad'), $('knob'), [[$('tBurn'), 'burn'], [$('tBrake'), 'brake'], [$('tRoll'), 'roll'], [$('tFire'), 'fire'], [$('tMis'), 'missile'], [$('tFlare'), 'flare']]);
$('tPause').onclick = () => { if (mode === 'fly') setMode('pause'); };

/* ---------- Ereignisse aus dem Kampf ---------- */
const HOW = { kanone: _t('Kanone'), rakete: _t('Rakete'), ramme: _t('Zusammenstoss'), boden: _t('Absturz') }, ZERO = new THREE.Vector3(); let note = '', noteT = 0;
const say = (t, s = 1.8) => { note = t; noteT = s; };
const side = new THREE.Vector3();
function sound(name, pos) { side.copy(pos).sub(camera.position); const d = side.length(), x = side.dot(v.set(1, 0, 0).applyQuaternion(camera.quaternion)) / (d || 1); audio.play(name, Math.min(1, 260 / (d + 160)) * Math.max(0, 1 - d / 2600), x * .8); }
function onEvent(type, e) {
  if (type === 'add') { const mine = e.f === me; models.set(e.f, mine ? model : new JetModel(scene, e.f.color, e.f.type)); if (!mine) { const m = models.get(e.f); m.body.scale.setScalar(1.7); m.visible = false; } return; } // Gegner grösser zeichnen, damit man sie auf Distanz erkennt
  if (type === 'remove') { const m = models.get(e.f); models.delete(e.f); if (m && m !== model) m.dispose(); return; }
  if (type === 'vanish') { const m = models.get(e.f); if (m) m.visible = false; return; }
  if (type === 'shot') e.f === me ? audio.play('gun') : sound('gun', e.pos); else if (type === 'missile') e.f === me ? audio.play('missile') : sound('missile', e.f.jet.pos); else if (type === 'flare') e.f === me ? audio.play('flare') : sound('flare', e.f.jet.pos);
  else if (type === 'boom') sound('boom', e.pos); else if (type === 'kill') { e.to === me ? audio.play('boom') : sound('boom', e.to.jet.pos); if (e.by === me && e.to !== me) audio.play('kill'); } else if (type === 'end') audio.play('end'); else if (type === 'spawn' && e.f === me) audio.play('spawn');
  else if (type === 'hit') { if (e.by === me && e.to !== me) audio.play('hit'); if (e.to === me) audio.play('hurt'); }
  if (game?.combat && me) { // Flugbuch
    if (type === 'kill' && e.to === me) pilots.run = 0;
    else if (type === 'kill' && e.by === me) { const run = ++pilots.run; logbook(s => { s.kills++; if (e.how === 'rakete') s.rockets++; if (world.id === 'stadt') s.city++; s.streak = Math.max(s.streak, run); }); }
    else if (type === 'fooled') logbook(s => { s.fooled++; });
  }
  if (type === 'spawn') { const m = models.get(e.f); if (m) { m.clearTrails(); m.visible = true; } if (e.f === me) { jet = me.jet; snapCamera(); shake = 0; } }
  else if (type === 'shot') { if (e.f === me) shake = Math.max(shake, .05); fx.emit(e.pos, e.f.jet.vel, { life: .05, size: 1.1, end: .3, color: 0xfff0b0 }); }
  else if (type === 'spark') for (let i = 0; i < 4; i++) { w.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(70).add(e.vel); v.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(7).add(e.pos); fx.emit(v, w, { life: .25 + Math.random() * .2, size: 1.3, end: .1, color: i % 2 ? 0xffe08a : 0xff8a3c }); }
  else if (type === 'puff') fx.emit(e.pos, w.set(0, 14, 0), { life: .5, size: 1.5, end: 5, color: 0xd9a58c });
  else if (type === 'boom') fx.explode(e.pos, e.vel, .7);
  else if (type === 'fooled') say(_t('Rakete abgeschüttelt'));
  else if (type === 'hit') {
    if (e.by === me && e.to !== me) over.hit = 1;
    if (e.to === me) { shake = Math.max(shake, e.how === 'kanone' ? .22 : 1); $('hurt').style.opacity = e.how === 'kanone' ? .45 : .9; if (e.by !== me && !over.hurt.some(x => x.from === e.by && x.t > .6)) over.hurt.push({ from: e.by, t: 1.1 }); }
  } else if (type === 'kill') {
    fx.explode(e.to.jet.pos, e.to.jet.vel, 1.5); { const m = models.get(e.to); if (m) m.visible = false; }
    if (e.to === me) { shake = 1.4; me.jet.vel.multiplyScalar(.15); } else if (e.by === me) { over.kill = 1; say(_t('{0} abgeschossen', e.to.name)); }
    if (game?.combat) { const li = document.createElement('li'); li.textContent = e.by ? `${e.by.name}  ›  ${e.to.name}  (${HOW[e.how]})` : _t('{0} ist abgestürzt', e.to.name); if (e.by === me || e.to === me) li.className = 'me'; $('feed').prepend(li); while ($('feed').children.length > 4) $('feed').lastChild.remove(); setTimeout(() => li.remove(), 6000); }
  } else if (type === 'end') finish();
}
function table(el, list) { el.replaceChildren(...list.map(([f, pos, full]) => { const tr = document.createElement('tr'); if (f === me) tr.className = 'me'; else if (game.teams) tr.className = 'team' + f.team; const cells = full ? [pos, f.name, f.kills, f.deaths, f.local && f.shots ? Math.round(f.hits / f.shots * 100) + ' %' : '–'] : [pos, f.name, f.kills]; for (const c of cells) { const td = document.createElement('td'); td.textContent = c; tr.append(td); } return tr; })); }
function finish() {
  input.release(); const r = game.rank(), p = r.indexOf(me) + 1, top = r.filter(f => f.kills === r[0].kills).length;
  const t0 = game.teamKills(0), t1 = game.teamKills(1);
  const won = me.kills > 0 && (game.teams ? me.team === (t0 > t1 ? 0 : 1) && t0 !== t1 : p === 1 && (top === 1 || r[1].deaths !== me.deaths)), bots = r.filter(f => f.isBot).length, hard = (net ? net.cfg.diff : pref.diff) === 'schwer' && bots >= 3;
  logbook(s => { s.rounds++; if (!s.maps.includes(world.id)) s.maps.push(world.id); if (won) { s.wins++; if (hard) s.hard++; } }); pilots.save();
  $('earned').replaceChildren(...earned.map(t => { const li = document.createElement('li'); li.textContent = t; return li; })); earned = [];
  $('result').textContent = game.teams ? (t0 === t1 ? _t('Unentschieden, {0} : {1}', t0, t1) : _t('Team {0} gewinnt {1} : {2}', TEAM[t0 > t1 ? 0 : 1], Math.max(t0, t1), Math.min(t0, t1))) : p === 1 ? (top > 1 && r[1].deaths === me.deaths ? _t('Unentschieden an der Spitze') : _t('Sieg!')) : _t('Platz {0} von {1}', p, r.length); table($('final'), r.map((f, i) => [f, i + 1, true])); $('nextIn').hidden = !net?.open; $('toMenu').textContent = net?.open ? _t('Verlassen') : net ? _t('Zur Lobby') : _t('Zum Menü'); $('again').textContent = net ? _t('Nächste Runde') : _t('Nochmal'); $('again').hidden = !!net && (!net.isHost || !!net.open); setMode('end');
}

/* ---------- Anzeige ---------- */
let map = mapImage(); const radar = $('radar'), rg = radar.getContext('2d'), RS = 168; radar.width = radar.height = RS * 2;
function drawRadar() {
  const c = RS, range = 1700, k = c / range; f0.set(0, 0, -1).applyQuaternion(jet.q); const hd = Math.atan2(f0.x, -f0.z);
  rg.setTransform(1, 0, 0, 1, 0, 0); rg.clearRect(0, 0, c * 2, c * 2); rg.save(); rg.beginPath(); rg.arc(c, c, c - 3, 0, 7); rg.clip();
  rg.fillStyle = 'rgba(38,20,54,.62)'; rg.fillRect(0, 0, c * 2, c * 2);
  rg.translate(c, c); rg.rotate(-hd); rg.scale(k, k); rg.translate(-jet.pos.x, -jet.pos.z);
  rg.globalAlpha = .8; rg.drawImage(map, -SIZE / 2 - 12, -SIZE / 2 - 12, SIZE + 25, SIZE + 25); rg.globalAlpha = 1;
  rg.strokeStyle = '#ff5a3c'; rg.lineWidth = 22; rg.setLineDash([120, 80]); rg.beginPath(); rg.arc(0, 0, EDGE, 0, 7); rg.stroke(); rg.setLineDash([]);
  if (game?.combat) for (const o of game.fighters) if (o !== me && !o.dead && o.jet) { let dx = o.jet.pos.x - jet.pos.x, dz = o.jet.pos.z - jet.pos.z; const l = Math.hypot(dx, dz), m = Math.min(1, (range - 90) / l); rg.globalAlpha = m < 1 ? .55 : 1; rg.fillStyle = o === me.lock ? '#ffc83d' : game.foe(o, me) ? '#ff5a3c' : '#7fd6ff'; rg.beginPath(); rg.arc(jet.pos.x + dx * m, jet.pos.z + dz * m, m < 1 ? 60 : 85, 0, 7); rg.fill(); rg.globalAlpha = 1; }
  if (game) for (const m of game.missiles) if (m.target === me) { rg.fillStyle = '#fff'; rg.beginPath(); rg.arc(m.pos.x, m.pos.z, 50, 0, 7); rg.fill(); }
  rg.restore();
  rg.strokeStyle = 'rgba(255,233,207,.55)'; rg.lineWidth = 3; rg.beginPath(); rg.arc(c, c, c - 3, 0, 7); rg.stroke();
  rg.fillStyle = '#fff'; rg.beginPath(); rg.moveTo(c, c - 15); rg.lineTo(c + 10, c + 11); rg.lineTo(c, c + 5); rg.lineTo(c - 10, c + 11); rg.fill();
}
const f0 = new THREE.Vector3(); let boardKey = '', hudT = 0, fpsN = 0, fpsT = 0;
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
function drawHud(inp, dt) {
  camera.updateMatrixWorld(); // Zielpunkt der Nase
  v.set(0, 0, -900).applyQuaternion(jet.q).add(jet.pos).project(camera);
  const nose = { x: (v.x * .5 + .5) * innerWidth, y: (-v.y * .5 + .5) * innerHeight }; $('nose').style.transform = `translate(${nose.x}px,${nose.y}px)`; $('nose').hidden = $('aim').hidden = me.dead;
  if (game.combat) over.draw(game, camera, nose, time, dt); else over.clear(); noteT -= dt;
  const R = Math.min(innerWidth, innerHeight) * .15; $('aim').style.transform = `translate(${innerWidth / 2 + inp.sx * R}px,${innerHeight / 2 - inp.sy * R}px)`;
  if ((hudT += dt) < .05) return; hudT = 0;
  put($('spd'), String(Math.round(jet.speed * 5 / 10) * 10)); put($('alt'), String(Math.max(0, Math.round(jet.pos.y / 5) * 5)));
  $('en').style.transform = `scaleX(${jet.energy})`; $('energy').classList.toggle('empty', jet.empty);
  let msg = '', cls = '';
  const F = game.combat;
  if (net?.trouble) msg = _t('Verbindung unterbrochen, wird wiederhergestellt …');
  else if (me.dead) msg = me.killer ? _t('Abgeschossen von {0}. Neustart in {1}', me.killer.name, Math.max(1, Math.ceil(me.deadT))) : _t('Abgestürzt. Neustart in {0}', Math.max(1, Math.ceil(me.deadT)));
  else if (me.incoming) { msg = me.flareT ? _t('Rakete! Fassrolle!') : input.isTouch ? _t('Rakete! Täuschkörper!') : _t('Rakete! Taste C!'); cls = 'alarm'; }
  else if (jet.warn) { msg = jet.vel.y < -12 ? _t('Hochziehen') : _t('Ausweichen'); cls = 'alarm'; }
  else if (jet.edge > 0) msg = _t('Kampfgebiet endet. Autopilot dreht um.');
  else if (noteT > 0) msg = note;
  else if (me.protect > 0) msg = _t('Schutz {0}', Math.ceil(me.protect));
  if (F) {
    $('hp').style.transform = `scaleX(${Math.max(0, me.hp) / me.maxHp})`; $('life').classList.toggle('empty', me.hp < me.maxHp * .35);
    $('ht').style.transform = `scaleX(${me.heat})`; $('heat').classList.toggle('empty', me.hot); put($('heatL'), me.hot ? _t('Überhitzt') : _t('Kanone'));
    const s = Math.ceil(game.time); put($('clock'), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); $('clock').classList.toggle('low', s <= 30);
    [...$('mis').children].forEach((e, i) => e.classList.toggle('on', i < me.missiles)); put($('fla'), me.flareT ? _t('Täuschkörper {0} s', Math.ceil(me.flareT)) : _t('Täuschkörper bereit')); $('fla').classList.toggle('off', !!me.flareT);
    if (game.teams) { put($('t0'), `${TEAM[0]} ${game.teamKills(0)}`); put($('t1'), `${TEAM[1]} ${game.teamKills(1)}`); }
    $('tMis').classList.toggle('rdy', me.lockT >= W.lockTime && me.missiles > 0); $('tFlare').classList.toggle('off', !!me.flareT);
    const r = game.rank(), p = r.indexOf(me), rows = r.slice(0, 3).map((f, i) => [f, i + 1]); if (p > 2) rows.push([me, p + 1]); const key = rows.map(([f, i]) => i + f.name + f.kills).join(); if (key !== boardKey) { boardKey = key; table($('board'), rows); }
  }
  put($('msg'), msg); $('msg').className = cls; drawRadar();
}

/* ---------- Ablauf ---------- */
function menuPilot() { // Jet kreist hinter dem Menü über dem Meer
  let top = 0; for (let t = 0; t < 5; t += .5) top = Math.max(top, ground(jet.pos.x + jet.vel.x * t, jet.pos.z + jet.vel.z * t));
  f0.set(0, 0, -1).applyQuaternion(jet.q); return { x: .22, y: Math.max(-.4, Math.min(.6, ((jet.free ? 560 : top + 190) - jet.pos.y) / 160 - f0.y * 2)), sx: 0, sy: 0 };
}
let lowM = 0;
function tick(dt) {
  time += dt; let inp = { x: 0, y: 0, sx: 0, sy: 0 };
  if (mode === 'menu') { inp = menuPilot(); const n = Math.max(1, Math.ceil(dt * 90)); for (let i = 0; i < n; i++) step(jet, inp, dt / n); if (jet.crashed) jet = menuJet(); model.update(jet, time, dt, camera.position); }
  else if (mode === 'fly' || mode === 'pause' && net) {
    if (mode === 'fly') { inp = input.read(dt); if (!input.isTouch && $('aid').checked) help(game, me, inp); } else if (jet.warn) inp.y = 1; net?.apply(dt); const n = Math.ceil(dt * 40); for (let i = 0; i < n && !game.over; i++) { game.step(dt / n, inp); inp.missile = inp.flare = false; }
    jet = me.jet;
    if (mode === 'fly' && !me.dead && jet.pos.y - Math.max(0, ground(jet.pos.x, jet.pos.z, jet.pos.y)) < 40) { lowM += jet.speed * dt; if (lowM > 250) { const m = lowM; lowM = 0; logbook(s => { s.low += m; }); } } // Tiefflug
  }
  if (game) for (const f of game.fighters) {
    const m = models.get(f), j = f.jet; if (!m || !j) continue; if (!f.dead) m.visible = !(f.protect > 0 && Math.sin(time * 28) > .6);
    m.update(j, time, dt, camera.position); if (!f.dead) m.visible = true;
    if (f.dead || mode !== 'fly' && !net) continue;
    const fast = j.speed > MACH1; if (fast && f.fast === false) { sound('knall', j.pos); if (f === me) shake = Math.max(shake, .3); } if (fast || j.speed < MACH1 * .93) f.fast = fast; // Schallmauer
    if (f !== me && !me.dead) { const d = j.pos.distanceTo(me.jet.pos); if (d < 95 && f.passD > 95 && w.copy(j.vel).sub(me.jet.vel).length() > 150) sound('fly', j.pos); f.passD = d; }
    if (j.spray) for (let i = 0; i < 2; i++) { v.set(j.pos.x + (Math.random() - .5) * 9, 1, j.pos.z + (Math.random() - .5) * 9); w.set((Math.random() - .5) * 40, 16 + Math.random() * 26, (Math.random() - .5) * 40).addScaledVector(j.vel, .35); fx.emit(v, w, { life: .7, size: .8, end: 2.6, color: 0xfff0e6, g: 45 }); }
    if (f.hp < f.maxHp * .6 && (f.smokeT -= dt) <= 0) { // Rauch, bei schwerem Schaden mit Feuer
      const bad = f.hp < f.maxHp * .3; f.smokeT = bad ? .035 : .07; v.set((Math.random() - .5) * 2, .4, 5).applyQuaternion(j.q).add(j.pos); w.copy(j.vel).multiplyScalar(.25);
      fx.emit(v, w, { life: bad ? 1.3 : .9, size: 1.1, end: bad ? 6 : 4, color: bad ? 0x3a2c40 : 0x8b7a90, drag: 1.5, g: -5 }); if (bad) fx.emit(v, j.vel, { life: .16, size: 1.8, end: .4, color: 0xff8a3c });
    }
  }
  view.update(game, time, dt, camera.position); $('hurt').style.opacity = Math.max(0, $('hurt').style.opacity - dt * 1.8);
  fx.update(dt); updateCamera(dt); wind.update(camera.position, jet.vel, mode === 'fly' && !me.dead ? jet.speed : 0); world.update(time, camera.position);
  if (mode === 'fly') { drawHud(inp, dt); audio.engine(me, dt); if (jet.rollT && !rolling) audio.play('roll'); rolling = jet.rollT; }
  $('cloud').style.opacity = (world.inCloud(camera.position) * .92).toFixed(2);
}
function updateCamera(dt) {
  const e = r => 1 - Math.exp(-r * dt);
  if (mode === 'menu') {
    const a = time * .10 + 2.5; v.set(Math.cos(a) * 21, 4.5, Math.sin(a) * 21).add(jet.pos); camera.position.copy(v); camera.up.set(0, 1, 0);
    // Jet rechts neben dem Menü zeigen
    w.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(innerWidth > 760 ? 7.5 : 0).add(jet.pos); if (innerWidth <= 760) w.y -= 5; camera.lookAt(w); fov = 58;
  } else {
    const dead = me.dead; if (!dead) camQ.slerp(jet.q, e(4.8)); // zieht leicht nach
    const push = (jet.speed - me.spec.cruise) / (me.spec.burn - me.spec.cruise);
    camBack += ((dead ? 40 : 22 + push * 5 + (jet.burning ? 3 : 0) - (jet.braking ? 4 : 0)) - camBack) * e(3);
    camera.position.set(0, 6.4, camBack).applyQuaternion(camQ).add(jet.pos);
    const g = Math.max(0, terrain(camera.position.x, camera.position.z)) + 2.5; if (camera.position.y < g) camera.position.y = g;
    camera.quaternion.copy(camQ);
    v.set(0, 0, 1).applyQuaternion(camQ); camera.rotateZ(-jet.sx * .16); // Kamera legt sich leicht mit
    fov += (66 + Math.max(-4, push * 30) - fov) * e(3.5);
    shake = Math.max(0, shake - dt * 1.1); const s = Math.min(shake, 1.4) * 1.3 + Math.max(0, push - .55) * .10 + (jet.spray ? .06 : 0);
    if (s > 0) { camera.position.x += Math.sin(time * 61) * s; camera.position.y += Math.sin(time * 73 + 2) * s; }
  }
  if (Math.abs(camera.fov - fov) > .02) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
function draw(dt) { world.prepare(camera, jet.pos); const fly = mode === 'fly' && !me.dead; post.render(scene, camera, jet.vel, fly ? jet.speed : 0, mode === 'pause' && !net ? 0 : dt, world.clouds); }
let prev = 0;
function frame(now) {
  requestAnimationFrame(frame); const ms = now - prev; prev = now; if (ms > 400 || loading) return;
  if ((mode !== 'pause' || net) && mode !== 'end') { tick(Math.min(.05, ms / 1000)); tuneQuality(ms); }
  fpsN++; if (now - fpsT > 1000) { put($('fps'), Math.round(fpsN * 1000 / (now - fpsT)) + ' FPS'); fpsN = 0; fpsT = now; }
  draw(Math.min(.1, ms / 1000));
}
snapCamera(); setMode('menu'); showPilot(); $('load').hidden = true;
if (!window.SKY_TEST) requestAnimationFrame(frame);
window.skybreaker = { pilots, world, loadMap, showPilot, get loading() { return !!loading; }, get jet() { return jet; }, get mode() { return mode; }, get game() { return game; }, get net() { return net; }, get me() { return me; }, openRoom, tick, newGame, toMenu, audio, scene, camera, renderer, input, post, draw, render: () => draw(1 / 60) };
