// Site Model: the plan drawn to scale. The list of parts is in ../app.js.
import './geodata.js';   // first, so that the parts run in the order of ../app.js
import { $, M, modelText, rad, segVal, MS } from './site.js';
import { contours, CUT, spans } from './area.js';
import { busyWhile, dlg, result } from './frame.js';
import { viewPx } from './export.js';
import { contourInterval, coverClause, ownCredit } from './build.js';
import { demCredit, GRID_KINDS, gridMap, lcRamp, mapColor, sty, STYLE } from './paint.js';
import { heavy, sunTz } from './view.js';
import { layoutNames, NAME, NAME_COLOR, named, namedPieces, spotOf } from './labels.js';
import { fmtH } from './inspect.js';
import { seasonText } from './report.js';
import { analysisPolys, lcPolys, outlinesReady, slrPolys } from './geodata.js';
import { laserInfo, laserUi, sheetWH } from './laser.js';
import { PARCEL, UNDER } from './files.js';
import { sectionSize, sectionSvg } from './sectiondraw.js';
import { PROG } from './layout.js';

// ---------- Plan drawing to scale ----------
// The page: ISO paper and orientation, laid out by ATSheet (frame, title block and the drawing area).
const SCALES = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];   // 1, 2, 5 in every decade
const MORE = [100, 200, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000];   // for models, where 1:2500 is usual too
const paperWH = () => ATSheet.size($('pPaper').value, $('pOrient').value);
const cutting = () => $('pWhat').value === 'section' && !!M, drawn = () => (cutting() ? sectionSize() : [MS(), MS()]);   // metres
const inPaper = s => { const [pw, ph] = paperWH(), A = ATSheet.area(pw, ph, { legend: true }), [w, h] = drawn(), side = cutting() ? 12 : 0; return w * 1000 / s + side <= A.w + 0.01 && h * 1000 / s + side <= A.h + 0.01; };
// The scales are three buttons and a number: the buttons are the largest scale that fits, one larger and one smaller. A
// typed scale stays, also when it does not fit: the page says so. auto: the scales chosen here and not by the person.
// The paper follows the drawing in the same way: the smallest that holds it at its scale, until the person chooses one.
const auto = { paper: true }, model = () => (M ? spans(M.half) : [MS(), MS()]);
function scales(id, list, fits, built, el = $(id), larger = 1) {
  let k = list.findIndex(fits); if (k < 0) k = list.length - 1;
  const from = Math.max(0, Math.min(list.length - 3, k - larger)), three = list.slice(from, from + 3), box = document.querySelector(`[data-scales="${id}"]`), key = three.join();
  if (box.dataset.k !== key) { box.dataset.k = key; box.dataset.for = id; box.innerHTML = three.map(s => `<button type="button" data-v="${s}">1:${s}</button>`).join(''); }
  if (!el.value || el.value === String(auto[id]) || (built && !fits(+el.value))) { auto[id] = list[k]; el.value = list[k]; }
}
const BIG = 'A2';   // the scale is chosen for this paper
function sheetFor(built) {
  if (auto.paper) $('pPaper').value = BIG;
  scales('pScale', SCALES, inPaper, built); fitPaper();
}
function fitPaper() {
  if (!auto.paper) return;
  const s = +$('pScale').value, side = (cutting() ? 12 : 0) * s / 1000, [w, h] = drawn();
  $('pPaper').value = ATSheet.paperFor(w + side, h + side, s, $('pOrient').value, { legend: true }) || BIG;
}
export function scaleOptions(built = false) {   // built: another place was built, so a scale that no longer fits is chosen again
  const mm = s => model().map(v => v * 1000 / s), [W, H] = sheetWH('lSheet');
  sheetFor(built);
  scales('lScale', MORE, s => { const [w, h] = mm(s); return (w <= W - 10 && h <= H - 10) || (h <= W - 10 && w <= H - 10); }, built);
  // The print keeps its scale when another place is built; only the buttons follow the size of the model.
  const x = $('xStl'), was = x.value; scales('xStl', MORE, s => Math.max(...mm(s)) <= 256, false, x, 0); x.value = was;
  planNote();
  if (document.querySelector('.dl[data-tab="laser"]').hidden) laserUi(); else laserInfo();   // the plates take seconds on a dense site: they wait for their tab
}
$('pPaper').addEventListener('change', () => { auto.paper = false; scaleOptions(); });
$('pOrient').addEventListener('change', () => scaleOptions());
$('pFile').addEventListener('change', () => planNote());
$('pScale').addEventListener('change', () => { auto.pScale = 0; fitPaper(); planNote(); });
$('lScale').addEventListener('change', () => { auto.lScale = 0; });
function planNote() {
  const what = $('pWhat').value; previewSoon();
  if (what === 'view') { if ($('pFile').value === 'svg') return result('planNote', { nums: [['A3 or smaller', 'size']] }); const [w, h] = viewPx(); return result('planNote', { nums: [[`${w} × ${h}`, 'pixels']] }); }
  const s = +$('pScale').value, cm = v => String(+(v / s * 100).toFixed(1)), [w, h] = drawn(), over = !inPaper(s);
  result('planNote', { nums: [[`${cm(w)} × ${cm(h)} cm`, what], ['1:' + s, 'scale'], [$('pPaper').value, 'paper']], warn: over ? [`The ${what} does not fit on this paper. Choose a smaller scale or a larger paper size.`] : [] });
}
export const sheetSvg = () => (cutting() ? sectionSvg() : planSvg());
// The sheet as it will be saved, small, on the page; it follows the paper, the scale and the cut.
let prevT = 0, prevUrl = '';
export function previewSoon() { clearTimeout(prevT); prevT = setTimeout(preview, 350); }
async function preview() {
  const on = () => M && PROG === 'plan' && $('pWhat').value !== 'view'; if (!on()) return;
  if (heavy()) return busyWhile('Drawing the sheet', async b => { const m = M, j = outlinesReady(); b.stop(j.stop); try { await j.done; } catch (e) { if (!e.stopped) throw e; return; } if (M === m && on()) show(); }, { now: true });
  show();
}
function show() {
  try { const url = URL.createObjectURL(new Blob([sheetSvg()], { type: 'image/svg+xml' })); $('sheetImg').src = url; if (prevUrl) URL.revokeObjectURL(prevUrl); prevUrl = url; } catch (e) { console.warn(e); }
}
$('sheetBox').addEventListener('click', () => { if ($('sheetImg').src) dlg(`<img class="sheet" src="${$('sheetImg').src}" alt="The sheet"><button type="button" class="btn qt wide" data-close>Close</button>`); });
$('pWhat').addEventListener('change', () => { auto.pScale = +$('pScale').value; scaleOptions(); });
['secPos', 'secDir'].forEach(id => $(id).addEventListener(id === 'secPos' ? 'input' : 'click', () => { if (cutting()) setTimeout(planNote); }));
scaleOptions();
// The colours of the sheet: the ones of the look, with water, woods, parks and fields far enough apart to be told from
// each other in print and in the legend.
const TONES = {
  map: { ground: '#efece6', water: '#a9c3d1', cover: { farmland: '#eadfb6', grass: '#dbe4c0', park: '#cfdcae', orchard: '#c9d7a4', vineyard: '#e0d6a6', scrub: '#c4cfa6', wood: '#b7c69b', wetland: '#c1d6d0', sand: '#f3e9cf', sport: '#d6e1b6' } },
  ink: { water: '#d3dbe0', cover: { farmland: '#f0efea', grass: '#e2e2dd', park: '#dcdcd7', orchard: '#dcdcd7', vineyard: '#eae9e4', scrub: '#d0d0ca', wood: '#c4c4be', wetland: '#dfe5e6', sand: '#f6f5f1', sport: '#e6e6e1' } },
  wood: { water: '#8f6334', cover: { farmland: '#dab784', grass: '#c39a63', park: '#b98c55', orchard: '#b98c55', vineyard: '#d0aa74', scrub: '#ab7d48', wood: '#9c6e3c', wetland: '#a5784a', sand: '#e2c598', sport: '#c39a63' } },
};
export const sheetSty = () => { const k = segVal('style'); return { ...(k === 'sat' ? STYLE.atlas : sty()), ...(TONES[k] || TONES.map) }; };
// The parts of a plan as vector shapes. at: metres to the millimetres of the sheet; keep: leaves out what lies outside.
export function planParts(at, mm, st, keep = () => true) {
  const d = r => r.map((p, i) => { const q = at(p); return (i ? 'L' : 'M') + q[0].toFixed(2) + ',' + q[1].toFixed(2); }).join(''), dp = pg => [pg.outer, ...(pg.holes || [])].map(r => d(r) + 'Z').join(''), L = M.lay;
  const line = (pts, stroke, w, more = 'stroke-linecap="round" stroke-linejoin="round"') => `<path d="${d(pts)}" fill="none" stroke="${stroke}" stroke-width="${w}" ${more}/>`, rs = L.roads.filter(r => !r.tunnel && !r.area && keep(r.pts)).sort((a, b) => a.width - b.width), cars = rs.filter(r => r.car);
  return { d, dp,
    cover: () => ATLand.paintOrder(L.cover).filter(p => keep(p.outer)).map(p => `<path d="${dp(p)}" fill="${st.cover[p.cls]}" fill-rule="evenodd"/>`).join(''),
    water: () => [...L.sea, ...L.water].filter(p => keep(p.outer)).map(p => `<path d="${dp(p)}" fill="${st.water}" fill-rule="evenodd"/>`).join('') + L.waterways.filter(w => !w.tunnel && keep(w.pts)).map(w => line(w.pts, st.water, Math.max(0.25, w.width * mm).toFixed(2))).join(''),
    contours: (lines, isIdx) => lines.filter(l => keep(l.pts)).map(l => `<path d="${d(l.pts)}${l.closed ? 'Z' : ''}" fill="none" stroke="#6b6355" stroke-opacity="${isIdx(l.z) ? 0.8 : 0.45}" stroke-width="${isIdx(l.z) ? 0.25 : 0.1}"/>`).join(''),
    roads: () => cars.map(r => line(r.pts, '#8d877b', (r.width * mm + 0.3).toFixed(2))).join('') + cars.map(r => line(r.pts, '#ffffff', Math.max(0.15, r.width * mm).toFixed(2))).join('') +
      rs.filter(r => !r.car).map(r => line(r.pts, '#8d877b', 0.18, 'stroke-dasharray="0.8 0.5"')).join('') + L.rails.filter(r => !r.tunnel && keep(r.pts)).map(r => line(r.pts, '#1b1b19', 0.3, 'stroke-dasharray="2 1"')).join(''),
    trees: () => M.trees.filter(t => (t.kind !== 'shrub' || t.r * mm > 0.3) && keep([[t.x, t.y]])).map(t => { const q = at([t.x, t.y]); return `<circle cx="${q[0].toFixed(2)}" cy="${q[1].toFixed(2)}" r="${Math.max(0.2, t.r * mm).toFixed(2)}"/>`; }).join(''),
    buildings: hot => M.buildings.filter(b => keep(b.outer)).map(b => `<path d="${dp(b)}" fill-rule="evenodd"${hot.has(b) ? ` fill="${NAME_COLOR.house}"` : ''}/>`).join('') };
}
export const TREE_INK = 'fill="#7d9468" fill-opacity="0.35" stroke="#5d7350" stroke-width="0.06"', BUILT = '#2b2a27', fifth = ci => z => Math.abs(z / (ci * 5) - Math.round(z / (ci * 5))) < 1e-6;
export const hotHouses = () => new Set($('sLabels').checked ? namedPieces() : []);   // the buildings with a name are coloured, as in the view
export function planSvg() {
  const [pw, ph] = paperWH(), scale = +$('pScale').value, mm = 1000 / scale, side = MS() * mm, half = M.half, st = sheetSty();
  const PA = ATSheet.area(pw, ph, { legend: true }), ox = +(PA.x + (PA.w - side) / 2).toFixed(2), oy = +(PA.y + (PA.h - side) / 2).toFixed(2), X = x => (ox + (x + half) * mm).toFixed(2), Y = y => (oy + (half - y) * mm).toFixed(2);
  const at = p => [ox + (p[0] + half) * mm, oy + (half - p[1]) * mm], part = planParts(at, mm, st), { d, dp } = part;
  const layerG = (id, body, attrs = '') => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}" ${attrs}>${body}</g>\n`;
  const L = M.lay, ci = contourInterval() || M.interval, lines = contours(M.Tx, ci);
  const isIdx = fifth(ci);
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${pw}mm" height="${ph}mm" viewBox="0 0 ${pw} ${ph}" data-area="${ox} ${oy} ${side.toFixed(2)} ${side.toFixed(2)}" font-family="Inter, Arial, sans-serif">\n`;
  s += `<defs><clipPath id="sq">${CUT ? `<path d="${d(CUT)}Z"/>` : `<rect x="${ox}" y="${oy}" width="${side}" height="${side}"/>`}</clipPath></defs>\n`;
  s += layerG('Sheet', titleBlock(pw, ph, scale, ci, st));
  s += `<g clip-path="url(#sq)">\n`;
  s += layerG('Ground', `<rect x="${ox}" y="${oy}" width="${side}" height="${side}" fill="${st.ground}"/>`);
  const kind = $('mapOn').value;
  if (kind && kind !== 'hist' && kind !== 'lc') {
    const img = mapImage(kind); if (img) s += layerG('Analysis map', `<image x="${ox}" y="${oy}" width="${side}" height="${side}" preserveAspectRatio="none" href="${img}"/>`);
  }
  if (M.lc) { const lr = lcRamp(); s += layerG('Land cover (Sentinel-2)', lcPolys().map(c => `<g id="lc-${c.key}" inkscape:label="${c.name}">${c.polys.map(pg => `<path d="${dp(pg)}" fill="${lr[c.id - 1]}" fill-rule="evenodd"/>`).join('')}</g>`).join(''), kind === 'lc' ? '' : 'style="display:none"'); }
  if (UNDER) { const u = UNDER, w = +$('undW').value * mm, h = w * u.h / u.w, cx = +X(+$('undX').value), cy = +Y(+$('undY').value); s += layerG('Underlay', `<image x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none" transform="rotate(${-(+$('undR').value)} ${cx.toFixed(2)} ${cy.toFixed(2)})" opacity="${$('undOp').value}" href="${u.canvas.toDataURL('image/jpeg', 0.85)}"/>`); }
  s += layerG('Land cover', part.cover(), kind ? 'opacity="0.55"' : '');
  s += layerG('Water', part.water());
  s += layerG('Contours', part.contours(lines, isIdx));
  s += layerG('Roads', part.roads());
  if (['flood', 'basins', 'slr'].includes(kind)) {
    const AP = analysisPolys(), pgs = kind === 'flood' ? AP.flood.filter(f => f.level === 2).flatMap(f => f.polys) : kind === 'basins' ? AP.basins.flatMap(b => b.polys) : slrPolys($('slrSel').value).flatMap(l => l.polys);
    s += layerG('Analysis outlines', pgs.map(pg => `<path d="${dp(pg)}" fill="none" stroke="#2f6690" stroke-width="0.25"/>`).join(''));
  }
  if ($('sMetro').checked && L.metro) s += layerG('Metro (underground)', L.metro.map(r => `<path d="${d(r.pts)}" fill="none" stroke="#b4552d" stroke-width="0.35" stroke-dasharray="3 1.5"/>`).join(''));
  if ($('sFlow').checked) s += layerG('Flow lines', M.A.streams.map(f => `<path d="${d(f.pts)}" fill="none" stroke="#5f8fb5" stroke-width="${Math.max(0.15, Math.log10(f.area / 1e4 + 1) * 0.35).toFixed(2)}" stroke-linecap="round"/>`).join(''));
  s += layerG('Trees', part.trees(), TREE_INK);
  s += layerG('Buildings', part.buildings(hotHouses()), `fill="${BUILT}"`);
  const eb = M.buildings.filter(b => b.edited);   // heights set by hand, written on the roofs
  if (eb.length) s += layerG('Heights edited by hand', eb.map(b => { const c = ATTerrain.interiorPoint(b.outer) || b.outer[0]; return `<text x="${X(c[0])}" y="${(+Y(c[1]) + 0.8).toFixed(2)}">${fmtH(b.z1 - b.z0)} m</text>`; }).join(''), `font-size="2.2" font-weight="600" fill="#c8553d" text-anchor="middle" stroke="#ffffff" stroke-width="0.5" paint-order="stroke"`);
  // Contour labels on index contours, upright, with a white halo.
  const labels = [];
  lines.filter(l => isIdx(l.z) && l.pts.length > 8).forEach(l => {
    let len = 0; for (let i = 1; i < l.pts.length; i++) len += Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]);
    if (len * mm < 40) return;
    const every = 140 / mm; let acc = 0, next = every / 2;
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], sl = Math.hypot(b[0] - a[0], b[1] - a[1]); acc += sl;
      if (acc >= next) { next += every; let ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) / rad; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; labels.push(`<text x="${X(b[0])}" y="${Y(b[1])}" transform="rotate(${ang.toFixed(1)} ${X(b[0])} ${Y(b[1])})" dy="0.7">${Math.round(l.z)}</text>`); }
    }
  });
  if (M.parcel) s += layerG('Parcel', M.parcel.rings.map(r => `<path d="${d(r)}${r.closed ? 'Z' : ''}"/>`).join(''), `fill="none" stroke="#c8553d" stroke-width="0.5" stroke-dasharray="2.5 1.2"`);
  s += layerG('Labels', planNames(at, ox, oy, side, side), `font-family="Inter, Arial, sans-serif" stroke-linejoin="round" stroke-linecap="round"`);
  s += layerG('Contour labels', labels.join(''), `font-size="2" fill="#6b6355" text-anchor="middle" stroke="#ffffff" stroke-width="0.6" paint-order="stroke"`);
  s += '</g>\n';
  // Frame, ticks every grid step with local metres.
  const gs = [50, 100, 200, 250, 500, 1000].find(v => MS() / v <= 10), tk = [];
  for (let v = 0; v <= MS() + 1e-6; v += gs) {
    const p = ox + v * mm, q = oy + side - v * mm;
    tk.push(`<path d="M${p.toFixed(2)},${oy + side} v2 M${p.toFixed(2)},${oy} v-2 M${ox},${q.toFixed(2)} h-2 M${ox + side},${q.toFixed(2)} h2"/>`);
    tk.push(`<text x="${p.toFixed(2)}" y="${oy + side + 5}" text-anchor="middle" stroke="none">${v}</text>`);
  }
  if (CUT) s += layerG('Edge of the area', `<path d="${d(CUT)}Z"/>`, 'fill="none" stroke="#1b1b19" stroke-width="0.35" stroke-linejoin="round"');
  s += layerG('Frame', `<rect x="${ox}" y="${oy}" width="${side}" height="${side}" fill="none" stroke-width="${CUT ? 0.12 : 0.35}"/>` + tk.join(''), `stroke="#1b1b19" stroke-width="0.18" fill="#1b1b19" font-size="2.2"`);
  return s + '</svg>\n';
}
// Names on the plan in vector: black text with a thick white halo (0.22 mm a screen pixel), the same layout as in the view.
export function planNames(at, ox, oy, w, h) {
  const s = 0.22, esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const items = named().map(p => { const q = at(spotOf(p)); return { p: { ...p, _side: null }, sx: q[0], sy: q[1] }; }), f = v => v.toFixed(2);
  return layoutNames(items, { W: w, H: h, x0: ox, y0: oy, s, most: 40 }).map(n => `<g inkscape:label="${esc(n.text)}">` + n.rows.map((t, i) =>
    `<text x="${f(n.x)}" y="${f(n.y + ((i + 0.5) * NAME.lh + 0.35) * NAME.fs * s)}" text-anchor="middle" font-size="${f(NAME.fs * s)}" font-weight="${NAME.w}" fill="#111111" stroke="#ffffff" stroke-width="${f(7.8 * s)}" stroke-linejoin="round" paint-order="stroke">${esc(t)}</text>`).join('') + '</g>').join('');
}
// The a_tools sheet around the plan: title, site, legend (with the sun paths and the wind rose), notes and sources.
function titleBlock(pw, ph, scale, ci, st) {
  const half = M.half, Lc = ATUtm.local(M.site), z = ATUtm.toUtm(M.site.lat, M.site.lng), sw = Lc.ll(-half, -half), ne = Lc.ll(half, half);
  const rows = [['Buildings', BUILT], ['Trees (mapped or placed by rule)'], ['Water', st.water], ['Woods', st.cover.wood], ['Parks and grass', st.cover.park], ['Fields', st.cover.farmland]];
  let lg = rows.map(([t, c], i) => (c ? `<rect x="0" y="${i * 5.4}" width="6" height="3.8" fill="${c}" stroke="#8d877b" stroke-width="0.1"/>` : `<g ${TREE_INK.replace('0.06', '0.15')}><circle cx="2" cy="${i * 5.4 + 1.9}" r="1.8"/><circle cx="4.7" cy="${i * 5.4 + 2.3}" r="1.3"/></g>`) + `<text x="9" y="${i * 5.4 + 3}" font-size="2.7">${t}</text>`).join('');
  let lh = rows.length * 5.4 + 3;
  lg += `<g transform="translate(0 ${lh})"><g transform="scale(${36 / 300})">${ATSun.pathSvg(M.site.lat, M.site.lng, { year: new Date().getFullYear(), tz: sunTz() }).replace(/<rect[^>]*\/>/, '')}</g><text y="40" font-size="2.3" fill="#4a4945">Sun paths: 21 Jun, equinox, 21 Dec</text>`;
  const rs = $('rose').querySelector('svg'); if (rs) lg += `<g transform="translate(42 0) scale(${36 / 160})">${rs.innerHTML}</g><text x="42" y="40" font-size="2.3" fill="#4a4945">Wind ${M.wind ? M.wind.year : ''}, ${seasonText(true)}</text>`;
  lg += '</g>'; lh += 43;
  const src = [`Elevation: ${M.T.src}${demCredit() ? ', ' + demCredit() : ''}`, '© OpenStreetMap contributors (ODbL)', M.overture && M.from.overtureBuildings ? `Overture Maps ${M.overture.slice(0, 10)} (buildings incl. Microsoft ML footprints)` : '', M.lod2 ? `Buildings and roofs: ${M.lod2.credit}` : '', M.parcel && PARCEL && PARCEL.credit ? PARCEL.credit : '', `Heights: OSM, else ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} R2023A (EC JRC)`, M.s2 ? 'Vegetation: Copernicus Sentinel-2' : '', ownCredit(), coverClause()].filter(Boolean).join('; ');
  const f = ATSheet.frame({ w: pw, h: ph, kicker: 'Terrain model · site plan', title: M.site.name || 'Site', subtitle: `${M.area ? modelText() : (MS() >= 1000 ? MS() / 1000 + ' km' : MS() + ' m') + ' square'}. Contours every ${ci} m, every fifth labelled (m above sea level).`,
    site: M.site.name || 'Site', coords: ATSheet.coords(M.site.lat, M.site.lng), scale, scaleBar: { scale }, legend: lg, legendW: 80, legendH: lh, paper: '#ffffff',
    notes: [`UTM ${z.zone}${z.south ? 'S' : 'N'} ${Math.round(z.e)} E ${Math.round(z.n)} N at the centre.`, `Extent ${sw.lat.toFixed(5)}–${ne.lat.toFixed(5)} N, ${sw.lng.toFixed(5)}–${ne.lng.toFixed(5)} E.`, 'Ticks on the frame: local metres from the south-west corner.'],
    sources: src + '. Made with a_tools.' });
  return f.svg.replace(/^<svg[^>]*>/, '');
}

// The analysis map alone as a PNG data URL (north-up, the square).
function mapImage(kind) {
  const c = document.createElement('canvas'), T = M.T, n = T.n; c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n), hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  if (GRID_KINDS.includes(kind)) { const gm = gridMap(kind); if (!gm || !gm.cls) return null; c.width = c.height = gm.n; const im2 = g.createImageData(gm.n, gm.n); for (let q = 0; q < gm.n * gm.n; q++) { const k = gm.cls(q); if (k < 0 || !gm.ramp[k]) continue; const [r, gg, b] = hex(gm.ramp[k]); im2.data.set([r, gg, b, 255], 4 * q); } g.putImageData(im2, 0, 0); return c.toDataURL('image/png'); }
  const mc = mapColor(kind); if (!mc) return null;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const col = mc((n - 1 - j) * n + i); if (!col) continue; const [r, gg, b] = hex(col); im.data.set([r, gg, b, 255], 4 * (j * n + i)); }
  g.putImageData(im, 0, 0); return c.toDataURL('image/png');
}
export function printPlan() { ATSheet.print(sheetSvg().replace(/^<\?xml[^>]*>\s*/, ''), paperWH()); }
