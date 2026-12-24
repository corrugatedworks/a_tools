// Site Model: the scene written to the 3D files, and the download buttons. The list of parts is in ../app.js.
import './report.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { msg } from './frame.js';
import { $, M, modelText, MS, segVal } from './site.js';
import { contours, CUT, cutMesh, many, nodes, ringOf } from './area.js';
import { contourInterval, coverClause, ownCredit } from './build.js';
import { gridMap, imgCredit, isDark, lcRamp, lodTris, MAPS, paint, setLight, sty, viewBg, viewSty } from './paint.js';
import { camera, domeAt, dress, footOf, groundTexture, nameHouses, parts, renderer, requestRender, scene, stage, sunAt, sunDate } from './view.js';
import { layoutNames, NAME_COLOR, named, namedPieces, paintNames, spotOf, viewNames } from './labels.js';
import { fmtH, section } from './inspect.js';
import { ha } from './report.js';
import { print3mf, printFont, printName, printOpts, printStl, thinTrees } from './print3d.js';
import { analysisPolys, extraPolys, geoJson, geoTiff, geoTiffCells, kml, kmz, lcPolys, mapValues, shapeZip } from './geodata.js';
import { printPlan, sheetSvg } from './drawing.js';
import { viewSvg } from './viewdraw.js';
import { blockCsv, blockStl, LASER_TYPE, laserPack } from './laser.js';

// ---------- Export scene ----------
// Which entries of the building list make one object in the 3D files (lists of indices). A merlon belongs to the wall
// piece it sits on, wall pieces and towers that touch are one wall, a building part (building:part) goes with what it
// touches, a minaret or bell tower with the nearest place of worship (or part of one) within 6 m, the hall and courtyard
// cut from one mosque outline. Separate buildings never
// join, even when they touch.
export function buildingGroups(bs) {
  const kind = b => b.bridge ? 'bridge' : b.merlon ? 'merlon' : b.spire ? 'spire' : b.wall ? 'wall' : b.tags && b.tags['building:part'] && !b.tags.building ? 'part' : 'bld';
  const tol = (a, b) => {
    const k = [a, b].sort().join('+');
    return { 'merlon+wall': 0.05, 'wall+wall': 0.3, 'bld+part': 0.3, 'part+part': 0.3 }[k] ?? -1;
  };
  const K = bs.map(kind), box = bs.map(b => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; b.outer.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }); return [x0, y0, x1, y1]; });
  const up = bs.map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const ringD = (r, s) => { let d = Infinity; for (const p of r) for (let i = 0; i < s.length; i++) d = Math.min(d, segD(p, s[i], s[(i + 1) % s.length])); return d; };
  const dist = (a, b) => ATTerrain.inside(a.outer[0], b.outer) || ATTerrain.inside(b.outer[0], a.outer) ? 0 : Math.min(ringD(a.outer, b.outer), ringD(b.outer, a.outer));
  // A grid of 25 m cells over the boxes (grown by 6 m), so only near pairs are measured.
  const C = 25, cells = new Map(), key = (i, j) => i * 100003 + j;
  bs.forEach((b, i) => { if (K[i] === 'bridge') return; const [x0, y0, x1, y1] = box[i]; for (let cx = Math.floor((x0 - 6) / C); cx <= Math.floor((x1 + 6) / C); cx++) for (let cy = Math.floor((y0 - 6) / C); cy <= Math.floor((y1 + 6) / C); cy++) { const kk = key(cx, cy); (cells.get(kk) || cells.set(kk, []).get(kk)).push(i); } });
  const seen = new Set();
  cells.forEach(list => {
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const i = list[p], j = list[q], t = tol(K[i], K[j]); if (t < 0) continue;
      const pk = i < j ? i * 1e6 + j : j * 1e6 + i; if (seen.has(pk)) continue; seen.add(pk);
      const A = box[i], B = box[j]; if (A[0] > B[2] + t || B[0] > A[2] + t || A[1] > B[3] + t || B[1] > A[3] + t) continue;
      if (root(i) !== root(j) && dist(bs[i], bs[j]) <= t) up[root(i)] = root(j);
    }
  });
  // The pieces cut from one outline (a mosque's hall and its courtyard) are one building.
  const cutFrom = new Map(); bs.forEach((b, i) => { if (!b.split) return; const j = cutFrom.get(b.split); if (j == null) cutFrom.set(b.split, i); else if (root(i) !== root(j)) up[root(i)] = root(j); });
  // A minaret or bell tower (a tower solid, or a building part tagged as one) joins the nearest place of worship, or
  // building part, whose outline is within 6 m.
  const towerPart = b => b.tags && /^(minaret|bell_tower|campanile)$/.test(b.tags['tower:type'] || b.tags['building:part'] || '');
  const worship = b => b.tags && (/^(mosque|church|cathedral|chapel|temple|synagogue)$/.test(b.tags.building || '') || b.tags.amenity === 'place_of_worship' || !!b.tags.religion);
  bs.forEach((s, i) => {
    if (K[i] !== 'spire' && !(K[i] === 'part' && towerPart(s))) return;
    const [x0, y0, x1, y1] = box[i], near = new Set(); let best = -1, bd = 6;
    for (let cx = Math.floor((x0 - 6) / C); cx <= Math.floor((x1 + 6) / C); cx++) for (let cy = Math.floor((y0 - 6) / C); cy <= Math.floor((y1 + 6) / C); cy++) (cells.get(key(cx, cy)) || []).forEach(j => near.add(j));
    near.forEach(j => { if (j === i || towerPart(bs[j]) || !(K[j] === 'part' || (K[j] === 'bld' && worship(bs[j])))) return; const d = dist(s, bs[j]); if (d <= bd) { bd = d; best = j; } });
    if (best >= 0 && root(i) !== root(best)) up[root(i)] = root(best);
  });
  const g = new Map(); bs.forEach((_, i) => { const r = root(i); (g.get(r) || g.set(r, []).get(r)).push(i); });
  return [...g.values()].sort((a, b) => a[0] - b[0]);
}
// The groups of the model: each piece knows its group (b.grp: its pieces and its main body, the largest piece that is
// not a wall, tower, minaret or merlon; for a wall alone its largest piece). A click selects the whole group, the laser
// numbers its pieces 12a, 12b, 12c. A building of several pieces (a mosque with its parts and minarets, a castle) keeps
// the heights of the data: no arrow and no fields (see editable).
export function groupBuildings(bs) {
  const area = b => Math.abs(ATTerrain.signedArea(b.outer)), gs = buildingGroups(bs);
  gs.forEach(g => { const pcs = g.map(k => bs[k]), body = pcs.filter(b => !b.wall && !b.spire && !b.merlon && !b.bridge), main = (body.length ? body : pcs).reduce((a, b) => (area(b) > area(a) ? b : a));
    const grp = { pieces: pcs, main }; pcs.forEach(b => { b.grp = grp; }); });
  return gs;
}
// The walls and towers of one group as one closed surface (ATModel.shell); null for other groups, or when they do not fit.
export function wallShell(bs, lo, hi) {
  if (bs.length < 2 || !bs.every(b => b.wall && !b.lod2)) return null;
  try { return ATModel.shell(bs, lo, hi); } catch (e) { console.warn(e); return null; }
}
export const pieceOf = b => (b && b.grp ? b.grp.main : b);   // what a click on a piece selects
// The ground as a mesh within tol metres of the grid, cut to a drawn area.
export function groundMesh(tol) { const T = M.T, G = ATExport.gridMesh(T.z, T.n, T.step, M.half, tol); if (!CUT) return G; const { pos, idx } = cutMesh(G); return { pos, idx }; }
export function exportScene({ trees = $('xTree').value, nurbs = false } = {}) {
  const T = M.T, n = T.n, half = M.half, flat = $('xVec').value === 'flat', Lc = ATUtm.local(M.site), zone = ATUtm.zoneOf(M.site.lat, M.site.lng), south = M.site.lat < 0;
  const utm = $('xCrs').value === 'utm';
  const P = utm ? (x, y, z) => { const ll = Lc.ll(x, y), u = ATUtm.toUtm(ll.lat, ll.lng, zone, south); return [u.e, u.n, z]; } : (x, y, z) => [x, y, z];
  const ground = (x, y) => ATTerrain.at(T, x, y);
  const drape = (pts, lift = 0.15) => flat ? pts.map(p => [p[0], p[1], 0]) : ATTerrain.densify(pts, T.step).map(p => [p[0], p[1], ground(p[0], p[1]) + lift]);
  const X = { note: `a_tools Site Model, ${M.site.name || ''} ${M.site.lat.toFixed(6)}, ${M.site.lng.toFixed(6)}, ${modelText()}, metres, ${utm ? `UTM zone ${zone}${south ? 'S' : 'N'} (EPSG:${ATUtm.epsg({ zone, south })})` : 'local: site at 0,0, north +Y'}, heights above sea level${M.eased ? ', sudden jumps in the ground eased as in the model' : ''}. Elevation ${T.src}; (c) OpenStreetMap contributors; ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} (EC JRC).${ownCredit() ? ' ' + ownCredit() + '.' : ''}${coverClause() ? ' ' + coverClause() + '.' : ''}`,
    P, layers: [], meshes: [], lines: [], points: [], blocks: {}, inserts: [], surfaces: [], extrusions: [] };
  // Where the file sits on the map, for the writers that keep coordinates near 0, 0 (glTF, Collada, IFC) and Rhino's
  // location: the UTM point of the site, the CRS, and true north in file coordinates (grid north differs from it).
  X.site = { lat: M.site.lat, lng: M.site.lng }; X.title = M.site.name || 'Site'; X.credit = '(c) OpenStreetMap contributors; ' + T.src;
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
  // Water.
  const clipR = r => r.map(p => [Math.max(-half, Math.min(half, p[0])), Math.max(-half, Math.min(half, p[1]))]);
  [...M.lay.sea, ...M.lay.water].forEach(pg => [pg.outer, ...pg.holes].forEach(r => X.lines.push({ layer: layer('Water', [86, 132, 170]), pts: drape(clipR(r), 0.05), closed: true, name: pg.name || 'water' })));
  // Water bodies as surfaces: each sea area, lake and river area one named flat mesh on the Water layer, cut to the
  // square: the sea at sea level, other water level at the height three quarters of the ground inside it stay under (so
  // it shows over a bumpy surface model; a long river that falls across a large square lies at that height too).
  const waterMesh = (pg, sea) => clipToSquare({ outer: pg.outer, holes: pg.holes || [] }, half).forEach(pc => {
    const rings = [pc.outer, ...pc.holes]; let tris; try { tris = ATModel.cap(rings, 0, true); } catch (e) { return; } if (!tris.length) return;
    let level = 0;
    if (!sea) { const xs = pc.outer.map(p => p[0]), ys = pc.outer.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), st = Math.max(T.step, Math.sqrt((x1 - x0) * (y1 - y0) / 4000)), hs = [];
      for (let x = x0 + st / 2; x < x1; x += st) for (let y = y0 + st / 2; y < y1; y += st) if (ATTerrain.inside([x, y], pc.outer) && !pc.holes.some(h => ATTerrain.inside([x, y], h))) hs.push(ground(x, y));
      if (!hs.length) pc.outer.forEach(p => hs.push(ground(p[0], p[1])));
      hs.sort((a, b) => a - b); level = hs[Math.floor(hs.length * 0.75)]; }
    const z = flat ? 0 : level + 0.05, pos = new Float64Array(tris.length * 9), idx = new Uint32Array(tris.length * 3);
    tris.forEach((t, m) => t.forEach((v, c) => { pos.set([v[0], v[1], z], m * 9 + c * 3); idx[m * 3 + c] = m * 3 + c; }));
    const kind = sea ? 'sea' : pg.kind && pg.kind !== 'water' ? pg.kind : 'lake';
    X.meshes.push({ name: pg.name || kind, layer: layer('Water', [86, 132, 170]), pos, idx, props: { kind, base: +level.toFixed(2) } });
  });
  M.lay.sea.forEach(pg => waterMesh(pg, true)); M.lay.water.forEach(pg => waterMesh(pg, false));
  M.lay.waterways.filter(w => !w.tunnel).forEach(w => clipLine(w.pts, half).forEach(pts => X.lines.push({ layer: layer('Water::Streams', [86, 132, 170]), pts: drape(pts, 0.05), name: [w.kind, w.name].filter(Boolean).join(' ') })));
  if ($('sMetro').checked) (M.lay.metro || []).forEach(r => clipLine(r.pts, half).forEach(pts => X.lines.push({ layer: layer('Metro (underground)', [180, 85, 45]), pts: drape(pts, -3), name: r.line || 'metro' })));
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
  (M.places || []).forEach(pl => X.points.push({ layer: layer('Labels', [70, 66, 58]), p: [pl.x, pl.y, flat ? 0 : ground(pl.x, pl.y)], name: pl.name }));
  // Roads and rails (centre lines and edges).
  M.lay.roads.filter(r => !r.tunnel).forEach(r => clipLine(r.pts, half).forEach(pts => {
    const L = r.car ? layer('Roads', [120, 120, 120]) : layer('Roads::Paths', [160, 160, 160]);
    X.lines.push({ layer: L, pts: drape(pts, 0.2), name: [r.kind, r.name].filter(Boolean).join(' ') });
    if (r.car && r.width >= 4) [-1, 1].forEach(sgn => { const e = offsetLine(pts, sgn * r.width / 2); if (e.length > 1) X.lines.push({ layer: layer('Roads::Edges', [170, 170, 170]), pts: drape(e, 0.2) }); });
  }));
  M.lay.rails.filter(r => !r.tunnel).forEach(r => clipLine(r.pts, half).forEach(pts => X.lines.push({ layer: layer('Rail', [90, 90, 90]), pts: drape(pts, 0.3), name: r.kind })));
  // Buildings: one mesh each (merged when there are very many). The pieces of one building are one mesh: its parts
  // (building:part), the minarets beside it, and a castle's wall pieces, towers and merlons (see buildingGroups).
  const bl = layer('Buildings', [235, 232, 225]), many = M.buildings.length > 4000, wl = () => layer('Buildings::Walls and towers', [205, 190, 165]), brl = () => layer('Bridges', [150, 150, 150]);
  const mergeP = [], mergeI = [], btris = b => { try { return b.lod2 && !nurbs ? lodTris(b, b.z0 - 0.3, b.zm) : [...ATModel.walls([b.outer, ...b.holes], b.z0 + footOf(b, 0.3), b.z1), ...ATModel.cap([b.outer, ...b.holes], b.z1, true), ...ATModel.cap([b.outer, ...b.holes], b.z0 + footOf(b, 0.3), false)]; } catch (e) { return null; } };
  const flatMesh = tris => { const p = new Float64Array(tris.length * 9), ix = new Uint32Array(tris.length * 3); tris.forEach((t, m) => t.forEach((v, c) => { p[m * 9 + c * 3] = v[0]; p[m * 9 + c * 3 + 1] = v[1]; p[m * 9 + c * 3 + 2] = v[2]; ix[m * 3 + c] = m * 3 + c; })); return { pos: p, idx: ix }; };
  const single = (b, k) => {
    if (nurbs) { X.extrusions.push({ outer: b.outer, holes: b.holes, z0: b.z0 + footOf(b, 0.3), z1: b.z1, layer: b.bridge ? brl() : b.wall ? wl() : bl, name: b.bridge ? 'bridge' : b.wall ? (b.landmark || 'wall') : `${(b.tags && b.tags.name) || b.landmark || 'building ' + (k + 1)} · ${fmtH(b.z1 - b.z0)} m${b.edited ? ' (edited)' : ''}` }); return; }
    const tris = btris(b); if (!tris) return;
    if (many && !b.wall && !b.bridge) { tris.forEach(t => t.forEach(p => { mergeI.push(mergeP.length / 3); mergeP.push(p[0], p[1], p[2]); })); return; }
    const { pos: p, idx: ix } = flatMesh(tris), nm = (b.tags && b.tags.name) || b.landmark || 'building ' + (k + 1);
    if (b.bridge) { X.meshes.push({ name: `bridge${b.tags && b.tags.name ? ' ' + b.tags.name : ''}`, layer: brl(), pos: p, idx: ix }); return; }
    if (b.wall) { X.meshes.push({ name: `${b.landmark || (b.tags.historic === 'tower' ? 'tower' : 'wall')} · ${Math.round(b.height)} m`, layer: wl(), pos: p, idx: ix, props: { height: +(b.z1 - b.z0).toFixed(2), base: +b.z0.toFixed(2) } }); return; }
    X.meshes.push({ name: `${nm} · ${fmtH(b.z1 - b.z0)} m${b.edited ? ' (edited)' : b.known || b.bag ? '' : ' (estimated)'}${b.bag && b.lod2 ? ' · roof 3DBAG' : b.roof ? ` · roof ${b.roof.shape}${b.roof.guessed ? ' (guessed)' : ''}` : ''}`, layer: bl, pos: p, idx: ix,
      props: { height: +(b.z1 - b.z0).toFixed(2), base: +b.z0.toFixed(2), source: b.known ? 'osm' : b.est || 'default', edited: !!b.edited, ...(b.use ? { use: b.use } : {}) } });
  };
  if (nurbs || many) M.buildings.forEach(single);
  else (M.groups || buildingGroups(M.buildings)).forEach(g => {
    if (g.length === 1) return single(M.buildings[g[0]], g[0]);
    // Several pieces: named after the largest named one (a building before a wall piece), its height from the lowest base to the highest top.
    const bs = g.map(k => M.buildings[k]), tris = [];
    const one = wallShell(bs, b => b.z0 - 0.3, b => b.z1);   // walls and towers: one closed surface, no faces inside
    if (one) one.forEach(t => tris.push(t)); else bs.forEach(b => { const t = btris(b); if (t) for (const tr of t) tris.push(tr); });
    if (!tris.length) return;
    const area = b => Math.abs(ATTerrain.signedArea(b.outer)), named = bs.filter(b => (b.tags && b.tags.name) || b.landmark).sort((a, b) => !a.wall - !b.wall || area(b) - area(a));
    const main = named.find(b => !b.wall) || named[0], z0 = Math.min(...bs.map(b => b.z0)), z1 = Math.max(...bs.map(b => b.z1)), walls = bs.every(b => b.wall);
    const nm = main ? (main.tags && main.tags.name) || main.landmark : walls ? 'wall' : 'building ' + (g[0] + 1);
    X.meshes.push({ name: `${nm} · ${fmtH(z1 - z0)} m · ${bs.length} pieces${bs.some(b => b.edited) ? ' (edited)' : ''}`, layer: walls ? wl() : bl, ...flatMesh(tris),
      props: { height: +(z1 - z0).toFixed(2), base: +z0.toFixed(2), pieces: bs.length, edited: bs.some(b => b.edited) } });
  });
  if (many && mergeP.length) X.meshes.push({ name: 'buildings', layer: bl, pos: Float64Array.from(mergeP), idx: Uint32Array.from(mergeI) });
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
// A building cut by the square |x|, |y| <= half, as the pieces inside it: a concave outline can fall into several, and a
// courtyard that reaches the edge opens the outline there. A cut ring by ring would leave a bridge of no width along the
// edge, or a courtyard lying on the outline's edge, and the solid would not be closed. Outlines anticlockwise,
// courtyards clockwise; a building wholly inside comes back as it is.
export function clipToSquare(b, half) {
  const out = r => r.some(([x, y]) => Math.abs(x) > half || Math.abs(y) > half);
  if (!out(b.outer) && !b.holes.some(out)) return [b];
  const S = 1000, P = r => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) })), c = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree();
  c.AddPaths([b.outer, ...b.holes].map(P), ClipperLib.PolyType.ptSubject, true);
  c.AddPath(P([[-half, -half], [half, -half], [half, half], [-half, half]]), ClipperLib.PolyType.ptClip, true);
  c.Execute(ClipperLib.ClipType.ctIntersection, tree, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftNonZero);
  const R = p => p.map(q => [q.X / S, q.Y / S]), turn = (r, ccw) => (ATTerrain.signedArea(r) > 0) === ccw ? r : r.slice().reverse(), res = [];
  const walk = nodes => nodes.forEach(n => { if (n.IsHole()) return; res.push({ ...b, outer: turn(R(n.Contour()), true), holes: n.Childs().map(h => turn(R(h.Contour()), false)) }); n.Childs().forEach(h => walk(h.Childs())); });
  walk(tree.Childs());
  return res;
}
// Polygon cut to the square |x|, |y| <= h (Sutherland–Hodgman); keeps the ring's orientation.
export function clipSquare(ring, h) {
  let out = ring;
  for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const inp = out; out = []; if (!inp.length) break;
    const ins = p => sg * p[ax] <= h;
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i], q = inp[(i + 1) % inp.length], pi = ins(p), qi = ins(q);
      if (pi) out.push(p);
      if (pi !== qi) { const t = (sg * h - p[ax]) / (q[ax] - p[ax]); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    }
  }
  return out;
}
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
  const file = new File([data], name, { type }), ext = name.slice(name.lastIndexOf('.')), attach = () => { saveBlob(name, data, type); msg('The file is downloaded. Please attach it.', `This browser cannot hand a ${ext} file to another app. Open your e-mail or Drive and add ${name} from your downloads.`, { ic: 'info', id: 'send' }); };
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
async function download(kind, btn) {
  if (!M) return;
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    if (kind === '3dm') saveBlob(base() + '.3dm', await ATExport.write3dm(exportScene({ nurbs: $('xGeom').value === 'nurbs' })), 'application/octet-stream');
    if (kind === 'dxf') saveBlob(base() + '.dxf', ATExport.writeDxf(exportScene()), 'application/dxf');
    if (kind === 'obj') saveBlob(base() + '.obj', ATExport.writeObj(exportScene()), 'text/plain');
    if ((kind === 'stl' || kind === '3mf') && $('xFrame').checked) await printFont().catch(e => msg(`${e.message}.`, 'The frame is written without its lettering.', { warn: 1 }));
    if (kind === 'stl') { const o = printOpts(); saveBlob(base() + `-${printName(o)}.stl`, printStl(o.scale, o), 'model/stl'); }
    if (kind === '3mf') { const o = printOpts(); saveBlob(base() + `-${printName(o)}.3mf`, await print3mf(o.scale, o), 'model/3mf'); }
    if (kind === 'glb') saveBlob(base() + '.glb', ATExport.writeGlb(exportScene()), 'model/gltf-binary');
    if (kind === 'dae') saveBlob(base() + '.dae', ATExport.writeDae(exportScene()), 'model/vnd.collada+xml');
    if (kind === 'ifc') saveBlob(base() + '.ifc', ATExport.writeIfc(exportScene(), { file: base() + '.ifc' }), 'application/x-step');
    const cut = $('pWhat').value === 'section';
    if (kind === 'svg') saveBlob(base() + (cut ? '-section.svg' : '-plan.svg'), sheetSvg(), 'image/svg+xml');
    if (kind === 'pdf') { if (sending) msg('Save the drawing first, then attach it.', 'Choose “Save as PDF” in the print window. Then add that file to your e-mail or to Drive.', { ic: 'info', id: 'send' }); printPlan(); }
    if (kind === 'board') { const c = ATSheet.crop(sheetSvg().replace(/^<\?xml[^>]*>\s*/, '')); await ATSheet.board.add({ title: cut ? 'Section' : 'Site plan', sub: `${modelText()}, 1:${$('pScale').value}`, tool: 'Site Model', site: M.site.name || '', svg: c.svg, aspect: c.aspect }); msg(`The ${cut ? 'section' : 'plan'} is on the Site Board.`, 'Open the Site Board to place it on a sheet.'); }
    if (kind === 'png') saveBlob(base() + viewName() + '.png', await viewPng(), 'image/png');
    if (kind === 'svgview') saveBlob(base() + viewName() + '.svg', viewSvg(), 'image/svg+xml');
    if (kind === 'pngplan') saveBlob(base() + '-plan.png', await new Promise(r => creditStrip(planPng()).toBlob(r)), 'image/png');
    if (kind === 'tif' || kind === 'tifslope' || kind === 'tifhand') saveBlob(base() + { tif: '-elevation.tif', tifslope: '-slope.tif', tifhand: '-height-above-water.tif' }[kind], geoTiff({ tif: M.T.z, tifslope: M.A.slope, tifhand: M.A.hand }[kind]), 'image/tiff');
    if (kind === 'tifmap') {
      const k = $('mapOn').value, v = k ? mapValues(k) : null;
      if (!v) throw Object.assign(new Error('no map'), { why: k ? 'That map has no data yet (it may still be loading).' : 'Choose a map under Explore, Layers first.' });
      saveBlob(base() + `-${k}.tif`, v.node ? geoTiff(v.data) : geoTiffCells(v.data, v.n), 'image/tiff');
    }
    if (kind === 'shp') saveBlob(base() + '-shapefiles.zip', await shapeZip(), 'application/zip');
    if (kind === 'kmz') saveBlob(base() + '.kmz', await kmz(), 'application/vnd.google-earth.kmz');
    if (kind === 'geojson') saveBlob(base() + '.geojson', geoJson(), 'application/geo+json');
    if (kind === 'kml') saveBlob(base() + '.kml', kml(), 'application/vnd.google-earth.kml+xml');
    const lx = { lsvg: 'svg', ldxf: 'dxf', lbrn: 'lbrn2', lpdf: 'pdf' }[kind];
    if (lx) {   // one file per material, the list of the buildings and the ones to 3D print; several go in one zip
      const F = await laserPack(lx, f => { btn.textContent = f < 1 ? `Fitting the pieces on the sheets: ${Math.round(f * 100)} %` : 'Writing the file…'; });
      if (F.length === 1) saveBlob(F[0].name, F[0].data, LASER_TYPE[lx]);
      else saveBlob(base() + `-laser-1to${$('lScale').value}-${lx}.zip`, await ATGis.zip(F), 'application/zip');
    }
    if (kind === 'bstl') saveBlob(base() + `-buildings-to-print-1to${$('lScale').value}.stl`, blockStl(), 'model/stl');
    if (kind === 'bcsv') saveBlob(base() + `-buildings-1to${$('lScale').value}.csv`, blockCsv(), 'text/csv');
  } catch (e) { console.error(e); msg('The file could not be made.', (e && e.why) || (e && e.message) || '', { warn: 1 }); }
  btn.textContent = label; btn.disabled = false;
}
document.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => download(b.dataset.x, b)));
export const sendKind = kind => sendNext(() => download(kind, document.querySelector(`[data-x="${kind}"]`)));

// The plan PNG carries its credit line at the foot, the imagery's when one is shown.
function creditStrip(c) {
  const g = c.getContext('2d'), px = c.width, fs = Math.round(px / 160), txt = [imgCredit(), '© OpenStreetMap contributors', coverClause(), ATools.CREDIT || ''].filter(Boolean).join(' · ');
  g.font = `${fs}px Inter, Arial, sans-serif`; const w = g.measureText(txt).width;
  g.fillStyle = 'rgba(255,255,255,0.82)'; g.fillRect(0, px - fs * 1.8, w + fs * 1.4, fs * 1.8);
  g.fillStyle = '#2b2a27'; g.fillText(txt, fs * 0.7, px - fs * 0.55);
  return c;
}
// A painted plan without what lies outside a drawn area: white there, or see-through with fill null.
export function whiteOut(c, fill = '#ffffff') {
  if (!CUT) return c; const k = c.width / (2 * M.half), g = c.getContext('2d');
  g.globalCompositeOperation = 'destination-in'; g.beginPath(); CUT.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + M.half) * k, (M.half - p[1]) * k)); g.fillStyle = '#000'; g.fill();
  if (fill) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height); } g.globalCompositeOperation = 'source-over'; return c;
}
// The plan PNG: the painted plan with the names on top (when Labels is on), sized for a 4096 px picture.
export function planPng(px = 4096) {
  const c = paint(px, { trees: true });
  whiteOut(c);
  if ($('sLabels').checked && (M.places || []).length) {
    const k = px / (2 * M.half), s = px / 1400, g = c.getContext('2d');
    if ($('sBuild').checked) namedPieces().forEach(b => { g.beginPath(); [b.outer, ...b.holes].forEach(r => { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + M.half) * k, (M.half - p[1]) * k)); g.closePath(); }); g.fillStyle = NAME_COLOR.house; g.fill('evenodd'); });
    const items = named().map(p => { const [x, y] = spotOf(p); return { p: { ...p, _side: null }, sx: (x + M.half) * k, sy: (M.half - y) * k }; });
    paintNames(c.getContext('2d'), layoutNames(items, { W: px, H: px, s, most: 40 }), s, false);
  }
  return c;
}
// The file of the view is named after what it shows.
const viewName = () => (segVal('view') === 'iso' ? '-isometric' : '-view');
const viewPr = (w, h) => Math.min(4, 3000 / Math.max(w, h) + 1);
export const viewPx = () => { const w = stage.clientWidth, h = stage.clientHeight, r = viewPr(w, h); return [Math.floor(w * r), Math.floor(h * r)]; };
async function viewPng() {
  const w = stage.clientWidth, h = stage.clientHeight, pr = renderer.getPixelRatio();
  const again = isDark(), look = () => { parts.ground.material.map.dispose(); parts.ground.material.map = groundTexture(); dress(); nameHouses(); if (segVal('view') === 'section') section(); };
  if (again) { setLight(true); look(); } scene.background = new THREE.Color(viewSty().bg);   // drawings stay light in the dark theme
  renderer.setPixelRatio(viewPr(w, h)); renderer.setSize(w, h, true); renderer.render(scene, camera);
  const src = renderer.domElement, c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const names = viewNames(w, h), k = c.width / w; g.setTransform(k, 0, 0, k, 0, 0); paintNames(g, names, 1, false);   // light, like the picture
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  if (again) { setLight(false); look(); } scene.background = new THREE.Color(viewBg());
  renderer.setPixelRatio(pr); renderer.setSize(w, h, true); requestRender();
  return blob;
}
