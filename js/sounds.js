// Үзмэрийн дуу: файлгүй, Web Audio-р хөтөч дотор нийлэгжүүлнэ (js/props.js, js/exhibits.js).
// Бүгд ctx (AudioContext эсвэл OfflineAudioContext) авч ctx.destination руу шууд тоглуулна.
// Багшийн хүсэлтээр (2026-12-15) шуугиан маягийн дууг (цаас шаржигнах, бэх өнхрүүлэх, луужин эргэлдэх, үсэг шажигнах,
// морь янцгаах, хагарах шуугиан г.м.) бүгдийг хассан: зөвхөн шаазан, хүрэл зоос, шавар савыг цохих дуу (+ галт жад) үлдэв.

// Цохих дуу: үндсэн авиа + гармоник бус хэсгүүд ([харьцаа, хүч, унтрах сек]) + цохилтын богино «тык».
// Файлгүй, Web Audio-р нийлэгжүүлнэ; цохих бүрт өндөр нь бага зэрэг өөр. items[key].sound = түлхүүр.
export const SOUNDS = {
  porcelain: { f0: 980, gain: 0.15, click: 2500, parts: [[1, 1, 2.6], [1.0035, 0.55, 2.3], [2.32, 0.42, 1.3], [4.22, 0.2, 0.7], [6.71, 0.1, 0.4], [9.4, 0.05, 0.22]] },
  // гурван өнгийн ваар: паалантай шавар — нам, богино «тог»
  pottery: { f0: 410, gain: 0.2, click: 900, parts: [[1, 1, 0.32], [2.08, 0.5, 0.2], [3.86, 0.25, 0.12], [5.9, 0.1, 0.07]] },
  // хүрэл зоос: тод, удаан дуугарах «дин»
  bronze: { f0: 1650, gain: 0.12, click: 3500, parts: [[1, 1, 1.9], [1.006, 0.6, 1.7], [2.76, 0.5, 1.1], [5.4, 0.25, 0.6], [8.93, 0.12, 0.35]] },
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
// items[key].sound (porcelain | pottery | bronze) → цохих дуу. fs = items[key].pitch. Бусад түлхүүр — дуугүй.
export function playSound(ctx, kind, fs = 1, vel = 1) {
  if (SOUNDS[kind]) strikeSound(ctx, SOUNDS[kind], vel, 0, fs);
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

// Хагарах: савны өөрийнх нь чанга цохилт + олон жижиг хэлтэрхий «шингэр» (шуугиангүй). kind = items[key].sound
const SHARD = { f0: 2400, gain: 0.1, click: 4000, parts: [[1, 1, 0.12], [2.3, 0.5, 0.07], [3.9, 0.3, 0.04]] };
export function shatterSound(ctx, kind = 'porcelain', fs = 1) {
  const bright = kind === 'porcelain' ? 1 : 0.6;
  strikeSound(ctx, SOUNDS[kind] || SOUNDS.porcelain, 1.3, 0, fs * 0.9);
  for (let k = 0; k < 16; k++) strikeSound(ctx, SHARD, 0.3 + Math.random() * 0.7, 0.02 + Math.random() ** 1.5 * 0.5, bright * (0.7 + Math.random() * 1.3));
}

// Хэлтэрхийнүүд нийлэх: өгсөх «шингэр» → эцэст нь бүтэн савны дуу
export function mendSound(ctx, kind = 'porcelain', fs = 1) {
  for (let k = 0; k < 6; k++) strikeSound(ctx, SHARD, 0.35, k * 0.07, 0.7 + k * 0.17);
  strikeSound(ctx, SOUNDS[kind] || SOUNDS.porcelain, 0.6, 0.5, fs);
}

// Жижиг зоос утсанд сүвлэгдэх «тинг»
export function coinTick(ctx, delay = 0) { strikeSound(ctx, SOUNDS.bronze, 0.3, delay, 2.2 + Math.random() * 0.4); }
