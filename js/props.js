// Дүрийн хажуугийн тавцан: ярианы өгүүлбэрт харгалзах эд зүйл (луужин, хэвлэх үсэг ...) дээр нь гарч, аажуу эргэнэ.
// Урд талын хавтан дээр нэр, тайлбар нь бичигдэнэ.
//
// lesson.props = { stand: { x, z, height, radius }, items: { key: { model, name, note, scale } } }
// segment.props = ["", "compass", "celadon", ...]   өгүүлбэр бүрт (хоосон = юу ч үгүй), эсвэл бүх segment-д нэг түлхүүр
import * as THREE from 'three';

const easeOutBack = (t) => { const c = 1.6; t = Math.min(1, Math.max(0, t)); return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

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
    this.key = null;
  }

  load(cfg) {
    if (this.cfg === cfg) return;
    this.cfg = cfg; this.key = null; this.cache.clear();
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
    const s = this.cfg.stand || {}, H = s.height ?? 0.9, R = s.radius ?? 0.3;
    const g = new THREE.Group(); g.name = 'PropStand'; g.position.set(s.x ?? 0, 0, s.z ?? 0);
    const lac = new THREE.MeshStandardMaterial({ color: 0x7a1e14, roughness: 0.45, metalness: 0.05 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a843, roughness: 0.35, metalness: 0.6 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x2e1a0e, roughness: 0.55 });
    const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    add(new THREE.CylinderGeometry(R + 0.06, R + 0.09, 0.08, 40), lac, 0.04);                 // суурь
    add(new THREE.CylinderGeometry(R * 0.62, R * 0.72, H - 0.16, 32), lac, 0.08 + (H - 0.16) / 2);   // их бие
    add(new THREE.TorusGeometry(R * 0.7, 0.012, 10, 40).rotateX(Math.PI / 2), gold, 0.1);
    add(new THREE.TorusGeometry(R * 0.63, 0.012, 10, 40).rotateX(Math.PI / 2), gold, H - 0.1);
    add(new THREE.CylinderGeometry(R, R * 0.8, 0.08, 40), lac, H - 0.04);                       // дээд хавтан
    add(new THREE.TorusGeometry(R, 0.01, 8, 48).rotateX(Math.PI / 2), gold, H);
    const top = add(new THREE.CylinderGeometry(R - 0.02, R - 0.02, 0.006, 40), wood, H + 0.003);
    const turn = new THREE.Group(); turn.position.y = H + 0.006; g.add(turn);
    // нэрийн хавтан: тавцангийн урд, арагшаа хазайсан
    const c = document.createElement('canvas'); c.width = 1024; c.height = 300;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.18),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    plaque.position.set(0, H - 0.2, R * 0.72 + 0.03); plaque.rotation.x = -0.3; plaque.renderOrder = 5;
    g.add(plaque);
    g.userData = { turn, plaque, c, tex, items: [], shown: undefined, top };
    this.rigs.add(g);
    return g;
  }
  removeRig(g) { this.rigs.delete(g); g.removeFromParent(); }

  _label(u, it, a) {
    const { c, tex } = u, x = c.getContext('2d'), W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    if (it && a > 0) {
      x.globalAlpha = a;
      x.fillStyle = 'rgba(28,18,10,.88)'; x.strokeStyle = 'rgba(212,168,67,.95)'; x.lineWidth = 6;
      x.beginPath(); x.roundRect(4, 4, W - 8, H - 8, 26); x.fill(); x.stroke();
      x.textAlign = 'center'; x.textBaseline = 'top';
      x.fillStyle = '#ffcf7a'; x.font = 'bold 84px system-ui, sans-serif'; x.fillText(it.name || '', W / 2, 26);
      x.fillStyle = '#fff'; x.font = '50px system-ui, sans-serif';
      wrap(x, it.note || '', W - 60).slice(0, 2).forEach((l, i) => x.fillText(l, W / 2, 132 + i * 60));
      x.globalAlpha = 1;
    }
    tex.needsUpdate = true;
  }

  // key: одоо харуулах эд зүйл (null = хоосон). Тавцан бүрт хуучныг нь жижигрүүлж, шинийг "үсрэлттэйгээр" гаргана.
  update(dt, key) {
    if (!this.cfg) return;
    key = key && this.cfg.items[key] ? key : null;
    const now = performance.now() / 1000;
    for (const g of this.rigs) {
      const u = g.userData;
      if (u.shown !== key) {
        u.shown = key;
        u.items.forEach((e) => { if (e.out == null) e.out = now; });
        if (key) {
          const e = { key, obj: null, t0: now + 0.25, out: null };
          u.items.push(e);
          this._model(key).then((scene) => {
            if (e.out != null) return;   // ачаалах зуур өөр өгүүлбэр рүү шилжсэн
            e.obj = scene.clone(true); e.obj.scale.setScalar(0.001); u.turn.add(e.obj);
          }).catch(() => {});
        }
        u.labelT = now;
      }
      u.turn.rotation.y += dt * 0.35;
      let alive = null;
      u.items = u.items.filter((e) => {
        const sc = this.cfg.items[e.key]?.scale ?? 1;
        if (e.out != null) {
          const f = 1 - ease((now - e.out) / 0.35);
          if (f <= 0) { e.obj?.removeFromParent(); return false; }
          if (e.obj) e.obj.scale.setScalar(Math.max(0.001, sc * f));
          return true;
        }
        alive = e;
        if (e.obj) { const f = easeOutBack((now - e.t0) / 0.7); e.obj.scale.setScalar(Math.max(0.001, sc * f)); e.obj.position.y = (1 - Math.min(1, f)) * 0.08; }
        return true;
      });
      // нэрийн хавтан 0.4 сек-д гарч ирнэ / алга болно
      const it = alive ? this.cfg.items[alive.key] : null;
      const a = it ? ease((now - alive.t0) / 0.4) : 0;
      if (u.labelA !== a || u.labelKey !== alive?.key) { this._label(u, it, a); u.labelA = a; u.labelKey = alive?.key; }
      u.plaque.visible = a > 0;
    }
  }
}
