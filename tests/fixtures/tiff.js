// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Test fixture: a tiled float GeoTIFF in memory (used by unit.js and browser.js).
const zlib = require('zlib');
// A tiled float GeoTIFF in memory (classic TIFF, deflate, optional horizontal predictor on the raw words, as GDAL
// writes GEDTM30), served by range from a made-up URL. f(i, j) gives the value of pixel column i, row j.
function floatTiff({ W, H, T = 256, f, epsg, sx, x0, y0, pred = 1 }) {
  const TA = Math.ceil(W / T), TD = Math.ceil(H / T), NT = TA * TD, tiles = [];
  for (let ty = 0; ty < TD; ty++) for (let tx = 0; tx < TA; tx++) {
    const a = new Float32Array(T * T), u = new Uint32Array(a.buffer);
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const X = tx * T + i, Y = ty * T + j; a[j * T + i] = X < W && Y < H ? f(X, Y) : NaN; }
    if (pred === 2) for (let j = 0; j < T; j++) for (let i = T - 1; i > 0; i--) u[j * T + i] -= u[j * T + i - 1];
    tiles.push(zlib.deflateSync(Buffer.from(a.buffer)));
  }
  const geo = epsg === 4326 ? [1, 1, 0, 2, 1024, 0, 1, 2, 2048, 0, 1, 4326] : [1, 1, 0, 2, 1024, 0, 1, 1, 3072, 0, 1, epsg];
  const nd = 'nan\0', tags = [[256, 4, [W]], [257, 4, [H]], [258, 3, [32]], [259, 3, [8]], [277, 3, [1]], [317, 3, [pred]], [322, 3, [T]], [323, 3, [T]],
    [324, 4, new Array(NT).fill(0)], [325, 4, tiles.map(t => t.length)], [339, 3, [3]], [33550, 12, [sx, sx, 0]], [33922, 12, [0, 0, 0, x0, y0, 0]], [34735, 3, geo], [42113, 2, nd]];
  const ifd = 8, extra0 = ifd + 2 + tags.length * 12 + 4, sz = { 2: 1, 3: 2, 4: 4, 12: 8 };
  let extra = extra0; const place = tags.map(([, t, v]) => { const b = v.length * sz[t]; if (b <= 4) return null; const o = extra; extra += b + (b % 2); return o; });
  let off = extra; const toffs = tiles.map(t => { const o = off; off += t.length; return o; }); tags[8][2] = toffs;
  const buf = new ArrayBuffer(off), d = new DataView(buf), le = true;
  d.setUint16(0, 0x4949); d.setUint16(2, 42, le); d.setUint32(4, ifd, le); d.setUint16(ifd, tags.length, le);
  const put = (o, t, v) => v.forEach((x, k) => t === 2 ? d.setUint8(o + k, x.charCodeAt(0)) : t === 3 ? d.setUint16(o + 2 * k, x, le) : t === 4 ? d.setUint32(o + 4 * k, x, le) : d.setFloat64(o + 8 * k, x, le));
  tags.forEach(([id, t, v], k) => { const e = ifd + 2 + 12 * k, vals = t === 2 ? [...v] : v; d.setUint16(e, id, le); d.setUint16(e + 2, t, le); d.setUint32(e + 4, vals.length, le); if (place[k] == null) put(e + 8, t, vals); else { d.setUint32(e + 8, place[k], le); put(place[k], t, vals); } });
  tiles.forEach((t, k) => new Uint8Array(buf, toffs[k], t.length).set(t));
  return buf;
}
module.exports = { floatTiff };
