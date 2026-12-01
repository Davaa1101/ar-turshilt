// Чингис хааны стилжүүлсэн 3D загвар + "Wave" (гар даллах) animation-ийг .glb болгон үүсгэнэ.
// Ажиллуулах: node tools/make-chinggis.mjs  ->  models/chinggis.glb
// Нэгж: метр, өндөр ~1.95 м (малгайтай). Нүүр нь +Z тал руу харна.
// Гар тус бүр мөр (Shoulder) -> тохой (Elbow) гэсэн node шатлалтай, animation нь эдгээрийн rotation-ийг хөдөлгөнө.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { frustumG, diskG, sphereG, boxG, xf, newMesh, add, qx, qz, qmul, writeGlb } from './gltf-kit.mjs';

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
// Бие бага зэрэг хажуу тийш хазайна
const waveBody = [
  [0, [0, 0, 0, 1]], [0.6, qz(0.025)], [2.6, qz(0.025)], [3.2, [0, 0, 0, 1]],
];

const nodes = [
  { name: 'ChinggisKhaan', children: [1] },                                            // 0
  { name: 'Body', mesh: 0, rotation: [0, 0, 0, 1], children: [2, 4] },                  // 1
  { name: 'R_Shoulder', mesh: 1, translation: [-SH_X, SH_Y, 0], rotation: R_SH_REST, children: [3] }, // 2
  { name: 'R_Elbow', mesh: 2, translation: [0, -UPPER, 0], rotation: R_EL_REST },       // 3
  { name: 'L_Shoulder', mesh: 3, translation: [SH_X, SH_Y, 0], rotation: L_SH_REST, children: [5] },  // 4
  { name: 'L_Elbow', mesh: 4, translation: [0, -UPPER, 0], rotation: L_EL_REST },       // 5
];

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'models', 'chinggis.glb');
const total = writeGlb(out, {
  generator: 'ar-turshilt make-chinggis.mjs',
  sceneName: 'Chinggis Khaan',
  materials,
  meshes: [
    { name: 'Body', mesh: body },
    { name: 'R_UpperArm', mesh: upperArm() },
    { name: 'R_ForeArm', mesh: foreArm() },
    { name: 'L_UpperArm', mesh: upperArm() },
    { name: 'L_ForeArm', mesh: foreArm() },
  ],
  nodes,
  animations: [{
    name: 'Wave',
    tracks: [
      { node: 2, keys: waveShoulder },
      { node: 3, keys: waveElbow },
      { node: 1, keys: waveBody },
    ],
  }],
});
console.log(`OK: models/chinggis.glb (${(total / 1024).toFixed(1)} KB, animation: Wave 3.2s)`);
