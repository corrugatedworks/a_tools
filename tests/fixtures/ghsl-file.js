// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Test fixture: a made-up 10 m GHSL file (BigTIFF, Mollweide, 512 × 512 deflate tiles, 8 bits, every tile the same), read by
// range requests like the real ones (used by unit.js and browser.js). raw is the 512 × 512 tile.
// → { range(a, b) → Buffer of those bytes }
const zlib = require('zlib');
function ghslFile(raw) {
  const W = 3608200, OFFS = 1e6, CNTS = 3e8, DATA = 4e9, NT = Math.ceil(W / 512) * Math.ceil(1800000 / 512);
  const tileZ = zlib.deflateSync(raw), head = new DataView(new ArrayBuffer(4096)), le = true;
  head.setUint16(0, 0x4949); head.setUint16(2, 43, le); head.setUint16(4, 8, le); head.setBigUint64(8, 16n, le);
  const tags = [[256, 4, 1, W], [257, 4, 1, 1800000], [258, 3, 1, 8], [259, 3, 1, 8], [317, 3, 1, 1], [322, 3, 1, 512], [323, 3, 1, 512], [324, 16, NT, OFFS], [325, 4, NT, CNTS], [33550, 12, 3, 1000], [33922, 12, 6, 1100]];
  head.setBigUint64(16, BigInt(tags.length), le);
  tags.forEach(([id, type, cnt, v], i) => { const e = 24 + i * 20; head.setUint16(e, id, le); head.setUint16(e + 2, type, le); head.setBigUint64(e + 4, BigInt(cnt), le); if (type === 3) head.setUint16(e + 12, v, le); else if (type === 4) head.setUint32(e + 12, v, le); else head.setBigUint64(e + 12, BigInt(v), le); });
  [10, 10, 0].forEach((v, i) => head.setFloat64(1000 + 8 * i, v, le)); [0, 0, 0, -18041000, 9000000, 0].forEach((v, i) => head.setFloat64(1100 + 8 * i, v, le));
  return { range(a, b) {
    const out = new DataView(new ArrayBuffer(b - a + 1));
    if (a === 0) new Uint8Array(out.buffer).set(new Uint8Array(head.buffer, 0, b + 1));
    else if (a >= OFFS && a < CNTS) out.setBigUint64(0, BigInt(DATA), le);
    else if (a >= CNTS && a < DATA) out.setUint32(0, tileZ.length, le);
    else new Uint8Array(out.buffer).set(tileZ);
    return Buffer.from(out.buffer);
  } };
}
module.exports = { ghslFile };
