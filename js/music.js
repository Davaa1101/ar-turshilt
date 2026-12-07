// Ярианы ард намуухан эгшиглэх эртний хятад хөгжмийн аялгуу (ятга / гучин маягийн).
// Файл татахгүй: Web Audio-р шууд үүсгэнэ — таван авиат (D гун: D E F# A B) хэмнэлээр санамсаргүй ая, хэллэгийн эхэнд
// доод авиа, заримдаа дээш гулсах арпеджио (ятгын онцлог), цуурай. Чавхдасны дууг Karplus-Strong аргаар нэг удаа бодож
// кэшлэнэ. Хэллэг бүр өөр, давтагдахгүй.
//
// lesson.music = { volume: 0.7 }   — хичээлд байвал, яриа тоглож байх үед (дуугүй горимоос бусад) аажим нэмэгдэж эгшиглэнэ.
const SCALE = [45, 47, 50, 52, 54, 57, 59, 62, 64, 66, 69, 71, 74, 76, 78, 81];   // A2 .. A5 (D гун)
const MEL_LO = 5, MEL_HI = 15;                                                    // аяны муж (A3 .. A5)
const BEAT = 0.85;                                                                // сек (~70 цохилт/мин)

function impulse(ctx, sec) {   // цуурайн импульс: экспоненциалаар унтрах шуугиан (стерео)
  const n = Math.round(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
  }
  return b;
}

export class BgMusic {
  // getCtx: () => AudioContext (narrator-ийн, хэрэглэгч товч дармагц үүснэ)
  constructor(getCtx) {
    this.getCtx = getCtx; this.ctx = null; this.on = false; this.vol = 0.7;   // 0.7 ≈ ярианаас 17 дБ намхан
    this.cache = new Map(); this.next = 0; this.phrase = null; this.pos = 10;
  }

  _init(ctx) {
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;   // зөөлөн, ярианы давтамжийг дарахгүй
    this.bus = ctx.createGain();
    const dry = ctx.createGain(); dry.gain.value = 0.8;
    const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, 3.2);
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    this.bus.connect(dry).connect(lp); this.bus.connect(conv).connect(wet).connect(lp);
    lp.connect(this.out).connect(ctx.destination);
    this.timer = setInterval(() => this._schedule(), 120);
  }

  // Чавхдасны дуу (Karplus-Strong): шуугианаар эхэлж, үе бүрт дунджилж унтарна; доод авиа удаан эгшиглэнэ
  _pluck(midi) {
    if (this.cache.has(midi)) return this.cache.get(midi);
    const ctx = this.ctx, sr = ctx.sampleRate, f = 440 * Math.pow(2, (midi - 69) / 12);
    const dur = midi < 55 ? 4.5 : 3.2, n = Math.round(sr * dur), N = Math.max(2, Math.round(sr / f));
    const t60 = midi < 55 ? 3.6 : 2.4 - (midi - 55) * 0.03, decay = Math.pow(0.001, 1 / (f * t60));
    const ring = new Float32Array(N);
    let prev = 0;
    for (let i = 0; i < N; i++) { const w = Math.random() * 2 - 1; prev = prev * 0.45 + w * 0.55; ring[i] = prev; }   // бага зэрэг зөөлөн цохилт
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    let idx = 0, peak = 0;
    for (let i = 0; i < n; i++) {
      const a = ring[idx], b = ring[(idx + 1) % N];
      const y = 0.5 * (a + b) * decay;
      ring[idx] = y; d[i] = a; idx = (idx + 1) % N;
      if (Math.abs(a) > peak) peak = Math.abs(a);
    }
    const att = Math.round(sr * 0.004);
    for (let i = 0; i < n; i++) d[i] = d[i] / (peak || 1) * (i < att ? i / att : 1) * (i > n - sr * 0.3 ? (n - i) / (sr * 0.3) : 1);
    this.cache.set(midi, buf);
    return buf;
  }

  _note(midi, when, vel, pan = 0) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this._pluck(midi);
    const g = ctx.createGain(); g.gain.value = vel * 0.32;
    let node = src.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
    node.connect(this.bus);
    src.start(when);
  }

  // Шинэ хэллэг: 5–9 авиа, ±1–2 шатаар санамсаргүй алхаж, D эсвэл A дээр урт авиагаар төгсөнө; дараа нь завсарлага
  _newPhrase(t) {
    const notes = [], len = 5 + Math.floor(Math.random() * 5);
    let p = this.pos;
    if (Math.random() < 0.35) {   // дээш гулсах арпеджио (ятгын «гулсалт»)
      const start = Math.max(MEL_LO - 2, p - 6);
      for (let i = 0; i < 6; i++) notes.push({ m: SCALE[Math.min(SCALE.length - 1, start + i)], d: 0.075, v: 0.35 + i * 0.05 });
    }
    for (let i = 0; i < len; i++) {
      const step = [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)];
      p = Math.min(MEL_HI, Math.max(MEL_LO, p + step + (p > 12 ? -1 : p < 7 ? 1 : 0)));
      const d = [0.5, 0.5, 1, 1, 1, 1.5, 2][Math.floor(Math.random() * 7)] * BEAT;
      notes.push({ m: SCALE[p], d, v: 0.55 + Math.random() * 0.35 });
    }
    const home = [7, 10, 12][Math.floor(Math.random() * 3)];   // D4, A4, D5
    notes.push({ m: SCALE[home], d: 2.5 * BEAT, v: 0.7 }); p = home;
    this.pos = p;
    this._note(Math.random() < 0.5 ? 38 : 45, t, 0.5, -0.2);   // доод авиа (D2 / A2)
    if (Math.random() < 0.5) this._note(SCALE[2], t + 0.02, 0.3, -0.1);
    this.phrase = { notes, i: 0, t };
  }

  _schedule() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, ahead = now + 0.45;
    if (!this.on) { this.phrase = null; this.next = 0; return; }
    if (!this.phrase) { if (this.next > ahead) return; this._newPhrase(Math.max(now + 0.05, this.next)); }
    const ph = this.phrase;
    while (ph.i < ph.notes.length && ph.t <= ahead) {
      const n = ph.notes[ph.i++];
      this._note(n.m, ph.t + (Math.random() - 0.5) * 0.03, n.v, (Math.random() - 0.5) * 0.5);
      ph.t += n.d;
    }
    if (ph.i >= ph.notes.length) { this.next = ph.t + BEAT * (1.5 + Math.random() * 2.5); this.phrase = null; }
  }

  // Хүрээ бүрт (эсвэл тогтмол давтамжтай): cfg = lesson.music, on = яриа энд сонсогдож байгаа эсэх
  update(cfg, on, speaking) {
    if (!this.ctx) { const c = this.getCtx(); if (!c || !cfg) return; this._init(c); }
    if (cfg?.volume != null) this.vol = cfg.volume;
    const want = !!cfg && on;
    const target = want ? this.vol * (speaking ? 0.8 : 1) : 0;   // ярьж байхад бага зэрэг намсгана
    if (want !== this.on || Math.abs(target - (this._target ?? -1)) > 1e-3) {
      const t = this.ctx.currentTime, g = this.out.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(target, t + (want ? (this.on ? 0.6 : 2.0) : 1.5));   // эхлэхэд 2 сек-д, зогсоход 1.5 сек-д
      this._target = target;
      if (want && !this.on) this.next = 0;
      this.on = want;
    }
  }
}
