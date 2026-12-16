'use strict';
/* Procedural isometric art. A building is a model: parts (boxes, roofs, cylinders and so on) in
   the building's own world-aligned coordinates, each with a bounding box. For each of the four
   view rotations the parts are sorted back to front and painted with canvas paths into an
   offscreen sprite, cached per zoom "bucket". Night variants are painted separately so lit
   windows glow. */

const NIGHT_RGB = [12, 20, 48];
const NIGHT_MIX = 0.62;
const FACE_TOP = 1.04, FACE_LEFT = 0.9, FACE_RIGHT = 0.7;   // sun from the left of the screen
const SPRITE_BUCKETS = [16, 24, 32, 48, 64, 96, 128, 192, 256];
const SHADOW_DX = 0.3, SHADOW_DY = -0.45;                   // view-space shadow offset per unit of height
const WINDOW_LIGHTS = ['#ffd77a', '#ffe7a3', '#ffc65c', '#fff0c2'];
const CAR_COLORS = ['#d64545', '#3f7fd6', '#f0f0ec', '#2e3238', '#e8b23a', '#4aa36c', '#8c5bb8', '#9aa3ad'];
// World side shown on the left (view +b) and right (view +a) faces of a box, per view rotation.
const VIEW_LEFT_SIDE = ['s', 'e', 'n', 'w'];
const VIEW_RIGHT_SIDE = ['e', 'n', 'w', 's'];
const SIDE_SALT = { n: 5, e: 23, s: 11, w: 17 };

function pickBucket(devicePx) {
  for (const b of SPRITE_BUCKETS) if (b >= devicePx) return b;
  return SPRITE_BUCKETS[SPRITE_BUCKETS.length - 1];
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

// Plane and extent of one side of a box: [plane, a0, a1]. The n and s faces lie in y = plane and
// span x = a0..a1; the e and w faces lie in x = plane and span y = a0..a1.
function sideSpan(side, x, y, w, d) {
  if (side === 'n') return [y, x, x + w];
  if (side === 's') return [y + d, x, x + w];
  if (side === 'e') return [x + w, y, y + d];
  return [x, y, y + d];
}

function allSides(fn) { return { n: fn, e: fn, s: fn, w: fn }; }

// Paints in a building's local world coordinates (0..size on each axis) for one view rotation.
// Methods starting with v take view-local coordinates (a, b) instead.
class SpritePainter {
  constructor(g, B, ax, ay, night, lights, seed, rot, size) {
    this.g = g; this.B = B; this.ax = ax; this.ay = ay;
    this.hw = B / 2; this.hq = B / 4; this.zk = ZK * B; this.S = 0.7071 * B;
    this.night = night; this.lights = lights; this.seed = seed | 0;
    this.rot = rot | 0; this.size = size || 1;
    this.left = VIEW_LEFT_SIDE[this.rot];
    this.right = VIEW_RIGHT_SIDE[this.rot];
  }

  A(x, y) { return rotX(this.rot, this.size, x, y); }
  Bv(x, y) { return rotY(this.rot, this.size, x, y); }
  sx(a, b) { return this.ax + (a - b) * this.hw; }
  sy(a, b, z) { return this.ay + (a + b) * this.hq - z * this.zk; }
  X(x, y) { return this.sx(this.A(x, y), this.Bv(x, y)); }
  Y(x, y, z) { return this.sy(this.A(x, y), this.Bv(x, y), z); }
  visible(side) { return side === this.left || side === this.right; }
  shadeOf(side) { return side === this.left ? FACE_LEFT : (side === this.right ? FACE_RIGHT : 0.6); }

  col(hex, f) {
    let c = hexRgb(hex);
    if (f !== undefined && f !== 1) c = scaleRgb(c, f);
    if (this.night) c = mixRgb(c, NIGHT_RGB, NIGHT_MIX);
    return rgbCss(c);
  }
  rgba(hex, a, f) {
    let c = hexRgb(hex);
    if (f !== undefined && f !== 1) c = scaleRgb(c, f);
    if (this.night) c = mixRgb(c, NIGHT_RGB, NIGHT_MIX);
    return rgbCss(c, a);
  }
  // Lamps and signs: not darkened at night.
  lit(hex, f) {
    let c = hexRgb(hex);
    if (f !== undefined && f !== 1) c = scaleRgb(c, f);
    return rgbCss(c);
  }

  // ---- View-local primitives -------------------------------------------------

  vpoly(pts, fill) {
    const g = this.g;
    g.beginPath();
    g.moveTo(this.sx(pts[0], pts[1]), this.sy(pts[0], pts[1], pts[2]));
    for (let i = 3; i < pts.length; i += 3) g.lineTo(this.sx(pts[i], pts[i + 1]), this.sy(pts[i], pts[i + 1], pts[i + 2]));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  vquadL(b, a0, a1, z0, z1, fill) { this.vpoly([a0, b, z0, a1, b, z0, a1, b, z1, a0, b, z1], fill); }
  vquadR(a, b0, b1, z0, z1, fill) { this.vpoly([a, b0, z0, a, b1, z0, a, b1, z1, a, b0, z1], fill); }
  vflat(a, b, z, w, d, fill) { this.vpoly([a, b, z, a + w, b, z, a + w, b + d, z, a, b + d, z], fill); }
  vdisc(a, b, z, r, fill) {
    const g = this.g;
    g.beginPath();
    g.ellipse(this.sx(a, b), this.sy(a, b, z), r * this.S, r * this.S / 2, 0, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }

  // View-local extent of a world-local rectangle.
  vrect(x, y, w, d) {
    const s = this.size;
    switch (this.rot) {
      case 1: return { a0: s - y - d, a1: s - y, b0: x, b1: x + w };
      case 2: return { a0: s - x - w, a1: s - x, b0: s - y - d, b1: s - y };
      case 3: return { a0: y, a1: y + d, b0: s - x - w, b1: s - x };
      default: return { a0: x, a1: x + w, b0: y, b1: y + d };
    }
  }

  // ---- World-local primitives --------------------------------------------------

  poly(pts, fill) {
    const v = new Array(pts.length);
    for (let i = 0; i < pts.length; i += 3) {
      v[i] = this.A(pts[i], pts[i + 1]);
      v[i + 1] = this.Bv(pts[i], pts[i + 1]);
      v[i + 2] = pts[i + 2];
    }
    this.vpoly(v, fill);
  }

  flat(x, y, z, w, d, fill) {
    const r = this.vrect(x, y, w, d);
    this.vflat(r.a0, r.b0, z, r.a1 - r.a0, r.b1 - r.b0, fill);
  }

  // Rectangle on a wall: in plane y = plane for n and s, x = plane for e and w.
  wall(side, plane, a0, a1, z0, z1, fill) {
    if (side === 'n' || side === 's') this.poly([a0, plane, z0, a1, plane, z0, a1, plane, z1, a0, plane, z1], fill);
    else this.poly([plane, a0, z0, plane, a1, z0, plane, a1, z1, plane, a0, z1], fill);
  }

  // opt.faces: { n, e, s, w } functions that decorate a side when it faces the viewer.
  // opt.top: roof colour. opt.glow: not darkened at night.
  box(x, y, z, w, d, h, hex, opt) {
    const r = this.vrect(x, y, w, d), faces = opt && opt.faces;
    const c = opt && opt.glow ? (hx, f) => this.lit(hx, f) : (hx, f) => this.col(hx, f);
    this.vquadL(r.b1, r.a0, r.a1, z, z + h, c(hex, FACE_LEFT));
    if (faces && faces[this.left]) faces[this.left](this, this.left);
    this.vquadR(r.a1, r.b0, r.b1, z, z + h, c(hex, FACE_RIGHT));
    if (faces && faces[this.right]) faces[this.right](this, this.right);
    this.vflat(r.a0, r.b0, z + h, r.a1 - r.a0, r.b1 - r.b0, c((opt && opt.top) || hex, FACE_TOP));
  }

  // Grid of windows on a wall. Night variants light a seeded share of them.
  windows(side, plane, a0, a1, z0, z1, cols, rows, opt) {
    opt = opt || {};
    const cw = (a1 - a0) / cols, rh = (z1 - z0) / rows;
    const fx = opt.fx || 0.55, fz = opt.fz || 0.55;
    const glass = opt.glass || '#7d9fb8';
    const salt = SIDE_SALT[side], tone = side === this.left ? 1.0 : 0.8;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const m0 = a0 + c * cw + cw * (1 - fx) / 2, m1 = m0 + cw * fx;
        const n0 = z0 + r * rh + rh * (1 - fz) * 0.45, n1 = n0 + rh * fz;
        let fill;
        if (this.night) {
          const lit = this.lights && hash01(c * 13 + salt, r * 7 + 3, this.seed) < (opt.lit || 0.6);
          fill = lit ? WINDOW_LIGHTS[hashInt(c + salt, r, this.seed) & 3] : this.col(glass, 0.5);
        } else {
          fill = this.col(glass, tone * (0.9 + hash01(c + salt, r, this.seed) * 0.2));
        }
        this.wall(side, plane, m0, m1, n0, n1, fill);
      }
    }
  }

  // Gable roof with its ridge along world axis 'x' or 'y'.
  gable(x, y, z, w, d, rh, roofHex, wallHex, o, axis) {
    const r = this.vrect(x, y, w, d);
    if ((axis === 'x') !== (this.rot % 2 === 1)) this.gableA(r.a0, r.b0, z, r.a1 - r.a0, r.b1 - r.b0, rh, roofHex, wallHex, o);
    else this.gableB(r.a0, r.b0, z, r.a1 - r.a0, r.b1 - r.b0, rh, roofHex, wallHex, o);
  }
  // Ridge along view a; the gable end shows on the +a (right) side.
  gableA(a, b, z, w, d, rh, roofHex, wallHex, o) {
    const bm = b + d / 2;
    this.vpoly([a - o, b - o, z, a + w + o, b - o, z, a + w + o, bm, z + rh, a - o, bm, z + rh], this.col(roofHex, 0.72));
    this.vpoly([a + w, b, z, a + w, b + d, z, a + w, bm, z + rh], this.col(wallHex, FACE_RIGHT));
    this.vpoly([a - o, bm, z + rh, a + w + o, bm, z + rh, a + w + o, b + d + o, z, a - o, b + d + o, z], this.col(roofHex, 1.0));
    this.vquadL(b + d + o, a - o, a + w + o, z - 0.025, z, this.col(roofHex, 0.6));
  }
  // Ridge along view b; the gable end shows on the +b (left) side.
  gableB(a, b, z, w, d, rh, roofHex, wallHex, o) {
    const am = a + w / 2;
    this.vpoly([a - o, b - o, z, am, b - o, z + rh, am, b + d + o, z + rh, a - o, b + d + o, z], this.col(roofHex, 0.95));
    this.vpoly([a, b + d, z, a + w, b + d, z, am, b + d, z + rh], this.col(wallHex, FACE_LEFT));
    this.vpoly([am, b - o, z + rh, a + w + o, b - o, z, a + w + o, b + d + o, z, am, b + d + o, z + rh], this.col(roofHex, 0.74));
    this.vquadR(a + w + o, b - o, b + d + o, z - 0.025, z, this.col(roofHex, 0.5));
  }

  hipRoof(x, y, z, w, d, rh, hex, o, glow) {
    const r = this.vrect(x, y, w, d), c = glow ? (hx, f) => this.lit(hx, f) : (hx, f) => this.col(hx, f);
    const ca = (r.a0 + r.a1) / 2, cb = (r.b0 + r.b1) / 2, t = z + rh;
    const a0 = r.a0 - o, a1 = r.a1 + o, b0 = r.b0 - o, b1 = r.b1 + o;
    this.vpoly([a0, b0, z, a1, b0, z, ca, cb, t], c(hex, 0.8));
    this.vpoly([a0, b0, z, ca, cb, t, a0, b1, z], c(hex, 0.88));
    this.vpoly([a1, b0, z, a1, b1, z, ca, cb, t], c(hex, 0.72));
    this.vpoly([a0, b1, z, a1, b1, z, ca, cb, t], c(hex, 1.0));
  }

  // Vertical cylinder; bands of another colour can be painted with cap = false.
  cylinder(cx, cy, z0, z1, r, hex, cap) {
    const g = this.g, a = this.A(cx, cy), b = this.Bv(cx, cy);
    const sx = this.sx(a, b), yb = this.sy(a, b, z0), yt = this.sy(a, b, z1);
    const rx = r * this.S, ry = rx / 2;
    const grad = g.createLinearGradient(sx - rx, 0, sx + rx, 0);
    grad.addColorStop(0, this.col(hex, 0.92));
    grad.addColorStop(0.35, this.col(hex, 1.05));
    grad.addColorStop(1, this.col(hex, 0.62));
    g.beginPath();
    g.moveTo(sx - rx, yt);
    g.lineTo(sx - rx, yb);
    g.ellipse(sx, yb, rx, ry, 0, Math.PI, 0, true);
    g.lineTo(sx + rx, yt);
    g.ellipse(sx, yt, rx, ry, 0, 0, Math.PI, true);
    g.closePath();
    g.fillStyle = grad;
    g.fill();
    if (cap !== false) {
      g.beginPath();
      g.ellipse(sx, yt, rx, ry, 0, 0, Math.PI * 2);
      g.fillStyle = this.col(hex, FACE_TOP * 0.95);
      g.fill();
    }
  }

  disc(cx, cy, z, r, fill) { this.vdisc(this.A(cx, cy), this.Bv(cx, cy), z, r, fill); }

  dome(cx, cy, z, r, hex) {
    const g = this.g, a = this.A(cx, cy), b = this.Bv(cx, cy);
    const sx = this.sx(a, b), sy = this.sy(a, b, z), R = r * this.S;
    const grad = g.createRadialGradient(sx - R * 0.4, sy - R * 0.55, R * 0.1, sx, sy - R * 0.2, R * 1.1);
    grad.addColorStop(0, this.col(hex, 1.25));
    grad.addColorStop(0.55, this.col(hex, 0.95));
    grad.addColorStop(1, this.col(hex, 0.62));
    g.beginPath();
    g.arc(sx, sy, R, Math.PI, 0, false);
    g.ellipse(sx, sy, R, R / 2, 0, 0, Math.PI, false);
    g.closePath();
    g.fillStyle = grad;
    g.fill();
  }

  // Sphere-ish canopy blob drawn in screen space.
  blob(cx, cy, z, r, hex) {
    const g = this.g, a = this.A(cx, cy), b = this.Bv(cx, cy);
    const sx = this.sx(a, b), sy = this.sy(a, b, z), R = r * this.S;
    const grad = g.createRadialGradient(sx - R * 0.35, sy - R * 0.4, R * 0.15, sx, sy, R * 1.05);
    grad.addColorStop(0, this.col(hex, 1.22));
    grad.addColorStop(0.6, this.col(hex, 1.0));
    grad.addColorStop(1, this.col(hex, 0.7));
    g.beginPath();
    g.arc(sx, sy, R, 0, Math.PI * 2);
    g.fillStyle = grad;
    g.fill();
  }

  shadowDisc(cx, cy, r, h, z) {
    this.vdisc(this.A(cx, cy) + SHADOW_DX * h * 0.6, this.Bv(cx, cy) + SHADOW_DY * h * 0.6, (z || 0) + 0.002, r, 'rgba(20,35,25,0.22)');
  }

  line(x0, y0, z0, x1, y1, z1, color, width) {
    const g = this.g;
    g.beginPath();
    g.moveTo(this.X(x0, y0), this.Y(x0, y0, z0));
    g.lineTo(this.X(x1, y1), this.Y(x1, y1, z1));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }

  // Outline through world-local points [x, y, z, ...].
  strokePoly(pts, color, width, close) {
    const g = this.g;
    g.beginPath();
    g.moveTo(this.X(pts[0], pts[1]), this.Y(pts[0], pts[1], pts[2]));
    for (let i = 3; i < pts.length; i += 3) g.lineTo(this.X(pts[i], pts[i + 1]), this.Y(pts[i], pts[i + 1], pts[i + 2]));
    if (close) g.closePath();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }

  // A single tree standing at world (x, y). kind: 0 pine, 1 broadleaf, 2 autumn, 3 birch.
  tree(x, y, kind, s, salt, z0) {
    const g = this.g, base = z0 || 0;
    const sx = this.X(x, y), sy = this.Y(x, y, base);
    if (kind === 0) {
      const trunkH = 0.1 * s;
      g.fillStyle = this.col('#6b4a2f');
      g.fillRect(sx - 0.016 * this.B, sy - trunkH * this.zk, 0.032 * this.B, trunkH * this.zk);
      for (let k = 0; k < 3; k++) {
        const zb = trunkH + k * 0.19 * s, zt = zb + 0.36 * s - k * 0.04 * s;
        const half = (0.2 - k * 0.045) * s * this.S;
        const yb = sy - zb * this.zk, yt = sy - zt * this.zk;
        g.beginPath();
        g.moveTo(sx, yt); g.lineTo(sx - half, yb); g.lineTo(sx, yb + half * 0.22); g.closePath();
        g.fillStyle = this.col('#3f8a4c', 1.05);
        g.fill();
        g.beginPath();
        g.moveTo(sx, yt); g.lineTo(sx + half, yb); g.lineTo(sx, yb + half * 0.22); g.closePath();
        g.fillStyle = this.col('#2c6438');
        g.fill();
      }
      return;
    }
    const birch = kind === 3;
    const trunkH = (birch ? 0.3 : 0.22) * s;
    g.fillStyle = this.col(birch ? '#e8e4da' : '#6b4a2f');
    g.fillRect(sx - 0.014 * this.B, sy - trunkH * this.zk, 0.028 * this.B, trunkH * this.zk);
    let hex;
    if (kind === 2) hex = ['#d98b3a', '#e3b64a', '#c4553a'][hashInt(salt, 3, 9) % 3];
    else if (birch) hex = '#8cc56a';
    else hex = ['#4f9a45', '#5aa64a', '#478f40'][hashInt(salt, 5, 9) % 3];
    const r = (birch ? 0.13 : 0.17) * s, cz = base + trunkH + r * 0.9;
    const ox = 0.05 * s, oy = 0.02 * s;
    this.blob(x + ox, y - oy, cz - r * 0.15, r * 0.75, hex);
    this.blob(x - ox, y + 2 * oy, cz - r * 0.2, r * 0.8, hex);
    this.blob(x, y, cz + r * 0.25, r * 0.85, hex);
  }

  rock(x, y, s, salt) {
    const g = this.g;
    const sx = this.X(x, y), sy = this.Y(x, y, 0);
    const w = 0.16 * s * this.S, h = 0.2 * s * this.zk;
    const j = (k) => (hash01(salt, k, 31) - 0.5) * 0.3;
    const top = [sx + w * j(1), sy - h * (0.9 + j(2))];
    const left = [sx - w, sy - h * (0.15 + j(3) * 0.5)];
    const right = [sx + w, sy - h * (0.2 + j(4) * 0.5)];
    const bottom = [sx + w * j(5) * 0.6, sy + w * 0.3];
    const base = hashInt(salt, 1, 2) % 3 === 0 ? '#8d9478' : '#9b9a93';
    g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(left[0], left[1]); g.lineTo(bottom[0], bottom[1]); g.closePath();
    g.fillStyle = this.col(base, 1.05); g.fill();
    g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(bottom[0], bottom[1]); g.lineTo(right[0], right[1]); g.closePath();
    g.fillStyle = this.col(base, 0.74); g.fill();
  }

  // Striped canopy sloping out from a wall, with a valance on the visible side.
  awning(side, plane, a0, a1, z, depth, hex, stripes) {
    const out = side === 'n' || side === 'w' ? -1 : 1, alongX = side === 'n' || side === 's';
    const P = (a, off, zz) => (alongX ? [a, plane + out * off, zz] : [plane + out * off, a, zz]);
    for (let i = 0; i < stripes; i++) {
      const u0 = a0 + (a1 - a0) * i / stripes, u1 = a0 + (a1 - a0) * (i + 1) / stripes;
      const c = i % 2 === 0 ? hex : '#f7f3ea';
      this.poly([...P(u0, 0, z), ...P(u1, 0, z), ...P(u1, depth, z - 0.08), ...P(u0, depth, z - 0.08)], this.col(c, 1.0));
      if (this.visible(side)) this.poly([...P(u0, depth, z - 0.08), ...P(u1, depth, z - 0.08), ...P(u1, depth, z - 0.12), ...P(u0, depth, z - 0.12)], this.col(c, this.shadeOf(side)));
    }
  }
}

// ---- Models and part ordering ---------------------------------------------

class SpriteModel {
  constructor() { this.parts = []; }
  add(x0, y0, z0, x1, y1, z1, draw) { this.parts.push({ x0, y0, z0, x1, y1, z1, draw }); }
  box(x, y, z, w, d, h, hex, opt) { this.add(x, y, z, x + w, y + d, z + h, (p) => p.box(x, y, z, w, d, h, hex, opt)); }
}

// Back-to-front order of a model's parts in one view. A part goes after another when it lies
// beyond it along a view axis (or above it); parts whose boxes intersect keep the order they
// were added in, so stacked details such as chimneys are added after what they stand on.
function orderParts(parts, rot, size) {
  const n = parts.length, E = 1e-6;
  const v = parts.map((p) => {
    const a0 = rotX(rot, size, p.x0, p.y0), a1 = rotX(rot, size, p.x1, p.y1);
    const b0 = rotY(rot, size, p.x0, p.y0), b1 = rotY(rot, size, p.x1, p.y1);
    return { a0: Math.min(a0, a1), a1: Math.max(a0, a1), b0: Math.min(b0, b1), b1: Math.max(b0, b1), z0: p.z0, z1: p.z1 };
  });
  const before = (A, B) => B.a0 >= A.a1 - E || B.b0 >= A.b1 - E || B.z0 >= A.z1 - E;
  const indeg = new Array(n).fill(0), adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const ij = before(v[i], v[j]), ji = before(v[j], v[i]);
      if (ij && ji) continue;
      if (ji && !ij) { adj[j].push(i); indeg[i]++; } else { adj[i].push(j); indeg[j]++; }
    }
  }
  const out = [], done = new Uint8Array(n);
  while (out.length < n) {
    let pick = -1;
    for (let k = 0; k < n; k++) if (!done[k] && indeg[k] <= 0) { pick = k; break; }
    if (pick < 0) for (let k = 0; k < n; k++) if (!done[k]) { pick = k; break; }
    done[pick] = 1;
    out.push(parts[pick]);
    for (const j of adj[pick]) indeg[j]--;
  }
  return out;
}

// ---- Buildings -----------------------------------------------------------

const HOUSE_WALLS = ['#f3e7d3', '#e9d5b5', '#dce5ec', '#f1d8cc', '#e4e9d6', '#f6ecc6'];
const HOUSE_ROOFS = ['#b4554b', '#7b5a48', '#56606d', '#3f7d7f', '#a2673b', '#8b4040'];
const APT_WALLS = ['#c8735a', '#d8c7a5', '#aab0b8', '#9fb9ca'];
const APT_FLOORS = [5, 7, 6, 8];
const SHOP_WALLS = ['#f1e3c6', '#e0e6e9', '#f2d0c4', '#e9e2f0', '#dfe9d6'];
const SHOP_AWNINGS = ['#d9534f', '#3c9d5d', '#2f7fc1', '#e8a33d', '#8e5bb5'];
const OFFICE_GLASS = ['#5f9db3', '#5776a3', '#46606f', '#8b7b5d'];
const OFFICE_H = [4.6, 5.6, 4.2, 5.0];
const FACTORY_WALLS = ['#cfc6b8', '#bfc4c9', '#d6c4a8'];
const FLOOR_H = 0.27;

function houseDims(vc) {
  return vc % 2 === 0 ? { x: 0.2, y: 0.25, w: 0.6, d: 0.5 } : { x: 0.25, y: 0.2, w: 0.5, d: 0.6 };
}
function apartmentHeight(vc) { return 0.32 + APT_FLOORS[vc] * FLOOR_H + 0.04; }
function shopHeight(vc) { return vc >= 3 ? 0.68 : 0.44; }
function towerHeights(vc) { return vc === 0 ? [3.5, 2.7] : [2.7, 3.5]; }

// Chimney top for smoke particles, local to the factory origin.
const FACTORY_SMOKE = [1.62, 0.32, 2.35];

function pad(m, size, inset, hex) {
  m.add(inset, inset, -0.01, size - inset, size - inset, 0, (p) => p.flat(inset, inset, 0.003, size - 2 * inset, size - 2 * inset, p.col(hex)));
}

// A parked vehicle centred at (cx, cy), lengthwise along world x when alongX.
function parkedVehicle(m, cx, cy, alongX, kind, body) {
  const fire = kind === 'fire';
  const L = fire ? 0.44 : 0.3, W = fire ? 0.17 : 0.15;
  const w = alongX ? L : W, d = alongX ? W : L, x = cx - w / 2, y = cy - d / 2;
  const hex = body || (fire ? '#d0312d' : (kind === 'police' ? '#f2f2ee' : '#3f7fd6'));
  m.add(x, y, 0, x + w, y + d, fire ? 0.2 : 0.15, (p) => {
    p.box(x, y, 0.025, w, d, fire ? 0.1 : 0.06, hex);
    if (fire) {
      p.box(alongX ? x + w - 0.12 : x, alongX ? y : y + d - 0.12, 0.125, alongX ? 0.12 : w, alongX ? d : 0.12, 0.06, hex);
      p.box(alongX ? x + 0.03 : x + 0.04, alongX ? y + 0.04 : y + 0.03, 0.125, alongX ? w - 0.17 : w - 0.08, alongX ? d - 0.08 : d - 0.17, 0.025, '#d3d6d9');
    } else {
      const cw = alongX ? 0.15 : w - 0.03, cd = alongX ? d - 0.03 : 0.15;
      p.box(cx - cw / 2, cy - cd / 2, 0.085, cw, cd, 0.045, '#33414f', { top: hex });
      if (kind === 'police') {
        p.box(cx - 0.03, cy - 0.03, 0.13, 0.03, 0.06, 0.015, '#d63b3b', { glow: p.night });
        p.box(cx, cy - 0.03, 0.13, 0.03, 0.06, 0.015, '#2f63d6', { glow: p.night });
      }
    }
  });
}

function modelHouse(m, vc) {
  const { x, y, w, d } = houseDims(vc);
  const wallH = 0.36, rh = 0.27, o = 0.05, wall = HOUSE_WALLS[vc], roof = HOUSE_ROOFS[vc];
  const doorA = x + w * (vc % 3 === 0 ? 0.3 : 0.66);
  const winA = doorA < x + w / 2 ? x + w * 0.72 : x + w * 0.3;
  m.add(doorA - 0.06, y + d, -0.01, doorA + 0.06, 0.98, 0, (p) => p.flat(doorA - 0.06, y + d, 0.004, 0.12, 0.98 - y - d, p.col('#d8d0bf')));
  m.box(x, y, 0, w, d, wallH, wall, { faces: {
    s: (p) => {
      p.wall('s', y + d, doorA - 0.05, doorA + 0.05, 0, 0.21, p.col('#6b4a33', p.shadeOf('s')));
      p.windows('s', y + d, winA - 0.08, winA + 0.08, 0.1, 0.3, 1, 1, { fx: 0.8, fz: 0.75 });
    },
    e: (p) => p.windows('e', x + w, y + 0.06, y + d - 0.06, 0.1, 0.3, 2, 1, { fx: 0.5, fz: 0.75 }),
    n: (p) => p.windows('n', y, x + 0.06, x + w - 0.06, 0.1, 0.3, 2, 1, { fx: 0.5, fz: 0.75 }),
    w: (p) => p.windows('w', x, y + 0.06, y + d - 0.06, 0.1, 0.3, 2, 1, { fx: 0.5, fz: 0.75 }),
  } });
  m.add(x - o, y - o, wallH, x + w + o, y + d + o, wallH + rh, (p) => p.gable(x, y, wallH, w, d, rh, roof, wall, o, vc % 2 === 0 ? 'x' : 'y'));
  if (vc === 1 || vc === 3 || vc === 4) {
    const cx = vc % 2 === 0 ? x + w * 0.75 : x + 0.12, cy = vc % 2 === 0 ? y + 0.12 : y + d * 0.25;
    m.box(cx, cy, wallH + 0.05, 0.07, 0.07, rh + 0.06, '#8a5a48');
  }
  if (vc === 2 || vc === 5) {
    const gx = x + w, gy = y + d - 0.34;
    m.box(gx, gy, 0, 0.16, 0.34, 0.26, wall, { faces: {
      s: (p) => p.wall('s', y + d, gx + 0.02, gx + 0.14, 0, 0.2, p.col('#a9a49a', p.shadeOf('s'))),
    } });
  }
}

function modelApartment(m, vc) {
  const wall = APT_WALLS[vc], floors = APT_FLOORS[vc];
  const H = apartmentHeight(vc), x = 0.12, y = 0.12, w = 0.76;
  pad(m, 1, 0.05, '#cdc8bd');
  const face = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, x, y, w, w);
    p.wall(side, plane, a0, a1, 0, 0.32, p.col(wall, p.shadeOf(side) * 0.8));
    p.windows(side, plane, a0 + 0.04, a1 - 0.04, 0.32, H - 0.06, 3, floors, { lit: side === 's' || side === 'n' ? 0.62 : 0.55 });
    if (side === 's') p.wall(side, plane, x + w * 0.4, x + w * 0.6, 0, 0.24, p.col('#4d3a2c', p.shadeOf(side)));
    else p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.04, 0.28, 3, 1, { glass: '#8fb0c4', fx: 0.7, fz: 0.75 });
  };
  m.box(x, y, 0, w, w, H, wall, { faces: allSides(face) });
  m.box(x + w * 0.36, y + w, 0.24, w * 0.28, 0.06, 0.03, '#77706a');
  if (vc % 2 === 1) {
    for (let f = 1; f < floors; f++) {
      const z = 0.32 + f * FLOOR_H;
      for (const a of [x + 0.08, x + w - 0.24]) {
        m.box(a, y + w, z - 0.02, 0.16, 0.06, 0.025, '#e9e6df');
        m.box(a, y - 0.06, z - 0.02, 0.16, 0.06, 0.025, '#e9e6df');
      }
    }
  }
  m.add(x + 0.04, y + 0.04, H, x + w - 0.04, y + w - 0.04, H, (p) => p.flat(x + 0.04, y + 0.04, H, w - 0.08, w - 0.08, p.col(wall, 0.62)));
  m.box(x + 0.12, y + 0.14, H, 0.2, 0.18, 0.12, '#b8b4ad');
  if (vc >= 2) m.add(x + w - 0.27, y + 0.15, H, x + w - 0.13, y + 0.29, H + 0.16, (p) => p.cylinder(x + w - 0.2, y + 0.22, H, H + 0.16, 0.07, '#8c7b6a'));
}

function modelShop(m, vc) {
  const wall = SHOP_WALLS[vc], aw = SHOP_AWNINGS[vc], glass = '#9cc3d6';
  const H = shopHeight(vc), x = 0.16, y = 0.16, w = 0.68;
  pad(m, 1, 0.04, '#d3cdc1');
  const face = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, x, y, w, w);
    if (side === 's') {
      p.windows(side, plane, x + 0.04, x + w * 0.42, 0.04, 0.32, 1, 1, { glass, fx: 0.9, fz: 0.85, lit: 0.9 });
      p.windows(side, plane, x + w * 0.6, x + w - 0.04, 0.04, 0.32, 1, 1, { glass, fx: 0.9, fz: 0.85, lit: 0.9 });
      p.wall(side, plane, x + w * 0.44, x + w * 0.58, 0, 0.26, p.col('#5b4636', p.shadeOf(side)));
    } else if (side === 'e') {
      p.windows(side, plane, a0 + 0.04, a1 - 0.04, 0.04, 0.32, 2, 1, { glass, fx: 0.85, fz: 0.85, lit: 0.9 });
    } else {
      p.wall(side, plane, a0 + 0.08, a0 + 0.2, 0, 0.24, p.col('#7a6f63', p.shadeOf(side)));
      p.windows(side, plane, a1 - 0.3, a1 - 0.08, 0.12, 0.28, 1, 1, { fx: 0.7, fz: 0.7 });
    }
    if (H > 0.5) p.windows(side, plane, a0 + 0.04, a1 - 0.04, 0.44, H - 0.04, 3, 1, { fx: 0.5, fz: 0.7 });
  };
  m.box(x, y, 0, w, w, H, wall, { faces: allSides(face) });
  m.add(x + 0.03, y + w, 0.27, x + w - 0.03, y + w + 0.12, 0.39, (p) => p.awning('s', y + w, x + 0.03, x + w - 0.03, 0.39, 0.12, aw, 6));
  m.add(x + w, y + 0.03, 0.27, x + w + 0.12, y + w - 0.03, 0.39, (p) => p.awning('e', x + w, y + 0.03, y + w - 0.03, 0.39, 0.12, aw, 6));
  m.add(x + 0.04, y + 0.04, H, x + w - 0.04, y + w - 0.04, H, (p) => p.flat(x + 0.04, y + 0.04, H, w - 0.08, w - 0.08, p.col(wall, 0.66)));
  m.box(x + 0.1, y + 0.12, H, 0.16, 0.14, 0.08, '#b9b6ae');
  m.box(x + 0.18, y + w - 0.06, H, w - 0.36, 0.04, 0.14, aw, { faces: {
    s: (p) => p.wall('s', y + w - 0.02, x + 0.24, x + w - 0.24, H + 0.05, H + 0.09, p.night ? '#fff3cf' : p.col('#ffffff', 0.95)),
  } });
}

function drawGlassTower(p, x, y, w, z0, z1, glass) {
  const g = p.g, r = p.vrect(x, y, w, w), H = z1 - z0, L = r.a1 - r.a0;
  const grad = (f, a0, b0, a1, b1) => {
    const gr = g.createLinearGradient(0, p.sy(a0, b0, z1), 0, p.sy(a1, b1, z0));
    gr.addColorStop(0, p.col(glass, 1.35 * f));
    gr.addColorStop(0.45, p.col(glass, 1.0 * f));
    gr.addColorStop(1, p.col(glass, 0.78 * f));
    return gr;
  };
  p.vquadL(r.b1, r.a0, r.a1, z0, z1, grad(FACE_LEFT + 0.08, r.a0, r.b1, r.a1, r.b1));
  p.vquadR(r.a1, r.b0, r.b1, z0, z1, grad(FACE_RIGHT, r.a1, r.b0, r.a1, r.b1));
  p.vflat(r.a0, r.b0, z1, L, r.b1 - r.b0, p.col('#b7bcc2', FACE_TOP));
  const floors = Math.round(H / FLOOR_H);
  if (p.night) {
    for (const [side, lit] of [[p.left, 0.45], [p.right, 0.4]]) {
      const [plane, a0, a1] = sideSpan(side, x, y, w, w);
      p.windows(side, plane, a0 + 0.02, a1 - 0.02, z0, z1, 7, floors, { glass, fx: 0.86, fz: 0.62, lit });
    }
  }
  g.lineWidth = Math.max(0.6, p.B / 110);
  g.strokeStyle = p.rgba('#e8f1f5', p.night ? 0.18 : 0.35);
  g.beginPath();
  for (let i = 1; i < 7; i++) {
    const a = r.a0 + L * i / 7, b = r.b0 + L * i / 7;
    g.moveTo(p.sx(a, r.b1), p.sy(a, r.b1, z0)); g.lineTo(p.sx(a, r.b1), p.sy(a, r.b1, z1));
    g.moveTo(p.sx(r.a1, b), p.sy(r.a1, b, z0)); g.lineTo(p.sx(r.a1, b), p.sy(r.a1, b, z1));
  }
  for (let f = 1; f < floors; f++) {
    const z = z0 + f * H / floors;
    g.moveTo(p.sx(r.a0, r.b1), p.sy(r.a0, r.b1, z));
    g.lineTo(p.sx(r.a1, r.b1), p.sy(r.a1, r.b1, z));
    g.lineTo(p.sx(r.a1, r.b0), p.sy(r.a1, r.b0, z));
  }
  g.stroke();
}

function modelOffice(m, vc) {
  const glass = OFFICE_GLASS[vc], H = OFFICE_H[vc];
  pad(m, 2, 0.04, '#cfcac0');
  const lobby = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, 0.12, 0.12, 1.76, 1.76);
    p.windows(side, plane, a0 + 0.08, a1 - 0.08, 0.04, 0.27, 6, 1, { glass: '#6f93ab', fx: 0.82, fz: 0.85, lit: 0.85 });
  };
  m.box(0.12, 0.12, 0, 1.76, 1.76, 0.32, '#c9ccd0', { faces: allSides(lobby) });
  const z0 = 0.32, z1 = z0 + H;
  m.add(0.3, 0.3, z0, 1.7, 1.7, z1, (p) => drawGlassTower(p, 0.3, 0.3, 1.4, z0, z1, glass));
  if (vc === 0) {
    m.box(0.55, 0.55, z1, 0.9, 0.9, 0.22, '#aeb4bb');
    m.add(0.98, 0.98, z1 + 0.22, 1.02, 1.02, z1 + 0.95, (p) => {
      p.line(1, 1, z1 + 0.22, 1, 1, z1 + 0.95, p.col('#6d7279'), Math.max(1, p.B / 64));
      if (p.night) p.disc(1, 1, z1 + 0.95, 0.03, '#ff5a4a');
    });
  } else if (vc === 1) {
    m.add(0.53, 0.53, z1, 1.37, 1.37, z1, (p) => {
      p.disc(0.95, 0.95, z1 + 0.002, 0.42, p.col('#5d6670'));
      p.disc(0.95, 0.95, z1 + 0.003, 0.36, p.col('#6f7984'));
      const pts = [[0.85, 0.85, 1.05, 0.85], [0.85, 1.05, 1.05, 1.05], [0.95, 0.85, 0.95, 1.05]];
      for (const [x0, y0, x1, y1] of pts) p.line(x0, y0, z1, x1, y1, z1, p.col('#f2f2f2'), Math.max(1, p.B / 50));
    });
    m.box(1.38, 0.4, z1, 0.22, 0.3, 0.14, '#9aa0a7');
  } else if (vc === 2) {
    m.box(0.45, 0.45, z1, 1.1, 1.1, 0.5, glass);
    m.box(0.7, 0.7, z1 + 0.5, 0.6, 0.6, 0.35, glass);
  } else {
    m.add(0.3, 0.3, z1, 1.7, 1.7, z1 + 0.55, (p) => p.hipRoof(0.3, 0.3, z1, 1.4, 1.4, 0.55, glass, 0));
  }
}

// A sawtooth roof tooth rising toward +y, glazed on its vertical +y face.
function drawSawTooth(p, x0, ya, x1, yb, h, th, wall) {
  p.poly([x0, ya, h, x1, ya, h, x1, yb, h + th, x0, yb, h + th], p.col('#7d8591', 0.95));
  if (p.visible('e')) p.poly([x1, ya, h, x1, yb, h, x1, yb, h + th], p.col(wall, p.shadeOf('e')));
  if (p.visible('w')) p.poly([x0, ya, h, x0, yb, h, x0, yb, h + th], p.col(wall, p.shadeOf('w')));
  if (p.visible('s')) p.wall('s', yb, x0, x1, h, h + th, p.night && p.lights ? '#ffd98a' : p.col('#9fc4d8', p.shadeOf('s')));
}

function modelFactory(m, vc) {
  const wall = FACTORY_WALLS[vc];
  m.add(0.04, 0.04, -0.01, 1.96, 1.96, 0, (p) => {
    p.flat(0.04, 0.04, 0.003, 1.92, 1.92, p.col('#bdb8ae'));
    p.flat(1.42, 0.55, 0.006, 0.44, 0.04, p.col('#e8c547'));
  });
  const x = 0.15, y = 0.3, w = 1.2, d = 1.45, h = 0.55;
  const hall = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, x, y, w, d);
    if (side === 's' || side === 'n') {
      p.wall(side, plane, x + 0.12, x + 0.5, 0, 0.4, p.col('#7d8187', p.shadeOf(side)));
      p.wall(side, plane, x + 0.66, x + 1.04, 0, 0.4, p.col('#7d8187', p.shadeOf(side)));
    } else {
      p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.3, 0.5, 6, 1, { fx: 0.7, fz: 0.6, lit: 0.8 });
    }
  };
  m.box(x, y, 0, w, d, h, wall, { faces: allSides(hall) });
  const teeth = 4, td = d / teeth, th = 0.22;
  for (let k = 0; k < teeth; k++) {
    const ya = y + k * td, yb = ya + td;
    m.add(x, ya, h, x + w, yb, h + th, (p) => drawSawTooth(p, x, ya, x + w, yb, h, th, wall));
  }
  m.add(1.52, 0.22, 0, 1.72, 0.42, 2.3, (p) => {
    p.cylinder(1.62, 0.32, 0, 2.3, 0.1, '#b9b2a8');
    p.cylinder(1.62, 0.32, 1.85, 1.98, 0.1, '#c8483e', false);
    p.cylinder(1.62, 0.32, 2.12, 2.24, 0.1, '#c8483e', false);
    p.disc(1.62, 0.32, 2.3, 0.07, p.col('#3b3734'));
  });
  if (vc !== 0) {
    m.add(1.45, 0.61, 0, 1.79, 0.95, 0.5, (p) => p.cylinder(1.62, 0.78, 0, 0.5, 0.17, vc === 1 ? '#d8d6d0' : '#9db3a5'));
  } else {
    m.box(1.48, 0.62, 0, 0.3, 0.3, 0.22, '#a6815c');
    m.box(1.52, 0.66, 0.22, 0.22, 0.22, 0.16, '#b08b64');
  }
  const annex = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, 1.42, 1.08, 0.44, 0.7);
    p.windows(side, plane, a0 + 0.04, a1 - 0.04, 0.14, 0.36, side === 'e' || side === 'w' ? 3 : 2, 1, { fx: 0.65, fz: 0.7 });
  };
  m.box(1.42, 1.08, 0, 0.44, 0.7, 0.42, '#e3ddd2', { faces: allSides(annex) });
  m.add(1.44, 1.1, 0.42, 1.84, 1.76, 0.42, (p) => p.flat(1.44, 1.1, 0.42, 0.4, 0.66, p.col('#a9a49a')));
}

function modelPark(m, vc) {
  const pathCol = '#e6d8b4', z = 0.027;
  const items = [];
  let ground;
  if (vc === 0) {
    ground = (p) => { p.flat(0.44, 0.04, z, 0.12, 0.92, p.col(pathCol)); p.flat(0.04, 0.44, z, 0.92, 0.12, p.col(pathCol)); };
    items.push(['tree', 0.24, 0.24, 1, 0.8], ['tree', 0.76, 0.74, 1, 0.75], ['tree', 0.25, 0.76, 0, 0.7], ['bench', 0.62, 0.32], ['flowers', 0.74, 0.24]);
  } else if (vc === 1) {
    ground = (p) => {
      p.disc(0.5, 0.5, z, 0.36, p.col(pathCol));
      p.disc(0.5, 0.5, z + 0.001, 0.25, p.col('#86d070'));
      p.flat(0.46, 0.84, z, 0.08, 0.12, p.col(pathCol));
    };
    items.push(['fountain', 0.5, 0.5], ['tree', 0.16, 0.18, 2, 0.65], ['tree', 0.84, 0.2, 1, 0.7], ['tree', 0.18, 0.84, 1, 0.65], ['flowers', 0.84, 0.8]);
  } else if (vc === 2) {
    ground = (p) => p.poly([0.04, 0.3, z, 0.3, 0.04, z, 0.96, 0.7, z, 0.7, 0.96, z], p.col(pathCol));
    items.push(['tree', 0.2, 0.75, 0, 0.75], ['tree', 0.32, 0.88, 0, 0.6], ['tree', 0.78, 0.2, 1, 0.85], ['bench', 0.42, 0.66], ['flowers', 0.66, 0.4], ['lamp', 0.56, 0.58]);
  } else {
    ground = (p) => {
      p.disc(0.55, 0.52, z, 0.3, p.col('#5f9e86'));
      p.disc(0.55, 0.52, z + 0.001, 0.25, p.col('#5bb4cf'));
      p.disc(0.5, 0.46, z + 0.002, 0.08, p.rgba('#ffffff', 0.25));
    };
    items.push(['tree', 0.16, 0.2, 1, 0.8], ['tree', 0.84, 0.86, 3, 0.75], ['tree', 0.17, 0.82, 2, 0.6], ['bench', 0.8, 0.22], ['flowers', 0.28, 0.5]);
  }
  m.box(0.04, 0.04, 0, 0.92, 0.92, 0.025, '#7cc768', { top: '#86d070' });
  m.add(0.04, 0.04, 0.025, 0.96, 0.96, 0.025, (p) => {
    ground(p);
    for (const it of items) if (it[0] === 'tree') p.shadowDisc(it[1], it[2], 0.12 * it[4], 0.7 * it[4], z);
  });
  for (const it of items) {
    const [kind, x, y] = it;
    if (kind === 'tree') {
      const r = 0.12 * it[4];
      m.add(x - r, y - r, z, x + r, y + r, z + 0.9 * it[4], (p) => p.tree(x, y, it[3], it[4], Math.round(x * 100 + y * 7), z));
    } else if (kind === 'bench') {
      m.add(x - 0.08, y - 0.03, z, x + 0.08, y + 0.025, z + 0.1, (p) => {
        p.box(x - 0.08, y - 0.03, z + 0.05, 0.16, 0.012, 0.05, '#8a5d3b');
        p.box(x - 0.08, y - 0.025, z + 0.03, 0.16, 0.05, 0.02, '#8a5d3b');
      });
    } else if (kind === 'flowers') {
      m.add(x - 0.1, y - 0.1, z, x + 0.1, y + 0.1, z + 0.05, (p) => {
        const cols = ['#e5484d', '#f4c542', '#e98ad0', '#9a6be0', '#ffffff'];
        for (let i = 0; i < 9; i++) {
          const fx = x + (hash01(i, 1, vc) - 0.5) * 0.18, fy = y + (hash01(i, 2, vc) - 0.5) * 0.18;
          p.disc(fx, fy, z + 0.02, 0.025, p.col(cols[i % cols.length]));
        }
      });
    } else if (kind === 'fountain') {
      m.add(x - 0.17, y - 0.17, z, x + 0.17, y + 0.17, z + 0.22, (p) => {
        p.cylinder(x, y, z, z + 0.07, 0.17, '#cfc8bb');
        p.disc(x, y, z + 0.071, 0.14, p.col('#6cc3dd'));
        p.cylinder(x, y, z + 0.07, z + 0.2, 0.025, '#d9d3c7');
        p.disc(x, y, z + 0.21, 0.05, p.rgba('#e6f7ff', 0.85));
      });
    } else if (kind === 'lamp') {
      m.add(x - 0.03, y - 0.03, z, x + 0.03, y + 0.03, z + 0.33, (p) => {
        p.line(x, y, z, x, y, z + 0.3, p.col('#3b3f45'), Math.max(1, p.B / 90));
        p.disc(x, y, z + 0.3, 0.025, p.night ? '#fff1b8' : p.col('#f1f1ea'));
      });
    }
  }
}

function modelTownHall(m) {
  const stone = '#efe8da', trim = '#e2d9c8';
  m.add(0.04, 0.04, -0.01, 1.96, 1.96, 0, (p) => {
    p.flat(0.04, 0.04, 0.003, 1.92, 1.92, p.col('#ddd5c5'));
    p.flat(0.12, 0.12, 0.005, 1.76, 1.76, p.col('#e7e0d2'));
  });
  const hall = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, 0.3, 0.3, 1.4, 1.05);
    if (side === 's') {
      p.windows(side, plane, 0.34, 0.5, 0.14, 0.62, 1, 1, { fx: 0.6, fz: 0.85, lit: 0.8 });
      p.windows(side, plane, 1.5, 1.66, 0.14, 0.62, 1, 1, { fx: 0.6, fz: 0.85, lit: 0.8 });
      p.wall(side, plane, 0.9, 1.1, 0.12, 0.5, p.col('#6b4d36', p.shadeOf(side)));
    } else {
      p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.14, 0.62, side === 'n' ? 6 : 4, 1, { fx: 0.45, fz: 0.85, lit: 0.8 });
    }
  };
  m.box(0.3, 0.3, 0, 1.4, 1.05, 0.75, stone, { faces: allSides(hall) });
  m.add(0.27, 0.27, 0.75, 1.73, 1.35, 0.81, (p) => p.box(0.27, 0.27, 0.75, 1.46, 1.11, 0.06, trim));
  m.add(0.7, 0.52, 0.81, 1.3, 1.12, 1.1, (p) => p.cylinder(1.0, 0.82, 0.81, 1.1, 0.3, stone));
  m.add(0.67, 0.49, 1.1, 1.33, 1.15, 1.42, (p) => p.dome(1.0, 0.82, 1.1, 0.33, '#8fbfa9'));
  m.add(0.95, 0.77, 1.42, 1.05, 0.87, 1.53, (p) => {
    p.cylinder(1.0, 0.82, 1.42, 1.52, 0.05, '#e9e2d4');
    p.disc(1.0, 0.82, 1.52, 0.05, p.col('#c9a24d'));
  });
  m.box(0.5, 1.35, 0, 1.0, 0.27, 0.12, trim);
  m.box(0.55, 1.62, 0, 0.9, 0.22, 0.04, trim);
  m.box(0.55, 1.62, 0.04, 0.9, 0.15, 0.04, trim);
  m.box(0.55, 1.62, 0.08, 0.9, 0.07, 0.04, trim);
  for (let i = 0; i < 6; i++) m.box(0.56 + i * 0.172, 1.53, 0.12, 0.05, 0.05, 0.5, '#f7f2e8');
  m.box(0.5, 1.35, 0.62, 1.0, 0.27, 0.1, trim);
  m.add(0.5, 1.35, 0.72, 1.5, 1.64, 0.94, (p) => p.gable(0.5, 1.35, 0.72, 1.0, 0.27, 0.22, '#d8cfbe', '#f3ede1', 0.02, 'y'));
  m.add(1.7, 1.48, 0, 1.74, 1.8, 1.1, (p) => {
    p.line(1.72, 1.78, 0, 1.72, 1.78, 1.1, p.col('#5c6168'), Math.max(1, p.B / 100));
    p.poly([1.72, 1.78, 1.1, 1.72, 1.48, 1.06, 1.72, 1.48, 0.92, 1.72, 1.78, 0.96], p.col('#2f6fbf'));
  });
  for (const [tx, ty] of [[0.2, 1.75], [1.82, 0.2], [0.18, 0.18]]) {
    m.add(tx - 0.07, ty - 0.07, 0, tx + 0.07, ty + 0.07, 0.6, (p) => {
      p.box(tx - 0.07, ty - 0.07, 0, 0.14, 0.14, 0.06, '#b5ab98');
      p.tree(tx, ty, 1, 0.55, Math.round(tx * 31 + ty * 17), 0.06);
    });
  }
}

function modelPolice(m) {
  const wall = '#e9e5dc', band = '#2f5fa8', x = 0.2, y = 0.22, w = 1.32, d = 1.0, h = 0.62;
  m.add(0.04, 0.04, -0.01, 1.96, 1.96, 0, (p) => {
    p.flat(0.04, 0.04, 0.003, 1.92, 1.92, p.col('#cfcac0'));
    p.flat(0.12, 1.32, 0.005, 1.76, 0.56, p.col('#5d636b'));
    for (let i = 0; i <= 4; i++) p.flat(0.16 + i * 0.4, 1.36, 0.007, 0.025, 0.3, p.col('#e9e9e4'));
  });
  const face = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, x, y, w, d), cols = side === 'n' || side === 's' ? 5 : 4;
    p.wall(side, plane, a0, a1, 0.3, 0.36, p.col(band, p.shadeOf(side)));
    p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.05, 0.28, cols, 1, { fx: 0.6, fz: 0.7, lit: 0.85 });
    p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.38, 0.6, cols, 1, { fx: 0.6, fz: 0.7, lit: 0.7 });
    if (side === 's') p.wall(side, plane, x + w * 0.42, x + w * 0.58, 0, 0.26, p.col('#2c3e5c', p.shadeOf(side)));
  };
  m.box(x, y, 0, w, d, h, wall, { faces: allSides(face) });
  m.add(x + 0.04, y + 0.04, h, x + w - 0.04, y + d - 0.04, h, (p) => p.flat(x + 0.04, y + 0.04, h, w - 0.08, d - 0.08, p.col('#a7adb5', 0.85)));
  m.box(x + 0.86, y + 0.12, h, 0.26, 0.24, 0.12, '#b8bcc2');
  const gx = 1.52, gy = 0.3;
  m.box(gx, gy, 0, 0.34, 0.82, 0.42, wall, { faces: {
    e: (p) => { for (const a of [gy + 0.06, gy + 0.44]) p.wall('e', gx + 0.34, a, a + 0.32, 0, 0.3, p.col('#8d949c', p.shadeOf('e'))); },
    s: (p) => p.wall('s', gy + 0.82, gx, gx + 0.34, 0.3, 0.36, p.col(band, p.shadeOf('s'))),
    n: (p) => p.wall('n', gy, gx, gx + 0.34, 0.3, 0.36, p.col(band, p.shadeOf('n'))),
  } });
  const cx = x + w * 0.5;
  m.box(cx - 0.16, y + d, 0.27, 0.32, 0.1, 0.03, band);
  m.add(cx - 0.03, y + d + 0.03, 0.3, cx + 0.03, y + d + 0.09, 0.38, (p) => p.box(cx - 0.03, y + d + 0.03, 0.3, 0.06, 0.06, 0.08, p.night ? '#9fc8ff' : '#3b6fd1', { glow: p.night }));
  m.add(x + 0.11, y + 0.13, h, x + 0.19, y + 0.21, h + 0.9, (p) => {
    const c = p.col('#6a7079');
    p.line(x + 0.15, y + 0.17, h, x + 0.15, y + 0.17, h + 0.9, c, Math.max(1, p.B / 80));
    for (const zz of [h + 0.35, h + 0.6]) p.line(x + 0.11, y + 0.17, zz, x + 0.19, y + 0.17, zz, c, Math.max(1, p.B / 120));
    if (p.night) p.disc(x + 0.15, y + 0.17, h + 0.9, 0.025, '#ff5a4a');
  });
  m.box(x + 0.36, y + d - 0.05, h, w - 0.72, 0.05, 0.12, band, { faces: {
    s: (p) => p.wall('s', y + d, x + 0.42, x + w - 0.42, h + 0.04, h + 0.08, p.night ? '#f4f7ff' : p.col('#ffffff', 0.95)),
  } });
  parkedVehicle(m, 0.37, 1.52, false, 'police');
  parkedVehicle(m, 0.77, 1.52, false, 'police');
}

function modelFireStation(m) {
  const brick = '#b5483a', trim = '#efe6d8', x = 0.15, y = 0.2, w = 1.7, d = 1.06, h = 0.62;
  m.add(0.04, 0.04, -0.01, 1.96, 1.96, 0, (p) => {
    p.flat(0.04, 0.04, 0.003, 1.92, 1.92, p.col('#cfcac0'));
    p.flat(0.12, y + d, 0.005, 1.76, 1.88 - y - d, p.col('#bdb7ad'));
    for (let i = 0; i < 3; i++) p.flat(x + 0.14 + i * 0.52, y + d + 0.04, 0.007, 0.36, 0.025, p.col('#e8c547'));
  });
  const face = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, x, y, w, d);
    if (side === 's') {
      for (let i = 0; i < 3; i++) {
        const a = x + 0.12 + i * 0.52;
        p.wall(side, plane, a, a + 0.4, 0, 0.4, p.col('#dcdcd6', p.shadeOf(side)));
        for (const zz of [0.1, 0.2, 0.3]) p.wall(side, plane, a + 0.02, a + 0.38, zz, zz + 0.012, p.col('#a9aaa6', p.shadeOf(side)));
      }
      p.windows(side, plane, a0 + 0.08, a1 - 0.08, 0.45, 0.57, 6, 1, { fx: 0.55, fz: 0.8, lit: 0.8 });
    } else {
      p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.08, 0.3, side === 'n' ? 6 : 4, 1, { fx: 0.55, fz: 0.75, lit: 0.6 });
      p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.4, 0.58, side === 'n' ? 6 : 4, 1, { fx: 0.55, fz: 0.8, lit: 0.8 });
    }
    p.wall(side, plane, a0, a1, h - 0.05, h, p.col(trim, p.shadeOf(side)));
  };
  m.box(x, y, 0, w, d, h, brick, { faces: allSides(face) });
  m.add(x + 0.04, y + 0.04, h, x + w - 0.04, y + d - 0.04, h, (p) => p.flat(x + 0.04, y + 0.04, h, w - 0.08, d - 0.08, p.col('#8c8f94')));
  const tw = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, 0.22, 0.24, 0.3, 0.3);
    p.windows(side, plane, a0 + 0.08, a1 - 0.08, h + 0.3, h + 0.55, 1, 2, { fx: 0.6, fz: 0.6, lit: 0.5 });
  };
  m.box(0.22, 0.24, h, 0.3, 0.3, 0.68, brick, { faces: allSides(tw) });
  m.add(0.19, 0.21, h + 0.68, 0.55, 0.57, h + 0.84, (p) => p.hipRoof(0.22, 0.24, h + 0.68, 0.3, 0.3, 0.16, '#5c5f66', 0.03));
  m.add(x + w - 0.3, y + d - 0.2, h, x + w - 0.2, y + d - 0.1, h + 0.08, (p) => p.box(x + w - 0.3, y + d - 0.2, h, 0.1, 0.1, 0.08, p.night ? '#ff6a5a' : '#c8362c', { glow: p.night }));
  parkedVehicle(m, x + 0.12 + 0.52 + 0.2, 1.62, false, 'fire');
}

function modelTower(m, vc) {
  const pal = vc === 0 ? { wall: '#d9c7a8', trim: '#b9a684' } : { wall: '#c3ccd4', trim: '#9aa6b1' };
  const [hA, hB] = towerHeights(vc), zp = 0.36;
  pad(m, 3, 0.04, '#cdc8bd');
  const podium = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, 0.15, 0.15, 2.7, 2.7);
    p.windows(side, plane, a0 + 0.1, a1 - 0.1, 0.04, 0.3, 9, 1, { glass: '#9cc3d6', fx: 0.85, fz: 0.85, lit: 0.9 });
  };
  m.box(0.15, 0.15, 0, 2.7, 2.7, zp, pal.trim, { faces: allSides(podium) });
  m.add(0.2, 0.2, zp, 2.8, 2.8, zp, (p) => {
    p.flat(0.2, 0.2, zp + 0.002, 2.6, 2.6, p.col('#8fbf74'));
    p.flat(1.47, 0.25, zp + 0.004, 0.08, 2.5, p.col('#d8d0bf'));
    p.flat(0.25, 1.47, zp + 0.004, 2.5, 0.08, p.col('#d8d0bf'));
  });
  const tower = (tx, ty, th) => {
    const z1 = zp + th, floors = Math.round(th / FLOOR_H);
    const face = (p, side) => {
      const [plane, a0, a1] = sideSpan(side, tx, ty, 1.1, 1.1), mid = (a0 + a1) / 2;
      p.windows(side, plane, a0 + 0.05, mid - 0.07, zp + 0.04, z1 - 0.06, 2, floors, { lit: 0.5 });
      p.windows(side, plane, mid + 0.07, a1 - 0.05, zp + 0.04, z1 - 0.06, 2, floors, { lit: 0.5 });
      p.wall(side, plane, mid - 0.05, mid + 0.05, zp, z1, p.col(pal.trim, p.shadeOf(side)));
    };
    m.box(tx, ty, zp, 1.1, 1.1, th, pal.wall, { faces: allSides(face) });
    m.box(tx + 0.3, ty + 0.3, z1, 0.5, 0.45, 0.15, '#b5b1aa');
    return z1;
  };
  const zA = tower(0.35, 0.35, hA), zB = tower(1.55, 1.55, hB);
  const [ax, ay, az] = hA >= hB ? [0.5, 0.5, zA] : [2.5, 2.5, zB];
  m.add(ax - 0.02, ay - 0.02, az, ax + 0.02, ay + 0.02, az + 0.45, (p) => {
    p.line(ax, ay, az, ax, ay, az + 0.45, p.col('#70757c'), Math.max(1, p.B / 90));
    if (p.night) p.disc(ax, ay, az + 0.45, 0.025, '#ff5a4a');
  });
  for (const [tx, ty] of [[2.2, 0.75], [2.45, 1.1], [0.75, 2.2], [1.1, 2.45]]) {
    m.add(tx - 0.1, ty - 0.1, zp, tx + 0.1, ty + 0.1, zp + 0.6, (p) => p.tree(tx, ty, 1, 0.7, Math.round(tx * 31 + ty * 7), zp));
  }
}

function modelMall(m, vc) {
  const pal = vc === 0 ? { wall: '#efe4cf', accent: '#d9534f' } : { wall: '#e3e7ea', accent: '#2f7fc1' };
  const x = 0.2, y = 0.2, d = 1.65, h = 0.7, w = vc === 1 ? 1.95 : 2.6, mid = x + w / 2;
  m.add(0.04, 0.04, -0.01, 2.96, 2.96, 0, (p) => {
    p.flat(0.04, 0.04, 0.003, 2.92, 2.92, p.col('#cfcac0'));
    p.flat(0.1, 2.02, 0.005, 2.8, 0.86, p.col('#5d636b'));
    for (let i = 0; i <= 9; i++) {
      p.flat(0.14 + i * 0.3, 2.06, 0.007, 0.02, 0.3, p.col('#e9e9e4'));
      p.flat(0.14 + i * 0.3, 2.52, 0.007, 0.02, 0.3, p.col('#e9e9e4'));
    }
    p.flat(mid - 0.2, y + d, 0.006, 0.4, 0.17, p.col('#d8d2c6'));
  });
  const face = (p, side) => {
    const [plane, a0, a1] = sideSpan(side, x, y, w, d);
    if (side === 's') {
      p.windows(side, plane, a0 + 0.1, mid - 0.32, 0.04, 0.42, 2, 1, { glass: '#9cc3d6', fx: 0.88, fz: 0.9, lit: 0.95 });
      p.windows(side, plane, mid + 0.32, a1 - 0.1, 0.04, 0.42, 2, 1, { glass: '#9cc3d6', fx: 0.88, fz: 0.9, lit: 0.95 });
      p.wall(side, plane, mid - 0.25, mid + 0.25, 0, 0.46, p.night ? '#ffe3a3' : p.col('#9cc3d6', p.shadeOf(side) * 1.05));
      p.wall(side, plane, mid - 0.3, mid + 0.3, 0.52, 0.64, p.night ? p.lit(pal.accent, 1.1) : p.col(pal.accent, p.shadeOf(side)));
    } else if (side === 'n') {
      for (let i = 0; i < 3; i++) {
        const a = a0 + 0.25 + i * 0.55;
        p.wall(side, plane, a, a + 0.3, 0, 0.32, p.col('#6d737b', p.shadeOf(side)));
      }
    } else {
      p.windows(side, plane, a0 + 0.1, a1 - 0.1, 0.2, 0.5, 4, 1, { fx: 0.6, fz: 0.6 });
    }
    p.wall(side, plane, a0, a1, h - 0.07, h, p.col(pal.accent, p.shadeOf(side) * 0.95));
  };
  m.box(x, y, 0, w, d, h, pal.wall, { faces: allSides(face) });
  const ax0 = mid - 0.5;
  m.add(ax0, 0.6, h, ax0 + 1.0, 1.45, h + 0.35, (p) => p.hipRoof(ax0, 0.6, h, 1.0, 0.85, 0.35, p.night ? '#ffe6a8' : '#9cc3d6', 0, p.night));
  m.box(x + 0.15, y + 0.12, h, 0.3, 0.25, 0.12, '#b8b4ad');
  m.box(x + w - 0.45, y + 0.12, h, 0.3, 0.25, 0.12, '#b8b4ad');
  if (vc === 1) {
    const sx = 2.15, sw = 0.65, sh = 0.95;
    const store = (p, side) => {
      const [plane, a0, a1] = sideSpan(side, sx, y, sw, d);
      p.wall(side, plane, a0, a1, sh - 0.2, sh - 0.06, p.col(pal.accent, p.shadeOf(side)));
      if (side === 's') p.windows(side, plane, a0 + 0.06, a1 - 0.06, 0.04, 0.42, 2, 1, { glass: '#9cc3d6', fx: 0.85, fz: 0.9, lit: 0.95 });
    };
    m.box(sx, y, 0, sw, d, sh, '#d8d0c4', { faces: allSides(store) });
  }
  m.box(mid - 0.35, y + d, 0.46, 0.7, 0.14, 0.04, pal.accent);
  const rnd = mulberry32(vc * 31 + 7);
  for (let i = 0; i < 9; i++) {
    for (const row of [2.21, 2.67]) {
      if (rnd() < 0.5) parkedVehicle(m, 0.29 + i * 0.3, row, false, 'car', CAR_COLORS[Math.floor(rnd() * CAR_COLORS.length)]);
    }
  }
}

// Rounded rectangle centred at (cx, cy) as world points; every call with the same k has
// the same number of points, so rings can be joined segment by segment.
function roundedRect(cx, cy, hx, hy, rr, k) {
  const pts = [];
  const corners = [[cx + hx - rr, cy + hy - rr, 0], [cx - hx + rr, cy + hy - rr, 0.5], [cx - hx + rr, cy - hy + rr, 1], [cx + hx - rr, cy - hy + rr, 1.5]];
  for (const [ox, oy, a0] of corners) {
    for (let i = 0; i <= k; i++) {
      const a = (a0 + 0.5 * i / k) * Math.PI;
      pts.push([ox + Math.cos(a) * rr, oy + Math.sin(a) * rr]);
    }
  }
  return pts;
}

// A bowl seen from any side: far stands, pitch, near stands, then the outer wall and rim.
function drawStadiumBowl(p) {
  const K = 6;
  const rings = [
    [roundedRect(2, 2, 1.82, 1.55, 0.95, K), 0.55],
    [roundedRect(2, 2, 1.7, 1.43, 0.85, K), 0.55],
    [roundedRect(2, 2, 1.48, 1.2, 0.66, K), 0.4],
    [roundedRect(2, 2, 1.28, 1.0, 0.5, K), 0.26],
    [roundedRect(2, 2, 1.1, 0.82, 0.36, K), 0.12],
  ];
  const N = rings[0][0].length, ca = p.A(2, 2), cb = p.Bv(2, 2);
  const front = [], shade = [];
  for (let j = 0; j < N; j++) {
    const q0 = rings[0][0][j], q1 = rings[0][0][(j + 1) % N];
    const mx = (q0[0] + q1[0]) / 2, my = (q0[1] + q1[1]) / 2;
    const da = p.A(mx, my) - ca, db = p.Bv(mx, my) - cb, len = Math.abs(da) + Math.abs(db) || 1;
    front.push(da + db > 0);
    shade.push(lerp(FACE_RIGHT, FACE_LEFT, ((db - da) / len + 1) / 2));
  }
  const strip = (i, j, fill) => {
    const [ra, za] = rings[i], [rb, zb] = rings[i + 1], k = (j + 1) % N;
    p.poly([ra[j][0], ra[j][1], za, ra[k][0], ra[k][1], za, rb[k][0], rb[k][1], zb, rb[j][0], rb[j][1], zb], fill);
  };
  const seats = ['#c8473f', '#e6e0d4', '#3f6fb5'];
  for (let j = 0; j < N; j++) if (!front[j]) strip(0, j, p.col('#d8d2c6', FACE_TOP));
  for (let i = 1; i <= 3; i++) for (let j = 0; j < N; j++) if (!front[j]) strip(i, j, p.col(seats[i - 1], 0.98 - (j % 2) * 0.04));
  const pitch = rings[4][0], zp = rings[4][1], pitchPts = [];
  for (const [x, y] of pitch) pitchPts.push(x, y, zp);
  const grass = p.night ? (hx, f) => p.lit(hx, f * 0.85) : (hx, f) => p.col(hx, f);
  p.poly(pitchPts, grass('#5aa64a', 1));
  for (let i = 0; i < 6; i += 2) p.poly([1.05 + i * 0.32, 1.25, zp, 1.37 + i * 0.32, 1.25, zp, 1.37 + i * 0.32, 2.75, zp, 1.05 + i * 0.32, 2.75, zp], grass('#66b356', 1));
  const lineCol = p.night ? 'rgba(255,255,255,0.8)' : p.rgba('#ffffff', 0.85), lw = Math.max(0.6, p.B / 140);
  p.strokePoly([1.05, 1.3, zp, 2.95, 1.3, zp, 2.95, 2.7, zp, 1.05, 2.7, zp], lineCol, lw, true);
  p.strokePoly([2, 1.3, zp, 2, 2.7, zp], lineCol, lw, false);
  const circle = [];
  for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI * 2; circle.push(2 + Math.cos(a) * 0.22, 2 + Math.sin(a) * 0.22, zp); }
  p.strokePoly(circle, lineCol, lw, false);
  for (let i = 3; i >= 1; i--) for (let j = 0; j < N; j++) if (front[j]) strip(i, j, p.col(seats[i - 1], 0.72 - (j % 2) * 0.04));
  const outer = rings[0][0];
  for (let j = 0; j < N; j++) {
    if (!front[j]) continue;
    const k = (j + 1) % N;
    p.poly([outer[j][0], outer[j][1], 0, outer[k][0], outer[k][1], 0, outer[k][0], outer[k][1], 0.55, outer[j][0], outer[j][1], 0.55], p.col('#cfc8bb', shade[j] * (j % 2 ? 0.94 : 1)));
  }
  for (let j = 0; j < N; j++) if (front[j]) strip(0, j, p.col('#d8d2c6', FACE_TOP));
}

function drawFloodlight(p, x, y) {
  const c = p.col('#7a8088'), lw = Math.max(1, p.B / 110);
  p.line(x - 0.03, y - 0.03, 0, x, y, 1.74, c, lw);
  p.line(x + 0.03, y + 0.03, 0, x, y, 1.74, c, lw);
  p.box(x - 0.09, y - 0.09, 1.72, 0.18, 0.18, 0.12, p.night ? '#fff6d0' : '#5a5f66', { glow: p.night });
}

function modelStadium(m) {
  pad(m, 4, 0.04, '#cfcac0');
  m.add(0.18, 0.45, 0, 3.82, 3.55, 0.55, (p) => drawStadiumBowl(p));
  for (const [x, y] of [[0.3, 0.3], [3.7, 0.3], [0.3, 3.7], [3.7, 3.7]]) m.add(x - 0.1, y - 0.1, 0, x + 0.1, y + 0.1, 1.85, (p) => drawFloodlight(p, x, y));
}

function modelRuins(m, vc, size) {
  const rnd = mulberry32(vc * 7919 + size * 131 + 17);
  m.add(0.04, 0.04, -0.01, size - 0.04, size - 0.04, 0, (p) => {
    p.flat(0.06, 0.06, 0.003, size - 0.12, size - 0.12, p.col('#5d554e'));
    const r2 = mulberry32(vc * 13 + size);
    for (let i = 0; i < 6 * size; i++) {
      p.disc(0.2 + r2() * (size - 0.4), 0.2 + r2() * (size - 0.4), 0.005, 0.06 + r2() * 0.12, p.col(r2() < 0.5 ? '#3d3833' : '#6b625a'));
    }
  });
  for (let k = 0; k <= size; k++) {
    const alongX = rnd() < 0.5, len = 0.25 + rnd() * 0.35 * size, hgt = 0.12 + rnd() * 0.3;
    const w = alongX ? len : 0.06, d = alongX ? 0.06 : len;
    const x = 0.15 + rnd() * (size - 0.3 - w), y = 0.15 + rnd() * (size - 0.3 - d);
    m.box(x, y, 0, w, d, hgt, '#4f4843', { top: '#3a3430' });
  }
  const greys = ['#8a8178', '#6f665e', '#9b8c7a', '#5c5550', '#a39482'];
  for (let i = 0; i < 7 * size * size; i++) {
    const s = 0.05 + rnd() * 0.12, x = 0.12 + rnd() * (size - 0.24 - s), y = 0.12 + rnd() * (size - 0.24 - s);
    m.box(x, y, 0, s, s * 0.8, 0.03 + rnd() * 0.08, greys[Math.floor(rnd() * greys.length)]);
  }
}

const BUILDING_MODELS = {
  [BT.HOUSE]: modelHouse,
  [BT.APARTMENT]: modelApartment,
  [BT.SHOP]: modelShop,
  [BT.OFFICE]: modelOffice,
  [BT.FACTORY]: modelFactory,
  [BT.PARK]: modelPark,
  [BT.TOWNHALL]: modelTownHall,
  [BT.POLICE]: modelPolice,
  [BT.FIRE]: modelFireStation,
  [BT.TOWER]: modelTower,
  [BT.MALL]: modelMall,
  [BT.STADIUM]: modelStadium,
  [BT.RUINS]: modelRuins,
};

function paintModel(p, type, vc, size) {
  const m = new SpriteModel();
  BUILDING_MODELS[type](m, vc, size);
  for (const part of orderParts(m.parts, p.rot, size)) part.draw(p);
}

// Massing boxes [x, y, w, d, h] per building, local to its origin. They drive shadows, click
// picking, the selection outline and the height of status icons.
function buildingMassing(type, vc, size) {
  switch (type) {
    case BT.HOUSE: { const d = houseDims(vc); return [[d.x, d.y, d.w, d.d, 0.56]]; }
    case BT.APARTMENT: return [[0.12, 0.12, 0.76, 0.76, apartmentHeight(vc) + 0.1]];
    case BT.SHOP: return [[0.16, 0.16, 0.68, 0.68, shopHeight(vc) + 0.12]];
    case BT.OFFICE: return [[0.12, 0.12, 1.76, 1.76, 0.32], [0.3, 0.3, 1.4, 1.4, 0.32 + OFFICE_H[vc] + 0.25]];
    case BT.FACTORY: return [[0.15, 0.3, 1.2, 1.45, 0.78], [1.52, 0.22, 0.2, 0.2, 2.3], [1.42, 1.08, 0.44, 0.7, 0.42]];
    case BT.TOWNHALL: return [[0.3, 0.3, 1.4, 1.05, 0.81], [0.72, 0.5, 0.56, 0.56, 1.52]];
    case BT.POLICE: return [[0.2, 0.22, 1.32, 1.0, 0.62], [1.52, 0.3, 0.34, 0.82, 0.42]];
    case BT.FIRE: return [[0.15, 0.2, 1.7, 1.06, 0.62], [0.22, 0.24, 0.3, 0.3, 1.46]];
    case BT.TOWER: {
      const [hA, hB] = towerHeights(vc);
      return [[0.15, 0.15, 2.7, 2.7, 0.36], [0.35, 0.35, 1.1, 1.1, 0.51 + hA], [1.55, 1.55, 1.1, 1.1, 0.51 + hB]];
    }
    case BT.MALL:
      return vc === 1
        ? [[0.2, 0.2, 1.95, 1.65, 0.7], [2.15, 0.2, 0.65, 1.65, 0.95], [0.68, 0.6, 1.0, 0.85, 1.05]]
        : [[0.2, 0.2, 2.6, 1.65, 0.7], [1.0, 0.6, 1.0, 0.85, 1.05]];
    case BT.STADIUM: return [[0.6, 0.45, 2.8, 3.1, 0.55], [0.18, 0.9, 3.64, 2.2, 0.55]];
    case BT.RUINS: return [[0.12, 0.12, size - 0.24, size - 0.24, 0.25]];
  }
  return [];
}

const viewBoxCache = new Map();
// Massing boxes in view-local coordinates [a0, b0, a1, b1, h] for one view rotation.
function buildingViewBoxes(type, vc, size, rot) {
  const key = ((type * 64 + vc) * 8 + size) * 4 + rot;
  let boxes = viewBoxCache.get(key);
  if (!boxes) {
    boxes = buildingMassing(type, vc, size).map(([x, y, w, d, h]) => {
      const a0 = rotX(rot, size, x, y), a1 = rotX(rot, size, x + w, y + d);
      const b0 = rotY(rot, size, x, y), b1 = rotY(rot, size, x + w, y + d);
      return [Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1), h];
    });
    viewBoxCache.set(key, boxes);
  }
  return boxes;
}

const shadowShapeCache = new Map();
// Shadow polygons per building variant and view, in view-local coordinates, computed once.
function buildingShadowShapes(type, vc, size, rot) {
  const key = ((type * 64 + vc) * 8 + size) * 4 + rot;
  let shapes = shadowShapeCache.get(key);
  if (!shapes) {
    shapes = buildingViewBoxes(type, vc, size, rot).map(([a0, b0, a1, b1, h]) => {
      const sx = SHADOW_DX * h, sy = SHADOW_DY * h;
      return convexHull([
        [a0, b0], [a1, b0], [a1, b1], [a0, b1],
        [a0 + sx, b0 + sy], [a1 + sx, b0 + sy], [a1 + sx, b1 + sy], [a0 + sx, b1 + sy],
      ]);
    });
    shadowShapeCache.set(key, shapes);
  }
  return shapes;
}

const buildingTopCache = new Map();

function buildingTop(type, vc, size) {
  const key = (type * 64 + vc) * 8 + size;
  let top = buildingTopCache.get(key);
  if (top === undefined) {
    const boxes = buildingMassing(type, vc, size);
    top = boxes.length ? Math.max(...boxes.map(m => m[4])) : 0.3;
    buildingTopCache.set(key, top);
  }
  return top;
}

// Art variant and footprint of a building record. Ruins keep the burned building's type as
// their variant; their look comes from it too.
function buildingLook(b) {
  const def = BUILDINGS[b.type];
  return { vc: b.type === BT.RUINS ? b.variant & 3 : b.variant % def.variants, size: b.size || def.size };
}

// ---- Trees, rocks, vehicles -------------------------------------------------

const TREE_LAYOUTS = {
  1: [[[0.5, 0.5]], [[0.52, 0.46]]],
  2: [[[0.3, 0.36], [0.68, 0.64]], [[0.66, 0.3], [0.34, 0.68]]],
  3: [[[0.28, 0.3], [0.72, 0.4], [0.45, 0.74]], [[0.7, 0.25], [0.3, 0.5], [0.68, 0.72]]],
  4: [[[0.27, 0.27], [0.73, 0.3], [0.3, 0.72], [0.72, 0.72]], [[0.5, 0.22], [0.22, 0.5], [0.78, 0.52], [0.5, 0.8]]],
};

function drawTreeCluster(p, deco) {
  const { count, species, layout } = decodeTreeDeco(deco);
  const pts = TREE_LAYOUTS[count][layout].map(([x, y], i) => {
    const jx = (hash01(deco, i, 101) - 0.5) * 0.1, jy = (hash01(deco, i, 202) - 0.5) * 0.1;
    let kind = species;
    if (species === 2 && hash01(deco, i, 303) < 0.4) kind = 1;
    const s = (count === 1 ? 1.15 : 1.0) * (0.85 + hash01(deco, i, 404) * 0.3);
    return [x + jx, y + jy, kind, s, deco * 10 + i];
  });
  pts.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
  for (const t of pts) p.shadowDisc(t[0], t[1], t[2] === 0 ? 0.13 * t[3] : 0.16 * t[3], 0.75 * t[3]);
  for (const t of pts) p.tree(t[0], t[1], t[2], t[3], t[4]);
}

function drawRocks(p, deco) {
  const k = deco - DECO_ROCK_MIN;
  const sets = [
    [[0.35, 0.4, 1.1], [0.66, 0.6, 0.8]],
    [[0.5, 0.48, 1.4]],
    [[0.3, 0.62, 0.7], [0.55, 0.35, 1.0], [0.7, 0.7, 0.75]],
    [[0.45, 0.55, 1.2], [0.75, 0.35, 0.6]],
  ][k];
  for (const [x, y, s] of sets) p.shadowDisc(x, y, 0.15 * s, 0.25 * s);
  for (const [x, y, s] of sets) p.rock(x, y, s, deco * 7 + Math.round(x * 10));
}

// A moving vehicle centred at (0.5, 0.5), drawn for a view direction (0 up-right, 1 down-right,
// 2 down-left, 3 up-left on screen). kind: car, police or fire. flash: emergency lights on.
function drawVehicle(p, kind, colorIdx, dir, flash) {
  const fire = kind === 'fire', police = kind === 'police';
  const alongX = dir === 1 || dir === 3, fwd = dir === 1 || dir === 2 ? 1 : -1;
  const L = fire ? 0.46 : 0.34, W = fire ? 0.19 : 0.17;
  const body = fire ? '#d0312d' : (police ? '#f2f2ee' : CAR_COLORS[colorIdx % CAR_COLORS.length]);
  const bx = alongX ? 0.5 - L / 2 : 0.5 - W / 2, by = alongX ? 0.5 - W / 2 : 0.5 - L / 2;
  const bw = alongX ? L : W, bd = alongX ? W : L;
  if (p.night) {
    const hx = alongX ? 0.5 + fwd * 0.42 : 0.5, hy = alongX ? 0.5 : 0.5 + fwd * 0.42;
    p.disc(hx, hy, 0.003, 0.17, 'rgba(255,236,170,0.28)');
  }
  p.disc(0.5 + SHADOW_DX * 0.08, 0.5 + SHADOW_DY * 0.08, 0.002, fire ? 0.22 : 0.17, 'rgba(0,0,0,0.18)');
  const lights = (cx, cy, z) => {
    const on = flash && p.night;
    p.box(cx - 0.035, cy - 0.035, z, 0.035, 0.07, 0.018, on ? '#ff5b4f' : '#c43a3a', { glow: on });
    p.box(cx, cy - 0.035, z, 0.035, 0.07, 0.018, on ? '#6f9bff' : '#2f5fd0', { glow: on });
    if (flash) p.disc(cx, cy, z + 0.04, 0.09, p.night ? 'rgba(140,170,255,0.35)' : 'rgba(255,80,60,0.25)');
  };
  if (fire) {
    p.box(bx, by, 0.03, bw, bd, 0.11, body);
    const cl = 0.13;
    const cx0 = alongX ? (fwd > 0 ? bx + bw - cl : bx) : bx, cy0 = alongX ? by : (fwd > 0 ? by + bd - cl : by);
    p.box(cx0, cy0, 0.14, alongX ? cl : bw, alongX ? bd : cl, 0.06, body, { top: '#e8e8e4' });
    const lx = alongX ? (fwd > 0 ? bx + 0.03 : bx + cl + 0.01) : bx + 0.05, ly = alongX ? by + 0.05 : (fwd > 0 ? by + 0.03 : by + cl + 0.01);
    p.box(lx, ly, 0.14, alongX ? bw - cl - 0.04 : bw - 0.1, alongX ? bd - 0.1 : bd - cl - 0.04, 0.025, '#d3d6d9');
    lights(cx0 + (alongX ? cl : bw) / 2, cy0 + (alongX ? bd : cl) / 2, 0.2);
  } else {
    p.box(bx, by, 0.03, bw, bd, 0.08, body);
    if (police) {
      p.wall('s', by + bd, bx, bx + bw, 0.055, 0.08, p.col('#2f5fa8', FACE_LEFT));
      p.wall('e', bx + bw, by, by + bd, 0.055, 0.08, p.col('#2f5fa8', FACE_RIGHT));
    }
    const cl = 0.18, cw = W - 0.03, back = -fwd * 0.03;
    const cx = alongX ? 0.5 - cl / 2 + back : 0.5 - cw / 2, cy = alongX ? 0.5 - cw / 2 : 0.5 - cl / 2 + back;
    p.box(cx, cy, 0.11, alongX ? cl : cw, alongX ? cw : cl, 0.06, '#33414f', { top: body });
    if (police) lights(0.5 + (alongX ? back : 0), 0.5 + (alongX ? 0 : back), 0.17);
  }
  if (p.night) {
    const front = fwd > 0 ? (alongX ? bx + bw : by + bd) : (alongX ? bx : by);
    const rear = fwd > 0 ? (alongX ? bx : by) : (alongX ? bx + bw : by + bd);
    // Only the +x / +y faces are visible, so lamps show on whichever end faces the camera.
    if (alongX) {
      if (fwd > 0) p.vquadR(front, by + 0.02, by + bd - 0.02, 0.06, 0.09, '#fff6cf');
      else p.vquadR(rear, by + 0.02, by + bd - 0.02, 0.06, 0.09, '#ff4a3a');
    } else if (fwd > 0) p.vquadL(front, bx + 0.02, bx + bw - 0.02, 0.06, 0.09, '#fff6cf');
    else p.vquadL(rear, bx + 0.02, bx + bw - 0.02, 0.06, 0.09, '#ff4a3a');
  }
}

// ---- Cache -----------------------------------------------------------------

class SpriteCache {
  constructor() { this.byBucket = new Map(); }

  get(key, bucket, size, height, paint, night, lights, seed, rot) {
    let entry = this.byBucket.get(bucket);
    if (!entry) { entry = { used: 0, map: new Map() }; this.byBucket.set(bucket, entry); }
    entry.used = performance.now();
    let s = entry.map.get(key);
    if (!s) {
      s = renderSprite(bucket, size, height, paint, night, lights, seed, rot);
      entry.map.set(key, s);
    }
    return s;
  }

  evict(now) {
    for (const [b, e] of this.byBucket) if (now - e.used > 5000) this.byBucket.delete(b);
  }

  clear() { this.byBucket.clear(); }
}

function renderSprite(B, size, height, paint, night, lights, seed, rot) {
  const padPx = Math.ceil(B * 0.14) + 2;
  const w = size * B + padPx * 2;
  const h = size * B / 2 + height * ZK * B + padPx * 2;
  const canvas = makeCanvas(w, h);
  const g = canvas.getContext('2d');
  const ax = padPx + size * B / 2, ay = padPx + height * ZK * B;
  g.lineJoin = 'round';
  paint(new SpritePainter(g, B, ax, ay, night, lights, seed, rot, size));
  return { canvas, ax, ay, B };
}

// Sprites are looked up by number, so that drawing a frame makes no key strings: buildings below
// 100000, trees and rocks from 100000, vehicles from 200000.
function buildingSprite(cache, b, bucket, night, rot) {
  const def = BUILDINGS[b.type], type = b.type;
  const vc = type === BT.RUINS ? b.variant & 3 : b.variant % def.variants, size = b.size || def.size;
  const lights = night && b.occ > 0;
  const key = (((type * 64 + vc) * 8 + size) * 4 + rot) * 3 + (night ? (lights ? 2 : 1) : 0);
  return cache.get(key, bucket, size, def.height, (p) => paintModel(p, type, vc, size), night, lights, type * 97 + vc, rot);
}

function decoSprite(cache, deco, bucket, night) {
  const paint = isTreeDeco(deco) ? (p) => drawTreeCluster(p, deco) : (p) => drawRocks(p, deco);
  return cache.get(100000 + deco * 2 + (night ? 1 : 0), bucket, 1, 1.05, paint, night, false, deco, 0);
}

const VEHICLE_KINDS = { car: 0, police: 1, fire: 2 };

function vehicleSprite(cache, kind, colorIdx, viewDir, bucket, night, flash) {
  const key = 200000 + ((VEHICLE_KINDS[kind] * 16 + colorIdx) * 4 + viewDir) * 4 + (night ? 2 : 0) + (flash ? 1 : 0);
  return cache.get(key, bucket, 1, 0.4, (p) => drawVehicle(p, kind, colorIdx, viewDir, flash), night, false, colorIdx, 0);
}

// Toolbar and inspector picture: the building painted at a fixed size from the default view.
function buildingIcon(type, px) {
  const def = BUILDINGS[type];
  const scale = [0, 0.95, 0.52, 0.36, 0.28][def.size];
  const vc = type === BT.OFFICE ? 1 : 0;
  const s = renderSprite(Math.round(px * scale), def.size, def.height, (p) => paintModel(p, type, vc, def.size), false, false, type, 0);
  return s.canvas;
}

function makeGlowSprite() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,226,150,0.95)');
  grad.addColorStop(0.35, 'rgba(255,200,110,0.35)');
  grad.addColorStop(1, 'rgba(255,190,100,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

function makeFlameSprite() {
  const c = makeCanvas(48, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(24, 46, 2, 24, 40, 30);
  grad.addColorStop(0, 'rgba(255,248,190,1)');
  grad.addColorStop(0.35, 'rgba(255,176,64,0.95)');
  grad.addColorStop(1, 'rgba(225,62,22,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(24, 2);
  g.bezierCurveTo(38, 22, 45, 36, 41, 48);
  g.bezierCurveTo(37, 61, 11, 61, 7, 48);
  g.bezierCurveTo(3, 36, 10, 22, 24, 2);
  g.fill();
  return c;
}

function makeNoRoadIcon() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.beginPath(); g.arc(32, 32, 29, 0, Math.PI * 2);
  g.fillStyle = '#ffffff'; g.fill();
  g.lineWidth = 5; g.strokeStyle = '#d93b30'; g.stroke();
  g.fillStyle = '#4b5058';
  g.fillRect(24, 12, 16, 40);
  g.fillStyle = '#ffffff';
  for (const y of [16, 28, 40]) g.fillRect(30.5, y, 3, 7);
  g.save();
  g.translate(32, 32); g.rotate(-Math.PI / 4);
  g.fillStyle = '#d93b30';
  g.fillRect(-27, -3.5, 54, 7);
  g.restore();
  return c;
}

function makeFireIcon() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.beginPath(); g.arc(32, 32, 29, 0, Math.PI * 2);
  g.fillStyle = '#ffffff'; g.fill();
  g.lineWidth = 5; g.strokeStyle = '#e0522b'; g.stroke();
  g.beginPath();
  g.moveTo(32, 11);
  g.bezierCurveTo(45, 24, 47, 35, 43, 43);
  g.bezierCurveTo(39, 53, 25, 53, 21, 44);
  g.bezierCurveTo(17, 35, 22, 27, 27, 21);
  g.bezierCurveTo(27, 29, 30, 31, 32, 29);
  g.bezierCurveTo(34, 23, 33, 17, 32, 11);
  g.closePath();
  g.fillStyle = '#f2682c';
  g.fill();
  g.beginPath();
  g.moveTo(32, 30);
  g.bezierCurveTo(39, 37, 39, 45, 32, 48);
  g.bezierCurveTo(25, 45, 26, 38, 32, 30);
  g.fillStyle = '#ffd24a';
  g.fill();
  return c;
}
