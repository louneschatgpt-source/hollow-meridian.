'use strict';
const $ = (s) => document.querySelector(s);
const el = (tag, text, onclick) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (onclick) e.onclick = onclick; return e; };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

let ws, profile, state, room, me = { x: 0, y: 0 }, other = { x: 0, y: 0 }, input = { x: 0, y: 0 };
const chatLog = [], storyLog = [];

// ---------- audio: synthesized ambience, spatial cues ----------
let ac;
function audio() {
  if (ac) return ac.resume();
  ac = new AudioContext();
  for (const f of [55, 55.4, 82.6]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = f; g.gain.value = 0.025; o.connect(g).connect(ac.destination); o.start();
  }
}
function tone(freq, { when = 0, dur = 0.9, pan = 0, vol = 0.18, type = 'sine' } = {}) {
  if (!ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner();
  o.type = type; o.frequency.value = freq; p.pan.value = Math.max(-1, Math.min(1, pan));
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(p).connect(ac.destination); o.start(t); o.stop(t + dur);
}
const BELLS = [392, 523, 659], BELL_NAMES = ['low', 'middle', 'high'];
const bell = (n, when = 0) => tone(BELLS[n], { when, pan: (World.OBJ.bells[n].x - me.x) / 6, dur: 1.2 });
const sfx = {
  gate: () => [65, 98, 130].forEach((f, i) => tone(f, { when: i * 0.15, type: 'sawtooth', vol: 0.08 })),
  splash: () => tone(90, { type: 'triangle', dur: 0.4 }),
  shard: () => [880, 1320, 1760].forEach((f, i) => tone(f, { when: i * 0.1 })),
  wrong: () => tone(70, { type: 'square', vol: 0.08, dur: 0.5 }),
};

// ---------- network with automatic reconnection ----------
const send = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => send({ t: 'hello', token: store.get('token'), name: $('#name').value });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); handlers[m.t]?.(m); };
  ws.onclose = () => { toast('Connection lost. Reconnecting…'); setTimeout(connect, 1500); };
}
setInterval(() => send({ t: 'ping', at: Date.now() }), 3000);

function toMenu() { room = state = null; input = { x: 0, y: 0 }; $('#menu').hidden = false; $('#lobby').hidden = $('#hud').hidden = $('#modal').hidden = true; }
const handlers = {
  welcome(m) { toMenu(); store.set('token', m.token); $('#name').value = m.profile.name; handlers.profile(m); },
  profile(m) {
    profile = m.profile;
    const s = profile.stats;
    $('#profile').replaceChildren(el('p', `Friend code: ${profile.id}`),
      el('p', `Sessions ${s.sessions} · Chapters ${s.chapters} · Shards ${s.shards} · Falls ${s.falls} · Minutes ${Math.round(s.seconds / 60)}`),
      el('p', 'Achievements: ' + (profile.achievements.join(', ') || 'none yet')),
      el('p', 'Endings: ' + (profile.endings.join(', ') || 'none yet')));
    $('#friends').replaceChildren(...profile.friends.map((f) => el('p', `${f.online ? '●' : '○'} ${f.name}`)));
    drawInvites();
  },
  queued() { $('#queued').hidden = false; },
  left: toMenu,
  room(m) {
    room = m;
    $('#queued').hidden = true; $('#menu').hidden = true;
    $('#lobby').hidden = m.started; $('#hud').hidden = !m.started;
    if (!m.started) { state = null; $('#modal').hidden = true; }
    $('#roomCode').textContent = m.code;
    $('#seats').replaceChildren(...m.seats.map((s) => el('p', `${s.name}: ${s.role === 'seer' ? 'the Lantern' : 'the Archivist'}${s.online ? '' : ' (away)'}`)));
    $('#start').disabled = m.seats.length < 2;
    drawInvites();
  },
  invited(m) { modal(el('p', `${m.from} invites you into the dark.`), el('button', 'Join', () => { close(); send({ t: 'join', code: m.code }); }), el('button', 'Not now', close)); },
  state(m) {
    const first = !state;
    state = m;
    const mine = m.p[m.role], theirs = m.p[m.role === 'seer' ? 'archivist' : 'seer'];
    // reconcile local prediction with the server's authority
    if (first || Math.hypot(mine[0] - me.x, mine[1] - me.y) > 1) me = { x: mine[0], y: mine[1] };
    else { const k = input.x || input.y ? 0.04 : 0.25; me.x += (mine[0] - me.x) * k; me.y += (mine[1] - me.y) * k; }
    other.tx = theirs[0]; other.ty = theirs[1];
    if (first) { other.x = theirs[0]; other.y = theirs[1]; }
    $('#role').textContent = `${m.role === 'seer' ? 'Lantern' : 'Archivist'} · shards ${m.shardCount}/3`;
    $('#hintBtn').textContent = `Hint ${m.hints}`;
    $('#paused').hidden = !m.paused;
    if (m.ended && !first && !endShown) showEnd(m.ended);
  },
  warp(m) { me = { x: m.x, y: m.y }; },
  pong(m) { $('#ping').textContent = Date.now() - m.at + ' ms'; },
  toast: (m) => toast(m.text),
  story(m) { storyLog.push(m.text); $('#story').textContent = m.text; clearTimeout(this.st); this.st = setTimeout(() => ($('#story').textContent = ''), 8000); },
  sfx: (m) => sfx[m.name]?.(),
  bell: (m) => bell(m.n),
  chat(m) { chatLog.push(`${m.from}: ${m.text}`); toast(`${m.from}: ${m.text}`); $('#log')?.append(el('div', chatLog.at(-1))); },
  lock() {
    const d = [1, 1, 1, 1], row = el('div'); row.className = 'dials';
    d.forEach((_, i) => { const b = el('button', 1, () => { d[i] = (d[i] % 8) + 1; b.textContent = d[i]; }); row.append(b); });
    modal(el('p', 'Four rings. Tap to turn.'), row, el('button', 'Align', () => { send({ t: 'code', digits: d.join('') }); close(); }), el('button', 'Step back', close));
  },
  melody(m) {
    m.notes.forEach((n, i) => bell(n, i * 0.8));
    modal(el('p', 'The statue sings. Only you can hear it:'), el('h3', m.notes.map((n) => BELL_NAMES[n]).join(' · ')),
      el('p', 'Low bell: north. Middle bell: east. High bell: south.'), el('button', 'Close', close));
  },
  choice() {
    const vote = (c) => () => { send({ t: 'vote', choice: c }); close(); };
    modal(el('p', 'What should become of the Meridian? Neither of you sees the other\'s hand.'),
      el('button', 'Seal it', vote('seal')), el('button', 'Wake it', vote('wake')), el('button', 'Wait', close));
  },
};
let endShown = false;
function showEnd(e) { endShown = true; modal(el('h3', e.title), el('p', e.text), el('button', 'Return', () => { endShown = false; close(); send({ t: 'leave' }); })); }

function drawInvites() {
  $('#inviteList').replaceChildren(...(profile?.friends || []).filter((f) => f.online && room && room.seats.length < 2)
    .map((f) => el('button', 'Invite ' + f.name, () => send({ t: 'invite', id: f.id }))));
}
function toast(text) { $('#toast').textContent = text; clearTimeout(toast.t); toast.t = setTimeout(() => ($('#toast').textContent = ''), 3500); }
function modal(...nodes) { $('#box').replaceChildren(...nodes); $('#modal').hidden = false; }
function close() { $('#modal').hidden = true; }

// ---------- glyphs ----------
const PATHS = {
  eye: 'M4 20Q20 4 36 20Q20 36 4 20ZM20 15a5 5 0 1 0 .1 0', moon: 'M26 5a16 16 0 1 0 0 30a13 15 0 0 1 0-30',
  spiral: 'M20 20q4-4 6 1t-6 8t-10-9t11-13t15 14', key: 'M13 8a7 7 0 1 0 .1 0M13 22V36M13 30h8M13 35h6',
  wave: 'M3 16q8-9 17 0t17 0M3 28q8-9 17 0t17 0', crown: 'M5 32L5 10L14 21L20 6L26 21L35 10V32Z',
  thorn: 'M20 36V4M20 14L9 7M20 22l12-8M20 30L9 23', star: 'M20 4L30 34L4 15H36L10 34Z',
};
function glyph(name) {
  const f = el('figure');
  f.innerHTML = `<svg viewBox="0 0 40 40" fill="none" stroke="#e8c98a" stroke-width="2.5"><path d="${PATHS[name]}"/></svg>`;
  return f;
}
function journal() {
  if (!state) return;
  const nodes = [el('h3', state.role === 'seer' ? 'What the lantern shows' : 'The Archivist\'s codex')];
  if (state.codex) {
    const g = el('div'); g.className = 'grid';
    g.append(...state.codex.map((c) => { const f = glyph(c.glyph); f.append(el('figcaption', c.digit)); return f; }));
    nodes.push(g, el('p', 'Inventory: the codex, ' + state.shardCount + ' echo shard(s).'));
  } else nodes.push(el('p', 'You carry the lantern. It reveals what others cannot see. Signs on walls, true stones, lost shards.'),
    el('p', 'Inventory: the lantern.'));
  nodes.push(...storyLog.slice(-6).map((s) => el('p', s)), el('button', 'Close', close));
  modal(...nodes);
}
function chat() {
  const log = el('div'); log.id = 'log'; log.append(...chatLog.slice(-30).map((t) => el('div', t)));
  const inp = el('input'); inp.placeholder = 'Speak to your partner'; inp.maxLength = 140;
  const go = () => { if (inp.value.trim()) send({ t: 'chat', text: inp.value }); inp.value = ''; };
  inp.onkeydown = (e) => e.key === 'Enter' && go();
  modal(log, inp, el('button', 'Send', go), el('button', 'Close', close));
}

// ---------- controls ----------
let stickId = null;
const stick = $('#stick'), knob = $('#knob');
function setInput(x, y) { input = { x, y }; knob.style.transform = `translate(${x * 44}px,${y * 44}px)`; send({ t: 'input', x, y }); }
function drag(e) {
  const r = stick.getBoundingClientRect();
  let x = (e.clientX - r.x - 64) / 44, y = (e.clientY - r.y - 64) / 44;
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  setInput(x, y);
}
stick.onpointerdown = (e) => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); drag(e); };
stick.onpointermove = (e) => e.pointerId === stickId && drag(e);
stick.onpointerup = stick.onpointercancel = () => { stickId = null; setInput(0, 0); };
const keys = new Set();
const fromKeys = () => setInput(keys.has('ArrowRight') - keys.has('ArrowLeft'), keys.has('ArrowDown') - keys.has('ArrowUp'));
addEventListener('keydown', (e) => { if (!state || e.target.tagName === 'INPUT') return; if (e.key === 'e') send({ t: 'act' }); else if (e.key.startsWith('Arrow') && !e.repeat) { keys.add(e.key); fromKeys(); } });
addEventListener('keyup', (e) => { if (keys.delete(e.key)) fromKeys(); });
addEventListener('blur', () => { keys.clear(); if (state) setInput(0, 0); });
$('#act').onclick = () => send({ t: 'act' });
$('#journalBtn').onclick = journal;
$('#chatBtn').onclick = chat;
document.addEventListener('pointerdown', audio);
document.querySelectorAll('[data-send]').forEach((b) => (b.onclick = () => send({ t: b.dataset.send })));
$('#join').onclick = () => send({ t: 'join', code: $('#code').value });
$('#addFriend').onclick = () => send({ t: 'friend', id: $('#friendId').value });
$('#name').onchange = () => { store.set('name', $('#name').value); ws.close(); };
$('#name').value = store.get('name') || '';

// ---------- rendering: camera, lantern light, fog ----------
const cv = $('#view'), g = cv.getContext('2d'), dark = document.createElement('canvas'), dg = dark.getContext('2d');
let prev = performance.now();
function draw(now) {
  requestAnimationFrame(draw);
  const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = dark.width = Math.round(w * dpr); cv.height = dark.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#05070a'; g.fillRect(0, 0, w, h);
  if (!state) return;
  const role = state.role, O = World.OBJ;
  if (!state.paused) World.move(me, input.x, input.y, dt, role, state);
  other.x += (other.tx - other.x) * Math.min(1, dt * 15); other.y += (other.ty - other.y) * Math.min(1, dt * 15);
  const T = Math.max(34, Math.min(w, h) / 10);
  const cx = w / 2 - me.x * T, cy = h / 2 - me.y * T;
  const X = (x) => cx + x * T, Y = (y) => cy + y * T;
  for (let y = 0; y < World.H; y++) for (let x = 0; x < World.W; x++) {
    const wall = World.solid(x, y, 'archivist', state);
    const water = World.inFlood(x, y);
    g.fillStyle = wall ? '#1d2027' : water ? (state.bridge ? '#4a5358' : '#0a2233') : (x + y) % 2 ? '#39362f' : '#35322c';
    g.fillRect(X(x), Y(y), T + 1, T + 1);
    if (wall) { g.fillStyle = '#343842'; g.fillRect(X(x), Y(y), T + 1, T * 0.22); }
    else { g.strokeStyle = '#0006'; g.strokeRect(X(x), Y(y), T, T); }
    if (state.path?.includes(x + ',' + y)) { g.fillStyle = '#7fe9ff55'; g.fillRect(X(x) + 3, Y(y) + 3, T - 6, T - 6); }
  }
  const disc = (o, r, fill, stroke) => { g.beginPath(); g.arc(X(o.x), Y(o.y), r * T, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); g.lineWidth = 1; } };
  const label = (o, t) => { g.fillStyle = '#d9d2c0'; g.font = `${T * 0.3}px Georgia`; g.textAlign = 'center'; g.fillText(t, X(o.x), Y(o.y) - T * 0.55); };
  [O.plateA, O.plateB].forEach((p) => { disc(p, 0.45, state.stage > 0 ? '#c8923f' : '#57503f', '#e8c98a'); label(p, 'seal'); });
  disc(O.lectern, 0.35, '#6b4a2b'); label(O.lectern, 'lectern');
  disc(O.lever, 0.25, state.bridge ? '#c8923f' : '#888'); label(O.lever, 'lever');
  disc(O.statue, 0.4, '#777f8c'); label(O.statue, 'statue');
  disc(O.circle, 0.6, null, '#8aa8e8'); label(O.circle, 'circle');
  O.bells.forEach((b, i) => { disc(b, 0.3 + (2 - i) * 0.06, '#b08d4a'); label(b, ['north', 'east', 'south'][i] + ' bell'); });
  [O.heartA, O.heartB].forEach((p) => disc(p, 0.45, state.stage === 4 ? '#a8404a' : '#3a2428'));
  if (state.mural) { // four signs, lantern only
    state.mural.forEach((n, i) => { g.save(); g.translate(X(15.5 + i), Y(0)); g.scale(T / 40, T / 40); g.strokeStyle = '#7fe9ff'; g.lineWidth = 3; g.stroke(new Path2D(PATHS[n])); g.restore(); });
  }
  state.shards.forEach((s) => disc(s, 0.14 + Math.sin(now / 250) * 0.03, '#7fe9ff'));
  const hero = (p, r, name) => { disc(p, World.R, r === 'seer' ? '#e8b660' : '#7d9bc4', '#000'); label(p, name); };
  hero(other, role === 'seer' ? 'archivist' : 'seer', 'partner'); hero(me, role, 'you');
  // darkness with light holes
  dg.setTransform(dpr, 0, 0, dpr, 0, 0); dg.globalCompositeOperation = 'source-over';
  dg.clearRect(0, 0, w, h); dg.fillStyle = 'rgba(2,4,8,.93)'; dg.fillRect(0, 0, w, h);
  dg.globalCompositeOperation = 'destination-out';
  const light = (o, r) => { const x = X(o.x), y = Y(o.y), rad = r * T * (1 + Math.sin(now / 170) * 0.015); const gr = dg.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#000c'); gr.addColorStop(1, '#0000'); dg.fillStyle = gr; dg.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  const lantern = role === 'seer';
  light(me, lantern ? 5.5 : 3.8); light(other, lantern ? 2.8 : 4.2);
  state.shards.forEach((s) => light(s, 0.9));
  g.drawImage(dark, 0, 0, w, h);
  for (let i = 0; i < 4; i++) { // drifting fog
    const fx = ((now / (90 + i * 30) + i * 260) % (w + 400)) - 200, fy = h * (0.2 + i * 0.2);
    const gr = g.createRadialGradient(fx, fy, 0, fx, fy, 200);
    gr.addColorStop(0, '#9fb4c80d'); gr.addColorStop(1, '#9fb4c800');
    g.fillStyle = gr; g.fillRect(fx - 200, fy - 200, 400, 400);
  }
}
requestAnimationFrame(draw);
connect();
