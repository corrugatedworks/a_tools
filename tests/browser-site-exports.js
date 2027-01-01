// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser checks: Site Model, the same page: NURBS, the 3D files read back, 3D print, maps, results card, imagery. The list of parts is in browser.js.
const { ok } = require('./browser-shared.js');

module.exports = async ({ p, satlasHits }) => {
  {
    // NURBS: the .3dm holds one ground surface and the plain buildings as extrusions; the ones with a shape stay meshes.
    const nb = await p.evaluate(async () => { const bytes = await ATExport.write3dm(TM.exportScene({ nurbs: true })), rh = await ATExport.rhino(), doc = rh.File3dm.fromByteArray(bytes), out = { version: doc.archiveVersion, surf: 0, ext: 0, mesh: 0, yards: 0 };
      for (let i = 0; i < doc.objects().count; i++) { const g = doc.objects().get(i).geometry(), t = g.constructor.name; if (/NurbsSurface/.test(t)) out.surf++; else if (/Extrusion/.test(t)) { out.ext++; out.yards += g.profileCount - 1; } else if (/Mesh/.test(t)) out.mesh++; }
      const plain = TM.M.buildings.filter(b => !b.lod2); out.b = plain.length; out.shaped = TM.M.buildings.length - plain.length; out.holes = plain.reduce((s, b) => s + b.holes.length, 0); return out; });
    ok(nb.version === 70 && nb.surf === 1 && nb.ext === nb.b && nb.b > 10 && nb.yards === nb.holes && nb.mesh >= nb.shaped, `Site Model: NURBS .3dm is of archive version 7 and has the ground as one surface and ${nb.ext} buildings as extrusions with ${nb.yards} courtyards (${JSON.stringify(nb)})`);
    // The new 3D files read back with three.js's own loaders (glTF, COLLADA, 3MF), the IFC as a STEP file with every
    // reference defined; with UTM chosen they stay near 0, 0 and carry the UTM point. The .3dm knows its location.
    const rr = await p.evaluate(async () => {
      const box = o => { const T = window.THREE_ || null; let n = 0, mx = 0; o.traverse(c => { if (c.isMesh) n++; const a = c.geometry && c.geometry.attributes.position; if (a) for (let i = 0; i < a.count; i++) mx = Math.max(mx, Math.abs(a.getX(i)), Math.abs(a.getY(i)), Math.abs(a.getZ(i))); }); return { n, mx: Math.round(mx) }; };
      const [{ GLTFLoader }, { ColladaLoader }, { ThreeMFLoader }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/loaders/ColladaLoader.js'), import('three/addons/loaders/3MFLoader.js')]);
      const crs = document.getElementById('xCrs'); crs.value = 'utm';
      const X = TM.exportScene(), glb = ATExport.writeGlb(X), dae = ATExport.writeDae(X), ifc = ATExport.writeIfc(X), mf = await TM.print3mf(5000);
      const gl = await new Promise((res, rej) => new GLTFLoader().parse(glb, '', res, rej)), co = new ColladaLoader().parse(dae, ''), tm = new ThreeMFLoader().parse(mf.buffer.slice(mf.byteOffset, mf.byteOffset + mf.byteLength));
      const defs = new Set([...ifc.matchAll(/^#(\d+)=/gm)].map(m => m[1])), refs = [...ifc.replace(/'[^']*'/g, '').matchAll(/#(\d+)/g)].map(m => m[1]);
      const rh = await ATExport.rhino(), doc = rh.File3dm.fromByteArray(await ATExport.write3dm(X)), ea = doc.settings().earthAnchorPoint;
      crs.value = 'local';
      return { b: TM.buildingGroups(TM.M.buildings).length, half: TM.M.half, gl: box(gl.scene), glExtras: gl.scene.children[0] && gl.scene.children[0].userData.crs, mats: gl.parser.json.materials.length, co: box(co.scene), coUp: co.scene.rotation.x, tm: box(tm), tmObjs: tm.children.length,
        ifc: { proxies: (ifc.match(/=IFCBUILDINGELEMENTPROXY\(/g) || []).length, map: /IFCMAPCONVERSION/.test(ifc), refsOk: refs.every(r => defs.has(r)), n: defs.size }, ea: [ea.earthBasepointLatitude, ea.earthBasepointLongitude].map(v => +v.toFixed(4)), site: [TM.M.site.lat, TM.M.site.lng].map(v => +v.toFixed(4)) };
    });
    ok(rr.gl.n > rr.b && rr.gl.mx < rr.half * 1.6 + 200 && /^EPSG:326/.test(rr.glExtras) && rr.mats >= 5 && rr.co.n > rr.b && rr.co.mx < rr.half * 1.6 + 200 && rr.tmObjs >= 1 && rr.tm.n >= 2
      && rr.ifc.proxies >= rr.b && rr.ifc.map && rr.ifc.refsOk && rr.ea.join() === rr.site.join() && !p.errs.length,
      `Site Model: .glb (${rr.gl.n} meshes, ${rr.mats} materials, ${rr.glExtras}), .dae (${rr.co.n} meshes) and .3mf (${rr.tm.n} objects) read back with the three.js loaders near 0, 0 in UTM (largest ${rr.gl.mx} / ${rr.co.mx} m); .ifc ${rr.ifc.n} entities, ${rr.ifc.proxies} proxies, map conversion ${rr.ifc.map}, references ${rr.ifc.refsOk}; .3dm location ${rr.ea} ${p.errs.join(' ')}`);
    // The buildings of the print: a mosque of parts (a hall, a drum and a dome, small domes on the edge, a minaret 4 m away), a
    // row of narrow houses, a shed and a footbridge, at three scales: closed, one solid for each building, none too thin.
    const jo = await p.evaluate(async () => {
      await TM.joinReady(); const M = TM.M, was = [M.buildings, M.groups], L = ATUtm.local(M.site), P = ([x, y]) => { const q = L.ll(x, y); return { lat: q.lat, lon: q.lng }; }, sq = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
      const disc = (x, y, r) => Array.from({ length: 21 }, (_, i) => [x + r * Math.cos(i % 20 / 10 * Math.PI), y + r * Math.sin(i % 20 / 10 * Math.PI)]); let id = 1; const w = (ring, tags) => ({ type: 'way', id: id++, tags, geometry: ring.map(P) }), part = (r, t) => w(r, { 'building:part': 'yes', ...t });
      const els = [part(sq(-20, -20, 40, 40), { height: '20' }), part(disc(0, 0, 12), { height: '26', min_height: '20' }), part(disc(0, 0, 12), { height: '38', min_height: '26', 'roof:shape': 'dome' }), ...[-15, 0, 15].map(x => part(disc(x, -17, 2.5), { height: '23', min_height: '20', 'roof:shape': 'dome' })), part(disc(20.2, 23, 1.5), { height: '60', 'roof:shape': 'cone', 'roof:height': '9', 'tower:type': 'minaret' }),
        ...[0, 1, 2, 3, 4, 5].map(i => w(sq(60 + 5 * i, 0, 5, 12), { building: 'house', height: '9' })), w(sq(60, 60, 2, 3), { building: 'shed', height: '3' })];
      const ms = ATFabric.masses({ elements: els }, M.site, M.half, { ground: (x, y) => ATTerrain.at(M.T, x, y) }); ATFabric.roofs(ms); M.buildings = ms; M.groups = TM.buildingGroups(ms);
      const solids = t => { const E = new Map(), up = new Map(), k = q => q.map(v => Math.round(v * 1e5)).join(), f = a => { while (up.get(a) !== a) a = up.get(a); return a; }; t.forEach(tr => { const K = tr.map(k); K.forEach(a => up.has(a) || up.set(a, a)); K.forEach((a, i) => { const b = K[(i + 1) % 3]; up.set(f(a), f(b)); E.set(a + '|' + b, (E.get(a + '|' + b) || 0) + 1); }); }); let open = 0; E.forEach((n, e) => { const [a, b] = e.split('|'); if (a !== b && (E.get(b + '|' + a) || 0) !== n) open++; }); return { open, n: new Set([...up.keys()].map(f)).size }; };
      const at = scale => { const o = { ...TM.printOpts(), frame: false }, r = TM.printParts(scale, { ...o, scale }), s = r.buildings.map(solids), mm = 1000 / scale, xs = r.buildings[0].flat().filter(q => q[2] > (45 + ATTerrain.at(M.T, 20, 23) - M.T.min) * o.vx * mm && Math.hypot(q[0] / mm - 20.2, q[1] / mm - 23) < 20).map(q => q[0]), row = r.buildings[2].flat().map(q => q[0]);
        return { groups: M.groups.length, shells: s.length, open: s.reduce((a, b) => a + b.open, 0), several: s.filter(b => b.n > 1).length, minaret: +(Math.max(...xs) - Math.min(...xs)).toFixed(2), house: +((Math.max(...row) - Math.min(...row)) / mm).toFixed(1), fit: r.fit }; };
      const out = [500, 5000, 20000].map(at); [M.buildings, M.groups] = was; return out;
    });
    ok(jo.every(a => a.shells === a.groups && a.groups === 8 && !a.open && !a.several && a.minaret >= 0.75 && !a.fit.left && !a.fit.apart) && Math.abs(jo[0].minaret - 6) < 0.1 && jo[0].fit.thick === 0 && jo[1].fit.thick === 2 && jo[2].house === 5,
      `Site Model: printed buildings are one closed solid each at 1:500, 1:5000 and 1:20000, minarets are made thicker and houses in a row are not (${JSON.stringify(jo)})`);
    // 3D print: a width to fit, a frame with lettering, water sunk; every body closed; the .3mf reads back with its
    // coloured bodies. Data quality: the report block and a pill on the layer rows.
    const pr = await p.evaluate(async () => {
      const open = t => { const E = new Map(), k = q => q.map(v => (Math.round(v * 1000) / 1000 + 0).toFixed(3)).join(','); t.forEach(tr => { for (let i = 0; i < 3; i++) { const e = k(tr[i]) + '|' + k(tr[(i + 1) % 3]); E.set(e, (E.get(e) || 0) + 1); } });
        let bad = 0; E.forEach((v, e) => { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== v) bad++; }); return bad; };
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')); };
      set('xStl', 'fit:150'); set('xFrame', true); set('xWaterIn', true); set('xFrameText', 'Çeşme kıyısı, Aralık 2026');
      await TM.printFont();
      const o = TM.printOpts(), pp = TM.printParts(o.scale, o), mf = await TM.print3mf(o.scale, o);
      set('xLetters', 'engraved'); const oe = TM.printOpts(), pe = TM.printParts(oe.scale, oe), se = TM.printParts(oe.scale, { ...oe, stl: true }); set('xLetters', 'raised'); set('xFrameText', '');
      const cutOpen = [pe.frame, ...pe.text, se.frame].reduce((s, t) => s + open(t), 0), frameNote = document.getElementById('frameNote').textContent;
      const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js'), tm = new ThreeMFLoader().parse(mf.buffer.slice(mf.byteOffset, mf.byteOffset + mf.byteLength));
      let objs = 0; tm.traverse(c => { if (c.isMesh) objs++; });
      const note = document.getElementById('printNote').textContent;
      set('xStl', '5000'); set('xFrame', false);
      return { w: pp.size[0], open: [pp.ground, pp.frame, pp.water, pp.green, pp.woods, ...pp.text, ...pp.buildings].reduce((s, t) => s + open(t), 0), text: pp.text.length, objs, note, cutOpen, cutText: pe.text.length, stlCut: se.text.length, letters: pp.letters, frameNote,
        dq: document.querySelectorAll('#dq .dq-row').length, pills: (() => { let n = 0; for (const c of ['terrain', 'water', 'veg']) { document.querySelector(`#glCats [data-cat="${c}"]`).click(); for (const k of [...document.querySelectorAll('#glList [data-k]')].map(b => b.dataset.k)) { TM.layer(k); n += document.querySelectorAll('#glAbout .dq-pill').length; } } TM.layer(''); document.querySelector('#glCats [data-cat="terrain"]').click(); return n; })() };
    });
    ok(Math.abs(pr.w - 160) < 0.01 && pr.open === 0 && pr.letters && pr.text > 20 && pr.cutOpen === 0 && pr.cutText === pr.text && pr.stlCut === 0 && /characters fit/.test(pr.frameNote) && pr.objs >= 4 && /mm.*1:/.test(pr.note) && pr.dq >= 5 && pr.pills >= 3,
      `Site Model: 3D print 150 mm wide with a frame (${pr.w} mm) lettered in the frame's font (${pr.text} letter shells raised; cut in: frame closed, ${pr.cutText} fillings in the .3mf, none in the .stl), "${pr.frameNote}", every body closed, .3mf with ${pr.objs} coloured bodies, "${pr.note}"; data quality ${pr.dq} rows, ${pr.pills} layer pills`);
    // 3D print, trees, recesses and grooves: trees (four made up here) are closed solids in their own body and in the .stl,
    // left out when too small at 1:25000 or with Trees off; roads are empty recesses cut along their outlines (no road
    // body), green is flush; a water hollow with grooves on a made-up sea, cut along its outline; the preview shows the bodies in place of the model and goes away again. The pieces of a
    // building are one object in the 3D files: a merlon with its wall, a part with its building, a minaret with its mosque.
    const pt = await p.evaluate(async () => {
      const open = t => { const E = new Map(), k = q => q.map(v => (Math.round(v * 1000) / 1000 + 0).toFixed(3)).join(','); t.forEach(tr => { for (let i = 0; i < 3; i++) { const e = k(tr[i]) + '|' + k(tr[(i + 1) % 3]); E.set(e, (E.get(e) || 0) + 1); } });
        let bad = 0; E.forEach((v, e) => { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== v) bad++; }); return bad; };
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')); };
      const M = TM.M, keepTrees = M.trees, keepSea = M.sea, keepLaySea = M.lay.sea, h = M.half, out = {};
      M.trees = [[0.3, 0.2, 'broad', 6], [-0.3, 0.25, 'conifer', 5], [0.2, -0.3, 'shrub', 3], [-0.2, -0.2, 'broad', 1.5]].map(([x, y, kind, r]) => ({ x: x * h, y: y * h, r, h: 4 * r, kind, src: 'osm' }));
      M.sea = new Uint8Array(M.T.n * M.T.n); for (let j = 0; j < M.T.n; j++) for (let i = 0; i < M.T.n * 0.15; i++) M.sea[j * M.T.n + i] = 1;   // a sea along the west side
      M.lay.sea = [{ outer: [[-h, -h], [-0.7 * h, -h], [-0.7 * h, h], [-h, h]], holes: [] }];
      set('xStl', 'fit:150'); set('xTree', 'mesh'); set('xHatch', true); set('xWaterIn', true);
      let o = TM.printOpts(), pp = TM.printParts(o.scale, o), ps = TM.printParts(o.scale, { ...o, stl: true });
      out.trees = pp.trees.length; out.left = pp.treesLeft; out.grooved = pp.grooved; out.water = pp.water.length; out.stlWater = ps.water.length;
      out.open = [pp.ground, pp.water, pp.green, pp.woods, ...pp.trees, ps.ground, ps.woods].reduce((s, t) => s + open(t), 0);
      out.grooves = ps.grooveNodes;
      out.bodies = TM.printBodies(pp).filter(b => b.shells.length).map(b => b.name);
      const stl = TM.printStl(o.scale, o); out.stlTris = new DataView(stl.buffer || stl, stl.byteOffset || 0).getUint32(80, true);
      out.recessed = pp.recessed; 
      // The .stl holds all parts: their faces, but for those with two equal corners in the numbers of the file and the few that
      // go or come where solids touch, and their volume (mm³).
      const all = [ps.ground, ps.woods, ps.frame, ...ps.buildings, ...ps.trees, ...ps.text], vol = T => T.reduce((s, [a, b, c]) => s + a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), 0) / 6;
      const dv = new DataView(stl.buffer || stl, stl.byteOffset || 0), read = Array.from({ length: out.stlTris }, (_, i) => [0, 1, 2].map(c => [0, 1, 2].map(k => dv.getFloat32(96 + 50 * i + 12 * c + 4 * k, true))));
      const key = p => p.map(v => Math.round(v * 1e4)).join(), real = t => new Set(t.map(key)).size === 3; out.need = all.reduce((s, t) => s + t.filter(real).length, 0); out.flat = all.reduce((s, t) => s + t.length, 0) - out.need; out.off3 = Math.abs(vol(read) - all.reduce((s, t) => s + vol(t), 0)); out.tree3 = Math.min(...ps.trees.map(vol)); out.expLeft = M.trees.filter(t => 2 * t.r * pp.mm < 0.8).length;
      set('xStl', '25000'); o = TM.printOpts(); out.small = TM.printParts(o.scale, o).trees.length; out.note = document.getElementById('printNote').textContent + TM.about('print');
      set('xStl', 'fit:150'); set('xTree', 'off'); o = TM.printOpts(); out.off = TM.printParts(o.scale, o).trees.length; set('xTree', 'mesh');
      // The preview.
      set('xPreview', true); for (let i = 0; i < 300 && !TM.parts.print; i++) await new Promise(r => setTimeout(r, 50)); out.prev = { shown: !!(TM.parts.print && TM.parts.print.visible), model: TM.parts.ground.visible, note: document.getElementById('printPrevNote').textContent };
      set('xPreview', false); out.prev.gone = !TM.parts.print && TM.parts.ground.visible;
      // The sea as one named flat surface on the Water layer of the 3D files.
      const xw = TM.exportScene({ trees: 'off' }).meshes.filter(m => m.layer === 'Water'); out.waterMeshes = xw.map(m => `${m.name} ${m.idx.length / 3} triangles at ${m.pos[2].toFixed(2)} m`);
      M.trees = keepTrees; M.sea = keepSea; M.lay.sea = keepLaySea;
      // Pieces of one building.
      const sq = (x, y, w, d = w) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
      const B = [{ outer: sq(0, 0, 20), holes: [], tags: { building: 'yes' } }, { outer: sq(20, 0, 20), holes: [], tags: { building: 'yes' } },
        { outer: sq(100, 0, 30, 2), holes: [], wall: true, tags: {} }, { outer: sq(130, 0, 30, 2), holes: [], wall: true, tags: {} }, { outer: sq(110, 0.5, 1), holes: [], wall: true, merlon: true, tags: {} },
        { outer: sq(200, 0, 30), holes: [], tags: { building: 'mosque' } }, { outer: sq(204, 30, 3), holes: [], wall: true, spire: 'minaret', tags: {} }, { outer: sq(210, 10, 8), holes: [], tags: { 'building:part': 'yes' } },
        { outer: sq(300, 0, 3), holes: [], wall: true, spire: 'minaret', tags: {} }];
      out.groups = TM.buildingGroups(B).map(g => g.join('+'));
      // In the model: a click on the minaret or the part selects the mosque (the main body), on a merlon its wall; the
      // laser numbers the mosque and its part with one number, a and b. A building of several pieces keeps the heights of
      // the data (no arrow, no fields, setHeight does nothing); a building of one piece can still be edited.
      B.forEach(b => { b.z0 = 0; b.z1 = 10; b.gid = 'g' + b.outer[0].join('_'); });
      TM.groupBuildings(B);
      out.main = [TM.pieceOf(B[6]) === B[5], TM.pieceOf(B[7]) === B[5], TM.pieceOf(B[4]) === B[2], TM.pieceOf(B[0]) === B[0]];
      out.fixed = [!TM.editable(B[5]), !TM.editable(TM.pieceOf(B[7])), TM.editable(B[0]), TM.editable(B[8]) === false];
      { const keep = M.buildings; M.buildings = B; const z = B[5].z1; TM.setHeight(B[5], 40); out.fixed.push(B[5].z1 === z && !Object.keys(TM.edits).includes(B[5].gid)); M.buildings = keep; }
      const keepB = M.buildings; M.buildings = B; out.nos = TM.laserBlocks().map(x => String(x.no)); M.buildings = keepB;
      // Sudden jumps eased in the model (the shore of the flat sea here): some nodes differ from the measured ground kept
      // for the drawings and GIS files, and the 3D file note says so.
      let dz = 0; for (let k = 0; k < M.T.z.length; k++) dz = Math.max(dz, Math.abs(M.T.z[k] - M.Tx.z[k]));
      out.smooth = { eased: M.eased, dz: +dz.toFixed(2), note: /sudden jumps in the ground eased/.test(TM.exportScene().note) };
      return out;
    });
    ok(pt.trees >= 2 && pt.left >= pt.expLeft && pt.small === 0 && pt.off === 0 && pt.open === 0 && pt.bodies.includes('Trees') && !pt.bodies.includes('Roads') && pt.grooved && pt.water > 0 && pt.stlWater === 0 && pt.grooves > 20 && Math.abs(pt.stlTris - pt.need) < 0.001 * pt.need && pt.off3 < 0.5 * pt.tree3
      && /too small to print/.test(pt.note) && pt.prev.shown && !pt.prev.model && /how the print will look/.test(pt.prev.note) && pt.prev.gone
      && pt.groups.join() === ['0', '1', '2+3+4', '5+6+7', '8'].join() && pt.main.every(Boolean) && pt.fixed.length === 5 && pt.fixed.every(Boolean) && pt.waterMeshes.some(t => /^sea \d+ triangles at 0\.05 m$/.test(t)) && pt.nos.some(n => /^\d+a$/.test(n) && pt.nos.includes(n.slice(0, -1) + 'b')) && pt.smooth.eased > 0 && pt.smooth.dz > 0 && pt.smooth.note,
      `Site Model: 3D print with ${pt.trees} tree solids (${pt.left} too small, none at 1:25000 or with Trees off), every body closed, bodies ${pt.bodies.join(', ')}; ${pt.recessed} roads cut as recesses; ${pt.grooves} groove nodes in the sea; .stl ${pt.stlTris} triangles with the recesses and trees (${pt.need} in its parts and ${pt.flat} without an area, volume ${pt.off3.toFixed(3)} mm³ apart, the smallest tree ${pt.tree3.toFixed(3)}); preview ${JSON.stringify(pt.prev)}; building groups ${pt.groups.join(' · ')}, a click selects the main body ${pt.main.join()}, heights of several pieces fixed ${pt.fixed.join()}, laser numbers ${pt.nos.join(' ')}; water surfaces ${pt.waterMeshes.join(', ')}; sudden jumps eased ${JSON.stringify(pt.smooth)}`);
    // Fewer than 18 % of the trees wide enough at the scale: none is printed and the woods stand raised, and the page says so.
    // From 18 % on the trees are printed. Shrubs are not counted. Without woods nothing is raised, and the page says that too.
    const few = await p.evaluate(() => {
      const open = t => { const E = new Map(), k = q => q.map(v => (Math.round(v * 1000) / 1000 + 0).toFixed(3)).join(','); t.forEach(tr => { for (let i = 0; i < 3; i++) { const e = k(tr[i]) + '|' + k(tr[(i + 1) % 3]); E.set(e, (E.get(e) || 0) + 1); } }); let bad = 0; E.forEach((v, e) => { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== v) bad++; }); return bad; };
      const M = TM.M, h = M.half, keep = [M.trees, M.lay.cover], set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); }, was = document.getElementById('xStl').value, wood = { cls: 'wood', outer: [[-0.8 * h, -0.8 * h], [0.8 * h, -0.8 * h], [0.8 * h, 0.8 * h], [-0.8 * h, 0.8 * h]], holes: [] };
      const run = (scale, wide, cover, shrubs = 0) => {   // 100 trees, so many of them with a crown of 1 mm at the scale, the others of half a millimetre; and shrubs
        M.trees = Array.from({ length: 100 + shrubs }, (_, i) => ({ x: ((i % 10) / 10 - 0.45) * h, y: ((i / 10 | 0) % 10 / 10 - 0.45) * h, r: (i < wide ? 0.5 : 0.25) * scale / 1000, h: 12, kind: i < 100 ? 'broad' : 'shrub', src: 'osm' })); M.lay.cover = cover;
        set('xStl', String(scale)); const pp = TM.printParts(scale, { ...TM.printOpts(), frame: false }); return { woods: pp.woods.length > 0, trees: pp.trees.length > 0, open: open(pp.woods) + open(pp.ground), says: /woods are raised instead/.test(document.getElementById('printNote').textContent), note: (document.getElementById('printNote').textContent.match(/Only.*?(instead|printed)\./) || [''])[0] };
      };
      const out = { few: [2000, 5000, 10000].map(s => run(s, 17, [wood])), many: [2000, 5000, 10000].map(s => run(s, 18, [wood])), shrubs: run(5000, 30, [wood], 400), bare: run(5000, 5, []) };
      [M.trees, M.lay.cover] = keep; set('xStl', was); return out;
    });
    ok(few.few.every(q => q.woods && !q.trees && !q.open && q.says) && [...few.many, few.shrubs].every(q => !q.woods && q.trees && !q.says) && !few.bare.trees && !few.bare.woods && /^Only 5 of 100 trees .* so no tree is printed\.$/.test(few.bare.note) && few.few[0].note === 'Only 17 of 100 trees are big enough to print at this scale, so the woods are raised instead.', `Site Model: 3D print, under 18 % of the trees the woods are raised in their place, at three scales ${JSON.stringify(few)}`);
    // Analysis maps: every one paints and has a legend; flood and catchments come from the flow analysis.
    const maps = await p.evaluate(async () => { const out = {}; for (const k of ['tri', 'tpi', 'curv', 'flood', 'basins', 'slr', 'slope']) { const s = document.getElementById('mapOn'); s.value = k; s.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 120)); out[k] = document.getElementById('legend').children.length + (document.getElementById('legTitle').textContent ? 1 : 0); } const A = TM.M.A; out.basinCount = A.basins.length; out.hand = A.hand.length === TM.M.T.z.length; return out; });
    ok(['tri', 'tpi', 'curv', 'flood', 'basins', 'slr'].every(k => maps[k] >= 2) && maps.basinCount >= 1 && maps.hand, `Site Model: analysis maps draw with legends ${JSON.stringify(maps)}`);
    for (const v of ['iso', 'plan', 'section', 'persp']) await p.evaluate(x => document.querySelector(`#view button[data-v="${x}"]`).click(), v);
    const looks = [], legendNow = () => p.evaluate(async () => { await new Promise(r => setTimeout(r, 250)); return { edges: TM.parts.lines.visible && TM.parts.lines.children.length === 3, ramp: [...document.querySelectorAll('#legend i')].map(i => i.style.background).join() }; });
    looks.push(await legendNow()); for (const v of ['atlas', 'ink', 'sat', 'clay']) { await p.evaluate(x => document.querySelector(`#style button[data-v="${x}"]`).click(), v); looks.push(await legendNow()); }
    ok(looks.map(l => +l.edges).join('') === '11101' && looks[0].ramp && looks[4].ramp === looks[0].ramp && looks[2].ramp !== looks[0].ramp, `Site Model: thin edges on Clay, Atlas and Linework, and the map on Clay has the same colours after a change of style ${JSON.stringify(looks)}`);
    ok(!p.errs.length, `Site Model: views and styles switch without errors ${p.errs.length ? JSON.stringify(p.errs.slice(0, 2)) : ''}`);
    // The frame after the build: the four steps, the layer pictures, the viewer's mouse and the dark view.
    const ui = await p.evaluate(async () => {
      const out = {}, wait = ms => new Promise(r => setTimeout(r, ms));
      TM.job('explore'); TM.setTab('layers'); out.card = !document.getElementById('app').classList.contains('start') && /Kadıköy/.test(document.getElementById('placeName').textContent) && document.querySelectorAll('#jobs button').length === 4 && !document.querySelector('[data-page=explore]').hidden;
      out.tools = !document.getElementById('bar').hidden && document.querySelector('#view button.on').textContent === '3D';
      out.chips = [...document.querySelectorAll('#glCats [data-cat]')].map(c => c.textContent).join('|');
      document.querySelector('#glCats [data-cat="water"]').click(); document.querySelector('#glList [data-k="flood"]').click(); await wait(150);
      out.flood = [document.getElementById('mapOn').value, document.querySelector('#legTitle').textContent, !document.getElementById('legBox').hidden && document.querySelectorAll('#legend i').length > 1, (await fetch(document.querySelector('#glList .gl-row.on img').src)).ok];
      document.querySelector('#glCats [data-cat="img"]').click(); document.querySelector('#glList [data-k="img:mosaic"]').click(); await wait(100);
      out.img = [document.querySelector('#style button.on').dataset.v, document.getElementById('satSrc').value, document.querySelector('#legTitle').textContent];
      document.querySelector('#glCats [data-cat="terrain"]').click(); document.querySelector('#glList [data-k=""]').click(); await wait(100);
      out.plain = [document.getElementById('mapOn').value, document.querySelector('#style button.on').dataset.v];
      // Pressed again, a layer turns off; "Maps over the imagery" keeps both; the legend survives every redraw.
      const row = k => document.querySelector(`#glList [data-k="${k}"]`), cat = c => document.querySelector(`#glCats [data-cat="${c}"]`).click();
      cat('water'); row('flood').click(); row('flood').click(); await wait(100); out.toggle = document.getElementById('mapOn').value;
      row('slr').click(); cat('veg'); cat('water'); row('basins').click(); cat('sun'); cat('water'); await wait(100);
      document.getElementById('glOver').checked = true; cat('img'); row('img:s2').click(); await wait(100);
      out.over = [document.getElementById('mapOn').value, document.querySelector('#style button.on').dataset.v];
      row('img:s2').click(); document.getElementById('glOver').checked = false; await wait(200);
      out.after = [document.querySelector('#style button.on').dataset.v, !!document.getElementById('legend') && document.getElementById('legend').isConnected, !!document.getElementById('slrBox'), /null|undefined/.test(document.getElementById('panel').textContent)];
      cat('terrain'); row('').click(); await wait(100);
      const c = TM.controls; out.mouse = [c.mouseButtons.RIGHT, !c.enableZoom]; out.shadowMap = TM.sun.shadow.map && TM.sun.shadow.map.width;
      ATools.setTheme('dark'); await wait(100); out.dark = getComputedStyle(document.querySelector('#stage')).backgroundColor;
      ATools.setTheme('light'); await wait(100); out.light = getComputedStyle(document.querySelector('#stage')).backgroundColor;
      return out;
    });
    ok(ui.card && ui.tools && /Terrain7.*Vegetation8.*Imagery4/.test(ui.chips), `Site Model layout: the site, the four steps, the view bar and the layer groups (${ui.chips})`);
    ok(ui.flood.join() === 'flood,Flood,true,true' && ui.img[0] === 'sat' && ui.img[1] === 'mosaic' && ['Satellite picture is loading', 'No satellite picture'].includes(ui.img[2]) && ui.plain.join() === ',clay' && ui.toggle === '' && ui.over.join() === 'basins,sat' && ui.after.join() === 'clay,true,true,false', `Site Model: the ground layer picker sets the map (its legend over the view, its picture in the list), the imagery instead of the map, back to plain; pressed again a layer turns off, maps over the imagery on request, no stray text ${JSON.stringify(ui)}`);
    // Satlas 2.5 m imagery: the first imagery row, read from its tiles (mocked), credited in the exports that use it.
    const sl = await p.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), row = k => document.querySelector(`#glList [data-k="${k}"]`);
      document.querySelector('#glCats [data-cat="img"]').click(); const rows = [...document.querySelectorAll('#glList .gl-row')].map(b => b.dataset.k).join();
      row('img:satlas').click(); for (let i = 0; i < 100 && !(TM.M.satlas && (TM.M.satlas.rgb || TM.M.satlas.error)); i++) await wait(100);
      const s = TM.M.satlas || {}, out = { rows, src: document.getElementById('satSrc').value, rgb: !!s.rgb, err: s.error || '', cover: s.cover, year: s.year, sum: document.querySelector('#legTitle').textContent,
        attr: JSON.parse(TM.geoJson()).attribution, desc: document.getElementById('legBox').innerText, warn: document.querySelector('#glAbout .warnt').innerText, facts: document.getElementById('glFacts').innerText.replace(/\s+/g, ' ') };
      row('img:satlas').click(); await wait(100); out.after = document.getElementById('satSrc').value + ',' + document.querySelector('#style button.on').dataset.v;
      return out;
    });
    ok(sl.rows.startsWith('img:satlas,img:s2,') && sl.src === 'satlas' && sl.rgb && sl.cover > 0.99 && sl.year === 2023 && satlasHits() > 0 && /Satellite 2\.5 m/.test(sl.sum) && [sl.desc, sl.warn].every(t => /sharpened by AI\. Details that you see may not be real/.test(t)) && /^Source .*Satlas.* Date 2023 Resolution About 2\.5 m, .* Credit Satlas super-resolution 2023/.test(sl.facts) && /imagery Satlas super-resolution 2023, Allen Institute for AI \(ODC-By\)/.test(sl.attr) && /clay/.test(sl.after) && !p.errs.length,
      `Site Model: Satlas 2.5 m is the first imagery row (above Sentinel-2, said to be sharpened by AI), read from its tiles (${satlasHits()}), credited in the GeoJSON; pressed again it goes back ${JSON.stringify(sl)}`);
    // The cloudless picture: the quarterly mosaic with its months and credit; the mosaic of 2016 when that fails or has holes.
    const cl = await p.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), row = k => document.querySelector(`#glList [data-k="${k}"]`), S = ATSentinel, keep = [S.mosaic, S.cloudless], out = {};
      const pic = (cover, more) => ({ n: 2, step: 500, half: 500, rgb: new Uint8ClampedArray(16).fill(200), cover, ...more }), q = { quarters: ['2026 Q2', '2025 Q3'], months: 'April to June 2026', year: 2026 };
      S.cloudless = async () => pic(1, { year: 2016 });
      for (const [name, f] of [['new', async () => pic(1, q)], ['holes', async () => pic(0.5, q)], ['down', async () => { throw Object.assign(new Error('x'), { why: 'No.' }); }]]) {
        delete TM.M.cloudless; S.mosaic = f; row('img:mosaic').click(); for (let i = 0; i < 50 && !(TM.M.cloudless && !TM.M.cloudless.loading); i++) await wait(50); await wait(50);
        out[name] = [document.querySelector('#legTitle').textContent, JSON.parse(TM.geoJson()).attribution, document.getElementById('status').textContent, document.getElementById('glFacts').innerText.replace(/\s+/g, ' ')]; row('img:mosaic').click(); await wait(50);
      }
      [S.mosaic, S.cloudless] = keep; delete TM.M.cloudless; return out;
    });
    ok(cl.new[0] === 'Satellite, April to June 2026' && /Contains modified Copernicus Sentinel data 2025, 2026 \(/.test(cl.new[1]) && !/EOX/.test(cl.new[1]) && ['holes', 'down'].every(k => cl[k][0] === 'Satellite 2016' && /cloudless 2016 by EOX/.test(cl[k][1]) && /the one of 2016/.test(cl[k][2]) && /Date 2016 Resolution 10 m Credit .*EOX/.test(cl[k][3])) && /Date April to June 2026 Resolution 10 m Credit .*Global Mosaics/.test(cl.new[3]) && !p.errs.length,
      `Site Model: the satellite picture without clouds names its months and years; without it the one of 2016, credited to EOX ${JSON.stringify(Object.values(cl).map(v => v[0]))}`);
    // Screen and file always agree on the picture, its name and its credit: while it loads, when it fails, when it comes.
    // Each picture has one colour of its own; the ground is read back from the painted plan inside the .kmz.
    const agree = await p.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), $ = id => document.getElementById(id), row = k => document.querySelector(`#glList [data-k="${k}"]`), S = ATSentinel, O = ATOpen, keep = [S.mosaic, S.cloudless, S.satlas, O.aerial, TM.M.s2, ATGis.zip, URL.createObjectURL], out = {};
      const pic = (c, more) => ({ n: 2, step: 500, half: 500, rgb: new Uint8ClampedArray([...c, 255, ...c, 255, ...c, 255, ...c, 255]), cover: 1, ...more }), no = async () => { throw new TypeError('down'); };
      const look = () => [$('legTitle').textContent, (JSON.parse(TM.geoJson()).attribution.match(/; imagery (.*?)(;|\. |$)/) || [])[1] || '', $('legSat').hidden];
      const boxes = ['sWater', 'sRoads', 'sShade', 'sTrees'].map(id => [id, $(id).checked]); boxes.forEach(([id]) => { $(id).checked = false; });
      let files = null, saved = 0; ATGis.zip = async f => { files = f; return keep[5](f); }; URL.createObjectURL = b => { saved++; return keep[6](b); };
      const plan = async () => {
        const doc = files.find(f => /\.kml$/.test(f.name)).data, img = await createImageBitmap(new Blob([files.find(f => /plan\.png$/.test(f.name)).data])), c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, img.width, img.height).data, n = [0, 0, 0]; for (let q = 0; q < d.length; q += 400) for (let k = 0; k < 3; k++) if (d[q + k] > 180 && d[q + (k + 1) % 3] < 80 && d[q + (k + 2) % 3] < 80) n[k]++;
        return [['red', 'green', 'blue'][n.indexOf(Math.max(...n))], (/imagery (.*?)(;|\. |<)/.exec(typeof doc === 'string' ? doc : new TextDecoder().decode(doc)) || [])[1] || ''];
      };
      const fresh = async (src, s2) => { if (row('img:' + src).classList.contains('on')) row('img:' + src).click(); await wait(100); ['cloudless', 'satlas', 'oam'].forEach(k => delete TM.M[k]); TM.M.s2 = s2; files = null; };
      document.querySelector('#glCats [data-cat="img"]').click();
      const s2 = { ...(keep[4] || {}), ...pic([250, 0, 0]), date: '2026-07-01', b: {} }, q = { quarters: ['2026 Q2'], months: 'April to June 2026', year: 2026 }, kmz = document.querySelector('[data-x="kmz"]'), png = document.querySelector('[data-x="png"]');
      // The .kmz and the picture of the view are asked for while the mosaic is on its way.
      let come; S.mosaic = () => new Promise(r => { come = () => r(pic([0, 0, 250], q)); }); S.cloudless = no;
      await fresh('mosaic', s2); row('img:mosaic').click(); await wait(150); out.loading = look(); kmz.click(); await wait(600); out.waits = [files === null, !$('busy').hidden, $('busyT').textContent];
      come(); for (let i = 0; i < 200 && kmz.disabled; i++) await wait(50); await wait(150); out.came = [...look(), ...await plan()];
      await fresh('mosaic', s2); row('img:mosaic').click(); await wait(150); saved = 0; png.click(); await wait(500); out.view = [saved]; come(); for (let i = 0; i < 200 && png.disabled; i++) await wait(50); out.view.push(saved);
      // Cancel leaves no file behind.
      await fresh('mosaic', s2); row('img:mosaic').click(); await wait(100); saved = 0; kmz.click(); await wait(5400); out.cancel = [!$('busyX').hidden]; $('busyX').click(); await wait(200); out.cancel.push(kmz.disabled, saved, $('busy').hidden); come(); await wait(200);
      // A picture of a part of the area: the rest is the scene of 10 m, or nothing, and every place says so.
      const plan0 = $('undOp').value; $('undOp').value = 0;   // the plan of an earlier check lies over the ground
      for (const has of [s2, null]) {
        const part = pic([0, 0, 250], { title: 'Part', credit: 'Part by Ada, CC-BY-4.0, via OpenAerialMap', provider: 'Ada', date: '2024-05-06', gsd: 0.1, n: 64, step: 1000 / 64 }); part.rgb = new Uint8ClampedArray(64 * 64 * 4); for (let q = 0; q < 64 * 64; q++) part.rgb.set([0, 0, 250, q % 64 > 31 && q >= 64 * 32 ? 255 : 0], 4 * q); O.aerial = async () => part;
        await fresh('oam', has); row('img:oam').click(); await wait(300); kmz.click(); await wait(50); for (let i = 0; i < 200 && kmz.disabled; i++) await wait(50); await wait(150);
        const img = await createImageBitmap(new Blob([files.find(f => /plan\.png$/.test(f.name)).data])), c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0); const px = (x, y) => [...g.getImageData(x * img.width, y * img.height, 1, 1).data].slice(0, 3).join(), doc = files.find(f => /\.kml$/.test(f.name)).data;
        (out.part = out.part || []).push([...look(), $('glFacts').textContent, px(0.03, 0.03), px(0.97, 0.97), (/<GroundOverlay><name>(.*?)</.exec(typeof doc === 'string' ? doc : new TextDecoder().decode(doc)) || [])[1], $('sources').textContent.match(/It covers [^.]*\./) + '']);
      }
      $('undOp').value = plan0;
      // None can be had: the scene of 10 m, or nothing at all.
      S.mosaic = no; S.satlas = no; O.aerial = no;
      for (const src of ['mosaic', 'satlas', 'oam']) for (const has of [s2, null]) {
        await fresh(src, has); row('img:' + src).click(); kmz.click(); await wait(50); for (let i = 0; i < 200 && kmz.disabled; i++) await wait(50); await wait(150);
        const [colour, credit] = await plan(); (out.failed = out.failed || []).push([...look(), has ? colour : '', credit, $('status').textContent, $('glMore').textContent]);
      }
      await fresh('oam', keep[4]); boxes.forEach(([id, on]) => { $(id).checked = on; }); [S.mosaic, S.cloudless, S.satlas, O.aerial] = keep; ATGis.zip = keep[5]; URL.createObjectURL = keep[6]; await wait(200); return out;
    });
    const s2c = /Copernicus Sentinel data .*Element 84.*2026-07-01/;
    ok(agree.loading[0] === 'Satellite 10 m' && s2c.test(agree.loading[1]) && agree.waits[0] && agree.waits[1] && agree.waits[2] === 'Loading the satellite picture' && agree.came[0] === 'Satellite, April to June 2026' && agree.came[3] === 'blue' && [1, 4].every(i => /Global Mosaics, 2026 Q2/.test(agree.came[i])) && agree.view.join() === '0,1',
      `Site Model: a .kmz and a picture of the view wait for the satellite picture that is still loading, a window says so, and the file holds that picture and its credit ${JSON.stringify([agree.loading, agree.waits, agree.came, agree.view])}`);
    const only = t => { const c = t.split(',').map(Number), k = c.indexOf(Math.max(...c)); return c.every((v, i) => (i === k ? v > 200 : v < 60)) ? k : -1; };   // which of red, green and blue a point is
    ok(agree.part.every((f, i) => f[0] === 'Aerial picture, 25 % of the area' && /^Part by Ada/.test(f[1]) && s2c.test(f[1]) === !i && /Covers ?25 % of the area/.test(f[3]) && (i ? /There is no picture of the rest/ : /The rest is the satellite picture of 10 m of 1 July 2026/).test(f[3]) && f[6] === 'Plan (Aerial picture, 25 % of the area)' && /25 % of the area/.test(f[7])) && only(agree.part[0][4]) === 0 && only(agree.part[1][4]) < 0 && agree.part.every(f => only(f[5]) === 2),
      `Site Model: an aerial picture of a part of the area says how much it covers, the picture of 10 m fills the rest on the screen and in the .kmz, and both are credited ${JSON.stringify(agree.part)}`);
    ok(agree.cancel.join() === 'true,false,0,true', `Site Model: that wait can be cancelled, then no file is made ${JSON.stringify(agree.cancel)}`);
    ok(agree.failed.every((f, i) => f[2] && (i % 2 ? f[0] === 'No satellite picture' && !f[1] && !f[4] && /no other satellite picture/.test(f[5]) : f[0] === 'Satellite 10 m' && s2c.test(f[1]) && f[3] === 'red' && s2c.test(f[4]) && /of 10 m instead/.test(f[5])) && /could not be loaded/.test(f[6])) && !p.errs.length,
      `Site Model: when the chosen picture cannot be had, the title, the credit and the .kmz name the picture that is shown, or none ${JSON.stringify(agree.failed)} ${p.errs}`);
    ok(ui.shadowMap === 4096 && ui.mouse[0] === null && ui.mouse[1] === true && ui.dark === 'rgb(36, 35, 31)' && ui.light !== ui.dark, `Site Model viewer: shadows on a ${ui.shadowMap} px map (it stayed at 512 and lost the shadows of buildings), no right button, zoom to cursor, the view goes dark with the theme (${ui.dark}, then ${ui.light})`);
  }
  {
    // Long work runs beside the page: a file made with its button is the file the page itself would make, nothing had to
    // fall back to the page, and a window covers the page meanwhile, takes the keys and offers Cancel only later.
    const here = await p.evaluate(async () => { const h = async d => [...new Uint8Array(await crypto.subtle.digest('SHA-1', await new Blob([d]).arrayBuffer()))].join(), o = TM.printOpts(); return { dxf: await h(ATExport.writeDxf(TM.exportScene())), obj: await h(ATExport.writeObj(TM.exportScene())), glb: await h(ATExport.writeGlb(TM.exportScene())), stl: await h(TM.printStl(o.scale, o)) }; });
    const fell = [], hear = m => /^In the page:/.test(m.text()) && fell.push(m.text()), made = {}; p.on('console', hear);
    for (const k of Object.keys(here)) {
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(k => document.querySelector(`[data-x="${k}"]`).click(), k)]);
      made[k] = [...require('crypto').createHash('sha1').update(require('fs').readFileSync(await d.path())).digest()].join();
    }
    p.off('console', hear); await p.waitForTimeout(200);
    const w = await p.evaluate(async () => {
      const el = document.getElementById('busy'), wait = ms => new Promise(r => setTimeout(r, ms)), out = { before: el.hidden }, t = document.getElementById('tabs') || document.body;
      const run = TM.busy('Making the file', () => wait(900)); await wait(100); out.soon = el.hidden; await wait(400); out.open = !el.hidden; out.text = el.innerText; out.cancel = !document.getElementById('busyX').hidden;
      out.covers = [[20, 20], [innerWidth / 2, innerHeight / 2], [innerWidth - 20, innerHeight - 20]].every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
      out.keys = !t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await run; out.after = el.hidden; return out;
    });
    const same = Object.keys(here).filter(k => here[k] === made[k]);
    ok(same.length === 4 && !fell.length, `Site Model, files made beside the page: ${same.join(', ')} are the same as made in the page${fell.length ? '; but ' + fell[0] : ''}`);
    ok(w.before && w.soon && w.open && w.covers && w.keys && !w.cancel && w.after && /Making the file/.test(w.text), `Site Model, the window while long work runs: covers the page after a moment, takes the keys and goes away (${JSON.stringify(w)})`);
  }
};
