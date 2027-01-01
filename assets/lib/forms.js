// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools estimated forms: what a historic building most likely looks like when the map has only its outline. A church gets
// a nave, aisles and an apse, a large castle or palace a hipped roof, a caravanserai its courtyard, an antique theatre its
// stage building, a monument the figure of its kind. Nothing that only a guess could place (a church tower, a dome) is
// added by itself: those are chosen by hand (see CODE). Local metres; a roof is triangles of [x, y, dz] with dz above the
// building's middle ground, as in ATFabric.roofSolid. Needs ATFabric, ATModel, ATLand, Clipper and earcut.
(function () {
const F = () => window.ATFabric, M = () => window.ATModel, CL = () => window.ClipperLib || ClipperLib, K = 1000, rad = Math.PI / 180;
const path = r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) })), back = r => r.map(p => [p.X / K, p.Y / K]);
const signed = r => F().signedArea(r), size = r => Math.abs(signed(r)), ccw = r => (signed(r) < 0 ? r.slice().reverse() : r), mid = r => [0, 1].map(k => r.reduce((s, p) => s + p[k], 0) / r.length);
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1], num = v => { const n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) ? n : null; };
// A ring without double points and points in line.
function tidy(r) {
  let q = r.filter((p, i) => { const n = r[(i + 1) % r.length]; return Math.hypot(n[0] - p[0], n[1] - p[1]) > 0.02; });
  for (let i = 0, still = 0; q.length > 3 && still < q.length;) {
    i %= q.length; const a = q[(i - 1 + q.length) % q.length], b = q[(i + 1) % q.length], p = q[i];
    if (Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) < 0.002 * Math.hypot(b[0] - a[0], b[1] - a[1])) { q.splice(i, 1); still = 0; } else { i++; still++; }
  }
  return q;
}
function offset(r, d) { const C = CL(), o = new C.ClipperOffset(2), q = new C.Paths(); o.AddPath(path(ccw(r)), C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(q, d * K); return q.map(back); }
function clip(a, b, type) {   // the pieces of ring a inside (or outside) the rings b
  const C = CL(), c = new C.Clipper(), s = new C.Paths(); c.AddPath(path(ccw(a)), C.PolyType.ptSubject, true); c.AddPaths(b.map(q => path(ccw(q))), C.PolyType.ptClip, true); c.Execute(type, s, 1, 1);
  return s.map(back).filter(r => r.length > 2 && signed(r) > 1).map(tidy).filter(r => r.length > 2 && signed(r) > 1);
}
const within = (a, ...b) => clip(a, b, CL().ClipType.ctIntersection), beyond = (a, ...b) => clip(a, b, CL().ClipType.ctDifference);

// ---------- Solids ----------
const block = (r, h) => [...M().walls([r], 0, h), ...M().cap([r], 0, false), ...M().cap([r], h, true)];
const flat = (r, h) => ({ outer: ccw(r), tris: block(ccw(r), h), h });
// Walls up to the eaves, then a face from every edge to one point, which may lie on an edge.
function fan(ring, eave, at, top) {
  const r = ccw(ring), out = [...M().walls([r], 0, eave), ...M().cap([r], 0, false)];
  r.forEach((p, i) => { const q = r[(i + 1) % r.length]; out.push([[...p, eave], [...q, eave], [...at, top]]); });
  return { outer: r, tris: out, h: top };
}
// A block whose top is the lowest of some planes z = f[0] + f[1]·x + f[2]·y; a flat one of the same mean height when the
// notches of the outline do not let it close.
function under(ring0, planes) {
  const ring = ccw(ring0), at = (f, p) => f[0] + f[1] * p[0] + f[2] * p[1], low = p => Math.min(...planes.map(f => at(f, p))), z = p => Math.max(0.5, low(p)), out = [], dense = [], bends = ring.map(() => []);
  ring.forEach((p, i) => {   // where the roof line bends along the outline
    const q = ring[(i + 1) % ring.length], ts = []; dense.push(p);
    planes.forEach((f, a) => planes.slice(a + 1).forEach(g => {
      const dp = at(f, p) - at(g, p), dq = at(f, q) - at(g, q); if (dp * dq >= 0) return;
      const s = dp / (dp - dq), x = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]; if (s > 1e-6 && s < 1 - 1e-6 && Math.abs(at(f, x) - low(x)) < 1e-6) ts.push(s);
    }));
    ts.sort((x, y) => x - y).forEach(s => { const x = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]; dense.push(x); bends[i].push(x); });
  });
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], tops = [[...q, z(q)], ...bends[i].slice().reverse().map(x => [...x, z(x)]), [...p, z(p)]], foot = [...p, 0];
    out.push([foot, [...q, 0], tops[0]]); for (let k = 0; k + 1 < tops.length; k++) out.push([foot, tops[k], tops[k + 1]]);
  });
  out.push(...M().cap([ring], 0, false));
  planes.forEach((f, i) => {
    let poly = dense;
    planes.forEach((g, j) => {
      if (j === i || poly.length < 3) return; const d = p => at(f, p) - at(g, p), res = [];
      poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length], dp = d(p), dq = d(q); if (dp <= 1e-9) res.push(p); if ((dp < -1e-9 && dq > 1e-9) || (dp > 1e-9 && dq < -1e-9)) { const s = dp / (dp - dq); res.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]); } });
      poly = res;
    });
    if (poly.length > 2 && size(poly) > 0.01) M().cap([ccw(poly)], 0, true).forEach(t => out.push(t.map(p => [p[0], p[1], z(p)])));
  });
  if (!F().closedSolid(out)) return flat(ring, Math.max(1, ring.reduce((s, p) => s + z(p), 0) / ring.length));
  return { outer: ring, tris: out, h: Math.max(...out.flat().map(p => p[2])) };
}
const circle = (c, r, n) => [...Array(n)].map((_, i) => [c[0] + r * Math.cos(i / n * 2 * Math.PI), c[1] + r * Math.sin(i / n * 2 * Math.PI)]);
const domed = (c, r, foot) => ({ outer: circle(c, r, 24), h: foot + r, tris: [...block(circle(c, r, 24), foot), ...M().dome(c[0], c[1], foot, r, r, 24, 8)] });

// ---------- Churches ----------
// The top of the roof from the area of the outline (m²): fitted to the mapped churches of 9 towns.
const ridge = a => { const q = Math.sqrt(a); return Math.min(40, Math.max(7, q < 30 ? 4 + 0.573 * q : 9.5 + 0.39 * q)); };
// What an outline says: its width every half metre along the long axis gives the body, the arms of a transept, and the
// narrower ends. east is the end with the choir (the longer, rounder one, or the one nearer to the transept).
function read(outer) {
  const area = size(outer), B0 = F().obb(ccw(outer)); if (!B0) return null; let r = ccw(outer);
  const d = Math.min(1.3, 0.24 * B0.hw), smooth = offset(r, -d).filter(q => signed(q) > 0).flatMap(q => offset(q, d)).sort((a, b) => size(b) - size(a))[0]; if (smooth && size(smooth) > 0.7 * area) r = ccw(smooth);   // without its buttresses
  const B = F().obb(r); if (!B || B.hw < 2) return null;
  const u = B.u, v = [-u[1], u[0]], along = p => (p[0] - B.c[0]) * u[0] + (p[1] - B.c[1]) * u[1], across = p => (p[0] - B.c[0]) * v[0] + (p[1] - B.c[1]) * v[1], s0 = Math.min(...r.map(along)), s1 = Math.max(...r.map(along)), S = [], L = s1 - s0;
  for (let s = s0 + 0.25; s < s1; s += 0.5) {
    const x = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length], c = along(p) - s, e = along(q) - s; if ((c > 0) !== (e > 0)) x.push(across(p) + (across(q) - across(p)) * c / (c - e)); }); x.sort((m, n) => m - n);
    let b = null; for (let i = 0; i + 1 < x.length; i += 2) if (!b || x[i + 1] - x[i] > b[1] - b[0]) b = [x[i], x[i + 1]]; if (b) S.push({ s, a: b[0], b: b[1], w: b[1] - b[0] });
  }
  if (S.length < 8) return null;
  // The body: the width that the largest share of the length has.
  let W = 0, most = -1; S.forEach(q => { const n = S.filter(k => Math.abs(k.w - q.w) < 0.06 * q.w).length * Math.pow(q.w, 0.35); if (n > most) { most = n; W = q.w; } });
  const near = S.filter(q => Math.abs(q.w - W) < 0.08 * W), ta = median(near.map(q => q.a)), tb = median(near.map(q => q.b)), w = tb - ta, t0 = (ta + tb) / 2;
  const arms = []; let cur = null; S.forEach(q => { if (Math.max(ta - q.a, q.b - tb) > Math.max(1.5, 0.08 * w)) { if (!cur) arms.push(cur = []); cur.push(q); } else cur = null; });
  const cross = arms.map(m => {
    const e = q => Math.max(ta - q.a, 0) + Math.max(q.b - tb, 0), top = Math.max(...m.map(e)); let b = [], c = []; m.forEach(x => { if (e(x) >= 0.7 * top) c.push(x); else { if (c.length > b.length) b = c; c = []; } }); if (c.length > b.length) b = c;
    const a0 = median(b.map(x => x.a)), b0 = median(b.map(x => x.b)), i0 = b[0].s - 0.25, i1 = b[b.length - 1].s + 0.25; return { i0, i1, len: i1 - i0, a: Math.min(a0, ta), b: Math.max(b0, tb), both: ta - a0 > 1.2 && b0 - tb > 1.2, reach: Math.max(ta - a0, b0 - tb) };
  }).filter(m => m.len >= 3.5 && m.len <= 0.45 * L && m.both).sort((a, b) => b.reach - a.reach)[0] || null;
  const end = l => { let i = 0; while (i < l.length && l[i].w < 0.8 * w) i++; const run = l.slice(0, i); return { len: i * 0.5, run, w: run.length ? median(run.map(q => q.w).sort((a, b) => b - a).slice(0, Math.max(1, run.length >> 1))) : 0, c: run.length ? median(run.map(q => (q.a + q.b) / 2)) : t0 }; };
  const hi = end(S.slice().reverse()), lo = end(S), round = e => (e.run.length > 2 ? 1 - e.run[0].w / Math.max(0.1, e.w) : 0);
  const score = (e, k) => Math.min(e.len, 0.45 * L) * (0.5 + round(e)) + (cross && k * ((cross.i0 + cross.i1) / 2 - (s0 + s1) / 2) > 0.06 * L ? 0.12 * L : 0), a = score(hi, 1), b = score(lo, -1);
  const R = { area, r, c: B.c, u, v, s0, s1, w, ta, tb, t0, cross, east: hi, west: lo }; if (Math.abs(a - b) > 0.02 * L ? a > b : u[0] >= 0) return R;   // (alike: the choir is in the east)
  return { ...R, u: u.map(x => -x), v: v.map(x => -x), s0: -s1, s1: -s0, ta: -tb, tb: -ta, t0: -t0, cross: cross && { ...cross, i0: -cross.i1, i1: -cross.i0, a: -cross.b, b: -cross.a }, east: { ...lo, c: -lo.c }, west: { ...hi, c: -hi.c } };
}
// The solids of a church: { parts: [{ role, outer, tris, h }], h: the top of its roof }, or null when the outline is not
// that of a church (a monastery, a school around a chapel) or cannot be drawn. h: the height when it is known. tower: 'a'
// one in front, 'b' a pair in front, 'c' one over the middle, up to towerTop when that is known;
// dome: its width, or true for a usual one (front: over the entrance).
function church(outer, { h = null, tower = '', towerTop = 0, dome = 0, front = false, tops = [] } = {}) {
  const R = read(outer); if (!R) return null; const { area, r, c, u, v, s0, s1, w, ta, tb, t0, cross, east, west } = R, H = h || ridge(area), own = ccw(outer);
  const at = (s, t) => [c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t], box = (a, b, p, q) => ccw([at(a, p), at(b, p), at(b, q), at(a, q)]);
  const plane = (z, a, b) => [z - a * (c[0] * u[0] + c[1] * u[1]) - b * (c[0] * v[0] + c[1] * v[1]), a * u[0] + b * v[0], a * u[1] + b * v[1]];   // z + a·s + b·t
  const aisled = w >= 20, choir = east.len > 2.5 && east.w > 0.3 * w && Math.abs(east.c - t0) < 0.2 * w, cw = choir ? east.w : 0, usual = Math.min(20, (w < 28 ? 0.6 : 0.5) * w);
  let wn = !aisled ? w : cw && cw < 0.72 * w ? Math.min(20, Math.max(0.42 * w, cw)) : usual;   // the nave
  // A broad round end around a high choir (an ambulatory): the outline narrows only over its last part.
  const run = east.run, amb = aisled && choir && run.length > 4 && run[run.length >> 1].w / run[run.length - 1].w < 0.85 && east.len < 0.5 * w; if (amb) wn = usual;
  const h2 = wn / 2, rise = Math.min(0.32 * H, h2 * 1.15), eave = H - rise, wa = (w - wn) / 2, parts = [];
  const add = (role, s) => { if (s && !F().closedSolid(s.tris)) s = flat(tidy(s.outer), role === 'apse' ? eave + rise / 3 : s.h * 0.9); if (s) parts.push({ role, ...s }); };
  const e1 = amb ? s1 - Math.min(wa, 0.25 * w) - h2 : s1 - (choir ? Math.min(east.len, 1.05 * h2) : 0), n0 = s0 + (west.len > 1 && west.w < 0.9 * wn ? west.len : 0);
  if (aisled) {   // the aisles, whose roofs lean on the nave
    const low = Math.max(3.5, 0.6 * H), k = (Math.min(eave - 0.6, low + wa * 0.6) - low) / Math.max(wa, 0.1), P = [plane(low - k * ta, 0, k), plane(low + k * tb, 0, -k)], band = box(s0 - 5, s1 + 5, ta - 0.6, tb + 0.6); if (amb) P.push(plane(low + k * s1, -k, 0));
    within(own, band).forEach(q => add('aisles', under(q, P))); beyond(own, band).forEach(q => { if (size(q) > 2) add('side', flat(q, low)); });
  } else beyond(own, box(n0, s1 - (choir ? east.len : 0), t0 - h2, t0 + h2)).forEach(q => { if (size(q) > 3) add('side', flat(q, 0.6 * eave)); });
  const nave = within(r, box(n0, e1, t0 - h2, t0 + h2)).sort((a, b) => size(b) - size(a))[0]; if (!nave || size(nave) < 0.4 * (e1 - n0) * wn) return null;
  const s = rise / h2; add('nave', under(nave, [plane(H - s * t0, 0, s), plane(H + s * t0, 0, -s)]));
  const tip = at(e1, t0);   // its end: half a pyramid that leans on the last gable
  if (amb) { const q = [at(e1, t0 + h2), at(e1, t0 - h2)]; for (let i = 1; i < 5; i++) { const f = -Math.PI / 2 + i * Math.PI / 5; q.push(at(e1 + h2 * Math.cos(f) * 0.98, t0 + h2 * Math.sin(f))); } const a = within(q, r)[0]; if (a) add('apse', fan(a, eave, tip, H)); }
  else if (choir) { const o = Math.max(h2, cw / 2 + 0.5); within(r, box(e1, s1 + 1, t0 - o, t0 + o)).forEach(q => { if (size(q) > 5) add('apse', fan(q, eave, tip, H)); }); }
  const m = cross ? (cross.i0 + cross.i1) / 2 : (s0 + s1) / 2;
  if (cross) { const l = Math.min(cross.len, wn * 1.25) / 2, rt = Math.min(rise, l * 1.15), k = rt / l; within(r, box(m - l, m + l, cross.a - 0.5, cross.b + 0.5)).forEach(q => { if (size(q) > 10) add('transept', under(q, [plane(eave + rt - k * m, k, 0), plane(eave + rt + k * m, -k, 0)])); }); }
  if (parts.filter(q => q.role === 'side').reduce((a, q) => a + size(q.outer), 0) > 0.4 * area) return null;
  // The domes, lanterns and towers that the map draws without a height.
  if (tops.length) F().topHeights(H, tops, { church: true, area, top: towerTop }).forEach(q => {
    const o = ccw(q.outer), i = F().obb(o); if (q.role === 'tower') { const p = F().starCentre(o); add('tower', p ? fan(o, q.h - 2 * i.hw, p, q.h) : flat(o, q.h)); }
    else if (q.role === 'dome') add('dome', { ...flat(o, q.foot), h: q.h, tris: [...block(o, q.foot), ...M().dome(i.c[0], i.c[1], q.foot, q.r, q.r, 24, 8)] }); else { const p = F().starCentre(o); if (p) add('lantern', fan(o, q.h - 0.5 * q.D, p, q.h)); }
  });
  if (tower) {   // chosen by hand: a third of the body wide, half as high again as the roof, with a spire (the middle of 154 mapped ones)
    const b = Math.min(5, Math.max(1.8, 0.16 * w)), top = towerTop > 1.1 * H ? towerTop : 1.55 * H, one = (a, t) => add('tower', fan(box(a - b, a + b, t - b, t + b), top - 2 * b, at(a, t), top));
    if (tower === 'c') one(m, t0); else if (tower === 'b') { one(s0 + b, ta + b); one(s0 + b, tb - b); } else one(s0 + b, t0);
  }
  if (dome) { const q = Math.min(h2, dome > 1 ? dome / 2 : Math.min(0.8 * h2, 7)); add('dome', domed(at(front ? s0 + q + 0.5 : m, t0), q, H + 0.5 * q)); }
  return parts.every(q => F().closedSolid(q.tris)) ? { parts, h: H } : null;
}

// ---------- Hipped roof over any outline ----------
// The lines of the walls move inwards together (a straight skeleton), up to `top` metres. → { r, strips, caps }: strips are
// the roof faces between two moments, caps what is left flat in the middle; null when the outline does not allow it.
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function skeleton(ring, top) {
  let r = ccw(ring).slice();   // small notches go, or the roof would follow every buttress
  for (let i = 0, still = 0; r.length > 3 && still < r.length;) { i %= r.length; const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length]; if (dist(b, c) < 0.3 || Math.abs(cross2(sub(c, a), sub(b, a))) / (dist(a, c) || 1e-9) < 0.35) { r.splice(i, 1); still = 0; } else { i++; still++; } }
  if (r.length < 3 || signed(r) < 1) return null;
  const E = r.map((p, i) => { const q = r[(i + 1) % r.length], l = dist(p, q); return { p, d: [(q[0] - p[0]) / l, (q[1] - p[1]) / l], n: [-(q[1] - p[1]) / l, (q[0] - p[0]) / l] }; });
  const meet = (a, b, t) => { const p = [a.p[0] + a.n[0] * t, a.p[1] + a.n[1] * t], q = [b.p[0] + b.n[0] * t, b.p[1] + b.n[1] * t], c = cross2(a.d, b.d); if (Math.abs(c) < 1e-6) return null; const s = cross2(sub(q, p), b.d) / c; return [p[0] + a.d[0] * s, p[1] + a.d[1] * s]; };
  const corners = (f, t) => { const P = f.map((e, i) => meet(E[f[(i + f.length - 1) % f.length]], E[e], t)); return P.every(Boolean) ? P : null; };
  const strips = [], caps = [], todo = [{ f: E.map((_, i) => i), t: 0 }];
  for (let guard = 0; todo.length; guard++) {
    if (guard > 600) return null; const { f, t } = todo.pop(), n = f.length; if (n < 3) continue; const P = corners(f, t), V = P && corners(f, t + 1); if (!V) return null; const v = P.map((p, i) => sub(V[i], p));
    let next = { t: top, k: 'top' };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, d = E[f[i]].d, l = cross2(sub(P[j], P[i]), [-d[1], d[0]]), s = cross2(sub(v[j], v[i]), [-d[1], d[0]]); if (s < -1e-9) { const x = t + Math.max(0, -l / s); if (x < next.t) next = { t: x, k: 'edge', i }; }   // a side shrinks to nothing
      const a = E[f[(i + n - 1) % n]], b = E[f[i]]; if (cross2(a.d, b.d) >= -1e-6) continue;   // an inner corner runs into another side
      for (let m = 0; m < n; m++) {
        if (m === i || m === (i + n - 1) % n) continue; const e = E[f[m]], h = (P[i][0] - e.p[0]) * e.n[0] + (P[i][1] - e.p[1]) * e.n[1] - t, g = v[i][0] * e.n[0] + v[i][1] * e.n[1] - 1; if (g >= -1e-9 || h < -1e-6) continue;
        const x = t + h / -g; if (x >= next.t - 1e-7) continue; const y = [P[i][0] + v[i][0] * (x - t), P[i][1] + v[i][1] * (x - t)], q = k => (P[k][0] + v[k][0] * (x - t) - y[0]) * e.d[0] + (P[k][1] + v[k][1] * (x - t) - y[1]) * e.d[1]; if (q(m) < -1e-6 && q((m + 1) % n) > 1e-6) next = { t: x, k: 'split', i, m };
      }
    }
    const Q = P.map((p, i) => [p[0] + v[i][0] * (next.t - t), p[1] + v[i][1] * (next.t - t)]); for (let i = 0; i < n; i++) strips.push({ a: P[i], b: P[(i + 1) % n], c: Q[(i + 1) % n], d: Q[i], t0: t, t1: next.t });
    if (next.k === 'top') { caps.push({ r: Q, t: next.t }); continue; }
    const go = g => {
      for (let again = true; again && g.length > 2;) {
        again = false; const X = g.map((e, i) => meet(E[g[(i + g.length - 1) % g.length]], E[e], next.t));
        for (let i = 0; i < g.length; i++) { const j = (i + 1) % g.length, a = E[g[i]], b = E[g[j]]; if (Math.abs(cross2(a.d, b.d)) < 1e-6) { if (a.d[0] * b.d[0] + a.d[1] * b.d[1] < 0) return; g = g.filter((_, k) => k !== j); again = true; break; } if (X[i] && X[j] && dist(X[i], X[j]) < 1e-5) { g = g.filter((_, k) => k !== i); again = true; break; } }
      }
      if (g.length > 2) { const X = corners(g, next.t); if (X && signed(X) > 1e-3) todo.push({ f: g, t: next.t }); }
    };
    if (next.k === 'edge') go(f.filter((_, k) => k !== next.i)); else { const seq = (a, b) => { const o = []; for (let k = a; ; k = (k + 1) % n) { o.push(f[k]); if (k === b) return o; } }; go(seq(next.i, next.m)); go(seq(next.m, (next.i + n - 1) % n)); }
  }
  return { r, strips, caps };
}
// One corner for corners closer than 4 mm, and triangles cut where another corner lies on their side; [] when it does not end.
function weld(T) {
  const G = new Map(), L = [], cell = (p, d) => p.map((x, i) => Math.floor(x / 0.01) + d[i]).join(), around = [-1, 0, 1].flatMap(a => [-1, 0, 1].flatMap(b => [-1, 0, 1].map(c => [a, b, c])));
  const id = p => { for (const d of around) for (const i of G.get(cell(p, d)) || []) if (Math.hypot(L[i][0] - p[0], L[i][1] - p[1], L[i][2] - p[2]) < 0.004) return i; L.push(p); const k = cell(p, [0, 0, 0]); (G.get(k) || G.set(k, []).get(k)).push(L.length - 1); return L.length - 1; };
  const todo = T.map(t => t.map(id)), out = [], on = new Map();
  const between = (a, b) => {   // the corners on the side a–b, worked out once for both its triangles
    const k = a < b ? a * 1e5 + b : b * 1e5 + a; if (on.has(k)) return on.get(k); const A = L[a], B = L[b], d = B.map((x, i) => x - A[i]), l = Math.hypot(...d), res = [];
    for (let v = 0; v < L.length; v++) { if (v === a || v === b) continue; const p = L[v], x = p[0] - A[0], y = p[1] - A[1], z = p[2] - A[2], s = (x * d[0] + y * d[1] + z * d[2]) / l; if (s > 0.004 && s < l - 0.004 && Math.hypot(x - d[0] * s / l, y - d[1] * s / l, z - d[2] * s / l) < 0.006) res.push(v); }
    on.set(k, res); return res;
  };
  for (let n = 0; todo.length; n++) {
    if (n > 12 * T.length + 200) return []; const t = todo.pop(); if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; let cut = false;
    for (let e = 0; e < 3 && !cut; e++) { const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3], x = between(a, b).find(q => q !== c); if (x != null) { todo.push([a, x, c], [x, b, c]); cut = true; } }
    if (!cut) out.push(t);
  }
  return out.map(t => t.map(i => L[i]));
}
// A block with a hipped roof of 32°, at most 7 m and 45 % of its height h; a wide one stays flat in the middle. Null when
// it does not come out as one closed solid over the whole outline. Where several corners meet at the same moment (a
// regular plan) a corner moved by a centimetre or two tells them apart.
function hipped(ring, h) {
  for (const e of [0, 0.012, 0.025, 0.04]) { const s = hippedOnce(e ? ring.map(([x, y], i) => [x + e * Math.sin(i * 12.9898 + e * 900), y + e * Math.sin(i * 78.233 + e * 500)]) : ring, h); if (s) return s; }
  return null;
}
function hippedOnce(ring, h) {
  const k = Math.tan(32 * rad), S = skeleton(ring, Math.min(7, 0.45 * h) / k); if (!S) return null;
  const eave = h - k * Math.max(...S.strips.map(s => s.t1)), z = (p, t) => [p[0], p[1], eave + k * t], T = [], tri = (a, b, c) => { if (Math.abs(cross2(sub(b, a), sub(c, a))) > 1e-6) T.push([a, b, c]); };
  T.push(...M().walls([S.r], 0, eave), ...M().cap([S.r], 0, false)); S.strips.forEach(s => { tri(z(s.a, s.t0), z(s.b, s.t0), z(s.c, s.t1)); tri(z(s.a, s.t0), z(s.c, s.t1), z(s.d, s.t1)); }); S.caps.forEach(c => M().cap([tidy(c.r)], eave + k * c.t, true).forEach(t => T.push(t)));
  const tris = weld(T), over = tris.reduce((s, t) => s + (t.every(p => p[2] >= eave - 0.005) ? cross2(sub(t[1], t[0]), sub(t[2], t[0])) / 2 : 0), 0);
  return tris.length && Math.abs(over - signed(S.r)) < 0.01 * over && F().closedSolid(tris) ? { outer: S.r, tris, h, rise: h - eave } : null;
}

// ---------- Courtyards, stage buildings, monuments ----------
// The courtyard of a caravanserai or a madrasa: wings a quarter of the width deep, 6 to 15 m (134 mapped ones: 12.8 m).
function yard(outer) { const B = F().obb(outer); if (!B) return null; const q = offset(outer, -Math.min(15, Math.max(6, 0.48 * B.hw))).filter(r => signed(r) > 25).sort((a, b) => size(b) - size(a))[0]; return q ? tidy(q).reverse() : null; }
// The stage building of an antique theatre: across its open side (out: the unit vector that points there), inside the outline.
function stage(outer, out) {
  const along = [-out[1], out[0]], f = p => p[0] * out[0] + p[1] * out[1], g = p => p[0] * along[0] + p[1] * along[1], far = Math.max(...outer.map(f)), G = outer.map(g), m = (Math.min(...G) + Math.max(...G)) / 2, W = Math.max(...G) - Math.min(...G), deep = Math.max(6, 0.1 * W), at = (a, b) => [out[0] * a + along[0] * b, out[1] * a + along[1] * b];
  return within(outer, [at(far - deep, m - 0.35 * W), at(far + 1, m - 0.35 * W), at(far + 1, m + 0.35 * W), at(far - deep, m + 0.35 * W)]).sort((a, b) => size(b) - size(a))[0] || null;
}
// ---------- Seats in rows ----------
// Rows of seats as one closed solid: steps around a hole that gets larger with every row. holes: from
// the lowest to the highest, each inside the next, all inside the outline. tiers: the same side by side, { outer, holes, h } for a few
// of the rows together, for the laser. → { tris, h, hole: the lowest one, tiers }
function rows(outer, holes, h, last = h) {
  const o = ccw(outer), cw = r => ccw(r).slice().reverse(), n = holes.length, z = k => (k >= n ? h : last * k / n); if (n < 2) return null;
  const tris = [...M().walls([o], 0, h), ...M().cap([o, cw(holes[0])], 0, false)]; holes.forEach((q, k) => tris.push(...M().walls([cw(q)], z(k), z(k + 1)), ...M().cap([k + 1 < n ? ccw(holes[k + 1]) : o, cw(q)], z(k + 1), true)));
  const tiers = g => { const l = []; for (let k = 0; k < n; k += g) { const e = Math.min(n, k + g); l.push({ outer: e < n ? ccw(holes[e]) : o, holes: [cw(holes[k])], h: e < n ? (z(k + 1) + z(e)) / 2 : h }); } return l; };
  return F().closedSolid(tris) ? { tris, h, hole: cw(holes[0]), tiers: [2, 4].map(tiers) } : null;
}
// The field that a stadium or an amphitheatre most likely has in an outline that does not show it: half as long and wide, or null.
function field(outer, least = 1500) {
  const B = F().obb(outer); if (!B || B.fill < 0.7 || B.fill > 1.01) return null; const a = 0.5 * B.hl, b = 0.45 * B.hw, c = Math.min(a, b) * 0.35, q = [[a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b], [a - c, -b]].map(([s, t]) => [B.c[0] + B.u[0] * s + B.v[0] * t, B.c[1] + B.u[1] * s + B.v[1] * t]);
  return size(q) >= least && q.every(p => F().inside(p, outer)) ? ccw(q).slice().reverse() : null;
}
// An amphitheatre: seats all around its field, which the map draws as a hole or not.
function arena(outer, holes, h) {
  const C = CL(), f = holes.length ? holes.reduce((a, b) => (size(b) > size(a) ? b : a)) : field(outer, 300); if (!f || size(f) < 300) return null;
  const P = ccw(outer), deep = Math.min(...f.map(p => P.reduce((d, a, i) => { const b = P[(i + 1) % P.length], e = sub(b, a), t = Math.max(0, Math.min(1, ((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1]) / (e[0] ** 2 + e[1] ** 2 || 1))); return Math.min(d, dist(p, [a[0] + e[0] * t, a[1] + e[1] * t])); }, Infinity))); if (deep < 5) return null;
  const grow = d => { if (!d) return [ccw(f)]; const o = new C.ClipperOffset(2, 100), q = new C.Paths(); o.AddPath(path(ccw(f)), C.JoinType.jtRound, C.EndType.etClosedPolygon); o.Execute(q, d * K); return q.map(back); }, l = []; for (let k = 0; k < 8; k++) { const q = grow(0.85 * deep * k / 7); if (q.length !== 1) return null; l.push(q[0]); }
  return rows(outer, l, h, 0.94 * h);
}
// The way an antique theatre is open: out of the longest straight side of its outline, where sides within 12° of each other count as
// one; a theatre is wider than it is deep, so a side along the longer extent counts more.
function openSide(outer) {
  const p0 = outer.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), chain = ps => { const l = []; ps.forEach(q => { while (l.length > 1 && cross2(sub(l[l.length - 1], l[l.length - 2]), sub(q, l[l.length - 2])) <= 0) l.pop(); l.push(q); }); return l.slice(0, -1); }, H = [...chain(p0), ...chain(p0.slice().reverse())];
  const E = H.map((a, i) => { const e = sub(H[(i + 1) % H.length], a), l = Math.hypot(...e) || 1; return { l, u: [e[0] / l, e[1] / l] }; }), wide = u => { const s = H.map(p => p[0] * u[0] + p[1] * u[1]); return Math.max(...s) - Math.min(...s); };
  let best = 0, out = [0, 1]; E.forEach(({ u }) => { const on = E.filter(e => e.u[0] * u[0] + e.u[1] * u[1] > 0.978), v = [0, 1].map(k => on.reduce((s, e) => s + e.l * e.u[k], 0)), l = Math.hypot(...v), w = [v[0] / l, v[1] / l], n = [w[1], -w[0]], score = l * wide(w) / wide(n); if (score > best) { best = score; out = n; } }); return out;
}
const eighth = u => (Math.round(Math.atan2(u[0], u[1]) * 4 / Math.PI) + 8) % 8;
// An antique theatre that stands as a building: seats in half rings that rise from the orchestra to the outer wall, and the stage
// building across the open side, as high as the wall. open: that side, 0 to 7 from north, when it is chosen.
function theatre(outer, h, open = null) {
  const r = ccw(outer), out = open == null ? openSide(r) : [Math.sin(open * Math.PI / 4), Math.cos(open * Math.PI / 4)], al = [-out[1], out[0]], f = p => p[0] * out[0] + p[1] * out[1], g = p => p[0] * al[0] + p[1] * al[1], at = (a, b) => [out[0] * a + al[0] * b, out[1] * a + al[1] * b];
  const fs = r.map(f), gs = r.map(g), f0 = Math.min(...fs), f1 = Math.max(...fs), g0 = Math.min(...gs), g1 = Math.max(...gs), W = Math.min(g1 - g0, 1.9 * (f1 - f0)), m = (g0 + g1) / 2, stage = Math.max(5, 0.1 * W), front = f1 - stage - 0.06 * W, c = at(front - 0.08 * W, m), inner = offset(r, -Math.max(2, 0.03 * W)).sort((a, b) => size(b) - size(a))[0]; if (!inner || !F().inside(c, inner)) return null;
  const rim = u => inner.reduce((d, a, i) => { const e = sub(inner[(i + 1) % inner.length], a), w = sub(a, c), den = cross2(u, e); if (Math.abs(den) < 1e-9) return d; const t = cross2(w, e) / den, s = cross2(w, u) / den; return t > 0 && s >= 0 && s <= 1 ? Math.min(d, t) : d; }, Infinity);
  const N = 24, dirs = Array.from({ length: N + 1 }, (_, i) => { const a = Math.PI * i / N; return [Math.cos(a) * al[0] - Math.sin(a) * out[0], Math.cos(a) * al[1] - Math.sin(a) * out[1]]; }), reach = dirs.map(rim), R = median(reach), r0 = 0.14 * W; if (!(R > 1.6 * r0)) return null;
  const l = []; for (let k = 0; k < 8; k++) { const q = r0 + (R - r0) * k / 7, arc = dirs.map((u, i) => { const d = Math.min(q, reach[i] * (0.9 + 0.1 * k / 7)); return [c[0] + u[0] * d, c[1] + u[1] * d]; }), e = f(c), s0 = g(arc[0]), s1 = g(arc[N]), up = Math.min(f1 - stage, front) - 0.12 * (7 - k), ring = [...arc, at(up, s1), at(up, s0)].filter((p, i, a) => dist(p, a[(i + 1) % a.length]) > 0.05); const room = k < 7 ? offset(inner, -0.2 * (7 - k)).sort((a, b) => size(b) - size(a))[0] : inner, w = e < up && room ? within(ccw(ring), room) : [];   // every row a little inside the next
     if (!w.length) return null; l.push(w.sort((a, b) => size(b) - size(a))[0]); }
  return rows(outer, l, h, 0.94 * h);
}

// ---------- Houses of an old town ----------
// A pitched roof over an outline close to a rectangle, its ridge along the longer side, else a hipped one; 32°, at most 45 % of the height
// and 7 m. Three of four houses in the old towns whose roofs are mapped have such a roof. → { outer, tris, h, rise, shape } or null.
function pitchedRoof(ring, h) {
  const B = F().obb(ring); if (!B || B.hw < 1.5) return null;
  if (B.fill > 0.86 && B.hl > 1.15 * B.hw) {
    const rise = Math.min(Math.tan(32 * rad) * B.hw, 7, 0.45 * h), k = rise / B.hw, t0 = B.c[0] * B.v[0] + B.c[1] * B.v[1], s = under(ring, [1, -1].map(d => [h - d * k * t0, d * k * B.v[0], d * k * B.v[1]]));
    if (s.h > h - 0.3 * rise) return { ...s, h, rise, shape: 'gabled' };
  }
  const s = hipped(ring, h); return s && { ...s, shape: 'hipped' };
}

// Monuments by their kind: the usual height (the middle one of the mapped monuments of the kind), or null for no kind.
const TALL = { rider: 9.6, obelisk: 6.1, statue: 4.7, column: 3, bust: 2.5, stele: 2 };
function monumentKind(t) {
  const s = [t.man_made, t.memorial, t.monument, t.statue, t.artwork_type, t.kind].filter(Boolean).join(' ').toLowerCase();
  return /equestrian/.test(s) ? 'rider' : /obelisk/.test(s) ? 'obelisk' : /\bbust\b/.test(s) ? 'bust' : /\bstat(ue|ua)\b|sculpture/.test(s) ? 'statue' : /\bcolumn\b/.test(s) ? 'column' : /\bstele\b/.test(s) ? 'stele' : null;
}
const HORSE = [[-1, 0], [-0.72, 0], [-0.62, 0.62], [0.45, 0.62], [0.55, 0], [0.8, 0], [0.8, 0.75], [1.2, 1.25], [1.05, 1.5], [0.75, 1.45], [0.45, 1.08], [0.2, 1.08], [0.22, 1.75], [0.08, 2.05], [-0.12, 2.05], [-0.25, 1.75], [-0.25, 1.08], [-0.8, 1.05], [-1.1, 0.5]];
// → { outer: its foot, tris } of height h at c, facing east (the way it faces is not known).
function monument(kind, c, h) {
  const box = (a, b, top, foot = 0) => block([[c[0] - a, c[1] - b], [c[0] + a, c[1] - b], [c[0] + a, c[1] + b], [c[0] - a, c[1] + b]], top - foot).map(t => t.map(p => [p[0], p[1], p[2] + foot]));
  const up = (r, foot, top, tip = r) => { const n = 12, a = circle(c, r, n), b = circle(c, tip, n), o = [...M().cap([a], foot, false), ...M().cap([b], top, true)]; a.forEach((p, i) => { const j = (i + 1) % n; o.push([[...p, foot], [...a[j], foot], [...b[j], top]], [[...p, foot], [...b[j], top], [...b[i], top]]); }); return o; };
  const point = (r, foot, neck, top, thin) => { const q = d => [[c[0] - d, c[1] - d], [c[0] + d, c[1] - d], [c[0] + d, c[1] + d], [c[0] - d, c[1] + d]], a = q(r), b = q(thin), o = M().cap([a], foot, false); a.forEach((p, i) => { const j = (i + 1) % 4; o.push([[...p, foot], [...a[j], foot], [...b[j], neck]], [[...p, foot], [...b[j], neck], [...b[i], neck]], [[...b[i], neck], [...b[j], neck], [...c, top]]); }); return o; };
  let w = 0.2 * h, d = w, T;
  if (kind === 'rider') {   // the side view of a rider, drawn out to its width
    const s = h * 0.38 / 2.05, foot = h * 0.62 - 0.02; w = 0.36 * h; d = 0.27 * h; T = [...box(w, d, 0.05 * h), ...box(0.29 * h, 0.2175 * h, 0.1 * h), ...box(1.25 * s, 0.62 * s, 0.62 * h)];
    T.push(...block(HORSE, 1).map(t => t.map(([x, z, y]) => [c[0] + x * s, c[1] + (0.5 - y) * 0.62 * s, foot + z * (h - foot) / 2.05])));
  } else if (kind === 'statue') T = [...box(w, w, 0.06 * h), ...box(0.13 * h, 0.13 * h, 0.45 * h), ...up(0.075 * h, 0.44 * h, 0.88 * h, 0.06 * h), ...up(0.035 * h, 0.87 * h, h)];
  else if (kind === 'bust') T = [...box(w, w, 0.06 * h), ...box(0.12 * h, 0.12 * h, 0.68 * h), ...up(0.11 * h, 0.67 * h, 0.8 * h, 0.05 * h), ...up(0.06 * h, 0.79 * h, h)];
  else if (kind === 'column') { w = d = 0.12 * h; T = [...box(w, w, 0.1 * h), ...up(0.065 * h, 0.09 * h, 0.94 * h, 0.055 * h), ...box(0.085 * h, 0.085 * h, h, 0.93 * h)]; }
  else if (kind === 'obelisk') { w = d = 0.12 * h; T = [...box(w, w, 0.1 * h), ...point(0.07 * h, 0.09 * h, 0.92 * h, h, 0.045 * h)]; }
  else { w = 0.28 * h; d = 0.12 * h; T = [...box(w, d, 0.1 * h), ...box(0.2 * h, 0.05 * h, h)]; }   // a stele
  return { outer: [[c[0] - w, c[1] - d], [c[0] + w, c[1] - d], [c[0] + w, c[1] + d], [c[0] - w, c[1] + d]], tris: T };
}

// The pieces of a form overlap (a nave stands in its aisles); cut from sheets they have to stand side by side. → [{ ring, h }]:
// towers and domes, then the high part (nave, apse, transept), then the rest of the outline; a flat top keeps the volume.
// raw: the outline; pcs: [{ outer, role, h }]; min: parts narrower than this are left out; lanterns are.
// one: 1 joins the body into one block, 2 the towers and domes too: for a scale at which the parts would be too thin to cut.
function apart(raw, pcs, min, one = 0) {
  pcs = pcs.filter(p => p.role !== 'lantern');
  const C = CL(), T = C.PolyType, E = C.PolyFillType.pftNonZero, HIGH = /^(nave|apse|transept|roof)$/, out = []; let left = [path(ccw(raw))];
  const run = (type, a, b) => { const c = new C.Clipper(), s = new C.Paths(); c.AddPaths(a, T.ptSubject, true); c.AddPaths(b, T.ptClip, true); c.Execute(type, s, E, E); return s; };
  const grow = (r, d) => { const o = new C.ClipperOffset(2), q = new C.Paths(); o.AddPaths(r, C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(q, d * K); return q; };
  const lone = one > 1 ? [] : pcs.filter(p => p.role === 'tower' || p.role === 'dome').sort((a, b) => b.h - a.h).map(p => [p]), high = one ? [] : pcs.filter(p => HIGH.test(p.role || '')), low = pcs.filter(p => !lone.some(l => l[0] === p) && !high.includes(p));
  // A part around another one is cut in two through it, since a block has no hole.
  // The height of a joined block: the volume under all its parts, which overlap, over the outline.
  const bodyH = l => { let rest = left, v = 0, a = 0; l.slice().sort((p, q) => q.h - p.h).forEach(p => { const here = run(C.ClipType.ctIntersection, rest, [path(ccw(p.outer))]), s = here.reduce((t, q) => t + C.Clipper.Area(q), 0); rest = run(C.ClipType.ctDifference, rest, [path(ccw(p.outer))]); v += s * p.h; a += s; }); return a ? v / a : l[0].h; };
  const solid = (paths, h, n = 0) => {
    const hole = paths.find(q => !C.Clipper.Orientation(q)); if (!hole || n > 6) { paths.filter(q => C.Clipper.Orientation(q)).forEach(q => { const r = tidy(back(q)); if (r.length > 2 && signed(r) > 1) out.push({ ring: r, h }); }); return; }
    const x = back(paths.flat()), B = F().obb(ccw(back(paths.find(q => C.Clipper.Orientation(q))))), m = mid(back(hole)), far = 2 * Math.max(...x.map(p => Math.hypot(p[0] - m[0], p[1] - m[1]))), at = (a, b) => [m[0] + B.v[0] * a + B.u[0] * b, m[1] + B.v[1] * a + B.u[1] * b];
    [-1, 1].forEach(k => solid(run(C.ClipType.ctIntersection, paths, [path(ccw([at(-far, 0), at(far, 0), at(far, k * far), at(-far, k * far)]))]), h, n + 1));
  };
  [...lone, high, low].filter(l => l.length).forEach((l, i, all) => {
    const own = l.map(p => path(ccw(p.outer))), last = i === all.length - 1, a = l.reduce((s, p) => s + size(p.outer), 0), h = one && l === low ? bodyH(l) : l.reduce((s, p) => s + p.h * size(p.outer), 0) / a;
    const here = last ? left : run(C.ClipType.ctIntersection, left, own); if (!last) left = run(C.ClipType.ctDifference, left, own); solid(grow(grow(here, -min / 2), min / 2), h);
  });
  return out;
}

// ---------- Which building gets which ----------
// What is chosen by hand, as short text (the link and the project keep it): x: as the map has it; h: the hipped roof where it
// is not drawn by itself; a, b, c: a church tower
// (one in front, a pair in front, one over the middle); m, f: a dome in the middle or at the front, with its width in metres;
// g: many small domes, one over every bay.
// r: a stadium with its stands and a roof over them. o0 to o7: the side on which an antique theatre is open, from north clockwise.
const CODE = /^(?:r|o[0-7]|[xh]?[abc]?(?:[mf]\d{0,2}|g)?)$/;
const choice = s => { const q = /^([xh]?)([abc]?)(?:([mf])(\d{0,2})|(g))?$/.exec(s || '') || []; return { ring: s === 'r', open: /^o[0-7]$/.test(s || '') ? +s[1] : null, plain: q[1] === 'x', hip: q[1] === 'h', tower: q[2] || '', dome: q[3] || q[5] || '', wide: +q[4] || 0 }; };
const CHURCH = /^(church|cathedral|basilica|chapel)$/, HALL = /^(castle|palace|manor|mansion|monastery)$/, INN = /(^|\s)(han|hanı|kervansaray\S*|medrese\S*|caravanserai)$/i, COURT = /^(caravanserai|madrasah?|madrasa|medrese)$/;
const whole = m => !!(m.gid && !m.part && !m.wall && !m.bridge && !m.ruin && !m.shell && !F().isRuin(m.tags || {}) && !m.court && !m.body && !m.split && !m.up && m.zr == null && !m.lod2 && !(m.tags || {})['roof:shape'] && !(m.holes || []).length);
// Blocks to live or to work in: a church or a museum on their ground floor does not give them its shape.
const HOMES = /^(apartments|residential|house|detached|semidetached_house|terrace|bungalow|dormitory|cabin|farm|houseboat|static_caravan)$/, WORK = /^(office|commercial|retail|supermarket|kiosk|industrial|warehouse|factory|garage|garages|parking|hotel)$/;
// A house of an old town: by its kind, size and height, and not a new one.
const HOUSE = /^(yes|house|detached|semidetached_house|terrace|residential|apartments|farm|hotel|retail|commercial|office|public|civic|government|school|historic|building|barn|stable|cowshed|farm_auxiliary|manor|mansion|presbytery|convent|monastery|townhall|restaurant|pub|castle|palace)$/;
const house = m => { const t = m.tags || {}, a = size(m.outer), h = m.z1 - m.zm, year = parseInt((/\d{4}/.exec(t.start_date || '') || [])[0], 10); return HOUSE.test(t.building || '') && !t.man_made && !(t.historic && /gate|tower|wall|theatre/.test(t.historic)) && a >= 25 && a <= 2500 && h >= 4 && h <= 22 && !(year >= 1950) && !m.domeRule && !m.domes && !(num(t.min_height) > 0) && t.location !== 'underground'; };
// sites: the grounds of castles, whose buildings are the castle's. old: says of a point if it lies in an old town (ATLand.oldTown).
function kindOf(m, sites = [], old = null) {
  const t = m.tags || {}, a = size(m.outer), B = t.building || '', V = F().venue(t);
  if (V === 'arena' && m.gid && a >= 800 && !m.part && !m.wall && !m.ruin && !m.shell && !m.lod2 && !m.holds && !m.split && !t['roof:shape']) return 'arena';
  if (!whole(m)) return null; if (V === 'theatre' && !m.holds && a >= 300) { const o = F().obb(m.outer); if (o && (t['theatre:type'] || (o.fill < 0.92 && m.outer.length > 6))) return 'theatre'; }
  return shapeKind(m, sites) || (old && !m.holds && !V && house(m) && old(mid(m.outer)) ? 'old' : null);
}
function shapeKind(m, sites) {
  const t = m.tags || {}, a = size(m.outer), B = t.building || '';
  if (m.holds && !(CHURCH.test(B) && m.holds > 1.15 * ridge(a))) return null;   // (a church with a mapped tower on it keeps it)
  if (CHURCH.test(B) || CHURCH.test(m.historicArea || '') || (t.amenity === 'place_of_worship' && t.religion === 'christian' && !HOMES.test(B) && !WORK.test(B))) return a >= 40 && !(m.known && m.height < 7) ? 'church' : null;
  if (COURT.test(B) || COURT.test(t.historic || '') || ((INN.test(t.name || '') || INN.test(t.alt_name || '')) && (t.historic || t.tourism || t.wikidata))) { const o = F().obb(m.outer); return o && o.fill > 0.7 && o.hw >= 10 && o.hw <= 45 && o.hw / o.hl > 0.5 ? 'yard' : null; }
  if (a < 900 || m.domeRule || m.domes || (m.z1 - m.zm) < 5) return null;
  return HALL.test(B) || HALL.test(t.historic || '') || (!/^(mosque|temple|synagogue|roof|greenhouse)$/.test(B) && sites.some(s => F().inside(mid(m.outer), s))) ? 'hall' : null;
}
// A stadium can have a roof over its stands, around the field that its outline leaves open, or around a likely one in a large outline.
const stands = m => ((m.holes || []).length ? m.holes : size(m.outer) >= 8000 ? [field(m.outer)].filter(Boolean) : []);
const bowl = m => { const t = m.tags || {}, S = window.ATStructures; return !!S && F().venue(t) === 'stadium' && !m.part && !m.ruin && !m.wall && !m.lod2 && !m.split && !!m.gid && stands(m).length > 0 && !!S.stadium(m.outer, stands(m), m.z1 - m.zm); };
// A dome can be set by hand where such buildings have one: a place of worship, a tomb, a bath, a palace, a theatre, a museum, a
// library, a parliament or a town hall, said by the tags, by Wikidata (about: { kinds, listed }) or, where the map says only
// "building", by the name; else a large listed building that is no block of homes. A name alone says nothing, and a tower
// (over 40 m and twice as high as it is wide) has none, unless it is a place of worship, whose height may be its spire's.
const FAITH = /^(church|cathedral|basilica|chapel|mosque|synagogue|temple|shrine|monastery|convent|baptistery|gurdwara)$/;
const DOMED = /^(mausoleum|tomb|bathhouse|public_bath|hammam|hamam|bedesten|palace|castle|manor|mansion|museum|gallery|theatre|opera|opera_house|concert_hall|library|observatory|planetarium|parliament|capitol|townhall|town_hall|courthouse|casino)$/;
const DOMED_KIND = /church|cathedral|basilica|chapel|mosque|synagogue|temple|shrine|monastery|mausoleum|tomb|türbe|hammam|public bath|thermae|palace|castle|museum|theatre|theater|opera|concert hall|library|observatory|planetarium|parliament|capitol|town hall|city hall|courthouse/i;
const DOMED_NAME = /(?:^|[^\p{L}])(?:palace|palais|palazzo|palacio|palácio|sarayı|basilica|capitol|camii|mosque|türbesi|tomb|mausoleum|medresesi|madrasa|külliyesi|imareti|kütüphanesi|library|gözlemevi|hamamı|hammam|bedesteni|observatory|opera|opéra|museum|müzesi|musée|museo|parliament|town hall|city hall|hôtel de ville)(?=$|[^\p{L}])/iu, NOT_NAME = /apartm|(?:^|[^\p{L}])(?:apt|h[oô]tel(?! de ville)|oteli?|residences?|towers?|plaza)(?=$|[^\p{L}])/iu;
const slender = m => { const B = F().obb(m.outer), h = m.z1 - m.zm; return !!B && h > 40 && h > 4 * B.hw; };
function wearsDome(m, about = null) {
  const t = m.tags || {}, B = t.building || '', plain = /^(yes|public|civic|historic|government|university)?$/.test(B), kinds = (about && about.kinds) || '', homes = HOMES.test(B), said = [B, t.amenity, t.tourism, t.leisure, t.historic, t.building_type];
  if (FAITH.test(B) || FAITH.test(t.historic || '') || (t.amenity === 'place_of_worship' && !homes && !WORK.test(B))) return true;
  if (homes || slender(m)) return false;
  if (DOMED.test(B) || DOMED.test(t.historic || '') || (!WORK.test(B) && (said.some(v => DOMED.test(v || '')) || DOMED_KIND.test(kinds))) || (plain && DOMED_NAME.test(t.name || '') && !NOT_NAME.test(t.name || ''))) return true;
  return size(m.outer) >= 900 && m.z1 - m.zm <= 45 && !!((t.historic && t.historic !== 'no') || t.heritage || t.listed_status || t.HE_ref || t['ref:mhs'] || (about && about.listed));
}
const roomy = m => whole(m) && size(m.outer) >= 150;   // (a dome that a link or a project brings is drawn on any of these)
// The front of a building: the middle of the long side that is nearest to a street (roads: lines of points).
function front(m, r, roads) {
  const B = F().obb(m.outer), near = p => roads.reduce((d, l) => l.reduce((e, q) => Math.min(e, Math.hypot(q[0] - p[0], q[1] - p[1])), d), Infinity), s = [1, -1].map(k => [B.c[0] + k * B.v[0] * B.hw, B.c[1] + k * B.v[1] * B.hw]), k = near(s[1]) < near(s[0]) ? -1 : 1, d = Math.max(0, B.hw - r - 0.5);
  return [B.c[0] + k * B.v[0] * d, B.c[1] + k * B.v[1] * d];
}
// Large castles and palaces have a pitched roof on the maps of Europe (of 900 m² and more: 71 of 76 in and around Czechia and
// Austria, 10 of 11 in Spain). Elsewhere too few maps say it, and in dry countries many roofs are flat: there the roof stays
// flat until it is chosen on the card. (Europe without Türkiye and the coast of North Africa.)
const pitched = (lat, lng) => lat > 36 && lat < 72 && lng > -25 && lng < 40 && !(lng > 26 && lat < 42.1) && !(lat < 37.6 && lng > -1 && lng < 11.5);
// Is the estimated form of a building drawn? hips: hipped roofs come by themselves here.
const drawn = form => { const o = choice(form.code); return !o.plain && !/^bowl$/.test(form.kind || '') && (!/^(hall|old)$/.test(form.kind || '') || form.hips || o.hip); };
// A church with what the map draws on it. core: its outline without the side rooms, which then stand low around it.
function shaped(o, m) {
  const tops = m.tops || [], opts = { ...o, tops }, C = m.core && church(m.core, opts); if (!C) return church(m.outer, opts);
  beyond(m.outer, m.core).forEach(q => { if (size(q) > 10) C.parts.push({ role: 'side', ...flat(q, 0.5 * C.h) }); }); return C.parts.every(q => F().closedSolid(q.tris)) ? C : church(m.outer, opts);
}
// Many small domes can be chosen where the outline is a plain rectangle with room for them: the bays, or null.
const bays = m => { const B = F().obb(m.outer); return B ? m.domes || F().domeGrid(m.outer, B.hw >= 18 ? 15 : 9.3) : null; };
// The pieces of one building, or null when it stays as it is. Every piece has the building's id and its form: { kind, raw:
// the building as the map has it, code: what was chosen, h: its height without tower and dome }.
function build(m, kind, code = '', { roads = [], roofs = true, hips = true } = {}) {
  const form = { kind, raw: m, code, h: m.z1 - m.zm, hips }, o = choice(code), on = drawn(form), H = form.h, out = [], piece = (s, role) => ({ ...m, outer: s.outer, z1: m.zm + s.h, height: s.h, lod2: { tris: s.tris, h: s.h }, form, role });
  if (o.ring) { const s = bowl(m) && window.ATStructures.stadium(m.outer, stands(m), H); if (!s) return null; form.kind = 'bowl'; form.guess = !m.holes.length; return [{ ...m, holes: stands(m), form, role: 'bowl', lod2: { tris: s.tris, h: H }, solid: s.solid }]; }
  if (kind === 'bowl' || (!kind && o.plain && m.field)) { if (o.plain && m.field) { form.kind = 'bowl'; return [{ ...m, holes: [], form }]; } return [m]; }
  if (kind === 'arena' || kind === 'theatre') {
    const s = !on ? null : kind === 'arena' ? arena(m.outer, m.holes || [], H) : theatre(m.outer, H, o.open) || theatre(m.outer, H); if (!s) return code ? [{ ...m, form }] : null;
    form.tiers = s.tiers; if (kind === 'theatre') form.open = eighth(openSide(ccw(m.outer))); return [{ ...m, holes: [s.hole], form, role: kind, lod2: { tris: s.tris, h: H } }];
  }
  if (kind === 'stage') return on ? [{ ...m, form }] : [];
  if (o.dome === 'g') { const q = { ...m, domes: bays(m), est: m.est, form }; if (!q.domes || kind === 'church') return null; F().roofs([q]); return [q]; }
  const B = F().obb(m.outer), R = Math.max(1, Math.min(B.hw, (o.wide || Math.round(Math.min(12, 0.6 * B.hw))) / 2));
  if (on && roofs && kind === 'church') {
    // A height on the map that is far above any nave of this size is that of a tower; one from Wikidata may be either. The
    // body then has the usual height, whether Wikidata answers or not, and a mapped bell tower takes the known one.
    const rule = ridge(size(m.outer)), own = m.known && num((m.tags || {}).height) && H <= 1.6 * rule ? H : null, C = shaped({ h: own, tower: o.tower, towerTop: (m.known && H > 1.6 * rule) || m.est === 'wikidata' ? H : m.towerH, dome: o.dome ? o.wide || true : 0, front: o.dome === 'f' }, m);
    if (C) { form.h = C.h; const q = own ? {} : { known: false, est: 'landmark rule', ...((m.known && H > 1.6 * rule) || m.est === 'wikidata' ? { towerH: m.towerH || H } : {}) }; return C.parts.map(p => ({ ...piece(p, p.role), ...q, split: m.gid })); }
  }
  if (on && roofs && kind === 'hall') { const s = hipped(m.outer, H); if (s) out.push({ ...piece(s, 'roof'), roof: { kind: 'hipped', shape: 'hipped', guessed: true, h: s.rise } }); }
  if (on && roofs && kind === 'old') { const s = pitchedRoof(m.outer, H); if (s) out.push({ ...piece(s, 'roof'), roof: { kind: s.shape, shape: s.shape, guessed: true, h: s.rise } }); }
  if (on && kind === 'yard') { const y = yard(m.outer); if (y) out.push({ ...m, holes: [y], form, role: 'yard' }); }
  if ((kind === 'hall' || kind === 'old') && !on && !o.dome) out.push({ ...m, form });
  // A church as a plain block keeps the domes and towers of the map.
  if (kind === 'church' && !out.length && (m.tops || []).length) out.push({ ...m, form, split: m.gid }, ...m.tops.map(q => { const s = q.role === 'dome' ? domed(F().obb(q.outer).c, q.top.r, q.top.foot) : flat(q.outer, q.height); return { ...piece(s, q.role), split: m.gid }; }));
  if (o.dome) { if (!out.length) out.push({ ...m, form }); const c = o.dome === 'f' ? front(m, R, roads) : B.c; out.push({ ...piece(domed(c, R, H + 0.25 * R), 'dome') }); out.forEach(b => { b.split = m.gid; }); }
  return out.length ? out : null;
}
// An obelisk or a column that the map draws as a small building: its figure, at its height, or at the usual one for its width
// (an obelisk stands 9 of its widths high, a column 8).
function standing(m) {
  const t = m.tags || {}, k = t.building && !(num(t.min_height) > 0) && size(m.outer) < 80 && /^(obelisk|column)$/.test(t.man_made || '') ? t.man_made : null; if (!k) return null;
  const B = F().obb(m.outer), sure = m.known || m.est === 'wikidata', h = sure ? m.z1 - m.zm : Math.min(35, Math.max(TALL[k], (k === 'obelisk' ? 9 : 8) * 2 * B.hw)), q = monument(k, B.c, h);
  return { ...m, outer: q.outer, holes: [], z1: m.zm + h, height: h, est: sure ? m.est : 'monument rule', wall: true, spire: 'monument', figure: k, lod2: { tris: q.tris, h }, tags: { ...t, historic: 'monument' }, landmark: m.landmark || t.name || '' };
}
// The buildings of a model with their estimated forms: { list, n: how many of each kind }.
function apply(ms, { sites = [], roads = [], roofs = true, hips = true, old = null } = {}) {
  const n = { church: 0, hall: 0, yard: 0, theatre: 0, arena: 0, old: 0 }, taken = new Set();
  return { n, list: ms.flatMap(m => { const pole = standing(m); if (pole) return [pole]; const k = kindOf(m, sites, roofs ? old : null); if (!k) return [m]; let r = null; try { r = build(m, k, '', { roads, roofs, hips }); } catch (e) { r = null; } if (!r) return [m]; if (m.tops) taken.add(m.gid); if (drawn(r[0].form)) n[k]++; return r; }).filter(m => !m.on || !taken.has(m.on)) };
}
// What the card of a building offers: { kind, code, tower, dome, estimate }, or null. about: its Wikidata item, when known. A dome
// that was chosen before can always be taken off again.
function offers(b, about = null) {
  const raw = b.form ? b.form.raw : b, k = b.form ? b.form.kind : null; if (k === 'bowl' || (!b.form && bowl(b))) return { kind: null, ring: true, field: !!raw.field, code: b.form ? b.form.code : '', estimate: false, tower: false, dome: false };
  if (k === 'arena' || k === 'theatre') return { kind: k, code: b.form.code, open: k === 'theatre' ? b.form.open : null, estimate: true, tower: false, dome: false };
  if (!b.form && !(roomy(b) && (wearsDome(b, about) || b.domes))) return null; const has = !!raw.domes || !!(b.form && choice(b.form.code).dome), dome = k !== 'stage' && k !== 'yard' && ((!!k && k !== 'old') || has || wearsDome(raw, about)) && !(raw.tops || []).some(q => q.role === 'dome') && size(raw.outer) >= 60;
  if (b.form && !k && !has) return null;
  return { kind: k, code: b.form ? b.form.code : '', estimate: !!k, tower: k === 'church' && !(raw.tops || []).some(q => q.role === 'tower'), dome, many: dome && k !== 'church' && !!bays(raw), auto: !!raw.domes };
}

window.ATForms = { arena, theatre, pitchedRoof, field, CODE, choice, ridge, read, church, skeleton, hipped, yard, stage, apart, monumentKind, monument, TALL, kindOf, build, apply, offers, roomy, pitched, drawn };
})();
