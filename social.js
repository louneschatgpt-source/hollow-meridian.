const { spawn } = require('child_process');
const assert = require('assert');
const os = require('os'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DATA = path.join(os.tmpdir(), `hms-${process.pid}.json`), PORT = 8124;
async function client(name) {
  const c = { inbox: [] , ws: new WebSocket('ws://localhost:' + PORT) };
  c.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t !== 'state') c.inbox.push(m); };
  await new Promise((r) => (c.ws.onopen = r));
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.last = (t) => c.inbox.filter((m) => m.t === t).at(-1);
  c.send({ t: 'hello', name }); await sleep(150);
  return c;
}
(async () => {
  const server = spawn('node', [path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT, DATA_FILE: DATA }, stdio: 'ignore' });
  try {
    await sleep(500);
    const a = await client('Ada'), b = await client('Bram');
    a.send({ t: 'match' }); await sleep(100); assert(a.last('queued'));
    b.send({ t: 'match' }); await sleep(150);
    assert.equal(a.last('room').code, b.last('room').code);
    console.log('ok  matchmaking');
    b.send({ t: 'leave' }); await sleep(100);
    a.send({ t: 'friend', id: b.last('welcome').profile.id }); await sleep(150);
    a.send({ t: 'invite', id: b.last('welcome').profile.id }); await sleep(150);
    assert.equal(b.last('invited').code, a.last('room').code);
    console.log('ok  friend and invite');
    a.ws.close(); b.ws.close();
  } finally { server.kill(); await sleep(200); require('fs').rmSync(DATA, { force: true }); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
