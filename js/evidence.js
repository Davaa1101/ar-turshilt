// Түүхэн баримтын самбар (lesson.evidence): дүрүүдийн ард, хуучин босоо газрын зургийн самбартай ижил хуйлмал.
// Ярианд дурдагдаж буй зүйлийн (хүн бол хөрөг, хот бол туурь, эд зүйл бол олдвор) гэрэл зураг, нэр, он, хаана байгаа,
// товч тайлбар, зургийн эх сурвалжийг харуулна.
// Анх задрахдаа (1.1 сек) дээрээс доош задарна. Нээлттэй үед карт солигдохдоо 0.45 сек-д уусаж солигдоно (хоёр canvas).
// Карт бүр дор хаяж MIN_OPEN сек харагдана; бичлэг үсэрвэл хүлээлгүйгээр шууд солино.
//   lesson.evidence = { board: { x, z, width, height, top }, items: { key: { img, title, date, place, text, credit } } }
//   segment.evidence = "key" эсвэл өгүүлбэр бүрт ["key", "", ...] ("" = өмнөхийг үлдээнэ)
import * as THREE from 'three';

const CW = 2048;
const UNROLL = 1.1, FADE = 0.45, MIN_OPEN = 4;   // сек
const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", sans-serif';
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

export class EvidenceBoard {
  constructor() {
    this.canvases = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = CW; c.height = 1400; return c; });
    this.texes = this.canvases.map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
    this.front = 0;   // одоо харагдаж буй canvas
    this.rigs = new Set();
    this.cfg = null; this._cache = new Map();
    this.k = 0; this.shown = null; this.want = null; this.phase = 'idle'; this.t0 = 0; this.fade = 0;
  }

  load(cfg) {
    if (this.cfg === cfg) return;
    this.cfg = cfg;
    const b = cfg.board || {};
    this.W = b.width || 2.2; this.H = b.height || 1.5; this.top = b.top ?? 2.45; this.x = b.x ?? 1.65; this.z = b.z ?? -0.45;
    this.canvases.forEach((c, i) => { c.height = Math.round(CW * this.H / this.W); this.texes[i].dispose(); });
    this.k = 0; this.shown = null; this.want = null; this.phase = 'idle'; this.fade = 0;
    this._setK(0);
  }

  preload(key) {
    const it = this.cfg?.items?.[key];
    if (!it) return Promise.resolve(null);
    if (!this._cache.has(key)) this._cache.set(key, loadImage(it.img).catch(() => null));
    return this._cache.get(key);
  }

  // ---------- 3D ----------
  createRig() {
    const { W, top } = this;
    const g = new THREE.Group(); g.name = 'EvidenceBoard'; g.position.set(this.x, 0, this.z);
    const lac = new THREE.MeshStandardMaterial({ color: 0x7a1e14, roughness: 0.45, metalness: 0.05 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.6 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a843, roughness: 0.3, metalness: 0.7 });
    const silk = new THREE.MeshStandardMaterial({ color: 0x1f3557, roughness: 0.85, side: THREE.DoubleSide });
    const px = W / 2 + 0.14, ph = top + 0.22;
    for (const s of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, ph, 16), lac); pole.position.set(s * px, ph / 2, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.55), lac); foot.position.set(s * px, 0.025, 0);
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), gold); fin.position.set(s * px, ph + 0.03, 0);
      g.add(pole, foot, fin);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2 * px, 12), lac);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, top + 0.16, 0); g.add(bar);
    for (const s of [-0.35, 0.35]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), gold); cord.position.set(s * W, top + 0.08, 0); g.add(cord);
    }
    const rod = () => {
      const r = new THREE.Group();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, W + 0.1, 16), wood); c.rotation.z = Math.PI / 2; r.add(c);
      for (const s of [-1, 1]) {
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 16), gold); k.rotation.z = Math.PI / 2; k.position.x = s * (W / 2 + 0.075); r.add(k);
      }
      return r;
    };
    const topRod = rod(); topRod.position.set(0, top, 0); g.add(topRod);
    const bottom = rod(); g.add(bottom);
    const mount = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.08, 1).translate(0, -0.5, 0), silk); mount.position.set(0, top, 0); g.add(mount);
    // хоёр карт давхар: урдах нь (front) харагдана, шинэ нь дээр нь уусаж гарна
    const cards = this.texes.map((t) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, transparent: true }));
      m.position.set(0, top - 0.05, 0.003); g.add(m); return m;
    });
    g.traverse((o) => { if (o.isMesh && !cards.includes(o) && o !== mount) o.castShadow = true; });
    g.userData = { cards, mount, bottom };
    this.rigs.add(g); this._apply(g, ease(this.k));
    return g;
  }
  removeRig(g) { this.rigs.delete(g); g.removeFromParent(); }

  _apply(g, k) {
    const u = g.userData, kk = Math.max(0.002, k), back = 1 - this.front;
    u.cards.forEach((c, i) => {
      c.scale.set(this.W, this.H * kk, 1);
      const a = i === this.front ? 1 : this.fade;
      c.material.opacity = a; c.visible = k > 0.003 && a > 0.001;
      c.position.z = i === back ? 0.0045 : 0.003;   // уусаж гарч буй нь урд талд
    });
    u.mount.scale.y = this.H * kk + 0.1;
    u.bottom.position.set(0, this.top - 0.1 - this.H * kk, 0);
  }
  _setK(k) {
    this.k = k;
    const e = ease(k), kk = Math.max(0.002, e);
    this.rigs.forEach((g) => this._apply(g, e));
    this.texes.forEach((t) => { t.repeat.set(1, kk); t.offset.set(0, 1 - kk); });   // зураг дээрээс доош задарна (шахагдахгүй)
  }
  _drawTo(i, it, img) {
    this.canvas = this.canvases[i]; this.ctx = this.canvas.getContext('2d'); this.tex = this.texes[i];
    this._draw(it, img);
  }

  // key: одоо харуулах баримт (null = өмнөхийг үлдээнэ)
  // t: бичлэгийн цаг (сек) — гэнэт үсэрвэл (⏭, багшийн хуудаснаас тааруулах) хүлээлгүйгээр шууд солино
  update(dt, key, t) {
    if (!this.cfg || !this.rigs.size) return;
    const now = performance.now() / 1000;
    if (t != null && this.lastT != null && Math.abs(t - this.lastT - dt) > 1.5) { this.openedAt = -1e9; this.seekAt = now; }
    this.lastT = t;
    if (key && this.cfg.items?.[key] && key !== this.want) { this.want = key; this.preload(key); }
    const ready = this.want && this.want !== this.shown;
    if (ready && this.phase === 'idle') {   // анх: шинэ картыг зураад задална
      this.phase = 'loading';
      const want = this.want;
      this.preload(want).then((img) => {
        this._drawTo(this.front, this.cfg.items[want], img); this.shown = want;
        this.phase = 'opening'; this.t0 = performance.now() / 1000;
      });
    } else if (ready && this.phase === 'open' && now - this.openedAt >= MIN_OPEN) {   // нээлттэй: уусгаж солино
      this.phase = 'loading';
      const want = this.want;
      this.preload(want).then((img) => {
        this._drawTo(1 - this.front, this.cfg.items[want], img); this.shown = want;
        this.phase = 'fading'; this.t0 = performance.now() / 1000; this.fade = 0;
      });
    }
    if (this.phase === 'opening') {
      this._setK(Math.min(1, (now - this.t0) / UNROLL));
      if (this.k >= 1) this._opened(now);
    } else if (this.phase === 'fading') {
      this.fade = ease(Math.min(1, (now - this.t0) / FADE));
      this.rigs.forEach((g) => this._apply(g, 1));
      if (this.fade >= 1) { this.front = 1 - this.front; this.fade = 0; this.rigs.forEach((g) => this._apply(g, 1)); this._opened(now); }
    }
  }
  // үсрэлтийн дараах эхний карт хуучирсан байж болох тул хүлээлгэхгүй
  _opened(now) { this.phase = 'open'; this.openedAt = now - (this.seekAt ?? -1e9) < 4 ? -1e9 : now; }

  // ---------- Карт зурах: зүүн талд гэрэл зураг, баруун талд нэр, он, хаана, тайлбар; доор эх сурвалж ----------
  _draw(it, img) {
    const c = this.canvas, x = this.ctx, Wc = c.width, Hc = c.height;
    // хуучин цаас
    const bg = x.createLinearGradient(0, 0, 0, Hc); bg.addColorStop(0, '#f3e8cf'); bg.addColorStop(1, '#e6d5b0');
    x.fillStyle = bg; x.fillRect(0, 0, Wc, Hc);
    x.strokeStyle = '#8a2a18'; x.lineWidth = 10; x.strokeRect(22, 22, Wc - 44, Hc - 44);
    x.strokeStyle = '#b8894a'; x.lineWidth = 3; x.strokeRect(40, 40, Wc - 80, Hc - 80);
    const pad = 80, creditH = 70;
    // зураг: өндөр/босоо зургийг нарийн, өргөнийг илүү зайтай
    const ar = img ? img.naturalWidth / img.naturalHeight : 1.4;
    const ph = Hc - 2 * pad - creditH, pw = Math.min(Wc * 0.5, Math.max(Wc * 0.3, ph * ar));
    let iw = pw, ih = pw / ar; if (ih > ph) { ih = ph; iw = ph * ar; }
    const ix = pad + (pw - iw) / 2, iy = pad + (ph - ih) / 2;
    if (img) {
      x.save(); x.shadowColor = 'rgba(40,20,5,0.45)'; x.shadowBlur = 24; x.shadowOffsetY = 8;
      x.fillStyle = '#fff'; x.fillRect(ix - 12, iy - 12, iw + 24, ih + 24); x.restore();
      x.drawImage(img, ix, iy, iw, ih);
    } else {
      x.fillStyle = '#d8c7a2'; x.fillRect(ix, iy, iw, ih);
    }
    // текст
    const tx = pad + pw + 64, tw = Wc - tx - pad, yMax = Hc - pad - creditH;
    x.textBaseline = 'top'; x.textAlign = 'left';
    // багтахгүй бол үсгийг 6 %-иар багасгаж дахин оролдоно (эхлээд зурахгүйгээр хэмжинэ)
    let s = 1;
    for (; s > 0.7; s -= 0.06) if (this._text(it, tx, tw, pad, yMax, s, false)) break;
    this._text(it, tx, tw, pad, yMax, s, true);
    // эх сурвалж
    x.fillStyle = '#6d5a43'; x.font = `32px ${FONT}`; x.textBaseline = 'bottom';
    let cr = 'Зураг: ' + (it.credit || 'Wikimedia Commons');
    while (x.measureText(cr).width > Wc - 2 * pad && cr.length > 10) cr = cr.slice(0, -2);
    x.fillText(cr, pad, Hc - 52);
    this.tex.needsUpdate = true;
  }
  // Баруун талын бичвэр (s = үсгийн хэмжээний харьцаа). draw = false бол зөвхөн хэмжиж, багтсан эсэхийг буцаана.
  _text(it, tx, tw, y, yMax, s, draw) {
    const x = this.ctx, px = (v) => Math.round(v * s);
    this.truncated = false;
    if (draw) { x.fillStyle = '#8a2a18'; x.font = `bold ${px(46)}px ${FONT}`; x.fillText('ТҮҮХЭН БАРИМТ', tx, y + 6); }
    y += 6 + px(76);
    if (draw) x.fillStyle = '#24160a';
    y = this._wrap(it.title || '', tx, y, tw, `bold ${px(96)}px ${FONT}`, px(108), 3, draw) + px(16);
    if (it.date || it.place) {
      if (draw) x.fillStyle = '#7a4a1c';
      y = this._wrap([it.date, it.place].filter(Boolean).join(' · '), tx, y, tw, `600 ${px(54)}px ${FONT}`, px(66), 3, draw) + px(26);
    }
    if (draw) x.fillStyle = '#2e2216';
    const lh = px(76);
    y = this._wrap(it.text || '', tx, y, tw, `${px(58)}px ${FONT}`, lh, Math.max(1, Math.floor((yMax - y) / lh)), draw);
    return !this.truncated && y <= yMax + 2;
  }
  _wrap(text, tx, y, tw, font, lh, maxLines, draw = true) {
    const x = this.ctx; x.font = font;
    const words = String(text).split(/\s+/); let line = '', n = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (x.measureText(test).width > tw && line) {
        if (++n >= maxLines) { if (draw) x.fillText(line + '…', tx, y); this.truncated = true; return y + lh; }   // багтаагүй
        if (draw) x.fillText(line, tx, y);
        y += lh; line = words[i];
      } else line = test;
    }
    if (line) { if (draw) x.fillText(line, tx, y); y += lh; }
    return y;
  }
}
