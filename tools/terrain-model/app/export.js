// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the scene written to the 3D files, and the download buttons. The list of parts is in ../app.js.
import './report.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { busyWhile, msg, syncSoon } from './frame.js';
import { beside } from './beside.js';
import { JOBS } from './jobs.js';
import { placer } from './outlines.js';
import { $, M, modelText, MS, segVal } from './site.js';
import { contours, CUT, cutLine, cutMesh, many, nodes } from './area.js';
import { contourInterval, coverClause, ownCredit } from './build.js';
import { gridMap, isDark, lcRamp, lodTris, MAPS, pictureReady } from './paint.js';
import { camera, domeAt, footOf, parts, renderer, requestRender, scene, stage, sunAt, sunDate, widen } from './view.js';
import { houseOf, paintNames, viewNames } from './labels.js';
import { nameOf, namesAt, plainName } from './names.js';
import { fmtH } from './inspect.js';
import { buildingGroups, clipToSquare, wallShell } from './shape.js';
export { buildingGroups, clipSquare, clipToSquare, groupBuildings, wallShell } from './shape.js';
import { drawn, ha } from './report.js';
import { printBeside, printFont, printName, printOpts, thinTrees } from './print3d.js';
import { analysisPolys, extraPolys, geoJson, geoTiff, geoTiffCells, kml, kmz, lcPolys, mapValues, outlinesReady, shapeZip } from './geodata.js';
import { printPlan, sheetPng, sheetSvg, sourceText } from './drawing.js';
import { sectionDxf } from './sectiondraw.js';
import { viewSvg } from './viewdraw.js';
import { blockCsv, printBeds, printsModels, LASER_TYPE, laserPack } from './laser.js';
import { joinReady } from './joined.js';
import { creditOf, SITE } from './ready.js';
import { sayCredit } from './readyview.js';
import { sunDayText, sunning, sunReady } from './sunplan.js';

// ---------- Export scene ----------
const wallName = b => nameOf(b) || (b.work === 'gate' ? 'city gate' : b.work) || (b.tags.historic === 'tower' ? 'tower' : 'wall');
export const pieceOf = b => (b && b.grp ? b.grp.main : b);   // what a click on a piece selects
// The ground as a mesh within tol metres of the grid, cut to a drawn area.
export function groundMesh(tol) { const T = M.T, G = ATExport.gridMesh(T.z, T.n, T.step, M.half, tol); if (!CUT) return G; const { pos, idx } = cutMesh(G); return { pos, idx }; }
export function exportScene({ trees = $('xTree').value, nurbs = false } = {}) {
  const T = M.T, n = T.n, half = M.half, flat = $('xVec').value === 'flat', Lc = ATUtm.local(M.site), zone = ATUtm.zoneOf(M.site.lat, M.site.lng), south = M.site.lat < 0;
  const utm = $('xCrs').value === 'utm';
  const place = utm ? { lat: M.site.lat, lng: M.site.lng, zone, south } : null, P = placer(place);
  const ground = (x, y) => ATTerrain.at(T, x, y), surface = (x, y) => ATTerrain.at(M.ground.surface.T, x, y);   // surface: that of the water, also over its bed
  const drape = (pts, lift = 0.15) => flat ? pts.map(p => [p[0], p[1], 0]) : ATTerrain.densify(pts, T.step).map(p => [p[0], p[1], ground(p[0], p[1]) + lift]);
  const X = { note: `a_tools Site Model, ${M.site.name || ''} ${M.site.lat.toFixed(6)}, ${M.site.lng.toFixed(6)}, ${modelText()}, metres, ${utm ? `UTM zone ${zone}${south ? 'S' : 'N'} (EPSG:${ATUtm.epsg({ zone, south })})` : 'local: site at 0,0, north +Y'}, heights above sea level${M.eased ? ', sudden jumps in the ground eased as in the model' : ''}${M.works && M.works.scarps + M.works.ditches + M.works.theatres ? ', the ground of old sites shaped from the map (estimated)' : ''}. Elevation ${T.src}; (c) OpenStreetMap contributors; ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} (EC JRC).${ownCredit() ? ' ' + ownCredit() + '.' : ''}${coverClause() ? ' ' + coverClause() + '.' : ''}`,
    P, place, layers: [], meshes: [], lines: [], points: [], blocks: {}, inserts: [], surfaces: [], extrusions: [] };
  // Where the file sits on the map, for the writers that keep coordinates near 0, 0 (glTF, Collada, IFC) and Rhino's
  // location: the UTM point of the site, the CRS, and true north in file coordinates (grid north differs from it).
  X.site = { lat: M.site.lat, lng: M.site.lng }; X.title = M.site.name || 'Site'; X.credit = '(c) OpenStreetMap contributors; ' + T.src + (M.credit ? '; ' + M.credit : '');
  if (utm) {
    const u0 = ATUtm.toUtm(M.site.lat, M.site.lng, zone, south), g = Lc.ll(0, 100), u1 = ATUtm.toUtm(g.lat, g.lng, zone, south), d = Math.hypot(u1.e - u0.e, u1.n - u0.n);
    X.origin = [u0.e, u0.n]; X.crs = 'EPSG:' + ATUtm.epsg({ zone, south }); X.crsName = `WGS 84 / UTM zone ${zone}${south ? 'S' : 'N'}`; X.zone = zone + (south ? 'S' : 'N'); X.north = [(u1.e - u0.e) / d, (u1.n - u0.n) / d];
  }
  const layer = (p, c) => { if (!X.layers.some(l => l[0] === p)) X.layers.push([p, c]); return p; };
  // NURBS (Rhino only): the ground as one cubic surface through the grid, buildings as extrusions.
  // A drawn area has no such grid: its ground is a mesh, cut along the edge of the area.
  if (nurbs && !CUT) X.surfaces.push({ name: 'terrain', layer: layer('Terrain', [205, 200, 188]), n, half, step: T.step, z: T.z });
  // Ground mesh: larger triangles where the ground is even, within 5 cm of the grid, so the files stay light.
  else X.meshes.push({ name: 'terrain', layer: layer('Terrain', [205, 200, 188]), ...groundMesh(0.05) });
  // Contours.
  const ci = contourInterval() || M.interval, cl = contours(T, ci);
  cl.forEach(l => { const ix = Math.abs(l.z / (ci * 5) - Math.round(l.z / (ci * 5))) < 1e-6; X.lines.push({ layer: layer(ix ? 'Terrain::Contours index' : 'Terrain::Contours', ix ? [90, 84, 74] : [150, 144, 132]), pts: l.pts.map(p => [p[0], p[1], flat ? 0 : l.z]), closed: l.closed, name: Math.round(l.z * 100) / 100 + ' m' }); });
  // Square outline at the lowest ground.
  X.lines.push({ layer: layer('Site', [200, 85, 61]), pts: (CUT || [[-half, -half], [half, -half], [half, half], [-half, half]]).map(p => [p[0], p[1], flat ? 0 : T.min]), closed: true, name: CUT ? 'site area' : 'site square' });
  // Water: its outlines and its surface. Where the bed is chosen the ground lies under them.
  const onWater = pts => (flat ? drape(pts) : ATTerrain.densify(pts, T.step).map(p => [p[0], p[1], surface(p[0], p[1]) + 0.05]));
  const clipR = r => r.map(p => [Math.max(-half, Math.min(half, p[0])), Math.max(-half, Math.min(half, p[1]))]);
  [...M.lay.sea, ...M.lay.water].forEach(pg => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer('Water', [86, 132, 170]), pts: onWater(clipR(r)), closed: true, name: pg.name || 'water' })));
  // Water bodies as surfaces: each sea area, lake and river area one named flat mesh on the Water layer, cut to the
  // square: the sea at sea level, other water level at the height three quarters of the ground inside it stay under (so
  // it shows over a bumpy surface model; a long river that falls across a large square lies at that height too).
  const waterMesh = (pg, sea) => clipToSquare({ outer: pg.outer, holes: pg.holes || [] }, half).forEach(pc => {
    const rings = [pc.outer, ...pc.holes]; let tris; try { tris = ATModel.cap(rings, 0, true); } catch (e) { return; } if (!tris.length) return;
    let level = 0;
    if (!sea) { const xs = pc.outer.map(p => p[0]), ys = pc.outer.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), st = Math.max(T.step, Math.sqrt((x1 - x0) * (y1 - y0) / 4000)), hs = [];
      for (let x = x0 + st / 2; x < x1; x += st) for (let y = y0 + st / 2; y < y1; y += st) if (ATTerrain.inside([x, y], pc.outer) && !pc.holes.some(h => ATTerrain.inside([x, y], h))) hs.push(surface(x, y));
      if (!hs.length) pc.outer.forEach(p => hs.push(surface(p[0], p[1])));
      hs.sort((a, b) => a - b); level = hs[Math.floor(hs.length * 0.75)]; }
    const z = flat ? 0 : level + 0.05, pos = new Float64Array(tris.length * 9), idx = new Uint32Array(tris.length * 3);
    tris.forEach((t, m) => t.forEach((v, c) => { pos.set([v[0], v[1], z], m * 9 + c * 3); idx[m * 3 + c] = m * 3 + c; }));
    const kind = sea ? 'sea' : pg.kind && pg.kind !== 'water' ? pg.kind : 'lake';
    X.meshes.push({ name: pg.name || kind, layer: layer('Water', [86, 132, 170]), pos, idx, props: { kind, base: +level.toFixed(2) } });
  });
  M.lay.sea.forEach(pg => waterMesh(pg, true)); M.lay.water.forEach(pg => waterMesh(pg, false));
  M.lay.waterways.filter(w => !w.tunnel).forEach(w => clipLine(w.pts, half).forEach(pts => X.lines.push({ layer: layer('Water::Streams', [86, 132, 170]), pts: drape(pts, 0.05), name: [w.kind, w.name].filter(Boolean).join(' ') })));
  if ($('sMetro').checked) (M.lay.metro || []).forEach(r => clipLine(r.pts, half).forEach(pts => X.lines.push({ layer: layer('Metro (underground)', [180, 85, 45]), pts: drape(pts, -3), name: r.line || 'metro' })));
  (M.lay.ruins || []).forEach(r => clipLine(r.pts, half).forEach(pts => X.lines.push({ layer: layer('Ruins', [107, 95, 78]), pts: drape(pts, 0.05), name: r.name || 'ruins' })));
  if ($('sFlow').checked) M.A.streams.forEach(s => X.lines.push({ layer: layer('Water::Flow lines', [130, 170, 200]), pts: drape(s.pts, 0.05), name: Math.round(s.area / 1e4) + ' ha' }));
  // Analysis outlines: flood band, catchments, sea level rise by 2100.
  const AP = analysisPolys(), outline = (L, c, pg, name) => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer(L, c), pts: drape([...r, r[0]], 0.1), closed: true, name }));
  AP.flood.filter(f => f.level === 2).forEach(f => f.polys.forEach(pg => outline('Analysis::Flood, under 2 m above water', [47, 106, 160], pg, 'under 2 m above water')));
  AP.basins.forEach(b => b.polys.forEach(pg => outline('Analysis::Catchments', [90, 122, 74], pg, `catchment ${b.id} · ${ha(b.area)}`)));
  AP.slr.filter(l => l.year === 2100).forEach(l => l.polys.forEach(pg => outline('Analysis::Sea level rise 2100', [47, 102, 144], pg, `${l.name} +${l.rise} m`)));
  // Land cover outlines (Sentinel-2, nine classes), each class on its own sub-layer.
  const lcC = lcRamp();
  lcPolys().forEach(c => c.polys.forEach(pg => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer('Land cover::' + c.name, hexRgb(lcC[c.id - 1])), pts: drape([...r, r[0]], 0.08), closed: true, name: c.name }))));
  ['change', 'burn'].forEach(k => extraPolys(k).forEach(c => c.polys.forEach(pg => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer(`Analysis::${MAPS[k].title}::${c.name}`, hexRgb(MAPS[k].ramp[c.id - 1])), pts: drape([...r, r[0]], 0.1), closed: true, name: c.name })))));
  // Sun paths on a dome over the site (radius 1.25 × the half side, centred at the lowest ground), and the outlines of
  // the sun or wind map shown.
  if ($('sPaths').checked) [['06-21', '21 June'], ['03-20', 'equinox'], ['12-21', '21 December']].forEach(([v, nm]) => {
    const d = sunDate(v), pts = []; for (let t = 0; t <= 24; t += 1 / 6) { const p = sunAt(t, d); if (p.alt > 0) { const q = domeAt(p, half * 1.25, 0); pts.push([q[0], q[1], T.min + q[2]]); } }
    if (pts.length > 1) X.lines.push({ layer: layer('Sun paths', [200, 140, 60]), pts, name: 'sun path ' + nm });
  });
  const mk = $('mapOn').value;
  if (['sunh', 'irr', 'wind'].includes(mk)) { const gm = gridMap(mk); if (gm && gm.cls) {
    const g2 = { n: gm.n, step: 2 * half / gm.n, half, cls: Uint8Array.from({ length: gm.n * gm.n }, (_, q) => gm.cls(q) + 1) };
    ATCover.regions(g2, gm.ramp.map((_, i) => i + 1), { minArea: Math.max(100, MS() * MS() / 2e4) }).forEach(r => r.polys.forEach(pg => [pg.outer, ...pg.holes].forEach(ring => X.lines.push({ layer: layer(`Analysis::${MAPS[mk].title.replace(/,.*$/, '')}::${gm.labels[r.id - 1]}`, hexRgb(gm.ramp[r.id - 1])), pts: drape([...ring, ring[0]], 0.1), closed: true, name: `${MAPS[mk].title}: ${gm.labels[r.id - 1]} (${$('season').value})` }))));
  } }
  // Your parcel boundary.
  if (M.parcel) M.parcel.rings.forEach(r => X.lines.push({ layer: layer('Site::Parcel', [200, 85, 61]), pts: drape(r.closed ? [...r, r[0]] : r, 0.3), closed: false, name: M.parcel.name }));
  // Place names as named points.
  (M.places || []).forEach(pl => X.points.push({ layer: layer('Labels', [70, 66, 58]), p: [pl.x, pl.y, flat ? 0 : ground(pl.x, pl.y)], name: plainName(namesAt(pl, houseOf(pl))) }));
  // Roads and rails (centre lines and edges).
  M.lay.roads.filter(r => !r.tunnel).forEach(r => clipLine(r.pts, half).forEach(pts => {
    const L = r.car ? layer('Roads', [120, 120, 120]) : layer('Roads::Paths', [160, 160, 160]);
    X.lines.push({ layer: L, pts: drape(pts, 0.2), name: [r.kind, r.name].filter(Boolean).join(' ') });
    if (r.car && r.width >= 4) [-1, 1].forEach(sgn => { clipLine(offsetLine(pts, sgn * r.width / 2), half).flatMap(e => cutLine(e)).forEach(e => { if (e.length > 1) X.lines.push({ layer: layer('Roads::Edges', [170, 170, 170]), pts: drape(e, 0.2) }); }); });
  }));
  M.lay.rails.filter(r => !r.tunnel).forEach(r => clipLine(r.pts, half).forEach(pts => X.lines.push({ layer: layer('Rail', [90, 90, 90]), pts: drape(pts, 0.3), name: r.kind })));
  // Buildings: one mesh each (merged when there are very many). The pieces of one building are one mesh: its parts
  // (building:part), the minarets beside it, and a castle's wall pieces, towers and merlons (see buildingGroups).
  const bl0 = layer('Buildings', [235, 232, 225]), many = M.buildings.length > 4000, wl = () => layer('Buildings::Walls and towers', [205, 190, 165]), brl = () => layer('Bridges', [150, 150, 150]);
  const mergeP = [], mergeI = [], btris = b => { try { return b.lod2 && (!nurbs || b.body) ? lodTris(b, b.z0 - 0.3, b.zm) : [...ATModel.walls([b.outer, ...b.holes], b.z0 + footOf(b, 0.3), b.z1), ...ATModel.cap([b.outer, ...b.holes], b.z1, true), ...ATModel.cap([b.outer, ...b.holes], b.z0 + footOf(b, 0.3), false)]; } catch (e) { return null; } };
  const flatMesh = tris => { const p = new Float64Array(tris.length * 9), ix = new Uint32Array(tris.length * 3); tris.forEach((t, m) => t.forEach((v, c) => { p[m * 9 + c * 3] = v[0]; p[m * 9 + c * 3 + 1] = v[1]; p[m * 9 + c * 3 + 2] = v[2]; ix[m * 3 + c] = m * 3 + c; })); return { pos: p, idx: ix }; };
  const single = (b, k) => {
    const bl = b.mine ? layer('Buildings::My building', [217, 134, 112]) : bl0;
    if (nurbs && !b.body) {   // (a bridge is no extrusion: it stays a mesh)
      X.extrusions.push({ outer: b.outer, holes: b.holes, z0: b.z0 + footOf(b, 0.3), z1: b.z1, layer: b.bridge ? brl() : b.wall ? wl() : bl, name: b.bridge ? 'bridge' : b.wall ? wallName(b) : `${nameOf(b) || 'building ' + (k + 1)} · ${fmtH(b.z1 - b.z0)} m${b.edited ? ' (edited)' : ''}` }); return; }
    const tris = btris(b); if (!tris) return;
    if (many && !b.wall && !b.bridge && !b.mine) { tris.forEach(t => t.forEach(p => { mergeI.push(mergeP.length / 3); mergeP.push(p[0], p[1], p[2]); })); return; }
    const { pos: p, idx: ix } = flatMesh(tris), nm = nameOf(b) || 'building ' + (k + 1);
    if (b.bridge) { X.meshes.push({ name: `bridge${nameOf(b) ? ' ' + nameOf(b) : ''}`, layer: brl(), pos: p, idx: ix }); return; }
    if (b.wall) { X.meshes.push({ name: `${wallName(b)} · ${Math.round(b.height)} m`, layer: wl(), pos: p, idx: ix, props: { height: +(b.z1 - b.z0).toFixed(2), base: +b.z0.toFixed(2) } }); return; }
    X.meshes.push({ name: `${nm} · ${fmtH(b.z1 - b.z0)} m${b.edited ? ' (edited)' : b.known || b.bag ? '' : ' (estimated)'}${b.bag && b.lod2 ? ' · roof 3DBAG' : b.roof ? ` · roof ${b.roof.shape}${b.roof.guessed ? ' (guessed)' : ''}` : ''}`, layer: bl, pos: p, idx: ix,
      props: { height: +(b.z1 - b.z0).toFixed(2), base: +b.z0.toFixed(2), source: b.mine ? 'yours' : b.known ? 'osm' : b.est || 'default', edited: !!b.edited, ...(b.use ? { use: b.use } : {}) } });
  };
  // A ready-made 3D model is one mesh on a layer of its own, also in Rhino, with its author and licence in its name.
  const ready = b => {
    if (b.grp.main !== b) return; const q = b.model, tris = b.grp.pieces.flatMap(p => lodTris(p, p.z0 - 0.3, p.zm));
    X.meshes.push({ name: `${nameOf(b) || q.title} · ${fmtH(b.z1 - b.z0)} m · 3D model ${creditOf(q)}`, layer: layer('Buildings::Ready-made models', [205, 195, 225]), ...flatMesh(tris), props: { height: +(b.z1 - b.z0).toFixed(2), base: +b.z0.toFixed(2), source: '3dmr.eu', model: `${SITE}/model/${q.id}`, author: q.author, licence: q.licence } });
  };
  if (nurbs || many) M.buildings.forEach((b, k) => (b.model ? ready(b) : single(b, k)));
  else (M.groups || buildingGroups(M.buildings)).forEach(g => {
    if (M.buildings[g[0]].model) return ready(M.buildings[g[0]]); if (g.length === 1) return single(M.buildings[g[0]], g[0]);
    // Several pieces: named after the largest named one (a building before a wall piece), its height from the lowest base to the highest top.
    const bs = g.map(k => M.buildings[k]), tris = [];
    const one = wallShell(bs, b => b.z0 - 0.3, b => b.z1);   // walls and towers: one closed surface, no faces inside
    if (one) one.forEach(t => tris.push(t)); else bs.forEach(b => { const t = btris(b); if (t) for (const tr of t) tris.push(tr); });
    if (!tris.length) return;
    const area = b => Math.abs(ATTerrain.signedArea(b.outer)), named = bs.filter(b => nameOf(b)).sort((a, b) => !a.wall - !b.wall || area(b) - area(a));
    const main = named.find(b => !b.wall) || named[0], z0 = Math.min(...bs.map(b => b.z0)), z1 = Math.max(...bs.map(b => b.z1)), walls = bs.every(b => b.wall);
    const nm = main ? nameOf(main) : walls ? wallName(bs[0]) : 'building ' + (g[0] + 1);
    X.meshes.push({ name: `${nm} · ${fmtH(z1 - z0)} m · ${bs.length} pieces${bs.some(b => b.edited) ? ' (edited)' : ''}`, layer: walls ? wl() : bl0, ...flatMesh(tris),
      props: { height: +(z1 - z0).toFixed(2), base: +z0.toFixed(2), pieces: bs.length, edited: bs.some(b => b.edited) } });
  });
  if (many && mergeP.length) X.meshes.push({ name: 'buildings', layer: bl0, pos: Float64Array.from(mergeP), idx: Uint32Array.from(mergeI) });
  // Trees: above 30 000 (large sites), the ones placed by rule are thinned evenly for the files; mapped ones stay.
  const treeList = thinTrees(M.trees, 30000);
  if (trees !== 'off' && treeList.length) {
    const geo = (...gs) => { const P = [], I = []; gs.forEach(g0 => { const g = g0.index ? g0.toNonIndexed() : g0, a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) { I.push(P.length / 3); P.push(a[i], a[i + 1], a[i + 2]); } }); return { pos: Float64Array.from(P), idx: Uint32Array.from(I) }; };
    const lt = layer('Vegetation::Trees', [110, 140, 90]), ls = layer('Vegetation::Shrubs', [140, 160, 110]);
    if (trees === 'mesh') {
      X.blocks.TREE = { layer: lt, ...geo(new THREE.IcosahedronGeometry(1, 0).scale(1, 1, 0.36).translate(0, 0, 0.62), new THREE.CylinderGeometry(0.07, 0.09, 0.32, 5).rotateX(Math.PI / 2).translate(0, 0, 0.16)) };
      X.blocks.CONIFER = { layer: lt, ...geo(new THREE.ConeGeometry(0.8, 0.85, 7).rotateX(Math.PI / 2).translate(0, 0, 0.575), new THREE.CylinderGeometry(0.06, 0.08, 0.2, 5).rotateX(Math.PI / 2).translate(0, 0, 0.1)) };
      X.blocks.SHRUB = { layer: ls, ...geo(new THREE.IcosahedronGeometry(1, 0).scale(1, 1, 0.5).translate(0, 0, 0.5)) };
      treeList.forEach(t => X.inserts.push({ block: t.kind === 'conifer' ? 'CONIFER' : t.kind === 'shrub' ? 'SHRUB' : 'TREE', layer: t.kind === 'shrub' ? ls : lt, p: [t.x, t.y, ground(t.x, t.y)], s: [t.r, t.r, t.h] }));
    } else treeList.forEach(t => X.points.push({ layer: t.kind === 'shrub' ? ls : lt, p: [t.x, t.y, ground(t.x, t.y)], name: `${t.kind} ${t.h.toFixed(1)} m` }));
  }
  // Draped lines carry a point every grid step: those that add less than 5 cm are left out.
  X.lines.forEach(l => { l.pts = ATExport.thinLine(l.pts, l.closed, 0.05); });
  return X;
}
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// Line pieces inside the square |x|, |y| <= h (Liang–Barsky per segment).
export function clipLine(pts, h) {
  const out = []; let cur = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0; let t0 = 0, t1 = 1, ok = true;
    [[-dx, x0 + h], [dx, h - x0], [-dy, y0 + h], [dy, h - y0]].forEach(([p, qq]) => { if (!ok) return; if (p === 0) { if (qq < 0) ok = false; } else { const r = qq / p; if (p < 0) { if (r > t1) ok = false; else if (r > t0) t0 = r; } else { if (r < t0) ok = false; else if (r < t1) t1 = r; } } });
    if (!ok) { if (cur) { out.push(cur); cur = null; } continue; }
    const a = [x0 + t0 * dx, y0 + t0 * dy], b = [x0 + t1 * dx, y0 + t1 * dy];
    if (!cur) cur = [a]; cur.push(b);
    if (t1 < 1) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.filter(l => l.length > 1);
}
export function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - dy / l * d, p[1] + dx / l * d];
  });
}

// ---------- Downloads ----------
export const base = () => `terrain-${ATools.slug(M.site.name || `${M.site.lat.toFixed(4)}-${M.site.lng.toFixed(4)}`)}-${M.area ? { circle: 'circle-', poly: 'polygon-', rect: '' }[M.area.t] + (M.area.t === 'rect' ? M.area.w + 'x' + M.area.h : MS()) : MS()}m`;
// The next file goes to another app (e-mail, Drive, messages) in place of the downloads: the system's own share window.
// Browsers hand over pictures, .pdf, .svg and .csv, and refuse most other kinds; then the file is downloaded and the note
// says to attach it.
let sending = false;
export async function sendNext(run) { sending = true; try { await run(); } finally { sending = false; } }
async function sendFile(name, data, type) {
  const file = new File([data], name, { type }), ext = name.slice(name.lastIndexOf('.')), attach = () => { saveBlob(name, data, type); msg('The file is downloaded, but you have to attach it yourself.', `This browser cannot send a ${ext} file to another app. Open your e-mail or Drive and add ${name} from your downloads.`, { ic: 'info', id: 'send' }); };
  let can = false; try { can = !!navigator.canShare && navigator.canShare({ files: [file] }); } catch (e) { /* no share window */ } if (!can) return attach();
  const share = again => navigator.share({ files: [file], title: name }).then(() => { ATools.track('send/' + ext.slice(1)); }, e => {
    if (e.name === 'AbortError') return;   // closed by the person
    // A file that took long to make: the browser wants a fresh click.
    if (e.name === 'NotAllowedError' && !again) msg('The file is ready to send.', name, { id: 'send', links: [['Choose an app', () => share(true)]] }); else attach();
  });
  await share(false);
}
export function saveBlob(name, data, type) { if (sending) { sending = false; return sendFile(name, data, type); } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); ATools.track('download/' + name.split('.').pop()); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
// About how large a 3D file will be, in megabytes, from the points of the ground, the triangles of the buildings and the
// trees (bytes for each, measured on files of this tool); 0 when it is not known.
const BYTES = { '3dm': [33, 133, 380], nurbs: [4.3, 80, 380], dae: [32, 238, 3460], dxf: [100, 486, 180], ifc: [32.5, 126, 1290], glb: [26, 221, 3250], obj: [35, 231, 3950], tif: [4, 0, 0], tifslope: [4, 0, 0], tifhand: [4, 0, 0] };
export function fileMb(kind) {
  if (!M) return 0;
  if ((kind === '3mf' || kind === 'stl') && parts.print) { let n = 0; parts.print.traverse(o => { if (o.geometry) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return n * (kind === 'stl' ? 50 : 9.5) / 1e6; }
  const c = BYTES[kind === '3dm' && $('xGeom').value === 'nurbs' ? 'nurbs' : kind]; if (!c) return 0;
  const N = M.T.n * M.T.n, area = kind.startsWith('tif') ? 1 : many(N, nodes(M.T.n, M.half)) / N, tris = parts.buildings ? parts.buildings.geometry.attributes.position.count / 3 : 0;
  return (c[0] * N * area + c[1] * tris + ($('xTree').value === 'mesh' ? c[2] : 120) * (c[2] ? M.trees.length : 0)) / 1e6;
}
const SCENE = ['3dm', 'dxf', 'obj', 'glb', 'dae', 'ifc'], OUTLINES = [...SCENE, 'svg', 'pdf', 'pngsheet', 'board', 'shp', 'kmz', 'geojson', 'kml'];   // the files that need the outlines of the analysis
async function download(kind, btn) {
  if (!M) return;
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
  try { await busyWhile('Making the file', b => write(kind, btn, b)); if (kind === 'pdf') { if (sending) msg('Save the drawing first, then attach it.', 'Choose “Save as PDF” in the print window. Then add that file to your e-mail or to Drive.', { ic: 'info', id: 'send' }); printPlan(); } }
  catch (e) { if (e && e.stopped) msg('Stopped.', 'No file was made.', { ic: 'info' }); else { console.error(e); msg('The file could not be made.', (e && e.why) || (e && e.message) || '', { warn: 1 }); } }
  btn.textContent = label; btn.disabled = false; syncSoon();   // Download and Send follow this button (fileUi)
}
// The long part of a file is made beside the page; b is the window that says so (busyWhile).
async function write(kind, btn, b) {
    const wait = j => { b.stop(j.stop); return j.done; };
    const sunny = sunning() && ['svg', 'pdf', 'pngsheet', 'board'].includes(kind); if (sunny) await wait(sunReady(b.tell)); else if (OUTLINES.includes(kind)) await wait(outlinesReady());
    if (SCENE.includes(kind)) { const { P, ...X } = exportScene({ nurbs: kind === '3dm' && $('xGeom').value === 'nurbs' }), f = await wait(beside('write', [kind, X, base() + '.' + kind], () => {}, JOBS.write)); saveBlob(base() + '.' + kind, f, f.type); }
    if ((kind === 'stl' || kind === '3mf') && $('xFrame').checked) await printFont().catch(e => msg(`${e.message}.`, 'The frame is written without its lettering.', { warn: 1 }));
    if (kind === 'stl' || kind === '3mf') { const o = printOpts(), f = await wait(printBeside(kind, o)); saveBlob(base() + `-${printName(o)}.${kind}`, f, f.type); if (kind === 'stl') sayCredit(); }
    const cut = $('pWhat').value === 'section';
    if (kind === 'svg') saveBlob(base() + (sunny ? '-sun.svg' : cut ? '-section.svg' : '-plan.svg'), sheetSvg(), 'image/svg+xml');
    if (kind === 'dxfcut') saveBlob(base() + '-section.dxf', sectionDxf(), 'application/dxf');
    if (kind === 'board') { const c = ATSheet.crop(sheetSvg().replace(/^<\?xml[^>]*>\s*/, '')); await ATSheet.board.add({ title: sunny ? 'Sun before and after' : cut ? 'Section' : 'Site plan', sub: sunny ? sunDayText() : `${modelText()}, 1:${$('pScale').value}`, tool: 'Site Model', site: M.site.name || '', lat: M.site.lat, lng: M.site.lng, svg: c.svg, aspect: c.aspect, sources: sourceText() }); msg(`The ${sunny ? 'sun drawing' : cut ? 'section' : 'plan'} is on the Site Board.`, 'Open the Site Board to place it on a sheet.'); }
    // The ground as a picture: the file waits for the one that is chosen, so that it holds what its credit and the screen name.
    if (kind === 'kmz' || kind === 'png') {
      const m = M, j = pictureReady(); if (j) await busyWhile('Loading the satellite picture', x => { x.stop(j.stop); return j.done; });
      if (M !== m) throw Object.assign(new Error('another model'), { stopped: true }); if (kind === 'png') await drawn();
    }
    if (kind === 'png') saveBlob(base() + viewName() + '.png', await viewPng(), 'image/png');
    if (kind === 'svgview') saveBlob(base() + viewName() + '.svg', viewSvg(), 'image/svg+xml');
    if (kind === 'pngsheet') saveBlob(base() + (sunny ? '-sun.png' : cut ? '-section.png' : '-plan.png'), await sheetPng(), 'image/png');
    if (kind === 'tif' || kind === 'tifslope' || kind === 'tifhand') saveBlob(base() + { tif: '-elevation.tif', tifslope: '-slope.tif', tifhand: '-height-above-water.tif' }[kind], geoTiff({ tif: M.T.z, tifslope: M.A.slope, tifhand: M.A.hand }[kind]), 'image/tiff');
    if (kind === 'tifmap') {
      const k = $('mapOn').value, v = k ? mapValues(k) : null;
      if (!v) throw Object.assign(new Error('no map'), { why: k ? 'This map has no data yet. It may still be loading.' : 'First choose a map under View, Layers.' });
      saveBlob(base() + `-${k}.tif`, v.node ? geoTiff(v.data) : geoTiffCells(v.data, v.n), 'image/tiff');
    }
    if (kind === 'shp') saveBlob(base() + '-shapefiles.zip', await shapeZip(), 'application/zip');
    if (kind === 'kmz') saveBlob(base() + '.kmz', await kmz(), 'application/vnd.google-earth.kmz');
    if (kind === 'geojson') saveBlob(base() + '.geojson', geoJson(), 'application/geo+json');
    if (kind === 'kml') saveBlob(base() + '.kml', kml(), 'application/vnd.google-earth.kml+xml');
    const lx = { lsvg: 'svg', ldxf: 'dxf', lbrn: 'lbrn2', lpdf: 'pdf' }[kind];
    if (lx) {   // one file per material, the list of the buildings and the ones to 3D print; several go in one zip
      const F = await laserPack(lx, f => { b.tell(f); btn.textContent = f < 1 ? `Fitting the pieces on the sheets: ${Math.round(f * 100)} %` : 'Writing the file…'; });
      if (F.length === 1) saveBlob(F[0].name, F[0].data, LASER_TYPE[lx]);
      else saveBlob(base() + `-laser-1to${$('lScale').value}-${lx}.zip`, await ATGis.zip(F), 'application/zip');
    }
    if (kind === 'bstl') { if (M.models && M.models.length) await joinReady().catch(() => {}); const F = printBeds().files; if (F.length === 1) saveBlob(F[0].name, F[0].data, 'model/stl'); else saveBlob(base() + `-buildings-to-print-1to${$('lScale').value}.zip`, await ATGis.zip(F.map(f => ({ name: f.name, data: new Uint8Array(f.data) }))), 'application/zip'); }
    if ((kind === 'bstl' || lx) && printsModels()) sayCredit();
    if (kind === 'bcsv') saveBlob(base() + `-buildings-1to${$('lScale').value}.csv`, blockCsv(), 'text/csv');
}
document.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => download(b.dataset.x, b)));
export const sendKind = kind => sendNext(() => download(kind, document.querySelector(`[data-x="${kind}"]`)));

// A painted plan without what lies outside a drawn area: white there, or see-through with fill null.
export function whiteOut(c, fill = '#ffffff') {
  if (!CUT) return c; const k = c.width / (2 * M.half), g = c.getContext('2d');
  g.globalCompositeOperation = 'destination-in'; g.beginPath(); CUT.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + M.half) * k, (M.half - p[1]) * k)); g.fillStyle = '#000'; g.fill();
  if (fill) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height); } g.globalCompositeOperation = 'source-over'; return c;
}
// The file of the view is named after what it shows.
const viewName = () => (segVal('view') === 'iso' ? '-isometric' : '-view');
const touch = () => matchMedia('(pointer:coarse)').matches;   // a phone or a tablet: smaller pictures
const viewPr = (w, h) => (touch() ? Math.max(1, Math.min(3, 2048 / Math.max(w, h))) : Math.min(4, 3000 / Math.max(w, h) + 1));
export const viewPx = () => { const w = stage.clientWidth, h = stage.clientHeight, r = viewPr(w, h); return [Math.floor(w * r), Math.floor(h * r)]; };
// The view as it stands on the screen, in its theme and with its names, with more pixels and lines as heavy as there.
async function viewPng() {
  const w = stage.clientWidth, h = stage.clientHeight, pr = renderer.getPixelRatio(), r = viewPr(w, h);
  renderer.setPixelRatio(r); renderer.setSize(w, h, true);
  const thin = widen(r / pr), c = document.createElement('canvas');
  try { renderer.render(scene, camera); const src = renderer.domElement; c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); }
  finally { thin(); renderer.setPixelRatio(pr); renderer.setSize(w, h, true); requestRender(); }
  const g = c.getContext('2d'), k = c.width / w; g.setTransform(k, 0, 0, k, 0, 0); paintNames(g, viewNames(w, h), 1, isDark());
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); c.width = c.height = 0; return blob;
}
