// Two independent clients play the whole chapter against a real server process.
const { spawn } = require('child_process');
const assert = require('assert');
const os = require('os');
const path = require('path');
const World = require('../shared/world');
const O = World.OBJ;
const PORT = 8123, DATA = path.join(os.tmpdir(), `hm-${process.pid}.json`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function client(name, token) {
  const c = { inbox: [], state: null, room: null };
  c.ws = new WebSocket('ws://localhost:' + PORT);
  c.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'state') c.state = m; else { c.inbox.push(m); if (m.t === 'room') c.room = m; if (m.t === 'welcome') c.token = m.token; } };
  await new Promise((r) => (c.ws.onopen = r));
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.send({ t: 'hello', name, token });
  await until(() => c.token);
  return c;
}
async function until(fn, ms = 8000) { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('timeout: ' + fn); await sleep(15); } }
const pos = (c) => c.state.p[c.state.role];
async function walk(c, x, y) { // steer to a point in a straight line
  const end = Date.now() + 9000;
  for (;;) {
    const [px, py] = pos(c), dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
    if (d < 0.15) break;
    assert(Date.now() < end, `stuck walking to ${x},${y} at ${px},${py}`);
    const k = Math.min(1, d * 2) / d;
    c.send({ t: 'input', x: dx * k, y: dy * k });
    await sleep(30);
  }
  c.send({ t: 'input', x: 0, y: 0 });
  await sleep(80);
}
async function route(c, ...pts) { for (const [x, y] of pts) await walk(c, x, y); }
const act = async (c) => { c.send({ t: 'act' }); await sleep(100); };

(async () => {
  const server = spawn('node', [path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT, DATA_FILE: DATA }, stdio: 'inherit' });
  try {
    await sleep(500);
    let a = await client('Ada'), b = await client('Bram');
    a.send({ t: 'create' }); await until(() => a.room);
    a.send({ t: 'start' }); await sleep(150); assert(!a.state, 'one player must not be able to start');
    b.send({ t: 'join', code: a.room.code }); await until(() => b.room && a.room.seats.length === 2);
    const third = await client('Cy'); third.send({ t: 'join', code: a.room.code });
    await until(() => third.inbox.some((m) => /full/.test(m.text))); 
    a.send({ t: 'start' }); await until(() => a.state && b.state);
    assert(a.state.mural && !a.state.codex && b.state.codex && !b.state.mural && !b.state.path, 'asymmetric views');
    console.log('ok  private room, two seats only, secret views per role');

    await route(a, [6.5, 1.5]); await sleep(200); assert.equal(a.state.stage, 0, 'one seal alone does nothing');
    await route(b, [6.5, 9.5]); await until(() => a.state.stage === 1);
    console.log('ok  simultaneous seals');

    // disconnect and resume
    const token = b.token; b.ws.close(); await until(() => a.state.paused);
    b = await client('Bram', token); await until(() => b.state && !b.state.paused && !a.state.paused);
    assert.equal(b.state.stage, 1);
    console.log('ok  disconnect pauses, reconnect restores');

    await route(a, [6.5, 5.5], [10.5, 5.5], [12.5, 5.5]);
    await route(b, [6.5, 5.5], [10.5, 5.5], [12.5, 5.5], [17.5, 2.8]);
    await act(b);
    const digits = a.state.mural.map((g) => b.state.codex.find((c) => c.glyph === g).digit).join('');
    b.send({ t: 'code', digits }); await until(() => a.state.stage === 2);
    console.log('ok  combined-information lock');

    const pathTiles = a.state.path;
    await route(b, [17.5, 5.5], [23.5, 5.5]);
    await walk(b, 25.5, 2.5).catch(() => {}); // a blind guess
    assert(a.inbox.some((m) => m.name === 'splash') || pathTiles.includes('25,2'), 'wrong tile resets');
    b.send({ t: 'input', x: 0, y: 0 }); await sleep(200); await route(b, [23.5, 5.5]);
    for (const t of pathTiles) { const [x, y] = t.split(',').map(Number); await walk(b, x + 0.5, y + 0.5); }
    const exitY = +pathTiles.at(-1).split(',')[1] + 0.5;
    await route(b, [31.5, exitY], [31.5, 2.5]); await act(b); await until(() => a.state.stage === 3);
    console.log('ok  guided crossing');

    await route(a, [17.5, 5.5], [23.5, 5.5], [31.5, 5.5], [32.5, 5.5], [34.5, 5.5]);
    await route(b, [32.5, 5.5], [34.5, 5.5]);
    await route(a, [36.5, 2.9]); await act(a); await until(() => a.inbox.some((m) => m.t === 'melody'));
    assert(!b.inbox.some((m) => m.t === 'melody'));
    const notes = a.inbox.find((m) => m.t === 'melody').notes;
    await route(a, [36.5, 8.5]);
    for (const n of notes) { const bp = O.bells[n]; await route(b, [39.5, 5.5], [bp.x, bp.y]); await act(b); }
    await until(() => a.state.stage === 4);
    console.log('ok  melody relay with held circle');

    await route(a, [O.heartA.x, O.heartA.y]); await route(b, [O.heartB.x, O.heartB.y]);
    await act(a); await act(b);
    a.send({ t: 'vote', choice: 'seal' }); await sleep(150); assert(!a.state.ended, 'one vote is not enough');
    b.send({ t: 'vote', choice: 'wake' }); await until(() => a.state.ended);
    assert.equal(a.state.ended.key, 'split');
    await until(() => a.inbox.some((m) => m.t === 'profile' && m.profile.stats.chapters === 1));
    console.log('ok  two-vote ending, stats and achievements\nALL PASSED');
    [a, b, third].forEach((c) => c.ws.close());
  } finally {
    server.kill();
    await sleep(200);
    require('fs').rmSync(DATA, { force: true });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
