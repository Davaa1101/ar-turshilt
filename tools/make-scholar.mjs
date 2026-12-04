// Эрдэмтэн — хуучин (сепиа) гэрэл зурагт (markers/scholar.png, 1280×698) тулгуурласан 3D дүр.
// Гурван хэсэгтэй костюм, цагаан далавчит зах, зангиатай, сахалтай эр арьсан сандал дээр суугаад,
// зүүн гартаа нээлттэй ном барин хажуудаа ширээтэй сууна. Ширээн дээр ном, цаас, бэхний сав, өдөн үзэг.
// Ажиллуулах: node tools/make-scholar.mjs  ->  models/scholar.glb
//
// Нүүр, цээж (цамц, зангиа, энгэр): зургаас шууд авч урдаас тусгана. Зургийн баруун тал сүүдэртэй тул гэрэлтэй (зүүн) хагасыг
// толин тусгалаар тэгш хэмтэй болгоно. Ирмэг нь тунгалаг (alpha) тул доорх үс, сахал, хүрэм рүү зөөлөн уусна.
// Node-ууд Ли Юаньтай ижил: Body -> Head -> Mouth, R/L_Shoulder -> R/L_Elbow. Animation: Idle, Talk.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { frustumG, sphereG, superG, boxG, xf, newMesh, add, qx, qy, qz, qid, qmul, writeGlb } from './gltf-kit.mjs';
import { decodePNG, encodePNG, sample } from './png.mjs';
import { projectDecal, faceDecal, frontSurf, loftY, mapMesh, qconj, rotV, qFromTo, DOWN, armPose } from './figure-kit.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toLin = (rgb) => rgb.map((c) => lin(c / 255));
const photo = decodePNG(readFileSync(join(HERE, '..', 'markers', 'scholar.png')));
const avgPx = (x0, y0, w, h) => {
  const s = [0, 0, 0];
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) for (let c = 0; c < 3; c++) s[c] += photo.data[(y * photo.w + x) * 4 + c];
  return s.map((v) => v / (w * h));
};
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const contrast = (c, k = 1.12) => c.map((v) => Math.max(0, Math.min(255, (v - 128) * k + 128)));

// ---------- Зургийн хэмжилт (пиксел) ----------
// Нүд (620,151) / (680,152), хамрын үзүүр (650,187), ам (650,217), эрүү ~260, сахлын үзүүр ~290, үсний орой ~35,
// хацрын ирмэг (зүүн) 565, зангиа x=652, цагаан зах 240–300. Нүд хоорондын зай 60 px ≈ 6.4 см -> K.
const K = 0.00107, NOSE_X = 650, EYE_PY = 151.5, EYE_Y = 0.12, SX = 0.9;
const fy = (py) => EYE_Y - (py - EYE_PY) * K;                                     // зургийн y -> толгойн y
const facePx = (x, y) => [NOSE_X - Math.abs(x) / (K * SX), EYE_PY + (EYE_Y - y) / K]; // гэрэлтэй хагас, толин тусгал
const HEAD_Y = 1.505;                       // толгойн тэнхлэг (зогсож буй координатаар); зургийн y≈264 -> энэ түвшин
const NECK_PY = EYE_PY + EYE_Y / K;

// Өнгө (зургаас, сепиа)
// Суурь өнгийг наалтын ирмэгийн дундаж өнгөтэй тааруулна (ирмэг дээр толбо гарахгүй)
const SKIN_RGB = contrast(avgPx(578, 150, 30, 60)), HAIR_RGB = contrast(avgPx(600, 42, 100, 22)), BEARD_RGB = contrast(avgPx(600, 225, 90, 55));
const JACKET_RGB = [58, 46, 37], TROUSER_RGB = [52, 42, 34], SHIRT_RGB = avgPx(600, 265, 10, 10);

// Нүүрний текстур (RGBA): нүүр + үс + сахал, ирмэг нь тунгалаг
const FACE_BOX = { x0: -0.1, x1: 0.1, y0: -0.05, y1: 0.265 };
function faceTex(size = 192) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = FACE_BOX.x0 + (FACE_BOX.x1 - FACE_BOX.x0) * (i + 0.5) / size;
    const y = FACE_BOX.y1 - (FACE_BOX.y1 - FACE_BOX.y0) * (j + 0.5) / size;
    // Эрүүнээс доош зургийн сахлын хажууд цагаан зах байдаг тул (|x|≥0.048) сахлын голын хэсгийг гадагш нь толин тусгалаар үргэлжлүүлнэ
    const ax = Math.abs(x), low = 1 - smooth(0.04, 0.06, y);
    const xr = ax > 0.04 ? 0.04 - Math.min(0.035, (ax - 0.04) * 0.9) : ax;
    const c1 = contrast(sample(photo, ...facePx(x, y))), c2 = contrast(sample(photo, ...facePx(xr, y)));
    const c = c1.map((v, k) => v * (1 - low) + c2[k] * low);
    // хүрээ: дээд хэсэг эллипс, доод хэсэг нь сахлын хэлбэрээр нарийсна
    const rx = y > 0.045 ? 0.082 : 0.042 + 0.04 * smooth(-0.02, 0.045, y) - 0.012 * (1 - smooth(-0.045, -0.015, y));
    const d = Math.hypot(x / rx, (y - 0.108) / 0.152);
    const a = 1 - smooth(0.8, 1, d), o = (j * size + i) * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = Math.round(a * 255);
  }
  return encodePNG({ w: size, h: size, data }, true);
}
// Цээжний текстур (RGBA): цагаан зах, зангиа, энгэр, хантааз — зангианы шугамаар толин тусгал
const CHEST = { x0: -0.115, x1: 0.115, y0: 1.27, y1: 1.49, tieX: 652, sx: 0.85 };
const chestPx = (x, y) => [CHEST.tieX - Math.abs(x) / (K * CHEST.sx), NECK_PY + (HEAD_Y - y) / K];
function chestTex(size = 160) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = CHEST.x0 + (CHEST.x1 - CHEST.x0) * (i + 0.5) / size;
    const y = CHEST.y1 - (CHEST.y1 - CHEST.y0) * (j + 0.5) / size;
    const c = contrast(sample(photo, ...chestPx(x, y)), 1.05);
    const u = Math.abs(x) / CHEST.x1, v = Math.abs((y - (CHEST.y0 + CHEST.y1) / 2) / ((CHEST.y1 - CHEST.y0) / 2));
    const a = (1 - smooth(0.7, 1, u)) * (1 - smooth(0.8, 1, v)), o = (j * size + i) * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = Math.round(a * 255);
  }
  return encodePNG({ w: size, h: size, data }, true);
}

// ---------- Материал ----------
const M = { JACKET: 0, FACE: 1, CHEST: 2, SKIN: 3, HAIR: 4, BEARD: 5, SHIRT: 6, SHOE: 7, MOUTH: 8, TROUSER: 9,
  LEATHER: 10, BRASS: 11, WOOD: 12, WOOD_DARK: 13, PAPER: 14, COVER1: 15, COVER2: 16, COVER3: 17, INK: 18, FEATHER: 19 };
const solid = (name, rgb, rough = 0.7, metal = 0) => ({ name, color: toLin(rgb), rough, metal });
const materials = [
  solid('Hurem', JACKET_RGB, 0.85),
  { name: 'Nuur', color: [1, 1, 1], rough: 0.7, metal: 0, texture: faceTex(), alpha: 'BLEND' },
  { name: 'Tseej', color: [1, 1, 1], rough: 0.75, metal: 0, texture: chestTex(), alpha: 'BLEND' },
  solid('Arias', SKIN_RGB, 0.65),
  solid('Us', HAIR_RGB, 0.8),
  solid('Sahal', BEARD_RGB, 0.85),
  solid('Tsamts', SHIRT_RGB, 0.6),
  solid('Gutal', [24, 20, 18], 0.35),
  solid('Am', [60, 40, 34], 0.6),
  solid('Umd', TROUSER_RGB, 0.85),
  solid('Saris', [96, 66, 46], 0.45),          // арьсан сандал
  solid('Gualin', [190, 150, 90], 0.3, 0.8),    // гууль (хадаас, бэхний савны таг)
  solid('Mod', [92, 66, 46], 0.5),              // ширээ
  solid('Mod_baraan', [58, 42, 30], 0.55),
  solid('Tsaas', [226, 218, 200], 0.8),
  solid('Nom1', [96, 58, 40], 0.6), solid('Nom2', [70, 52, 40], 0.6), solid('Nom3', [120, 90, 60], 0.6),
  solid('Bekh', [30, 28, 30], 0.08, 0.1),       // бэхний шил
  solid('Ud', [236, 230, 216], 0.7),             // өдөн үзэг
];

// ---------- Туслах ----------
const qxf = (g, q, t = [0, 0, 0]) => {        // quaternion-оор эргүүлээд шилжүүлнэ
  const pos = [], nrm = [];
  for (let i = 0; i < g.pos.length; i += 3) {
    const p = rotV(q, [g.pos[i], g.pos[i + 1], g.pos[i + 2]]), n = rotV(q, [g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]]);
    pos.push(p[0] + t[0], p[1] + t[1], p[2] + t[2]); nrm.push(...n);
  }
  return g.uv ? { pos, nrm, idx: g.idx, uv: g.uv } : { pos, nrm, idx: g.idx };
};
// a цэгээс b цэг хүртэлх хоолой (капсул): r0 -> r1, хоёр үзүүрт бөмбөрцөг
function tube(mesh, mat, a, b, r0, r1 = r0, caps = true) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d);
  add(mesh, mat, qxf(frustumG(r0, r1, 0, len, 24), qFromTo([0, 1, 0], d), a));
  if (caps) { add(mesh, mat, xf(sphereG(r0, 16, 10), { t: a })); add(mesh, mat, xf(sphereG(r1, 16, 10), { t: b })); }
}
const ell = (mesh, mat, s, t, opts = {}) => add(mesh, mat, xf(sphereG(1, opts.W || 24, opts.H || 14), { s, t, rx: opts.rx || 0, ry: opts.ry || 0, rz: opts.rz || 0 }));
const box = (mesh, mat, w, h, d, t, opts = {}) => add(mesh, mat, xf(boxG(w, h, d), { t, rx: opts.rx || 0, ry: opts.ry || 0, rz: opts.rz || 0 }));

// ---------- Их бие (зогсож буй координатаар, хүрэм) ----------
const upper = newMesh();
const TORSO_KEYS = [
  [1.05, 0.178, 0.13, 0], [1.15, 0.183, 0.135, 0.005], [1.25, 0.193, 0.14, 0.01], [1.33, 0.203, 0.132, 0.01],
  [1.38, 0.212, 0.122, 0.005], [1.41, 0.216, 0.112, 0], [1.44, 0.207, 0.1, -0.003], [1.465, 0.182, 0.09, -0.005],
  [1.485, 0.142, 0.08, -0.005], [1.5, 0.106, 0.07, -0.004], [1.515, 0.078, 0.062, -0.003], [1.527, 0.06, 0.056, -0.002],
];
add(upper, M.JACKET, loftY(TORSO_KEYS, 4, 64));
projectDecal(upper, M.CHEST, upper[M.JACKET], { w: CHEST.x1 - CHEST.x0, h: CHEST.y1 - CHEST.y0, cx: 0, cy: (CHEST.y0 + CHEST.y1) / 2 }, 36, 0.002);
// Projected текстурын uv: projectDecal нь торын uv (0..1)-ийг өгнө — CHEST-ийн хүрээтэй таарна
add(upper, M.SKIN, frustumG(0.052, 0.05, 1.49, 1.57, 24));                                // хүзүү
add(upper, M.SHIRT, xf(frustumG(0.062, 0.057, 1.49, 1.538, 32), { t: [0, 0, 0.004] }));    // цагаан зах

// ---------- Толгой (тэнхлэг нь хүзүүн дээр) ----------
const head = newMesh();
const HEAD_E = [
  { c: [0, 0.13, -0.012], r: [0.076, 0.118, 0.1] },   // гавал (зургийн духны өргөнөөр)
  { c: [0, 0.06, 0], r: [0.068, 0.06, 0.082] },        // эрүү, хацар
  { c: [0, 0.098, 0.084], r: [0.013, 0.026, 0.017] },  // хамар
  { c: [0, 0.035, 0.025], r: [0.074, 0.064, 0.07] },   // сахал (зургийн сахлыг дээр нь тусгана)
  { c: [0, -0.005, 0.042], r: [0.042, 0.04, 0.04] },   // сахлын үзүүр
];
const [SKULL, JAW, NOSE, BEARD, BEARD_TIP] = HEAD_E;
for (const e of [SKULL, JAW, NOSE]) ell(head, M.SKIN, e.r, e.c, { W: 32, H: 18 });
for (const e of [BEARD, BEARD_TIP]) ell(head, M.BEARD, e.r, e.c, { W: 32, H: 18 });
ell(head, M.HAIR, [0.08, 0.088, 0.1], [0, 0.17, -0.028], { W: 32, H: 18 });                // үс (орой, ар, хажуу) — гавалд наалдсан
for (const sx of [-1, 1]) ell(head, M.SKIN, [0.009, 0.024, 0.016], [sx * 0.077, 0.112, -0.01]); // чих
faceDecal(head, M.FACE, HEAD_E, FACE_BOX, 72);
const MOUTH_POS = (() => { const y = fy(217), s = frontSurf(HEAD_E, 0, y); return [0, y, s.z + 0.003]; })();
const mouth = newMesh();
ell(mouth, M.MOUTH, [0.016, 0.01, 0.006], [0, 0, 0]);

// ---------- Гар (хүрэмний ханцуй, цагаан ханцуйвч, гар) ----------
const SH_X = 0.2, SH_Y = 1.4, UPPER = 0.3, FORE = 0.24, HAND = 0.29;
function upperArm() {
  const m = newMesh();
  ell(m, M.JACKET, [0.072, 0.068, 0.07], [0, 0, 0]);                       // жийргэвчтэй мөр
  add(m, M.JACKET, frustumG(0.058, 0.066, -UPPER, 0, 24));
  return m;
}
function foreArm(extra) {
  const m = newMesh();
  ell(m, M.JACKET, [0.058, 0.058, 0.058], [0, 0, 0]);
  add(m, M.JACKET, frustumG(0.05, 0.057, -FORE, 0, 24));
  add(m, M.SHIRT, frustumG(0.044, 0.046, -FORE - 0.022, -FORE + 0.004, 20));   // ханцуйвч
  ell(m, M.SKIN, [0.034, 0.05, 0.02], [0, -HAND, 0.004]);                       // алга
  ell(m, M.SKIN, [0.012, 0.026, 0.012], [0.03, -HAND + 0.012, 0.014], { rz: -0.5 }); // эрхий хуруу
  if (extra) extra(m);
  return m;
}

// ---------- Суусан байрлал (дэлхийн координат, шал = 0) ----------
const SEAT_TOP = 0.47, HIP_Y = 0.62, BODY_Z = -0.05, BASE = 1.05;
const toWorld = (p) => [p[0], p[1] - BASE + HIP_Y, p[2] + BODY_Z];          // Body-ийн (зогсож буй) координат -> дэлхий
const SH_L = toWorld([SH_X, SH_Y, 0]), SH_R = toWorld([-SH_X, SH_Y, 0]);

// Баруун гар (-X): сандлын гар түшлэг дээр шуугаа тавина
const R_UP = [-0.09, -0.27, 0.06], R_FORE = [0.02, -0.03, 1];
// Зүүн гар (+X): ширээ рүү сунган нээлттэй ном барина
const L_UP = [0.13, -0.24, 0.1], L_FORE = [0.42, 0.12, 0.9];
const [R_SH_REST, R_EL_REST] = armPose(R_UP, R_FORE);
const [L_SH_REST, L_EL_REST] = armPose(L_UP, L_FORE);
const elbowOf = (sh, q) => rotV(q, [0, -UPPER, 0]).map((c, i) => c + sh[i]);
const L_ELBOW = elbowOf(SH_L, L_SH_REST), L_FORE_Q = qmul(L_SH_REST, L_EL_REST);
const L_HAND = rotV(L_FORE_Q, [0, -HAND, 0]).map((c, i) => c + L_ELBOW[i]);

// Нээлттэй ном (дэлхийн координатаар бүтээгээд зүүн шууны локал координат руу шилжүүлнэ — гартай хамт хөдөлнө)
function openBook(m) {
  const toLocal = (g) => {
    const inv = qconj(L_FORE_Q), out = { pos: [], nrm: [], idx: g.idx };
    for (let i = 0; i < g.pos.length; i += 3) {
      const p = rotV(inv, [g.pos[i] - L_ELBOW[0], g.pos[i + 1] - L_ELBOW[1], g.pos[i + 2] - L_ELBOW[2]]);
      out.pos.push(...p); out.nrm.push(...rotV(inv, [g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]]));
    }
    return out;
  };
  const c = [L_HAND[0] + 0.07, L_HAND[1] + 0.03, L_HAND[2] + 0.02], tilt = -0.5, yaw = -0.35; // хэвтээгээс хазайлгаж өөр рүүгээ
  for (const side of [-1, 1]) { // хоёр хуудас (V хэлбэр) + хавтас
    const ry = yaw, rz = side * 0.18;
    add(m, M.PAPER, toLocal(xf(boxG(0.15, 0.02, 0.21), { rx: tilt, ry, rz, t: [c[0] + side * 0.075 * Math.cos(yaw), c[1] + side * 0.01, c[2] - side * 0.075 * Math.sin(yaw)] })));
    add(m, M.COVER1, toLocal(xf(boxG(0.158, 0.006, 0.22), { rx: tilt, ry, rz, t: [c[0] + side * 0.078 * Math.cos(yaw), c[1] - 0.006 + side * 0.01, c[2] - side * 0.078 * Math.sin(yaw)] })));
  }
}

// Хөл (өмд, гутал)
const legs = newMesh();
ell(legs, M.JACKET, [0.19, 0.07, 0.17], [0, SEAT_TOP + 0.075, -0.03], { W: 32, H: 16 });     // хүрэмний хормой (ташаа)
for (const sx of [-1, 1]) {
  const hip = [sx * 0.1, SEAT_TOP + 0.085, -0.06], knee = [sx * 0.11, SEAT_TOP + 0.085, 0.36], ankle = [sx * 0.115, 0.1, 0.4];
  tube(legs, M.TROUSER, hip, knee, 0.085, 0.077);
  tube(legs, M.TROUSER, knee, ankle, 0.068, 0.052);
  ell(legs, M.SHOE, [0.052, 0.042, 0.12], [sx * 0.115, 0.042, 0.45]);
  ell(legs, M.SHOE, [0.05, 0.05, 0.05], [sx * 0.115, 0.06, 0.38]);
}

// ---------- Арьсан сандал ----------
const chair = newMesh();
add(chair, M.LEATHER, xf(superG(0.31, 0.06, 0.28, 0.35, 0.3, 40, 16), { t: [0, SEAT_TOP - 0.06, -0.02] }));   // суудал
box(chair, M.LEATHER, 0.62, 0.24, 0.54, [0, 0.27, -0.03]);                                               // суурь
add(chair, M.LEATHER, xf(superG(0.31, 0.33, 0.075, 0.35, 0.3, 40, 20), { rx: -0.12, t: [0, 0.82, -0.31] })); // түшлэг
for (const sx of [-1, 1]) {
  add(chair, M.LEATHER, xf(superG(0.06, 0.06, 0.3, 0.4, 0.35, 24, 12), { t: [sx * 0.335, 0.64, -0.02] }));  // гар түшлэг
  box(chair, M.LEATHER, 0.08, 0.26, 0.5, [sx * 0.335, 0.47, -0.04]);
  for (let k = 0; k < 7; k++) ell(chair, M.BRASS, [0.008, 0.008, 0.005], [sx * 0.335 + sx * 0.012, 0.6 - k * 0.035, 0.265], { W: 8, H: 6 }); // хадаас
  for (const z of [-0.26, 0.2]) add(chair, M.WOOD_DARK, xf(frustumG(0.022, 0.03, 0, 0.15, 12), { t: [sx * 0.27, 0, z] })); // хөл
}
for (let k = -7; k <= 7; k++) ell(chair, M.BRASS, [0.008, 0.008, 0.005], [k * 0.04, 0.36, 0.245], { W: 8, H: 6 });

// ---------- Ширээ ба дээрх эд зүйлс ----------
const desk = newMesh();
const DESK = { x0: 0.46, x1: 1.36, z0: -0.32, z1: 0.48, top: 0.76 };
const dcx = (DESK.x0 + DESK.x1) / 2, dcz = (DESK.z0 + DESK.z1) / 2;
box(desk, M.WOOD, DESK.x1 - DESK.x0, 0.04, DESK.z1 - DESK.z0, [dcx, DESK.top - 0.02, dcz]);
box(desk, M.WOOD_DARK, 0.36, DESK.top - 0.04, DESK.z1 - DESK.z0 - 0.04, [DESK.x1 - 0.2, (DESK.top - 0.04) / 2, dcz]); // шүүгээ
for (let k = 0; k < 3; k++) {
  box(desk, M.WOOD, 0.004, 0.17, 0.66, [DESK.x1 - 0.38 - 0.002, 0.6 - k * 0.2, dcz]);     // шургуулганы нүүр (ширээний урд биш, хажууд — сандал талд)
  ell(desk, M.BRASS, [0.012, 0.012, 0.012], [DESK.x1 - 0.39, 0.6 - k * 0.2, dcz], { W: 10, H: 8 });
}
for (const z of [DESK.z0 + 0.04, DESK.z1 - 0.04]) box(desk, M.WOOD_DARK, 0.05, DESK.top - 0.04, 0.05, [DESK.x0 + 0.04, (DESK.top - 0.04) / 2, z]);
box(desk, M.WOOD_DARK, 0.02, 0.18, DESK.z1 - DESK.z0 - 0.1, [DESK.x0 + 0.05, DESK.top - 0.13, dcz]);                // урд хавтас
const T = DESK.top;
// Хураасан ном
[[0.27, 0.05, 0.2, M.COVER2, 0.05], [0.25, 0.045, 0.19, M.COVER1, -0.08], [0.23, 0.04, 0.17, M.COVER3, 0.12]].reduce((y, [w, h, d, mat, ry]) => {
  box(desk, mat, w, h, d, [1.12, y + h / 2, -0.14], { ry });
  box(desk, M.PAPER, w - 0.012, h - 0.012, d + 0.004, [1.12 - 0.006, y + h / 2, -0.14], { ry });
  return y + h;
}, T);
// Цаас
for (const [x, z, ry] of [[0.82, 0.3, 0.2], [0.9, 0.22, -0.15], [0.78, 0.12, 0.45]]) box(desk, M.PAPER, 0.2, 0.003, 0.28, [x, T + 0.002, z], { ry });
// Бэхний сав (гуулин тавиур дээр хоёр шил) ба өдөн үзэг
box(desk, M.BRASS, 0.24, 0.012, 0.12, [1.05, T + 0.006, 0.33]);
for (const x of [0.99, 1.11]) {
  box(desk, M.INK, 0.06, 0.06, 0.06, [x, T + 0.042, 0.33]);
  add(desk, M.BRASS, xf(frustumG(0.018, 0.014, T + 0.072, T + 0.09, 12), { t: [x, 0, 0.33] }));
}
ell(desk, M.FEATHER, [0.016, 0.13, 0.003], [0.95, T + 0.17, 0.36], { rz: 0.55, ry: 0.4 });                   // өдний сэвэлгэр
add(desk, M.FEATHER, qxf(frustumG(0.003, 0.002, 0, 0.26, 6), qFromTo([0, 1, 0], [-0.45, 0.85, 0.05]), [0.99, T + 0.07, 0.33])); // иш

// ---------- Animation ----------
const pose = (up, fore) => armPose(up, fore);
const idle = [
  { node: 1, keys: [[0, qid()], [3, qmul(qz(0.01), qx(0.01))], [6, qid()]] },
  { node: 2, keys: [[0, qid()], [1.5, qy(0.07)], [3, qmul(qy(0.02), qx(0.03))], [4.5, qy(-0.06)], [6, qid()]] },
];
const talk = [
  { node: 1, keys: [[0, qid()], [1, qz(0.012)], [2, qmul(qz(0.004), qx(0.015))], [3, qz(-0.01)], [4, qid()]] },
  { node: 2, keys: [[0, qid()], [0.5, qx(0.07)], [1, qmul(qy(0.1), qx(-0.02))], [1.5, qx(0.05)],
                    [2, qy(0.02)], [2.5, qx(0.06)], [3, qmul(qy(-0.1), qx(-0.02))], [3.5, qx(0.05)], [4, qid()]] },
];
// Ярихдаа баруун гараа гар түшлэгээс өргөж дохино; зүүн гартаа барьсан номоо бага зэрэг хөдөлгөнө
const rPoses = [[0, R_UP, R_FORE], [0.8, [-0.08, -0.27, 0.1], [0.15, 0.4, 0.9]], [1.6, [-0.09, -0.27, 0.07], [0.05, 0.12, 1]],
                [2.4, [-0.08, -0.27, 0.12], [0.25, 0.5, 0.83]], [3.3, R_UP, [0.03, 0.03, 1]], [4, R_UP, R_FORE]].map(([t, u, f]) => [t, ...pose(u, f)]);
const lPoses = [[0, L_UP, L_FORE], [1.2, [0.13, -0.24, 0.12], [0.4, 0.18, 0.9]], [2.6, [0.13, -0.24, 0.09], [0.43, 0.09, 0.9]], [4, L_UP, L_FORE]]
  .map(([t, u, f]) => [t, ...pose(u, f)]);
talk.push({ node: 4, keys: rPoses.map(([t, s]) => [t, s]) }, { node: 5, keys: rPoses.map(([t, , e]) => [t, e]) },
          { node: 6, keys: lPoses.map(([t, s]) => [t, s]) }, { node: 7, keys: lPoses.map(([t, , e]) => [t, e]) });

const nodes = [
  { name: 'Scholar', translation: [-0.48, 0, 0], children: [1, 8, 9, 10] },   // сандал + ширээг голлуулна (хүн зүүн тийш)                                                       // 0
  { name: 'Body', mesh: 0, translation: [0, HIP_Y, BODY_Z], rotation: qid(), children: [2, 4, 6] },   // 1
  { name: 'Head', mesh: 1, translation: [0, HEAD_Y - BASE, 0], rotation: qid(), children: [3] },      // 2
  { name: 'Mouth', mesh: 2, translation: MOUTH_POS, scale: [1, 0.15, 1] },                            // 3
  { name: 'R_Shoulder', mesh: 3, translation: [-SH_X, SH_Y - BASE, 0], rotation: R_SH_REST, children: [5] }, // 4
  { name: 'R_Elbow', mesh: 4, translation: [0, -UPPER, 0], rotation: R_EL_REST },                     // 5
  { name: 'L_Shoulder', mesh: 5, translation: [SH_X, SH_Y - BASE, 0], rotation: L_SH_REST, children: [7] }, // 6
  { name: 'L_Elbow', mesh: 6, translation: [0, -UPPER, 0], rotation: L_EL_REST },                     // 7
  { name: 'Legs', mesh: 7 }, { name: 'Chair', mesh: 8 }, { name: 'Desk', mesh: 9 },                    // 8, 9, 10
];
const out = join(HERE, '..', 'models', 'scholar.glb');
const total = writeGlb(out, {
  generator: 'ar-turshilt make-scholar.mjs', sceneName: 'Scholar', materials,
  meshes: [
    { name: 'Body', mesh: mapMesh(upper, { t: [0, -BASE, 0] }) },
    { name: 'Head', mesh: head }, { name: 'Mouth', mesh: mouth },
    { name: 'R_UpperArm', mesh: upperArm() }, { name: 'R_ForeArm', mesh: foreArm() },
    { name: 'L_UpperArm', mesh: upperArm() }, { name: 'L_ForeArm', mesh: foreArm(openBook) },
    { name: 'Legs', mesh: legs }, { name: 'Chair', mesh: chair }, { name: 'Desk', mesh: desk },
  ],
  nodes,
  animations: [{ name: 'Idle', tracks: idle }, { name: 'Talk', tracks: talk }],
});
console.log(`OK: models/scholar.glb (${(total / 1024).toFixed(1)} KB)  L hand ${L_HAND.map((c) => c.toFixed(2))}  R elbow ${elbowOf(SH_R, R_SH_REST).map((c) => c.toFixed(2))}`);
