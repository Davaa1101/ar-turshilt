// Араг ястай GLB-ийн гар (Hand_L, Hand_R — Hand.L/Hand.R ясанд залгасан тусдаа тор)-ыг өргөсгөнө.
//   node tools/widen_hands.mjs models/zhao.glb [out.glb] [өргөн=1.3] [зузаан=1.15] [урт=1.0]
// Ясны орон зайд (Y = ясны чиглэл, хуруу руу) торны төвийг тойруулан X/Z-ийг өргөн (их хэмжээтэй тэнхлэг), зузаан (бага)-аар,
// Y-ийг урт-аар томруулна. Бугуйнаас (ясны эх, y=0) урт томруулна — гар ханцуйнаас салахгүй.
// Дахин ажиллуулбал дахин томрох тул анхны (process_trellis-ийн) GLB-д нэг л удаа хэрэглэнэ.
import fs from 'node:fs';

const [inP, outP = inP, W = '1.3', TH = '1.15', LEN = '1.0'] = process.argv.slice(2);
const buf = fs.readFileSync(inP);
const jsonLen = buf.readUInt32LE(12);
const J = JSON.parse(buf.slice(20, 20 + jsonLen).toString());
const binOff = 20 + jsonLen + 8;
const bin = Buffer.from(buf.slice(binOff, binOff + buf.readUInt32LE(20 + jsonLen)));
if (J.extras?.handsWidened) throw new Error('already widened: ' + JSON.stringify(J.extras.handsWidened));

const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qrot = (q, v) => { const p = qmul(qmul(q, [...v, 0]), qinv(q)); return [p[0], p[1], p[2]]; };

for (const name of ['Hand_L', 'Hand_R']) {
  const node = J.nodes.find((n) => n.name === name);
  if (!node || node.mesh === undefined) throw new Error('no mesh node ' + name);
  const r = node.rotation || [0, 0, 0, 1], t = node.translation || [0, 0, 0];
  const toBone = (p) => { const v = qrot(r, p); return [v[0] + t[0], v[1] + t[1], v[2] + t[2]]; };     // node scale ≈ 1
  const fromBone = (p) => qrot(qinv(r), [p[0] - t[0], p[1] - t[1], p[2] - t[2]]);
  const view = (acc) => { const a = J.accessors[acc], bv = J.bufferViews[a.bufferView];
    if (bv.byteStride && bv.byteStride !== 12) throw new Error('interleaved');
    return new Float32Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * 3); };
  // бүх primitive (арьс, хумс г.м.)-ийн нийт хэмжээ, төв — нэг төвөөр томруулахгүй бол хэсгүүд нь салж зөрнө
  const all = [];
  for (const prim of J.meshes[node.mesh].primitives) { const P = view(prim.attributes.POSITION); for (let i = 0; i < P.length; i += 3) all.push(toBone([P[i], P[i + 1], P[i + 2]])); }
  const mn = [0, 1, 2].map((k) => Math.min(...all.map((v) => v[k]))), mx = [0, 1, 2].map((k) => Math.max(...all.map((v) => v[k])));
  const ext = mx.map((v, k) => v - mn[k]), ctr = mx.map((v, k) => (v + mn[k]) / 2);
  const wideAx = ext[0] >= ext[2] ? 0 : 2;
  const S = [1, Number(LEN), 1]; S[wideAx] = Number(W); S[2 - wideAx] = Number(TH);
  console.log(name, 'bone-space size (m)', ext.map((v) => v.toFixed(3)).join(' x '), '-> scale', S.join(','));
  for (const prim of J.meshes[node.mesh].primitives) {
    const P = view(prim.attributes.POSITION), N = prim.attributes.NORMAL !== undefined ? view(prim.attributes.NORMAL) : null;
    const B = []; for (let i = 0; i < P.length; i += 3) B.push(toBone([P[i], P[i + 1], P[i + 2]]));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    B.forEach((v, i) => {
      const s = [ctr[0] + (v[0] - ctr[0]) * S[0], v[1] * S[1], ctr[2] + (v[2] - ctr[2]) * S[2]];   // урт: бугуйнаас (y=0)
      const p = fromBone(s);
      for (let k = 0; k < 3; k++) { P[i * 3 + k] = p[k]; lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      if (N) {   // нормаль: S⁻¹ (ясны орон зайд) — дараа нь нэгж урттай болгоно
        const nb = qrot(r, [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]).map((x, k) => x / S[k]);
        const l = Math.hypot(...nb), nm = qrot(qinv(r), nb.map((x) => x / l));
        for (let k = 0; k < 3; k++) N[i * 3 + k] = nm[k];
      }
    });
    Object.assign(J.accessors[prim.attributes.POSITION], { min: lo, max: hi });
  }
}
J.extras = { ...(J.extras || {}), handsWidened: { width: Number(W), thickness: Number(TH), length: Number(LEN) } };
let js = Buffer.from(JSON.stringify(J));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
fs.writeFileSync(outP, Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]));
console.log('wrote', outP);
