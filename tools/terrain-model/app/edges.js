// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the edges of a print as the program of a printer counts them. It reads the written file, takes corners with the
// same numbers for one, and wants every edge to belong to exactly two faces. Solids that only touch along an edge (two houses
// wall to wall, two folds of a statue) are closed by themselves, but there four faces meet. The list of parts is in ../app.js.
const GAP = 0.004;   // how far such solids are moved apart in the middle of the edge, in millimetres: no print shows it
// The numbers that are written: whole steps of a ten-thousandth of a millimetre, as in the .3mf. An .stl keeps them apart up
// to 0.8 m, so larger prints have larger steps.
const stepOf = bodies => { let m = 0; for (const b of bodies) for (const t of b) for (const p of t) m = Math.max(m, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])); return m > 800 ? 1e3 : 1e4; };
// The corners of all faces as numbers, equal ones with the same, and the edges that do not belong to one face each way.
function faults(T, K) {
  const n = T.length; let size = 1024; while (size < 4 * n) size *= 2; const slot = new Int32Array(size).fill(-1), X = new Float64Array(3 * 3 * n), V = new Int32Array(3 * n); let count = 0;
  T.forEach((t, i) => { for (let c = 0; c < 3; c++) {
    const x = Math.round(t[c][0] * K), y = Math.round(t[c][1] * K), z = Math.round(t[c][2] * K); let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)); h = (h ^ (h >>> 15)) & (size - 1);
    for (;;) { const v = slot[h]; if (v < 0) { slot[h] = count; X[3 * count] = x; X[3 * count + 1] = y; X[3 * count + 2] = z; V[3 * i + c] = count++; break; } if (X[3 * v] === x && X[3 * v + 1] === y && X[3 * v + 2] === z) { V[3 * i + c] = v; break; } h = (h + 1) & (size - 1); }
  } });
  const E = new Float64Array(3 * n); let m = 0; const flat = i => V[3 * i] === V[3 * i + 1] || V[3 * i + 1] === V[3 * i + 2] || V[3 * i] === V[3 * i + 2];
  for (let i = 0; i < n; i++) if (!flat(i)) for (let c = 0; c < 3; c++) { const a = V[3 * i + c], b = V[3 * i + (c + 1) % 3]; E[m++] = (Math.min(a, b) * count + Math.max(a, b)) * 2 + (a < b ? 0 : 1); }
  const S = E.subarray(0, m).sort(), bad = new Set(); for (let i = 0; i < m;) { const e = Math.floor(S[i] / 2); let j = i; while (j < m && Math.floor(S[j] / 2) === e) j++; if (j - i !== 2 || S[i] === S[i + 1]) bad.add(e); i = j; }
  return { V, flat, bad, key: (a, b) => Math.min(a, b) * count + Math.max(a, b) };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
// bodies: lists of triangles, each one or more closed solids, that go into one mesh. → the same lists, where every edge
// belongs to two faces; the numbers are the ones that are written. Around an edge with more faces the ones that have a solid
// between them stay together, and the middle of the edge goes a little into that solid. left: edges that could not be parted.
export function partEdges(bodies, K = stepOf(bodies)) {
  // The ground has most of the faces and hardly ever a fault: first everything else, then all of it once more.
  const large = b => b.length > 1e5; if (bodies.some(large) && bodies.some(b => b.length && !large(b))) { const r = partEdges(bodies.filter(b => !large(b)), K).bodies; bodies = bodies.map(b => (large(b) ? b : r.shift())); }
  return parted(bodies, K);
}
function parted(bodies, K) {
  const even = v => Math.round(v * K) / K, at = p => (even(p[0]) === p[0] && even(p[1]) === p[1] && even(p[2]) === p[2] ? p : [even(p[0]), even(p[1]), even(p[2])]); let T = [], of = [], left = 0;
  bodies.forEach((b, k) => b.forEach(t => { T.push([at(t[0]), at(t[1]), at(t[2])]); of.push(k); }));
  for (let turn = 0; turn < 8; turn++) {
    const { V, flat, bad, key } = faults(T, K), drop = new Uint8Array(T.length); let any = false; T.forEach((_, i) => { if (flat(i)) { drop[i] = 1; any = true; } }); left = bad.size;
    if (bad.size) {
      // Two faces of one solid on each other, back to back, enclose nothing: both go.
      const near = [], twins = new Map(); T.forEach((_, i) => { if (!drop[i] && [0, 1, 2].some(c => bad.has(key(V[3 * i + c], V[3 * i + (c + 1) % 3])))) near.push(i); });
      near.forEach(i => { const v = [V[3 * i], V[3 * i + 1], V[3 * i + 2]], s = v.indexOf(Math.min(...v)), a = v[s], b = v[(s + 1) % 3], c = v[(s + 2) % 3], id = `${of[i]},${a},`, o = twins.get(id + `${c},${b}`); if (o && o.length) { drop[i] = drop[o.pop()] = 1; any = true; return; } const e = id + `${b},${c}`; (twins.get(e) || twins.set(e, []).get(e)).push(i); });
      const at3 = new Map(), edges = new Map(); near.forEach(i => { if (!drop[i]) for (let c = 0; c < 3; c++) { const e = key(V[3 * i + c], V[3 * i + (c + 1) % 3]); if (bad.has(e)) (edges.get(e) || edges.set(e, []).get(e)).push(3 * i + c); } });
      edges.forEach(l => {
        if (l.length < 3) return; const end = q => T[Math.floor(q / 3)][q % 3], next = q => T[Math.floor(q / 3)][(q % 3 + 1) % 3], tip = q => T[Math.floor(q / 3)][(q % 3 + 2) % 3];
        const first = V[l[0]], up = l.map(q => V[q] === first), A = end(l[0]), B = next(l[0]), e = unit(sub(B, A)), side = q => { const w = sub(tip(q), A), h = dot(w, e); return w.map((v, k) => v - h * e[k]); }, W = l.map(side), u = unit(W[0]), v = cross(e, u), R = l.map((q, i) => ({ q, ends: up[i], w: unit(W[i]), r: Math.hypot(...W[i]), a: Math.atan2(dot(W[i], v), dot(W[i], u)), body: of[Math.floor(q / 3)] }));
        // Seen around the edge a solid begins at a face that runs down and ends at one that runs up. At the same angle the end comes first.
        const pairs = [], match = m => {
          m.sort((a, b) => a.a - b.a); for (let i = 0; i + 1 < m.length; i++) if (!m[i].ends && m[i + 1].ends && m[i + 1].a - m[i].a < 3 / K / Math.max(1e-3, Math.min(m[i].r, m[i + 1].r))) { [m[i], m[i + 1]] = [m[i + 1], m[i]]; i++; }
          const open = [], had = new Set(); for (let k = 0; k < 2; k++) m.forEach(x => { if (had.has(x)) return; if (!x.ends) { if (!k) open.push(x); } else if (open.length) { const o = open.pop(); had.add(x); had.add(o); pairs.push([o, x]); } });
        };
        const by = new Map(); R.forEach(x => (by.get(x.body) || by.set(x.body, []).get(x.body)).push(x)); const whole = [...by.values()].every(m => 2 * m.filter(x => x.ends).length === m.length); if (whole) by.forEach(match); else match(R);
        const mid = A.map((v, k) => (v + B[k]) / 2); pairs.forEach(([o, x], i) => {
          const out = sub(cross(e, x.w), cross(e, o.w)); const d = Math.hypot(...out) > 0.05 ? unit(out).map(v => -v) : unit(x.w.map((v, k) => v + o.w[k])); const far = GAP * (1 + 0.5 * i) * (1 + turn / 2), m = at(mid.map((v, k) => v + far * d[k])); at3.set(o.q, m); at3.set(x.q, m);
        });
      });
      const N = [], O = []; T.forEach((t, i) => {
        if (drop[i]) return; const m = [0, 1, 2].map(c => at3.get(3 * i + c)), n = m.filter(Boolean).length; if (!n) { N.push(t); O.push(of[i]); return; } any = true;
        const add = (...f) => { N.push(f); O.push(of[i]); }, s = n === 1 ? m.findIndex(Boolean) : n === 2 ? (m.findIndex(x => !x) + 1) % 3 : 0, [a, b, c] = [t[s], t[(s + 1) % 3], t[(s + 2) % 3]], p = m[s], q = m[(s + 1) % 3], r = m[(s + 2) % 3];
        if (n === 1) { add(a, p, c); add(p, b, c); } else if (n === 2) { add(a, p, c); add(p, q, c); add(p, b, q); } else { add(a, p, r); add(p, b, q); add(r, q, c); add(p, q, r); }
      }); if (any) { T = N; of = O; }
    } else if (any) { const keep = T.map((_, i) => !drop[i]); T = T.filter((_, i) => keep[i]); of = of.filter((_, i) => keep[i]); }
    if (!bad.size) break;
  }
  if (left) console.warn(`${left} edges of the print still belong to more than two faces.`);
  const out = bodies.map(() => []); T.forEach((t, i) => out[of[i]].push(t)); return { bodies: out, left };
}
