'use strict';
/* Procedural isometric art. Every sprite is painted with canvas paths into an
   offscreen canvas at a resolution "bucket" and cached; the renderer scales it
   to the current zoom. Night variants are painted separately so lit windows glow. */

const NIGHT_RGB = [12, 20, 48];
const NIGHT_MIX = 0.62;
const FACE_TOP = 1.04, FACE_LEFT = 0.9, FACE_RIGHT = 0.7;   // sun from the left
const SPRITE_BUCKETS = [16, 24, 32, 48, 64, 96, 128, 192, 256];
const SHADOW_DX = 0.3, SHADOW_DY = -0.45;                   // shadow offset per unit of height
const WINDOW_LIGHTS = ['#ffd77a', '#ffe7a3', '#ffc65c', '#fff0c2'];
const CAR_COLORS = ['#d64545', '#3f7fd6', '#f0f0ec', '#2e3238', '#e8b23a', '#4aa36c', '#8c5bb8', '#9aa3ad'];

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

class SpritePainter {
  constructor(g, B, ax, ay, night, lights, seed) {
    this.g = g; this.B = B; this.ax = ax; this.ay = ay;
    this.hw = B / 2; this.hq = B / 4; this.zk = ZK * B; this.S = 0.7071 * B;
    this.night = night; this.lights = lights; this.seed = seed | 0;
  }
  X(x, y) { return this.ax + (x - y) * this.hw; }
  Y(x, y, z) { return this.ay + (x + y) * this.hq - z * this.zk; }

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

  // pts: flat list of world coordinates [x, y, z, x, y, z, ...]
  poly(pts, fill) {
    const g = this.g;
    g.beginPath();
    g.moveTo(this.X(pts[0], pts[1]), this.Y(pts[0], pts[1], pts[2]));
    for (let i = 3; i < pts.length; i += 3) g.lineTo(this.X(pts[i], pts[i + 1]), this.Y(pts[i], pts[i + 1], pts[i + 2]));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  flat(x, y, z, w, d, fill) { this.poly([x, y, z, x + w, y, z, x + w, y + d, z, x, y + d, z], fill); }
  // Wall-aligned quads: 'L' faces lie in a plane y = Y (they span x), 'R' faces in x = X (span y).
  quadL(Y, a0, a1, z0, z1, fill) { this.poly([a0, Y, z0, a1, Y, z0, a1, Y, z1, a0, Y, z1], fill); }
  quadR(X, a0, a1, z0, z1, fill) { this.poly([X, a0, z0, X, a1, z0, X, a1, z1, X, a0, z1], fill); }

  box(x, y, z, w, d, h, hex, topHex) {
    this.quadL(y + d, x, x + w, z, z + h, this.col(hex, FACE_LEFT));
    this.quadR(x + w, y, y + d, z, z + h, this.col(hex, FACE_RIGHT));
    this.flat(x, y, z + h, w, d, this.col(topHex || hex, FACE_TOP));
  }

  // Grid of windows on a wall face. Night variants light a seeded share of them.
  windows(face, plane, a0, a1, z0, z1, cols, rows, opt) {
    opt = opt || {};
    const cw = (a1 - a0) / cols, rh = (z1 - z0) / rows;
    const fx = opt.fx || 0.55, fz = opt.fz || 0.55;
    const glass = opt.glass || '#7d9fb8';
    const salt = face === 'L' ? 11 : 23;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const m0 = a0 + c * cw + cw * (1 - fx) / 2, m1 = m0 + cw * fx;
        const n0 = z0 + r * rh + rh * (1 - fz) * 0.45, n1 = n0 + rh * fz;
        let fill;
        if (this.night) {
          const lit = this.lights && hash01(c * 13 + salt, r * 7 + 3, this.seed) < (opt.lit || 0.6);
          fill = lit ? WINDOW_LIGHTS[hashInt(c + salt, r, this.seed) & 3] : this.col(glass, 0.5);
        } else {
          const vary = 0.9 + hash01(c + salt, r, this.seed) * 0.2;
          fill = this.col(glass, (face === 'L' ? 1.0 : 0.8) * vary);
        }
        if (face === 'L') this.quadL(plane, m0, m1, n0, n1, fill);
        else this.quadR(plane, m0, m1, n0, n1, fill);
      }
    }
  }

  // Gable roof with the ridge along x; the gable end shows on the +x (right) side.
  gableX(x, y, z, w, d, rh, roofHex, wallHex, o) {
    const ym = y + d / 2;
    this.poly([x - o, y - o, z, x + w + o, y - o, z, x + w + o, ym, z + rh, x - o, ym, z + rh], this.col(roofHex, 0.72));
    this.poly([x + w, y, z, x + w, y + d, z, x + w, ym, z + rh], this.col(wallHex, FACE_RIGHT));
    this.poly([x - o, ym, z + rh, x + w + o, ym, z + rh, x + w + o, y + d + o, z, x - o, y + d + o, z], this.col(roofHex, 1.0));
    this.quadL(y + d + o, x - o, x + w + o, z - 0.025, z, this.col(roofHex, 0.6));
  }

  // Gable roof with the ridge along y; the gable end shows on the +y (left) side.
  gableY(x, y, z, w, d, rh, roofHex, wallHex, o) {
    const xm = x + w / 2;
    this.poly([x - o, y - o, z, xm, y - o, z + rh, xm, y + d + o, z + rh, x - o, y + d + o, z], this.col(roofHex, 0.95));
    this.poly([x, y + d, z, x + w, y + d, z, xm, y + d, z + rh], this.col(wallHex, FACE_LEFT));
    this.poly([xm, y - o, z + rh, x + w + o, y - o, z, x + w + o, y + d + o, z, xm, y + d + o, z + rh], this.col(roofHex, 0.74));
    this.quadR(x + w + o, y - o, y + d + o, z - 0.025, z, this.col(roofHex, 0.5));
  }

  hipRoof(x, y, z, w, d, rh, hex, o) {
    const cx = x + w / 2, cy = y + d / 2, t = z + rh;
    const x0 = x - o, x1 = x + w + o, y0 = y - o, y1 = y + d + o;
    this.poly([x0, y0, z, x1, y0, z, cx, cy, t], this.col(hex, 0.8));
    this.poly([x0, y0, z, cx, cy, t, x0, y1, z], this.col(hex, 0.88));
    this.poly([x1, y0, z, x1, y1, z, cx, cy, t], this.col(hex, 0.72));
    this.poly([x0, y1, z, x1, y1, z, cx, cy, t], this.col(hex, 1.0));
  }

  // Vertical cylinder; bands of another colour can be painted with cap=false.
  cylinder(cx, cy, z0, z1, r, hex, cap) {
    const g = this.g;
    const sx = this.X(cx, cy), yb = this.Y(cx, cy, z0), yt = this.Y(cx, cy, z1);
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

  // Ellipse lying on a horizontal plane (a world-space circle of radius r).
  disc(cx, cy, z, r, fill) {
    const g = this.g;
    g.beginPath();
    g.ellipse(this.X(cx, cy), this.Y(cx, cy, z), r * this.S, r * this.S / 2, 0, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }

  dome(cx, cy, z, r, hex) {
    const g = this.g;
    const sx = this.X(cx, cy), sy = this.Y(cx, cy, z), R = r * this.S;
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
    const g = this.g;
    const sx = this.X(cx, cy), sy = this.Y(cx, cy, z), R = r * this.S;
    const grad = g.createRadialGradient(sx - R * 0.35, sy - R * 0.4, R * 0.15, sx, sy, R * 1.05);
    grad.addColorStop(0, this.col(hex, 1.22));
    grad.addColorStop(0.6, this.col(hex, 1.0));
    grad.addColorStop(1, this.col(hex, 0.7));
    g.beginPath();
    g.arc(sx, sy, R, 0, Math.PI * 2);
    g.fillStyle = grad;
    g.fill();
  }

  shadowDisc(cx, cy, r, h) {
    this.disc(cx + SHADOW_DX * h * 0.6, cy + SHADOW_DY * h * 0.6, 0.002, r, 'rgba(20,35,25,0.22)');
  }

  // A single tree standing at world (x, y). kind: 0 pine, 1 broadleaf, 2 autumn, 3 birch.
  tree(x, y, kind, s, salt) {
    const g = this.g;
    const sx = this.X(x, y), sy = this.Y(x, y, 0);
    if (kind === 0) {
      const trunkH = 0.1 * s;
      g.fillStyle = this.col('#6b4a2f');
      g.fillRect(sx - 0.016 * this.B, sy - trunkH * this.zk, 0.032 * this.B, trunkH * this.zk);
      const tiers = 3;
      for (let k = 0; k < tiers; k++) {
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
    let palette;
    if (kind === 2) palette = [['#d98b3a', '#e3b64a', '#c4553a'][hashInt(salt, 3, 9) % 3]];
    else if (birch) palette = ['#8cc56a'];
    else palette = [['#4f9a45', '#5aa64a', '#478f40'][hashInt(salt, 5, 9) % 3]];
    const hex = palette[0];
    const r = (birch ? 0.13 : 0.17) * s, cz = trunkH + r * 0.9;
    this.blob(x + 0.05 * s, y - 0.02 * s, cz - r * 0.15, r * 0.75, hex);
    this.blob(x - 0.05 * s, y + 0.04 * s, cz - r * 0.2, r * 0.8, hex);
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

// Massing boxes [x, y, w, d, h] per building, local to its origin. Used for
// shadows and for picking buildings under the cursor.
function buildingMassing(type, vc) {
  switch (type) {
    case BT.HOUSE: { const d = houseDims(vc); return [[d.x, d.y, d.w, d.d, 0.56]]; }
    case BT.APARTMENT: return [[0.12, 0.12, 0.76, 0.76, apartmentHeight(vc) + 0.1]];
    case BT.SHOP: return [[0.16, 0.16, 0.68, 0.68, shopHeight(vc) + 0.12]];
    case BT.OFFICE: return [[0.12, 0.12, 1.76, 1.76, 0.32], [0.3, 0.3, 1.4, 1.4, 0.32 + OFFICE_H[vc] + 0.25]];
    case BT.FACTORY: return [[0.15, 0.3, 1.2, 1.45, 0.78], [1.52, 0.22, 0.2, 0.2, 2.3], [1.42, 1.08, 0.44, 0.7, 0.42]];
    case BT.PARK: return [];
    case BT.TOWNHALL: return [[0.3, 0.3, 1.4, 1.05, 0.81], [0.72, 0.5, 0.56, 0.56, 1.62]];
  }
  return [];
}

// Shadow polygons per building variant (local coordinates), computed once.
const shadowShapeCache = new Map();
function buildingShadowShapes(type, vc) {
  const key = type * 64 + vc;
  let shapes = shadowShapeCache.get(key);
  if (!shapes) {
    shapes = buildingMassing(type, vc).map(([bx, by, bw, bd, bh]) => {
      const sx = SHADOW_DX * bh, sy = SHADOW_DY * bh;
      return convexHull([
        [bx, by], [bx + bw, by], [bx + bw, by + bd], [bx, by + bd],
        [bx + sx, by + sy], [bx + bw + sx, by + sy], [bx + bw + sx, by + bd + sy], [bx + sx, by + bd + sy],
      ]);
    });
    shadowShapeCache.set(key, shapes);
  }
  return shapes;
}

function buildingTop(type, vc) {
  const boxes = buildingMassing(type, vc);
  return boxes.length ? Math.max(...boxes.map(m => m[4])) : 0.3;
}

function drawHouse(p, vc) {
  const { x, y, w, d } = houseDims(vc);
  const wallH = 0.36, rh = 0.27, o = 0.05;
  const wall = HOUSE_WALLS[vc], roof = HOUSE_ROOFS[vc];
  const doorA = x + w * (vc % 3 === 0 ? 0.3 : 0.66);
  p.flat(doorA - 0.06, y + d, 0.004, 0.12, 1 - (y + d) - 0.02, p.col('#d8d0bf'));
  p.box(x, y, 0, w, d, wallH, wall);
  p.quadL(y + d, doorA - 0.05, doorA + 0.05, 0, 0.21, p.col('#6b4a33', FACE_LEFT));
  const winA = doorA < x + w / 2 ? x + w * 0.72 : x + w * 0.3;
  p.windows('L', y + d, winA - 0.08, winA + 0.08, 0.1, 0.3, 1, 1, { fx: 0.8, fz: 0.75 });
  p.windows('R', x + w, y + 0.06, y + d - 0.06, 0.1, 0.3, 2, 1, { fx: 0.5, fz: 0.75 });
  if (vc % 2 === 0) p.gableX(x, y, wallH, w, d, rh, roof, wall, o);
  else p.gableY(x, y, wallH, w, d, rh, roof, wall, o);
  if (vc === 1 || vc === 3 || vc === 4) {
    const cx = vc % 2 === 0 ? x + w * 0.75 : x + 0.12, cy = vc % 2 === 0 ? y + 0.12 : y + d * 0.25;
    p.box(cx, cy, wallH + 0.05, 0.07, 0.07, rh + 0.06, '#8a5a48');
  }
  if (vc === 2 || vc === 5) {
    // Garage annex in front of the right-hand wall.
    p.box(x + w, y + d - 0.34, 0, 0.16, 0.34, 0.26, wall);
    p.quadL(y + d, x + w + 0.02, x + w + 0.14, 0, 0.2, p.col('#a9a49a', FACE_LEFT));
  }
}

function drawApartment(p, vc) {
  const wall = APT_WALLS[vc], floors = APT_FLOORS[vc];
  const H = apartmentHeight(vc), x = 0.12, y = 0.12, w = 0.76;
  p.flat(0.05, 0.05, 0.003, 0.9, 0.9, p.col('#cdc8bd'));
  p.box(x, y, 0, w, w, H, wall);
  p.quadL(y + w, x, x + w, 0, 0.32, p.col(wall, FACE_LEFT * 0.8));
  p.quadR(x + w, y, y + w, 0, 0.32, p.col(wall, FACE_RIGHT * 0.8));
  p.windows('L', y + w, x + 0.04, x + w - 0.04, 0.32, H - 0.06, 3, floors, { lit: 0.62 });
  p.windows('R', x + w, y + 0.04, y + w - 0.04, 0.32, H - 0.06, 3, floors, { lit: 0.55 });
  p.windows('R', x + w, y + 0.06, y + w - 0.06, 0.04, 0.28, 3, 1, { glass: '#8fb0c4', fx: 0.7, fz: 0.75 });
  p.quadL(y + w, x + w * 0.4, x + w * 0.6, 0, 0.24, p.col('#4d3a2c', FACE_LEFT));
  p.box(x + w * 0.36, y + w, 0.24, w * 0.28, 0.06, 0.03, '#77706a');
  if (vc % 2 === 1) {
    for (let f = 1; f < floors; f++) {
      const z = 0.32 + f * FLOOR_H;
      for (const a of [x + 0.08, x + w - 0.24]) p.box(a, y + w, z - 0.02, 0.16, 0.06, 0.025, '#e9e6df');
    }
  }
  p.flat(x + 0.04, y + 0.04, H, w - 0.08, w - 0.08, p.col(wall, 0.62));
  p.box(x + 0.12, y + 0.14, H, 0.2, 0.18, 0.12, '#b8b4ad');
  if (vc >= 2) p.cylinder(x + w - 0.2, y + 0.22, H, H + 0.16, 0.07, '#8c7b6a');
}

function drawShop(p, vc) {
  const wall = SHOP_WALLS[vc], aw = SHOP_AWNINGS[vc];
  const H = shopHeight(vc), x = 0.16, y = 0.16, w = 0.68;
  const glass = '#9cc3d6';
  p.flat(0.04, 0.04, 0.003, 0.92, 0.92, p.col('#d3cdc1'));
  p.box(x, y, 0, w, w, H, wall);
  p.windows('L', y + w, x + 0.04, x + w * 0.42, 0.04, 0.32, 1, 1, { glass, fx: 0.9, fz: 0.85, lit: 0.9 });
  p.windows('L', y + w, x + w * 0.6, x + w - 0.04, 0.04, 0.32, 1, 1, { glass, fx: 0.9, fz: 0.85, lit: 0.9 });
  p.quadL(y + w, x + w * 0.44, x + w * 0.58, 0, 0.26, p.col('#5b4636', FACE_LEFT));
  p.windows('R', x + w, y + 0.04, y + w - 0.04, 0.04, 0.32, 2, 1, { glass, fx: 0.85, fz: 0.85, lit: 0.9 });
  if (H > 0.5) {
    p.windows('L', y + w, x + 0.04, x + w - 0.04, 0.44, H - 0.04, 3, 1, { fx: 0.5, fz: 0.7 });
    p.windows('R', x + w, y + 0.04, y + w - 0.04, 0.44, H - 0.04, 3, 1, { fx: 0.5, fz: 0.7 });
  }
  // Striped awnings over both shop fronts.
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    const a0 = x + 0.03 + (w - 0.06) * i / stripes, a1 = x + 0.03 + (w - 0.06) * (i + 1) / stripes;
    const c = i % 2 === 0 ? aw : '#f7f3ea';
    p.poly([a0, y + w, 0.39, a1, y + w, 0.39, a1, y + w + 0.12, 0.31, a0, y + w + 0.12, 0.31], p.col(c, 1.0));
    p.quadL(y + w + 0.12, a0, a1, 0.27, 0.31, p.col(c, FACE_LEFT));
    p.poly([x + w, a0, 0.39, x + w, a1, 0.39, x + w + 0.12, a1, 0.31, x + w + 0.12, a0, 0.31], p.col(c, 0.82));
    p.quadR(x + w + 0.12, a0, a1, 0.27, 0.31, p.col(c, FACE_RIGHT));
  }
  p.flat(x + 0.04, y + 0.04, H, w - 0.08, w - 0.08, p.col(wall, 0.66));
  p.box(x + 0.1, y + 0.12, H, 0.16, 0.14, 0.08, '#b9b6ae');
  p.box(x + 0.18, y + w - 0.06, H, w - 0.36, 0.04, 0.14, aw);
  p.quadL(y + w - 0.02, x + 0.24, x + w - 0.24, H + 0.05, H + 0.09, p.night ? '#fff3cf' : p.col('#ffffff', 0.95));
}

function drawOffice(p, vc) {
  const glass = OFFICE_GLASS[vc], H = OFFICE_H[vc];
  const g = p.g;
  p.flat(0.04, 0.04, 0.003, 1.92, 1.92, p.col('#cfcac0'));
  p.box(0.12, 0.12, 0, 1.76, 1.76, 0.32, '#c9ccd0');
  p.windows('L', 1.88, 0.2, 1.8, 0.04, 0.27, 6, 1, { glass: '#6f93ab', fx: 0.82, fz: 0.85, lit: 0.85 });
  p.windows('R', 1.88, 0.2, 1.8, 0.04, 0.27, 6, 1, { glass: '#6f93ab', fx: 0.82, fz: 0.85, lit: 0.85 });
  const t0 = 0.3, tw = 1.4, z0 = 0.32, z1 = z0 + H;
  // Glass faces with a vertical sheen.
  const faceGrad = (f, xa, ya, xb, yb) => {
    const gr = g.createLinearGradient(0, p.Y(xa, ya, z1), 0, p.Y(xb, yb, z0));
    gr.addColorStop(0, p.col(glass, 1.35 * f));
    gr.addColorStop(0.45, p.col(glass, 1.0 * f));
    gr.addColorStop(1, p.col(glass, 0.78 * f));
    return gr;
  };
  p.quadL(t0 + tw, t0, t0 + tw, z0, z1, faceGrad(FACE_LEFT + 0.08, t0, t0 + tw, t0 + tw, t0 + tw));
  p.quadR(t0 + tw, t0, t0 + tw, z0, z1, faceGrad(FACE_RIGHT, t0 + tw, t0, t0 + tw, t0 + tw));
  p.flat(t0, t0, z1, tw, tw, p.col('#b7bcc2', FACE_TOP));
  const floors = Math.round(H / FLOOR_H);
  if (p.night) {
    p.windows('L', t0 + tw, t0 + 0.02, t0 + tw - 0.02, z0, z1, 7, floors, { glass, fx: 0.86, fz: 0.62, lit: 0.45 });
    p.windows('R', t0 + tw, t0 + 0.02, t0 + tw - 0.02, z0, z1, 7, floors, { glass, fx: 0.86, fz: 0.62, lit: 0.4 });
  }
  // Mullions and floor lines.
  g.lineWidth = Math.max(0.6, p.B / 110);
  g.strokeStyle = p.rgba('#e8f1f5', p.night ? 0.18 : 0.35);
  g.beginPath();
  for (let i = 1; i < 7; i++) {
    const a = t0 + tw * i / 7;
    g.moveTo(p.X(a, t0 + tw), p.Y(a, t0 + tw, z0)); g.lineTo(p.X(a, t0 + tw), p.Y(a, t0 + tw, z1));
    g.moveTo(p.X(t0 + tw, a), p.Y(t0 + tw, a, z0)); g.lineTo(p.X(t0 + tw, a), p.Y(t0 + tw, a, z1));
  }
  for (let f = 1; f < floors; f++) {
    const z = z0 + f * H / floors;
    g.moveTo(p.X(t0, t0 + tw), p.Y(t0, t0 + tw, z)); g.lineTo(p.X(t0 + tw, t0 + tw), p.Y(t0 + tw, t0 + tw, z));
    g.lineTo(p.X(t0 + tw, t0), p.Y(t0 + tw, t0, z));
  }
  g.stroke();
  // Crowns.
  if (vc === 0) {
    p.box(0.55, 0.55, z1, 0.9, 0.9, 0.22, '#aeb4bb');
    g.strokeStyle = p.col('#6d7279');
    g.lineWidth = Math.max(1, p.B / 64);
    g.beginPath(); g.moveTo(p.X(1, 1), p.Y(1, 1, z1 + 0.22)); g.lineTo(p.X(1, 1), p.Y(1, 1, z1 + 0.95)); g.stroke();
    if (p.night) p.disc(1, 1, z1 + 0.95, 0.03, '#ff5a4a');
  } else if (vc === 1) {
    p.disc(0.95, 0.95, z1 + 0.002, 0.42, p.col('#5d6670'));
    p.disc(0.95, 0.95, z1 + 0.003, 0.36, p.col('#6f7984'));
    g.strokeStyle = p.col('#f2f2f2');
    g.lineWidth = Math.max(1, p.B / 50);
    g.beginPath();
    g.moveTo(p.X(0.85, 0.85), p.Y(0.85, 0.85, z1)); g.lineTo(p.X(1.05, 0.85), p.Y(1.05, 0.85, z1));
    g.moveTo(p.X(0.85, 1.05), p.Y(0.85, 1.05, z1)); g.lineTo(p.X(1.05, 1.05), p.Y(1.05, 1.05, z1));
    g.moveTo(p.X(0.95, 0.85), p.Y(0.95, 0.85, z1)); g.lineTo(p.X(0.95, 1.05), p.Y(0.95, 1.05, z1));
    g.stroke();
    p.box(1.38, 0.4, z1, 0.22, 0.3, 0.14, '#9aa0a7');
  } else if (vc === 2) {
    p.box(0.45, 0.45, z1, 1.1, 1.1, 0.5, glass);
    p.box(0.7, 0.7, z1 + 0.5, 0.6, 0.6, 0.35, glass);
  } else {
    p.hipRoof(t0, t0, z1, tw, tw, 0.55, glass, 0);
  }
}

function drawFactory(p, vc) {
  const wall = FACTORY_WALLS[vc];
  p.flat(0.04, 0.04, 0.003, 1.92, 1.92, p.col('#bdb8ae'));
  // Painted loading bay markings.
  p.flat(1.42, 0.55, 0.006, 0.44, 0.04, p.col('#e8c547'));
  const x = 0.15, y = 0.3, w = 1.2, d = 1.45, h = 0.55;
  p.box(x, y, 0, w, d, h, wall);
  p.quadL(y + d, x + 0.12, x + 0.5, 0, 0.4, p.col('#7d8187', FACE_LEFT));
  p.quadL(y + d, x + 0.66, x + 1.04, 0, 0.4, p.col('#7d8187', FACE_LEFT));
  p.windows('R', x + w, y + 0.06, y + d - 0.06, 0.3, 0.5, 6, 1, { fx: 0.7, fz: 0.6, lit: 0.8 });
  // Sawtooth roof: four teeth rising toward +y with glazed vertical faces.
  const teeth = 4, td = d / teeth, th = 0.22, roof = '#7d8591';
  for (let k = 0; k < teeth; k++) {
    const ya = y + k * td, yb = ya + td;
    p.poly([x, ya, h, x + w, ya, h, x + w, yb, h + th, x, yb, h + th], p.col(roof, 0.95));
    p.poly([x + w, ya, h, x + w, yb, h, x + w, yb, h + th], p.col(wall, FACE_RIGHT));
    const glassCol = p.night && p.lights ? '#ffd98a' : p.col('#9fc4d8', FACE_LEFT);
    p.quadL(yb, x, x + w, h, h + th, glassCol);
  }
  // Chimney with warning bands, then tanks and the office annex.
  p.cylinder(1.62, 0.32, 0, 2.3, 0.1, '#b9b2a8');
  p.cylinder(1.62, 0.32, 1.85, 1.98, 0.1, '#c8483e', false);
  p.cylinder(1.62, 0.32, 2.12, 2.24, 0.1, '#c8483e', false);
  p.disc(1.62, 0.32, 2.3, 0.07, p.col('#3b3734'));
  if (vc !== 0) {
    p.cylinder(1.62, 0.78, 0, 0.5, 0.17, vc === 1 ? '#d8d6d0' : '#9db3a5');
  } else {
    p.box(1.48, 0.62, 0, 0.3, 0.3, 0.22, '#a6815c');
    p.box(1.52, 0.66, 0.22, 0.22, 0.22, 0.16, '#b08b64');
  }
  p.box(1.42, 1.08, 0, 0.44, 0.7, 0.42, '#e3ddd2');
  p.windows('L', 1.78, 1.46, 1.84, 0.14, 0.36, 2, 1, { fx: 0.7, fz: 0.7 });
  p.windows('R', 1.86, 1.12, 1.74, 0.14, 0.36, 3, 1, { fx: 0.6, fz: 0.7 });
  p.flat(1.44, 1.1, 0.42, 0.4, 0.66, p.col('#a9a49a'));
}

// Chimney top for smoke particles, local to the factory origin.
const FACTORY_SMOKE = [1.62, 0.32, 2.35];

function drawPark(p, vc) {
  p.box(0.04, 0.04, 0, 0.92, 0.92, 0.025, '#7cc768', '#86d070');
  const path = p.col('#e6d8b4');
  const z = 0.027;
  const items = [];
  if (vc === 0) {
    p.flat(0.44, 0.04, z, 0.12, 0.92, path);
    p.flat(0.04, 0.44, z, 0.92, 0.12, path);
    items.push(['tree', 0.24, 0.24, 1, 0.8], ['tree', 0.76, 0.74, 1, 0.75], ['tree', 0.25, 0.76, 0, 0.7],
      ['bench', 0.62, 0.32], ['flowers', 0.74, 0.24]);
  } else if (vc === 1) {
    p.disc(0.5, 0.5, z, 0.36, path);
    p.disc(0.5, 0.5, z + 0.001, 0.25, p.col('#86d070'));
    p.flat(0.46, 0.84, z, 0.08, 0.12, path);
    items.push(['fountain', 0.5, 0.5], ['tree', 0.16, 0.18, 2, 0.65], ['tree', 0.84, 0.2, 1, 0.7],
      ['tree', 0.18, 0.84, 1, 0.65], ['flowers', 0.84, 0.8]);
  } else if (vc === 2) {
    p.poly([0.04, 0.3, z, 0.3, 0.04, z, 0.96, 0.7, z, 0.7, 0.96, z], path);
    items.push(['tree', 0.2, 0.75, 0, 0.75], ['tree', 0.32, 0.88, 0, 0.6], ['tree', 0.78, 0.2, 1, 0.85],
      ['bench', 0.42, 0.66], ['flowers', 0.66, 0.4], ['lamp', 0.56, 0.58]);
  } else {
    p.disc(0.55, 0.52, z, 0.3, p.col('#5f9e86'));
    p.disc(0.55, 0.52, z + 0.001, 0.25, p.col('#5bb4cf'));
    p.disc(0.5, 0.46, z + 0.002, 0.08, p.rgba('#ffffff', 0.25));
    items.push(['tree', 0.16, 0.2, 1, 0.8], ['tree', 0.84, 0.86, 3, 0.75], ['tree', 0.17, 0.82, 2, 0.6],
      ['bench', 0.8, 0.22], ['flowers', 0.28, 0.5]);
  }
  items.sort((a, b) => (a[1] + a[2]) - (b[1] + b[2]));
  for (const it of items) {
    if (it[0] === 'tree') p.shadowDisc(it[1], it[2], 0.12 * it[4], 0.7 * it[4]);
  }
  for (const it of items) {
    const [kind, x, y] = it;
    if (kind === 'tree') p.tree(x, y, it[3], it[4], Math.round(x * 100 + y * 7));
    else if (kind === 'bench') {
      p.box(x - 0.08, y - 0.025, z + 0.03, 0.16, 0.05, 0.02, '#8a5d3b');
      p.box(x - 0.08, y - 0.03, z + 0.05, 0.16, 0.012, 0.05, '#8a5d3b');
    } else if (kind === 'flowers') {
      const cols = ['#e5484d', '#f4c542', '#e98ad0', '#9a6be0', '#ffffff'];
      for (let i = 0; i < 9; i++) {
        const fx = x + (hash01(i, 1, vc) - 0.5) * 0.18, fy = y + (hash01(i, 2, vc) - 0.5) * 0.18;
        p.disc(fx, fy, z + 0.02, 0.025, p.col(cols[i % cols.length]));
      }
    } else if (kind === 'fountain') {
      p.cylinder(x, y, z, z + 0.07, 0.17, '#cfc8bb');
      p.disc(x, y, z + 0.071, 0.14, p.col('#6cc3dd'));
      p.cylinder(x, y, z + 0.07, z + 0.2, 0.025, '#d9d3c7');
      p.disc(x, y, z + 0.21, 0.05, p.rgba('#e6f7ff', 0.85));
    } else if (kind === 'lamp') {
      const g = p.g;
      g.strokeStyle = p.col('#3b3f45');
      g.lineWidth = Math.max(1, p.B / 90);
      g.beginPath(); g.moveTo(p.X(x, y), p.Y(x, y, z)); g.lineTo(p.X(x, y), p.Y(x, y, z + 0.3)); g.stroke();
      p.disc(x, y, z + 0.3, 0.025, p.night ? '#fff1b8' : p.col('#f1f1ea'));
    }
  }
}

function drawTownHall(p) {
  const stone = '#efe8da', trim = '#e2d9c8';
  p.flat(0.04, 0.04, 0.003, 1.92, 1.92, p.col('#ddd5c5'));
  p.flat(0.12, 0.12, 0.005, 1.76, 1.76, p.col('#e7e0d2'));
  p.box(0.3, 0.3, 0, 1.4, 1.05, 0.75, stone);
  p.windows('R', 1.7, 0.36, 1.3, 0.14, 0.62, 4, 1, { fx: 0.45, fz: 0.85, lit: 0.8 });
  p.windows('L', 1.35, 0.34, 0.5, 0.14, 0.62, 1, 1, { fx: 0.6, fz: 0.85, lit: 0.8 });
  p.windows('L', 1.35, 1.5, 1.66, 0.14, 0.62, 1, 1, { fx: 0.6, fz: 0.85, lit: 0.8 });
  p.box(0.27, 0.27, 0.75, 1.46, 1.11, 0.06, trim);
  // Drum and dome.
  p.cylinder(1.0, 0.82, 0.81, 1.1, 0.3, stone);
  p.dome(1.0, 0.82, 1.1, 0.33, '#8fbfa9');
  p.cylinder(1.0, 0.82, 1.42, 1.52, 0.05, '#e9e2d4');
  p.disc(1.0, 0.82, 1.52, 0.05, p.col('#c9a24d'));
  // Portico: floor, steps, door, columns, pediment.
  p.box(0.5, 1.35, 0, 1.0, 0.27, 0.12, trim);
  p.box(0.55, 1.62, 0, 0.9, 0.22, 0.04, trim);
  p.box(0.55, 1.62, 0.04, 0.9, 0.15, 0.04, trim);
  p.box(0.55, 1.62, 0.08, 0.9, 0.07, 0.04, trim);
  p.quadL(1.35, 0.9, 1.1, 0.12, 0.5, p.col('#6b4d36', FACE_LEFT));
  for (let i = 0; i < 6; i++) {
    const cx = 0.56 + i * 0.172;
    p.box(cx, 1.53, 0.12, 0.05, 0.05, 0.5, '#f7f2e8');
  }
  p.box(0.5, 1.35, 0.62, 1.0, 0.27, 0.1, trim);
  p.gableY(0.5, 1.35, 0.72, 1.0, 0.27, 0.22, '#d8cfbe', '#f3ede1', 0.02);
  // Flag and planters.
  const g = p.g;
  g.strokeStyle = p.col('#5c6168');
  g.lineWidth = Math.max(1, p.B / 100);
  g.beginPath(); g.moveTo(p.X(1.72, 1.78), p.Y(1.72, 1.78, 0)); g.lineTo(p.X(1.72, 1.78), p.Y(1.72, 1.78, 1.1)); g.stroke();
  p.poly([1.72, 1.78, 1.1, 1.72, 1.48, 1.06, 1.72, 1.48, 0.92, 1.72, 1.78, 0.96], p.col('#2f6fbf'));
  for (const [tx, ty] of [[0.2, 1.75], [1.82, 0.22], [0.2, 0.22]]) {
    p.box(tx - 0.07, ty - 0.07, 0, 0.14, 0.14, 0.06, '#b5ab98');
    p.tree(tx, ty, 1, 0.55, Math.round(tx * 31 + ty * 17));
  }
}

const BUILDING_ART = {
  [BT.HOUSE]: drawHouse,
  [BT.APARTMENT]: drawApartment,
  [BT.SHOP]: drawShop,
  [BT.OFFICE]: drawOffice,
  [BT.FACTORY]: drawFactory,
  [BT.PARK]: drawPark,
  [BT.TOWNHALL]: drawTownHall,
};

// ---- Trees, rocks, cars --------------------------------------------------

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

// Car centred at (0.5, 0.5). dir: 0 N (-y), 1 E (+x), 2 S (+y), 3 W (-x).
function drawCar(p, colorIdx, dir) {
  const body = CAR_COLORS[colorIdx % CAR_COLORS.length];
  const alongX = dir === 1 || dir === 3;
  const L = 0.34, W = 0.17;
  const bx = alongX ? 0.5 - L / 2 : 0.5 - W / 2, by = alongX ? 0.5 - W / 2 : 0.5 - L / 2;
  const bw = alongX ? L : W, bd = alongX ? W : L;
  const fwd = dir === 1 || dir === 2 ? 1 : -1;
  if (p.night) {
    // Headlight pool on the road ahead.
    const hx = alongX ? 0.5 + fwd * 0.42 : 0.5, hy = alongX ? 0.5 : 0.5 + fwd * 0.42;
    p.disc(hx, hy, 0.003, 0.17, 'rgba(255,236,170,0.28)');
  }
  p.disc(0.5 + SHADOW_DX * 0.08, 0.5 + SHADOW_DY * 0.08, 0.002, 0.17, 'rgba(0,0,0,0.18)');
  p.box(bx, by, 0.03, bw, bd, 0.08, body);
  const cl = 0.18, cw = W - 0.03, back = -fwd * 0.03;
  const cx = alongX ? 0.5 - cl / 2 + back : 0.5 - cw / 2, cy = alongX ? 0.5 - cw / 2 : 0.5 - cl / 2 + back;
  p.box(cx, cy, 0.11, alongX ? cl : cw, alongX ? cw : cl, 0.06, '#33414f', body);
  if (p.night) {
    const front = fwd > 0 ? (alongX ? bx + bw : by + bd) : (alongX ? bx : by);
    const rear = fwd > 0 ? (alongX ? bx : by) : (alongX ? bx + bw : by + bd);
    // Only the +x / +y faces are visible, so lamps show on whichever end faces the camera.
    if (alongX) {
      if (fwd > 0) p.quadR(front, by + 0.02, by + bd - 0.02, 0.06, 0.09, '#fff6cf');
      else p.quadR(rear, by + 0.02, by + bd - 0.02, 0.06, 0.09, '#ff4a3a');
    } else if (fwd > 0) p.quadL(front, bx + 0.02, bx + bw - 0.02, 0.06, 0.09, '#fff6cf');
    else p.quadL(rear, bx + 0.02, bx + bw - 0.02, 0.06, 0.09, '#ff4a3a');
  }
}

// ---- Cache -----------------------------------------------------------------

class SpriteCache {
  constructor() { this.byBucket = new Map(); }

  get(key, bucket, size, height, paint, night, lights, seed) {
    let entry = this.byBucket.get(bucket);
    if (!entry) { entry = { used: 0, map: new Map() }; this.byBucket.set(bucket, entry); }
    entry.used = performance.now();
    let s = entry.map.get(key);
    if (!s) {
      s = renderSprite(bucket, size, height, paint, night, lights, seed);
      entry.map.set(key, s);
    }
    return s;
  }

  evict(now) {
    for (const [b, e] of this.byBucket) if (now - e.used > 5000) this.byBucket.delete(b);
  }

  clear() { this.byBucket.clear(); }
}

function renderSprite(B, size, height, paint, night, lights, seed) {
  const pad = Math.ceil(B * 0.14) + 2;
  const w = size * B + pad * 2;
  const h = size * B / 2 + height * ZK * B + pad * 2;
  const canvas = makeCanvas(w, h);
  const g = canvas.getContext('2d');
  const ax = pad + size * B / 2, ay = pad + height * ZK * B;
  g.lineJoin = 'round';
  paint(new SpritePainter(g, B, ax, ay, night, lights, seed));
  return { canvas, ax, ay, B };
}

function buildingSprite(cache, b, bucket, night) {
  const def = BUILDINGS[b.type];
  const vc = b.variant % def.variants;
  const lights = night && b.occ > 0;
  const key = 'b' + b.type + '_' + vc + (night ? (lights ? 'L' : 'D') : '');
  return cache.get(key, bucket, def.size, def.height, (p) => BUILDING_ART[b.type](p, vc), night, lights, b.type * 97 + vc);
}

function decoSprite(cache, deco, bucket, night) {
  const key = 'd' + deco + (night ? 'n' : '');
  const paint = isTreeDeco(deco) ? (p) => drawTreeCluster(p, deco) : (p) => drawRocks(p, deco);
  return cache.get(key, bucket, 1, 1.05, paint, night, false, deco);
}

function carSprite(cache, colorIdx, dir, bucket, night) {
  const key = 'c' + colorIdx + '_' + dir + (night ? 'n' : '');
  return cache.get(key, bucket, 1, 0.3, (p) => drawCar(p, colorIdx, dir), night, false, colorIdx);
}

// Icon used in the toolbar: the building painted at a fixed size.
function buildingIcon(type, px) {
  const def = BUILDINGS[type];
  const B = Math.round(px * (def.size === 1 ? 0.95 : 0.52));
  const s = renderSprite(B, def.size, def.height, (p) => BUILDING_ART[type](p, (type === BT.OFFICE ? 1 : 0)), false, false, type);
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
