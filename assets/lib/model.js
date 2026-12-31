// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools 3D model library: triangle meshes for buildings, domes, minarets and a printable ground slab,
// and writers for OBJ, DXF (3DFACE + polylines + points) and binary STL. Units are metres, Z up, north +Y.
// Needs earcut (https://cdn.jsdelivr.net/npm/earcut@2.2.4) for roofs and floors.
(function () {
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const normal = t => cross(sub(t[1], t[0]), sub(t[2], t[0]));
// Flip a triangle so it faces away from point c (for convex pieces: domes, cylinders, cones).
const away = (t, c) => { const n = normal(t), m = sub(t[0], c); return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [t[0], t[2], t[1]] : t; };

// Earcut leaves out a point that lies on a straight line with its neighbours, also where holes in one row are joined to each
// other: the walls below have that point and the cap has not, so the solid is open there. Triangles with an edge over such a
// point are split at it. idx: triangles that all turn the same way (three numbers of points each) → the same with every point.
function whole(idx, pts, rings) {
  const ids = new Map(), id = pts.map((p, i) => { const k = p[0] + ',' + p[1]; if (!ids.has(k)) ids.set(k, i); return ids.get(k); }), N = pts.length, all = [...ids.values()], E = new Set(), todo = [], out = [];
  let n = 0; rings.forEach(r => { r.forEach((p, i) => { const a = id[n + i], b = id[n + (i + 1) % r.length]; E.add(a * N + b).add(b * N + a); }); n += r.length; });   // the walls, whichever way the ring runs
  for (let i = 0; i < idx.length; i += 3) { const t = [id[idx[i]], id[idx[i + 1]], id[idx[i + 2]]]; todo.push(t); t.forEach((q, j) => E.add(q * N + t[(j + 1) % 3])); }
  // The point nearest to a on the way to b, for an edge that no wall and no other triangle has.
  const on = (a, b) => {
    const [x, y] = pts[a], u = pts[b][0] - x, v = pts[b][1] - y, L = u * u + v * v; let best = -1, at = 1 - 1e-9;
    for (const k of all) { if (k === a || k === b) continue; const p = pts[k][0] - x, q = pts[k][1] - y, t = (p * u + q * v) / L; if (t > 1e-9 && t < at && Math.abs(p * v - q * u) <= 1e-9 * L) { at = t; best = k; } }
    return best;
  };
  while (todo.length) {
    const t = todo.pop(); let cut = false;
    for (let j = 0; j < 3 && !cut; j++) { const a = t[j], b = t[(j + 1) % 3], c = t[(j + 2) % 3]; if (E.has(b * N + a)) continue; const k = on(a, b); if (k >= 0 && k !== c) { todo.push([a, k, c], [k, b, c]); [[c, k], [k, c]].forEach(([p, q]) => E.add(p * N + q)); cut = true; } }
    if (!cut) out.push(...t);
  }
  return out;
}
// Flat polygon (outer counter-clockwise, holes clockwise) at height z, facing up or down.
function cap(rings, z, up) {
  const flat = [], holes = [], pts = [], out = [];
  rings.forEach((r, k) => { if (k) holes.push(pts.length); r.forEach(p => { pts.push(p); flat.push(p[0], p[1]); }); });
  let idx = earcut(flat, holes.length ? holes : null, 2);
  // All counter-clockwise. The sign of a triangle without an area (three points in a line, to the last digit) says nothing:
  // it turns like the others, which is how earcut gives them, or its three edges would be open.
  const twice = i => { const [a, b, c] = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - a[0], c[1] - a[1]], t = u[0] * v[1] - v[0] * u[1]; return Math.abs(t) > 1e-9 * (u[0] * u[0] + u[1] * u[1] + v[0] * v[0] + v[1] * v[1]) ? t : 0; };
  let all = 0; for (let i = 0; i < idx.length; i += 3) all += twice(i);
  for (let i = 0; i < idx.length; i += 3) if ((twice(i) || all) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  if (idx.length < 3 * (pts.length + 2 * holes.length - 2)) idx = whole(idx, pts, rings);
  for (let i = 0; i < idx.length; i += 3) {
    const [A, B, C] = [idx[i], idx[i + 1], idx[i + 2]].map(k => pts[k]), t = [[A[0], A[1], z], [B[0], B[1], z], [C[0], C[1], z]];
    out.push(up ? t : [t[0], t[2], t[1]]);
  }
  return out;
}
// Walls between z0 and z1 for every ring (outer counter-clockwise, holes clockwise: normals point out).
function walls(rings, z0, z1) {
  const out = [];
  rings.forEach(r => r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], a = [p[0], p[1], z0], b = [q[0], q[1], z0], c = [q[0], q[1], z1], d = [p[0], p[1], z1];
    out.push([a, b, c], [a, c, d]);
  }));
  return out;
}
// Half-ellipsoid of radius rr and height hh standing on z at (x, y).
function dome(x, y, z, rr, hh, nu = 20, nv = 6) {
  const out = [], P = (i, j) => { const u = i / nu * 2 * Math.PI, v = j / nv * Math.PI / 2; return [x + rr * Math.cos(v) * Math.cos(u), y + rr * Math.cos(v) * Math.sin(u), z + hh * Math.sin(v)]; };
  const c = [x, y, z];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = P(i, j), b = P(i + 1, j), cc = P(i + 1, j + 1), d = P(i, j + 1);
    if (j < nv - 1) out.push(away([a, b, cc], c), away([a, cc, d], c)); else out.push(away([a, b, d], c));
  }
  for (let i = 0; i < nu; i++) out.push(away([c, P(i + 1, 0), P(i, 0)], [x, y, z + hh]));   // base, facing down
  return out;
}
// Where a building starts and ends when the ground's heights are times vx: { foot, top, mid } (mid: the ground its roof
// shape counts from). Only the ground is stretched. The pieces of a stack (zr, see stand in fabric.js) share one ground, and
// a piece that starts above it (up) keeps its distance to it. A merlon starts on top of its wall (lift).
function levels(b, vx = 1) {
  if (b.zr == null) { const z = b.z0 * vx; return { foot: z + (b.lift || 0), top: z + b.z1 - b.z0, mid: (b.zm == null ? b.z0 : b.zm) * vx }; }
  const mid = b.zr * vx, top = mid + b.z1 - b.zr; return { foot: b.up ? mid + b.z0 - b.zr : Math.min(b.z0 * vx, top - 1), top, mid };
}
// Building with the shape the drawing uses: g = { z0, z1, top, rr, domeH, pyrH }.
function building(b, g) {
  const rings = [b.outer, ...(b.holes || [])], out = walls(rings, g.z0, g.z1);
  out.push(...cap(rings, g.z0, false));
  if (g.pyrH > 0.2) {
    const apex = [b.c[0], b.c[1], g.top], mid = [b.c[0], b.c[1], g.z1];
    b.outer.forEach((p, i) => { const q = b.outer[(i + 1) % b.outer.length]; out.push(away([[p[0], p[1], g.z1], [q[0], q[1], g.z1], apex], mid)); });
    (b.holes || []).forEach(h => out.push(...cap([h], g.z1, true)));
  } else out.push(...cap(rings, g.z1, true));
  if (g.rr > 0.5 && g.domeH > 0.3) out.push(...dome(b.c[0], b.c[1], g.z1, g.rr, g.domeH));
  return out;
}
// One closed surface around touching upright pieces ({ outer, holes, lift? }; no two overlap in plan, except a merlon,
// which stands on the piece under it): the faces between two pieces are left out, and points and levels where pieces
// meet are shared, so every edge is used once each way. lo(b) and hi(b) give a piece's foot and top (a merlon's foot is
// that of its piece). Null when the pieces do not fit together (then draw them one by one).
function shell(pieces, lo, hi) {
  const C = ClipperLib, K = 1000, EPS = 2.5, path = r => r.map(p => ({ X: Math.round(p[0] * K), Y: Math.round(p[1] * K) }));
  const box = r => r.reduce((b, p) => [Math.min(b[0], p.X), Math.min(b[1], p.Y), Math.max(b[2], p.X), Math.max(b[3], p.Y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const q4 = v => Math.round(v * 1e4) / 1e4, solids = pieces.map(b => ({ rings: [b.outer, ...(b.holes || [])].map(path), lo: q4(lo(b)), hi: q4(hi(b)), tooth: !!b.merlon })), teeth = solids.filter(s => s.tooth);
  teeth.forEach(t => { t.box = box(t.rings[0]); });
  // Plan cells: a piece without the merlons on it, and the merlons.
  const cells = [];
  const cell = (rings, s) => cells.push({ rings: rings.map((r, i) => (C.Clipper.Area(r) > 0) === !i ? r : r.slice().reverse()), lo: s.lo, hi: s.hi });
  solids.forEach(s => {
    if (s.tooth) return cell(s.rings, s);
    const b = box(s.rings[0]), on = teeth.filter(t => t.box[0] < b[2] && b[0] < t.box[2] && t.box[1] < b[3] && b[1] < t.box[3]); if (!on.length) return cell(s.rings, s);
    const c = new C.Clipper(), tree = new C.PolyTree(); c.AddPaths(s.rings, 0, true); on.forEach(t => c.AddPaths(t.rings, 1, true)); c.Execute(2, tree, 0, 1);
    const walk = ns => ns.forEach(n => { if (Math.abs(C.Clipper.Area(n.Contour())) > 2000) cell([n.Contour(), ...n.Childs().map(h => h.Contour())], s); n.Childs().forEach(h => walk(h.Childs())); });
    walk(tree.Childs());
  });
  // Shared points: one within 2.5 mm of another is the same point; a point on an edge is a point of that edge.
  const V = [], G = 4000, bins = new Map(), bin = (i, j) => i * 1e6 + j;
  const id = p => { const i = Math.floor(p.X / G), j = Math.floor(p.Y / G);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const v of bins.get(bin(a, b)) || []) if (Math.hypot(V[v].X - p.X, V[v].Y - p.Y) <= EPS) return v;
    V.push({ X: p.X, Y: p.Y, z: new Set() }); (bins.get(bin(i, j)) || bins.set(bin(i, j), []).get(bin(i, j))).push(V.length - 1); return V.length - 1; };
  cells.forEach(c => { c.ids = c.rings.map(r => r.map(id)); });
  const between = (a, b, list) => { const A = V[a], B = V[b], dx = B.X - A.X, dy = B.Y - A.Y, L = Math.hypot(dx, dy), res = [];
    list.forEach(v => { if (v === a || v === b) return; const x = V[v].X - A.X, y = V[v].Y - A.Y, t = (x * dx + y * dy) / L; if (t > 0 && t < L && Math.abs(x * dy - y * dx) / L <= EPS) res.push([t, v]); });
    return res.sort((p, q) => p[0] - q[0]).map(p => p[1]); };
  const nearEdge = (a, b) => { const s = new Set(), A = V[a], B = V[b]; for (let i = Math.floor((Math.min(A.X, B.X) - EPS) / G); i <= Math.floor((Math.max(A.X, B.X) + EPS) / G); i++) for (let j = Math.floor((Math.min(A.Y, B.Y) - EPS) / G); j <= Math.floor((Math.max(A.Y, B.Y) + EPS) / G); j++) (bins.get(bin(i, j)) || []).forEach(v => s.add(v)); return [...s]; };
  // The outline of a cell over the shared points: a strip of no width (there and back along one edge) drops out, and what
  // is left is walked into rings again, turning into the cell first where rings touch. → [[outer, ...holes]].
  const ringArea = r => r.reduce((t, v, i) => { const p = V[v], q = V[r[(i + 1) % r.length]]; return t + (p.X * q.Y - q.X * p.Y) / 2; }, 0);
  const retrace = rings => {
    const next = new Map(), has = (u, v) => (next.get(u) || []).includes(v), drop = (u, v) => { const l = next.get(u); l.splice(l.indexOf(v), 1); };
    rings.forEach(r => r.forEach((u, i) => { const t = r[(i + 1) % r.length]; if (u === t) return; let p = u; [...between(u, t, nearEdge(u, t)), t].forEach(v => { if (has(v, p)) drop(v, p); else (next.get(p) || next.set(p, []).get(p)).push(v); p = v; }); }));
    const loops = [];
    next.forEach((l, s0) => { while (l.length) {
      const r = [s0]; let u = s0, v = l.pop();
      while (v !== s0) { r.push(v); const o = next.get(v) || []; if (!o.length) return; const back = Math.atan2(V[u].Y - V[v].Y, V[u].X - V[v].X), cw = w => { const d = back - Math.atan2(V[w].Y - V[v].Y, V[w].X - V[v].X); return d <= 1e-9 ? d + 2 * Math.PI : d; };
        const w = o.reduce((m, x) => (cw(x) < cw(m) ? x : m)); drop(v, w); u = v; v = w; }
      if (r.length > 2) loops.push(r);
    } });
    const outer = loops.filter(r => ringArea(r) > 0).map(r => [r]);
    loops.filter(r => ringArea(r) <= 0).forEach(h => { const p = V[h[0]], o = outer.filter(([r]) => { let c = false; r.forEach((v, i) => { const m = V[v], n = V[r[(i + 1) % r.length]]; if ((m.Y > p.Y) !== (n.Y > p.Y) && p.X < (n.X - m.X) * (p.Y - m.Y) / (n.Y - m.Y) + m.X) c = !c; }); return c; })[0]; if (o) o.push(h); });
    return outer;
  };
  const edges = new Map(), ek = (a, b) => a * 1e6 + b; let bad = false;
  const parts = cells.flatMap(c => retrace(c.ids).map(ids => ({ ids, lo: c.lo, hi: c.hi })));
  parts.forEach(c => {
    c.ids.forEach(r => r.forEach((a, i) => { const k = ek(a, r[(i + 1) % r.length]); if (edges.has(k)) bad = true; edges.set(k, c); V[a].z.add(c.lo).add(c.hi); }));
  });
  if (bad) return null;
  // Triangles over every point of a cell, also those along a straight edge (earcut leaves them out, and the surface would
  // open there): the best-shaped free ear first, courtyards joined to the outline by their shortest free link.
  const turn = (a, b, c) => (V[b].X - V[a].X) * (V[c].Y - V[a].Y) - (V[c].X - V[a].X) * (V[b].Y - V[a].Y), len = (a, b) => Math.hypot(V[a].X - V[b].X, V[a].Y - V[b].Y);
  const ears = rings => {
    let r = rings[0].slice(); const left = rings.slice(1), tri = [];
    while (left.length) {
      const segs = [r, ...left].flatMap(q => q.map((v, i) => [v, q[(i + 1) % q.length]])), links = left.flatMap((h, k) => h.flatMap((v, j) => r.map((u, i) => [len(u, v), i, k, j, u, v]))).sort((x, y) => x[0] - y[0]);
      const [, i, k, j] = links.find(([, , , , u, v]) => !segs.some(([p, q]) => p !== u && p !== v && q !== u && q !== v && turn(u, v, p) * turn(u, v, q) <= 0 && turn(p, q, u) * turn(p, q, v) <= 0)) || links[0], h = left.splice(k, 1)[0];
      r = [...r.slice(0, i + 1), ...h.slice(j), ...h.slice(0, j + 1), ...r.slice(i)];
    }
    while (r.length > 3) {
      let best = -1, bq = -Infinity;
      for (let i = 0; i < r.length; i++) {
        const a = r[(i - 1 + r.length) % r.length], v = r[i], b = r[(i + 1) % r.length], t = turn(a, v, b), q = t / Math.max(len(a, v), len(v, b), len(a, b)) ** 2; if (q <= bq || (best >= 0 && q <= 1e-9)) continue;
        if (q > 1e-9 && r.some(p => p !== a && p !== v && p !== b && turn(a, v, p) >= 0 && turn(v, b, p) >= 0 && turn(b, a, p) >= 0)) continue;
        best = i; bq = q;
      }
      if (best < 0) best = 0;
      tri.push([r[(best - 1 + r.length) % r.length], r[best], r[(best + 1) % r.length]]); r.splice(best, 1);
    }
    tri.push(r); return tri;
  };
  const out = [], P = (v, z) => [V[v].X / K, V[v].Y / K, z];
  parts.forEach(c => {
    const tri = ears(c.ids);
    tri.forEach(([a, b, d]) => out.push([P(a, c.hi), P(b, c.hi), P(d, c.hi)], [P(a, c.lo), P(d, c.lo), P(b, c.lo)]));
    // Sides: only where the neighbour across the edge does not stand.
    c.ids.forEach(r => r.forEach((a, i) => {
      const b = r[(i + 1) % r.length], o = edges.get(ek(b, a)), free = !o ? [[c.lo, c.hi]] : [[c.lo, Math.min(c.hi, o.lo)], [Math.max(c.lo, o.hi), c.hi]].filter(([x, y]) => y > x);
      free.forEach(([z0, z1]) => {
        const chain = v => [z0, ...[...V[v].z].filter(z => z > z0 && z < z1).sort((x, y) => x - y), z1], A = chain(a), B = chain(b);
        for (let m = 0, k = 0; m < A.length - 1 || k < B.length - 1;) {
          if (k === B.length - 1 || (m < A.length - 1 && A[m + 1] <= B[k + 1])) { out.push([P(a, A[m]), P(b, B[k]), P(a, A[m + 1])]); m++; }
          else { out.push([P(a, A[m]), P(b, B[k]), P(b, B[k + 1])]); k++; }
        }
      });
    }));
  });
  const E = new Map(), key = p => p[0] + ',' + p[1] + ',' + p[2];
  out.forEach(t => t.forEach((p, i) => { const a = key(p), b = key(t[(i + 1) % 3]); E.set(a + '|' + b, (E.get(a + '|' + b) || 0) + 1); }));
  for (const [e, n] of E) { const [a, b] = e.split('|'); if ((E.get(b + '|' + a) || 0) !== n) return null; }
  return out;
}
// Minaret or tower: 12-sided cylinder from zb to zt and a cone of height cone.
function spire(p, r, zb, zt, cone, n = 12) {
  const out = [], C = (i, z, rr = r) => [p[0] + rr * Math.cos(i / n * 2 * Math.PI), p[1] + rr * Math.sin(i / n * 2 * Math.PI), z];
  const mid = [p[0], p[1], (zb + zt) / 2], apex = [p[0], p[1], zt + cone];
  for (let i = 0; i < n; i++) {
    out.push(away([C(i, zb), C(i + 1, zb), C(i + 1, zt)], mid), away([C(i, zb), C(i + 1, zt), C(i, zt)], mid));
    out.push(away([C(i, zb), C(i + 1, zb), [p[0], p[1], zb]], [p[0], p[1], zb + 1]));
    out.push(away([C(i, zt, r * 1.05), C(i + 1, zt, r * 1.05), apex], mid), away([C(i, zt, r * 1.05), C(i + 1, zt, r * 1.05), [p[0], p[1], zt]], apex));
  }
  return out;
}
// Ground: an n × n grid over the square |x|,|y| <= R following gz, and a closed base `thick` metres below its lowest point.
function ground(gz, R, n, thick) {
  const st = 2 * R / n, P = (i, j) => { const x = -R + i * st, y = -R + j * st; return [x, y, gz(x, y)]; };
  const top = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
    top.push([a, b, c], [a, c, d]);
  }
  let zmin = Infinity; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) zmin = Math.min(zmin, P(i, j)[2]);
  const zb = zmin - thick, base = [], edge = [];
  for (let i = 0; i < n; i++) edge.push(P(i, 0)); for (let j = 0; j < n; j++) edge.push(P(n, j));
  for (let i = n; i > 0; i--) edge.push(P(i, n)); for (let j = n; j > 0; j--) edge.push(P(0, j));   // counter-clockwise
  edge.forEach((p, k) => { const q = edge[(k + 1) % edge.length], a = [p[0], p[1], zb], b = [q[0], q[1], zb]; base.push([a, b, q], [a, q, p]); });
  edge.forEach((p, k) => { const q = edge[(k + 1) % edge.length]; base.push([[0, 0, zb], [q[0], q[1], zb], [p[0], p[1], zb]]); });   // bottom fan, facing down
  return { top, base, zb };
}

const f3 = v => (Math.round(v * 1000) / 1000).toString();
// m = { parts: [{ name, layer, tris }], lines: [{ layer, pts: [[x,y,z]], closed }], points: [{ layer, p }], note }
function obj(m) {
  const out = ['# ' + m.note, '# metres, Y up, north is -Z'];
  let n = 1;
  m.parts.forEach(p => {
    if (!p.tris.length) return;
    out.push('o ' + p.name, 'g ' + p.layer);
    p.tris.forEach(t => { t.forEach(([x, y, z]) => out.push(`v ${f3(x)} ${f3(z)} ${f3(-y)}`)); out.push(`f ${n} ${n + 1} ${n + 2}`); n += 3; });
  });
  return out.join('\n') + '\n';
}
function dxf(m) {
  const o = ['999', m.note, '0', 'SECTION', '2', 'ENTITIES'];
  m.parts.forEach(p => p.tris.forEach(t => {
    o.push('0', '3DFACE', '8', p.layer);
    [...t, t[2]].forEach(([x, y, z], i) => o.push(String(10 + i), f3(x), String(20 + i), f3(y), String(30 + i), f3(z)));
  }));
  (m.lines || []).forEach(l => {
    if (l.pts.length < 2) return;
    o.push('0', 'POLYLINE', '8', l.layer, '66', '1', '70', l.closed ? '9' : '8');
    l.pts.forEach(([x, y, z]) => o.push('0', 'VERTEX', '8', l.layer, '10', f3(x), '20', f3(y), '30', f3(z), '70', '32'));
    o.push('0', 'SEQEND', '8', l.layer);
  });
  (m.points || []).forEach(({ layer, p }) => o.push('0', 'POINT', '8', layer, '10', f3(p[0]), '20', f3(p[1]), '30', f3(p[2])));
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\n') + '\n';
}
function stl(m) {
  const tris = m.parts.flatMap(p => p.tris), buf = new ArrayBuffer(84 + tris.length * 50), dv = new DataView(buf);
  const head = (m.head || 'a_tools model, metres, Z up, (c) OpenStreetMap contributors').slice(0, 80);
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, tris.length, true);
  tris.forEach((t, i) => {
    const o = 84 + i * 50, nrm = normal(t), l = Math.hypot(...nrm) || 1;
    nrm.forEach((x, j) => dv.setFloat32(o + j * 4, x / l, true));
    t.forEach((p, k) => p.forEach((x, j) => dv.setFloat32(o + 12 + k * 12 + j * 4, x, true)));
  });
  return buf;
}

window.ATModel = { levels, shell, cap, walls, dome, building, spire, ground, obj, dxf, stl, normal };
})();
