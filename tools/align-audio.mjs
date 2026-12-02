// Хичээлийн бүх текстийг нэг дор уншсан бичлэгийг (mp3) өгүүлбэр бүртэй нь тааруулж, lesson JSON-д хугацааг бичнэ.
//
// Хэрэглээ:
//   1) Бичлэгээ lessons/lesson1/lesson1.mp3 болгон хуулна (гарчгуудыг уншаагүй, зөвхөн үндсэн текст).
//   2) Хөтөч дээр завсруудыг олно: node tools/serve.mjs 8080 ажиллуулаад
//      http://localhost:8080/tools/align-audio.html?a=lessons/lesson1/lesson1.mp3 нээж гарсан JSON-ийг gaps.json болгон хадгална.
//   3) node tools/align-audio.mjs lessons/lesson1.json lessons/lesson1/lesson1.mp3 gaps.json
//
// Үр дүн: lesson.audio = mp3 зам, segment бүрд clip: [эхлэх, дуусах] (сек), cues: [[эхлэх, дуусах], ...] (өгүүлбэр бүр).
// Арга: өгүүлбэрийн тэмдэгтийн тоо / уншлагын хурд ≈ үргэлжлэх хугацаа гэж үзээд, өгүүлбэрийн хил бүрийг
// дуугүй завсруудын аль нэгтэй нь динамик програмчлалаар (нийт квадрат алдаа хамгийн бага) тааруулна.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';

const [lessonPath, audioPath, gapsPath] = process.argv.slice(2);
if (!gapsPath) {
  console.error('Хэрэглээ: node tools/align-audio.mjs lessons/lesson1.json lessons/lesson1/lesson1.mp3 gaps.json');
  process.exit(1);
}
const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const { splitSentences } = await import(pathToFileURL(resolve(root, 'js/narrator.js')));
const lesson = JSON.parse(readFileSync(lessonPath, 'utf8'));
const { duration: DUR, start: START = 0, gaps } = JSON.parse(readFileSync(gapsPath, 'utf8')); // gaps: [[эхлэх, урт], ...]

const units = [];
lesson.segments.forEach((s, si) => splitSentences(s.text).forEach((text) => units.push({ si, text })));
const N = units.length, G = gaps.length;
if (G < N - 1) { console.error(`Завсар хүрэлцэхгүй: ${G} < ${N - 1}. Бичлэгт бүх текст байгаа эсэхийг шалгана уу.`); process.exit(1); }
const c = units.map((u) => u.text.length);
const ends = gaps.map((g) => g[0] + g[1]);

let best = null;
for (let rate = 10; rate <= 26; rate += 0.25) { // тэмдэгт/сек
  const cost = (k, a, b) => ((b - a) - c[k] / rate) ** 2;
  const dp = Array.from({ length: N - 1 }, () => new Float64Array(G).fill(Infinity));
  const par = Array.from({ length: N - 1 }, () => new Int32Array(G).fill(-1));
  for (let j = 0; j < G; j++) dp[0][j] = cost(0, START, gaps[j][0]);
  for (let k = 1; k < N - 1; k++) for (let j = k; j < G; j++) for (let i = k - 1; i < j; i++) {
    const v = dp[k - 1][i] + cost(k, ends[i], gaps[j][0]);
    if (v < dp[k][j]) { dp[k][j] = v; par[k][j] = i; }
  }
  let bj = -1, bv = Infinity;
  for (let j = N - 2; j < G; j++) { const v = dp[N - 2][j] + cost(N - 1, ends[j], DUR); if (v < bv) { bv = v; bj = j; } }
  if (bj >= 0 && (!best || bv < best.cost)) {
    const path = []; let j = bj;
    for (let k = N - 2; k >= 0; k--) { path.unshift(j); j = par[k][j]; }
    best = { cost: bv, rate, path };
  }
}
const rms = Math.sqrt(best.cost / N);
console.log(`Уншлагын хурд ≈ ${best.rate} тэмдэгт/сек, дундаж алдаа ${rms.toFixed(2)} сек`);

const r2 = (x) => Math.round(x * 100) / 100;
let t = START;
units.forEach((u, k) => {
  const e = k < N - 1 ? gaps[best.path[k]][0] : DUR;
  const seg = lesson.segments[u.si];
  (seg.cues ||= []).push([r2(t), r2(e)]);
  t = k < N - 1 ? ends[best.path[k]] : DUR;
});
for (const s of lesson.segments) {
  delete s.audio;
  s.clip = [s.cues[0][0], s.cues[s.cues.length - 1][1]];
}
lesson.audio = audioPath.replace(/\\/g, '/');
// JSON-д clip/cues-ийг нэг мөрөнд бичиж уншихад хялбар болгоно
let json = JSON.stringify(lesson, null, 2);
json = json.replace(/\[\s+([\d.]+),\s+([\d.]+)\s+\]/g, '[$1, $2]');                 // [эхлэх, дуусах]
json = json.replace(/"cues": \[\s+([\s\S]*?)\s+\]/g, (m, inner) => `"cues": [${inner.replace(/,\s+/g, ', ')}]`);
writeFileSync(lessonPath, json + '\n');
console.log(`${lessonPath}: ${lesson.segments.length} хэсэг, ${N} өгүүлбэр, бичлэг ${DUR.toFixed(1)} сек`);
if (rms > 1) console.warn('Анхаар: алдаа их байна. Бичлэг тексттэй таарахгүй байж магадгүй.');
