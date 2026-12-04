// Дүр (хүн) бүтээх нийтлэг хэрэгсэл: гадаргуу дээр зураг наах/тусгах, гөлгөр их бие (loft), гарын байрлал (quaternion).
// make-liyuan.mjs, make-scholar.mjs ашиглана.
import { gridG, xf, newMesh, add, qmul } from "./gltf-kit.mjs";

// ---------- Туслах: хавтгай хээг конус/цилиндр гадаргуу дээр нааж ороох ----------
// g: (x = гадаргуу дагуу хэвтээ, y = босоо, z = гадагш) локал координаттай хээ.
// surf: {r0, r1, y0, y1, zs} — frustumG(r0, r1, y0, y1)-ийг z-ээр zs дахин шахсан гадаргуу. phi: хээний төвийн өнцөг (0 = урд).
export function wrap(g, surf, phi, yc, off = 0.002) {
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
export function decal(mesh, mat, w, h, surf, phi, yc, off = 0.0025) {
  add(mesh, mat, wrap(gridG(w, h, 20, 20), surf, phi, yc, off));
}

// Толгойн урд гадаргуу: эллипсоидуудын зөөлөн нэгдэл (smooth max) — огтлолцол дээр гэрлийн ирмэг гарахгүй.
export function frontSurf(ellipsoids, x, y, K = 0.012) {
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
export function loftY(keys, sub = 4, W = 48) {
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
export function projectDecal(mesh, mat, target, { w, h, cx, cy }, n = 32, off = 0.003) {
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

export function faceDecal(mesh, mat, ellipsoids, { x0, x1, y0, y1 }, n = 64, off = 0.0012) {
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
export const mapMesh = (mesh, opts) => Object.fromEntries(Object.entries(mesh).map(([k, g]) => [k, xf(g, opts)]));
export function mergeMesh(...meshes) {
  const out = newMesh();
  for (const m of meshes) for (const [k, g] of Object.entries(m)) add(out, Number(k), g);
  return out;
}

// ---------- Quaternion туслах ----------
export const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
export const rotV = (q, v) => { const p = qmul(qmul(q, [...v, 0]), qconj(q)); return [p[0], p[1], p[2]]; };
export function qFromTo(a, b) { // a векторыг b рүү эргүүлэх хамгийн богино эргэлт
  const n = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
  a = n(a); b = n(b);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return n([c[0], c[1], c[2], 1 + d]);
}
export const DOWN = [0, -1, 0];

export const armPose = (upperDir, foreDir) => {
  const sh = qFromTo(DOWN, upperDir);
  return [sh, qmul(qconj(sh), qFromTo(DOWN, foreDir))];
};
