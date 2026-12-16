'use strict';
/* Moving things. Cars make trips between homes and workplaces, shops and parks on the same road
   network. Each trip follows the cheapest route, where busy roads cost more. Cars queue behind
   one another in half-tile lane cells, and give way inside each tile: two cars whose paths
   through a tile cross or merge are never in it together, the car that has waited longest goes
   next, and nobody drives into a junction without room on the far side. So busy junctions and
   driveways back up. Police cars patrol from their stations, heading for crime; fire engines
   answer fires (see fire.js). Also particles: factory smoke, dust, flames and soot. */

const CAR_LANE = 0.15;          // distance from a road's centre line to the middle of a lane
const CAR_GAP = 0.44;           // closest spacing of queued cars along a route, in tiles (cells are half a tile)
const CAR_ROOM = 0.32;          // closest a car comes to the one in front, in tiles
const BOX_GAP = 0.2;            // how far short of a tile a car waits for its turn to go in
const CAR_CAP = 240;            // most cars making trips at once
const CARS_PER_RESIDENT = 0.08;
const CAR_PATIENCE = 12;        // game seconds stuck in a queue before a car gives up
const TURN_HOLD = 5;            // game seconds a waiting car keeps its claim on the next turn
const STOP_AT = 0.5;            // trips start and end this far across the end tiles of their route, beside the building
const KERB_LANE = 0.32;         // distance from a road's centre line to a vehicle pulled in at the kerb
const KERB_RUN = 0.5;           // tiles a vehicle takes to pull out from the kerb, or in to it
const FADE_RUN = 0.25;          // tiles before its stop over which an arriving car fades out
const JUMP_RUN = 0.8;           // tiles a vehicle that changes route takes to blend into its new path
const HALF_LENGTH = { car: 0.17, police: 0.17, fire: 0.23 }; // of each kind of vehicle, as drawVehicle (sprites.js) draws it
const PATROLS_PER_STATION = 2;
const PARTICLE_CAP = 800;
const SMOKE_CAP = 450;          // factory smoke stops being added past this many particles, leaving room for fires

// Direction (index into DIRS) of the step from tile index i to its neighbour j.
function stepDir(i, j, n) {
  const d = j - i;
  return d === -n ? 0 : (d === 1 ? 1 : (d === n ? 2 : 3));
}

// How far along its path a car already in a tile must be before a car on another path may come
// in. A movement is entry direction * 4 + exit direction (indices into DIRS). CAR_CLEAR[a * 16 + b]
// is the share of path b after which b stays clear of all of path a: 0 when the paths never come
// within a car's width, above 1 when they meet at the far edge (two paths merging into one lane).
// Paths from the same side share a lane and queue instead, so they never hold each other up here.
const CAR_CLEAR = (() => {
  const lanes = [], S = 48;
  for (let m = 0; m < 16; m++) {
    const din = m >> 2, dout = m & 3, pts = [];
    const ex = 0.5 - DIRS[din][0] / 2, ey = 0.5 - DIRS[din][1] / 2, xx = 0.5 + DIRS[dout][0] / 2, xy = 0.5 + DIRS[dout][1] / 2;
    for (let i = 0; i <= S; i++) {
      const t = i / S, u = 1 - t;
      let tx = 2 * u * (0.5 - ex) + 2 * t * (xx - 0.5), ty = 2 * u * (0.5 - ey) + 2 * t * (xy - 0.5);
      const len = Math.hypot(tx, ty) || 1;
      tx /= len; ty /= len;
      pts.push(u * u * ex + u * t + t * t * xx - ty * CAR_LANE, u * u * ey + u * t + t * t * xy + tx * CAR_LANE);
    }
    lanes.push(pts);
  }
  const out = new Float32Array(256);
  for (let a = 0; a < 16; a++) {
    for (let b = 0; b < 16; b++) {
      if ((a >> 2) === (b >> 2)) continue;
      const A = lanes[a], B = lanes[b];
      let last = -1;
      for (let i = 0; i <= S; i++) {
        for (let j = 0; j <= S; j++) {
          if (Math.hypot(B[2 * i] - A[2 * j], B[2 * i + 1] - A[2 * j + 1]) < 0.26) { last = i; break; }
        }
      }
      out[a * 16 + b] = last < 0 ? 0 : (last === S ? 2 : (last + 1) / S);
    }
  }
  return out;
})();

// A* over road tiles. Buffers are reused between searches; stamps mark which entries are current.
class RoadRouter {
  constructor() {
    this.n = 0;
    this.stamp = 0;
    this.size = 0;
  }

  ensure(n) {
    if (this.n === n) return;
    const len = n * n;
    this.n = n;
    this.g = new Float32Array(len);
    this.prev = new Int32Array(len);
    this.seen = new Uint32Array(len);
    this.closed = new Uint32Array(len);
    this.goal = new Uint32Array(len);
    // Each tile enters the heap at most once per neighbour, plus once as a start.
    this.heapI = new Int32Array(len * 5 + 64);
    this.heapF = new Float32Array(len * 5 + 64);
    this.stamp = 0;
  }

  push(i, f) {
    const hi = this.heapI, hf = this.heapF;
    let k = this.size++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p] <= f) break;
      hi[k] = hi[p]; hf[k] = hf[p];
      k = p;
    }
    hi[k] = i; hf[k] = f;
  }

  pop() {
    const hi = this.heapI, hf = this.heapF, top = hi[0], n = --this.size;
    if (n > 0) {
      const i = hi[n], f = hf[n];
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= f) break;
        hi[k] = hi[c]; hf[k] = hf[c];
        k = c;
      }
      hi[k] = i; hf[k] = f;
    }
    return top;
  }

  // Cheapest road route from any of the start tiles to one of the end tiles beside building dest
  // (any road tile beside it unless given), as an array of tile indices, or null. The route may
  // not leave a start tile for tile `back`, so a vehicle carries on rather than turn straight
  // round. Busy roads and turns cost extra, which spreads traffic out.
  find(world, starts, dest, traffic, ends, back) {
    const n = world.n, road = world.road;
    this.ensure(n);
    if (++this.stamp >= 0xFFFFFFFF) {
      this.seen.fill(0); this.closed.fill(0); this.goal.fill(0);
      this.stamp = 1;
    }
    const st = this.stamp, g = this.g, prev = this.prev, seen = this.seen, closed = this.closed, goal = this.goal;
    let goals = 0;
    for (const r of ends || dest.roads) if (road[r]) { goal[r] = st; goals++; }
    if (!goals) return null;
    // Manhattan distance to the ring of tiles around the footprint never overestimates.
    const x0 = dest.x - 1, y0 = dest.y - 1, x1 = dest.x + dest.size, y1 = dest.y + dest.size;
    this.size = 0;
    for (const s of starts) {
      if (!road[s] || seen[s] === st) continue;
      seen[s] = st; g[s] = 0; prev[s] = -1;
      const x = s % n, y = (s / n) | 0;
      this.push(s, (x < x0 ? x0 - x : (x > x1 ? x - x1 : 0)) + (y < y0 ? y0 - y : (y > y1 ? y - y1 : 0)));
    }
    while (this.size > 0) {
      const i = this.pop();
      if (closed[i] === st) continue;
      closed[i] = st;
      if (goal[i] === st) {
        const path = [];
        for (let k = i; k >= 0; k = prev[k]) path.push(k);
        return path.reverse();
      }
      const x = i % n, y = (i / n) | 0, p = prev[i];
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        if (!road[j] || closed[j] === st || (p < 0 && j === back)) continue;
        let cost = 1;
        if (traffic) cost += Math.min(2, traffic[j] / TRAFFIC_HEAVY);
        if (p >= 0 && j - i !== i - p) cost += 0.35;
        const ng = g[i] + cost;
        if (seen[j] === st && ng >= g[j]) continue;
        seen[j] = st; g[j] = ng; prev[j] = i;
        this.push(j, ng + (nx < x0 ? x0 - nx : (nx > x1 ? nx - x1 : 0)) + (ny < y0 ? y0 - ny : (ny > y1 ? ny - y1 : 0)));
      }
    }
    return null;
  }
}

// Vehicles. A route is a list of road tiles, from one beside the building a trip starts at to one
// beside the building it ends at; `from` is the road tile the vehicle came from before its route
// began, or -1. Position is tile k of the route plus t (0..1) across it, along a curve from the
// entry edge through the tile centre to the exit edge. Trips start and end STOP_AT across the end
// tiles, running straight along the road there: a vehicle pulls out from the kerb, and pulls in
// to it where it stops, instead of driving into the buildings.
// Cars hold the half-tile lane cell they are in: cell = (tile, half, direction of travel). They
// are also listed in the tile they are in (occupants), with their movement through it in `box`,
// so that crossing traffic waits. Emergency vehicles take no cells and give way to nobody.
class Cars {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.router = new RoadRouter();
    this.cells = [];
    this.occupants = new Map(); // tile -> cars in it, or that have taken their place in it
    this.turns = new Map();     // tile -> the car waiting longest to go into it
    this.probe = { x: 0, y: 0, ox: 0, oy: 0, dir: 0 };
    this.probe2 = { x: 0, y: 0, ox: 0, oy: 0, dir: 0 };
    this.cellN = -1;
    this.version = -1;
    this.nextId = 1;
    this.civilians = 0;
    this.spawnAcc = 0;
    this.patrolTimer = 0;
    this.gaveUp = 0;
    this.mood = { level: 1, work: 0.5, back: 0.5 };
  }

  clear() {
    const world = this.game.world, len = world ? world.n * world.n : 0;
    this.list.length = 0;
    this.civilians = 0;
    this.spawnAcc = 0;
    this.patrolTimer = 0;
    this.version = -1;
    this.cellN = world ? world.n : -1;
    this.cells = new Array(len * 8).fill(null);
    this.occupants.clear();
    this.turns.clear();
  }

  trafficMap() {
    const m = this.game.sim.maps;
    return m && m.n === this.game.world.n ? m.traffic : null;
  }

  // Trips by the clock: quiet at night, busiest around 8:00 (to work) and 17:30 (home again).
  updateMood() {
    const game = this.game, m = this.mood;
    if (!game.settings.dayNight) { m.level = 0.8; m.work = 0.5; m.back = 0.5; return m; }
    const t = game.timeOfDay;
    const am = Math.exp(-Math.pow((t - 0.33) / 0.045, 2)), pm = Math.exp(-Math.pow((t - 0.73) / 0.05, 2));
    const day = smoothstep(0.22, 0.3, t) * (1 - smoothstep(0.86, 0.96, t));
    m.level = 0.2 + 0.5 * day + 0.6 * Math.max(am, pm);
    m.work = 0.45 + 0.4 * Math.max(am, pm);
    m.back = 0.5 - 0.35 * am + 0.35 * pm;
    return m;
  }

  // True when some road beside building a is on the same network as some road beside b.
  connected(a, b) {
    const comp = this.game.sim.comp;
    if (!comp || !a.roads || !b.roads) return false;
    for (const r of a.roads) {
      const c = comp[r];
      if (c < 0) continue;
      for (const s of b.roads) if (comp[s] === c) return true;
    }
    return false;
  }

  // ---- Lane cells ---------------------------------------------------------

  cellKey(c, k, half) {
    const m = this.movement(c, k);
    return (c.path[k] * 2 + half) * 4 + (half === 0 ? m >> 2 : m & 3);
  }

  claim(c, k, half) {
    const key = this.cellKey(c, k, half), other = this.cells[key];
    if (other && other !== c) return false;
    this.release(c);
    this.cells[key] = c;
    c.cell = key;
    return true;
  }

  release(c) {
    if (c.cell >= 0 && this.cells[c.cell] === c) this.cells[c.cell] = null;
    c.cell = -1;
  }

  // ---- Giving way inside tiles ------------------------------------------------------

  // Movement of vehicle c through tile k of its route: entry direction * 4 + exit direction.
  // Where the route starts or ends, the missing side is straight across from the other, so trips
  // begin and end along the road.
  movement(c, k) {
    const n = this.game.world.n, path = c.path, cur = path[k];
    const prev = k > 0 ? path[k - 1] : c.from, next = k + 1 < path.length ? path[k + 1] : -1;
    let din = prev >= 0 ? stepDir(prev, cur, n) : -1;
    let dout = next >= 0 ? stepDir(cur, next, n) : din;
    if (din < 0) din = dout >= 0 ? dout : this.roadAxis(cur);
    if (dout < 0) dout = din;
    return din * 4 + dout;
  }

  // Direction along the road at a tile that is a whole route: north-south only where the road
  // runs no other way.
  roadAxis(tile) {
    const world = this.game.world, n = world.n, m = world.roadMask(tile % n, (tile / n) | 0);
    return (m & 5) && !(m & 10) ? 2 : 1;
  }

  // Whether a vehicle can stop at the kerb of road tile `tile`: on a straight stretch or at a dead
  // end. At junctions and bends the kerb is where other traffic turns.
  kerbside(tile) {
    const world = this.game.world, n = world.n, m = world.roadMask(tile % n, (tile / n) | 0);
    return m === 5 || m === 10 || m === 0 || m === 1 || m === 2 || m === 4 || m === 8;
  }

  // Road tiles beside building b to start or end a trip at: those with a kerb, if there are any.
  stopTiles(b) {
    const out = b.roads.filter(r => this.kerbside(r));
    return out.length ? out : b.roads;
  }

  addOccupant(tile, c) {
    const list = this.occupants.get(tile);
    if (list) list.push(c); else this.occupants.set(tile, [c]);
  }

  removeOccupant(tile, c) {
    const list = this.occupants.get(tile);
    if (!list) return;
    const i = list.indexOf(c);
    if (i >= 0) { list[i] = list[list.length - 1]; list.pop(); }
    if (!list.length) this.occupants.delete(tile);
  }

  // Lists c in tile k of its route with its movement there. In a junction, or where it turns, it
  // also takes its place in the next tile straight away, so that nobody can block its way out.
  enterBox(c, k) {
    const tile = c.path[k], box = tile * 16 + this.movement(c, k);
    if (c.ahead === box) c.ahead = -1;
    else this.addOccupant(tile, c);
    if (c.box >= 0) this.removeOccupant(c.box >> 4, c);
    if (c.ahead >= 0) this.removeOccupant(c.ahead >> 4, c);
    c.box = box;
    c.ahead = -1;
    if (k + 1 < c.path.length && this.needsWayOut(tile, box & 15)) {
      c.ahead = c.path[k + 1] * 16 + this.movement(c, k + 1);
      this.addOccupant(c.path[k + 1], c);
    }
    if (c.waitBox === tile) {
      if (this.turns.get(tile) === c) this.turns.delete(tile);
      c.waitBox = -1;
    }
  }

  leaveBox(c) {
    if (c.box >= 0) this.removeOccupant(c.box >> 4, c);
    if (c.ahead >= 0) this.removeOccupant(c.ahead >> 4, c);
    c.box = -1;
    c.ahead = -1;
  }

  // Lets go of everything the vehicle holds on the road.
  vacate(c) {
    this.release(c);
    this.leaveBox(c);
    if (c.waitBox >= 0 && this.turns.get(c.waitBox) === c) this.turns.delete(c.waitBox);
    c.waitBox = -1;
  }

  // True when movement m through tile `tile` would come too close to a car in it that is not yet
  // far enough along its own path, or would cross the car whose turn it is, or when a vehicle is
  // turning round in the tile. A turn lapses after TURN_HOLD seconds of waiting: by then the
  // waiting car is usually stuck behind the very cars that are giving way to it.
  boxBusy(c, tile, m) {
    const row = m * 16, list = this.occupants.get(tile);
    if (list) {
      for (const o of list) {
        if (o === c) continue;
        const inside = (o.box >> 4) === tile, mo = (inside ? o.box : o.ahead) & 15;
        if (inside && this.roundIn(o, tile)) return true;
        if (inside ? o.t < CAR_CLEAR[row + mo] : CAR_CLEAR[row + mo] > 0) return true;
      }
    }
    const w = this.turns.get(tile);
    if (w && w !== c) {
      if (w.waitBox !== tile) this.turns.delete(tile);
      else if (w.wait < TURN_HOLD && (CAR_CLEAR[row + w.waitM] > 0 || CAR_CLEAR[w.waitM * 16 + m] > 0)) return true;
    }
    return false;
  }

  isJunction(tile) {
    const world = this.game.world, n = world.n, m = world.roadMask(tile % n, (tile / n) | 0);
    return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1) >= 3;
  }

  needsWayOut(tile, m) { return (m >> 2) !== (m & 3) || this.isJunction(tile); }

  // Waits for tile `tile` on movement m, taking the next turn there if nobody has it yet.
  queueFor(c, tile, m) {
    if (!this.turns.has(tile)) this.turns.set(tile, c);
    c.waitBox = tile;
    c.waitM = m;
  }

  // Whether c, going into tile k on movement m, could carry on into the tile after it. A car
  // only goes into a junction, or turns, when it can get out again.
  wayOut(c, k, m, queue) {
    if (k + 1 >= c.path.length || !this.needsWayOut(c.path[k], m)) return true;
    const next = c.path[k + 1], beyond = this.cells[next * 8 + (m & 3)];
    if (beyond && beyond !== c) return false;
    const m2 = this.movement(c, k + 1);
    if (!this.boxBusy(c, next, m2)) return true;
    if (queue) this.queueFor(c, next, m2);
    return false;
  }

  // Whether vehicle c may drive into tile k of its route now. A car that took its place in the
  // tile on the way in (see enterBox) only waits for room in its lane.
  mayEnter(c, k) {
    const tile = c.path[k], m = this.movement(c, k);
    if (c.ahead !== tile * 16 + m && this.boxBusy(c, tile, m)) { this.queueFor(c, tile, m); return false; }
    return this.wayOut(c, k, m, true);
  }

  // A car ahead of c in the far half of tile k that came in from the same side but leaves by
  // another; it shares no lane cell with c but is right in front of it.
  sameEntryAhead(c, k) {
    const tile = c.path[k], din = this.movement(c, k) >> 2;
    for (let d = 0; d < 4; d++) {
      const o = this.cells[tile * 8 + 4 + d];
      if (o && o !== c && (o.box >> 4) === tile && ((o.box >> 2) & 3) === din) return o;
    }
    return null;
  }

  // The furthest point, from s up to hi along c's route, that keeps c at least CAR_ROOM from car
  // o. Lanes on the inside of a bend are short, so spacing along the route alone is not enough.
  spatialRoom(c, s, hi, o) {
    if (hi <= s) return hi;
    const p = this.probe, L = c.path.length;
    const far = (v) => {
      const k = Math.min(L - 1, Math.floor(v));
      this.curvePoint(c, k, v - k, p);
      return Math.hypot(p.x - o.x, p.y - o.y) >= CAR_ROOM;
    };
    if (far(hi)) return hi;
    if (!far(s)) return s;
    let lo = s;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      if (far(mid)) lo = mid; else hi = mid;
    }
    return lo;
  }

  // ---- Starting and steering vehicles ------------------------------------------

  make(kind, path, dest) {
    return {
      id: this.nextId++, kind, color: kind === 'car' ? Math.floor(Math.random() * CAR_COLORS.length) : 0,
      path, k: 0, t: STOP_AT, from: -1, dest: dest.id,
      speed: 0.95 + Math.random() * 0.35, emergency: false, siren: false, park: false, holdTime: 0,
      state: 'drive', hold: 0, wait: 0, cell: -1, box: -1, ahead: -1, waitBox: -1, waitM: 0, task: null,
      pulling: this.kerbside(path[0]), pullFrom: KERB_LANE, pull0: STOP_AT, pullRun: KERB_RUN, kerbIn: this.kerbside(path[path.length - 1]),
      turnTile: -1, jump: false, jx: 0, jy: 0, j0: 0,
      x: 0, y: 0, z: LAND_Z, dir: 0, alpha: 0, ox: 0, oy: 0,
    };
  }

  // Starts a vehicle at building `from`, bound for building `to`. Returns it, or null when there is
  // no route or (for ordinary traffic) the way onto the road is not clear.
  launch(kind, from, to, emergency) {
    const world = this.game.world, traffic = this.trafficMap();
    if (!this.connected(from, to)) return null;
    const path = this.router.find(world, this.stopTiles(from), to, traffic, this.stopTiles(to)) || this.router.find(world, from.roads, to, traffic);
    // A trip that starts and ends on the same road tile would not be seen to go anywhere.
    if (!path || (kind === 'car' && path.length < 2)) return null;
    const c = this.make(kind, path, to);
    c.emergency = !!emergency;
    if (!c.emergency) {
      const m = this.movement(c, 0), behind = this.cells[path[0] * 8 + (m >> 2)];
      if ((behind && behind !== c) || this.boxBusy(c, path[0], m) || !this.wayOut(c, 0, m, false) || !this.claim(c, 0, 1)) return null;
      this.enterBox(c, 0);
    }
    this.list.push(c);
    this.place(c);
    return c;
  }

  // New route to building goal, onward from the road tile the vehicle is on. Where it can, the
  // vehicle finishes this tile as planned and goes on from the next tile ahead, so a parked one
  // pulls out along the road; otherwise it turns off here or, at a dead end, turns round. Any jump
  // to the new path is blended out over JUMP_RUN.
  redirect(c, goal) {
    const world = this.game.world, n = world.n, comp = this.game.sim.comp, cur = c.path[c.k];
    if (!goal.roads || !world.road[cur] || !comp || comp[cur] < 0 || !goal.roads.some(r => comp[r] === comp[cur])) return false;
    const traffic = this.trafficMap(), ends = this.stopTiles(goal), back = c.k > 0 ? c.path[c.k - 1] : c.from;
    const before = this.movement(c, c.k), ax = cur % n + DIRS[before & 3][0], ay = ((cur / n) | 0) + DIRS[before & 3][1];
    const ahead = c.k + 1 < c.path.length ? c.path[c.k + 1] : (ax >= 0 && ay >= 0 && ax < n && ay < n ? ay * n + ax : -1);
    let path = null;
    if (ahead >= 0 && world.road[ahead]) {
      const rest = this.router.find(world, [ahead], goal, traffic, ends, cur) || this.router.find(world, [ahead], goal, traffic, null, cur);
      if (rest) path = [cur].concat(rest);
    }
    if (!path) path = this.router.find(world, [cur], goal, traffic, ends, back) || this.router.find(world, [cur], goal, traffic, ends) || this.router.find(world, [cur], goal, traffic);
    if (!path) return false;
    const parked = c.state === 'hold', uturn = back >= 0 && path.length > 1 && path[1] === back;
    // Only turn round on the move where nobody else is in the tile to be swept across, and only
    // change the way out of a tile before the middle of it, where the new curve leaves the old
    // one; past that, ordinary traffic leaves the road instead.
    if (uturn && !parked && !c.emergency && !this.clearToTurn(c, cur)) return false;
    const late = !uturn && !parked && c.t > 0.45 && this.movement({ path, from: back }, 0) !== before;
    if (late && !c.emergency) return false;
    const t0 = c.t, ox = c.x, oy = c.y, lane = this.laneAt(c, c.k + c.t);
    this.vacate(c);
    c.path = path;
    c.k = 0;
    c.from = uturn ? -1 : back;
    // Turning round, the vehicle keeps its place along the tile; an emergency vehicle changing its
    // way out late goes back to where the new curve leaves the old one.
    c.t = uturn ? 1 - t0 : (late ? 0.45 : t0);
    c.dest = goal.id;
    c.state = 'drive';
    c.wait = 0;
    c.kerbIn = this.kerbside(path[path.length - 1]);
    // It moves over to its lane from where it was: from the kerb, or across the road when it turns
    // round, which it does within the tile and with the tile to itself. Turning round it starts
    // far enough from the kerb to keep its tail off the buildings, and swings across nose first.
    c.pull0 = c.t;
    c.pullFrom = uturn ? -Math.min(lane, 0.49 - (HALF_LENGTH[c.kind] || HALF_LENGTH.car)) : lane;
    c.pullRun = uturn ? clamp(1 - c.t, 0.3, 0.45) : KERB_RUN;
    c.pulling = uturn || Math.abs(lane - CAR_LANE) > 0.005;
    c.turnTile = uturn && !c.emergency ? cur : -1;
    if (!c.emergency) {
      this.claim(c, 0, c.t < 0.5 ? 0 : 1);
      this.enterBox(c, 0);
    }
    c.jump = false;
    this.place(c);
    c.jx = ox - c.x;
    c.jy = oy - c.y;
    c.j0 = c.t;
    c.jump = Math.hypot(c.jx, c.jy) > 0.01;
    this.place(c);
    return true;
  }

  removeAt(i) {
    const c = this.list[i];
    this.vacate(c);
    if (c.kind === 'car') this.civilians--;
    const last = this.list.pop();
    if (i < this.list.length) this.list[i] = last;
  }

  fade(c) {
    this.vacate(c);
    c.state = 'fade';
  }

  // ---- Trips -------------------------------------------------------------------

  spawnCivilians(dt) {
    const trips = this.game.sim.trips, mood = this.updateMood();
    const want = Math.min(CAR_CAP, Math.round(trips.total * CARS_PER_RESIDENT * mood.level));
    if (this.civilians >= want) { this.spawnAcc = 0; return; }
    this.spawnAcc = Math.min(4, this.spawnAcc + dt * Math.max(3, want / 6));
    while (this.spawnAcc >= 1 && this.civilians < want) {
      this.spawnAcc -= 1;
      this.spawnTrip(mood);
    }
  }

  // One trip between a home (picked by how many live there) and a workplace, shop or park on the
  // same network. In the morning most trips head to work; in the evening most head home.
  spawnTrip(mood) {
    const world = this.game.world, trips = this.game.sim.trips, w = trips.weights;
    if (!trips.total || !w.length) return;
    const r = Math.random() * trips.total;
    let lo = 0, hi = w.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (w[mid] > r) hi = mid; else lo = mid + 1;
    }
    const home = trips.homes[lo];
    if (!home || world.buildings.get(home.id) !== home) return;
    const grp = trips.byComp.get(home.comp);
    if (!grp) return;
    const roll = Math.random();
    let pool = roll < mood.work ? grp.work : (roll < mood.work + (1 - mood.work) * 0.6 ? grp.shops : grp.fun);
    if (!pool.length) pool = grp.work.length ? grp.work : (grp.shops.length ? grp.shops : grp.fun);
    if (!pool.length) return;
    let dest = pool[Math.floor(Math.random() * pool.length)];
    if (pool === grp.work) {
      const other = pool[Math.floor(Math.random() * pool.length)];
      if (other.occ > dest.occ) dest = other;
    }
    if (dest === home || world.buildings.get(dest.id) !== dest) return;
    const back = Math.random() < mood.back;
    if (this.launch('car', back ? dest : home, back ? home : dest, false)) this.civilians++;
  }

  // ---- Police patrols --------------------------------------------------------

  spawnPatrols(dt) {
    this.patrolTimer -= dt;
    if (this.patrolTimer > 0) return;
    this.patrolTimer = 2;
    for (const st of this.game.sim.stations.police) {
      if (this.game.world.buildings.get(st.id) !== st) continue;
      const max = Math.max(1, Math.round(PATROLS_PER_STATION * st.occ / BUILDINGS[st.type].jobs));
      if (this.outFrom(st.id) >= max) continue;
      const target = this.patrolTarget(st, null);
      if (!target) continue;
      const urgent = target.crime > 0.45;
      const c = this.launch('police', st, target, urgent);
      if (!c) continue;
      c.task = { kind: 'patrol', station: st.id, legs: 0, back: false };
      this.setPatrolPace(c, urgent);
    }
  }

  setPatrolPace(c, urgent) {
    c.siren = urgent;
    c.emergency = urgent;
    c.speed = urgent ? 1.7 : 1.15;
    c.park = true;
    c.holdTime = 2.5;
  }

  // A building within the station's reach, chosen with a strong bias toward crime.
  patrolTarget(st, not) {
    const world = this.game.world, r = BUILDINGS[st.type].radius || 12;
    const cx = st.x + st.size / 2, cy = st.y + st.size / 2;
    let total = 0, pick = null;
    for (const b of world.buildings.values()) {
      if (b === st || b === not || !b.road || b.comp !== st.comp) continue;
      const dx = b.x + b.size / 2 - cx, dy = b.y + b.size / 2 - cy;
      if (dx * dx + dy * dy > r * r) continue;
      const w = 0.02 + b.crime * b.crime;
      total += w;
      if (Math.random() * total < w) pick = b;
    }
    return pick;
  }

  // After a stop: up to three calls, then back to the station.
  nextPatrolLeg(c) {
    const game = this.game, world = game.world, task = c.task;
    const st = world.buildings.get(task.station);
    const live = !!st && game.sim.stations.police.indexOf(st) >= 0;
    const here = world.buildings.get(c.dest) || null;
    task.legs++;
    let goal = live && task.legs < 3 ? this.patrolTarget(st, here) : null;
    const urgent = !!goal && goal.crime > 0.45;
    if (!goal) goal = live ? st : null;
    if (!goal || goal === here) { this.fade(c); return; }
    task.back = goal === st;
    if (task.back) {
      c.siren = false; c.emergency = false; c.speed = 1.15; c.park = false;
    } else this.setPatrolPace(c, urgent);
    if (!this.redirect(c, goal)) this.fade(c);
  }

  // ---- Fire engines (used by fire.js) ---------------------------------------------

  // Sends a fire engine from station st to building b. Returns it, or null without a route.
  sendEngine(st, b) {
    const c = this.launch('fire', st, b, true);
    if (!c) return null;
    c.siren = true;
    c.park = true;
    c.holdTime = Infinity;
    c.speed = 1.6;
    c.task = { kind: 'fire', station: st.id, target: b.id, back: false };
    return c;
  }

  // Fire engines bound for (or, with onSite, working at) building id.
  enginesFor(id, onSite) {
    let k = 0;
    for (const c of this.list) {
      const t = c.task;
      if (t && t.kind === 'fire' && !t.back && t.target === id && (!onSite || c.state === 'hold')) k++;
    }
    return k;
  }

  // Vehicles out from station id, including those on their way back.
  outFrom(id) {
    let k = 0;
    for (const c of this.list) if (c.task && c.task.station === id && c.state !== 'fade') k++;
    return k;
  }

  // Sends a service vehicle back to its station; it vanishes if there is no way back.
  recall(c) {
    const world = this.game.world, task = c.task;
    if (!task || task.back) return;
    task.back = true;
    c.siren = false;
    c.park = false;
    c.emergency = true;
    c.speed = 1.3;
    const st = world.buildings.get(task.station);
    if (!st || !this.redirect(c, st)) this.fade(c);
  }

  recallFor(id) {
    for (const c of this.list) if (c.task && c.task.kind === 'fire' && c.task.target === id) this.recall(c);
  }

  recallAll(kind) {
    for (const c of this.list) if (c.task && c.kind === kind) this.recall(c);
  }

  arrived(c) {
    const task = c.task;
    if (task && task.kind === 'patrol') {
      const b = this.game.world.buildings.get(c.dest);
      if (b) b.crime *= 0.5;
      c.siren = false;
    }
  }

  afterStop(c) {
    if (c.task && c.task.kind === 'patrol') this.nextPatrolLeg(c);
    else this.fade(c);
  }

  // A parked patrol car waits for a gap in the traffic beside it before pulling out.
  mayPullOut(c) {
    if (!c.task || c.task.kind !== 'patrol') return true;
    const tile = c.path[c.k];
    if (this.occupants.has(tile)) return false;
    for (let i = 0; i < 8; i++) if (this.cells[tile * 8 + i]) return false;
    return true;
  }

  // ---- Movement -------------------------------------------------------------------

  turning(c) {
    const m = this.movement(c, c.k);
    return (m >> 2) !== (m & 3) || this.roundIn(c, c.path[c.k]);
  }

  // Whether vehicle c is turning round in tile `tile`. It sweeps across both lanes there, so it
  // has the tile to itself (see boxBusy).
  roundIn(c, tile) { return c.turnTile === tile && c.k === 0; }

  // Whether nobody but vehicle c is in tile `tile` or has a place in it.
  clearToTurn(c, tile) {
    const list = this.occupants.get(tile);
    if (list) for (const o of list) if (o !== c) return false;
    for (let i = 0; i < 8; i++) { const o = this.cells[tile * 8 + i]; if (o && o !== c) return false; }
    return true;
  }

  // Distance from the road's centre line to vehicle c at s along its route: the right-hand lane,
  // or the kerb, which it pulls out from where its route starts and in to where it stops. A
  // vehicle given a new route moves over to its lane from where it was; turning round, it swings
  // across the road at once, nose first, and straightens up in its lane by the end of the tile.
  laneAt(c, s) {
    let lane = CAR_LANE;
    if (c.pulling && s < c.pull0 + c.pullRun) {
      const x = clamp((s - c.pull0) / c.pullRun, 0, 1);
      lane += (c.pullFrom - CAR_LANE) * (c.pullFrom < 0 ? 1 - Math.sin(x * Math.PI / 2) : 1 - smoothstep(0, 1, x));
    }
    const end = c.path.length - 1 + STOP_AT;
    if (c.kerbIn && s > end - KERB_RUN) lane += (KERB_LANE - lane) * smoothstep(end - KERB_RUN, end, s);
    return lane;
  }

  // Position, lane offset and heading of vehicle c at tile k of its route, t of the way across,
  // keeping to the right-hand lane or the kerb (see laneAt). Writes x, y, ox, oy and dir into out.
  curvePoint(c, k, t, out) {
    const n = this.game.world.n, cur = c.path[k], m = this.movement(c, k), din = m >> 2, dout = m & 3;
    const mx = cur % n + 0.5, my = ((cur / n) | 0) + 0.5;
    const ex = mx - DIRS[din][0] / 2, ey = my - DIRS[din][1] / 2, xx = mx + DIRS[dout][0] / 2, xy = my + DIRS[dout][1] / 2;
    const u = 1 - t;
    let tx = 2 * u * (mx - ex) + 2 * t * (xx - mx), ty = 2 * u * (my - ey) + 2 * t * (xy - my);
    const len = Math.hypot(tx, ty);
    if (len > 1e-4) {
      tx /= len; ty /= len;
      const lane = this.laneAt(c, k + t);
      out.ox = -ty * lane;
      out.oy = tx * lane;
      out.dir = Math.abs(tx) > Math.abs(ty) ? (tx > 0 ? 1 : 3) : (ty > 0 ? 2 : 0);
    }
    out.x = u * u * ex + 2 * u * t * mx + t * t * xx + out.ox;
    out.y = u * u * ey + 2 * u * t * my + t * t * xy + out.oy;
  }

  place(c) {
    const s = c.k + c.t, p = this.probe2;
    this.curvePoint(c, c.k, c.t, c);
    this.blend(c, s, c);
    if (c.jump && s >= c.j0 + JUMP_RUN) c.jump = false;
    // Heading: the way the vehicle is actually moving, lane changes included, so that it never
    // slides sideways.
    const e = s + 0.02, k = Math.min(c.path.length - 1, Math.floor(e));
    this.curvePoint(c, k, e - k, p);
    this.blend(c, e, p);
    const dx = p.x - c.x, dy = p.y - c.y;
    if (dx * dx + dy * dy > 1e-10) c.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    c.z = groundZ(this.game.world, c.x, c.y);
  }

  // Adds what is left of a jump to a new route to point `out` of vehicle c at s along its route.
  blend(c, s, out) {
    if (!c.jump) return;
    const f = 1 - smoothstep(c.j0, c.j0 + JUMP_RUN, s);
    out.x += c.jx * f;
    out.y += c.jy * f;
  }

  // Moves vehicle c along its route. Returns false once it has gone.
  step(c, dt, traffic) {
    if (c.state === 'hold') {
      c.alpha = Math.min(1, c.alpha + dt * 2.5);
      c.hold -= dt;
      if (c.hold <= 0 && this.mayPullOut(c)) this.afterStop(c);
      return true;
    }
    if (c.state === 'fade') {
      c.alpha -= dt * 2.5;
      return c.alpha > 0;
    }
    const L = c.path.length, end = L - 1 + STOP_AT;
    const start = c.k + c.t;
    let s = start;
    // A vehicle sent on a new route that ends where it already is stops there, never backs up.
    let target = Math.max(s, Math.min(end, s + dt * c.speed * (c.emergency || !this.turning(c) ? 1 : 0.7)));
    let blocked = false;
    if (!c.emergency) {
      // Claim lane cells ahead. Stop short of a car in the next cell, and before a tile where
      // crossing traffic has the way.
      for (let guard = 0; guard < 6; guard++) {
        const hs = Math.floor(s * 2), cellEnd = (hs + 1) / 2;
        if (target <= cellEnd - CAR_GAP) break;
        const nk = (hs + 1) >> 1, half = (hs + 1) & 1;
        if (nk >= L) break;
        const key = this.cellKey(c, nk, half);
        let other = this.cells[key];
        if (other === c) other = null;
        const front = other || (half === 1 ? this.sameEntryAhead(c, nk) : null);
        if (front) {
          const f = (front.k + front.t) * 2;
          const room = this.spatialRoom(c, s, Math.min(target, cellEnd - Math.max(0.002, CAR_GAP - (f - Math.floor(f)) / 2)), front);
          if (target > room) { target = Math.max(s, room); blocked = true; }
        }
        if (other) break;
        if (half === 0 && !this.mayEnter(c, nk)) {
          const room = cellEnd - BOX_GAP;
          if (target > room) { target = Math.max(s, room); blocked = true; }
          break;
        }
        if (target < cellEnd) break;
        this.release(c);
        this.cells[key] = c;
        c.cell = key;
        if (half === 0) this.enterBox(c, nk);
        s = cellEnd;
      }
    }
    if (blocked && target - start < dt * 0.05) {
      c.wait += dt;
      if (c.wait > CAR_PATIENCE) { this.gaveUp++; this.fade(c); return true; }
    } else c.wait = 0;
    c.k = Math.min(L - 1, Math.floor(target));
    c.t = target - c.k;
    if (traffic) traffic[c.path[c.k]] += dt;
    this.place(c);
    c.alpha = Math.min(1, c.alpha + dt * 2.5, c.park ? 1 : (end - target) / FADE_RUN);
    if (target >= end - 1e-6) {
      if (!c.park) return false;
      this.vacate(c);
      c.state = 'hold';
      c.hold = c.holdTime;
      this.arrived(c);
    }
    return true;
  }

  // After the map changes: vehicles whose road vanished go, and broken routes are planned again.
  validate() {
    const world = this.game.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (!world.road[c.path[c.k]]) { this.removeAt(i); continue; }
      if (c.state === 'fade') continue;
      const dest = world.buildings.get(c.dest);
      const engine = c.task && c.task.kind === 'fire' && !c.task.back;
      if (!dest) {
        if (engine) this.recall(c);
        else if (c.state !== 'hold') this.fade(c);
        continue;
      }
      if (c.state === 'hold') continue;
      let broken = false;
      for (let j = c.k + 1; j < c.path.length; j++) if (!world.road[c.path[j]]) { broken = true; break; }
      if (!broken || this.redirect(c, dest)) continue;
      if (engine) this.recall(c);
      else this.fade(c);
    }
  }

  update(dt) {
    const world = this.game.world;
    if (this.cellN !== world.n) this.clear();
    if (this.version !== world.version) {
      this.version = world.version;
      this.validate();
    }
    if (dt <= 0) return;
    const traffic = this.trafficMap();
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (!this.step(this.list[i], dt, traffic)) this.removeAt(i);
    }
    this.spawnCivilians(dt);
    this.spawnPatrols(dt);
  }
}

// Particles. Those with an anchor building (bx, by, bs) are drawn just in front of it.
class Particles {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.smokeTimer = 0;
  }

  clear() { this.list.length = 0; }

  add(kind, x, y, z, vx, vy, vz, r, grow, a, life, anchor) {
    if (this.list.length >= (kind === 'smoke' ? SMOKE_CAP : PARTICLE_CAP)) return null;
    const p = {
      kind, x, y, z, vx, vy, vz, r, grow, a, a0: a, life, max: life, floor: z,
      bx: anchor ? anchor.x : 0, by: anchor ? anchor.y : 0, bs: anchor ? anchor.size || 1 : 0,
    };
    this.list.push(p);
    return p;
  }

  // Puffs of dust (or soot) over a building's footprint.
  burst(b, count, kind) {
    const s = b.size || 1, z = LAND_Z + (b.base || 0) * HEIGHT_STEP + 0.05, soot = kind === 'soot';
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2, sp = (0.3 + Math.random() * 0.6) * (soot ? 0.4 : 1);
      this.add(soot ? 'soot' : 'dust', b.x + Math.random() * s, b.y + Math.random() * s, z + (soot ? Math.random() * 0.4 : 0),
        Math.cos(ang) * sp, Math.sin(ang) * sp, soot ? 0.25 + Math.random() * 0.3 : 0.4 + Math.random() * 0.5,
        0.07 + Math.random() * 0.08 * Math.sqrt(s), soot ? 0.22 : 0.25, soot ? 0.6 : 0.7,
        soot ? 1.6 + Math.random() * 1.2 : 0.7 + Math.random() * 0.5, b);
    }
  }

  burstTile(x, y, count) {
    const z = groundZ(this.game.world, x + 0.5, y + 0.5) + 0.05;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2, sp = 0.3 + Math.random() * 0.5;
      this.add('dust', x + Math.random(), y + Math.random(), z, Math.cos(ang) * sp, Math.sin(ang) * sp,
        0.4 + Math.random() * 0.4, 0.06 + Math.random() * 0.06, 0.25, 0.7, 0.6 + Math.random() * 0.4, null);
    }
  }

  // dt drives existing particles in real time; gameDt controls factory smoke.
  update(dt, gameDt) {
    const world = this.game.world;
    this.smokeTimer += gameDt;
    if (this.smokeTimer >= 0.3) {
      this.smokeTimer = 0;
      for (const b of world.buildings.values()) {
        if (b.type !== BT.FACTORY || b.occ <= 0 || b.fire > 0) continue;
        this.add('smoke', b.x + FACTORY_SMOKE[0] + (Math.random() - 0.5) * 0.05, b.y + FACTORY_SMOKE[1],
          LAND_Z + b.base * HEIGHT_STEP + FACTORY_SMOKE[2], 0.05 + Math.random() * 0.05, -0.14 - Math.random() * 0.06,
          0.22 + Math.random() * 0.08, 0.06, 0.09, 0.5, 3.5, b);
      }
    }
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list[i] = list[list.length - 1]; list.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.kind === 'dust') {
        p.vx *= 0.9; p.vy *= 0.9; p.vz -= 1.2 * dt;
        if (p.z < p.floor) { p.z = p.floor; p.vz = 0; }
      } else if (p.kind !== 'smoke') {
        p.vx *= 0.97; p.vy *= 0.97;
      }
      p.r += p.grow * dt;
      p.a = p.a0 * Math.min(1, p.life / p.max * 1.6);
    }
  }
}
