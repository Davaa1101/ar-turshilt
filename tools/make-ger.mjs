// Монгол гэрийн энгийн 3D моделийг ямар ч dependency-гүйгээр .glb болгон үүсгэнэ.
// Ажиллуулах: node tools/make-ger.mjs  ->  models/ger.glb
// Нэгж: метр. Голч ~1 м (AR дээр хэрэглэгч pinch-ээр томруулж болно).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SEG = 64;
const parts = []; // { pos:[], nrm:[], idx:[], mat }

function part(mat) {
  const p = { pos: [], nrm: [], idx: [], mat };
  parts.push(p);
  return p;
}

// Огтлогдсон конус / цилиндрийн хажуу тал (r0 доод, r1 дээд)
function frustum(p, r0, r1, y0, y1) {
  const base = p.pos.length / 3;
  const h = y1 - y0;
  for (let i = 0; i <= SEG; i++) {
    const t = (i / SEG) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    let nx = c * h, ny = r0 - r1, nz = s * h;
    const l = Math.hypot(nx, ny, nz);
    nx /= l; ny /= l; nz /= l;
    p.pos.push(r0 * c, y0, r0 * s, r1 * c, y1, r1 * s);
    p.nrm.push(nx, ny, nz, nx, ny, nz);
  }
  for (let i = 0; i < SEG; i++) {
    const b0 = base + i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
    p.idx.push(b0, t0, b1, b1, t0, t1);
  }
}

// Хавтгай дугуй (up=true бол дээшээ харсан)
function disk(p, r, y, up) {
  const base = p.pos.length / 3;
  const ny = up ? 1 : -1;
  p.pos.push(0, y, 0);
  p.nrm.push(0, ny, 0);
  for (let i = 0; i <= SEG; i++) {
    const t = (i / SEG) * Math.PI * 2;
    p.pos.push(r * Math.cos(t), y, r * Math.sin(t));
    p.nrm.push(0, ny, 0);
  }
  for (let i = 1; i <= SEG; i++) {
    if (up) p.idx.push(base, base + i + 1, base + i);
    else p.idx.push(base, base + i, base + i + 1);
  }
}

// Тэнхлэгт зэрэгцээ хайрцаг
function box(p, cx, cy, cz, w, h, d) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const faces = [
    [[1, 0, 0], [0, 0, -hz], [0, hy, 0], hx],
    [[-1, 0, 0], [0, 0, hz], [0, hy, 0], hx],
    [[0, 1, 0], [hx, 0, 0], [0, 0, -hz], hy],
    [[0, -1, 0], [hx, 0, 0], [0, 0, hz], hy],
    [[0, 0, 1], [hx, 0, 0], [0, hy, 0], hz],
    [[0, 0, -1], [-hx, 0, 0], [0, hy, 0], hz],
  ];
  for (const [n, u, v, off] of faces) {
    const base = p.pos.length / 3;
    const c = [cx + n[0] * off, cy + n[1] * off, cz + n[2] * off];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.pos.push(c[0] + a * u[0] + b * v[0], c[1] + a * u[1] + b * v[1], c[2] + a * u[2] + b * v[2]);
      p.nrm.push(...n);
    }
    p.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

// Материалууд
const materials = [
  { name: 'Esgii', baseColorFactor: [0.95, 0.93, 0.87, 1], roughness: 0.95 },   // 0 цагаан эсгий
  { name: 'Busluur', baseColorFactor: [0.45, 0.22, 0.12, 1], roughness: 0.8 },  // 1 бүслүүр (олс)
  { name: 'Toono', baseColorFactor: [0.85, 0.32, 0.08, 1], roughness: 0.6 },    // 2 тооно
  { name: 'Haalga', baseColorFactor: [0.9, 0.5, 0.1, 1], roughness: 0.5 },      // 3 хаалга
  { name: 'Hayavch', baseColorFactor: [0.12, 0.3, 0.65, 1], roughness: 0.8 },   // 4 хаяавч (хөх хээ)
  { name: 'Shal', baseColorFactor: [0.55, 0.38, 0.22, 1], roughness: 0.9 },     // 5 модон шал
];

const R = 0.5, WALL = 0.42, PEAK = 0.7, TOONO_R = 0.09;

// Шал
const floor = part(5);
frustum(floor, R + 0.05, R + 0.05, 0, 0.02);
disk(floor, R + 0.05, 0.02, true);
disk(floor, R + 0.05, 0, false);

// Хана
const wall = part(0);
frustum(wall, R, R, 0.02, WALL);

// Бүслүүр (2 олс)
const rope = part(1);
frustum(rope, R + 0.006, R + 0.006, 0.12, 0.14);
frustum(rope, R + 0.006, R + 0.006, 0.31, 0.33);

// Дээвэр (бүрээс)
const roof = part(0);
frustum(roof, R + 0.03, TOONO_R, WALL, PEAK);
disk(roof, R + 0.03, WALL, false);

// Хаяавч: дээврийн доод захын хөх тууз
const band = part(4);
const roofR = (y) => (R + 0.03) + (TOONO_R - (R + 0.03)) * (y - WALL) / (PEAK - WALL);
const BAND_H = 0.07, OFF = 0.006;
frustum(band, roofR(WALL) + OFF, roofR(WALL + BAND_H) + OFF, WALL - 0.002, WALL + BAND_H);
// Тооно орчмын хөх тууз
frustum(band, roofR(PEAK - 0.05) + OFF, roofR(PEAK) + OFF, PEAK - 0.05, PEAK);

// Тооно
const toono = part(2);
frustum(toono, TOONO_R, TOONO_R, PEAK, PEAK + 0.035);
disk(toono, TOONO_R, PEAK + 0.035, true);

// Хаалга (урд, +Z тал)
const door = part(3);
box(door, 0, 0.17, R + 0.005, 0.2, 0.3, 0.03);
const frame = part(1);
box(frame, 0, 0.335, R + 0.01, 0.24, 0.03, 0.035);
box(frame, -0.11, 0.17, R + 0.01, 0.02, 0.3, 0.035);
box(frame, 0.11, 0.17, R + 0.01, 0.02, 0.3, 0.035);

// ---- GLB бичих ----
const bin = [];
let binLen = 0;
const bufferViews = [], accessors = [], primitives = [];

function pushView(typed, target) {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const offset = binLen;
  bin.push(buf);
  binLen += buf.length;
  const pad = (4 - (binLen % 4)) % 4;
  if (pad) { bin.push(Buffer.alloc(pad)); binLen += pad; }
  bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target });
  return bufferViews.length - 1;
}

for (const p of parts) {
  const pos = new Float32Array(p.pos);
  const nrm = new Float32Array(p.nrm);
  const idx = new Uint16Array(p.idx);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i + k]); max[k] = Math.max(max[k], pos[i + k]); }
  const count = pos.length / 3;
  accessors.push({ bufferView: pushView(pos, 34962), componentType: 5126, count, type: 'VEC3', min, max });
  const aPos = accessors.length - 1;
  accessors.push({ bufferView: pushView(nrm, 34962), componentType: 5126, count, type: 'VEC3' });
  const aNrm = accessors.length - 1;
  accessors.push({ bufferView: pushView(idx, 34963), componentType: 5123, count: idx.length, type: 'SCALAR' });
  const aIdx = accessors.length - 1;
  primitives.push({ attributes: { POSITION: aPos, NORMAL: aNrm }, indices: aIdx, material: p.mat });
}

const gltf = {
  asset: { version: '2.0', generator: 'ar-turshilt make-ger.mjs' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'Ger' }],
  meshes: [{ name: 'Ger', primitives }],
  materials: materials.map(m => ({
    name: m.name,
    doubleSided: true,
    pbrMetallicRoughness: { baseColorFactor: m.baseColorFactor, metallicFactor: 0, roughnessFactor: m.roughness },
  })),
  buffers: [{ byteLength: binLen }],
  bufferViews,
  accessors,
};

let json = Buffer.from(JSON.stringify(gltf), 'utf8');
const jpad = (4 - (json.length % 4)) % 4;
if (jpad) json = Buffer.concat([json, Buffer.alloc(jpad, 0x20)]);
const binBuf = Buffer.concat(bin);

const header = Buffer.alloc(12);
const total = 12 + 8 + json.length + 8 + binBuf.length;
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length, 0); bh.writeUInt32LE(0x004e4942, 4);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'models', 'ger.glb');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([header, jh, json, bh, binBuf]));
console.log(`OK: ${out} (${total} bytes, ${parts.length} primitives)`);
