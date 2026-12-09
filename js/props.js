// Дүрийн хажуугийн үзмэр: эд зүйл бүр (луужин, хэвлэх үсэг ...) өөрийн жижиг тавцан дээр үргэлж харагдаж, аажуу эргэнэ.
// Урд талын хавтан дээр нэр, тайлбар нь. Хүүхдүүд эргүүлж үзнэ: дэлгэц дээр хуруугаар чирэх (index.html), Quest-д
// удирдлагаар зааж гохоо дарсаар гараа хажуу тийш хөдөлгөх (js/hmd.js). Ярианд дурдагдаж буй эд зүйл тодорч, үсэрнэ.
//
// lesson.props = { display: [{ item, x, z, height, radius }], items: { key: { model, name, note, scale } } }
// segment.props = ["", "compass", ...]   өгүүлбэр бүрт тодруулах эд зүйл (хоосон = юу ч үгүй), эсвэл нэг түлхүүр
// items[key].sound = "porcelain" — гохоо дарах / товшиход шаазан цохих дуу гарч, эд зүйл бага зэрэг доргино (strike)
import * as THREE from 'three';

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const AUTO_SPIN = 0.35;   // рад/сек
const HOLD = 4;           // хүн эргүүлсний дараа өөрөө эргэхээ хэдэн сек түр зогсоох

// Шаазан ваар цохих дуу: тод өндөр авиа (гармоник бус хэсгүүд, удаан унтарна) + цохилтын богино «тык».
// Файлгүй, Web Audio-р нийлэгжүүлнэ; цохих бүрт өндөр нь бага зэрэг өөр.
function porcelain(ctx, vel = 1) {
  const t = ctx.currentTime + 0.005, f0 = 980 * (1 + (Math.random() - 0.5) * 0.03);
  const out = ctx.createGain(); out.gain.value = 0.15 * vel; out.connect(ctx.destination);   // ~ярианы түвшин
  [[1, 1, 2.6], [1.0035, 0.55, 2.3], [2.32, 0.42, 1.3], [4.22, 0.2, 0.7], [6.71, 0.1, 0.4], [9.4, 0.05, 0.22]].forEach(([r, a, d]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f0 * r;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05);
  });
  const n = ctx.createBufferSource(), b = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.03), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
  const ng = ctx.createGain(); ng.gain.value = 0.45;
  n.buffer = b; n.connect(hp).connect(ng).connect(out); n.start(t);
}

function wrap(ctx, text, maxW) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

export class PropStand {
  constructor(loader) {
    this.loader = loader;
    this.rigs = new Set();
    this.cfg = null;
    this.cache = new Map();
    this.drag = null;
    this.key = null;
  }

  load(cfg) {
    if (this.cfg === cfg) return;
    this.cfg = cfg; this.cache.clear();
    for (const k of Object.keys(cfg?.items || {})) this._model(k).catch(() => {});   // урьдчилан ачаална
  }

  _model(k) {
    if (!this.cache.has(k)) {
      this.cache.set(k, this.loader.loadAsync(this.cfg.items[k].model).then((g) => {
        g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        return g.scene;
      }));
    }
    return this.cache.get(k);
  }

  createRig() {
    const g = new THREE.Group(); g.name = 'PropStand';
    const slots = (this.cfg.display || []).filter((d) => this.cfg.items[d.item]).map((d) => { const s = this._pedestal(d); g.add(s.group); return s; });
    g.userData = { slots };
    this.rigs.add(g);
    return g;
  }
  removeRig(g) { this.rigs.delete(g); if (this.drag && g.userData.slots?.includes(this.drag.slot)) this.drag = null; g.removeFromParent(); }

  _pedestal(d) {
    const H = d.height ?? 0.85, R = d.radius ?? 0.24, it = this.cfg.items[d.item];
    const group = new THREE.Group(); group.position.set(d.x ?? 0, 0, d.z ?? 0);
    const lac = new THREE.MeshStandardMaterial({ color: 0x7a1e14, roughness: 0.45, metalness: 0.05 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a843, roughness: 0.35, metalness: 0.6 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x2e1a0e, roughness: 0.55 });
    const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = o.receiveShadow = true; group.add(o); return o; };
    add(new THREE.CylinderGeometry(R + 0.05, R + 0.08, 0.07, 36), lac, 0.035);
    add(new THREE.CylinderGeometry(R * 0.6, R * 0.7, H - 0.14, 28), lac, 0.07 + (H - 0.14) / 2);
    add(new THREE.TorusGeometry(R * 0.68, 0.01, 8, 36).rotateX(Math.PI / 2), gold, 0.09);
    add(new THREE.TorusGeometry(R * 0.61, 0.01, 8, 36).rotateX(Math.PI / 2), gold, H - 0.09);
    add(new THREE.CylinderGeometry(R, R * 0.8, 0.07, 36), lac, H - 0.035);
    add(new THREE.TorusGeometry(R, 0.009, 8, 44).rotateX(Math.PI / 2), gold, H);
    add(new THREE.CylinderGeometry(R - 0.02, R - 0.02, 0.006, 36), wood, H + 0.003);
    // ярианд дурдагдахад гэрэлтэх алтан цагираг
    const glowM = new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.015, 0.014, 10, 48).rotateX(Math.PI / 2), glowM); ring.position.y = H + 0.006; group.add(ring);
    const turn = new THREE.Group(); turn.position.y = H + 0.006; group.add(turn);
    const bob = new THREE.Group(); turn.add(bob);
    // барих (raycast) цилиндр: эд зүйлийн орчим, үл харагдана
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.62, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = H + 0.31; group.add(hit);
    // нэрийн хавтан: тавцангийн урд, арагшаа хазайсан
    const c = document.createElement('canvas'); c.width = 768; c.height = 230;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.15),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    plaque.position.set(0, H - 0.17, R * 0.7 + 0.03); plaque.rotation.x = -0.3; plaque.renderOrder = 5;
    group.add(plaque);
    const slot = { d, item: d.item, group, turn, bob, ring, glowM, hit, plaque, c, tex, angle: (d.x ?? 0) * 1.7, vel: 0, hold: 0, hl: 0, lit: null, bounce: -9 };
    hit.userData.slot = slot;
    this._label(slot, false);
    this._model(d.item).then((scene) => {
      const o = scene.clone(true); o.scale.setScalar((it.scale ?? 1) * (d.scale ?? 1)); bob.add(o);
    }).catch(() => {});
    return slot;
  }

  _label(slot, lit) {
    if (slot.lit === lit) return;
    slot.lit = lit;
    const it = this.cfg.items[slot.item], x = slot.c.getContext('2d'), W = slot.c.width, H = slot.c.height;
    x.clearRect(0, 0, W, H);
    x.fillStyle = lit ? 'rgba(60,34,8,.95)' : 'rgba(28,18,10,.88)'; x.strokeStyle = lit ? '#ffd54f' : 'rgba(212,168,67,.95)'; x.lineWidth = lit ? 10 : 5;
    x.beginPath(); x.roundRect(6, 6, W - 12, H - 12, 22); x.fill(); x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'top';
    x.fillStyle = '#ffcf7a'; x.font = 'bold 66px system-ui, sans-serif'; x.fillText(it.name || '', W / 2, 20);
    x.fillStyle = '#fff'; x.font = '38px system-ui, sans-serif';
    wrap(x, it.note || '', W - 50).slice(0, 2).forEach((l, i) => x.fillText(l, W / 2, 104 + i * 46));
    slot.tex.needsUpdate = true;
  }

  _slots() { const out = []; for (const g of this.rigs) out.push(...g.userData.slots); return out; }

  // ---------- Эргүүлэх ----------
  pick(raycaster) {
    const hits = raycaster.intersectObjects(this._slots().map((s) => s.hit), false);
    return hits[0]?.object.userData.slot || null;
  }
  grab(slot) { this.drag = { slot }; slot.vel = 0; slot.hold = HOLD; }
  turnBy(slot, da, dt = 1 / 60) {   // da: радиан; суллахад бага зэрэг үргэлжлэн эргэнэ
    slot.angle += da; slot.hold = HOLD;
    slot.vel = slot.vel * 0.6 + (da / Math.max(dt, 1 / 120)) * 0.4;
  }
  spin(slot, v = 4) { slot.vel = v; slot.hold = HOLD; }   // товших: нэг эргэлт орчим

  // Цохих (items[key].sound): дуу + доргио. getCtx = () => AudioContext (index.html-д narrator-ийнх). Дуутай бол true.
  strike(slot) {
    const it = this.cfg?.items[slot.item]; if (!it?.sound) return false;
    slot.wob = performance.now() / 1000;
    try {
      const ctx = this.getCtx?.();
      if (ctx) { if (ctx.state === 'suspended') ctx.resume?.().catch?.(() => {}); if (it.sound === 'porcelain') porcelain(ctx); }
    } catch { /* Web Audio байхгүй */ }
    return true;
  }

  // ---------- Байрлал (Quest-ийн X: шалан дээр зааж тавина; ангийн горимд бүх төхөөрөмжид хуваалцана) ----------
  setPos(i, x, z) {
    const d = this.cfg?.display?.[i]; if (!d) return;
    d.x = x; d.z = z;
    for (const g of this.rigs) for (const s of g.userData.slots) if (s.d === d) s.group.position.set(x, 0, z);
  }
  layout() { return (this.cfg?.display || []).map((d) => ({ item: d.item, x: +(+d.x).toFixed(3), z: +(+d.z).toFixed(3) })); }
  setLayout(list) {
    for (const l of list || []) {
      const i = this.cfg?.display?.findIndex((d) => d.item === l.item);
      if (i >= 0 && Number.isFinite(l.x) && Number.isFinite(l.z)) this.setPos(i, l.x, l.z);
    }
  }
  release() { if (this.drag) { this.drag.slot.hold = HOLD; this.drag = null; } }

  // key: ярианд одоо дурдагдаж буй эд зүйл (null = аль нь ч биш); «a+b+c» = хэд хэдэн зэрэг (тавцангийн дарааллаар ээлжлэн үсэрнэ)
  update(dt, key) {
    if (!this.cfg) return;
    const keys = this.placing ? [this.placing]   // байрлуулж буй эд зүйлийг тодруулна
      : String(key || '').split('+').filter((k) => this.cfg.items[k]);
    key = keys.join('+') || null;
    const now = performance.now() / 1000;
    if (key !== this.key) {
      const prev = String(this.key || '').split('+');
      this.key = key;
      let d = 0;
      for (const s of this._slots()) if (keys.includes(s.item) && !prev.includes(s.item)) s.bounce = now + 0.25 * d++;
    }
    for (const s of this._slots()) {
      if (this.drag?.slot !== s) {
        if (s.hold > 0) { s.hold -= dt; s.angle += s.vel * dt; s.vel *= Math.exp(-dt * 1.8); }
        else s.angle += AUTO_SPIN * dt;
      }
      s.turn.rotation.y = s.angle;
      const want = keys.includes(s.item) ? 1 : 0;
      s.hl += (want - s.hl) * (1 - Math.exp(-dt / 0.25));
      const b = now - s.bounce;   // дурдагдмагц үсрэх (0.9 сек)
      s.bob.position.y = b >= 0 && b < 0.9 ? Math.sin(b / 0.9 * Math.PI) * 0.07 : 0;
      s.bob.scale.setScalar(1 + 0.08 * s.hl);
      const w = now - (s.wob ?? -9);   // цохисны дараах доргио (1.5 сек)
      s.bob.rotation.z = w < 1.5 ? 0.06 * Math.exp(-w * 3.5) * Math.sin(w * 30) : 0;
      s.bob.rotation.x = w < 1.5 ? 0.03 * Math.exp(-w * 3.5) * Math.sin(w * 23) : 0;
      s.glowM.opacity = s.hl * (0.65 + 0.35 * Math.sin(now * 3));
      s.ring.visible = s.hl > 0.02;
      this._label(s, s.hl > 0.5);
    }
  }
}
