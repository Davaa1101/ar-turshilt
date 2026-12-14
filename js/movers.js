// Газрын зургийн ширээн дээрх хөдөлгөөн (js/mapboard.js-ийн _makeTrack3D): багшийн хүсэлтээр (2026-12-15) дайн,
// нүүдлийн сумны оронд цагаан тасархай зам, түүгээр тухайн үеийн армийн жижиг загвар, усан онгоц, тэмээн жин явна.
//   def.unit = { type: "army", side: "tang" | "song" | "turk" | "khitan" | "tangut" | "jin" }   морин цэрэг + туг
//            | { type: "ship" }      далайн худалдааны жонк (хоёр шураг, дэрсэн далбаа)
//            | { type: "boat" }      сувгийн ачааны завь (нэг шураг, шуудай ачаатай)
//            | { type: "caravan" }   Торгоны замын тэмээн жин (Согд худалдаачин + 3 тэмээ)
// Загварууд нь файлгүй (three.js-ийн энгийн биетүүдийг нэгтгэж, оройн өнгөөр будсан), урд тал +X, газар y = 0, метрээр.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });

// Тугийн эзэд: тугны өнгө, үсэг (media/props/flag_glyphs.png), хуяг, малгай (helmet = хятад дуулга + улаан залаа,
// fur = нүүдэлчдийн үслэг малгай), жад. Түрэг: тугны оронд сүлдэт туг (хялгасан цацаг).
export const SIDES = {
  tang:   { glyph: 0, flag: '#b71c1c', armor: '#8e1b1b', trim: '#d4a843', hat: 'helmet', spear: true },
  song:   { glyph: 4, flag: '#c62828', armor: '#9c2a1a', trim: '#d4a843', hat: 'helmet', spear: true },
  turk:   { tug: true, armor: '#4e5d6c', trim: '#7a8a99', hat: 'fur' },
  khitan: { glyph: 1, flag: '#1f4fbf', armor: '#2f4f7f', trim: '#c9a64a', hat: 'fur' },
  tangut: { glyph: 2, flag: '#d9730d', armor: '#8a5a2b', trim: '#e0b060', hat: 'fur' },
  jin:    { glyph: 3, flag: '#263238', ink: '#ffd54f', armor: '#37474f', trim: '#c9a64a', hat: 'fur' },
};
const COATS = ['#6b3e1f', '#3a2a1e', '#8a5a33', '#d6cfc2', '#4a3424'];

// ---------- Геометрийн туслах ----------
function part(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  g.applyMatrix4(_m.compose(_v.set(...p), _q.setFromEuler(_e.set(...r)), _s.set(...s)));
  _c.set(color);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function merged(parts) { const g = mergeGeometries(parts, false); parts.forEach((x) => x.dispose()); g.computeBoundingSphere(); return g; }
const Box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const Cyl = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n);
const Sph = (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);
const Cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, n);

// ---------- Туг ----------
let _glyphs = null;
const glyphImage = () => (_glyphs ||= new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'media/props/flag_glyphs.png'; }));
const _flagTex = new Map();
function flagTexture(side) {
  const key = side.glyph + side.flag;
  if (_flagTex.has(key)) return _flagTex.get(key);
  const c = document.createElement('canvas'); c.width = 96; c.height = 64;
  const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const paint = (img) => {
    x.fillStyle = side.flag; x.fillRect(0, 0, 96, 64);
    x.strokeStyle = side.trim || '#d4a843'; x.lineWidth = 6; x.strokeRect(3, 3, 90, 58);
    if (img && side.glyph != null) {   // үсгийг тугны өнгөөр (ink) будаж голд нь тавина
      const t = document.createElement('canvas'); t.width = t.height = 128; const tx = t.getContext('2d');
      tx.drawImage(img, side.glyph * 128, 0, 128, 128, 0, 0, 128, 128);
      tx.globalCompositeOperation = 'source-in'; tx.fillStyle = side.ink || '#ffe082'; tx.fillRect(0, 0, 128, 128);
      x.drawImage(t, 48 - 26, 32 - 26, 52, 52);
    }
    tex.needsUpdate = true;
  };
  paint(null); glyphImage().then(paint);
  _flagTex.set(key, tex);
  return tex;
}
// Намирах туг: шонгоос хойш (−X) унжина; оройнуудыг хүрээ бүрт долгионоор хөдөлгөнө
function waveFlag(w, h) {
  const geo = new THREE.PlaneGeometry(w, h, 8, 1).translate(-w / 2, -h / 2, 0), p = geo.attributes.position;
  const x0 = Float32Array.from({ length: p.count }, (_, i) => p.getX(i));
  return {
    geo,
    update(t, amp) {
      for (let i = 0; i < p.count; i++) { const x = x0[i], k = -x / w; p.setZ(i, Math.sin(x * 260 + t * 9) * amp * k); p.setX(i, x * (1 - 0.06 * k)); }
      p.needsUpdate = true; geo.computeVertexNormals();
    },
  };
}

// ---------- Морин цэрэг ----------
function riderGeo(side, coat, bearer) {
  const dark = '#1d1714', skin = '#d9a37a';
  const L = [
    part(new THREE.CapsuleGeometry(0.0042, 0.011, 3, 8), coat, [0, 0.0128, 0], [0, 0, Math.PI / 2]),   // их бие
    part(Box(0.0036, 0.0095, 0.0032), coat, [0.0088, 0.0182, 0], [0, 0, -0.6]),                          // хүзүү
    part(Box(0.0068, 0.0031, 0.0029), coat, [0.0128, 0.0222, 0], [0, 0, -0.42]),                         // толгой
    part(Box(0.0016, 0.0085, 0.0016), dark, [-0.0108, 0.0118, 0], [0, 0, 0.55]),                          // сүүл
    part(Box(0.0072, 0.0012, 0.0094), side.trim, [-0.0004, 0.0168, 0]),                                  // эмээлийн бүрээс
    part(Cyl(0.0023, 0.003, 0.0085), side.armor, [-0.0008, 0.0215, 0]),                                  // хуягтай бие
    part(Box(0.0034, 0.0016, 0.0084), side.armor, [-0.0004, 0.0176, 0]),                                 // гуя (морины хоёр талд)
    part(Sph(0.002), skin, [-0.0006, 0.0274, 0]),
  ];
  for (const [x, z] of [[0.0056, 0.0021], [0.0056, -0.0021], [-0.0056, 0.0021], [-0.0056, -0.0021]]) L.push(part(Box(0.0016, 0.0092, 0.0016), coat, [x, 0.0046, z]));
  if (side.hat === 'fur') {
    L.push(part(Cyl(0.0025, 0.0024, 0.0022), '#4a3626', [-0.0006, 0.0294, 0]), part(Sph(0.0017, 8, 5), '#5a4330', [-0.0006, 0.0303, 0]));
  } else {
    L.push(part(Cone(0.0024, 0.0036), '#5b5b5b', [-0.0006, 0.03, 0]), part(Sph(0.0009, 6, 4), '#c62828', [-0.0006, 0.0322, 0]));
  }
  if (bearer) {   // тугчин: босоо урт шон (туг/сүлдийг тусад нь залгана)
    L.push(part(Cyl(0.0005, 0.0005, 0.05, 5), '#4e342e', [-0.004, 0.034, 0.0034]));
    if (side.tug) {   // түрэг сүлд: хялгасан цацаг + алтан жадны үзүүр
      L.push(part(Cone(0.0036, 0.012, 10), '#221a15', [-0.004, 0.0535, 0.0034], [Math.PI, 0, 0]));
      L.push(part(Sph(0.0016, 8, 5), '#c9a64a', [-0.004, 0.0597, 0.0034]), part(Cone(0.0009, 0.005, 6), '#d4a843', [-0.004, 0.0632, 0.0034]));
    } else L.push(part(Sph(0.0011, 6, 4), '#d4a843', [-0.004, 0.0595, 0.0034]));
  } else if (side.spear) {   // жад урагш налуу
    L.push(part(Cyl(0.00042, 0.00042, 0.034, 4), '#5d4126', [0.0035, 0.0305, 0.0034], [0, 0, -0.42]));
    L.push(part(Cone(0.0009, 0.004, 4), '#cfd8dc', [0.0111, 0.0477, 0.0034], [0, 0, -0.42]));
  }
  return merged(L);
}
function army(sideKey) {
  const side = SIDES[sideKey] || SIDES.tang, g = new THREE.Group();
  const geos = [riderGeo(side, COATS[0], false), riderGeo(side, COATS[sideKey === 'turk' || side.hat === 'fur' ? 3 : 1], false), riderGeo(side, COATS[2], true)];
  // шаантаг хэлбэрийн жагсаал (урд нэг, ард нь хоёр хоёр), тугчин голд хойно
  const slots = [[0.024, 0], [0.007, 0.014], [0.007, -0.014], [-0.011, 0.027], [-0.011, -0.027], [-0.013, 0]];
  const riders = slots.map(([x, z], i) => {
    const m = new THREE.Mesh(geos[i === 5 ? 2 : i % 2], MAT); m.position.set(x, 0, z); m.castShadow = true; g.add(m); return m;
  });
  let flag = null, fmat = null;
  if (!side.tug) {
    flag = waveFlag(0.026, 0.018); fmat = new THREE.MeshStandardMaterial({ map: flagTexture(side), side: THREE.DoubleSide, roughness: 0.8 });
    const fm = new THREE.Mesh(flag.geo, fmat); fm.position.set(-0.0045, 0.0585, 0.0034); fm.castShadow = true; riders[5].add(fm);
  }
  return {
    group: g,
    update(t, moving) {
      riders.forEach((r, i) => {   // давхих: дээш доош, урагш хойш савлана
        const ph = t * 11 + i * 1.7;
        r.position.y = moving ? Math.abs(Math.sin(ph)) * 0.0018 : 0;
        r.rotation.z = moving ? Math.sin(ph) * 0.07 : Math.sin(t * 1.4 + i) * 0.012;
      });
      flag?.update(t, moving ? 0.0026 : 0.0012);
    },
    dispose() { geos.forEach((x) => x.dispose()); flag?.geo.dispose(); fmat?.dispose(); },
  };
}

// ---------- Усан онгоц (жонк), сувгийн завь ----------
function shipGeo(boat) {
  const s = new THREE.Shape();   // хажуугийн хэлбэр: хавтгай ёроол, өндөр хойд бүхээг, дээш эргэсэн хамар
  s.moveTo(-0.032, 0.012); s.lineTo(-0.03, -0.0015); s.lineTo(0.022, -0.002); s.lineTo(0.034, 0.0085);
  s.lineTo(0.012, 0.0062); s.lineTo(-0.012, 0.0068); s.lineTo(-0.032, 0.012);
  const hull = new THREE.ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: false }); hull.translate(0, 0, -0.0075);
  const p = hull.attributes.position;   // хамар нарийн, хойд тал бага зэрэг нарийн
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), k = x > 0.008 ? 1 - 0.5 * (x - 0.008) / 0.026 : x < -0.024 ? 0.86 : 1; p.setZ(i, p.getZ(i) * k); }
  hull.computeVertexNormals();
  const sail = '#c99156', batten = '#5d3b1e', L = [
    part(hull, '#5b3a1f'),
    part(Box(0.046, 0.0012, 0.0125), '#9c6b3f', [0, 0.0064, 0]),                 // тавцан
    part(Box(0.011, 0.0055, 0.0128), '#6d4425', [-0.024, 0.0105, 0]),           // хойд бүхээг
    part(Box(0.013, 0.0012, 0.0145), '#8b1e1e', [-0.024, 0.0137, 0]),           // бүхээгийн улаан дээвэр
    part(Cyl(0.0003, 0.0003, 0.012, 4), '#4e342e', [-0.031, 0.019, 0]),          // хойд тугны шон
    part(Box(0.006, 0.0038, 0.0005), '#c62828', [-0.028, 0.0228, 0]),           // хойд туг
  ];
  const mast = (x, h, w, sh) => {   // шураг ба дэрсэн (хулсан хавиргатай) далбаа — завины дагуу
    L.push(part(Cyl(0.0006, 0.0007, h, 5), '#4e342e', [x, 0.0065 + h / 2, 0]));
    const y0 = 0.0065 + h - sh / 2 - 0.002;
    L.push(part(Box(w, sh, 0.0006), sail, [x - w * 0.18, y0, 0.0011]));
    const n = Math.max(3, Math.round(sh / 0.0065));
    for (let k = 0; k <= n; k++) L.push(part(Box(w + 0.001, 0.0007, 0.0012), batten, [x - w * 0.18, y0 - sh / 2 + (sh * k) / n, 0.0011]));
  };
  if (boat) {
    mast(0.004, 0.034, 0.018, 0.02);
    for (const [x, z] of [[0.014, 0.003], [0.014, -0.003], [0.02, 0], [-0.008, 0.003], [-0.008, -0.003]]) L.push(part(Sph(0.0032, 8, 5), '#d7c49e', [x, 0.0085, z], [0, 0, 0], [1.3, 0.75, 1]));   // шуудай
  } else {
    mast(0.004, 0.05, 0.026, 0.032);
    mast(0.022, 0.034, 0.017, 0.021);
  }
  return merged(L);
}
function wakeGeo() {   // онгоцны араас тархах цагаан долгион (усан дээр хэвтээ)
  const s = new THREE.Shape(); s.moveTo(0.028, 0); s.lineTo(-0.075, 0.024); s.lineTo(-0.07, 0); s.lineTo(-0.075, -0.024); s.lineTo(0.028, 0);
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}
function ship(boat) {
  const g = new THREE.Group(), body = new THREE.Group(), geo = shipGeo(boat), mesh = new THREE.Mesh(geo, MAT);
  mesh.castShadow = true; body.add(mesh); g.add(body);
  const wmat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
  const wake = new THREE.Mesh(wakeGeo(), wmat); wake.position.y = 0.0005; wake.renderOrder = 4; g.add(wake);
  if (boat) g.scale.setScalar(0.8);
  return {
    group: g,
    update(t, moving) {
      body.position.y = Math.sin(t * 3) * 0.0007;
      body.rotation.x = Math.sin(t * 2.2) * (moving ? 0.06 : 0.03);
      body.rotation.z = Math.sin(t * 3.1) * 0.025;
      wake.visible = moving; wmat.opacity = 0.22 + 0.1 * Math.sin(t * 5);
    },
    dispose() { geo.dispose(); wake.geometry.dispose(); wmat.dispose(); },
  };
}

// ---------- Тэмээн жин (Торгоны зам) ----------
function camelGeo(load) {
  const C = '#b48a5a', D = '#8a6440', L = [
    part(new THREE.CapsuleGeometry(0.0046, 0.01, 3, 8), C, [0, 0.0172, 0], [0, 0, Math.PI / 2]),
    part(Sph(0.0034), C, [0.0042, 0.0218, 0], [0, 0, 0], [1, 1.25, 1]), part(Sph(0.0034), C, [-0.0042, 0.0218, 0], [0, 0, 0], [1, 1.25, 1]),   // хоёр бөх
    part(Box(0.0034, 0.01, 0.003), C, [0.0098, 0.0185, 0], [0, 0, -1.0]),   // доод хүзүү
    part(Box(0.003, 0.008, 0.0028), C, [0.0136, 0.0238, 0], [0, 0, 0.25]),  // дээд хүзүү
    part(Box(0.0062, 0.0029, 0.0027), C, [0.0158, 0.028, 0], [0, 0, -0.2]), // толгой
    part(Box(0.0012, 0.006, 0.0012), D, [-0.0105, 0.0165, 0], [0, 0, 0.3]), // сүүл
    part(Box(0.0048, 0.0064, 0.0136), load, [0, 0.0222, 0]),                  // хоёр талдаа өлгөсөн ачаа (торго)
    part(Cyl(0.0018, 0.0018, 0.015, 8), '#e8dcc0', [0, 0.0262, 0], [Math.PI / 2, 0, 0]),   // хөндлөн ороосон эд
  ];
  for (const [x, z] of [[0.0052, 0.0024], [0.0052, -0.0024], [-0.0052, 0.0024], [-0.0052, -0.0024]]) L.push(part(Box(0.0018, 0.0128, 0.0018), D, [x, 0.0064, z]));
  return merged(L);
}
function merchantGeo() {   // Согд худалдаачин: урт дээл, шовх цагаан малгай, таяг
  return merged([
    part(Cyl(0.0018, 0.0026, 0.011), '#2e5e4e', [0, 0.0055, 0]),
    part(Sph(0.0018), '#d9a37a', [0, 0.0128, 0]),
    part(Cone(0.0021, 0.0052), '#f2efe6', [0, 0.0158, 0]),
    part(Cyl(0.0003, 0.0003, 0.016, 4), '#5d4126', [0.0028, 0.008, 0.002], [0, 0, -0.15]),
  ]);
}
function caravan() {
  const g = new THREE.Group(), geos = [camelGeo('#8e2a2a'), camelGeo('#2f4f8f'), merchantGeo()];
  const units = [[0.036, 2], [0.012, 0], [-0.017, 1], [-0.046, 0]].map(([x, k]) => {
    const m = new THREE.Mesh(geos[k], MAT); m.position.x = x; m.castShadow = true; g.add(m); return m;
  });
  return {
    group: g,
    update(t, moving) {
      units.forEach((u, i) => { const ph = t * 6 + i * 1.3; u.position.y = moving ? Math.abs(Math.sin(ph)) * 0.0009 : 0; u.rotation.x = moving ? Math.sin(ph) * 0.04 : 0; });
    },
    dispose() { geos.forEach((x) => x.dispose()); },
  };
}

export function makeMover(unit) {
  if (unit?.type === 'ship') return ship(false);
  if (unit?.type === 'boat') return ship(true);
  if (unit?.type === 'caravan') return caravan();
  if (unit?.type === 'army') return army(unit.side);
  return null;
}

// ---------- Тулалдааны тоос, гялбаа (js/mapboard.js-ийн _makeBattle3D) ----------
let _puff = null;
export function puffTexture() {
  if (_puff) return _puff;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  _puff = new THREE.CanvasTexture(c); _puff.colorSpace = THREE.SRGBColorSpace;
  return _puff;
}

// ---------- Цагаан тасархай зам ----------
// pts: газрын товгорын дээрх цэгүүд (ширээний хавтангийн орон зай), cum: тэдгээрийн хуримтлагдсан урт (м).
// Хавтгай тууз (өргөн width), тасархайн зураг нь замын дагуу давтагдаж, явах зүг рүүгээ аажуу урсана.
let _dash = null;
function dashTexture() {
  if (_dash) return _dash;
  const c = document.createElement('canvas'); c.width = 128; c.height = 32; const x = c.getContext('2d');
  x.fillStyle = 'rgba(30,22,14,.55)'; x.beginPath(); x.roundRect(2, 3, 82, 26, 12); x.fill();   // бараан хүрээ (цайвар газар дээр ч тод)
  x.fillStyle = '#ffffff'; x.beginPath(); x.roundRect(6, 8, 74, 16, 8); x.fill();
  _dash = new THREE.CanvasTexture(c); _dash.wrapS = THREE.RepeatWrapping; _dash.colorSpace = THREE.SRGBColorSpace; _dash.anisotropy = 4;
  return _dash;
}
export function makeDashPath(pts, cum, { width = 0.015, period = 0.045, color = 0xffffff } = {}) {
  const n = pts.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const sx = -tz * width / 2, sz = tx * width / 2, P = pts[i];
    pos.set([P.x + sx, P.y, P.z + sz, P.x - sx, P.y, P.z - sz], i * 6);
    uv.set([cum[i] / period, 1, cum[i] / period, 0], i * 4);
    if (i < n - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  geo.computeBoundingSphere();
  const tex = dashTexture().clone(); tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 3; mesh.frustumCulled = false;
  const P = geo.attributes.position;
  return {
    mesh,
    reveal(f) { geo.setDrawRange(0, Math.floor((n - 1) * Math.min(1, Math.max(0, f))) * 6); },
    heights(fy) { for (let i = 0; i < n; i++) { const y = fy(i); P.setY(2 * i, y); P.setY(2 * i + 1, y); } P.needsUpdate = true; },
    set(al, now) { mat.opacity = al; tex.offset.x = -now * 0.7; },
    dispose() { geo.dispose(); mat.dispose(); tex.dispose(); },
  };
}
