'use strict';
/* The city map: terrain, decorations, roads and buildings, plus landscape
   generation, placement rules, undo snapshots and save (de)serialisation. */

// Neighbour directions in world axes: N (-y), E (+x), S (+y), W (-x).
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

class World {
  constructor(n, seed, style) {
    this.n = n;
    this.seed = seed >>> 0;
    this.style = style;
    const len = n * n;
    this.terrain = new Uint8Array(len);
    this.deco = new Uint8Array(len);
    this.road = new Uint8Array(len);
    this.bld = new Uint32Array(len);        // building id per tile, 0 = none
    this.buildings = new Map();             // id -> building record
    this.nextId = 1;
    this.shade = new Uint8Array(len);       // cosmetic colour variation, derived from the seed
    this.waterDist = new Uint8Array(len);   // water tiles: steps to the nearest land
    this.h = new Uint8Array((n + 1) * (n + 1));  // corner heights in steps (see terrain.js)
    this.relief = 'flat';
    this.version = 0;                       // bumped on every structural change
    this.computeShade();
  }

  idx(x, y) { return y * this.n + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.n && y < this.n; }
  isWater(x, y) { return this.terrain[y * this.n + x] === TERRAIN.WATER; }
  hasRoad(x, y) { return this.inside(x, y) && this.road[y * this.n + x] === 1; }
  buildingAt(x, y) {
    if (!this.inside(x, y)) return null;
    const id = this.bld[y * this.n + x];
    return id ? this.buildings.get(id) : null;
  }

  // Bit d is set when the neighbour in DIRS[d] is a road.
  roadMask(x, y) {
    let m = 0;
    for (let d = 0; d < 4; d++) if (this.hasRoad(x + DIRS[d][0], y + DIRS[d][1])) m |= 1 << d;
    return m;
  }

  computeShade() {
    const noise = makeNoise(this.seed ^ 0xA5A5);
    const n = this.n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = fbm(noise, x / 9, y / 9, 3) * 0.8 + hash01(x, y, this.seed ^ 77) * 0.2;
        this.shade[y * n + x] = clamp(Math.floor((v - 0.28) / 0.44 * 6), 0, 5);
      }
    }
  }

  // Breadth-first distance from land, used to colour deep and shallow water.
  computeWaterDist() {
    const n = this.n, len = n * n, dist = this.waterDist;
    const queue = new Int32Array(len);
    let head = 0, tail = 0;
    for (let i = 0; i < len; i++) {
      if (this.terrain[i] !== TERRAIN.WATER) { dist[i] = 0; queue[tail++] = i; } else dist[i] = 255;
    }
    while (head < tail) {
      const i = queue[head++], x = i % n, y = (i / n) | 0, nd = dist[i] + 1;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        if (dist[j] > nd) { dist[j] = nd; queue[tail++] = j; }
      }
    }
  }

  // ---- Placement rules -------------------------------------------------

  // Returns null when the building fits, otherwise a short reason.
  canPlace(type, x, y, size) {
    const s = size || BUILDINGS[type].size;
    for (let j = 0; j < s; j++) {
      for (let i = 0; i < s; i++) {
        const tx = x + i, ty = y + j;
        if (!this.inside(tx, ty)) return 'Off the edge of the map';
        const k = ty * this.n + tx;
        if (this.terrain[k] === TERRAIN.WATER) return 'Can\u2019t build on water';
        if (this.bld[k]) return 'Something is already built here';
        if (this.road[k]) return 'A road is in the way';
      }
    }
    const [lo, hi] = footprintRange(this, x, y, s);
    if (hi - lo > 1) return 'Too steep: level the ground first';
    return null;
  }

  addBuilding(type, x, y, variant, occ, size) {
    const def = BUILDINGS[type];
    const s = size || def.size;
    const b = {
      id: this.nextId++, type, x, y, size: s, variant: variant | 0,
      occ: occ | 0, happy: 60, road: false, born: -1e9,
      base: footprintRange(this, x, y, s)[1], fire: 0, burn: 0, crime: 0,
    };
    for (let j = 0; j < b.size; j++) {
      for (let i = 0; i < b.size; i++) {
        const k = (y + j) * this.n + (x + i);
        this.bld[k] = b.id;
        this.deco[k] = 0;
      }
    }
    this.buildings.set(b.id, b);
    this.version++;
    return b;
  }

  removeBuilding(id) {
    const b = this.buildings.get(id);
    if (!b) return null;
    for (let j = 0; j < b.size; j++) {
      for (let i = 0; i < b.size; i++) this.bld[(b.y + j) * this.n + (b.x + i)] = 0;
    }
    this.buildings.delete(id);
    this.version++;
    return b;
  }

  hasRoadAccess(b) {
    const s = b.size;
    for (let i = 0; i < s; i++) {
      if (this.hasRoad(b.x + i, b.y - 1) || this.hasRoad(b.x + i, b.y + s) ||
          this.hasRoad(b.x - 1, b.y + i) || this.hasRoad(b.x + s, b.y + i)) return true;
    }
    return false;
  }

  canRoad(x, y) {
    return this.inside(x, y) && !this.bld[y * this.n + x];
  }

  addRoad(x, y) {
    const k = y * this.n + x;
    if (this.road[k] || this.bld[k]) return false;
    this.road[k] = 1;
    this.deco[k] = 0;
    this.version++;
    return true;
  }

  countRoads() {
    let roads = 0, bridges = 0;
    for (let i = 0; i < this.road.length; i++) {
      if (!this.road[i]) continue;
      roads++;
      if (this.terrain[i] === TERRAIN.WATER) bridges++;
    }
    return { roads, bridges };
  }

  // ---- Undo snapshots and saving ---------------------------------------

  snapshot() {
    return {
      terrain: this.terrain.slice(), deco: this.deco.slice(), road: this.road.slice(), h: this.h.slice(),
      buildings: [...this.buildings.values()].map(b => ({ ...b })), nextId: this.nextId,
    };
  }

  restore(s) {
    this.terrain.set(s.terrain);
    this.deco.set(s.deco);
    this.road.set(s.road);
    this.h.set(s.h);
    this.bld.fill(0);
    this.buildings.clear();
    for (const src of s.buildings) {
      const b = { ...src };
      this.buildings.set(b.id, b);
      for (let j = 0; j < b.size; j++) {
        for (let i = 0; i < b.size; i++) this.bld[(b.y + j) * this.n + (b.x + i)] = b.id;
      }
    }
    this.nextId = s.nextId;
    this.computeWaterDist();
    this.version++;
  }

  // Ruins store the type of the building that burned down as their variant, which gives their size.
  serialize() {
    return {
      n: this.n, seed: this.seed, style: this.style, relief: this.relief,
      terrain: bytesToB64(this.terrain), deco: bytesToB64(this.deco), road: bytesToB64(this.road), h: bytesToB64(this.h),
      buildings: [...this.buildings.values()].map(b => [b.type, b.x, b.y, b.variant, b.occ]),
    };
  }

  static deserialize(o) {
    const w = new World(o.n, o.seed, o.style);
    const len = o.n * o.n;
    const terrain = b64ToBytes(o.terrain), deco = b64ToBytes(o.deco), road = b64ToBytes(o.road);
    if (terrain.length !== len || deco.length !== len || road.length !== len) throw new Error('Corrupt save');
    w.terrain.set(terrain);
    w.deco.set(deco);
    w.road.set(road);
    // Cities saved before hills existed have no heights and stay flat.
    if (o.h) {
      const h = b64ToBytes(o.h);
      if (h.length !== w.h.length) throw new Error('Corrupt save');
      w.h.set(h);
      w.relief = RELIEF[o.relief] ? o.relief : 'rolling';
    }
    for (const [type, x, y, variant, occ] of o.buildings) {
      if (!BUILDINGS[type]) continue;
      const size = type === BT.RUINS ? (BUILDINGS[variant] ? BUILDINGS[variant].size : 1) : BUILDINGS[type].size;
      if (w.canPlace(type, x, y, size) === null) w.addBuilding(type, x, y, variant, occ, size);
    }
    w.computeWaterDist();
    return w;
  }

  // ---- Landscape generation --------------------------------------------

  static generate(n, seed, style, relief) {
    const w = new World(n, seed, style);
    const rnd = mulberry32(seed ^ 0x51F15E);
    const hN = makeNoise(seed ^ 0x1001), wN = makeNoise(seed ^ 0x2002);
    const fN = makeNoise(seed ^ 0x3003), sN = makeNoise(seed ^ 0x4004), rN = makeNoise(seed ^ 0x5005);
    const len = n * n;
    const height = new Float32Array(len);
    const coastSide = Math.floor(rnd() * 4);

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let v = fbm(hN, x / 17, y / 17, 4);
        const nx = (x + 0.5) / n, ny = (y + 0.5) / n;
        if (style === 'island') {
          const dx = nx - 0.5, dy = ny - 0.5;
          const d = Math.sqrt(dx * dx + dy * dy) * 2;
          v = 0.5 + (v - 0.5) * 0.9 + 0.34 - d * d * 0.85;
        } else if (style === 'coast') {
          const t = [ny, 1 - nx, 1 - ny, nx][coastSide];
          const wiggle = (fbm(wN, x / 13, y / 13, 3) - 0.5) * 0.4;
          v = 0.5 + (v - 0.5) * 0.7 + (smoothstep(0.06, 0.4, t + wiggle) - 0.5) * 0.75;
        } else if (style === 'river') {
          v = 0.56 + (v - 0.5) * 0.8;
        }
        height[y * n + x] = v;
      }
    }

    // Water level as a percentile of the height field, so coverage is consistent across seeds.
    const waterShare = { river: 0.03, lakes: 0.2, coast: 0.24, island: 0.5 }[style] || 0.2;
    const sorted = Float32Array.from(height).sort();
    const waterLevel = sorted[Math.floor(len * waterShare)];
    for (let i = 0; i < len; i++) w.terrain[i] = height[i] < waterLevel ? TERRAIN.WATER : TERRAIN.GRASS;
    if (style === 'river') w.carveRiver(rnd, wN);
    w.removeSpecks();
    w.computeWaterDist();
    generateHeights(w, seed, relief);

    // Distance from water for land tiles, to place beaches.
    const landDist = new Uint8Array(len).fill(255);
    const queue = new Int32Array(len);
    let head = 0, tail = 0;
    for (let i = 0; i < len; i++) if (w.terrain[i] === TERRAIN.WATER) { landDist[i] = 0; queue[tail++] = i; }
    while (head < tail) {
      const i = queue[head++], x = i % n, y = (i / n) | 0, nd = landDist[i] + 1;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        if (landDist[j] > nd) { landDist[j] = nd; queue[tail++] = j; }
      }
    }

    const seaside = style === 'coast' || style === 'island';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        if (w.terrain[i] === TERRAIN.WATER) continue;
        const ld = landDist[i];
        const beach = fbm(sN, x / 7, y / 7, 2);
        let sand = false;
        if (seaside) sand = (ld === 1 && beach > 0.3) || (ld === 2 && beach > 0.56) || (ld === 3 && beach > 0.7);
        else if (style === 'lakes') sand = ld === 1 && beach > 0.55;
        else sand = ld === 1 && beach > 0.68;
        if (sand) { w.terrain[i] = TERRAIN.SAND; continue; }

        const rock = fbm(rN, x / 8, y / 8, 3);
        if (ld >= 3 && rock > 0.69 && hash01(x, y, seed ^ 0x66) < 0.45) {
          w.deco[i] = DECO_ROCK_MIN + (hashInt(x, y, seed ^ 0x67) % 4);
          continue;
        }

        const forest = fbm(fN, x / 12, y / 12, 3);
        const r1 = hash01(x, y, seed ^ 0x71), r2 = hash01(x, y, seed ^ 0x72);
        const dense = smoothstep(0.55, 0.7, forest);
        if ((forest > 0.55 && r1 < 0.4 + dense * 0.6) || r1 < 0.02) {
          const count = clamp(1 + Math.floor(dense * 3 + r2 * 1.2), 1, 4);
          const pine = fbm(sN, x / 15 + 40, y / 15, 2) > 0.52;
          const species = pine ? 0 : (r2 < 0.12 ? 3 : (r2 > 0.85 ? 2 : 1));
          w.deco[i] = treeDecoValue(count, species, (r1 * 1000) & 1);
        }
      }
    }
    w.version++;
    return w;
  }

  carveRiver(rnd, noise) {
    const n = this.n;
    const horizontal = rnd() < 0.5;
    const base = horizontal ? 0 : Math.PI / 2;
    let px = horizontal ? -3 : n * (0.3 + rnd() * 0.4);
    let py = horizontal ? n * (0.3 + rnd() * 0.4) : -3;
    let ang = base, turn = 0;
    for (let step = 0; step < n * 8; step++) {
      turn = (turn + (rnd() - 0.5) * 0.22) * 0.94;
      ang += turn * 0.5;
      const lateral = horizontal ? py - n / 2 : px - n / 2;
      const pull = Math.sign(lateral) * smoothstep(n * 0.2, n * 0.38, Math.abs(lateral)) * 0.12;
      ang += horizontal ? -pull : pull;
      ang = base + clamp(ang - base, -0.9, 0.9);
      px += Math.cos(ang) * 0.5;
      py += Math.sin(ang) * 0.5;
      const r = 1.15 + fbm(noise, px * 0.07, py * 0.07, 2) * 1.2;
      this.stampWater(px, py, r);
      if (px > n + 3 || py > n + 3) break;
    }
  }

  stampWater(cx, cy, r) {
    const n = this.n;
    const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(n - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(n - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) this.terrain[y * n + x] = TERRAIN.WATER;
      }
    }
  }

  // Fill tiny ponds and sink tiny islands so the landscape reads cleanly.
  removeSpecks() {
    const n = this.n, len = n * n;
    const seen = new Uint8Array(len), stack = new Int32Array(len), members = [];
    for (let s = 0; s < len; s++) {
      if (seen[s]) continue;
      const water = this.terrain[s] === TERRAIN.WATER;
      let top = 0;
      stack[top++] = s;
      seen[s] = 1;
      members.length = 0;
      while (top) {
        const i = stack[--top];
        members.push(i);
        const x = i % n, y = (i / n) | 0;
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
          if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
          const j = ny * n + nx;
          if (!seen[j] && (this.terrain[j] === TERRAIN.WATER) === water) { seen[j] = 1; stack[top++] = j; }
        }
      }
      const limit = water ? 5 : 4;
      if (members.length < limit) {
        for (const i of members) this.terrain[i] = water ? TERRAIN.GRASS : TERRAIN.WATER;
      }
    }
  }
}

// Tree deco encoding: 8 slots per tree count, (species 0-3) x (2 layouts).
function treeDecoValue(count, species, layout) {
  return DECO_TREE_MIN + (count - 1) * 8 + species * 2 + (layout & 1);
}
function decodeTreeDeco(v) {
  const k = v - DECO_TREE_MIN;
  return { count: (k >> 3) + 1, species: (k >> 1) & 3, layout: k & 1 };
}
