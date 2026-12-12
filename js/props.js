// Дүрийн хажуугийн үзмэр: эд зүйл бүр (луужин, хэвлэх үсэг ...) өөрийн жижиг тавцан дээр үргэлж харагдаж, аажуу эргэнэ.
// Урд талын хавтан дээр нэр, тайлбар нь. Хүүхдүүд эргүүлж үзнэ: дэлгэц дээр хуруугаар чирэх (index.html), Quest-д
// удирдлагаар зааж гохоо дарсаар гараа хажуу тийш хөдөлгөх (js/hmd.js). Ярианд дурдагдаж буй эд зүйл тодорч, үсэрнэ.
//
// lesson.props = { display: [{ item, x, z, height, radius }], items: { key: { model, name, note, scale } } }
// segment.props = ["", "compass", ...]   өгүүлбэр бүрт тодруулах эд зүйл (хоосон = юу ч үгүй), эсвэл нэг түлхүүр
// items[key].sound = "porcelain" | "pottery" | "bronze" | "clatter" | "note" | "scroll" | "compass" — гохоо дарах / товшиход
//   материалынх нь дуу гарч, эд зүйл бага зэрэг доргино (strike). items[key].pitch = дууны өндрийг үржүүлэх (том баримал = нам).
// items[key].needle = { node, pivot } — луужингийн шанага: тавцан эргэхэд ч бариул нь үргэлж өмнө зүг (+Z, үзэгчид рүү) заана;
//   товшиход шанага эргэлдэж, дахин өмнө зүгт тогтоно.
import * as THREE from 'three';

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const AUTO_SPIN = 0.35;   // рад/сек
const HOLD = 4;           // хүн эргүүлсний дараа өөрөө эргэхээ хэдэн сек түр зогсоох

// Цохих дуу: үндсэн авиа + гармоник бус хэсгүүд ([харьцаа, хүч, унтрах сек]) + цохилтын богино «тык».
// Файлгүй, Web Audio-р нийлэгжүүлнэ; цохих бүрт өндөр нь бага зэрэг өөр. items[key].sound = түлхүүр.
const SOUNDS = {
  porcelain: { f0: 980, gain: 0.15, click: 2500, parts: [[1, 1, 2.6], [1.0035, 0.55, 2.3], [2.32, 0.42, 1.3], [4.22, 0.2, 0.7], [6.71, 0.1, 0.4], [9.4, 0.05, 0.22]] },
  // гурван өнгийн ваар: паалантай шавар — нам, богино «тог»
  pottery: { f0: 410, gain: 0.2, click: 900, parts: [[1, 1, 0.32], [2.08, 0.5, 0.2], [3.86, 0.25, 0.12], [5.9, 0.1, 0.07]] },
  // хүрэл зоос: тод, удаан дуугарах «дин»
  bronze: { f0: 1650, gain: 0.12, click: 3500, parts: [[1, 1, 1.9], [1.006, 0.6, 1.7], [2.76, 0.5, 1.1], [5.4, 0.25, 0.6], [8.93, 0.12, 0.35]] },
  // хөдөлгөөнт үсгийн нэг шатаасан шавар үсэг: жижиг, хатуу «тик»
  claybit: { f0: 1900, gain: 0.24, click: 2600, parts: [[1, 1, 0.06], [2.43, 0.5, 0.035], [4.1, 0.25, 0.02]] },
};
function strikeSound(ctx, P, vel = 1, delay = 0, fs = 1) {
  const t = ctx.currentTime + 0.005 + delay, f0 = P.f0 * fs * (1 + (Math.random() - 0.5) * 0.03);
  const out = ctx.createGain(); out.gain.value = P.gain * vel; out.connect(ctx.destination);   // ~ярианы түвшин
  P.parts.forEach(([r, a, d]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f0 * r;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05);
  });
  const n = ctx.createBufferSource(), b = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.03), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = P.click * fs;
  const ng = ctx.createGain(); ng.gain.value = 0.45;
  n.buffer = b; n.connect(hp).connect(ng).connect(out); n.start(t);
}
const whiteNoise = (ctx, dur) => {
  const b = ctx.createBuffer(1, Math.round(ctx.sampleRate * dur), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
};

// Хөдөлгөөнт үсэг: төмөр хүрээн доторх шавар үсгүүд шажигнана (ойрхон, улам сийрэгжих 9 «тик»)
function clatterSound(ctx, fs = 1) {
  let d = 0;
  for (let k = 0; k < 9; k++) {
    strikeSound(ctx, SOUNDS.claybit, (0.5 + Math.random() * 0.5) * 0.86 ** k, d, fs * (0.75 + Math.random() * 0.6));
    d += (0.018 + Math.random() * 0.045) * (1 + k * 0.15);
  }
}

// Цаас: богино шаржигнах хэсгүүд + зөөлөн шуугиан, зурвас шүүлтүүрээр. note = цаасан мөнгө (хурц «шарх»), scroll = судар (зөөлөн)
const PAPER = {
  note: { dur: 0.34, bursts: 20, band: 3600, q: 0.75, gain: 0.5, snap: 0.55 },
  scroll: { dur: 0.62, bursts: 30, band: 2300, q: 0.6, gain: 0.5, snap: 0 },
};
function paperSound(ctx, P, fs = 1) {
  const sr = ctx.sampleRate, t = ctx.currentTime + 0.005, n = Math.round(sr * P.dur);
  const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.14 * Math.exp(-4 * i / n);   // зөөлөн шуугиан
  for (let k = 0; k < P.bursts; k++) {   // шаржигнах: эхэндээ шигүү
    const i0 = Math.floor(n * 0.85 * Math.random() ** 1.6), len = Math.floor(sr * (0.004 + Math.random() * 0.02)), a = 0.3 + Math.random() * 0.7;
    for (let i = 0; i < len && i0 + i < n; i++) d[i0 + i] += (Math.random() * 2 - 1) * a * Math.sin(Math.PI * i / len);
  }
  for (let i = 0; i < sr * 0.006 && P.snap; i++) d[i] += (Math.random() * 2 - 1) * P.snap * (1 - i / (sr * 0.006));   // мөнгө тэнийлгэх «шарх»
  const src = ctx.createBufferSource(); src.buffer = b;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = P.band * fs; bp.Q.value = P.q;
  const g = ctx.createGain(); g.gain.value = P.gain;
  src.connect(hp).connect(bp).connect(g).connect(ctx.destination); src.start(t);
}

// Луужин: чулуун шанага хүрэл тавгийг «тинг» тогшоод, тавган дээр эргэлдэх шуугиан (эргэлт удааширна)
function compassSound(ctx) {
  strikeSound(ctx, SOUNDS.bronze, 0.5, 0, 0.55);
  const t = ctx.currentTime + 0.02, dur = 1.9;
  const src = ctx.createBufferSource(); src.buffer = whiteNoise(ctx, dur + 0.1);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 1.2;
  const am = ctx.createGain(); am.gain.value = 0.5;   // 0.5 ± 0.5: шанагын эргэлтээр савлана
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lg.gain.value = 0.5;
  lfo.frequency.setValueAtTime(5, t); lfo.frequency.exponentialRampToValueAtTime(0.7, t + dur);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.5, t + 0.05); env.gain.exponentialRampToValueAtTime(0.16, t + 1.2); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lfo.connect(lg).connect(am.gain);
  src.connect(bp).connect(am).connect(env).connect(ctx.destination);
  src.start(t); lfo.start(t); lfo.stop(t + dur + 0.05);
}

// items[key].sound → дуу. fs = items[key].pitch
export function playSound(ctx, kind, fs = 1) {
  if (kind === 'clatter') clatterSound(ctx, fs);
  else if (PAPER[kind]) paperSound(ctx, PAPER[kind], fs);
  else if (kind === 'compass') compassSound(ctx);
  else if (SOUNDS[kind]) strikeSound(ctx, SOUNDS[kind], 1, 0, fs);
}

// Галт жад буудах дуу: гал хамхуул шаржигнах (0.3 сек) → дарь асах нам «пүү» → гал цацрах шуугиан (1.5 сек) + оч шаржигнах
function fireSound(ctx) {
  const t0 = ctx.currentTime + 0.01, t1 = t0 + 0.3, sr = ctx.sampleRate;
  const out = ctx.createGain(); out.gain.value = 0.22; out.connect(ctx.destination);
  const noise = (dur) => { const b = ctx.createBuffer(1, Math.round(sr * dur), sr), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  const env = (g, pts) => { g.gain.setValueAtTime(0.0001, pts[0][0]); for (const [t, v] of pts.slice(1)) g.gain.exponentialRampToValueAtTime(v, t); };
  const fz = ctx.createBufferSource(), fh = ctx.createBiquadFilter(), fg = ctx.createGain();
  fz.buffer = noise(0.32); fh.type = 'highpass'; fh.frequency.value = 3000;
  env(fg, [[t0], [t0 + 0.05, 0.22], [t0 + 0.27, 0.25], [t0 + 0.32, 0.0001]]);
  fz.connect(fh).connect(fg).connect(out); fz.start(t0);
  const o = ctx.createOscillator(), og = ctx.createGain();
  o.frequency.setValueAtTime(110, t1); o.frequency.exponentialRampToValueAtTime(40, t1 + 0.25);
  env(og, [[t1], [t1 + 0.01, 0.9], [t1 + 0.35, 0.0001]]);
  o.connect(og).connect(out); o.start(t1); o.stop(t1 + 0.4);
  const ns = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
  ns.buffer = noise(1.7); bp.type = 'bandpass'; bp.Q.value = 0.7;
  bp.frequency.setValueAtTime(500, t1); bp.frequency.exponentialRampToValueAtTime(1400, t1 + 0.15); bp.frequency.exponentialRampToValueAtTime(600, t1 + 1.5);
  env(ng, [[t1], [t1 + 0.04, 1], [t1 + 0.6, 0.35], [t1 + 1.6, 0.0001]]);
  ns.connect(bp).connect(ng).connect(out); ns.start(t1);
  const cb = ctx.createBuffer(1, Math.round(sr * 1.4), sr), cd = cb.getChannelData(0);
  for (let k = 0; k < 70; k++) {
    const i0 = Math.floor(Math.random() * cd.length * 0.9), a = (Math.random() * 0.8 + 0.2) * (1 - i0 / cd.length);
    for (let i = 0; i < 120 && i0 + i < cd.length; i++) cd[i0 + i] += (Math.random() * 2 - 1) * a * Math.exp(-i / 25);
  }
  const cs = ctx.createBufferSource(), chp = ctx.createBiquadFilter(), cg = ctx.createGain();
  cs.buffer = cb; chp.type = 'highpass'; chp.frequency.value = 1800; cg.gain.value = 0.5;
  cs.connect(chp).connect(cg).connect(out); cs.start(t1 + 0.05);
}

// ---------- Гал, оч, утааны бөөмс (галт жад) ----------
// Хавтгай дөрвөлжин бүрийг камер руу эргүүлнэ (billboard). Бөөм бүрийн өнгө (instanceColor), тунгалаг байдал (aAlpha).
let _soft = null;
function softTex() {
  if (_soft) return _soft;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return (_soft = new THREE.CanvasTexture(c));
}
function fxMesh(parent, n, blending) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); alpha.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAlpha', alpha);
  const mat = new THREE.MeshBasicMaterial({ map: softTex(), transparent: true, depthWrite: false, blending, toneMapped: false, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aAlpha;\nvarying float vAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlpha = aAlpha;');
    sh.fragmentShader = 'varying float vAlpha;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= vAlpha;\n#include <opaque_fragment>');
  };
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.count = 0; m.frustumCulled = false; m.renderOrder = 6; m.raycast = () => {};
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.setColorAt(0, new THREE.Color(1, 1, 1));
  parent.add(m);
  return m;
}
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color();
class FireFX {
  constructor(parent) {
    this.parent = parent; this.parts = [];
    this.glow = fxMesh(parent, 420, THREE.AdditiveBlending);   // гал, оч
    this.smoke = fxMesh(parent, 90, THREE.NormalBlending);     // утаа
  }
  // kind: flame | spark | smoke; pos, dir: эцгийн (тавцангийн) орон зайд
  emit(kind, pos, dir, n) {
    for (let i = 0; i < n; i++) {
      const spread = kind === 'spark' ? 0.45 : kind === 'smoke' ? 0.5 : 0.22;
      const v = new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(2 * spread).add(dir).normalize();
      const sp = kind === 'spark' ? 2 + Math.random() * 2.6 : kind === 'smoke' ? 0.3 + Math.random() * 0.35 : 2.2 + Math.random() * 1.6;
      const p = { kind, p: pos.clone().addScaledVector(v, Math.random() * 0.03), v: v.multiplyScalar(sp), age: 0 };
      if (kind === 'flame') Object.assign(p, { life: 0.35 + Math.random() * 0.3, s0: 0.04, s1: 0.17 + Math.random() * 0.09, g: 0.7, drag: 2.2 });
      else if (kind === 'spark') Object.assign(p, { life: 0.45 + Math.random() * 0.7, s0: 0.022, s1: 0.012, g: -3.2, drag: 0.6 });
      else Object.assign(p, { life: 1.6 + Math.random() * 1.2, s0: 0.07, s1: 0.32 + Math.random() * 0.15, g: 0.28, drag: 1.2 });
      if (this.parts.length < 480) this.parts.push(p);
    }
  }
  update(dt, camQ) {
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.age += dt;
      if (p.age >= p.life) { P[i] = P[P.length - 1]; P.pop(); continue; }
      p.v.y += p.g * dt; p.v.multiplyScalar(Math.exp(-p.drag * dt)); p.p.addScaledVector(p.v, dt);
    }
    let na = 0, ns = 0;
    const ga = this.glow.geometry.attributes.aAlpha, sa = this.smoke.geometry.attributes.aAlpha;
    for (const p of P) {
      const k = p.age / p.life, size = p.s0 + (p.s1 - p.s0) * k;
      _m.compose(p.p, camQ, _s.set(size, size, 1));
      if (p.kind === 'smoke') {
        if (ns >= 90) continue;
        this.smoke.setMatrixAt(ns, _m); this.smoke.setColorAt(ns, _c.setRGB(0.5, 0.48, 0.46)); sa.setX(ns, 0.4 * Math.sin(Math.PI * k)); ns++;
      } else {
        if (na >= 420) continue;
        if (p.kind === 'flame') { _c.setRGB(1, 0.78 - 0.55 * k, 0.32 - 0.3 * k); ga.setX(na, Math.min(1, p.age / 0.04) * (1 - k) ** 1.4); }
        else { _c.setRGB(1, 0.86, 0.45); ga.setX(na, 1 - k * k); }
        this.glow.setMatrixAt(na, _m); this.glow.setColorAt(na, _c); na++;
      }
    }
    for (const [m, n, a] of [[this.glow, na, ga], [this.smoke, ns, sa]]) {
      m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; a.needsUpdate = true;
    }
    return P.length > 0;
  }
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
    const kick = new THREE.Group(); bob.add(kick);   // буудахад ухрах (галт жад); гартаа барихад энэ group-ийг удирдлагад залгана
    const slot = { d, item: d.item, group, turn, bob, kick, ring, glowM, hit, plaque, c, tex, angle: (d.x ?? 0) * 1.7, vel: 0, hold: 0, hl: 0, lit: null, bounce: -9, recoil: 0 };
    hit.userData.slot = slot;
    this._label(slot, false);
    this._model(d.item).then((scene) => {
      const o = scene.clone(true); o.scale.setScalar((it.scale ?? 1) * (d.scale ?? 1)); kick.add(o); slot.model = o;
      const nd = it.needle && o.getObjectByName(it.needle.node);
      if (nd) {   // шанагыг хонхор ёроолынх нь цэгийг тойруулан эргэдэг болгоно
        const [px, , pz] = it.needle.pivot || [0, 0, 0], pv = new THREE.Group();
        pv.position.set(nd.position.x + px, nd.position.y, nd.position.z + pz);
        nd.parent.add(pv); pv.add(nd); nd.position.set(-px, 0, -pz);
        slot.needle = { obj: pv, dev: 0, vel: 0 };
      }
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
    const it = this.cfg?.items[slot.item];
    if (it?.fire) return this.launch(slot);   // галт жад: товшиход шидэгдэнэ
    if (!it?.sound) return false;
    slot.wob = performance.now() / 1000;
    if (slot.needle) slot.needle.vel += (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 3);   // шанага ~2 эргэнэ
    try {
      const ctx = this.getCtx?.();
      if (ctx) { if (ctx.state === 'suspended') ctx.resume?.().catch?.(() => {}); playSound(ctx, it.sound, it.pitch ?? 1); }
    } catch { /* Web Audio байхгүй */ }
    return true;
  }

  // ---------- Галт жад шидэх (items[key].fire = { muzzle, dir, fuse, grip } — загварын орон зайд) ----------
  // Quest: гохоор барьж авна (гал хамхуул шаржигнана) → гараа шидэх хөдөлгөөнөөр хөдөлгөөд гохоо суллахад нисч,
  //        араасаа гал, оч цацарна; шалан дээр унахад утаа гарч, хэдэн секундийн дараа алга болно.
  // Утас, компьютер: жад дээр товшиход заасан зүг рүүгээ шидэгдэнэ.
  // Тавцангаас авмагц тавиур дээр шинэ жад гарч ирнэ.
  throwable(slot) { return !!this.cfg?.items[slot?.item]?.fire && !!slot.model && slot.respawn == null; }
  _fcfg(slot) { const f = this.cfg.items[slot.item].fire; return typeof f === 'object' ? f : {}; }
  // Тавцан дээрх жадны хуулбар (тавиургүй). Group-ийн эх = бариулын цэг, +X = жадны үзүүр.
  _projectile(slot) {
    const f = this._fcfg(slot), s = slot.model.scale.x, grip = f.grip || [-0.1, 0.33, 0];
    const obj = new THREE.Group(), m = slot.model.clone(true);
    m.traverse((o) => { if (o.isMesh) o.visible = !/stand/i.test(o.material?.name || ''); });
    m.position.set(-grip[0] * s, -grip[1] * s, -grip[2] * s); obj.add(m);
    obj.userData = { m, acc: {} };
    return obj;
  }
  _respawn(slot) { slot.respawn = 0; slot.kick.scale.setScalar(0.001); }
  _sound(kind) {
    try {
      const ctx = this.getCtx?.(); if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume?.().catch?.(() => {});
      if (kind === 'fire') fireSound(ctx);
      else {   // унах: нам «түг»
        const t = ctx.currentTime + 0.005, o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.3);
      }
    } catch { /* Web Audio байхгүй */ }
  }
  // Quest: гохоор барих — удирдлагын урд чиглэлд залгана
  take(slot, ctrl) {
    if (!this.throwable(slot) || slot.carried) return false;
    const obj = this._projectile(slot);
    ctrl.add(obj); obj.rotation.set(0, Math.PI / 2, 0); obj.position.set(0, -0.02, -0.04);   // +X (үзүүр) → удирдлагын урд (-Z)
    slot.carried = { obj, ctrl, hist: [] };
    slot.fx ||= new FireFX(slot.group);
    this._respawn(slot);
    return true;
  }
  // Гохоо суллахад: гарын сүүлийн хурдаар нисгэнэ (сул тавивал доошоо унана)
  throwCarried(slot) {
    const C = slot?.carried; if (!C) return;
    slot.carried = null;
    const h = C.hist, now = performance.now() / 1000;
    h.push({ t: now, p: C.ctrl.getWorldPosition(new THREE.Vector3()) });   // суллах агшин
    // хурд: сүүлийн ~0.06–0.25 сек-ийн шилжилт (кадр цөөн байсан ч)
    const last = h[h.length - 1]; let old = null;
    for (let i = h.length - 2; i >= 0; i--) { old = h[i]; if (last.t - h[i].t >= 0.06) break; }
    const v = new THREE.Vector3();
    if (old && last.t - old.t > 0.005) v.subVectors(last.p, old.p).divideScalar(last.t - old.t);
    v.multiplyScalar(1.3);   // хүүхдийн гарын хөдөлгөөн бага тул бага зэрэг нэмнэ
    slot.group.attach(C.obj);   // дэлхийн байрлалаа хадгалан тавцангийн орон зайд
    slot.group.getWorldQuaternion(_q).invert(); v.applyQuaternion(_q);
    this._fly(slot, C.obj, v);
  }
  cancelCarry(slot) { if (slot?.carried) { slot.carried.obj.removeFromParent(); slot.carried = null; } }
  // Утас, компьютер: товшиход тавцан дээрх жадыг заасан зүг рүүгээ шиднэ
  launch(slot) {
    if (!this.throwable(slot)) return false;
    const obj = this._projectile(slot), f = this._fcfg(slot), grip = f.grip || [-0.1, 0.33, 0];
    slot.group.add(obj);
    slot.model.updateWorldMatrix(true, false); slot.group.updateWorldMatrix(true, false);
    obj.position.copy(slot.group.worldToLocal(slot.model.localToWorld(_v.fromArray(grip))));
    slot.group.getWorldQuaternion(_q).invert(); slot.model.getWorldQuaternion(_q2); obj.quaternion.copy(_q.multiply(_q2));
    const dir = _d.set(1, 0, 0).applyQuaternion(obj.quaternion).setY(0).normalize();
    slot.fx ||= new FireFX(slot.group);
    this._fly(slot, obj, dir.clone().multiplyScalar(3.4).setY(2.6));   // clone: _d түр вектор
    this._respawn(slot);
    return true;
  }
  _fly(slot, obj, v) {
    (slot.flights ||= []).push({ obj, v, t: 0, landed: -1, acc: {} });
    if (slot.flights.length > 6) slot.flights.shift().obj.removeFromParent();
    this._sound('fire');
  }
  _lanceUpdate(s, dt) {
    const f = this._fcfg(s), fx = s.fx;
    s.group.updateWorldMatrix(true, false);
    s.group.getWorldQuaternion(_q).invert();
    const at = (m, p) => s.group.worldToLocal(m.localToWorld(_v.fromArray(p))).clone();
    const rate = (acc, k, r) => { acc[k] = (acc[k] || 0) + r * dt; const n = Math.floor(acc[k]); acc[k] -= n; return n; };
    // гартаа: гарын байрлалыг тэмдэглэнэ (шидэх хурд), гал хамхуул шаржигнана
    if (s.carried) {
      const C = s.carried, now = performance.now() / 1000;
      C.obj.updateWorldMatrix(true, true);
      C.hist.push({ t: now, p: C.ctrl.getWorldPosition(new THREE.Vector3()) });
      while (C.hist.length > 2 && now - C.hist[0].t > 0.25) C.hist.shift();
      fx?.emit('spark', at(C.obj.userData.m, f.fuse || [0.089, 0.354, 0]), new THREE.Vector3(0, 1, 0), rate(C.obj.userData.acc, 'fz', 35));
    }
    // нисч буй жадууд: таталцал, чиглэл нь хурдаа дагана, араасаа гал; шалан дээр унавал утаа, дараа нь алга болно
    for (const F of [...(s.flights || [])]) {
      F.t += dt;
      const o = F.obj;
      if (F.landed < 0) {
        F.v.y -= 7 * dt; o.position.addScaledVector(F.v, dt);
        if (F.v.lengthSq() > 0.04) o.quaternion.slerp(_q2.setFromUnitVectors(_d.set(1, 0, 0), _v.copy(F.v).normalize()), Math.min(1, dt * 10));
        o.updateWorldMatrix(true, true);
        const back = F.v.clone().normalize().negate(), mz = at(o.userData.m, f.muzzle || [0.35, 0.355, 0]);
        if (F.t < 1.6) {
          fx.emit('flame', mz, back, rate(F.acc, 'fl', 150));
          fx.emit('spark', mz, back, rate(F.acc, 'sp', 60));
          fx.emit('smoke', mz, back, rate(F.acc, 'sm', 14));
        }
        if (o.position.y < 0.04 || F.t > 6) {   // шалан дээр унав
          F.landed = F.t; o.position.y = 0.035;
          o.quaternion.setFromUnitVectors(_d.set(1, 0, 0), _v.copy(F.v).setY(0).normalize().lengthSq() ? _v : _d);
          fx.emit('smoke', o.position.clone(), new THREE.Vector3(0, 1, 0), 10);
          fx.emit('spark', o.position.clone(), new THREE.Vector3(0, 1, 0), 18);
          this._sound('thud');
        }
      } else if (F.t - F.landed > 2.5) {   // 2.5 сек хэвтээд жижгэрч алга болно
        const k = Math.min(1, (F.t - F.landed - 2.5) / 0.4);
        o.scale.setScalar(Math.max(0.001, 1 - k));
        if (k >= 1) { o.removeFromParent(); s.flights.splice(s.flights.indexOf(F), 1); }
      }
    }
    // тавиур дээр шинэ жад гарч ирэх (0.4 сек хүлээгээд 0.5 сек-д «үсэрч» томорно)
    if (s.respawn != null) {
      s.respawn += dt;
      const k = Math.min(1, Math.max(0, (s.respawn - 0.4) / 0.5)), c1 = 1.70158;
      s.kick.scale.setScalar(Math.max(0.001, k <= 0 ? 0 : 1 + (c1 + 1) * (k - 1) ** 3 + c1 * (k - 1) ** 2));
      if (k >= 1) { s.respawn = null; s.kick.scale.setScalar(1); s.bounce = performance.now() / 1000; }
    }
    if (fx) {
      const cam = this.getCam?.();
      if (cam) { s.group.getWorldQuaternion(_q).invert(); cam.getWorldQuaternion(_q2); _q.multiply(_q2); }
      fx.update(dt, _q);
    }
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
      if (s.needle) {   // луужингийн шанага: тавцангийн эргэлтийг нөхөж өмнө зүгт; цохисны дараа эргэлдээд соронзоор буцна
        const n = s.needle, h = Math.min(dt, 0.05);
        if (n.vel || n.dev) {
          n.vel += (-10 * Math.sin(n.dev) - (0.9 + 5 / (1 + n.vel * n.vel)) * n.vel) * h; n.dev += n.vel * h;
          if (Math.abs(n.vel) < 0.01 && Math.abs(Math.sin(n.dev)) < 0.005) n.vel = n.dev = 0;
        }
        n.obj.rotation.y = n.dev - s.angle;
      }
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
      if (s.model && (s.fx || s.carried || s.flights?.length || s.respawn != null)) this._lanceUpdate(s, dt);
    }
  }
}
