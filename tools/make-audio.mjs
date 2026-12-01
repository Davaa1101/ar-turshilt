// Хичээлийн segment бүрийг монгол хоолойгоор (Azure Speech, mn-MN) mp3 болгож, lesson JSON-д "audio" замыг нэмнэ.
// Утасны хөтчүүдэд монгол TTS хоолой бараг байдаггүй тул бэлэн бичлэг хамгийн найдвартай.
//
// Хэрэглээ:
//   node tools/make-audio.mjs lessons/lesson1.json
//     -> Azure Speech түлхүүрийг (дэлгэцэнд * болж харагдана) болон бүс нутгийг (жишээ нь eastasia) асууна.
//        Түлхүүр command history-д үлдэхгүй, файлд хадгалагдахгүй.
//   node tools/make-audio.mjs lessons/lesson1.json --dry    -> Azure руу хандахгүй, SSML-ийг л хэвлэнэ
//   Орчны хувьсагчаар өгч болно: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION
//
// Хоолой: lesson.voice.azureVoice (анхдагч mn-MN-BataaNeural — эрэгтэй; эмэгтэй: mn-MN-YesuiNeural)
//
// Өөрийн хоолойгоор бичсэн бол: lessons/lesson1/01.mp3, 02.mp3 ... гэж нэрлээд JSON-ийн segment-д
//   "audio": "lessons/lesson1/01.mp3" гэж нэмэхэд хангалттай (энэ скрипт хэрэггүй).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import readline from 'node:readline';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const dry = args.includes('--dry');
if (!file) {
  console.error('Хэрэглээ: node tools/make-audio.mjs lessons/lesson1.json [--dry]');
  process.exit(1);
}

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(question);
        else if (s === '\r\n' || s === '\n' || s === '\r') rl.output.write(s);
        else rl.output.write('*'.repeat(s.length));
      };
    }
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}

const lesson = JSON.parse(readFileSync(file, 'utf8'));
const voice = lesson.voice?.azureVoice || 'mn-MN-BataaNeural';
const outDir = join(dirname(file), basename(file, '.json'));
const xmlEsc = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
const ssmlFor = (seg) => {
  const body = (seg.heading ? `<s>${xmlEsc(seg.heading)}</s><break time="600ms"/>` : '') + xmlEsc(seg.text);
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="mn-MN">`
    + `<voice name="${voice}"><prosody rate="-5%">${body}</prosody></voice></speak>`;
};

if (dry) {
  console.log(`voice: ${voice}\nout:   ${outDir.replace(/\\/g, '/')}/NN.mp3\nsegments: ${lesson.segments.length}`);
  console.log(`chars: ${lesson.segments.reduce((n, s) => n + (s.heading || '').length + s.text.length, 0)}`);
  console.log('\nSSML #1:\n' + ssmlFor(lesson.segments[0]));
  process.exit(0);
}

const key = process.env.AZURE_SPEECH_KEY || await ask('Azure Speech түлхүүр (KEY 1): ', true);
const region = (process.env.AZURE_SPEECH_REGION || await ask('Бүс нутаг (Location/Region, жишээ нь eastasia): ')).toLowerCase().replace(/\s+/g, '');
if (!key || !region) { console.error('Түлхүүр болон бүс нутаг хоёулаа шаардлагатай.'); process.exit(1); }

mkdirSync(outDir, { recursive: true });
console.log(`\nХоолой: ${voice}, бүс: ${region}. ${lesson.segments.length} хэсэг үүсгэж байна…`);

for (const [i, seg] of lesson.segments.entries()) {
  const name = String(i + 1).padStart(2, '0') + '.mp3';
  let res;
  try {
    res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'ar-turshilt-make-audio',
      },
      body: ssmlFor(seg),
    });
  } catch (e) {
    console.error(`#${i + 1}: сүлжээний алдаа (${e.cause?.code || e.message}). Бүс нутгийн нэрийг шалгана уу: "${region}"`);
    process.exit(1);
  }
  if (!res.ok) {
    const hint = res.status === 401 ? ' — түлхүүр буруу эсвэл өөр бүс нутгийнх байна'
      : res.status === 429 ? ' — хэт олон хүсэлт, хэсэг хүлээгээд дахин ажиллуулна уу'
      : res.status === 400 ? ' — хоолой энэ бүс нутагт байхгүй байж магадгүй' : '';
    console.error(`#${i + 1}: HTTP ${res.status}${hint}\n${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(join(outDir, name), buf);
  seg.audio = `${outDir.replace(/\\/g, '/')}/${name}`;
  console.log(`  ✓ ${seg.audio}  (${(buf.length / 1024).toFixed(0)} KB)`);
}
writeFileSync(file, JSON.stringify(lesson, null, 2) + '\n');
console.log(`\nБүгд бэлэн: ${lesson.segments.length} файл. ${file} шинэчлэгдлээ.`);
