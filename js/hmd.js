// Meta Quest (шил) горим: өрөөг шилээр харж (passthrough), дотор нь бодит хэмжээтэй дүр, газрын зургийн самбар зогсоно.
//
// Бүх шил нэг газар харах: шалан дээр скочоор хоёр тэмдэг наана — A (дүр зогсох цэг), B (A-аас ~2 м баруун тийш,
// сурагчдаас харахад). Шил бүр удирдлагаараа (эсвэл гараар чимхэж) A, дараа нь B рүү чиглүүлж гохоо дарна → A = эх цэг,
// A→B = баруун чиглэл. Quest-ийн бэхэлгээ (anchor) байрлалыг өрөөнд барьж, гажилт гаргахгүй; бэхэлгээ шилэнд хадгалагдаж
// (persistent anchor) дараа нээхэд дахин тохируулах шаардлагагүй. Хадмал, заавар нь 3D самбар дээр гарна (шилэнд HTML харагдахгүй).
//
// Удирдлага: баруун A — ярих/зогсох, B — дараах, зүүн бариулын товч (thumbstick дарах) — өмнөх, Y — дахин тохируулах,
// X — үзмэрийн 5 эд зүйлийг (js/props.js) нэг нэгээр нь байрлуулах: дүрүүдийг A, B-ээр тавьсантай адил шалан дээр зааж
// гохоо дарна; дуусмагц хадгалж, ангийн горимд бүх төхөөрөмжид илгээнэ (onPropsPlaced). Ангийн горимд зөвхөн X, Y.
// Үзмэр рүү зааж гохоо дарвал хэрэглээг нь үзүүлнэ (props.use: материалын дуу + хөдөлгөөн, js/exhibits.js).
// Хажуу (барих) товчоор үзмэрийг гартаа авч эргүүлж үзнэ; суллахад унаж (шаазан, шавар бол хагарч дахин нийлнэ),
// тавцангийнхаа дэргэд суллавал байрандаа очно.
// Үзмэрийн эд зүйл (js/props.js) рүү зааход туяа гарна; гохоо дарсаар гараа хажуу тийш хөдөлгөвөл эд зүйл эргэнэ.
import * as THREE from 'three';

export const isHeadset = () => /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent);
const LS_KEY = 'ar-turshilt-anchor';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* хувийн цонх */ } };

// Canvas дээр бичвэр зурдаг хавтгай самбар
function textPanel(w, h, px = 1024) {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * h / w);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
  mesh.userData = { c, ctx: c.getContext('2d'), tex };
  mesh.renderOrder = 10;
  return mesh;
}
function wrap(ctx, text, maxW) {
  const out = []; let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
function drawPanel(mesh, { title = '', body = '', foot = '', size = 46 }) {
  const { c, ctx, tex } = mesh.userData, W = c.width, H = c.height, pad = 28;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(18,14,10,.86)'; ctx.strokeStyle = 'rgba(212,168,67,.9)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(2, 2, W - 4, H - 4, 22); ctx.fill(); ctx.stroke();
  let y = pad;
  ctx.textBaseline = 'top';
  if (title) { ctx.font = `bold ${Math.round(size * 0.8)}px system-ui, sans-serif`; ctx.fillStyle = '#ffcf7a'; ctx.fillText(title, pad, y); y += size * 0.8 + 12; }
  ctx.font = `${size}px system-ui, sans-serif`; ctx.fillStyle = '#fff';
  ctx.font = '30px system-ui, sans-serif';
  const footL = foot ? wrap(ctx, foot, W - 2 * pad).slice(0, 2) : [], footH = footL.length * 36;
  ctx.font = `${size}px system-ui, sans-serif`;
  for (const l of wrap(ctx, body, W - 2 * pad)) { if (y + size > H - pad - footH) break; ctx.fillText(l, pad, y); y += size * 1.18; }
  if (footL.length) { ctx.font = '30px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.72)'; footL.forEach((l, i) => ctx.fillText(l, pad, H - pad - footH + 4 + i * 36)); }
  tex.needsUpdate = true;
}

export class HMD {
  // ctx: { renderer, scene, camera, narrator, buildStage(): Promise<{group, inst}>, board, props, classMode, getFloor(), onPlaced, onCalibrated, onPropsPlaced, onEnd }
  // getFloor() = true бол газрын зураг шалан дээр (index.html, board.setFloor): хадмал ширээний урд биш, толгойг зөөлөн дагана
  constructor(ctx) { Object.assign(this, ctx); this.active = false; this._prev = {}; }

  async start() {
    const session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local-floor'], optionalFeatures: ['anchors', 'hand-tracking', 'hit-test'] });
    this.session = session; this.active = true;
    const { renderer, scene } = this;
    // Удирдлагыг setSession-ээс ӨМНӨ үүсгэнэ: three.js эхний inputsourceschange (session эхлэхэд шууд ирдэг) үйл явдлаар
    // зөвхөн аль хэдийн үүссэн getController(i)-д удирдлага оноодог — хойно үүсгэвэл Quest-ийн удирдлага огт холбогдохгүй,
    // туяа гарахгүй, гох дарахад юу ч болохгүй (A, B тохируулга хийх боломжгүй) байсан. Удирдлагын туяа, шалан дээрх цэг:
    this.ctrls = [0, 1].map((i) => {
      const c = renderer.xr.getController(i);   // three.js нэг объектыг дахин өгдөг тул сонсогчийг дуусахад салгана
      const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
        new THREE.LineBasicMaterial({ color: 0x7fe0ff }));
      ray.visible = false; c.add(ray);
      const h = { connected: (e) => { c.userData.src = e.data; }, disconnected: () => { c.userData.src = null; }, select: () => this._onSelect(c),
        selectstart: () => this._grabStart(c), selectend: () => this._grabEnd(c),
        squeezestart: () => this._holdStart(c), squeezeend: () => this._holdEnd(c) };
      for (const [k, f] of Object.entries(h)) c.addEventListener(k, f);
      c.userData.ray = ray; c.userData.h = h;
      scene.add(c);
      return c;
    });
    session.addEventListener('end', () => this._cleanup());
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);

    // Дүр + самбар: A цэг = дүрийн хөл, A→B = самбар руу (баруун)
    this.stage = new THREE.Group(); this.stage.matrixAutoUpdate = false; this.stage.visible = false; scene.add(this.stage);
    const st_ = this.board?.cfg?.board?.stage, cx_ = st_ ? (st_[0] + st_[1]) / 2 : 1.1, w_ = st_ ? st_[1] - st_[0] + 1 : 5;   // тайзны гол, өргөн (хоёр дүртэй үед илүү өргөн)
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(w_, 3).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.3 }));
    shadow.position.x = cx_; shadow.receiveShadow = true; this.stage.add(shadow);
    // Заавар самбар (ярианы хадмалгүй — багшийн хүсэлтээр): хичээл тоглоогүй үед л товчны тайлбар, ангийн төлөв
    const b = this.board?.cfg?.board, tb = this.board?.table;
    this.caption = textPanel(2.0, 0.56);   // 2 мөр хадмал + 2 мөр товчны тайлбар
    this.caption.position.set(b ? b.x || 0 : 0.9, 0.55, (b ? b.z || 0 : 0) + 0.08);
    if (tb) {   // 3D ширээтэй бол ширээний урд талд (самбарын доор бол ширээ хаана)
      const front = tb.z + tb.depth * Math.cos(THREE.MathUtils.degToRad(tb.tilt)) / 2;
      this.caption.position.set(tb.x, Math.max(0.3, tb.height - 0.3), front + 0.06);
    }
    this.stage.add(this.caption); this.capHome = this.caption.position.clone();
    // Заавар: толгойн өмнө зөөлөн дагаж явна
    this.instr = textPanel(1.0, 0.36); scene.add(this.instr); this.instr.visible = false;
    // Дүр + самбарын голд (нарны сүүдрийн хүрээг энд төвлөрүүлнэ)
    this.center = new THREE.Object3D(); this.center.position.set(cx_, 0, 0); this.stage.add(this.center);
    const ring = (r, col) => new THREE.Mesh(new THREE.RingGeometry(r * 0.75, r, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthTest: false }));
    this.reticle = ring(0.06, 0x7fe0ff); this.reticle.visible = false; scene.add(this.reticle);
    this.markA = ring(0.08, 0xffcf7a); this.markA.visible = false; scene.add(this.markA);

    const built = await this.buildStage();
    if (!this.active) return;
    this.inst = built.inst; this.stage.add(built.group);
    this.narrator?.unlock?.();   // хэрэглэгч дарсан (gesture) тул дууг одоо нээнэ — дараа нь багшийн командаар тоглоно

    // Өмнө хадгалсан бэхэлгээ байвал сэргээнэ
    const uuid = lsGet(LS_KEY);
    if (uuid && session.restorePersistentAnchor) {
      // Өөр өрөө, Quest-ийн хил хязгаар шинэчлэгдсэн бол сэргээх нь удаан хүлээлгэж эсвэл байрлалгүй бэхэлгээ өгдөг —
      // 5 сек-ийн дотор олдохгүй бол мартаад A, B-ээр шинээр тохируулна (өмнө нь энд гацаж, заавар ч гарахгүй байсан).
      this._instr('Өмнөх байрлалыг хайж байна…', 'Өмнө тохируулсан газрыг өрөөнөөс хайж байна. Удаан бол Y товч дарж шинээр тохируулна уу.');
      try {
        const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000));
        const a = await Promise.race([session.restorePersistentAnchor(uuid), timeout]);
        if (!this.active) return;
        if (this.state == null) {   // хайж байх зуур Y дарж шинээр тохируулаагүй бол
          this.anchor = a; this.restoredAt = performance.now(); this._placed(true);
          this._instr('Өмнөх байрлал', 'Өмнө тохируулсан газартаа гарлаа. Өөр газар тавих бол Y товч дарж дахин тохируулна уу.', 6000);
        }
        return;
      } catch {
        lsSet(LS_KEY, null);
        try { session.deletePersistentAnchor?.(uuid).catch(() => {}); } catch { /* */ }
        if (!this.active || this.state != null) return;
      }
    }
    this.recalibrate();
  }

  end() { this.session?.end(); }

  recalibrate() {
    if (!this.active) return;
    this.state = 'A'; this.pA = null; this.markA.visible = false; this.restoredAt = 0;
    this._instr('Тохируулга 1/2', 'Удирдлагаа шалан дээрх A тэмдэг (дүр зогсох цэг) рүү чиглүүлээд гохоо дарна уу.');
    this.onCalibrated?.(false);
  }

  _instr(title, body, ms = 0) {
    this._instrUntil = ms ? performance.now() + ms : 0;
    if (!body) { this.instr.visible = false; return; }
    drawPanel(this.instr, { title, body, size: 44 });
    this.instr.visible = true; this._instrSnap = true;
  }

  // Ярианы хадмал гаргахгүй (багшийн хүсэлтээр 2026-12-15): тоглож байхад самбар нуугдана; зогссон, дууссан, эхлээгүй
  // үед л юу хийхийг (A товч, ангийн төлөв) товчны тайлбартай харуулна.
  setCaption(st, status = '') {
    if (!this.caption || !st) return;
    this.caption.visible = !st.playing;
    if (st.playing) return;
    const s = st.ended ? 'Хичээл дууслаа.' : this.classMode ? 'Багш түр зогсоосон.' : 'Түр зогссон. A товч дарвал үргэлжилнэ.';
    const foot = status || (this.classMode ? 'Багш удирдаж байна · X: эд зүйл байрлуулах · Y: дахин тохируулах · Гох: үзмэрийн хэрэглээг үзэх, жад шидэх · Хажуу товч: гартаа барих'
      : 'A: ярих / зогсох · B: дараах · X: эд зүйл байрлуулах · Y: дахин тохируулах · Гох: үзмэрийн хэрэглээг үзэх, жад шидэх · Хажуу товч: гартаа барих');
    const idle = this.classMode ? 'Багш хичээлийг эхлүүлэхийг хүлээж байна…' : 'A товч дарвал Ли Юань ярьж эхэлнэ.';
    drawPanel(this.caption, { title: [st.speakerName, st.heading || st.title].filter(Boolean).join(' · '), body: st.playing || st.index > 1 || st.activeSentence > 0 ? s : idle, foot, size: 46 });
  }

  // ---------- Үзмэрийн эд зүйлийг эргүүлэх ----------
  _ray(c) {
    const rc = this._rc || (this._rc = new THREE.Raycaster());
    rc.ray.origin.setFromMatrixPosition(c.matrixWorld);
    rc.ray.direction.set(0, 0, -1).transformDirection(c.matrixWorld);
    return rc;
  }
  _grabStart(c) {
    if (this.state !== 'placed' || !this.props?.rigs.size) return;
    const rc = this._ray(c), slot = this.props.pick(rc); if (!slot) return;
    // галт жад: гохоор барьж авна (тавиур дээр шинэ жад гарч ирнэ), суллахад шидэгдэнэ
    if (this.props.throwable(slot)) { if (!this.carry && this.props.take(slot, c)) this.carry = { c, slot }; return; }
    const hit = rc.intersectObject(slot.hit, false)[0]; if (!hit) return;
    const ctr = new THREE.Vector3().setFromMatrixPosition(slot.group.matrixWorld);
    this.grab = { c, slot, ctr, y: hit.point.y, last: Math.atan2(hit.point.x - ctr.x, hit.point.z - ctr.z), t: performance.now() };
    this.props.grab(slot);
    this.props.use(slot);   // хэрэглээг үзүүлэх: шилний чанга яригчаас дуу, тавцан дээр хөдөлгөөн
  }
  _grabEnd(c) {
    if (this.carry?.c === c) { this.props.throwCarried(this.carry.slot); this.carry = null; return; }   // галт жад шидэх
    if (this.grab?.c === c) { this.props.release(); this.grab = null; }
  }
  // Хажуу (барих) товч: үзмэрийг гартаа авна (галт жадыг ч мөн), суллахад унагаана
  _holdStart(c) {
    if (this.state !== 'placed' || !this.props?.rigs.size || this.held?.c === c || this.carry?.c === c) return;
    const slot = this.props.pick(this._ray(c)); if (!slot) return;
    if (this.props.throwable(slot)) { if (!this.carry && this.props.take(slot, c)) this.carry = { c, slot, squeeze: true }; return; }
    if (this.grab?.slot === slot) { this.props.release(); this.grab = null; }
    if (this.props.pickUp(slot, c, 'hand')) this.held = { c, slot };
  }
  _holdEnd(c) {
    if (this.carry?.c === c && this.carry.squeeze) { this.props.throwCarried(this.carry.slot); this.carry = null; return; }
    if (this.held?.c === c) { this.props.dropHeld(this.held.slot); this.held = null; }
  }
  // Барьсан цэгийг тавцангийн тэнхлэгийг тойруулан дагуулна (гадаргуугаас нь барьж эргүүлж буй мэт)
  _grabUpdate() {
    const g = this.grab; if (!g) return;
    const rc = this._ray(g.c), o = rc.ray.origin, d = rc.ray.direction;
    if (Math.abs(d.y) < 1e-3) return;
    const t = (g.y - o.y) / d.y; if (t <= 0 || t > 6) return;
    const q = o.clone().addScaledVector(d, t), a = Math.atan2(q.x - g.ctr.x, q.z - g.ctr.z);
    let da = a - g.last; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    const now = performance.now();
    this.props.turnBy(g.slot, da, (now - g.t) / 1000); g.last = a; g.t = now;
  }

  _floorHit(c) {
    const o = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
    const d = new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld);
    if (d.y > -0.05) return null;
    const t = -o.y / d.y;
    return t > 12 ? null : o.addScaledVector(d, t).setY(0);
  }

  _onSelect(c) {
    if (this.state === 'props') { this._propsSelect(c); return; }
    if (this.state !== 'A' && this.state !== 'B') return;
    const hit = this._floorHit(c);
    if (!hit) return;
    if (this.state === 'A') {
      this.pA = hit; this.markA.position.copy(hit); this.markA.visible = true; this.state = 'B';
      this._instr('Тохируулга 2/2', 'Одоо B тэмдэг (A-аас баруун тийш, самбарын зүг) рүү чиглүүлээд гохоо дарна уу.');
      return;
    }
    const x = hit.clone().sub(this.pA).setY(0);
    if (x.length() < 0.5) { this._instr('Тохируулга 2/2', 'A, B хоёр хэт ойр байна (50 см-ээс хол). B тэмдэг рүү дахин чиглүүлнэ үү.'); return; }
    x.normalize();
    const y = new THREE.Vector3(0, 1, 0), z = new THREE.Vector3().crossVectors(x, y);   // z = сурагчид руу
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    this.pending = { pos: this.pA.clone(), q };
    this.state = 'anchoring';
  }

  _placed(restored) {
    this.state = 'placed';
    this._instr();
    this.markA.visible = false; this.reticle.visible = false;
    this.ctrls.forEach((c) => { c.userData.ray.visible = false; });
    this.shown = true;
    this.inst?.play?.(500);
    this.onCalibrated?.(true);
    this.onPlaced?.(restored);
  }

  // Хүрээ бүрт (renderer.setAnimationLoop-оос)
  update(frame) {
    if (!this.active || !frame) return;
    const { renderer } = this, ref = renderer.xr.getReferenceSpace();
    if (this.pending) {
      const p = this.pending; this.pending = null;
      this.anchor = null;
      this.staticMatrix = new THREE.Matrix4().compose(p.pos, p.q, new THREE.Vector3(1, 1, 1));
      this._placed(false);
      if (frame.createAnchor) {
        const xf = new XRRigidTransform({ x: p.pos.x, y: p.pos.y, z: p.pos.z }, { x: p.q.x, y: p.q.y, z: p.q.z, w: p.q.w });
        frame.createAnchor(xf, ref).then(async (a) => {
          this.anchor = a;
          const old = lsGet(LS_KEY);
          if (old && this.session.deletePersistentAnchor) await this.session.deletePersistentAnchor(old).catch(() => {});
          lsSet(LS_KEY, null);
          if (a.requestPersistentHandle) lsSet(LS_KEY, await a.requestPersistentHandle());
        }).catch(() => { /* бэхэлгээгүй бол тогтмол байрлал (staticMatrix) */ });
      }
    }
    // Бэхэлгээний байрлал (Quest өрөөний зурагтай тулгаж бага зэрэг засдаг тул хүрээ бүрт уншина)
    let m = null;
    if (this.anchor) {
      const pose = frame.getPose(this.anchor.anchorSpace, ref);
      if (pose) { m = pose.transform.matrix; this.restoredAt = 0; (this.staticMatrix ||= new THREE.Matrix4()).fromArray(m); }   // түр алдвал сүүлийн байрлалдаа
    }
    if (this.restoredAt && !m && !this.staticMatrix && performance.now() - this.restoredAt > 4000) {
      // хадгалсан бэхэлгээ энэ өрөөнд олдсонгүй — мартаад A, B-ээр дахин тохируулна (тайз хөлд чинь гарч ирэхгүй)
      this.restoredAt = 0; this.anchor = null; this.shown = false; this.stage.visible = false; lsSet(LS_KEY, null); this.recalibrate(); return;
    }
    if (this.instr.visible && this._instrUntil && performance.now() > this._instrUntil) this._instr();
    if (m) this.stage.matrix.fromArray(m); else if (this.staticMatrix) this.stage.matrix.copy(this.staticMatrix);
    this.stage.visible = this.shown && !!(m || this.staticMatrix);   // байрлал мэдэгдэхгүй бол хөл дор чинь гарахгүй
    this.stage.matrixWorldNeedsUpdate = true;

    // Тохируулгын үед: туяа, шалан дээрх цэг. Байрлуулсны дараа: үзмэрийн эд зүйл рүү заасан бол туяа
    const calib = this.state === 'A' || this.state === 'B' || this.state === 'props';
    let shown = false;
    this._grabUpdate();
    for (const c of this.ctrls) {
      const ray = c.userData.ray;
      if (this.carry?.c === c || this.held?.c === c) { ray.visible = false; continue; }   // жад, үзмэр барьсан гар: туяа хэрэггүй
      if (!calib && this.state === 'placed' && c.userData.src && this.props?.rigs.size) {
        const rc = this._ray(c), slot = this.grab?.c === c ? this.grab.slot : this.props.pick(rc);
        const hit = slot && rc.intersectObject(slot.hit, false)[0];
        ray.visible = !!hit; if (hit) { ray.scale.z = hit.distance; ray.material.color.set(this.grab?.c === c ? 0xffd54f : 0x7fe0ff); }
        continue;
      }
      ray.visible = calib && !!c.userData.src;
      if (!ray.visible) continue;
      ray.material.color.set(0x7fe0ff);
      const hit = this._floorHit(c);
      const o = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
      ray.scale.z = hit ? o.distanceTo(hit) : 3;
      if (hit && (!shown || c.userData.src?.handedness === 'right')) { this.reticle.position.copy(hit).setY(0.002); shown = true; }
    }
    this.reticle.visible = calib && shown;

    // Заавар самбар толгойн өмнө (1.2 м, бага зэрэг доор) зөөлөн дагана
    if (this.instr.visible) {
      const cam = renderer.xr.getCamera();
      const head = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const fwd = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld).setY(0);
      if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
      const target = head.clone().addScaledVector(fwd.normalize(), 1.2); target.y = head.y - 0.25;
      if (this._instrSnap) { this.instr.position.copy(target); this._instrSnap = false; } else this.instr.position.lerp(target, 0.06);
      this.instr.lookAt(head.x, this.instr.position.y, head.z);
    }

    // Газрын зураг шалан дээр бол хадмал толгойн өмнө, нүдний түвшнээс бага зэрэг дээр (доош харж зураг үзэхэд саадгүй).
    // Толгойгоо 30°-аас илүү эргүүлбэл л араас нь зөөлөн очно (байнга хөвөхгүй).
    const floorCap = !!this.getFloor?.() && this.state === 'placed';
    if (floorCap) {
      const cam = renderer.xr.getCamera(), cap = this.caption;
      const head = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const fwd = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld);
      const yaw = Math.atan2(fwd.x, fwd.z);
      if (cap.parent !== this.scene) { this.scene.add(cap); cap.scale.setScalar(0.55); this._capYaw = this._capAt = yaw; this._capSnap = true; }
      let d = yaw - this._capYaw; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
      if (Math.abs(d) > 0.52) this._capYaw = yaw;
      let e = this._capYaw - this._capAt; e -= Math.PI * 2 * Math.round(e / (Math.PI * 2)); this._capAt += e * 0.05;
      const target = new THREE.Vector3(head.x + Math.sin(this._capAt) * 1.6, head.y + 0.16, head.z + Math.cos(this._capAt) * 1.6);
      if (this._capSnap) { cap.position.copy(target); this._capSnap = false; } else cap.position.lerp(target, 0.1);
      cap.lookAt(head.x, cap.position.y, head.z);
    } else if (this.caption && this.caption.parent !== this.stage) {
      this.stage.add(this.caption); this.caption.scale.setScalar(1); this.caption.position.copy(this.capHome); this.caption.rotation.set(0, 0, 0);
    }

    // Удирдлагын товчнууд (xr-standard: 4 = A/X, 5 = B/Y)
    for (const src of this.session.inputSources) {
      const gp = src.gamepad; if (!gp) continue;
      for (const i of [3, 4, 5]) {
        const key = src.handedness + i, down = !!gp.buttons[i]?.pressed;
        if (down && !this._prev[key]) this._button(src.handedness, i);
        this._prev[key] = down;
      }
    }
  }

  _button(hand, i) {
    if (hand === 'left' && i === 5) { if (this.state === 'props') this._propsDone(); this.recalibrate(); return; }
    if (hand === 'left' && i === 4) { this._propsPlace(); return; }
    if (this.classMode || this.state !== 'placed' || !this.narrator) return;
    if (hand === 'right' && i === 4) this.narrator.toggle();
    else if (hand === 'right' && i === 5) this.narrator.next();
    else if (hand === 'left' && i === 3) this.narrator.prev();
  }

  // ---------- Үзмэрийн эд зүйлсийг байрлуулах (X) ----------
  _propsPlace() {
    if (this.state === 'props') { this._propsDone(); return; }   // X дахин дарвал дуусгана
    if (this.state !== 'placed' || !this.props?.rigs.size || !this.props.cfg?.display?.length) return;
    this.state = 'props'; this.propIdx = 0; this._propsInstr();
  }
  _propsInstr() {
    const list = this.props.cfg.display, d = list[this.propIdx], it = this.props.cfg.items[d.item];
    this.props.placing = d.item;
    this._instr(`Эд зүйл байрлуулах ${this.propIdx + 1}/${list.length}`, `«${it.name}»-ийг тавих газар руу шалан дээр зааж гохоо дарна уу. X — дуусгах.`);
  }
  _propsSelect(c) {
    const hit = this._floorHit(c); if (!hit) return;
    let rig = null;   // шилний тайзан доторх үзмэр
    for (const g of this.props.rigs) { let p = g; while (p && p !== this.stage) p = p.parent; if (p) rig = g; }
    if (!rig) { this._propsDone(); return; }
    rig.updateWorldMatrix(true, false);
    const l = rig.worldToLocal(hit.clone());
    this.props.setPos(this.propIdx, l.x, l.z);
    if (++this.propIdx >= this.props.cfg.display.length) this._propsDone(); else this._propsInstr();
  }
  _propsDone() {
    this.state = 'placed'; this.props.placing = null;
    this._instr(); this.reticle.visible = false;
    this.ctrls.forEach((c) => { c.userData.ray.visible = false; });
    this.onPropsPlaced?.(this.props.layout());
  }

  _cleanup() {
    this.active = false;
    for (const c of this.ctrls || []) {
      for (const [k, f] of Object.entries(c.userData.h || {})) c.removeEventListener(k, f);
      c.userData.ray?.removeFromParent(); c.userData = {};
    }
    for (const o of [this.stage, this.instr, this.reticle, this.markA, this.caption, ...(this.ctrls || [])]) o?.removeFromParent();
    if (this.carry) { this.props?.cancelCarry(this.carry.slot); this.carry = null; }
    if (this.held) { this.props?.cancelHeld(this.held.slot); this.held = null; }
    this.anchor = null; this.staticMatrix = null; this.pending = null; this.state = null; this.shown = false; this.restoredAt = 0; this.grab = null; this.props?.release();
    this.onEnd?.();
  }
}
