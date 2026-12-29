// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: the walk from the middle of the area. The streets around it become a network; the walk along it is measured in
// metres of flat ground, so that a slope makes it longer. Loaded when the sheet is opened, because it reaches further than the area.

// ---------- What is asked ----------
const REACH = { time: [5, 10, 15], tr: [500, 1000, 2500] };   // minutes; metres
// The nearest of each kind stands on the sheet with its letter. In Türkiye the planning rules give approximate distances for some
// services (Mekânsal Planlar Yapım Yönetmeliği, article 12); most schools say what they are only in their name.
const low1 = t => String(t.name || '').toLocaleLowerCase('tr'), lvl = (t, n) => String(t['isced:level'] || '').split(/[;,-]/).includes(String(n));
const SCHOOL = t => t.amenity === 'school' || t.building === 'school' && !t.amenity;
const NEEDS = {
  time: [
    ['G', 'Grocery shop', t => /^(supermarket|convenience|greengrocer|bakery|butcher)$/.test(t.shop || '')], ['C', 'Café, restaurant', t => /^(cafe|restaurant|fast_food)$/.test(t.amenity || '')],
    ['S', 'School, nursery', t => SCHOOL(t) || /^(kindergarten|childcare)$/.test(t.amenity || '')], ['H', 'Pharmacy, clinic, hospital', t => /^(pharmacy|clinic|doctors|hospital)$/.test(t.amenity || '')],
    ['T', 'Public transport stop', t => t.highway === 'bus_stop' || /^(station|halt|tram_stop|subway_entrance)$/.test(t.railway || '') || t.amenity === 'ferry_terminal'],
    ['P', 'Park, playground', t => /^(park|playground)$/.test(t.leisure || '') || (t.leisure === 'garden' && !!t.name && t.access !== 'private')]],
  tr: [
    ['N', 'Nursery', t => t.amenity === 'kindergarten', 500], ['1', 'Primary school', t => SCHOOL(t) && (lvl(t, 1) || /ilkokul|ilköğretim/.test(low1(t))), 500], ['P', 'Playground', t => t.leisure === 'playground', 500],
    ['H', 'Family health centre', t => /aile sağlı|(^|\s)asm(\s|$)/.test(low1(t)) && !SCHOOL(t), 500], ['2', 'Middle school', t => SCHOOL(t) && (lvl(t, 2) || /ortaokul|ilköğretim/.test(low1(t))), 1000], ['3', 'High school', t => SCHOOL(t) && (lvl(t, 3) || /lise/.test(low1(t))), 2500]]
};
let walk = null, WALKS = 0;
const inTR = o => o.lat > 35.8 && o.lat < 42.2 && o.lng > 25.6 && o.lng < 44.9;
const segNow = id => (document.querySelector(`#${id} button.on`) || {}).dataset?.v;
const walkBy = () => (segNow('walkBy') === 'tr' && data && inTR(data.o) ? 'tr' : 'time'), walkSpeed = () => +segNow('speed') || 4.8, mPerMin = () => walkSpeed() * 1000 / 60;
const walkFar = () => (walkBy() === 'tr' ? REACH.tr[2] : mPerMin() * REACH.time[2]);
const walkReady = () => !!walk && walk.o === data.o && walk.R >= walkFar() - 1;

function walkQuery(o, H) {
  const [mx, my] = ATUtm.mpd(o.lat), bb = [o.lat - H / my, o.lng - H / mx, o.lat + H / my, o.lng + H / mx].map(x => x.toFixed(6)).join(',');
  return `[out:json][timeout:120][bbox:${bb}];
    (way["highway"];way["railway"~"^(rail|tram|subway|light_rail|narrow_gauge)$"];way["natural"="coastline"];nwr["natural"~"^(water|wood)$"];nwr["waterway"="riverbank"];
     nwr["leisure"~"^(park|garden|playground|nature_reserve|common|recreation_ground)$"];nwr["landuse"~"^(forest|recreation_ground|village_green|cemetery)$"];
     nwr["amenity"~"^(cafe|restaurant|fast_food|school|kindergarten|childcare|pharmacy|clinic|doctors|hospital|ferry_terminal)$"];nwr["shop"~"^(supermarket|convenience|greengrocer|bakery|butcher)$"];
     node["highway"="bus_stop"];node["railway"~"^(station|halt|tram_stop|subway_entrance)$"];way["building"="school"];nwr["healthcare"]["name"];); out geom;`;
}
// Loads what the sheet needs. True when it is there; false when it was stopped or did not come (then a sentence says so).
async function getWalk() {
  const o = data.o, R = walkFar(), run0 = ++WALKS;
  try {
    return await ATools.busyWhile('Measuring the walk', async b => {
      let off = false; b.stop(() => { off = true; });
      const H = R * 1.06, [j, pop, T] = await Promise.all([ATools.overpass(walkQuery(o, H), 120000), within(ATGhsl.population(o, H), 25000), within(ATTerrain.load(o, H, { n: Math.min(301, Math.ceil(2 * H / 15) + 1), ground: 'bare' }), 30000)]);
      if (off || run0 !== WALKS || !data || data.o !== o) return false;
      const D = await build(j, o, 2 * H, 2 * H, { t: 'square', s: 2 * H }, null, null, b.tell); if (off) return false;
      const G = network(j, o, T); if (!G) { ATools.toast('No streets for walking were found near the middle of the area.'); return false; }
      walk = { o, R, D, G, T, pop, places: placesOf(j, o), src: T ? T.src : '', fallback: j.fallback, day: new Date().toISOString().slice(0, 10) }; return true;
    });
  } catch (e) { if (!e.stopped) { console.warn(e); ATools.toast(ATools.errorText(e, 'the streets for the walk')); } return false; }
}

// ---------- The network ----------
const NO_WALK = /^(motorway|motorway_link|trunk_link|construction|proposed|raceway|bus_guideway|platform|elevator)$/, gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const canWalk = t => !!t.highway && !NO_WALK.test(t.highway) && !/^(no|private)$/.test(t.foot || '') && (!/^(no|private)$/.test(t.access || '') || /^(yes|designated|permissive)$/.test(t.foot || ''));
// How much longer a metre takes on a slope (0.1 is 10 %) than on flat ground: the mean of the way up and the way down with the
// walking speed of Tobler (1993), 6·exp(−3.5·|slope + 0.05|) km/h. Stairs take twice as long, at least.
const uphill = s => (Math.exp(3.5 * Math.abs(s + 0.05)) + Math.exp(3.5 * Math.abs(s - 0.05))) / (2 * Math.exp(0.175));
// Dead ends within JOIN metres of another street are joined to it, splitting that edge there.
function joinEnds(edges, nodes, JOIN = 6) {
  const deg = new Map(); edges.forEach(([a, b]) => { deg.set(a, (deg.get(a) || 0) + 1); deg.set(b, (deg.get(b) || 0) + 1); });
  const C = 25, grid = new Map(), at = (x, y) => Math.floor(x / C) + ',' + Math.floor(y / C);
  const index = e => { const [a, b] = e, x0 = Math.min(a.p[0], b.p[0]) - JOIN, x1 = Math.max(a.p[0], b.p[0]) + JOIN, y0 = Math.min(a.p[1], b.p[1]) - JOIN, y1 = Math.max(a.p[1], b.p[1]) + JOIN;
    for (let x = Math.floor(x0 / C); x <= Math.floor(x1 / C); x++) for (let y = Math.floor(y0 / C); y <= Math.floor(y1 / C); y++) { const k = x + ',' + y; (grid.get(k) || grid.set(k, []).get(k)).push(e); } };
  edges.forEach(index);
  deg.forEach((d, end) => {
    if (d !== 1) return; let best = null, bd = JOIN;
    for (const e of grid.get(at(...end.p)) || []) {
      const [a, b] = e; if (a === end || b === end) continue;
      const vx = b.p[0] - a.p[0], vy = b.p[1] - a.p[1], t = Math.max(0, Math.min(1, ((end.p[0] - a.p[0]) * vx + (end.p[1] - a.p[1]) * vy) / (vx * vx + vy * vy || 1)));
      const q = [a.p[0] + vx * t, a.p[1] + vy * t], dd = gap(q, end.p); if (dd < bd) { bd = dd; best = { e, q }; }
    }
    if (!best) return; const [a, b, st] = best.e; let m = gap(best.q, a.p) < 1 ? a : gap(best.q, b.p) < 1 ? b : null;
    if (!m) { m = { p: best.q }; nodes.push(m); best.e[1] = m; const e2 = [m, b, st]; edges.push(e2); index(e2); }
    const e3 = [end, m, false]; edges.push(e3); index(e3); deg.set(end, 2);
  });
}
// Where two streets of a stand-in map cross without a point in common, both are cut there; a bridge or a tunnel passes.
function joinCrossings(raw, nodes) {
  const C = 40, grid = new Map(), cuts = raw.map(() => []), flat = raw.map(e => !e[3]);
  raw.forEach(([a, b], i) => { if (!flat[i]) return; for (let x = Math.floor(Math.min(a.p[0], b.p[0]) / C); x <= Math.floor(Math.max(a.p[0], b.p[0]) / C); x++) for (let y = Math.floor(Math.min(a.p[1], b.p[1]) / C); y <= Math.floor(Math.max(a.p[1], b.p[1]) / C); y++) { const k = x + ',' + y; (grid.get(k) || grid.set(k, []).get(k)).push(i); } });
  const done = new Set(); grid.forEach(l => l.forEach((i, q) => { for (let k = q + 1; k < l.length; k++) {
    const j = l[k], key = i * raw.length + j, [a, b] = raw[i], [c, d] = raw[j]; if (a === c || a === d || b === c || b === d || done.has(key)) continue; done.add(key);
    const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], vx = d.p[0] - c.p[0], vy = d.p[1] - c.p[1], D = ux * vy - uy * vx; if (Math.abs(D) < 1e-9) continue;
    const wx = c.p[0] - a.p[0], wy = c.p[1] - a.p[1], t = (wx * vy - wy * vx) / D, s = (wx * uy - wy * ux) / D; if (t < 0 || t > 1 || s < 0 || s > 1) continue;
    const p = [a.p[0] + ux * t, a.p[1] + uy * t], n = [a, b, c, d].find(m => gap(m.p, p) < 1) || { p }; if (n.p === p) nodes.push(n); if (n !== a && n !== b) cuts[i].push([t, n]); if (n !== c && n !== d) cuts[j].push([s, n]);
  } }));
  return raw.flatMap((e, i) => { if (!cuts[i].length) return [e]; const l = [e[0], ...cuts[i].sort((x, y) => x[0] - y[0]).map(c => c[1]), e[1]]; return l.slice(1).map((n, k) => [l[k], n, e[2], e[3]]).filter(q => q[0] !== q[1]); });
}
// { nodes, edges, start, off }: node { p, z, adj }, edge { a, b, len, f }: f is how much longer it is than on flat ground.
function network(j, o, T) {
  const nodes = [], ids = new Map(), cells = new Map(), SNAP = 2.5, P = g => ATFabric.xy(g.lat, g.lon, o); let raw = [], stand = false;
  // Ways of the stand-in maps have no node ids, are cut at the edges of tiles and often lose the point they share at a junction:
  // points within SNAP metres are one, and an end that stops on another street is joined to it.
  const near = g => { const p = P(g), cx = Math.floor(p[0] / SNAP), cy = Math.floor(p[1] / SNAP);
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const n of cells.get((cx + i) + ',' + (cy + k)) || []) if (gap(n.p, p) <= SNAP) return n;
    const n = { p }; nodes.push(n); const c = cx + ',' + cy; (cells.get(c) || cells.set(c, []).get(c)).push(n); return n; };
  j.elements.forEach(e => {
    if (e.type !== 'way' || !e.geometry || !canWalk(e.tags || {})) return; const own = e.nodes && e.nodes.length === e.geometry.length; if (!own) stand = true;
    let was = null; e.geometry.forEach((g, i) => { if (!g) { was = null; return; } let n = own ? ids.get(e.nodes[i]) : near(g); if (!n) { n = { p: P(g) }; nodes.push(n); ids.set(e.nodes[i], n); } if (was && was !== n) raw.push([was, n, e.tags.highway === 'steps', /^(?!no$)./.test(e.tags.bridge || e.tags.tunnel || '')]); was = n; });
  });
  if (!raw.length) return null; if (stand) { raw = joinCrossings(raw, nodes); joinEnds(raw, nodes); }
  // Pieces of 40 m at most, so that the slope is read often and a door is never far from a point of the network.
  nodes.forEach(n => { n.z = T ? ATTerrain.at(T, n.p[0], n.p[1]) : 0; n.adj = []; }); const edges = [];
  raw.forEach(([a, b, stairs]) => {
    const L = gap(a.p, b.p), k = Math.max(1, Math.ceil(L / 40)); let was = a;
    for (let i = 1; i <= k; i++) {
      let n = b; if (i < k) { const p = [a.p[0] + (b.p[0] - a.p[0]) * i / k, a.p[1] + (b.p[1] - a.p[1]) * i / k]; n = { p, z: T ? ATTerrain.at(T, p[0], p[1]) : 0, adj: [], cut: true }; nodes.push(n); }
      const len = L / k, e = { a: was, b: n, len, f: Math.max(stairs ? 2 : 1, T && len > 1 ? uphill(Math.max(-0.6, Math.min(0.6, (n.z - was.z) / Math.max(len, 10)))) : 1) }; edges.push(e); was.adj.push([n, e]); n.adj.push([was, e]); was = n;
    }
  });
  // Start at the nearest point of a network that leads somewhere: not on a path of a courtyard that is joined to nothing.
  let start = null, sd = Infinity, most = 0; const parts = [];
  nodes.forEach(n => { if (n.part != null || !n.adj.length) return; const l = [n]; n.part = parts.length; for (let i = 0; i < l.length; i++) l[i].adj.forEach(([m]) => { if (m.part == null) { m.part = n.part; l.push(m); } }); parts.push(l.length); most = Math.max(most, l.length); });
  nodes.forEach(n => { if (n.adj.length && (parts[n.part] >= 60 || parts[n.part] === most)) { const d = Math.hypot(...n.p); if (d < sd) { sd = d; start = n; } } });
  return sd > 1000 ? null : { nodes: nodes.filter(n => n.adj.length), edges, start, off: sd };
}
// The shortest walk from the start to every point (Dijkstra with a heap), into n.d. slope: count it.
function spread(G, slope) {
  const heap = [], push = (n, d) => { let i = heap.push([d, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; for (let i = 0; ;) { const l = 2 * i + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  G.nodes.forEach(n => { n.d = Infinity; }); G.start.d = G.off; push(G.start, G.off);
  while (heap.length) { const [d, n] = pop(); if (d > n.d) continue; for (const [m, e] of n.adj) { const nd = d + e.len * (slope ? e.f : 1); if (nd < m.d) { m.d = nd; push(m, nd); } } }
}

// ---------- The places ----------
function placesOf(j, o) {
  const out = [], P = g => ATFabric.xy(g.lat, g.lon, o);
  j.elements.forEach(e => {
    const t = e.tags || {}, need = by => NEEDS[by].map(n => !!n[2](t)); const time = need('time'), tr = need('tr'); if (t.access === 'private' || ![...time, ...tr].some(Boolean)) return;
    const rings = e.type === 'way' ? [e.geometry || []] : e.type === 'relation' ? (e.members || []).filter(m => m.role !== 'inner' && m.geometry).map(m => m.geometry) : [], r = rings.map(g => g.filter(Boolean).map(P)).filter(g => g.length > 1);
    const c = e.type === 'node' ? P(e) : r.length ? r[0].reduce((s, p) => [s[0] + p[0] / r[0].length, s[1] + p[1] / r[0].length], [0, 0]) : null;
    if (c) out.push({ p: c, r, name: t.name || '', time, tr, school: SCHOOL(t) });
  });
  return out;
}
const toLine = (p, u, v) => { const dx = v[0] - u[0], dy = v[1] - u[1], q = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - u[0] - q * dx, p[1] - u[1] - q * dy); };

// ---------- The answer ----------
// Everything the sheet draws and says, for the settings of the panel; kept until one of them changes.
function walkNow() {
  const by = walkBy(), slope = by === 'time' && $('slope').checked && !!walk.T, u = by === 'time' ? mPerMin() : 1, key = [by, slope, u].join(); if (walk.now && walk.now.key === key) return walk.now;
  const G = walk.G, lim = REACH[by].map(v => v * u), far = lim[2], N = { key, by, slope, u, lim, km: [0, 0, 0], d: ['', '', ''], edge: 0 };
  // Along an edge the walk comes from its nearer end: d + t·L from one, d + (1 − t)·L from the other.
  const kmOf = (add) => G.edges.forEach(e => {
    const L = e.len * (N.flat ? 1 : slope ? e.f : 1), da = e.a.d, db = e.b.d; if (Math.min(da, db) >= far) return;
    const top = Math.max(0, Math.min(1, (db - da + L) / (2 * L || 1))), cost = t => Math.min(da + t * L, db + (1 - t) * L), cuts = [0, top, 1]; lim.forEach(T => { const a = (T - da) / L, b = 1 - (T - db) / L; if (a > 0 && a < top) cuts.push(a); if (b > top && b < 1) cuts.push(b); }); cuts.sort((x, y) => x - y);
    let from = 0, band = -1; const end = t => { if (band >= 0 && t > from) add(e, from, t, band); };
    for (let i = 0; i + 1 < cuts.length; i++) { if (cuts[i + 1] - cuts[i] < 1e-9) continue; const c = cost((cuts[i] + cuts[i + 1]) / 2), k = lim.findIndex(T => c <= T); if (k !== band) { end(cuts[i]); from = cuts[i]; band = k; } }
    end(1);
  });
  if (slope) { N.flat = true; spread(G, false); N.flatKm = 0; kmOf((e, a, b) => { N.flatKm += e.len * (b - a) / 1000; }); N.flat = false; }
  spread(G, slope); N.lines = [[], [], []];
  kmOf((e, t0, t1, k) => {
    N.km[k] += e.len * (t1 - t0) / 1000; const at = t => (t === 0 ? e.a.p : t === 1 ? e.b.p : [e.a.p[0] + (e.b.p[0] - e.a.p[0]) * t, e.a.p[1] + (e.b.p[1] - e.a.p[1]) * t]);
    // A piece goes on from the last one; the points that only cut a long edge are left out.
    const l = N.lines[k], last = l[l.length - 1], a = at(t0), b = at(t1); if (last && last[last.length - 1] === a) { if (e.a.cut && t0 === 0) last[last.length - 1] = b; else last.push(b); } else l.push([a, b]);
  });
  // The walk to a place: along the streets to the one nearest to it (for a park or a school, to its edge), then straight on. Not
  // from any street around: that would lead through the buildings of the block.
  const C = 50, grid = new Map(); G.edges.forEach(e => { const k = Math.floor((e.a.p[0] + e.b.p[0]) / 2 / C) + ',' + Math.floor((e.a.p[1] + e.b.p[1]) / 2 / C); (grid.get(k) || grid.set(k, []).get(k)).push(e); });
  // f: [how far the place is from an edge, where on the edge]; the edges are 40 m long at most and stand in the cell of their middle.
  const from = (x0, x1, y0, y1, f) => { const l = []; let near = Infinity, best = Infinity; for (let x = Math.floor(x0 / C); x <= Math.floor(x1 / C); x++) for (let y = Math.floor(y0 / C); y <= Math.floor(y1 / C); y++) for (const e of grid.get(x + ',' + y) || []) { const [s, t] = f(e); if (s < Infinity) { const L = e.len * (slope ? e.f : 1); l.push([s, Math.min(e.a.d + t * L, e.b.d + (1 - t) * L)]); near = Math.min(near, s); } } l.forEach(([s, d]) => { if (s <= near + 10) best = Math.min(best, d + s); }); return best; };
  const onto = p => ({ a, b }) => { const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], t = Math.max(0, Math.min(1, ((p[0] - a.p[0]) * dx + (p[1] - a.p[1]) * dy) / (dx * dx + dy * dy || 1))); return [Math.hypot(p[0] - a.p[0] - t * dx, p[1] - a.p[1] - t * dy), t]; };
  const reach = q => {
    let d = Infinity; q.r.forEach(r => { const [w, e, s, n] = boundsOf(r); d = Math.min(d, from(w - 30, e + 30, s - 30, n + 30, g => { let m = Infinity, at = 0; for (const t of [0, 0.25, 0.5, 0.75, 1]) { const p = [g.a.p[0] + (g.b.p[0] - g.a.p[0]) * t, g.a.p[1] + (g.b.p[1] - g.a.p[1]) * t]; for (let i = 0; i + 1 < r.length; i++) { const c = toLine(p, r[i], r[i + 1]); if (c < m) { m = c; at = t; } } } return m <= 30 ? [m, at] : [Infinity]; })); });
    return d < Infinity ? d : from(q.p[0] - 100, q.p[0] + 100, q.p[1] - 100, q.p[1] + 100, onto(q.p));
  };
  const list = walk.places.filter(q => q[by].some(Boolean)).map(q => ({ ...q, d: reach(q) })).filter(q => q.d <= far).sort((a, b) => a.d - b.d);
  N.needs = NEEDS[by].map(([letter, name, , most], i) => { const got = []; list.forEach(q => { if (q[by][i] && !got.some(g => (q.name ? g.name === q.name : !g.name || by === 'tr') && gap(g.p, q.p) < 80)) got.push(q); }); return { letter, name, most, got, near: got[0] || null, in: got.filter(g => g.d <= (most || far)).length }; });
  N.places = list; N.noLevel = by === 'tr' ? walk.places.filter(q => q.school && !q.tr.some(Boolean) && reach(q) <= far).length : 0;
  if (walk.pop) { N.people = [0, 0, 0]; walk.pop.each((x, y, v) => { const d = from(x - 150, x + 150, y - 150, y + 150, onto([x, y])); lim.forEach((T, i) => { if (d <= T) N.people[i] += v; }); }); }
  return (walk.now = N);
}
const walkVal = (N, d) => (N.by === 'time' ? Math.max(1, Math.round(d / N.u)) + ' min' : fmt(Math.round(d / 10) * 10) + ' m');
const bandName = (N, i) => { const v = REACH[N.by], f = x => fmt(x); return `${i ? f(v[i - 1]) : 0}–${f(v[i])} ${N.by === 'time' ? 'min' : 'm'}`; };

// ---------- On the sheet ----------
function walkRows() {
  const N = walkNow(), T = N.by === 'time', upTo = i => (T ? `${REACH.time[i]} minutes` : `${fmt(REACH.tr[i])} m`), groups = [], notes = [];
  groups.push({ head: T ? 'Streets by walking time' : 'Streets by walking distance', unit: 'km', rows: REACH[N.by].map((_, i) => ({ sw: { walk: i }, label: bandName(N, i), val: fmt(N.km[i], 1) })).concat([{ sw: { ring: 1 }, label: 'The same in a straight line' }]) });
  groups.push(T ? { head: 'Nearest place of each kind', unit: `walk · number in ${REACH.time[2]} min`, rows: N.needs.map(n => ({ sw: { letter: n.letter }, label: n.name, val: n.near ? `${walkVal(N, n.near.d)} · ${fmt(n.in)}` : 'none' })) }
    : { head: 'Nearest place and the planning rule', unit: 'walk · rule', rows: N.needs.map(n => ({ sw: { letter: n.letter }, label: n.name, val: `${n.near ? walkVal(N, n.near.d) : 'none'} · ${fmt(n.most)} m` })) });
  if (N.people && N.people[2] >= 50) groups.push({ head: 'Residents', unit: 'GHS-POP 2025', rows: N.people.map((v, i) => ({ label: `Within ${upTo(i)}`, val: v < 50 ? 'under 50' : fmt(nice2(v)) })) });
  const more = N.slope && N.flatKm ? 1 - N.km.reduce((a, b) => a + b, 0) / N.flatKm : 0, off = walk.G.off;
  notes.push('A letter is the nearest place of its kind. The small dots are the other places.');
  if (T) notes.push(N.slope ? `The slope is counted, as the mean of the way there and the way back.${more >= 0.01 ? ` Because of it, ${pct(more)} fewer km of streets are within ${upTo(2)} than on flat ground.` : ' The ground is nearly flat, so it changes very little.'}` : walk.T ? 'The slope is not counted.' : 'The heights of the ground could not be loaded, so the slope is not counted.', `The walking speed on flat ground is ${walkSpeed()} km/h. Waiting at crossings is not counted.`);
  else notes.push('The rule is the approximate walking distance in the Turkish planning regulation (Mekânsal Planlar Yapım Yönetmeliği, article 12). It may be longer where few people live. The slope is not counted.', N.noLevel && `${N.noLevel === 1 ? '1 school does' : fmt(N.noLevel) + ' schools do'} not say in OpenStreetMap which level ${N.noLevel === 1 ? 'it is' : 'they are'}. Check ${N.noLevel === 1 ? 'it' : 'them'} on site.`);
  if (off > 60) notes.push(`The walk starts at the nearest street, ${fmt(nice2(off))} m from the middle of the area.`);
  return { groups, notes: notes.filter(Boolean) };
}
const walkSub = () => (walkBy() === 'time' ? `How far people can walk along the streets from the middle of the area in ${REACH.time.join(', ').replace(/, (\d+)$/, ' and $1')} minutes.` : 'How far services are along the streets from the middle of the area.');
// The first round scale at which the whole walk fits, and its box on the paper: as much around it as is loaded.
function walkScale() { const m = 2.06 * walkFar(); return ROUND.find(s => m * 1000 / s <= Math.min(PAGE.A.w, PAGE.A.h) - 4) || 250000; }
function ownBox(D, sc) { const A = PAGE.A, w = Math.min(A.w, D.w * 1000 / sc), h = Math.min(A.h, D.h * 1000 / sc); return { x: A.x + (A.w - w) / 2, y: A.y + (A.h - h) / 2, w, h }; }
const BANDW = [1.1, 0.75, 0.45];
function letterSign(st, x, y, t, r) { const c = st.walk[0], ink = dark(c) ? '#ffffff' : st.ink; return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${st.paper}" stroke-width="0.3"/><text x="${x}" y="${(+y + r * 0.36).toFixed(2)}" font-size="${(r * 1.1).toFixed(2)}" font-weight="700" fill="${ink}" text-anchor="middle">${t}</text>`; }
// The walk over the map: add(name of the layer, what it holds, its attributes); X and Y turn metres into mm.
function walkLayers(st, add, X, Y, k) {
  const N = walkNow(), LINES = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  add('Straight-line distances', N.lim.map(r => `<circle cx="${X(0)}" cy="${Y(0)}" r="${(r * k).toFixed(2)}"/>`).join(''), `fill="none" stroke="${st.faint}" stroke-width="0.15" stroke-dasharray="1.6 1.2"`);
  add('Area of the other sheets', `<path d="M${data.ring.map(p => X(p[0]) + ' ' + Y(p[1])).join('L')}Z"/>`, `fill="none" stroke="${st.ink}" stroke-width="0.25" stroke-linejoin="round"`);
  for (let i = 2; i >= 0; i--) add('Walk ' + bandName(N, i), N.lines[i].length ? `<path d="${N.lines[i].map(l => 'M' + l.map(p => X(p[0]) + ' ' + Y(p[1])).join('L')).join('')}" stroke="${st.walk[i]}" stroke-width="${BANDW[i]}"/>` : '', LINES);
  const near = new Set(N.needs.map(n => n.near)); add('Places', N.places.filter(q => !near.has(q)).map(q => `<circle cx="${X(q.p[0])}" cy="${Y(q.p[1])}" r="0.55"/>`).join(''), `fill="${st.ink}" stroke="${st.paper}" stroke-width="0.15"`);
  // Letters that would cover each other are put side by side.
  const put = []; add('Nearest places', N.needs.filter(n => n.near).map(n => { let x = +X(n.near.p[0]), y = +Y(n.near.p[1]); for (let g = 0; g < 12 && put.some(p => Math.hypot(p[0] - x, p[1] - y) < 4.4); g++) x += 4.5; put.push([x, y]); return letterSign(st, x.toFixed(2), y.toFixed(2), n.letter, 2.2); }).join(''));
  add('Start', `<circle cx="${X(0)}" cy="${Y(0)}" r="1.5" fill="${st.paper}" stroke="${st.ink}" stroke-width="0.8"/>`);
}
