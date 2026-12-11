'use strict';
/* DOM interface: HUD, toolbar, menu, inspector, minimap, dialogs and toasts. */

const ICONS = {
  cursor: '<path class="f" d="M5 3.5 18.5 11l-6 1.6 3.2 6.3-2.6 1.3-3.2-6.4L5 17.5z"/>',
  road: '<path d="M8.5 21 11 3M15.5 21 13 3"/><path d="M12 6.5v2M12 11.5v2M12 16.5v2"/>',
  bulldoze: '<rect x="2.5" y="16" width="11" height="4" rx="2"/><path d="M3.5 16v-4h3V8h4.5l2.5 4v4"/><path d="M16.5 10v8.5l4 1"/><path d="M13.5 14h3"/>',
  trees: '<path d="M7.5 3 3.5 10h2.5l-3 5h9l-3-5h2.5z"/><path d="M7.5 15v6"/><circle cx="17" cy="10" r="4"/><path d="M17 14v7"/>',
  water: '<path d="M3 8.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 19.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  land: '<path d="M2 19c3-6 6.5-9 10-9s7 3 10 9z"/><path d="M8 4.5l1 3M12 3v4M16 4.5l-1 3"/>',
  sand: '<path d="M2 17c3.5-4.5 7.5-6 11-4s6 2.5 9-1"/><path d="M2 21h20"/><circle class="f" cx="7" cy="19" r="0.9"/><circle class="f" cx="12" cy="17.5" r="0.9"/><circle class="f" cx="17" cy="19" r="0.9"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6.2 6-6.2s6 2.6 6 6.2"/><path d="M16 5a3.2 3.2 0 0 1 0 6M18 14.2c2 .9 3 3 3 5.8"/>',
  jobs: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12.5h18"/>',
  happy: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.6 2.4 2.4 4 2.4s3-.8 4-2.4"/><circle class="f" cx="9" cy="9.5" r="1.1"/><circle class="f" cx="15" cy="9.5" r="1.1"/>',
  money: '<circle cx="12" cy="12" r="9"/><path d="M15 8.6c-.6-.9-1.7-1.5-3-1.5-1.8 0-3 1-3 2.3 0 3.2 6 1.8 6 5 0 1.4-1.3 2.4-3 2.4-1.5 0-2.6-.6-3.2-1.6M12 5.2v13.6"/>',
  pause: '<path class="f" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
  play: '<path class="f" d="M7 5l12 7-12 7z"/>',
  fast: '<path class="f" d="M3 6l9 6-9 6zM12 6l9 6-9 6z"/>',
  faster: '<path class="f" d="M1.5 7l7 5-7 5zM8.5 7l7 5-7 5zM15.5 7l7 5-7 5z"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle class="f" cx="9" cy="9" r="1.3"/><circle class="f" cx="15" cy="15" r="1.3"/><circle class="f" cx="15" cy="9" r="1.3"/><circle class="f" cx="9" cy="15" r="1.3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.4"/><circle class="f" cx="12" cy="17" r="1.1"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13"/>',
};

function svgIcon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
}

function toolName(t) { return t.name || BUILDINGS[t.building].name; }

function toolCostText(t) {
  if (t.building) return fmtMoney(BUILDINGS[t.building].cost);
  if (t.id === 'road') return `${fmtMoney(ROAD_COST)} per tile, ${fmtMoney(BRIDGE_COST)} on water`;
  if (t.cost) return `${fmtMoney(t.cost)} per tile`;
  return '';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

class UI {
  constructor(game) {
    this.game = game;
    this.toolButtons = new Map();
    this.shown = {};
    this.inspected = null;
    this.mmVersion = -1;
    this.mmOff = document.createElement('canvas');
    this.thumbs = {};
    this.buildHud();
    this.buildToolbar();
    this.buildControls();
    this.buildMenu();
    this.setupMinimap();
    this.applySettings();
  }

  $(id) { return document.getElementById(id); }

  thumb(type) {
    if (!this.thumbs[type]) this.thumbs[type] = buildingIcon(type, 88).toDataURL();
    return this.thumbs[type];
  }

  // ---- HUD ---------------------------------------------------------------

  buildHud() {
    const set = (id, iconName) => { this.$(id).insertAdjacentHTML('afterbegin', svgIcon(iconName)); };
    set('stPop', 'people');
    set('stJobs', 'jobs');
    set('stHappy', 'happy');
    set('stFunds', 'money');
  }

  setText(key, el, text) {
    if (this.shown[key] !== text) { this.shown[key] = text; el.textContent = text; }
  }

  update() {
    const game = this.game, s = game.sim.stats;
    this.setText('name', this.$('cityName'), game.cityName);
    let date = `${MONTH_NAMES[game.month]} ${game.year}`;
    this.setText('date', this.$('cityDateText'), date);
    const clockEl = this.$('cityClock');
    if (game.settings.dayNight) {
      const mins = Math.floor(game.timeOfDay * 24 * 60);
      const hh = String(Math.floor(mins / 60)).padStart(2, '0'), mm = String(Math.floor(mins % 60 / 10) * 10).padStart(2, '0');
      const isNight = game.nightFactor() > 0.5;
      if (this.shown.clockIcon !== isNight) {
        this.shown.clockIcon = isNight;
        clockEl.innerHTML = svgIcon(isNight ? 'moon' : 'sun') + '<span></span>';
        this.shown.clock = null;
      }
      this.setText('clock', clockEl.querySelector('span'), `${hh}:${mm}`);
      clockEl.hidden = false;
    } else clockEl.hidden = true;

    this.setText('pop', this.$('stPop').querySelector('span'), fmtInt(s.pop));
    this.setText('jobs', this.$('stJobs').querySelector('span'), `${fmtInt(s.workers)} / ${fmtInt(s.jobs)}`);
    const happyEl = this.$('stHappy');
    this.setText('happy', happyEl.querySelector('span'), s.happy === null ? '\u2013' : `${Math.round(s.happy)}%`);
    happyEl.dataset.level = s.happy === null ? '' : (s.happy >= 65 ? 'good' : s.happy >= 45 ? 'ok' : 'bad');
    const fundsEl = this.$('stFunds'), netEl = this.$('stNet');
    if (game.mode === 'sandbox') {
      this.setText('funds', fundsEl.querySelector('span'), '\u221e');
      fundsEl.title = 'Sandbox mode: unlimited funds';
      this.setText('net', netEl, '');
    } else {
      this.setText('funds', fundsEl.querySelector('span'), fmtMoney(game.funds));
      fundsEl.title = 'Funds (monthly change)';
      const net = s.income - s.upkeep;
      this.setText('net', netEl, `${net >= 0 ? '+' : ''}${fmtMoney(net)}/mo`);
      netEl.dataset.sign = net >= 0 ? 'pos' : 'neg';
    }
    fundsEl.dataset.neg = game.mode === 'budget' && game.funds < 0 ? '1' : '';
    for (const [k, id] of [['r', 'rciR'], ['c', 'rciC'], ['i', 'rciI']]) {
      const d = s.demand[k], el = this.$(id);
      const pct = Math.round(Math.abs(d) * 50);
      el.style.height = pct + '%';
      el.style.top = d >= 0 ? (50 - pct) + '%' : '50%';
      el.dataset.neg = d < 0 ? '1' : '';
    }
    this.$('btnUndo').disabled = !game.undoStack.length;
    this.$('btnRedo').disabled = !game.redoStack.length;
    if (this.inspected) this.updateInspector();
    if (game.settings.minimap) this.drawMinimap();
  }

  // ---- Toolbar -------------------------------------------------------------

  buildToolbar() {
    const bar = this.$('toolbar');
    const groups = [['tools', 'Tools'], ['build', 'Build'], ['land', 'Landscape']];
    for (const [group, title] of groups) {
      const wrap = document.createElement('div');
      wrap.className = 'tool-group';
      wrap.setAttribute('role', 'group');
      wrap.setAttribute('aria-label', title);
      for (const t of TOOLS.filter(x => x.group === group)) {
        const btn = document.createElement('button');
        btn.className = 'tool';
        btn.type = 'button';
        btn.dataset.tool = t.id;
        btn.setAttribute('aria-label', toolName(t));
        if (t.building) {
          const img = document.createElement('img');
          img.className = 'thumb';
          img.alt = '';
          img.src = this.thumb(t.building);
          btn.appendChild(img);
        } else {
          btn.insertAdjacentHTML('beforeend', svgIcon(t.icon));
        }
        const label = document.createElement('span');
        label.className = 'label';
        label.textContent = toolName(t).replace('Office Tower', 'Office').replace('Plant Trees', 'Trees');
        btn.appendChild(label);
        if (t.key) {
          const k = document.createElement('span');
          k.className = 'key';
          k.textContent = t.key;
          btn.appendChild(k);
        }
        btn.addEventListener('click', () => { this.game.setTool(t.id); this.game.sfx.play('click'); });
        btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.showTooltip(t, btn); });
        btn.addEventListener('pointerleave', () => this.hideTooltip());
        wrap.appendChild(btn);
        this.toolButtons.set(t.id, btn);
      }
      bar.appendChild(wrap);
    }
  }

  showTooltip(t, btn) {
    const tip = this.$('tooltip');
    const def = t.building ? BUILDINGS[t.building] : null;
    const desc = def ? def.desc : t.hint;
    const size = def && def.size > 1 ? ` <span class="muted">${def.size}\u00d7${def.size}</span>` : '';
    tip.innerHTML = `<div class="tt-head"><b>${escapeHtml(toolName(t))}</b>${size}${t.key ? `<kbd>${t.key}</kbd>` : ''}</div>` +
      `<div>${escapeHtml(desc)}</div>` + (toolCostText(t) ? `<div class="tt-cost">${escapeHtml(toolCostText(t))}</div>` : '');
    tip.classList.remove('hidden');
    const r = btn.getBoundingClientRect(), tr = tip.getBoundingClientRect();
    const left = clamp(r.left + r.width / 2 - tr.width / 2, 8, window.innerWidth - tr.width - 8);
    tip.style.left = left + 'px';
    tip.style.top = (r.top - tr.height - 10) + 'px';
  }

  hideTooltip() { this.$('tooltip').classList.add('hidden'); }

  onToolChanged() {
    for (const [id, btn] of this.toolButtons) {
      const on = id === this.game.tool;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    this.updateHint();
    this.$('view').dataset.tool = this.game.tool;
  }

  updateHint() {
    const t = TOOL_BY_ID[this.game.tool];
    const def = t.building ? BUILDINGS[t.building] : null;
    let text;
    if (def) text = `${def.name} (${fmtMoney(def.cost)}): ${def.size > 1 ? 'click to place.' : 'click, or drag to place a row.'} Needs a road alongside.`;
    else text = `${toolName(t)}: ${t.hint}`;
    this.$('toolHint').textContent = text;
  }

  // Floating label next to the pointer while placing.
  updateCursor(plan, screen) {
    const el = this.$('cursorLabel');
    if (!plan || !screen || !plan.label) { el.classList.add('hidden'); return; }
    el.textContent = plan.label;
    el.dataset.bad = plan.bad ? '1' : '';
    el.classList.remove('hidden');
    el.style.left = (screen.x + 18) + 'px';
    el.style.top = (screen.y + 14) + 'px';
  }

  // ---- Controls and menu -----------------------------------------------

  buildControls() {
    const speeds = this.$('speedButtons');
    const names = ['pause', 'play', 'fast', 'faster'];
    const labels = ['Pause (Space)', 'Normal speed', 'Fast (2\u00d7)', 'Fastest (4\u00d7)'];
    names.forEach((n, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'icon-btn';
      b.dataset.speed = i;
      b.title = labels[i];
      b.setAttribute('aria-label', labels[i]);
      b.innerHTML = svgIcon(n);
      b.addEventListener('click', () => { this.game.setSpeed(i); this.game.sfx.play('click'); });
      speeds.appendChild(b);
    });
    this.$('btnUndo').innerHTML = svgIcon('undo');
    this.$('btnRedo').innerHTML = svgIcon('redo');
    this.$('btnMenu').innerHTML = svgIcon('menu');
    this.$('btnUndo').addEventListener('click', () => this.game.undo());
    this.$('btnRedo').addEventListener('click', () => this.game.redo());
    this.$('btnMenu').addEventListener('click', (e) => { e.stopPropagation(); this.toggleMenu(); });
    document.addEventListener('pointerdown', (e) => {
      const menu = this.$('menu');
      if (!menu.classList.contains('hidden') && !menu.contains(e.target) && e.target !== this.$('btnMenu')) this.toggleMenu(false);
    });
  }

  onSpeedChanged() {
    for (const b of this.$('speedButtons').children) b.classList.toggle('active', +b.dataset.speed === this.game.speedIndex);
  }

  buildMenu() {
    const menu = this.$('menu');
    const items = [
      ['plus', 'New city\u2026', () => this.openModal('newcity')],
      ['save', 'Save now', () => { if (this.game.saveGame()) this.toast('City saved'); else this.toast('Could not save (storage full or blocked)', 'bad'); }],
      ['camera', 'Screenshot', () => this.game.screenshot()],
      ['help', 'How to play', () => this.openModal('help')],
    ];
    for (const [ic, label, fn] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-item';
      b.innerHTML = svgIcon(ic) + `<span>${label}</span>`;
      b.addEventListener('click', () => { this.toggleMenu(false); fn(); });
      menu.appendChild(b);
    }
    menu.appendChild(Object.assign(document.createElement('div'), { className: 'menu-sep' }));
    const toggles = [['grid', 'Grid lines (G)'], ['dayNight', 'Day & night cycle'], ['sound', 'Sound effects'], ['minimap', 'Minimap']];
    for (const [key, label] of toggles) {
      const l = document.createElement('label');
      l.className = 'menu-toggle';
      l.innerHTML = `<span>${label}</span><input type="checkbox" data-setting="${key}"><i class="switch"></i>`;
      l.querySelector('input').addEventListener('change', (e) => this.game.setSetting(key, e.target.checked));
      menu.appendChild(l);
    }
  }

  toggleMenu(force) {
    const menu = this.$('menu');
    const open = force === undefined ? menu.classList.contains('hidden') : force;
    menu.classList.toggle('hidden', !open);
    this.$('btnMenu').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  applySettings() {
    const s = this.game.settings;
    for (const input of this.$('menu').querySelectorAll('input[data-setting]')) input.checked = !!s[input.dataset.setting];
    this.$('minimapPanel').classList.toggle('hidden', !s.minimap);
    if (s.minimap) this.drawMinimap(true);
  }

  toast(msg, kind) {
    const box = this.$('toasts');
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 2600);
  }

  // ---- Inspector -------------------------------------------------------

  showInspector(b) {
    const panel = this.$('inspector');
    if (!b) { panel.classList.add('hidden'); this.inspected = null; return; }
    const def = BUILDINGS[b.type];
    this.inspected = b.id;
    panel.innerHTML = `
      <div class="insp-head">
        <img class="insp-thumb" alt="" src="${this.thumb(b.type)}">
        <div><div class="insp-title">${escapeHtml(def.name)}</div><div class="insp-sub" id="inspSub"></div></div>
        <button type="button" class="icon-btn" id="inspClose" aria-label="Close">${svgIcon('close')}</button>
      </div>
      <div id="inspRows"></div>
      <div id="inspFactors" class="factors"></div>
      <div class="insp-note" id="inspNote"></div>
      <button type="button" class="danger" id="inspDemolish">${svgIcon('trash')}<span>Demolish</span></button>`;
    panel.classList.remove('hidden');
    this.$('inspClose').addEventListener('click', () => this.game.select(0));
    this.$('inspDemolish').addEventListener('click', () => this.game.demolishSelected());
    this.shown.insp = null;
    this.updateInspector();
  }

  updateInspector() {
    const game = this.game, b = game.selectedBuilding();
    if (!b) { this.showInspector(null); return; }
    const def = BUILDINGS[b.type], s = game.sim.stats;
    const rows = [];
    const bar = (v, max) => `<div class="meter"><i style="width:${max ? Math.round(100 * v / max) : 0}%"></i></div>`;
    if (def.kind === 'res') {
      rows.push(['Residents', `${b.occ} / ${def.residents}`, bar(b.occ, def.residents)]);
      rows.push(['Happiness', `${Math.round(b.happy)}%`, bar(b.happy, 100)]);
    } else if (def.jobs) {
      rows.push(['Workers', `${b.occ} / ${def.jobs}`, bar(b.occ, def.jobs)]);
    }
    if (def.upkeep) rows.push(['Upkeep', `${fmtMoney(def.upkeep)}/mo`, '']);
    const factors = [];
    factors.push(b.road ? ['good', 'Road access'] : ['bad', 'No road access']);
    if (def.kind === 'res') {
      const f = game.sim.factorsFor(b);
      if (f.park > 0.05) factors.push(['good', 'Park nearby']);
      if (f.shop > 0.05) factors.push(['good', 'Shops nearby']);
      if (f.civic > 0.05) factors.push(['good', 'Town hall']);
      if (f.nature > 0.15) factors.push(['good', 'Nice views']);
      if (f.poll > 0.05) factors.push(['bad', 'Pollution']);
      if (s.unemp > 0.1) factors.push(['bad', 'Unemployment']);
    }
    let note = '';
    if (!b.road && b.type !== BT.PARK) note = 'Build a road next to this building so people can use it.';
    else if (def.kind === 'res' && s.demand.r < -0.2) note = 'Not enough jobs in town: build shops, offices or factories.';
    else if (def.jobs && b.occ < def.jobs && s.labor < s.jobs) note = 'Short of workers: build more homes.';
    else if (b.type === BT.FACTORY) note = 'Pollutes homes within about 7 tiles.';
    else if (b.type === BT.PARK) note = 'Lifts the happiness of homes within about 5 tiles.';
    else if (b.type === BT.TOWNHALL) note = 'Lifts the happiness of homes within about 10 tiles.';
    const html = JSON.stringify([rows, factors, note]);
    if (this.shown.insp === html) return;
    this.shown.insp = html;
    this.$('inspSub').textContent = { res: 'Residential', com: 'Commercial', ind: 'Industrial', park: 'Leisure', civic: 'Civic' }[def.kind];
    this.$('inspRows').innerHTML = rows.map(([k, v, m]) => `<div class="insp-row"><span>${k}</span><b>${v}</b></div>${m}`).join('');
    this.$('inspFactors').innerHTML = factors.map(([cls, t]) => `<span class="chip ${cls}">${cls === 'good' ? '+' : '\u2212'} ${t}</span>`).join('');
    this.$('inspNote').textContent = note;
  }

  // ---- Minimap ---------------------------------------------------------

  setupMinimap() {
    this.$('modal').addEventListener('pointerdown', (e) => { if (e.target === this.$('modal')) this.closeModal(); });
    const mm = this.$('minimap');
    this.mmW = 200; this.mmH = 112;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    mm.width = this.mmW * dpr; mm.height = this.mmH * dpr;
    mm.style.width = this.mmW + 'px'; mm.style.height = this.mmH + 'px';
    this.mmDpr = dpr;
    const jump = (e) => {
      const r = mm.getBoundingClientRect();
      const n = this.game.world.n, g = this.mmGeom(n);
      const U = (e.clientX - r.left - this.mmW / 2) / (g.s / 2), V = (e.clientY - r.top - g.offY) / (g.s / 4);
      this.game.renderer.centerOn((U + V) / 2, (V - U) / 2);
      this.game.renderer.clampCamera();
    };
    mm.addEventListener('pointerdown', (e) => { mm.setPointerCapture(e.pointerId); jump(e); });
    mm.addEventListener('pointermove', (e) => { if (e.buttons) jump(e); });
  }

  mmGeom(n) {
    const s = Math.min((this.mmW - 10) / n, (this.mmH - 10) * 2 / n);
    return { s, offY: (this.mmH - n * s / 2) / 2 };
  }

  rebuildMinimapImage() {
    const world = this.game.world, n = world.n;
    const off = this.mmOff;
    if (off.width !== n) { off.width = n; off.height = n; }
    const g = off.getContext('2d');
    const img = g.createImageData(n, n);
    const kindCol = { res: [104, 196, 92], com: [80, 150, 230], ind: [226, 190, 70], park: [60, 160, 80], civic: [236, 110, 100] };
    for (let i = 0; i < n * n; i++) {
      let c;
      const id = world.bld[i];
      if (id) c = kindCol[BUILDINGS[world.buildings.get(id).type].kind];
      else if (world.road[i]) c = [96, 100, 108];
      else if (world.terrain[i] === TERRAIN.WATER) c = hexRgb(WATER_COLORS[Math.min(3, Math.max(0, world.waterDist[i] - 1))]);
      else if (world.terrain[i] === TERRAIN.SAND) c = hexRgb(SAND_COLORS[0]);
      else if (isTreeDeco(world.deco[i])) c = [70, 130, 60];
      else if (isRockDeco(world.deco[i])) c = [150, 150, 140];
      else c = hexRgb(GRASS_COLORS[world.shade[i]]);
      img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }

  drawMinimap(force) {
    const game = this.game, world = game.world, r = game.renderer;
    if (!world) return;
    if (force || this.mmVersion !== world.version) { this.rebuildMinimapImage(); this.mmVersion = world.version; }
    const ctx = this.$('minimap').getContext('2d'), d = this.mmDpr, n = world.n, g = this.mmGeom(n);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.mmW * d, this.mmH * d);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(g.s / 2 * d, g.s / 4 * d, -g.s / 2 * d, g.s / 4 * d, this.mmW / 2 * d, g.offY * d);
    ctx.drawImage(this.mmOff, 0, 0);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const pts = [[0, 0], [r.w, 0], [r.w, r.h], [0, r.h]].map(([sx, sy]) => {
      const p = r.toWorld(sx, sy);
      return [this.mmW / 2 + (p.x - p.y) * g.s / 2, g.offY + (p.x + p.y) * g.s / 4];
    });
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.stroke();
  }

  // ---- Dialogs -----------------------------------------------------------

  openModal(kind) {
    this.toggleMenu(false);
    const modal = this.$('modal'), dlg = this.$('dialog');
    this.game.modalOpen = true;
    this.game.cancelDrag();
    if (kind === 'welcome') dlg.innerHTML = this.welcomeHtml();
    else if (kind === 'help') dlg.innerHTML = this.helpHtml();
    else if (kind === 'newcity') dlg.innerHTML = this.newCityHtml();
    dlg.dataset.kind = kind;
    modal.classList.remove('hidden');
    dlg.querySelectorAll('[data-act="close"]').forEach(b => b.addEventListener('click', () => this.closeModal()));
    if (kind === 'newcity') this.bindNewCity(dlg);
    const focusable = dlg.querySelector('.primary') || dlg.querySelector('button');
    if (focusable) focusable.focus();
  }

  closeModal() {
    this.$('modal').classList.add('hidden');
    this.game.modalOpen = false;
    if (this.game.settings.sound) this.game.sfx.ensure();
  }

  welcomeHtml() {
    return `
      <h2>Welcome to ${GAME_TITLE}</h2>
      <p>A tiny city-building sandbox. Shape the landscape, lay roads and fill your town with homes, shops and workplaces.</p>
      <ul class="tips">
        <li><b>Roads first.</b> Buildings need a road alongside before anyone moves in.</li>
        <li><b>Homes need jobs.</b> The R&nbsp;C&nbsp;I bars show whether your town wants more homes, shops or factories.</li>
        <li><b>Keep people happy</b> with parks, shops and a town hall, and keep factories away from homes.</li>
      </ul>
      <p class="muted">Drag with the Select tool or the right mouse button to move around; scroll or pinch to zoom. Press <kbd>H</kbd> for all controls.</p>
      <div class="actions"><button type="button" class="primary" data-act="close">Start building</button></div>`;
  }

  helpHtml() {
    const toolRows = TOOLS.map(t => `<tr><td>${escapeHtml(toolName(t))}</td><td>${t.key ? `<kbd>${t.key}</kbd>` : ''}</td><td>${escapeHtml(t.building ? BUILDINGS[t.building].desc : t.hint)}</td></tr>`).join('');
    return `
      <h2>How to play</h2>
      <table class="keys">
        <tr><td>Move the map</td><td colspan="2">Drag with the Select tool, right- or middle-drag, or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / arrow keys</td></tr>
        <tr><td>Zoom</td><td colspan="2">Mouse wheel, pinch, or <kbd>+</kbd> <kbd>\u2212</kbd></td></tr>
        <tr><td>Build</td><td colspan="2">Pick a tool, then click or drag on the map. Right-click or <kbd>Esc</kbd> cancels.</td></tr>
        <tr><td>Undo / redo</td><td colspan="2"><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></td></tr>
        <tr><td>Pause</td><td colspan="2"><kbd>Space</kbd></td></tr>
        <tr><td>Grid lines</td><td colspan="2"><kbd>G</kbd></td></tr>
        <tr><td>Demolish selected</td><td colspan="2"><kbd>Delete</kbd></td></tr>
      </table>
      <h3>Tools</h3>
      <table class="keys tools">${toolRows}</table>
      <h3>How the town grows</h3>
      <p>Homes fill up when they have road access, people are happy and there are jobs to go to. About half of residents look for work.
      Shops, offices and factories need workers to run. Parks, shops, a town hall and nice views raise happiness; factory pollution and unemployment lower it.
      Your city saves automatically in this browser.</p>
      <div class="actions"><button type="button" class="primary" data-act="close">Got it</button></div>`;
  }

  newCityHtml() {
    const seg = (field, options, value) => `<div class="seg" data-field="${field}">` +
      options.map(([v, label, sub]) => `<button type="button" data-value="${v}" class="${v === value ? 'on' : ''}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`).join('') + '</div>';
    const g = this.game;
    return `
      <h2>New city</h2>
      <label class="field"><span>City name</span><input id="ncName" maxlength="24" value="${escapeHtml(g.cityName)}" autocomplete="off"></label>
      <div class="field"><span>Landscape</span>${seg('style', Object.entries(LANDSCAPES).map(([k, v]) => [k, v]), g.world.style)}</div>
      <div class="field"><span>Map size</span>${seg('size', [['small', 'Small', '48\u00d748'], ['medium', 'Medium', '64\u00d764'], ['large', 'Large', '96\u00d796']], Object.keys(MAP_SIZES).find(k => MAP_SIZES[k] === g.world.n) || 'medium')}</div>
      <div class="field"><span>Mode</span>${seg('mode', [['sandbox', 'Sandbox', 'Unlimited money'], ['budget', 'Budget', `Start with ${fmtMoney(START_FUNDS)}`]], g.mode)}</div>
      <label class="field"><span>Seed</span><span class="seed"><input id="ncSeed" inputmode="numeric" value="${Math.floor(Math.random() * 1e6)}" autocomplete="off"><button type="button" class="icon-btn" id="ncDice" aria-label="Random seed">${svgIcon('dice')}</button></span></label>
      <p class="muted">This replaces your current city.</p>
      <div class="actions"><button type="button" data-act="close">Cancel</button><button type="button" class="primary" id="ncCreate">Create city</button></div>`;
  }

  bindNewCity(dlg) {
    dlg.querySelectorAll('.seg').forEach(seg => {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      });
    });
    this.$('ncDice').addEventListener('click', () => { this.$('ncSeed').value = Math.floor(Math.random() * 1e6); });
    this.$('ncCreate').addEventListener('click', () => {
      const val = (f) => dlg.querySelector(`.seg[data-field="${f}"] .on`).dataset.value;
      const seedText = this.$('ncSeed').value.trim();
      let seed = parseInt(seedText, 10);
      if (!Number.isFinite(seed)) seed = [...seedText].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);
      const name = this.$('ncName').value.trim() || GAME_TITLE;
      this.closeModal();
      this.game.newCity({ name, size: val('size'), style: val('style'), mode: val('mode'), seed: seed >>> 0 });
      this.toast(`Founded ${name}`);
    });
  }
}
