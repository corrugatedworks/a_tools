// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Urban Analysis, the Walking sheet. The list of parts is in browser.js.
const { LL, ok, page, ROOT } = require('./browser-shared.js');
const way = (id, tags, pts, nodes) => ({ type: 'way', id, tags, geometry: pts.map(LL), ...(nodes ? { nodes } : {}) }), dot = (id, tags, p) => ({ type: 'node', id, tags, lat: LL(p).lat, lon: LL(p).lon });
// Opens the sheet on the elements and gives back the page.
async function walkOn(browser, elements, opt = {}) {
  const p = await page(browser, 'tools/urban-map/index.html#walk', { osm: { elements }, ...opt }); await p.click('#run');
  await p.waitForFunction(() => tab === 'walk' && document.getElementById('atBusy').hidden, null, { timeout: 40000 }).catch(e => p.errs.push('no sheet: ' + e.message)); return p;
}
const needs = p => p.evaluate(() => Object.fromEntries(walkNow().needs.map(n => [n.name, n.near ? Math.round(n.near.d) : null])));

module.exports = async browser => {
  // 1. Ways with geometry but no node ids (the stand-in maps) still make a network that reaches every kind of place; the numbers
  //    are the real distances; the files hold the walk; the old address of Walkability opens this sheet.
  {
    const els = []; for (let k = -6; k <= 6; k++) els.push(way(7000 + k, { highway: 'residential' }, [-600, -300, 0, 300, 600].map(x => [x, k * 100])), way(8000 + k, { highway: 'residential' }, [-600, -300, 0, 300, 600].map(y => [k * 100, y])));
    [[50, 50, { amenity: 'cafe' }], [-120, 80, { shop: 'supermarket' }], [200, -150, { amenity: 'school' }], [-250, -60, { amenity: 'pharmacy' }], [30, -220, { highway: 'bus_stop' }], [400, 300, { leisure: 'park' }]].forEach(([x, y, t], i) => els.push(dot(9000 + i, t, [x, y])));
    const p = await walkOn(browser, els), n = await needs(p), r = await p.evaluate(() => { const N = walkNow(), o = data; return { km: N.km, notes: rowsOf('walk').notes, csv: csvText().split('\n').filter(l => /^"walking"/.test(l)).length, geo: JSON.parse(geoText()).features.filter(f => f.properties.layer === 'walking').length, lab: [...sheetSvg('walk').matchAll(/inkscape:label="([^"]*)"/g)].map(m => m[1]), sc: walkScale(), scale: document.getElementById('scaleGroup').hidden, word: /complete|well served|car-dependent/i.test(sheetSvg('walk')) }; });
    ok(Object.values(n).every(v => v != null) && n['Café, restaurant'] >= 80 && n['Café, restaurant'] <= 102 && Math.abs(n['Park, playground'] - 700) <= 3, `Walking: streets without node ids form a network that reaches every kind of place, at the right distance (${JSON.stringify(n)})`);
    ok(Math.abs(r.km[0] + r.km[1] + r.km[2] - 31.2) < 0.2 && r.notes.some(t => /heights of the ground could not be loaded, so the slope is not counted/.test(t)) && !r.word, `Walking: every street counts once (${r.km.map(v => v.toFixed(1)).join(' + ')} km); without heights it says that the slope is not counted, and it gives no verdict`);
    ok(r.csv === 12 - 3 && r.geo === 3 && ['Walk 0–5 min', 'Nearest places', 'Start', 'Straight-line distances', 'Title block'].every(l => r.lab.includes(l)) && r.sc === 10000 && r.scale, `Walking: named layers, its own scale 1:${r.sc}, ${r.csv} rows in the table and ${r.geo} layers for GIS`);
    await p.click('#speed [data-v="3.6"]'); const slow = await p.evaluate(() => walkNow().km.reduce((a, b) => a + b, 0)), link = await p.evaluate(() => ATools.link()); ok(slow < 31 && slow > 20 && /view=walk/.test(link) && /_speed=0/.test(link), `Walking: a slower walk reaches less (${slow.toFixed(1)} km) and the link keeps the sheet and the speed`);
    await p.goto(ROOT + 'tools/walkability/index.html'); await p.waitForTimeout(600); ok(/urban-map\/index\.html#walk$/.test(p.url()) && !p.errs.length, `Walking: the old address of Walkability opens the sheet (${p.url().split('/').slice(-2).join('/')}) ${p.errs.slice(0, 2).join(' ')}`); await p.context().close();
  }
  // 2. A junction without a shared point and a street cut at a tile edge still connect; a path of a courtyard that leads nowhere is not
  //    the start; a private road is not walked; a park counts from its edge and not from its middle.
  {
    const p = await walkOn(browser, [way(1, { highway: 'primary' }, [[-600, 20], [0, 20], [600, 20]]), way(2, { highway: 'residential' }, [[300, 22], [300, 200]]), way(3, { highway: 'residential' }, [[300.5, 200.5], [300, 400]]), dot(4, { amenity: 'cafe' }, [300, 390]),
      way(5, { highway: 'footway' }, [[-3, 0], [3, 0]]), way(6, { highway: 'service', access: 'private' }, [[-300, 20], [-300, -300]]), dot(7, { shop: 'bakery' }, [-300, -290]), way(8, { leisure: 'park' }, [[200, -200], [500, -200], [500, 10], [200, 10], [200, -200]])]);
    const n = await needs(p), off = await p.evaluate(() => Math.round(walk.G.off));
    ok(off === 20 && Math.abs(n['Café, restaurant'] - 690) <= 6 && n['Grocery shop'] == null && Math.abs(n['Park, playground'] - 230) <= 12 && !p.errs.length, `Walking: junctions without a shared point connect, a closed courtyard is not the start (${off} m), private roads are left out, a park counts from its edge (${JSON.stringify(n)}) ${p.errs.slice(0, 2).join(' ')}`);
    // The slope: 10 % takes 1.21 times as long, there and back; flat ground 1; stairs at least twice as long.
    const s = await p.evaluate(() => { const o = data.o, j = (t, n) => ({ elements: [{ type: 'way', id: 1, nodes: [1, 2], tags: { highway: t }, geometry: [[0, 0], [n[0], n[1]]].map(([x, y]) => ({ lat: o.lat + y / ATUtm.mpd(o.lat)[1], lon: o.lng + x / ATUtm.mpd(o.lat)[0] })) }] }), T = { n: 2, step: 2000, half: 1000, z: new Float32Array([0, 200, 0, 200]) };
      const f = (t, n) => { const G = network(j(t, n), o, T); spread(G, true); return Math.max(...G.nodes.map(x => x.d)) / Math.hypot(...n); }; return [f('residential', [400, 0]), f('residential', [0, 400]), f('steps', [0, 40]), uphill(0.1), uphill(-0.1)]; });
    ok(Math.abs(s[0] - 1.21) < 0.01 && Math.abs(s[1] - 1) < 0.001 && Math.abs(s[2] - 2) < 0.001 && s[3] === s[4], `Walking: a slope of 10 % takes ${s[0].toFixed(2)} times as long as flat ground, stairs ${s[2]} times`); await p.context().close();
  }
  // 3. The planning rule, only for a place in Türkiye: the level of a school from its name or its tag; one that says neither is counted.
  {
    const els = [way(1, { highway: 'residential' }, [[-2400, 0], [0, 0], [2400, 0]]), dot(2, { amenity: 'school', name: 'Moda İlkokulu' }, [300, 0]), dot(3, { amenity: 'school', 'isced:level': '2' }, [-900, 0]), dot(4, { amenity: 'school', name: 'Kadıköy Anadolu Lisesi' }, [2000, 0]), dot(5, { amenity: 'school', name: 'Test Koleji' }, [100, 0]), dot(6, { amenity: 'clinic', name: '3 Nolu Aile Sağlığı Merkezi' }, [640, 0]), dot(7, { leisure: 'playground' }, [-120, 0])];
    const p = await walkOn(browser, els); await p.click('#walkBy [data-v="tr"]'); await p.waitForFunction(() => tab === 'walk' && walkReady() && walk.R === 2500 && document.getElementById('atBusy').hidden, null, { timeout: 30000 });
    const n = await needs(p), r = await p.evaluate(() => ({ notes: rowsOf('walk').notes.join(' '), rows: rowsOf('walk').groups[1].rows.map(x => x.val), time: document.getElementById('walkTime').hidden, sc: walkScale() }));
    ok(n['Primary school'] === 300 && n['Middle school'] === 900 && n['High school'] === 2000 && n['Family health centre'] === 640 && n.Playground === 120 && n.Nursery === null, `Walking: the services of the planning rule by their walk (${JSON.stringify(n)})`);
    ok(r.rows[0] === 'none · 500 m' && r.rows[3] === '640 m · 500 m' && /article 12/.test(r.notes) && /1 school does not say/.test(r.notes) && r.time && r.sc === 20000 && !p.errs.length, `Walking: the rule stands beside each walk, a school without a level is said (1:${r.sc}) ${p.errs.slice(0, 2).join(' ')}`); await p.context().close();
    const q = await page(browser, 'tools/urban-map/index.html#walk', { osm: { elements: els }, site: { lat: 41, lng: 2.16, name: 'Barcelona' } }); await q.click('#run'); await q.waitForFunction(() => tab === 'landuse' && /No streets for walking/.test((document.getElementById('atToast') || {}).textContent || ''), null, { timeout: 30000 }).catch(() => {}); ok(await q.evaluate(() => tab === 'landuse' && document.getElementById('walkBy').hidden && !walk), 'Walking: the rule for Türkiye is not offered elsewhere; without streets near, the other sheets stay'); await q.context().close();
  }
  // 4. On a phone the settings of the walk can be touched and nothing is cut.
  {
    const p = await page(browser, 'tools/urban-map/index.html#walk', { osm: { elements: [way(1, { highway: 'residential' }, [[-600, 0], [600, 0]]), dot(2, { amenity: 'cafe' }, [100, 0])] } }); await p.setViewportSize({ width: 393, height: 760 }); await p.click('#run'); await p.waitForFunction(() => tab === 'walk' && document.getElementById('atBusy').hidden, null, { timeout: 30000 });
    const r = await p.evaluate(async () => { low(false); await new Promise(q => setTimeout(q, 400)); return { wide: document.documentElement.scrollWidth - innerWidth, bad: [...document.querySelectorAll('#walkGroup button')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.height < 40 || b.left < 0 || b.right > innerWidth || e.scrollWidth > e.clientWidth + 1); }).map(e => e.textContent) }; });
    ok(r.wide <= 0 && !r.bad.length && !p.errs.length, `Walking on a phone: nothing cut (${JSON.stringify(r)}) ${p.errs.slice(0, 2).join(' ')}`); await p.context().close();
  }
};
