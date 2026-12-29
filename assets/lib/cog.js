// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools Cloud-Optimised GeoTIFF reader: reads only the tiles that cover a pixel window, with HTTP range requests.
// Handles classic TIFF and BigTIFF, tiled or striped images, no compression, DEFLATE or JPEG (decoded by the browser,
// with the shared JPEG tables), horizontal predictor (2), 8/16-bit integers and 32-bit floats, one or more interleaved
// samples, and the overview images of a COG. Enough for Sentinel-2 L2A, OpenAerialMap and WCS GeoTIFFs.
// ATCog.open(url | ArrayBuffer) → image (with .levels: full resolution first, then overviews, and .epsg from the
//   GeoKeys); ATCog.read(image, x0, y0, x1, y1) → { data, w, h, spp } (x1, y1 exclusive).
(function () {
// One range of a file. A dropped connection or a busy server (429, 5xx) is asked once more after a moment.
async function range(url, a, b, ms = 30000, again = true) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` }, signal: ctl.signal });
    if (r.status !== 206 && r.status !== 200) throw Object.assign(new Error('COG ' + r.status), { why: `The image server answered with an error (${r.status}).`, busy: r.status === 429 || r.status >= 500 });
    const buf = await r.arrayBuffer();
    return r.status === 200 ? buf.slice(a, b + 1) : buf;
  } catch (e) {
    if (!again || !(e.busy || e.name === 'TypeError')) throw e;
  } finally { clearTimeout(t); }
  await new Promise(r => setTimeout(r, 700));
  return range(url, a, b, ms, false);
}
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8 };

// Byte source: a URL read by ranges (with the first 64 kB kept) or a whole file in memory.
function source(x) {
  if (x instanceof ArrayBuffer) return { url: 'mem:' + Math.random(), get: async (a, b) => x.slice(a, b + 1), size: x.byteLength };
  let head = null;
  return { url: x, get: async (a, b) => {
    if (!head) head = range(x, 0, 65535).catch(e => { head = null; throw e; });
    const h = await head;
    return b < h.byteLength ? h.slice(a, b + 1) : range(x, a, b);
  } };
}

async function open(x) {
  const src = source(x), d0 = new DataView(await src.get(0, 15));
  const le = d0.getUint16(0) === 0x4949, big = d0.getUint16(2, le) === 43;
  let ifd = big ? Number(d0.getBigUint64(8, le)) : d0.getUint32(4, le);
  const levels = [];
  while (ifd && levels.length < 12) {
    const img = await readIfd(src, ifd, le, big);
    if (!(img.sub & 4) && img.bps > 1) levels.push(img);   // skip masks
    ifd = img.next;
  }
  if (!levels.length) throw new Error('COG: no image');
  const top = levels[0];
  levels.forEach((im, k) => { if (k) { const f = top.W / im.W; im.sx = top.sx * f; im.sy = top.sy * top.H / im.H; im.x0 = top.x0; im.y0 = top.y0; im.epsg = top.epsg; im.jpegTables = im.jpegTables || top.jpegTables; } });
  top.levels = levels;
  return top;
}
async function readIfd(src, ifd, le, big) {
  const es = big ? 20 : 12, head = big ? 8 : 2;
  let d = new DataView(await src.get(ifd, ifd + head - 1));
  const cnt = big ? Number(d.getBigUint64(0, le)) : d.getUint16(0, le), len = head + cnt * es + (big ? 8 : 4);
  const base = ifd; d = new DataView(await src.get(ifd, ifd + len - 1));
  const u64 = o => Number(d.getBigUint64(o, le));
  const tag = {}, later = [];
  const val = (dv, type, o) => type === 3 ? dv.getUint16(o, le) : type === 4 ? dv.getUint32(o, le) : type === 16 ? Number(dv.getBigUint64(o, le)) : type === 12 ? dv.getFloat64(o, le) : type === 11 ? dv.getFloat32(o, le) : type === 8 ? dv.getInt16(o, le) : dv.getUint8(o);
  for (let i = 0; i < cnt; i++) {
    const e = head + i * es, id = d.getUint16(e, le), type = d.getUint16(e + 2, le);
    const n = big ? u64(e + 4) : d.getUint32(e + 4, le), sz = SIZE[type] || 1, bytes = n * sz, inl = bytes <= (big ? 8 : 4);
    if (inl) { const o = e + (big ? 12 : 8); tag[id] = type === 2 ? new TextDecoder().decode(new Uint8Array(d.buffer, d.byteOffset + o, n)) : Array.from({ length: n }, (_, k) => val(d, type, o + k * sz)); }
    else later.push({ id, type, n, off: big ? u64(e + 12) : d.getUint32(e + 8, le), bytes });
  }
  const next = big ? u64(head + cnt * es) : d.getUint32(head + cnt * es, le);
  await Promise.all(later.map(async t => {
    const buf = await src.get(t.off, t.off + t.bytes - 1);
    if (t.id === 347) { tag[347] = new Uint8Array(buf); return; }
    const dv = new DataView(buf), s = SIZE[t.type] || 1;
    tag[t.id] = t.type === 2 ? new TextDecoder().decode(new Uint8Array(buf)) : Array.from({ length: t.n }, (_, k) => val(dv, t.type, k * s));
  }));
  const comp = (tag[259] || [1])[0];
  if (comp !== 1 && comp !== 8 && comp !== 32946 && comp !== 7) throw new Error('COG: unsupported compression ' + comp);
  const sc = tag[33550] || [1, 1], tp = tag[33922] || [0, 0, 0, 0, 0, 0], W = tag[256][0], H = tag[257][0];
  const tiled = !!tag[322], TW = tiled ? tag[322][0] : W, TH = tiled ? tag[323][0] : Math.min(H, (tag[278] || [H])[0]);
  // GeoKeys: projected (3072) or geographic (2048) EPSG code.
  let epsg = 0; const gk = tag[34735];
  if (gk) for (let k = 4; k + 3 < gk.length; k += 4) if ((gk[k] === 3072 || gk[k] === 2048) && gk[k + 1] === 0 && gk[k + 3] > 1000 && gk[k + 3] < 32767) { epsg = gk[k + 3]; if (gk[k] === 3072) break; }
  return { url: src.url, src, le, W, H, TW, TH, tiled, offs: tiled ? tag[324] : tag[273], cnts: tiled ? tag[325] : tag[279],
    bps: (tag[258] || [8])[0], spp: (tag[277] || [1])[0], fmt: (tag[339] || [1])[0], pred: (tag[317] || [1])[0], comp, photo: (tag[262] || [1])[0],
    jpegTables: tag[347] || null, sub: (tag[254] || [0])[0], next, ifd: base, epsg, nodata: tag[42113] ? parseFloat(tag[42113]) : null,
    sx: sc[0], sy: sc[1], x0: tp[3] - tp[0] * sc[0], y0: tp[4] + tp[1] * sc[1] };
}

async function inflate(buf) {
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Response(s).arrayBuffer();
}
// A JPEG tile: the shared tables (without their end marker) then the tile (without its start marker), decoded by
// the browser into RGB samples.
async function jpeg(img, buf, w, h) {
  let bytes = new Uint8Array(buf);
  if (img.jpegTables && img.jpegTables.length > 4) {
    const t = img.jpegTables.subarray(0, img.jpegTables.length - 2), b = bytes.subarray(2), m = new Uint8Array(t.length + b.length);
    m.set(t); m.set(b, t.length); bytes = m;
  }
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); bmp.close && bmp.close();
  const px = g.getImageData(0, 0, w, h).data, spp = img.spp, out = new Uint8Array(w * h * spp);
  for (let q = 0; q < w * h; q++) for (let s = 0; s < spp; s++) out[q * spp + s] = s < 3 ? px[4 * q + s] : 255;
  return out;
}
function typed(img, buf) {
  if (img.bps === 8) return new Uint8Array(buf);
  if (img.bps === 16) return img.fmt === 2 ? new Int16Array(buf) : new Uint16Array(buf);
  if (img.bps === 32) return img.fmt === 3 ? new Float32Array(buf) : img.fmt === 2 ? new Int32Array(buf) : new Uint32Array(buf);
  if (img.bps === 64 && img.fmt === 3) return new Float64Array(buf);
  throw new Error('COG: unsupported sample size ' + img.bps);
}
const cache = new Map();
async function tile(img, k) {
  const key = img.url + '@' + img.ifd + '#' + k;
  if (!cache.has(key)) cache.set(key, (async () => {
    const len = img.cnts[k]; if (!len) return null;
    let buf = await img.src.get(img.offs[k], img.offs[k] + len - 1);
    if (img.comp === 7) return jpeg(img, buf, img.TW, img.TH);
    if (img.comp !== 1) buf = await inflate(buf);
    const need = img.TW * img.TH * img.spp * img.bps / 8;
    if (buf.byteLength < need) { const full = new Uint8Array(need); full.set(new Uint8Array(buf)); buf = full.buffer; }   // a short last strip
    if (!img.le && img.bps > 8) {   // big-endian samples → swap bytes in place
      const u = new Uint8Array(buf), b = img.bps / 8;
      for (let i = 0; i < u.length; i += b) for (let j = 0; j < b / 2; j++) { const t = u[i + j]; u[i + j] = u[i + b - 1 - j]; u[i + b - 1 - j] = t; }
    }
    const a = typed(img, buf.byteLength > need ? buf.slice(0, need) : buf);
    if (img.pred === 2) {   // horizontal differencing, per sample (on the raw words for floats, as libtiff does)
      const row = img.TW * img.spp, d = img.fmt === 3 ? (img.bps === 32 ? new Uint32Array(a.buffer, a.byteOffset, a.length) : null) : a;
      if (!d) throw new Error('COG: unsupported predictor for 64-bit floats');
      for (let y = 0; y < img.TH; y++) for (let i = y * row + img.spp; i < (y + 1) * row; i++) d[i] += d[i - img.spp];
    }
    return a;
  })());
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  try { return await cache.get(key); } catch (e) { cache.delete(key); throw e; }
}
async function read(img, x0, y0, x1, y1, { maxTiles = 16 } = {}) {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(img.W, Math.ceil(x1)); y1 = Math.min(img.H, Math.ceil(y1));
  const w = Math.max(0, x1 - x0), h = Math.max(0, y1 - y0), spp = img.spp;
  const out = new (img.comp === 7 || img.bps === 8 ? Uint8Array : img.bps === 32 ? (img.fmt === 3 ? Float32Array : img.fmt === 2 ? Int32Array : Uint32Array) : img.bps === 64 ? Float64Array : (img.fmt === 2 ? Int16Array : Uint16Array))(w * h * spp);
  const TA = Math.ceil(img.W / img.TW), jobs = [];
  if (img.nodata != null) out.fill(img.nodata);   // tiles left out of the file (sparse) are empty, not zero
  for (let ty = Math.floor(y0 / img.TH); ty <= Math.floor((y1 - 1) / img.TH); ty++)
    for (let tx = Math.floor(x0 / img.TW); tx <= Math.floor((x1 - 1) / img.TW); tx++) jobs.push([tx, ty]);
  if (jobs.length > maxTiles) throw new Error('COG: window too large');
  await Promise.all(jobs.map(async ([tx, ty]) => {
    const t = await tile(img, ty * TA + tx); if (!t) return;
    const ax = Math.max(x0, tx * img.TW), bx = Math.min(x1, (tx + 1) * img.TW), ay = Math.max(y0, ty * img.TH), by = Math.min(y1, (ty + 1) * img.TH);
    for (let y = ay; y < by; y++) {
      const src = ((y - ty * img.TH) * img.TW + (ax - tx * img.TW)) * spp, dst = ((y - y0) * w + (ax - x0)) * spp;
      out.set(t.subarray(src, src + (bx - ax) * spp), dst);
    }
  }));
  return { data: out, w, h, spp, x0, y0 };
}
// Pixel column/row of a map coordinate in the image's own CRS.
const pixel = (img, X, Y) => [(X - img.x0) / img.sx, (img.y0 - Y) / img.sy];

window.ATCog = { open, read, pixel, range };
})();
