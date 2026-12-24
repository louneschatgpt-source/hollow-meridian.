// Persistence: profiles, friends, stats, achievements, pair saves. JSON file, atomic writes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');
let db = { profiles: {}, saves: {} };
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; } // never silently overwrite a damaged save file

let timer = null;
function flush() {
  clearTimeout(timer); timer = null;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(db));
  fs.renameSync(FILE + '.tmp', FILE);
}
function dirty() { if (!timer) timer = setTimeout(flush, 500); }
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const clean = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 18);

// Guest authentication: the device keeps a secret token; the server stores only its hash.
function login(token, name) {
  let p = typeof token === 'string' && Object.values(db.profiles).find((q) => q.tokenHash === hash(token));
  if (!p) {
    token = crypto.randomBytes(24).toString('hex');
    let id; do { id = crypto.randomBytes(4).toString('hex').toUpperCase(); } while (db.profiles[id]);
    p = db.profiles[id] = { id, tokenHash: hash(token), name: clean(name) || 'Wanderer', friends: [],
      stats: { sessions: 0, chapters: 0, shards: 0, falls: 0, seconds: 0 }, achievements: [], endings: [] };
  }
  if (clean(name)) p.name = clean(name);
  dirty();
  return { profile: p, token };
}
const pairKey = (a, b) => [a, b].sort().join('+');
module.exports = {
  login, flush, dirty,
  get: (id) => db.profiles[id],
  loadSave: (a, b) => db.saves[pairKey(a, b)],
  writeSave: (a, b, s) => { db.saves[pairKey(a, b)] = s; dirty(); },
  clearSave: (a, b) => { delete db.saves[pairKey(a, b)]; dirty(); },
};
