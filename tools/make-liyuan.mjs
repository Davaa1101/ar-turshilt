// Ли Юань (Тан улсыг үндэслэгч, 566–635) — "Хичээл 1"-ийн хөрөг зурагт тулгуурласан стилжүүлсэн 3D загвар.
// Ажиллуулах: node tools/make-liyuan.mjs  ->  models/liyuan.glb (хаан ширээн дээр суусан), models/liyuan-standing.glb (зогсож буй)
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
import { frustumG, diskG, sphereG, superG, boxG, gridG, xf, newMesh, add, qx, qy, qz, qid, qmul, writeGlb } from './gltf-kit.mjs';
import { decodePNG, encodePNG, sample } from './png.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

// glTF-ийн baseColorFactor нь linear өнгө. sRGB өнгийг linear болгоно.
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hex = (h) => [0, 2, 4].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));

// ---------- Хөрөг зургаас текстур ----------
// markers/liyuan.png (518×962) — «Хичээл 1»-ийн хөрөг. Нүүр, луут хээнүүдийг эндээс тайрч авна.
// Зургийн гэрэл зураг бүдэг/гялбаатай тул өнгийг тодруулна (ханалт ×1.7), материалын өнгийг ч мөн адил хувиргасан дундаж өнгөөр авна.
const portrait = decodePNG(readFileSync(join(HERE, '..', 'markers', 'liyuan.png')));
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
// ---------- Нүүр: хөргийн хэмжээсээр ----------
// Хөрөг дээр нүүр бага зэрэг (дүрийн баруун тийш) эргэсэн тул урдаас харахад тэгш биш харагддаг.
// Иймээс нүүрний ойрын (зураг дээрх баруун) хагасыг авч, эргэлтийн нарийслыг засаж (FACE_SX), хамрын голоор толин тусгал хийнэ.
// Хөрөг дээрх хэмжээ (пиксел): хамар/амны гол x=256, нүд y=192.5 (x=277), хөмсөг 180, хамрын үзүүр 216, ам 236, эрүү 248,
// нүүрний ирмэг x=304, чих 306–320, малгайн хормой ~175, урд оройн дээд 143, арын оройн дээд 119.
const FACE_K = 0.0021;    // м/пиксел (нүд хоорондын зай ≈ 6.7 см, нүүрний өргөн ≈ 15 см)
const FACE_SX = 0.76;     // ойрын хагасын хэвтээ нарийсал (эргэлтийн засвар)
const NOSE_SX = 256, EYE_SY = 192.5, EYE_Y = 0.155;
const fy = (sy) => EYE_Y - (sy - EYE_SY) * FACE_K;                    // зургийн y -> толгойн y
const fx = (sx) => (sx - NOSE_SX) * FACE_SX * FACE_K;                  // зургийн x (ойрын хагас) -> толгойн |x|
const facePx = (x, y) => [NOSE_SX + Math.abs(x) / (FACE_K * FACE_SX), EYE_SY + (EYE_Y - y) / FACE_K];
const FACE_BOX = { x0: -0.09, x1: 0.09, y0: 0.022, y1: 0.2 };
const FACE_MASK = { cy: 0.115, rx: fx(304), ry: 0.088 };              // нүүрний хүрээ (гадна нь арьсны өнгө)
function faceTex(size = 160) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = FACE_BOX.x0 + (FACE_BOX.x1 - FACE_BOX.x0) * (i + 0.5) / size;
    const y = FACE_BOX.y1 - (FACE_BOX.y1 - FACE_BOX.y0) * (j + 0.5) / size;
    const c = grade(sample(portrait, ...facePx(x, y)), 1.3); // нүд, хөмсөгийг тодруулна
    const d = Math.hypot(x / FACE_MASK.rx, (y - FACE_MASK.cy) / FACE_MASK.ry), t = Math.min(1, Math.max(0, (d - 0.82) / 0.18));
    const k = t * t * (3 - 2 * t), o = (j * size + i) * 4;
    for (let ch = 0; ch < 3; ch++) data[o + ch] = Math.round(c[ch] * (1 - k) + SKIN_RGB[ch] * k);
    data[o + 3] = 255;
  }
  return encodePNG({ w: size, h: size, data });
}

const M = { ROBE: 0, FACE: 1, ROUNDEL: 2, SKIN: 3, HAIR: 4, BELT: 5, JADE: 6, BOOT: 7, SH_R: 8, MOUTH: 9, WHITE: 10, LINING: 11, SH_L: 12, FOLD: 13, LACQUER: 14, GOLD: 15, CUSHION: 16, FLAME: 17 };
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
  // Хаан ширээ
  { name: 'Ulaan_lak', color: hex('8c1d18'), rough: 0.35, metal: 0 },
  { name: 'Altan', color: hex('d8a93c'), rough: 0.32, metal: 0.65 },
  { name: 'Shar_dere', color: hex('e2b437'), rough: 0.6, metal: 0 },
  { name: 'Ulaan_suvd', color: hex('c8321e'), rough: 0.4, metal: 0 },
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

// Толгойн урд гадаргуу: эллипсоидуудын зөөлөн нэгдэл (smooth max) — огтлолцол дээр гэрлийн ирмэг гарахгүй.
function frontSurf(ellipsoids, x, y, K = 0.012) {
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
}
// Нүүрний текстурыг толгойн урд гадаргуу дээр урдаас тусгана (projection).
// Босоо тэнхлэгийн дагуух эллипс огтлолуудаас гөлгөр гадаргуу: keys = [[y, a, b, zc], ...] (y өсөх дарааллаар)
function loftY(keys, sub = 4, W = 48) {
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  const rows = [];
  for (let i = 0; i < keys.length - 1; i++) for (let j = 0; j < (i === keys.length - 2 ? sub + 1 : sub); j++) {
    const t = j / sub, k = (q) => keys[Math.max(0, Math.min(keys.length - 1, q))];
    rows.push([0, 1, 2, 3].map((c) => cr(k(i - 1)[c], k(i)[c], k(i + 1)[c], k(i + 2)[c], t)));
  }
  const pos = [], nrm = [], idx = [], C = W + 1, R = rows.length;
  const P = (r, q) => { const [y, a, b, zc] = rows[r], ph = (q / W) * Math.PI * 2; return [a * Math.cos(ph), y, zc + b * Math.sin(ph)]; };
  for (let r = 0; r < R; r++) for (let q = 0; q < C; q++) {
    const p = P(r, q), up = P(Math.min(R - 1, r + 1), q), dn = P(Math.max(0, r - 1), q), nx = P(r, q + 1), pv = P(r, q - 1);
    const dv = [0, 1, 2].map((i) => up[i] - dn[i]), dh = [0, 1, 2].map((i) => nx[i] - pv[i]);
    let n = [dv[1] * dh[2] - dv[2] * dh[1], dv[2] * dh[0] - dv[0] * dh[2], dv[0] * dh[1] - dv[1] * dh[0]];
    const out = [p[0], 0, p[2] - rows[r][3]];
    if (n[0] * out[0] + n[2] * out[2] < 0) n = n.map((c) => -c);
    const l = Math.hypot(...n) || 1;
    pos.push(...p); nrm.push(n[0] / l, n[1] / l, n[2] / l);
  }
  for (let r = 0; r < R - 1; r++) for (let q = 0; q < W; q++) { const a = r * C + q, b = a + C; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return { pos, nrm, idx };
}

// Урдаас (−Z чиглэлд) тусгах наалт: торын цэг бүрээс урдаас цацраг тусгаж, target гурвалжнуудын хамгийн урд цэг дээр байрлуулна.
// Хэвтээ гадаргуу, гүнзгий хотгорыг (хэт сунадаг) алгасна.
function projectDecal(mesh, mat, target, { w, h, cx, cy }, n = 32, off = 0.003) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  const P = (k) => [target.pos[k * 3], target.pos[k * 3 + 1], target.pos[k * 3 + 2]];
  const tris = [];
  for (let i = 0; i < target.idx.length; i += 3) {
    const t = [target.idx[i], target.idx[i + 1], target.idx[i + 2]], v = t.map(P);
    if (Math.max(...v.map((p) => p[0])) < x0 || Math.min(...v.map((p) => p[0])) > x1 ||
        Math.max(...v.map((p) => p[1])) < y0 || Math.min(...v.map((p) => p[1])) > y1) continue;
    tris.push([t, v]);
  }
  const hit = (x, y) => {
    let best = null;
    for (const [[a, b, c], [A, B, C]] of tris) {
      const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      if (Math.abs(d) < 1e-14) continue;
      const l1 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d;
      const l2 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      const z = l1 * A[2] + l2 * B[2] + l3 * C[2];
      if (best && z <= best.z) continue;
      const nv = [0, 1, 2].map((i) => l1 * target.nrm[a * 3 + i] + l2 * target.nrm[b * 3 + i] + l3 * target.nrm[c * 3 + i]);
      const l = Math.hypot(...nv) || 1;
      best = { z, n: nv.map((v) => v / l) };
    }
    return best && best.n[2] > 0.2 ? best : null;
  };
  const pos = [], nrm = [], uv = [], idx = [], ok = [], zs = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + w * i / n, y = y1 - h * j / n, s = hit(x, y);
    ok.push(!!s); zs.push(s ? s.z : 0);
    pos.push(x + (s ? s.n[0] * off : 0), y + (s ? s.n[1] * off : 0), s ? s.z + s.n[2] * off : 0);
    nrm.push(...(s ? s.n : [0, 0, 1])); uv.push(i / n, j / n);
  }
  const step = Math.max(w, h) / n * 2.5; // хөрш цэгүүдийн гүний ялгаа үүнээс их бол (хотгор) гурвалжин зурахгүй
  const good = (...k) => k.every((q) => ok[q]) && Math.max(...k.map((q) => zs[q])) - Math.min(...k.map((q) => zs[q])) < step;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + n + 1;
    if (good(a, b, a + 1)) idx.push(a, b, a + 1);
    if (good(a + 1, b, b + 1)) idx.push(a + 1, b, b + 1);
  }
  add(mesh, mat, { pos, nrm, uv, idx });
}

function faceDecal(mesh, mat, ellipsoids, { x0, x1, y0, y1 }, n = 64, off = 0.0012) {
  const surf = (x, y) => frontSurf(ellipsoids, x, y);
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

// Mesh-ийг бүхэлд нь шилжүүлэх / нийлүүлэх
const mapMesh = (mesh, opts) => Object.fromEntries(Object.entries(mesh).map(([k, g]) => [k, xf(g, opts)]));
function mergeMesh(...meshes) {
  const out = newMesh();
  for (const m of meshes) for (const [k, g] of Object.entries(m)) add(out, Number(k), g);
  return out;
}
// Гутал (хар, өөдөө эргэсэн хамартай, цагаан ултай)
function boots(mesh, y, z) {
  for (const x of [-0.12, 0.12]) {
    add(mesh, M.BOOT, xf(sphereG(1), { s: [0.08, 0.07, 0.15], t: [x, y + 0.055, z + 0.07] }));
    add(mesh, M.BOOT, xf(sphereG(1, 12, 8), { s: [0.05, 0.035, 0.05], rx: -0.5, t: [x, y + 0.07, z + 0.19] }));
    add(mesh, M.WHITE, xf(frustumG(1, 1, 0, 0.014, 24), { s: [0.075, 1, 0.14], t: [x, y, z + 0.07] }));
  }
}

// ---------- Бие: доод хэсэг (зогсож буй) ----------
const lowerStand = newMesh();
const SKIRT = { r0: 0.42, r1: 0.245, y0: 0.075, y1: 1.05, zs: 0.82 };
const TORSO = { r0: 0.245, r1: 0.262, y0: 1.05, y1: 1.4, zs: 0.76 };
const BELT = { r0: 0.264, r1: 0.264, y0: 1.135, y1: 1.205, zs: 0.775 };
boots(lowerStand, 0, 0);
// Өргөн дээлийн хормой, доод захын цагаан дотор хормой
add(lowerStand, M.ROBE, xf(frustumG(SKIRT.r0, SKIRT.r1, SKIRT.y0, SKIRT.y1), { s: [1, 1, SKIRT.zs] }));
add(lowerStand, M.ROBE, xf(diskG(SKIRT.r0, SKIRT.y0, false), { s: [1, 1, SKIRT.zs] }));
add(lowerStand, M.WHITE, xf(frustumG(0.405, 0.415, 0.05, 0.08), { s: [1, 1, SKIRT.zs] }));
add(lowerStand, M.WHITE, xf(diskG(0.405, 0.05, false), { s: [1, 1, SKIRT.zs] }));
// Дээлийн нугалаа (хормой дагуу бараан зураас)
for (const [a, y0, y1] of [[-2.7, 0.1, 0.95], [-2.0, 0.1, 0.9], [-1.35, 0.1, 1.0], [-0.75, 0.12, 0.62], [-0.15, 0.1, 0.5],
                           [0.45, 0.1, 1.0], [0.95, 0.1, 0.85], [1.5, 0.1, 1.0], [2.2, 0.1, 0.95], [3.0, 0.1, 0.9]]) {
  add(lowerStand, M.FOLD, wrap(boxG(0.007, y1 - y0, 0.003), SKIRT, a, (y0 + y1) / 2, 0.001));
}
// Хормойн луут хээ (хөрөг дээр зүүн доод талд, том) — зургаас тайрсан текстур
decal(lowerStand, M.ROUNDEL, 0.34, 0.34, SKIRT, Math.asin(-0.1 / 0.3), 0.72);

// ---------- Бие: дээд хэсэг (цээж, бүс, зах) — суусан ч, зогссон ч ижил ----------
const upper = newMesh();
// Их бие: хүний цээж шиг — өргөн нь гүнээсээ их, цээж бага зэрэг товгор, мөр нь хүзүүнээс мөрний үзүүр хүртэл зөөлөн налуу,
// мөрний үзүүрээс гар руу бөөрөнхийлөн шилжинэ. (y, хагас өргөн a, хагас гүн b, урагш шилжилт zc) — хооронд нь Catmull-Rom-оор зөөлрүүлнэ.
const TORSO_KEYS = [
  [1.05, 0.245, 0.19, 0], [1.15, 0.25, 0.195, 0.004], [1.25, 0.256, 0.2, 0.01], [1.33, 0.263, 0.195, 0.01],
  [1.38, 0.27, 0.18, 0.004], [1.41, 0.268, 0.165, 0], [1.44, 0.258, 0.15, -0.004], [1.465, 0.235, 0.135, -0.006],
  [1.485, 0.2, 0.12, -0.006], [1.5, 0.16, 0.108, -0.005], [1.515, 0.12, 0.096, -0.004], [1.53, 0.088, 0.086, -0.003], [1.54, 0.07, 0.07, -0.002],
];
add(upper, M.ROBE, loftY(TORSO_KEYS, 4, 64));
add(upper, M.ROBE, xf(frustumG(0.252, 0.268, 1.05, 1.13), { s: [1, 1, 0.79] }));         // бүсний дээгүүр унжсан дээл
projectDecal(upper, M.ROUNDEL, upper[M.ROBE], { w: 0.26, h: 0.26, cx: 0, cy: 1.25 });     // цээжний луу (бүс, гарын ард)
// Дугуй зах + доторх цагаан зах, хүзүү
add(upper, M.ROBE, frustumG(0.092, 0.082, 1.46, 1.52, 32));
add(upper, M.WHITE, frustumG(0.074, 0.068, 1.5, 1.54, 32));
add(upper, M.SKIN, frustumG(0.058, 0.055, 1.49, 1.58, 24));
// Хөх-цагаан хаш бүс
add(upper, M.BELT, xf(frustumG(BELT.r0, BELT.r1, BELT.y0, BELT.y1), { s: [1, 1, BELT.zs] }));
for (let i = -5; i <= 5; i++) add(upper, M.JADE, wrap(xf(sphereG(1, 12, 8), { s: [0.026, 0.026, 0.008] }), BELT, i * 0.33, 1.17, 0.004));

// ---------- Суусан үеийн хөл: өвөр, өвдөг, өвдөгнөөс доош унжсан хормой, гутал ----------
// Дэлхийн координат (шал = 0). Суудлын дэр 0.58 өндөрт, хөлийн түшлэг 0.1–0.2.
const SEAT_TOP = 0.58, HIP_Y = 0.73, BODY_Z = -0.06;
const lap = newMesh();
// Өвөр + өвдөг + унжсан хормой = НЭГ тасралтгүй гадаргуу (нугалаа, заадасгүй).
// Хажуугаас харсан төв шугам (y, z): ташаанаас өвдөг хүртэл хэвтээ -> өвдөг дээр R радиустай зөөлөн нугарна -> хормой доош унжина.
// Шугамын цэг бүрт бөөрөнхий тэгш өнцөгт (superellipse) хөндлөн огтлол: хагас өргөн a, хагас зузаан b (доошоо бага зэрэг дэлгэрнэ).
const THIGH_Y = SEAT_TOP + 0.105, KNEE_FRONT = 0.53, BEND_R = 0.13, HEM_Y = 0.34; // хормой хөлийн дээгүүр төгсөнө (гутал доороос нь харагдана)
const HEM_FLARE = { a: 0.09, b: 0.02, z: 0.035 };       // доошоо дэлгэрэлт (хагас өргөн, зузаан, урагш)
function lapLoft(mesh, mat, grow = 0, yStop = HEM_Y) {
  const B0 = 0.105, KZ = KNEE_FRONT - BEND_R - B0; // нугалааны эхлэл (төв шугамын z)
  const path = [];                                 // [y, z, ty, tz, t(хормойн хувь)]
  const lapN = 10, arcN = 18, dropN = 18;
  for (let i = 0; i <= lapN; i++) path.push([THIGH_Y, -0.17 + (KZ + 0.17) * i / lapN, 0, 1, 0]);
  for (let i = 1; i <= arcN; i++) {
    const al = (Math.PI / 2) * i / arcN;
    path.push([THIGH_Y - BEND_R + BEND_R * Math.cos(al), KZ + BEND_R * Math.sin(al), -Math.sin(al), Math.cos(al), 0]);
  }
  const yTop = THIGH_Y - BEND_R, zTop = KZ + BEND_R;
  for (let i = 1; i <= dropN; i++) {
    const t = i / dropN, y = yTop + (yStop - yTop) * t, f = (yTop - y) / (yTop - HEM_Y);
    path.push([y, zTop + HEM_FLARE.z * f, -1, HEM_FLARE.z / (yTop - HEM_Y), f]);
  }
  const W = 56, e = 0.4, sp = (v, k) => Math.sign(v) * Math.abs(v) ** k;
  const rows = path.map(([y, z, ty, tz, f]) => {
    const l = Math.hypot(ty, tz); ty /= l; tz /= l;
    const ny = tz, nz = -ty;                           // гадагш чиглэл (өвөр дээр: дээш, хормой дээр: урагш)
    const a = 0.27 + HEM_FLARE.a * f + grow, b = B0 + HEM_FLARE.b * f + grow;
    const ring = [];
    for (let k = 0; k <= W; k++) {
      const ph = (k / W) * Math.PI * 2, u = sp(Math.cos(ph), e), v = sp(Math.sin(ph), e);
      ring.push([a * u, y + ny * b * v, z + nz * b * v, [y, z]]);
    }
    return ring;
  });
  const pos = [], nrm = [], idx = [], R = rows.length, C = W + 1;
  for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) {
    const p = rows[r][k];
    const pr = rows[Math.min(R - 1, r + 1)][k], pl = rows[Math.max(0, r - 1)][k];
    const kn = rows[r][(k + 1) % W], kp = rows[r][(k - 1 + W) % W];
    const ds = [0, 1, 2].map((i) => pr[i] - pl[i]), dk = [0, 1, 2].map((i) => kn[i] - kp[i]);
    let n = [ds[1] * dk[2] - ds[2] * dk[1], ds[2] * dk[0] - ds[0] * dk[2], ds[0] * dk[1] - ds[1] * dk[0]];
    const out = [p[0], p[1] - p[3][0], p[2] - p[3][1]];          // төв шугамаас гадагш
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((c) => -c);
    const l = Math.hypot(...n) || 1;
    pos.push(p[0], p[1], p[2]); nrm.push(n[0] / l, n[1] / l, n[2] / l);
  }
  for (let r = 0; r < R - 1; r++) for (let k = 0; k < W; k++) {
    const a = r * C + k, b = a + C;
    idx.push(a, a + 1, b, a + 1, b + 1, b); // гадагш харсан эргэлт (эс бөгөөс хоёр талт материал дээр харанхуй харагдана)
  }
  add(mesh, mat, { pos, nrm, idx });
  return { zHem: path[path.length - 1][1] };
}
const { zHem } = lapLoft(lap, M.ROBE);
// Доод захын цагаан дотор хормой: хормойн доод огтлолтой ижил хэлбэртэй нарийн цагираг
{
  const W = 56, e = 0.4, sp = (v, k) => Math.sign(v) * Math.abs(v) ** k, a = 0.27 + HEM_FLARE.a + 0.004, b = 0.105 + HEM_FLARE.b + 0.004;
  const pos = [], nrm = [], idx = [];
  for (let k = 0; k <= W; k++) {
    const ph = (k / W) * Math.PI * 2, u = sp(Math.cos(ph), e), v = sp(Math.sin(ph), e);
    const n = [sp(Math.cos(ph), 2 - e) / a, 0, sp(Math.sin(ph), 2 - e) / b], l = Math.hypot(...n) || 1;
    for (const y of [HEM_Y - 0.008, HEM_Y + 0.01]) { pos.push(a * u, y, zHem + b * v); nrm.push(n[0] / l, 0, n[2] / l); }
  }
  for (let k = 0; k < W; k++) { const p = k * 2; idx.push(p, p + 1, p + 2, p + 2, p + 1, p + 3); }
  add(lap, M.WHITE, { pos, nrm, idx });
}
// Хормойн луу: өвдөгний түвшинд, урдаас дээлийн гадаргуу дээр тусгана — даавуун дээр зурсан мэт ороож наагдана
projectDecal(lap, M.ROUNDEL, lap[M.ROBE], { w: 0.3, h: 0.3, cx: 0, cy: THIGH_Y - 0.1 });
// Гутал: хөлийн түшлэг дээр хормойн доор, хошуу нь хормойн өмнө гарна. Өндөр түрийтэй хар гутал хормойн дотор хүртэл үргэлжилнэ
const STOOL_TOP = 0.212;
boots(lap, STOOL_TOP, zHem - 0.075);
for (const x of [-0.12, 0.12]) add(lap, M.BOOT, xf(frustumG(0.062, 0.056, STOOL_TOP + 0.06, HEM_Y + 0.16, 20), { s: [1, 1, 0.9], t: [x, 0, zHem - 0.02] }));

// ---------- Хаан ширээ (龙椅): тавцан, суудал, түшлэг, гар түшлэг, хөлийн түшлэг ----------
const throne = newMesh();
const box = (mat, w, h, d, x, y, z) => add(throne, mat, xf(boxG(w, h, d), { t: [x, y, z] }));
const cylX = (mat, r, len, x, y, z) => add(throne, mat, xf(frustumG(r, r, -len / 2, len / 2, 20), { rz: Math.PI / 2, t: [x, y, z] }));
const cylZ = (mat, r, len, x, y, z) => add(throne, mat, xf(frustumG(r, r, -len / 2, len / 2, 20), { rx: Math.PI / 2, t: [x, y, z] }));
const cylY = (mat, r, y0, y1, x, z) => add(throne, mat, xf(frustumG(r, r, y0, y1, 20), { t: [x, 0, z] }));
const ball = (mat, r, x, y, z) => add(throne, mat, xf(sphereG(r, 16, 10), { t: [x, y, z] }));
// Тавцан (2 шат) ба алтан хүрээ
box(M.LACQUER, 1.5, 0.06, 1.3, 0, 0.03, 0.12);
box(M.LACQUER, 1.36, 0.05, 1.16, 0, 0.085, 0.1);
box(M.GOLD, 1.52, 0.012, 1.32, 0, 0.062, 0.12);
// Суудлын суурь: улаан, урд талдаа алтан хүрээтэй самбар ба луут хээ
box(M.LACQUER, 1.0, 0.4, 0.62, 0, 0.3, -0.03);
box(M.GOLD, 0.84, 0.026, 0.01, 0, 0.45, 0.285); box(M.GOLD, 0.84, 0.026, 0.01, 0, 0.15, 0.285);
box(M.GOLD, 0.026, 0.3, 0.01, -0.42, 0.3, 0.285); box(M.GOLD, 0.026, 0.3, 0.01, 0.42, 0.3, 0.285);
add(throne, M.ROUNDEL, xf(gridG(0.24, 0.24, 2, 2), { t: [0.3, 0.3, 0.292] }));
add(throne, M.ROUNDEL, xf(gridG(0.24, 0.24, 2, 2), { t: [-0.3, 0.3, 0.292] }));
box(M.CUSHION, 0.92, 0.08, 0.58, 0, 0.54, -0.03);                                                     // шар торгон дэр
// Түшлэг: улаан самбар, алтан хүрээ, хоёр талын алтан багана, орой дээр луун толгойтой хөндлөн мод ба сувд
box(M.LACQUER, 0.92, 0.88, 0.07, 0, 1.02, -0.31);
box(M.GOLD, 0.8, 0.03, 0.012, 0, 1.4, -0.27); box(M.GOLD, 0.8, 0.03, 0.012, 0, 0.66, -0.27);
box(M.GOLD, 0.03, 0.74, 0.012, -0.4, 1.03, -0.27); box(M.GOLD, 0.03, 0.74, 0.012, 0.4, 1.03, -0.27);
add(throne, M.ROUNDEL, xf(gridG(0.3, 0.3, 2, 2), { t: [-0.26, 1.2, -0.27] }));
add(throne, M.ROUNDEL, xf(gridG(0.3, 0.3, 2, 2), { t: [0.26, 1.2, -0.27] }));
for (const sx of [-1, 1]) cylY(M.GOLD, 0.04, 0.58, 1.5, sx * 0.48, -0.31);
cylX(M.GOLD, 0.055, 1.06, 0, 1.5, -0.31);
for (const sx of [-1, 1]) {
  ball(M.GOLD, 0.075, sx * 0.56, 1.52, -0.28);                                                     // луун толгой
  add(throne, M.GOLD, xf(sphereG(1, 12, 8), { s: [0.05, 0.03, 0.06], t: [sx * 0.6, 1.5, -0.2] })); // хошуу
  add(throne, M.FLAME, xf(sphereG(0.012, 8, 6), { t: [sx * 0.6, 1.55, -0.24] }));                  // нүд
}
add(throne, M.GOLD, xf(frustumG(0.11, 0.02, 1.52, 1.62, 24), { s: [1, 1, 0.5], t: [0, 0, -0.31] }));  // оройн титэм
ball(M.GOLD, 0.05, 0, 1.66, -0.31); ball(M.FLAME, 0.03, 0, 1.66, -0.27);                           // галт сувд
// Гар түшлэг (хоёр тал)
for (const sx of [-1, 1]) {
  box(M.LACQUER, 0.06, 0.26, 0.56, sx * 0.48, 0.71, -0.03);
  cylZ(M.GOLD, 0.035, 0.6, sx * 0.48, 0.86, -0.03);
  cylY(M.GOLD, 0.04, 0.5, 0.86, sx * 0.48, 0.25);
  ball(M.GOLD, 0.06, sx * 0.48, 0.9, 0.26);                                                        // гар түшлэгийн луун толгой
  add(throne, M.GOLD, xf(sphereG(1, 12, 8), { s: [0.035, 0.03, 0.05], t: [sx * 0.48, 0.89, 0.32] }));
}
// Хөлийн түшлэг
box(M.LACQUER, 0.72, 0.1, 0.3, 0, 0.16, 0.5);
box(M.GOLD, 0.74, 0.012, 0.32, 0, 0.212, 0.5);

// ---------- Толгой (node: Head, тэнхлэг нь хүзүүн дээр) ----------
// Бүх хэмжээг хөрөг зургаас (fx, fy) авна: нүүрний өргөн, эрүү, хамар, чих, малгайн өндөр.
const HEAD_Y = 1.51;
const HEAD_S = 1.15; // хөрөг дээр толгой (малгайтай) нийт өндрийн ~17% тул бага зэрэг томруулна
const head = newMesh();
// Толгойн хэлбэр (эллипсоидууд). Нүүрний зургийг эдгээрийн урд гадаргуу дээр тусгана.
const HEAD_E = [
  { c: [0, 0.152, -0.008], r: [fx(304) + 0.006, 0.106, 0.097] },        // гавал: нүдний түвшинд нүүрний ирмэгтэй тэнцүү өргөн, орой нь малгай дотор
  { c: [0, 0.085, 0.006], r: [fx(300) + 0.003, 0.058, 0.085] },          // эрүү, хацар: амны түвшинд хөргийн эрүүний өргөн
  { c: [0, (fy(216) + EYE_Y) / 2 - 0.002, 0.083], r: [0.014, 0.025, 0.016] }, // хамар: нүднээс хамрын үзүүр хүртэл
];
for (const { c, r } of HEAD_E) add(head, M.SKIN, xf(sphereG(1, 32, 18), { s: r, t: c }));
// Нүүр: хөрөг зургийн нүд, хөмсөг, хамар, сахлыг шууд ашиглана (тэгш хэмтэй болгосон)
faceDecal(head, M.FACE, HEAD_E, FACE_BOX);
const EAR = { x: (fx(306) + fx(320)) / 2, y: (fy(184) + fy(222)) / 2, h: (fy(184) - fy(222)) / 2 };
for (const sx of [-1, 1]) {
  add(head, M.SKIN, xf(sphereG(1, 14, 10), { s: [0.01, EAR.h * 0.9, 0.02], t: [sx * (EAR.x - 0.004), EAR.y, -0.014] })); // чих
}
// Эрүүг бүрхсэн сахал (амны доороос) + цээж хүртэл унжсан урт сахал (урагш хазайсан тул цээжинд шингэхгүй)
const CHIN_Y = fy(248);
add(head, M.HAIR, xf(sphereG(1, 24, 12), { s: [0.078, 0.045, 0.075], t: [0, CHIN_Y - 0.003, 0.02] }));
const B0 = [0, CHIN_Y - 0.008, 0.055];
const BEARD_JOINT = [0, B0[1] - 0.11 * Math.cos(0.9), B0[2] + 0.11 * Math.sin(0.9)];
add(head, M.HAIR, xf(frustumG(0.058, 0.076, -0.11, 0, 32), { s: [1, 1, 0.36], rx: -0.9, t: B0 }));
add(head, M.HAIR, xf(sphereG(1, 20, 10), { s: [0.058, 0.028, 0.021], t: BEARD_JOINT }));
add(head, M.HAIR, xf(frustumG(0.012, 0.058, -0.21, 0, 32), { s: [1, 1, 0.34], rx: -0.42, t: BEARD_JOINT }));
// Хар малгай (幞头 футоу) — хөргийн өндрөөр: хормой (~175), урд орой (143), арын өндөр орой (119)
const BRIM_Y = fy(175) - 0.006, FRONT_TOP = fy(143) + 0.012, BACK_TOP = fy(119);
add(head, M.HAIR, xf(frustumG(0.09, 0.088, BRIM_Y, BRIM_Y + 0.03, 40), { s: [1, 1, 1.12], t: [0, 0, -0.008] }));
add(head, M.HAIR, xf(sphereG(0.088, 32, 16), { s: [1, (FRONT_TOP - BRIM_Y - 0.03) / 0.088, 1.12], t: [0, BRIM_Y + 0.03, -0.008] }));
add(head, M.HAIR, xf(sphereG(1, 24, 14), { s: [0.064, 0.054, 0.06], t: [0, BACK_TOP - 0.054, -0.035] }));
add(head, M.HAIR, xf(sphereG(0.022, 12, 8), { t: [0, BRIM_Y + 0.045, -0.095] }));                      // арын зангидаа
for (const sx of [-1, 1]) { // зангидаанаас гадагш-доош мөр хүртэл унжсан хоёр тууз
  const k0 = [sx * 0.02, BRIM_Y + 0.045], k1 = [sx * 0.095, BRIM_Y - 0.02], k2 = [sx * 0.125, CHIN_Y - 0.04];
  const seg = (a, b, z) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    add(head, M.HAIR, xf(boxG(0.03, len, 0.006), { rz: Math.atan2(dx, -dy), t: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z] }));
  };
  seg(k0, k1, -0.085); seg(k1, k2, -0.065);
}

// Ам (node: Mouth) — ярихад scale.y нь өсөж нээгдэнэ. Хөрөг дээрх амны байрлал (y 236), нүүрний гадаргуу дээр.
const MOUTH_POS = (() => {
  const y = fy(236), s = frontSurf(HEAD_E, 0, y);
  return [0, y, s.z + 0.003];
})();
const mouth = newMesh();
add(mouth, M.MOUTH, xf(sphereG(1, 16, 10), { s: [0.018, 0.012, 0.007] }));

// ---------- Гар (өргөн ханцуйтай) ----------
const SH_Y = 1.395, SH_X = 0.238, UPPER = 0.3, FORE = 0.25; // мөрний үе их биеийн мөрний бөөрөнхий хэсэг дотор
const ARM = { r0: 0.105, r1: 0.088, y0: -UPPER, y1: 0, zs: 1 };
function upperArm(side) {
  const m = newMesh();
  add(m, M.ROBE, xf(sphereG(1, 24, 14), { s: [0.088, 0.08, 0.086] }));  // мөрний булчин (их биеийн мөртэй уусна)
  add(m, M.ROBE, frustumG(ARM.r0, ARM.r1, ARM.y0, ARM.y1, 28));
  // Мөрний луу (зургаас тайрсан, урдаас харагдана)
  if (side < 0) decal(m, M.SH_R, 0.22, 0.22, ARM, -0.4, -0.13);
  else decal(m, M.SH_L, 0.18, 0.28, ARM, 0.4, -0.15);
  return m;
}
function foreArm(cuff = 0.135) {
  const m = newMesh();
  add(m, M.ROBE, sphereG(0.1, 20, 12));
  add(m, M.ROBE, frustumG(cuff, 0.1, -FORE, 0, 28));     // өргөн ханцуй
  add(m, M.LINING, diskG(cuff - 0.003, -FORE, false, 28)); // ханцуйн дотор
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

// ---------- Хоёр хувилбар: хаан ширээн дээр суусан (liyuan.glb), зогсож буй (liyuan-standing.glb) ----------
// Суусан үед: Body node нь суудлын дээр (HIP_Y) байрлаж, дээд биеийг 1.05-аар доош шилжүүлнэ (нуруу ганхах тэнхлэг = ташаа).
// Гарын байрлалыг "чиглэл"-ээр тодорхойлно: мөр -> тохой (upper), тохой -> бугуй (fore), Body-ийн координатаар.
const armPose = (upperDir, foreDir) => {
  const sh = qFromTo(DOWN, upperDir);
  return [sh, qmul(qconj(sh), qFromTo(DOWN, foreDir))];
};
// Баруун гар (-X): тохой нь гадагш-урагш, шуу нь биеийн өмнүүр хэвтээ, нударга нь бүсний голд (хоёр хувилбарт ижил).
const R_SH_REST = qFromTo(DOWN, [-0.13, -0.87, 0.47]);
const R_FORE_WORLD = qFromTo(DOWN, [0.92, -0.04, 0.38]);
const R_EL_REST = qmul(qconj(R_SH_REST), R_FORE_WORLD);

function build(seated) {
  const BASE = seated ? 1.05 : 0; // дээд биеийн координатыг ташааны түвшнээс эхлүүлнэ
  // Зүүн гар (+X). Зогсож буй: ханцуйтайгаа сул унжина. Суусан: гар түшлэг дээр шуугаа тавина.
  const L_UP = [0.245, -0.16, -0.064], L_FORE = [0, -0.05, 1];
  const [L_SH_REST, L_EL_REST] = seated ? armPose(L_UP, L_FORE) : [qz(0.15), qx(-0.3)];

  // Idle: 6 сек, тайван бие ганхах, толгой бага зэрэг эргэх
  const idle = [
    { node: 1, keys: [[0, qid()], [3, qz(0.012)], [6, qid()]] },
    { node: 2, keys: [[0, qid()], [1.5, qy(0.08)], [3, qmul(qy(0.02), qx(0.03))], [4.5, qy(-0.07)], [6, qid()]] },
    { node: 6, keys: seated
      ? [[0, L_SH_REST], [3, armPose([0.25, -0.15, -0.03], L_FORE)[0]], [6, L_SH_REST]]
      : [[0, L_SH_REST], [3, qmul(qz(0.17), qx(-0.05))], [6, L_SH_REST]] },
  ];
  if (seated) idle.push({ node: 7, keys: [[0, L_EL_REST], [3, armPose([0.25, -0.15, -0.03], L_FORE)[1]], [6, L_EL_REST]] });
  // Talk: 4 сек давталт. Зүүн гараараа дохиж, толгой дохиж, эргэнэ; бие бага зэрэг хөдөлнө.
  const talk = [
    { node: 1, keys: [[0, qid()], [1, qz(0.018)], [2, qmul(qz(0.005), qx(0.012))], [3, qz(-0.015)], [4, qid()]] },
    { node: 2, keys: [[0, qid()], [0.5, qx(0.06)], [1, qmul(qy(0.12), qx(-0.02))], [1.5, qx(0.05)],
                      [2, qy(0.02)], [2.5, qx(0.06)], [3, qmul(qy(-0.13), qx(-0.02))], [3.5, qx(0.05)], [4, qid()]] },
    { node: 4, keys: [[0, R_SH_REST], [2, qmul(R_SH_REST, qx(-0.06))], [4, R_SH_REST]] },
  ];
  if (seated) {
    // Гар түшлэгээс шуугаа өргөж, алгаа дээш дэлгэн дохино
    const poses = [[0, L_UP, L_FORE], [0.8, [0.2, -0.2, 0.08], [-0.25, 0.45, 0.86]], [1.6, [0.23, -0.18, 0.02], [0, 0.2, 0.98]],
                   [2.4, [0.2, -0.2, 0.1], [-0.3, 0.55, 0.78]], [3.3, [0.24, -0.17, 0], [0.02, 0.1, 1]], [4, L_UP, L_FORE]];
    const ps = poses.map(([t, u, f]) => [t, ...armPose(u, f)]);
    talk.push({ node: 6, keys: ps.map(([t, s]) => [t, s]) }, { node: 7, keys: ps.map(([t, , e]) => [t, e]) });
  } else {
    talk.push(
      { node: 6, keys: [[0, L_SH_REST], [0.8, qmul(qz(0.38), qx(-0.32))], [1.6, qmul(qz(0.24), qx(-0.22))],
                        [2.4, qmul(qz(0.45), qx(-0.28))], [3.3, qmul(qz(0.22), qx(-0.2))], [4, L_SH_REST]] },
      { node: 7, keys: [[0, L_EL_REST], [0.8, qmul(qy(0.95), qx(-1.0))], [1.6, qmul(qy(0.5), qx(-0.7))],
                        [2.4, qmul(qy(1.05), qx(-0.9))], [3.3, qmul(qy(0.3), qx(-0.55))], [4, L_EL_REST]] });
  }
  // Ханцуйн уут: мөр × тохойн эргэлтийн эсрэг эргэлт -> үргэлж доош унжина
  const sleeveTrack = (tracks, shNode, elNode, shRest, elRest, sleeveNode) => {
    const sh = tracks.find((t) => t.node === shNode), el = tracks.find((t) => t.node === elNode);
    const times = [...new Set([...(sh?.keys || []), ...(el?.keys || [])].map((k) => k[0]))].sort((a, b) => a - b);
    if (!times.length) return;
    const at = (tr, rest, t) => tr?.keys.find((k) => Math.abs(k[0] - t) < 1e-6)?.[1] || rest;
    tracks.push({ node: sleeveNode, keys: times.map((t) => [t, qconj(qmul(at(sh, shRest, t), at(el, elRest, t)))]) });
  };
  sleeveTrack(idle, 6, 7, L_SH_REST, L_EL_REST, 9);
  sleeveTrack(talk, 6, 7, L_SH_REST, L_EL_REST, 9);
  sleeveTrack(talk, 4, 5, R_SH_REST, R_EL_REST, 8);

  const nodes = [
    { name: 'LiYuan', children: seated ? [1, 10, 11] : [1] },                                    // 0
    { name: 'Body', mesh: 0, ...(seated ? { translation: [0, HIP_Y, BODY_Z] } : {}), rotation: qid(), children: [2, 4, 6] }, // 1
    { name: 'Head', mesh: 1, translation: [0, HEAD_Y - BASE, 0], rotation: qid(), scale: [HEAD_S, HEAD_S, HEAD_S], children: [3] }, // 2
    { name: 'Mouth', mesh: 2, translation: MOUTH_POS, scale: [1, 0.15, 1] },                     // 3
    { name: 'R_Shoulder', mesh: 3, translation: [-SH_X, SH_Y - BASE, 0], rotation: R_SH_REST, children: [5] }, // 4
    { name: 'R_Elbow', mesh: 4, translation: [0, -UPPER, 0], rotation: R_EL_REST, children: [8] }, // 5
    { name: 'L_Shoulder', mesh: 5, translation: [SH_X, SH_Y - BASE, 0], rotation: L_SH_REST, children: [7] }, // 6
    { name: 'L_Elbow', mesh: 6, translation: [0, -UPPER, 0], rotation: L_EL_REST, children: [9] }, // 7
    { name: 'R_Sleeve', mesh: 7, translation: [0, -0.13, 0], rotation: qconj(R_FORE_WORLD) },    // 8
    { name: 'L_Sleeve', mesh: 8, translation: [0, -0.2, 0], rotation: qconj(qmul(L_SH_REST, L_EL_REST)) }, // 9
    ...(seated ? [{ name: 'Lap', mesh: 9 }, { name: 'Throne', mesh: 10 }] : []),                // 10, 11
  ];
  const bodyMesh = seated ? mapMesh(upper, { t: [0, -BASE, 0] }) : mergeMesh(lowerStand, upper);
  const name = seated ? 'liyuan.glb' : 'liyuan-standing.glb';
  const total = writeGlb(join(HERE, '..', 'models', name), {
    generator: 'ar-turshilt make-liyuan.mjs',
    sceneName: seated ? 'Li Yuan (throne)' : 'Li Yuan',
    materials,
    meshes: [
      { name: 'Body', mesh: bodyMesh },
      { name: 'Head', mesh: head },
      { name: 'Mouth', mesh: mouth },
      { name: 'R_UpperArm', mesh: upperArm(-1) },
      { name: 'R_ForeArm', mesh: foreArm() },
      { name: 'L_UpperArm', mesh: upperArm(1) },
      { name: 'L_ForeArm', mesh: foreArm(seated ? 0.112 : 0.135) }, // суусан: урагш харсан ханцуй жижиг
      { name: 'R_SleeveBag', mesh: sleeveBag([0.15, 0.12, 0.08], [0, -0.07, 0]) },
      { name: 'L_SleeveBag', mesh: seated ? sleeveBag([0.09, 0.16, 0.08], [0, -0.1, -0.02]) : sleeveBag([0.1, 0.21, 0.085], [0, -0.13, -0.02]) },
      ...(seated ? [{ name: 'Lap', mesh: lap }, { name: 'Throne', mesh: throne }] : []),
    ],
    nodes,
    animations: [{ name: 'Idle', tracks: idle }, { name: 'Talk', tracks: talk }],
  });
  // Шалгалт: гарын байрлал (дэлхийн координат)
  const bodyT = seated ? [0, HIP_Y, BODY_Z] : [0, 0, 0];
  const lsh = [SH_X, SH_Y - BASE + bodyT[1], bodyT[2]], lel = rotV(L_SH_REST, [0, -UPPER, 0]).map((c, i) => c + lsh[i]);
  const lhand = rotV(qmul(L_SH_REST, L_EL_REST), [0, -0.285, 0]).map((c, i) => c + lel[i]);
  console.log(`OK: models/${name} (${(total / 1024).toFixed(1)} KB)  L elbow ${lel.map((c) => c.toFixed(2))}  L hand ${lhand.map((c) => c.toFixed(2))}`);
}
build(true);
build(false);
