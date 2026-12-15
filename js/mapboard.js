// Дүрийн ард гарах газрын зургийн самбар: хоёр тулгуур дээр өлгөсөн хуйлмал зураг.
// Хичээл эхлэхэд зураг дээрээс доош задарна; ярианы өгүүлбэр бүрт "зураг авалт" (shot) солигдоно:
// томруулах/шилжих, бүс гэрэлтүүлэх, хот анивчуулах, сум, зам зурах, шошго, оны туг.
//
// lesson.map   — зураг, самбарын хэмжээ, цэг, сум, зам, шошго, бүс (газрын зургийн пикселээр, дээд зүүн булангаас)
// segment.shots[i] — тухайн segment-ийн i-р өгүүлбэрийг уншиж байхад харагдах бүрэн төлөв:
//   view: [x, y, zoom] | "full"   anchor цэг ба томруулга (1 = бүтэн зураг)
//   follow: "silk"                тухайн замыг зурах явцад харагдацыг дагуулна
//   glow / dim: ["green"]         бүсийг гэрэлтүүлэх / бүдгэрүүлэх (саарал)
//   rings / pulse: ["changan"]    хотын тойрог анивчих / долгион
//   arrows / routes / labels: ["north", "india@1.5"]   @секунд = хоцролт
//   battles: ["khitanStop"]       ширээн дээр тулалдаан: дайсан довтолж, манай арми + нэмэлт хүч ухрааж хил дээр гаргана
//   banner: "618 он — ..."        дээд талын оны туг
//
// lesson.map.table байвал дүрүүдийн урд 3D ширээн газрын зураг нэмэгдэнэ (босоо самбартай ижил зураг, ижил зураг авалт):
//   { x, z, width, depth, height, tilt, relief }  — ширээний гадаргуу үзэгчид рүү tilt градусаар хазайсан, хуйлмал зураг
//   арын захаас урагш задарна. Бүс (regions) бүр газрын зургаас товойж (relief м), гэрэлтэж буй бүс илүү өндөр босно.
//   lesson.map.board.hide = true бол босоо самбарыг гаргахгүй (ширээ л үлдэнэ).
// Ширээ / шалан дээрх зураг хоёр давхар (2026-12-15): (1) дэвсгэр — content.tableImage, өндөр нягтралтай тогтмол текстур
//   (tools/dem/make_floor_map.py; шалан дээр 4–5 м болж томроход ч тод), GPU-д нэг л удаа ачаална; (2) хөдөлгөөнт давхарга —
//   бүс гэрэлтэх / бүдгэрэх, хотын цагираг: 1280 px тунгалаг canvas, шэйдэрт дэвсгэр дээр давхарлана (зөвхөн өөрчлөгдөхөд
//   шинэчилнэ). regions[*].mask (PNG) байвал бүсийн маскийг өнгөний дүрмээр биш тэр зургаас авна — дэвсгэртэй яг таарна.
import * as THREE from 'three';
import { makeMover, makeDashPath, puffTexture } from './movers.js?v=2';

const CW = 1280;          // canvas-ийн өргөн (px)
const FOCUS_Y = 0.45;     // томруулахад anchor цэг самбарын голоос бага зэрэг дээр
const NAME_LIFT = 0.02;   // ширээн дээр нэрс газрын товгороос хэр дээр хөвөх (м)
// Ширээн дээрх нэрс: тод фонтоор шинээр зурна (сурах бичгийн бүдэг үсэг биш). Үсгийн хэмжээ (м), өнгө төрлөөр;
// бараан үсэг + цагаан хүрээ; тэнгис, мөрөн налуу цэнхэр. Суугаа үзэгчид уншигдахаар үзэгч рүү NAME_TILT градус хазайна.
const NAME_SIZE = { country: 0.07, region: 0.052, city: 0.038, sea: 0.046, river: 0.032 };
const NAME_COLOR = { country: '#6b1d0e', region: '#3b2614', city: '#1c1a18', sea: '#15507f', river: '#18608f' };
const NAME_TILT = 40, NAME_PPM = 1800;   // градус; canvas px / метр (тод)
const NAME_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const ARROW_DUR = 1.2;    // сум ургах хугацаа (сек) — босоо самбарт (сум бүрт def.dur)
const MOVE_SPEED = 0.15;  // ширээн дээр арми, онгоц явах хурд (м/сек, ширээний хэмжээгээр; шалан дээр хамт томорно)
const BATTLE_SCALE = 1.3;  // тулалдаанд олон арми ойрхон тул жижиг
const MOVER_SCALE = 1.8;  // js/movers.js-ийн загварын хэмжээ (морьтон ~6 см, жагсаал ~13 см, жонк ~12 см)
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const easeOutBounce = (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _cn = new THREE.Vector3(), _cp = new THREE.Vector3();
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const RULES = {
  // ногоон (Тан улсын үндсэн нутаг) ба хүрэн ягаан (эзэлсэн нутаг) будгийг өнгөөр нь ялгана
  green: (r, g, b) => g > r + 6 && g > b + 45 && g > 100,
  purple: (r, g, b) => r > g + 25 && b > g && r > 70 && r < 215,
  // Сүн улсын зураг: ягаан (Сүн), шаргал (Тангуд), улбар шар (Хятан)
  pink: (r, g, b) => r > 200 && r - g > 15 && b > g + 1,
  tangut: (r, g, b) => r - b > 40 && g - b > 30 && r - g < 25,
  khitan: (r, g, b) => r - g > 20 && g > b + 10 && r - b > 40,
};
const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

export class MapBoard {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CW; this.canvas.height = Math.round(CW * 0.617);
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.rigs = new Set();
    this.cfg = null;
    this.k = 0;            // хуйлмал задарсан хэмжээ 0..1
    this.open = false;
    this.els = new Map();  // одоо харагдаж буй элементүүд
    this.shotKey = null;
    this._drawn = 0;
    // ширээний товгор: бүсийн өндрийн зураг (саарал), displacementMap болно
    this.hcanvas = document.createElement('canvas');
    this.hcanvas.width = 512; this.hcanvas.height = Math.round(512 * 0.617);
    this.hctx = this.hcanvas.getContext('2d', { willReadFrequently: true });
    this.htex = new THREE.CanvasTexture(this.hcanvas);
    this.hLevel = {};
    // ширээний хөдөлгөөнт давхарга (бүс гэрэлтэх, хотын цагираг): тунгалаг canvas — дэвсгэр зураг тусдаа тогтмол текстур (btex)
    this.tcanvas = document.createElement('canvas');
    this.tcanvas.width = CW; this.tcanvas.height = this.canvas.height;
    this.tctx = this.tcanvas.getContext('2d');
    this.ttex = new THREE.CanvasTexture(this.tcanvas);
    this.ttex.colorSpace = THREE.SRGBColorSpace;
    this.ttex.anisotropy = 4;
    this.btex = null; this._ovEmpty = false;
  }

  // cfg = самбарын байрлал (board) + эхний газрын зураг. Хичээлд хэд хэдэн зураг байвал (lesson.maps) segment бүр
  // аль зургийг харуулахыг заана — солигдоход зураг дээшээ хуйлагдаж, шинэ зураг дахин задарна (switchTo).
  async load(cfg) {
    if (this.cfg === cfg) return;
    this.cfg = cfg;
    const b = cfg.board || {};
    this.W = b.width || 2.2; this.maxH = b.maxHeight || 1.6; this.top = b.top ?? 2.25; this.z = b.z ?? -0.45; this.bx = b.x ?? 0;
    this.table = cfg.table ? { x: 1.7, z: 0.75, width: 2.2, depth: 1.4, height: 0.72, tilt: 25, relief: 0.05, ...cfg.table } : null;
    this.hideBoard = !!b.hide && !!this.table;
    this._cache = new Map();
    this.k = 0; this.open = false; this.closing = null; this.content = null;
    await this._setContent(cfg);
  }

  // Зургийг ачаалж бүсийн маскуудыг бэлдэнэ (нэг удаа, дараа нь кэшээс)
  preload(c) {
    if (!this._cache.has(c)) {
      // c.height: газрын бодит өндрийн саарал зураг (tools/dem/make_height.py) — ширээн дээр уул, өндөрлөг товойно
      // c.names / c.tableImage: ширээн дээр нэрс агаарт хөвөх атлас ба бичиггүй газрын зураг (tools/dem/make_names.py)
      const names = c.names ? fetch(c.names).then((r) => r.json()).catch(() => null) : null;
      const rk = Object.entries(c.regions || {});
      const masks = Promise.all(rk.map(([, r]) => (r.mask ? loadImage(r.mask).catch(() => null) : null)));
      this._cache.set(c, Promise.all([loadImage(c.image), c.height ? loadImage(c.height).catch(() => null) : null, names,
        c.tableImage ? loadImage(c.tableImage).catch(() => null) : null, masks]).then(([img, himg, nm, timg, mk]) => {
        const regions = {};
        rk.forEach(([name, r], i) => { regions[name] = this._regionMask(r, img, mk[i]); });
        const base = nm && timg ? timg : img;   // нэрс хөвөх бол ширээнд бичиггүй зураг
        const btex = new THREE.Texture(base); btex.colorSpace = THREE.SRGBColorSpace; btex.anisotropy = 16; btex.needsUpdate = true;
        return { img, regions, himg, names: nm, timg, btex };
      }));
    }
    return this._cache.get(c);
  }

  async _setContent(c) {
    const { img, regions, himg, names, timg, btex } = await this.preload(c);
    this.content = c; this.img = img; this.regions = regions; this.himg = himg; this.hTerrain = 0; this.hdata = null;
    this.timg = names && timg ? timg : img; this.namesData = names; this.btex = btex; this._ovEmpty = false;
    if (himg) {   // 3D сумны эх, үзүүрийг газрын товгорын дээр тавихад
      const hc = document.createElement('canvas'); hc.width = himg.naturalWidth; hc.height = himg.naturalHeight;
      const hx = hc.getContext('2d', { willReadFrequently: true }); hx.drawImage(himg, 0, 0);
      this.hdata = { w: hc.width, h: hc.height, d: hx.getImageData(0, 0, hc.width, hc.height).data };
    }
    this.IW = img.naturalWidth; this.IH = img.naturalHeight;
    // самбарын хүрээнд (өргөн W, өндөр maxH) багтаана — босоо зураг нарийн, хажууд нь торгон хүрээ үлдэнэ
    this.Hm = Math.min(this.W * this.IH / this.IW, this.maxH); this.Wm = this.Hm * this.IW / this.IH;
    const ch = Math.round(CW * this.IH / this.IW);
    if (this.canvas.height !== ch) { this.canvas.height = ch; this.tex.dispose(); }   // хэмжээ өөрчлөгдвөл GPU-д шинээр
    if (this.tcanvas.height !== ch) { this.tcanvas.height = ch; this.ttex.dispose(); }
    const hh = Math.round(this.hcanvas.width * this.IH / this.IW);
    if (this.hcanvas.height !== hh) { this.hcanvas.height = hh; this.htex.dispose(); }
    if (this.table) {   // ширээн дээрх зураг: өргөн (width - 0.12) ба гүн (depth - 0.12)-д багтана
      const t = this.table, aw = t.width - 0.12, ad = t.depth - 0.12;
      this.tD = Math.min(ad, aw * this.IH / this.IW); this.tW = this.tD * this.IW / this.IH;
    }
    this.hLevel = {};
    this.cur = { x: this.IW / 2, y: this.IH / 2, z: 1 }; this.target = { ...this.cur };
    this.els.clear(); this.shotKey = null; this.follow = null;
    this.rigs.forEach((g) => { if (g.userData.kind === 'table') { this._buildNames(g.userData); this._applyBase(g); } this._applyRig(g, ease(this.k)); });
    this._setK(this.k);
    this.draw(performance.now() / 1000, true);
  }
  // Ширээний дэвсгэр текстурыг (одоогийн зургийнх) материалд тавина
  _applyBase(g) {
    const m = g.userData.map?.material; if (!m || !this.btex || m.map === this.btex) return;
    m.map = this.btex; m.emissiveMap = this.btex; m.needsUpdate = true;
  }

  // Өөр зураг руу шилжих: задарсан бол эхлээд хуйлж (1 сек), дараа нь шинэ зургийг задална
  switchTo(c) {
    if (!c || c === this.content || this.closing?.next === c) return;
    this.preload(c);
    if (this.k <= 0.001) { this._setContent(c); return; }
    this.closing = { next: c, t0: performance.now() / 1000, k0: this.k };
  }

  // Бүсийн маск (тухайн өнгөөр будсан) ба зөөлөн гэрэл (бүдгэрүүлсэн, 1/4 хэмжээ)
  // maskImg (r.mask: саарал PNG, цагаан = бүс; tools/dem/make_floor_map.py) байвал түүнээс, үгүй бол зургийн өнгөний дүрмээр
  _regionMask(r, img, maskImg) {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(maskImg || img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, test = RULES[r.rule], [cr, cg, cb] = hexRgb(r.color);
    for (let i = 0; i < p.length; i += 4) {
      const al = maskImg ? p[i] : test(p[i], p[i + 1], p[i + 2]) ? 255 : 0;
      p[i] = cr; p[i + 1] = cg; p[i + 2] = cb; p[i + 3] = al;
    }
    x.putImageData(d, 0, 0);
    const g = document.createElement('canvas'); g.width = Math.round(c.width / 4); g.height = Math.round(c.height / 4);
    const gx = g.getContext('2d'); gx.filter = 'blur(5px)'; gx.drawImage(c, 0, 0, g.width, g.height);
    // ширээний товгорт: цагаан маск (1/4, ирмэг нь зөөлөн налуу)
    const h = document.createElement('canvas'); h.width = g.width; h.height = g.height;
    const hx = h.getContext('2d'); hx.filter = 'blur(1.5px)'; hx.drawImage(c, 0, 0, h.width, h.height);
    hx.filter = 'none'; hx.globalCompositeOperation = 'source-in'; hx.fillStyle = '#fff'; hx.fillRect(0, 0, h.width, h.height);
    return { mask: c, glow: g, height: h };
  }

  // ---------- 3D самбар ----------
  // Нэг "тайзны" бүх хэсэг (босоо самбар ба/эсвэл ширээ) — нэг group болгож буцаана, removeRig-ээр хамт устна
  createRig() {
    const outer = new THREE.Group(); outer.name = 'MapRigs';
    const parts = [];
    if (!this.hideBoard) parts.push(this._createBoard());
    if (this.table) parts.push(this._createTable());
    parts.forEach((p) => { outer.add(p); this.rigs.add(p); this._applyRig(p, ease(this.k)); });
    outer.userData = { parts };
    return outer;
  }
  removeRig(g) { (g.userData.parts || [g]).forEach((p) => this.rigs.delete(p)); g.removeFromParent(); }

  // Шалан дээрх том газрын зураг (2026-12-15-аас бүх горимд): ширээг width м өргөн болтол томруулж, хавтанг шалны түвшинд
  // буулгана — сум, хотын тэмдэг, нэрс, товгор бүгд хамт томорно. Хөл, хавтан, улаан хүрээ, хөх даавуу, өнхрөх мод нуугдана
  // (багшийн хүсэлтээр). Зураг задрахын оронд шалны доороос ургаж гарч, хаагдахдаа буцаж шалан доош орно (_applyRig);
  // шалны доорх хэсгийг clippingPlanes-ээр таслана (renderer.localClippingEnabled). Зургийн арын ирмэг дүрүүдээс back м урагш.
  setFloor(rig, on, { width = 4, back = 0.3 } = {}) {
    const t = this.table; if (!t) return;
    for (const g of rig?.userData?.parts || []) {
      if (g.userData.kind !== 'table') continue;
      const S = on ? clamp(width, 2, 8) / t.width : 1;
      g.scale.setScalar(S);
      g.position.set(t.x, on ? 0.012 - S * t.height : 0, on ? back + t.depth * S / 2 : t.z);
      g.userData.top.rotation.x = on ? 0 : THREE.MathUtils.degToRad(t.tilt);
      g.children.forEach((c) => { if (c.isMesh) c.visible = !on; });   // хөл, хөндлөвч
      g.userData.top.children.forEach((c) => { if (c.userData.slab || c.userData.frame) c.visible = !on; });
      g.userData.floor = on;
      const m = g.userData.map.material;
      m.clippingPlanes = on ? [g.userData.clip] : null; m.clipShadows = on; m.needsUpdate = true;
    }
    this._setK(this.k);
  }
  _floorOn() { for (const g of this.rigs) if (g.userData.floor) return true; return false; }
  // Шалны хавтгай (дэлхийн орон зайд): тайзны (рингийн эцэг) y = 0.005 м, дээш харсан — доорх хэсэг харагдахгүй
  _updateClip() {
    for (const g of this.rigs) {
      const u = g.userData; if (!u.floor || !u.clip) continue;
      const P = g.parent || g; P.updateWorldMatrix(true, false);
      _cn.set(0, 1, 0).transformDirection(P.matrixWorld); _cp.set(0, 0.005, 0).applyMatrix4(P.matrixWorld);
      u.clip.setFromNormalAndCoplanarPoint(_cn, _cp);
    }
  }

  // Ширээ: улаан лакан хөл, модон хавтан (үзэгчид рүү хазайсан), хүрээтэй; дээр нь товгор газрын зураг ба өнхрөх мод
  _createTable() {
    const t = this.table, tilt = THREE.MathUtils.degToRad(t.tilt), D = t.depth, W = t.width;
    const g = new THREE.Group(); g.name = 'MapTable'; g.position.set(t.x, 0, t.z);
    const lac = new THREE.MeshStandardMaterial({ color: 0x7a1e14, roughness: 0.45, metalness: 0.05 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.6 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a843, roughness: 0.3, metalness: 0.6 });
    const sea = new THREE.MeshStandardMaterial({ color: 0x1f3557, roughness: 0.85 });
    const Dh = D * Math.cos(tilt);
    // хавтан: эх цэг = урд ирмэг (өндөр t.height), арагшаа -Z, хазайлтаар арын ирмэг дээш өргөгдөнө
    const top = new THREE.Group(); top.position.set(0, t.height, Dh / 2); top.rotation.x = tilt; g.add(top);
    const mk = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
    const slab = mk(new THREE.BoxGeometry(W, 0.05, D), wood, 0, -0.025, -D / 2); slab.userData.slab = true; top.add(slab);
    const frame = (o) => { o.userData.frame = true; top.add(o); };   // хүрээ, даавуу: шалан дээр нуугдана (setFloor)
    frame(mk(new THREE.BoxGeometry(W - 0.06, 0.004, D - 0.06), sea, 0, 0.001, -D / 2));   // зургийн доорх даавуу
    for (const s of [-1, 1]) {   // хүрээ (ирмэгийн лакан хашлага), булангийн алтан тэмдэг
      frame(mk(new THREE.BoxGeometry(W, 0.03, 0.035), lac, 0, 0.015, s > 0 ? -0.0175 : -D + 0.0175));
      frame(mk(new THREE.BoxGeometry(0.035, 0.03, D), lac, s * (W / 2 - 0.0175), 0.015, -D / 2));
      for (const zz of [-0.0175, -D + 0.0175]) frame(mk(new THREE.BoxGeometry(0.05, 0.036, 0.05), gold, s * (W / 2 - 0.0175), 0.017, zz));
    }
    // хөл: хавтангийн доод талаас шал хүртэл босоо
    const under = (x, zl) => new THREE.Vector3(x, -0.05, zl).applyEuler(top.rotation).add(top.position);
    for (const sx of [-1, 1]) for (const zl of [-0.08, -D + 0.08]) {
      const p = under(sx * (W / 2 - 0.08), zl);
      g.add(mk(new THREE.BoxGeometry(0.07, p.y, 0.07), lac, p.x, p.y / 2, p.z));
      g.add(mk(new THREE.BoxGeometry(0.09, 0.03, 0.09), gold, p.x, 0.015, p.z));
    }
    const fp = under(0, -0.08), bp = under(0, -D + 0.08);   // хөлний хоорондох хөндлөвч
    for (const p of [fp, bp]) g.add(mk(new THREE.BoxGeometry(W - 0.16, 0.05, 0.04), lac, 0, p.y - 0.1, p.z));
    // газрын зураг: арын ирмэгээс (зургийн дээд тал = умард) урагш задарна; товгор нь displacementMap-аар
    const segX = 256, segZ = 210;   // уулын товгорт хангалттай нягт (Quest-д ч хөнгөн)
    const geo = new THREE.PlaneGeometry(1, 1, segX, segZ).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const mapMat = new THREE.MeshStandardMaterial({
      map: this.btex, emissive: 0xffffff, emissiveMap: this.btex, emissiveIntensity: 0.3, color: 0xdcdcdc,   // гэрэлтүүлэг товгорыг тодруулна, emissive өнгийг ханасан байлгана
      roughness: 0.9, displacementMap: this.htex, displacementScale: t.relief, flatShading: true });
    // хөдөлгөөнт давхарга (this.ttex, тунгалаг) дэвсгэр дээр: өнгө ба emissive-ийг альфагаар нь солино
    mapMat.onBeforeCompile = (sh) => {
      sh.uniforms.ovMap = { value: this.ttex };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D ovMap;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n\tvec4 ovC = vec4( 0.0 );\n\t#ifdef USE_MAP\n\t\tovC = texture2D( ovMap, vMapUv );\n\t#endif\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, ovC.rgb, ovC.a );')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance = mix( totalEmissiveRadiance, emissive * ovC.rgb, ovC.a );');
    };
    mapMat.customProgramCacheKey = () => 'mapboard-overlay';
    const map = new THREE.Mesh(geo, mapMat);
    map.receiveShadow = true; map.castShadow = true;
    top.add(map);
    const roller = new THREE.Group();   // задарч буй ирмэгийн өнхрөх мод
    const rc = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 16), wood); rc.rotation.z = Math.PI / 2; roller.add(rc);
    for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 16), gold); k.rotation.z = Math.PI / 2; k.position.x = s * 0.52; roller.add(k); }
    roller.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    top.add(roller);
    const arrows = new THREE.Group(), pins = new THREE.Group(), labels = new THREE.Group(); top.add(arrows, pins, labels);   // зам + арми/онгоц, хотын тэмдэг, шошго (_update3D)
    g.userData = { kind: 'table', top, map, roller, D, arrows, trackMap: new Map(), clip: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pins, pinMap: new Map(), labels, labelMap: new Map() };
    this._buildNames(g.userData);
    return g;
  }

  // Зурагт хэвлэсэн нэрс: газрын товгороос (хүрээн доорх хамгийн өндөр цэгээс) 2 см дээр хавтгай хөвнө — нэг mesh (атлас)
  _buildNames(u) {
    if (u.names) { u.names.removeFromParent(); u.names.geometry.dispose(); u.names.material.map?.dispose(); u.names.material.dispose(); u.names = null; }
    const N = this.namesData; if (!N?.items || !this.content || !this.tW) return;
    const P = NAME_PPM, tilt = THREE.MathUtils.degToRad(this.table.nameTilt ?? NAME_TILT), ct = Math.cos(tilt), st = Math.sin(tilt);
    // 1. нэр бүрийг тусдаа canvas-д зурж, нэг атлас руу (тавиурын аргаар) багцлана
    const pcs = N.items.map((it) => (it.legend ? this._legendCanvas(it.legend, P) : this._nameCanvas(it, P)));
    const AW = 4096, pad = 6; let x = 0, y = 0, rowh = 0; const at = [];
    pcs.forEach((c) => { if (x + c.width + pad > AW) { x = 0; y += rowh + pad; rowh = 0; } at.push([x, y]); x += c.width + pad; rowh = Math.max(rowh, c.height); });
    const atlas = document.createElement('canvas'); atlas.width = AW; atlas.height = Math.max(4, y + rowh);
    const ax = atlas.getContext('2d'); pcs.forEach((c, i) => ax.drawImage(c, at[i][0], at[i][1]));
    // 2. дөрвөлжин бүрийг үзэгч рүү хазайлгаж, доод ирмэгийг доорх хамгийн өндөр газраас NAME_LIFT дээр тавина
    const z0 = -u.D / 2 - this.tD / 2, pos = [], uv = [], idx = [];
    N.items.forEach((it, i) => {
      const c = pcs[i], w = c.width / P, h = c.height / P, [bx0, by0, bx1, by1] = it.box;
      const cx = (bx0 + bx1) / 2 + (it.offset?.[0] || 0), cy = (by0 + by1) / 2 + (it.offset?.[1] || 0);   // offset: давхцахгүй зөөсөн
      const X = (cx / this.IW - 0.5) * this.tW, Z = z0 + cy / this.IH * this.tD;
      const hw = w / 2 / this.tW * this.IW, hd = h * ct / 2 / this.tD * this.IH;   // газрын зураг дээрх ул мөр (px)
      let hmax = 0;
      for (let py = cy - hd; py <= cy + hd; py += 5) for (let px = cx - hw; px <= cx + hw; px += 5) hmax = Math.max(hmax, this._terrainAt(px, py));
      const base = 0.004 + this.table.relief * hmax + NAME_LIFT, zb = Z + h * ct / 2, b = pos.length / 3;
      pos.push(X - w / 2, base, zb, X + w / 2, base, zb, X + w / 2, base + h * st, zb - h * ct, X - w / 2, base + h * st, zb - h * ct);
      const u0 = at[i][0] / AW, u1 = (at[i][0] + c.width) / AW, vt = 1 - at[i][1] / atlas.height, vb = 1 - (at[i][1] + c.height) / atlas.height;
      uv.push(u0, vb, u1, vb, u1, vt, u0, vt);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const tex = new THREE.CanvasTexture(atlas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0, side: THREE.DoubleSide }));
    mesh.renderOrder = 3; mesh.visible = false;
    u.top.add(mesh); u.names = mesh;
  }

  // Нэг нэр: бараан үсэг, зузаан цагаан хүрээ (ямар ч өнгөтэй газар дээр уншигдана)
  _nameCanvas(it, P) {
    const kind = NAME_SIZE[it.kind] ? it.kind : 'city', fs = Math.round(NAME_SIZE[kind] * P);
    const font = `${kind === 'sea' || kind === 'river' ? 'italic ' : ''}bold ${fs}px ${NAME_FONT}`;
    const c = document.createElement('canvas'); let x = c.getContext('2d'); x.font = font;
    c.width = Math.ceil(x.measureText(it.text).width + fs * 0.6); c.height = Math.ceil(fs * 1.45);
    x = c.getContext('2d'); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.strokeStyle = 'rgba(255,255,255,0.96)'; x.lineWidth = fs * 0.22; x.strokeText(it.text, c.width / 2, c.height / 2);
    x.fillStyle = NAME_COLOR[kind]; x.fillText(it.text, c.width / 2, c.height / 2);
    return c;
  }

  // Тайлбарын хайрцаг: цаасан дэвсгэр, гарчиг, өнгөт дөрвөлжин / улаан цэгтэй мөрүүд
  _legendCanvas(lg, P) {
    const ft = Math.round(0.028 * P), fr = Math.round(0.024 * P), pad = Math.round(0.014 * P), sw = Math.round(0.026 * P), gap = Math.round(0.01 * P);
    const c = document.createElement('canvas'); let x = c.getContext('2d');
    x.font = `bold ${ft}px ${NAME_FONT}`; let wmax = x.measureText(lg.title).width;
    x.font = `bold ${fr}px ${NAME_FONT}`; for (const [, t] of lg.rows) wmax = Math.max(wmax, sw + gap + x.measureText(t).width);
    const lh = Math.round(fr * 1.5);
    c.width = Math.ceil(wmax + pad * 2); c.height = Math.ceil(pad * 2 + ft * 1.4 + lg.rows.length * lh);
    x = c.getContext('2d');
    x.fillStyle = 'rgba(255,250,236,0.96)'; x.strokeStyle = '#5a3a1a'; x.lineWidth = Math.round(0.003 * P);
    x.beginPath(); x.roundRect(x.lineWidth, x.lineWidth, c.width - 2 * x.lineWidth, c.height - 2 * x.lineWidth, pad * 0.6); x.fill(); x.stroke();
    x.textBaseline = 'middle'; x.fillStyle = '#2a1a0c'; x.font = `bold ${ft}px ${NAME_FONT}`; x.fillText(lg.title, pad, pad + ft * 0.6);
    x.font = `bold ${fr}px ${NAME_FONT}`;
    lg.rows.forEach(([col, t], i) => {
      const yy = pad + ft * 1.4 + i * lh + lh / 2;
      if (col.startsWith('dot:')) { x.fillStyle = col.slice(4); x.beginPath(); x.arc(pad + sw / 2, yy, sw * 0.32, 0, Math.PI * 2); x.fill(); }
      else { x.fillStyle = col; x.fillRect(pad, yy - sw / 2, sw, sw); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2; x.strokeRect(pad, yy - sw / 2, sw, sw); }
      x.fillStyle = '#2a1a0c'; x.fillText(t, pad + sw + gap, yy);
    });
    return c;
  }

  // Хичээлийн шошго, оны туг (ширээн дээр): тусдаа хавтгай самбар болж газрын товгороос 2 см дээр хөвнө (зурагт зурахгүй)
  _makeLabel3D(u, e, def, big) {
    const fs = big ? 46 : def.size || 38, S = 2;   // canvas 2 дахин нягт (тод)
    const font = `bold ${fs * S}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    const c = document.createElement('canvas'); let x = c.getContext('2d'); x.font = font;
    const tw = x.measureText(def.text).width / S, bw = tw + 30, bh = fs + 20;
    c.width = Math.ceil(bw * S) + 8; c.height = Math.ceil(bh * S) + 8; x = c.getContext('2d'); x.font = font;
    x.fillStyle = big ? 'rgba(255,248,232,.95)' : 'rgba(255,255,255,.93)'; x.strokeStyle = def.color; x.lineWidth = (big ? 4 : 3) * S;
    x.beginPath(); x.roundRect(4, 4, bw * S, bh * S, 10 * S); x.fill(); x.stroke();
    x.fillStyle = def.color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(def.text, 4 + bw * S / 2, 4 + bh * S / 2 + S);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const CWc = this.tcanvas.width, CH = this.tcanvas.height, m2 = this.tW / CWc;   // canvas px -> м
    let [cx, cy] = big ? [CWc / 2, 14 + bh / 2] : [def.at[0] / this.IW * CWc, def.at[1] / this.IH * CH];
    cx = clamp(cx, bw / 2 + 8, CWc - bw / 2 - 8); cy = clamp(cy, bh / 2 + 8, CH - bh / 2 - 8);
    let hmax = 0;
    const px0 = (cx - bw / 2) / CWc * this.IW, px1 = (cx + bw / 2) / CWc * this.IW, py0 = (cy - bh / 2) / CH * this.IH, py1 = (cy + bh / 2) / CH * this.IH;
    for (let py = py0; py <= py1; py += 6) for (let px = px0; px <= px1; px += 6) hmax = Math.max(hmax, this._terrainAt(px, py));
    const tilt = THREE.MathUtils.degToRad(this.table.nameTilt ?? NAME_TILT), ph = c.height / S * m2;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(c.width / S * m2, ph).rotateX(-Math.PI / 2 + tilt),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
    const z0 = -u.D / 2 - this.tD / 2;
    mesh.position.set((cx / CWc - 0.5) * this.tW, 0.004 + this.table.relief * (hmax + 0.08) + NAME_LIFT + 0.006 + ph / 2 * Math.sin(tilt), z0 + cy / CH * this.tD);
    mesh.renderOrder = 4;
    return { mesh, baseY: mesh.position.y, dispose() { mesh.geometry.dispose(); mesh.material.dispose(); tex.dispose(); } };
  }

  // Газрын зургийн px -> ширээний хавтангийн орон зай (газрын товгорын дээр)
  _tablePt(u, px, py) {
    const z0 = -u.D / 2 - this.tD / 2;
    return new THREE.Vector3((px / this.IW - 0.5) * this.tW, 0.016 + this.table.relief * this._terrainAt(px, py), z0 + (py / this.IH) * this.tD);
  }
  _terrainAt(px, py) {
    const H = this.hdata; if (!H) return 0;
    const x = clamp(Math.round(px / this.IW * H.w), 0, H.w - 1), y = clamp(Math.round(py / this.IH * H.h), 0, H.h - 1);
    return H.d[(y * H.w + x) * 4] / 255;
  }

  // Газрын товгорын өндөр (хавтангийн орон зайд, м): бодит өндөр (задрах үед өсөх hTerrain) + гэрэлтэж өргөгдсөн улс
  // (_drawHeights-тэй ижил: бүсийн маскийн тунгалаг байдал × hLevel). Зам, арми товгорыг дагахад.
  _surfY(px, py) {
    let h = (this.himg ? this.hTerrain : 0) * this._terrainAt(px, py);
    for (const [name, R] of Object.entries(this.regions || {})) {
      const v = this.hLevel[name]; if (!v || v < 0.005 || /Dim$/.test(name) || !R.height) continue;
      const d = R.hd ||= { w: R.height.width, h: R.height.height, d: R.height.getContext('2d').getImageData(0, 0, R.height.width, R.height.height).data };
      const x = clamp(Math.round(px / this.IW * d.w), 0, d.w - 1), y = clamp(Math.round(py / this.IH * d.h), 0, d.h - 1);
      h += v * d.d[(y * d.w + x) * 4 + 3] / 255;
    }
    return 0.004 + this.table.relief * Math.min(1, h);
  }

  // Сум, замын оронд (багшийн хүсэлтээр, 2026-12-15): газрын зураг дээгүүр цагаан тасархай зам ба түүгээр явах тухайн
  // үеийн армийн жижиг загвар (морин цэрэг, туг), усан онгоц, тэмээн жин (def.unit, js/movers.js).
  //   Сум (arrow): арми эхнээсээ хүрэх газар руугаа давхиж (урт/MOVE_SPEED, 1.6–6 сек), тэнд тугаа намируулан зогсоно;
  //   зам нь армийн араас зурагдана. Зам (route) ба def.loop: онгоц, жин эхнээс нь дахин дахин явна (худалдаа үргэлжилнэ).
  _makeTrack3D(u, def, kind) {
    const raw = kind === 'arrow' ? this._arc(def, 1) : def.path, px = [raw[0]];
    for (let i = 1; i < raw.length; i++) {   // ~6 px (≈7 мм) алхамтай болгоно — товгорыг дагана
      const [x0, y0] = raw[i - 1], [x1, y1] = raw[i], n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6));
      for (let k = 1; k <= n; k++) px.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
    }
    const pts = px.map(([x, y]) => this._tablePt(u, x, y)), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const L = cum.at(-1) || 1e-3, loop = def.loop ?? kind === 'route';
    const T = clamp(L / MOVE_SPEED, loop ? 2.5 : 1.6, loop ? 10 : 6), CYC = T + 1.2;
    const path = makeDashPath(pts, cum), mover = makeMover(def.unit);
    const group = new THREE.Group(); group.add(path.mesh); if (mover) group.add(mover.group);
    const at = (d) => {   // замын d (м) дээрх цэг: газрын зургийн px ба хавтангийн x, z
      d = clamp(d, 0, L); let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
      const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), A = pts[i - 1], B = pts[i];
      return { px: px[i - 1][0] + (px[i][0] - px[i - 1][0]) * f, py: px[i - 1][1] + (px[i][1] - px[i - 1][1]) * f, x: A.x + (B.x - A.x) * f, z: A.z + (B.z - A.z) * f };
    };
    return {
      group,
      set: (age, al, now) => {
        path.heights((i) => this._surfY(px[i][0], px[i][1]) + 0.0035);
        let d, moving, pop = 1;
        if (!loop) { const k = clamp(age / T, 0, 1); d = ease(k) * L; moving = k < 1; path.reveal(d / L); }
        else {
          const c = age % CYC; d = Math.min(1, c / T) * L; moving = c < T; path.reveal(age / T);
          pop = Math.min(1, c / 0.3, c < T ? 1 : Math.max(0, 1 - (c - T) / 0.4));
        }
        path.set(al, now);
        if (!mover) return;
        const P = at(d), A = at(d - 0.008), B = at(d + 0.008), yA = this._surfY(A.px, A.py), yB = this._surfY(B.px, B.py);
        const g = mover.group, sc = MOVER_SCALE * pop * ease(al);
        g.visible = sc > 0.002; if (!g.visible) return;
        g.position.set(P.x, this._surfY(P.px, P.py) + 0.0006, P.z);
        g.rotation.set(0, Math.atan2(-(B.z - A.z), B.x - A.x), clamp(Math.atan2(yB - yA, Math.hypot(B.x - A.x, B.z - A.z) || 1), -0.35, 0.35));
        g.scale.setScalar(sc);
        mover.update(now, moving);
      },
      dispose() { path.dispose(); mover?.dispose(); },
    };
  }

  // Тулалдаан (багшийн хүсэлтээр, 2026-12-15: «довтолгоог зогсоосон» өгүүлбэрт): def = cfg.battles[name]
  //   actors: [{ side, trail, keys: [[t, x, y, heading?], ...] }] — арми бүр t секундэд газрын зургийн (x, y) px-д
  //     байна (хооронд нь зөөлөн шилжинэ). Эхний key-ээс өмнө харагдахгүй, тэр үед тоос босгон гарч ирнэ (нэмэлт хүч).
  //     Хөдөлж байхдаа явах зүг рүүгээ, зогсохдоо сүүлийн зүгт харна; heading (градус: 0 = хойд, 90 = зүүн — газрын
  //     зургийн баруун тал, 180 = өмнөд) өгвөл тийш эргэнэ. trail: эхний хөдөлгөөний цагаан тасархай зам.
  //   clash: { t: [эхлэх, дуусах], at: [[x, y], ...] } — тулалдааны тоос, гялбаа; армиуд урагш хойш дайрна.
  //   border: { t, path: [[x, y], ...] } — тэр мөчөөс хил алтан шугамаар гэрэлтэнэ.
  _makeBattle3D(u, def) {
    const group = new THREE.Group(), S = BATTLE_SCALE;
    const toYaw = (dx, dy) => Math.atan2(-dy, dx);   // газрын зургийн чиглэл → хавтан дээрх эргэлт (+X урагш)
    const actors = (def.actors || []).map((a, i) => {
      const mover = makeMover({ type: 'army', side: a.side }); mover.group.visible = false; group.add(mover.group);
      let trail = null;
      if (a.trail && a.keys.length > 1) {
        const [, x0, y0] = a.keys[0], [, x1, y1] = a.keys[1], n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6)), px = [];
        for (let k = 0; k <= n; k++) px.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
        const pts = px.map(([x, y]) => this._tablePt(u, x, y)), cum = [0];
        for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z));
        trail = { path: makeDashPath(pts, cum), px }; group.add(trail.path.mesh);
      }
      const [, xa, ya] = a.keys[0], [, xb, yb] = a.keys[1] || a.keys[0];
      return { a, i, mover, trail, yaw: toYaw(xb - xa, yb - ya), last: null };
    });
    // key-үүдээс тухайн мөчийн байрлал (px), хөдөлж буй эсэх, чиглэл
    const state = (keys, age) => {
      if (age < keys[0][0]) return null;
      let i = 0; while (i < keys.length - 1 && age >= keys[i + 1][0]) i++;
      const A = keys[i], B = keys[Math.min(i + 1, keys.length - 1)];
      const f = B === A ? 1 : ease((age - A[0]) / (B[0] - A[0])), dx = B[1] - A[1], dy = B[2] - A[2];
      const moving = B !== A && f > 0 && f < 1 && Math.hypot(dx, dy) > 0.5;
      const hr = B[3] != null && !moving ? THREE.MathUtils.degToRad(B[3]) : null, head = hr == null ? null : toYaw(Math.sin(hr), -Math.cos(hr));
      return { x: A[1] + dx * f, y: A[2] + dy * f, moving, dir: moving ? toYaw(dx, dy) : null, head, t0: keys[0][0] };
    };
    // тоос, гялбаа: 12 толбоны сан (тулалдааны үед 0.11 сек тутам ээлжлэн гарна)
    const tex = puffTexture(), puffs = [];
    for (let k = 0; k < 12; k++) {
      const flash = k % 4 === 3;
      const m = new THREE.SpriteMaterial({ map: tex, color: flash ? 0xfff1a8 : 0x8a7352, transparent: true, depthWrite: false, toneMapped: false,
        blending: flash ? THREE.AdditiveBlending : THREE.NormalBlending });
      const sp = new THREE.Sprite(m); sp.visible = false; sp.renderOrder = 6; group.add(sp); puffs.push({ sp, m, flash });
    }
    const rnd = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    let border = null;
    if (def.border?.path?.length > 1) {
      const raw = def.border.path, px = [raw[0]];
      for (let k = 1; k < raw.length; k++) {
        const [x0, y0] = raw[k - 1], [x1, y1] = raw[k], n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6));
        for (let j = 1; j <= n; j++) px.push([x0 + (x1 - x0) * j / n, y0 + (y1 - y0) * j / n]);
      }
      const pts = px.map(([x, y]) => this._tablePt(u, x, y)), cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z));
      border = { path: makeDashPath(pts, cum, { width: 0.022, period: 0.03, color: 0xffc83d }), px }; group.add(border.path.mesh);
    }
    let lastAge = null;
    return {
      group,
      set: (age, al, now) => {
        const dt = lastAge == null ? 0 : Math.max(0, Math.min(0.1, age - lastAge)); lastAge = age;
        const cl = def.clash, fight = cl && age >= cl.t[0] && age < cl.t[1];
        for (const A of actors) {
          const st = state(A.a.keys, age), g = A.mover.group;
          if (A.trail) {
            const [t0, t1] = [A.a.keys[0][0], A.a.keys[1][0]];
            A.trail.path.heights((k) => this._surfY(A.trail.px[k][0], A.trail.px[k][1]) + 0.0035);
            A.trail.path.reveal(ease((age - t0) / (t1 - t0))); A.trail.path.set(al, now);
          }
          if (!st) { g.visible = false; continue; }
          const target = st.dir ?? st.head ?? A.yaw;
          let d = target - A.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
          A.yaw += d * (1 - Math.exp(-dt * 7));
          let { x, y } = st;
          if (fight) { const j = Math.sin(age * 7.5 + A.i * 1.9) * 9; x += Math.cos(A.yaw) * j; y -= Math.sin(A.yaw) * j; }   // урагш хойш дайрна (px)
          const P = this._tablePt(u, x, y), pop = Math.min(1, (age - st.t0) / 0.35);
          g.visible = true;
          g.position.set(P.x, this._surfY(x, y) + 0.0006, P.z);
          g.rotation.set(0, A.yaw, 0);
          g.scale.setScalar(Math.max(0.001, S * (pop < 1 ? 1 - (1 - pop) ** 3 : 1) * ease(al)));
          A.mover.update(now, st.moving || fight);
        }
        // тоос: гарч ирэх мөчид армийн доор, тулалдааны үед тулааны шугамаар
        let slot = 0;
        const puff = (x, y, born, life, big) => {
          const q = (age - born) / life;
          if (q < 0 || q > 1 || slot >= puffs.length) return;
          const p = puffs[slot++];
          const P = this._tablePt(u, x, y);
          p.sp.visible = true; p.sp.position.set(P.x, this._surfY(x, y) + 0.015 + q * 0.02, P.z);
          p.sp.scale.setScalar((p.flash ? 0.03 + 0.04 * q : (big ? 0.05 : 0.04) + 0.07 * q) * Math.min(1, al * 2));
          p.m.opacity = (p.flash ? 1 : 0.8) * (1 - q * q) * al;
        };
        puffs.forEach((p) => { p.sp.visible = false; });
        for (const A of actors) { const t0 = A.a.keys[0][0], [, x, y] = A.a.keys[0]; if (t0 > 0.05) { puff(x - 8, y + 4, t0 - 0.05, 0.7, true); puff(x + 9, y - 3, t0, 0.7, true); } }
        if (cl) {
          const at = cl.at || [], n = Math.floor((cl.t[1] - cl.t[0]) / 0.11);
          for (let k = 0; k < n && at.length; k++) {
            const born = cl.t[0] + k * 0.11; if (age < born || age > born + 0.7) continue;
            const c = at[k % at.length]; puff(c[0] + (rnd(k) - 0.5) * 50, c[1] + (rnd(k + 9) - 0.5) * 22, born, 0.7, false);
          }
        }
        if (border) {
          const bt = def.border.t ?? 0, q = ease((age - bt) / 0.9);
          border.path.heights((k) => this._surfY(border.px[k][0], border.px[k][1]) + 0.004);
          border.path.reveal(q); border.path.set(al * (0.75 + 0.25 * Math.sin(now * 4)), now);
          border.path.mesh.visible = age >= bt;
        }
      },
      dispose() { actors.forEach((A) => { A.mover.dispose(); A.trail?.path.dispose(); }); puffs.forEach((p) => p.m.dispose()); border?.path.dispose(); },
    };
  }

  // Хүрээ бүрт: идэвхтэй сум, зам, хот (this.els) бүрт ширээн дээр зам + арми/онгоц, тэмдэг үүсгэж/шинэчилж, алга болсныг устгана
  _update3D(now) {
    const cfg = this.content, show = !this.closing && this.k > 0.98;
    for (const g of this.rigs) {
      const u = g.userData; if (u.kind !== 'table') continue;
      for (const [k, A] of u.trackMap) {
        if (!show || A.content !== cfg || !this.els.has(k)) { A.group.removeFromParent(); A.dispose(); u.trackMap.delete(k); }
      }
      for (const [k, e] of show ? this.els : []) {   // (хуйлагдах үед доорх тэмдгүүдийг ч устгана)
        if ((e.kind !== 'arrow' && e.kind !== 'route' && e.kind !== 'battle') || now < e.t0) continue;
        const def = (e.kind === 'arrow' ? cfg.arrows : e.kind === 'route' ? cfg.routes : cfg.battles)?.[e.name]; if (!def) continue;
        let A = u.trackMap.get(k);
        if (!A) { A = e.kind === 'battle' ? this._makeBattle3D(u, def) : this._makeTrack3D(u, def, e.kind); A.content = cfg; u.arrows.add(A.group); u.trackMap.set(k, A); }
        A.set(now - e.t0, this._alpha(e, now), now);
      }
      // Хот, улсын тэмдэглэгээ (ring = нийслэл/улс, pulse = хот): дээрээс буун үсэрч тогтох 3D тэмдэг (pin).
      // Нэг цэгт нэг тэмдэг; нэг зураг авалтад олон хот бол 0.08 сек зайтай дараалан буна.
      const want = new Map(); let k = 0;
      for (const e of this.els.values()) {
        if ((e.kind !== 'ring' && e.kind !== 'pulse') || !cfg.points?.[e.name]) continue;
        const w = want.get(e.name);
        if (!w) want.set(e.name, { e, big: e.kind === 'ring', stagger: e.kind === 'pulse' ? 0.08 * k++ : 0 });
        else { if (w.e.out != null && e.out == null) w.e = e; if (e.kind === 'ring') w.big = true; }   // идэвхтэйг нь дагана
      }
      for (const [name, P] of u.pinMap) {
        if (!show || P.content !== cfg || !want.has(name)) { P.group.removeFromParent(); P.dispose(); u.pinMap.delete(name); }
      }
      // нэрс: зураг бүрэн задарч, товгор боссон үед гарч ирнэ
      if (u.names) { const o = show ? Math.pow(this.hTerrain ?? 1, 4) : 0; u.names.material.opacity = o; u.names.visible = o > 0.01; }
      // шошго, туг
      for (const [k, L] of u.labelMap) {
        if (!show || L.content !== cfg || !this.els.has(k)) { L.mesh.removeFromParent(); L.dispose(); u.labelMap.delete(k); }
      }
      if (show) for (const [k, e] of this.els) {
        if ((e.kind !== 'label' && e.kind !== 'banner') || now < e.t0) continue;
        const def = e.kind === 'label' ? cfg.labels?.[e.name] : { text: e.name, color: '#b71c1c' };
        if (!def) continue;
        let L = u.labelMap.get(k);
        if (!L) { L = this._makeLabel3D(u, e, def, e.kind === 'banner'); L.content = cfg; u.labels.add(L.mesh); u.labelMap.set(k, L); }
        const al = this._alpha(e, now); L.mesh.material.opacity = al; L.mesh.position.y = L.baseY + (1 - al) * 0.015;
      }
      if (!show) continue;
      for (const [name, w] of want) {
        const age = now - w.e.t0 - (u.pinMap.get(name)?.stagger ?? w.stagger);
        if (age < 0 && !u.pinMap.has(name)) continue;
        let P = u.pinMap.get(name);
        if (!P) { P = this._makePin(u, cfg.points[name], w.big); P.content = cfg; P.stagger = w.stagger; u.pins.add(P.group); u.pinMap.set(name, P); }
        P.set(Math.max(0, age), w.e.out != null ? this._alpha(w.e, now) : 1);
      }
    }
  }

  // Газрын зургийн тэмдэг (pin): улаан дусал хэлбэр, урд талдаа цагаан (нийслэл бол алтан) цэгтэй; 0.7 сек-д 28 см
  // өндрөөс унаж үсрэн тогтоод, аажуу хөвнө. Газар дээр нь сүүдэр, 2D долгион/тойрог хэвээр.
  _makePin(u, pt, big) {
    const S = big ? 1.25 : 1, P = this._tablePt(u, ...pt);
    const prof = [[0, 0], [0.004, 0.008], [0.01, 0.025], [0.016, 0.045], [0.021, 0.062], [0.022, 0.072], [0.019, 0.084], [0.012, 0.093], [0, 0.096]]
      .map(([x, y]) => new THREE.Vector2(x * S, y * S));
    const mat = new THREE.MeshStandardMaterial({ color: 0xd32f2f, emissive: 0xd32f2f, emissiveIntensity: 0.25, roughness: 0.35, transparent: true });
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), mat); body.castShadow = true;
    const dotM = new THREE.MeshStandardMaterial({ color: big ? 0xffd54f : 0xffffff, emissive: big ? 0xb8860b : 0x666666, roughness: 0.3, transparent: true });
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0085 * S, 16, 12), dotM); dot.position.set(0, 0.072 * S, 0.016 * S);
    const group = new THREE.Group(); group.add(body, dot);
    const base = P.y - 0.014;
    return {
      group,
      set(age, al) {
        const d = Math.min(1, age / 0.7);
        group.position.set(P.x, base + (1 - easeOutBounce(d)) * 0.28 + (d >= 1 ? 0.004 * Math.sin((age - 0.7) * 2.4) : 0), P.z);
        group.scale.setScalar(Math.max(0.001, Math.min(1, 0.25 + age / 0.25) * al));
        mat.opacity = dotM.opacity = Math.min(1, age / 0.15) * al;
      },
      dispose() { body.geometry.dispose(); dot.geometry.dispose(); mat.dispose(); dotM.dispose(); },
    };
  }

  _createBoard() {
    const { W, top } = this, z = 0;
    const g = new THREE.Group(); g.name = 'MapBoard'; g.position.set(this.bx, 0, this.z);   // дүрээс баруун тийш (x), хойш (z)
    const lac = new THREE.MeshStandardMaterial({ color: 0x7a1e14, roughness: 0.45, metalness: 0.05 });   // улаан лак
    const wood = new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.6 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a843, roughness: 0.3, metalness: 0.7 });
    const silk = new THREE.MeshStandardMaterial({ color: 0x1f3557, roughness: 0.85, side: THREE.DoubleSide });
    const px = W / 2 + 0.14, ph = top + 0.22;
    for (const s of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, ph, 16), lac); pole.position.set(s * px, ph / 2, z);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.55), lac); foot.position.set(s * px, 0.025, z);
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), gold); fin.position.set(s * px, ph + 0.03, z);
      g.add(pole, foot, fin);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2 * px, 12), lac);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, top + 0.16, z); g.add(bar);
    for (const s of [-0.35, 0.35]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), gold); cord.position.set(s * W, top + 0.08, z); g.add(cord);
    }
    const rod = () => {
      const r = new THREE.Group();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, W + 0.1, 16), wood); c.rotation.z = Math.PI / 2; r.add(c);
      for (const s of [-1, 1]) {
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 16), gold); k.rotation.z = Math.PI / 2; k.position.x = s * (W / 2 + 0.075); r.add(k);
      }
      return r;
    };
    const topRod = rod(); topRod.position.set(0, top, z); g.add(topRod);
    const bottom = rod(); g.add(bottom);
    const mount = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.08, 1).translate(0, -0.5, 0), silk); mount.position.set(0, top, z); g.add(mount);
    const map = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }));
    map.position.set(0, top - 0.05, z + 0.003); g.add(map);
    g.traverse((o) => { if (o.isMesh && o !== map && o !== mount) o.castShadow = true; });
    g.userData = { kind: 'board', map, mount, bottom };
    return g;
  }

  _applyRig(g, k) {
    const u = g.userData, kk = Math.max(0.002, k);
    if (u.kind === 'table') {
      const z0 = -u.D / 2 - this.tD / 2;   // зургийн арын ирмэг (хавтангийн голд багтаасан)
      if (u.floor) {   // шалан дээр: бүтэн зураг шалны доороос ургаж гарна (k = 0 бол уулын оройгоос ч доор)
        u.map.scale.set(this.tW, 1, this.tD); u.map.position.set(0, 0.004 - (1 - k) * (this.table.relief + 0.03), z0);
        u.roller.visible = false;
        return;
      }
      u.map.scale.set(this.tW, 1, this.tD * kk); u.map.position.set(0, 0.004, z0);
      u.roller.scale.x = this.tW + 0.04; u.roller.children.slice(1).forEach((c) => { c.scale.y = 1 / (this.tW + 0.04); });   // бариулын хэмжээ хэвээр
      u.roller.position.set(0, 0.03, z0 + this.tD * kk + 0.03 * (1 - kk));
      u.roller.visible = kk < 0.995;
      return;
    }
    u.map.scale.set(this.Wm, this.Hm * kk, 1);
    u.mount.scale.y = this.Hm * kk + 0.1;
    u.bottom.position.set(0, this.top - 0.1 - this.Hm * kk, 0);
  }
  _setK(k) {
    this.k = k;
    const e = ease(k), kk = Math.max(0.002, e);
    this.rigs.forEach((g) => this._applyRig(g, e));
    this.tex.repeat.set(1, kk); this.tex.offset.set(0, 1 - kk);
    const tk = this._floorOn() ? 1 : kk;   // шалан дээр зураг задрахгүй (бүтнээрээ өснө)
    this.htex.repeat.set(1, tk); this.htex.offset.set(0, 1 - tk);
    if (this.btex) { this.btex.repeat.set(1, tk); this.btex.offset.set(0, 1 - tk); }   // давхарга дэвсгэрийн UV-ээр уншигдана
  }

  // ---------- Зураг авалт ----------
  setShot(shot, key) {
    if (key === this.shotKey) return;
    this.shotKey = key;
    const now = performance.now() / 1000;
    shot = shot || {};
    const v = shot.view;
    if (v === 'full') this.target = { x: this.IW / 2, y: this.IH / 2, z: 1 };
    else if (v) this.target = { x: v[0], y: v[1], z: v[2] ?? 1 };
    this.follow = shot.follow || null;
    const want = new Map();
    const add = (kind, list) => (list || []).forEach((s) => {
      const [name, d] = String(s).split('@');
      want.set(kind + ':' + name, { kind, name, delay: Number(d) || 0 });
    });
    add('dim', shot.dim); add('glow', shot.glow); add('route', shot.routes); add('arrow', shot.arrows); add('battle', shot.battles);
    add('ring', shot.rings); add('pulse', shot.pulse); add('label', shot.labels);
    if (shot.banner) want.set('banner:' + shot.banner, { kind: 'banner', name: shot.banner, delay: 0.3 });
    for (const [k, e] of this.els) {
      if (!want.has(k)) { if (e.out == null) e.out = now; } else e.out = null;
    }
    for (const [k, w] of want) if (!this.els.has(k)) this.els.set(k, { ...w, t0: now + w.delay, out: null });
  }

  // dt: секунд; sel: { shot, key, content, down }; playing: хичээл тоглож байгаа эсэх.
  // sel.down (хичээл дуусах эсвэл эхэнд нь буцах үед, index.html boardShot): зураг 1.2 сек-д шалан доош буцаж орно.
  update(dt, sel, playing) {
    if (!this.cfg || !this.img || !this.rigs.size) return;
    const now = performance.now() / 1000;
    this._updateClip();
    if (sel?.down && this.open) { this.open = false; this._downT = now; this._downK = this.k; }
    if (sel?.content) this.switchTo(sel.content);
    if (this.closing) {   // хуйлж байна (1 сек), дуусмагц шинэ зураг тавьж дахин задална
      const c = this.closing;
      this._setK(Math.max(0, c.k0 * (1 - (now - c.t0) / 1.0)));
      if (this.k <= 0 && !c.busy) {
        c.busy = true;
        this._setContent(c.next).then(() => { if (this.closing === c) { this.closing = null; this._openT = performance.now() / 1000; } });
      }
      if (now - this._drawn >= 1 / 30) this.draw(now);
      if (this.table) this._update3D(now);
      return;
    }
    if (playing && !sel?.down && !this.open) { this.open = true; this._openT = now - this.k * 1.8; }   // доош орж байсан бол тэр өндрөөс
    if (this.open && this.k < 1) this._setK(Math.min(1, (now - this._openT) / 1.8));   // бодит цагаар (удаан төхөөрөмжид ч 1.8 сек)
    else if (!this.open && this.k > 0 && this._downT != null) this._setK(Math.max(0, this._downK * (1 - (now - this._downT) / 1.2)));
    if (sel) this.setShot(sel.shot, sel.key);
    if (this.table) this._update3D(now);
    if (now - this._drawn < 1 / 30) return;   // 30 fps хангалттай
    this.draw(now);
  }

  _alpha(e, now, fadeIn = 0.5) {
    if (now < e.t0) return 0;
    let a = ease((now - e.t0) / fadeIn);
    if (e.out != null) a *= 1 - ease((now - e.out) / 0.45);
    return a;
  }

  // Сум: from -> to нумарсан (квадрат Безье), p (0..1) хүртэл зурсан цэгүүд. Нум дээш (хойд зүг) рүү, босоо сум бол
  // зүүн зүг рүү тэвэрнэ; def.bend = нумын хэмжээ (уртын хувь, анхдагч 0.3, сөрөг бол нөгөө тал руу, 0 = шулуун)
  _arc(def, p) {
    const [x0, y0] = def.from, [x1, y1] = def.to, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    let nx = dy / L, ny = -dx / L;
    if (ny > 0 || (Math.abs(ny) < 1e-3 && nx < 0)) { nx = -nx; ny = -ny; }
    const bend = def.bend ?? 0.3, b = Math.sign(bend) * Math.min(Math.abs(bend) * L, 220);
    const cx = (x0 + x1) / 2 + nx * b, cy = (y0 + y1) / 2 + ny * b;
    const n = Math.max(2, Math.ceil(32 * p)), out = [];
    for (let i = 0; i <= n; i++) {
      const t = (p * i) / n, u = 1 - t;
      out.push([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1]);
    }
    return out;
  }

  _routeTip(def, p) {   // замын p (0..1) хэсгийн үзүүр (газрын зургийн px) ба тэр хүртэлх цэгүүд
    const pts = def.path, seg = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); total += l; }
    let left = total * p; const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      if (left >= seg[i - 1]) { out.push(pts[i]); left -= seg[i - 1]; continue; }
      const f = left / seg[i - 1];
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
      break;
    }
    return out;
  }

  draw(now, force) {
    const { img, IW, IH } = this, cfg = this.content;
    if (!img) return;
    const dt = Math.min(0.5, now - (this._drawn || now)); this._drawn = now;
    // дагах зам: зурж буй үзүүр рүү харагдацыг шилжүүлнэ (босоо самбарт; ширээн дээрх зураг үргэлж бүтэн, тогтмол)
    if (this.follow) {
      const e = this.els.get('route:' + this.follow), def = cfg.routes?.[this.follow];
      if (e && def && now >= e.t0) {
        const p = (now - e.t0) / (def.dur || 4);
        if (p < 1) { const tip = this._routeTip(def, ease(p)).at(-1); this.target.x = tip[0]; this.target.y = tip[1]; }
        else {   // зурж дуусмагц замыг бүхэлд нь харуулахаар жижигрүүлнэ
          const xs = def.path.map((q) => q[0]), ys = def.path.map((q) => q[1]);
          const bw = Math.max(...xs) - Math.min(...xs) + 160, bh = Math.max(...ys) - Math.min(...ys) + 160;
          this.target = { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 + bh * (FOCUS_Y - 0.5),
            z: clamp(Math.min(IW / bw, IH / bh), 1, 3) };
          this.follow = null;
        }
      }
    }
    const c = this.cur, t = this.target, a = force ? 1 : 1 - Math.exp(-dt / (this.follow ? 0.35 : 0.7));
    c.x += (t.x - c.x) * a; c.y += (t.y - c.y) * a; c.z = Math.exp(Math.log(c.z) + (Math.log(t.z) - Math.log(c.z)) * a);
    for (const [k, e] of this.els) if (e.out != null && now - e.out > 0.5) this.els.delete(k);
    if (!this.hideBoard) {
      const sw = IW / c.z, sh = IH / c.z;
      this._paint(this.ctx, this.canvas, clamp(c.x - sw / 2, 0, IW - sw), clamp(c.y - sh * FOCUS_Y, 0, IH - sh), sw, sh, c.z, now);
      this.tex.needsUpdate = true;
    }
    if (this.table) {
      const rects = [];
      const n = this._paint(this.tctx, this.tcanvas, 0, 0, IW, IH, 1, now, { noArrows: true, noRoutes: true, noLabels: true, rects, overlay: true });
      if (n || !this._ovEmpty) this.ttex.needsUpdate = true;   // хоосон хэвээр бол GPU-д дахин ачаалахгүй
      this._ovEmpty = !n;
      this._drawHeights(dt, rects);
    }
  }

  // Газрын зургийн (sx, sy, sw, sh) хэсгийг canvas руу зурж, дээр нь одоогийн элементүүдийг (бүс, хот, сум, зам, шошго) зурна
  // opts.noArrows / noRoutes: сум, замыг зурахгүй (ширээн дээр 3D-ээр); opts.rects: шошго, тугны хүрээг цуглуулна (доорх товгорыг тэгшлэх)
  _paint(ctx, cv, sx, sy, sw, sh, z, now, opts = {}) {
    const { img } = this, cfg = this.content, CWc = cv.width, CH = cv.height, s = CWc / sw;
    const P = (p) => [(p[0] - sx) * s, (p[1] - sy) * s];
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setLineDash([]);
    let drawn = 0;
    if (opts.overlay) ctx.clearRect(0, 0, CWc, CH);   // ширээ: дэвсгэр тусдаа текстур, энд зөвхөн тунгалаг давхарга
    else ctx.drawImage(opts.base || img, sx, sy, sw, sh, 0, 0, CWc, CH);
    const order = ['dim', 'glow', 'route', 'arrow', 'ring', 'pulse', 'label', 'banner'];
    const els = [...this.els.values()].sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind));
    for (const e of els) {
      if ((opts.noArrows && e.kind === 'arrow') || (opts.noRoutes && e.kind === 'route')) continue;
      if (opts.noLabels && (e.kind === 'label' || e.kind === 'banner')) continue;
      const al = this._alpha(e, now);
      if (al <= 0) continue;
      const age = now - e.t0; drawn++;
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setLineDash([]);
      if (e.kind === 'glow' || e.kind === 'dim') {
        const R = this.regions[e.name]; if (!R) continue;
        if (e.kind === 'glow') {   // аажим гэрэлтэж, зөөлөн лугшина
          const amp = ease(age / 2) * (0.75 + 0.25 * Math.sin(age * 2.4)) * (e.out != null ? al : 1);
          if (!opts.overlay) ctx.globalCompositeOperation = 'screen';   // давхаргад: цайвар өнгөөр хучиж гэрэлтүүлнэ
          ctx.globalAlpha = (opts.overlay ? 0.27 : 0.7) * amp; ctx.drawImage(R.glow, sx / 4, sy / 4, sw / 4, sh / 4, 0, 0, CWc, CH);
          ctx.globalAlpha = (opts.overlay ? 0.17 : 0.35) * amp; ctx.drawImage(R.mask, sx, sy, sw, sh, 0, 0, CWc, CH);
        } else {
          ctx.globalAlpha = 0.72 * ease(age / 2.5) * (e.out != null ? al : 1); ctx.drawImage(R.mask, sx, sy, sw, sh, 0, 0, CWc, CH);
        }
      } else if (e.kind === 'ring' || e.kind === 'pulse') {
        const pt = cfg.points?.[e.name]; if (!pt) continue;
        const [x, y] = P(pt);
        if (e.kind === 'ring') {   // нийслэлийн тойрог анивчина
          const r = 18 + 9 * z, blink = 0.5 + 0.5 * (0.5 + 0.5 * Math.cos(age * Math.PI * 2 * 1.1));
          ctx.globalAlpha = al * blink;
          ctx.lineWidth = 11; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.lineWidth = 7; ctx.strokeStyle = '#d32f2f'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
        } else {                   // хотын цэгээс долгион тарна
          for (const ph0 of [0, 0.5]) {
            const ph = (age * 0.8 + ph0) % 1;
            ctx.globalAlpha = al * (1 - ph); ctx.lineWidth = 4; ctx.strokeStyle = '#e53935';
            ctx.beginPath(); ctx.arc(x, y, 6 + (22 + 8 * z) * ph, 0, Math.PI * 2); ctx.stroke();
          }
          ctx.globalAlpha = al; ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.arc(x, y, 5 + 1.5 * z, 0, Math.PI * 2); ctx.fill();
        }
      } else if (e.kind === 'arrow' || e.kind === 'route') {
        const def = (e.kind === 'arrow' ? cfg.arrows : cfg.routes)?.[e.name]; if (!def) continue;
        const p = ease(age / (def.dur || (e.kind === 'arrow' ? ARROW_DUR : 4)));
        const pts = (e.kind === 'arrow' ? this._arc(def, p) : this._routeTip(def, p)).map(P);
        ctx.globalAlpha = al; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        if (def.dash) ctx.setLineDash([20, 14]);
        for (const [w, col] of [[14, 'rgba(255,255,255,.8)'], [8, def.color]]) {
          ctx.lineWidth = w; ctx.strokeStyle = col; ctx.beginPath();
          pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
        }
        ctx.setLineDash([]);
        if (pts.length >= 2 && p > 0.03 && !def.noHead) {   // сумны үзүүр
          const [x1, y1] = pts.at(-2), [x2, y2] = pts.at(-1), ang = Math.atan2(y2 - y1, x2 - x1), L = 30;
          ctx.fillStyle = def.color; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(x2 + Math.cos(ang) * 8, y2 + Math.sin(ang) * 8);
          ctx.lineTo(x2 - Math.cos(ang - 0.45) * L, y2 - Math.sin(ang - 0.45) * L);
          ctx.lineTo(x2 - Math.cos(ang + 0.45) * L, y2 - Math.sin(ang + 0.45) * L); ctx.closePath(); ctx.stroke(); ctx.fill();
        }
      } else if (e.kind === 'label' || e.kind === 'banner') {
        const def = e.kind === 'label' ? cfg.labels?.[e.name] : { text: e.name, color: '#b71c1c' };
        if (!def) continue;
        const big = e.kind === 'banner', fs = big ? 46 : def.size || 38;   // утсан дээр уншигдахаар том
        ctx.font = `bold ${fs}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        const tw = ctx.measureText(def.text).width, bw = tw + 30, bh = fs + 20;
        let [x, y] = big ? [CWc / 2, 14 + bh / 2] : P(def.at);
        x = clamp(x, bw / 2 + 8, CWc - bw / 2 - 8); y = clamp(y, bh / 2 + 8, CH - bh / 2 - 8) + (1 - al) * 10;
        opts.rects?.push({ x0: x - bw / 2, y0: y - bh / 2, x1: x + bw / 2, y1: y + bh / 2, al });
        ctx.globalAlpha = al;
        ctx.fillStyle = big ? 'rgba(255,248,232,.95)' : 'rgba(255,255,255,.93)';
        ctx.strokeStyle = def.color; ctx.lineWidth = big ? 4 : 3;
        ctx.beginPath(); ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, 10); ctx.fill(); ctx.stroke();
        ctx.fillStyle = def.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(def.text, x, y + 1);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    return drawn;
  }

  // Ширээний товгор (бүтэн зураг, тогтмол): газрын бодит өндөр (content.height) байвал түүгээр, гэрэлтэж буй улс бага зэрэг
  // дээш өргөгдөнө; өндрийн зураггүй бол бүс бүр товойно. Зураг солигдох/хуйлагдах үед товгор доошилно.
  _drawHeights(dt, rects) {
    const h = this.hctx, HW = this.hcanvas.width, HH = this.hcanvas.height, open = this.closing ? 0 : 1;
    const active = (kind, name) => { for (const e of this.els.values()) if (e.kind === kind && e.name === name && e.out == null) return true; return false; };
    const a = 1 - Math.exp(-dt / 0.45);
    h.globalCompositeOperation = 'source-over'; h.globalAlpha = 1; h.fillStyle = '#000'; h.fillRect(0, 0, HW, HH);
    if (this.himg) {
      this.hTerrain += (open - this.hTerrain) * (1 - Math.exp(-dt / 0.7));
      h.globalAlpha = this.hTerrain; h.drawImage(this.himg, 0, 0, HW, HH);
    }
    h.globalCompositeOperation = this.himg ? 'lighter' : 'lighten';
    for (const [name, R] of Object.entries(this.regions || {})) {
      if (/Dim$/.test(name) || !R.height) continue;
      const target = open * (this.himg ? (active('glow', name) ? 0.08 : 0)
        : (active('glow', name) ? 1 : active('dim', name + 'Dim') ? 0.15 : 0.4));
      const v = (this.hLevel[name] ?? 0) + (target - (this.hLevel[name] ?? 0)) * a;
      this.hLevel[name] = v;
      if (v < 0.005) continue;
      h.globalAlpha = v; h.drawImage(R.height, 0, 0, R.height.width, R.height.height, 0, 0, HW, HH);
    }
    h.globalAlpha = 1; h.globalCompositeOperation = 'source-over';
    // хичээлийн шошго, туг: доорх товгорыг хүрээн доторх хамгийн өндөр цэгийн түвшинд тэгшилнэ (бичиг долгионтохгүй)
    const kx = HW / this.tcanvas.width, ky = HH / this.tcanvas.height;
    for (const r of rects || []) {
      const x0 = Math.max(0, Math.floor(r.x0 * kx) - 1), y0 = Math.max(0, Math.floor(r.y0 * ky) - 1);
      const x1 = Math.min(HW, Math.ceil(r.x1 * kx) + 1), y1 = Math.min(HH, Math.ceil(r.y1 * ky) + 1);
      if (x1 <= x0 || y1 <= y0) continue;
      const d = h.getImageData(x0, y0, x1 - x0, y1 - y0).data; let m = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > m) m = d[i];
      h.fillStyle = `rgb(${m},${m},${m})`;
      for (let i = 4; i >= 1; i--) { h.globalAlpha = r.al * (1 - i / 5); h.fillRect(x0 - i, y0 - i, x1 - x0 + 2 * i, y1 - y0 + 2 * i); }   // ирмэг нь налуу (хана биш)
      h.globalAlpha = r.al; h.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    h.globalAlpha = 1;
    this.htex.needsUpdate = true;
  }
}
