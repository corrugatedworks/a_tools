// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: what every part uses, and the paper. The parts in their order: base, area (the area and the map to choose it
// on), data (OpenStreetMap), numbers, draw (the maps and the sheets), tool (the page).
const $ = id => document.getElementById(id), narrow = () => innerWidth <= 820;
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (x, d = 0) => Number(x).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const TAP = matchMedia('(hover: none)').matches ? ['Tap', 'tap'] : ['Click', 'click']; document.querySelectorAll('.tap').forEach(e => { e.textContent = TAP[0]; });
const low = on => $('um').classList.toggle('tall', !on);   // the panel of a phone: low or tall
// The place chosen in another tool comes with the browser (ATools.getSite); named is the last place that has a name.
const CHOSEN = !!ATools.getSite();
let site = ATools.getSite() || { lat: 41.0082, lng: 28.9784, name: 'İstanbul' }, named = site;
let S = 2000, data = null, tab = 'map', RUNS = 0;

// The page in mm: PAGE.A is the room of the map, all that the title block (and the legend, upright) leaves of the frame.
const PAGE = {};
function setPage(p) {
  const L = ATSheet.layout(p.w, p.h), m = L.m;
  Object.assign(PAGE, { w: p.w, h: p.h, paper: p.paper, orient: p.orient, A: L.portrait ? { x: m, y: m, w: p.w - 2 * m - L.lg, h: p.h - 2 * m - L.tb } : { x: m, y: m, w: p.w - 2 * m - L.tb, h: p.h - 2 * m } });
}
// The metres that the map of a sheet shows around the area. More than 25 km² would be too much to load: a large area then
// gets a narrow edge around it instead of the whole paper.
function paperWindow(a) {
  const [ew, eh] = extentOf(a), W = PAGE.A.w * S / 1000, H = PAGE.A.h * S / 1000; if (W * H <= BIG) return { w: W, h: H };
  const k = Math.sqrt(BIG / (W * H)), cap = (v, e, f) => Math.min(v, Math.max(e * 1.08, f)); let w = cap(W, ew, W * k), h = cap(H, eh, H * k);
  if (w * h > 1.3 * BIG) { w = cap(W, ew, 0); h = cap(H, eh, 0); } return { w, h };
}
function mapBox() { const v = paperWindow(data.area), w = v.w * 1000 / S, h = v.h * 1000 / S, A = PAGE.A; return { x: A.x + (A.w - w) / 2, y: A.y + (A.h - h) / 2, w, h }; }
