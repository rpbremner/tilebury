'use strict';
/* Moving things: cars that wander the road network, and particles
   (factory smoke, construction dust). */

const CAR_LANE = 0.15;

class Cars {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.spawnTimer = 0;
    this.roadTiles = [];
    this.roadVersion = -1;
  }

  clear() { this.list.length = 0; this.roadVersion = -1; }

  targetCount() {
    const s = this.game.sim.stats;
    return Math.min(180, Math.floor(Math.min(s.roads * 0.4, 1 + s.pop / 10 + s.workers / 25)));
  }

  // Road tiles with at least one connected neighbour, refreshed when the map changes.
  drivableTiles() {
    const world = this.game.world;
    if (this.roadVersion !== world.version) {
      this.roadVersion = world.version;
      this.roadTiles.length = 0;
      const n = world.n;
      for (let i = 0; i < world.road.length; i++) {
        if (world.road[i] && world.roadMask(i % n, (i / n) | 0)) this.roadTiles.push(i);
      }
    }
    return this.roadTiles;
  }

  // Cars move from the entry edge of tile b to the exit edge toward tile c,
  // following a quadratic curve through b's centre.
  spawn() {
    const world = this.game.world, n = world.n;
    const tiles = this.drivableTiles();
    if (!tiles.length) return;
    const i = tiles[Math.floor(Math.random() * tiles.length)];
    const x = i % n, y = (i / n) | 0;
    const m = world.roadMask(x, y);
    const opts = [0, 1, 2, 3].filter(d => m & (1 << d));
    const d = opts[Math.floor(Math.random() * opts.length)];
    const c = {
      ax: x - DIRS[d][0], ay: y - DIRS[d][1], bx: x, by: y, cx: x + DIRS[d][0], cy: y + DIRS[d][1],
      t: Math.random(), speed: 0.8 + Math.random() * 0.5, color: Math.floor(Math.random() * CAR_COLORS.length),
      life: 25 + Math.random() * 50, alpha: 0, x: x + 0.5, y: y + 0.5, dir: d, ox: 0, oy: 0,
    };
    this.place(c);
    this.list.push(c);
  }

  nextTile(c) {
    const world = this.game.world;
    const m = world.roadMask(c.bx, c.by);
    const options = [];
    let straight = -1;
    for (let d = 0; d < 4; d++) {
      if (!(m & (1 << d))) continue;
      const nx = c.bx + DIRS[d][0], ny = c.by + DIRS[d][1];
      if (nx === c.ax && ny === c.ay) continue;
      options.push(d);
      if (nx - c.bx === c.bx - c.ax && ny - c.by === c.by - c.ay) straight = d;
    }
    if (!options.length) return [c.ax, c.ay];
    const d = straight >= 0 && Math.random() < 0.55 ? straight : options[Math.floor(Math.random() * options.length)];
    return [c.bx + DIRS[d][0], c.by + DIRS[d][1]];
  }

  place(c) {
    const ex = (c.ax + c.bx) / 2 + 0.5, ey = (c.ay + c.by) / 2 + 0.5;
    const xx = (c.bx + c.cx) / 2 + 0.5, xy = (c.by + c.cy) / 2 + 0.5;
    const mx = c.bx + 0.5, my = c.by + 0.5, t = c.t, u = 1 - t;
    const px = u * u * ex + 2 * u * t * mx + t * t * xx;
    const py = u * u * ey + 2 * u * t * my + t * t * xy;
    let tx = 2 * u * (mx - ex) + 2 * t * (xx - mx);
    let ty = 2 * u * (my - ey) + 2 * t * (xy - my);
    const len = Math.hypot(tx, ty);
    if (len > 1e-4) {
      tx /= len; ty /= len;
      c.ox = -ty * CAR_LANE; c.oy = tx * CAR_LANE;
      c.dir = Math.abs(tx) > Math.abs(ty) ? (tx > 0 ? 1 : 3) : (ty > 0 ? 2 : 0);
    }
    c.x = px + c.ox;
    c.y = py + c.oy;
  }

  update(dt) {
    const world = this.game.world;
    if (dt <= 0) return;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (!world.hasRoad(c.bx, c.by)) { this.list.splice(i, 1); continue; }
      if (!world.hasRoad(c.cx, c.cy)) {
        const [nx, ny] = this.nextTile(c);
        if (!world.hasRoad(nx, ny) && !(nx === c.ax && ny === c.ay)) { c.cx = c.ax; c.cy = c.ay; } else { c.cx = nx; c.cy = ny; }
      }
      c.t += dt * c.speed;
      let guard = 0;
      while (c.t >= 1 && guard++ < 4) {
        c.t -= 1;
        c.ax = c.bx; c.ay = c.by;
        c.bx = c.cx; c.by = c.cy;
        if (!world.hasRoad(c.bx, c.by)) break;
        const [nx, ny] = this.nextTile(c);
        c.cx = nx; c.cy = ny;
      }
      c.life -= dt;
      c.alpha = c.life < 1 ? Math.max(0, c.life) : Math.min(1, c.alpha + dt * 2);
      if (c.life <= 0 || !world.hasRoad(c.bx, c.by)) { this.list.splice(i, 1); continue; }
      this.place(c);
    }
    const target = this.targetCount();
    this.spawnTimer -= dt;
    if (this.list.length < target && this.spawnTimer <= 0) {
      this.spawn();
      this.spawnTimer = 0.15;
    } else if (this.list.length > target + 3) {
      const c = this.list[Math.floor(Math.random() * this.list.length)];
      if (c.life > 1) c.life = 1;
    }
  }
}

class Particles {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.smokeTimer = 0;
  }

  clear() { this.list.length = 0; }

  add(p) {
    if (this.list.length < 600) this.list.push(p);
  }

  burst(x, y, size, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2, sp = 0.3 + Math.random() * 0.6;
      this.add({
        kind: 'dust', x: x + Math.random() * size, y: y + Math.random() * size, z: LAND_Z + 0.05,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz: 0.4 + Math.random() * 0.5,
        r: 0.07 + Math.random() * 0.08, grow: 0.25, a: 0.7, a0: 0.7, life: 0.7 + Math.random() * 0.5, max: 1.2,
      });
    }
  }

  // dt drives existing particles in real time; gameDt controls smoke emission.
  update(dt, gameDt) {
    this.smokeTimer += gameDt;
    if (this.smokeTimer >= 0.3) {
      this.smokeTimer = 0;
      for (const b of this.game.world.buildings.values()) {
        if (b.type !== BT.FACTORY || b.occ <= 0) continue;
        this.add({
          kind: 'smoke', x: b.x + FACTORY_SMOKE[0] + (Math.random() - 0.5) * 0.05, y: b.y + FACTORY_SMOKE[1],
          z: LAND_Z + FACTORY_SMOKE[2], vx: 0.05 + Math.random() * 0.05, vy: -0.14 - Math.random() * 0.06,
          vz: 0.22 + Math.random() * 0.08, r: 0.06, grow: 0.09, a: 0.5, a0: 0.5, life: 3.5, max: 3.5,
        });
      }
    }
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list[i] = list[list.length - 1]; list.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.kind === 'dust') { p.vx *= 0.9; p.vy *= 0.9; p.vz -= 1.2 * dt; if (p.z < LAND_Z) { p.z = LAND_Z; p.vz = 0; } }
      p.r += p.grow * dt;
      p.a = p.a0 * Math.min(1, p.life / p.max * 1.6);
    }
  }
}
