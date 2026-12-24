// HTTP static files + lobby: rooms, matchmaking, friends, reconnection, game loop.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { accept } = require('./ws');
const store = require('./store');
const { Game } = require('./game');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const FILES = { '/': 'public/index.html', '/app.js': 'public/app.js', '/style.css': 'public/style.css', '/world.js': 'shared/world.js' };
const HOLD_MS = +process.env.HOLD_MS || 15 * 60 * 1000;

const server = http.createServer((req, res) => {
  const f = FILES[req.url.split('?')[0]];
  if (!f) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
  fs.createReadStream(path.join(ROOT, f)).pipe(res);
});

const rooms = new Map(); // code -> room
const online = new Map(); // profileId -> conn
let queue = [];

const roomOf = (id) => [...rooms.values()].find((r) => r.seats.some((s) => s.id === id));
const send = (id, msg) => online.get(id)?.send(msg);
const pub = (p) => ({ id: p.id, name: p.name, stats: p.stats, achievements: p.achievements, endings: p.endings,
  friends: p.friends.map((id) => ({ id, name: store.get(id)?.name, online: online.has(id) })) });

function lobby(room) {
  const msg = { t: 'room', code: room.code, started: !!room.game,
    seats: room.seats.map((s) => ({ name: store.get(s.id).name, role: s.role, online: online.has(s.id) })) };
  room.seats.forEach((s) => send(s.id, { ...msg, you: s.role }));
}
function newRoom() {
  let code;
  do { code = Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[crypto.randomInt(31)]).join(''); } while (rooms.has(code));
  const room = { code, seats: [], game: null, emptySince: 0 };
  rooms.set(code, room);
  return room;
}
function join(room, id) {
  const role = room.seats.some((s) => s.role === 'seer') ? 'archivist' : 'seer';
  room.seats.push({ id, role });
  lobby(room);
}
function leave(id) {
  queue = queue.filter((q) => q !== id);
  const room = roomOf(id);
  if (!room) return;
  room.seats = room.seats.filter((s) => s.id !== id);
  room.game = null; // progress is already saved for this pair
  if (!room.seats.length) rooms.delete(room.code); else lobby(room);
}
function start(room) {
  if (room.game || room.seats.length !== 2 || !room.seats.every((s) => online.has(s.id))) return;
  const [a, b] = room.seats.map((s) => s.id);
  const emit = (to, msg) => room.seats.forEach((s) => (to === 'both' || s.role === to) && send(s.id, msg));
  const game = (room.game = new Game(store.loadSave(a, b), emit));
  let banked = 0;
  game.onSave = () => store.writeSave(a, b, game.snapshot());
  game.onEnd = () => {
    const shards = game.snapshot().shards.length;
    for (const s of room.seats) {
      const p = store.get(s.id);
      p.stats.chapters++; p.stats.shards += shards; p.stats.falls += game.falls;
      p.stats.seconds += Math.round((Date.now() - game.started) / 1000);
      const earn = ['Two Perspectives', shards === 3 && 'Nothing Left Unsaid', game.falls === 0 && 'Perfect Guidance',
        game.hints === 3 && 'Unaided', game.ended.key !== 'split' && 'One Mind'].filter(Boolean);
      p.achievements = [...new Set([...p.achievements, ...earn])];
      p.endings = [...new Set([...p.endings, game.ended.title])];
    }
    store.clearSave(a, b);
    room.seats.forEach((s) => send(s.id, { t: 'profile', profile: pub(store.get(s.id)) }));
  };
  room.seats.forEach((s) => store.get(s.id).stats.sessions++);
  store.dirty();
  lobby(room);
}

server.on('upgrade', (req, socket) => {
  const c = accept(req, socket);
  if (!c) return;
  let me = null, budget = 80;
  const refill = setInterval(() => (budget = 80), 1000);
  c.on('message', (m) => {
    if (--budget < 0) return;
    if (!me) {
      if (m.t !== 'hello') return;
      const { profile, token } = store.login(m.token, m.name);
      me = profile.id;
      const old = online.get(me);
      online.set(me, c);
      old?.close();
      c.send({ t: 'welcome', token, profile: pub(profile) });
      const room = roomOf(me);
      if (room) lobby(room);
      return;
    }
    const p = store.get(me), room = roomOf(me), seat = room?.seats.find((s) => s.id === me), game = room?.game;
    const err = (text) => c.send({ t: 'toast', text });
    switch (m.t) {
      case 'create': leave(me); join(newRoom(), me); break;
      case 'join': {
        const target = rooms.get(String(m.code || '').toUpperCase().trim());
        if (!target) return err('No room has that code.');
        if (target === room) return lobby(room);
        if (target.seats.length >= 2) return err('That room is full.');
        leave(me); join(target, me); break;
      }
      case 'match': {
        leave(me);
        const other = queue.find((id) => id !== me && online.has(id));
        if (!other) { queue.push(me); return c.send({ t: 'queued' }); }
        queue = queue.filter((id) => id !== other);
        const r = newRoom(); join(r, other); join(r, me); break;
      }
      case 'leave': leave(me); c.send({ t: 'left' }); break;
      case 'swap':
        if (room && !game) { room.seats.forEach((s) => (s.role = s.role === 'seer' ? 'archivist' : 'seer')); lobby(room); }
        break;
      case 'start': if (room) start(room); break;
      case 'friend': {
        const f = store.get(String(m.id || '').toUpperCase().trim());
        if (!f || f.id === me) return err('No wanderer has that friend code.');
        if (!p.friends.includes(f.id)) p.friends.push(f.id);
        if (!f.friends.includes(me)) f.friends.push(me); // v0.1: no accept step
        store.dirty();
        c.send({ t: 'profile', profile: pub(p) }); send(f.id, { t: 'profile', profile: pub(f) }); break;
      }
      case 'invite':
        if (room && p.friends.includes(m.id)) send(m.id, { t: 'invited', from: p.name, code: room.code });
        break;
      case 'chat': {
        const text = String(m.text || '').slice(0, 140);
        if (room && text) room.seats.forEach((s) => send(s.id, { t: 'chat', from: p.name, text }));
        break;
      }
      case 'ping': c.send({ t: 'pong', at: m.at }); break;
      case 'input': game?.input(seat.role, m.x, m.y); break;
      case 'act': if (game && room.seats.every((s) => online.has(s.id))) game.interact(seat.role); break;
      case 'code': game?.code(seat.role, m.digits); break;
      case 'vote': game?.vote(seat.role, m.choice); break;
      case 'hint': game?.hint(seat.role); break;
    }
  });
  c.on('close', () => {
    clearInterval(refill);
    if (!me || online.get(me) !== c) return;
    online.delete(me);
    queue = queue.filter((q) => q !== me);
    const room = roomOf(me);
    if (!room) return;
    if (room.game) for (const role of ['seer', 'archivist']) room.game.input(role, 0, 0);
    lobby(room); // the seat is held; the world pauses until the partner returns
  });
});

let last = Date.now();
setInterval(() => {
  const now = Date.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const room of rooms.values()) {
    const live = room.seats.filter((s) => online.has(s.id)).length;
    if (!live) {
      room.emptySince ||= now;
      if (now - room.emptySince > HOLD_MS) rooms.delete(room.code);
      continue;
    }
    room.emptySince = 0;
    if (!room.game) continue;
    const paused = live < 2;
    if (!paused) room.game.tick(dt);
    room.seats.forEach((s) => send(s.id, { ...room.game.view(s.role), paused }));
  }
}, 50);

process.on('SIGINT', () => { store.flush(); process.exit(0); });
process.on('SIGTERM', () => { store.flush(); process.exit(0); });
server.listen(+process.env.PORT || 8080, () => console.log('Hollow Meridian on port ' + server.address().port));
