// Ярианы ард эгшиглэх эртний хятад хөгжим (ятга / гучин маягийн), ярианы сэдвээс хамаарч өнгө нь өөрчлөгдөнө.
// Файл татахгүй: Web Audio-р шууд үүсгэнэ — таван авиат (D гун: D E F# A B) хэмнэл, Karplus-Strong чавхдас, цуурай.
//
//   calm    (анхдагч) — дунд хурдны санамсаргүй ая, хэллэгийн эхэнд доод авиа, заримдаа дээш гулсах арпеджио
//   culture (соёл, худалдаа, урлаг, шашин) — удаан, намуухан, дээд мужид цөөн авиа, тав дахь интервал, их цуурай
//   war     (дайн, байлдан дагуулалт) — хурдан (~140 цохилт/мин), том бөмбөрийн хэмнэл, доод мужид давтагдах ятга,
//           баатарлаг дуудлага ая, 8 хэмжүүр тутам цан (гонг)
//
// lesson.music = { volume: 0.7 }; segment.mood = "culture" | "war" (заагаагүй бол calm). Сэдэв солигдоход хуучин авиа
// аяндаа унтарч, шинэ өнгө эхэлнэ; бөмбөр 1.2 сек-д нэмэгдэж/намдана.
const SCALE = [45, 47, 50, 52, 54, 57, 59, 62, 64, 66, 69, 71, 74, 76, 78, 81];   // A2 .. A5 (D гун)
const STYLE = {
  calm: { beat: 0.85, lo: 5, hi: 15, len: [5, 9], vel: [0.55, 0.9], rest: [1.5, 4], gliss: 0.35, bass: 1, gain: 1, wet: 0.5 },
  culture: { beat: 1.1, lo: 8, hi: 15, len: [3, 6], vel: [0.42, 0.66], rest: [2.5, 5], gliss: 0.2, bass: 0.5, gain: 1, wet: 0.75 },
};
const WAR_BEAT = 0.42;                                   // сек (~143 цохилт/мин), 8-р нот = хагас
const DRUM_LEVEL = 0.08;                                 // бөмбөр, цангийн чангалаг (ярианаас доогуур байлгана)
const OSTINATO = [50, 50, 57, 62, 50, 50, 59, 64];       // D3 D3 A3 D4 D3 D3 B3 E4
const CALLS = [[69, 71, 74, 76, 74], [74, 76, 78, 81, 78], [69, 74, 76, 74, 71], [76, 74, 71, 69, 62]];

function impulse(ctx, sec) {   // цуурайн импульс: экспоненциалаар унтрах шуугиан (стерео)
  const n = Math.round(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
  }
  return b;
}
const rnd = (a, b) => a + Math.random() * (b - a);

export class BgMusic {
  // getCtx: () => AudioContext (narrator-ийн, хэрэглэгч товч дармагц үүснэ)
  constructor(getCtx) {
    this.getCtx = getCtx; this.ctx = null; this.on = false; this.vol = 0.7;   // 0.7 ≈ ярианаас 17 дБ намхан
    this.cache = new Map(); this.next = 0; this.phrase = null; this.pos = 10;
    this.mood = 'calm'; this.style = null; this.warT = 0; this.warStep = 0;
  }

  _init(ctx) {
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;   // зөөлөн, ярианы давтамжийг дарахгүй
    this.bus = ctx.createGain();
    const dry = ctx.createGain(); dry.gain.value = 0.8;
    const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, 3.2);
    this.wet = ctx.createGain(); this.wet.gain.value = 0.5;
    this.bus.connect(dry).connect(lp); this.bus.connect(conv).connect(this.wet).connect(lp);
    this.drums = ctx.createGain(); this.drums.gain.value = 0;                              // бөмбөр (дайны үед л)
    this.drums.connect(lp); this.drums.connect(conv);
    lp.connect(this.out).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.timer = setInterval(() => this._schedule(), 100);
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
      ring[idx] = 0.5 * (a + b) * decay; d[i] = a; idx = (idx + 1) % N;
      if (Math.abs(a) > peak) peak = Math.abs(a);
    }
    const att = Math.round(sr * 0.004);
    for (let i = 0; i < n; i++) d[i] = d[i] / (peak || 1) * (i < att ? i / att : 1) * (i > n - sr * 0.3 ? (n - i) / (sr * 0.3) : 1);
    this.cache.set(midi, buf);
    return buf;
  }

  _note(midi, when, vel, pan = 0, dur = 0) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this._pluck(midi);
    const g = ctx.createGain(); g.gain.value = vel * 0.32;
    if (dur) { g.gain.setValueAtTime(vel * 0.32, when + dur); g.gain.exponentialRampToValueAtTime(0.001, when + dur + 0.25); }   // дарж намсгах (дайны хурдан давталт)
    let node = src.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
    node.connect(this.bus);
    src.start(when);
    if (dur) src.stop(when + dur + 0.3);
  }

  // Бөмбөр: дууны өндөр нь хурдан унах синус (их бие) + богино шуугиан (цохилт)
  _drum(when, f0, f1, dec, vel, pan = 0) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(f1, when + 0.12);
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vel, when + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, when + dec);
    const n = ctx.createBufferSource(); n.buffer = this.noise;
    const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 900;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(vel * 0.5, when); ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    let a = o.connect(g), b = n.connect(nf).connect(ng);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; a = a.connect(p); b.connect(p); b = null; }
    a.connect(this.drums); b?.connect(this.drums);
    o.start(when); o.stop(when + dec + 0.05); n.start(when, Math.random() * 0.5); n.stop(when + 0.08);
  }

  // Цан (гонг): гармоник бус синусууд удаан унтарна
  _gong(when, vel) {
    const ctx = this.ctx;
    [[98, 1], [143, 0.7], [199, 0.55], [271, 0.4], [367, 0.25], [523, 0.15]].forEach(([f, a]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(f * 1.01, when); o.frequency.exponentialRampToValueAtTime(f, when + 1.5);
      g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vel * a * 0.25, when + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, when + 4.5);
      o.connect(g).connect(this.drums); o.start(when); o.stop(when + 4.6);
    });
  }

  // Шинэ хэллэг (calm, culture): санамсаргүй алхаж, D эсвэл A дээр урт авиагаар төгсөнө; дараа нь завсарлага
  _newPhrase(t, st) {
    const notes = [], len = st.len[0] + Math.floor(Math.random() * (st.len[1] - st.len[0] + 1));
    let p = Math.min(st.hi, Math.max(st.lo, this.pos));
    if (Math.random() < st.gliss) {   // дээш гулсах арпеджио (ятгын «гулсалт»)
      const start = Math.max(st.lo - 2, p - 6);
      for (let i = 0; i < 6; i++) notes.push({ m: SCALE[Math.min(SCALE.length - 1, start + i)], d: 0.075, v: (0.35 + i * 0.05) * st.vel[1] / 0.9 });
    }
    for (let i = 0; i < len; i++) {
      const step = [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)];
      p = Math.min(st.hi, Math.max(st.lo, p + step + (p > 12 ? -1 : p < 7 ? 1 : 0)));
      const d = [0.5, 0.5, 1, 1, 1, 1.5, 2][Math.floor(Math.random() * 7)] * st.beat;
      notes.push({ m: SCALE[p], d, v: rnd(st.vel[0], st.vel[1]), fifth: this.style === 'culture' && Math.random() < 0.25 });
    }
    const home = [7, 10, 12].filter((h) => h >= st.lo)[Math.floor(Math.random() * 2)] ?? 12;   // D4, A4, D5
    notes.push({ m: SCALE[home], d: 2.5 * st.beat, v: st.vel[1] * 0.8 }); p = home;
    this.pos = p;
    if (Math.random() < st.bass) this._note(Math.random() < 0.5 ? 38 : 45, t, 0.5 * st.gain, -0.2);   // доод авиа (D2 / A2)
    this.phrase = { notes, i: 0, t };
  }

  // Дайн: 8-р нот бүрт — том бөмбөр [1 0 0 1 1 0 1 0], 2, 6 дээр жижиг бөмбөр, 4 хэмжүүр тутам цохилтын «эргэлт»,
  // доод мужид давтагдах ятга, 2 хэмжүүр тутам баатарлаг дуудлага, 8 хэмжүүр тутам цан
  _scheduleWar(now, ahead) {
    if (this.warT < now) { this.warT = now + 0.06; this.warStep = 0; this._gong(this.warT, 0.9); }
    const h = WAR_BEAT / 2;
    while (this.warT <= ahead) {
      const t = this.warT, k = this.warStep % 8, bar = Math.floor(this.warStep / 8);
      const big = [1, 0, 0, 1, 1, 0, 1, 0][k];
      if (bar % 4 === 3 && k >= 4) {   // эргэлт: 16-р нотоор өсөх
        for (let j = 0; j < 2; j++) this._drum(t + j * h / 2, 150 + k * 6, 70, 0.3, 0.35 + (k - 4) * 0.1, (j ? 0.25 : -0.25));
      } else if (big) this._drum(t, 120, 48, 0.7, k === 0 ? 0.95 : 0.7);
      if (k === 2 || k === 6) this._drum(t, 230, 140, 0.18, 0.3, 0.3);
      this._note(OSTINATO[k], t, (k === 0 || k === 4 ? 0.62 : 0.42), -0.15, h * 0.9);
      if (bar % 2 === 0 && k === 0) {   // баатарлаг дуудлага ая (дээд мужид)
        const call = CALLS[Math.floor(Math.random() * CALLS.length)], ds = [2, 2, 2, 4, 6];
        let tt = t; call.forEach((m, i) => { this._note(m, tt, 0.75, 0.2); tt += ds[i] * h; });
      }
      if (bar % 8 === 0 && k === 0 && this.warStep > 0) this._gong(t, 0.6);
      this.warT += h; this.warStep++;
    }
  }

  _schedule() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, ahead = now + 0.45;
    if (!this.on) { this.phrase = null; this.next = 0; this.warT = 0; return; }
    if (this.style !== this.mood) {   // сэдэв солигдлоо: хуучин хэллэгийг орхиж, шинэ өнгөөр
      this.style = this.mood; this.phrase = null; this.next = now + 0.3; this.warT = 0;
      const t = now; this.drums.gain.cancelScheduledValues(t); this.drums.gain.setValueAtTime(this.drums.gain.value, t);
      this.drums.gain.linearRampToValueAtTime(this.style === 'war' ? DRUM_LEVEL : 0, t + 1.2);
      this.wet.gain.setTargetAtTime((STYLE[this.style] || STYLE.calm).wet, t, 0.8);
      this._applyGain(0.8);
    }
    if (this.style === 'war') { this._scheduleWar(now, ahead); return; }
    const st = STYLE[this.style] || STYLE.calm;
    if (!this.phrase) { if (this.next > ahead) return; this._newPhrase(Math.max(now + 0.05, this.next), st); }
    const ph = this.phrase;
    while (ph.i < ph.notes.length && ph.t <= ahead) {
      const n = ph.notes[ph.i++], tt = ph.t + (Math.random() - 0.5) * 0.03, pan = (Math.random() - 0.5) * 0.5;
      this._note(n.m, tt, n.v * st.gain, pan);
      if (n.fifth) this._note(SCALE[Math.max(0, SCALE.indexOf(n.m) - 3)], tt + 0.04, n.v * st.gain * 0.6, -pan);   // доор нь тав дахь
      ph.t += n.d;
    }
    if (ph.i >= ph.notes.length) { this.next = ph.t + st.beat * rnd(st.rest[0], st.rest[1]); this.phrase = null; }
  }

  _applyGain(sec) {
    const target = this.on ? this.vol * (this.mood === 'war' ? 0.9 : this.mood === 'culture' ? 1.3 : 1) * (this.speaking ? 0.8 : 1) : 0;
    if (Math.abs(target - (this._target ?? -1)) < 1e-3) return;
    const t = this.ctx.currentTime, g = this.out.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(target, t + sec);
    this._target = target;
  }

  // Хүрээ бүрт (эсвэл тогтмол давтамжтай): cfg = lesson.music, on = яриа энд сонсогдож байгаа эсэх, mood = segment.mood
  update(cfg, on, speaking, mood) {
    if (!this.ctx) { const c = this.getCtx(); if (!c || !cfg) return; this._init(c); }
    if (cfg?.volume != null) this.vol = cfg.volume;
    const want = !!cfg && on, was = this.on;
    this.mood = mood === 'war' || mood === 'culture' ? mood : 'calm';
    this.speaking = !!speaking;
    if (want !== was) { this.on = want; if (want) { this.next = 0; this.style = null; } this._applyGain(want ? 2.0 : 1.5); }   // эхлэхэд 2 сек, зогсоход 1.5 сек
    else if (want) this._applyGain(0.6);
  }
}
