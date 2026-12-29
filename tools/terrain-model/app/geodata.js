// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: files for GIS and Google Earth. The list of parts is in ../app.js.
import './print3d.js';   // first, so that the parts run in the order of ../app.js
import { $, M, modelText, MS } from './site.js';
import { cells, contours, CUT, cutPolys, nodes } from './area.js';
import { contourInterval, coverClause, ownCredit } from './build.js';
import { demCredit, GRID_KINDS, gridMap, groundPicture, imgCredit, lcRamp, MAPS, paint, slrClasses, slrLevels } from './paint.js';
import { ha } from './report.js';
import { beside } from './beside.js';
import { JOBS } from './jobs.js';
import { classOutlines, coverOutlines, groundOutlines, riseOutlines } from './outlines.js';
import { base, clipLine, clipSquare, whiteOut } from './export.js';
import { houseOf } from './labels.js';
import { nameOf, namesAt, plainName } from './names.js';
import { isOwn, PARCEL } from './files.js';
import { oneEach } from './forms.js';

export function geoTiff(arr) {   // no value outside a drawn area
  const T = M.T, n = T.n, ins = nodes(n, M.half), Lc = ATUtm.local(M.site), nw = Lc.ll(-M.half - T.step / 2, M.half + T.step / 2);
  const dLng = T.step / ATUtm.mpd(M.site.lat)[0], dLat = T.step / ATUtm.mpd(M.site.lat)[1], data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (n - 1 - j) * n + i; data[j * n + i] = ins && !ins[k] ? -9999 : arr[k]; }
  return ATExport.geotiff(data, n, n, nw.lng, nw.lat, dLng, dLat);
}
// The map on the ground as values: node grids (row 0 south) or cell grids (row 0 north); classes as codes 1, 2, ...
export function mapValues(kind) {
  const T = M.T, A = M.A;
  const node = { elev: M.Tx.z, slope: A.slope, aspect: A.aspect, wet: A.twi, tri: A.tri, tpi: A.tpi, curv: A.curv, flood: A.hand, basins: A.basin }[kind];
  if (node) return { node: true, data: node, unit: { elev: 'm above sea level', slope: 'degrees', aspect: 'degrees from north', flood: 'm above drainage', basins: 'catchment id' }[kind] || '' };
  if (kind === 'slr') { const r = slrClasses(); return r ? { node: true, data: r.cls, unit: 'scenario flooding the cell (1 = lowest rise)' } : null; }
  if (kind === 'hist' && M.hist) return { n: M.hist.size, data: M.hist.occ, unit: '% of months under water' };
  if (['ndvi', 'ndmi', 'ndwi', 'ndbi'].includes(kind) && M.s2) return { n: M.s2.n, data: M.s2[kind], unit: kind.toUpperCase() };
  if (kind === 'burn' && M.extra.burn && M.extra.burn.dnbr && !M.extra.burn.single) return { n: M.extra.burn.n, data: M.extra.burn.dnbr, unit: 'dNBR' };
  const gm = GRID_KINDS.includes(kind) ? gridMap(kind) : null; if (!gm || !gm.cls) return null;
  if (gm.val) return { n: gm.n, data: gm.val, unit: { sunh: 'hours of direct sun a day', irr: 'kWh/m² a day, clear sky', wind: 'wind speed / open-ground speed' }[kind] };
  const d = new Float32Array(gm.n * gm.n); for (let q = 0; q < d.length; q++) d[q] = gm.cls(q) + 1;
  return { n: gm.n, data: d, unit: 'class: ' + gm.labels.map((l, i) => `${i + 1} ${l}`).join(', ') };
}
// A cell grid (row 0 north) as a GeoTIFF in WGS 84.
export function geoTiffCells(arr, n) {
  const Lc = ATUtm.local(M.site), nw = Lc.ll(-M.half, M.half), st = 2 * M.half / n, ins = cells(n, M.half);
  return ATExport.geotiff(Float32Array.from(arr, (v, q) => (isNaN(v) || (ins && !ins[q]) ? -9999 : v)), n, n, nw.lng, nw.lat, st / ATUtm.mpd(M.site.lat)[0], st / ATUtm.mpd(M.site.lat)[1]);
}
// Outlines of the flood bands, catchments, sea level rise and land cover (nine classes), and, once read, of the change and
// the burn, as polygons in local metres (outlines.js), kept with the model. On a large area they take up to a minute, so
// outlinesReady() works them out beside the page before they are asked for; asked for without it, they are made at once.
const kept = (key, make) => M.cache[key] || (M.cache[key] = make());
export const slrPolys = sel => kept('slrp' + sel, () => riseOutlines(M, slrLevels(sel)));
export const analysisPolys = () => kept('polys', () => ({ ...groundOutlines(M), slr: ['2050', '2100'].flatMap(slrPolys) }));
export const lcPolys = () => (M.lc ? kept('lcPolys', () => coverOutlines(M)) : []);
export function extraPolys(kind) {
  const r = M.extra[kind]; if (!r || !r.cls) return [];
  const key = 'xp' + kind; if (M.cache[key] && M.cache[key].r === r) return M.cache[key].p;
  const p = classOutlines(r, M.half, MAPS[kind].labels); M.cache[key] = { r, p }; return p;
}
// → { done, stop } as beside(); done gives nothing: the outlines are then with the model.
export function outlinesReady() {
  const m = M, c = m.cache, sel = $('slrSel').value, rise = [...new Set(['2050', '2100', sel])].filter(s => !c['slrp' + s]);
  const extra = ['change', 'burn'].filter(k => m.extra[k] && m.extra[k].cls && !(c['xp' + k] && c['xp' + k].r === m.extra[k]));
  const lack = { ground: !c.polys, cover: !!m.lc && !c.lcPolys, rise: rise.map(s => [s, slrLevels(s)]), extra: extra.map(k => [k, m.extra[k], MAPS[k].labels]) };
  if (!lack.ground && !lack.cover && !rise.length && !extra.length) return { done: Promise.resolve(), stop() {} };
  const j = beside('outlines', [{ half: m.half, area: m.area, T0: m.T0, A: { hand: m.A.hand, basin: m.A.basin, basins: m.A.basins }, sea: m.sea, lc: m.lc }, lack], () => {}, JOBS.outlines);
  return { stop: j.stop, done: j.done.then(r => {
    r.rise.forEach(([s, p]) => { c['slrp' + s] = p; }); if (r.cover) c.lcPolys = r.cover; r.extra.forEach(([k, p]) => { c['xp' + k] = { r: m.extra[k], p }; });
    if (r.ground) c.polys = { ...r.ground, slr: ['2050', '2100'].flatMap(s => c['slrp' + s]) };
  }) };
}
export function geoJson() { const g = geoFeatures(); return JSON.stringify({ type: 'FeatureCollection', name: base(), attribution: g.attribution, features: g.features }); }
function geoFeatures() {
  const Lc = ATUtm.local(M.site), ll = p => { const g = Lc.ll(p[0], p[1]); return [+g.lng.toFixed(7), +g.lat.toFixed(7)]; }, F = [], half = M.half;
  const ring = r => { const c = r.map(ll); c.push(c[0]); return c; };
  const ci = contourInterval() || M.interval;
  contours(M.Tx, ci).forEach(l => F.push({ type: 'Feature', properties: { layer: 'contour', elevation: l.z, index: Math.abs(l.z / (ci * 5) - Math.round(l.z / (ci * 5))) < 1e-6 }, geometry: { type: 'LineString', coordinates: l.pts.map(ll) } }));
  M.lay.roads.forEach(r => clipLine(r.pts, half).forEach(pts => F.push({ type: 'Feature', properties: { layer: r.car ? 'road' : 'path', highway: r.kind, name: r.name, width: r.width, bridge: r.bridge, tunnel: r.tunnel }, geometry: { type: 'LineString', coordinates: pts.map(ll) } })));
  (M.lay.metro || []).forEach(r => clipLine(r.pts, half).forEach(pts => F.push({ type: 'Feature', properties: { layer: 'metro', line: r.line, name: r.name, ref: r.ref, level: r.layer }, geometry: { type: 'LineString', coordinates: pts.map(ll) } })));
  (M.lay.ruins || []).forEach(r => clipLine(r.pts, half).forEach(pts => F.push({ type: 'Feature', properties: { layer: 'ruin', name: r.name }, geometry: { type: 'LineString', coordinates: pts.map(ll) } })));
  M.lay.waterways.forEach(w => clipLine(w.pts, half).forEach(pts => F.push({ type: 'Feature', properties: { layer: 'waterway', waterway: w.kind, name: w.name, width: w.width }, geometry: { type: 'LineString', coordinates: pts.map(ll) } })));
  [...M.lay.water, ...M.lay.sea].forEach(pg => F.push({ type: 'Feature', properties: { layer: 'water', name: pg.name || '' }, geometry: { type: 'Polygon', coordinates: [pg.outer, ...pg.holes].map(ring) } }));
  M.lay.cover.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'landcover', class: pg.cls }, geometry: { type: 'Polygon', coordinates: [pg.outer, ...pg.holes].map(ring) } }));
  // The parts of one building have their own height, so each is an outline of its own; bld_no says which building it is part of.
  const no = new Map(), nr = b => { const k = b.grp || b; if (!no.has(k)) no.set(k, no.size + 1); return no.get(k); };
  oneEach(M.buildings).forEach(b => F.push({ type: 'Feature', properties: { layer: b.bridge ? 'bridge' : b.spire ? 'tower' : b.wall ? 'wall' : 'building', ...(b.bridge || b.wall ? {} : { bld_no: nr(b) }), height: +(b.z1 - b.z0).toFixed(1), base: +b.z0.toFixed(2), ...(b.work ? { structure: b.work === 'gate' ? 'city gate' : b.work } : {}), height_source: b.mine ? 'yours' : b.known ? (isOwn(b) ? 'your file' : 'osm') : b.est || 'default', ...(isOwn(b) ? { outline_source: 'your file' } : {}), ...(b.bridge || b.wall ? {} : { edited: !!b.edited }), ...(b.use ? { use: b.use, height_band: b.band } : {}), ...(b.bag ? { bag_id: b.bag.id, roof_type: b.bag.roof, roof_shape: !!b.lod2 } : {}), ...(b.roof ? { roof: b.roof.shape, roof_height: +b.roof.h.toFixed(1), roof_guessed: b.roof.guessed } : {}), name: nameOf(b) }, geometry: { type: 'Polygon', coordinates: [b.outer, ...b.holes].map(ring) } }));
  M.trees.forEach(t => F.push({ type: 'Feature', properties: { layer: 'tree', kind: t.kind, height: +t.h.toFixed(1), crown: +(2 * t.r).toFixed(1), source: t.src, height_measured: !!t.measured }, geometry: { type: 'Point', coordinates: ll([t.x, t.y]) } }));
  M.A.streams.forEach(s => F.push({ type: 'Feature', properties: { layer: 'flowline', catchment_ha: +(s.area / 1e4).toFixed(1) }, geometry: { type: 'LineString', coordinates: s.pts.map(ll) } }));
  const AP = analysisPolys(), poly = pg => ({ type: 'Polygon', coordinates: [pg.outer, ...pg.holes].map(ring) });
  AP.flood.forEach(f => f.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'flood_zone', hand_max_m: f.level }, geometry: poly(pg) })));
  AP.basins.forEach(b => b.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'catchment', id: b.id, area_ha: +(b.area / 1e4).toFixed(2) }, geometry: poly(pg) })));
  AP.slr.forEach(l => l.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'sea_level_rise', year: l.year, scenario: l.name, rise_m: l.rise, source: 'IPCC AR6 WGI Table 9.9' }, geometry: poly(pg) })));
  if (M.parcel) M.parcel.rings.forEach(r => F.push({ type: 'Feature', properties: { layer: 'parcel', name: M.parcel.name, area_m2: r.closed ? Math.round(Math.abs(ATTerrain.signedArea(r))) : 0 }, geometry: r.closed ? { type: 'Polygon', coordinates: [ring(r)] } : { type: 'LineString', coordinates: r.map(ll) } }));
  (M.places || []).forEach(pl => F.push({ type: 'Feature', properties: { layer: 'place', name: plainName(namesAt(pl, houseOf(pl))), kind: pl.kind, source: pl.src, wikidata: pl.id || '', listed: !!pl.listed }, geometry: { type: 'Point', coordinates: ll([pl.x, pl.y]) } }));
  lcPolys().forEach(c => c.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'landcover_s2', class: c.key, name: c.name, code: c.id, area_ha: +(Math.abs(ATTerrain.signedArea(pg.outer)) / 1e4).toFixed(2), scene: M.lc.date }, geometry: poly(pg) })));
  extraPolys('change').forEach(c => c.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: 'change', change: c.name, code: c.id, from: M.extra.change.from, to: M.extra.change.to }, geometry: poly(pg) })));
  extraPolys('burn').forEach(c => c.polys.forEach(pg => F.push({ type: 'Feature', properties: { layer: M.extra.burn.fires ? 'fire' : 'burn_scar', class: c.name, code: c.id, from: M.extra.burn.from, to: M.extra.burn.to }, geometry: poly(pg) })));
  return { features: F, attribution: '© OpenStreetMap contributors (ODbL)' + (M.overture ? '; Overture Maps Foundation' : '') + '; elevation ' + M.T.src + (demCredit() ? ' from ' + demCredit() : '') + (M.bathy ? '; sea floor ' + M.bathy.credit : '') + (M.s2 ? '; ' + ATSentinel.credit : '') + (M.heritage.length ? '; Wikidata (CC0)' : '') + (M.chm ? '; tree heights ' + M.chm.credit : '') + (M.lod2 ? '; buildings and roofs ' + M.lod2.credit : '') + (M.parcel && PARCEL && PARCEL.credit ? '; ' + PARCEL.credit : '') + (imgCredit() ? '; imagery ' + imgCredit() : '') + (ownCredit() ? '; ' + ownCredit() : '') + (coverClause() ? '. ' + coverClause() : '') };
}
// Shapefiles (WGS 84) of every layer, zipped with a note on the sources.
export async function shapeZip() {
  const g = geoFeatures(), files = ATGis.shapefiles(g.features, base() + '_');
  files.push({ name: 'README.txt', data: `a_tools Site Model, ${M.site.name || ''} ${M.site.lat.toFixed(6)}, ${M.site.lng.toFixed(6)}, ${modelText()}.\r\nOne shapefile per layer, WGS 84 (EPSG:4326), attributes in UTF-8.\r\nflood_zone: ground at most hand_max_m above the nearest stream, lake or sea (screening, not an official flood map).\r\nsea_level_rise: IPCC AR6 global mean sea level rise against 1995-2014, land connected to the sea.\r\nData: ${g.attribution}.\r\n` });
  return ATGis.zip(files);
}
// The plan by what it shows: the map, the picture under it, both or neither.
const planName = () => { const pic = groundPicture(), on = [$('mapOn').value ? $('mapOn').selectedOptions[0].text : '', pic && pic.kind ? pic.name : ''].filter(Boolean); return 'Plan' + (on.length ? ` (${on.join(', ')})` : ''); };
// Google Earth: buildings extruded to their heights, roads, water, flow lines, the flood and catchment outlines and
// the plan as a ground overlay.
export async function kmz() {
  const Lc = ATUtm.local(M.site), h = M.half, esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const LL = p => { const g = Lc.ll(p[0], p[1]); return g.lng.toFixed(7) + ',' + g.lat.toFixed(7); };
  const co = (r, alt = 0, close = true) => (close ? [...r, r[0]] : r).map(p => LL(p) + ',' + alt.toFixed(1)).join(' ');
  const ring = (r, alt) => `<LinearRing><coordinates>${co(r, alt)}</coordinates></LinearRing>`;
  const poly = (pg, alt, ext) => `<Polygon>${ext ? '<extrude>1</extrude><altitudeMode>relativeToGround</altitudeMode>' : '<tessellate>1</tessellate>'}<outerBoundaryIs>${ring(pg.outer, alt)}</outerBoundaryIs>${pg.holes.map(r => `<innerBoundaryIs>${ring(r, alt)}</innerBoundaryIs>`).join('')}</Polygon>`;
  const line = pts => `<LineString><tessellate>1</tessellate><coordinates>${co(pts, 0, false)}</coordinates></LineString>`;
  const pm = (style, geom, name = '') => `<Placemark>${name ? `<name>${esc(name)}</name>` : ''}<styleUrl>#${style}</styleUrl>${geom}</Placemark>`;
  const folder = (name, body, open = 0) => body ? `<Folder><name>${esc(name)}</name><open>${open}</open>${body}</Folder>` : '';
  const style = (id, line, fill) => `<Style id="${id}"><LineStyle><color>${line[0]}</color><width>${line[1]}</width></LineStyle><PolyStyle>${fill ? `<color>${fill}</color>` : '<fill>0</fill>'}</PolyStyle></Style>`;
  const AP = analysisPolys(), half = M.half;
  const nw = Lc.ll(-h, h), se = Lc.ll(h, -h);
  const credit = geoFeatures().attribution;   // in the same moment as the picture: another one may arrive while it is packed
  const png = new Uint8Array(await (await new Promise(r => whiteOut(paint(2048, { trees: true, buildings: false }), null).toBlob(r, 'image/png'))).arrayBuffer());
  const doc = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(base())}</name><open>1</open>
<description>a_tools Site Model. ${esc(credit)}.</description>
${style('site', ['ff3d55c8', 2])}${style('bld', ['ff6b6b6b', 1], 'ffece8e0')}${style('road', ['ffffffff', 2])}${style('path', ['ffcfd8dc', 1])}${style('water', ['ffc2885a', 1], '99d6b07a')}${style('stream', ['ffc2885a', 2])}${style('flow', ['ffe0b070', 2])}${style('flood', ['ffa06a2f', 1], '66a06a2f')}${style('basin', ['ff5a7a4a', 2])}${style('slr', ['ff90662f', 1], '5590662f')}${lcRamp().map((c, i) => style('lc' + (i + 1), ['ff' + c.slice(5, 7) + c.slice(3, 5) + c.slice(1, 3), 1], '99' + c.slice(5, 7) + c.slice(3, 5) + c.slice(1, 3))).join('')}
<GroundOverlay><name>${esc(planName())}</name><Icon><href>files/plan.png</href></Icon><LatLonBox><north>${nw.lat.toFixed(7)}</north><south>${se.lat.toFixed(7)}</south><east>${se.lng.toFixed(7)}</east><west>${nw.lng.toFixed(7)}</west></LatLonBox></GroundOverlay>
${pm('site', `<LineString><tessellate>1</tessellate><coordinates>${co(CUT || [[-h, -h], [h, -h], [h, h], [-h, h]])}</coordinates></LineString>`, M.area ? 'Site area, ' + modelText() : `Site square ${MS()} m`)}
${folder('Buildings', oneEach(M.buildings).map(b => pm('bld', poly(b, b.z1 - b.z0, true), `${nameOf(b) || 'Building'} · ${Math.round(b.z1 - b.z0)} m`)).join(''))}
${folder('Roads', M.lay.roads.filter(r => !r.tunnel).flatMap(r => clipLine(r.pts, half).map(pts => pm(r.car ? 'road' : 'path', line(pts), r.name || r.kind))).join(''))}
${folder('Water', [...M.lay.sea, ...M.lay.water].map(pg => pm('water', poly({ outer: clipSquare(pg.outer, half), holes: pg.holes.map(r => clipSquare(r, half)).filter(r => r.length > 2) }, 0), pg.name || 'Water')).join('') + M.lay.waterways.filter(w => !w.tunnel).flatMap(w => clipLine(w.pts, half).map(pts => pm('stream', line(pts), w.name || w.kind))).join(''))}
${M.parcel ? folder('Parcel', M.parcel.rings.map(r => pm('site', `<LineString><tessellate>1</tessellate><coordinates>${co(r, 0, !!r.closed)}</coordinates></LineString>`, M.parcel.name)).join('')) : ''}
${folder('Places', (M.places || []).map(pl => `<Placemark><name>${esc(plainName(namesAt(pl, houseOf(pl))))}</name><description>${esc(pl.kind || '')}</description><Point><coordinates>${LL([pl.x, pl.y])},0</coordinates></Point></Placemark>`).join(''))}
${folder('Flow lines', M.A.streams.map(f => pm('flow', line(f.pts), Math.round(f.area / 1e4) + ' ha')).join(''))}
${folder('Flood: under 2 m above water', AP.flood.filter(f => f.level === 2).flatMap(f => f.polys.map(pg => pm('flood', poly(pg, 0)))).join(''))}
${folder('Catchments', AP.basins.flatMap(b => b.polys.map(pg => pm('basin', poly(pg, 0), `Catchment ${b.id} · ${ha(b.area)}`))).join(''))}
${folder('Land cover (Sentinel-2)', lcPolys().map(c => folder(c.name, c.polys.map(pg => pm('lc' + c.id, poly(pg, 0), c.name)).join(''))).join(''))}
${folder('Sea level rise 2100 (IPCC AR6)', AP.slr.filter(l => l.year === 2100).flatMap(l => l.polys.map(pg => pm('slr', poly(pg, 0), `${l.name} +${l.rise} m`))).join(''))}
</Document></kml>
`;
  return ATGis.zip([{ name: 'doc.kml', data: doc }, { name: 'files/plan.png', data: png }]);
}
export function kml() {
  const Lc = ATUtm.local(M.site), h = M.half, R = CUT || [[-h, -h], [h, -h], [h, h], [-h, h]], c = [...R, R[0]].map(p => { const g = Lc.ll(p[0], p[1]); return `${g.lng.toFixed(7)},${g.lat.toFixed(7)},0`; }).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${base()}</name><Placemark><name>${M.area ? 'Site area, ' + modelText() : `Site square ${MS()} m`}</name><Style><LineStyle><color>ff3d55c8</color><width>2</width></LineStyle><PolyStyle><fill>0</fill></PolyStyle></Style><Polygon><outerBoundaryIs><LinearRing><coordinates>${c}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark><Placemark><name>${(M.site.name || 'Site').replace(/[<&]/g, '')}</name><Point><coordinates>${M.site.lng},${M.site.lat},0</coordinates></Point></Placemark></Document></kml>\n`;
}
