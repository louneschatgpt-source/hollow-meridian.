// Map and collision rules. Used by BOTH server (authority) and client (prediction).
(function (root) {
  const W = 45, H = 11, R = 0.3, SPEED = 3.4;
  const WALLS_X = [0, 11, 22, 33, 44];
  const GATES = [{ x: 11, y: 5 }, { x: 22, y: 5 }, { x: 33, y: 5 }];
  const FLOOD = { x0: 25, x1: 30, y0: 1, y1: 9 };
  const OBJ = {
    plateA: { x: 6.5, y: 1.5 }, plateB: { x: 6.5, y: 9.5 },
    lectern: { x: 17.5, y: 2.5 }, mural: { x: 17.5, y: 0.5 },
    lever: { x: 32.2, y: 2.5 },
    statue: { x: 36.5, y: 2.5 }, circle: { x: 36.5, y: 8.5 },
    bells: [{ x: 40.5, y: 2.5 }, { x: 42.5, y: 5.5 }, { x: 40.5, y: 8.5 }],
    heartA: { x: 38.5, y: 4.0 }, heartB: { x: 38.5, y: 7.0 },
  };
  // state: {gates:[bool,bool,bool], bridge:bool}
  function solid(tx, ty, role, state) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return true;
    if (ty === 0 || ty === H - 1) return true;
    if (WALLS_X.includes(tx)) {
      const g = GATES.findIndex((q) => q.x === tx && q.y === ty);
      return g < 0 || !state.gates[g];
    }
    // The black water refuses the lantern until the bridge is woken.
    if (role === 'seer' && !state.bridge && inFlood(tx, ty)) return true;
    return false;
  }
  function inFlood(tx, ty) { return tx >= FLOOD.x0 && tx <= FLOOD.x1 && ty >= FLOOD.y0 && ty <= FLOOD.y1; }
  function free(x, y, role, state) {
    return [[-R, -R], [R, -R], [-R, R], [R, R]].every(
      ([dx, dy]) => !solid(Math.floor(x + dx), Math.floor(y + dy), role, state));
  }
  function move(p, dx, dy, dt, role, state) {
    const len = Math.hypot(dx, dy);
    if (!len) return p;
    const k = (SPEED * dt) / Math.max(1, len);
    if (free(p.x + dx * k, p.y, role, state)) p.x += dx * k;
    if (free(p.x, p.y + dy * k, role, state)) p.y += dy * k;
    return p;
  }
  const api = { W, H, R, SPEED, GATES, FLOOD, OBJ, solid, inFlood, move };
  if (typeof module !== 'undefined') module.exports = api; else root.World = api;
})(this);
