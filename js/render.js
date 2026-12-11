'use strict';
/* Canvas renderer: isometric camera, batched ground drawing (diorama walls,
   water, shorelines, land, roads, shadows) using an isometric canvas transform,
   then depth-ordered sprites (buildings, trees, cars), effects and previews. */

const GRASS_COLORS = ['#9dd068', '#95cb62', '#8dc55d', '#86bf58', '#7eb853', '#77b14f'];
const FOREST_COLORS = ['#80b657', '#79b052', '#72a94e', '#6ca34a', '#659c46', '#5e9542'];
const SAND_COLORS = ['#ecdca5', '#e6d49b', '#dfcc92'];
const WATER_COLORS = ['#76c8db', '#5fb4d4', '#4ea1c9', '#4291be'];
const SKY_DAY = ['#b9dff1', '#e9f4ef'];
const SKY_NIGHT = ['#0a1330', '#1b2848'];
const WALL_COLORS = {
  turf: ['#619c47', '#4b7d37'],
  topsoil: ['#7a5a3c', '#5e442d'],
  earth: ['#a3825c', '#856849'],
  rock: ['#8a7e72', '#6d635a'],
  water: ['#4aa0cd', '#3b87b6'],
  sand: ['#dac68e', '#bea875'],
};
const MIN_ZOOM = 10, MAX_ZOOM = 150;

function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.game = game;
    this.sprites = new SpriteCache();
    this.glow = makeGlowSprite();
    this.noRoadIcon = makeNoRoadIcon();
    this.dpr = 1; this.w = 1; this.h = 1;
    this.camU = 0; this.camV = 0;
    this.zoom = 40; this.targetZoom = 40; this.zoomFocus = null;
    this.v = null;
    this.lists = [];
    this.roadList = [];
    this.carBuckets = new Map();
    const rnd = mulberry32(99);
    this.stars = Array.from({ length: 150 }, () => [rnd(), rnd() * 0.75, rnd() * 6.28, 0.6 + rnd()]);
    this.lastEvict = 0;
    this.hideOverlays = false;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  // ---- Camera ----------------------------------------------------------

  centerOn(x, y) {
    this.camU = (x - y) / 2;
    this.camV = (x + y) / 4 - LAND_Z * ZK;
  }

  fitZoom() {
    const n = this.game.world.n;
    return clamp(Math.min(this.w / n, (2 * this.h) / n) * 0.92, MIN_ZOOM, MAX_ZOOM);
  }

  // Screen (CSS px) to world tile coordinates on the plane at height z.
  toWorld(sx, sy, z) {
    const T = this.zoom;
    const U = (sx - this.w / 2) / T + this.camU;
    const V = (sy - this.h / 2) / T + this.camV + (z === undefined ? LAND_Z : z) * ZK;
    return { x: U + 2 * V, y: 2 * V - U };
  }

  toScreen(x, y, z) {
    const T = this.zoom;
    return [this.w / 2 + ((x - y) / 2 - this.camU) * T, this.h / 2 + ((x + y) / 4 - z * ZK - this.camV) * T];
  }

  pan(dx, dy) {
    this.camU -= dx / this.zoom;
    this.camV -= dy / this.zoom;
    this.clampCamera();
  }

  zoomBy(factor, sx, sy) {
    this.targetZoom = clamp(this.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.zoomFocus = { sx, sy };
  }

  setZoomNow(z) {
    this.zoom = this.targetZoom = clamp(z, MIN_ZOOM, MAX_ZOOM);
  }

  // Immediate zoom (pinch gestures), keeping the point under (sx, sy) fixed.
  zoomAtNow(factor, sx, sy) {
    const U = (sx - this.w / 2) / this.zoom + this.camU, V = (sy - this.h / 2) / this.zoom + this.camV;
    this.zoom = this.targetZoom = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.camU = U - (sx - this.w / 2) / this.zoom;
    this.camV = V - (sy - this.h / 2) / this.zoom;
    this.clampCamera();
  }

  clampCamera() {
    const n = this.game.world.n;
    this.camU = clamp(this.camU, -n / 2 - 2, n / 2 + 2);
    this.camV = clamp(this.camV, -2, n / 2 + 2);
  }

  updateCamera(dt) {
    if (Math.abs(this.zoom - this.targetZoom) > 0.001) {
      const f = this.zoomFocus || { sx: this.w / 2, sy: this.h / 2 };
      const U = (f.sx - this.w / 2) / this.zoom + this.camU;
      const V = (f.sy - this.h / 2) / this.zoom + this.camV;
      const k = 1 - Math.exp(-dt * 16);
      this.zoom += (this.targetZoom - this.zoom) * k;
      if (Math.abs(this.zoom - this.targetZoom) < 0.01) this.zoom = this.targetZoom;
      this.camU = U - (f.sx - this.w / 2) / this.zoom;
      this.camV = V - (f.sy - this.h / 2) / this.zoom;
      this.clampCamera();
    }
  }

  // ---- Transforms and helpers ------------------------------------------

  setIso(z) {
    const v = this.v, d = this.dpr;
    this.ctx.setTransform(v.hw * d, v.hq * d, -v.hw * d, v.hq * d, v.ox * d, (v.oy - z * v.zk) * d);
  }

  setScreen() {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  P(x, y, z) {
    const v = this.v;
    return [v.ox + (x - y) * v.hw, v.oy + (x + y) * v.hq - z * v.zk];
  }

  list(i) {
    while (this.lists.length <= i) this.lists.push([]);
    return this.lists[i];
  }
  clearLists(count) {
    for (let i = 0; i < count; i++) this.list(i).length = 0;
  }

  onScreen(x, y, below) {
    const v = this.v;
    const sx = v.ox + (x - y) * v.hw, sy = v.oy + (x + y) * v.hq;
    return sx > -v.T && sx < this.w + v.T && sy > -v.T - v.zk && sy < this.h + v.T + below;
  }

  visibleRange() {
    const n = this.game.world.n, T = this.zoom;
    const extra = 7 * ZK * T;
    const pts = [
      this.toWorld(-T, -T, 0), this.toWorld(this.w + T, -T, 0),
      this.toWorld(-T, this.h + extra + T, 0), this.toWorld(this.w + T, this.h + extra + T, 0),
    ];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    return {
      x0: Math.max(0, Math.floor(x0) - 2), x1: Math.min(n - 1, Math.ceil(x1) + 2),
      y0: Math.max(0, Math.floor(y0) - 2), y1: Math.min(n - 1, Math.ceil(y1) + 2),
    };
  }

  // ---- Frame -----------------------------------------------------------

  render(dt) {
    const game = this.game, ctx = this.ctx;
    this.updateCamera(dt);
    const T = this.zoom;
    this.v = { T, hw: T / 2, hq: T / 4, zk: ZK * T, ox: this.w / 2 - this.camU * T, oy: this.h / 2 - this.camV * T };
    const night = game.nightFactor();
    this.setScreen();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.drawSky(night);
    const r = this.visibleRange();
    if (r.x0 <= r.x1 && r.y0 <= r.y1) {
      this.drawWalls(r);
      this.drawWater(r);
      this.drawShore(r);
      this.drawLand(r);
      if (game.settings.grid && !this.hideOverlays) this.drawGrid(r);
      this.drawRoads(r);
      this.drawShadows(r, night);
      if (night > 0.001) this.drawNightOverlay(night);
      if (night > 0.05) this.drawStreetLights(night);
      this.drawObjects(r, night);
    }
    this.setScreen();
    this.drawParticles(night);
    if (!this.hideOverlays) {
      this.drawStatusIcons(r);
      this.drawPreview();
      this.drawSelection();
    }
    this.setScreen();
    const dusk = Math.sin(Math.PI * clamp(night, 0, 1));
    if (dusk > 0.02) {
      ctx.fillStyle = `rgba(255,140,70,${(0.12 * dusk).toFixed(3)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    const now = performance.now();
    if (now - this.lastEvict > 2000) { this.sprites.evict(now); this.lastEvict = now; }
  }

  drawSky(night) {
    const ctx = this.ctx;
    const top = rgbCss(mixRgb(hexRgb(SKY_DAY[0]), hexRgb(SKY_NIGHT[0]), night));
    const bottom = rgbCss(mixRgb(hexRgb(SKY_DAY[1]), hexRgb(SKY_NIGHT[1]), night));
    const grad = ctx.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);
    if (night > 0.3) {
      const t = this.game.clock, a = (night - 0.3) / 0.7;
      ctx.fillStyle = '#ffffff';
      for (const [sx, sy, ph, s] of this.stars) {
        ctx.globalAlpha = a * (0.45 + 0.35 * Math.sin(t * 1.7 + ph));
        ctx.fillRect(sx * this.w, sy * this.h, s * 1.3, s * 1.3);
      }
      ctx.globalAlpha = 1;
    }
  }

  // Side walls of the map block, drawn as layered soil, rock and water bands.
  drawWalls(r) {
    const world = this.game.world, n = world.n, ctx = this.ctx;
    const showRight = r.x1 >= n - 1, showLeft = r.y1 >= n - 1;
    if (!showRight && !showLeft) return;
    const below = (LAND_Z - BASE_Z) * this.v.zk;
    const paths = {};
    const quad = (name, side, ax, ay, bx, by, z0, z1) => {
      const key = name + side;
      const p = paths[key] || (paths[key] = new Path2D());
      const a = this.P(ax, ay, z0), b = this.P(bx, by, z0), c = this.P(bx, by, z1), d = this.P(ax, ay, z1);
      p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); p.lineTo(c[0], c[1] + 0.5); p.lineTo(d[0], d[1] + 0.5); p.closePath();
    };
    const layers = (t) => {
      if (t === TERRAIN.WATER) return [['water', WATER_Z, SEABED_Z], ['earth', SEABED_Z, -0.5], ['rock', -0.5, BASE_Z]];
      if (t === TERRAIN.SAND) return [['sand', LAND_Z, -0.14], ['earth', -0.14, -0.5], ['rock', -0.5, BASE_Z]];
      return [['turf', LAND_Z, LAND_Z - 0.04], ['topsoil', LAND_Z - 0.04, -0.14], ['earth', -0.14, -0.5], ['rock', -0.5, BASE_Z]];
    };
    if (showRight) {
      for (let y = r.y0; y <= r.y1; y++) {
        if (!this.onScreen(n - 1, y, below)) continue;
        for (const [name, z0, z1] of layers(world.terrain[y * n + n - 1])) quad(name, 1, n, y, n, y + 1, z0, z1);
      }
    }
    if (showLeft) {
      for (let x = r.x0; x <= r.x1; x++) {
        if (!this.onScreen(x, n - 1, below)) continue;
        for (const [name, z0, z1] of layers(world.terrain[(n - 1) * n + x])) quad(name, 0, x, n, x + 1, n, z0, z1);
      }
    }
    this.setScreen();
    for (const key in paths) {
      const name = key.slice(0, -1), side = +key.slice(-1);
      ctx.fillStyle = WALL_COLORS[name][side];
      ctx.fill(paths[key]);
    }
  }

  drawWater(r) {
    const world = this.game.world, n = world.n, ctx = this.ctx, v = this.v;
    this.clearLists(4);
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = y * n + x;
        if (world.terrain[i] !== TERRAIN.WATER || !this.onScreen(x, y, 0)) continue;
        this.list(Math.min(3, Math.max(0, world.waterDist[i] - 1))).push(x, y);
      }
    }
    this.setIso(WATER_Z);
    const e = 0.7 / v.T;
    for (let l = 0; l < 4; l++) {
      const a = this.list(l);
      if (!a.length) continue;
      ctx.beginPath();
      for (let k = 0; k < a.length; k += 2) ctx.rect(a[k] - e, a[k + 1] - e, 1 + 2 * e, 1 + 2 * e);
      ctx.fillStyle = WATER_COLORS[l];
      ctx.fill();
    }
    if (v.T < 16) return;
    // Drifting ripples.
    const t = this.game.clock;
    ctx.beginPath();
    for (let l = 0; l < 4; l++) {
      const a = this.list(l);
      for (let k = 0; k < a.length; k += 2) {
        const x = a[k], y = a[k + 1];
        for (let j = 0; j < 2; j++) {
          const h = hash01(x * 2 + j, y, 7);
          const ph = (t * 0.06 + h) % 1;
          const len = 0.24 * Math.sin(ph * Math.PI);
          const wx = x + 0.12 + ((h * 13.7) % 0.62), wy = y + ph;
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + len, wy - len * 0.25);
        }
      }
    }
    ctx.lineWidth = 2.8 / v.T;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke();
  }

  // Low banks where land meets water, plus foam along their base.
  drawShore(r) {
    const world = this.game.world, n = world.n, ctx = this.ctx, terrain = world.terrain;
    const paths = { turf0: new Path2D(), turf1: new Path2D(), topsoil0: new Path2D(), topsoil1: new Path2D(), sand0: new Path2D(), sand1: new Path2D() };
    const foam = [];
    const face = (name, side, ax, ay, bx, by, z0, z1) => {
      const p = paths[name + side];
      const a = this.P(ax, ay, z0), b = this.P(bx, by, z0), c = this.P(bx, by, z1), d = this.P(ax, ay, z1);
      p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); p.lineTo(c[0], c[1] + 0.6); p.lineTo(d[0], d[1] + 0.6); p.closePath();
    };
    let any = false;
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = y * n + x, t = terrain[i];
        if (t === TERRAIN.WATER || !this.onScreen(x, y, 0)) continue;
        const right = x < n - 1 && terrain[i + 1] === TERRAIN.WATER;
        const left = y < n - 1 && terrain[i + n] === TERRAIN.WATER;
        if (!right && !left) continue;
        any = true;
        const sand = t === TERRAIN.SAND;
        if (right) {
          if (sand) face('sand', 1, x + 1, y, x + 1, y + 1, LAND_Z, WATER_Z - 0.02);
          else {
            face('turf', 1, x + 1, y, x + 1, y + 1, LAND_Z, LAND_Z - 0.04);
            face('topsoil', 1, x + 1, y, x + 1, y + 1, LAND_Z - 0.04, WATER_Z - 0.02);
          }
          foam.push(x + 1.05, y, x + 1.05, y + 1);
        }
        if (left) {
          if (sand) face('sand', 0, x, y + 1, x + 1, y + 1, LAND_Z, WATER_Z - 0.02);
          else {
            face('turf', 0, x, y + 1, x + 1, y + 1, LAND_Z, LAND_Z - 0.04);
            face('topsoil', 0, x, y + 1, x + 1, y + 1, LAND_Z - 0.04, WATER_Z - 0.02);
          }
          foam.push(x, y + 1.05, x + 1, y + 1.05);
        }
      }
    }
    if (!any) return;
    this.setIso(WATER_Z);
    ctx.beginPath();
    for (let k = 0; k < foam.length; k += 4) { ctx.moveTo(foam[k], foam[k + 1]); ctx.lineTo(foam[k + 2], foam[k + 3]); }
    ctx.lineWidth = 0.07;
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(255,255,255,${(0.35 + 0.12 * Math.sin(this.game.clock * 1.6)).toFixed(3)})`;
    ctx.stroke();
    this.setScreen();
    for (const key in paths) {
      ctx.fillStyle = WALL_COLORS[key.slice(0, -1)][+key.slice(-1)];
      ctx.fill(paths[key]);
    }
  }

  drawLand(r) {
    const world = this.game.world, n = world.n, ctx = this.ctx, v = this.v;
    const terrain = world.terrain, shade = world.shade, deco = world.deco;
    this.clearLists(15);
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = y * n + x, t = terrain[i];
        if (t === TERRAIN.WATER || !this.onScreen(x, y, 0)) continue;
        let k;
        if (t === TERRAIN.SAND) k = 12 + (shade[i] % 3);
        else if (isTreeDeco(deco[i])) k = 6 + shade[i];
        else k = shade[i];
        this.list(k).push(x, y);
      }
    }
    this.setIso(LAND_Z);
    const e = 0.7 / v.T;
    for (let k = 0; k < 15; k++) {
      const a = this.list(k);
      if (!a.length) continue;
      ctx.beginPath();
      for (let j = 0; j < a.length; j += 2) ctx.rect(a[j] - e, a[j + 1] - e, 1 + 2 * e, 1 + 2 * e);
      ctx.fillStyle = k < 6 ? GRASS_COLORS[k] : (k < 12 ? FOREST_COLORS[k - 6] : SAND_COLORS[k - 12]);
      ctx.fill();
    }
    if (v.T < 30) return;
    // Speckled texture on grass and sand.
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const a = this.list(k);
      for (let j = 0; j < a.length; j += 2) {
        const x = a[j], y = a[j + 1];
        for (let s = 0; s < 3; s++) {
          const h = hash01(x * 3 + s, y, 0x77);
          ctx.rect(x + 0.08 + (h * 0.84), y + 0.08 + ((h * 91.3) % 0.84), 0.035, 0.035);
        }
      }
    }
    ctx.fillStyle = 'rgba(40,90,30,0.16)';
    ctx.fill();
    ctx.beginPath();
    for (let k = 12; k < 15; k++) {
      const a = this.list(k);
      for (let j = 0; j < a.length; j += 2) {
        const x = a[j], y = a[j + 1];
        for (let s = 0; s < 3; s++) {
          const h = hash01(x * 3 + s, y, 0x99);
          ctx.rect(x + 0.08 + (h * 0.84), y + 0.08 + ((h * 57.1) % 0.84), 0.03, 0.03);
        }
      }
    }
    ctx.fillStyle = 'rgba(150,120,60,0.22)';
    ctx.fill();
  }

  drawGrid(r) {
    const ctx = this.ctx;
    this.setIso(LAND_Z);
    ctx.beginPath();
    for (let x = r.x0; x <= r.x1 + 1; x++) { ctx.moveTo(x, r.y0); ctx.lineTo(x, r.y1 + 1); }
    for (let y = r.y0; y <= r.y1 + 1; y++) { ctx.moveTo(r.x0, y); ctx.lineTo(r.x1 + 1, y); }
    ctx.lineWidth = 2.2 / this.v.T;
    ctx.strokeStyle = 'rgba(20,40,20,0.14)';
    ctx.stroke();
  }

  // Roads are stroked in world space through tile centres; the iso transform
  // turns round caps into ellipses, giving smooth corners and junctions.
  roadSegments(list, onlyBridges) {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 4) {
      if (onlyBridges && !list[k + 3]) continue;
      const cx = list[k] + 0.5, cy = list[k + 1] + 0.5, m = list[k + 2];
      if (m === 0) { ctx.moveTo(cx - 0.001, cy); ctx.lineTo(cx + 0.001, cy); continue; }
      for (let d = 0; d < 4; d++) {
        if (m & (1 << d)) { ctx.moveTo(cx, cy); ctx.lineTo(cx + DIRS[d][0] * 0.5, cy + DIRS[d][1] * 0.5); }
      }
    }
  }

  drawRoads(r) {
    const world = this.game.world, n = world.n, ctx = this.ctx;
    const list = this.roadList;
    list.length = 0;
    let bridges = 0;
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = y * n + x;
        if (!world.road[i] || !this.onScreen(x, y, 0)) continue;
        const water = world.terrain[i] === TERRAIN.WATER ? 1 : 0;
        bridges += water;
        list.push(x, y, world.roadMask(x, y), water);
      }
    }
    if (!list.length) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (bridges) {
      this.setIso(WATER_Z);
      ctx.translate(0.14, -0.1);
      this.roadSegments(list, true);
      ctx.lineWidth = 0.86;
      ctx.strokeStyle = 'rgba(10,45,70,0.25)';
      ctx.stroke();
      this.setIso(LAND_Z - 0.08);
      this.roadSegments(list, true);
      ctx.lineWidth = 0.86;
      ctx.strokeStyle = '#6f6a63';
      ctx.stroke();
    }
    this.setIso(LAND_Z);
    this.roadSegments(list, false);
    ctx.lineWidth = 0.84;
    ctx.strokeStyle = '#d4cfc5';
    ctx.stroke();
    ctx.lineWidth = 0.64;
    ctx.strokeStyle = '#596069';
    ctx.stroke();

    // Dashed centre lines on straight roads, bends and dead ends.
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 4) {
      const x = list[k], y = list[k + 1], m = list[k + 2];
      const cnt = (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
      if (cnt === 0 || cnt >= 3) continue;
      const cx = x + 0.5, cy = y + 0.5;
      if (m === 5) { ctx.moveTo(cx, y); ctx.lineTo(cx, y + 1); }
      else if (m === 10) { ctx.moveTo(x, cy); ctx.lineTo(x + 1, cy); }
      else {
        for (let d = 0; d < 4; d++) {
          if (m & (1 << d)) { ctx.moveTo(cx + DIRS[d][0] * 0.5, cy + DIRS[d][1] * 0.5); ctx.lineTo(cx, cy); }
        }
      }
    }
    ctx.setLineDash([0.125, 0.125]);
    ctx.lineCap = 'butt';
    ctx.lineWidth = 0.035;
    ctx.strokeStyle = '#f3e7bf';
    ctx.stroke();
    ctx.setLineDash([]);

    // Zebra crossings at junctions.
    ctx.beginPath();
    for (let k = 0; k < list.length; k += 4) {
      const m = list[k + 2];
      const cnt = (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
      if (cnt < 3) continue;
      const cx = list[k] + 0.5, cy = list[k + 1] + 0.5;
      for (let d = 0; d < 4; d++) {
        if (!(m & (1 << d))) continue;
        const dx = DIRS[d][0], dy = DIRS[d][1], px = -dy, py = dx;
        for (let s = -2.5; s <= 2.5; s++) {
          const off = s * 0.075;
          ctx.moveTo(cx + dx * 0.33 + px * off, cy + dy * 0.33 + py * off);
          ctx.lineTo(cx + dx * 0.46 + px * off, cy + dy * 0.46 + py * off);
        }
      }
    }
    ctx.lineWidth = 0.045;
    ctx.strokeStyle = '#eeeeea';
    ctx.stroke();

    if (bridges) {
      this.setIso(LAND_Z + 0.07);
      ctx.beginPath();
      for (let k = 0; k < list.length; k += 4) {
        if (!list[k + 3]) continue;
        const x = list[k], y = list[k + 1], m = list[k + 2];
        const cx = x + 0.5, cy = y + 0.5;
        if (m === 5 || m === 1 || m === 4) {
          ctx.moveTo(cx - 0.41, y); ctx.lineTo(cx - 0.41, y + 1);
          ctx.moveTo(cx + 0.41, y); ctx.lineTo(cx + 0.41, y + 1);
        } else if (m === 10 || m === 2 || m === 8) {
          ctx.moveTo(x, cy - 0.41); ctx.lineTo(x + 1, cy - 0.41);
          ctx.moveTo(x, cy + 0.41); ctx.lineTo(x + 1, cy + 0.41);
        }
      }
      ctx.lineWidth = 0.04;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#efe9dd';
      ctx.stroke();
    }
    ctx.lineCap = 'round';
  }

  drawShadows(r, night) {
    if (night > 0.97) return;
    const world = this.game.world, ctx = this.ctx, v = this.v;
    this.setIso(LAND_Z);
    ctx.beginPath();
    let any = false;
    const margin = 4 * v.T;
    for (const b of world.buildings.values()) {
      if (b.x + b.size < r.x0 - 3 || b.x > r.x1 + 1 || b.y + b.size < r.y0 - 1 || b.y > r.y1 + 6) continue;
      const sx = v.ox + (b.x - b.y) * v.hw, sy = v.oy + (b.x + b.y) * v.hq;
      if (sx < -margin || sx > this.w + margin || sy < -margin || sy > this.h + margin) continue;
      for (const hull of buildingShadowShapes(b.type, b.variant % BUILDINGS[b.type].variants)) {
        ctx.moveTo(b.x + hull[0][0], b.y + hull[0][1]);
        for (let i = 1; i < hull.length; i++) ctx.lineTo(b.x + hull[i][0], b.y + hull[i][1]);
        ctx.closePath();
        any = true;
      }
    }
    if (!any) return;
    ctx.fillStyle = `rgba(22,34,48,${(0.2 * (1 - night)).toFixed(3)})`;
    ctx.fill('nonzero');
  }

  // Darkens the ground; sprites drawn afterwards use pre-darkened night art.
  drawNightOverlay(night) {
    const n = this.game.world.n, ctx = this.ctx;
    this.setScreen();
    const pts = [this.P(0, 0, LAND_Z), this.P(n, 0, LAND_Z), this.P(n, 0, BASE_Z), this.P(n, n, BASE_Z), this.P(0, n, BASE_Z), this.P(0, n, LAND_Z)];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1] - 2);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = rgbCss(NIGHT_RGB, NIGHT_MIX * night);
    ctx.fill();
  }

  drawStreetLights(night) {
    const list = this.roadList, ctx = this.ctx, v = this.v;
    if (!list.length) return;
    this.setScreen();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, night) * 0.55;
    const w = v.T * 0.95;
    for (let k = 0; k < list.length; k += 4) {
      const x = list[k], y = list[k + 1];
      if ((x * 7 + y * 13) % 3 !== 0) continue;
      const p = this.P(x + 0.5, y + 0.5, LAND_Z);
      ctx.drawImage(this.glow, p[0] - w / 2, p[1] - w / 4, w, w / 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  blit(s, wx, wy, z, k, alpha, scaleY) {
    const v = this.v, ctx = this.ctx;
    const px = v.ox + (wx - wy) * v.hw, py = v.oy + (wx + wy) * v.hq - z * v.zk;
    const dw = s.canvas.width * k, dh = s.canvas.height * k * scaleY;
    const dx = px - s.ax * k, dy = py - s.ay * k * scaleY;
    if (dx > this.w || dy > this.h || dx + dw < 0 || dy + dh < 0) return;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(s.canvas, dx, dy, dw, dh);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  drawObjects(r, night) {
    const game = this.game, world = game.world, n = world.n, v = this.v;
    const bucket = pickBucket(v.T * this.dpr), k = v.T / bucket;
    const cache = this.sprites, clock = game.clock;
    const day = night < 0.999, dark = night > 0.001;
    this.setScreen();

    const carBuckets = this.carBuckets;
    for (const arr of carBuckets.values()) arr.length = 0;
    for (const c of game.cars.list) {
      const d = Math.floor(c.x) + Math.floor(c.y);
      let arr = carBuckets.get(d);
      if (!arr) { arr = []; carBuckets.set(d, arr); }
      arr.push(c);
    }

    const below = 7 * v.zk;
    for (let d = r.x0 + r.y0; d <= r.x1 + r.y1; d++) {
      const xa = Math.max(r.x0, d - r.y1), xb = Math.min(r.x1, d - r.y0);
      // On a shared diagonal, 2x2 buildings go first: any 1x1 object they overlap there stands in front.
      for (let size = 2; size >= 1; size--) {
        for (let x = xa; x <= xb; x++) {
          const y = d - x, id = world.bld[y * n + x];
          if (!id) continue;
          const b = world.buildings.get(id);
          if (b.size !== size || b.x + size - 1 !== x || b.y + size - 1 !== y) continue;
          if (!this.onScreen(b.x, b.y, below + v.T)) continue;
          const age = clock - b.born;
          const grow = age < 0.45 ? Math.max(0.05, easeOutBack(clamp(age / 0.45, 0, 1))) : 1;
          if (day) this.blit(buildingSprite(cache, b, bucket, false), b.x, b.y, LAND_Z, k, 1, grow);
          if (dark) this.blit(buildingSprite(cache, b, bucket, true), b.x, b.y, LAND_Z, k, Math.min(1, night), grow);
        }
      }
      for (let x = xa; x <= xb; x++) {
        const y = d - x, dv = world.deco[y * n + x];
        if (!dv || !this.onScreen(x, y, v.T)) continue;
        if (day) this.blit(decoSprite(cache, dv, bucket, false), x, y, LAND_Z, k, 1, 1);
        if (dark) this.blit(decoSprite(cache, dv, bucket, true), x, y, LAND_Z, k, Math.min(1, night), 1);
      }
      const cars = carBuckets.get(d);
      if (cars && cars.length) {
        for (const c of cars) {
          const a = c.alpha;
          if (day) this.blit(carSprite(cache, c.color, c.dir, bucket, false), c.x - 0.5, c.y - 0.5, LAND_Z, k, a, 1);
          if (dark) this.blit(carSprite(cache, c.color, c.dir, bucket, true), c.x - 0.5, c.y - 0.5, LAND_Z, k, a * Math.min(1, night), 1);
        }
      }
    }
  }

  drawParticles(night) {
    const ctx = this.ctx, v = this.v;
    const parts = this.game.particles.list;
    if (!parts.length) return;
    const smoke = rgbCss(mixRgb([236, 236, 232], NIGHT_RGB, night * 0.6));
    const dust = rgbCss(mixRgb([196, 172, 130], NIGHT_RGB, night * 0.6));
    for (const p of parts) {
      const s = this.P(p.x, p.y, p.z);
      const rad = p.r * v.T * 0.7;
      if (s[0] + rad < 0 || s[0] - rad > this.w || s[1] + rad < 0 || s[1] - rad > this.h) continue;
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.kind === 'dust' ? dust : smoke;
      ctx.beginPath();
      ctx.arc(s[0], s[1], rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawStatusIcons(r) {
    const world = this.game.world, ctx = this.ctx, v = this.v;
    if (v.T < 14) return;
    const size = clamp(v.T * 0.38, 12, 30);
    const bob = Math.sin(this.game.clock * 3) * 0.04;
    ctx.globalAlpha = 0.85 + 0.15 * Math.sin(this.game.clock * 5);
    for (const b of world.buildings.values()) {
      if (b.road || b.type === BT.PARK) continue;
      if (b.x > r.x1 + 1 || b.y > r.y1 + 1 || b.x + b.size < r.x0 || b.y + b.size < r.y0) continue;
      const top = buildingTop(b.type, b.variant % BUILDINGS[b.type].variants);
      const p = this.P(b.x + b.size / 2, b.y + b.size / 2, LAND_Z + top + 0.3 + bob);
      ctx.drawImage(this.noRoadIcon, p[0] - size / 2, p[1] - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  diamondPath(x, y, w, d) {
    const ctx = this.ctx;
    ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + d); ctx.lineTo(x, y + d); ctx.closePath();
  }

  drawGhost(type, x, y, variant, alpha) {
    const v = this.v;
    const bucket = pickBucket(v.T * this.dpr);
    this.setScreen();
    const ghost = { type, variant, occ: 0 };
    this.blit(buildingSprite(this.sprites, ghost, bucket, false), x, y, LAND_Z, v.T / bucket, alpha, 1);
  }

  drawPreview() {
    const pv = this.game.getPreview();
    if (!pv) return;
    const ctx = this.ctx;
    const ok = 'rgba(80,220,130,0.38)', bad = 'rgba(235,70,60,0.45)';
    if (pv.kind === 'road') {
      this.setIso(LAND_Z);
      ctx.beginPath();
      const p = pv.path;
      ctx.moveTo(p[0][0] + 0.5, p[0][1] + 0.5);
      for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0] + 0.5, p[i][1] + 0.5);
      if (p.length === 1) ctx.lineTo(p[0][0] + 0.501, p[0][1] + 0.5);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.66;
      ctx.strokeStyle = 'rgba(60,66,78,0.62)';
      ctx.stroke();
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.stroke();
      if (pv.blocked.length) {
        ctx.beginPath();
        for (const [x, y] of pv.blocked) this.diamondPath(x, y, 1, 1);
        ctx.fillStyle = bad;
        ctx.fill();
      }
      return;
    }
    if (pv.kind === 'rect') {
      this.setIso(LAND_Z);
      ctx.beginPath();
      for (const t of pv.tiles) if (t[2]) this.diamondPath(t[0], t[1], 1, 1);
      ctx.fillStyle = pv.color;
      ctx.fill();
      ctx.beginPath();
      for (const t of pv.tiles) if (!t[2]) this.diamondPath(t[0], t[1], 1, 1);
      ctx.fillStyle = bad;
      ctx.fill();
      ctx.beginPath();
      this.diamondPath(pv.x0, pv.y0, pv.x1 - pv.x0 + 1, pv.y1 - pv.y0 + 1);
      ctx.lineWidth = 2.4 / this.v.T;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();
      if (pv.ghosts) {
        const sorted = pv.ghosts.slice(0, 400).sort((a, b) => (a.x + a.y) - (b.x + b.y));
        for (const g of sorted) this.drawGhost(g.type, g.x, g.y, g.variant, 0.62);
      }
      return;
    }
    if (pv.kind === 'single' || pv.kind === 'hover') {
      this.setIso(LAND_Z);
      ctx.beginPath();
      this.diamondPath(pv.x, pv.y, pv.size, pv.size);
      if (pv.kind === 'single' || pv.type) {
        ctx.fillStyle = pv.ok ? ok : bad;
        ctx.fill();
      }
      ctx.lineWidth = 2.4 / this.v.T;
      ctx.strokeStyle = pv.ok === false ? 'rgba(255,120,110,0.95)' : 'rgba(255,255,255,0.9)';
      ctx.stroke();
      if (pv.type && pv.ok !== false) this.drawGhost(pv.type, pv.x, pv.y, pv.variant, 0.62);
    }
  }

  // Screen-space outline of a building, from its massing boxes.
  silhouette(b) {
    let boxes = buildingMassing(b.type, b.variant % BUILDINGS[b.type].variants);
    if (!boxes.length) boxes = [[0, 0, b.size, b.size, 0.15]];
    const pts = [];
    for (const [bx, by, bw, bd, bh] of boxes) {
      for (const [cx, cy] of [[bx, by], [bx + bw, by], [bx + bw, by + bd], [bx, by + bd]]) {
        pts.push(this.P(b.x + cx, b.y + cy, LAND_Z));
        pts.push(this.P(b.x + cx, b.y + cy, LAND_Z + bh));
      }
    }
    return convexHull(pts);
  }

  pickBuilding(sx, sy) {
    if (!this.v) return null;
    let best = null, bestDepth = -Infinity;
    for (const b of this.game.world.buildings.values()) {
      const depth = b.x + b.y + 2 * b.size;
      if (depth <= bestDepth) continue;
      if (pointInPoly(sx, sy, this.silhouette(b))) { best = b; bestDepth = depth; }
    }
    return best;
  }

  drawSelection() {
    const b = this.game.selectedBuilding();
    if (!b) return;
    const ctx = this.ctx;
    this.setScreen();
    const hull = this.silhouette(b);
    ctx.beginPath();
    ctx.moveTo(hull[0][0], hull[0][1]);
    for (let i = 1; i < hull.length; i++) ctx.lineTo(hull[i][0], hull[i][1]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,214,80,0.14)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,214,80,0.95)';
    ctx.stroke();
  }
}
