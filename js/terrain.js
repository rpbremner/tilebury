'use strict';
/* Terrain relief: corner heights, tile shapes, and the height changes made by roads, the
   landscaping tools and the map generator. Heights are whole steps and the corners of a tile
   never differ by more than one step, i.e. the height field is 1-Lipschitz in the chessboard
   metric. Every edit pins some corners and lets the rest of the ground follow at one step per
   tile, while corners under roads, buildings and water stay where they are. */

const TH = [0, 0, 0, 0];

// Corner heights of tile (x, y) in the order NW, NE, SE, SW.
function tileHeights(world, x, y, out) {
  const m = world.n + 1, i = y * m + x, h = world.h;
  out[0] = h[i]; out[1] = h[i + 1]; out[2] = h[i + m + 1]; out[3] = h[i + m];
  return out;
}

function tileMin(world, x, y) { tileHeights(world, x, y, TH); return Math.min(TH[0], TH[1], TH[2], TH[3]); }
function tileMax(world, x, y) { tileHeights(world, x, y, TH); return Math.max(TH[0], TH[1], TH[2], TH[3]); }

// Bit k is set when corner k is one step above the tile's lowest corner; 0 is flat.
// Straight ramps rise toward -y (3), +x (6), -x (9) or +y (12).
function tileShape(world, x, y) {
  tileHeights(world, x, y, TH);
  const lo = Math.min(TH[0], TH[1], TH[2], TH[3]);
  return (TH[0] - lo) | ((TH[1] - lo) << 1) | ((TH[2] - lo) << 2) | ((TH[3] - lo) << 3);
}

// A road fits a flat tile, or a ramp it runs straight along.
function roadFitsShape(shape, mask) {
  if (shape === 0) return true;
  if (shape === 6 || shape === 9) return (mask & 5) === 0;
  if (shape === 3 || shape === 12) return (mask & 10) === 0;
  return false;
}

function roadFits(world, x, y, mask) {
  if (world.terrain[y * world.n + x] === TERRAIN.WATER) return true;
  return roadFitsShape(tileShape(world, x, y), mask);
}

// Height in steps at a world point, bilinear within its tile (exact on flat tiles and ramps).
function heightAt(world, x, y) {
  const n = world.n;
  const cx = clamp(x, 0, n), cy = clamp(y, 0, n);
  const tx = Math.min(n - 1, Math.floor(cx)), ty = Math.min(n - 1, Math.floor(cy));
  const fx = cx - tx, fy = cy - ty;
  tileHeights(world, tx, ty, TH);
  return (TH[0] * (1 - fx) + TH[1] * fx) * (1 - fy) + (TH[3] * (1 - fx) + TH[2] * fx) * fy;
}

function groundZ(world, x, y) { return LAND_Z + heightAt(world, x, y) * HEIGHT_STEP; }

// The visible surface: open water shows its water level, bridges their deck.
function surfaceZ(world, x, y) {
  const n = world.n;
  const tx = clamp(Math.floor(x), 0, n - 1), ty = clamp(Math.floor(y), 0, n - 1), i = ty * n + tx;
  if (world.terrain[i] === TERRAIN.WATER && !world.road[i]) return WATER_Z;
  return groundZ(world, x, y);
}

// Lowest and highest corner under an s-by-s footprint.
function footprintRange(world, x, y, s) {
  const m = world.n + 1;
  let lo = 255, hi = 0;
  for (let j = 0; j <= s; j++) {
    for (let i = 0; i <= s; i++) {
      const v = world.h[(y + j) * m + x + i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return [lo, hi];
}

// Corners on side d (0 N, 1 E, 2 S, 3 W) of a tile, as offsets [x0, y0, x1, y1].
const SIDE_CORNERS = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]];

// A window of corners for one height edit. Corners under roads, buildings and water are fixed.
class HeightJob {
  constructor(world, x0, y0, x1, y1) {
    const n = world.n, m = n + 1;
    this.world = world;
    this.x0 = clamp(x0, 0, n); this.y0 = clamp(y0, 0, n);
    this.x1 = clamp(x1, 0, n); this.y1 = clamp(y1, 0, n);
    this.w = this.x1 - this.x0 + 1;
    this.rows = this.y1 - this.y0 + 1;
    const len = this.w * this.rows;
    this.cur = new Uint8Array(len);
    this.fixed = new Uint8Array(len);
    this.lo = new Uint8Array(len);
    this.hi = new Uint8Array(len);
    for (let y = this.y0; y <= this.y1; y++) {
      for (let x = this.x0; x <= this.x1; x++) this.cur[this.li(x, y)] = world.h[y * m + x];
    }
    for (let ty = Math.max(0, this.y0 - 1); ty <= Math.min(n - 1, this.y1); ty++) {
      for (let tx = Math.max(0, this.x0 - 1); tx <= Math.min(n - 1, this.x1); tx++) {
        const k = ty * n + tx;
        if (world.road[k] || world.bld[k] || world.terrain[k] === TERRAIN.WATER) this.fixTile(tx, ty);
      }
    }
  }

  li(x, y) { return (y - this.y0) * this.w + (x - this.x0); }
  has(x, y) { return x >= this.x0 && x <= this.x1 && y >= this.y0 && y <= this.y1; }

  fixTile(tx, ty) {
    for (let k = 0; k < 4; k++) {
      const x = tx + (k === 1 || k === 2 ? 1 : 0), y = ty + (k >> 1);
      if (this.has(x, y)) this.fixed[this.li(x, y)] = 1;
    }
  }

  tileCorner(tx, ty, k) { return this.li(tx + (k === 1 || k === 2 ? 1 : 0), ty + (k >> 1)); }

  // Spreads source heights one step per tile: hi = min over sources (height + distance) and
  // lo = max over sources (height - distance). Corners no source constrains keep hi 255, lo 0.
  spread(srcIdx, srcVal) {
    const lo = this.lo, hi = this.hi, len = lo.length, w = this.w, rows = this.rows;
    lo.fill(0);
    hi.fill(255);
    for (let k = 0; k < srcIdx.length; k++) {
      const i = srcIdx[k], v = srcVal[k];
      if (v < hi[i]) hi[i] = v;
      if (v > lo[i]) lo[i] = v;
    }
    for (let L = 0; L < MAX_HEIGHT; L++) {
      for (let i = 0; i < len; i++) {
        if (hi[i] !== L) continue;
        const x = i % w, y = (i / w) | 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(rows - 1, y + 1); yy++) {
          for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
            const j = yy * w + xx;
            if (hi[j] > L + 1) hi[j] = L + 1;
          }
        }
      }
    }
    for (let L = MAX_HEIGHT; L > 0; L--) {
      for (let i = 0; i < len; i++) {
        if (lo[i] !== L) continue;
        const x = i % w, y = (i / w) | 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(rows - 1, y + 1); yy++) {
          for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
            const j = yy * w + xx;
            if (lo[j] < L - 1) lo[j] = L - 1;
          }
        }
      }
    }
  }

  // Bounds that keep the fixed corners where they are.
  fixedBounds() {
    const idx = [], val = [];
    for (let i = 0; i < this.fixed.length; i++) if (this.fixed[i]) { idx.push(i); val.push(this.cur[i]); }
    this.spread(idx, val);
    this.loF = this.lo.slice();
    this.hiF = this.hi.slice();
  }

  // Changed corners as a flat list [x, y, height, ...].
  diff(next) {
    const out = [];
    for (let i = 0; i < next.length; i++) {
      if (next[i] !== this.cur[i]) out.push(this.x0 + i % this.w, this.y0 + ((i / this.w) | 0), next[i]);
    }
    return out;
  }
}

// Raise or lower the corners of tiles x0..x1, y0..y1 by a step, or level them to `target`.
// Returns the changed corners as [x, y, height, ...].
function planTerraform(world, mode, x0, y0, x1, y1, target) {
  const pad = MAX_HEIGHT + 1;
  const job = new HeightJob(world, x0 - pad, y0 - pad, x1 + 1 + pad, y1 + 1 + pad);
  job.fixedBounds();
  const idx = [], val = [];
  for (let y = y0; y <= y1 + 1; y++) {
    for (let x = x0; x <= x1 + 1; x++) {
      const i = job.li(x, y);
      if (job.fixed[i]) continue;
      const c = job.cur[i];
      idx.push(i);
      val.push(mode === 'raise' ? Math.min(MAX_HEIGHT, c + 1) : (mode === 'lower' ? Math.max(0, c - 1) : target));
    }
  }
  job.spread(idx, val);
  const next = new Uint8Array(job.cur.length);
  for (let i = 0; i < next.length; i++) {
    let f = job.cur[i];
    if (mode === 'raise') f = Math.max(f, job.lo[i]);
    else if (mode === 'lower') f = Math.min(f, job.hi[i]);
    else f = clamp(f, job.lo[i], job.hi[i]);
    next[i] = clamp(f, job.loF[i], job.hiF[i]);
  }
  return job.diff(next);
}

// Turning tiles into water needs all their corners at height 0. Returns the tiles that can
// change, those that can't, and the corner changes.
function planWaterTerrain(world, tiles) {
  const n = world.n, pad = MAX_HEIGHT + 1;
  let x0 = n, y0 = n, x1 = 0, y1 = 0;
  for (const [x, y] of tiles) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const job = new HeightJob(world, x0 - pad, y0 - pad, x1 + 1 + pad, y1 + 1 + pad);
  job.fixedBounds();
  const ok = [], blocked = [], idx = [], val = [];
  for (const [x, y] of tiles) {
    let fits = true;
    for (let k = 0; k < 4; k++) if (job.loF[job.tileCorner(x, y, k)] > 0) fits = false;
    if (!fits) { blocked.push([x, y]); continue; }
    ok.push([x, y]);
    for (let k = 0; k < 4; k++) { idx.push(job.tileCorner(x, y, k)); val.push(0); }
  }
  job.spread(idx, val);
  const next = new Uint8Array(job.cur.length);
  for (let i = 0; i < next.length; i++) next[i] = clamp(Math.min(job.cur[i], job.hi[i]), job.loF[i], job.hiF[i]);
  return { ok, blocked, changes: job.diff(next) };
}

// Chooses heights for the cross-road edges of a run of consecutive road tiles: each tile must end
// up flat or a one-step ramp along the road, and tiles that bend, join other roads or cross water
// must be flat. Returns { pins: [localIndex, height, ...] }, or { failAt } with the index of the
// first tile that cannot be fitted (every tile before it can).
function gradeRun(world, job, run, maskAfter) {
  const n = world.n, k = run.length - 1;
  const corners = (x, y) => [0, 1, 2, 3].map((c) => job.tileCorner(x, y, c));
  if (k === 0) {
    const [x, y] = run[0];
    const cs = corners(x, y), out = [];
    if (world.road[y * n + x] || roadFits(world, x, y, maskAfter(x, y))) {
      for (const c of cs) out.push(c, job.cur[c]);
      return { pins: out };
    }
    let lo = 0, hi = MAX_HEIGHT, sum = 0;
    for (const c of cs) { lo = Math.max(lo, job.loF[c]); hi = Math.min(hi, job.hiF[c]); sum += job.cur[c]; }
    if (lo > hi) return { failAt: 0 };
    const t = clamp(Math.round(sum / 4), lo, hi);
    for (const c of cs) out.push(c, t);
    return { pins: out };
  }
  const dirOf = (p, q) => (q[0] > p[0] ? 1 : (q[0] < p[0] ? 3 : (q[1] > p[1] ? 2 : 0)));
  const side = (t, d) => { const s = SIDE_CORNERS[d]; return [job.li(t[0] + s[0], t[1] + s[1]), job.li(t[0] + s[2], t[1] + s[3])]; };
  const dirs = [];
  for (let i = 1; i <= k; i++) dirs.push(dirOf(run[i - 1], run[i]));
  const edges = [side(run[0], (dirs[0] + 2) & 3)];
  for (let i = 1; i <= k; i++) edges.push(side(run[i - 1], dirs[i - 1]));
  edges.push(side(run[k], dirs[k - 1]));
  const E = edges.length, lo = [], hi = [], nat = [];
  for (const [p, q] of edges) {
    lo.push(Math.max(job.loF[p], job.loF[q]));
    hi.push(Math.min(job.hiF[p], job.hiF[q], MAX_HEIGHT));
    nat.push((job.cur[p] + job.cur[q]) / 2);
  }
  const flat = [], extra = [];
  for (let t = 0; t <= k; t++) {
    const [x, y] = run[t], m = maskAfter(x, y);
    const straight = (m & 5) === 0 || (m & 10) === 0;
    flat.push(!straight || world.terrain[y * n + x] === TERRAIN.WATER);
    const used = new Set(edges[t].concat(edges[t + 1]));
    extra.push(straight ? [] : corners(x, y).filter((c) => !used.has(c)));
  }
  const INF = 1e9, V = MAX_HEIGHT + 1, back = [];
  let cost = new Float64Array(V).fill(INF);
  for (let v = lo[0]; v <= hi[0]; v++) cost[v] = Math.abs(v - nat[0]);
  if (lo[0] > hi[0]) return { failAt: 0 };
  for (let e = 1; e < E; e++) {
    const t = e - 1, next = new Float64Array(V).fill(INF), from = new Int8Array(V).fill(-1);
    let tlo = 0, thi = MAX_HEIGHT, any = false;
    for (const c of extra[t]) { tlo = Math.max(tlo, job.loF[c]); thi = Math.min(thi, job.hiF[c]); }
    for (let v = lo[e]; v <= hi[e]; v++) {
      for (let u = Math.max(0, v - 1); u <= Math.min(MAX_HEIGHT, v + 1); u++) {
        if (cost[u] >= INF) continue;
        if (flat[t] && (u !== v || v < tlo || v > thi)) continue;
        const c = cost[u] + Math.abs(v - nat[e]) + (u !== v ? 0.05 : 0);
        if (c < next[v]) { next[v] = c; from[v] = u; any = true; }
      }
    }
    if (!any) return { failAt: t };
    back.push(from);
    cost = next;
  }
  let best = -1;
  for (let v = 0; v < V; v++) if (cost[v] < INF && (best < 0 || cost[v] < cost[best])) best = v;
  const val = new Array(E);
  val[E - 1] = best;
  for (let e = E - 1; e > 0; e--) val[e - 1] = back[e - 1][val[e]];
  const out = [];
  for (let e = 0; e < E; e++) for (const c of edges[e]) out.push(c, val[e]);
  for (let t = 0; t <= k; t++) for (const c of extra[t]) out.push(c, val[t]);
  return { pins: out };
}

// Plans a road along an ordered path of tiles. Returns the new road tiles, the tiles that can't
// take a road (with a reason for the last of them) and the corner height changes that grade the
// ground. Tiles that can't be fitted are left out; the rest of the road is still built.
function planRoadGrades(world, path) {
  const n = world.n, inPath = new Set(), blocked = [];
  let reason = '';
  const block = (x, y, why) => { inPath.delete(y * n + x); blocked.push([x, y]); reason = why; };
  for (const [x, y] of path) {
    if (world.bld[y * n + x]) { blocked.push([x, y]); reason = 'Buildings are in the way'; } else inPath.add(y * n + x);
  }
  // A new road may not join a ramp from the side: junctions need flat ground.
  for (const [x, y] of path) {
    const i = y * n + x;
    if (!inPath.has(i) || world.road[i]) continue;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1], j = ny * n + nx;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n || !world.road[j] || world.terrain[j] === TERRAIN.WATER) continue;
      const s = tileShape(world, nx, ny), alongX = d === 1 || d === 3;
      if (((s === 6 || s === 9) && !alongX) || ((s === 3 || s === 12) && alongX)) { block(x, y, 'Roads can only join a slope at its ends'); break; }
    }
  }
  const runs = [];
  let run = [];
  for (const [x, y] of path) {
    if (inPath.has(y * n + x)) run.push([x, y]);
    else if (run.length) { runs.push(run); run = []; }
  }
  if (run.length) runs.push(run);
  if (!runs.length) return { tiles: [], blocked, changes: [], reason };
  const roadAt = (x, y) => x >= 0 && y >= 0 && x < n && y < n && (world.road[y * n + x] === 1 || inPath.has(y * n + x));
  const maskAfter = (x, y) => {
    let m = 0;
    for (let d = 0; d < 4; d++) if (roadAt(x + DIRS[d][0], y + DIRS[d][1])) m |= 1 << d;
    return m;
  };
  let x0 = n, y0 = n, x1 = 0, y1 = 0;
  for (const [x, y] of path) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
  const pad = MAX_HEIGHT + 1;
  const job = new HeightJob(world, x0 - pad, y0 - pad, x1 + pad, y1 + pad);
  job.fixedBounds();
  const good = [], pinIdx = [], pinVal = [];
  for (const r of runs) {
    let pos = 0;
    while (pos < r.length) {
      let res = gradeRun(world, job, r.slice(pos), maskAfter);
      let len = r.length - pos;
      if (!res.pins) {
        const f = res.failAt;
        const [bx, by] = r[pos + f];
        if (f > 0) { res = gradeRun(world, job, r.slice(pos, pos + f), maskAfter); len = f; }
        block(bx, by, 'Too steep for a road here');
        if (!res.pins) { pos += f + 1; continue; }
        good.push(r.slice(pos, pos + len));
        for (let i = 0; i < res.pins.length; i += 2) { pinIdx.push(res.pins[i]); pinVal.push(res.pins[i + 1]); }
        pos += f + 1;
        continue;
      }
      good.push(r.slice(pos, pos + len));
      for (let i = 0; i < res.pins.length; i += 2) { pinIdx.push(res.pins[i]); pinVal.push(res.pins[i + 1]); }
      pos += len;
    }
  }
  // The pinned corners must agree with each other and with the fixed ones.
  const srcIdx = pinIdx.slice(), srcVal = pinVal.slice();
  for (let i = 0; i < job.fixed.length; i++) if (job.fixed[i]) { srcIdx.push(i); srcVal.push(job.cur[i]); }
  job.spread(srcIdx, srcVal);
  for (let k = 0; k < pinIdx.length; k++) {
    if (job.lo[pinIdx[k]] !== pinVal[k] || job.hi[pinIdx[k]] !== pinVal[k]) {
      for (const r of good) for (const t of r) if (!world.road[t[1] * n + t[0]]) blocked.push(t);
      return { tiles: [], blocked, changes: [], reason: 'Too steep for a road here' };
    }
  }
  const next = new Uint8Array(job.cur.length);
  for (let i = 0; i < next.length; i++) next[i] = clamp(job.cur[i], job.lo[i], job.hi[i]);
  const tiles = [];
  for (const r of good) for (const [x, y] of r) if (!world.road[y * n + x]) tiles.push([x, y]);
  return { tiles, blocked, changes: job.diff(next), reason };
}
// Rolling or hilly ground for a new map. Corners next to water stay at 0 and the rest rise at
// most one step per tile, which rounds peaks into terraced hills.
function generateHeights(world, seed, relief) {
  const n = world.n, top = RELIEF_TOP[relief] || 0;
  world.h.fill(0);
  world.relief = top ? relief : 'flat';
  if (!top) return;
  const noise = makeNoise(seed ^ 0x6006), warp = makeNoise(seed ^ 0x7007);
  const job = new HeightJob(world, 0, 0, n, n);
  const idx = [], val = [];
  for (let y = 0; y <= n; y++) {
    for (let x = 0; x <= n; x++) {
      const i = job.li(x, y);
      let v = 0;
      if (!job.fixed[i]) {
        const wx = x + (fbm(warp, x / 17, y / 17, 2) - 0.5) * 10;
        const wy = y + (fbm(warp, x / 17 + 31.7, y / 17 - 7.3, 2) - 0.5) * 10;
        v = Math.round(smoothstep(0.36, 0.72, fbm(noise, wx / 26, wy / 26, 4)) * top);
      }
      idx.push(i);
      val.push(v);
    }
  }
  job.spread(idx, val);
  for (let i = 0; i < job.hi.length; i++) world.h[i] = Math.min(job.hi[i], MAX_HEIGHT);
}
