const $ = id => document.getElementById(id);
const rad = Math.PI / 180;
const BANDS = [[5, '#2f8a5d'], [10, '#e0a23a'], [15, '#c8553d']];
const CATS = [
  { key: 'food', name: 'Food & café', color: '#c8553d', q: 'nwr["amenity"~"^(cafe|restaurant|fast_food|bakery)$"]', test: t => /^(cafe|restaurant|fast_food|bakery)$/.test(t.amenity) },
  { key: 'grocery', name: 'Grocery', color: '#e0a23a', q: 'nwr["shop"~"^(supermarket|convenience|greengrocer|bakery|butcher)$"]', test: t => /^(supermarket|convenience|greengrocer|bakery|butcher)$/.test(t.shop) },
  { key: 'school', name: 'School & nursery', color: '#6b4a8a', q: 'nwr["amenity"~"^(school|kindergarten|childcare)$"]', test: t => /^(school|kindergarten|childcare)$/.test(t.amenity) },
  { key: 'health', name: 'Health', color: '#c0392b', q: 'nwr["amenity"~"^(pharmacy|clinic|doctors|hospital)$"]', test: t => /^(pharmacy|clinic|doctors|hospital)$/.test(t.amenity) },
  { key: 'transit', name: 'Public transport', color: '#2f5d8a', q: 'nwr["highway"="bus_stop"];nwr["railway"~"^(station|tram_stop|halt)$"];nwr["amenity"="ferry_terminal"]',
    test: t => t.highway === 'bus_stop' || /^(station|tram_stop|halt)$/.test(t.railway) || t.amenity === 'ferry_terminal' },
  { key: 'green', name: 'Park & play', color: '#2f8a5d', q: 'nwr["leisure"~"^(park|playground|garden)$"]', test: t => /^(park|playground|garden)$/.test(t.leisure) }
];
let site = ATools.getSite() || { lat: 41.0082, lng: 28.9784, name: 'Istanbul' };
let speed = 4.8, last = null;  // km/h; the last analysis, for the sheet
const map = ATools.baseMap('map', [site.lat, site.lng], 15);
const netLayer = L.layerGroup().addTo(map), poiLayer = L.layerGroup().addTo(map);
const marker = L.circleMarker([site.lat, site.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#1b1b19', fillOpacity: 1 }).addTo(map);

function setSite(s, save = true) { site = s; marker.setLatLng([s.lat, s.lng]); if (save) ATools.setSite(s); }
map.on('click', e => setSite({ lat: e.latlng.lat, lng: e.latlng.lng }));
$('go').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return;
  try { const s = await ATools.geocode(q); if (!s) return alert('This place was not found.'); setSite(s); map.setView([s.lat, s.lng], 15); }
  catch { alert('The search did not work. Tap the map instead.'); }
};
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
document.querySelectorAll('#speed button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#speed button').forEach(x => x.classList.toggle('on', x === b)); speed = +b.dataset.v; $('loadSum').textContent = speed + ' km/h';
});

// ---------- Data ----------
const card = ATools.resultsCard('#results');
// After an analysis: the card with the score, the done steps.
function showCard() {
  $('rcTitle').textContent = site.name || `${site.lat.toFixed(4)}, ${site.lng.toFixed(4)}`; $('rcMeta').textContent = `${$('score').textContent} · ${speed} km/h`;
  const first = $('results').hidden; card.open(true); if (first) card.show('reach');
  ATools.stepDone($('gSite')); ATools.stepDone($('gWalker'));
}
async function load() {
  const maxM = speed * 1000 / 60 * 15;          // metres walkable in 15 minutes
  const R = Math.ceil(maxM * 1.05);
  $('status').innerHTML = '<span class="spinner"></span>Loading street network and places…';
  $('load').disabled = true;
  const around = `(around:${R},${site.lat},${site.lng})`;
  const q = `[out:json][timeout:60];
    way["highway"]["highway"!~"^(motorway|motorway_link|trunk_link|construction|proposed|raceway|bus_guideway)$"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"]${around}->.w;
    .w out body; .w >; out skel qt;
    (${CATS.map(c => c.q.split(';').map(x => x + around).join(';')).join(';')};); out center tags;`;
  let j = null;
  try { j = await ATools.overpass(q); }
  catch (e) { $('status').textContent = ATools.errorText(e, 'the street network'); }
  if (j) {
    try { analyse(j, maxM); showCard(); }
    catch (e) { console.error(e); $('status').textContent = 'The walking distances could not be calculated from this point. Try another point.'; }
  }
  $('load').disabled = false;
}

const xy = (lat, lng) => [(lng - site.lng) * ATUtm.mpd(site.lat)[0], (lat - site.lat) * ATUtm.mpd(site.lat)[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// Dead ends within JOIN metres of another street are joined to it: to its nearest point, splitting that edge there.
function joinEnds(edges, nodes, JOIN = 6) {
  const deg = new Map(); edges.forEach(([a, b]) => { deg.set(a, (deg.get(a) || 0) + 1); deg.set(b, (deg.get(b) || 0) + 1); });
  const C = 25, grid = new Map(), at = (x, y) => Math.floor(x / C) + ',' + Math.floor(y / C);
  const index = e => { const [a, b] = e, x0 = Math.min(a.p[0], b.p[0]) - JOIN, x1 = Math.max(a.p[0], b.p[0]) + JOIN, y0 = Math.min(a.p[1], b.p[1]) - JOIN, y1 = Math.max(a.p[1], b.p[1]) + JOIN;
    for (let x = Math.floor(x0 / C); x <= Math.floor(x1 / C); x++) for (let y = Math.floor(y0 / C); y <= Math.floor(y1 / C); y++) { const k = x + ',' + y; (grid.get(k) || grid.set(k, []).get(k)).push(e); } };
  edges.forEach(index);
  let n = 0;
  deg.forEach((d, end) => {
    if (d !== 1) return;
    let best = null, bd = JOIN;
    for (const e of grid.get(at(end.p[0], end.p[1])) || []) {
      const [a, b] = e; if (a === end || b === end) continue;
      const vx = b.p[0] - a.p[0], vy = b.p[1] - a.p[1], L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((end.p[0] - a.p[0]) * vx + (end.p[1] - a.p[1]) * vy) / L2));
      const q = [a.p[0] + vx * t, a.p[1] + vy * t], dd = dist(q, end.p); if (dd < bd) { bd = dd; best = { e, t, q }; }
    }
    if (!best) return;
    const [a, b] = best.e; let m;
    if (dist(best.q, a.p) < SNAP_END) m = a; else if (dist(best.q, b.p) < SNAP_END) m = b;
    else {   // split the edge at the foot of the dead end
      m = { ll: [a.ll[0] + (b.ll[0] - a.ll[0]) * best.t, a.ll[1] + (b.ll[1] - a.ll[1]) * best.t], p: best.q, adj: [] }; nodes.set('j' + n++, m);
      best.e[1] = m; best.e[2] = dist(a.p, m.p); const e2 = [m, b, dist(m.p, b.p)]; edges.push(e2); index(e2);
    }
    const e3 = [end, m, dist(end.p, m.p)]; edges.push(e3); index(e3); deg.set(end, 2);
  });
  return edges;
}
const SNAP_END = 1;

function analyse(j, maxM) {
  const nodes = new Map(), ways = [], pois = [];
  j.elements.forEach(e => {
    if (e.type === 'node' && e.lat != null && !e.tags) nodes.set(e.id, { ll: [e.lat, e.lon], p: xy(e.lat, e.lon), adj: [] });
  });
  // Ways from the stand-in sources (OpenFreeMap, Overture) have geometry but no node ids, are cut at tile edges and
  // often lose the shared point at a junction: their points become nodes, merged within SNAP metres, and below an
  // end that stops on another street (a T-junction without its point) that street is split and joined to it.
  const SNAP = 2.5, cells = new Map(), key = (x, y) => Math.floor(x / SNAP) + ',' + Math.floor(y / SNAP);
  let gN = 0, stand = false;
  const nodeAt = (lat, lon) => {
    const p = xy(lat, lon), cx = Math.floor(p[0] / SNAP), cy = Math.floor(p[1] / SNAP);
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const id of cells.get((cx + i) + ',' + (cy + k)) || []) if (dist(nodes.get(id).p, p) <= SNAP) return id;
    const id = 'g' + gN++; nodes.set(id, { ll: [lat, lon], p, adj: [] }); const c = cx + ',' + cy; (cells.get(c) || cells.set(c, []).get(c)).push(id); return id;
  };
  j.elements.forEach(e => {
    if (e.type !== 'way' || e.nodes || !e.geometry || !(e.tags || {}).highway) return;
    stand = true; e.nodes = e.geometry.map(g => nodeAt(g.lat, g.lon)).filter((id, i, a) => !i || id !== a[i - 1]);
  });
  j.elements.forEach(e => {
    const t = e.tags || {};
    if (e.type === 'way' && t.highway && e.nodes) ways.push(e);
    const c = e.center || (e.lat != null ? { lat: e.lat, lon: e.lon } : null);
    if (c && e.tags && (!t.highway || t.highway === 'bus_stop')) {
      const cat = CATS.find(k => k.test(t));
      if (cat) pois.push({ cat, ll: [c.lat, c.lon], p: xy(c.lat, c.lon), name: t.name || cat.name });
    }
  });
  // Graph: undirected edges between consecutive way nodes.
  let edges = [];
  ways.forEach(w => {
    for (let i = 1; i < w.nodes.length; i++) {
      const a = nodes.get(w.nodes[i - 1]), b = nodes.get(w.nodes[i]);
      if (a && b && a !== b) edges.push([a, b, dist(a.p, b.p)]);
    }
  });
  if (stand) edges = joinEnds(edges, nodes);
  edges.forEach(([a, b, len]) => { a.adj.push([b, len]); b.adj.push([a, len]); });
  if (!edges.length) { $('status').textContent = 'No walkable streets found here.'; return; }
  // Start from the closest network node, adding the straight walk to reach it.
  let start = null, sd = Infinity;
  nodes.forEach(n => { if (n.adj.length) { const d = Math.hypot(n.p[0], n.p[1]); if (d < sd) { sd = d; start = n; } } });
  dijkstra(start, sd);
  const mPerMin = speed * 1000 / 60;

  // Draw the network coloured by walking time; split edges that cross a band edge.
  netLayer.clearLayers(); poiLayer.clearLayers();
  let walkLen = 0, furthest = 0;
  const lines = BANDS.map(() => []);
  edges.forEach(([a, b, len]) => {
    const da = a.d, db = b.d;
    if (!isFinite(da) && !isFinite(db)) return;
    // Walking along the edge from whichever end is closer.
    const [n0, n1, d0] = da <= db ? [a, b, da] : [b, a, db];
    const reach = Math.min(len, Math.max(0, maxM - d0));
    if (reach <= 0) return;
    walkLen += Math.min(reach, Math.abs(db - da) < len ? (len + Math.abs(db - da)) / 2 : len);
    // Cut points at band thresholds.
    const cuts = [0];
    BANDS.forEach(([min]) => { const t = (min * mPerMin - d0) / len; if (t > 0 && t < reach / len) cuts.push(t); });
    cuts.push(reach / len);
    for (let i = 1; i < cuts.length; i++) {
      const tMid = (cuts[i - 1] + cuts[i]) / 2, minutes = (d0 + tMid * len) / mPerMin;
      const bi = BANDS.findIndex(([m]) => minutes <= m);
      if (bi < 0) continue;
      const lerp = t => [n0.ll[0] + (n1.ll[0] - n0.ll[0]) * t, n0.ll[1] + (n1.ll[1] - n0.ll[1]) * t];
      lines[bi].push([lerp(cuts[i - 1]), lerp(cuts[i])]);
      const end = [0, 1].map(k => n0.p[k] + (n1.p[k] - n0.p[k]) * cuts[i]);
      furthest = Math.max(furthest, Math.hypot(end[0], end[1]));
    }
  });
  lines.forEach((ls, i) => L.polyline(ls, { color: BANDS[i][1], weight: 3, opacity: .9, interactive: false }).addTo(netLayer));
  map.fitBounds(L.latLngBounds(lines.flat(2)).pad(.05));

  // Places: walking time = nearest reached node + straight walk from it.
  const reached = []; nodes.forEach(n => { if (isFinite(n.d) && n.d <= maxM) reached.push(n); });
  const results = CATS.map(c => ({ cat: c, counts: [0, 0, 0], nearest: Infinity }));
  pois.forEach(p => {
    let best = Infinity;
    for (const n of reached) { const d = n.d + dist(n.p, p.p); if (d < best) best = d; }
    const min = best / mPerMin;
    if (min > 15) return;
    const res = results.find(r => r.cat === p.cat);
    BANDS.forEach(([m], i) => { if (min <= m) res.counts[i]++; });
    res.nearest = Math.min(res.nearest, min);
    L.circleMarker(p.ll, { radius: 4.5, color: '#fff', weight: 1.5, fillColor: p.cat.color, fillOpacity: 1 })
      .bindTooltip(`${ATSheet.esc(p.name)} · ${Math.round(min)} min`).addTo(poiLayer);
  });

  last = { lines, pois: pois.map(p => { let best = Infinity; for (const n of reached) { const d = n.d + dist(n.p, p.p); if (d < best) best = d; } return { ...p, min: best / mPerMin }; }).filter(p => p.min <= 15), R: maxM * 1.05, results };
  const hit = results.filter(r => r.counts[2] > 0).length;
  $('score').textContent = `${hit}/${CATS.length}`;
  $('scoreT').textContent = hit === CATS.length ? 'Complete 15-minute neighbourhood' : hit >= 4 ? 'Well served' : hit >= 2 ? 'Partly served' : 'Car-dependent';
  $('cats').innerHTML = `<div class="cat head"><span></span><span></span><span>5′</span><span>10′</span><span>Nearest</span></div>` +
    results.map(r => `<div class="cat"><i style="background:${r.cat.color}"></i><span>${r.cat.name}</span><b>${r.counts[0]}</b><b>${r.counts[1]}</b>` +
      `<span class="near">${isFinite(r.nearest) ? Math.max(1, Math.round(r.nearest)) + ' min' : 'none'}</span></div>`).join('');
  $('sLen').textContent = (walkLen / 1000).toFixed(1) + ' km';
  $('sReach').textContent = Math.round(furthest) + ' m';
  $('status').textContent = `${edges.length.toLocaleString('en-US')} street segments and ${pois.length} places analysed.`;
  people(reached, maxM);
}

// Residents within 5, 10 and 15 minutes: each ~90 m cell of GHS-POP 2025 by the walking time to its middle (nearest
// reached street node plus the straight walk from it), as for the places.
async function people(reached, maxM) {
  ['sPop5', 'sPop15'].forEach(id => $(id).textContent = '…');
  try {
    const G = await ATGhsl.population(site, Math.ceil(maxM * 1.05)), mPerMin = speed * 1000 / 60, sum = [0, 0, 0];
    const grid = new Map(), K = 100; reached.forEach(n => { const k = Math.floor(n.p[0] / K) + ',' + Math.floor(n.p[1] / K); (grid.get(k) || grid.set(k, []).get(k)).push(n); });
    G.each((x, y, v) => {
      let best = Infinity; const gx = Math.floor(x / K), gy = Math.floor(y / K);
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) (grid.get((gx + dx) + ',' + (gy + dy)) || []).forEach(n => { const d = n.d + Math.hypot(n.p[0] - x, n.p[1] - y); if (d < best) best = d; });
      const min = best / mPerMin; BANDS.forEach(([m], i) => { if (min <= m) sum[i] += v; });
    });
    const f = v => v >= 1e4 ? Math.round(v / 1000) + 'k' : Math.round(v).toLocaleString('en-US');
    $('sPop5').textContent = f(sum[0]); $('sPop15').textContent = f(sum[2]);
    if (last) last.people = sum;
  } catch (e) { console.warn(e); ['sPop5', 'sPop15'].forEach(id => $(id).textContent = 'n/a'); }
}

// Shortest walking distance from start to every node (binary heap Dijkstra).
function dijkstra(start, d0) {
  const heap = [];
  const push = (n, d) => { heap.push([d, n]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
    if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  start.d = d0; push(start, d0);
  while (heap.length) {
    const [d, n] = pop();
    if (d > n.d) continue;
    for (const [m, len] of n.adj) { const nd = d + len; if (nd < (m.d ?? Infinity)) { m.d = nd; push(m, nd); } }
  }
  // Nodes never reached keep d = Infinity.
  return start;
}

$('load').onclick = load;
// The sheet: the walking network by band and the places reached, as a plan in metres, north up.
function walkPlan() {
  const R = last.R, P = ll => { const q = xy(ll[0], ll[1]); return q[0].toFixed(1) + ' ' + (-q[1]).toFixed(1); };
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" font-family="Inter, sans-serif"><rect x="${-R}" y="${-R}" width="${2 * R}" height="${2 * R}" fill="#f4f2ed"/>`;
  [5, 10, 15].forEach(m => o += `<circle r="${(speed * 1000 / 60 * m).toFixed(0)}" fill="none" stroke="#b9b5ab" stroke-width="${R / 400}" stroke-dasharray="${R / 60} ${R / 90}"/>`);
  last.lines.forEach((ls, i) => o += `<path d="${ls.map(([a, b]) => 'M' + P(a) + 'L' + P(b)).join('')}" stroke="${BANDS[i][1]}" stroke-width="${(R / 160).toFixed(2)}" stroke-linecap="round" fill="none"/>`);
  last.pois.forEach(p => o += `<circle cx="${p.p[0].toFixed(1)}" cy="${(-p.p[1]).toFixed(1)}" r="${(R / 110).toFixed(1)}" fill="${p.cat.color}" stroke="#fff" stroke-width="${(R / 400).toFixed(2)}"/>`);
  o += `<circle r="${(R / 60).toFixed(1)}" fill="#1b1b19" stroke="#fff" stroke-width="${(R / 200).toFixed(1)}"/>`;
  const bar = R > 900 ? 500 : 250, k = R / 120;
  o += `<g transform="translate(${-R + 6 * k} ${R - 6 * k})"><rect width="${bar / 2}" height="${k}" fill="#1b1b19"/><rect x="${bar / 2}" width="${bar / 2}" height="${k}" fill="#fff" stroke="#1b1b19" stroke-width="${k / 8}"/><text y="${-k}" font-size="${3 * k}">0</text><text x="${bar}" y="${-k}" font-size="${3 * k}" text-anchor="middle">${bar} m</text></g>`;
  return o + '</svg>';
}
$('print').onclick = () => { if (!last) return alert('First press "Analyse walkability".'); ATSheet.fromPage({ title: 'Walkability', kicker: 'Walkability · 15 minutes', name: 'walkability-sheet', root: document.createElement('div'), statsRoot: document.getElementById('results'),
  subtitle: () => `Walking at ${speed} km/h along the street network: 5, 10 and 15 minutes.`,
  notes: () => [`${$('score').textContent} services within 15 minutes: ${$('scoreT').textContent}.`, ...last.results.map(r => `${r.cat.name}: ${r.counts[0]} within 5′, ${r.counts[1]} within 10′, nearest ${isFinite(r.nearest) ? Math.max(1, Math.round(r.nearest)) + ' min' : 'none'}.`)],
  panels: () => [{ title: 'Walking network', sub: 'Streets by walking time, places reached, rings at 5, 10 and 15 minutes as the crow flies', body: walkPlan() }],
  legend: () => ATSheet.swatches([...BANDS.map(([m, c], i) => [`${i ? BANDS[i - 1][0] : 0}–${m} min walk`, c, 'line']), ...CATS.map(c => [c.name, c.color, 'dot'])]).svg, legendW: 70, legendH: (BANDS.length + CATS.length) * 5,
  sources: 'Streets and places © OpenStreetMap contributors (ODbL); residents GHS-POP R2023A (2025), EC JRC (CC BY 4.0). Made with a_tools.', north: true }); };
$('cats').innerHTML = CATS.map(c => `<div class="cat"><i style="background:${c.color}"></i><span>${c.name}</span><b>–</b><b>–</b><span class="near">–</span></div>`).join('');
