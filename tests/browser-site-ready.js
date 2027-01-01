// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, ready-made 3D models of single buildings (ready.js): what is asked, the marks, the note and the
// list, the limits, the place of a model, the drawings, the files with their credits, the 3D print of models that are not
// closed, the laser page, the link and Undo. The server is mocked with small models made here. The list is in browser.js.
const { json, LL, ok, place } = require('./browser-shared.js');

// A .glb from triangles in metres (x east, y north, z up), as the models of the server are: Y up, north at -Z. more: extra
// bytes at the end; claim: the number of corners that the head says.
function glb(tris, { claim = 0, node = {} } = {}) {
  const pos = Float32Array.from(tris.flatMap(t => t.flatMap(([x, y, z]) => [x, z, -y]))), n = pos.length / 3, lo = [0, 1, 2].map(k => Math.min(...pos.filter((_, i) => i % 3 === k))), hi = [0, 1, 2].map(k => Math.max(...pos.filter((_, i) => i % 3 === k)));
  let j = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, ...node }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ bufferView: 0, componentType: 5126, count: claim || n, type: 'VEC3', min: lo, max: hi }], bufferViews: [{ buffer: 0, byteLength: pos.byteLength }], buffers: [{ byteLength: pos.byteLength }] }); while (j.length % 4) j += ' ';
  const b = Buffer.alloc(28 + j.length + pos.byteLength); b.writeUInt32LE(0x46546c67, 0); b.writeUInt32LE(2, 4); b.writeUInt32LE(b.length, 8); b.writeUInt32LE(j.length, 12); b.writeUInt32LE(0x4e4f534a, 16); b.write(j, 20, 'latin1'); b.writeUInt32LE(pos.byteLength, 20 + j.length); b.writeUInt32LE(0x004e4942, 24 + j.length); Buffer.from(pos.buffer).copy(b, 28 + j.length); return b;
}
// A block of w × d × h metres around 0, 0. open: without its floor and its roof, and every second wall turned inside out.
function block(w, d, h, open = false) {
  const c = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], T = [];
  c.forEach((p, i) => { const q = c[(i + 1) % 4], l = [[[...p, 0], [...q, 0], [...q, h]], [[...p, 0], [...q, h], [...p, h]]]; T.push(...(open && i % 2 ? l.map(t => [t[0], t[2], t[1]]) : l)); });
  if (open) T.push([[...c[0], h - 1], [...c[1], h - 1], [...c[2], h - 1]], [[...c[0], h - 1], [...c[2], h - 1], [...c[3], h - 1]]);   // a sheet as the roof, a metre under the top of the walls
  else T.push([[...c[0], h], [...c[1], h], [...c[2], h]], [[...c[0], h], [...c[2], h], [...c[3], h]], [[...c[0], 0], [...c[2], 0], [...c[1], 0]], [[...c[0], 0], [...c[3], 0], [...c[2], 0]]);
  return T;
}

module.exports = async browser => {
  const { ctx, errs, open, built, osm } = await place(browser), wait = (p, ms) => p.waitForTimeout(ms);
  // Two houses of the map that stand free, far from each other.
  const first = await open(); await first.evaluate(() => document.querySelector('#size [data-v="500"]').click()); await first.click('#build'); await built(first);
  const H = await first.evaluate(() => { const l = TM.M.buildings.filter(b => !b.wall && !b.bridge && b.outer.length === 4 && b.grp.pieces.length === 1 && b.outer.every(q => Math.max(...q.map(Math.abs)) < 200) && !TM.M.buildings.some(o => o !== b && (o.outer.some(q => ATTerrain.inside(q, b.outer)) || b.outer.some(q => ATTerrain.inside(q, o.outer))))).map(b => { const o = b.outer, s = [0, 1].map(k => Math.hypot(o[k + 1][0] - o[k][0], o[k + 1][1] - o[k][1])); return { c: [0, 1].map(k => o.reduce((a, q) => a + q[k], 0) / 4), s, a: Math.atan2(o[1][1] - o[0][1], o[1][0] - o[0][0]) }; }).filter(h => Math.min(...h.s) > 9 && Math.max(...h.s) < 40), far = l.filter(h => Math.hypot(h.c[0] - l[0].c[0], h.c[1] - l[0].c[1]) > 90); return [l[0], far[0]]; }); await first.close();
  const turned = (T, a) => T.map(t => t.map(([x, y, z]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]));
  const [A, B] = H, off = [4, -3], S = {   // where they stand in the source, their titles, licences (0: CC0, 1: CC BY, 7: not known) and files
    501: { at: [A.c[0] + off[0], A.c[1] + off[1]], t: 'House of tests', l: 1, f: glb(turned(block(...A.s, 17), A.a)) }, 502: { at: B.c, t: 'Open <b>house</b>', l: 0, f: glb(turned(block(...B.s, 9, true), B.a)) },
    503: { at: [-150, 150], t: 'Too many faces', l: 1, f: Buffer.concat([glb(block(20, 20, 9), { claim: 600000 }), Buffer.alloc(3e6)]) }, 504: { at: [150, -150], t: 'No licence', l: 7, f: glb(block(9, 9, 9)) }, 505: { at: [A.c[0] + off[0] + 1, A.c[1] + off[1]], t: 'House of tests', l: 1, f: glb(block(9, 9, 9)) },
    506: { at: [248, 0], t: 'Over the edge', l: 0, f: glb(block(12, 12, 9)) }, 507: { at: [400, 0], t: 'Outside', l: 0, f: glb(block(12, 12, 9)) } };
  const asks = []; await ctx.route('https://3dmr.eu/**', r => {
    const u = r.request().url(), id = u.split('/').pop(); asks.push(u.replace('https://3dmr.eu/api/', '')); if (/search/.test(u)) return json(r, Object.entries(S).map(([k, s]) => { const c = LL(s.at); return [+k, c.lat, c.lon, s.t]; }));
    return /info/.test(u) ? json(r, { id: +id, title: S[id].t, license: S[id].l, author: 77, desc: '' }) : r.fulfill({ body: S[id].f, contentType: 'model/gltf-binary', headers: { 'access-control-allow-origin': '*', 'content-length': String(S[id].f.length) } });
  });
  await ctx.route('https://api.openstreetmap.org/**', r => { asks.push('name'); return json(r, { user: { display_name: 'A. Mapper' } }); });
  const ready = p => p.waitForFunction(() => TM.READY().state === 'ok', null, { timeout: 20000 }), text = (p, id) => p.evaluate(id => document.getElementById(id).innerText.replace(/\s+/g, ' ').trim(), id), state = p => p.evaluate(() => ({ v: document.getElementById('ready').value, on: TM.M.buildings.filter(b => b.model).map(b => b.model.id), n: TM.M.buildings.length, credit: TM.M.credit }));
  const p = await open(); await p.evaluate(() => document.querySelector('#size [data-v="500"]').click()); await p.click('#build'); await built(p); await ready(p); await wait(p, 300);

  // 18a. What is asked, what is offered.
  {
    const l = await p.evaluate(() => TM.readyList().map(q => [q.id, q.state, q.of ? 1 : 0])), note = await text(p, 'dataNote'), list = await text(p, 'readyList'), bold = await p.evaluate(() => document.querySelectorAll('#readyList b').length), s = await state(p);
    ok(l.map(q => q[0]).join() === '501,502,503,504,506' && l.map(q => q[1]).join() === 'ok,ok,no,no,ok' && l[0][2] && l[1][2] && /^3 buildings here have a ready-made 3D model\. They are marked in violet\./.test(note) && /Add all Choose one by one/.test(note) && /more than 150,000 would make the model too slow/.test(list) && /licence is not known/.test(list) && /by A\. Mapper, CC BY 4\.0/.test(list) && !bold && !s.on.length && asks.filter(a => /search/.test(a)).length === 1 && !asks.includes('model/504') && !asks.includes('info/507') && asks.filter(a => a === 'name').length === 1,
      `Site Model, ready-made models: three are offered, one has too many faces, one no licence, the same one twice shows once; "${note.slice(0, 90)}" (${asks.length} questions to the server)`);
  }
  // 18b. "Add all": they stand on their buildings, one that reaches over the edge is named; drawings and files name the authors.
  {
    const n0 = (await state(p)).n; await p.click('#dataNote [data-ready="all"]'); await p.waitForFunction(() => /now in the model/.test(document.getElementById('msg').innerText), null, { timeout: 30000 }); const m = await text(p, 'msg'), s = await state(p);
    const at = await p.evaluate(([A, B]) => TM.M.buildings.filter(b => b.model).map(b => { const c = [0, 1].map(k => { const v = b.outer.map(q => q[k]); return (Math.min(...v) + Math.max(...v)) / 2; }); return { id: b.model.id, off: Math.min(...[A, B].map(h => Math.hypot(c[0] - h.c[0], c[1] - h.c[1]))), moved: b.model.moved, h: b.z1 - b.zm, in: TM.M.buildings.filter(o => o !== b && ATTerrain.inside(c, o.outer)).length }; }), H);
    const f = await p.evaluate(async () => { const X = TM.exportScene(), g = new TextDecoder().decode(new Uint8Array(await new Blob([ATExport.writeGlb(X)]).arrayBuffer()).slice(20, 1500)), obj = await new Blob([ATExport.writeObj(X)].flat()).text(); return { mesh: X.meshes.filter(m => /3D model/.test(m.name)).map(m => m.name), glb: /3dmr\.eu\/model\/501/.test(g), obj: /House of tests/.test(obj), plan: /3dmr\.eu\/model\/501/.test(TM.planSvg().replace(/<[^>]*>/g, '')), geo: JSON.parse(TM.geoJson()).attribution.includes('“House of tests” by A. Mapper (CC BY 4.0, 3dmr.eu/model/501)'), link: TM.linkHash(), box: TM.M.models.length }; });
    ok(s.v === '502-501' && s.on.join() === '502,501' && s.n <= n0 && at.every(a => a.off < 1 && !a.in) && Math.abs(at[1].moved - 5) < 1 && at[0].moved < 0.8 && Math.abs(at[1].h - 17) < 0.01 && /2 ready-made 3D models are now in the model/.test(m) && /Over the edge: It reaches over the edge/.test(m), `Site Model, ready-made models: "Add all" sets two on the outlines of their buildings, one is moved by ${at[1].moved.toFixed(1)} m of 5; "${m}" ${JSON.stringify(at)}`);
    ok(f.mesh.length === 2 && f.glb && f.obj && f.plan && f.geo && /ready=502-501/.test(f.link), `Site Model, ready-made models: title, author, licence and address in the names of the meshes, the .glb, the plan and the .geojson; the link has them ${JSON.stringify(f).slice(0, 300)}`);
    // 18c. The print: one closed solid each, also of the open one; the .3mf and the .stl name the source; the laser pieces.
    const q = await p.evaluate(async () => {
      await TM.joinReady(); const o = { ...TM.printOpts(), frame: false, scale: 1000 }, r = TM.printParts(1000, o), M = TM.M, tall = M.buildings.filter(b => b.model).map(b => { const c = b.outer.reduce((a, v) => [a[0] + v[0] / b.outer.length, a[1] + v[1] / b.outer.length], [0, 0]), s = r.buildings.filter(t => { const x = t.flat(); return Math.min(...x.map(v => v[0])) < c[0] && Math.max(...x.map(v => v[0])) > c[0] && Math.min(...x.map(v => v[1])) < c[1] && Math.max(...x.map(v => v[1])) > c[1] && t.length >= 12; }); return s.map(t => ATFabric.closedSolid(t)); });
      const head = new TextDecoder().decode(new Uint8Array(TM.printStl(1000)).slice(0, 80)), u8 = new Uint8Array(await new Blob([await TM.print3mf(1000)]).arrayBuffer()), dv = new DataView(u8.buffer); let mf = '', at = 0;
      for (; dv.getUint32(at, true) === 0x04034b50;) { const n = dv.getUint32(at + 18, true), s = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true), d = u8.slice(s, s + n); if (/\.model$/.test(new TextDecoder().decode(u8.slice(at + 30, at + 30 + dv.getUint16(at + 26, true))))) mf = (await new Response(dv.getUint16(at + 8, true) ? new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : new Blob([d])).text()).slice(0, 1500); at = s + n; }
      const model = M.buildings.find(b => b.model); document.getElementById('lMake').value = 'layers'; const flat = TM.laserBlocks().filter(x => x.b.model).length; document.getElementById('lMake').value = 'mixed'; TM.togglePrint(model); const pr = TM.laserBlocks().filter(x => x.print), bed = TM.printBeds(); TM.togglePrint(model);
      return { closed: r.buildings.every(t => ATFabric.closedSolid(t)), n: r.buildings.length, groups: M.groups.length, tall, fit: r.fit, head, mf: /name="Copyright">[^<]*3dmr\.eu\/model\/501/.test(mf), models: flat, print: pr.map(x => x.name), beds: bed.beds.reduce((a, b) => a + b.items.length, 0), bed: bed.beds[0].items.every(i => ATFabric.closedSolid(i.p.tris)) };
    });
    ok(q.closed && q.tall.every(l => l.length && l.every(Boolean)) && q.fit.anew === 1 && !q.fit.left && /3dmr\.eu\/model\/501/.test(q.head) && q.mf && q.print.length === 1 && !q.models && q.beds === 1 && q.bed, `Site Model, ready-made models: ${q.n} closed solids in the print, the open house was made anew; a model picked on the laser page is one closed solid; the head of the .stl is "${q.head.replace(/\0/g, '')}" ${JSON.stringify({ ...q, tall: 0, head: 0 })}`);
    // 18d. Undo, Redo, the card, "Take off"; the link brings them back.
    await p.evaluate(() => TM.undo()); const u = await state(p), un = await text(p, 'dataNote'); await p.evaluate(() => TM.redo()); const r = await state(p); await p.evaluate(() => TM.offReady(501)); const t = await state(p);
    const z = await ctx.newPage(); z.on('pageerror', e => errs.push(e.message)); await z.goto('https://atools.test/tools/terrain-model/index.html#' + f.link); await built(z); await z.waitForFunction(() => TM.M.models && TM.M.models.length === 2, null, { timeout: 30000 }).catch(() => {}); const back = await state(z); await z.close();
    ok(!u.v && !u.on.length && u.n === n0 && !u.credit && /3 buildings|2 buildings/.test(un) && r.on.join() === '502,501' && t.on.join() === '502' && !/501/.test(t.credit) && back.on.join() === '502,501' && back.n === s.n, `Site Model, ready-made models: Undo gives the ${u.n} buildings of the map back, Redo the models, "Take off" leaves one, the link opens with both ${errs.slice(0, 2).join(' ')}`);
  }
  // 18e. All together stay under the limits; two models of one building do not both stand.
  {
    await p.evaluate(() => { TM.offReady(502); const l = TM.readyList(); l.find(q => q.id === 501).tris = 299995; }); await p.evaluate(() => TM.addAll()); const a = await state(p), m = await text(p, 'msg'); await p.evaluate(() => TM.addReady(501)); const b = await state(p);
    ok(a.on.join() === '502' && /House of tests, as all of them together would have more than 300,000 faces or 25 MB\. You can still add it one by one/.test(m) && b.on.length === 2 && !errs.length, `Site Model, ready-made models: "Add all" stops at 300,000 faces and names what is left, which can still be added alone ${errs.slice(0, 2).join(' ')}`);
    await p.evaluate(() => TM.job('export')); await wait(p, 200); const pic = await p.evaluate(async () => { const r = []; TM.scene.traverse(o => { if (o.material && o.material.color && o.material.color.getHexString() === '8f7cc0') { let v = true; for (let q = o; q; q = q.parent) v = v && q.visible; r.push(v); } }); return r; });
    ok(!pic.some(Boolean), 'Site Model, ready-made models: the violet marks are only there while the model is explored');
  }
  // 18f. With the surface or the bed of a river (water.js): the choice moves no model. One in the river goes down to the bed
  // with its foot, one in the place of a building stays as it is; both are closed in the print, and the link keeps all.
  {
    const C = await p.evaluate(() => { for (let x = -190; x <= 190; x += 10) for (let y = -190; y <= 190; y += 10) if (!TM.M.buildings.some(b => b.outer.some(q => Math.abs(q[0] - x) < 14 && Math.abs(q[1] - y) < 14) || ATTerrain.inside([x, y], b.outer))) return [x - 12, y]; return [0, 0]; });
    S[508] = { at: [C[0] + 12, C[1]], t: 'Pier', l: 0, f: glb(block(10, 10, 8)) }; const w = [[C[0] + 2, -400], [C[0] + 22, -400], [C[0] + 22, 400], [C[0] + 2, 400]]; osm.elements.push({ type: 'way', id: 880001, tags: { natural: 'water', water: 'river' }, geometry: [...w, w[0]].map(LL) }, { type: 'way', id: 880002, tags: { waterway: 'river' }, geometry: [[C[0] + 12, 400], [C[0] + 12, -400]].map(LL) });
    const q = await ctx.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.goto('https://atools.test/tools/terrain-model/index.html#at=40.99,29.028&size=500&ready=501-508'); await built(q); await q.waitForFunction(() => TM.M.models && TM.M.models.length === 2, null, { timeout: 30000 }).catch(() => {});
    const see = z => z.evaluate(async () => { await TM.joinReady(); const M = TM.M, b = M.buildings.find(x => x.model && x.model.id === 508), o = M.buildings.find(x => x.model && x.model.id === 501), r = TM.printParts(1000, { ...TM.printOpts(), frame: false, scale: 1000 }); return b && o ? { water: M.water, foot: o.z0, z0: b.z0, zm: b.zm, h: b.height, low: M.T.min, closed: r.buildings.every(t => ATFabric.closedSolid(t)), left: r.fit.left, link: TM.linkHash() } : { water: M.water }; });
    const pick = async v => { await q.evaluate(v => [...document.querySelectorAll('.wsel button')].find(b => b.dataset.v === v).click(), v); await q.waitForFunction(v => TM.M.water === v && document.getElementById('progress').hidden, v, { timeout: 60000 }).catch(() => {}); await wait(q, 700); };
    const a = await see(q); await pick('bed'); const b = await see(q); await pick('surface'); const c = await see(q); await q.close();
    const z = await ctx.newPage(); z.on('pageerror', e => errs.push(e.message)); await z.goto('https://atools.test/tools/terrain-model/index.html#' + b.link); await built(z); await z.waitForFunction(() => TM.M.models && TM.M.models.length === 2, null, { timeout: 30000 }).catch(() => {}); const d = await see(z); await z.close();
    ok(a.water === 'surface' && b.water === 'bed' && a.zm === b.zm && a.h === b.h && b.z0 < a.z0 - 1 && c.z0 === a.z0 && a.foot === b.foot && a.closed && b.closed && !b.left && /water=bed/.test(b.link) && /ready=501-508/.test(b.link) && d.water === 'bed' && Math.abs(d.z0 - b.z0) < 0.01 && !errs.length, `Site Model, ready-made models: with the bed of a river a model in the water stays at its height and its foot goes from ${(a.z0 || 0).toFixed(1)} to ${(b.z0 || 0).toFixed(1)} m, closed in the print; the link keeps both choices ${JSON.stringify([a, b, c, d].map(({ link, ...o }) => o))} ${errs.slice(0, 2).join(' ')}`);
  }
  await ctx.close();
};
