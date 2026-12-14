// Үзмэрийг амьд болгох (js/props.js-ийн PropStand дуудна; stand = PropStand, slot = нэг тавцан):
//  1) Хэрэглээг үзүүлэх (дэлгэц дээр товших / Quest-ийн гох): эд зүйл бүр хэрэглэгддэг байсан ажлаа хийнэ.
//     хөдөлгөөнт үсэг — бэх түрхэж, цаас дарж хуудас хэвлэнэ; Кайюань зоос — 1000 зоосыг утсанд сүвлэнэ;
//     Алмазан судар — 5 м ороомог тайзны дээгүүр задарна; шаазан — дууны долгион; гурван өнгийн ваар — таг нь өргөгдөж
//     доторх будаа харагдана. Луужин, цаасан мөнгө, морь, тэмээ — зөвхөн тайлбар (багшийн хүсэлтээр хөдөлгөөнгүй). Тайлбар нь дэлгэцэнд (HTML) эсвэл шилэнд 3D самбараар.
//  2) Гартаа барьж үзэх: Quest — хажуу (барих) товч; дэлгэц — эд зүйл дээр удаан дарна (index.html).
//  3) Унагаах: items[key].fragile бол шалан дээр хагарч хэлтэрхий болоод, дараа нь нийлж тавцан дээрээ буцна.
import * as THREE from 'three';
import { SOUNDS, playSound, strikeSound, thudSound, shatterSound, mendSound, rollSound, pressSound, coinTick } from './sounds.js?v=2';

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
// Хөдөлгөөнгүй, зөвхөн тайлбар (багшийн хүсэлтээр хассан: луужин, цаасан мөнгө, морь, тэмээ)
const note = (title, body) => (stand, slot) => explain(stand, slot, title, body);
const compassDemo = note('Луужин', 'Соронзон чулуун шанагын бариул үргэлж өмнө зүгийг заана: тавцан эргэхэд ч шанага өмнө зүг рүүгээ харсаар байна. Сүн улсын далайчид, худалдаачид үүгээр чиг баримжаалж, хол аялдаг болжээ.');
const jiaoziDemo = note('Цаасан мөнгө (жяоз)', 'Сычуаньд хүнд төмөр зоос хэрэглэдэг байв. Овоо зоос үүрч явахын оронд нэг хуудас цаас авч явахад хялбар тул худалдаачид жяоз гаргаж, 1024 онд төр өөрөө хэвлэх болжээ.');
const horseDemo = note('Тан улсын морь', 'Тан улсын хүч нь морин цэрэгтээ байв. Хаад Төв Азиас сайн үүлдрийн морь авчруулдаг байсан бөгөөд ийм баримлыг язгууртны булшинд тавьдаг байв.');
const camelDemo = note('Торгоны замын тэмээ', 'Тэмээн жин Чананиас баруун тийш Торгоны замаар торго, шаазан зөөж, Төв Ази, Иранаас мөнгө, шил, морь авчирдаг байв.');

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

// Гурван өнгийн ваар («мянган жилийн ваар», бодит зургаас — tools/blender/make_sancai_jar.py): таг ар ирмэгээрээ
// нугас шиг онгойж, ваар үзэгчид рүү бага зэрэг хазайн доторх будааг харуулаад, буцааж таглана.
function lidDemo(stand, slot) {
  explain(stand, slot, 'Гурван өнгийн ваар (саньцай)', 'Тан улсын «мянган жилийн ваар». Ийм таглаатай ваарт будаа, үр тариа хийж язгууртны булшинд тавьдаг байсан гэж үздэг: нас барсан хүн нөгөө ертөнцөд өлсөхгүй гэж итгэдэг байжээ.', { dur: 9 });
  const lid = slot.model.getObjectByName('Lid'); if (!lid) return;
  stand.present(slot, 9);
  // rf: ёроолын урд ирмэг (ваар хазайх тэнхлэг), rl: тагны ирмэг (таг ар талынхаа ирмэгээр нугас шиг онгойно)
  const p0 = lid.position.clone(), kick = slot.kick, rf = 0.075, rl = 0.078;
  let t = 0, c = 0;
  const tiltTo = (a) => { kick.rotation.x = a; kick.position.set(0, rf * Math.sin(a) * msc(slot), rf * (1 - Math.cos(a)) * msc(slot)); };
  const openTo = (k) => {   // k: 0 = таглаатай, 1 = ар тал руугаа ~70° онгойсон
    const th = -1.22 * k, up = 0.012 * Math.sin(Math.PI * Math.min(1, k * 1.6));
    lid.rotation.set(th, 0, 0);
    lid.position.set(p0.x, p0.y - rl * Math.sin(th) + up, p0.z - rl * (1 - Math.cos(th)));
  };
  stand.addFx({ slot, busy: true, update(dt) {
    t += dt;
    // 1) таг ар тал руугаа онгойно (0.4–1.4), 2) ваар урагш хазайж доторх будаа харагдана (1.2–2.0) … 3) буцаана (6.6–8.0)
    openTo(smooth(span(t, 0.4, 1.4)) * (1 - smooth(span(t, 7.0, 8.0))));
    tiltTo(0.24 * smooth(span(t, 1.2, 2.0)) * (1 - smooth(span(t, 6.6, 7.3))));
    if (t > 0.4 && c === 0) { c = 1; sfx(stand, strikeSound, SOUNDS.pottery, 0.35, 0, 1.7); }   // таг сугарах «зиг»
    if (t > 8.0 && c === 1) { c = 2; sfx(stand, strikeSound, SOUNDS.pottery, 0.6, 0, 1.45); }  // таглахад «тог»
    return t < 8.3;
  }, dispose() { openTo(0); tiltTo(0); } });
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

// key → { strike: эхэнд материалын дуу (props.strike), run }
export const DEMOS = {
  compass: { strike: true, run: compassDemo },
  celadon: { strike: true, run: rippleDemo },
  kaiyuan: { strike: true, run: coinStringDemo },
  type: { strike: false, run: printDemo },
  jiaozi: { strike: true, run: jiaoziDemo },
  sancai: { strike: false, run: lidDemo },   // өөрийн дуутай (таг сугарах, таглах)
  diamond: { strike: true, run: sutraDemo },
  horse: { strike: true, run: horseDemo },
  camel: { strike: true, run: camelDemo },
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
