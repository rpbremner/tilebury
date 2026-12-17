'use strict';
/* Mouse, touch and keyboard handling. Left drag uses the current tool (or pans
   with the Select tool); right/middle drag pans; wheel or pinch zooms. */

class Input {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.pointers = new Map();
    this.mode = null;          // 'pan' | 'tool' | 'pinch' | 'ignore'
    this.panButton = 0;
    this.last = null;
    this.moved = 0;
    this.pinch = null;
    this.keys = new Set();

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onCancel(e));
    canvas.addEventListener('pointerleave', (e) => { if (!this.mode && e.pointerType === 'mouse') this.game.setHover(null, null); });
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  world(p) { return this.game.renderer.toWorld(p.x, p.y); }

  pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  onDown(e) {
    if (this.game.modalOpen) return;
    if (this.game.settings.sound) this.game.sfx.ensure();
    const p = this.pos(e);
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already released */ }
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      if (this.mode === 'tool') this.game.cancelDrag();
      this.mode = 'pinch';
      this.pinch = this.pinchState();
      return;
    }
    if (this.pointers.size > 2) return;
    this.last = p;
    this.moved = 0;
    const tool = TOOL_BY_ID[this.game.tool];
    if (e.button === 1 || e.button === 2 || (e.button === 0 && tool.mode === 'pan')) {
      this.mode = 'pan';
      this.panButton = e.button;
    } else if (e.button === 0) {
      this.mode = 'tool';
      this.game.setHover(this.world(p), p);
      this.game.beginDrag(this.world(p));
    }
  }

  onMove(e) {
    const p = this.pos(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    if (this.mode === 'pinch') {
      if (this.pointers.size < 2) return;
      const s = this.pinchState(), r = this.game.renderer;
      r.pan(s.cx - this.pinch.cx, s.cy - this.pinch.cy);
      r.zoomAtNow(s.dist / this.pinch.dist, s.cx, s.cy);
      this.pinch = s;
      return;
    }
    if (this.mode === 'ignore') return;
    if (e.pointerType === 'mouse' || this.mode) this.game.setHover(this.world(p), p);
    if (this.mode === 'pan') {
      const dx = p.x - this.last.x, dy = p.y - this.last.y;
      this.moved += Math.abs(dx) + Math.abs(dy);
      this.game.renderer.pan(dx, dy);
      this.last = p;
    } else if (this.mode === 'tool') {
      if (e.buttons & 2) { this.game.cancelDrag(); this.mode = 'ignore'; return; }
      this.game.updateDrag(this.world(p));
      this.last = p;
    }
  }

  onUp(e) {
    const p = this.pos(e);
    this.pointers.delete(e.pointerId);
    if (this.mode === 'pinch') {
      this.mode = this.pointers.size ? 'ignore' : null;
      return;
    }
    if (this.mode === 'tool') this.game.endDrag();
    else if (this.mode === 'pan' && this.panButton === 0 && this.moved < 6) this.game.clickAt(p, this.world(p));
    if (!this.pointers.size) this.mode = null;
    if (e.pointerType !== 'mouse') this.game.setHover(null, null);
  }

  onCancel(e) {
    this.pointers.delete(e.pointerId);
    if (this.mode === 'tool') this.game.cancelDrag();
    if (!this.pointers.size) this.mode = null;
  }

  onWheel(e) {
    e.preventDefault();
    if (this.game.modalOpen) return;
    const p = this.pos(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : (e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY);
    this.game.renderer.zoomBy(Math.exp(-clamp(dy, -300, 300) * 0.0016), p.x, p.y);
  }

  onKeyDown(e) {
    const t = e.target, tag = (t && t.tagName) || '';
    const game = this.game, key = e.key, lower = key.toLowerCase();
    if (game.modalOpen) {
      if (key === 'Escape') game.ui.closeModal();
      return;
    }
    // Shortcuts work everywhere except while typing. Space still toggles a focused menu switch, and
    // the arrow, Home, End and Page keys still move a focused volume slider.
    const type = tag === 'INPUT' ? t.type : '';
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && type !== 'checkbox' && type !== 'range') ||
      (type === 'checkbox' && key === ' ') || (type === 'range' && /^(Arrow|Page)|^(Home|End)$/.test(key))) return;
    if ((e.ctrlKey || e.metaKey) && lower === 'z') { e.preventDefault(); if (e.shiftKey) game.redo(); else game.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && lower === 'y') { e.preventDefault(); game.redo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const r = game.renderer;
    switch (key) {
      case 'Escape': game.escape(); return;
      case ' ': e.preventDefault(); game.togglePause(); return;
      case '+': case '=': r.zoomBy(1.3, r.w / 2, r.h / 2); return;
      case '-': case '_': r.zoomBy(1 / 1.3, r.w / 2, r.h / 2); return;
      case 'Delete': case 'Backspace': game.demolishSelected(); return;
      case '?': game.ui.openModal('help'); return;
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(lower)) {
      if (lower.startsWith('arrow')) e.preventDefault();
      this.keys.add(lower);
      return;
    }
    if (lower === 'g') { game.toggleSetting('grid'); return; }
    if (lower === 'm') { game.toggleMusic(); return; }
    if (lower === 'h') { game.ui.openModal('help'); return; }
    if (lower === 'q') { game.rotate(-1); return; }
    if (lower === 'e') { game.rotate(1); return; }
    if (lower === 'v') { game.cycleOverlay(); return; }
    const tool = TOOLS.find(t => t.key && t.key.toLowerCase() === lower);
    if (tool) { game.ui.closePopups(); game.setTool(tool.id); }
  }

  // Keyboard panning, called every frame.
  update(dt) {
    if (!this.keys.size) return;
    let dx = 0, dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy -= 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx += 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx -= 1;
    if (dx || dy) this.game.renderer.pan(dx * 700 * dt, dy * 700 * dt);
  }
}
