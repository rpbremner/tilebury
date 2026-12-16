'use strict';
/* Shared helpers: maths, seeded randomness, value noise, colours, geometry, encoding. */

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Deterministic PRNG (mulberry32). Returns floats in [0, 1).
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stateless integer hash of (x, y, seed).
function hashInt(x, y, seed) {
  let h = (seed | 0) ^ Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}
function hash01(x, y, seed) { return hashInt(x, y, seed) / 4294967296; }

// 2D value noise with quintic interpolation; output in [0, 1].
function makeNoise(seed) {
  return function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = hash01(xi, yi, seed), b = hash01(xi + 1, yi, seed);
    const c = hash01(xi, yi + 1, seed), d = hash01(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
}

function fbm(noise, x, y, octaves) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * freq + i * 17.3, y * freq - i * 9.1);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

// Colours are handled as [r, g, b] arrays; config uses hex strings.
const rgbCacheByHex = new Map();
function hexRgb(hex) {
  let c = rgbCacheByHex.get(hex);
  if (!c) {
    const v = parseInt(hex.slice(1), 16);
    c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    rgbCacheByHex.set(hex, c);
  }
  return c;
}
function rgbCss(c, a) {
  const r = Math.round(clamp(c[0], 0, 255)), g = Math.round(clamp(c[1], 0, 255)), b = Math.round(clamp(c[2], 0, 255));
  return (a === undefined || a >= 1) ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}
function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function scaleRgb(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }

function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }
function fmtMoney(n) {
  const s = Math.round(Math.abs(n)).toLocaleString('en-US');
  return (n < 0 ? '-$' : '$') + s;
}

// Geometry: convex hull (monotone chain) and point-in-polygon, on [x, y] pairs.
function convexHull(points) {
  const p = points.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}
function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Compact binary <-> base64 for save files.
function bytesToB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// View rotation in quarter turns (0-3). A point (x, y) of an n-by-n square maps to view space,
// where the renderer always draws +a toward the lower right and +b toward the lower left.
function rotX(r, n, x, y) { return r === 0 ? x : (r === 1 ? n - y : (r === 2 ? n - x : y)); }
function rotY(r, n, x, y) { return r === 0 ? y : (r === 1 ? x : (r === 2 ? n - y : n - x)); }
function unrotX(r, n, a, b) { return r === 0 ? a : (r === 1 ? b : (r === 2 ? n - a : n - b)); }
function unrotY(r, n, a, b) { return r === 0 ? b : (r === 1 ? n - a : (r === 2 ? n - b : a)); }
// View-space origin (lowest corner) of the s-by-s square whose world origin is (x, y), and back.
function rotRectX(r, n, x, y, s) { return r === 0 ? x : (r === 1 ? n - y - s : (r === 2 ? n - x - s : y)); }
function rotRectY(r, n, x, y, s) { return r === 0 ? y : (r === 1 ? x : (r === 2 ? n - y - s : n - x - s)); }
function unrotRectX(r, n, a, b, s) { return r === 0 ? a : (r === 1 ? b : (r === 2 ? n - a - s : n - b - s)); }
function unrotRectY(r, n, a, b, s) { return r === 0 ? b : (r === 1 ? n - a - s : (r === 2 ? n - b - s : a)); }