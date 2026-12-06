// Хичээл уншигч: хадмал текст, дуу хоолой, амны хөдөлгөөний түвшин (lip-sync).
//
// Дуу хоолойн эх сурвалжийг дараах дарааллаар сонгоно:
//   1. "audio" — хичээлийн segment-д бэлэн дууны файл (mp3) байвал. Амны хөдөлгөөнийг дууны хүчээр (Web Audio) тооцно.
//   2. "mn"    — төхөөрөмж дээр монгол (mn-*) TTS хоолой байвал.
//   3. "ru"    — монгол хоолой байхгүй бол орос хоолойгоор ойролцоо дуудлага (ө→о, ү→у, тоог монгол үгээр).
//   4. "silent"— дуугүй, зөвхөн хадмал текст ба уншлагын хурдаар хөдөлгөөн.

const SENT_SPLIT = /(?<=[.!?…])\s+(?=[«"А-ЯЁӨҮA-Z0-9])/u;

export function splitSentences(text) {
  return text.split(SENT_SPLIT).map((s) => s.trim()).filter(Boolean);
}

// ---------- Тоог монгол үгээр (ru хоолойд зориулав) ----------
const ONES = ['', 'нэг', 'хоёр', 'гурав', 'дөрөв', 'тав', 'зургаа', 'долоо', 'найм', 'ес'];
const ONES_A = ['', 'нэг', 'хоёр', 'гурван', 'дөрвөн', 'таван', 'зургаан', 'долоон', 'найман', 'есөн'];
const TENS = ['', 'арав', 'хорь', 'гуч', 'дөч', 'тавь', 'жар', 'дал', 'ная', 'ер'];
const TENS_A = ['', 'арван', 'хорин', 'гучин', 'дөчин', 'тавин', 'жаран', 'далан', 'наян', 'ерэн'];

// attributive=true: араас нь нэр үг ирэх хэлбэр ("таван зуун наян есөн онд"), false: дангаараа ("зуу гаруй")
export function mnNumber(n, attributive) {
  if (n === 0) return 'тэг';
  if (n >= 10000) return String(n);
  const parts = [];
  const th = Math.floor(n / 1000), h = Math.floor((n % 1000) / 100), t = Math.floor((n % 100) / 10), o = n % 10;
  const last = o ? 'o' : t ? 't' : h ? 'h' : 'th';
  if (th) parts.push((th > 1 ? ONES_A[th] + ' ' : '') + (last === 'th' && !attributive ? 'мянга' : last === 'th' ? 'мянган' : 'мянга'));
  if (h) parts.push((h > 1 ? ONES_A[h] + ' ' : '') + (last === 'h' && !attributive ? 'зуу' : 'зуун'));
  if (t) parts.push(last === 't' && !attributive ? TENS[t] : TENS_A[t]);
  if (o) parts.push(last === 'o' && !attributive ? ONES[o] : ONES_A[o]);
  return parts.join(' ');
}

export function mnDigitsToWords(text) {
  return text.replace(/\d+/g, (m, offset, s) => {
    const next = s.slice(offset + m.length).match(/^\s*([А-Яа-яЁёӨөҮү]+)/u);
    const attributive = !!next && !/^гаруй/i.test(next[1]);
    return mnNumber(Number(m), attributive);
  });
}

function approxForRussian(text) {
  return mnDigitsToWords(text).replace(/ө/g, 'о').replace(/Ө/g, 'О').replace(/ү/g, 'у').replace(/Ү/g, 'У');
}

function waitVoices(timeout = 1500) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve([]);
    const v = speechSynthesis.getVoices();
    if (v.length) return resolve(v);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, timeout);
  });
}

export class Narrator {
  constructor({ onChange = () => {} } = {}) {
    this.onChange = onChange;
    this.lesson = null;
    this.seg = 0;
    this.part = 0;
    this.playing = false;
    this.speaking = false;
    this.muted = false;
    this.mode = null;        // 'audio' | 'mn' | 'ru' | 'silent'
    this.voice = null;
    this._timer = 0;
    this._utter = null;
    this._audio = null;
    this._analyser = null;
    this._buf = null;
    this._token = 0;
  }

  async load(url) {
    if (this.lesson && this.lesson.__url === url) return this.lesson;
    this.stop();
    const res = await fetch(url);
    if (!res.ok) throw new Error('lesson ' + res.status);
    const lesson = await res.json();
    lesson.__url = url;
    lesson.segments.forEach((s) => {
      s.sentences = splitSentences(s.text);
      s.parts = [...(s.heading ? [s.heading] : []), ...s.sentences]; // уншигдах хэсгүүд
    });
    this.lesson = lesson;
    this.seg = 0; this.part = 0;
    this._emit();
    return lesson;
  }

  // Хичээл бүхэлдээ нэг бичлэгтэй (lesson.audio) бөгөөд segment бүр clip [эхлэх, дуусах], өгүүлбэр бүр cues-тэй эсэх
  _hasClip(s) { return !!(this.lesson.audio && s.clip); }
  _headOff(s) { return s.heading ? 1 : 0; }

  async _chooseMode() {
    const s = this.lesson.segments[this.seg];
    if ((s.audio || this._hasClip(s)) && !this.muted) return 'audio';
    if (this.muted) return 'silent';
    if (!this.voice) {
      const voices = await waitVoices();
      const mn = voices.find((v) => /^mn/i.test(v.lang));
      const ru = voices.find((v) => /^ru/i.test(v.lang));
      this.voice = mn || ru || null;
      this._voiceKind = mn ? 'mn' : ru ? 'ru' : null;
    }
    return this._voiceKind || 'silent';
  }

  // ---------- Удирдлага ----------
  async play() {
    if (!this.lesson) return;
    if (this.seg >= this.lesson.segments.length) { this.seg = 0; this.part = 0; }
    this.playing = true;
    this._unlockAudio();
    this._emit();
    this._speakCurrent();
  }
  // Хэрэглэгч товч дарах үед (gesture) дууг "нээнэ" — дараа нь автоматаар (жишээ нь marker олдоход) тоглуулж болно (iOS).
  unlock() {
    this._unlockAudio();
    if (!this.lesson?.audio) return;
    const a = this._ensureAudio(), src = new URL(this.lesson.audio, document.baseURI).href;
    if (a.src !== src) a.src = src;
    a.muted = true;
    a.play().then(() => { if (!this.playing) a.pause(); a.muted = !!this.quiet; }).catch(() => { a.muted = !!this.quiet; });
  }
  pause() { this.playing = false; this._halt(); this._emit(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  stop() { this.pause(); this.seg = 0; this.part = 0; this._emit(); }
  next() { this._jump(this.seg + 1); }
  prev() { this._jump(this.part > 0 ? this.seg : this.seg - 1); }
  setMuted(m) { this.muted = m; if (this.playing) { this._halt(); this._speakCurrent(); } this._emit(); }
  // Дуугүй ч бичлэгийн цагаар явна (ангид дууг ганц чанга яригчаас гаргаж, шилнүүд зөвхөн дүрс, хадмал харуулна)
  setQuiet(q) { this.quiet = !!q; if (this._audio) this._audio.muted = this.quiet; }

  // Багшийн төхөөрөмжөөс ирсэн төлөвт тааруулна: бичлэгийн t секунд, тоглож байгаа эсэх.
  // Зөрүү 0.35 сек-ээс бага бол юу ч хийхгүй (тасалдалгүй), их бол тухайн segment/өгүүлбэрт үсэрнэ.
  syncTo(t, playing) {
    const L = this.lesson;
    if (!L?.audio) return;
    const segs = L.segments;
    let si = segs.findIndex((s) => s.clip && t < s.clip[1]);
    if (si < 0) si = segs.length - 1;
    const s = segs[si], cues = s.cues || [];
    let k = 0;
    while (k + 1 < cues.length && t >= cues[k + 1][0] - 0.05) k++;
    if (!playing) {
      if (this.playing) this.pause();
      if (this.seg !== si || this.part !== this._headOff(s) + k) { this.seg = si; this.part = this._headOff(s) + k; this._emit(); }
      if (this._audio && Math.abs(this._audio.currentTime - t) > 0.35) this._audio.currentTime = t;
      return;
    }
    const a = this._audio;
    if (this.playing && this.mode === 'audio' && si === this.seg && a && !a.paused && Math.abs(a.currentTime - t) < 0.35) return;
    this.seg = si; this.part = this._headOff(s) + k; this._seekTo = t;
    this.playing = true;
    this._halt();
    this._emit();
    this._speakCurrent();
  }

  _jump(seg) {
    if (!this.lesson) return;
    this.seg = Math.max(0, Math.min(seg, this.lesson.segments.length - 1));
    this.part = 0;
    this._halt();
    if (this.playing) this._speakCurrent();
    this._emit();
  }

  _halt() {
    this._token++;
    clearTimeout(this._timer);
    clearInterval(this._clipTimer);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (this._audio) this._audio.pause();
    this._setSpeaking(false);
  }

  _setSpeaking(v) { if (this.speaking !== v) { this.speaking = v; this._emit(); } }

  _advance() {
    const segs = this.lesson.segments;
    const s = segs[this.seg];
    if (this.mode !== 'audio' && this.part + 1 < s.parts.length) this.part++;
    else { this.seg++; this.part = 0; }
    if (this.seg >= segs.length) { this.playing = false; this.seg = segs.length; this._setSpeaking(false); this._emit(); return; }
    this._emit();
    this._speakCurrent();
  }

  async _speakCurrent() {
    const token = ++this._token;
    this.mode = await this._chooseMode();
    if (token !== this._token || !this.playing) return;
    const s = this.lesson.segments[this.seg];
    this._emit();

    if (this.mode === 'audio' && this._hasClip(s)) { this._playClip(token); return; }
    if (this.mode === 'audio') {
      const a = this._ensureAudio();
      a.src = s.audio;
      a.currentTime = 0;
      a.onended = () => { if (token === this._token) { this._setSpeaking(false); this._timer = setTimeout(() => this._advance(), 350); } };
      a.onerror = () => { if (token === this._token) { s.audio = null; this._speakCurrent(); } }; // файл олдохгүй бол TTS руу шилжинэ
      this._setSpeaking(true);
      a.play().catch(() => { this.playing = false; this._setSpeaking(false); this._emit(); });
      return;
    }

    const text = s.parts[this.part];
    const isHeading = !!s.heading && this.part === 0;
    if (this.mode === 'mn' || this.mode === 'ru') {
      const u = new SpeechSynthesisUtterance(this.mode === 'ru' ? approxForRussian(text) : text);
      u.voice = this.voice;
      u.lang = this.voice.lang;
      u.rate = this.mode === 'ru' ? 0.9 : 0.95;
      u.pitch = 0.85; // нас тогтсон эрэгтэй хоолой мэт
      u.onstart = () => token === this._token && this._setSpeaking(true);
      u.onend = () => {
        if (token !== this._token) return;
        this._setSpeaking(false);
        this._timer = setTimeout(() => this._advance(), isHeading ? 500 : 250);
      };
      u.onerror = (e) => {
        if (token !== this._token || e.error === 'interrupted' || e.error === 'canceled') return;
        this._voiceKind = 'silent'; this._speakCurrent();
      };
      this._utter = u; // GC-д устгагдахаас сэргийлнэ (Chrome)
      speechSynthesis.speak(u);
      return;
    }

    // silent: уншлагын хурдаар (≈14 тэмдэгт/сек)
    this._setSpeaking(true);
    const dur = Math.min(12, Math.max(1.4, text.length / 14)) * 1000;
    this._timer = setTimeout(() => {
      if (token !== this._token) return;
      this._setSpeaking(false);
      this._timer = setTimeout(() => this._advance(), isHeading ? 500 : 300);
    }, dur);
  }

  // Нэг бичлэгээс тухайн segment-ийн хэсгийг тоглуулна. Дараагийн segment шууд үргэлжилдэг тул
  // бичлэгийг зогсоолгүй цааш тоглуулж, одоогийн өгүүлбэрийг (part) cues-ээр шинэчилнэ.
  _playClip(token) {
    const a = this._ensureAudio();
    const segs = this.lesson.segments;
    const s = segs[this.seg];
    const src = new URL(this.lesson.audio, document.baseURI).href;
    const cue = s.cues?.[Math.max(0, this.part - this._headOff(s))];
    const from = this._seekTo ?? (cue ? cue[0] : s.clip[0]);   // багшийн төлөвт тааруулахад яг тэр агшнаас
    this._seekTo = null;
    if (a.src !== src) a.src = src;
    a.onended = null;
    a.onerror = () => { if (token === this._token) { this.lesson.audio = null; this._speakCurrent(); } }; // бичлэг олдохгүй бол TTS руу
    const seek = () => { if (Math.abs(a.currentTime - from) > 0.25 || a.paused) a.currentTime = Math.max(0, from - 0.05); };
    if (a.readyState >= 1) seek(); else a.addEventListener('loadedmetadata', seek, { once: true }); // iOS: metadata-гүй үед seek ажиллахгүй
    this._setSpeaking(true);
    a.play().catch(() => { this.playing = false; this._setSpeaking(false); this._emit(); });
    clearInterval(this._clipTimer);
    this._clipTimer = setInterval(() => {
      if (token !== this._token) return;
      const t = a.currentTime, cur = segs[this.seg];
      // Одоогийн өгүүлбэр
      const cues = cur.cues || [];
      let k = 0;
      while (k + 1 < cues.length && t >= cues[k + 1][0] - 0.05) k++;
      const part = this._headOff(cur) + k;
      // Өгүүлбэр хоорондын завсарт ам хаагдана
      this._setSpeaking(!cues.length || (t >= cues[k][0] - 0.05 && t <= cues[k][1] + 0.08));
      if (part !== this.part) { this.part = part; this._emit(); }
      if (t < cur.clip[1] + 0.05 && !a.ended) return;
      // Segment дууслаа
      const next = segs[this.seg + 1];
      if (next && this._hasClip(next) && Math.abs(next.clip[0] - cur.clip[1]) < 1.5 && !a.ended) {
        this.seg++; this.part = this._headOff(next); this._emit(); // зогсоолгүй үргэлжилнэ
        return;
      }
      clearInterval(this._clipTimer);
      a.pause();
      this._setSpeaking(false);
      this.part = cur.parts.length - 1;
      this._timer = setTimeout(() => this._advance(), 350);
    }, 50);
  }

  // ---------- Аудио ----------
  _ensureAudio() {
    if (!this._audio) {
      this._audio = new Audio();
      this._audio.preload = 'auto';
      this._audio.crossOrigin = 'anonymous';
      this._audio.muted = !!this.quiet;
    }
    this._unlockAudio();
    return this._audio;
  }
  _unlockAudio() {
    // Хэрэглэгч товч дарсан үед (gesture) AudioContext-ийг эхлүүлнэ
    try {
      if (!this._ctx) this._ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this._ctx.state === 'suspended') this._ctx.resume();
      if (this._audio && !this._analyser) {
        const src = this._ctx.createMediaElementSource(this._audio);
        this._analyser = this._ctx.createAnalyser();
        this._analyser.fftSize = 512;
        this._buf = new Float32Array(this._analyser.fftSize);
        src.connect(this._analyser);
        this._analyser.connect(this._ctx.destination);
      }
    } catch { /* Web Audio байхгүй бол дуурайлгасан хөдөлгөөн ашиглана */ }
  }

  // ---------- Амны нээлт 0..1 ----------
  level(t) {
    if (!this.speaking) return 0;
    if (this.mode === 'audio' && this._analyser && !this.quiet) {   // дуугүй үед дууны хүч 0 тул дуурайлгана
      this._analyser.getFloatTimeDomainData(this._buf);
      let sum = 0;
      for (let i = 0; i < this._buf.length; i++) sum += this._buf[i] * this._buf[i];
      const rms = Math.sqrt(sum / this._buf.length);
      return Math.min(1, Math.max(0, (rms - 0.015) * 4.5));
    }
    // TTS / silent: үе үеэр нээгдэж хаагдах дуурайлгал
    const syll = Math.abs(Math.sin(t * 10.5 + Math.sin(t * 2.7) * 1.6));
    const phrase = 0.65 + 0.35 * Math.sin(t * 1.9);
    return Math.min(1, syll * phrase * 1.1);
  }

  // ---------- Дагалдах үзүүлэнд (газрын зураг): одоогийн segment ба өгүүлбэр ----------
  // started = хичээл нэг ч удаа эхэлсэн эсэх. Segment бүр тусдаа бичлэгтэй (s.audio) үед өгүүлбэрийн хугацаа
  // мэдэгдэхгүй тул бичлэгийн явцыг өгүүлбэрийн үсгийн тоогоор хувааж тооцно.
  cue() {
    const L = this.lesson;
    if (!L) return null;
    const n = L.segments.length, seg = Math.min(this.seg, n - 1), s = L.segments[seg];
    const started = this.playing || this.seg > 0 || this.part > 0;
    if (this.seg >= n) return { seg, sentence: s.sentences.length - 1, started };
    const h = this._headOff(s);
    if (this.mode === 'audio' && !this._hasClip(s) && this._audio && this._audio.duration > 0) {
      const f = this._audio.currentTime / this._audio.duration;
      const lens = s.parts.map((p) => p.length + 8), tot = lens.reduce((a, b) => a + b, 0);
      let acc = 0, i = 0;
      while (i < lens.length - 1 && (acc + lens[i]) / tot <= f) acc += lens[i++];
      return { seg, sentence: Math.max(0, i - h), started };
    }
    return { seg, sentence: Math.max(0, this.part - h), started };
  }

  // Хоёр ба түүнээс олон дүртэй хичээлд segment-ийн яригч (заагаагүй бол өмнөх segment-ийнх, эхнийх нь lesson.speaker)
  speakerAt(i) {
    const segs = this.lesson?.segments || [];
    for (let j = Math.min(i, segs.length - 1); j >= 0; j--) if (segs[j].speaker) return segs[j].speaker;
    return this.lesson?.speaker || null;
  }

  // ---------- UI-д зориулсан төлөв ----------
  state() {
    const L = this.lesson;
    if (!L) return null;
    const total = L.segments.length;
    const ended = this.seg >= total;
    const s = L.segments[Math.min(this.seg, total - 1)];
    // Тухайн segment-ийн бүлгийн гарчиг (өмнөх heading-ийг үргэлжлүүлэн харуулна)
    let heading = null;
    for (let i = Math.min(this.seg, total - 1); i >= 0; i--) if (L.segments[i].heading) { heading = L.segments[i].heading; break; }
    const speaker = this.speakerAt(Math.min(this.seg, total - 1));
    const clip = this.mode === 'audio' && this._hasClip(s); // нэг бичлэг: өгүүлбэр бүрийн хугацаа мэдэгдэнэ
    const h = s.heading ? 1 : 0;
    const activeSentence = clip ? Math.max(0, this.part - h) : this.mode === 'audio' ? -1 : this.part - h;
    return {
      title: L.title, subtitle: L.subtitle, heading, sentences: s.sentences, activeSentence,
      speaker, speakerName: L.speakers?.[speaker] || "",
      headingActive: !!s.heading && this.part === 0 && this.mode !== 'audio',
      index: Math.min(this.seg, total - 1) + 1, total, ended,
      playing: this.playing, speaking: this.speaking, mode: this.mode, muted: this.muted,
    };
  }

  _emit() { try { this.onChange(this.state()); } catch (e) { console.error(e); } }
}
