// Unit checks: the quarterly cloudless Sentinel-2 mosaic (ATSentinel.mosaic) against a made-up server: which quarter, which
// tile names, several tiles joined, empty pixels filled from the quarter before.
const { fs, ok, path, root, vm } = require('./unit-shared.js');

const EMPTY = -32768;
// tiles: { name: [west, north, epsg] }; value(quarter, tile, band, e, n) → the pixel. list: the quarters the server names, or null.
function server(tiles, value, list) {
  const asked = [], c = { window: {}, console, setTimeout, clearTimeout, AbortController, Math,
    fetch: async () => { if (!list) throw new TypeError('down'); return { ok: true, text: async () => list.map(q => `<Key>x/manifest/manifest_${q.replace(' ', '_')}.parquet</Key>`).join('') }; } };
  c.ATCog = {
    open: async url => {
      const [, y, Q, t, b] = /mosaics\/(\d+)\/(Q\d)\/(.+)\/(B\d+)\.tif$/.exec(url), q = y + ' ' + Q; asked.push(q + ' ' + t);
      if (!tiles[t] || value(q, t, b) === undefined) throw new Error('COG 404');
      const [x0, y0, epsg] = tiles[t]; return { q, t, b, W: 10008, H: 10008, x0, y0, sx: 10, sy: 10, epsg };
    },
    pixel: (im, X, Y) => [(X - im.x0) / 10, (im.y0 - Y) / 10],
    read: async (im, a, b, d, e) => {
      a = Math.max(0, Math.floor(a)); b = Math.max(0, Math.floor(b)); d = Math.min(im.W, Math.ceil(d)); e = Math.min(im.H, Math.ceil(e));
      const w = d - a, h = e - b, data = new Int16Array(w * h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = value(im.q, im.t, im.b, im.x0 + (a + i + 0.5) * 10, im.y0 - (b + j + 0.5) * 10);
      return { data, w, h, spp: 1, x0: a, y0: b };
    } };
  vm.createContext(c);
  for (const f of ['utm', 'sentinel']) { vm.runInContext(fs.readFileSync(path.join(root, `assets/lib/${f}.js`), 'utf8'), c); c.ATUtm = c.window.ATUtm; }
  return { S: c.window.ATSentinel, U: c.ATUtm, asked };
}
const tile = (zone, west, north, south) => [west - 40, north, (south ? 32700 : 32600) + zone];
const at = (U, e, n, zone, south) => { const p = U.fromUtm(e, n, zone, south); return { lat: p.lat, lng: p.lng }; };

const mosaicChecks = (async () => {
  const flat = () => 1000, all = ['2025 Q1', '2025 Q2', '2025 Q3', '2025 Q4', '2026 Q1', '2026 Q2'];
  {
    const { S } = server({}, flat, all), first = (l, lat) => S.leafyQuarters(l, lat)[0];
    ok(first(all, 41) === '2026 Q2' && first([...all, '2026 Q3', '2026 Q4', '2027 Q1'], 41) === '2026 Q3' && first(all, -34) === '2025 Q4' && first([...all, '2026 Q4'], -34) === '2026 Q4' && first([...all, '2026 Q3'], 5) === '2026 Q3' && ![41, -34, 5].some(l => S.leafyQuarters(all, l).includes('2026 Q1')),
      'cloudless mosaic: the newest quarter with leaves on the trees, north, south and tropics; 2026 Q1 is never used');
  }
  {
    // Ankara is in band S, its square is stored under T. Bergen is in the wide zone 32.
    const A = server({ '36TVK_0_0': tile(36, 400000, 4500000) }, flat, all), a = await A.S.mosaic({ lat: 39.925, lng: 32.8369 }, 500);
    const B = server({ '32VKM_0_0': [199980, 6700020, 32632], '32VKN_0_0': [199980, 6800040, 32632] }, flat, all), b = await B.S.mosaic({ lat: 60.3913, lng: 5.3221 }, 1000);
    ok(a.cover === 1 && a.quarters.join() === '2026 Q2' && new Set(A.asked).size === 1 && b.cover === 1 && [...new Set(B.asked)].sort().join() === '2026 Q2 32VKM_0_0,2026 Q2 32VKN_0_0', 'cloudless mosaic: Ankara finds its tile at the first try, and Bergen the two it lies across');
  }
  {
    // The corner of four tiles, each with its own brightness.
    const T = { '36TVK_0_0': tile(36, 400000, 4500000), '36TWK_0_0': tile(36, 500000, 4500000), '36TVL_0_0': tile(36, 400000, 4600000), '36TWL_0_0': tile(36, 500000, 4600000) }, v = { '36TVK_0_0': 400, '36TWK_0_0': 800, '36TVL_0_0': 1200, '36TWL_0_0': 1600 };
    const { S, U } = server(T, (q, t) => v[t], all), m = await S.mosaic(at(U, 500000, 4500000, 36), 500), px = (x, y) => m.rgb[4 * (Math.floor(y * m.n) * m.n + Math.floor(x * m.n))];
    const c = [px(0.2, 0.8), px(0.8, 0.8), px(0.2, 0.2), px(0.8, 0.2)];
    ok(m.cover === 1 && c.every((x, i) => !i || x > c[i - 1] + 10), `cloudless mosaic: a square over the corner of four tiles is joined (${c.join(', ')})`);
  }
  {
    // A square of zone 36 that only zone 35 has, a second part to the west, one to the north, and the south.
    const E = server({ '35UQP_0_0': tile(35, 700000, 5400000) }, flat, all), e = await E.S.mosaic({ lat: 48.5, lng: 29.99 }, 500);
    const W = server({ '60KYB_1_0': [800040, 7700020, 32760] }, flat, ['2025 Q4']), w = await W.S.mosaic(at(W.U, 850000, 7650000, 60, true), 500);
    const N = server({ '33WUV_0_1': [300000, 7899960, 32633] }, flat, all), n = await N.S.mosaic(at(N.U, 350000, 7850000, 33), 500);
    ok([e, w, n].every(m => m.cover === 1), 'cloudless mosaic: a tile of the neighbouring zone and the second parts of a square (_1_0, _0_1) are found');
  }
  {
    // The west half is empty in the newest quarter; the one before is twice as bright. Zero is a dark pixel, not an empty one.
    const T = { '36TVK_0_0': tile(36, 400000, 4500000) }, C = 450000;
    const { S, U } = server(T, (q, t, b, e) => q === '2026 Q2' ? (e < C ? EMPTY : 1000) : 2000, all), m = await S.mosaic(at(U, C, 4450000, 36), 500), row = 4 * (m.n >> 1) * m.n;
    const dark = server(T, () => 0, all), z = await dark.S.mosaic(at(U, C, 4450000, 36), 500);
    ok(m.cover === 1 && m.quarters.join() === '2026 Q2,2025 Q3' && Math.abs(m.rgb[row + 40] - m.rgb[row + 4 * m.n - 40]) <= 2 && /data 2025, 2026 \(/.test(S.mosaicCredit(m)) && z.cover === 1 && z.quarters.length === 1,
      'cloudless mosaic: empty pixels come from the quarter before, at the same brightness, and both years are credited; zero is not empty');
  }
  {
    // A tile missing from the newest quarter, a newer quarter than the one known here, no list, nothing at all.
    const T = { '36TVK_0_0': tile(36, 400000, 4500000) }, o = { lat: 39.925, lng: 32.8369 };
    const a = await server(T, q => q === '2026 Q2' ? undefined : 1000, all).S.mosaic(o, 500), b = await server(T, flat, [...all, '2027 Q2']).S.mosaic(o, 500), c = await server(T, flat, null).S.mosaic(o, 500);
    const d = await server({}, flat, all).S.mosaic(o, 500).then(() => null, e => e.why);
    ok(a.quarters.join() === '2025 Q3' && b.quarters.join() === '2027 Q2' && b.months === 'April to June 2027' && c.quarters.join() === '2026 Q2' && /no cloudless/.test(d), 'cloudless mosaic: an unfinished quarter falls back tile by tile, a new quarter is used at once, no list does no harm, no tile is said plainly');
  }
})();
module.exports = { mosaicChecks };
