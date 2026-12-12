// Үзмэрийг амьд болгох (js/props.js-ийн PropStand дуудна; stand = PropStand, slot = нэг тавцан):
//  1) Хэрэглээг үзүүлэх (дэлгэц дээр товших / Quest-ийн гох): эд зүйл бүр хэрэглэгддэг байсан ажлаа хийнэ.
//     луужин — шанага эргэлдээд өмнө зүгт тогтоно; хөдөлгөөнт үсэг — бэх түрхэж, цаас дарж хуудас хэвлэнэ;
//     цаасан мөнгө — хүнд төмөр зоосны боодол овоорно; Кайюань зоос — 1000 зоосыг утсанд сүвлэнэ;
//     Алмазан судар — 5 м ороомог тайзны дээгүүр задарна; морь — шогшиж янцгаана; тэмээ — Торгоны замаар явна;
//     шаазан — дууны долгион; гурван өнгийн ваар — таг нь үсэрнэ. Тайлбар нь дэлгэцэнд (HTML) эсвэл шилэнд 3D самбараар.
//  2) Гартаа барьж үзэх: Quest — хажуу (барих) товч; дэлгэц — эд зүйл дээр удаан дарна (index.html).
//  3) Унагаах: items[key].fragile бол шалан дээр хагарч хэлтэрхий болоод, дараа нь нийлж тавцан дээрээ буцна.
import * as THREE from 'three';
import { SOUNDS, playSound, neighSound, clopSound, thudSound, shatterSound, mendSound, rollSound, pressSound, coinTick } from './sounds.js?v=2';

const TAU = Math.PI * 2;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3;
const easeIn = (t) => clamp01(t) ** 3;
const span = (t, a, b) => clamp01((t - a) / (b - a));
const now = () => performance.now() / 1000;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _P = new THREE.Vector3(), _Q = new THREE.Quaternion(), _S = new THREE.Vector3();

export function sfx(stand, f, ...a) {
  try {
    const c = stand.getCtx?.(); if (!c) return;
    if (c.state === 'suspended') c.resume?.().catch?.(() => {});
    f(c, ...a);
  } catch { /* Web Audio байхгүй */ }
}
const topY = (slot) => slot.turn.position.y;
const msc = (slot) => slot.model?.scale.x || 1;
const disposeTree = (o) => o.traverse((x) => { x.geometry?.dispose(); (Array.isArray(x.material) ? x.material : [x.material]).forEach((m) => m?.dispose?.()); });

// ---------- Тайлбар ----------
function wrapText(x, text, maxW) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
// Шилэнд: тавцангийн дээр камер руу эргэсэн самбар
class Caption3D {
  constructor(stand, slot, title, body, y, dur) {
    const PX = 900, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = PX; x.font = '40px system-ui, sans-serif';
    const lines = wrapText(x, body, PX - 60).slice(0, 6);
    c.height = 40 + 56 + lines.length * 48 + 24;
    x.fillStyle = 'rgba(24,16,8,.9)'; x.strokeStyle = 'rgba(212,168,67,.95)'; x.lineWidth = 5;
    x.beginPath(); x.roundRect(4, 4, PX - 8, c.height - 8, 26); x.fill(); x.stroke();
    x.textBaseline = 'top'; x.fillStyle = '#ffcf7a'; x.font = 'bold 46px system-ui, sans-serif'; x.fillText(title, 30, 28);
    x.fillStyle = '#fff'; x.font = '40px system-ui, sans-serif'; lines.forEach((l, i) => x.fillText(l, 30, 92 + i * 48));
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace;
    const W = 0.72;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, W * c.height / PX),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
    this.mesh.position.set(0, y, 0); this.mesh.renderOrder = 12; slot.group.add(this.mesh);
    Object.assign(this, { stand, slot, t: 0, dur });
  }
  update(dt) {
    this.t += dt; const m = this.mesh;
    m.material.opacity = Math.min(span(this.t, 0, 0.3), 1 - span(this.t, this.dur, this.dur + 0.4));
    const cam = this.stand.getCam?.();
    if (cam) { cam.getWorldPosition(_v); this.slot.group.worldToLocal(_v); m.rotation.y = Math.atan2(_v.x - m.position.x, _v.z - m.position.z); }
    return this.t < this.dur + 0.4;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.tex.dispose(); }
}
export function explain(stand, slot, title, body, { y, dur = 8 } = {}) {
  if (stand.showNote?.(title, body, dur)) return;   // утас, компьютер: HTML (тод уншигдана)
  if (slot.caption) stand.removeFx(slot.caption);
  slot.caption = new Caption3D(stand, slot, title, body, y ?? topY(slot) + 0.72, dur);
  stand.addFx(slot.caption);
}

// ---------- Туслах геометр ----------
let _coin = null;
function coinGeo() {   // дөрвөлжин нүхтэй зоос: радиус 1, зузаан 0.2 (InstancedMesh-ийн матрицаар хэмжээлнэ)
  if (_coin) return _coin;
  const s = new THREE.Shape(); s.absarc(0, 0, 1, 0, TAU, false);
  const a = 0.36, h = new THREE.Path(); h.moveTo(-a, -a); h.lineTo(-a, a); h.lineTo(a, a); h.lineTo(a, -a); h.lineTo(-a, -a); s.holes.push(h);
  _coin = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false, curveSegments: 14 }); _coin.translate(0, 0, -0.1);
  return _coin;
}
const ONE = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);

// ---------- Хэрэглээг үзүүлэх ----------
// Луужин: шанагын эргэлтийг props.strike хийнэ (needle)
function compassDemo(stand, slot) {
  explain(stand, slot, 'Луужин', 'Соронзон чулуун шанагыг эргүүлэхэд эргэлдсээр байгаад бариулаараа дахин өмнө зүгийг заана. Сүн улсын далайчид, худалдаачид үүгээр чиг баримжаалж, хол аялдаг болжээ.');
}

// Шаазан: дууны долгион тойрон тархана
function rippleDemo(stand, slot) {
  explain(stand, slot, 'Гангар шаазан', 'Нимгэн, хатуу шатаасан тул цохиход хонх шиг удаан, тод дуугарна. Сүн улсын шаазанг далай, Торгоны замаар дэлхий даяар худалдаалдаг байв.');
  const g = new THREE.Group(); g.position.y = topY(slot) + 0.17 * msc(slot); slot.group.add(g);
  const rings = [0, 1, 2].map(() => {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 64).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    g.add(r); return r;
  });
  let t = 0;
  stand.addFx({ slot, update(dt) {
    t += dt;
    rings.forEach((r, i) => { const k = span(t, i * 0.3, i * 0.3 + 1.4); r.scale.setScalar(0.14 + 0.55 * easeOut(k)); r.material.opacity = k > 0 && k < 1 ? 0.75 * (1 - k) : 0; });
    return t < 2.3;
  }, dispose() { g.removeFromParent(); disposeTree(g); } });
}

// Кайюань зоос: 90 жижиг зоос нисч ирээд улаан утсанд сүвлэгдэнэ («нэг утас» = 1000 зоос), дараа нь буцна
function coinStringDemo(stand, slot) {
  stand.present(slot, 9.6);
  explain(stand, slot, 'Кайюань тунбао зоос', 'Зоосыг дөрвөлжин нүхээр нь утсанд сүвэлдэг байв. 1000 зоос = «нэг утас». Худалдаачид мөнгөө ингэж тоолж, үүрч зөөдөг байжээ.');
  const T = topY(slot), s = msc(slot), N = 90, z = 0.16;
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.3, T + 0.66, z), new THREE.Vector3(0, T + 0.06, z), new THREE.Vector3(0.3, T + 0.66, z));
  const g = new THREE.Group(); slot.group.add(g);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.0025, 6), new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.6, transparent: true, opacity: 0 }));
  g.add(cord);
  for (const e of [0, 1]) {   // утасны хоёр үзүүрийн цацаг
    const tas = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 10), cord.material); tas.position.copy(curve.getPoint(e)).y -= 0.03; g.add(tas);
  }
  const im = new THREE.InstancedMesh(coinGeo(), new THREE.MeshStandardMaterial({ color: 0xb08d4e, metalness: 0.45, roughness: 0.4 }), N);
  im.frustumCulled = false; g.add(im);
  const start = new THREE.Vector3(0, T + 0.178 * s, 0.015 * s);
  const tgt = [], tq = [];
  for (let i = 0; i < N; i++) {
    const u = 0.14 + 0.72 * i / (N - 1);
    tgt.push(curve.getPointAt(u)); tq.push(new THREE.Quaternion().setFromUnitVectors(Z, curve.getTangentAt(u)));
  }
  const R = 0.021, IQ = new THREE.Quaternion();
  let t = 0, ticked = 0;
  stand.addFx({ slot, busy: true, update(dt) {
    t += dt;
    cord.material.opacity = Math.min(span(t, 0.3, 0.8), 1 - span(t, 8.8, 9.4));
    for (let i = 0; i < N; i++) {
      const k = span(t, 0.5 + i * 0.024, 0.95 + i * 0.024), j = N - 1 - i, b = span(t, 7.6 + j * 0.009, 7.95 + j * 0.009);
      let sc = R;
      if (k <= 0) sc = 0;
      if (b > 0) {   // буцах: том зоос руу
        _P.lerpVectors(tgt[i], start, easeIn(b)); _Q.slerpQuaternions(tq[i], IQ, b); sc = R * (1 - 0.7 * b); if (b >= 1) sc = 0;
      } else {
        _P.lerpVectors(start, tgt[i], easeOut(k)); _P.y += Math.sin(Math.PI * k) * 0.12; _Q.slerpQuaternions(IQ, tq[i], k);
      }
      im.setMatrixAt(i, _m.compose(_P, _Q, _S.set(sc, sc, sc)));
      if (k >= 1 && i >= ticked) { ticked = i + 1; if (i % 4 === 0) sfx(stand, coinTick); }
    }
    im.instanceMatrix.needsUpdate = true;
    return t < 9.5;
  }, dispose() { g.removeFromParent(); cord.geometry.dispose(); cord.material.dispose(); im.material.dispose(); } });
}

// Хөдөлгөөнт үсэг: бэх түрхэх өнхрүүл → цаас тавьж дарах → хэвлэсэн хуудас дээш өргөгдөж үзэгчид рүү харна
function printTexture(img) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 448;
  const x = c.getContext('2d'); x.fillStyle = '#f2e9d4'; x.fillRect(0, 0, c.width, c.height);
  if (img) {
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.translate(c.width, 0); tx.scale(-1, 1); tx.drawImage(img, 0, 0, c.width, c.height);   // толин дүрс → зөв уншигдана
    const d = tx.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2], a = l < 70 ? 1 : l < 105 ? (105 - l) / 35 : 0;
      p[i] = 24; p[i + 1] = 21; p[i + 2] = 19; p[i + 3] = 255 * a * (0.78 + 0.22 * Math.random());
    }
    tx.putImageData(d, 0, 0); x.drawImage(t, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function printDemo(stand, slot) {
  stand.present(slot, 10);
  explain(stand, slot, 'Хөдөлгөөнт үсэг', 'Би Шэн шавраар нэг нэг үсэг хийж, төмөр хүрээнд өрөөд хэвлэжээ. Үсэг толин дүрстэй тул цаасан дээр зөв гарна. Дараа нь үсгээ задалж, өөр бичвэрт дахин ашигладаг.', { dur: 9 });
  const T = topY(slot), s = msc(slot), W = 0.42 * s, D = 0.309 * s, Y = T + 0.042 * s;
  let face = null; slot.model.traverse((o) => { if (o.isMesh && o.material?.name === 'TypeFace') face = o; });
  if (face && !slot.inkMat) { slot.inkMat = face.material.clone(); face.material = slot.inkMat; }
  const ink = slot.inkMat;
  const g = new THREE.Group(); slot.group.add(g);
  const roller = new THREE.Group(), cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, D * 1.08, 20).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.35 }));
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.1, 0.012), new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.7 }));
  handle.position.y = 0.065; roller.add(cyl, handle); roller.visible = false; g.add(roller);
  const tex = printTexture(face?.material?.map?.image);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.02, D + 0.02), new THREE.MeshStandardMaterial({ color: 0xf2e9d4, roughness: 0.9, transparent: true }));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.02, D + 0.02).rotateY(Math.PI), new THREE.MeshStandardMaterial({ color: 0xf2e9d4, roughness: 0.95, transparent: true }));
  const sheet = new THREE.Group(); sheet.add(front, back); sheet.visible = false; g.add(sheet);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.014, 20), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.8 }));
  pad.visible = false; g.add(pad);
  let t = 0; const done = {};
  const once = (k, f) => { if (!done[k]) { done[k] = 1; f(); } };
  stand.addFx({ slot, busy: true, update(dt) {
    t += dt;
    // 1) бэх: өнхрүүл баруунаас зүүн тийш гүйж, үсгийн нүүр харлана
    const r = span(t, 0.6, 1.7), rx = THREE.MathUtils.lerp(W / 2 + 0.05, -W / 2 - 0.05, smooth(r));
    roller.visible = t > 0.4 && t < 1.95;
    roller.position.set(rx, Y + 0.018 + Math.max(0, 0.6 - t, t - 1.7) * 0.6, 0);
    cyl.rotation.z = (W / 2 - rx) / 0.018;
    if (t > 0.6) once('roll', () => sfx(stand, rollSound, 1.1));
    if (ink) ink.color.setScalar(1 - 0.9 * smooth(r) * (1 - span(t, 8.6, 9.4)));
    // 2) цаас доош буух, 3) дэвсгэрээр дарж арчих, 4) өргөөд үзэгчид рүү эргүүлэх
    const down = smooth(span(t, 1.9, 2.4)), up = smooth(span(t, 3.2, 4.2));
    sheet.visible = t > 1.85 && t < 9.4;
    sheet.rotation.x = Math.PI / 2 * (1 - up);   // хэвлэсэн тал нь доошоо харсан → үзэгчид рүү
    sheet.position.set(0, THREE.MathUtils.lerp(Y + 0.35, Y + 0.002, down) + up * (0.5 + 0.012 * Math.sin(t * 2)), up * 0.05);
    pad.visible = t > 2.4 && t < 3.1;
    pad.position.set(Math.sin((t - 2.4) * 14) * W * 0.3, Y + 0.012, Math.cos((t - 2.4) * 9) * D * 0.22);
    if (t > 2.45) once('press', () => { sfx(stand, pressSound); front.material.map = tex; front.material.color.set(0xffffff); front.material.needsUpdate = true; });
    if (t > 3.2) once('lift', () => sfx(stand, playSound, 'note', 1));
    front.material.opacity = back.material.opacity = 1 - span(t, 8.6, 9.3);
    return t < 9.4;
  }, dispose() { g.removeFromParent(); disposeTree(g); tex.dispose(); if (ink) ink.color.setScalar(1); } });
}

// Цаасан мөнгө: мөнгө (тулгууртайгаа) дээш хөвж, доор нь хүнд төмөр зоосны 6 боодол нэг нэгээр унаж овоорно
function ironCoinDemo(stand, slot) {
  stand.present(slot, 9);
  const T = topY(slot), PER = 26, r = 0.023, pitch = 0.0076, len = (PER - 1) * pitch;
  // боодол: [x, z, чиглэл, давхар] — 4 давхар овоо
  const L = [[0, -0.07, 0, 0], [0, 0, 0, 0], [0, 0.07, 0, 0], [-0.07, 0, Math.PI / 2, 1], [0, 0, Math.PI / 2, 1], [0.07, 0, Math.PI / 2, 1],
    [0, -0.035, 0.1, 2], [0, 0.035, -0.1, 2], [0, 0, 0.8, 3]], N = L.length;
  const im = new THREE.InstancedMesh(coinGeo(), new THREE.MeshStandardMaterial({ color: 0x46413c, metalness: 0.35, roughness: 0.7 }), N * PER);
  im.frustumCulled = false; slot.group.add(im);
  const rest = [], rq = [];
  L.forEach(([cx, cz, yaw, layer]) => {
    const q = new THREE.Quaternion().setFromEuler(_e.set(0, yaw + Math.PI / 2, 0)), dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const side = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    for (let i = 0; i < PER; i++) {
      const u = i * pitch - len / 2;
      rest.push(new THREE.Vector3(cx, T + 0.003 + r + layer * r * 1.8, cz).addScaledVector(dir, u).addScaledVector(side, 0.01 * Math.sin(u / len * Math.PI)));
      rq.push(q);
    }
  });
  const kick = slot.kick, wq = new THREE.Quaternion();
  let t = 0; const landed = [];
  stand.addFx({ slot, busy: true, update(dt) {
    t += dt;
    kick.position.y = 0.4 * smooth(span(t, 0.1, 0.5)) * (1 - smooth(span(t, 7.6, 8.1)));
    for (let k = 0; k < N; k++) {
      const ts = 0.55 + k * 0.2, tt = t - ts, drop = Math.max(0, 0.9 - 4.9 * Math.max(0, tt) ** 2);
      const sink = span(t, 7.0 + k * 0.08, 7.5 + k * 0.08);
      if (tt >= 0 && drop === 0 && !landed[k]) {
        landed[k] = 1; sfx(stand, thudSound); slot.wob = now(); stand.dust(slot, rest[k * PER + PER / 2], 5);
      }
      wq.setFromEuler(_e.set(drop * 0.6, 0, drop * 0.4));
      for (let i = 0; i < PER; i++) {
        const j = k * PER + i, sc = tt < 0 || sink >= 1 ? 0 : r * (1 - sink);
        _P.copy(rest[j]); _P.y += drop - sink * 0.04;
        im.setMatrixAt(j, _m.compose(_P, _Q.copy(wq).multiply(rq[j]), _S.set(sc, sc, sc)));
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (t > 2.0) explainOnce(stand, slot, 'Цаасан мөнгө (жяоз)', 'Сычуаньд хүнд төмөр зоос хэрэглэдэг байв. Ийм овоо зоосыг үүрч явахын оронд нэг хуудас цаас авч явахад хялбар тул худалдаачид жяоз гаргаж, 1024 онд төр өөрөө хэвлэх болжээ.');
    return t < 8.2;
  }, dispose() { im.removeFromParent(); im.material.dispose(); kick.position.y = 0; slot.noted = null; } });
}
function explainOnce(stand, slot, title, body, opts) { if (slot.noted) return; slot.noted = 1; explain(stand, slot, title, body, opts); }

// Гурван өнгийн ваар: таг нь эргэлдэн үсэрч, «тог» хийн буцаж тавигдана
function lidDemo(stand, slot) {
  explain(stand, slot, 'Гурван өнгийн ваар (саньцай)', 'Шар, ногоон, цагаан паалан шатаахад урсаж холилдоно. Ийм савыг Тан улсын язгууртны булшинд эд хогшил болгон тавьдаг байв.');
  const lid = slot.model.getObjectByName('Lid'); if (!lid) return;
  const y0 = lid.position.y, r0 = lid.rotation.y; let t = 0, c = 0;
  stand.addFx({ slot, busy: true, update(dt) {
    t += dt;
    const h = t < 0.76 ? Math.sin(Math.PI * span(t, 0.05, 0.75)) * 0.13 : Math.sin(Math.PI * span(t, 0.78, 1.1)) * 0.035;
    lid.position.y = y0 + h; lid.rotation.y = r0 + TAU * smooth(span(t, 0.05, 0.75)); lid.rotation.z = h > 0.01 ? Math.sin(t * 9) * 0.08 : 0;
    if (t > 0.75 && c === 0) { c = 1; sfx(stand, playSound, 'pottery', 1.35); }
    if (t > 1.1 && c === 1) { c = 2; sfx(stand, playSound, 'pottery', 1.5); }
    return t < 1.2;
  }, dispose() { lid.position.y = y0; lid.rotation.set(0, r0, 0); } });
}

// Алмазан судар: ороомог тавиураас хөөрч, тайзны дээгүүр (Ли Юаний зүг рүү биш, зүүн тийш) задарна
let _scroll = null;
const scrollTex = () => (_scroll ||= new THREE.TextureLoader().loadAsync('media/props/diamond_scroll.jpg').then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }));
function sutraDemo(stand, slot) {
  explain(stand, slot, 'Алмазан судар', 'Он тооллотой хамгийн эртний хэвлэмэл ном: 868 он. Модон бараар хэвлэсэн хуудсуудыг нааж хийсэн ороомог нь 5 гаруй метр урт. Төгсгөлд нь «Ван Жие эцэг эхийнхээ төлөө хэвлүүлж, үнэгүй түгээв» гэж бичжээ.', { y: topY(slot) + 0.5, dur: 9 });
  const T = topY(slot), H = 0.34, yc = Math.max(1.85, T + 0.85), x0 = 0.95, z = 0.12;
  const g = new THREE.Group(); g.visible = false; slot.group.add(g);
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.6 }), jade = new THREE.MeshStandardMaterial({ color: 0x5fa77c, roughness: 0.3 });
  const rod = () => {
    const r = new THREE.Group(); r.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, H + 0.05, 12), wood));
    for (const sy of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 8), jade); k.position.y = sy * (H / 2 + 0.035); r.add(k); }
    return r;
  };
  const right = rod(), left = rod();
  const rollMat = new THREE.MeshStandardMaterial({ color: 0xd9cfb8, roughness: 0.9 });
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, H, 20), rollMat);
  g.add(right, left, roll);
  let paper = null, L = 1, tex = null, t = -1, rustle = 0;
  scrollTex().then((base) => {
    tex = base.clone(); tex.needsUpdate = true; L = H * base.image.width / base.image.height;
    paper = new THREE.Mesh(new THREE.PlaneGeometry(1, H).translate(-0.5, 0, 0),
      new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.95, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22 }));
    g.add(paper); t = 0; g.visible = true;
  }).catch(() => { t = 99; });
  const from = new THREE.Vector3(-0.1, T + 0.25, 0), to = new THREE.Vector3(x0, yc, z);
  stand.addFx({ slot, busy: true, update(dt) {
    if (t < 0) return true;   // текстур ачаалж байна
    t += dt;
    const fly = smooth(span(t, 0, 0.8)), back = smooth(span(t, 11.0, 11.6));
    g.position.lerpVectors(from, to, fly - back * fly).y += Math.sin(Math.PI * (fly < 1 ? fly : 1 - back)) * 0.25;
    g.scale.setScalar(0.4 + 0.6 * fly - 0.6 * back);
    const k = Math.max(0.0001, smooth(span(t, 0.8, 3.2)) * (1 - smooth(span(t, 9.5, 11.0))));
    if (paper) { paper.scale.x = k * L; tex.repeat.x = k; tex.offset.x = 1 - k; }
    left.position.x = -k * L - 0.02; roll.position.x = left.position.x;
    const rr = 0.018 + 0.03 * (1 - k); roll.scale.set(rr, 1, rr);
    if (t > 0.8 + rustle * 0.8 && rustle < 3) { rustle++; sfx(stand, playSound, 'scroll', 0.9); }
    if (t > 9.5 && rustle === 3) { rustle++; sfx(stand, playSound, 'scroll', 1.1); }
    return t < 11.6;
  }, dispose() { g.removeFromParent(); disposeTree(g); tex?.dispose(); } });
}

// Хойд туурай (шалтай хүрэлцэх хамгийн хойд цэг) — загварын орон зайн x. Доод 2 см-ийн оройнуудаас хойд талын 95%-ийн цэг.
function hindX(slot, front) {
  if (slot.hindX != null) return slot.hindX;
  const xs = []; let minY = Infinity; const pts = [];
  slot.model.traverse((o) => {
    if (!o.isMesh) return;
    const m = relMatrix(slot.model, o), p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) { _v.fromBufferAttribute(p, i).applyMatrix4(m); pts.push(_v.x, _v.y); if (_v.y < minY) minY = _v.y; }
  });
  for (let i = 0; i < pts.length; i += 2) if (pts[i + 1] < minY + 0.02) xs.push(-front * pts[i]);
  xs.sort((a, b) => a - b);
  return (slot.hindX = xs.length ? -front * xs[Math.floor(xs.length * 0.95)] : -front * 0.15);
}
// Морь: урд хөлөө өргөж шогшоод янцгаана, туурай тавцанд «тах» буухад тавцан доргино
function horseDemo(stand, slot) {
  stand.present(slot, 3.5);
  explain(stand, slot, 'Тан улсын морь', 'Тан улсын хүч нь морин цэрэгтээ байв. Хаад Төв Азиас сайн үүлдрийн морь авчруулдаг байсан бөгөөд ийм баримлыг язгууртны булшинд тавьдаг байв.', { y: topY(slot) + 0.9 });
  const front = stand.cfg.items[slot.item].front ?? -1, px = hindX(slot, front) * msc(slot), k = slot.kick;
  sfx(stand, neighSound);
  let t = 0; const f = {};
  stand.addFx({ slot, busy: true, update(dt) {
    t += dt;
    let a;
    if (t < 0.45) a = 0.55 * easeOut(span(t, 0.05, 0.45));
    else if (t < 1.15) a = 0.55 + 0.05 * Math.sin((t - 0.45) * 15);
    else if (t < 1.5) a = 0.55 * (1 - easeIn(span(t, 1.15, 1.5)));
    else a = 0.13 * Math.sin(Math.PI * span(t, 1.65, 1.95));
    if (t > 1.5 && !f.a) { f.a = 1; sfx(stand, clopSound, 0); sfx(stand, clopSound, 0.09); slot.wob = now(); }
    if (t > 1.95 && !f.b) { f.b = 1; sfx(stand, clopSound, 0); }
    const rz = front * a;   // хойд туурайг тойруулан урд хэсгийг өргөнө
    k.rotation.z = rz; k.position.set(px - px * Math.cos(rz), -px * Math.sin(rz), 0);
    return t < 2.1;
  }, dispose() { k.rotation.z = 0; k.position.set(0, 0, 0); } });
}

// Тэмээ: жижиг тэмээ Торгоны замаар Чананиас баруун тийш алхана. Ширээн дээр Тан улсын газрын зураг задарсан бол
// түүн дээгүүр, эс бөгөөс тавцангийн дээр хөвөх жижиг газрын зураг дээр. Араасаа ягаан мөр үлдээнэ.
const SILK = [[1176, 387], [1036, 244], [884, 130], [596, 204], [296, 244], [26, 244]];
function densify(path, step = 6) {
  const out = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [x0, y0] = path[i], [x1, y1] = path[i + 1], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let j = 0; j < n; j++) out.push([x0 + (x1 - x0) * j / n, y0 + (y1 - y0) * j / n]);
  }
  out.push(path[path.length - 1]);
  return out;
}
function findTable(slot) { for (let p = slot.group.parent; p; p = p.parent) { const t = p.getObjectByName('MapTable'); if (t) return t; } return null; }
function camelDemo(stand, slot) {
  const it = stand.cfg.items[slot.item], front = it.front ?? -1, b = stand.board, tb = findTable(slot);
  const route = b?.content?.routes?.silk?.path, onTable = !!(route && tb && b.k > 0.85);
  const T = topY(slot), path = densify(route || b?.cfg?.routes?.silk?.path || SILK);
  explain(stand, slot, 'Торгоны замын тэмээ', 'Тэмээн жин Чананиас баруун тийш Торгоны замаар торго, шаазан зөөж, Төв Ази, Иранаас мөнгө, шил, морь авчирдаг байв.', { y: onTable ? T + 0.75 : 2.08, dur: 9 });
  let host, pts, panel = null, ready = false;
  const fx = new THREE.Group();
  if (onTable) {
    host = tb.userData.top;
    pts = path.map(([x, y]) => b._tablePt(tb.userData, x, y).add(_v.set(0, -0.014, 0)));
    host.add(fx); ready = true;
  } else {   // тавцангийн дээр хөвөх газрын зураг (Тан улсын зургийн баруун хэсэг)
    panel = new THREE.Group(); panel.position.set(0.3, 1.62, 0.2); panel.rotation.x = -0.85; panel.scale.setScalar(0.001); slot.group.add(panel);
    const ground = new THREE.Group(); ground.rotation.x = Math.PI / 2; panel.add(ground); host = ground; host.add(fx);
    pts = path.map(([x, y]) => new THREE.Vector3((x - 650) / 1300 * 1.3, 0.004, (y - 270) / 420 * 0.42));
    const imgP = b?.preload && b.cfg ? b.preload(b.cfg).then((r) => r.img) : new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'media/tang/map.jpg'; });
    imgP.then((img) => {
      const c = document.createElement('canvas'); c.width = 1300; c.height = 420;
      const x = c.getContext('2d'); x.drawImage(img, 0, 60, 1300, 420, 0, 0, 1300, 420);
      x.strokeStyle = '#d4a843'; x.lineWidth = 10; x.strokeRect(5, 5, 1290, 410);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      panel.add(new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.42), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false, transparent: true })));
      ready = true;
    }).catch(() => { ready = true; });
  }
  const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = len[len.length - 1], walk = 8;
  const mini = slot.model.clone(true); mini.scale.setScalar(0.0001); mini.position.copy(pts[0]); fx.add(mini);
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.006, 10).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x9a3fd6, transparent: true, toneMapped: false }), 200);
  dots.count = 0; dots.frustumCulled = false; fx.add(dots);
  let t = -0.01, seg = 0, lastDot = -1, yaw = null;
  stand.addFx({ slot, busy: true, update(dt) {
    if (!ready) return true;
    t += dt;
    if (panel) panel.scale.setScalar(Math.max(0.001, smooth(span(t, 0, 0.4)) * (1 - smooth(span(t, 10.0, 10.5)))));
    const d = total * smooth(span(t, 0.6, 0.6 + walk));
    while (seg < len.length - 2 && len[seg + 1] < d) seg++;
    const k = (d - len[seg]) / Math.max(1e-6, len[seg + 1] - len[seg]), A = pts[seg], B = pts[seg + 1];
    mini.position.lerpVectors(A, B, clamp01(k));
    const walking = t > 0.6 && t < 0.6 + walk;
    mini.position.y += walking ? Math.abs(Math.sin(t * 9)) * 0.004 : 0;
    const dx = B.x - A.x, dz = B.z - A.z, want = front > 0 ? Math.atan2(-dz, dx) : Math.atan2(dz, -dx);
    if (yaw == null) yaw = want;
    let dy = want - yaw; dy -= TAU * Math.round(dy / TAU); yaw += dy * Math.min(1, dt * 6);
    mini.rotation.set(walking ? Math.sin(t * 9) * 0.06 : 0, yaw, 0);
    mini.scale.setScalar(0.17 * smooth(span(t, 0, 0.35)) * (1 - smooth(span(t, 9.8, 10.3))) + 1e-4);
    if (walking && d - lastDot > 0.014 && dots.count < 200) {
      lastDot = d; dots.setMatrixAt(dots.count++, _m.makeTranslation(mini.position.x, mini.position.y + 0.001 - (walking ? Math.abs(Math.sin(t * 9)) * 0.004 : 0), mini.position.z));
      dots.instanceMatrix.needsUpdate = true;
    }
    dots.material.opacity = 1 - span(t, 9.8, 10.4);
    return t < 10.5;
  }, dispose() { fx.removeFromParent(); dots.geometry.dispose(); dots.material.dispose(); if (panel) { panel.removeFromParent(); disposeTree(panel); } } });
}

// key → { strike: эхэнд материалын дуу (props.strike), run }
export const DEMOS = {
  compass: { strike: true, run: compassDemo },
  celadon: { strike: true, run: rippleDemo },
  kaiyuan: { strike: true, run: coinStringDemo },
  type: { strike: false, run: printDemo },
  jiaozi: { strike: false, run: ironCoinDemo },
  sancai: { strike: true, run: lidDemo },
  diamond: { strike: true, run: sutraDemo },
  horse: { strike: false, run: horseDemo },
  camel: { strike: false, run: camelDemo },
};

// ---------- Гартаа барих, буцаах, унагаах ----------
// slot.held = { obj, inner, c, r, mode: 'hand' (Quest-ийн удирдлага) | 'view' (дэлгэцийн камерын өмнө), state, ... }
// state: hold → return (тавцан руу нисэх) | fall (унах) → rest → return | shards (хагарсан) → тавцан дээр нийлнэ.
function pedestalPose(slot, c) {   // тавцан дээрх загварын байрлал (slot.group-ийн орон зайд), obj-ийн төв = c
  slot.group.updateWorldMatrix(true, false); slot.bob.updateWorldMatrix(true, false);
  _m.copy(slot.group.matrixWorld).invert().multiply(slot.bob.matrixWorld).multiply(_m2.makeTranslation(c.x, c.y, c.z));
  _m.decompose(_P, _Q, _S);
  return { p: _P, q: _Q, s: _S };
}
export function pickUp(stand, slot, parent, mode) {
  if (!slot.model || slot.away || slot.busy || slot.held) return false;
  const obj = new THREE.Group(), inner = slot.model.clone(true);
  inner.position.set(0, 0, 0); inner.rotation.set(0, 0, 0); obj.add(inner);
  const box = new THREE.Box3().setFromObject(inner, true), c = box.getCenter(new THREE.Vector3()), r = Math.max(0.05, box.getSize(_v).length() / 2);
  inner.position.sub(c);
  const h = { obj, inner, c, r, mode, parent, state: 'hold', t: 0, hist: [], yaw: 0, pitch: mode === 'view' ? 0.35 : 0, zoom: 1, v: new THREE.Vector3() };
  h.k = mode === 'hand' ? Math.min(1, 0.15 / r) : 0.21 / r;
  // эхлэл: тавцан дээрх байрлалаас (эцгийн орон зайд) — 0.4 сек-д гар/камер руу нисч ирнэ
  const pose = pedestalPose(slot, c);
  parent.updateWorldMatrix(true, false); slot.group.updateWorldMatrix(true, false);
  _m.compose(pose.p, pose.q, pose.s).premultiply(slot.group.matrixWorld).premultiply(_m2.copy(parent.matrixWorld).invert());
  h.intro = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
  _m.decompose(h.intro.p, h.intro.q, h.intro.s);
  obj.position.copy(h.intro.p); obj.quaternion.copy(h.intro.q); obj.scale.copy(h.intro.s);
  parent.add(obj);
  slot.kick.scale.setScalar(0.001); slot.away = 'held'; slot.held = h;
  sfx(stand, pressSound);
  return true;
}
export function turnHeld(slot, dyaw, dpitch) { const h = slot?.held; if (h?.mode === 'view' && h.state === 'hold') { h.yaw += dyaw; h.pitch = THREE.MathUtils.clamp(h.pitch + dpitch, -1.3, 1.3); } }
export function zoomHeld(slot, f) { const h = slot?.held; if (h) h.zoom = THREE.MathUtils.clamp(h.zoom * f, 0.5, 2.6); }

function toGroup(slot) { const h = slot.held; slot.group.attach(h.obj); }
export function putBack(stand, slot, { tip = false, then = null } = {}) {
  const h = slot?.held; if (!h || (h.state !== 'hold' && h.state !== 'rest')) return;
  toGroup(slot);
  Object.assign(h, { state: 'return', t: 0, dur: h.mode === 'view' ? 0.6 : 0.7, tip, then, arc: h.mode === 'view' ? 0.15 : 0.25,
    p0: h.obj.position.clone(), q0: h.obj.quaternion.clone(), s0: h.obj.scale.clone() });
}
function velocityOf(h) {   // гарын сүүлийн ~0.06–0.25 сек-ийн хурд (дэлхийн орон зайд)
  const H = h.hist, last = H[H.length - 1]; let old = null;
  for (let i = H.length - 2; i >= 0; i--) { old = H[i]; if (last.t - H[i].t >= 0.06) break; }
  return old && last && last.t - old.t > 0.005 ? new THREE.Vector3().subVectors(last.p, old.p).divideScalar(last.t - old.t) : new THREE.Vector3();
}
export function dropHeld(stand, slot) {
  const h = slot?.held; if (!h || h.state !== 'hold') return;
  if (h.mode === 'view') { putBack(stand, slot, { tip: true }); return; }   // дэлгэц: тавцан дээрээ очоод урагшаа унана
  slot.turn.getWorldPosition(_v); h.obj.getWorldPosition(_v2);
  if (_v.distanceTo(_v2) < 0.45) { putBack(stand, slot); return; }   // тавцангийнхаа дэргэд суллавал байрандаа тавина
  const v = velocityOf(h);
  toGroup(slot);
  slot.group.getWorldQuaternion(_q).invert(); v.applyQuaternion(_q);
  startFall(h, v.multiplyScalar(1.15));
}
function startFall(h, v) {
  Object.assign(h, { state: 'fall', t: 0, v, w: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 3), bounces: 0 });
}
function finish(stand, slot, pop) {
  const h = slot.held; if (!h) return;
  h.obj.removeFromParent();
  for (const s of h.shards || []) s.mesh.removeFromParent();
  slot.held = null; slot.away = null; slot.kick.scale.setScalar(1);
  if (pop) slot.bounce = now();
  const then = h.then; then?.();
}
export function cancelHeld(stand, slot) { if (slot?.held) finish(stand, slot, false); }

// Хэлтэрхий: загварын гурвалжнуудыг гадаргуу дээрх K төвөөр (Вороной) бүлэглэнэ. Нэг удаа тооцож кэшлэнэ (эд зүйл бүрт).
const SHARDS = new Map();
function relMatrix(root, node) { const m = new THREE.Matrix4(); for (let n = node; n && n !== root; n = n.parent) { n.updateMatrix(); m.premultiply(n.matrix); } return m; }
function shardsFor(slot, K) {
  if (SHARDS.has(slot.item)) return SHARDS.get(slot.item);
  const meshes = []; slot.model.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const geos = meshes.map((m) => { const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()); g.applyMatrix4(relMatrix(slot.model, m)); return g; });
  // төвүүд: санамсаргүй 400 гурвалжны төвөөс хамгийн алслагдсанаар (farthest point) K-г сонгоно — хэлтэрхий ойролцоо хэмжээтэй
  const cand = [];
  geos.forEach((g) => {
    const p = g.attributes.position, n = p.count / 3;
    for (let i = 0; i < Math.min(400, n) / geos.length + 1; i++) {
      const tI = Math.floor(Math.random() * n) * 3;
      cand.push(new THREE.Vector3().fromBufferAttribute(p, tI).add(_v.fromBufferAttribute(p, tI + 1)).add(_v.fromBufferAttribute(p, tI + 2)).divideScalar(3));
    }
  });
  const seeds = [cand[0]], md = cand.map((c) => c.distanceToSquared(cand[0]));
  while (seeds.length < K) {
    let bi = 0; for (let i = 1; i < cand.length; i++) if (md[i] > md[bi]) bi = i;
    seeds.push(cand[bi]); for (let i = 0; i < cand.length; i++) md[i] = Math.min(md[i], cand[i].distanceToSquared(cand[bi]));
  }
  const out = [], matCache = new Map();
  geos.forEach((g, gi) => {
    const src = meshes[gi].material;
    if (!matCache.has(src)) { const m = src.clone(); m.side = THREE.DoubleSide; matCache.set(src, m); }
    const mat = matCache.get(src), pos = g.attributes.position, n = pos.count / 3, owner = new Int16Array(n);
    const bins = seeds.map(() => []);
    for (let i = 0; i < n; i++) {
      const cx = (pos.getX(3 * i) + pos.getX(3 * i + 1) + pos.getX(3 * i + 2)) / 3, cy = (pos.getY(3 * i) + pos.getY(3 * i + 1) + pos.getY(3 * i + 2)) / 3, cz = (pos.getZ(3 * i) + pos.getZ(3 * i + 1) + pos.getZ(3 * i + 2)) / 3;
      let best = 0, bd = Infinity;
      for (let k = 0; k < seeds.length; k++) { const s = seeds[k], d = (s.x - cx) ** 2 + (s.y - cy) ** 2 + (s.z - cz) ** 2; if (d < bd) { bd = d; best = k; } }
      owner[i] = best; bins[best].push(i);
    }
    bins.forEach((tris) => {
      if (!tris.length) return;
      const sg = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) {
        const isz = a.itemSize, arr = new Float32Array(tris.length * 3 * isz);
        tris.forEach((ti, j) => { for (let v = 0; v < 3; v++) for (let c = 0; c < isz; c++) arr[(j * 3 + v) * isz + c] = a.getComponent(ti * 3 + v, c); });
        sg.setAttribute(name, new THREE.BufferAttribute(arr, isz, a.normalized));
      }
      sg.computeBoundingSphere();
      const center = sg.boundingSphere.center.clone(); sg.translate(-center.x, -center.y, -center.z); sg.computeBoundingSphere();
      out.push({ geo: sg, mat, center, r: sg.boundingSphere.radius });
    });
  });
  geos.forEach((g) => g.dispose());
  SHARDS.set(slot.item, out);
  return out;
}
function shatter(stand, slot) {
  const h = slot.held, it = stand.cfg.items[slot.item];
  const data = shardsFor(slot, it.shards || 18);
  h.obj.updateMatrix(); h.inner.updateMatrix();
  const base = new THREE.Matrix4().multiplyMatrices(h.obj.matrix, h.inner.matrix), hit = h.obj.position.clone();
  h.shards = data.map((d) => {
    const mesh = new THREE.Mesh(d.geo, d.mat); mesh.castShadow = true;
    _m.multiplyMatrices(base, _m2.makeTranslation(d.center.x, d.center.y, d.center.z)); _m.decompose(mesh.position, mesh.quaternion, mesh.scale);
    const out = mesh.position.clone().sub(hit).setY(0);
    if (out.lengthSq() < 1e-8) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    const v = out.normalize().multiplyScalar(0.5 + Math.random() * 1.3).addScaledVector(h.v, 0.25); v.y = 0.6 + Math.random() * 1.4;
    const w = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(5 + Math.random() * 9);
    slot.group.add(mesh);
    return { mesh, v, w, rr: d.r * mesh.scale.x * 0.35, center: d.center, delay: Math.random() * 0.35 };
  });
  h.obj.removeFromParent(); h.state = 'shards'; h.t = 0;
  sfx(stand, shatterSound, it.sound === 'porcelain' ? 1 : 0.6);
  stand.dust(slot, hit.setY(0.02), 8);
}

// Хүрээ бүрт (PropStand.update)
export function updateHeld(stand, slot, dt) {
  const h = slot.held, o = h.obj; h.t += dt;
  if (h.state === 'hold') {
    const k = smooth(h.t / 0.4);
    let tq = _Q, ts = _S, tp = _P;
    if (h.mode === 'view') { tp.set(0, -0.02, -0.9); tq.setFromEuler(_e.set(h.pitch, h.yaw, 0)); ts.setScalar(h.k * h.zoom); }
    else { const s = h.k; tp.set(0, 0, -0.04 - h.r * s); tq.identity(); ts.setScalar(s); }
    if (k < 1) { o.position.lerpVectors(h.intro.p, tp, k); o.quaternion.slerpQuaternions(h.intro.q, tq, k); o.scale.lerpVectors(h.intro.s, ts, k); }
    else { o.position.copy(tp); o.quaternion.copy(tq); o.scale.copy(ts); }
    if (h.mode === 'hand') {
      const t = now(); h.hist.push({ t, p: o.getWorldPosition(new THREE.Vector3()) });
      while (h.hist.length > 2 && t - h.hist[0].t > 0.25) h.hist.shift();
    }
  } else if (h.state === 'return') {
    const k = smooth(h.t / h.dur), pose = pedestalPose(slot, h.c);
    o.position.lerpVectors(h.p0, pose.p, k); o.position.y += Math.sin(Math.PI * k) * h.arc;
    o.quaternion.slerpQuaternions(h.q0, pose.q, k); o.scale.lerpVectors(h.s0, pose.s, k);
    if (h.t >= h.dur) {
      if (h.tip) startFall(h, new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.9, 1.1));
      else { finish(stand, slot, true); sfx(stand, pressSound); }
    }
  } else if (h.state === 'fall') {
    h.v.y -= 9.8 * dt; o.position.addScaledVector(h.v, dt);
    const wl = h.w.length(); if (wl > 1e-4) o.quaternion.premultiply(_q.setFromAxisAngle(_v.copy(h.w).divideScalar(wl), wl * dt));
    const bottom = o.position.y - h.r * o.scale.x * 0.55;
    if (bottom <= 0 && h.v.y < 0) {
      const it = stand.cfg.items[slot.item];
      if (it.fragile && h.v.y < -1.2) { shatter(stand, slot); return; }
      o.position.y -= bottom;
      if (h.v.y < -0.8 && h.bounces < 3) {
        h.bounces++; h.v.y *= -0.32; h.v.x *= 0.6; h.v.z *= 0.6; h.w.multiplyScalar(0.5);
        if (it.sound) sfx(stand, playSound, it.sound, (it.pitch ?? 1) * 0.85); else sfx(stand, thudSound);
        stand.dust(slot, o.position.clone().setY(0.02), 3);
      } else { h.state = 'rest'; h.t = 0; }
    }
    if (h.t > 5) { h.state = 'rest'; h.t = 0; }
  } else if (h.state === 'rest') {
    if (h.t > 0.8) putBack(stand, slot);
  } else if (h.state === 'shards') {
    const t = h.t, re = 2.3;
    if (t < re) {
      for (const s of h.shards) {
        const m = s.mesh; s.v.y -= 9.8 * dt; m.position.addScaledVector(s.v, dt);
        const wl = s.w.length(); if (wl > 1e-4) m.quaternion.premultiply(_q.setFromAxisAngle(_v.copy(s.w).divideScalar(wl), wl * dt));
        if (m.position.y < s.rr) { m.position.y = s.rr; if (s.v.y < 0) s.v.y *= -0.3; s.v.x *= 0.75; s.v.z *= 0.75; s.w.multiplyScalar(0.7); }
      }
    } else {
      // нийлэх: хэлтэрхий бүр тавцан дээрх байрандаа нисч очно
      if (!h.rest0) { h.rest0 = true; for (const s of h.shards) { s.p0 = s.mesh.position.clone(); s.q0 = s.mesh.quaternion.clone(); s.s0 = s.mesh.scale.clone(); } }
      slot.group.updateWorldMatrix(true, false); slot.bob.updateWorldMatrix(true, false);
      const base = new THREE.Matrix4().copy(slot.group.matrixWorld).invert().multiply(slot.bob.matrixWorld).multiply(_m2.makeScale(msc(slot), msc(slot), msc(slot)));
      let all = true;
      for (const s of h.shards) {
        const k = smooth((t - re - s.delay) / 1.0); if (k < 1) all = false;
        _m.multiplyMatrices(base, _m2.makeTranslation(s.center.x, s.center.y, s.center.z)); _m.decompose(_P, _Q, _S);
        s.mesh.position.lerpVectors(s.p0, _P, k); s.mesh.position.y += Math.sin(Math.PI * k) * 0.35;
        s.mesh.quaternion.slerpQuaternions(s.q0, _Q, k); s.mesh.scale.lerpVectors(s.s0, _S, k);
      }
      if (all) { const it = stand.cfg.items[slot.item]; finish(stand, slot, true); slot.flash = now(); sfx(stand, mendSound, it.sound); }
    }
  }
}
