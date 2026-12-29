// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
const $ = id => document.getElementById(id);
const v = id => Math.max(0, parseFloat($(id).value) || 0);
const m2 = a => Math.round(a).toLocaleString('en-US') + ' m²';
let lang = 'intl';

const TERMS = {
  intl: { cov: 'Site coverage', far: 'FAR', hmax: 'Height limit', ex: 'FAR-exempt area', use: 'Share of the FAR used', gfa: 'Largest floor area',
          exHint: 'Some local rules do not count stairs, shafts or parking in the FAR. Type the extra area here, or leave 0 if you are not sure.' },
  tr:   { cov: 'TAKS', far: 'KAKS (Emsal)', hmax: 'Hmax', ex: 'Emsal dışı alan', use: 'Share of the emsal used', gfa: 'Largest floor area, with the area outside the emsal',
          exHint: 'Under the Planned Areas Zoning Regulation, the areas that do not count in the emsal (stairs, lifts, shafts, parking, shelters and others) may be up to 30 % of the emsal area.' }
};

// The buildable area of the real parcel, kept while the parcel and setbacks stay the same.
let bCache = { key: '', B: null };
function parcelGeom(sf, ss, sr, covA) {
  const sb = ATParcel.setbacks(poly, front, { front: sf, side: ss, rear: sr }), key = JSON.stringify([poly, sb]);
  if (bCache.key !== key) bCache = { key, B: ATParcel.buildable(poly, sb) };
  const B = bCache.B, FP = ATParcel.inset(B, covA);
  return { sb, B, FP };
}
function calc() {
  const W = v('W'), D = v('D'), sf = v('sf'), ss = v('ss'), sr = v('sr');
  const cov = v('cov'), far = v('far'), hmax = v('hmax'), ex = v('ex') / 100, gf = v('gf') || 4, fh = v('fh') || 3;
  const P = mode === 'parcel' && poly ? poly : null;
  const plot = P ? Math.abs(ATParcel.area(P)) : W * D;
  const bw = Math.max(0, W - 2 * ss), bd = Math.max(0, D - sf - sr);
  const covA = cov * plot;
  const G = P ? parcelGeom(sf, ss, sr, covA) : null;
  const setbackA = G ? G.B.area : bw * bd;
  const foot = G ? G.FP.area : Math.min(setbackA, covA);
  const farA = far * plot;
  const totalAllowed = farA * (1 + ex);
  const floorsByH = hmax > 0 ? (hmax >= gf ? Math.floor((hmax - gf) / fh + 1e-9) + 1 : 0) : Infinity;
  const floorsNeeded = foot > 0 ? Math.ceil(totalAllowed / foot - 0.005) : 0;   // a last floor under 0.5% of a plate is rounding
  const floors = Math.min(floorsByH, floorsNeeded);
  const gfa = Math.min(totalAllowed, floors * foot);
  const height = floors > 0 ? gf + (floors - 1) * fh : 0;
  // Footprint rectangle: same proportions as the setback box, scaled down when coverage governs.
  const k = setbackA > 0 ? Math.sqrt(foot / setbackA) : 0;
  const fw = bw * k, fd = bd * k;
  let governs;
  if (foot === 0) governs = 'setbacks';
  else if (floorsByH < floorsNeeded) governs = 'height';
  else governs = 'far';
  return { W, D, sf, ss, sr, plot, bw, bd, setbackA, covA, foot, farA, totalAllowed, floorsByH, floorsNeeded,
           floors, gfa, height, fw, fd, governs, gf, fh, hmax, ex, P, G };
}

function render() {
  const t = TERMS[lang], r = calc();
  document.querySelectorAll('[data-t]').forEach(el => el.textContent = t[el.dataset.t]);
  $('exHint').textContent = t.exHint;
  $('plotA').textContent = m2(r.plot);
  $('rGFA').textContent = m2(r.gfa);
  $('rGFAl').textContent = t.gfa;
  $('rFoot').textContent = m2(r.foot);
  $('rFloors').textContent = r.floors;
  $('rH').textContent = r.height.toFixed(1) + ' m';
  $('rUse').textContent = r.farA ? Math.round(100 * Math.min(r.gfa, r.farA) / r.farA) + '%' : '–';
  $('rUsel').textContent = t.use;

  const covLimited = r.covA < r.setbackA;
  const label = { far: t.far, height: t.hmax, setbacks: 'Setbacks' }[r.governs];
  $('gov').textContent = label;
  $('limits').innerHTML = [
    ['Area inside the setbacks', r.P ? m2(r.setbackA) : `${r.bw.toFixed(1)} × ${r.bd.toFixed(1)} m = ${m2(r.setbackA)}`, !covLimited],
    [`${t.cov} ${v('cov')}`, `footprint up to ${m2(r.covA)}`, covLimited],
    [`${t.far} ${v('far')}`, `${m2(r.farA)}${r.ex ? ' + ' + Math.round(r.ex * 100) + '% = ' + m2(r.totalAllowed) : ''}`, r.governs === 'far'],
    [`${t.hmax} ${r.hmax || '–'} m`, isFinite(r.floorsByH) ? `up to ${r.floorsByH} ${r.floorsByH === 1 ? 'floor' : 'floors'}` : 'no limit', r.governs === 'height'],
    ['Floors needed to use all of the ' + t.far, r.floorsNeeded || '–', false],
    ['Floor area that cannot be used', r.totalAllowed - r.gfa > 1 ? m2(r.totalAllowed - r.gfa) : 'none', false]
  ].map(([k, val, on]) => `<div><span>${k}${on ? ' <b class="bad">●</b>' : ''}</span><b>${val}</b></div>`).join('');
  if (r.governs === 'height' && r.floorsByH > 0)
    $('limits').innerHTML += `<div><span>Footprint needed to use all of the ${t.far} within the ${t.hmax === 'Hmax' ? 'Hmax' : 'height limit'}</span><b>${m2(r.totalAllowed / r.floorsByH)}</b></div>`;

  // Floor table
  let rows = '', lvl = 0, total = 0;
  for (let i = 0; i < r.floors; i++) {
    const a = Math.min(r.foot, r.gfa - total);
    total += a;
    rows = `<tr><td>${i === 0 ? 'Ground floor' : 'Floor ' + i}</td><td>+${lvl.toFixed(2)}</td><td>${m2(a)}</td></tr>` + rows;
    lvl += i === 0 ? r.gf : r.fh;
  }
  $('floors').innerHTML = `<thead><tr><th>Floor</th><th>Level (m)</th><th>Area</th></tr></thead><tbody>${rows}</tbody>` +
    `<tfoot><tr><td>Total</td><td>${r.height.toFixed(1)} m</td><td>${m2(r.gfa)}</td></tr></tfoot>`;

  if (r.P) { drawParcelPlan(r); drawParcelAxo(r); } else { drawPlan(r); drawAxo(r); }
  $('ctxGroup').hidden = !r.P; toModel(r);
}
// The mass on the real parcel as a building in the Site Model: the link carries its outline, height and floors, written as
// app/mine.js there reads them (height~floors~z~points; a point is latitude.longitude in 1e-7 degrees).
const sendBtn = document.createElement('a'); sendBtn.id = 'toModel'; sendBtn.className = 'btn block'; sendBtn.textContent = 'Open this mass in the Site Model'; $('ctxNote').after(sendBtn);
function toModel(r) {
  const F = r.P && r.height > 0 ? r.G.FP.regions : []; sendBtn.hidden = !F.length; if (!F.length) return;
  const Lc = ATUtm.local(O), ring = (g, h) => h + g.map(([x, y]) => { const q = Lc.ll(x, y); return `${Math.round(q.lat * 1e7)}.${Math.round(q.lng * 1e7)}`; }).join('_'), site = ATools.getSite() || {};
  const q = new URLSearchParams({ at: `${O.lat.toFixed(5)},${O.lng.toFixed(5)}`, n: site.name || 'Parcel', size: 500, detail: 401, mine: [+r.height.toFixed(2), r.floors, 'z', F.map(g => [ring(g.outer, ''), ...(g.holes || []).map(h => ring(h, 'h'))].join('*')).join('*')].join('~') });
  sendBtn.href = '../terrain-model/index.html#' + q;
}

function drawPlan(r) {
  const pad = 46, S = Math.min((400 - 2 * pad) / r.W, (400 - 2 * pad) / r.D) || 1;
  const ox = (400 - r.W * S) / 2, oy = (400 - r.D * S) / 2;
  const X = x => ox + x * S, Y = y => oy + (r.D - y) * S;   // y = 0 at the street (bottom)
  const fx = r.ss + (r.bw - r.fw) / 2, fy = r.sf;
  let s = `<rect width="400" height="400" fill="#fff"/>`;
  s += `<rect x="${X(0)}" y="${Y(r.D)}" width="${r.W * S}" height="${r.D * S}" fill="#fff" stroke="#1b1b19" stroke-width="1.2"/>`;
  s += `<rect x="${X(r.ss)}" y="${Y(r.sf + r.bd)}" width="${r.bw * S}" height="${r.bd * S}" fill="none" stroke="#8a8882" stroke-dasharray="5 4"/>`;
  s += `<rect x="${X(fx)}" y="${Y(fy + r.fd)}" width="${r.fw * S}" height="${r.fd * S}" fill="#c8553d" fill-opacity=".85"/>`;
  s += `<text x="${X(fx + r.fw / 2)}" y="${Y(fy + r.fd / 2) + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="#fff">${Math.round(r.foot)} m²</text>`;
  // street
  s += `<line x1="20" y1="${Y(0) + 18}" x2="380" y2="${Y(0) + 18}" stroke="#c9c6bd" stroke-width="10"/>` +
       `<text x="200" y="${Y(0) + 38}" text-anchor="middle" font-size="10" fill="#8a8882" letter-spacing="2">STREET</text>`;
  // dimensions
  const dim = (x1, y1, x2, y2, t, vert) => {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#4a4945" stroke-width=".8"/>` +
      `<text x="${vert ? mx - 6 : mx}" y="${vert ? my + 3 : my - 5}" text-anchor="${vert ? 'end' : 'middle'}" font-size="10" fill="#4a4945">${t}</text>`;
  };
  s += dim(X(0), Y(r.D) - 16, X(r.W), Y(r.D) - 16, r.W + ' m');
  s += dim(X(0) - 14, Y(r.D), X(0) - 14, Y(0), r.D + ' m', true);
  if (r.sf) s += `<text x="${X(r.W) + 6}" y="${Y(r.sf / 2) + 3}" font-size="9" fill="#8a8882">${r.sf}</text>`;
  if (r.sr) s += `<text x="${X(r.W) + 6}" y="${Y(r.D - r.sr / 2) + 3}" font-size="9" fill="#8a8882">${r.sr}</text>`;
  if (r.ss) s += `<text x="${X(r.ss / 2)}" y="${Y(r.D / 2) + 3}" text-anchor="middle" font-size="9" fill="#8a8882">${r.ss}</text>`;
  $('plan').innerHTML = s;
}

function drawAxo(r) {
  const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
  const extent = (r.W + r.D) * c, vert = (r.W + r.D) * sn + (r.hmax || r.height);
  const S = Math.min(320 / extent, 320 / Math.max(vert, 1));
  // Street side (y = 0) nearest the viewer; visible faces are the front (y0) and right (x1).
  const P = (x, y, z) => [(x - (r.D - y)) * c * S, (x + (r.D - y)) * sn * S - z * S];
  const zTop = Math.max(r.hmax || 0, r.height);
  const corners = [];
  [0, r.W].forEach(x => [0, r.D].forEach(y => [0, zTop].forEach(z => corners.push(P(x, y, z)))));
  const minX = Math.min(...corners.map(p => p[0])), maxX = Math.max(...corners.map(p => p[0]));
  const minY = Math.min(...corners.map(p => p[1])), maxY = Math.max(...corners.map(p => p[1]));
  const dx = 200 - (minX + maxX) / 2, dy = 200 - (minY + maxY) / 2;
  const Q = (x, y, z) => { const p = P(x, y, z); return (p[0] + dx).toFixed(1) + ',' + (p[1] + dy).toFixed(1); };
  const poly = (pts, fill, stroke, extra = '') => `<polygon points="${pts.map(p => Q(...p)).join(' ')}" fill="${fill}" stroke="${stroke}" ${extra}/>`;
  let s = `<rect width="400" height="400" fill="#fff"/>`;
  s += poly([[0, 0, 0], [r.W, 0, 0], [r.W, r.D, 0], [0, r.D, 0]], '#fff', '#1b1b19');
  s += poly([[r.ss, r.sf, 0], [r.ss + r.bw, r.sf, 0], [r.ss + r.bw, r.sf + r.bd, 0], [r.ss, r.sf + r.bd, 0]], 'none', '#8a8882', 'stroke-dasharray="4 3"');
  const x0 = r.ss + (r.bw - r.fw) / 2, y0 = r.sf, x1 = x0 + r.fw, y1 = y0 + r.fd, H = r.height;
  if (r.hmax > 0) {
    s += poly([[x0, y0, r.hmax], [x1, y0, r.hmax], [x1, y1, r.hmax], [x0, y1, r.hmax]], 'none', '#c0392b', 'stroke-dasharray="3 3" stroke-width=".8"');
  }
  if (H > 0) {
    s += poly([[x1, y0, 0], [x1, y1, 0], [x1, y1, H], [x1, y0, H]], '#b5492f', '#7a2f1f', 'stroke-width=".6"');   // right face
    s += poly([[x0, y0, 0], [x1, y0, 0], [x1, y0, H], [x0, y0, H]], '#d8735a', '#7a2f1f', 'stroke-width=".6"');   // front face
    s += poly([[x0, y0, H], [x1, y0, H], [x1, y1, H], [x0, y1, H]], '#e9a08c', '#7a2f1f', 'stroke-width=".6"');   // roof
    let z = r.gf;
    for (let i = 1; i < r.floors; i++) {
      s += `<polyline points="${Q(x0, y0, z)} ${Q(x1, y0, z)} ${Q(x1, y1, z)}" fill="none" stroke="#7a2f1f" stroke-width=".5" opacity=".7"/>`;
      z += r.fh;
    }
    s += `<text x="${P(x1, y1, H)[0] + dx + 8}" y="${P(x1, y1, H)[1] + dy + 4}" font-size="11" font-weight="600" fill="#1b1b19">${H.toFixed(1)} m</text>`;
  }
  if (r.hmax > 0) s += `<text x="${P(x0, y1, r.hmax)[0] + dx - 6}" y="${P(x0, y1, r.hmax)[1] + dy - 4}" text-anchor="end" font-size="10" fill="#c0392b">${TERMS[lang].hmax} ${r.hmax} m</text>`;
  $('axo').innerHTML = s;
}

// ---------- Real parcel ----------
// The parcel is shared with the other tools (ATools.getParcel); local metres around its middle, north up.
let mode = 'rect', PAR = ATools.getParcel(), poly = null, front = 0, CTX = null, O = null;
const fmt1 = x => (Math.round(x * 10) / 10).toFixed(1);
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], dir = b => DIRS[Math.round(b / 45) % 8];
function usePar(p, save = true) {
  PAR = p; if (save) ATools.setParcel(p);
  CTX = null; O = p ? ATParcel.middle(p) : null; poly = p ? ATParcel.local(p, O) : null; front = poly ? ATParcel.longest(poly) : 0;
  if (p && !poly) { $('pNote').textContent = 'There is no closed outline in this file. Draw the parcel on the map instead.'; }
  else if (p) { $('pNote').textContent = `${p.name || 'Parcel'}: ${poly.length} corners, ${m2(Math.abs(ATParcel.area(poly)))}.`; if (save) { const s0 = ATools.getSite() || {}; ATools.setSite({ lat: O.lat, lng: O.lng, name: s0.name || p.name || 'Parcel' }); } }
  $('front').innerHTML = poly ? ATParcel.edges(poly).map(e => `<option value="${e.i}"${e.i === front ? ' selected' : ''}>Edge ${e.i + 1} · ${fmt1(e.len)} m · faces ${dir(e.bearing)}</option>`).join('') : '';
  $('ctxNote').textContent = 'The largest possible building is then shown on the real ground, with the buildings around it from OpenStreetMap.';
  showPar(); render();
}
function setMode(m) {
  mode = m; document.querySelectorAll('#plotMode button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('rectBox').hidden = m !== 'rect'; $('parcelBox').hidden = m !== 'parcel';
  if (m === 'parcel') { pmapInit(); setTimeout(() => pmap.invalidateSize(), 0); }
  render();
}
document.querySelectorAll('#plotMode button').forEach(b => b.onclick = () => setMode(b.dataset.m));
$('front').onchange = () => { front = +$('front').value; render(); };
$('fParcel').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const site = O || ATools.getSite() || { lat: 41, lng: 29 }, b = await ATImport.boundary(f, site); usePar({ name: f.name.replace(/\.\w+$/, ''), rings: b.rings, source: 'file' }); fitPar(); }
  catch (err) { $('pNote').textContent = err.why || 'The file could not be read: ' + err.message; }
  e.target.value = '';
});
// The map: the parcel, and drawing a new one by tapping its corners.
let pmap = null, pLayer = null, draft = [], drawing = false;
function pmapInit() {
  if (pmap) return;
  const s0 = O || ATools.getSite() || { lat: 41.0082, lng: 28.9784 };
  pmap = ATools.baseMap('pmap', [s0.lat, s0.lng], 18); pLayer = L.layerGroup().addTo(pmap);
  ATPlace.mount({ map: pmap, zoom: 18, free: () => !drawing });
  pmap.on('click', e => { if (!drawing) return; draft.push([e.latlng.lat, e.latlng.lng]); showPar(); });
  pmap.on('dblclick', e => { if (drawing) { L.DomEvent.stop(e); finishDraw(); } });
  showPar(); fitPar();
}
function showPar() {
  if (!pLayer) return; pLayer.clearLayers();
  if (PAR && !drawing) PAR.rings.forEach(r => L.polygon(r, { color: '#c8553d', weight: 2, fillOpacity: .12 }).addTo(pLayer));
  if (drawing && draft.length) { L.polyline(draft, { color: '#c8553d', weight: 2, dashArray: '4 4' }).addTo(pLayer); draft.forEach(p => L.circleMarker(p, { radius: 4, color: '#c8553d', fillOpacity: 1 }).addTo(pLayer)); }
}
function fitPar() { if (pmap && PAR) pmap.fitBounds(L.latLngBounds(PAR.rings.flat()), { padding: [20, 20], maxZoom: 19 }); }
function finishDraw() {
  drawing = false; $('pmap').classList.remove('drawing'); $('pDraw').textContent = 'Draw on map'; pmap.doubleClickZoom.enable();
  if (draft.length >= 3) usePar({ name: 'Parcel drawn on the map', rings: [draft.slice()], source: 'drawn' }); else showPar();
  draft = [];
}
$('pDraw').onclick = () => {
  pmapInit();
  if (drawing) return finishDraw();
  drawing = true; draft = []; $('pmap').classList.add('drawing'); $('pDraw').textContent = 'Finish (or double-tap)'; pmap.doubleClickZoom.disable();
  $('pNote').textContent = 'Tap the corners of the parcel one after the other, then press Finish.'; showPar();
};
// The ground and the buildings around (shared data layer and heights), centred on the parcel.
$('ctxLoad').onclick = async () => {
  if (!O) return; const R = 120;
  $('ctxLoad').disabled = true; $('ctxNote').innerHTML = '<span class="spinner"></span>The ground and the buildings are loading…';
  const [T, J, C] = await Promise.allSettled([ATTerrain.load(O, R, { n: 49 }), ATFabric.fetchMasses(O, R), ATData.context(O, R)]);
  const t = T.status === 'fulfilled' ? T.value : null, ground = t ? (x, y) => ATTerrain.at(t, x, y) : () => 0;
  let ms = [];
  if (J.status === 'fulfilled') ms = ATFabric.masses(J.value, O, R, { ground, ghsl: C.value && C.value.ghsl, heritage: C.value && C.value.heritage }).filter(m => !ATParcel.inside(ATParcel.centroid(m.outer), poly));
  const zs = poly.map(([x, y]) => ground(x, y)), zmin = Math.min(...zs), zmax = Math.max(...zs);
  CTX = { T: t, ms, ground, zmin, zmax, R };
  $('ctxNote').textContent = (t ? (zmax - zmin < 1 ? `The ground of the parcel is flat, at ${Math.round(zmin)}–${Math.round(zmax)} m. ` : `The ground of the parcel is at ${Math.round(zmin)}–${Math.round(zmax)} m and falls ${fmt1(zmax - zmin)} m across it. `) : 'The terrain could not be loaded, so the ground is flat. ')
    + (J.status === 'fulfilled' ? `There are ${ms.length} buildings around it. The buildings that stand on the parcel today are left out.` : ATools.errorText(J.reason, 'buildings'));
  $('ctxLoad').disabled = false; render();
};
// Plan of the parcel: the plot, the setback line, the footprint, the street edge, edge lengths and the neighbours.
function drawParcelPlan(r) {
  const P = r.P, xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = 50, S = Math.min((400 - 2 * pad) / (x1 - x0 || 1), (400 - 2 * pad) / (y1 - y0 || 1)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const X = x => (200 + (x - cx) * S).toFixed(1), Y = y => (200 - (y - cy) * S).toFixed(1), ring = rg => 'M' + rg.map(p => X(p[0]) + ' ' + Y(p[1])).join('L') + 'Z';
  let s = `<rect width="400" height="400" fill="#fff"/>`;
  if (CTX) s += `<path d="${CTX.ms.map(m => ring(m.outer)).join('')}" fill="#fff" stroke="#a5a5a2" stroke-width=".6"/>`;
  s += `<path d="${ring(P)}" fill="#fff" stroke="#1b1b19" stroke-width="1.2"/>`;
  s += `<path d="${r.G.B.regions.map(g => ring(g.outer) + g.holes.map(ring).join('')).join('')}" fill="none" stroke="#8a8882" stroke-dasharray="5 4" fill-rule="evenodd"/>`;
  s += `<path d="${r.G.FP.regions.map(g => ring(g.outer) + g.holes.map(ring).join('')).join('')}" fill="#c8553d" fill-opacity=".85" fill-rule="evenodd"/>`;
  const E = ATParcel.edges(P);
  E.forEach(e => {
    const lx = e.mid[0] + e.nx * 9 / S, ly = e.mid[1] + e.ny * 9 / S, f = e.i === front;
    if (f) s += `<line x1="${X(e.a[0])}" y1="${Y(e.a[1])}" x2="${X(e.b[0])}" y2="${Y(e.b[1])}" stroke="#1b1b19" stroke-width="3"/>`
      + `<text x="${X(e.mid[0] + e.nx * 24 / S)}" y="${Y(e.mid[1] + e.ny * 24 / S)}" font-size="9" letter-spacing="2" fill="#8a8882" text-anchor="middle" dominant-baseline="middle">STREET</text>`;
    s += `<text x="${X(lx)}" y="${Y(ly)}" font-size="9.5" fill="#4a4945" text-anchor="middle" dominant-baseline="middle">${fmt1(e.len)}</text>`;
  });
  const c = r.G.FP.regions[0] ? ATParcel.centroid(r.G.FP.regions[0].outer) : null;
  if (c) s += `<text x="${X(c[0])}" y="${(+Y(c[1]) + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="#fff">${Math.round(r.foot)} m²</text>`;
  s += `<g transform="translate(372 30)"><path d="M0 -12L5 6L0 2L-5 6Z" fill="#1b1b19"/><text y="-16" font-size="10" font-weight="600" text-anchor="middle">N</text></g>`;
  const bar = [5, 10, 20, 25, 50, 100].find(b => b * S >= 50) || 100;
  s += `<g transform="translate(20 384)"><rect width="${(bar * S).toFixed(1)}" height="3" fill="#1b1b19"/><text y="-4" font-size="9">0</text><text x="${(bar * S).toFixed(1)}" y="-4" font-size="9" text-anchor="middle">${bar} m</text></g>`;
  $('plan').innerHTML = s;
}
// 3D: the envelope (red), the most the setbacks and the height limit allow (dashed), the neighbours and the ground.
function drawParcelAxo(r) {
  const z0 = CTX ? CTX.zmin : 0, H = r.height, list = [], rr = Math.max(35, 2.2 * Math.max(...r.P.map(p => Math.hypot(p[0], p[1])))), near = p => Math.abs(p[0]) < rr && Math.abs(p[1]) < rr;
  if (CTX) list.push(...CTX.ms.filter(m => near(ATParcel.centroid(m.outer))));
  r.G.FP.regions.forEach(g => H > 0 && list.push({ outer: g.outer, holes: g.holes, z0, z1: z0 + H, color: '#c8553d' }));
  if (r.hmax > 0) r.G.B.regions.forEach(g => list.push({ outer: g.outer, holes: g.holes, z0, z1: z0 + r.hmax, ghost: true }));
  let terrain = null;
  if (CTX && CTX.T) { const T = CTX.T, n = T.n, q = []; const at = (i, j) => [-T.half + i * T.step, -T.half + j * T.step, T.z[j * n + i]]; for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const c = at(i, j); if (near(c) && near(at(i + 1, j + 1))) q.push([c, at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]); } terrain = q; }
  const R = rr;
  // Lot outline on the ground.
  let s = `<rect width="400" height="400" fill="#fff"/>` + ATAxo.svg(list, { R, terrain, siteZ: z0, W: 400, H: 400, pad: 14, marker: false, north: false });
  if (H > 0) s += `<text x="12" y="20" font-size="11" font-weight="600" fill="#1b1b19">${H.toFixed(1)} m · ${r.floors} floors</text>`;
  if (r.hmax > 0) s += `<text x="12" y="36" font-size="10" fill="#c0392b">${TERMS[lang].hmax} ${r.hmax} m (dashed)</text>`;
  $('axo').innerHTML = s;
}
if (PAR) { usePar(PAR, false); setTimeout(() => setMode('parcel'), 0); }

document.querySelectorAll('#lang button').forEach(b => b.onclick = () => {
  lang = b.dataset.l;
  document.querySelectorAll('#lang button').forEach(x => x.classList.toggle('on', x === b));
  render();
});
let rT = 0; document.querySelectorAll('input:not([type=file])').forEach(i => i.addEventListener('input', () => { clearTimeout(rT); rT = setTimeout(render, mode === 'parcel' ? 120 : 0); }));
$('svgPlan').onclick = () => ATools.downloadSvg($('plan'), 'zoning-plan.svg');
$('svgAxo').onclick = () => ATools.downloadSvg($('axo'), 'zoning-massing.svg');
$('print').onclick = () => ATSheet.fromPage({ title: 'Zoning envelope', kicker: 'Zoning', name: 'zoning-sheet', statsRoot: document.querySelector('.zres'),
  sources: 'The rules are the ones typed in. Check the zoning certificate, the plan notes and the local regulation before you design. Made with a_tools.' });
const s = ATools.getSite();
if (s && s.lat > 35.8 && s.lat < 42.2 && s.lng > 25.6 && s.lng < 44.9) $('lang').children[1].click();
render();
