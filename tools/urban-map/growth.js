// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: the growth of the settlement around the area. World Settlement Footprint Evolution (DLR, CC BY 4.0) gives for
// squares of about 30 m the year, from 1985 to 2015, in which a satellite first saw a settlement there. Loaded when the sheet is
// opened, because it reaches further than the area.

// ---------- The data ----------
const GROW_WMS = 'https://geoservice.dlr.de/eoc/land/wms', GROW_PX = 0.00026949458523585647;   // the width of a square of the data, in degrees
// The server gives a picture with one colour for each year from 1985 on; white is no settlement by 2015. Checked against the
// original files: every colour stands for one year only.
const GROW_C = 'd50000 dd2200 e54500 ee6700 f68a00 ffad00 ecbd00 d9cd00 c6de00 b3ee00 a1ff00 80f200 60e500 40d800 20cb00 00be00 00b923 00b546 00b069 00ac8c 00a8af 008ab8 006cc1 004eca 0030d3 0012dd 190ecd 3232bd 4b07ad 64039d 7e008e'.split(' ').map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)));
const GROW_Y = 1985, GROW_TO = [1985, 1995, 2005, 2015];   // the last year of each of the four groups on the map
const growName = i => (i ? `${GROW_TO[i - 1] + 1}–${GROW_TO[i]}` : '1985 or before');
let grown = null, GROWS = 0;
// Half the side of the map: 3 km, or more when the area itself is larger.
const growFar = () => Math.max(3000, Math.ceil(Math.max(...extentOf(data.area)) * 0.55 / 500) * 500);
const growReady = () => !!grown && grown.o === data.o && grown.R >= growFar();

// The years in a grid: { w, h, y: 0 or the year counted from 1 (1985), x0, y0: its north-west corner in metres, dx, dy }.
async function growYears(o, R) {
  if (o.lat < -59.9 || o.lat > 77.9) throw Object.assign(new Error('growth: outside the map'), { why: 'The map of the growth ends at 60° south and 78° north.' });
  const [mx, my] = ATUtm.mpd(o.lat), w = Math.ceil(2 * R / (GROW_PX * mx)), h = Math.ceil(2 * R / (GROW_PX * my)), W = w * GROW_PX / 2, H = h * GROW_PX / 2;
  const url = GROW_WMS + '?' + new URLSearchParams({ service: 'WMS', version: '1.1.1', request: 'GetMap', layers: 'WSF_Evolution', styles: '', srs: 'EPSG:4326', format: 'image/png', width: w, height: h, bbox: [o.lng - W, o.lat - H, o.lng + W, o.lat + H].map(v => v.toFixed(7)).join(',') });
  const get = async () => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
    try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok || !/^image\/png/.test(r.headers.get('content-type') || '')) throw Object.assign(new Error('growth ' + r.status), { why: 'The server of the growth map does not answer now. Please try again in a few minutes.' }); return await r.blob(); } finally { clearTimeout(t); }
  };
  const blob = await get().catch(() => new Promise(r => setTimeout(r, 2000)).then(get));   // the server sometimes fails for a moment
  const img = await createImageBitmap(blob, { colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, w, h); const px = g.getImageData(0, 0, w, h).data, y = new Uint8Array(w * h), seen = new Map(); let odd = 0;
  // The nearest colour, because some browsers change the pixels a page reads by a step or two.
  for (let i = 0; i < y.length; i++) {
    const r = px[4 * i], gr = px[4 * i + 1], b = px[4 * i + 2], key = r << 16 | gr << 8 | b; let v = seen.get(key);
    if (v == null) { let best = (255 - r) ** 2 + (255 - gr) ** 2 + (255 - b) ** 2; v = 0; GROW_C.forEach((q, k) => { const d = (q[0] - r) ** 2 + (q[1] - gr) ** 2 + (q[2] - b) ** 2; if (d < best) { best = d; v = k + 1; } }); if (best > 150) v = 255; seen.set(key, v); }
    if (v === 255 && px[4 * i + 3] > 0) odd++; y[i] = v === 255 ? 0 : v;
  }
  if (odd > y.length * 0.01) throw Object.assign(new Error('growth: colours'), { why: 'The server of the growth map changed its colours, so the years cannot be read.' });
  return { w, h, y, dx: GROW_PX * mx, dy: GROW_PX * my, x0: -W * mx, y0: H * my };
}
// The main streets, the railways and the water, to find one's way on the map.
function growQuery(o, H) {
  const [mx, my] = ATUtm.mpd(o.lat), bb = [o.lat - H / my, o.lng - H / mx, o.lat + H / my, o.lng + H / mx].map(x => x.toFixed(6)).join(',');
  return `[out:json][timeout:90][bbox:${bb}];
    (way["highway"~"^(motorway|trunk|primary|secondary)(_link)?$"];way["railway"~"^(rail|light_rail|narrow_gauge)$"]["service"!~"."];way["natural"="coastline"];nwr["natural"="water"];nwr["waterway"="riverbank"];); out geom;`;
}
// Loads what the sheet needs. True when it is there; false when it was stopped or did not come (then a sentence says so).
async function getGrowth() {
  const o = data.o, R = growFar(), run0 = ++GROWS;
  try {
    return await ATools.busyWhile('Reading the growth', async b => {
      let off = false; b.stop(() => { off = true; });
      const [Y, j] = await Promise.all([growYears(o, R), within(ATools.overpass(growQuery(o, R), 60000), 60000)]);
      if (off || run0 !== GROWS || !data || data.o !== o) return false;
      const D = await build(j || { elements: [] }, o, 2 * R, 2 * R, { t: 'square', s: 2 * R }, null, null, b.tell); if (off) return false;
      grown = { o, R, Y, D, bare: !j, fallback: j && j.fallback, day: new Date().toISOString().slice(0, 10), loops: GROW_TO.map((to, i) => outlines(Y, v => v > 0 && v + GROW_Y - 1 <= to && (!i || v + GROW_Y - 1 > GROW_TO[i - 1]))) }; return true;
    });
  } catch (e) { if (!e.stopped) { console.warn(e); ATools.toast(ATools.errorText(e, 'the growth of the settlement')); } return false; }
}

// The outlines of the squares for which test(value) is true, in metres: outer ones counter-clockwise, holes clockwise. Squares that
// touch only at a corner stay apart.
function outlines(Y, test) {
  const { w, h, y } = Y, on = (c, r) => c >= 0 && r >= 0 && c < w && r < h && test(y[r * w + c]), V = w + 1, out = new Uint8Array(V * (h + 1)), done = new Uint8Array(out.length), step = [1, -V, -1, V], loops = [];
  // Every side with nothing beyond it is an edge with the square on its left: 0 east, 1 north, 2 west, 3 south.
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { if (!on(c, r)) continue; const a = r * V + c; if (!on(c, r + 1)) out[a + V] |= 1; if (!on(c + 1, r)) out[a + V + 1] |= 2; if (!on(c, r - 1)) out[a + 1] |= 4; if (!on(c - 1, r)) out[a] |= 8; }
  for (let v0 = 0; v0 < out.length; v0++) for (let d0 = 0; d0 < 4; d0++) {
    if (!(out[v0] >> d0 & 1) || done[v0] >> d0 & 1) continue; const l = []; let v = v0, d = d0;
    do { done[v] |= 1 << d; v += step[d]; const n = [(d + 1) & 3, d, (d + 3) & 3].find(t => out[v] >> t & 1); if (n !== d) l.push([Y.x0 + (v % V) * Y.dx, Y.y0 - Math.floor(v / V) * Y.dy]); d = n; } while (v !== v0 || d !== d0);
    loops.push(l);
  }
  return loops;
}

// ---------- The numbers ----------
// Settled m² by the end of each year from 1985, on the whole map and inside the area of the other sheets.
function growNow() {
  if (grown.now && grown.now.area === data.ring) return grown.now;
  const Y = grown.Y, all = new Array(GROW_C.length).fill(0), own = all.slice(); let cells = 0;
  for (let r = 0; r < Y.h; r++) for (let c = 0; c < Y.w; c++) { const v = Y.y[r * Y.w + c], inn = data.inArea([Y.x0 + (c + 0.5) * Y.dx, Y.y0 - (r + 0.5) * Y.dy]); if (inn) cells++; if (v) { all[v - 1]++; if (inn) own[v - 1]++; } }
  const sum = l => { let s = 0; return l.map(n => (s += n * Y.dx * Y.dy)); };
  return (grown.now = { area: data.ring, cells, m2: Y.w * Y.h * Y.dx * Y.dy, all: sum(all), own: sum(own), ownM2: cells * Y.dx * Y.dy });
}
const growAt = (l, year) => l[year - GROW_Y];
function growRows() {
  const N = growNow(), end = growAt(N.all, 2015), first = growAt(N.all, 1985), km2 = v => fmt(v / 1e6, v < 1e7 ? 2 : 1), groups = [], notes = [];
  const times = first > 0 ? end / first : Infinity;
  if (end) groups.push({ head: 'First seen as a settlement', unit: 'km² · share', rows: GROW_TO.map((y, i) => { const a = growAt(N.all, y) - (i ? growAt(N.all, GROW_TO[i - 1]) : 0); return { sw: { box: 'g' + (i + 1) }, label: growName(i), val: `${km2(a)} · ${pct(a / end)}` }; }) });
  if (N.cells >= 20) groups.push({ head: 'Settled part of your area', unit: '% of the area', rows: GROW_TO.map(y => ({ label: 'By ' + y, val: pct(growAt(N.own, y) / N.ownM2) })) });
  notes.push(!end ? 'The satellites saw no settlement on this map until 2015.' : first < 5e4 || times > 10 ? `There was almost no settlement here in 1985. In 2015 it covered ${km2(end)} km² of the map.` : `The settlement on this map grew by ${pct(times - 1)} from 1985 to 2015.`,
    'A settlement is buildings with the streets and yards between them, seen by satellite in squares of about 30 m.', 'The years are not the ages of the buildings. A street that was built again later keeps its first year.', 'The data starts in 1985 and ends in 2015. What was built after 2015 is not on the map.', 'Use the map for a neighbourhood or a town, not for one plot.');
  if (grown.bare) notes.push('The streets and the water could not be loaded.');
  return { groups, notes };
}

// ---------- On the sheet ----------
const growSub = () => 'When the places around the area became part of the settlement, 1985 to 2015.';
const growScale = () => ROUND.find(s => 2 * grown.R * 1000 / s <= Math.min(PAGE.A.w, PAGE.A.h) - 4) || 250000;
const growSources = () => `World Settlement Footprint Evolution 1985–2015 © DLR (CC BY 4.0)${grown.bare ? '' : `; streets and water © OpenStreetMap contributors (ODbL)${grown.fallback ? ' via ' + (grown.fallback === 'overture' ? 'Overture Maps (CDLA-P 2.0)' : 'OpenFreeMap') : ''}`}; downloaded ${grown.day}. Made with a_tools.`;
