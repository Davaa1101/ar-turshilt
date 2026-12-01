// Хичээлийн segment бүрийг монгол хоолойгоор (Azure Speech, mn-MN) mp3 болгож, lesson JSON-д "audio" замыг нэмнэ.
// Утасны хөтчүүдэд монгол TTS хоолой бараг байдаггүй тул бэлэн бичлэг хамгийн найдвартай.
//
// Хэрэглээ (PowerShell):
//   $env:AZURE_SPEECH_KEY = '<түлхүүр>'; $env:AZURE_SPEECH_REGION = 'eastasia'
//   node tools/make-audio.mjs lessons/lesson1.json
// Хоолой: lesson.voice.azureVoice (анхдагч mn-MN-BataaNeural — эрэгтэй; эмэгтэй: mn-MN-YesuiNeural)
//
// Өөрийн хоолойгоор бичсэн бол: lessons/lesson1/01.mp3, 02.mp3 ... гэж нэрлээд JSON-ийн segment-д
//   "audio": "lessons/lesson1/01.mp3" гэж нэмэхэд хангалттай (энэ скрипт хэрэггүй).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';

const file = process.argv[2];
const key = process.env.AZURE_SPEECH_KEY, region = process.env.AZURE_SPEECH_REGION;
if (!file || !key || !region) {
  console.error('Хэрэглээ: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION орчны хувьсагч тохируулаад  node tools/make-audio.mjs lessons/lesson1.json');
  process.exit(1);
}
const lesson = JSON.parse(readFileSync(file, 'utf8'));
const voice = lesson.voice?.azureVoice || 'mn-MN-BataaNeural';
const outDir = join(dirname(file), basename(file, '.json'));
mkdirSync(outDir, { recursive: true });
const xmlEsc = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);

for (const [i, seg] of lesson.segments.entries()) {
  const name = String(i + 1).padStart(2, '0') + '.mp3';
  const body = (seg.heading ? `<s>${xmlEsc(seg.heading)}</s><break time="500ms"/>` : '') + xmlEsc(seg.text);
  const ssml = `<speak version="1.0" xml:lang="mn-MN"><voice name="${voice}"><prosody rate="-5%">${body}</prosody></voice></speak>`;
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'ar-turshilt-make-audio',
    },
    body: ssml,
  });
  if (!res.ok) { console.error(`#${i + 1}: ${res.status} ${await res.text()}`); process.exit(1); }
  writeFileSync(join(outDir, name), Buffer.from(await res.arrayBuffer()));
  seg.audio = `${outDir.replace(/\\/g, '/')}/${name}`;
  console.log(`OK ${seg.audio}`);
}
writeFileSync(file, JSON.stringify(lesson, null, 2) + '\n');
console.log(`Бүгд бэлэн: ${lesson.segments.length} файл, ${file} шинэчлэгдлээ.`);
