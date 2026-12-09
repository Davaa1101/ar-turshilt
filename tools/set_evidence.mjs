// lessons/tangsong/evidence.json-ийн түүхэн баримтуудыг (items, map) lessons/tangsong.json-д бичнэ (файлын хэлбэрийг хадгална):
//   - дээд түвшний "evidence": { _comment, board, items } блокийг солино (зураг = media/evidence/<key>.jpg)
//   - segment бүрийн "evidence" мөрийг "clip" мөрийн дараа бичнэ (map-д байхгүй бол хасна)
//   node tools/set_evidence.mjs [lessons/tangsong.json] [lessons/tangsong/evidence.json]
import fs from 'node:fs';

const [lessonP = 'lessons/tangsong.json', evP = 'lessons/tangsong/evidence.json'] = process.argv.slice(2);
const E = JSON.parse(fs.readFileSync(evP, 'utf8'));
let src = fs.readFileSync(lessonP, 'utf8');
const nl = src.includes('\r\n') ? '\r\n' : '\n';
const L = JSON.parse(src);
for (const k of Object.keys(E.items)) if (!fs.existsSync(`media/evidence/${k}.jpg`)) throw new Error('missing image media/evidence/' + k + '.jpg');
const SENT = /(?<=[.!?…])\s+(?=[«"А-ЯЁӨҮA-Z0-9])/u;
for (const [i, v] of Object.entries(E.map)) {
  const n = L.segments[i].text.split(SENT).filter((s) => s.trim()).length;
  for (const key of [v].flat()) if (key && !E.items[key]) throw new Error(`seg ${i}: unknown item ${key}`);
  if (Array.isArray(v) && v.length > n) throw new Error(`seg ${i}: ${v.length} entries > ${n} sentences`);
}
const block = {
  _comment: 'Түүхэн баримтын самбар (js/evidence.js): дүрүүдийн ард, хуучин босоо газрын зургийн самбарын байранд хуйлмал. ' +
    'Агуулгыг lessons/tangsong/evidence.json-д засаад `node tools/set_evidence.mjs`-ээр энд бичнэ. segment.evidence = "key" эсвэл өгүүлбэр бүрт ["key", "", ...] ("" = өмнөхийг үлдээнэ). ' +
    'board: x, z = төв (м), width, height = картын хэмжээ, top = дээд модны өндөр.',
  board: L.evidence?.board || { x: 1.65, z: -0.45, width: 2.2, height: 1.5, top: 2.45 },
  items: Object.fromEntries(Object.entries(E.items).map(([k, it]) => [k, { img: `media/evidence/${k}.jpg`, ...it }])),
};
const txt = JSON.stringify(block, null, 2).split('\n').map((l, i) => (i ? '  ' + l : l)).join(nl);
const lines = src.split(/\r?\n/);
// дээд түвшний блок
let a = lines.findIndex((l) => l.startsWith('  "evidence": {'));
if (a >= 0) { let b = a; while (lines[b] !== '  },') b++; lines.splice(a, b - a + 1); }
else a = lines.findIndex((l) => l.startsWith('  "segments": ['));
lines.splice(a, 0, ...(`  "evidence": ${txt},`).split(nl));
// segment бүрийн мөр: хуучныг хасаад "clip"-ийн дараа нэмнэ
let seg = -1;
for (let k = 0; k < lines.length; k++) {
  if (/^      "evidence": /.test(lines[k])) { lines.splice(k, 1); k--; continue; }
  if (/^      "clip": \[/.test(lines[k])) {
    seg++;
    const v = E.map[seg];
    if (v !== undefined) { lines.splice(k + 1, 0, `      "evidence": ${JSON.stringify(v).replace(/","/g, '", "')},`); k++; }
  }
}
src = lines.join(nl);
const chk = JSON.parse(src);
console.log('ok items', Object.keys(chk.evidence.items).length, 'segments with evidence', chk.segments.filter((s) => s.evidence).length);
fs.writeFileSync(lessonP, src);
