'use strict';
/* Game state and main loop: tools and placement, undo/redo, time, saving. */

const RECT_TOOL_COLORS = {
  bulldoze: 'rgba(235,80,60,0.38)',
  trees: 'rgba(70,170,80,0.42)',
  water: 'rgba(70,150,230,0.45)',
  grass: 'rgba(130,200,90,0.45)',
  sand: 'rgba(240,210,120,0.5)',
  raise: 'rgba(250,200,90,0.45)',
  lower: 'rgba(170,120,80,0.45)',
  level: 'rgba(120,170,240,0.45)',
  build: 'rgba(80,220,130,0.3)',
};

function loadSettings() {
  const defaults = { sound: true, sfxLevel: 75, music: true, musicLevel: 50, musicTrack: 0, grid: false, dayNight: true, minimap: true, fires: true };
  try {
    return Object.assign(defaults, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
  } catch (e) {
    return defaults;
  }
}

// Tiles of an L-shaped path: along the dominant axis first, then the other.
function lPath(sx, sy, ex, ey) {
  const pts = [];
  const xFirst = Math.abs(ex - sx) >= Math.abs(ey - sy);
  const stepX = Math.sign(ex - sx), stepY = Math.sign(ey - sy);
  let x = sx, y = sy;
  pts.push([x, y]);
  if (xFirst) {
    while (x !== ex) { x += stepX; pts.push([x, y]); }
    while (y !== ey) { y += stepY; pts.push([x, y]); }
  } else {
    while (y !== ey) { y += stepY; pts.push([x, y]); }
    while (x !== ex) { x += stepX; pts.push([x, y]); }
  }
  return pts;
}

function randomTreeDeco() {
  const r = Math.random();
  const species = r < 0.35 ? 0 : r < 0.8 ? 1 : r < 0.92 ? 2 : 3;
  return treeDecoValue(1 + Math.floor(Math.random() * 3), species, Math.random() < 0.5 ? 0 : 1);
}

// Steps of ground moved by a list of corner changes [x, y, height, ...].
function heightSteps(world, changes) {
  const m = world.n + 1;
  let steps = 0;
  for (let i = 0; i < changes.length; i += 3) steps += Math.abs(changes[i + 2] - world.h[changes[i + 1] * m + changes[i]]);
  return steps;
}

// Tiles that touch any changed corner, for previews.
function changedTiles(world, changes) {
  const n = world.n, seen = new Set(), out = [];
  for (let i = 0; i < changes.length; i += 3) {
    for (let dy = -1; dy <= 0; dy++) {
      for (let dx = -1; dx <= 0; dx++) {
        const x = changes[i] + dx, y = changes[i + 1] + dy;
        if (x < 0 || y < 0 || x >= n || y >= n || seen.has(y * n + x)) continue;
        seen.add(y * n + x);
        out.push([x, y, true]);
      }
    }
  }
  return out;
}

class Game {
  constructor() {
    this.settings = loadSettings();
    this.canvas = document.getElementById('view');
    this.clock = 0;
    this.world = null;
    this.cityName = GAME_TITLE;
    this.mode = 'sandbox';
    this.funds = 0;
    this.month = 0;
    this.year = new Date().getFullYear();
    this.timeOfDay = 0.33;
    this.milestone = 0;
    this.tool = 'inspect';
    this.groupTool = { homes: 'house', work: 'shop', services: 'park', land: 'trees' };
    this.overlay = 'none';
    this.drag = null;
    this.hoverWorld = null;
    this.hoverScreen = null;
    this.speedIndex = 1;
    this.simAcc = 0;
    this.undoStack = [];
    this.redoStack = [];
    this.selectedId = 0;
    this.modalOpen = false;
    this.unsaved = false;
    this.saveTimer = 0;
    this.uiTimer = 0;
    this.variantSalt = 0;

    this.sim = new Sim(this);
    this.cars = new Cars(this);
    this.particles = new Particles(this);
    this.fires = new Fires(this);
    this.sfx = new Sfx();
    this.sfx.enabled = this.settings.sound;
    this.sfx.volume = volumeGain(this.settings.sfxLevel);
    this.music = new Music(this);
    this.renderer = new Renderer(this.canvas, this);

    const loaded = this.loadGame();
    if (!loaded) this.newCity({ name: GAME_TITLE, size: 'medium', style: 'river', relief: 'rolling', mode: 'sandbox', seed: Math.floor(Math.random() * 1e6) });
    this.ui = new UI(this);
    this.input = new Input(this, this.canvas);
    this.ui.onToolChanged();
    this.ui.onSpeedChanged();
    this.ui.update();
    if (!loaded) this.ui.openModal('welcome');

    window.addEventListener('resize', () => this.renderer.resize());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.saveGame(); });
    window.addEventListener('pagehide', () => this.saveGame());

    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---- City lifecycle ---------------------------------------------------

  newCity(opts) {
    const n = MAP_SIZES[opts.size] || 64;
    this.world = World.generate(n, opts.seed >>> 0, opts.style, RELIEF[opts.relief] ? opts.relief : 'rolling');
    this.cityName = opts.name;
    this.mode = opts.mode === 'budget' ? 'budget' : 'sandbox';
    this.funds = this.mode === 'budget' ? START_FUNDS : 0;
    this.month = 0;
    this.year = new Date().getFullYear();
    this.timeOfDay = 0.33;
    this.milestone = 0;
    this.simAcc = 0;
    this.sim.reset();
    this.sim.recompute();
    this.cars.clear();
    this.particles.clear();
    this.fires.reset();
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.selectedId = 0;
    this.drag = null;
    const r = this.renderer;
    r.resize();
    r.rot = 0;
    r.setZoomNow(clamp(r.fitZoom() * 1.7, 22, 56));
    r.centerOn(n / 2, n / 2);
    if (this.ui) {
      this.ui.showInspector(null);
      this.ui.onViewRotated();
      this.ui.update();
    }
    this.saveGame();
  }

  saveGame() {
    if (!this.world) return false;
    try {
      const r = this.renderer;
      const data = {
        v: 1, name: this.cityName, mode: this.mode, funds: this.funds, month: this.month, year: this.year,
        timeOfDay: this.timeOfDay, milestone: this.milestone, tick: this.sim.tick,
        camera: { u: r.camU, v: r.camV, zoom: r.targetZoom, rot: r.rot }, world: this.world.serialize(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      this.unsaved = false;
      return true;
    } catch (e) {
      console.warn('Save failed', e);
      return false;
    }
  }

  loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (d.v !== 1) return false;
      this.world = World.deserialize(d.world);
      this.cars.clear();
      this.particles.clear();
      this.fires.reset();
      this.cityName = d.name || GAME_TITLE;
      this.mode = d.mode === 'budget' ? 'budget' : 'sandbox';
      this.funds = +d.funds || 0;
      this.month = d.month | 0;
      this.year = d.year | 0 || new Date().getFullYear();
      this.timeOfDay = +d.timeOfDay || 0.33;
      this.milestone = d.milestone | 0;
      this.sim.reset();
      this.sim.tick = d.tick | 0;
      this.sim.recompute();
      this.sim.step();
      const r = this.renderer;
      r.resize();
      if (d.camera) {
        r.rot = (d.camera.rot | 0) & 3;
        r.setZoomNow(d.camera.zoom || 40);
        r.camU = +d.camera.u || 0;
        r.camV = +d.camera.v || 0;
        r.clampCamera();
      } else {
        r.setZoomNow(40);
        r.centerOn(this.world.n / 2, this.world.n / 2);
      }
      return true;
    } catch (e) {
      console.warn('Could not load the saved city; starting a new one.', e);
      return false;
    }
  }

  screenshot() {
    const r = this.renderer;
    r.hideOverlays = true;
    r.render(0);
    r.hideOverlays = false;
    this.canvas.toBlob((blob) => {
      if (!blob) { this.ui.toast('Screenshot failed', 'bad'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${this.cityName.replace(/[^\w-]+/g, '_') || 'city'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      this.ui.toast('Screenshot saved');
    }, 'image/png');
  }

  // ---- Settings, speed, time, view --------------------------------------------

  setSetting(key, value) {
    this.settings[key] = value;
    this.saveSettings();
    if (key === 'sound') this.sfx.enabled = value;
    if (key === 'music') this.music.setEnabled(value);
    if (key === 'fires' && !value && this.fires) this.fires.extinguishAll();
    this.ui.applySettings();
    this.ui.update();
  }

  saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* storage unavailable */ }
  }

  toggleSetting(key) { this.setSetting(key, !this.settings[key]); }

  toggleMusic() {
    this.toggleSetting('music');
    this.ui.toast(this.settings.music ? `Music on: ${this.music.name}` : 'Music off');
  }

  // key: 'sfxLevel' or 'musicLevel'; percent: 0 to 100 (see volumeGain).
  setVolume(key, percent, save) {
    const p = clamp(Math.round(+percent) || 0, 0, 100);
    this.settings[key] = p;
    if (key === 'sfxLevel') this.sfx.setVolume(volumeGain(p));
    else this.music.setVolume(volumeGain(p));
    if (save) this.saveSettings();
  }

  setSpeed(i) {
    this.speedIndex = clamp(i, 0, SPEEDS.length - 1);
    if (this.speedIndex > 0) this.lastSpeed = this.speedIndex;
    this.ui.onSpeedChanged();
  }

  togglePause() { this.setSpeed(this.speedIndex === 0 ? (this.lastSpeed || 1) : 0); }

  rotate(step) {
    this.renderer.rotate(step);
    this.ui.onViewRotated();
    this.refreshCursor();
  }

  setOverlay(id) {
    this.overlay = id;
    this.ui.onOverlayChanged();
  }

  cycleOverlay() {
    const ids = OVERLAYS.map(o => o.id);
    this.setOverlay(ids[(ids.indexOf(this.overlay) + 1) % ids.length]);
  }

  nightFactor() {
    if (!this.settings.dayNight) return 0;
    const t = this.timeOfDay;
    return Math.max(1 - smoothstep(0.2, 0.3, t), smoothstep(0.72, 0.82, t));
  }

  endMonth(net) {
    this.month++;
    if (this.month >= 12) { this.month = 0; this.year++; }
    if (this.mode === 'budget') {
      const before = this.funds;
      this.funds += net;
      if (before >= 0 && this.funds < 0 && this.ui) this.ui.toast('The treasury is in the red: build homes and jobs to raise taxes', 'bad');
    }
  }

  // ---- Tools ---------------------------------------------------------------

  setTool(id) {
    const t = TOOL_BY_ID[id];
    if (!t) return;
    this.drag = null;
    this.tool = id;
    if (this.groupTool[t.group]) this.groupTool[t.group] = id;
    if (id !== 'inspect') this.select(0);
    this.ui.onToolChanged();
    this.refreshCursor();
  }

  escape() {
    if (this.ui.closePopups()) return;
    if (this.drag) { this.cancelDrag(); return; }
    if (this.selectedId) { this.select(0); return; }
    this.setTool('inspect');
  }

  // Top-left tile of the footprint centred under the pointer.
  anchor(t, w) {
    const off = ((t.building ? BUILDINGS[t.building].size : 1) - 1) / 2;
    return { x: Math.floor(w.x - off), y: Math.floor(w.y - off) };
  }

  setHover(w, screen) {
    this.hoverWorld = w;
    this.hoverScreen = screen;
    this.refreshCursor();
  }

  beginDrag(w) {
    const t = TOOL_BY_ID[this.tool];
    if (t.mode === 'pan') return;
    const a = this.anchor(t, w);
    this.drag = { tool: t.id, sx: a.x, sy: a.y, ex: a.x, ey: a.y };
    this.refreshCursor();
  }

  updateDrag(w) {
    if (!this.drag) return;
    const a = this.anchor(TOOL_BY_ID[this.drag.tool], w);
    if (a.x !== this.drag.ex || a.y !== this.drag.ey) {
      this.drag.ex = a.x;
      this.drag.ey = a.y;
      this.refreshCursor();
    }
  }

  endDrag() {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    this.commit(d);
    this.refreshCursor();
  }

  cancelDrag() {
    if (!this.drag) return;
    this.drag = null;
    this.refreshCursor();
  }

  refreshCursor() {
    if (!this.ui) return;
    this.planCache = null;
    this.ui.updateCursor(this.currentPlan(), this.hoverScreen);
  }

  // Plan for the drag in progress, or for a single click at the hovered tile.
  currentPlan() {
    if (this.planCache && this.planCache.version === this.world.version) return this.planCache.plan;
    let plan = null;
    const t = TOOL_BY_ID[this.tool];
    if (this.drag) plan = this.plan(this.drag);
    else if (this.hoverWorld && t.mode !== 'pan') {
      const a = this.anchor(t, this.hoverWorld);
      plan = this.plan({ tool: t.id, sx: a.x, sy: a.y, ex: a.x, ey: a.y }, true);
    }
    this.planCache = { version: this.world.version, plan };
    return plan;
  }

  // Works out what a tool action would do, its cost and its preview.
  plan(d, hover) {
    const t = TOOL_BY_ID[d.tool], w = this.world, n = w.n;
    const budget = this.mode === 'budget';
    const finish = (p) => {
      if (p.count > 0 && p.cost > 0 && budget) p.label = `${p.summary} \u00b7 ${fmtMoney(p.cost)}`;
      else if (p.count > 0) p.label = p.summary;
      else p.label = hover ? '' : p.reason || '';
      if (p.count > 0 && p.note) p.label += ` \u00b7 ${p.note}`;
      if (budget && p.cost > this.funds) { p.label = `${fmtMoney(p.cost)}: not enough money`; p.bad = true; }
      if (!p.count && p.reason) p.bad = true;
      if (hover) {
        // While hovering, only building tools get a label: their price, or why they can't go here.
        if (!t.building) p.label = '';
        else if (p.count && !p.bad) p.label = budget ? fmtMoney(p.cost) : '';
        else if (!p.count) p.label = p.reason || '';
      }
      return p;
    };

    if (t.id === 'road') {
      const path = lPath(d.sx, d.sy, d.ex, d.ey).filter(([x, y]) => w.inside(x, y));
      if (!path.length) return null;
      const g = planRoadGrades(w, path);
      let cost = heightSteps(w, g.changes) * TERRAFORM_COST;
      for (const [x, y] of g.tiles) cost += w.terrain[y * n + x] === TERRAIN.WATER ? BRIDGE_COST : ROAD_COST;
      return finish({
        kind: 'road', path, blocked: g.blocked, tiles: g.tiles, changes: g.changes, cost, count: g.tiles.length,
        summary: `${g.tiles.length} road tile${g.tiles.length === 1 ? '' : 's'}`,
        note: g.blocked.length ? `${g.blocked.length} can\u2019t be built` : '',
        reason: g.blocked.length ? g.reason : (hover ? '' : 'Road already here'),
      });
    }

    if (t.mode === 'single') {
      const def = BUILDINGS[t.building];
      const reason = w.canPlace(t.building, d.ex, d.ey);
      return finish({
        kind: hover ? 'hover' : 'single', type: t.building, x: d.ex, y: d.ey, size: def.size, ok: !reason,
        variant: this.previewVariant(t.building, d.ex, d.ey), cost: reason ? 0 : def.cost, count: reason ? 0 : 1, summary: def.name, reason,
      });
    }

    // Rectangle tools.
    const x0 = clamp(Math.min(d.sx, d.ex), 0, n - 1), x1 = clamp(Math.max(d.sx, d.ex), 0, n - 1);
    const y0 = clamp(Math.min(d.sy, d.ey), 0, n - 1), y1 = clamp(Math.max(d.sy, d.ey), 0, n - 1);

    if (t.id === 'raise' || t.id === 'lower' || t.id === 'level') {
      const target = Math.round((tileMin(w, clamp(d.sx, 0, n - 1), clamp(d.sy, 0, n - 1)) + tileMax(w, clamp(d.sx, 0, n - 1), clamp(d.sy, 0, n - 1))) / 2);
      const changes = planTerraform(w, t.id, x0, y0, x1, y1, target);
      const steps = heightSteps(w, changes);
      return finish({
        kind: 'rect', x0, y0, x1, y1, tiles: changedTiles(w, changes), changes, color: RECT_TOOL_COLORS[t.id],
        cost: steps * t.cost, count: steps, summary: `${steps} step${steps === 1 ? '' : 's'} of ground`,
        reason: steps ? '' : (t.id === 'level' ? 'Already level' : 'Nothing can move here'),
      });
    }

    if (t.id === 'water') {
      const tiles = [], cand = [];
      let reason = '';
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const k = y * n + x;
          if (w.bld[k]) { tiles.push([x, y, false]); reason = 'Clear buildings first'; } else if (w.terrain[k] !== TERRAIN.WATER) cand.push([x, y]);
        }
      }
      const pw = cand.length ? planWaterTerrain(w, cand) : { ok: [], blocked: [], changes: [] };
      for (const [x, y] of pw.ok) tiles.push([x, y, true]);
      for (const [x, y] of pw.blocked) tiles.push([x, y, false]);
      if (pw.blocked.length) reason = 'Roads or buildings hold the ground up here';
      if (!pw.ok.length && !reason && !hover) reason = 'Nothing to change';
      const count = pw.ok.length;
      return finish({
        kind: 'rect', x0, y0, x1, y1, tiles, changes: pw.changes, waterTiles: pw.ok, color: RECT_TOOL_COLORS.water,
        cost: count * t.cost + heightSteps(w, pw.changes) * TERRAFORM_COST, count,
        summary: `${count} tile${count === 1 ? '' : 's'}`, reason,
      });
    }

    const tiles = [], ghosts = [];
    let cost = 0, count = 0, reason = '';
    const def = t.building ? BUILDINGS[t.building] : null;
    const removeIds = new Set();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = y * n + x, ter = w.terrain[k], occupied = w.bld[k] !== 0;
        let ok = 0;
        if (def) {
          const why = w.canPlace(t.building, x, y);
          if (!why) { ok = 1; cost += def.cost; ghosts.push({ type: t.building, x, y, variant: this.previewVariant(t.building, x, y) }); } else { ok = -1; reason = why; }
        } else if (t.id === 'bulldoze') {
          if (occupied) { ok = 1; removeIds.add(w.bld[k]); } else if (w.road[k] || w.deco[k]) ok = 1;
        } else if (t.id === 'trees') {
          if (ter !== TERRAIN.WATER && !occupied && !w.road[k] && !isTreeDeco(w.deco[k])) { ok = 1; cost += t.cost; }
        } else if (t.id === 'grass') {
          if (ter !== TERRAIN.GRASS && !occupied) { ok = 1; cost += t.cost; }
        } else if (t.id === 'sand') {
          if (occupied) { ok = -1; reason = 'Clear buildings first'; } else if (ter !== TERRAIN.SAND) { ok = 1; cost += t.cost; }
        }
        if (ok !== 0) tiles.push([x, y, ok > 0]);
        if (ok > 0) count++;
      }
    }
    let summary;
    if (def) summary = `${count} \u00d7 ${def.name}`;
    else if (t.id === 'bulldoze') summary = removeIds.size ? `Clear ${count} tile${count === 1 ? '' : 's'} (${removeIds.size} building${removeIds.size === 1 ? '' : 's'})` : `Clear ${count} tile${count === 1 ? '' : 's'}`;
    else summary = `${count} tile${count === 1 ? '' : 's'}`;
    if (!count && !reason && !hover) reason = t.id === 'bulldoze' ? 'Nothing to clear' : 'Nothing to change';
    return finish({
      kind: hover && def ? 'hover' : 'rect', x0, y0, x1, y1, tiles, ghosts: def ? ghosts : null,
      color: def ? RECT_TOOL_COLORS.build : RECT_TOOL_COLORS[t.id], cost, count, summary, reason,
      type: def ? t.building : 0, x: x0, y: y0, size: 1, ok: count > 0, variant: def ? this.previewVariant(t.building, x0, y0) : 0,
      removeIds,
    });
  }

  // Stable "random" variant for previews so the ghost matches the placed building.
  previewVariant(type, x, y) {
    return hashInt(x, y, type * 7919 + this.variantSalt) & 255;
  }

  getPreview() {
    const plan = this.currentPlan();
    if (!plan) return null;
    if (plan.kind === 'rect' && !this.drag && !TOOL_BY_ID[this.tool].building) {
      return { kind: 'hover', x: plan.x0, y: plan.y0, size: 1, ok: true };
    }
    return plan;
  }

  applyHeights(changes) {
    const w = this.world, m = w.n + 1;
    for (let i = 0; i < changes.length; i += 3) w.h[changes[i + 1] * m + changes[i]] = changes[i + 2];
  }

  commit(d) {
    const p = this.plan(d);
    const t = TOOL_BY_ID[d.tool];
    if (!p) return;
    if (!p.count) {
      if (p.reason && p.reason !== 'Road already here') { this.ui.toast(p.reason, 'warn'); this.sfx.play('error'); }
      return;
    }
    if (this.mode === 'budget' && p.cost > this.funds) {
      this.ui.toast(`Not enough money: that costs ${fmtMoney(p.cost)}`, 'bad');
      this.sfx.play('error');
      return;
    }
    this.pushUndo();
    const w = this.world, n = w.n;
    if (t.id === 'road') {
      this.applyHeights(p.changes);
      for (const [x, y] of p.tiles) w.addRoad(x, y);
      w.version++;
      if (p.blocked.length) this.ui.toast(`${p.reason}: ${p.blocked.length} tile${p.blocked.length === 1 ? '' : 's'} left out`, 'warn');
      this.sfx.play('road');
    } else if (t.id === 'bulldoze') {
      for (const id of p.removeIds) {
        const b = w.removeBuilding(id);
        if (b) this.particles.burst(b, 8 + b.size * 6);
        if (this.selectedId === id) this.select(0);
      }
      for (const [x, y, ok] of p.tiles) {
        if (!ok) continue;
        const k = y * n + x;
        if (w.road[k] || w.deco[k]) { w.road[k] = 0; w.deco[k] = 0; this.particles.burstTile(x, y, 3); }
      }
      w.version++;
      this.sfx.play('bulldoze');
    } else if (t.building) {
      if (t.mode === 'single') {
        const b = w.addBuilding(t.building, p.x, p.y, p.variant, 0);
        b.born = this.clock;
        this.particles.burst(b, 14);
      } else {
        for (const g of p.ghosts) {
          const b = w.addBuilding(g.type, g.x, g.y, g.variant, 0);
          b.born = this.clock + (Math.abs(g.x - p.x0) + Math.abs(g.y - p.y0)) * 0.03;
          this.particles.burst(b, 4);
        }
      }
      this.variantSalt++;
      this.sfx.play('place');
    } else if (t.id === 'raise' || t.id === 'lower' || t.id === 'level') {
      this.applyHeights(p.changes);
      w.version++;
      this.sfx.play('terrain');
    } else if (t.id === 'water') {
      this.applyHeights(p.changes);
      for (const [x, y] of p.waterTiles) { const k = y * n + x; w.terrain[k] = TERRAIN.WATER; w.deco[k] = 0; }
      w.computeWaterDist();
      w.version++;
      this.sfx.play('terrain');
    } else {
      let terrainChanged = false;
      for (const [x, y, ok] of p.tiles) {
        if (!ok) continue;
        const k = y * n + x;
        if (t.id === 'trees') w.deco[k] = randomTreeDeco();
        else if (t.id === 'grass') { w.terrain[k] = TERRAIN.GRASS; terrainChanged = true; }
        else if (t.id === 'sand') { w.terrain[k] = TERRAIN.SAND; if (isTreeDeco(w.deco[k])) w.deco[k] = 0; terrainChanged = true; }
      }
      if (terrainChanged) w.computeWaterDist();
      w.version++;
      this.sfx.play(t.id === 'trees' ? 'place' : 'terrain');
    }
    if (this.mode === 'budget') this.funds -= p.cost;
    this.afterChange();
  }

  afterChange() {
    this.sim.markDirty();
    this.sim.recompute();
    this.unsaved = true;
    this.saveTimer = Math.min(this.saveTimer, 3);
    this.planCache = null;
    if (this.selectedId && !this.world.buildings.has(this.selectedId)) this.select(0);
    this.ui.update();
  }

  // ---- Selection -----------------------------------------------------------

  clickAt(screen, w) {
    let b = this.renderer.pickBuilding(screen.x, screen.y);
    if (!b) b = this.world.buildingAt(Math.floor(w.x), Math.floor(w.y));
    this.select(b ? b.id : 0);
    if (b) this.sfx.play('click');
  }

  select(id) {
    this.selectedId = id;
    if (this.ui) this.ui.showInspector(id ? this.world.buildings.get(id) : null);
  }

  selectedBuilding() {
    return this.selectedId ? this.world.buildings.get(this.selectedId) || null : null;
  }

  demolishSelected() {
    const b = this.selectedBuilding();
    if (!b) return;
    this.pushUndo();
    this.world.removeBuilding(b.id);
    this.particles.burst(b, 8 + b.size * 6);
    this.sfx.play('bulldoze');
    this.select(0);
    this.afterChange();
  }

  // ---- Undo / redo -------------------------------------------------------

  snapshot() { return { world: this.world.snapshot(), funds: this.funds }; }

  pushUndo() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  restoreSnapshot(s) {
    this.world.restore(s.world);
    this.funds = s.funds;
    this.drag = null;
    this.afterChange();
  }

  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.snapshot());
    this.restoreSnapshot(this.undoStack.pop());
    this.sfx.play('click');
  }

  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.snapshot());
    this.restoreSnapshot(this.redoStack.pop());
    this.sfx.play('click');
  }

  // ---- Loop ----------------------------------------------------------------

  update(dt) {
    this.clock += dt;
    this.input.update(dt);
    this.music.update(dt);
    const speed = this.modalOpen ? 0 : SPEEDS[this.speedIndex];
    const gameDt = dt * speed;
    if (speed > 0) {
      this.simAcc += gameDt;
      let steps = 0;
      while (this.simAcc >= SIM_STEP && steps < 8) {
        this.simAcc -= SIM_STEP;
        this.sim.step();
        steps++;
        this.checkMilestones();
      }
      if (this.settings.dayNight) this.timeOfDay = (this.timeOfDay + gameDt / DAY_LENGTH) % 1;
    }
    this.cars.update(gameDt);
    this.fires.update(dt, gameDt);
    this.particles.update(dt, gameDt);
    this.uiTimer -= dt;
    if (this.uiTimer <= 0) { this.uiTimer = 0.25; this.ui.update(); }
    this.saveTimer -= dt;
    if (this.saveTimer <= 0) {
      this.saveTimer = 20;
      if (this.unsaved || speed > 0) this.saveGame();
    }
  }

  checkMilestones() {
    const pop = this.sim.stats.pop;
    if (this.milestone < POP_MILESTONES.length && pop >= POP_MILESTONES[this.milestone]) {
      this.ui.toast(`${this.cityName} reached ${fmtInt(POP_MILESTONES[this.milestone])} residents!`, 'good');
      this.sfx.play('milestone');
      this.milestone++;
    }
  }

  frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    try {
      this.update(dt);
      this.renderer.render(dt);
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame((t) => this.frame(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.tilebury = new Game();
});
