'use strict';
/* DOM interface: HUD, toolbar with category flyouts, data views and their legend, menu,
   inspector, minimap, dialogs and toasts. */

const ICONS = {
  cursor: '<path class="f" d="M5 3.5 18.5 11l-6 1.6 3.2 6.3-2.6 1.3-3.2-6.4L5 17.5z"/>',
  road: '<path d="M8.5 21 11 3M15.5 21 13 3"/><path d="M12 6.5v2M12 11.5v2M12 16.5v2"/>',
  bulldoze: '<rect x="2.5" y="16" width="11" height="4" rx="2"/><path d="M3.5 16v-4h3V8h4.5l2.5 4v4"/><path d="M16.5 10v8.5l4 1"/><path d="M13.5 14h3"/>',
  trees: '<path d="M7.5 3 3.5 10h2.5l-3 5h9l-3-5h2.5z"/><path d="M7.5 15v6"/><circle cx="17" cy="10" r="4"/><path d="M17 14v7"/>',
  water: '<path d="M3 8.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 19.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  land: '<path d="M2 19c3-6 6.5-9 10-9s7 3 10 9z"/><path d="M8 4.5l1 3M12 3v4M16 4.5l-1 3"/>',
  sand: '<path d="M2 17c3.5-4.5 7.5-6 11-4s6 2.5 9-1"/><path d="M2 21h20"/><circle class="f" cx="7" cy="19" r="0.9"/><circle class="f" cx="12" cy="17.5" r="0.9"/><circle class="f" cx="17" cy="19" r="0.9"/>',
  raise: '<path d="M3 20.5h18"/><path d="M4.5 20.5c2.4-4.7 4.8-7 7.5-7s5.1 2.3 7.5 7"/><path d="M12 10.5V3.5M8.8 6.7 12 3.5l3.2 3.2"/>',
  lower: '<path d="M3 13.5h3.5c1.6 0 2.6 5 5.5 5s3.9-5 5.5-5H21"/><path d="M12 3v8M8.8 7.8 12 11l3.2-3.2"/>',
  level: '<path d="M3 15.5h18M3 20h18"/><path d="m8 4 4 4 4-4M8 8.5l4 4 4-4"/>',
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
  shield: '<path d="M12 3 5 5.8v5.4c0 4.4 2.9 7.9 7 9.8 4.1-1.9 7-5.4 7-9.8V5.8z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  layers: '<path d="M12 4 3 8.5l9 4.5 9-4.5z"/><path d="m3 12.5 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
  rotl: '<path d="M11 4a8 8 0 1 0 8 8"/><path d="m16 15 3-3 3 3"/>',
  rotr: '<path d="M13 4a8 8 0 1 1-8 8"/><path d="m2 15 3-3 3 3"/>',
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
  note: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  volume: '<path class="f" d="M3.5 9.5h4L12.5 5v14l-5-4.5h-4z"/><path d="M16 9a4.5 4.5 0 0 1 0 6M18.8 6.2a8.5 8.5 0 0 1 0 11.6"/>',
  chevl: '<path d="m14.5 6-6 6 6 6"/>',
  chevr: '<path d="m9.5 6 6 6-6 6"/>',
};

function svgIcon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
}

const SHORT_NAMES = {
  'Office Tower': 'Office', 'Plant Trees': 'Trees', 'Shopping Mall': 'Mall', 'Police Station': 'Police',
  'Fire Station': 'Fire', 'Tower Block': 'Tower',
};

function toolName(t) { return t.name || BUILDINGS[t.building].name; }
function toolLabel(t) { const name = toolName(t); return SHORT_NAMES[name] || name; }

function toolCostText(t) {
  if (t.building) return fmtMoney(BUILDINGS[t.building].cost);
  if (t.id === 'road') return `${fmtMoney(ROAD_COST)} per tile, ${fmtMoney(BRIDGE_COST)} on water, plus any groundwork`;
  if (t.id === 'raise' || t.id === 'lower' || t.id === 'level') return `${fmtMoney(t.cost)} per step of ground moved`;
  if (t.id === 'water') return `${fmtMoney(t.cost)} per tile, plus any groundwork`;
  if (t.cost) return `${fmtMoney(t.cost)} per tile`;
  return '';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Ends of each data view's colour scale.
const OVERLAY_ENDS = {
  traffic: ['Quiet', 'Jammed'],
  crime: ['Safe', 'High crime'],
  police: ['No cover', 'Full cover'],
  fire: ['No cover', 'Full cover'],
  happy: ['Unhappy', 'Happy'],
};

// A data view's colours as an opaque CSS gradient.
function overlayGradient(id) {
  const pal = OVERLAY_PALETTES[id] || OVERLAY_PALETTES.good;
  return `linear-gradient(90deg, ${pal.map(c => c.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)')).join(', ')})`;
}

const KIND_LABELS = {
  res: 'Residential', com: 'Commercial', ind: 'Industrial', park: 'Leisure', civic: 'Civic', service: 'Public service', ruins: 'Ruins',
};

class UI {
  constructor(game) {
    this.game = game;
    this.toolButtons = new Map();
    this.catButtons = new Map();
    this.flyout = null;
    this.shown = {};
    this.inspected = null;
    this.mmVersion = -1;
    this.mmRot = -1;
    this.mmOff = document.createElement('canvas');
    this.thumbs = {};
    this.buildHud();
    this.buildToolbar();
    this.buildControls();
    this.buildMenu();
    this.setupMinimap();
    this.applySettings();
    this.onOverlayChanged();
    document.addEventListener('pointerdown', (e) => this.onDocumentPointer(e));
    window.addEventListener('resize', () => { if (this.flyout) this.positionFlyout(); });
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
    this.setText('date', this.$('cityDateText'), `${MONTH_NAMES[game.month]} ${game.year}`);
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

  // ---- Toolbar and flyouts -----------------------------------------------------

  // Select, Road and Bulldoze sit on the toolbar; the other tools open from category buttons,
  // which show the tool last used from them.
  buildToolbar() {
    const bar = this.$('toolbar');
    const group = (label) => {
      const wrap = document.createElement('div');
      wrap.className = 'tool-group';
      wrap.setAttribute('role', 'group');
      wrap.setAttribute('aria-label', label);
      bar.appendChild(wrap);
      return wrap;
    };
    const direct = group('Tools');
    for (const t of TOOLS.filter(x => x.group === 'tools')) {
      const btn = this.makeToolButton(t);
      btn.addEventListener('click', () => { this.closePopups(); this.game.setTool(t.id); this.game.sfx.play('click'); });
      this.toolButtons.set(t.id, btn);
      direct.appendChild(btn);
    }
    const cats = group('Build');
    for (const g of TOOL_GROUPS) {
      const btn = this.makeCategoryButton(g.id, g.name);
      btn.addEventListener('click', () => this.onCategory(g.id));
      btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && this.flyout !== g.id) this.showGroupTooltip(g, btn); });
      btn.addEventListener('pointerleave', () => this.hideTooltip());
      this.catButtons.set(g.id, btn);
      cats.appendChild(btn);
    }
    const views = group('Data views');
    const db = this.makeCategoryButton('data', 'Data');
    db.id = 'btnData';
    db.querySelector('.pic').innerHTML = svgIcon('layers');
    db.insertAdjacentHTML('beforeend', '<span class="key">V</span>');
    db.addEventListener('click', () => { this.hideTooltip(); this.toggleFlyout('data'); this.game.sfx.play('click'); });
    db.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || this.flyout === 'data') return;
      this.showTip('<div class="tt-head"><b>Data views</b><kbd>V</kbd></div><div>Colour the map by traffic, crime, police and fire cover, or happiness.</div>', db);
    });
    db.addEventListener('pointerleave', () => this.hideTooltip());
    views.appendChild(db);
  }

  makeToolButton(t) {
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
    label.textContent = toolLabel(t);
    btn.appendChild(label);
    if (t.key) {
      const k = document.createElement('span');
      k.className = 'key';
      k.textContent = t.key;
      btn.appendChild(k);
    }
    btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.showTooltip(t, btn); });
    btn.addEventListener('pointerleave', () => this.hideTooltip());
    return btn;
  }

  makeCategoryButton(id, name) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tool cat';
    btn.dataset.group = id;
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = `<span class="pic"></span><span class="label">${escapeHtml(name)}</span>`;
    return btn;
  }

  // A category button picks the tool last used from it and opens its flyout; pressed again, it
  // closes the flyout.
  onCategory(g) {
    const game = this.game;
    this.hideTooltip();
    if (this.flyout === g) { this.closeFlyout(); return; }
    if (TOOL_BY_ID[game.tool].group !== g) game.setTool(game.groupTool[g]);
    this.openFlyout(g);
    game.sfx.play('click');
  }

  toggleFlyout(g) {
    if (this.flyout === g) this.closeFlyout();
    else this.openFlyout(g);
  }

  openFlyout(g) {
    const fly = this.$('flyout');
    this.closeFlyout();
    this.toggleMenu(false);
    fly.innerHTML = '';
    fly.classList.toggle('list', g === 'data');
    if (g === 'data') {
      for (const o of OVERLAYS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ov-item';
        b.dataset.overlay = o.id;
        b.setAttribute('role', 'menuitemradio');
        b.innerHTML = `<i class="sw" style="background:${o.id === 'none' ? 'transparent' : overlayGradient(o.id)}"></i><span>${escapeHtml(o.name)}</span>`;
        b.addEventListener('click', () => { this.game.setOverlay(o.id); this.closeFlyout(); this.game.sfx.play('click'); });
        fly.appendChild(b);
      }
    } else {
      for (const t of TOOLS.filter(x => x.group === g)) {
        const btn = this.makeToolButton(t);
        btn.addEventListener('click', () => { this.hideTooltip(); this.game.setTool(t.id); this.closeFlyout(); this.game.sfx.play('click'); });
        fly.appendChild(btn);
      }
    }
    this.flyout = g;
    document.body.classList.add('flyout-open');
    fly.classList.remove('hidden');
    const anchor = this.flyoutAnchor();
    anchor.setAttribute('aria-expanded', 'true');
    anchor.classList.add('open');
    this.positionFlyout();
    this.refreshFlyout();
  }

  flyoutAnchor() { return this.flyout === 'data' ? this.$('btnData') : this.catButtons.get(this.flyout); }

  closeFlyout() {
    if (!this.flyout) return false;
    const anchor = this.flyoutAnchor();
    anchor.setAttribute('aria-expanded', 'false');
    anchor.classList.remove('open');
    this.flyout = null;
    document.body.classList.remove('flyout-open');
    this.$('flyout').classList.add('hidden');
    this.hideTooltip();
    return true;
  }

  // Above the toolbar, centred on its button but kept on screen and clear of the minimap.
  positionFlyout() {
    const fly = this.$('flyout'), anchor = this.flyoutAnchor();
    const r = anchor.getBoundingClientRect(), bar = this.$('toolbar').getBoundingClientRect();
    const w = fly.offsetWidth, top = bar.top - 8 - fly.offsetHeight;
    let right = window.innerWidth - 8;
    const mm = this.$('minimapPanel');
    if (!mm.classList.contains('hidden') && getComputedStyle(mm).display !== 'none') {
      const m = mm.getBoundingClientRect();
      if (m.top < bar.top - 8 && m.bottom > top) right = Math.min(right, m.left - 8);
    }
    fly.style.left = clamp(r.left + r.width / 2 - w / 2, 8, Math.max(8, right - w)) + 'px';
    fly.style.bottom = (window.innerHeight - bar.top + 8) + 'px';
  }

  refreshFlyout() {
    if (!this.flyout) return;
    const game = this.game;
    for (const b of this.$('flyout').children) {
      const isTool = !!b.dataset.tool;
      const on = isTool ? b.dataset.tool === game.tool : b.dataset.overlay === game.overlay;
      b.classList.toggle('active', on);
      b.setAttribute(isTool ? 'aria-pressed' : 'aria-checked', on ? 'true' : 'false');
    }
  }

  // Closes any open flyout or menu; true if something was open.
  closePopups() {
    let closed = this.closeFlyout();
    if (!this.$('menu').classList.contains('hidden')) { this.toggleMenu(false); closed = true; }
    this.hideTooltip();
    return closed;
  }

  onDocumentPointer(e) {
    const t = e.target, menu = this.$('menu');
    if (!menu.classList.contains('hidden') && !menu.contains(t) && !this.$('btnMenu').contains(t)) this.toggleMenu(false);
    if (this.flyout && !this.$('flyout').contains(t) && !(t.closest && t.closest('.cat'))) this.closeFlyout();
  }

  showTip(html, btn) {
    const tip = this.$('tooltip');
    tip.innerHTML = html;
    tip.classList.remove('hidden');
    const r = btn.getBoundingClientRect(), tr = tip.getBoundingClientRect();
    tip.style.left = clamp(r.left + r.width / 2 - tr.width / 2, 8, window.innerWidth - tr.width - 8) + 'px';
    tip.style.top = Math.max(8, r.top - tr.height - 10) + 'px';
  }

  showTooltip(t, btn) {
    const def = t.building ? BUILDINGS[t.building] : null;
    const size = def && def.size > 1 ? ` <span class="muted">${def.size}\u00d7${def.size}</span>` : '';
    const cost = toolCostText(t);
    this.showTip(`<div class="tt-head"><b>${escapeHtml(toolName(t))}</b>${size}${t.key ? `<kbd>${t.key}</kbd>` : ''}</div>` +
      `<div>${escapeHtml(def ? def.desc : t.hint)}</div>` + (cost ? `<div class="tt-cost">${escapeHtml(cost)}</div>` : ''), btn);
  }

  showGroupTooltip(g, btn) {
    const names = TOOLS.filter(t => t.group === g.id).map(toolName).join(', ');
    this.showTip(`<div class="tt-head"><b>${escapeHtml(g.name)}</b></div><div>${escapeHtml(names)}</div>`, btn);
  }

  hideTooltip() { this.$('tooltip').classList.add('hidden'); }

  onToolChanged() {
    const game = this.game, tool = TOOL_BY_ID[game.tool];
    for (const [id, btn] of this.toolButtons) {
      const on = id === game.tool;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    for (const g of TOOL_GROUPS) {
      const btn = this.catButtons.get(g.id), t = TOOL_BY_ID[game.groupTool[g.id]];
      btn.classList.toggle('active', tool.group === g.id);
      if (btn.dataset.shows !== t.id) {
        btn.dataset.shows = t.id;
        btn.querySelector('.pic').innerHTML = t.building ? `<img class="thumb" alt="" src="${this.thumb(t.building)}">` : svgIcon(t.icon);
        btn.setAttribute('aria-label', `${g.name}: ${toolName(t)}`);
      }
    }
    this.refreshFlyout();
    this.updateHint();
    this.$('view').dataset.tool = game.tool;
  }

  updateHint() {
    const t = TOOL_BY_ID[this.game.tool];
    const def = t.building ? BUILDINGS[t.building] : null;
    let text;
    if (def) {
      const how = def.size > 1 ? `${def.size}\u00d7${def.size}, click to place.` : 'click, or drag to place a row.';
      text = `${def.name} (${fmtMoney(def.cost)}): ${how}${def.kind === 'park' ? '' : ' Needs a road alongside.'}`;
    } else text = `${toolName(t)}: ${t.hint}`;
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

  // ---- Data views ------------------------------------------------------------

  onOverlayChanged() {
    const id = this.game.overlay, o = OVERLAYS.find(x => x.id === id) || OVERLAYS[0], on = id !== 'none';
    const db = this.$('btnData');
    db.classList.toggle('active', on);
    db.querySelector('.label').textContent = on ? o.name.replace(' cover', '') : 'Data';
    const lg = this.$('legend');
    lg.classList.toggle('hidden', !on);
    if (on) {
      const ends = OVERLAY_ENDS[id] || ['Low', 'High'];
      lg.innerHTML = `<b>${escapeHtml(o.name)}</b><i class="lg-bar" style="background:${overlayGradient(id)}"></i>` +
        `<span class="lg-ends"><span>${ends[0]}</span><span>${ends[1]}</span></span>`;
    }
    this.refreshFlyout();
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
    this.$('btnRotL').innerHTML = svgIcon('rotl');
    this.$('btnRotR').innerHTML = svgIcon('rotr');
    this.$('btnUndo').innerHTML = svgIcon('undo');
    this.$('btnRedo').innerHTML = svgIcon('redo');
    this.$('btnMenu').innerHTML = svgIcon('menu');
    this.$('btnRotL').addEventListener('click', () => { this.game.rotate(-1); this.game.sfx.play('click'); });
    this.$('btnRotR').addEventListener('click', () => { this.game.rotate(1); this.game.sfx.play('click'); });
    this.$('btnUndo').addEventListener('click', () => this.game.undo());
    this.$('btnRedo').addEventListener('click', () => this.game.redo());
    this.$('btnMenu').addEventListener('click', (e) => { e.stopPropagation(); this.toggleMenu(); });
  }

  onSpeedChanged() {
    for (const b of this.$('speedButtons').children) b.classList.toggle('active', +b.dataset.speed === this.game.speedIndex);
  }

  onViewRotated() {
    if (this.game.settings.minimap) this.drawMinimap(true);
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
    const toggles = [['grid', 'Grid lines (G)'], ['dayNight', 'Day & night cycle'], ['fires', 'Fires'], ['sound', 'Sound effects', 'sfxLevel'], ['music', 'Music (M)', 'musicLevel'], ['minimap', 'Minimap']];
    for (const [key, label, volume] of toggles) {
      const l = document.createElement('label');
      l.className = 'menu-toggle';
      l.innerHTML = `<span>${label}</span><input type="checkbox" data-setting="${key}"><i class="switch"></i>`;
      l.querySelector('input').addEventListener('change', (e) => this.game.setSetting(key, e.target.checked));
      menu.appendChild(l);
      if (volume) menu.appendChild(this.buildVolume(volume, key, key === 'sound' ? 'Sound effects volume' : 'Music volume'));
      if (key === 'music') menu.appendChild(this.buildSongPicker());
    }
  }

  // A volume slider under its on/off switch. Dragging changes the level at once; letting go saves
  // it and, for sound effects, plays one so the new level can be heard.
  buildVolume(key, sw, name) {
    const row = document.createElement('div');
    row.className = 'menu-volume';
    row.dataset.volume = key;
    row.dataset.switch = sw;
    row.innerHTML = `${svgIcon('volume')}<input type="range" min="0" max="100" step="5" aria-label="${name}"><output aria-hidden="true"></output>`;
    const input = row.querySelector('input'), out = row.querySelector('output');
    input.addEventListener('input', () => { this.game.setVolume(key, input.value, false); out.textContent = `${input.value}%`; });
    input.addEventListener('change', () => {
      this.game.setVolume(key, input.value, true);
      if (key === 'sfxLevel') this.game.sfx.play('place');
    });
    if (key === 'musicLevel' && this.game.music.fixedVolume) row.classList.add('hidden');
    return row;
  }

  // The current song, with buttons to step through the others.
  buildSongPicker() {
    const row = document.createElement('div');
    row.className = 'menu-song';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Song');
    row.innerHTML = `<button type="button" class="icon-btn" data-step="-1" title="Previous song" aria-label="Previous song">${svgIcon('chevl')}</button>` +
      `<span class="song">${svgIcon('note')}<span class="song-name" aria-live="polite"></span></span>` +
      `<button type="button" class="icon-btn" data-step="1" title="Next song" aria-label="Next song">${svgIcon('chevr')}</button>`;
    for (const b of row.querySelectorAll('button')) b.addEventListener('click', () => this.game.music.select(this.game.music.track + Number(b.dataset.step)));
    return row;
  }

  onMusicChanged() {
    const row = this.$('menu').querySelector('.menu-song'), on = !!this.game.settings.music;
    this.setText('song', row.querySelector('.song-name'), this.game.music.name);
    row.title = `Song ${this.game.music.track + 1} of ${MUSIC_TRACKS.length}`;
    row.classList.toggle('off', !on);
    for (const b of row.querySelectorAll('button')) b.disabled = !on;
  }

  toggleMenu(force) {
    const menu = this.$('menu');
    const open = force === undefined ? menu.classList.contains('hidden') : force;
    if (open) this.closeFlyout();
    menu.classList.toggle('hidden', !open);
    this.$('btnMenu').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  applySettings() {
    const s = this.game.settings;
    for (const input of this.$('menu').querySelectorAll('input[data-setting]')) input.checked = !!s[input.dataset.setting];
    for (const row of this.$('menu').querySelectorAll('.menu-volume')) {
      const input = row.querySelector('input'), on = !!s[row.dataset.switch], value = s[row.dataset.volume];
      input.value = value;
      input.disabled = !on;
      row.querySelector('output').textContent = `${value}%`;
      row.classList.toggle('off', !on);
    }
    this.onMusicChanged();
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
      <button type="button" class="danger" id="inspDemolish">${svgIcon('trash')}<span>${b.type === BT.RUINS ? 'Clear ruins' : 'Demolish'}</span></button>`;
    panel.classList.remove('hidden');
    this.$('inspClose').addEventListener('click', () => this.game.select(0));
    this.$('inspDemolish').addEventListener('click', () => this.game.demolishSelected());
    this.shown.insp = null;
    this.updateInspector();
  }

  updateInspector() {
    const game = this.game, b = game.selectedBuilding();
    if (!b) { this.showInspector(null); return; }
    if (b.id !== this.inspected) { this.showInspector(b); return; }
    const def = BUILDINGS[b.type], s = game.sim.stats;
    const rows = [], factors = [];
    const bar = (v, max, cls) => `<div class="meter${cls ? ' ' + cls : ''}"><i style="width:${max ? Math.round(100 * clamp(v / max, 0, 1)) : 0}%"></i></div>`;
    if (def.kind === 'res') {
      rows.push(['Residents', `${b.occ} / ${def.residents}`, bar(b.occ, def.residents)]);
      rows.push(['Happiness', `${Math.round(b.happy)}%`, bar(b.happy, 100)]);
    } else if (def.jobs) {
      rows.push(['Workers', `${b.occ} / ${def.jobs}`, bar(b.occ, def.jobs)]);
    }
    if (b.type === BT.FIRE) {
      const max = b.occ > 0 ? Math.max(1, Math.round(ENGINES_PER_STATION * b.occ / def.jobs)) : 0;
      rows.push(['Fire engines out', `${game.cars.outFrom(b.id)} / ${max}`, '']);
    } else if (b.type === BT.POLICE) {
      rows.push(['Patrol cars out', `${game.cars.outFrom(b.id)}`, '']);
    }
    if (def.kind === 'res' || def.kind === 'com' || def.kind === 'ind') {
      rows.push(['Crime', b.crime < 0.15 ? 'Low' : (b.crime < 0.35 ? 'Moderate' : 'High'), bar(b.crime, 1, 'bad')]);
    }
    if (b.fire > 0) {
      const ruin = game.fires.ruinAt(b);
      rows.push(['Fire damage', `${Math.round(100 * Math.min(1, b.burn / ruin))}%`, bar(b.burn, ruin, 'bad')]);
    }
    if (def.upkeep) rows.push(['Upkeep', `${fmtMoney(def.upkeep)}/mo`, '']);
    if (def.kind !== 'park' && def.kind !== 'ruins') factors.push(b.road ? ['good', 'Road access'] : ['bad', 'No road access']);
    if (def.kind === 'res') {
      const f = game.sim.factorsFor(b);
      if (f.park > 0.05) factors.push(['good', 'Park nearby']);
      if (f.shop > 0.05) factors.push(['good', 'Shops nearby']);
      if (f.civic > 0.05) factors.push(['good', 'Civic pride']);
      if (f.nature > 0.15) factors.push(['good', 'Nice views']);
      if (f.police > 0.2) factors.push(['good', 'Police cover']);
      if (f.fire > 0.2) factors.push(['good', 'Fire cover']);
      if (f.poll > 0.05) factors.push(['bad', 'Pollution']);
      if (f.crime > 0.2) factors.push(['bad', 'Crime']);
      if (f.traffic > 0.2) factors.push(['bad', 'Traffic']);
      if (s.unemp > 0.1) factors.push(['bad', 'Unemployment']);
    }
    let note = game.fires.status(b);
    if (!note) {
      if (b.type === BT.RUINS) note = 'Burned down. Clear the ruins to build here again.';
      else if (!b.road && def.kind !== 'park') note = 'Build a road next to this building so people can use it.';
      else if (def.kind === 'res' && s.demand.r < -0.2) note = 'Not enough jobs in town: build shops, offices or factories.';
      else if (def.jobs && b.occ < def.jobs && s.labor < s.jobs) note = 'Short of workers: build more homes on the same roads.';
      else if (b.type === BT.FACTORY) note = 'Pollutes homes within about 7 tiles.';
      else if (b.type === BT.PARK) note = 'Lifts the happiness of homes within about 5 tiles.';
      else if (b.type === BT.TOWNHALL) note = 'Lifts the happiness of homes within about 10 tiles.';
      else if (b.type === BT.STADIUM) note = 'Lifts the happiness of homes within about 16 tiles.';
      else if (b.type === BT.MALL) note = 'Homes within about 11 tiles like having it nearby.';
      else if (b.type === BT.POLICE) note = `Cuts crime within about ${def.radius} tiles. Patrols head where crime is worst.`;
      else if (b.type === BT.FIRE) note = `Makes fires rarer within about ${def.radius} tiles, and sends engines to fires anywhere on its roads.`;
    }
    const sub = b.type === BT.RUINS ? `Burned-down ${(BUILDINGS[b.variant] || def).name}` : KIND_LABELS[def.kind];
    const html = JSON.stringify([rows, factors, note, sub]);
    if (this.shown.insp === html) return;
    this.shown.insp = html;
    this.$('inspSub').textContent = sub;
    this.$('inspRows').innerHTML = rows.map(([k, v, m]) => `<div class="insp-row"><span>${k}</span><b>${v}</b></div>${m}`).join('');
    this.$('inspFactors').innerHTML = factors.map(([cls, t]) => `<span class="chip ${cls}">${cls === 'good' ? '+' : '\u2212'} ${t}</span>`).join('');
    const noteEl = this.$('inspNote');
    noteEl.textContent = note;
    noteEl.dataset.alert = b.fire > 0 ? '1' : '';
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
      const rect = mm.getBoundingClientRect(), r = this.game.renderer;
      const n = this.game.world.n, g = this.mmGeom(n);
      const U = (e.clientX - rect.left - this.mmW / 2) / (g.s / 2), V = (e.clientY - rect.top - g.offY) / (g.s / 4);
      const a = (U + V) / 2, b = (V - U) / 2;
      r.centerOn(clamp(unrotX(r.rot, n, a, b), 0, n), clamp(unrotY(r.rot, n, a, b), 0, n));
      r.clampCamera();
    };
    mm.addEventListener('pointerdown', (e) => { mm.setPointerCapture(e.pointerId); jump(e); });
    mm.addEventListener('pointermove', (e) => { if (e.buttons) jump(e); });
  }

  mmGeom(n) {
    const s = Math.min((this.mmW - 10) / n, (this.mmH - 10) * 2 / n);
    return { s, offY: (this.mmH - n * s / 2) / 2 };
  }

  // One pixel per tile, laid out in view coordinates so the minimap turns with the camera.
  // Higher ground is drawn lighter.
  rebuildMinimapImage() {
    const world = this.game.world, n = world.n, m = n + 1, h = world.h, rot = this.game.renderer.rot;
    const off = this.mmOff;
    if (off.width !== n) { off.width = n; off.height = n; }
    const g = off.getContext('2d');
    const img = g.createImageData(n, n), data = img.data;
    const kindCol = {
      res: [104, 196, 92], com: [80, 150, 230], ind: [226, 190, 70], park: [60, 160, 80], civic: [236, 110, 100],
      service: [160, 130, 230], ruins: [96, 86, 80],
    };
    for (let vb = 0; vb < n; vb++) {
      for (let va = 0; va < n; va++) {
        const x = unrotRectX(rot, n, va, vb, 1), y = unrotRectY(rot, n, va, vb, 1), i = y * n + x;
        const id = world.bld[i];
        let c, f = 1;
        if (id) c = kindCol[BUILDINGS[world.buildings.get(id).type].kind] || [200, 200, 200];
        else if (world.road[i]) c = [96, 100, 108];
        else if (world.terrain[i] === TERRAIN.WATER) c = hexRgb(WATER_COLORS[Math.min(3, Math.max(0, world.waterDist[i] - 1))]);
        else {
          if (world.terrain[i] === TERRAIN.SAND) c = hexRgb(SAND_COLORS[0]);
          else if (isTreeDeco(world.deco[i])) c = [70, 130, 60];
          else if (isRockDeco(world.deco[i])) c = [150, 150, 140];
          else c = hexRgb(GRASS_COLORS[world.shade[i]]);
          const k = y * m + x;
          f = 0.9 + 0.035 * Math.max(h[k], h[k + 1], h[k + m], h[k + m + 1]);
        }
        const o = (vb * n + va) * 4;
        data[o] = c[0] * f; data[o + 1] = c[1] * f; data[o + 2] = c[2] * f; data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  drawMinimap(force) {
    const game = this.game, world = game.world, r = game.renderer;
    if (!world) return;
    if (force || this.mmVersion !== world.version || this.mmRot !== r.rot) {
      this.rebuildMinimapImage();
      this.mmVersion = world.version;
      this.mmRot = r.rot;
    }
    const ctx = this.$('minimap').getContext('2d'), d = this.mmDpr, n = world.n, g = this.mmGeom(n);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.mmW * d, this.mmH * d);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(g.s / 2 * d, g.s / 4 * d, -g.s / 2 * d, g.s / 4 * d, this.mmW / 2 * d, g.offY * d);
    ctx.drawImage(this.mmOff, 0, 0);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const pts = [[0, 0], [r.w, 0], [r.w, r.h], [0, r.h]].map(([sx, sy]) => {
      const p = r.toWorld(sx, sy), a = rotX(r.rot, n, p.x, p.y), b = rotY(r.rot, n, p.x, p.y);
      return [this.mmW / 2 + (a - b) * g.s / 2, g.offY + (a + b) * g.s / 4];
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
    this.closePopups();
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
      <p>A tiny city-building sandbox. Shape the hills, lay roads and fill your town with homes, shops and workplaces.</p>
      <ul class="tips">
        <li><b>Roads first.</b> Buildings need a road alongside before anyone moves in.</li>
        <li><b>Homes need jobs</b> on the same road network. The R&nbsp;C&nbsp;I bars show whether your town wants more homes, shops or factories.</li>
        <li><b>Keep people happy</b> with parks, shops and civic buildings. Keep factories and jammed roads away from homes.</li>
        <li><b>Police and fire stations</b> keep crime down and put out fires.</li>
      </ul>
      <p class="muted">Drag with the Select tool or the right mouse button to move around, scroll or pinch to zoom, and press <kbd>Q</kbd> <kbd>E</kbd> to turn the view. Press <kbd>H</kbd> for all controls.</p>
      <div class="actions"><button type="button" class="primary" data-act="close">Start building</button></div>`;
  }

  helpHtml() {
    const row = (t) => `<tr><td>${escapeHtml(toolName(t))}</td><td>${t.key ? `<kbd>${t.key}</kbd>` : ''}</td><td>${escapeHtml(t.building ? BUILDINGS[t.building].desc : t.hint)}</td></tr>`;
    const groups = [['tools', 'Tools']].concat(TOOL_GROUPS.map(g => [g.id, g.name]));
    const toolRows = groups.map(([id, title]) => `<tr class="grp"><td colspan="3">${escapeHtml(title)}</td></tr>` +
      TOOLS.filter(t => t.group === id).map(row).join('')).join('');
    return `
      <h2>How to play</h2>
      <table class="keys">
        <tr><td>Move the map</td><td colspan="2">Drag with the Select tool, right- or middle-drag, or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / arrow keys</td></tr>
        <tr><td>Zoom</td><td colspan="2">Mouse wheel, pinch, or <kbd>+</kbd> <kbd>\u2212</kbd></td></tr>
        <tr><td>Turn the view</td><td colspan="2"><kbd>Q</kbd> <kbd>E</kbd>, or the arrow buttons at the top</td></tr>
        <tr><td>Build</td><td colspan="2">Pick a tool, then click or drag on the map. Right-click or <kbd>Esc</kbd> cancels.</td></tr>
        <tr><td>Data views</td><td colspan="2"><kbd>V</kbd> steps through traffic, crime, police and fire cover, and happiness</td></tr>
        <tr><td>Undo / redo</td><td colspan="2"><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></td></tr>
        <tr><td>Pause</td><td colspan="2"><kbd>Space</kbd></td></tr>
        <tr><td>Grid lines</td><td colspan="2"><kbd>G</kbd></td></tr>
        <tr><td>Music</td><td colspan="2"><kbd>M</kbd> turns it on or off. Change songs and set the volumes in the menu</td></tr>
        <tr><td>Demolish selected</td><td colspan="2"><kbd>Delete</kbd></td></tr>
      </table>
      <h3>Tools</h3>
      <table class="keys tools">${toolRows}</table>
      <h3>How the town grows</h3>
      <p>Homes fill up when they have road access, people are happy and there are jobs on the same road network. About half of residents look for work;
      shops, offices and factories need workers to run. Parks, shops, civic buildings and nice views raise happiness. Pollution, crime, traffic and unemployment lower it.</p>
      <p><b>Traffic.</b> Residents drive to work, shops and parks by the quickest route, busiest at the morning and evening rush. Busy roads back up, and homes on jammed streets are less happy, so give traffic more than one way through.</p>
      <p><b>Crime</b> rises with crowding, joblessness and unhappiness. A police station cuts it nearby and sends patrols where it is worst.</p>
      <p><b>Fires</b> break out now and then, far less often near a fire station. Engines drive from the nearest station; a fire left burning brings the building down. You can turn fires off in the menu.</p>
      <p><b>Hills.</b> Roads follow the slope, and buildings need fairly level ground: use Raise, Lower and Level under Landscape. Your city saves automatically in this browser.</p>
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
      <div class="field"><span>Terrain</span>${seg('relief', Object.entries(RELIEF).map(([k, v]) => [k, v]), RELIEF[g.world.relief] ? g.world.relief : 'rolling')}</div>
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
      this.game.newCity({ name, size: val('size'), style: val('style'), relief: val('relief'), mode: val('mode'), seed: seed >>> 0 });
      this.toast(`Founded ${name}`);
    });
  }
}
