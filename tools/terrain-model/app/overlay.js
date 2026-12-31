// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the drawn map as lines, for over the satellite picture where the place is chosen: buildings, roads, railways,
// water, parks and names, hollow or with a light fill, so that the picture stays in sight. Read from the vector tiles of
// OpenFreeMap (OpenStreetMap data, no key) and drawn on one canvas between the picture and the outline of the area.
// Seen from far there are only the main roads, the water and the names; the rest comes with every step closer.
const SOURCE = 'https://tiles.openfreemap.org/planet', DEEPEST = 14, DARK = 'rgba(18,20,22,0.62)';
const LOOK = {   // colour, width at zoom 14, from which zoom on, dashes
  main: ['#ffcf4d', 3.2, 0], mid: ['#ffdf85', 2.3, 13], minor: ['#ffeebb', 1.5, 14], path: ['#ffeebb', 1.1, 16, [5, 4]],
  rail: ['#ffffff', 1.8, 13, [7, 6]], metro: ['#e3d4ff', 1.6, 14, [3, 5]], river: ['#86d3ff', 1.8, 0], stream: ['#86d3ff', 1.2, 14],
};
const AREA = {   // line, its width, fill, from which zoom on
  green: ['#a5e588', 1.3, 'rgba(150,230,120,0.10)', 13], water: ['#86d3ff', 1.5, 'rgba(110,200,255,0.16)', 0], house: ['#ffffff', 1.4, 'rgba(255,255,255,0.10)', 15],
};
const ROAD = { motorway: 'main', trunk: 'main', primary: 'main', secondary: 'mid', tertiary: 'mid', minor: 'minor', service: 'path', track: 'path', path: 'path', busway: 'minor', rail: 'rail', transit: 'rail' };
const wide = z => Math.max(0.55, 1.23 ** (z - 14));   // the lines grow with the map, less than the ground does

// ---------- Tiles ----------
let address = null; const kept = new Map();
async function read(z, x, y) {
  if (!address) address = ATools.fetchJson(SOURCE, {}, 15000).then(j => j.tiles[0]).catch(e => { address = null; throw e; });
  const u = (await address).replace('{z}', z).replace('{x}', x).replace('{y}', y), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(u, { signal: ctl.signal }); if (r.status === 404 || r.status === 204) return sort({}); if (!r.ok) throw new Error('tile ' + r.status);
    return sort(ATPmtiles.decode(new Uint8Array(await r.arrayBuffer()), z, x, y, true));
  } finally { clearTimeout(t); }
}
// A tile as paths, one for each kind of line and area, and its names. The unit is the side of the tile.
function sort(layers) {
  const out = { lines: {}, areas: {}, points: [], ways: [] }, name = p => p['name:latin'] || p.name || '';
  const add = (to, k, rings, close) => { const P = to[k] = to[k] || new Path2D(); for (const r of rings) { r.forEach((q, i) => (i ? P.lineTo(q[0], q[1]) : P.moveTo(q[0], q[1]))); if (close) P.closePath(); } };
  const each = (l, type, f) => (layers[l] || []).forEach(q => { if (q.type === type) f(q.props, q.geom); });
  each('landcover', 3, (p, g) => { if (/^(wood|grass|wetland)$/.test(p.class)) g.forEach(q => add(out.areas, 'green', q, 1)); });
  each('park', 3, (p, g) => g.forEach(q => add(out.areas, 'green', q, 1)));
  each('water', 3, (p, g) => { if (p.brunnel !== 'tunnel') g.forEach(q => add(out.areas, 'water', q, 1)); });
  each('building', 3, (p, g) => g.forEach(q => add(out.areas, 'house', q, 1)));
  each('waterway', 2, (p, g) => { if (p.brunnel !== 'tunnel') add(out.lines, p.class === 'river' ? 'river' : 'stream', g); });
  each('aeroway', 2, (p, g) => add(out.lines, 'mid', g));
  each('transportation', 2, (p, g) => { const k = ROAD[p.class]; if (k) add(out.lines, k === 'rail' && p.brunnel === 'tunnel' ? 'metro' : k, g); });
  // Names: how much each one counts (small first), from which zoom to which, size and colour.
  const point = (p, g, at) => { const n = name(p); if (n) g.forEach(q => { if (q[0] >= 0 && q[0] < 1 && q[1] >= 0 && q[1] < 1) out.points.push({ n, x: q[0], y: q[1], ...at }); }); };
  const PLACE = { continent: [0, 0, 2, 16], country: [1, 2, 7, 15], state: [3, 5, 8, 13], province: [3, 6, 8, 13], city: [2, 4, 15, 17], town: [4, 9, 16, 15], village: [5, 12, 18, 14], suburb: [5, 12, 18, 14], borough: [5, 11, 17, 14], quarter: [6, 14, 19, 13], neighbourhood: [7, 14, 21, 13], island: [6, 11, 18, 13], hamlet: [8, 14, 21, 13] };
  each('place', 1, (p, g) => { const s = PLACE[p.class]; if (s) point(p, g, { w: s[0] + (p.rank || 9) / 100, from: s[1], to: s[2], size: s[3], ink: '#fff' }); });
  each('water_name', 1, (p, g) => point(p, g, { w: 6.5, from: 0, to: 21, size: 13, ink: '#c4eaff' }));
  each('park', 1, (p, g) => point(p, g, { w: 8 + (p.rank || 9) / 100, from: 14, to: 21, size: 13, ink: '#d3f5c2' }));
  each('aerodrome_label', 1, (p, g) => point(p, g, { w: 7.5, from: 10, to: 21, size: 13, ink: '#fff' }));
  each('poi', 1, (p, g) => { const rail = p.class === 'railway', r = p.rank || 30; point(p, g, { w: (rail ? 7.6 : 10) + r / 100, from: rail ? 15 : r <= 8 ? 16 : r <= 25 ? 17 : 18, to: 21, size: 12, ink: '#fff', dot: 1 }); });
  const way = (p, g, at) => { const n = name(p); if (n) g.forEach(q => out.ways.push({ n, q, ...at })); };
  each('transportation_name', 2, (p, g) => { const k = ROAD[p.class]; if (k && k !== 'rail') way(p, g, { w: k === 'main' ? 7 : k === 'mid' ? 8.5 : 9.5, from: k === 'main' ? 13 : k === 'mid' ? 14 : k === 'minor' ? 15 : 17, size: 12.5, ink: '#fff6d6' }); });
  for (const l of ['waterway', 'water_name']) each(l, 2, (p, g) => way(p, g, { w: 7.2, from: p.class === 'river' || l === 'water_name' ? 11 : 14, size: 13, ink: '#c4eaff' }));
  return out;
}

// ---------- The layer ----------
// It fires "answer" when the first tile is there and "silent" when none of those asked for came.
export const Drawing = L.Renderer.extend({
  // clear: places on the map (lat, lng) that no name may cover, such as the dot of the site.
  options: { padding: 0.15, clear: () => [] },
  redraw() { if (this._g) this._draw(); },
  _initContainer() { const c = this._container = document.createElement('canvas'); c.className = 'overdraw'; c.setAttribute('aria-hidden', 'true'); this._g = c.getContext('2d'); },
  _destroyContainer() { clearTimeout(this._later); this._container.remove(); delete this._container; delete this._g; },
  _updatePaths() {},
  _update() {
    if (this._map._animatingZoom && this._bounds) return;
    L.Renderer.prototype._update.call(this);
    this._ask(); this._draw();
  },
  // The tiles under the canvas. A tile is 512 pixels wide at its own zoom, like the maps drawn from them.
  _under() {
    const m = this._map, zoom = m.getZoom(), z = Math.max(0, Math.min(DEEPEST, Math.floor(zoom) - 1)), side = 256 * 2 ** (zoom - z), o = m.getPixelOrigin(), b = this._bounds, n = 2 ** z, list = [];
    for (let y = Math.max(0, Math.floor((b.min.y + o.y) / side)); y <= Math.min(n - 1, Math.floor((b.max.y + o.y) / side)); y++)
      for (let x = Math.floor((b.min.x + o.x) / side); x <= Math.floor((b.max.x + o.x) / side); x++) list.push({ k: `${z}/${((x % n) + n) % n}/${y}`, x: x * side - o.x, y: y * side - o.y });
    return { zoom, side, list };
  },
  _ask() {
    const here = new Set(this._under().list.map(t => t.k)), want = [...here].filter(k => !kept.has(k)); if (!want.length) return;
    let came = 0, left = want.length;
    want.forEach(k => {
      const job = read(...k.split('/').map(Number)); kept.set(k, null);
      job.then(t => { kept.set(k, t); came++; if (this._g) { this.fire('answer'); clearTimeout(this._later); this._later = setTimeout(() => this._draw(), 60); } }, () => kept.delete(k))
        .finally(() => { if (!--left && !came && this._g) this.fire('silent'); });
    });
    for (const k of kept.keys()) { if (kept.size <= 160) break; if (kept.get(k) && !here.has(k)) kept.delete(k); }
  },
  _draw() {
    if (!this._g || !this._map || this._map._animatingZoom) return;
    const c = this._container, b = this._bounds, size = b.getSize(), dpr = Math.min(2, window.devicePixelRatio || 1), g = this._g;
    L.DomUtil.setPosition(c, b.min); c.width = Math.round(size.x * dpr); c.height = Math.round(size.y * dpr); c.style.width = size.x + 'px'; c.style.height = size.y + 'px';
    g.setTransform(dpr, 0, 0, dpr, -b.min.x * dpr, -b.min.y * dpr); g.lineJoin = 'round';
    const { zoom, side, list } = this._under(), k = wide(zoom), tiles = list.map(t => ({ ...t, t: kept.get(t.k) })).filter(t => t.t);
    for (const { x, y, t } of tiles) {
      // Each tile only inside its own edge: what stands beyond it belongs to the next one.
      const thin = Math.min(1, 0.7 * k), at = P => { const Q = new Path2D(); Q.addPath(P, new DOMMatrix([side, 0, 0, side, x, y])); return Q; };
      g.save(); g.beginPath(); g.rect(x, y, side, side); g.clip();
      for (const [n, [ink, w, fill, from]] of Object.entries(AREA)) { if (zoom < from || !t.areas[n]) continue; const P = at(t.areas[n]); g.fillStyle = fill; g.fill(P); g.strokeStyle = DARK; g.lineWidth = (w + 1.6) * thin; g.stroke(P); g.strokeStyle = ink; g.lineWidth = w * thin; g.stroke(P); }
      const on = Object.entries(LOOK).reverse().filter(([n, l]) => zoom >= l[2] && t.lines[n]).map(([n, l]) => [at(t.lines[n]), l]);
      g.lineCap = 'round'; g.strokeStyle = DARK; for (const [P, l] of on) { g.lineWidth = l[1] * k + 2; g.stroke(P); }
      for (const [P, l] of on) { g.setLineDash(l[3] || []); g.lineCap = l[3] ? 'butt' : 'round'; g.strokeStyle = l[0]; g.lineWidth = l[1] * k; g.stroke(P); }
      g.restore();
    }
    this._names(tiles, zoom, side);
  },
  // The names, the ones that count most first; one that would lie over another is left out.
  _names(tiles, zoom, side) {
    const g = this._g, taken = [], all = [], seen = new Map(), v = this._bounds;
    for (const { x, y, t } of tiles) {
      for (const p of t.points) if (zoom >= p.from && zoom <= p.to) all.push({ ...p, x: x + p.x * side, y: y + p.y * side });
      for (const p of t.ways) if (zoom >= p.from) all.push({ ...p, q: p.q.map(a => [x + a[0] * side, y + a[1] * side]) });
    }
    all.sort((a, b) => a.w - b.w);
    const free = boxes => boxes.every(a => a[0] > v.min.x && a[2] < v.max.x && a[1] > v.min.y && a[3] < v.max.y && taken.every(b => a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]));
    for (const s of this.options.clear()) { const q = this._map.latLngToLayerPoint(s); taken.push([q.x - 9, q.y - 9, q.x + 9, q.y + 9]); }
    g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const p of all) {
      const at = seen.get(p.n) || []; g.font = `600 ${p.size}px "Public Sans", system-ui, sans-serif`; const w = g.measureText(p.n).width, h = p.size * 0.72 + 2; let s;
      if (p.q) { s = straight(p.q, w + 12); if (!s) continue; } else s = { x: p.x, y: p.y, a: 0 };
      if (at.some(a => Math.hypot(a[0] - s.x, a[1] - s.y) < (p.q ? 320 : 60))) continue;
      const shift = p.dot ? w / 2 + 8 : 0, steps = p.q ? Math.max(2, Math.ceil(w / 16)) : 1, boxes = [];
      if (p.q) for (let i = 0; i < steps; i++) { const d = ((i + 0.5) / steps - 0.5) * w, bx = s.x + Math.cos(s.a) * d, by = s.y + Math.sin(s.a) * d; boxes.push([bx - 9, by - 9, bx + 9, by + 9]); }
      else {   // a place name may step up or down a little, when something stands where it belongs
        const box = dy => [s.x + shift - w / 2 - 4 - (p.dot ? 8 : 0), s.y + dy - h, s.x + shift + w / 2 + 4, s.y + dy + h], dy = (p.dot ? [0] : [0, -h - 11, h + 11]).find(d => free([box(d)]));
        if (dy == null) continue; s = { ...s, y: s.y + dy }; boxes.push(box(0));
      }
      if (!free(boxes)) continue;
      taken.push(...boxes); at.push([s.x, s.y]); seen.set(p.n, at);
      g.save(); g.translate(s.x, s.y); g.rotate(s.a); g.strokeStyle = 'rgba(18,20,22,0.88)'; g.fillStyle = p.ink;
      if (p.dot) { g.beginPath(); g.arc(0, 0, 3, 0, 7); g.lineWidth = 3; g.stroke(); g.fill(); }
      g.textAlign = 'center'; g.lineWidth = 3.6; g.strokeText(p.n, shift, 0); g.fillText(p.n, shift, 0); g.restore();
    }
  },
});
// The straight stretch of a line that is long enough for a name, the one nearest its middle: its centre and its angle.
function straight(q, len) {
  const d = [0]; for (let i = 1; i < q.length; i++) d.push(d[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const L0 = d[d.length - 1]; if (L0 < len) return null;
  const at = s => { let i = 1; while (i < d.length - 1 && d[i] < s) i++; const f = (s - d[i - 1]) / (d[i] - d[i - 1] || 1); return [q[i - 1][0] + f * (q[i][0] - q[i - 1][0]), q[i - 1][1] + f * (q[i][1] - q[i - 1][1])]; };
  const room = (L0 - len) / 2;
  for (let o = 0; o <= room; o += 24) for (const s of o ? [room - o, room + o] : [room]) {
    const a = at(s), m = at(s + len / 2), b = at(s + len), c = Math.hypot(b[0] - a[0], b[1] - a[1]); if (c < 0.985 * len) continue;
    let r = Math.atan2(b[1] - a[1], b[0] - a[0]); if (r > Math.PI / 2) r -= Math.PI; else if (r <= -Math.PI / 2) r += Math.PI;
    return { x: (m[0] + (a[0] + b[0]) / 2) / 2, y: (m[1] + (a[1] + b[1]) / 2) / 2, a: r };
  }
  return null;
}
