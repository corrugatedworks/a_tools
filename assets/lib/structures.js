// a_tools structures: what stands on a site and is not a house. Bridges with their ramps, piers, arches and cables,
// aqueducts, town gates, thin dams, towers of known kinds (lighthouse, water tower, chimney …), open roofs on posts, and the
// walls inside old sites. Local metres. A solid is { outer, holes, z0, zm, z1, height, known, est, tags, lod2 } as in
// ATFabric.masses: lod2.tris are closed triangles of [x, y, dz], dz above zm (0: the foot). What the map does not say is a
// rule here, and the solid says so (known: false). Needs ATFabric, ATModel, Clipper and earcut.
(function () {
const F = () => window.ATFabric, M = () => window.ATModel, CL = () => window.ClipperLib || ClipperLib, K = 1000;
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : null; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const signed = r => F().signedArea(r), size = r => Math.abs(signed(r)), ccw = r => (signed(r) < 0 ? r.slice().reverse() : r), inside = (p, r) => F().inside(p, r);
const mid = r => [0, 1].map(k => r.reduce((s, p) => s + p[k], 0) / r.length), median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const box = r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
const meet = (a, b, e = 0) => a[0] <= b[2] + e && b[0] <= a[2] + e && a[1] <= b[3] + e && b[1] <= a[3] + e;
const path = r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) })), back = r => r.map(p => [p.X / K, p.Y / K]);
function clip(a, b, type) {
  const C = CL(), c = new C.Clipper(), s = new C.Paths(); c.AddPath(path(ccw(a)), 0, true); b.forEach(q => c.AddPath(path(ccw(q)), 1, true)); c.Execute(type, s, 1, 1);
  return s.map(back).filter(r => r.length > 2 && signed(r) > 0.05);
}
const block = (rings, a, b) => [...M().walls(rings, a, b), ...M().cap(rings, a, false), ...M().cap(rings, b, true)];
// The nearest point of a line: { d, s: how far along, i, p, u: direction }.
function onLine(p, pts) {
  let best = null, s = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], L = dist(a, b); if (L < 1e-6) continue;
    const t = clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L), 0, 1), q = lerp(a, b, t), d = dist(p, q);
    if (!best || d < best.d) best = { d, s: s + t * L, i, p: q, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] }; s += L;
  }
  return best;
}
const long = pts => pts.reduce((s, p, i) => s + (i ? dist(p, pts[i - 1]) : 0), 0);
const plain = (pts, e) => { if (pts.length < 3) return pts; const a = pts[0], b = pts[pts.length - 1], L = dist(a, b); let k = 0, m = e; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], d = L < 1e-6 ? dist(p, a) : onLine(p, [a, b]).d; if (d > m) { m = d; k = i; } } return k ? [...plain(pts.slice(0, k + 1), e).slice(0, -1), ...plain(pts.slice(k), e)] : [a, b]; };
// The two edges of a band along a line, a pair of points at each of its points; mitred where it turns, never further out than twice the width.
function edges(pts, w) {
  const n = pts.length, dir = i => { const L = dist(pts[i], pts[i + 1]) || 1; return [(pts[i + 1][0] - pts[i][0]) / L, (pts[i + 1][1] - pts[i][1]) / L]; };
  return pts.map((p, i) => { const u = dir(Math.max(0, i - 1)), v = dir(Math.min(n - 2, i)), k = Math.max(0.5, 1 + u[0] * v[0] + u[1] * v[1]), m = [(-u[1] - v[1]) / k * w / 2, (u[0] + v[0]) / k * w / 2]; return [[p[0] + m[0], p[1] + m[1]], [p[0] - m[0], p[1] - m[1]]]; });   // [left, right]
}

// One opening of an arcade between two cross sections [left, right]: a pier's half at each end and an arch between, H high.
// Built on its own, so it is closed; its feet are at 0.
function arch(A, B, H) {
  const L = (dist(A[0], B[0]) + dist(A[1], B[1])) / 2, ph = clamp(0.1 * L, 0.35, 1.5) / L, a = L / 2 - ph * L, crown = H - clamp(0.1 * H, 0.8, 1.6), rise = Math.min(a, crown - 0.4), sp = crown - rise, N = 8;
  const ring = [[0, 0], [ph, 0], [ph, sp]]; for (let k = 1; k < N; k++) { const t = Math.PI * (1 - k / N); ring.push([0.5 + Math.cos(t) * a / L, sp + Math.sin(t) * rise]); }
  ring.push([1 - ph, sp], [1 - ph, 0], [1, 0], [1, H], [0, H]);
  const at = (q, k) => [...lerp(A[k], B[k], q[0]), q[1]], out = [];
  M().cap([ring], 0, true).forEach(t => { out.push(t.map(q => at(q, 1)), t.map(q => at(q, 0)).reverse()); });
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; out.push([at(q, 1), at(p, 1), at(p, 0)], [at(q, 1), at(p, 0), at(q, 0)]); });
  const v = out.reduce((s, [p, q, r]) => s + p[0] * (q[1] * r[2] - r[1] * q[2]) - p[1] * (q[0] * r[2] - r[0] * q[2]) + p[2] * (q[0] * r[1] - r[0] * q[1]), 0);
  return v < 0 ? out.map(t => t.slice().reverse()) : out;
}
const quad = (A, B) => ccw([A[1], B[1], B[0], A[0]]);

// ---------- Bridges ----------
const CLEAR = { car: 5, rail: 5, canal: 5, foot: 3 }, SLOPE = { car: 0.06, rail: 0.03, foot: 0.12, canal: 0.001 }, THICK = 1.2, BAY = w => (w < 3 ? 5 : 8);
const ARCHED = r => !/beam|truss|suspension|cable|cantilever|floating|simple/.test(r.structure || '') && !!(r.bridge === 'aqueduct' || (r.historic && !/^(no|memorial|railway)$/.test(r.historic)) || /stone|brick|masonry|granite|limestone|sandstone/.test(r.material || ''));
const hung = r => /suspension/.test(r.structure || ''), stayed = r => /suspension|cable/.test(r.structure || '');
// Bridges as solids. Ways that meet end to end are one bridge: only its outer ends, and places where an ordinary road joins it,
// lie on the ground, and between them it runs straight. Where a road or a railway passes under it there is room for it (5 m,
// a path 3 m), and the roads that lead to it climb to it (6 %, a railway 3 %) on a bank. A height in the map comes first. Piers
// where the deck is high, at the places in the map when it has them. An old or a stone bridge has arches, a suspension
// bridge with mapped towers its cables. supports: { p, ring, h, low, pylon }; covered(p): something else carries the deck there.
function bridges(roads, rails, ground, { supports = [], covered = () => false } = {}) {
  const out = [], cls = r => (r.rail ? 'rail' : r.canal ? 'canal' : r.car === false || /^(foot|path|cycle|bridle|steps)/.test(r.kind || '') ? 'foot' : 'car');
  const all = [...roads.map(r => ({ ...r })), ...rails.map(r => ({ ...r, width: r.width || 4, rail: true }))].filter(r => !r.tunnel && r.pts.length > 1 && !r.area).map(r => ({ ...r, cls: cls(r), layer: r.layer == null ? (r.bridge ? 1 : 0) : r.layer }));
  const key = p => Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10), ends = w => [w.pts[0], w.pts[w.pts.length - 1]];
  let ways = all.filter(r => r.bridge && long(r.pts) >= 1).map(r => ({ ...r, pts: r.pts.filter((p, i) => !i || dist(p, r.pts[i - 1]) > 0.05) })); if (!ways.length) return out;
  const land = all.filter(r => !r.bridge), landAt = new Map(); land.forEach(w => { w.box = box(w.pts); w.pts.forEach((p, i) => { const k = key(p); (landAt.get(k) || landAt.set(k, []).get(k)).push([w, i]); }); });
  const joins = (k, c) => (landAt.get(k) || []).some(([w]) => w.cls === c);
  // Split where another bridge meets in the middle, then join the ways that only carry on.
  const endAt = new Map(), mark = () => { endAt.clear(); ways.forEach(w => ends(w).forEach((p, e) => { const k = key(p); (endAt.get(k) || endAt.set(k, []).get(k)).push([w, e]); })); };
  mark(); ways = ways.flatMap(w => { const res = []; let from = 0; for (let i = 1; i < w.pts.length - 1; i++) if (endAt.has(key(w.pts[i]))) { res.push({ ...w, pts: w.pts.slice(from, i + 1) }); from = i; } res.push({ ...w, pts: w.pts.slice(from) }); return res; });
  for (let again = true; again;) {
    again = false; mark();
    for (const [k, l] of endAt) {
      if (l.length !== 2 || l[0][0] === l[1][0]) continue; const [[a, ea], [b, eb]] = l;
      if (a.gone || b.gone || a.cls !== b.cls || a.layer !== b.layer || Math.abs(a.width - b.width) > 0.6 || (a.height || 0) !== (b.height || 0) || joins(k, a.cls) || ARCHED(a) !== ARCHED(b)) continue;
      const pa = ea ? a.pts : a.pts.slice().reverse(), pb = eb ? b.pts.slice().reverse() : b.pts; a.gone = b.gone = true; ways.push({ ...a, gone: false, pts: [...pa, ...pb.slice(1)], name: a.name || b.name, structure: a.structure || b.structure }); again = true;
    }
    ways = ways.filter(w => !w.gone);
  }
  mark();
  // The levels of the ends: an outer end lies on the ground, one between two bridges in between.
  const Z = new Map(), fixed = new Set();
  endAt.forEach((l, k) => { const p = l[0][0].pts[l[0][1] ? l[0][0].pts.length - 1 : 0]; Z.set(k, ground(p[0], p[1])); if (l.length === 1 || l.some(([w]) => joins(k, w.cls))) fixed.add(k); });
  const comp = new Map(), find = k => { while (comp.get(k) !== k) k = comp.get(k); return k; }; endAt.forEach((_, k) => comp.set(k, k)); ways.forEach(w => { const [a, b] = ends(w).map(key); comp.set(find(a), find(b)); });
  const held = new Set([...fixed].map(find)); endAt.forEach((_, k) => { if (!held.has(find(k))) fixed.add(k); });
  const loose = [...endAt.keys()].filter(k => !fixed.has(k));
  for (let it = 0; it < 80 && loose.length; it++) loose.forEach(k => { let s = 0, n = 0; endAt.get(k).forEach(([w, e]) => { const L = w.L || (w.L = Math.max(1, long(w.pts))); s += Z.get(key(ends(w)[1 - e])) / L; n += 1 / L; }); Z.set(k, s / n); });
  // Stations along each bridge, at most 6 m apart.
  ways.forEach(w => {
    const st = []; let s = 0; w.pts.forEach((p, i) => { if (i) { const a = w.pts[i - 1], L = dist(a, p), n = Math.max(1, Math.ceil(L / 6)); for (let k = 1; k <= n; k++) st.push({ p: k === n ? p : lerp(a, p, k / n), s: s + L * k / n }); s += L; } else st.push({ p, s: 0 }); });
    const [a, b] = ends(w).map(key), za = Z.get(a), zb = Z.get(b); w.len = s; w.st = st; w.box = box(w.pts); w.arched = ARCHED(w);
    st.forEach(q => { q.g = ground(q.p[0], q.p[1]); q.z = Math.max(za + (zb - za) * q.s / s, q.g + 0.4) + 0.3; });
    const low = Math.min(...st.map(q => q.g)), up = w.height && w.cls !== 'foot' ? low + w.height : 0, da = fixed.has(a), db = fixed.has(b);
    if (up) st.forEach(q => { const d = Math.min(da ? q.s : Infinity, db ? s - q.s : Infinity), e = da && q.s === d ? za : zb; q.z = Math.max(q.z, Math.min(up, e + 4 + 2 * SLOPE[w.cls] * d)); });
    // An old bridge whose ground is too coarse to show what it crosses: it rises a little towards its middle.
    else if (w.arched && Math.max(...st.map(q => q.z - q.g)) < 3) { w.risen = true; st.forEach(q => { q.z = Math.max(q.z, Math.min(low + 5.3, q.g + 0.3 + 0.1 * Math.min(q.s, s - q.s))); }); }
  });
  // The room under a bridge, the lower bridges first. What is lifted lifts what leads to it.
  const lift = new Map(), under = new Set(), near = (w, p) => ends(w).concat(w.pts).some(q => dist(p, q) < 0.3);
  const spread = first => {   // from the highest down; an entry is [z, bridge, station] or [z, key]
    const todo = []; todo.push = e => { let i = todo.length; todo[i] = e; for (; i;) { const u = (i - 1) >> 1; if (todo[u][0] >= e[0]) break; todo[i] = todo[u]; todo[u] = e; i = u; } };
    const next = () => { const top = todo[0], e = todo.pop(); if (!todo.length) return top; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= todo.length) break; if (c + 1 < todo.length && todo[c + 1][0] > todo[c][0]) c++; if (todo[c][0] <= e[0]) break; todo[i] = todo[c]; i = c; } todo[i] = e; return top; };
    first.forEach(e => todo.push(e));
    const put = (w, i, z) => { if (z > w.st[i].z + 1e-6) { w.st[i].z = z; todo.push([z, w, i]); } };
    let guard = 0;
    while (todo.length && guard++ < 200000) {
      const [z, w, i] = next();
      if (i != null) {
        if (z < w.st[i].z - 1e-6) continue; const sl = SLOPE[w.cls];
        [i - 1, i + 1].forEach(j => { if (w.st[j]) put(w, j, z - sl * Math.abs(w.st[j].s - w.st[i].s)); });
        if (i === 0 || i === w.st.length - 1) { const k = key(w.st[i].p); endAt.get(k).forEach(([o, e]) => put(o, e ? o.st.length - 1 : 0, z)); if (z > (lift.get(k) || [-Infinity])[0] && z > w.st[i].g + 0.9) { lift.set(k, [z, w.cls]); todo.push([z, k, null]); } }
      } else {
        const [zk, c] = lift.get(w); if (z < zk - 1e-6) continue;
        (landAt.get(w) || []).forEach(([r, at]) => {
          if (r.cls !== c || under.has(r)) return; const sl = ramp(r);
          [at - 1, at + 1].forEach(j => { const q = r.pts[j]; if (!q) return; const kq = key(q), v = z - sl * dist(q, r.pts[at]); r.ramped = true; if (v > ground(q[0], q[1]) + 0.3 && v > (lift.get(kq) || [-Infinity])[0] + 1e-6) { lift.set(kq, [v, c]); todo.push([v, kq, null]); } });
        });
      }
    }
  };
  const ramp = r => (r.kind === 'steps' ? 0.5 : r.cls === 'foot' ? 0.3 : r.kind === 'service' ? 0.12 : SLOPE[r.cls]);
  const cross = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], k = r[0] * s[1] - r[1] * s[0]; if (Math.abs(k) < 1e-9) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / k, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / k; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [lerp(a, b, t), t, u] : null; };
  const crossings = (w, o) => { const res = []; if (!meet(w.box, o.box)) return res; for (let i = 0; i + 1 < w.pts.length; i++) { const bi = box([w.pts[i], w.pts[i + 1]]); if (!meet(bi, o.box)) continue; for (let j = 0; j + 1 < o.pts.length; j++) { const x = cross(w.pts[i], w.pts[i + 1], o.pts[j], o.pts[j + 1]); if (x && !(near(w, x[0]) && near(o, x[0]))) res.push(x[0]); } } return res; };
  const level = (w, p) => { const s = onLine(p, w.pts).s, i = Math.max(1, w.st.findIndex(q => q.s >= s - 1e-6)), a = w.st[i - 1], b = w.st[i] || a; return a.z + (b.z - a.z) * (b.s > a.s ? clamp((s - a.s) / (b.s - a.s), 0, 1) : 0); };
  const deep = w => (w.cls === 'foot' ? 0.6 : THICK), layers = [...new Set(ways.map(w => w.layer))].sort((a, b) => a - b);
  ways.forEach(w => { w.over = land.flatMap(o => crossings(w, o).map(p => { under.add(o); return [p, o]; })); });
  layers.forEach(L => {
    const todo = [];
    ways.filter(w => w.layer === L).forEach(w => {
      const need = w.over.map(([p, o]) => [p, ground(p[0], p[1]), o]); ways.forEach(o => { if (o.layer < L) crossings(w, o).forEach(p => need.push([p, level(o, p), o])); });
      need.forEach(([p, z, o]) => { const s = onLine(p, w.pts).s, top = z + CLEAR[o.cls] + deep(w), r = o.width / 2 + 2; let hit = false; w.st.forEach((q, i) => { if (Math.abs(q.s - s) <= r) { hit = true; if (top > q.z) { q.z = top; todo.push([top, w, i]); } } }); if (!hit) w.st.map((q, i) => [Math.abs(q.s - s), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, i]) => { if (top > w.st[i].z) { w.st[i].z = top; todo.push([top, w, i]); } }); });
    });
    ways.forEach(w => w.st.forEach((q, i) => { if (w.layer === L && w.st.length > 2 && !w.risen) todo.push([q.z, w, i]); }));
    spread(todo);
  });
  // The decks.
  const ofRoads = [], tagsOf = w => ({ name: w.name || '', bridge: 'yes' }), base = w => ({ holes: [], bridge: true, est: 'bridge', known: !!w.height, tags: tagsOf(w), landmark: '' });
  ways.sort((a, b) => !!a.rail - !!b.rail).forEach(w => {
    const E = edges(w.st.map(q => q.p), Math.max(2, w.width)), t = deep(w); w.decks = [];
    const bay = BAY(w.width), H = w.st.map(q => q.z - q.g);
    if (w.arched && Math.max(...H) >= 3) {   // openings of one size over the whole length, cut at its corners
      let run = 0; const cuts = [0]; w.st.forEach((q, i) => { if (!i) return; const corner = i === w.st.length - 1 || w.pts.includes(q.p); if (!corner) return; const L = q.s - run, n = Math.max(1, Math.round(L / bay)); for (let k = 1; k <= n; k++) cuts.push(run + L * k / n); run = q.s; });
      const P = cuts.map(s => { const i = Math.max(1, w.st.findIndex(q => q.s >= s - 1e-6)), a = w.st[i - 1], b = w.st[i], u = clamp((s - a.s) / (b.s - a.s), 0, 1); return { e: [0, 1].map(k => lerp(E[i - 1][k], E[i][k], u)), z: a.z + (b.z - a.z) * u, p: lerp(a.p, b.p, u) }; });
      for (let i = 0; i + 1 < P.length; i++) {
        const A = P[i], B = P[i + 1], ring = quad(A.e, B.e), m = lerp(A.p, B.p, 0.5); if (dist(A.p, B.p) < 0.3 || size(ring) < 0.2 || covered(m)) continue; const g = Math.min(...ring.map(q => ground(q[0], q[1]))), z = (A.z + B.z) / 2, h = z - g;
        if (!w.rail) ofRoads.push(ring); w.decks.push(ring);
        const open = h >= 2.6 && dist(A.p, B.p) > 2.5; out.push({ ...base(w), outer: ring, z0: open ? g : Math.min(g, z - THICK), zm: open ? g : undefined, z1: z, height: h, ...(open ? { lod2: { tris: arch(A.e, B.e, h), h }, arch: true } : {}) });
      }
      return;
    }
    for (let i = 0; i + 1 < w.st.length; i++) {
      const A = w.st[i], B = w.st[i + 1], L = B.s - A.s; if (L < 0.2) continue; const u = [(B.p[0] - A.p[0]) / L * 0.05, (B.p[1] - A.p[1]) / L * 0.05], last = i + 2 === w.st.length;
      const steps = Math.max(1, Math.ceil(Math.abs(B.z - A.z) / 0.25));
      for (let k = 0; k < steps; k++) {
        const at = v => [0, 1].map(e => lerp(E[i][e], E[i + 1][e], v)), a = at(k / steps), b0 = at((k + 1) / steps), b = last && k + 1 === steps ? b0 : b0.map(p => [p[0] + u[0], p[1] + u[1]]), ring = quad(a, b), m = mid(ring), z = A.z + (B.z - A.z) * (k + 0.5) / steps;
        if (size(ring) < 0.1 || covered(m)) continue; if (!w.rail) ofRoads.push(ring); else if (ofRoads.some(o => Math.abs(o[0][0] - m[0]) < 50 && Math.abs(o[0][1] - m[1]) < 50 && inside(m, o))) continue;
        w.decks.push(ring); out.push({ ...base(w), outer: ring, z0: z - t, z1: z, height: t });
      }
    }
  });
  // The banks of the roads that lead up to them.
  land.filter(r => r.ramped).forEach(r => {
    const sl = ramp(r), E = edges(r.pts, r.width);
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const [za, zb] = [r.pts[i], r.pts[i + 1]].map(p => { const v = lift.get(key(p)); return v && v[1] === r.cls ? v[0] : -Infinity; }), L = dist(r.pts[i], r.pts[i + 1]); if (L < 0.2 || (za === -Infinity && zb === -Infinity)) continue;
      const n = Math.ceil(L / Math.max(0.8, Math.min(5, 0.25 / sl)));
      for (let k = 0; k < n; k++) {
        const s = L * (k + 0.5) / n, z = Math.max(za - sl * s, zb - sl * (L - s)), m = lerp(r.pts[i], r.pts[i + 1], (k + 0.5) / n); if (z < ground(m[0], m[1]) + 0.3) continue;
        const ring = quad([0, 1].map(e => lerp(E[i][e], E[i + 1][e], k / n)), [0, 1].map(e => lerp(E[i][e], E[i + 1][e], (k + 1) / n))); if (size(ring) < 0.1) continue; const g = Math.min(...ring.map(q => ground(q[0], q[1])));
        out.push({ ...base(r), known: false, outer: ring, z0: g - 0.2, z1: z, height: z - g, ramp: true });
      }
    }
  });
  // Piers: those of the map, or one about every 25 m (or as far apart as the bridge is high), beside the roads under it.
  const busy = p => land.some(o => under.has(o) && meet([p[0], p[1], p[0], p[1]], o.box, 15) && onLine(p, o.pts).d < o.width / 2 + 1.2);
  const pier = (w, p, u, wide, thin, top) => { const g = ground(p[0], p[1]), n = [-u[1], u[0]], q = (a, b) => [p[0] + u[0] * a + n[0] * b, p[1] + u[1] * a + n[1] * b], ring = ccw([q(-thin, -wide), q(thin, -wide), q(thin, wide), q(-thin, wide)]); if (top - g < 1 || covered(p)) return; out.push({ ...base(w), known: false, outer: ring, z0: Math.min(...ring.map(c => ground(c[0], c[1]))), z1: top, height: top - g, pier: true }); };
  const used = new Set();
  ways.forEach(w => {
    if (w.arched && w.decks.length && Math.max(...w.st.map(q => q.z - q.g)) >= 3) { supports.forEach(s => { if (onLine(s.p, w.pts).d < w.width / 2 + 3) used.add(s); }); return; }
    const mine = supports.filter(s => !s.pylon && !s.ring && onLine(s.p, w.pts).d < w.width / 2 + 3), wide = Math.min(w.width / 2 * 0.7, 4), at = s => { const i = Math.max(1, w.st.findIndex(q => q.s >= s - 1e-6)), a = w.st[i - 1], b = w.st[i], L = dist(a.p, b.p) || 1; return [lerp(a.p, b.p, clamp((s - a.s) / (b.s - a.s || 1), 0, 1)), [(b.p[0] - a.p[0]) / L, (b.p[1] - a.p[1]) / L]]; };
    if (mine.length) { mine.forEach(s => { const o = onLine(s.p, w.pts); if (used.has(s)) return; used.add(s); pier(w, o.p, o.u, wide, 0.75, level(w, s.p) - deep(w)); }); return; }
    if (stayed(w) || supports.some(s => s.ring && onLine(s.p, w.pts).d < w.width / 2 + 3)) return;
    const hi = Math.max(...w.st.map(q => q.z - q.g)); if (hi < 6) return; const gap = Math.max(25, hi), n = Math.round(w.len / gap);
    for (let k = 1; k < n; k++) for (const d of [0, 3, -3, 6, -6, 9, -9]) { const [p, u] = at(w.len * k / n + d); if (busy(p)) continue; if (level(w, p) - ground(p[0], p[1]) >= 5) pier(w, p, u, wide, Math.min(1.5, 0.6 + hi / 60), level(w, p) - deep(w)); break; }
  });
  // Piers and towers that the map draws as areas. A height below 0 counts down from the deck.
  // An area that starts in the air is a beam between two legs: one drawn much taller than a beam would close the gate of the tower.
  supports.filter(s => s.ring && !s.built && !(s.low > 0 && s.h - s.low > 12)).forEach(s => {
    const w = ways.map(w => [w, onLine(s.p, w.pts).d]).sort((a, b) => a[1] - b[1])[0]; if (!w || w[1] > 40 || (w[0].arched && w[1] < 3)) return;
    const g = Math.min(...s.ring.map(q => ground(q[0], q[1]))), deck = level(w[0], s.p), top = s.h != null ? (s.low < 0 ? deck + s.h : g + s.h) : deck - deep(w[0]), z0 = s.low > 0 ? g + s.low : g; if (top - z0 < 0.5) return;
    out.push({ ...base(w[0]), known: s.h != null, outer: ccw(s.ring), z0, z1: top, height: top - z0, pier: true });
  });
  // The main cables of a suspension bridge, from tower to tower and down to its ends. Two for the whole bridge, however many decks it has.
  const nets = new Map();
  ways.filter(hung).forEach(w => {
    const T = []; supports.filter(s => s.pylon && s.h && onLine(s.p, w.pts).d < w.width / 2 + 25).forEach(s => { const q = onLine(s.p, w.pts), g = s.low < 0 ? level(w, s.p) : Math.min(...w.st.map(x => x.g)), t = T.find(t => Math.abs(t.s - q.s) < 40); if (t) { t.z = Math.max(t.z, g + s.h); t.n++; t.p = [t.p[0] + (s.p[0] - t.p[0]) / t.n, t.p[1] + (s.p[1] - t.p[1]) / t.n]; } else T.push({ s: q.s, p: s.p, z: g + s.h, n: 1 }); });
    const near = [...nets.values()].find(n => n.T.every(t => T.some(q => dist(q.p, t.p) < 60))); if (T.length < 2) return; if (near) near.ways.push(w); else nets.set(w, { T, ways: [w] });
  });
  nets.forEach(({ T, ways: W }) => {
    T.sort((a, b) => a.s - b.s); const a = T[0].p, b = T[T.length - 1].p, L = dist(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], S = p => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], D = p => -(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0];
    const between = W.flatMap(w => w.st.filter(q => S(q.p) > 0 && S(q.p) < L).flatMap(q => [D(q.p) - w.width / 2, D(q.p) + w.width / 2])); if (!between.length) return;
    const z = s => { const q = W[0].st.reduce((m, q) => (Math.abs(S(q.p) - s) < Math.abs(S(m.p) - s) ? q : m)); return q.z; }, so = W.flatMap(w => w.st.map(q => S(q.p))), t = T.map(q => [S(q.p), q.z]);
    const s0 = Math.max(Math.min(...so), t[0][0] - 0.45 * L), down = (p, q) => Array.from({ length: 8 }, (_, k) => [p[0] + (q[0] - p[0]) * k / 8, p[1] + (q[1] - p[1]) * k / 8]), pts = t[0][0] - s0 > 1 ? down([s0, z(s0)], t[0]) : [];
    t.forEach(([s, h], i) => { if (i) { const [s0, h0] = t[i - 1], low = z((s0 + s) / 2) + 3; for (let k = 1; k < 24; k++) { const x = k / 24, e = 2 * x - 1, top = x < 0.5 ? h0 : h; pts.push([s0 + (s - s0) * x, low + (top - low) * e * e]); } } pts.push([s, h]); });
    const end = Math.min(Math.max(...so), t[t.length - 1][0] + 0.45 * L), last = t[t.length - 1]; if (end - last[0] > 1) pts.push(...down(last, [end, z(end)]).slice(1), [end, z(end)]);
    [Math.min(...between), Math.max(...between)].forEach(d => {
      const r = 0.6, at = (s, e) => [a[0] + u[0] * s - u[1] * (d + e), a[1] + u[1] * s + u[0] * (d + e)], zm = Math.min(...pts.map(p => p[1])) - 2;
      const R = pts.map(([s, y]) => [[...at(s, -r), y - r - zm], [...at(s, r), y - r - zm], [...at(s, r), y + r - zm], [...at(s, -r), y + r - zm]]);
      for (let i = 0; i + 1 < R.length; i++) {   // a piece for each length, so that one at the edge can be left out alone
        const tris = [], f = R[i], l = R[i + 1], h = Math.max(pts[i][1], pts[i + 1][1]) + r - zm; if (pts[i + 1][0] - pts[i][0] < 0.1) continue;
        for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; tris.push([l[j], f[j], f[k]], [l[k], l[j], f[k]]); }
        tris.push([f[0], f[1], f[2]], [f[0], f[2], f[3]], [l[2], l[1], l[0]], [l[3], l[2], l[0]]);
        out.push({ ...base(W[0]), known: false, outer: ccw([at(pts[i][0], -r), at(pts[i + 1][0], -r), at(pts[i + 1][0], r), at(pts[i][0], r)]), z0: Math.min(pts[i][1], pts[i + 1][1]) - r, zm, z1: zm + h, height: 2 * r, lod2: { tris: turned(tris), h }, cable: true });
      }
    });
  });
  return out;
}
const turned = tris => (tris.reduce((s, [p, q, r]) => s + p[0] * (q[1] * r[2] - r[1] * q[2]) - p[1] * (q[0] * r[2] - r[0] * q[2]) + p[2] * (q[0] * r[1] - r[0] * q[1]), 0) < 0 ? tris.map(t => t.slice().reverse()) : tris);

// ---------- Long, narrow outlines ----------
// The middle line of an outline that is a band (an aqueduct, a dam): { line, w, len }, or null when it is not one. The ring
// is parted in two sides at the pair of points that makes them run closest together.
function strip(ring) {
  const P = [...ring, ring[0]], per = long(P), N = 2 * Math.round(clamp(per / 2, 40, 200)), at = []; let s = 0, i = 0;
  for (let k = 0; k < N; k++) { const d = per * k / N; while (i + 2 < P.length && s + dist(P[i], P[i + 1]) < d) { s += dist(P[i], P[i + 1]); i++; } at.push(lerp(P[i], P[i + 1], clamp((d - s) / (dist(P[i], P[i + 1]) || 1), 0, 1))); }
  let best = null; for (let k = 0; k < N / 2; k++) { let c = 0; for (let t = 1; t < N / 2; t++) c += dist(at[(k + t) % N], at[(k - t + N) % N]); if (!best || c < best.c) best = { c, k }; }
  const a = [], b = []; for (let t = 0; t <= N / 2; t++) { a.push(at[(best.k + t) % N]); b.push(at[(best.k - t + N) % N]); }
  const mids = a.map(p => { const q = onLine(p, b); return [lerp(p, q.p, 0.5), q.d]; }), w = median(mids.map(m => m[1])); if (!(w > 0.3)) return null;
  let l = mids.filter(m => m[1] > 0.6 * w).map(m => m[0]); if (l.length < 3) return null;
  l = plain(l, Math.max(0.3, 0.12 * w));
  // On to the ends of the outline.
  const reach = (p, q) => { const L = dist(q, p) || 1, u = [(p[0] - q[0]) / L, (p[1] - q[1]) / L]; let d = 0; while (d < 3 * w + 3 && inside([p[0] + u[0] * (d + 0.25), p[1] + u[1] * (d + 0.25)], ring)) d += 0.25; return [p[0] + u[0] * d, p[1] + u[1] * d]; };
  l[0] = reach(l[0], l[1]); l[l.length - 1] = reach(l[l.length - 1], l[l.length - 2]);
  const len = long(l), real = size(ring) / len; return len > 4 * real && Math.abs(real - w) < 0.6 * w ? { line: l, w: real, len } : null;
}
// ---------- Aqueducts ----------
const AQUA = /aqueduct|aquädukt|acueducto|acquedotto|aqueduto|aqueduc|akwedukt|akvedukt|su ?kemer|vodovod.*most|акведук/i;
// Is this an aqueduct (or an old viaduct) that stands on arches? Asked of an area.
const isArcade = t => t.bridge === 'aqueduct' || t.historic === 'aqueduct' || t.man_made === 'aqueduct' || (/^(bridge|yes)$/.test(t.building || '') && AQUA.test(t.name || '') && !(t.amenity || t.shop || t.tourism === 'hotel' || t.office))
  || (t.building === 'bridge' && ARCHED({ ...t, structure: t['bridge:structure'] }));
// A row of openings along a band with one level top: the level in the map (ele), else the lowest ground plus the height.
function arcade(ring, t, ground, { h = null, known = false, est = null, name = '' } = {}) {
  const S = strip(ring); if (!S || S.w > 25) return null;
  const den = []; S.line.forEach((p, i) => { if (i) { const n = Math.ceil(dist(p, S.line[i - 1]) / 4); for (let k = 1; k <= n; k++) den.push(lerp(S.line[i - 1], p, k / n)); } else den.push(p); });
  const g = den.map(p => ground(p[0], p[1])), low = Math.min(...g), banks = Math.max(g[0], g[g.length - 1]) + 1, ele = num(t.ele), good = ele != null && ele > low + 2 && ele < low + 80;
  const top = good ? ele : low + (h || (banks > low + 6 ? banks - low : 10)), bay = BAY(S.w), E = edges(S.line, S.w), out = [], sure = good || (known && !!h);
  for (let i = 0; i + 1 < S.line.length; i++) {
    const n = Math.max(1, Math.round(dist(S.line[i], S.line[i + 1]) / bay));
    for (let k = 0; k < n; k++) {
      const [A, B] = [k / n, (k + 1) / n].map(v => [0, 1].map(e => lerp(E[i][e], E[i + 1][e], v))), r = quad(A, B), z0 = Math.min(...r.map(p => ground(p[0], p[1]))), H = top - z0; if (H < 0.4 || size(r) < 0.3) continue;
      const open = H >= 2.6 && dist(lerp(A[0], A[1], 0.5), lerp(B[0], B[1], 0.5)) > 2.5;
      out.push({ outer: r, holes: [], z0, zm: z0, z1: top, height: H, known: sure, est: sure ? null : est || 'type rule', wall: true, work: 'aqueduct', tags: { name: name || t.name || '', historic: 'aqueduct' }, landmark: name || t.name || '', ...(open ? { lod2: { tris: arch(A, B, H), h: H } } : {}) });
    }
  }
  return out.length ? out : null;
}

// ---------- Town gates ----------
const isGate = t => /^(city_gate|triumphal_arch)$/.test(t.historic || '') || /^(triumphal_arch|city_gate)$/.test(t.building || '');
// One closed solid of an outline with an arched way through it, or null when its outline is too broken for that. at(p): how
// far a point lies beside the middle of the way, half: half its width.
function through(ring, at, half, crown, rise, h, N) {
  const lines = Array.from({ length: N + 1 }, (_, k) => -half + 2 * half * k / N), E = 1e-7, z = d => crown - rise + rise * Math.sqrt(Math.max(0, 1 - (d / half) ** 2)), R = [];
  const on = new Map(), D = p => (on.has(p) ? on.get(p) : at(p));
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], a = at(p), b = at(q), near = lines.find(l => Math.abs(l - a) < 0.005); if (near != null) on.set(p, near); R.push(p); lines.map(l => [(l - a) / (b - a || E), l]).filter(([t, l]) => t > 0 && t < 1 && Math.abs(l - a) >= 0.005 && Math.abs(l - b) >= 0.005).sort((x, y) => x[0] - y[0]).forEach(([t, l]) => { const x = lerp(p, q, t); on.set(x, l); R.push(x); }); });
  if (lines.some(l => R.filter(p => D(p) === l).length !== 2)) return null;
  const out = M().cap([R], h, true), part = (a, b) => R.filter(p => D(p) >= a - E && D(p) <= b + E), T = (p, v) => [p[0], p[1], v];
  // The underside: the ground left and right of the way, the vault over it.
  [part(-Infinity, -half), part(half, Infinity)].forEach(r => { if (r.length > 2 && size(r) > 0.01) out.push(...M().cap([r], 0, false)); });
  for (let k = 0; k < N; k++) { const r = part(lines[k], lines[k + 1]); if (r.length < 3) return null; M().cap([r], 0, false).forEach(t => out.push(t.map(p => { const src = r.find(q => q[0] === p[0] && q[1] === p[1]); return T(p, z(D(src))); }))); }
  R.forEach((p, i) => {   // the faces outside, and the sides of the way
    const q = R[(i + 1) % R.length], a = D(p), b = D(q), m = (a + b) / 2, way = Math.abs(m) < half - E, zs = d => (way ? [z(d)] : Math.abs(Math.abs(d) - half) < E ? [0, z(d)] : [0]), poly = [...zs(a).slice().reverse().map(v => T(p, v)), ...zs(b).map(v => T(q, v)), T(q, h), T(p, h)];
    for (let k = 1; k + 1 < poly.length; k++) out.push([poly[0], poly[k], poly[k + 1]]);
  });
  [-half, half].forEach(l => { const [p, q] = R.filter(x => D(x) === l), v = z(l), t = [[T(p, 0), T(q, 0), T(q, v)], [T(p, 0), T(q, v), T(p, v)]]; const i = R.indexOf(p), after = R[(i + 1) % R.length], turn = (l < 0) === (D(after) >= l - E && Math.abs(D(after)) <= half + E); out.push(...(turn ? t : t.map(x => x.slice().reverse()))); });
  const fix = F().closedSolid(out) ? out : null; if (fix) return fix;
  const flip = out.slice(0, -4).concat(out.slice(-4).map(t => t.slice().reverse())); return F().closedSolid(flip) ? flip : null;
}
// A block with an arched way through it, along the road that runs through, else across its narrow side.
function gateway(ring, h, roads) {
  const B = F().obb(ring); if (!B || h < 4) return null; const bb = box(ring); let c = mid(ring), u = B.hl >= B.hw ? B.v : B.u, w = null;
  for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
    const a = r.pts[i], b = r.pts[i + 1], L = dist(a, b); if (L < 0.5 || !meet(box([a, b]), bb)) continue; const n = Math.ceil(L), hit = []; for (let k = 0; k <= n; k++) { const p = lerp(a, b, k / n); if (inside(p, ring)) hit.push(p); }
    if (hit.length > 2 && (w == null || (r.car && r.width > w))) { w = r.width; c = mid(hit); u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; }
  }
  const n = [-u[1], u[0]], ds = ring.map(p => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]), W = Math.max(...ds) - Math.min(...ds); if (W < 4) return null;
  const o = clamp(w || 0.33 * W, Math.min(2.5, 0.4 * W), 0.45 * W), room = Math.min(Math.max(...ds), -Math.min(...ds)); if (room < o / 2 + 0.4) c = [c[0] + n[0] * (Math.max(...ds) + Math.min(...ds)) / 2, c[1] + n[1] * (Math.max(...ds) + Math.min(...ds)) / 2];
  const crown = Math.min(0.62 * h, Math.max(1.9 * o, 3)), rise = Math.min(o / 2, crown * 0.6), far = 4 * (B.hl + B.hw), band = (a, b) => [[-far, a], [far, a], [far, b], [-far, b]].map(([x, y]) => [c[0] + u[0] * x + n[0] * y, c[1] + u[1] * x + n[1] * y]);
  const N = 8, whole = through(ccw(ring), p => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1], o / 2, crown, rise, h, N); if (whole) return whole;
  const tris = []; clip(ring, [band(-o / 2, o / 2)], 2).forEach(r => tris.push(...block([r], 0, h)));
  for (let k = 0; k < N; k++) { const a = -o / 2 + o * k / N, b = a + o / N, x = (a + b) / o, z = crown - rise + rise * Math.sqrt(1 - x * x); clip(ring, [band(a, b)], 0).forEach(r => tris.push(...block([r], z, h))); }
  return tris.length && F().closedSolid(tris) ? tris : null;
}
// The gates of a place: buildings of the kind (or with a gate's point in them) get their opening; an outline without a building
// tag stands as a gate; a point on a town wall becomes one in the wall. Gives the solids that are added.
function gates(list, buildings, walls, roads, ground) {
  const ways = roads.filter(r => !r.tunnel && !r.bridge && !r.area), out = [], open = b => { if (b.lod2 || b.gate || b.up) return; const t = gateway(b.outer, b.z1 - b.zm, ways); if (t) { b.lod2 = { tris: t, h: b.z1 - b.zm }; b.gate = true; } };
  buildings.forEach(b => { if (isGate({ ...b.whole, ...b.tags }) && !b.part && !b.ruin && !(b.holes || []).length) open(b); });
  const stand = (ring, h, known, name) => { const gs = ring.map(q => ground(q[0], q[1])), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2, t = gateway(ring, h, ways); out.push({ outer: ccw(ring), holes: [], z0, zm, z1: zm + h, height: h, known, est: known ? null : 'type rule', wall: true, work: 'gate', tags: { name, historic: 'city_gate' }, landmark: name, ...(t ? { lod2: { tris: t, h } } : {}) }); };
  list.filter(g => g.ring).forEach(g => { if (size(g.ring) > 8 && size(g.ring) < 3000 && !buildings.some(b => inside(mid(g.ring), b.outer))) stand(g.ring, g.h || clamp(0.9 * Math.sqrt(size(g.ring)), 7, 14), !!g.h, g.name); });
  list.filter(g => !g.ring).forEach(g => {
    const b = buildings.find(b => !b.ruin && inside(g.p, b.outer) && size(b.outer) < 1500); if (b) { open(b); return; }
    if (out.some(o => inside(g.p, o.outer) || dist(mid(o.outer), g.p) < 12) || buildings.some(b => b.gate && dist(mid(b.outer), g.p) < 25)) return;
    const w = walls.map(w => [w, onLine(g.p, w.pts)]).filter(q => q[1] && q[1].d < 8).sort((a, b) => a[1].d - b[1].d)[0]; if (!w) return; const { u, p } = w[1], n = [-u[1], u[0]], k = Math.min(8, w[0].w) / 2 + 1.2;
    stand([[-5, -k], [5, -k], [5, k], [-5, k]].map(([a, c]) => [p[0] + u[0] * a + n[0] * c, p[1] + u[1] * a + n[1] * c]), g.h || w[0].h + 2, !!g.h, g.name);
  });
  return out;
}

// ---------- Thin dams ----------
// A concrete dam under 30 m thick on ground that is too coarse for it (over 10 m): a wall up to 4 m over the lake. Better
// ground shows a dam itself, and so do wide banks of earth. The height in the map counts from the rock below, so it is not used.
function dams(list, water, ground, res) {
  if (!(res > 10)) return [];
  return list.flatMap(d => {
    const S = strip(d.ring); if (!S || S.w >= 30 || S.len < 20) return [];
    const lakes = water.filter(w => w.outer.some(p => onLine(p, S.line).d < S.w / 2 + 25) || S.line.some(p => onLine(p, [...w.outer, w.outer[0]]).d < S.w / 2 + 25) || inside(S.line[S.line.length >> 1], w.outer)).map(w => { const zs = w.outer.filter(p => onLine(p, S.line).d < 1500).map(p => ground(p[0], p[1])); return zs.length ? median(zs) : null; }).filter(z => z != null); if (!lakes.length) return [];
    const top = Math.max(...lakes) + 4, out = [], w = clamp(S.w, 4, 10), pts = []; S.line.forEach((p, i) => { if (i) { const n = Math.ceil(dist(p, S.line[i - 1]) / 12); for (let k = 1; k <= n; k++) pts.push(lerp(S.line[i - 1], p, k / n)); } else pts.push(p); });
    const E = edges(pts, w);
    for (let i = 0; i + 1 < pts.length; i++) { const r = quad(E[i], E[i + 1]), z0 = Math.min(...r.map(p => ground(p[0], p[1]))); if (top - z0 < 1 || size(r) < 1) continue; out.push({ outer: r, holes: [], z0, z1: top, height: top - z0, known: false, est: 'dam rule', wall: true, work: 'dam', tags: { name: d.name, waterway: 'dam' }, landmark: d.name }); }
    return out;
  });
}

// ---------- Towers of known kinds ----------
// A round body from its profile [[radius, height], …] around a point.
function lathe(p, prof, n = 14) {
  const out = [], at = (r, z, i) => [p[0] + r * Math.cos(i % n / n * 2 * Math.PI), p[1] + r * Math.sin(i % n / n * 2 * Math.PI), z], [r0, z0] = prof[0], [r1, z1] = prof[prof.length - 1];
  for (let i = 0; i < n; i++) {
    out.push([[p[0], p[1], z0], at(r0, z0, i + 1), at(r0, z0, i)]); if (r1 > 0) out.push([[p[0], p[1], z1], at(r1, z1, i), at(r1, z1, i + 1)]);
    for (let k = 0; k + 1 < prof.length; k++) { const [ra, za] = prof[k], [rb, zb] = prof[k + 1]; out.push([at(ra, za, i), at(ra, za, i + 1), rb > 0 ? at(rb, zb, i + 1) : [p[0], p[1], zb]]); if (rb > 0) out.push([at(ra, za, i), at(rb, zb, i + 1), at(rb, zb, i)]); }
  }
  return out;
}
const UPRIGHT = {
  lighthouse: (h, r) => [[r, 0], [0.7 * r, 0.78 * h], [r, 0.78 * h + 0.1], [r, 0.82 * h], [0.55 * r, 0.82 * h + 0.1], [0.55 * r, 0.93 * h], [0, h]],
  'water tower': (h, r) => [[0.35 * r, 0], [0.35 * r, 0.62 * h], [r, 0.74 * h], [r, 0.95 * h], [0, h]],
  chimney: (h, r) => [[r, 0], [0.7 * r, h]], windmill: (h, r) => [[r, 0], [0.7 * r, 0.78 * h], [0.8 * r, 0.79 * h], [0, h]],
  'cooling tower': (h, r) => [[r, 0], [0.72 * r, 0.45 * h], [0.62 * r, 0.75 * h], [0.68 * r, h]], 'wind turbine': (h, r) => [[r, 0], [0.55 * r, h - 4], [1.1 * r, h - 3.9], [1.1 * r, h]],
  silo: (h, r) => [[r, 0], [r, 0.9 * h], [0, h]], tank: (h, r) => [[r, 0], [r, h]]
};
const KIND = { lighthouse: 'lighthouse', water_tower: 'water tower', chimney: 'chimney', windmill: 'windmill', cooling_tower: 'cooling tower', silo: 'silo', storage_tank: 'tank', gasometer: 'tank', wind_turbine: 'wind turbine' };
const USUAL_R = { lighthouse: 3, 'water tower': 6, chimney: 1.3, windmill: 4, 'cooling tower': 30, 'wind turbine': 2, silo: 3, tank: 5 };
// What a thing of these kinds is, from its tags, or null.
const kindOf = t => KIND[t.man_made] || (t.building && KIND[t.building]) || (t['generator:source'] === 'wind' ? 'wind turbine' : null);
// Points and outlines without a building tag, as solids; buildings of a kind get its shape. A lighthouse on a larger outline
// is its house, kept low, with the tower on it.
function towers(list, buildings, ground) {
  const out = [], shaped = (k, p, h, r) => lathe(p, UPRIGHT[k](h, r));
  buildings.forEach(b => {
    const k = kindOf(b.tags || {}), a = size(b.outer), h = b.z1 - b.zm; if (!k || b.lod2 || b.up || b.zr != null || b.ruin || (b.holes || []).length || a < 3 || !/lighthouse|water tower|windmill|cooling/.test(k)) return;
    const B = F().obb(b.outer); if (!B) return; const round = B.hw / B.hl > 0.75, r = Math.min(B.hw, Math.sqrt(a / Math.PI)); let tris;
    if (k === 'lighthouse' && (a > 80 || !round) && h > 9) { const p = inside(mid(b.outer), b.outer) ? mid(b.outer) : B.c; if (!inside(p, b.outer)) return; tris = [...block([b.outer, ...b.holes], 0, 4), ...shaped(k, p, h, clamp(r * 0.6, 1.5, 3.5))]; }
    else if (round) tris = shaped(k, B.c, h, r); else return;
    if (F().closedSolid(tris)) { b.lod2 = { tris, h }; b.kind = k; }
  });
  const taken = [];
  list.slice().sort((a, b) => !a.ring - !b.ring).forEach(q => {
    const k = q.kind, p = q.ring ? mid(q.ring) : q.p; if (taken.some(o => dist(o, p) < 8) || buildings.some(b => inside(p, b.outer) && (b.kind === k || kindOf(b.tags || {}) === k || q.ring))) return; taken.push(p);
    const a = q.ring ? size(q.ring) : 0, r = q.r || (a ? Math.sqrt(a / Math.PI) : USUAL_R[k]), h = q.h || F().kindHeight({ man_made: Object.keys(KIND).find(m => KIND[m] === k) }, Math.PI * r * r * (a || q.r ? 1 : 0)) || 10, on = !q.h && buildings.find(b => inside(p, b.outer)), H = on && h < on.z1 - on.zm + 6 ? on.z1 - on.zm + 6 : h;
    const tris = shaped(k, p, H, r), ring = [...Array(14)].map((_, i) => [p[0] + r * Math.cos(i / 14 * 2 * Math.PI), p[1] + r * Math.sin(i / 14 * 2 * Math.PI)]), gs = ring.map(c => ground(c[0], c[1])), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2;
    out.push({ outer: ring, holes: [], z0, zm, z1: zm + H, height: H, known: !!q.h, est: q.h ? null : 'type rule', wall: true, spire: k, lod2: { tris, h: H }, tags: { name: q.name, man_made: k.replace(' ', '_') }, landmark: q.name || '' });
  });
  return out;
}

// ---------- Open roofs ----------
// building=roof (a market hall, a petrol station, a canopy) is a thin roof on posts and open below. The largest first, up to max triangles.
function canopies(buildings, max = 15000) {
  let left = max;
  buildings.filter(b => (b.tags || {}).building === 'roof' && !b.lod2 && !b.up && !b.part && b.zr == null && !num(b.tags.min_height) && size(b.outer) >= 15 && b.z1 - b.zm >= 2.2).sort((a, b) => size(b.outer) - size(a.outer)).forEach(b => {
    const h = b.z1 - b.zm, r = plain([...b.outer, b.outer[0]], 0.5).slice(0, -1), t = clamp(0.06 * Math.sqrt(size(b.outer)), 0.3, 0.8), c = mid(b.outer), posts = []; if (r.length < 3) return;
    r.forEach((p, i) => { const q = r[(i + 1) % r.length], n = Math.max(1, Math.round(dist(p, q) / 7)); for (let k = 0; k < n; k++) { const x = lerp(p, q, k / n), L = dist(x, c) || 1, y = lerp(x, c, Math.min(0.4, 0.6 / L)); if (posts.length < 60 && inside(y, b.outer) && !b.holes.some(o => inside(y, o)) && posts.every(o => dist(o, y) > 2)) posts.push(y); } });
    const tris = block([b.outer, ...b.holes], h - t, h); posts.forEach(([x, y]) => { const e = 0.15; tris.push(...block([[[x - e, y - e], [x + e, y - e], [x + e, y + e], [x - e, y + e]]], 0, h - t + 0.05)); });
    if (tris.length > left || posts.length < 2 || !F().closedSolid(tris)) return; left -= tris.length; b.lod2 = { tris, h }; b.open = true;
  });
}

// ---------- The walls of old sites ----------
// The remains of walls inside an archaeological site, a fort or a ruined castle: bands 0.6 m thick that follow the ground, 2 m
// high (a retaining wall 1.5 m) unless the map says more. The longest first, at most max triangles; not where a ruin's
// own wall stands already. lines gets all of them, flat those that are not raised.
function siteWalls(walls, ruins, ground, max = 40000) {
  const rings = ruins.map(r => ({ r: [...r, r[0]], b: box(r) })), out = [], lines = [], flat = []; let left = max, more = 0;
  const list = walls.map(w => ({ ...w, pts: plain(w.pts.filter((p, i) => !i || dist(p, w.pts[i - 1]) > 0.05), 0.15) })).filter(w => w.pts.length > 1).map(w => ({ ...w, len: long(w.pts) })).filter(w => w.len >= 1).sort((a, b) => b.len - a.len);
  list.forEach(w => {
    const bb = box(w.pts), near = rings.filter(o => meet(bb, o.b, 1)), n = Math.max(3, Math.ceil(w.len / 3)); let on = 0;
    if (near.length) { let s = 0, i = 0; for (let k = 0; k <= n; k++) { const d = w.len * k / n; while (i + 2 < w.pts.length && s + dist(w.pts[i], w.pts[i + 1]) < d) { s += dist(w.pts[i], w.pts[i + 1]); i++; } const p = lerp(w.pts[i], w.pts[i + 1], clamp((d - s) / dist(w.pts[i], w.pts[i + 1]), 0, 1)); if (near.some(o => onLine(p, o.r).d < 1)) on++; } if (on > 0.6 * (n + 1)) return; }
    lines.push({ pts: w.pts, name: w.name || '' });
    const pts = []; w.pts.forEach((p, i) => { if (i) { const k = Math.max(1, Math.ceil(dist(p, w.pts[i - 1]) / 8)); for (let j = 1; j <= k; j++) pts.push(lerp(w.pts[i - 1], p, j / k)); } else pts.push(p); });
    const cost = 8 * (pts.length - 1) + 4; if (cost > left) { more++; flat.push({ pts: w.pts, name: w.name || '' }); return; }
    const h = w.h || (w.retaining ? 1.5 : 2), E = edges(pts, w.w || 0.6), g = pts.map(p => ground(p[0], p[1])), z0 = Math.min(...E.flat().map(p => ground(p[0], p[1]))), top = i => g[i] - z0 + h, H = Math.max(...g) - z0 + h, tris = [], P = (i, e, up) => [...E[i][e], up ? top(i) : 0];
    for (let i = 0; i + 1 < pts.length; i++) { const f = (a, b, c, d) => tris.push([a, b, c], [a, c, d]), j = i + 1; f(P(i, 1, 0), P(j, 1, 0), P(j, 1, 1), P(i, 1, 1)); f(P(j, 0, 0), P(i, 0, 0), P(i, 0, 1), P(j, 0, 1)); f(P(i, 1, 1), P(j, 1, 1), P(j, 0, 1), P(i, 0, 1)); f(P(i, 0, 0), P(j, 0, 0), P(j, 1, 0), P(i, 1, 0)); }
    const z = pts.length - 1; tris.push([P(0, 0, 0), P(0, 1, 0), P(0, 1, 1)], [P(0, 0, 0), P(0, 1, 1), P(0, 0, 1)], [P(z, 1, 0), P(z, 0, 0), P(z, 0, 1)], [P(z, 1, 0), P(z, 0, 1), P(z, 1, 1)]);
    const outer = ccw([...E.map(e => e[1]), ...E.map(e => e[0]).reverse()]); if (size(outer) < 0.3) return; left -= cost;
    out.push({ outer, holes: [], z0, zm: z0, z1: z0 + H, height: h, known: !!w.h, est: w.h ? null : 'site wall rule', wall: true, site: true, lod2: { tris: turned(tris), h: H }, tags: { name: w.name || '', historic: 'wall' }, landmark: '' });
  });
  return { solids: out, lines, flat, more };
}

// ---------- The roof of a stadium ----------
// The ring of stands with six steps and a roof over them on posts, when it is chosen on the card. solid: the same without the
// gap and the posts, for the 3D print. Null when the outline has no field in it.
function stadium(outer, holes, h) {
  const field = holes.reduce((m, r) => (!m || size(r) > size(m) ? r : m), null); if (!field || size(field) < 1500) return null;
  const P = [...outer, outer[0]], deep = Math.min(...field.map(p => onLine(p, P).d)); if (deep < 8) return null;
  const C = CL(), grow = d => { if (d <= 0) return [field.slice()]; const o = new C.ClipperOffset(4), q = new C.Paths(); o.AddPath(path(ccw(field)), C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(q, d * K); return q.map(back); };
  const cw = r => (signed(r) > 0 ? r.slice().reverse() : r), out = ccw(outer), t = 2, gap = clamp(0.2 * h, 3, 6), stand = Math.max(4, h - t - gap), N = 6, ring = (d, a, b) => { const q = grow(d); return q.length === 1 ? block([out, cw(q[0])], a, b) : []; }, seats = [], S = 0.92 * deep;
  for (let k = 0; k < N; k++) { const r = ring(S * k / N, stand * k / N, stand * (k + 1) / N); if (!r.length) return null; seats.push(...r); }
  const roof = ring(0.12 * deep, h - t, h), posts = [], per = long(P), n = 32; if (!roof.length) return null;
  let s = 0, i = 0; for (let k = 0; k < n; k++) { const d = per * k / n; while (i + 2 < P.length && s + dist(P[i], P[i + 1]) < d) { s += dist(P[i], P[i + 1]); i++; } const e = dist(P[i], P[i + 1]) || 1, p = lerp(P[i], P[i + 1], clamp((d - s) / e, 0, 1)), u = [(P[i + 1][0] - P[i][0]) / e, (P[i + 1][1] - P[i][1]) / e], sg = signed(outer) > 0 ? 1 : -1, c = [p[0] - u[1] * sg * 1.1, p[1] + u[0] * sg * 1.1]; if (inside(c, outer)) posts.push(...block([[[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]].map(([x, y]) => [c[0] + x, c[1] + y])], stand - 0.1, h - t + 0.1)); }
  const tris = [...seats, ...roof, ...posts]; if (!F().closedSolid(tris)) return null;
  return { tris, h, solid: [...seats, ...ring(S * (N - 1) / N, stand - 0.1, h - t + 0.1), ...roof] };
}

window.ATStructures = { bridges, strip, arch, arcade, isArcade, isGate, gateway, gates, dams, lathe, kindOf, towers, canopies, siteWalls, stadium, onLine };
})();
