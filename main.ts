// Draw the Cutest Puppy — a program that draws ONE cute puppy image
// with code (shapes, pixels, procedural drawing) and writes it to
// /output/entry.png.
//
// No dependencies, Node standard library only. A tiny software rasterizer
// (supersampled 2x for smooth edges) draws a cartoon golden puppy with
// big sparkly eyes, floppy caramel ears, a tiny nose, blushing cheeks
// and a happy open-mouth smile, on a warm peachy background with floating
// hearts. The PNG is encoded by hand (zlib + CRC32) — no image files
// are read, copied or fetched anywhere.
//
// Usage:
//   MAKEFUN_OUTPUT_DIR=out node main.ts
// (falls back to /output when the variable is unset)

import { deflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const W = 1024;
const H = 1024;
const SS = 2; // supersampling factor
const SW = W * SS;
const SH = H * SS;
const MAX_BYTES = 1_048_576;

// ---------------------------------------------------------------------------
// Pixel buffer + tiny rasterizer
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

const buf = new Uint8ClampedArray(SW * SH * 3);

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function hex(rgb: string): RGB {
  const n = parseInt(rgb.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Paint one supersampled pixel with alpha compositing ("over").
function px(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  const i = (y * SW + x) * 3;
  if (a >= 1) {
    buf[i] = c[0];
    buf[i + 1] = c[1];
    buf[i + 2] = c[2];
    return;
  }
  buf[i] = clamp255(buf[i] * (1 - a) + c[0] * a);
  buf[i + 1] = clamp255(buf[i + 1] * (1 - a) + c[1] * a);
  buf[i + 2] = clamp255(buf[i + 2] * (1 - a) + c[2] * a);
}

// Filled ellipse, optionally rotated (degrees) and with a radial alpha
// falloff (fade = 1 keeps a hard edge; fade < 1 softens the rim).
function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: RGB,
  a = 1,
  rotDeg = 0,
  fade = 1,
): void {
  const rot = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const x0 = Math.max(0, Math.floor((cx - rx - ry) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + rx + ry) * SS));
  const y0 = Math.max(0, Math.floor((cy - rx - ry) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + rx + ry) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      // Un-rotate the sample point into the ellipse's local frame.
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const q = (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
      if (q > 1) continue;
      let alpha = a;
      if (fade < 1) {
        const t = Math.sqrt(q); // 0 at centre, 1 at rim
        alpha = a * Math.max(0, Math.min(1, (1 - t) / (1 - fade)));
      }
      px(x, y, c, alpha);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  ellipse(cx, cy, r, r, c, a);
}

// Filled polygon (even-odd scanline fill, supersampled).
function polygon(points: Array<[number, number]>, c: RGB, a = 1): void {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const x0 = Math.max(0, Math.floor(minX * SS));
  const x1 = Math.min(SW - 1, Math.ceil(maxX * SS));
  const y0 = Math.max(0, Math.floor(minY * SS));
  const y1 = Math.min(SH - 1, Math.ceil(maxY * SS));
  for (let y = y0; y <= y1; y++) {
    const py = (y + 0.5) / SS;
    for (let x = x0; x <= x1; x++) {
      const pxx = (x + 0.5) / SS;
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (
          yi > py !== yj > py &&
          pxx < ((xj - xi) * (py - yi)) / (yj - yi) + xi
        ) {
          inside = !inside;
        }
      }
      if (inside) px(x, y, c, a);
    }
  }
}

// Thick line segment with round caps (drawn as a quad + end circles).
function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  c: RGB,
  a = 1,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (w / 2);
  const ny = (dx / len) * (w / 2);
  polygon(
    [
      [x1 + nx, y1 + ny],
      [x2 + nx, y2 + ny],
      [x2 - nx, y2 - ny],
      [x1 - nx, y1 - ny],
    ],
    c,
    a,
  );
  circle(x1, y1, w / 2, c, a);
  circle(x2, y2, w / 2, c, a);
}

// Polyline through points (rounded joins via the round caps).
function polyline(points: Array<[number, number]>, w: number, c: RGB, a = 1): void {
  for (let i = 0; i + 1 < points.length; i++) {
    line(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], w, c, a);
  }
}

// An arc sampled as a polyline (angles in degrees, 0 = east).
function arc(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  w: number,
  c: RGB,
  a = 1,
): void {
  const pts: Array<[number, number]> = [];
  const steps = Math.max(8, Math.floor(Math.abs(a1 - a0) / 4));
  for (let i = 0; i <= steps; i++) {
    const t = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  polyline(pts, w, c, a);
}

// Classic heart curve, scaled to fit a box of width ~2.2*s centred on (cx, cy).
function heart(cx: number, cy: number, s: number, c: RGB, a = 1): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 64; i++) {
    const t = (i / 64) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y =
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t);
    pts.push([cx + (x / 16) * s, cy - (y / 16) * s]);
  }
  polygon(pts, c, a);
}

// Four-point sparkle star.
function sparkle(cx: number, cy: number, s: number, c: RGB, a = 1): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? s : s * 0.22;
    pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
  }
  polygon(pts, c, a);
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

const FUR = hex("#F6C179"); // golden puppy fur
const FUR_DARK = hex("#D9984E"); // outline / shading
const FUR_LIGHT = hex("#FBDDA6"); // forehead tuft, cheek fluff
const EAR = hex("#CF8F49"); // floppy ears
const EAR_INNER = hex("#E9B878");
const CREAM = hex("#FFF3DC"); // muzzle, belly, paws
const INK = hex("#3A2317"); // eyes, nose, mouth lines
const NOSE = hex("#4A2A18");
const PINK = hex("#FF9FB0"); // tongue
const BLUSH = hex("#FF9E8E");
const HEART_PINK = hex("#FF8FA3");
const COLLAR = hex("#E85D75");
const GOLD = hex("#F4C95D");

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function background(): void {
  // Warm vertical gradient + soft radial glow behind the puppy.
  for (let y = 0; y < SH; y++) {
    const py = y / SS;
    const t = py / H;
    // Top #FFECCF -> bottom #FFD9A6.
    const base: RGB = [
      255 - 0 * t,
      236 - (236 - 217) * t,
      207 - (207 - 166) * t,
    ];
    // Radial glow centred on the puppy's face.
    const dx = (SW / 2 - 0) / SS - 512;
    void dx;
    for (let x = 0; x < SW; x++) {
      const pxPos = x / SS;
      const ddx = pxPos - 512;
      const ddy = py - 430;
      const d = Math.sqrt(ddx * ddx + ddy * ddy) / 620;
      const glow = Math.max(0, 1 - d * d) * 0.55;
      const i = (y * SW + x) * 3;
      buf[i] = clamp255(base[0] + (255 - base[0]) * glow);
      buf[i + 1] = clamp255(base[1] + (246 - base[1]) * glow);
      buf[i + 2] = clamp255(base[2] + (227 - base[2]) * glow);
    }
  }

  // Faint polka dots.
  const dots: Array<[number, number, number]> = [
    [120, 150, 26],
    [300, 90, 18],
    [700, 80, 22],
    [905, 150, 26],
    [90, 480, 20],
    [940, 470, 22],
    [150, 830, 22],
    [880, 850, 24],
    [620, 130, 14],
    [420, 940, 16],
  ];
  for (const [x, y, r] of dots) circle(x, y, r, hex("#FFFFFF"), 0.28);

  // Tiny floating hearts + sparkles.
  heart(168, 268, 26, HEART_PINK, 0.85);
  heart(858, 250, 22, HEART_PINK, 0.8);
  heart(905, 700, 18, HEART_PINK, 0.7);
  heart(120, 690, 16, HEART_PINK, 0.65);
  sparkle(240, 180, 14, hex("#FFFFFF"), 0.9);
  sparkle(790, 130, 12, hex("#FFFFFF"), 0.85);
  sparkle(920, 560, 11, hex("#FFFFFF"), 0.8);
  sparkle(95, 350, 10, hex("#FFFFFF"), 0.75);
}

function groundShadow(): void {
  ellipse(512, 905, 330, 52, hex("#8A5A2E"), 0.28, 0, 0.15);
}

function body(): void {
  // Chest + light belly.
  ellipse(512, 830, 250, 150, FUR);
  ellipse(512, 862, 165, 100, CREAM);
}

function paws(): void {
  // Two front paws peeking out at the bottom of the chest.
  for (const cx of [415, 609]) {
    ellipse(cx, 955, 84, 58, FUR_DARK);
    ellipse(cx, 955, 78, 52, CREAM);
  }
  // Toe lines.
  line(399, 932, 395, 968, 5, hex("#E8C9A0"));
  line(431, 932, 431, 970, 5, hex("#E8C9A0"));
  line(593, 932, 593, 970, 5, hex("#E8C9A0"));
  line(625, 932, 629, 968, 5, hex("#E8C9A0"));
}

function ears(): void {
  // Floppy ears behind the head, hanging down beside the cheeks.
  // Outline first, then fill, then a lighter inner ear.
  ellipse(258, 505, 108, 205, FUR_DARK, 1, 20);
  ellipse(766, 505, 108, 205, FUR_DARK, 1, -20);
  ellipse(258, 505, 98, 192, EAR, 1, 20);
  ellipse(766, 505, 98, 192, EAR, 1, -20);
  ellipse(262, 520, 52, 128, EAR_INNER, 1, 20);
  ellipse(762, 520, 52, 128, EAR_INNER, 1, -20);
}

function head(): void {
  // Outline, then fur.
  ellipse(512, 452, 302, 262, FUR_DARK);
  ellipse(512, 452, 292, 252, FUR);
  // Forehead tuft: three soft lighter puffs on top.
  ellipse(468, 218, 52, 34, FUR_LIGHT, 1, -18);
  ellipse(512, 202, 56, 36, FUR_LIGHT);
  ellipse(556, 218, 52, 34, FUR_LIGHT, 1, 18);
  // Cheek fluff.
  ellipse(238, 560, 46, 58, FUR_LIGHT, 1, 12);
  ellipse(786, 560, 46, 58, FUR_LIGHT, 1, -12);
}

function muzzle(): void {
  // Cream muzzle: two overlapping puffs + chin.
  ellipse(452, 556, 96, 72, CREAM);
  ellipse(572, 556, 96, 72, CREAM);
  ellipse(512, 592, 72, 46, CREAM);
}

function eyes(): void {
  for (const cx of [400, 624]) {
    // Big round dark eyes.
    circle(cx, 428, 62, INK);
    // Shiny highlights: one big, one small, one tiny sparkle.
    circle(cx - 20, 404, 21, hex("#FFFFFF"));
    circle(cx + 22, 450, 9, hex("#FFFFFF"));
    sparkle(cx - 26, 392, 9, hex("#FFFFFF"));
    // Warm glint at the bottom of the eye.
    circle(cx + 8, 462, 12, hex("#7A4A22"), 0.55);
  }
  // Little raised eyebrows — the "please love me" look.
  arc(400, 372, 52, 200, 340, 9, hex("#B97F3E"));
  arc(624, 372, 52, 200, 340, 9, hex("#B97F3E"));
}

function noseMouth(): void {
  // Tiny dark nose, soft rounded triangle with a shine.
  polygon(
    [
      [472, 528],
      [552, 528],
      [542, 560],
      [512, 576],
      [482, 560],
    ],
    NOSE,
  );
  ellipse(496, 538, 11, 6, hex("#FFFFFF"), 0.85, -15);
  // Philtrum down to the smile.
  line(512, 576, 512, 600, 7, NOSE);
  // Happy open-mouth smile with a peeking pink tongue.
  ellipse(512, 622, 50, 30, hex("#5A3320"));
  ellipse(512, 634, 33, 18, PINK);
  line(512, 622, 512, 646, 4, hex("#E87E93"));
}

function blush(): void {
  ellipse(300, 580, 52, 30, BLUSH, 0.6, -12);
  ellipse(724, 580, 52, 30, BLUSH, 0.6, 12);
}

function collar(): void {
  // Pink collar hugging the neck just under the chin, with a gold
  // heart tag hanging from it.
  arc(512, 500, 235, 55, 125, 24, COLLAR);
  circle(512, 752, 22, GOLD);
  heart(512, 754, 11, COLLAR);
}

function foregroundHearts(): void {
  heart(196, 806, 20, HEART_PINK, 0.9);
  heart(836, 812, 17, HEART_PINK, 0.85);
  sparkle(330, 130, 12, hex("#FFFFFF"), 0.9);
  sparkle(700, 880, 10, hex("#FFFFFF"), 0.8);
}

function vignette(): void {
  // Gentle warm darkening at the very corners.
  for (let y = 0; y < SH; y++) {
    for (let x = 0; x < SW; x++) {
      const dx = (x / SS - 512) / 512;
      const dy = (y / SS - 512) / 512;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 0.92) {
        const a = Math.min(0.16, (d - 0.92) * 1.1);
        px(x, y, hex("#C98A4B"), a);
      }
    }
  }
}

function draw(): void {
  background();
  groundShadow();
  body();
  paws();
  ears();
  head();
  muzzle();
  eyes();
  noseMouth();
  blush();
  collar();
  foregroundHearts();
  vignette();
}

// ---------------------------------------------------------------------------
// PNG encoding (hand-rolled: zlib + CRC32, filter 0 rows)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePng(): Buffer {
  // Downsample the 2x buffer to 1024x1024 with a box filter.
  const rgb = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * SW + (x * SS + sx)) * 3;
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
        }
      }
      const o = (y * W + x) * 3;
      const n = SS * SS;
      rgb[o] = Math.round(r / n);
      rgb[o + 1] = Math.round(g / n);
      rgb[o + 2] = Math.round(b / n);
    }
  }
  // Raw scanlines, one filter byte (0 = None) per row.
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    rgb.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  draw();
  const png = encodePng();
  if (png.length > MAX_BYTES) {
    throw new Error(`entry.png is ${png.length} bytes, above the ${MAX_BYTES} byte limit`);
  }
  const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? "/output");
  await mkdir(outDir, { recursive: true });
  const target = join(outDir, "entry.png");
  await writeFile(target, png);
  console.log(`entry.png -> ${target} (1024x1024, ${png.length} bytes)`);
}

await main();
