// Чингис хааны стилжүүлсэн 3D загвар + "Wave" (гар даллах) animation-ийг .glb болгон үүсгэнэ.
// Ажиллуулах: node tools/make-chinggis.mjs  ->  models/chinggis.glb
// Нэгж: метр, өндөр ~1.95 м (малгайтай). Нүүр нь +Z тал руу харна.
// Гар тус бүр мөр (Shoulder) -> тохой (Elbow) гэсэн node шатлалтай, animation нь эдгээрийн rotation-ийг хөдөлгөнө.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------- Геометр ----------
function frustumG(r0, r1, y0, y1, seg = 48) {
  const pos = [], nrm = [], idx = [];
  const h = y1 - y0;
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    let nx = c * h, ny = r0 - r1, nz = s * h;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    pos.push(r0 * c, y0, r0 * s, r1 * c, y1, r1 * s);
    nrm.push(nx, ny, nz, nx, ny, nz);
  }
  for (let i = 0; i < seg; i++) {
    const b0 = i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
    idx.push(b0, t0, b1, b1, t0, t1);
  }
  return { pos, nrm, idx };
}

function diskG(r, y, up, seg = 48) {
  const pos = [0, y, 0], nrm = [0, up ? 1 : -1, 0], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    pos.push(r * Math.cos(t), y, r * Math.sin(t));
    nrm.push(0, up ? 1 : -1, 0);
  }
  for (let i = 1; i <= seg; i++) up ? idx.push(0, i + 1, i) : idx.push(0, i, i + 1);
  return { pos, nrm, idx };
}

function sphereG(r, W = 32, H = 20) {
  const pos = [], nrm = [], idx = [];
  for (let iy = 0; iy <= H; iy++) {
    const th = (iy / H) * Math.PI;
    for (let ix = 0; ix <= W; ix++) {
      const ph = (ix / W) * Math.PI * 2;
      const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
      pos.push(r * x, r * y, r * z);
      nrm.push(x, y, z);
    }
  }
  for (let iy = 0; iy < H; iy++)
    for (let ix = 0; ix < W; ix++) {
      const a = iy * (W + 1) + ix, b = a + W + 1;
      idx.push(b, a, b + 1, b + 1, a, a + 1);
    }
  return { pos, nrm, idx };
}

function boxG(w, h, d) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const pos = [], nrm = [], idx = [];
  const faces = [
    [[1, 0, 0], [0, 0, -hz], [0, hy, 0], hx], [[-1, 0, 0], [0, 0, hz], [0, hy, 0], hx],
    [[0, 1, 0], [hx, 0, 0], [0, 0, -hz], hy], [[0, -1, 0], [hx, 0, 0], [0, 0, hz], hy],
    [[0, 0, 1], [hx, 0, 0], [0, hy, 0], hz], [[0, 0, -1], [-hx, 0, 0], [0, hy, 0], hz],
  ];
  for (const [n, u, v, off] of faces) {
    const base = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(n[0] * off + a * u[0] + b * v[0], n[1] * off + a * u[1] + b * v[1], n[2] * off + a * u[2] + b * v[2]);
      nrm.push(...n);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos, nrm, idx };
}

// Scale -> Rx -> Ry -> Rz -> translate
function xf(g, { s = [1, 1, 1], rx = 0, ry = 0, rz = 0, t = [0, 0, 0] } = {}) {
  const rot = (v) => {
    let [x, y, z] = v;
    let c = Math.cos(rx), sn = Math.sin(rx); [y, z] = [y * c - z * sn, y * sn + z * c];
    c = Math.cos(ry); sn = Math.sin(ry); [x, z] = [x * c + z * sn, -x * sn + z * c];
    c = Math.cos(rz); sn = Math.sin(rz); [x, y] = [x * c - y * sn, x * sn + y * c];
    return [x, y, z];
  };
  const pos = [], nrm = [];
  for (let i = 0; i < g.pos.length; i += 3) {
    const p = rot([g.pos[i] * s[0], g.pos[i + 1] * s[1], g.pos[i + 2] * s[2]]);
    pos.push(p[0] + t[0], p[1] + t[1], p[2] + t[2]);
    const n = rot([g.nrm[i] / s[0], g.nrm[i + 1] / s[1], g.nrm[i + 2] / s[2]]);
    const l = Math.hypot(...n) || 1;
    nrm.push(n[0] / l, n[1] / l, n[2] / l);
  }
  return { pos, nrm, idx: g.idx };
}

// ---------- Материал ----------
const M = { DEEL: 0, GOLD: 1, SKIN: 2, HAIR: 3, FUR: 4, HAT: 5, BOOT: 6, EYE: 7 };
const materials = [
  { name: 'Deel', color: [0.05, 0.09, 0.26], rough: 0.75, metal: 0 },
  { name: 'Altan_hee', color: [0.86, 0.64, 0.2], rough: 0.45, metal: 0.4 },
  { name: 'Arias', color: [0.8, 0.6, 0.46], rough: 0.7, metal: 0 },
  { name: 'Sahal', color: [0.16, 0.13, 0.11], rough: 0.9, metal: 0 },
  { name: 'Uslug', color: [0.42, 0.29, 0.17], rough: 1, metal: 0 },
  { name: 'Malgai', color: [0.42, 0.03, 0.03], rough: 0.6, metal: 0 },
  { name: 'Gutal', color: [0.22, 0.13, 0.08], rough: 0.65, metal: 0 },
  { name: 'Nud', color: [0.05, 0.05, 0.05], rough: 0.3, metal: 0 },
];

// mesh = { [matIndex]: {pos,nrm,idx} }
function newMesh() { return {}; }
function add(mesh, mat, g) {
  const m = (mesh[mat] ||= { pos: [], nrm: [], idx: [] });
  const base = m.pos.length / 3;
  m.pos.push(...g.pos); m.nrm.push(...g.nrm);
  for (const i of g.idx) m.idx.push(i + base);
}

// ---------- Бие ----------
const body = newMesh();
const ZS = 0.78; // биеийн урд-хойд нарийсал
// Гутал (хошуу нь дээш эргэсэн монгол гутал)
for (const x of [-0.1, 0.1]) {
  add(body, M.BOOT, xf(sphereG(1), { s: [0.07, 0.06, 0.13], t: [x, 0.05, 0.04] }));
  add(body, M.BOOT, xf(frustumG(0.02, 0.005, 0, 0.05, 16), { rx: 1.1, t: [x, 0.07, 0.16] }));
}
// Дээлийн хормой ба хормойн хээ
add(body, M.DEEL, xf(frustumG(0.31, 0.2, 0.1, 0.98), { s: [1, 1, ZS] }));
add(body, M.DEEL, xf(diskG(0.31, 0.1, false), { s: [1, 1, ZS] }));
add(body, M.GOLD, xf(frustumG(0.315, 0.3, 0.1, 0.16), { s: [1, 1, ZS] }));
// Бүс
add(body, M.GOLD, xf(frustumG(0.212, 0.212, 0.94, 1.03), { s: [1, 1, ZS] }));
add(body, M.GOLD, xf(sphereG(0.03, 16, 10), { s: [1.4, 1, 0.6], t: [0, 0.985, 0.212 * ZS] }));
// Цээж, мөр
add(body, M.DEEL, xf(frustumG(0.2, 0.235, 0.98, 1.38), { s: [1, 1, 0.72] }));
add(body, M.DEEL, xf(frustumG(0.235, 0.09, 1.38, 1.5), { s: [1, 1, 0.72] }));
add(body, M.DEEL, xf(diskG(0.09, 1.5, true), { s: [1, 1, 0.72] }));
// Энгэрийн алтан хээ (диагональ)
add(body, M.GOLD, xf(boxG(0.035, 0.42, 0.02), { rz: 0.38, t: [0.05, 1.2, 0.158] }));
// Захны хээ
add(body, M.GOLD, xf(frustumG(0.07, 0.065, 1.46, 1.5), { s: [1, 1, 0.9] }));
// Хүзүү
add(body, M.SKIN, frustumG(0.055, 0.052, 1.46, 1.57, 24));
// Толгой
add(body, M.SKIN, xf(sphereG(0.105), { s: [0.92, 1.08, 1], t: [0, 1.645, 0] }));
// Чих
for (const x of [-0.097, 0.097]) add(body, M.SKIN, xf(sphereG(0.022, 12, 8), { s: [0.5, 1, 0.8], t: [x, 1.65, 0] }));
// Нүд, хөмсөг, хамар
for (const x of [-0.035, 0.035]) {
  add(body, M.EYE, xf(sphereG(0.011, 12, 8), { s: [1.3, 0.7, 0.6], t: [x, 1.665, 0.094] }));
  add(body, M.HAIR, xf(boxG(0.04, 0.009, 0.012), { rz: x > 0 ? -0.15 : 0.15, t: [x, 1.69, 0.095] }));
}
add(body, M.SKIN, xf(sphereG(0.017, 12, 8), { s: [0.9, 1.2, 1], t: [0, 1.635, 0.103] }));
// Сахал (эрүүний урт сахал) ба сахал (сахлын хоёр үзүүр унжсан)
add(body, M.HAIR, xf(frustumG(0.062, 0.01, 1.585, 1.42, 32), { s: [1, 1, 0.55], t: [0, 0, 0.055] }));
for (const sx of [-1, 1]) {
  // Сахлын үзүүр: хамрын доороос хоёр тийш унжсан нарийн зууван
  add(body, M.HAIR, xf(sphereG(1, 12, 8), { s: [0.009, 0.04, 0.008], rz: sx * 0.35, t: [sx * 0.03, 1.598, 0.093] }));
}
// Малгай: үслэг хормой + улаан оройтой + алтан жинс
add(body, M.FUR, frustumG(0.125, 0.12, 1.69, 1.775, 40));
add(body, M.FUR, diskG(0.125, 1.69, false, 40));
add(body, M.HAT, frustumG(0.108, 0.03, 1.765, 1.93, 40));
add(body, M.GOLD, xf(sphereG(0.024, 16, 10), { t: [0, 1.94, 0] }));
// Малгайн арын залаа (улаан туузнууд)
for (const sx of [-1, 1]) add(body, M.HAT, xf(boxG(0.025, 0.16, 0.008), { rz: sx * 0.12, t: [sx * 0.03, 1.66, -0.12] }));

// ---------- Гар ----------
const SH_Y = 1.38, SH_X = 0.24, UPPER = 0.3;
function upperArm() {
  const m = newMesh();
  add(m, M.DEEL, sphereG(0.072, 20, 12));
  add(m, M.DEEL, frustumG(0.074, 0.074, -UPPER, 0, 24));
  return m;
}
function foreArm() {
  const m = newMesh();
  add(m, M.DEEL, sphereG(0.073, 20, 12));
  add(m, M.DEEL, frustumG(0.09, 0.073, -0.215, 0, 24));     // ханцуй өргөсөж очно
  add(m, M.GOLD, frustumG(0.094, 0.092, -0.24, -0.2, 24));  // ханцуйн хээ
  add(m, M.DEEL, diskG(0.094, -0.24, false, 24));
  add(m, M.SKIN, xf(sphereG(0.045, 16, 10), { s: [0.85, 1.3, 0.55], t: [0, -0.285, 0] }));   // алга
  add(m, M.SKIN, xf(sphereG(0.016, 10, 8), { s: [1, 1.6, 1], t: [0.04, -0.27, 0.01] }));     // эрхий хуруу
  return m;
}

// ---------- Quaternion ----------
const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
const qz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

// Баруун гар нь дүрийн баруун тал = -X. Гар доош (-Y) харсан байдлаас Z тэнхлэгээр сөрөг өнцгөөр эргэхэд гадагш, дээш өргөгдөнө.
const R_SH_REST = qz(-0.1), L_SH_REST = qz(0.1);
const R_EL_REST = qx(-0.25), L_EL_REST = qx(-0.25);
const R_SH_UP = qmul(qz(-2.25), qx(-0.15));   // гараа хажуу тийш өргөөд бага зэрэг урагшлуулна
const elWave = (a) => qz(a);

// Wave animation (секунд)
const waveShoulder = [
  [0, R_SH_REST], [0.5, R_SH_UP], [2.7, R_SH_UP], [3.2, R_SH_REST],
];
const waveElbow = [
  [0, R_EL_REST], [0.5, elWave(-0.7)], [0.8, elWave(-0.3)], [1.1, elWave(-1.0)], [1.4, elWave(-0.3)],
  [1.7, elWave(-1.0)], [2.0, elWave(-0.3)], [2.3, elWave(-1.0)], [2.7, elWave(-0.7)], [3.2, R_EL_REST],
];
// Толгой бага зэрэг дохих мэт: бие нь бага зэрэг хажуу тийш хазайна
const waveBody = [
  [0, [0, 0, 0, 1]], [0.6, qz(0.025)], [2.6, qz(0.025)], [3.2, [0, 0, 0, 1]],
];

// ---------- glTF угсрах ----------
const meshesSrc = [
  { name: 'Body', mesh: body },
  { name: 'R_UpperArm', mesh: upperArm() },
  { name: 'R_ForeArm', mesh: foreArm() },
  { name: 'L_UpperArm', mesh: upperArm() },
  { name: 'L_ForeArm', mesh: foreArm() },
];
const nodes = [
  { name: 'ChinggisKhaan', children: [1] },                                            // 0
  { name: 'Body', mesh: 0, rotation: [0, 0, 0, 1], children: [2, 4] },                  // 1
  { name: 'R_Shoulder', mesh: 1, translation: [-SH_X, SH_Y, 0], rotation: R_SH_REST, children: [3] }, // 2
  { name: 'R_Elbow', mesh: 2, translation: [0, -UPPER, 0], rotation: R_EL_REST },       // 3
  { name: 'L_Shoulder', mesh: 3, translation: [SH_X, SH_Y, 0], rotation: L_SH_REST, children: [5] },  // 4
  { name: 'L_Elbow', mesh: 4, translation: [0, -UPPER, 0], rotation: L_EL_REST },       // 5
];

const bin = []; let binLen = 0;
const bufferViews = [], accessors = [];
function pushView(typed, target) {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const offset = binLen;
  bin.push(buf); binLen += buf.length;
  const pad = (4 - (binLen % 4)) % 4;
  if (pad) { bin.push(Buffer.alloc(pad)); binLen += pad; }
  const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
  if (target) bv.target = target;
  bufferViews.push(bv);
  return bufferViews.length - 1;
}
function accessor(typed, type, opts = {}) {
  const comps = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
  const a = {
    bufferView: pushView(typed, opts.target),
    componentType: typed instanceof Float32Array ? 5126 : typed instanceof Uint32Array ? 5125 : 5123,
    count: typed.length / comps, type,
  };
  if (opts.minmax) {
    const min = Array(comps).fill(Infinity), max = Array(comps).fill(-Infinity);
    for (let i = 0; i < typed.length; i += comps)
      for (let k = 0; k < comps; k++) { min[k] = Math.min(min[k], typed[i + k]); max[k] = Math.max(max[k], typed[i + k]); }
    a.min = min; a.max = max;
  }
  accessors.push(a);
  return accessors.length - 1;
}

const meshes = meshesSrc.map(({ name, mesh }) => ({
  name,
  primitives: Object.entries(mesh).map(([mat, g]) => {
    const count = g.pos.length / 3;
    const IdxT = count > 65535 ? Uint32Array : Uint16Array;
    return {
      attributes: {
        POSITION: accessor(new Float32Array(g.pos), 'VEC3', { target: 34962, minmax: true }),
        NORMAL: accessor(new Float32Array(g.nrm), 'VEC3', { target: 34962 }),
      },
      indices: accessor(new IdxT(g.idx), 'SCALAR', { target: 34963 }),
      material: Number(mat),
    };
  }),
}));

function track(keys, node) {
  const input = accessor(new Float32Array(keys.map((k) => k[0])), 'SCALAR', { minmax: true });
  const output = accessor(new Float32Array(keys.flatMap((k) => k[1])), 'VEC4');
  return { input, output, node };
}
const tracks = [track(waveShoulder, 2), track(waveElbow, 3), track(waveBody, 1)];
const animations = [{
  name: 'Wave',
  samplers: tracks.map((t) => ({ input: t.input, output: t.output, interpolation: 'LINEAR' })),
  channels: tracks.map((t, i) => ({ sampler: i, target: { node: t.node, path: 'rotation' } })),
}];

const gltf = {
  asset: { version: '2.0', generator: 'ar-turshilt make-chinggis.mjs' },
  scene: 0,
  scenes: [{ name: 'Chinggis Khaan', nodes: [0] }],
  nodes, meshes, animations,
  materials: materials.map((m) => ({
    name: m.name, doubleSided: true,
    pbrMetallicRoughness: { baseColorFactor: [...m.color, 1], metallicFactor: m.metal, roughnessFactor: m.rough },
  })),
  buffers: [{ byteLength: binLen }],
  bufferViews, accessors,
};

let json = Buffer.from(JSON.stringify(gltf), 'utf8');
const jpad = (4 - (json.length % 4)) % 4;
if (jpad) json = Buffer.concat([json, Buffer.alloc(jpad, 0x20)]);
const binBuf = Buffer.concat(bin);
const total = 12 + 8 + json.length + 8 + binBuf.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length, 0); bh.writeUInt32LE(0x004e4942, 4);

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'models', 'chinggis.glb');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([header, jh, json, bh, binBuf]));
console.log(`OK: models/chinggis.glb (${(total / 1024).toFixed(1)} KB, ${meshes.length} meshes, animation: Wave 3.2s)`);
