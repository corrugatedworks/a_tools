// Site Model: the looks and map colours, 3DBAG buildings, and the plan painted on the ground. The list of parts is in ../app.js.
import './build.js';   // first, so that the parts run in the order of ../app.js
import { $, M, rad, segVal, MS } from './site.js';
import { contours, nodes } from './area.js';
import { contourInterval, tick } from './build.js';
import { repaint, report } from './report.js';
import { clipSquare } from './export.js';
import { msg } from './frame.js';
import { UNDER } from './files.js';

// ---------- Styles ----------
export const STYLE = {
  clay: { bg: '#e9e7e1', ground: '#efece6', cover: { farmland: '#ebe8e0', grass: '#e9e9e1', park: '#e6e7dd', orchard: '#e8e8de', vineyard: '#ebe7df', scrub: '#e6e6dc', wood: '#e3e4d9', wetland: '#e4e8e6', sand: '#f2efe6', sport: '#e8e9df' },
    water: '#cdd8de', waterLine: '#b3c4cd', road: '#faf9f5', roadEdge: '#d6d2c8', path: '#dcd8cf', rail: '#9b978e', contour: 'rgba(70,66,58,0.28)', index: 'rgba(70,66,58,0.55)', build: '#d8d4ca',
    house: '#fbfaf7', tree: '#f4f3ee', conifer: '#efeee8', shrub: '#f1f0ea', base: '#d9d5cc', section: '#3b3934' },
  atlas: { bg: '#e8e6df', ground: '#f0eee6', cover: { farmland: '#ebe5cf', grass: '#e0e6cf', park: '#d4dfc2', orchard: '#d8dfbd', vineyard: '#e3dbc3', scrub: '#d2dbbb', wood: '#c1cfac', wetland: '#d2e0da', sand: '#eee4c9', sport: '#d9e3c4' },
    water: '#b3cad8', waterLine: '#8fb0c6', road: '#ffffff', roadEdge: '#cbc5b7', path: '#cfc8b8', rail: '#8a857a', contour: 'rgba(120,98,60,0.30)', index: 'rgba(120,98,60,0.60)', build: '#cfc9bb',
    house: '#f3f0e9', tree: '#9db08a', conifer: '#7f9a78', shrub: '#b7c39c', base: '#cfcabf', section: '#4a4337' },
  ink: { bg: '#f1f0ec', ground: '#fbfaf7', cover: { farmland: '#fbfaf7', grass: '#fbfaf7', park: '#f4f4f1', orchard: '#f4f4f1', vineyard: '#f4f4f1', scrub: '#f1f1ee', wood: '#ececea', wetland: '#f1f3f3', sand: '#fbfaf7', sport: '#f7f7f4' },
    water: '#e3e7ea', waterLine: '#1b1b19', road: '#ffffff', roadEdge: '#1b1b19', path: '#5c5b57', rail: '#1b1b19', contour: 'rgba(27,27,25,0.35)', index: 'rgba(27,27,25,0.75)', build: '#1b1b19',
    house: '#ffffff', tree: '#ffffff', conifer: '#ffffff', shrub: '#ffffff', base: '#ffffff', section: '#1b1b19' },
};
STYLE.sat = { ...STYLE.atlas, contour: 'rgba(255,255,255,0.35)', index: 'rgba(255,255,255,0.7)', road: 'rgba(255,255,255,0.85)', roadEdge: 'rgba(0,0,0,0.25)', tree: '#56704a', conifer: '#45603f', shrub: '#6f8656', house: '#ebe9e4', base: '#cfcabf' };
// Wood: one colour of timber, everything else a tone of it.
const TIMBER = '#c0935d';
STYLE.wood = { bg: '#efe9df', ground: '#c79a63', cover: Object.fromEntries(Object.keys(STYLE.clay.cover).map(k => [k, TIMBER])), water: '#b2844f', waterLine: '#8a5a25', road: '#dcb987', roadEdge: '#a87b48', path: '#dcb987', rail: '#a87b48', contour: 'rgba(107,71,31,0.4)', index: 'rgba(107,71,31,0.7)', build: '#b98c57',
  house: '#e9c998', tree: '#8c6237', conifer: '#8c6237', shrub: '#8c6237', base: '#a87b48', section: '#6b471f' };
// On the model itself: the satellite picture under Atlas, and thinner lines for the line drawing. Files keep the drawn colours.
const PHOTO = { ...STYLE.atlas, road: 'rgba(255,255,255,0.82)', roadEdge: 'rgba(0,0,0,0)', path: 'rgba(255,255,255,0.55)', contour: 'rgba(255,255,255,0.4)', index: 'rgba(255,255,255,0.7)' };
const LINES = { ...STYLE.ink, bg: '#ffffff', ground: '#ffffff', cover: null, water: '#eef1f3', roadEdge: 'rgba(27,27,25,0.42)', path: 'rgba(27,27,25,0.35)', rail: 'rgba(27,27,25,0.5)', contour: 'rgba(27,27,25,0.25)', index: 'rgba(27,27,25,0.42)', build: '#ffffff', tree: '#ffffff' };
export const sty = () => STYLE[segVal('style')] || STYLE.clay;
let asLight = false;   // a picture for a file is drawn in the light colours
export const setLight = on => { asLight = on; };
export const isDark = () => !asLight && document.documentElement.getAttribute('data-theme') === 'dark', lineLook = () => segVal('style') === 'ink';
export const viewSty = () => lineLook() ? LINES : segVal('style') === 'atlas' ? { ...STYLE.atlas, tree: '#6f8a4c', conifer: '#58733f', shrub: '#8a9f63' } : sty();
// The view behind the model: the style's paper in the light theme, the dark view colour in the dark one.
export const viewBg = () => isDark() ? (lineLook() ? '#1b1c1e' : getComputedStyle(document.documentElement).getPropertyValue('--map-bg').trim() || '#33312d') : viewSty().bg;

// Analysis maps: class breaks and muted ramps; dominant classes stay pale.
export const MAPS = {
  elev: { title: 'Elevation, m', ramp: ['#eef1e6', '#e1e7d2', '#e9e2c7', '#e2d2b3', '#d4bd9f', '#c4a993', '#b19d98'] },
  slope: { title: 'Slope, %', breaks: [5, 10, 15, 25, 35], labels: ['0–5 flat', '5–10 gentle', '10–15 moderate', '15–25 steep', '25–35 very steep', '> 35 extreme'], ramp: ['#f5f2e9', '#e8dfc4', '#dac39a', '#c99f6e', '#b07448', '#85492f'] },
  aspect: { title: 'Aspect (facing)', labels: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'Flat'], ramp: ['#9fb3c8', '#a9c2b7', '#c4cfa4', '#e2cf96', '#ecb98a', '#e2a493', '#c3a2b4', '#a6a8c4', '#f1efe8'] },
  wet: { title: 'Wetness index (TWI)', breaks: [4, 6, 8, 10, 12], labels: ['< 4 dry', '4–6', '6–8', '8–10', '10–12', '> 12 wet'], ramp: ['#f4f1e8', '#e2e7e2', '#c7d8df', '#a3c2d4', '#7aa6c4', '#4f7fa8'] },
  ndvi: { title: 'Vegetation (NDVI)', breaks: [0.1, 0.25, 0.4, 0.55, 0.7], labels: ['< 0.1 bare, built', '0.1–0.25', '0.25–0.4', '0.4–0.55', '0.55–0.7', '> 0.7 dense'], ramp: ['#f1eee6', '#e7e5cf', '#d5dcb4', '#b9cc95', '#94b276', '#6d915a'] },
  hist: { title: 'Water history, % of months', breaks: [10, 50, 90], labels: ['< 10 rare', '10–50 seasonal', '50–90 frequent', '> 90 permanent'], ramp: ['#d9e6ee', '#a9c6da', '#6f9ec0', '#3f6f97'] },
  tri: { title: 'Roughness (TRI), m', breaks: [0.5, 1, 2, 4, 8], labels: ['< 0.5 smooth', '0.5–1', '1–2', '2–4 rugged', '4–8', '> 8 very rugged'], ramp: ['#f5f2e9', '#e9e1cb', '#d9c7a4', '#c4a47c', '#a77f5c', '#7d5a45'] },
  tpi: { title: 'Landform (TPI)', labels: ['Valley floor', 'Lower slope', 'Flat', 'Mid-slope', 'Upper slope', 'Ridge, crest'], ramp: ['#7aa6c4', '#bcd2dc', '#f4f1e8', '#e6dfcc', '#d8bf98', '#b98a5e'] },
  curv: { title: 'Curvature (over 10 m)', breaks: [-2, -0.5, 0.5, 2], labels: ['Crests, strongly convex', 'Convex', 'Straight', 'Concave', 'Hollows, strongly concave'], ramp: ['#b98a5e', '#e1c9a3', '#f4f1e8', '#b9d0db', '#6f9ec0'] },
  flood: { title: 'Height above streams and water (HAND)', breaks: [1, 2, 5, 10], labels: ['< 1 m', '1–2 m', '2–5 m', '5–10 m', '> 10 m, out of reach'], ramp: ['#2f6690', '#5f93ba', '#9cc0d8', '#d5e4ec', null] },
  basins: { title: 'Catchments', ramp: ['#d9c5a0', '#b9cfa6', '#a9c6da', '#e2b9a6', '#c8bcd8', '#e6d79d', '#a7cdc3', '#d8b2c4', '#bfc79a', '#9fb8d6', '#e0c29a', '#b6d3b8'] },
  slr: { title: 'Sea level rise', ramp: ['#2f6690', '#5f93ba', '#9cc0d8'] },
  ndmi: { title: 'Moisture (NDMI)', breaks: [-0.2, 0, 0.2, 0.4], labels: ['< −0.2 dry, bare', '−0.2 to 0', '0 to 0.2', '0.2 to 0.4', '> 0.4 moist canopy'], ramp: ['#efe6d6', '#e6dfcb', '#d3d9c4', '#aac6c0', '#7ba4b1'] },
  ndwi: { title: 'Water (NDWI)', breaks: [-0.4, -0.2, 0, 0.2], labels: ['< −0.4 dense green', '−0.4 to −0.2', '−0.2 to 0 dry ground', '0 to 0.2 wet, shallow', '> 0.2 open water'], ramp: ['#e3e8d8', '#eeede3', '#f1eee8', '#bcd2dc', '#6f9ec0'] },
  ndbi: { title: 'Built-up (NDBI)', breaks: [-0.3, -0.1, 0, 0.1], labels: ['< −0.3 vegetation, water', '−0.3 to −0.1', '−0.1 to 0', '0 to 0.1 built or bare', '> 0.1 roofs, paving, rock'], ramp: ['#eaeee2', '#f3f1ea', '#e9dfd3', '#d8c3ae', '#b99a82'] },
  lc: { title: 'Land cover (Sentinel-2, by rule)', labels: ['Trees', 'Shrubs, maquis', 'Grass, meadow', 'Fields, crops', 'Wetland', 'Bare ground, sand, rock', 'Paved, sealed ground', 'Buildings', 'Water'] },
  leaf: { title: 'Evergreen and deciduous', labels: ['Evergreen trees and maquis', 'Deciduous trees and shrubs', 'Trees, leaf type unclear'], ramp: ['#71906b', '#cdb97c', '#c3cbb3'] },
  sunh: { title: 'Hours of direct sun', breaks: [2, 4, 6, 8, 10], labels: ['< 2 h', '2–4 h', '4–6 h', '6–8 h', '8–10 h', '> 10 h'], ramp: ['#5d6579', '#8e909a', '#bdb8a6', '#e2d29d', '#efbf6a', '#e39a4a'] },
  irr: { title: 'Solar irradiation, clear sky, kWh/m² a day', breaks: [2, 3, 4, 5, 6, 7], labels: ['< 2', '2–3', '3–4', '4–5', '5–6', '6–7', '> 7'], ramp: ['#5d6579', '#878a96', '#b0ad9f', '#d6cb9e', '#ebc77e', '#e8a95a', '#d6823f'] },
  wind: { title: 'Wind exposure (speed against open ground)', breaks: [0.5, 0.75, 0.9, 1.05], labels: ['< 50% sheltered', '50–75%', '75–90%', '90–105% open', '> 105% exposed'], ramp: ['#6f9b88', '#a9c4ae', '#e8ebe0', '#e6c7a4', '#cf8a68'] },
  chm: { title: 'Tree height, m', breaks: [2, 5, 10, 15, 20], labels: ['1–2 m', '2–5 m', '5–10 m', '10–15 m', '15–20 m', '> 20 m'], ramp: ['#e7ead8', '#cdd8b6', '#a9c193', '#86a874', '#628b5a', '#476f47'] },
  wc: { title: 'ESA WorldCover 2021 (via Overture)', labels: ['Trees', 'Shrubland', 'Grassland', 'Cropland', 'Wetland', 'Bare, sparse vegetation', 'Built-up'] },
  change: { title: 'Change since 2017', labels: ['New building or paving', 'Vegetation lost', 'Vegetation gained', 'Became water', 'Water receded'], ramp: ['#b8664a', '#dca97a', '#8fae7a', '#5f93ba', '#cbbd9e'] },
  burn: { title: 'Burn scars', labels: ['Low severity (dNBR 0.10–0.27)', 'Moderate-low (0.27–0.44)', 'Moderate-high (0.44–0.66)', 'High severity (> 0.66)', 'Regrowth (dNBR < −0.25)'], ramp: ['#ecd29f', '#dfa36f', '#c46b46', '#8f3b2c', '#a3c48f'] },
};
// The analysis ramps follow the style: Atlas and Satellite as drawn above; Clay half way to its warm grey, so the
// maps sit quietly on the model; Ink in greys by lightness (with the class order kept).
Object.values(MAPS).forEach(m => { if (m.ramp) m.base = m.ramp.slice(); });
function toneHex(h, style) {
  if (!h || style === 'atlas' || style === 'sat' || style === 'wood') return h;
  const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), L = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const out = style === 'ink' ? c.map(() => Math.round(L * 0.92 + 18)) : c.map((v, i) => Math.round(v * 0.55 + [233, 229, 220][i] * 0.2 + L * 0.25));
  return '#' + out.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}
export function styleRamps(style = segVal('style')) { Object.values(MAPS).forEach(m => { if (m.base) m.ramp = m.base.map(h => toneHex(h, style)); }); }
// Land cover colours per style: soft and close to the ground colour, the woods and water a little stronger.
export const LC_RAMP = {
  atlas: ['#93ab82', '#b7c299', '#d5ddb6', '#e8dfb5', '#aac8c1', '#ebe2cf', '#d2cec7', '#a29b91', '#a9c5d7'],
  clay: ['#cfccbf', '#dad7cb', '#e4e2d8', '#ece7d9', '#d5dbd8', '#f1ece2', '#dedad3', '#c3bdb3', '#cdd8de'],
  ink: ['#a2a29e', '#bdbdb9', '#d9d9d5', '#ebebe7', '#cdd3d5', '#f6f6f2', '#c8c8c4', '#5c5b57', '#e0e6e9'],
};
LC_RAMP.sat = LC_RAMP.atlas;
export const lcRamp = () => LC_RAMP[segVal('style')] || LC_RAMP.atlas;
// Maps on the Sentinel-2 grid (row 0 north): colour per cell, class per cell (for the legend) and the class labels.
// Returns null when the data is missing; { loading } while a scene is still being read.
export function gridMap(kind) {
  if (kind === 'sunh' || kind === 'irr' || kind === 'wind') {
    const r = swMap(kind); if (!r || r.loading || r.error) return r || null;
    const m = MAPS[kind]; return { n: r.n, cls: q => classOf(r.v[q], m.breaks), ramp: m.ramp, labels: m.labels, val: r.v, res: r };
  }
  if (kind === 'chm') { const c = M.chm; if (!c) return null; const m = MAPS.chm; return { n: c.n, cls: q => (isNaN(c.h[q]) || c.h[q] < 1 ? -1 : classOf(c.h[q], m.breaks)), ramp: m.ramp, labels: m.labels, val: c.h }; }
  const s = M.s2; if (!s) return null;
  const ix = (arr, m) => q => { const v = arr[q]; return isNaN(v) ? -1 : classOf(v, m.breaks); };
  if (['ndvi', 'ndmi', 'ndwi', 'ndbi'].includes(kind)) { const m = MAPS[kind]; return { n: s.n, cls: ix(s[kind], m), ramp: m.ramp, labels: m.labels }; }
  if (kind === 'lc') { if (!M.lc) return null; const c = M.lc.cls; return { n: M.lc.n, cls: q => c[q] - 1, ramp: lcRamp(), labels: MAPS.lc.labels }; }
  if (kind === 'leaf') { if (!M.lc) return null; const c = M.lc.cls, l = M.lc.leaf; return { n: M.lc.n, cls: q => (c[q] === 1 || c[q] === 2 ? (l[q] ? l[q] - 1 : 2) : -1), ramp: MAPS.leaf.ramp, labels: MAPS.leaf.labels, none: !M.s2w }; }
  if (kind === 'wc') { const w = wcGrid(); if (!w) return null; return { n: w.n, cls: q => w.cls[q] - 1, ramp: lcRamp().slice(0, 7), labels: MAPS.wc.labels, wc: w }; }
  if (kind === 'change' || kind === 'burn') {
    const r = M.extra[kind]; if (!r || r.loading) return { loading: true };
    if (r.error) return { error: r.error };
    const m = MAPS[kind]; return { n: r.n, cls: q => r.cls[q] - 1, ramp: m.ramp, labels: m.labels, res: r };
  }
  return null;
}
export const GRID_KINDS = ['ndvi', 'ndmi', 'ndwi', 'ndbi', 'lc', 'leaf', 'chm', 'wc', 'change', 'burn', 'sunh', 'irr', 'wind'];
// ESA WorldCover (Overture's land_cover polygons) on the land cover grid, and how often it agrees with ours.
const WC_CODE = { forest: 1, shrub: 2, grass: 3, crop: 4, wetland: 5, mangrove: 5, barren: 6, moss: 6, snow: 6, urban: 7 };
export function wcGrid() {
  if (M.cache.wc !== undefined) return M.cache.wc;
  if (!M.lc || !M.worldcover || !M.worldcover.length) return (M.cache.wc = null);
  const n = M.lc.n, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }), Lc = ATUtm.local(M.site), k = n / (2 * M.half);
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  M.worldcover.forEach(pg => {
    const v = WC_CODE[pg.cls]; if (!v) return;
    g.beginPath(); [pg.outer, ...pg.holes].forEach(r => { r.forEach(([lng, lat], i) => { const [x, y] = Lc.xy(lat, lng), X = (x + M.half) * k, Y = (M.half - y) * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); });
    g.fillStyle = `rgb(${v * 20},0,0)`; g.fill('evenodd');
  });
  const d = g.getImageData(0, 0, n, n).data, cls = new Uint8Array(n * n), conf = {};
  let both = 0, agree = 0;
  for (let q = 0; q < n * n; q++) {
    const v = d[4 * q]; cls[q] = v % 20 ? 0 : v / 20;
    const ours = M.lc.cls[q] === 8 ? 7 : M.lc.cls[q];
    if (!cls[q] || !ours || ours === 9) continue;
    both++; if (ours === cls[q]) agree++; else { const key = ours + '>' + cls[q]; conf[key] = (conf[key] || 0) + 1; }
  }
  const top = Object.entries(conf).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([key, v]) => { const [a, b] = key.split('>').map(Number); return `${MAPS.lc.labels[a - 1].toLowerCase()} here, ${MAPS.wc.labels[b - 1].toLowerCase()} there (${Math.round(100 * v / both)}%)`; });
  return (M.cache.wc = { n, cls, agree: both ? agree / both : 0, both, top });
}
// Sun and wind maps on a surface model (ground, buildings, tree crowns), per season; the sun ones are traced in the
// background the first time they are asked for.
function swSurface() { return M.sw.S || (M.sw.S = ATSunWind.surface({ T: M.T, buildings: M.buildings, trees: M.trees, n: Math.min(200, Math.ceil(MS() / 5)) })); }
function swMap(kind) {
  const season = $('season').value, key = kind + ':' + season;
  if (M.sw[key]) return M.sw[key];
  if (kind === 'wind') {
    if (!M.wind) return { error: 'The wind record (ERA5 via Open-Meteo) could not be loaded. Build again to retry.' };
    const S = swSurface(), R = ATSunWind.rose(M.wind.hours, ATSunWind.seasonMonths(season, M.site.lat));
    return (M.sw[key] = { n: S.n, v: ATSunWind.exposure(S, R, { reach: Math.min(400, Math.max(150, MS() / 4)) }), rose: R, season });
  }
  const m0 = M; m0.sw[key] = { loading: true, msg: 'Tracing the sun over the ground, buildings and trees…' };
  setTimeout(async () => {
    try {
      const S = swSurface(), r = await ATSunWind.sun(S, m0.site.lat, m0.site.lng, ATSunWind.seasonDays(season, new Date().getFullYear(), m0.site.lat), { tz: ATSun.guessTz(m0.site.lat, m0.site.lng), stepMin: MS() > 2000 ? 30 : 20, onStep: tick });
      m0.sw['sunh:' + season] = { n: S.n, v: r.hours, season }; m0.sw['irr:' + season] = { n: S.n, v: r.kwh, season };
    } catch (e) { console.error(e); m0.sw[key] = { error: 'The sun could not be traced: ' + e.message }; }
    if (M === m0) repaint();
  }, 30);
  return m0.sw[key];
}
// Change and burn maps need more scenes: read them the first time the map is chosen.
export function ensureExtra(kind) {
  if (!M || !M.s2 || (kind !== 'change' && kind !== 'burn') || M.extra[kind]) return;
  const m0 = M, s = M.s2, d = new Date(s.date), opt = { rgb: false, near: d, tries: 3 };
  m0.extra[kind] = { loading: true };
  const job = kind === 'change'
    ? ATSentinel.load(m0.site, m0.half, { ...opt, from: new Date('2017-05-01'), to: new Date('2017-10-15'), bands: ['red', 'nir', 'green', 'swir16'] })
      .catch(() => ATSentinel.load(m0.site, m0.half, { ...opt, from: new Date('2018-05-01'), to: new Date('2018-10-15'), bands: ['red', 'nir', 'green', 'swir16'] }))
      .then(old => ({ ...ATCover.change(old, s, m0.cover), scene: old }))
    : ATSentinel.load(m0.site, m0.half, { ...opt, from: new Date(d - 790 * 864e5), to: new Date(d - 300 * 864e5), bands: ['nir', 'swir22', 'red'] })
      .then(pre => ({ ...ATCover.burn(pre, s, m0.cover), scene: pre }), () => ATCover.burn(null, s, m0.cover));
  job.then(r => { m0.extra[kind] = r; }, e => { m0.extra[kind] = { error: e.why || 'The earlier scene could not be read.' }; }).then(() => { if (M === m0) repaint(); });
}
// IPCC AR6 WGI Table 9.9: global mean sea level rise against 1995–2014, metres.
export const SLR = {
  2050: [['SSP1-2.6, median', 0.19], ['SSP2-4.5, median', 0.20], ['SSP5-8.5, upper likely', 0.29]],
  2100: [['SSP1-2.6, median', 0.44], ['SSP2-4.5, median', 0.56], ['SSP5-8.5, upper likely', 1.01]],
};
export const slrLevels = (sel = $('slrSel').value) => SLR[sel] ? SLR[sel].map(([name, rise]) => ({ name, rise, year: +sel })) : [{ name: 'Raised sea', rise: +sel.slice(1), year: '' }];
// Flooded land by level for the chosen scenario: 0 dry, 1 flooded at the lowest level, 2 at the next, ...
export function slrClasses(sel = $('slrSel').value) {
  if (!M.sea) return null;
  const key = 'slr' + sel; if (M.cache[key]) return M.cache[key];
  const lv = slrLevels(sel), cls = new Uint8Array(M.T0.z.length), area = [], ins = nodes(M.T0.n, M.half);
  lv.forEach((l, q) => { const f = ATTerrain.inundate(M.T0, M.sea, l.rise); let c = 0; for (let k = 0; k < f.length; k++) if (f[k]) { if (!ins || ins[k]) c++; if (!cls[k]) cls[k] = q + 1; } area.push(c * M.T0.step ** 2); });
  return (M.cache[key] = { cls, levels: lv, area });
}
export const tpiClass = k => { const t = M.A.tpi[k] / (M.A.tpiSd || 1); return t <= -1 ? 0 : t <= -0.5 ? 1 : t < 0.5 ? (M.A.slope[k] < 5 ? 2 : 3) : t < 1 ? 4 : 5; };
export const classOf = (v, b) => { let k = 0; while (k < b.length && v >= b[k]) k++; return k; };
export function elevBreaks() { const T = M.T, c = 7, s = (T.max - T.min) / c; return [...Array(c - 1)].map((_, k) => T.min + s * (k + 1)); }
// Colour of the analysis map at grid node k (or null).
export function mapColor(kind) {
  const T = M.T, A = M.A;
  if (kind === 'elev') { const b = elevBreaks(); return k => MAPS.elev.ramp[classOf(T.z[k], b)]; }
  if (kind === 'slope') return k => MAPS.slope.ramp[classOf(Math.tan(A.slope[k] * rad) * 100, MAPS.slope.breaks)];
  if (kind === 'aspect') return k => MAPS.aspect.ramp[A.aspect[k] < 0 || Math.tan(A.slope[k] * rad) < 0.03 ? 8 : Math.round(A.aspect[k] / 45) % 8];
  if (kind === 'wet') return k => MAPS.wet.ramp[classOf(A.twi[k], MAPS.wet.breaks)];
  if (kind === 'tri') return k => MAPS.tri.ramp[classOf(A.tri[k], MAPS.tri.breaks)];
  if (kind === 'tpi') return k => MAPS.tpi.ramp[tpiClass(k)];
  if (kind === 'curv') return k => MAPS.curv.ramp[classOf(A.curv[k], MAPS.curv.breaks)];
  if (kind === 'flood') return k => ((M.sea && M.sea[k]) || isNaN(A.hand[k]) ? null : MAPS.flood.ramp[classOf(A.hand[k], MAPS.flood.breaks)]);
  if (kind === 'basins') return k => (A.basin[k] > 0 ? MAPS.basins.ramp[(A.basin[k] - 1) % MAPS.basins.ramp.length] : null);
  if (kind === 'slr') { const r = slrClasses(); if (!r) return () => null; const ramp = r.levels.length > 1 ? MAPS.slr.ramp : [MAPS.slr.ramp[1]]; return k => (r.cls[k] ? ramp[r.cls[k] - 1] : null); }
  return null;
}

// ---------- National LoD2 buildings ----------
// 3DBAG buildings take the place of the mapped buildings whose middle lies in their footprint. Inside the square they
// keep their roof shapes (triangles with heights above their ground, set on the model's ground at the footprint's middle
// height, the foot of the walls down to its lowest ground); those crossing the edge are cut to it as plain blocks.
export function mergeLod2(buildings, LB, T, half) {
  const at = (x, y) => ATTerrain.at(T, x, y), inSq = r => r.every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half);
  const bag = [];
  LB.buildings.forEach(b => {
    const whole = inSq(b.outer), outer = whole ? b.outer : clipSquare(b.outer, half);
    if (outer.length < 3 || Math.abs(ATTerrain.signedArea(outer)) < 2) return;
    const gs = outer.map(([x, y]) => at(x, y)), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2, h = Math.max(1, b.top - b.ground);
    bag.push({ gid: 'nl' + b.id, outer, holes: whole ? b.holes : [], z0, zm, z1: zm + h, height: h, known: false, est: '3dbag', tags: { building: 'yes', 'ref:bag:id': b.id },
      landmark: null, use: null, band: null, bag: { id: b.id, roof: b.roof, year: b.year }, lod2: whole ? { tris: b.tris, h } : null });
  });
  const C = 60, grid = new Map(), key = (i, j) => i + ',' + j;
  bag.forEach((b, k) => { const xs = b.outer.map(p => p[0]), ys = b.outer.map(p => p[1]);
    for (let i = Math.floor(Math.min(...xs) / C); i <= Math.floor(Math.max(...xs) / C); i++) for (let j = Math.floor(Math.min(...ys) / C); j <= Math.floor(Math.max(...ys) / C); j++) { const q = key(i, j); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(k); } });
  const covered = m => { if (m.wall || m.bridge) return false; const c = [m.outer.reduce((s, p) => s + p[0], 0) / m.outer.length, m.outer.reduce((s, p) => s + p[1], 0) / m.outer.length];
    return (grid.get(key(Math.floor(c[0] / C), Math.floor(c[1] / C))) || []).some(k => ATTerrain.inside(c, bag[k].outer)); };
  const kept = buildings.filter(m => !covered(m));
  return { buildings: kept.concat(bag), n: bag.filter(b => b.lod2).length, all: bag.length, replaced: buildings.length - kept.length };
}
// The roof-shape triangles of a LoD2 building at the heights given (foot of the walls, ground at the middle); an edited
// height stretches the shape.
export function lodTris(b, low, base) {
  const k = (b.z1 - b.zm) / b.lod2.h;
  return b.lod2.tris.map(t => t.map(([x, y, dz]) => [x, y, dz < 0.05 ? low : base + dz * k]));
}

// ---------- Plan painting (texture for the 3D ground and the plan PNG) ----------
// view: for the model on the screen (the satellite picture under Atlas, the fine lines of the line drawing).
export function paint(px, { trees = false, buildings = true, view = false } = {}) {
  const kind = $('mapOn').value, style = segVal('style'), under = kind && style !== 'sat' ? +$('under').value / 100 : 0;
  const photo = view && style === 'atlas' && !kind ? satImage('satlas', false) : under ? satImage('satlas') : null;
  const st = view && lineLook() ? LINES : photo && !kind ? PHOTO : sty(), half = M.half, k = px / (2 * half), T = M.T, A = M.A;
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d');
  const X = x => (x + half) * k, Y = y => (half - y) * k;
  const path = (r) => { r.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); };
  const poly = (pg, fill) => { g.beginPath(); [pg.outer, ...(pg.holes || [])].forEach(r => { path(r); g.closePath(); }); g.fillStyle = fill; g.fill('evenodd'); };
  g.fillStyle = st.ground; g.fillRect(0, 0, px, px); if (style === 'wood') grain(g, px);
  const L = M.lay;
  // Base: satellite image, analysis map or land cover.
  const grid = (fn, n, cell, flipY) => {   // draw an n × n colour grid; flipY: rows from the south
    const cv = document.createElement('canvas'); cv.width = cv.height = n; const cg = cv.getContext('2d'), im = cg.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const col = fn(i, flipY ? n - 1 - j : j); if (!col) continue; const q = 4 * (j * n + i); im.data[q] = col[0]; im.data[q + 1] = col[1]; im.data[q + 2] = col[2]; im.data[q + 3] = col[3] == null ? 255 : col[3]; }
    cg.putImageData(im, 0, 0); g.imageSmoothingEnabled = cell; g.drawImage(cv, 0, 0, px, px);
  };
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const sat = style === 'sat' ? satImage() : photo;
  if (sat) { const s = sat; grid((i, j) => { const q = 4 * (j * s.n + i); return [s.rgb[q], s.rgb[q + 1], s.rgb[q + 2], s.rgb[q + 3]]; }, s.n, true); }
  else if (st.cover && style !== 'wood') {
    ATLand.paintOrder(L.cover).forEach(p => poly(p, st.cover[p.cls]));
  }
  const mc = mapColor(kind);
  if (mc) { const cache = {}, a = (under ? 255 : ['basins', 'slr', 'flood'].includes(kind) ? 200 : 235) * (1 - under); grid((i, j) => { const col = mc(j * T.n + i); return col ? cache[col] || (cache[col] = [...hex(col), a]) : null; }, T.n, true, true); }
  const gm = GRID_KINDS.includes(kind) ? gridMap(kind) : null;
  if (gm && gm.cls) { const cache = {}, a = (under ? 255 : kind === 'change' || kind === 'burn' ? 215 : 235) * (1 - under); grid((i, j) => { const c = gm.cls(j * gm.n + i), col = c >= 0 ? gm.ramp[c] : null; return col ? cache[col] || (cache[col] = [...hex(col), a]) : null; }, gm.n, true, false); }
  if ($('sShade').checked) {
    g.globalCompositeOperation = 'multiply';
    grid((i, j) => { const v = Math.round(255 * Math.min(1, 0.55 + 0.5 * A.shade[j * T.n + i])); return [v, v, v, 255]; }, T.n, true, true);
    g.globalCompositeOperation = 'source-over';
  }
  // Your underlay plan, with its opacity, centre, width and turn.
  if (UNDER) { const u = UNDER, w = +$('undW').value * k, h = w * u.h / u.w; g.save(); g.globalAlpha = +$('undOp').value; g.translate(X(+$('undX').value), Y(+$('undY').value)); g.rotate(-(+$('undR').value) * rad); g.drawImage(u.canvas, -w / 2, -h / 2, w, h); g.restore(); }
  // Water.
  if ($('sWater').checked) {
    if (photo) g.globalAlpha = 0.45;   // the picture shows the water too
    L.sea.forEach(p => poly(p, st.water)); L.water.forEach(p => poly(p, st.water)); g.globalAlpha = 1;
    if (kind === 'hist' && M.hist) { const h = M.hist, m = MAPS.hist; grid((i, j) => { const v = h.occ[j * h.size + i]; return v ? [...hex(m.ramp[classOf(v, m.breaks)]), 230 * (1 - under)] : null; }, h.size, false); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    L.waterways.filter(w => !w.tunnel).forEach(w => { g.beginPath(); path(w.pts); g.strokeStyle = st.water; g.lineWidth = Math.max(1, w.width * k); g.stroke(); if (style === 'ink') { g.strokeStyle = st.waterLine; g.lineWidth = 1; g.stroke(); } });
    if (style === 'ink') { g.strokeStyle = st.waterLine; g.lineWidth = 1.2; L.coast.forEach(cl => { g.beginPath(); path(cl); g.stroke(); }); }
  }
  // Flow lines from the terrain analysis.
  if ($('sFlow').checked) {
    g.strokeStyle = style === 'sat' ? 'rgba(170,215,255,0.9)' : '#5f8fb5'; g.lineCap = 'round'; g.lineJoin = 'round';
    A.streams.forEach(s => { g.beginPath(); path(s.pts); g.lineWidth = Math.max(1, Math.log10(s.area / 1e4 + 1) * 3 * px / 2048); g.stroke(); });
  }
  // Contours.
  const ci = contourInterval();
  if (ci > 0) {
    const lines = contours(T, ci); M.contours = lines;
    lines.forEach(l => { const idx = Math.abs(l.z / (ci * 5) - Math.round(l.z / (ci * 5))) < 1e-6; g.beginPath(); path(l.pts); g.strokeStyle = idx ? st.index : st.contour; g.lineWidth = (idx ? 1.6 : 0.9) * (st === LINES ? 0.7 : 1) * Math.max(1, px / 3000); g.stroke(); });
  } else M.contours = [];
  // Roads and rails.
  if ($('sRoads').checked) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    const rs = L.roads.filter(r => !r.tunnel && !r.area).sort((a, b) => a.width - b.width);
    const edge = Math.max(1, 1.2 * px / 4096 * 2);
    rs.forEach(r => { g.beginPath(); path(r.pts); g.strokeStyle = r.car ? st.roadEdge : st.path; g.lineWidth = !r.car && st === LINES ? Math.max(1, 0.25 * k) : Math.max(r.car ? 1.6 : 0.8, r.width * k + (r.car ? 2 * edge : 0)); if (!r.car) g.setLineDash([Math.max(2, 3 * px / 4096 * 2), Math.max(2, 2 * px / 4096 * 2)]); g.stroke(); g.setLineDash([]); });
    rs.filter(r => r.car).forEach(r => { g.beginPath(); path(r.pts); g.strokeStyle = st.road; g.lineWidth = Math.max(1, r.width * k); g.stroke(); });
    L.rails.filter(r => !r.tunnel).forEach(r => { g.beginPath(); path(r.pts); g.strokeStyle = st.rail; g.lineWidth = Math.max(1, 1.4 * k + 0.5); g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]); });
  }
  // Metro lines under the ground (dashed), when switched on.
  if ($('sMetro').checked && L.metro) { g.lineCap = 'butt'; g.lineJoin = 'round'; g.strokeStyle = style === 'sat' ? '#ffd27a' : '#b2371a'; g.lineWidth = Math.max(2, 4 * px / 2048); g.setLineDash([12 * px / 2048 + 2, 7 * px / 2048 + 2]); L.metro.forEach(r => { g.beginPath(); path(r.pts); g.stroke(); }); g.setLineDash([]); }
  // Built-up land without a building outline, as the satellite data sees it (10 m cells).
  if ($('sGap').checked && M.outlineCover) { g.fillStyle = 'rgba(214,84,30,0.55)'; const s10 = 10 * k + 0.6; M.outlineCover.gap.forEach(c => g.fillRect(X(c.x - 5), Y(c.y + 5) - 0.3, s10, s10)); }
  if (buildings && $('sBuild').checked) M.buildings.forEach(b => !b.bridge && poly(b, st.build));
  if (M.parcel) { g.save(); g.strokeStyle = '#c8553d'; g.lineWidth = Math.max(2, 3 * px / 2048); g.setLineDash([10 * px / 2048, 6 * px / 2048]); g.lineJoin = 'round'; M.parcel.rings.forEach(r => { g.beginPath(); path(r); if (r.closed) g.closePath(); g.stroke(); }); g.restore(); }
  if (trees && $('sTrees').checked) { g.fillStyle = style === 'ink' ? 'rgba(27,27,25,0.12)' : 'rgba(80,100,60,0.35)'; M.trees.forEach(t => { g.beginPath(); g.arc(X(t.x), Y(t.y), Math.max(0.8, t.r * k), 0, 7); g.fill(); }); }
  if (st === LINES && isDark()) { g.globalCompositeOperation = 'difference'; g.fillStyle = '#e4e3e1'; g.fillRect(0, 0, px, px); g.globalCompositeOperation = 'source-over'; }   // light lines on dark
  return c;
}

// The grain of the wood model: long soft lines along the board.
function grain(g, W) {
  for (let i = 0; i < 260; i++) { const y = (i * 61.7 % 260) / 260 * W; g.strokeStyle = i % 3 ? 'rgba(138,90,37,0.08)' : 'rgba(255,242,214,0.11)'; g.lineWidth = (1 + i % 4) * W / 2048; g.beginPath(); for (let x = 0; x <= W; x += W / 24) g.lineTo(x, y + Math.sin(x / W * 5 + i) * W / 260); g.stroke(); }
}
const noPic = (name, e) => msg(`${name} could not be loaded.`, (e.why ? e.why + ' ' : '') + 'The picture of 10 m is shown instead, where there is one.', { warn: 1, id: 'nopic' });
// Satellite image for the Satellite style: the Sentinel-2 scene, or the EOX cloudless 2016 mosaic (read on first use).
// coarse: take the 10 m picture while the sharper one is missing.
function satImage(src = $('satSrc').value, coarse = true) {
  if (src === 'oam') {
    if (M.oam && M.oam.rgb) return M.oam;
    if (!M.oam) { const m0 = M; m0.oam = { loading: true }; $('status').textContent = 'Looking for an open drone or aerial image on OpenAerialMap…';
      ATOpen.aerial(m0.site, m0.half, { px: MS() <= 1000 ? 2048 : 1536 }).then(r => { m0.oam = r; $('status').textContent = `Aerial image: ${r.credit}.`; }, e => { m0.oam = { error: e.why }; $('status').textContent = (e.why || 'OpenAerialMap could not be reached from this browser.') + ' Showing Sentinel-2 instead.'; noPic('An aerial picture', e); }).then(() => { if (M === m0) { repaint(); report(); } }); }
  }
  if (src === 'satlas') {
    if (M.satlas && M.satlas.rgb) return M.satlas;
    if (!M.satlas) { const m0 = M; m0.satlas = { loading: true }; $('status').textContent = 'Loading the Satlas 2.5 m image…';
      ATSentinel.satlas(m0.site, m0.half, { n: Math.min(2048, Math.max(512, Math.round(MS() / 2))) }).then(r => { m0.satlas = r; $('status').textContent = 'Satlas 2023: Sentinel-2 sharpened by AI to about 2.5 m. Small details can be invented; check on site.'; }, e => { m0.satlas = { error: e.why }; $('status').textContent = (e.why || 'The Satlas image could not be loaded.') + ' Showing Sentinel-2 instead.'; if (coarse) noPic('The satellite picture of 2.5 m', e); else msg('The satellite picture could not be loaded.', 'Atlas shows its map colours instead.', { warn: 1, id: 'nopic' }); }).then(() => { if (M === m0) { repaint(); report(); } }); }
  }
  if (src === 'eox') {
    if (M.eox && M.eox.rgb) return M.eox;
    if (!M.eox) { const m0 = M; m0.eox = { loading: true }; ATSentinel.cloudless(m0.site, m0.half, { n: Math.min(1024, Math.max(256, Math.round(MS() / 4))) }).then(r => { m0.eox = r; }, e => { m0.eox = { error: e.why }; $('status').textContent = e.why || 'The EOX image could not be loaded.'; noPic('The satellite picture of 2016', e); }).then(() => { if (M === m0) repaint(); }); }
  }
  return coarse && M.s2 && M.s2.rgb ? M.s2 : null;
}

// Credit of the bare-ground models the ground came from ('' for the surface tiles, credited as before).
export function demCredit() {
  const s = M ? M.T.src : '';
  return [/GEM-15/.test(s) ? 'GEM-15 DTM (CC BY 4.0, this dataset is produced by Google)' : '', /GEDTM30/.test(s) ? 'GEDTM30 v1.2 (OpenGeoHub, CC BY 4.0)' : ''].filter(Boolean).join(', ');
}
// Credit line of the image under the ground layer, when one is shown ('' otherwise).
export function imgCredit() {
  const under = $('mapOn').value && +$('under').value > 0; if (!M || (segVal('style') !== 'sat' && !under)) return '';
  const s = segVal('style') === 'sat' ? satImage() : satImage('satlas');
  return !s ? '' : s === M.satlas ? ATSentinel.satlasCredit : s === M.eox ? ATSentinel.eoxCredit : s === M.oam ? M.oam.credit : ATSentinel.credit + (M.s2 && M.s2.date ? ', ' + M.s2.date : '');
}
