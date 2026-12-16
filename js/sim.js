'use strict';
/* City simulation: road networks and road access, influence maps (parks, shops, civic pride,
   pollution, nature, police and fire cover, crime, traffic), population, jobs within reach,
   happiness, demand and the monthly budget. Workers can only take jobs on their own road
   network, so a town split into unconnected parts has separate job markets. */

const LABOR_SHARE = 0.55;   // share of residents who look for work
const TRAFFIC_HEAVY = 8;    // smoothed traffic on a road tile that counts as jammed

class Sim {
  constructor(game) {
    this.game = game;
    this.dirty = true;
    this.tick = 0;
    this.maps = null;
    this.comp = null;
    this.compCount = 0;
    this.stats = this.emptyStats();
    this.trips = { homes: [], weights: [], total: 0, byComp: new Map() };
    this.stations = { police: [], fire: [] };
  }

  emptyStats() {
    return {
      pop: 0, cap: 0, jobs: 0, workers: 0, labor: 0, unemp: 0, happy: null, crime: 0,
      demand: { r: 1, c: 0, i: 0 }, income: 0, upkeep: 0, roads: 0, bridges: 0, networks: 0,
    };
  }

  reset() {
    this.dirty = true;
    this.tick = 0;
    this.maps = null;
    this.comp = null;
    this.stats = this.emptyStats();
    this.trips = { homes: [], weights: [], total: 0, byComp: new Map() };
    this.stations = { police: [], fire: [] };
  }

  markDirty() { this.dirty = true; }

  ensureMaps() {
    const n = this.game.world.n, len = n * n;
    if (!this.maps || this.maps.n !== n) {
      const f = () => new Float32Array(len);
      this.maps = { n, park: f(), shop: f(), civic: f(), poll: f(), nature: f(), police: f(), fire: f(), crime: f(), traffic: f() };
      this.comp = new Int32Array(len);
    }
    return this.maps;
  }

  // Connected road networks: a component id per road tile, -1 elsewhere.
  buildNetwork() {
    const world = this.game.world, n = world.n, len = n * n, comp = this.comp;
    comp.fill(-1);
    const stack = new Int32Array(len), sizes = [];
    let id = 0;
    for (let s = 0; s < len; s++) {
      if (!world.road[s] || comp[s] >= 0) continue;
      let top = 0, size = 0;
      stack[top++] = s;
      comp[s] = id;
      while (top) {
        const i = stack[--top], x = i % n, y = (i / n) | 0;
        size++;
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
          if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
          const j = ny * n + nx;
          if (world.road[j] && comp[j] < 0) { comp[j] = id; stack[top++] = j; }
        }
      }
      sizes.push(size);
      id++;
    }
    this.compCount = id;
    this.compSize = sizes;
  }

  recompute() {
    const world = this.game.world, n = world.n, m = this.ensureMaps();
    m.park.fill(0); m.shop.fill(0); m.civic.fill(0); m.poll.fill(0);
    this.buildNetwork();
    for (const b of world.buildings.values()) {
      const roads = [], s = b.size;
      for (let i = 0; i < s; i++) {
        const sides = [[b.x + i, b.y - 1], [b.x + i, b.y + s], [b.x - 1, b.y + i], [b.x + s, b.y + i]];
        for (const [x, y] of sides) if (world.hasRoad(x, y)) roads.push(y * n + x);
      }
      b.roads = roads;
      b.road = roads.length > 0;
      b.comp = -1;
      for (const r of roads) if (b.comp < 0 || this.compSize[this.comp[r]] > this.compSize[b.comp]) b.comp = this.comp[r];
      const cx = b.x + s / 2, cy = b.y + s / 2;
      switch (b.type) {
        case BT.PARK: stampInfluence(m.park, n, cx, cy, 5, 1); break;
        case BT.TOWNHALL: stampInfluence(m.civic, n, cx, cy, 10, 1); break;
        case BT.STADIUM: stampInfluence(m.civic, n, cx, cy, 16, 1.2); break;
        case BT.SHOP: stampInfluence(m.shop, n, cx, cy, 6, 0.8); break;
        case BT.MALL: stampInfluence(m.shop, n, cx, cy, 11, 1); break;
        case BT.OFFICE: stampInfluence(m.shop, n, cx, cy, 5, 0.5); break;
        case BT.FACTORY: stampInfluence(m.poll, n, cx, cy, 7, 1.2); break;
      }
    }
    computeNature(world, m.nature);
    this.computeCover();
    const rc = world.countRoads();
    this.stats.roads = rc.roads;
    this.stats.bridges = rc.bridges;
    this.stats.networks = this.compCount;
    this.dirty = false;
  }

  // Police and fire cover around staffed stations that have a road.
  computeCover() {
    const world = this.game.world, n = world.n, m = this.maps;
    m.police.fill(0);
    m.fire.fill(0);
    this.stations.police.length = 0;
    this.stations.fire.length = 0;
    for (const b of world.buildings.values()) {
      if (b.type !== BT.POLICE && b.type !== BT.FIRE) continue;
      const def = BUILDINGS[b.type], staff = b.occ / def.jobs;
      if (!b.road || b.fire > 0 || staff <= 0) continue;
      const police = b.type === BT.POLICE;
      (police ? this.stations.police : this.stations.fire).push(b);
      stampCover(police ? m.police : m.fire, n, b.x + b.size / 2, b.y + b.size / 2, def.radius, 0.4 + 0.6 * staff);
    }
  }

  // Neighbourhood crime from each building's own crime level.
  computeCrimeMap() {
    const world = this.game.world, n = world.n, map = this.maps.crime;
    map.fill(0);
    for (const b of world.buildings.values()) {
      if (b.crime > 0.03) stampInfluence(map, n, b.x + b.size / 2, b.y + b.size / 2, 4, b.crime * 0.6);
    }
    for (let i = 0; i < map.length; i++) if (map[i] > 1) map[i] = 1;
  }

  centre(b) { return (b.y + (b.size >> 1)) * this.game.world.n + b.x + (b.size >> 1); }

  // Influence factors at a building's central tile (each 0..1).
  factorsFor(b) {
    if (this.dirty || !this.maps) this.recompute();
    const m = this.maps, i = this.centre(b);
    let traffic = 0;
    if (b.roads) for (const r of b.roads) traffic = Math.max(traffic, m.traffic[r]);
    return {
      park: Math.min(1, m.park[i]), shop: Math.min(1, m.shop[i]), civic: Math.min(1, m.civic[i]),
      poll: Math.min(1, m.poll[i]), nature: m.nature[i], police: Math.min(1, m.police[i]),
      fire: Math.min(1, m.fire[i]), crime: Math.min(1, m.crime[i]),
      traffic: clamp((traffic - 2) / (TRAFFIC_HEAVY - 2), 0, 1),
    };
  }

  step() {
    const game = this.game, world = game.world;
    if (this.dirty || !this.maps) this.recompute();
    const m = this.maps;
    if (this.tick % 8 === 0) this.computeCover();
    if (this.tick % 4 === 0) this.computeCrimeMap();
    for (let i = 0; i < m.traffic.length; i++) if (m.traffic[i] > 0) m.traffic[i] *= 0.9;

    const cc = this.compCount;
    const labor = new Float64Array(cc), jobs = new Float64Array(cc);
    let pop = 0, cap = 0, jobsTotal = 0, comJobs = 0, indJobs = 0, upkeep = 0;
    for (const b of world.buildings.values()) {
      const def = BUILDINGS[b.type];
      upkeep += def.upkeep || 0;
      if (def.kind === 'res') {
        pop += b.occ;
        cap += def.residents;
        if (b.comp >= 0) labor[b.comp] += b.occ * LABOR_SHARE;
      } else if (def.jobs && b.road && b.fire <= 0) {
        jobsTotal += def.jobs;
        jobs[b.comp] += def.jobs;
        if (def.kind === 'com') comJobs += def.jobs;
        else if (def.kind === 'ind') indJobs += def.jobs;
      }
    }
    const fill = new Float64Array(cc), jobless = new Float64Array(cc);
    let laborTotal = 0, out = 0;
    for (let c = 0; c < cc; c++) {
      fill[c] = jobs[c] > 0 ? Math.min(1, labor[c] / jobs[c]) : 0;
      const idle = Math.max(0, labor[c] - jobs[c]);
      jobless[c] = labor[c] > 0 ? idle / labor[c] : 0;
      laborTotal += labor[c];
      out += idle;
    }
    const unemp = laborTotal > 0 ? out / laborTotal : 0;
    const demand = {
      r: clamp((jobsTotal - laborTotal + 24) / (20 + 0.3 * laborTotal), -1, 1),
      c: clamp((0.25 * pop - comJobs + 8) / (12 + 0.1 * pop), -1, 1),
      i: clamp((0.3 * pop - indJobs + 8) / (12 + 0.1 * pop), -1, 1),
    };

    const trips = this.trips;
    trips.homes.length = 0;
    trips.weights.length = 0;
    trips.total = 0;
    trips.byComp.clear();
    const group = (c) => {
      let g = trips.byComp.get(c);
      if (!g) { g = { work: [], shops: [], fun: [] }; trips.byComp.set(c, g); }
      return g;
    };
    let happySum = 0, happyWeight = 0, workers = 0, crimeSum = 0, crimeWeight = 0;
    for (const b of world.buildings.values()) {
      const def = BUILDINGS[b.type], ci = this.centre(b);
      const u = b.comp >= 0 ? jobless[b.comp] : 1;
      if (def.kind === 'res') {
        const f = this.factorsFor(b);
        let h = 50 + 20 * f.park + 12 * f.shop + 14 * f.civic + 10 * f.nature + 5 * f.police + 4 * f.fire
          - 48 * f.poll - 25 * u - 24 * f.crime - 12 * f.traffic;
        if (!b.road) h -= 35;
        if (b.fire > 0) h -= 40;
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
        const target = b.road && b.fire <= 0 ? Math.round(def.jobs * fill[b.comp]) : 0;
        const stepSize = Math.max(1, Math.round(def.jobs * 0.1));
        if (b.occ < target) b.occ = Math.min(target, b.occ + stepSize);
        else if (b.occ > target) b.occ = Math.max(target, b.occ - stepSize);
        workers += b.occ;
      }

      // Crime grows with crowding, joblessness and unhappiness, and police cover cuts it.
      let pressure = 0;
      if (def.kind === 'res') pressure = 0.06 + 0.3 * b.occ / def.residents + 0.45 * u + Math.max(0, 55 - b.happy) / 120;
      else if (def.kind === 'com') pressure = 0.1 + 0.3 * b.occ / def.jobs;
      else if (def.kind === 'ind') pressure = 0.16;
      else if (def.kind === 'civic' || def.kind === 'park') pressure = 0.06;
      else if (def.kind === 'ruins') pressure = 0.2;
      const level = clamp(pressure * (1 - 0.85 * Math.min(1, m.police[ci])), 0, 1);
      b.crime += (level - b.crime) * 0.15;
      if (def.kind === 'res') { crimeSum += b.crime * Math.max(1, b.occ); crimeWeight += Math.max(1, b.occ); }

      if (b.road && b.fire <= 0) {
        if (def.kind === 'res') {
          if (b.occ > 0) { trips.homes.push(b); trips.total += b.occ; trips.weights.push(trips.total); }
        } else if (b.occ > 0 && def.jobs) group(b.comp).work.push(b);
        if (b.type === BT.SHOP || b.type === BT.MALL) group(b.comp).shops.push(b);
        else if (b.type === BT.PARK || def.kind === 'civic') group(b.comp).fun.push(b);
      }
    }

    const s = this.stats;
    s.pop = pop; s.cap = cap; s.jobs = jobsTotal; s.workers = workers; s.labor = laborTotal; s.unemp = unemp;
    s.happy = happyWeight > 0 ? happySum / happyWeight : null;
    s.crime = crimeWeight > 0 ? crimeSum / crimeWeight : 0;
    s.demand = demand;
    s.income = Math.round(pop * TAX_PER_RESIDENT + workers * TAX_PER_WORKER);
    s.upkeep = Math.round(upkeep + s.roads * ROAD_UPKEEP + s.bridges * (BRIDGE_UPKEEP - ROAD_UPKEEP));

    this.tick++;
    if (this.tick % TICKS_PER_MONTH === 0) game.endMonth(s.income - s.upkeep);
  }

  // Value 0..1 shown by a data view on tile i, or -1 to leave the tile untinted.
  overlayValue(mode, i) {
    const m = this.maps, world = this.game.world;
    if (!m) return -1;
    switch (mode) {
      case 'traffic': return world.road[i] ? clamp(m.traffic[i] / TRAFFIC_HEAVY, 0, 0.999) : -1;
      case 'crime': return world.bld[i] || world.road[i] ? Math.min(0.999, m.crime[i]) : -1;
      case 'police': return world.terrain[i] === TERRAIN.WATER ? -1 : Math.min(0.999, m.police[i]);
      case 'fire': return world.terrain[i] === TERRAIN.WATER ? -1 : Math.min(0.999, m.fire[i]);
      case 'happy': {
        const id = world.bld[i];
        if (!id) return -1;
        const b = world.buildings.get(id);
        return BUILDINGS[b.type].kind === 'res' ? Math.min(0.999, b.happy / 100) : -1;
      }
    }
    return -1;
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

// Service cover: full near the station, fading toward the edge of its radius.
function stampCover(map, n, cx, cy, r, strength) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(n - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(n - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > r) continue;
      const v = strength * Math.min(1, 1.6 * (1 - d / r));
      const i = y * n + x;
      if (v > map[i]) map[i] = v;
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
