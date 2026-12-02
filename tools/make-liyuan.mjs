// Ли Юань (Тан улсыг үндэслэгч, 566–635) — "Хичээл 1"-ийн хөрөг зурагт тулгуурласан стилжүүлсэн 3D загвар.
// Ажиллуулах: node tools/make-liyuan.mjs  ->  models/liyuan.glb
// Хөрөг дээрх шиг: шар дээл, мөр/цээж/хормойд зургаас шууд тайрсан луут хээ (текстур), нүүр нь хөргийн нүүр (текстур), өндөр хар малгай (футоу) ба ард нь унжсан тууз,
// эрүү бүтэн бүрхсэн урт хар сахал, цээжин дээрх хөх-цагаан хаш бүс, баруун гар нь бүсээ барьсан, зүүн гарын урт ханцуй унжсан.
// Нүүр нь +Z тал руу харна. Дүрийн баруун тал = -X.
//
// Node-ууд: Body -> Head -> Mouth (ам: scale.y-ээр нээгдэнэ, хөтөч дээр дуу хоолойтой синк хийнэ)
//                -> R_Shoulder -> R_Elbow -> R_Sleeve,  L_Shoulder -> L_Elbow -> L_Sleeve
//   *_Sleeve: унжсан ханцуйн уут. Гарын эргэлтийг эсрэгээр нь эргүүлж үргэлж доош унжина.
// Animation: "Idle" (6 сек, тайван амьсгал, бага зэрэг эргэх), "Talk" (4 сек, ярихдаа гараараа дохих, толгой дохих)
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { frustumG, diskG, sphereG, boxG, gridG, xf, newMesh, add, qx, qy, qz, qid, qmul, writeGlb } from './gltf-kit.mjs';
import { decodePNG, encodePNG, sample } from './png.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

// glTF-ийн baseColorFactor нь linear өнгө. sRGB өнгийг linear болгоно.
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hex = (h) => [0, 2, 4].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));

// ---------- Хөрөг зургаас текстур ----------
// tools/ref/liyuan-portrait.png (518×962) — «Хичээл 1»-ийн хөрөг. Нүүр, луут хээнүүдийг эндээс тайрч авна.
// Зургийн гэрэл зураг бүдэг/гялбаатай тул өнгийг тодруулна (ханалт ×1.7), материалын өнгийг ч мөн адил хувиргасан дундаж өнгөөр авна.
const portrait = decodePNG(readFileSync(join(HERE, 'ref', 'liyuan-portrait.png')));
const SAT = 1.7, GAIN = 1.05;
// Бараан хэсгийг (сахал, бэх) тодруулахгүй — эс тэгвээс саарал-хөх сахал нил ягаан болно. contrast: нүүрний зураасыг тодруулна.
const grade = ([r, g, b], contrast = 1) => {
  const L = 0.299 * r + 0.587 * g + 0.114 * b;
  const t = Math.min(1, Math.max(0, (L - 60) / 90)), s = SAT * (0.25 + 0.75 * t * t * (3 - 2 * t));
  return [r, g, b].map((c) => Math.max(0, Math.min(255, ((L + (c - L) * s) * GAIN - 150) * contrast + 150)));
};
const avgPx = (x0, y0, w, h) => {
  const s = [0, 0, 0];
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) for (let c = 0; c < 3; c++) s[c] += portrait.data[(y * portrait.w + x) * 4 + c];
  return s.map((v) => v / (w * h));
};
const toLin = (rgb) => rgb.map((c) => lin(c / 255));
const ROBE_RGB = grade(avgPx(320, 470, 20, 30).map((c, i) => (c + avgPx(250, 480, 20, 20)[i]) / 2)); // дээлийн цэвэр хэсгүүд
const SKIN_RGB = grade(avgPx(268, 196, 14, 14));                                                     // хацар
// Текстур: (cx, cy) төвтэй, (rx, ry) радиустай эллипсийг size×size болгоно. Ирмэгээрээ fill өнгө рүү зөөлөн шилжинэ
// (материалын өнгөтэй ижил тул заадас харагдахгүй). inner: тэр радиусаас дотогш бүрэн зураг.
function cropTex({ cx, cy, rx, ry, size = 128, fill, inner = 0.72, rot = 0, contrast = 1.2 }) {
  const data = new Uint8Array(size * size * 4);
  const cs = Math.cos(rot), sn = Math.sin(rot);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + 0.5) / size * 2 - 1, v = (j + 0.5) / size * 2 - 1;
    const px = cx + (u * cs - v * sn) * rx, py = cy + (u * sn + v * cs) * ry;
    const c = grade(sample(portrait, px, py), contrast);
    const d = Math.hypot(u, v), t = Math.min(1, Math.max(0, (d - inner) / (1 - inner)));
    const k = t * t * (3 - 2 * t);
    const o = (j * size + i) * 4;
    for (let ch = 0; ch < 3; ch++) data[o + ch] = Math.round(c[ch] * (1 - k) + fill[ch] * k);
    data[o + 3] = 255;
  }
  return encodePNG({ w: size, h: size, data });
}
// Нүүр: толгойн локал координат (x, y) ↔ зургийн пиксел. Нүд (244,189)/(276,193), хамрын үзүүр (260,214), ам (254,234).
const FACE_K = 0.0022;            // м/пиксел (нүд хоорондын зай 32 px ≈ 7 см)
const FACE_C = [260, 191, 0.15];  // зургийн (260,191) цэг -> толгойн y = 0.15 (нүдний түвшин), x = 0
const FACE_BOX = { x0: -0.08, x1: 0.09, y0: 0.02, y1: 0.2 };
const facePx = (x, y) => [FACE_C[0] + x / FACE_K, FACE_C[1] + (FACE_C[2] - y) / FACE_K];
function faceTex(size = 128) {
  const [ax, ay] = facePx(FACE_BOX.x0, FACE_BOX.y1), [bx, by] = facePx(FACE_BOX.x1, FACE_BOX.y0);
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const px = ax + (bx - ax) * (i + 0.5) / size, py = ay + (by - ay) * (j + 0.5) / size;
    const c = grade(sample(portrait, px, py), 1.3); // нүд, хөмсөгийг тодруулна
    // Нүүрний эллипсээс гадна (дэвсгэр, малгай, чих) арьсны өнгө рүү шилжинэ
    const d = Math.hypot((px - 266) / 31, (py - 207) / 39), t = Math.min(1, Math.max(0, (d - 0.78) / 0.22));
    const k = t * t * (3 - 2 * t), o = (j * size + i) * 4;
    for (let ch = 0; ch < 3; ch++) data[o + ch] = Math.round(c[ch] * (1 - k) + SKIN_RGB[ch] * k);
    data[o + 3] = 255;
  }
  return encodePNG({ w: size, h: size, data });
}

const M = { ROBE: 0, FACE: 1, ROUNDEL: 2, SKIN: 3, HAIR: 4, BELT: 5, JADE: 6, BOOT: 7, SH_R: 8, MOUTH: 9, WHITE: 10, LINING: 11, SH_L: 12, FOLD: 13 };
const TEX = (texture) => ({ color: [1, 1, 1], rough: 0.75, metal: 0, texture });
const materials = [
  { name: 'Shar_deel', color: toLin(ROBE_RGB), rough: 0.75, metal: 0 },
  { name: 'Nuur', ...TEX(faceTex(128)), rough: 0.7 },
  // Хормойн том луут хээ (зургийн зүүн доод талд, бүтэн тойрог)
  { name: 'Luu_hee', ...TEX(cropTex({ cx: 217, cy: 578, rx: 72, ry: 72, size: 256, fill: ROBE_RGB, inner: 0.8 })) },
  { name: 'Arias', color: toLin(SKIN_RGB), rough: 0.7, metal: 0 },
  { name: 'Har_us', color: hex('1c1d28'), rough: 0.8, metal: 0 },
  { name: 'Hoh_bus', color: hex('3352a3'), rough: 0.5, metal: 0 },
  { name: 'Hash', color: hex('eeede6'), rough: 0.3, metal: 0 },
  { name: 'Gutal', color: hex('121214'), rough: 0.5, metal: 0 },
  // Мөрний луу: баруун мөр (зураг дээр зүүн талд), зүүн мөр (зураг дээр баруун талд)
  { name: 'Mor_luu_baruun', ...TEX(cropTex({ cx: 175, cy: 268, rx: 42, ry: 42, size: 128, fill: ROBE_RGB, inner: 0.7 })) },
  { name: 'Am', color: hex('5a2224'), rough: 0.6, metal: 0 },
  { name: 'Tsagaan_zah', color: hex('f2f0e8'), rough: 0.8, metal: 0 },
  { name: 'Hantsuin_dotor', color: toLin(ROBE_RGB.map((c) => c * 0.72)), rough: 0.8, metal: 0 },
  { name: 'Mor_luu_zuun', ...TEX(cropTex({ cx: 356, cy: 308, rx: 38, ry: 64, size: 128, fill: ROBE_RGB, inner: 0.7 })) },
  { name: 'Deel_nugalaa', color: toLin(ROBE_RGB.map((c) => c * 0.62)), rough: 0.8, metal: 0 },
];

// ---------- Туслах: хавтгай хээг конус/цилиндр гадаргуу дээр нааж ороох ----------
// g: (x = гадаргуу дагуу хэвтээ, y = босоо, z = гадагш) локал координаттай хээ.
// surf: {r0, r1, y0, y1, zs} — frustumG(r0, r1, y0, y1)-ийг z-ээр zs дахин шахсан гадаргуу. phi: хээний төвийн өнцөг (0 = урд).
function wrap(g, surf, phi, yc, off = 0.002) {
  const { r0, r1, y0, y1, zs = 1 } = surf;
  const rAt = (y) => r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  const slope = (r0 - r1) / (y1 - y0);
  const k = rAt(yc) * Math.hypot(Math.cos(phi), zs * Math.sin(phi)); // нэг радиан дахь нумын урт
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  const pos = [], nrm = [];
  for (let i = 0; i < g.pos.length; i += 3) {
    const [u, v, h] = [g.pos[i], g.pos[i + 1], g.pos[i + 2]];
    const y = yc + v, r = rAt(y), f = phi + u / k;
    const N = norm([Math.sin(f), slope, Math.cos(f) / zs]);
    const T = norm([Math.cos(f), 0, -zs * Math.sin(f)]);
    const U = norm([N[1] * T[2] - N[2] * T[1], N[2] * T[0] - N[0] * T[2], N[0] * T[1] - N[1] * T[0]]);
    pos.push(r * Math.sin(f) + N[0] * (h + off), y + N[1] * (h + off), r * zs * Math.cos(f) + N[2] * (h + off));
    const [a, b, c] = [g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]];
    nrm.push(...norm([T[0] * a + U[0] * b + N[0] * c, T[1] * a + U[1] * b + N[1] * c, T[2] * a + U[2] * b + N[2] * c]));
  }
  return g.uv ? { pos, nrm, idx: g.idx, uv: g.uv } : { pos, nrm, idx: g.idx };
}

// Зургаас тайрсан луут хээг (текстуртай тор) гадаргуу дээр наана. Ирмэг нь дээлийн өнгөтэй ижил тул заадасгүй.
function decal(mesh, mat, w, h, surf, phi, yc, off = 0.0025) {
  add(mesh, mat, wrap(gridG(w, h, 20, 20), surf, phi, yc, off));
}

// Нүүрний текстурыг толгойн урд гадаргуу дээр урдаас тусгана (projection).
// Гадаргуу = эллипсоидуудын урд гадаргуугийн зөөлөн нэгдэл (smooth max) — огтлолцол дээр гэрлийн ирмэг гарахгүй.
function faceDecal(mesh, mat, ellipsoids, { x0, x1, y0, y1 }, n = 56, off = 0.0012, K = 0.012) {
  const surf = (x, y) => {
    let best = null;
    for (const { c, r } of ellipsoids) {
      const dx = (x - c[0]) / r[0], dy = (y - c[1]) / r[1], q = 1 - dx * dx - dy * dy;
      if (q <= 0.02) continue;
      const dz = Math.sqrt(q), z = c[2] + r[2] * dz;
      const nv = [dx / r[0], dy / r[1], dz / r[2]], l = Math.hypot(...nv), nn = nv.map((v) => v / l);
      if (!best) { best = { z, n: nn }; continue; }
      const h = Math.min(1, Math.max(0, 0.5 + (z - best.z) / (2 * K)));
      const nb = best.n.map((v, i) => v * (1 - h) + nn[i] * h), lb = Math.hypot(...nb);
      best = { z: best.z * (1 - h) + z * h + K * h * (1 - h), n: nb.map((v) => v / lb) };
    }
    return best && best.n[2] > 0.25 ? best : null; // хэт хажуу тал руу харсан хэсгийг алгасна
  };
  const pos = [], nrm = [], uv = [], idx = [], ok = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = y1 - (y1 - y0) * j / n, s = surf(x, y);
    ok.push(!!s);
    pos.push(x + (s ? s.n[0] * off : 0), y + (s ? s.n[1] * off : 0), s ? s.z + s.n[2] * off : 0);
    nrm.push(...(s ? s.n : [0, 0, 1])); uv.push(i / n, j / n);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + n + 1;
    if (ok[a] && ok[b] && ok[a + 1]) idx.push(a, b, a + 1);
    if (ok[a + 1] && ok[b] && ok[b + 1]) idx.push(a + 1, b, b + 1);
  }
  add(mesh, mat, { pos, nrm, uv, idx });
}

// ---------- Бие ----------
const body = newMesh();
const SKIRT = { r0: 0.42, r1: 0.245, y0: 0.075, y1: 1.05, zs: 0.82 };
const TORSO = { r0: 0.245, r1: 0.262, y0: 1.05, y1: 1.4, zs: 0.76 };
const BELT = { r0: 0.264, r1: 0.264, y0: 1.135, y1: 1.205, zs: 0.775 };
// Гутал (хар, өөдөө эргэсэн хамартай, цагаан ултай)
for (const x of [-0.12, 0.12]) {
  add(body, M.BOOT, xf(sphereG(1), { s: [0.08, 0.07, 0.15], t: [x, 0.055, 0.07] }));
  add(body, M.BOOT, xf(sphereG(1, 12, 8), { s: [0.05, 0.035, 0.05], rx: -0.5, t: [x, 0.07, 0.19] }));
  add(body, M.WHITE, xf(frustumG(1, 1, 0, 0.014, 24), { s: [0.075, 1, 0.14], t: [x, 0, 0.07] }));
}
// Өргөн дээлийн хормой, доод захын цагаан дотор хормой
add(body, M.ROBE, xf(frustumG(SKIRT.r0, SKIRT.r1, SKIRT.y0, SKIRT.y1), { s: [1, 1, SKIRT.zs] }));
add(body, M.ROBE, xf(diskG(SKIRT.r0, SKIRT.y0, false), { s: [1, 1, SKIRT.zs] }));
add(body, M.WHITE, xf(frustumG(0.405, 0.415, 0.05, 0.08), { s: [1, 1, SKIRT.zs] }));
add(body, M.WHITE, xf(diskG(0.405, 0.05, false), { s: [1, 1, SKIRT.zs] }));
// Дээлийн нугалаа (хормой дагуу бараан зураас)
for (const [a, y0, y1] of [[-2.7, 0.1, 0.95], [-2.0, 0.1, 0.9], [-1.35, 0.1, 1.0], [-0.75, 0.12, 0.62], [-0.15, 0.1, 0.5],
                           [0.45, 0.1, 1.0], [0.95, 0.1, 0.85], [1.5, 0.1, 1.0], [2.2, 0.1, 0.95], [3.0, 0.1, 0.9]]) {
  add(body, M.FOLD, wrap(boxG(0.007, y1 - y0, 0.003), SKIRT, a, (y0 + y1) / 2, 0.001));
}
// Хормойн луут хээ (хөрөг дээр зүүн доод талд, том) — зургаас тайрсан текстур
decal(body, M.ROUNDEL, 0.34, 0.34, SKIRT, Math.asin(-0.1 / 0.3), 0.72);
// Цээж, мөр, бүсний дээгүүр унжсан хормой
add(body, M.ROBE, xf(frustumG(TORSO.r0, TORSO.r1, TORSO.y0, TORSO.y1), { s: [1, 1, TORSO.zs] }));
add(body, M.ROBE, xf(frustumG(0.262, 0.1, 1.4, 1.5), { s: [1, 1, TORSO.zs] }));
add(body, M.ROBE, xf(diskG(0.1, 1.5, true), { s: [1, 1, TORSO.zs] }));
add(body, M.ROBE, xf(frustumG(0.252, 0.268, 1.05, 1.13), { s: [1, 1, 0.79] }));
decal(body, M.ROUNDEL, 0.26, 0.26, TORSO, 0, 1.24); // цээжний луу (бүс, гарын ард)
for (const a of [-1.1, -0.55, 0.6, 1.2]) add(body, M.FOLD, wrap(boxG(0.006, 0.16, 0.003), TORSO, a, 1.3, 0.001));
// Дугуй зах + доторх цагаан зах, хүзүү
add(body, M.ROBE, frustumG(0.092, 0.082, 1.46, 1.52, 32));
add(body, M.WHITE, frustumG(0.074, 0.068, 1.5, 1.54, 32));
add(body, M.SKIN, frustumG(0.058, 0.055, 1.49, 1.58, 24));
// Хөх-цагаан хаш бүс
add(body, M.BELT, xf(frustumG(BELT.r0, BELT.r1, BELT.y0, BELT.y1), { s: [1, 1, BELT.zs] }));
for (let i = -5; i <= 5; i++) add(body, M.JADE, wrap(xf(sphereG(1, 12, 8), { s: [0.026, 0.026, 0.008] }), BELT, i * 0.33, 1.17, 0.004));

// ---------- Толгой (node: Head, тэнхлэг нь хүзүүн дээр) ----------
const HEAD_Y = 1.55;
const head = newMesh();
// Толгойн хэлбэр (эллипсоидууд). Нүүрний зургийг эдгээрийн урд гадаргуу дээр тусгана.
const HEAD_E = [
  { c: [0, 0.13, 0], r: [0.108, 0.1188, 0.108] },     // гавал
  { c: [0, 0.085, 0.004], r: [0.102, 0.07, 0.092] },  // дүүрэн доод нүүр, хацар
  { c: [0, 0.118, 0.106], r: [0.018, 0.025, 0.019] }, // хамар
];
for (const { c, r } of HEAD_E) add(head, M.SKIN, xf(sphereG(1, 32, 18), { s: r, t: c }));
// Нүүр: хөрөг зургийн нүд, хөмсөг, хамар, сахлыг шууд ашиглана
faceDecal(head, M.FACE, HEAD_E, FACE_BOX);
for (const sx of [-1, 1]) {
  add(head, M.SKIN, xf(sphereG(0.024, 12, 8), { s: [0.5, 1, 0.8], t: [sx * 0.106, 0.13, 0] }));     // чих
  add(head, M.HAIR, xf(sphereG(1, 12, 8), { s: [0.018, 0.055, 0.035], t: [sx * 0.096, 0.095, 0.025] })); // шанааны сахал
}
// Эрүүг бүрхсэн сахал + цээж хүртэл унжсан урт сахал (урагш хазайсан тул цээжинд шингэхгүй)
add(head, M.HAIR, xf(sphereG(1, 24, 12), { s: [0.092, 0.05, 0.072], t: [0, 0.005, 0.03] }));
// Урт сахал хоёр хэсэгтэй: эрүүнээс захын дээгүүр урагш, дараа нь цээжин дээгүүр доош унжина (хөрөг дээрх шиг бүс хүртэл)
const BEARD_JOINT = [0, 0.012 - 0.12 * Math.cos(0.9), 0.07 + 0.12 * Math.sin(0.9)];
add(head, M.HAIR, xf(frustumG(0.06, 0.082, -0.12, 0, 32), { s: [1, 1, 0.42], rx: -0.9, t: [0, 0.012, 0.07] }));
add(head, M.HAIR, xf(sphereG(1, 20, 10), { s: [0.06, 0.03, 0.026], t: BEARD_JOINT }));
add(head, M.HAIR, xf(frustumG(0.012, 0.06, -0.22, 0, 32), { s: [1, 1, 0.42], rx: -0.3, t: BEARD_JOINT }));
// Хар малгай (幞头 футоу): духны тууз, урд намхан бөмбөгөр, ард өндөр бөмбөгөр, ард уясан хоёр тууз мөр хүртэл унжина
add(head, M.HAIR, xf(frustumG(0.112, 0.108, 0.188, 0.25, 40), { s: [1, 1, 1.04] }));
add(head, M.HAIR, xf(sphereG(0.11, 32, 16), { s: [1, 0.45, 1.04], t: [0, 0.25, 0] }));
add(head, M.HAIR, xf(sphereG(0.085, 24, 14), { s: [1.08, 1.3, 0.98], t: [0, 0.305, -0.03] }));
add(head, M.HAIR, xf(sphereG(0.03, 12, 8), { t: [0, 0.26, -0.1] }));
for (const sx of [-1, 1]) {
  add(head, M.HAIR, xf(boxG(0.034, 0.19, 0.006), { rz: sx * 0.5, t: [sx * 0.085, 0.16, -0.105] }));
  add(head, M.HAIR, xf(boxG(0.034, 0.2, 0.006), { rz: sx * 0.15, t: [sx * 0.14, -0.01, -0.11] }));
}

// Ам (node: Mouth) — ярихад scale.y нь өсөж нээгдэнэ
// Хөрөг дээрх амны байрлал (254,234) -> толгойн (x, y); z нь нүүрний гадаргуу дээр
const MOUTH_POS = (() => {
  const x = (254 - FACE_C[0]) * FACE_K, y = FACE_C[2] - (234 - FACE_C[1]) * FACE_K;
  let z = 0;
  for (const { c, r } of HEAD_E) {
    const q = 1 - ((x - c[0]) / r[0]) ** 2 - ((y - c[1]) / r[1]) ** 2;
    if (q > 0) z = Math.max(z, c[2] + r[2] * Math.sqrt(q));
  }
  return [x, y, z + 0.002];
})();
const mouth = newMesh();
add(mouth, M.MOUTH, xf(sphereG(1, 16, 10), { s: [0.021, 0.014, 0.008] }));

// ---------- Гар (өргөн ханцуйтай) ----------
const SH_Y = 1.42, SH_X = 0.27, UPPER = 0.3, FORE = 0.25;
const ARM = { r0: 0.105, r1: 0.088, y0: -UPPER, y1: 0, zs: 1 };
function upperArm(side) {
  const m = newMesh();
  add(m, M.ROBE, sphereG(0.092, 20, 12));
  add(m, M.ROBE, frustumG(ARM.r0, ARM.r1, ARM.y0, ARM.y1, 28));
  // Мөрний луу (зургаас тайрсан, урдаас харагдана)
  if (side < 0) decal(m, M.SH_R, 0.22, 0.22, ARM, -0.4, -0.13);
  else decal(m, M.SH_L, 0.18, 0.28, ARM, 0.4, -0.15);
  return m;
}
function foreArm() {
  const m = newMesh();
  add(m, M.ROBE, sphereG(0.1, 20, 12));
  add(m, M.ROBE, frustumG(0.135, 0.1, -FORE, 0, 28));    // өргөн ханцуй
  add(m, M.LINING, diskG(0.132, -FORE, false, 28));        // ханцуйн дотор
  add(m, M.SKIN, xf(sphereG(0.045, 16, 10), { s: [0.85, 1.25, 0.6], t: [0, -0.285, 0] }));
  add(m, M.SKIN, xf(sphereG(0.016, 10, 8), { s: [1, 1.6, 1], t: [0.038, -0.27, 0.012] }));
  return m;
}
// Унжсан ханцуйн уут (node нь дэлхийн тэнхлэгтэй зэрэгцсэн: -Y = доош)
function sleeveBag(s, c) {
  const m = newMesh();
  add(m, M.ROBE, xf(sphereG(1, 24, 14), { s, t: c }));
  add(m, M.FOLD, xf(boxG(0.006, s[1] * 1.4, 0.004), { t: [c[0] + s[0] * 0.3, c[1], c[2] + s[2] * 0.97] }));
  return m;
}

// ---------- Quaternion туслах ----------
const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
const rotV = (q, v) => { const p = qmul(qmul(q, [...v, 0]), qconj(q)); return [p[0], p[1], p[2]]; };
function qFromTo(a, b) { // a векторыг b рүү эргүүлэх хамгийн богино эргэлт
  const n = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
  a = n(a); b = n(b);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return n([c[0], c[1], c[2], 1 + d]);
}
const DOWN = [0, -1, 0];

// ---------- Байрлал (rest pose) ----------
// Баруун гар (-X): тохой нь гадагш-урагш, шуу нь биеийн өмнүүр хэвтээ, нударга нь бүсний голд.
const R_SH_REST = qFromTo(DOWN, [-0.13, -0.87, 0.47]);
const R_FORE_WORLD = qFromTo(DOWN, [0.92, -0.04, 0.38]);
const R_EL_REST = qmul(qconj(R_SH_REST), R_FORE_WORLD);
// Зүүн гар (+X): ханцуйтайгаа сул унжина, гар нь урт ханцуйн дотор нуугдана
const L_SH_REST = qz(0.15);
const L_EL_REST = qx(-0.3);

// ---------- Animation ----------
// Idle: 6 сек, тайван бие ганхах, толгой бага зэрэг эргэх
const idle = [
  { node: 1, keys: [[0, qid()], [3, qz(0.012)], [6, qid()]] },
  { node: 2, keys: [[0, qid()], [1.5, qy(0.08)], [3, qmul(qy(0.02), qx(0.03))], [4.5, qy(-0.07)], [6, qid()]] },
  { node: 6, keys: [[0, L_SH_REST], [3, qmul(qz(0.17), qx(-0.05))], [6, L_SH_REST]] },
];
// Talk: 4 сек давталт. Зүүн гараараа урагш дохиж, алгаа дэлгэнэ; толгой дохиж, эргэнэ; бие бага зэрэг хөдөлнө.
const talk = [
  { node: 1, keys: [[0, qid()], [1, qz(0.018)], [2, qmul(qz(0.005), qx(0.012))], [3, qz(-0.015)], [4, qid()]] },
  { node: 2, keys: [[0, qid()], [0.5, qx(0.06)], [1, qmul(qy(0.12), qx(-0.02))], [1.5, qx(0.05)],
                    [2, qy(0.02)], [2.5, qx(0.06)], [3, qmul(qy(-0.13), qx(-0.02))], [3.5, qx(0.05)], [4, qid()]] },
  { node: 6, keys: [[0, L_SH_REST], [0.8, qmul(qz(0.38), qx(-0.32))], [1.6, qmul(qz(0.24), qx(-0.22))],
                    [2.4, qmul(qz(0.45), qx(-0.28))], [3.3, qmul(qz(0.22), qx(-0.2))], [4, L_SH_REST]] },
  { node: 7, keys: [[0, L_EL_REST], [0.8, qmul(qy(0.95), qx(-1.0))], [1.6, qmul(qy(0.5), qx(-0.7))],
                    [2.4, qmul(qy(1.05), qx(-0.9))], [3.3, qmul(qy(0.3), qx(-0.55))], [4, L_EL_REST]] },
  { node: 4, keys: [[0, R_SH_REST], [2, qmul(R_SH_REST, qx(-0.06))], [4, R_SH_REST]] },
];
// Ханцуйн уут: мөр × тохойн эргэлтийн эсрэг эргэлт -> үргэлж доош унжина
function sleeveTrack(tracks, shNode, elNode, shRest, elRest, sleeveNode) {
  const sh = tracks.find((t) => t.node === shNode), el = tracks.find((t) => t.node === elNode);
  const times = [...new Set([...(sh?.keys || []), ...(el?.keys || [])].map((k) => k[0]))].sort((a, b) => a - b);
  if (!times.length) return;
  const at = (tr, rest, t) => (tr?.keys.find((k) => Math.abs(k[0] - t) < 1e-6)?.[1]) || (tr ? null : rest);
  const keys = times.map((t) => {
    const a = at(sh, shRest, t) || shRest, b = at(el, elRest, t) || elRest;
    return [t, qconj(qmul(a, b))];
  });
  tracks.push({ node: sleeveNode, keys });
}
sleeveTrack(idle, 6, 7, L_SH_REST, L_EL_REST, 9);
sleeveTrack(talk, 6, 7, L_SH_REST, L_EL_REST, 9);
sleeveTrack(talk, 4, 5, R_SH_REST, R_EL_REST, 8);

const nodes = [
  { name: 'LiYuan', children: [1] },                                                            // 0
  { name: 'Body', mesh: 0, rotation: qid(), children: [2, 4, 6] },                              // 1
  { name: 'Head', mesh: 1, translation: [0, HEAD_Y, 0], rotation: qid(), children: [3] },       // 2
  { name: 'Mouth', mesh: 2, translation: MOUTH_POS, scale: [1, 0.15, 1] },                      // 3
  { name: 'R_Shoulder', mesh: 3, translation: [-SH_X, SH_Y, 0], rotation: R_SH_REST, children: [5] }, // 4
  { name: 'R_Elbow', mesh: 4, translation: [0, -UPPER, 0], rotation: R_EL_REST, children: [8] }, // 5
  { name: 'L_Shoulder', mesh: 5, translation: [SH_X, SH_Y, 0], rotation: L_SH_REST, children: [7] },  // 6
  { name: 'L_Elbow', mesh: 6, translation: [0, -UPPER, 0], rotation: L_EL_REST, children: [9] }, // 7
  { name: 'R_Sleeve', mesh: 7, translation: [0, -0.13, 0], rotation: qconj(R_FORE_WORLD) },     // 8
  { name: 'L_Sleeve', mesh: 8, translation: [0, -0.2, 0], rotation: qconj(qmul(L_SH_REST, L_EL_REST)) }, // 9
];

// Шалгалт: баруун нударга бүсний өмнө байх ёстой
const elbowW = rotV(R_SH_REST, [0, -UPPER, 0]).map((c, i) => c + [-SH_X, SH_Y, 0][i]);
const handW = rotV(R_FORE_WORLD, [0, -0.285, 0]).map((c, i) => c + elbowW[i]);
console.log('R elbow', elbowW.map((c) => c.toFixed(2)).join(','), ' R hand', handW.map((c) => c.toFixed(2)).join(','));

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'models', 'liyuan.glb');
const total = writeGlb(out, {
  generator: 'ar-turshilt make-liyuan.mjs',
  sceneName: 'Li Yuan',
  materials,
  meshes: [
    { name: 'Body', mesh: body },
    { name: 'Head', mesh: head },
    { name: 'Mouth', mesh: mouth },
    { name: 'R_UpperArm', mesh: upperArm(-1) },
    { name: 'R_ForeArm', mesh: foreArm() },
    { name: 'L_UpperArm', mesh: upperArm(1) },
    { name: 'L_ForeArm', mesh: foreArm() },
    { name: 'R_SleeveBag', mesh: sleeveBag([0.15, 0.12, 0.08], [0, -0.07, 0]) },
    { name: 'L_SleeveBag', mesh: sleeveBag([0.1, 0.21, 0.085], [0, -0.13, -0.02]) },
  ],
  nodes,
  animations: [{ name: 'Idle', tracks: idle }, { name: 'Talk', tracks: talk }],
});
console.log(`OK: models/liyuan.glb (${(total / 1024).toFixed(1)} KB, animations: Idle 6s, Talk 4s)`);
