'use strict';
/* Fires. Now and then a building catches fire; a staffed fire station nearby makes that much
   rarer. A fire grows until engines from the nearest fire stations on the same road network
   arrive and put it out. Left alone it burns the building down to ruins. Flames can spread to
   neighbouring buildings and trees, and from tree to tree. */

const FIRE_RATE = 1 / 60000;   // chance per second that a building of fire risk 1 catches fire
const FIRE_GROW = 1 / 25;      // intensity (0..1) gained per second while nobody fights the fire
const FIRE_FIGHT = 1 / 7;      // intensity removed per second by each fire engine on site
const FIRE_RUIN = 26;          // intensity-seconds of burning that bring down a 1x1 building
const TREE_BURN = 9;           // seconds a clump of trees burns
const FIRE_TICK = 0.5;
const ENGINES_PER_STATION = 2;

class Fires {
  constructor(game) {
    this.game = game;
    this.trees = new Map();    // burning tree tile -> seconds left
    this.burning = [];         // buildings on fire, refreshed every tick
    this.acc = 0;
    this.time = 0;
    this.lastAlarm = -1e9;
    this.lastNews = -1e9;
  }

  reset() {
    this.trees.clear();
    this.burning.length = 0;
    this.acc = 0;
  }

  update(dt, gameDt) {
    if (gameDt > 0) {
      this.acc += gameDt;
      while (this.acc >= FIRE_TICK) {
        this.acc -= FIRE_TICK;
        this.tick(FIRE_TICK);
      }
    }
    this.effects(dt);
  }

  ruinAt(b) { return FIRE_RUIN * (1 + 0.35 * (b.size - 1)); }

  tick(dt) {
    const game = this.game, world = game.world, sim = game.sim, m = sim.maps;
    this.time += dt;
    if (!game.settings.fires || !m || m.n !== world.n) { this.burning.length = 0; return; }
    const doomed = [];
    for (const b of world.buildings.values()) {
      if (b.fire > 0) {
        const crew = game.cars.enginesFor(b.id, true);
        if (crew > 0) b.fire -= FIRE_FIGHT * crew * dt;
        else b.fire = Math.min(1, b.fire + FIRE_GROW * dt);
        if (b.fire <= 0) { this.putOut(b); continue; }
        b.burn += b.fire * dt;
        if (b.burn >= this.ruinAt(b)) { doomed.push(b); continue; }
        if (b.fire > 0.5) this.spreadFrom(b, dt);
        if (this.time >= (b.nextCall || 0)) this.call(b);
      } else {
        const risk = BUILDINGS[b.type].fireRisk;
        if (!(risk > 0)) continue;
        const cover = Math.min(1, m.fire[sim.centre(b)]);
        if (Math.random() < FIRE_RATE * risk * b.size * (1 - 0.85 * cover) * dt) this.ignite(b);
      }
    }
    const treesChanged = this.tickTrees(dt);
    for (const b of doomed) this.destroy(b);
    this.burning.length = 0;
    for (const b of world.buildings.values()) if (b.fire > 0) this.burning.push(b);
    if (treesChanged) world.version++;
    if (doomed.length || treesChanged) game.afterChange();
  }

  // Burning trees burn out, and can set fire to neighbouring trees and buildings.
  tickTrees(dt) {
    const world = this.game.world, n = world.n, m = this.game.sim.maps;
    if (!this.trees.size) return false;
    let changed = false;
    const lit = [];
    for (const [i, left] of this.trees) {
      if (!isTreeDeco(world.deco[i]) || world.bld[i] || world.road[i]) { this.trees.delete(i); continue; }
      if (left <= dt) { world.deco[i] = 0; this.trees.delete(i); changed = true; continue; }
      this.trees.set(i, left - dt);
      const x = i % n, y = (i / n) | 0, damp = 1 - 0.5 * Math.min(1, m.fire[i]);
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        if (world.bld[j]) {
          const nb = world.buildings.get(world.bld[j]);
          if (nb && nb.fire <= 0 && Math.random() < 0.006 * BUILDINGS[nb.type].fireRisk * damp * dt) this.ignite(nb);
        } else if (isTreeDeco(world.deco[j]) && !this.trees.has(j) && Math.random() < 0.022 * damp * dt) lit.push(j);
      }
    }
    for (const j of lit) if (this.trees.size < 80) this.trees.set(j, TREE_BURN);
    return changed;
  }

  // A strong fire can jump to buildings and trees on the tiles around it.
  spreadFrom(b, dt) {
    const world = this.game.world, n = world.n, m = this.game.sim.maps, s = b.size;
    for (let side = 0; side < 4; side++) {
      for (let j = 0; j < s; j++) {
        const x = side === 0 ? b.x + j : (side === 1 ? b.x + s : (side === 2 ? b.x + j : b.x - 1));
        const y = side === 0 ? b.y - 1 : (side === 1 ? b.y + j : (side === 2 ? b.y + s : b.y + j));
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const i = y * n + x, damp = 1 - 0.6 * Math.min(1, m.fire[i]);
        const id = world.bld[i];
        if (id) {
          const nb = world.buildings.get(id);
          if (nb && nb.fire <= 0 && Math.random() < 0.012 * b.fire * BUILDINGS[nb.type].fireRisk * damp * dt) this.ignite(nb);
        } else if (isTreeDeco(world.deco[i]) && !this.trees.has(i) && this.trees.size < 80 && Math.random() < 0.03 * b.fire * damp * dt) {
          this.trees.set(i, TREE_BURN);
        }
      }
    }
  }

  ignite(b) {
    const game = this.game;
    if (b.fire > 0 || !(BUILDINGS[b.type].fireRisk > 0) || !game.settings.fires) return;
    b.fire = 0.25;
    b.burn = 0;
    this.call(b);
    if (game.clock - this.lastAlarm > 5) {
      this.lastAlarm = game.clock;
      game.ui.toast(`${BUILDINGS[b.type].name} on fire!`, 'bad');
      game.sfx.play('alarm');
    }
  }

  // Sends engines from the nearest fire stations with engines to spare: two for big or fierce fires.
  call(b) {
    const game = this.game, world = game.world, cars = game.cars;
    b.nextCall = this.time + 2;
    const wanted = b.size >= 3 || b.fire > 0.75 ? 2 : 1;
    let have = cars.enginesFor(b.id, false);
    if (have >= wanted || !b.roads || !b.roads.length) return;
    const cx = b.x + b.size / 2, cy = b.y + b.size / 2;
    const dist = (st) => Math.abs(st.x + st.size / 2 - cx) + Math.abs(st.y + st.size / 2 - cy);
    const options = game.sim.stations.fire.filter(st => st !== b && st.fire <= 0 && world.buildings.get(st.id) === st &&
      cars.outFrom(st.id) < Math.max(1, Math.round(ENGINES_PER_STATION * st.occ / BUILDINGS[st.type].jobs)));
    options.sort((p, q) => dist(p) - dist(q));
    for (const st of options) {
      if (have >= wanted) break;
      if (cars.sendEngine(st, b)) have++;
    }
  }

  putOut(b) {
    const game = this.game;
    b.fire = 0;
    b.burn = 0;
    game.cars.recallFor(b.id);
    if (game.clock - this.lastNews > 4) {
      this.lastNews = game.clock;
      game.ui.toast(`${BUILDINGS[b.type].name} fire put out`, 'good');
    }
  }

  destroy(b) {
    const game = this.game, world = game.world;
    game.cars.recallFor(b.id);
    const selected = game.selectedId === b.id;
    world.removeBuilding(b.id);
    const r = world.addBuilding(BT.RUINS, b.x, b.y, b.type, 0, b.size);
    r.born = game.clock;
    game.particles.burst(r, 10 + b.size * 8, 'soot');
    if (selected) game.select(r.id);
    game.ui.toast(`${BUILDINGS[b.type].name} burned down`, 'bad');
    game.sfx.play('collapse');
  }

  extinguishAll() {
    for (const b of this.game.world.buildings.values()) { b.fire = 0; b.burn = 0; }
    this.trees.clear();
    this.burning.length = 0;
    this.game.cars.recallAll('fire');
  }

  // Inspector line for a burning building.
  status(b) {
    if (!(b.fire > 0)) return '';
    const cars = this.game.cars;
    if (cars.enginesFor(b.id, true)) return 'On fire: firefighters are putting it out.';
    if (cars.enginesFor(b.id, false)) return 'On fire: a fire engine is on its way.';
    if (!this.game.sim.stations.fire.length) return 'On fire! Build a fire station to send engines.';
    return 'On fire! No free fire engine can reach it yet.';
  }

  // Flames and smoke, emitted in real time so fires still flicker while the game is paused.
  effects(dt) {
    if (dt <= 0) return;
    const world = this.game.world, parts = this.game.particles;
    const count = (expected) => {
      const f = Math.floor(expected);
      return f + (Math.random() < expected - f ? 1 : 0);
    };
    for (const b of this.burning) {
      if (!(b.fire > 0) || world.buildings.get(b.id) !== b) continue;
      const look = buildingLook(b), top = buildingTop(b.type, look.vc, look.size), s = b.size;
      const z0 = LAND_Z + b.base * HEIGHT_STEP;
      for (let k = count(dt * (4 + 9 * b.fire) * s); k > 0; k--) {
        parts.add('flame', b.x + 0.12 + Math.random() * (s - 0.24), b.y + 0.12 + Math.random() * (s - 0.24),
          z0 + Math.random() * top * 0.85, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1, 0.5 + Math.random() * 0.4,
          0.1 + Math.random() * 0.1 + 0.05 * Math.sqrt(s), 0.06, 0.95 * Math.min(1, 0.4 + b.fire), 0.45 + Math.random() * 0.35, b);
      }
      for (let k = count(dt * (1 + 2.5 * b.fire) * s); k > 0; k--) {
        parts.add('soot', b.x + 0.2 + Math.random() * (s - 0.4), b.y + 0.2 + Math.random() * (s - 0.4),
          z0 + top * (0.6 + 0.4 * Math.random()), 0.08 + Math.random() * 0.06, -0.1 - Math.random() * 0.08,
          0.35 + Math.random() * 0.2, 0.1 + 0.04 * s, 0.22, 0.55, 2.8 + Math.random(), b);
      }
    }
    const n = world.n;
    for (const i of this.trees.keys()) {
      const x = i % n, y = (i / n) | 0, z0 = groundZ(world, x + 0.5, y + 0.5);
      for (let k = count(dt * 6); k > 0; k--) {
        parts.add('flame', x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.6, z0 + Math.random() * 0.6,
          0, 0, 0.5 + Math.random() * 0.3, 0.1 + Math.random() * 0.08, 0.05, 0.9, 0.4 + Math.random() * 0.3, null);
      }
      if (Math.random() < dt * 1.5) {
        parts.add('soot', x + 0.5, y + 0.5, z0 + 0.7, 0.08, -0.12, 0.35, 0.1, 0.2, 0.45, 2.5, null);
      }
    }
  }
}
