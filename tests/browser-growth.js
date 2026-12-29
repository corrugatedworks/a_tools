// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Urban Analysis, the Growth sheet. The list of parts is in browser.js.
const zlib = require('zlib');
const { LL, ok, page } = require('./browser-shared.js');
// A picture as the map server gives it: rgb(x, y) for every pixel.
function png(w, h, rgb) {
  const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), crc = b => { let c = 0xffffffff; for (const v of b) c = T[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const part = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
  const raw = Buffer.alloc(h * (1 + 3 * w)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb(x, y).forEach((v, i) => { raw[y * (1 + 3 * w) + 1 + 3 * x + i] = v; });
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
const ELS = { elements: [{ type: 'way', id: 1, tags: { highway: 'primary' }, geometry: [[-2900, 0], [0, 0], [2900, 0]].map(LL) }, { type: 'way', id: 2, tags: { building: 'yes' }, geometry: [[10, 10], [30, 10], [30, 30], [10, 30], [10, 10]].map(LL) }] };
// answer(w, h) gives the picture, or null for a server that fails.
async function growthOn(browser, answer, opt = {}) {
  const p = await page(browser, 'tools/urban-map/index.html#growth', { osm: ELS, ...opt }); p.asked = [];
  await p.route(/geoservice\.dlr\.de/, r => { const q = new URL(r.request().url()).searchParams, w = +q.get('width'), h = +q.get('height'), b = answer(w, h, p.asked.push(q)); return b ? r.fulfill({ body: b, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 502, contentType: 'text/html', body: 'Bad Gateway', headers: { 'access-control-allow-origin': '*' } }); });
  await p.click('#run'); await p.waitForFunction(() => data && document.getElementById('atBusy').hidden && (tab === 'growth' || /growth map/.test((document.getElementById('atToast') || {}).textContent || '')), null, { timeout: 40000 }).catch(e => p.errs.push('no answer: ' + e.message)); return p;
}
const WHITE = [255, 255, 255], C85 = [0xd5, 0, 0], C90 = [0xff, 0xad, 0], C15 = [0x7e, 0, 0x8e];

module.exports = async browser => {
  // 1. The west half is from 1985, the east half from 1990 with a hole in it, a strip in the north from 2015; one colour is a little
  //    off, as some browsers make it. The first answer of the server fails, the second one comes.
  {
    let n = 0; const p = await growthOn(browser, (w, h) => (n++ ? png(w, h, (x, y) => (y < 20 ? C15 : x < w / 2 ? (y === 50 ? [0xd3, 2, 1] : C85) : x > w - 30 && x < w - 20 && y > 40 && y < 60 ? WHITE : C90)) : null));
    const r = await p.evaluate(() => { const N = growNow(), Y = grown.Y, G = JSON.parse(geoText()).features.filter(f => f.properties.layer === 'growth'), area = r => Math.abs(ATFabric.signedArea(r)), svg = sheetSvg('growth');
      return { tab, share: [1985, 1989, 1990, 2014, 2015].map(y => growAt(N.all, y) / N.m2), own: growAt(N.own, 1985) / N.ownM2, hole: grown.loops[1].filter(l => ATFabric.signedArea(l) < 0).map(l => Math.round(area(l) / (Y.dx * Y.dy))), sum: grown.loops.map(l => l.reduce((s, q) => s + ATFabric.signedArea(q), 0) / N.m2), geo: G.map(f => [f.properties.settled, f.geometry.coordinates.map(q => q.length)]), csv: csvText().split('\n').filter(l => /^"growth"/.test(l)).length,
        lab: [...svg.matchAll(/inkscape:label="([^"]*)"/g)].map(m => m[1]), sc: growScale(), size: [Y.w * Y.dx, Y.h * Y.dy], notes: growRows().notes, words: svg.includes('© DLR (CC BY 4.0)'), scale: document.getElementById('scaleGroup').hidden, link: ATools.link() }; });
    const Q = p.asked[1], [w, h] = [+Q.get('width'), +Q.get('height')], strip = 20 / h, half = (1 - strip) / 2, hole = 9 * 19;
    ok(r.tab === 'growth' && n === 2 && Q.get('layers') === 'WSF_Evolution' && r.size.every(v => v >= 6000 && v < 6035), `Growth: asked again after a failure; the map is ${r.size.map(Math.round).join(' × ')} m, ${w} × ${h} squares`);
    ok(Math.abs(r.share[0] - half) < 0.004 && r.share[0] === r.share[1] && Math.abs(r.share[2] - (1 - strip - hole / w / h)) < 1e-6 && r.share[2] === r.share[3] && Math.abs(r.share[4] - (1 - hole / w / h)) < 1e-6 && r.own > 0.4 && r.own < 0.6, `Growth: the colours give the years, on the map and inside the area (${r.share.map(v => (100 * v).toFixed(1)).join(', ')} %; area ${(100 * r.own).toFixed(0)} %)`);
    ok(r.hole.join() === String(hole) && Math.abs(r.sum[0] - r.share[0]) < 1e-6 && Math.abs(r.sum[1] - (r.share[2] - r.share[0])) < 1e-6 && r.sum[2] === 0 && Math.abs(r.sum[3] - (r.share[4] - r.share[3])) < 1e-6, `Growth: the outlines hold the same area as the squares, with the hole (${r.hole} squares)`);
    ok(r.geo.length === 3 && r.geo[1][0] === '1986–1995' && r.geo[1][1].join() === '2' && r.csv === 62 && ['Settled 1985 or before', 'Settled 2006–2015', 'Area of the other sheets', 'Streets'].every(l => r.lab.includes(l)) && r.sc === 25000 && r.words && r.scale, `Growth: named layers, its own scale 1:${r.sc}, ${r.csv} rows in the table, ${r.geo.length} shapes for GIS, its source on the sheet`);
    ok(r.notes.some(t => /not the ages of the buildings/.test(t)) && r.notes.some(t => /ends in 2015/.test(t)) && /view=growth/.test(r.link) && !p.errs.length, `Growth: says what the years are and are not; the link keeps the sheet ${p.errs.slice(0, 2).join(' ')}`);
    await p.context().close();
  }
  // 2. A server that does not answer and one with other colours: a sentence, and the other sheets stay.
  for (const [name, f, say] of [['no answer', () => null, /does not answer now/], ['other colours', (w, h) => png(w, h, () => [120, 120, 120]), /changed its colours/]]) {
    const p = await growthOn(browser, f), r = await p.evaluate(() => ({ tab, say: document.getElementById('atToast').textContent, sheet: !!document.querySelector('.um-page svg') }));
    ok(r.tab === 'landuse' && r.sheet && say.test(r.say) && !p.errs.length, `Growth: ${name}: “${r.say.trim().slice(0, 110)}”, the other sheets stay ${p.errs.slice(0, 2).join(' ')}`); await p.context().close();
  }
  // 3. Outlines: squares that touch only at a corner stay apart, and a ring keeps its hole.
  {
    const p = await page(browser, 'tools/urban-map/index.html', { osm: ELS });
    const r = await p.evaluate(() => { const f = (w, s) => { const y = Uint8Array.from(s.replace(/ /g, ''), Number); return outlines({ w, h: y.length / w, y, dx: 1, dy: 1, x0: 0, y0: 0 }, v => v === 1).map(l => [l.length, ATFabric.signedArea(l)].join(':')).sort().join(' '); }; return [f(2, '10 01'), f(3, '111 101 111'), f(3, '110 101 011'), f(2, '00 00')]; });
    ok(r[0] === '4:1 4:1' && r[1] === '4:-1 4:9' && r[2].split(' ').reduce((s, t) => s + +t.split(':')[1], 0) === 6 && r[3] === '', `Growth: outlines of touching squares and holes (${r.join(' | ')})`); await p.context().close();
  }
};
