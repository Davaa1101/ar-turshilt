// Ли Юань (Тан улсыг үндэслэгч, 566–635) — "Хичээл 1"-ийн хөрөг зурагт тулгуурласан стилжүүлсэн 3D загвар.
// Ажиллуулах: node tools/make-liyuan.mjs  ->  models/liyuan.glb
// Хөрөг дээрх шиг: гүн шар дээл, мөр/цээж/хормойд өнгөлөг луут дугуй хээ, өндөр хар малгай (футоу) ба ард нь унжсан тууз,
// эрүү бүтэн бүрхсэн урт хар сахал, цээжин дээрх хөх-цагаан хаш бүс, баруун гар нь бүсээ барьсан, зүүн гарын урт ханцуй унжсан.
// Нүүр нь +Z тал руу харна. Дүрийн баруун тал = -X.
//
// Node-ууд: Body -> Head -> Mouth (ам: scale.y-ээр нээгдэнэ, хөтөч дээр дуу хоолойтой синк хийнэ)
//                -> R_Shoulder -> R_Elbow -> R_Sleeve,  L_Shoulder -> L_Elbow -> L_Sleeve
//   *_Sleeve: унжсан ханцуйн уут. Гарын эргэлтийг эсрэгээр нь эргүүлж үргэлж доош унжина.
// Animation: "Idle" (6 сек, тайван амьсгал, бага зэрэг эргэх), "Talk" (4 сек, ярихдаа гараараа дохих, толгой дохих)
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { frustumG, diskG, sphereG, boxG, xf, newMesh, add, qx, qy, qz, qid, qmul, writeGlb } from './gltf-kit.mjs';

// glTF-ийн baseColorFactor нь linear өнгө. Зургаас авсан sRGB өнгийг linear болгоно.
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hex = (h) => [0, 2, 4].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));

const M = { ROBE: 0, DRAGON: 1, GOLD: 2, SKIN: 3, HAIR: 4, BELT: 5, JADE: 6, BOOT: 7, EYE: 8, MOUTH: 9, WHITE: 10, LINING: 11, BLUE: 12, FLAME: 13, FOLD: 14 };
const materials = [
  { name: 'Shar_deel', color: hex('cfa33c'), rough: 0.75, metal: 0 },
  { name: 'Luu_hee', color: hex('7a3b2e'), rough: 0.7, metal: 0 },
  { name: 'Altan', color: hex('d9b458'), rough: 0.45, metal: 0.3 },
  { name: 'Arias', color: hex('edd5c0'), rough: 0.7, metal: 0 },
  { name: 'Har_us', color: hex('151517'), rough: 0.8, metal: 0 },
  { name: 'Hoh_bus', color: hex('3352a3'), rough: 0.5, metal: 0 },
  { name: 'Hash', color: hex('eeede6'), rough: 0.3, metal: 0 },
  { name: 'Gutal', color: hex('121214'), rough: 0.5, metal: 0 },
  { name: 'Nud', color: hex('0a0a0a'), rough: 0.3, metal: 0 },
  { name: 'Am', color: hex('7a2a26'), rough: 0.6, metal: 0 },
  { name: 'Tsagaan_zah', color: hex('f2f0e8'), rough: 0.8, metal: 0 },
  { name: 'Hantsuin_dotor', color: hex('9c7424'), rough: 0.8, metal: 0 },
  { name: 'Hoh_uul', color: hex('4c6fb0'), rough: 0.6, metal: 0 },
  { name: 'Ulaan_gal', color: hex('c6402a'), rough: 0.6, metal: 0 },
  { name: 'Deel_nugalaa', color: hex('8f6420'), rough: 0.8, metal: 0 },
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
  return { pos, nrm, idx: g.idx };
}
const flat = (sx, sy, sz, x = 0, y = 0, rz = 0, W = 20, H = 10) => xf(sphereG(1, W, H), { s: [sx, sy, sz], rz, t: [x, y, 0] });

// Луут дугуй хээ: алтан хүрээ, бор-улаан суурь, хөх үүл, алтан мушгирсан луу, улаан гал
function roundel(mesh, r, surf, phi, yc) {
  const put = (mat, g, off = 0.003) => add(mesh, mat, wrap(g, surf, phi, yc, off));
  put(M.GOLD, flat(r * 1.08, r * 1.08, 0.004, 0, 0, 0, 32, 12), 0.002);
  put(M.DRAGON, flat(r, r, 0.006, 0, 0, 0, 32, 12));
  for (let i = 0; i < 6; i++) { // хөх үүл
    const a = i * (Math.PI / 3) + 0.4;
    put(M.BLUE, flat(r * 0.2, r * 0.12, 0.004, Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74, a + Math.PI / 2, 12, 6), 0.005);
  }
  for (let i = 0; i < 11; i++) { // луугийн бие: төвөөс гадагш мушгирна
    const a = 0.3 + i * 0.68, rho = r * (0.12 + i * 0.05), sz = r * (0.17 - i * 0.009);
    put(M.GOLD, flat(sz, sz * 0.75, 0.004, Math.cos(a) * rho, Math.sin(a) * rho, a, 12, 6), 0.006);
  }
  put(M.GOLD, flat(r * 0.2, r * 0.16, 0.005, -r * 0.05, r * 0.1, 0, 12, 6), 0.007); // луугийн толгой
  for (const [x, y] of [[0.42, -0.45], [-0.5, -0.3], [0.1, 0.55]]) put(M.FLAME, flat(r * 0.07, r * 0.1, 0.004, x * r, y * r, 0, 8, 6), 0.008);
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
// Хормойн луут хээ (хөрөг дээр зүүн доод талд, том)
roundel(body, 0.15, SKIRT, Math.asin(-0.1 / 0.3), 0.72);
// Цээж, мөр, бүсний дээгүүр унжсан хормой
add(body, M.ROBE, xf(frustumG(TORSO.r0, TORSO.r1, TORSO.y0, TORSO.y1), { s: [1, 1, TORSO.zs] }));
add(body, M.ROBE, xf(frustumG(0.262, 0.1, 1.4, 1.5), { s: [1, 1, TORSO.zs] }));
add(body, M.ROBE, xf(diskG(0.1, 1.5, true), { s: [1, 1, TORSO.zs] }));
add(body, M.ROBE, xf(frustumG(0.252, 0.268, 1.05, 1.13), { s: [1, 1, 0.79] }));
roundel(body, 0.12, TORSO, 0, 1.22);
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
add(head, M.SKIN, xf(sphereG(0.108), { s: [1.0, 1.1, 1], t: [0, 0.13, 0] }));
add(head, M.SKIN, xf(sphereG(0.1, 24, 12), { s: [1.02, 0.7, 0.92], t: [0, 0.085, 0.004] })); // дүүрэн доод нүүр, хацар
for (const sx of [-1, 1]) {
  add(head, M.SKIN, xf(sphereG(0.024, 12, 8), { s: [0.5, 1, 0.8], t: [sx * 0.106, 0.13, 0] }));     // чих
  add(head, M.EYE, xf(sphereG(0.011, 12, 8), { s: [1.6, 0.5, 0.6], t: [sx * 0.037, 0.148, 0.097] })); // нүд
  add(head, M.HAIR, xf(boxG(0.05, 0.012, 0.012), { rz: sx * 0.2, t: [sx * 0.04, 0.17, 0.1] }));   // өтгөн хөмсөг
  add(head, M.HAIR, xf(sphereG(1, 12, 8), { s: [0.007, 0.034, 0.008], rz: sx * 0.86, t: [sx * 0.03, 0.088, 0.104] })); // унжсан сахал (уруулын)
  add(head, M.HAIR, xf(sphereG(1, 12, 8), { s: [0.018, 0.055, 0.035], t: [sx * 0.096, 0.095, 0.025] })); // шанааны сахал
}
add(head, M.SKIN, xf(sphereG(0.019, 12, 8), { s: [0.95, 1.3, 1], t: [0, 0.12, 0.108] }));   // хамар
// Эрүүг бүрхсэн сахал + цээж хүртэл унжсан урт сахал (урагш хазайсан тул цээжинд шингэхгүй)
add(head, M.HAIR, xf(sphereG(1, 24, 12), { s: [0.095, 0.055, 0.075], t: [0, 0.04, 0.035] }));
add(head, M.HAIR, xf(frustumG(0.012, 0.085, -0.3, 0, 32), { s: [1, 1, 0.42], rx: -0.62, t: [0, 0.04, 0.075] }));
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
const MOUTH_POS = [0, 0.077, 0.102];
const mouth = newMesh();
add(mouth, M.MOUTH, xf(sphereG(1, 16, 10), { s: [0.027, 0.017, 0.009] }));

// ---------- Гар (өргөн ханцуйтай) ----------
const SH_Y = 1.42, SH_X = 0.27, UPPER = 0.3, FORE = 0.25;
const ARM = { r0: 0.105, r1: 0.088, y0: -UPPER, y1: 0, zs: 1 };
function upperArm(side) {
  const m = newMesh();
  add(m, M.ROBE, sphereG(0.092, 20, 12));
  add(m, M.ROBE, frustumG(ARM.r0, ARM.r1, ARM.y0, ARM.y1, 28));
  roundel(m, 0.085, ARM, side * 0.45, -0.1); // мөрний луут хээ (урдаас харагдана)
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
