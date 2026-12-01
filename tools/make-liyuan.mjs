// Ли Юань (Тан улсыг үндэслэгч, 566–635) — "Хичээл 1"-ийн хөрөг зурагт тулгуурласан стилжүүлсэн 3D загвар.
// Ажиллуулах: node tools/make-liyuan.mjs  ->  models/liyuan.glb
// Шар өнгийн луут дугуй хээтэй дээл, хөх-цагаан хаш бүс, хар малгай (ард нь унжсан тууз), урт хар сахал.
// Баруун гараараа бүсээ барьж зогсоно. Нүүр нь +Z тал руу харна.
//
// Node-ууд: Body -> Head -> Mouth (ам: scale.y-ээр нээгдэнэ, хөтөч дээр дуу хоолойтой синк хийнэ)
//                -> R_Shoulder -> R_Elbow,  L_Shoulder -> L_Elbow
// Animation: "Idle" (6 сек, тайван амьсгал, бага зэрэг эргэх), "Talk" (4 сек, ярихдаа гараараа дохих, толгой дохих)
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { frustumG, diskG, sphereG, boxG, xf, newMesh, add, qx, qy, qz, qid, qmul, writeGlb } from './gltf-kit.mjs';

const M = { ROBE: 0, DRAGON: 1, GOLD: 2, SKIN: 3, HAIR: 4, BELT: 5, JADE: 6, BOOT: 7, EYE: 8, MOUTH: 9, WHITE: 10, LINING: 11 };
const materials = [
  { name: 'Shar_deel', color: [0.76, 0.53, 0.15], rough: 0.7, metal: 0 },
  { name: 'Luu_hee', color: [0.5, 0.2, 0.12], rough: 0.7, metal: 0 },
  { name: 'Altan', color: [0.85, 0.66, 0.25], rough: 0.45, metal: 0.35 },
  { name: 'Arias', color: [0.84, 0.66, 0.5], rough: 0.7, metal: 0 },
  { name: 'Har_us', color: [0.06, 0.06, 0.07], rough: 0.85, metal: 0 },
  { name: 'Hoh_bus', color: [0.16, 0.26, 0.62], rough: 0.5, metal: 0 },
  { name: 'Hash', color: [0.93, 0.93, 0.88], rough: 0.3, metal: 0 },
  { name: 'Gutal', color: [0.05, 0.05, 0.06], rough: 0.5, metal: 0 },
  { name: 'Nud', color: [0.03, 0.03, 0.03], rough: 0.3, metal: 0 },
  { name: 'Am', color: [0.28, 0.06, 0.06], rough: 0.6, metal: 0 },
  { name: 'Tsagaan_zah', color: [0.95, 0.94, 0.9], rough: 0.8, metal: 0 },
  { name: 'Hantsuin_dotor', color: [0.4, 0.27, 0.07], rough: 0.8, metal: 0 },
];

// Луут дугуй хээ: тойргийн алтан хүрээ + бор-улаан дугуй + төвд алтан "луу"-гийн толбо
function roundel(mesh, r, xfm) {
  add(mesh, M.GOLD, xf(sphereG(1, 24, 12), { ...xfm, s: [r * 1.12, r * 1.12, 0.006] }));
  add(mesh, M.DRAGON, xf(sphereG(1, 24, 12), { ...xfm, s: [r, r, 0.011] }));
  add(mesh, M.GOLD, xf(sphereG(1, 12, 8), { ...xfm, s: [r * 0.35, r * 0.22, 0.014] }));
}
function roundelX(mesh, r, x, y, z, side) { // гадагш (±X) харсан хээ
  add(mesh, M.GOLD, xf(sphereG(1, 24, 12), { s: [0.006, r * 1.12, r * 1.12], t: [x, y, z] }));
  add(mesh, M.DRAGON, xf(sphereG(1, 24, 12), { s: [0.011, r, r], t: [x + side * 0.002, y, z] }));
  add(mesh, M.GOLD, xf(sphereG(1, 12, 8), { s: [0.014, r * 0.22, r * 0.35], t: [x + side * 0.004, y, z] }));
}

// ---------- Бие ----------
const body = newMesh();
const ZS = 0.8;
// Гутал (хар, цагаан ултай)
for (const x of [-0.11, 0.11]) {
  add(body, M.BOOT, xf(sphereG(1), { s: [0.075, 0.065, 0.14], t: [x, 0.055, 0.06] }));
  add(body, M.WHITE, xf(frustumG(1, 1, 0, 0.012, 24), { s: [0.07, 1, 0.13], t: [x, 0, 0.06] }));
}
// Өргөн дээлийн хормой (доошоо дэлгэрсэн), хормойн нугалаа
add(body, M.ROBE, xf(frustumG(0.37, 0.22, 0.1, 0.95), { s: [1, 1, ZS] }));
add(body, M.ROBE, xf(diskG(0.37, 0.1, false), { s: [1, 1, ZS] }));
for (const a of [-0.9, -0.35, 0.25, 0.8, 2.2, 3.6]) { // дээлийн нугалаас (босоо бараан зураас)
  const r = 0.3;
  add(body, M.DRAGON, xf(boxG(0.006, 0.6, 0.004), { ry: a, t: [r * Math.sin(a), 0.42, r * ZS * Math.cos(a) + 0.002] }));
}
// Хормойн доод луут хээ
roundel(body, 0.11, { rx: -0.13, t: [0.03, 0.5, 0.236] });
// Цээж, мөр
add(body, M.ROBE, xf(frustumG(0.22, 0.25, 0.95, 1.33), { s: [1, 1, 0.76] }));
add(body, M.ROBE, xf(frustumG(0.25, 0.1, 1.33, 1.45), { s: [1, 1, 0.76] }));
add(body, M.ROBE, xf(diskG(0.1, 1.45, true), { s: [1, 1, 0.76] }));
roundel(body, 0.085, { t: [0.0, 1.16, 0.183] });
// Дугуй зах + доторх цагаан зах
add(body, M.ROBE, frustumG(0.09, 0.08, 1.41, 1.47, 32));
add(body, M.WHITE, frustumG(0.072, 0.066, 1.45, 1.49, 32));
add(body, M.SKIN, frustumG(0.056, 0.054, 1.44, 1.53, 24)); // хүзүү
// Хөх-цагаан хаш бүс (урд тал нь бага зэрэг унжсан)
add(body, M.BELT, xf(frustumG(0.236, 0.236, 0.92, 0.99), { s: [1, 1, ZS] }));
for (let i = -4; i <= 4; i++) {
  const a = i * 0.36;
  add(body, M.JADE, xf(boxG(0.045, 0.045, 0.012), { ry: a, t: [0.243 * Math.sin(a), 0.955, 0.243 * ZS * Math.cos(a)] }));
}

// ---------- Толгой (node: Head, тэнхлэг нь хүзүүн дээр) ----------
const HEAD_Y = 1.5;
const head = newMesh();
add(head, M.SKIN, xf(sphereG(0.108), { s: [0.96, 1.1, 1], t: [0, 0.13, 0] }));
for (const sx of [-1, 1]) {
  add(head, M.SKIN, xf(sphereG(0.023, 12, 8), { s: [0.5, 1, 0.8], t: [sx * 0.102, 0.13, 0] }));     // чих
  add(head, M.EYE, xf(sphereG(0.011, 12, 8), { s: [1.5, 0.6, 0.6], t: [sx * 0.036, 0.148, 0.096] })); // нүд
  add(head, M.HAIR, xf(boxG(0.045, 0.01, 0.012), { rz: sx * -0.22, t: [sx * 0.04, 0.172, 0.099] }));  // хөмсөг
  add(head, M.HAIR, xf(sphereG(1, 12, 8), { s: [0.008, 0.038, 0.008], rz: sx * 1.05, t: [sx * 0.03, 0.093, 0.1] })); // сахал (уруулын)
}
add(head, M.SKIN, xf(sphereG(0.018, 12, 8), { s: [0.9, 1.3, 1], t: [0, 0.12, 0.108] }));   // хамар
// Урт хар сахал (цээжин дээр хүрнэ), эрүүний жижиг сахал
add(head, M.HAIR, xf(frustumG(0.075, 0.018, 0.075, -0.2, 32), { s: [1, 1, 0.5], t: [0, 0, 0.06] }));
add(head, M.HAIR, xf(frustumG(0.05, 0.075, 0.1, 0.075, 32), { s: [1, 1, 0.5], t: [0, 0, 0.06] }));
// Хар малгай (幞头 футоу): духан дээрх хормой, бөөрөнхий орой, ар талын товгор, унжсан хоёр тууз
add(head, M.HAIR, xf(frustumG(0.112, 0.104, 0.165, 0.225, 40), { s: [1, 1, 1.04] }));
add(head, M.HAIR, xf(sphereG(0.104, 32, 16), { s: [1, 0.5, 1.04], t: [0, 0.225, 0] }));
add(head, M.HAIR, xf(sphereG(0.07, 24, 14), { s: [1, 1.15, 0.95], t: [0, 0.27, -0.035] }));
for (const sx of [-1, 1]) {
  add(head, M.HAIR, xf(boxG(0.03, 0.42, 0.006), { rx: 0.12, rz: sx * 0.06, t: [sx * 0.035, 0.02, -0.13] }));
}

// Ам (node: Mouth) — ярихад scale.y нь өсөж нээгдэнэ
const MOUTH_POS = [0, 0.078, 0.101];
const mouth = newMesh();
add(mouth, M.MOUTH, xf(sphereG(1, 16, 10), { s: [0.027, 0.017, 0.009] }));

// ---------- Гар (өргөн ханцуйтай) ----------
const SH_Y = 1.36, SH_X = 0.25, UPPER = 0.3;
function upperArm(side) {
  const m = newMesh();
  add(m, M.ROBE, sphereG(0.082, 20, 12));
  add(m, M.ROBE, frustumG(0.1, 0.082, -UPPER, 0, 24));
  roundelX(m, 0.07, side * 0.095, -0.09, 0, side); // мөрний луут хээ
  return m;
}
function foreArm() {
  const m = newMesh();
  add(m, M.ROBE, sphereG(0.095, 20, 12));
  add(m, M.ROBE, frustumG(0.13, 0.095, -0.25, 0, 28));   // том өргөн ханцуй
  add(m, M.LINING, diskG(0.128, -0.25, false, 28));       // ханцуйн дотор (сүүдэр)
  add(m, M.SKIN, xf(sphereG(0.045, 16, 10), { s: [0.85, 1.25, 0.6], t: [0, -0.285, 0] }));
  add(m, M.SKIN, xf(sphereG(0.016, 10, 8), { s: [1, 1.6, 1], t: [0.038, -0.27, 0.012] }));
  return m;
}

// ---------- Байрлал (rest pose) ----------
// Дүрийн баруун гар (-X): тохойгоо нугалж бүсээ барина. Rx(-90°) нь доош харсан шууг урагш эргүүлж, Ry нь дотогш (+X) эргүүлнэ.
// Мөрөө бага зэрэг урагшлуулж (qx -0.45), шууг хэвтээ болгоод (qx -1.12) биеийн өмнүүр дотогш (qy 1.2) хөндлөн тавина.
const R_SH_REST = qmul(qz(-0.1), qx(-0.45));
const R_EL_REST = qmul(qy(1.2), qx(-1.12));
// Зүүн гар (+X): ханцуйтайгаа сул унжина
const L_SH_REST = qz(0.12);
const L_EL_REST = qx(-0.35);

// ---------- Animation ----------
// Idle: 6 сек, тайван бие ганхах, толгой бага зэрэг эргэх
const idle = [
  { node: 1, keys: [[0, qid()], [3, qz(0.012)], [6, qid()]] },
  { node: 2, keys: [[0, qid()], [1.5, qy(0.08)], [3, qmul(qy(0.02), qx(0.03))], [4.5, qy(-0.07)], [6, qid()]] },
  { node: 6, keys: [[0, L_SH_REST], [3, qmul(qz(0.14), qx(-0.05))], [6, L_SH_REST]] },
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
  { node: 4, keys: [[0, R_SH_REST], [2, qmul(qz(-0.13), qx(-0.5))], [4, R_SH_REST]] },
];

const nodes = [
  { name: 'LiYuan', children: [1] },                                                            // 0
  { name: 'Body', mesh: 0, rotation: qid(), children: [2, 4, 6] },                              // 1
  { name: 'Head', mesh: 1, translation: [0, HEAD_Y, 0], rotation: qid(), children: [3] },       // 2
  { name: 'Mouth', mesh: 2, translation: MOUTH_POS, scale: [1, 0.15, 1] },                      // 3
  { name: 'R_Shoulder', mesh: 3, translation: [-SH_X, SH_Y, 0], rotation: R_SH_REST, children: [5] }, // 4
  { name: 'R_Elbow', mesh: 4, translation: [0, -UPPER, 0], rotation: R_EL_REST },               // 5
  { name: 'L_Shoulder', mesh: 5, translation: [SH_X, SH_Y, 0], rotation: L_SH_REST, children: [7] },  // 6
  { name: 'L_Elbow', mesh: 6, translation: [0, -UPPER, 0], rotation: L_EL_REST },               // 7
];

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
  ],
  nodes,
  animations: [{ name: 'Idle', tracks: idle }, { name: 'Talk', tracks: talk }],
});
console.log(`OK: models/liyuan.glb (${(total / 1024).toFixed(1)} KB, animations: Idle 6s, Talk 4s)`);
