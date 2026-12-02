// Dependency-гүй PNG унших/бичих (Node-ийн zlib-ээр). 8 битийн, interlace-гүй PNG (gray, RGB, RGBA, palette) уншина.
// Зураг: { w, h, data: Uint8Array (RGBA, мөр мөрөөр) }
import { inflateSync, deflateSync } from 'node:zlib';

export function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG биш');
  let i = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0, pal = null, trns = null;
  const idat = [];
  while (i < buf.length) {
    const len = buf.readUInt32BE(i), name = buf.toString('ascii', i + 4, i + 8), d = buf.subarray(i + 8, i + 8 + len);
    if (name === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; interlace = d[12]; }
    else if (name === 'PLTE') pal = d;
    else if (name === 'tRNS') trns = d;
    else if (name === 'IDAT') idat.push(d);
    else if (name === 'IEND') break;
    i += 12 + len;
  }
  if (depth !== 8 || interlace) throw new Error(`Дэмжихгүй PNG: depth ${depth}, interlace ${interlace}`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch, px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, b = y ? px[dst - stride + x] : 0, c = x >= ch && y ? px[dst - stride + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 255;
    }
  }
  const data = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const s = p * ch, o = p * 4;
    if (type === 2 || type === 6) { data[o] = px[s]; data[o + 1] = px[s + 1]; data[o + 2] = px[s + 2]; data[o + 3] = type === 6 ? px[s + 3] : 255; }
    else if (type === 0 || type === 4) { data[o] = data[o + 1] = data[o + 2] = px[s]; data[o + 3] = type === 4 ? px[s + 1] : 255; }
    else { const k = px[s]; data[o] = pal[k * 3]; data[o + 1] = pal[k * 3 + 1]; data[o + 2] = pal[k * 3 + 2]; data[o + 3] = trns && k < trns.length ? trns[k] : 255; }
  }
  return { w, h, data };
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (b) => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(name, d) {
  const out = Buffer.alloc(12 + d.length);
  out.writeUInt32BE(d.length, 0); out.write(name, 4, 'ascii'); d.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + d.length)), 8 + d.length);
  return out;
}
// alpha: false бол RGB (жижиг файл)
export function encodePNG({ w, h, data }, alpha = false) {
  const ch = alpha ? 4 : 3, stride = w * ch, raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) {
    const row = y * (stride + 1);
    raw[row] = 1; // Sub шүүлтүүр — гэрэл зургийг илүү сайн шахна
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) {
      const v = data[(y * w + x) * 4 + c], left = x ? data[(y * w + x - 1) * 4 + c] : 0;
      raw[row + 1 + x * ch + c] = (v - left) & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Bilinear түүвэр (u, v пикселийн координат)
export function sample(img, x, y) {
  x = Math.max(0, Math.min(img.w - 1.001, x)); y = Math.max(0, Math.min(img.h - 1.001, y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, out = [0, 0, 0, 0];
  for (const [dx, dy, wgt] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const o = ((y0 + dy) * img.w + x0 + dx) * 4;
    for (let c = 0; c < 4; c++) out[c] += img.data[o + c] * wgt;
  }
  return out;
}
