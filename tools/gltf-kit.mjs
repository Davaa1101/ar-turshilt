// Dependency-гүй жижиг glTF/GLB хэрэгсэл: энгийн геометр, хувиргалт, quaternion, node + animation-тай GLB бичих.
// make-chinggis.mjs, make-liyuan.mjs зэрэг скриптүүд үүнийг ашиглана.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// ---------- Геометр ({pos, nrm, idx}) ----------
export function frustumG(r0, r1, y0, y1, seg = 48) {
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

export function diskG(r, y, up, seg = 48) {
  const pos = [0, y, 0], nrm = [0, up ? 1 : -1, 0], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    pos.push(r * Math.cos(t), y, r * Math.sin(t));
    nrm.push(0, up ? 1 : -1, 0);
  }
  for (let i = 1; i <= seg; i++) up ? idx.push(0, i + 1, i) : idx.push(0, i, i + 1);
  return { pos, nrm, idx };
}

export function sphereG(r, W = 32, H = 20) {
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

// Superellipsoid: e1 (босоо), e2 (хэвтээ) < 1 бол ирмэг нь бөөрөнхий хайрцаг шиг, 1 бол бөмбөрцөг. a, b, c — x, y, z хагас хэмжээ.
export function superG(a, b, c, e1, e2, W = 32, H = 20) {
  const sp = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  const pos = [], nrm = [], idx = [];
  for (let iy = 0; iy <= H; iy++) {
    const th = Math.PI / 2 - (iy / H) * Math.PI; // +π/2 (дээд) -> −π/2 (доод)
    for (let ix = 0; ix <= W; ix++) {
      const ph = (ix / W) * Math.PI * 2;
      const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph), s = Math.sin(ph);
      pos.push(a * sp(ct, e1) * sp(cp, e2), b * sp(st, e1), c * sp(ct, e1) * sp(s, e2));
      const n = [sp(ct, 2 - e1) * sp(cp, 2 - e2) / a, sp(st, 2 - e1) / b, sp(ct, 2 - e1) * sp(s, 2 - e2) / c];
      const l = Math.hypot(...n) || 1;
      nrm.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  for (let iy = 0; iy < H; iy++)
    for (let ix = 0; ix < W; ix++) {
      const p = iy * (W + 1) + ix, q = p + W + 1;
      idx.push(q, p, q + 1, q + 1, p, p + 1);
    }
  return { pos, nrm, idx };
}

export function boxG(w, h, d) {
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
export function xf(g, { s = [1, 1, 1], rx = 0, ry = 0, rz = 0, t = [0, 0, 0] } = {}) {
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
  return g.uv ? { pos, nrm, idx: g.idx, uv: g.uv } : { pos, nrm, idx: g.idx };
}

// Текстуртай хавтгай тор: x∈[-w/2, w/2], y∈[-h/2, h/2], z=0, +Z тийш харсан; uv: (0,0) = зургийн зүүн дээд булан
export function gridG(w, h, nx = 16, ny = 16) {
  const pos = [], nrm = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    pos.push((i / nx - 0.5) * w, (0.5 - j / ny) * h, 0); nrm.push(0, 0, 1); uv.push(i / nx, j / ny);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { pos, nrm, idx, uv };
}

// ---------- Mesh = { [materialIndex]: {pos,nrm,idx,uv?} } ----------
export function newMesh() { return {}; }
export function add(mesh, mat, g) {
  const m = (mesh[mat] ||= { pos: [], nrm: [], idx: [] });
  const base = m.pos.length / 3;
  if (g.uv && !m.uv) m.uv = new Array(base * 2).fill(0);
  m.pos.push(...g.pos); m.nrm.push(...g.nrm);
  if (m.uv) m.uv.push(...(g.uv || new Array((g.pos.length / 3) * 2).fill(0)));
  for (const i of g.idx) m.idx.push(i + base);
}

// ---------- Quaternion [x,y,z,w] ----------
export const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
export const qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
export const qz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
export const qid = () => [0, 0, 0, 1];
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

// ---------- GLB бичих ----------
// materials: [{name, color:[r,g,b], rough, metal, texture?: PNG Buffer, alpha?: 'BLEND'}] (texture-тэй бол baseColorTexture, өнгө нь үржигдэхүүн)
// meshes:    [{name, mesh}]
// nodes:     glTF node-ууд (mesh нь meshes-ийн индекс)
// animations:[{name, tracks:[{node, path:'rotation'|'translation'|'scale', keys:[[t, value[]], ...]}]}]
export function writeGlb(outPath, { generator, sceneName, materials, meshes, nodes, animations = [] }) {
  const bin = []; let binLen = 0;
  const bufferViews = [], accessors = [];
  const pushView = (typed, target) => {
    const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const offset = binLen;
    bin.push(buf); binLen += buf.length;
    const pad = (4 - (binLen % 4)) % 4;
    if (pad) { bin.push(Buffer.alloc(pad)); binLen += pad; }
    const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    return bufferViews.length - 1;
  };
  const accessor = (typed, type, opts = {}) => {
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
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
  };

  const gMeshes = meshes.map(({ name, mesh }) => ({
    name,
    primitives: Object.entries(mesh).map(([mat, g]) => {
      const count = g.pos.length / 3;
      const IdxT = count > 65535 ? Uint32Array : Uint16Array;
      return {
        attributes: {
          POSITION: accessor(new Float32Array(g.pos), 'VEC3', { target: 34962, minmax: true }),
          NORMAL: accessor(new Float32Array(g.nrm), 'VEC3', { target: 34962 }),
          ...(g.uv ? { TEXCOORD_0: accessor(new Float32Array(g.uv), 'VEC2', { target: 34962 }) } : {}),
        },
        indices: accessor(new IdxT(g.idx), 'SCALAR', { target: 34963 }),
        material: Number(mat),
      };
    }),
  }));

  const gAnims = animations.map(({ name, tracks }) => {
    const samplers = [], channels = [];
    tracks.forEach((tr, i) => {
      const path = tr.path || 'rotation';
      const input = accessor(new Float32Array(tr.keys.map((k) => k[0])), 'SCALAR', { minmax: true });
      const output = accessor(new Float32Array(tr.keys.flatMap((k) => k[1])), path === 'rotation' ? 'VEC4' : 'VEC3');
      samplers.push({ input, output, interpolation: 'LINEAR' });
      channels.push({ sampler: i, target: { node: tr.node, path } });
    });
    return { name, samplers, channels };
  });

  // Текстурууд (PNG-г bin дотор шууд хадгална)
  const images = [], textures = [];
  const gMaterials = materials.map((m) => {
    const pbr = { baseColorFactor: [...m.color, 1], metallicFactor: m.metal, roughnessFactor: m.rough };
    if (m.texture) {
      images.push({ bufferView: pushView(new Uint8Array(m.texture)), mimeType: 'image/png' });
      textures.push({ sampler: 0, source: images.length - 1 });
      pbr.baseColorTexture = { index: textures.length - 1 };
    }
    const out = { name: m.name, doubleSided: true, pbrMetallicRoughness: pbr };
    if (m.alpha) out.alphaMode = m.alpha; // 'BLEND' — ирмэгээрээ уусдаг (RGBA текстур)
    return out;
  });

  const gltf = {
    asset: { version: '2.0', generator },
    scene: 0,
    scenes: [{ name: sceneName, nodes: [0] }],
    nodes, meshes: gMeshes,
    ...(gAnims.length ? { animations: gAnims } : {}),
    materials: gMaterials,
    ...(images.length ? { images, textures, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }] } : {}),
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
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.concat([header, jh, json, bh, binBuf]));
  return total;
}
