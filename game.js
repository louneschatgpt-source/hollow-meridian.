// Chapter I, "The Sunken Observatory". Server-authoritative; each role gets a DIFFERENT view.
const World = require('../shared/world');
const O = World.OBJ;
const GLYPHS = ['eye', 'moon', 'spiral', 'key', 'wave', 'crown', 'thorn', 'star'];
const ENDINGS = {
  seal: ['The Quiet Sky', 'You close the Meridian together. The stars hold still, and somewhere a forgotten name stays forgotten.'],
  wake: ['The Second Dawn', 'You wake the Meridian together. A city that never was lights its windows beneath the water.'],
  split: ['Two Horizons', 'One hand closes while the other opens. The Meridian cracks, and each of you remembers a different world.'],
};
const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const near = (p, o, d = 1.25) => Math.hypot(p.x - o.x, p.y - o.y) <= d;

function makePath() { // connected route through the flooded hall, left to right
  const F = World.FLOOD;
  let y = 5, path = [];
  for (let x = F.x0; x <= F.x1; x++) {
    path.push(x + ',' + y);
    if (x < F.x1 && x % 2 === 1) {
      let t; do { t = 2 + rnd(7); } while (Math.abs(t - y) < 2);
      while (y !== t) { y += Math.sign(t - y); path.push(x + ',' + y); }
    }
  }
  return path;
}

class Game {
  constructor(save, emit) {
    this.emit = emit; // emit(role|'both', message)
    const stage = save ? save.stage : 0;
    this.stage = stage; // 0 plates, 1 codex, 2 water, 3 bells, 4 choice
    this.state = { gates: [stage > 0, stage > 1, stage > 2], bridge: stage > 2 };
    const spawnX = [2.5, 13.5, 23.5, 35, 35][stage];
    this.players = { seer: { x: spawnX, y: 4.5, ix: 0, iy: 0 }, archivist: { x: spawnX, y: 6.5, ix: 0, iy: 0 } };
    const glyphs = shuffle([...GLYPHS]);
    this.codex = glyphs.map((g, i) => ({ glyph: g, digit: i + 1 }));
    this.mural = shuffle([...glyphs]).slice(0, 4);
    this.path = makePath();
    this.melody = [rnd(3)];
    while (this.melody.length < 5) this.melody.push((this.melody.at(-1) + 1 + rnd(2)) % 3);
    this.progress = 0;
    this.shards = [[3.5, 8.5], [20.5, 8.5], [43, 1.6]].map(([x, y], i) => ({ i, x, y, taken: !!(save && save.shards.includes(i)) }));
    this.hints = save ? save.hints : 3;
    this.votes = {};
    this.falls = 0;
    this.ended = null;
    this.started = Date.now();
  }
  snapshot() { return { stage: this.stage, shards: this.shards.filter((s) => s.taken).map((s) => s.i), hints: this.hints }; }
  input(role, x, y) {
    const p = this.players[role];
    p.ix = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
    p.iy = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
  }
  advance(stage, text) {
    this.stage = stage;
    if (stage >= 1 && stage <= 3) this.state.gates[stage - 1] = true;
    this.emit('both', { t: 'story', text });
    this.emit('both', { t: 'sfx', name: 'gate' });
    this.onSave && this.onSave();
  }
  tick(dt) {
    if (this.ended) return;
    const { seer, archivist } = this.players;
    for (const role of ['seer', 'archivist']) {
      const p = this.players[role];
      World.move(p, p.ix, p.iy, dt, role, this.state);
    }
    const tx = Math.floor(archivist.x), ty = Math.floor(archivist.y);
    if (!this.state.bridge && World.inFlood(tx, ty) && !this.path.includes(tx + ',' + ty)) {
      Object.assign(archivist, { x: 23.5, y: 5.5, ix: 0, iy: 0 });
      this.falls++;
      this.emit('archivist', { t: 'warp', x: 23.5, y: 5.5 });
      this.emit('both', { t: 'sfx', name: 'splash' });
    }
    if (this.stage === 0) {
      const a = near(seer, O.plateA, 0.6) || near(archivist, O.plateA, 0.6);
      const b = near(seer, O.plateB, 0.6) || near(archivist, O.plateB, 0.6);
      if (a && b) this.advance(1, 'Two weights, one breath. The first gate remembers that it was built to be opened by two.');
    }
  }
  interact(role) {
    if (this.ended) return;
    const p = this.players[role];
    const say = (text) => this.emit(role, { t: 'toast', text });
    for (const s of this.shards) {
      if (s.taken || !near(p, s, 0.9)) continue;
      if (role === 'seer') return say('Your fingers pass through it. Only the Archivist can hold what you see.');
      s.taken = true;
      this.emit('both', { t: 'sfx', name: 'shard' });
      this.emit('both', { t: 'story', text: ['Shard: "We were two observers. We agreed to disagree about the sky."',
        'Shard: "The second moon appeared only to my sister. I wrote down what she said."',
        'Shard: "If they return, do not tell them which of us sealed the door."'][s.i] });
      return this.onSave && this.onSave();
    }
    if (near(p, O.lectern) && this.stage === 1) {
      if (role === 'seer') return say('The lectern only answers the one who carries the book.');
      return this.emit(role, { t: 'lock' });
    }
    if (near(p, O.lever) && this.stage === 2) {
      if (role !== 'archivist') return say('The lever is rusted to your touch.');
      this.state.bridge = true;
      return this.advance(3, 'Stone rises from the black water. The lantern may cross now.');
    }
    if (near(p, O.statue) && this.stage === 3) {
      if (role !== 'seer') return say('A blind statue. It seems to be whispering to someone else.');
      return this.emit('seer', { t: 'melody', notes: this.melody });
    }
    const bell = O.bells.findIndex((b) => near(p, b));
    if (bell >= 0 && this.stage === 3) {
      if (role !== 'archivist') return say('The bell makes no sound for you.');
      this.emit('both', { t: 'bell', n: bell });
      if (!near(this.players.seer, O.circle, 0.8)) { this.progress = 0; return say('The note dies. Someone must hold the resonance circle.'); }
      this.progress = bell === this.melody[this.progress] ? this.progress + 1 : 0;
      this.emit('both', { t: 'toast', text: this.progress ? `Resonance ${this.progress}/${this.melody.length}` : 'Dissonance. The song starts over.' });
      if (this.progress === this.melody.length) this.advance(4, 'The heart of the observatory wakes. Stand together on both heart-stones and decide.');
      return;
    }
    if (this.stage === 4 && (near(p, O.heartA, 0.8) || near(p, O.heartB, 0.8))) {
      const on = (q) => [O.heartA, O.heartB].findIndex((h) => near(q, h, 0.8));
      const a = on(this.players.seer), b = on(this.players.archivist);
      if (a < 0 || b < 0 || a === b) return say('The heart will not listen unless both stones are held.');
      return this.emit(role, { t: 'choice' });
    }
    say('Nothing answers.');
  }
  code(role, digits) {
    if (role !== 'archivist' || this.stage !== 1 || !near(this.players.archivist, O.lectern)) return;
    const want = this.mural.map((g) => this.codex.find((c) => c.glyph === g).digit).join('');
    if (String(digits) === want) this.advance(2, 'The rings align. Beyond lies a drowned hall where the floor cannot be trusted, at least not by one pair of eyes.');
    else { this.emit('both', { t: 'sfx', name: 'wrong' }); this.emit(role, { t: 'toast', text: 'The rings grind back to zero.' }); }
  }
  vote(role, choice) {
    if (this.stage !== 4 || this.ended || !['seal', 'wake'].includes(choice)) return;
    this.votes[role] = choice;
    const { seer, archivist } = this.votes;
    if (!seer || !archivist) return this.emit('both', { t: 'toast', text: 'One choice is made. The heart waits for the other.' });
    const key = seer === archivist ? seer : 'split';
    this.ended = { key, title: ENDINGS[key][0], text: ENDINGS[key][1] };
    this.onEnd && this.onEnd();
  }
  hint(role) {
    if (this.ended) return;
    if (!this.hints) return this.emit(role, { t: 'toast', text: 'No whispers remain.' });
    this.hints--;
    const text = ['The two seals must be held at the same moment. You have two bodies.',
      'One of you sees four signs. The other knows what each sign is worth. Order is left to right.',
      'The lantern sees the true stones and cannot walk them. Speak directions, one step at a time.',
      'One listens to the statue, then stands in the circle. The other rings.',
      'Each takes one heart-stone, then touches it.'][this.stage];
    this.emit('both', { t: 'story', text: 'Whisper: ' + text });
  }
  // Information asymmetry is enforced here: a client never receives the other role's secrets.
  view(role) {
    const seer = role === 'seer';
    return {
      t: 'state', role, stage: this.stage, gates: this.state.gates, bridge: this.state.bridge, hints: this.hints,
      p: Object.fromEntries(Object.entries(this.players).map(([r, q]) => [r, [+q.x.toFixed(3), +q.y.toFixed(3)]])),
      shardCount: this.shards.filter((s) => s.taken).length,
      shards: seer ? this.shards.filter((s) => !s.taken) : [],
      mural: seer ? this.mural : null,
      path: seer && !this.state.bridge ? this.path : null,
      codex: seer ? null : this.codex,
      ended: this.ended,
    };
  }
}
module.exports = { Game };
