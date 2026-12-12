// Үзмэрийн дуу: файлгүй, Web Audio-р хөтөч дотор нийлэгжүүлнэ (js/props.js, js/exhibits.js).
// Бүгд ctx (AudioContext эсвэл OfflineAudioContext) авч ctx.destination руу шууд тоглуулна.

// Цохих дуу: үндсэн авиа + гармоник бус хэсгүүд ([харьцаа, хүч, унтрах сек]) + цохилтын богино «тык».
// Файлгүй, Web Audio-р нийлэгжүүлнэ; цохих бүрт өндөр нь бага зэрэг өөр. items[key].sound = түлхүүр.
export const SOUNDS = {
  porcelain: { f0: 980, gain: 0.15, click: 2500, parts: [[1, 1, 2.6], [1.0035, 0.55, 2.3], [2.32, 0.42, 1.3], [4.22, 0.2, 0.7], [6.71, 0.1, 0.4], [9.4, 0.05, 0.22]] },
  // гурван өнгийн ваар: паалантай шавар — нам, богино «тог»
  pottery: { f0: 410, gain: 0.2, click: 900, parts: [[1, 1, 0.32], [2.08, 0.5, 0.2], [3.86, 0.25, 0.12], [5.9, 0.1, 0.07]] },
  // хүрэл зоос: тод, удаан дуугарах «дин»
  bronze: { f0: 1650, gain: 0.12, click: 3500, parts: [[1, 1, 1.9], [1.006, 0.6, 1.7], [2.76, 0.5, 1.1], [5.4, 0.25, 0.6], [8.93, 0.12, 0.35]] },
  // хөдөлгөөнт үсгийн нэг шатаасан шавар үсэг: жижиг, хатуу «тик»
  claybit: { f0: 1900, gain: 0.24, click: 2600, parts: [[1, 1, 0.06], [2.43, 0.5, 0.035], [4.1, 0.25, 0.02]] },
};
export function strikeSound(ctx, P, vel = 1, delay = 0, fs = 1) {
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
export const whiteNoise = (ctx, dur) => {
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
export function fireSound(ctx) {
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

// ---------- Үзмэрийн «хэрэглээг үзүүлэх», хагарах дуу (js/exhibits.js) ----------
const env = (g, pts) => { g.gain.setValueAtTime(0.0001, pts[0][0]); for (const [t, v] of pts.slice(1)) g.gain.exponentialRampToValueAtTime(v, t); };
const noiseSrc = (ctx, dur) => { const s = ctx.createBufferSource(); s.buffer = whiteNoise(ctx, dur); return s; };
const filt = (ctx, type, f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
const outGain = (ctx, v) => { const g = ctx.createGain(); g.gain.value = v; g.connect(ctx.destination); return g; };

// Морь янцгаах: хөрөөн долгион өндөр рүү гараад чичирсээр доошилно (хоёр формант шүүлтүүр) + амьсгал, төгсгөлд «пүрхийх»
export function neighSound(ctx) {
  const t = ctx.currentTime + 0.02, out = outGain(ctx, 0.3);
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(480, t); o.frequency.exponentialRampToValueAtTime(1050, t + 0.16);
  o.frequency.exponentialRampToValueAtTime(820, t + 0.5); o.frequency.exponentialRampToValueAtTime(520, t + 1.0); o.frequency.exponentialRampToValueAtTime(330, t + 1.3);
  const vib = ctx.createOscillator(), vg = ctx.createGain();
  vib.frequency.setValueAtTime(14, t); vib.frequency.linearRampToValueAtTime(22, t + 1.2);
  vg.gain.setValueAtTime(20, t); vg.gain.linearRampToValueAtTime(110, t + 0.5); vg.gain.linearRampToValueAtTime(70, t + 1.3);
  vib.connect(vg).connect(o.frequency);
  const mix = ctx.createGain(); mix.gain.value = 1.4;
  o.connect(filt(ctx, 'bandpass', 1000, 3)).connect(mix); o.connect(filt(ctx, 'bandpass', 2400, 4)).connect(mix);
  const am = ctx.createGain(); am.gain.value = 0.7;
  const trem = ctx.createOscillator(), tg = ctx.createGain(); trem.frequency.value = 16; tg.gain.value = 0.3; trem.connect(tg).connect(am.gain);
  const g = ctx.createGain(); env(g, [[t], [t + 0.06, 1], [t + 0.9, 0.7], [t + 1.35, 0.0001]]);
  mix.connect(am).connect(g).connect(out);
  const n = noiseSrc(ctx, 1.6), ng = ctx.createGain(); env(ng, [[t], [t + 0.1, 0.25], [t + 1.2, 0.15], [t + 1.5, 0.0001]]);
  n.connect(filt(ctx, 'bandpass', 1600, 0.8)).connect(ng).connect(out);
  const sn = noiseSrc(ctx, 0.3), sg = ctx.createGain(); env(sg, [[t + 1.45], [t + 1.48, 0.9], [t + 1.72, 0.0001]]);
  sn.connect(filt(ctx, 'lowpass', 700)).connect(sg).connect(out);
  for (const x of [o, vib, trem]) { x.start(t); x.stop(t + 1.4); }
  n.start(t); sn.start(t + 1.45);
}

// Туурай тавцанд буух модон «тах»
export function clopSound(ctx, delay = 0) {
  const t = ctx.currentTime + 0.01 + delay, out = outGain(ctx, 0.4);
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.05);
  env(g, [[t], [t + 0.003, 1], [t + 0.08, 0.0001]]); o.connect(g).connect(out); o.start(t); o.stop(t + 0.1);
  const n = noiseSrc(ctx, 0.05), ng = ctx.createGain(); env(ng, [[t], [t + 0.002, 0.8], [t + 0.04, 0.0001]]);
  n.connect(filt(ctx, 'bandpass', 1800, 1.5)).connect(ng).connect(out); n.start(t);
}

// Хүнд төмөр зоосны боодол унах: нам «түг» + төмөр шажигнах
const IRON = { f0: 520, gain: 0.1, click: 1500, parts: [[1, 1, 0.25], [2.7, 0.5, 0.15], [5.1, 0.3, 0.08]] };
export function thudSound(ctx, delay = 0) {
  const t = ctx.currentTime + 0.01 + delay, out = outGain(ctx, 0.5);
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(85, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.3);
  env(g, [[t], [t + 0.005, 1], [t + 0.35, 0.0001]]); o.connect(g).connect(out); o.start(t); o.stop(t + 0.4);
  const n = noiseSrc(ctx, 0.25), ng = ctx.createGain(); env(ng, [[t], [t + 0.004, 0.6], [t + 0.2, 0.0001]]);
  n.connect(filt(ctx, 'lowpass', 400)).connect(ng).connect(out); n.start(t);
  for (let k = 0; k < 5; k++) strikeSound(ctx, IRON, 0.6 * Math.random() + 0.3, delay + 0.01 + Math.random() * 0.12, 0.8 + Math.random() * 0.5);
}

// Хагарах: цохилтын шуугиан + олон жижиг хэлтэрхий «шингэр» + нам «түг». bright: шаазан 1, шавар ~0.6
const SHARD = { f0: 2400, gain: 0.1, click: 4000, parts: [[1, 1, 0.12], [2.3, 0.5, 0.07], [3.9, 0.3, 0.04]] };
export function shatterSound(ctx, bright = 1) {
  const t = ctx.currentTime + 0.005, out = outGain(ctx, 0.4);
  const n = noiseSrc(ctx, 0.5), ng = ctx.createGain(); env(ng, [[t], [t + 0.005, 0.9], [t + 0.35, 0.0001]]);
  n.connect(filt(ctx, 'highpass', 1800 * bright)).connect(ng).connect(out); n.start(t);
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.15);
  env(g, [[t], [t + 0.004, 0.8], [t + 0.2, 0.0001]]); o.connect(g).connect(out); o.start(t); o.stop(t + 0.25);
  for (let k = 0; k < 18; k++) strikeSound(ctx, SHARD, 0.3 + Math.random() * 0.7, Math.random() ** 1.5 * 0.5, bright * (0.7 + Math.random() * 1.3));
}

// Хэлтэрхийнүүд нийлэх: өгсөх «шингэр» → эцэст нь бүтэн савны дуу
export function mendSound(ctx, kind = 'porcelain') {
  for (let k = 0; k < 6; k++) strikeSound(ctx, SHARD, 0.35, k * 0.07, 0.7 + k * 0.17);
  strikeSound(ctx, SOUNDS[kind] || SOUNDS.porcelain, 0.6, 0.5, 1);
}

// Бэх түрхэх өнхрүүл: зөөлөн шуугиан
export function rollSound(ctx, dur = 0.9) {
  const t = ctx.currentTime + 0.01, out = outGain(ctx, 0.4);
  const n = noiseSrc(ctx, dur), g = ctx.createGain(); env(g, [[t], [t + 0.08, 0.8], [t + dur * 0.8, 0.5], [t + dur, 0.0001]]);
  n.connect(filt(ctx, 'lowpass', 600)).connect(g).connect(out); n.start(t);
}

// Цаас дарах: нам зөөлөн «түп»
export function pressSound(ctx, delay = 0) {
  const t = ctx.currentTime + 0.01 + delay, out = outGain(ctx, 0.3);
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
  env(g, [[t], [t + 0.01, 0.9], [t + 0.18, 0.0001]]); o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
}

// Жижиг зоос утсанд сүвлэгдэх «тинг»
export function coinTick(ctx, delay = 0) { strikeSound(ctx, SOUNDS.bronze, 0.3, delay, 2.2 + Math.random() * 0.4); }
