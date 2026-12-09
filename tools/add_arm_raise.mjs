// Араг ястай GLB-д «Raise» animation нэмнэ: баруун гараа (UpperArm.R) одоогийн доош унжсан байрлалаас мөрний өндөр хүртэл
// хажуу-урагш (тавцан дээрх нээлтүүд рүү) өргөөд, бага зэрэг заагаад, буцааж буулгана. Тохой, бугуй бага зэрэг нугарна.
//   node tools/add_arm_raise.mjs models/zhao.glb [out.glb]
// Хөдөлгөөнийг дэлхийн тэнхлэгээр (glTF: +X = дүрийн зүүн, +Y = дээш, +Z = урд) тодорхойлж, ясны амрах байрлалын хүрээнд хөрвүүлнэ:
//   local(t) = P⁻¹ · Δ(t) · P · local_rest   (P = эцэг ясны амрах үеийн дэлхийн эргэлт)
// Сайт дээр additive горимоор (Idle/Talk-ийн дээр нэмэгдэж) тоглоно — 0-р агшин нь амрах байрлал.
import fs from 'node:fs';

const [inP, outP = inP] = process.argv.slice(2);
const buf = fs.readFileSync(inP);
const jsonLen = buf.readUInt32LE(12);
const J = JSON.parse(buf.slice(20, 20 + jsonLen).toString());
const binHdr = 20 + jsonLen;
const binLen = buf.readUInt32LE(binHdr);
let bin = buf.slice(binHdr + 8, binHdr + 8 + binLen);

// ---- кватернион, матриц ([x, y, z, w])
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qaxis = (ax, deg) => { const a = deg * Math.PI / 360, s = Math.sin(a), n = Math.hypot(...ax); return [ax[0] / n * s, ax[1] / n * s, ax[2] / n * s, Math.cos(a)]; };
const qrot = (q, v) => { const p = qmul(qmul(q, [...v, 0]), qinv(q)); return [p[0], p[1], p[2]]; };
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const qfromto = (a, b) => { a = norm(a); b = norm(b); const c = cross(a, b), d = dot(a, b); return norm([c[0], c[1], c[2], 1 + d]); };
const qslerp = (a, b, t) => {
  let d = dot(a, b) + a[3] * b[3]; if (d < 0) { b = b.map((x) => -x); d = -d; }
  if (d > 0.9995) return norm(a.map((x, i) => x + (b[i] - x) * t));
  const th = Math.acos(d), s = Math.sin(th);
  return a.map((x, i) => (x * Math.sin((1 - t) * th) + b[i] * Math.sin(t * th)) / s);
};

// ---- амрах байрлалын дэлхийн эргэлт, байрлал (scale-ийг тооцохгүй — эргэлт/чиглэлд л хэрэгтэй)
const parent = {};
J.nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
const loc = (i) => J.nodes[i].rotation || [0, 0, 0, 1];
const gRot = (i) => (i === undefined ? [0, 0, 0, 1] : qmul(gRot(parent[i]), loc(i)));
const gPos = (i) => {
  if (i === undefined) return [0, 0, 0];
  const n = J.nodes[i], p = parent[i], t = n.translation || [0, 0, 0], s = p === undefined ? [1, 1, 1] : (J.nodes[p].scale || [1, 1, 1]);
  const tp = qrot(gRot(p), [t[0] * s[0], t[1] * s[1], t[2] * s[2]]), pp = gPos(p);
  return [pp[0] + tp[0], pp[1] + tp[1], pp[2] + tp[2]];
};
const id = (name) => { const i = J.nodes.findIndex((n) => n.name === name); if (i < 0) throw new Error('no node ' + name); return i; };
const UA = id('UpperArm.R'), FA = id('ForeArm.R'), HA = id('Hand.R');
const pU = gPos(UA), pF = gPos(FA), pH = gPos(HA);
const d0 = norm(pF.map((x, k) => x - pU[k]));
console.log('shoulder', pU.map((v) => v.toFixed(3)).join(','), 'elbow', pF.map((v) => v.toFixed(3)).join(','), 'hand', pH.map((v) => v.toFixed(3)).join(','));
console.log('upper arm rest dir', d0.map((v) => v.toFixed(2)).join(','), 'angle from down', (Math.acos(-d0[1]) * 180 / Math.PI).toFixed(1));

// ---- зорилтот чиглэл (дэлхийн): дээд гар ба шуу (дүрийн баруун = -X, урд = +Z, дээш = +Y)
const vec = (s, d) => norm((process.env[s] || d).split(',').map(Number));
const T_UP = vec('RAISE_UPPER', '-0.78,0,0.62');       // дээд гар: мөрний өндөрт, баруун-урагш
const T_FORE = vec('RAISE_FORE', '-0.6,0,0.8');         // шуу: мөрний өндөрт, бага зэрэг дотогш (урагш)
const dUp = qfromto(d0, T_UP);
const f0 = norm(pH.map((x, k) => x - pF[k]));          // шууны амрах чиглэл
const fAfter = qrot(dUp, f0);
const dForeW = qfromto(fAfter, T_FORE);                 // эцэг эргэсний дараах дэлхийн эргэлт
const dFore = qmul(qmul(qinv(dUp), dForeW), dUp);       // амрах хүрээнд (эцгийн эргэлтийн өмнөх)
const dHand = [0, 0, 0, 1];
const SWEEP = qaxis([0, 1, 0], -8);                    // заасан үедээ бага зэрэг гадагш (баруун тийш) шилжих

// Өргөхөд ханцуйтай гар нарийсаж харагддаг тул дээд гарын ясыг (шуу нь өвлөнө) хөндлөн чиглэлд (ясны X, Z) THICK дахин бүдүүсгэнэ.
// Сарвуу (Hand.R) өвлөхгүйн тулд эсрэгээр жижигрүүлнэ.
const THICK = Number(process.env.RAISE_THICK || 1.3);
const scales = { [UA]: [], [HA]: [] };
const ease = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const FPS = 30, DUR = 3.2;
const times = [], tracks = { [UA]: [], [FA]: [], [HA]: [] };
const ID = [0, 0, 0, 1];
for (let f = 0; f <= Math.round(DUR * FPS); f++) {
  const t = f / FPS; times.push(t);
  const w = t < 1.0 ? ease(t / 1.0) : t < 2.0 ? 1 : ease(1 - (t - 2.0) / 1.2);    // 0-1 сек өргөх, 1-2 сек барих, 2-3.2 сек буулгах
  const sw = t < 1.0 || t > 2.0 ? 0 : Math.sin((t - 1.0) * Math.PI);              // барих үедээ зөөлөн заах
  const dU = qmul(qslerp(ID, SWEEP, sw), qslerp(ID, dUp, w));
  const set = (i, D) => {
    const P = gRot(parent[i]);
    tracks[i].push(...norm(qmul(qmul(qmul(qinv(P), D), P), loc(i))));
  };
  set(UA, dU); set(FA, qslerp(ID, dFore, w)); set(HA, qslerp(ID, dHand, w));
  const k = 1 + (THICK - 1) * w;
  scales[UA].push(k, 1, k); scales[HA].push(1 / k, 1, 1 / k);
}
const lU = Math.hypot(...pF.map((x, k) => x - pU[k])), lF = Math.hypot(...pH.map((x, k) => x - pF[k]));
const e1 = qrot(dUp, d0).map((v, k) => pU[k] + v * lU), h1 = qrot(dForeW, fAfter).map((v, k) => e1[k] + v * lF);
console.log('raised: elbow', e1.map((v) => v.toFixed(2)).join(','), 'hand', h1.map((v) => v.toFixed(2)).join(','), '| shoulder height', pU[1].toFixed(2));

// ---- BIN-д нэмж бичнэ
J.animations = (J.animations || []).filter((a) => a.name !== 'Raise');
const pieces = [];
let off = bin.length;
const addAccessor = (arr, type, minmax) => {
  const pad = (4 - (off % 4)) % 4; if (pad) { pieces.push(Buffer.alloc(pad)); off += pad; }
  const b = Buffer.from(new Float32Array(arr).buffer);
  J.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length });
  pieces.push(b); off += b.length;
  const comp = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
  const acc = { bufferView: J.bufferViews.length - 1, componentType: 5126, count: arr.length / comp, type };
  if (minmax) Object.assign(acc, { min: [Math.min(...arr)], max: [Math.max(...arr)] });
  J.accessors.push(acc); return J.accessors.length - 1;
};
const tAcc = addAccessor(times, 'SCALAR', true);
const anim = { name: 'Raise', samplers: [], channels: [] };
for (const i of [UA, FA, HA]) {
  anim.samplers.push({ input: tAcc, output: addAccessor(tracks[i], 'VEC4'), interpolation: 'LINEAR' });
  anim.channels.push({ sampler: anim.samplers.length - 1, target: { node: i, path: 'rotation' } });
}
for (const i of [UA, HA]) {
  anim.samplers.push({ input: tAcc, output: addAccessor(scales[i], 'VEC3'), interpolation: 'LINEAR' });
  anim.channels.push({ sampler: anim.samplers.length - 1, target: { node: i, path: 'scale' } });
}
J.animations.push(anim);
bin = Buffer.concat([bin, ...pieces]);
const binPad = (4 - (bin.length % 4)) % 4; bin = Buffer.concat([bin, Buffer.alloc(binPad)]);
J.buffers[0].byteLength = bin.length;
let js = Buffer.from(JSON.stringify(J));
const jsPad = (4 - (js.length % 4)) % 4; js = Buffer.concat([js, Buffer.alloc(jsPad, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
fs.writeFileSync(outP, Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]));
console.log('wrote', outP, 'animations:', J.animations.map((a) => a.name).join(', '));
