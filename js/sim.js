'use strict';
/* City simulation: road access, influence maps (parks, shops, civic, pollution,
   nature), population growth, jobs, R/C/I demand and the monthly budget. */

class Sim {
  constructor(game) {
    this.game = game;
    this.dirty = true;
    this.tick = 0;
    this.maps = null;
    this.stats = this.emptyStats();
  }

  emptyStats() {
    return {
      pop: 0, cap: 0, jobs: 0, workers: 0, labor: 0, unemp: 0, happy: null,
      demand: { r: 1, c: 0, i: 0 }, income: 0, upkeep: 0, roads: 0, bridges: 0,
    };
  }

  reset() {
    this.dirty = true;
    this.tick = 0;
    this.maps = null;
    this.stats = this.emptyStats();
  }

  markDirty() { this.dirty = true; }

  recompute() {
    const world = this.game.world, n = world.n, len = n * n;
    if (!this.maps || this.maps.n !== n) {
      this.maps = {
        n, park: new Float32Array(len), shop: new Float32Array(len), civic: new Float32Array(len),
        poll: new Float32Array(len), nature: new Float32Array(len),
      };
    }
    const m = this.maps;
    m.park.fill(0); m.shop.fill(0); m.civic.fill(0); m.poll.fill(0);
    for (const b of world.buildings.values()) {
      b.road = world.hasRoadAccess(b);
      const cx = b.x + b.size / 2, cy = b.y + b.size / 2;
      if (b.type === BT.PARK) stampInfluence(m.park, n, cx, cy, 5, 1);
      else if (b.type === BT.TOWNHALL) stampInfluence(m.civic, n, cx, cy, 10, 1);
      else if (b.type === BT.SHOP) stampInfluence(m.shop, n, cx, cy, 6, 0.8);
      else if (b.type === BT.OFFICE) stampInfluence(m.shop, n, cx, cy, 5, 0.5);
      else if (b.type === BT.FACTORY) stampInfluence(m.poll, n, cx, cy, 7, 1.2);
    }
    computeNature(world, m.nature);
    const rc = world.countRoads();
    this.stats.roads = rc.roads;
    this.stats.bridges = rc.bridges;
    this.dirty = false;
  }

  // Influence factors at a building's central tile (each 0..1).
  factorsFor(b) {
    if (this.dirty || !this.maps) this.recompute();
    const m = this.maps, n = this.game.world.n;
    const i = (b.y + (b.size >> 1)) * n + (b.x + (b.size >> 1));
    return {
      park: Math.min(1, m.park[i]), shop: Math.min(1, m.shop[i]), civic: Math.min(1, m.civic[i]),
      poll: Math.min(1, m.poll[i]), nature: m.nature[i],
    };
  }

  step() {
    const game = this.game, world = game.world;
    if (this.dirty || !this.maps) this.recompute();
    let pop = 0, cap = 0, jobs = 0, comJobs = 0, indJobs = 0, upkeep = 0;
    for (const b of world.buildings.values()) {
      const def = BUILDINGS[b.type];
      upkeep += def.upkeep || 0;
      if (def.kind === 'res') { pop += b.occ; cap += def.residents; }
      else if (def.jobs && b.road) {
        jobs += def.jobs;
        if (def.kind === 'com') comJobs += def.jobs;
        else if (def.kind === 'ind') indJobs += def.jobs;
      }
    }
    const labor = Math.round(pop * 0.55);
    const fill = jobs > 0 ? Math.min(1, labor / jobs) : 0;
    const employedTarget = Math.min(labor, jobs);
    const unemp = labor > 0 ? (labor - employedTarget) / labor : 0;
    const demand = {
      r: clamp((jobs - labor + 24) / (20 + 0.3 * labor), -1, 1),
      c: clamp((0.25 * pop - comJobs + 8) / (12 + 0.1 * pop), -1, 1),
      i: clamp((0.3 * pop - indJobs + 8) / (12 + 0.1 * pop), -1, 1),
    };

    let happySum = 0, happyWeight = 0, workers = 0;
    for (const b of world.buildings.values()) {
      const def = BUILDINGS[b.type];
      if (def.kind === 'res') {
        const f = this.factorsFor(b);
        let h = 50 + 20 * f.park + 12 * f.shop + 14 * f.civic + 10 * f.nature - 48 * f.poll - 25 * unemp;
        if (!b.road) h -= 35;
        h = clamp(h, 0, 100);
        b.happy += (h - b.happy) * 0.3;
        const share = clamp(0.15 + 0.85 * h / 100 + 0.25 * demand.r, 0, 1);
        const want = b.road ? Math.round(def.residents * share) : 0;
        if (want > b.occ) {
          if (Math.random() < 0.6) {
            b.occ = Math.min(want, b.occ + Math.max(1, Math.round(def.residents * 0.07 * (0.5 + Math.random()))));
          }
        } else if (want < b.occ && Math.random() < 0.35) {
          b.occ = Math.max(want, b.occ - Math.max(1, Math.round(def.residents * 0.05)));
        }
        const wgt = Math.max(1, b.occ);
        happySum += b.happy * wgt;
        happyWeight += wgt;
      } else if (def.jobs) {
        const target = b.road ? Math.round(def.jobs * fill) : 0;
        const stepSize = Math.max(1, Math.round(def.jobs * 0.1));
        if (b.occ < target) b.occ = Math.min(target, b.occ + stepSize);
        else if (b.occ > target) b.occ = Math.max(target, b.occ - stepSize);
        workers += b.occ;
      }
    }

    const s = this.stats;
    s.pop = pop; s.cap = cap; s.jobs = jobs; s.workers = workers; s.labor = labor; s.unemp = unemp;
    s.happy = happyWeight > 0 ? happySum / happyWeight : null;
    s.demand = demand;
    s.income = Math.round(pop * TAX_PER_RESIDENT + workers * TAX_PER_WORKER);
    s.upkeep = Math.round(upkeep + s.roads * ROAD_UPKEEP + s.bridges * (BRIDGE_UPKEEP - ROAD_UPKEEP));

    this.tick++;
    if (this.tick % TICKS_PER_MONTH === 0) game.endMonth(s.income - s.upkeep);
  }
}

function stampInfluence(map, n, cx, cy, r, strength) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(n - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(n - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= r) map[y * n + x] += strength * (1 - d / (r + 1));
    }
  }
}

// Homes near water and trees enjoy a small happiness bonus.
function computeNature(world, out) {
  const n = world.n, terrain = world.terrain, deco = world.deco;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let water = 0, trees = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= n) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= n) continue;
          const j = yy * n + xx;
          if (terrain[j] === TERRAIN.WATER) water++;
          else if (isTreeDeco(deco[j])) trees++;
        }
      }
      out[y * n + x] = Math.min(1, water * 0.12 + trees * 0.08);
    }
  }
}
