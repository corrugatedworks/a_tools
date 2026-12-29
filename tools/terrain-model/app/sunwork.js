// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the sun before and after your building (sunplan.js), worked out beside the page: plain data in, plain data
// out. Everything is a height field of half metres: the ground with the buildings on it, once as it is now and once with your
// building; from every point the way to the sun is followed until it is clear or meets something. The list of parts is in ../app.js.
const rad = Math.PI / 180;

// The heights of the square around the area, north row first: the ground, and the ground with the buildings (flat tops).
function field(T, box, step, list) {
  const [w, e, s, n] = box, nx = Math.ceil((e - w) / step), ny = Math.ceil((n - s) / step), g = new Float32Array(nx * ny), z = new Float32Array(nx * ny), roof = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = z[j * nx + i] = ATTerrain.at(T, w + (i + 0.5) * step, n - (j + 0.5) * step);
  let top = -Infinity;
  list.forEach((b, id) => fill(b, box, step, nx, ny, q => { roof[q] = 1; if (b.z1 > z[q]) z[q] = b.z1; }));
  for (const v of z) if (v > top) top = v;
  return { box, step, nx, ny, g, z, roof, top };
}
// The cells whose middle lies in an outline (its courtyards left out), row by row.
function fill(b, [w, , , n], step, nx, ny, put) {
  const rings = [b.outer, ...(b.holes || [])]; let y0 = Infinity, y1 = -Infinity; for (const p of b.outer) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  for (let j = Math.max(0, Math.floor((n - y1) / step - 0.5)); j < Math.min(ny, Math.ceil((n - y0) / step + 0.5)); j++) {
    const y = n - (j + 0.5) * step, xs = [];
    for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if ((p[1] > y) !== (q[1] > y)) xs.push(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }
    xs.sort((a, c) => a - c);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - w) / step - 0.5)); i < nx && w + (i + 0.5) * step <= xs[k + 1]; i++) put(j * nx + i);
  }
}
// Is a point free towards a sun at this height (its tangent) and direction? from: where the way starts, in metres.
function free(F, x, y, z, tn, dx, dy, from) {
  const { box: [w, , , n], step, nx, ny, top } = F, H = F.z;
  for (let s = from; s < 600; s += s < 12 ? step * 0.9 : step * 1.6) {
    const h = z + s * tn; if (h >= top) return true; const i = Math.floor((x + dx * s - w) / step), j = Math.floor((n - y - dy * s) / step);
    if (i < 0 || j < 0 || i >= nx || j >= ny) return true; if (H[j * nx + i] > h) return false;
  }
  return true;
}
const cellAt = (F, x, y) => { const i = Math.floor((x - F.box[0]) / F.step), j = Math.floor((F.box[3] - y) / F.step); return i < 0 || j < 0 || i >= F.nx || j >= F.ny ? -1 : j * F.nx + i; };
const way = s => ({ tn: Math.tan(s.alt), dx: Math.sin(s.az), dy: Math.cos(s.az), alt: s.alt, w: s.w || 1 });
const area = r => { let a = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a / 2; };

// The walls of an outline: corners that hardly bend are left out. n: the way the wall faces.
function walls(b, least) {
  const out = []; [b.outer, ...(b.holes || [])].forEach((r0, hole) => {
    let r = (area(r0) > 0) === !hole ? r0 : r0.slice().reverse();
    for (let pass = 0; pass < 3 && r.length > 3; pass++) { const k = r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length], t = Math.abs(Math.atan2(c[1] - p[1], c[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0])); return Math.min(t, 2 * Math.PI - t) > 8 * rad; }); if (k.length < 3 || k.length === r.length) break; r = k; }
    r.forEach((p, i) => { const q = r[(i + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len >= least) out.push({ p, q, len, nx: (q[1] - p[1]) / len, ny: (p[0] - q[0]) / len }); });
  });
  return out.map(f => ({ ...f, az: (Math.atan2(f.nx, f.ny) / rad + 360) % 360 }));
}
// o: { T, area: [w, e, s, n], cell, mask (cells of the area that count, or null), now, after (null: no building of yours),
// own: your outlines, suns, dt: hours for each, opens: [{ name, outer, holes }], year: { suns, B, D, G } or null, least: hours }
export function sunWork(o, tell = () => {}) {
  const { T, cell, suns, dt } = o, [w, e, s, n] = o.area, both = !!o.after, S = suns.map(way), H = T.half;
  const reach = Math.min(200, Math.max(60, ...[...o.now, ...(o.after || [])].map(b => (b.z1 - b.z0) * 5))), box = [Math.max(-H, w - reach), Math.min(H, e + reach), Math.max(-H, s - reach), Math.min(H, n + reach)], step = Math.max(0.5, Math.max(box[1] - box[0], box[3] - box[2]) / (both ? 900 : 1600));
  const A = field(T, box, step, o.now), B = both ? field(T, box, step, o.after) : A, nx = Math.round((e - w) / cell), ny = Math.round((n - s) / cell), N = nx * ny;
  const hoursAt = (F, x, y, z, from) => { let h = 0; for (const u of S) if (free(F, x, y, z, u.tn, u.dx, u.dy, from)) h += dt; return h; };
  // The ground: NaN under a building.
  const now = new Float32Array(N), after = both ? new Float32Array(N) : null;
  for (let j = 0; j < ny; j++) { if (j % 8 === 0) tell(0.7 * j / ny); for (let i = 0; i < nx; i++) {
    const q = j * nx + i, x = w + (i + 0.5) * cell, y = n - (j + 0.5) * cell, k = cellAt(A, x, y); if (k < 0 || (o.mask && !o.mask[q])) { now[q] = NaN; if (both) after[q] = NaN; continue; }
    now[q] = A.roof[k] ? NaN : hoursAt(A, x, y, A.g[k] + 0.1, step); if (both) after[q] = B.roof[k] ? NaN : hoursAt(B, x, y, B.g[k] + 0.1, step);
  } }
  // The open spaces, each on its own points: the share with enough sun and the mean.
  const opens = o.opens.map(p => {
    const a = Math.abs(area(p.outer)) - (p.holes || []).reduce((t, r) => t + Math.abs(area(r)), 0), d = Math.max(cell, Math.sqrt(a / 1500)), xs = p.outer.map(q => q[0]), ys = p.outer.map(q => q[1]), r = { n: 0, a: 0, b: 0, ma: 0, mb: 0 }, bx = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const px = Math.ceil((bx[1] - bx[0]) / d), py = Math.ceil((bx[3] - bx[2]) / d), cells = []; fill(p, bx, d, px, py, q => cells.push(q));
    cells.forEach(q => { const x = bx[0] + (q % px + 0.5) * d, y = bx[3] - (Math.floor(q / px) + 0.5) * d, k = cellAt(A, x, y); if (k < 0 || A.roof[k]) return; const ha = hoursAt(A, x, y, A.g[k] + 0.1, step), hb = both ? (B.roof[k] ? 0 : hoursAt(B, x, y, B.g[k] + 0.1, step)) : ha; r.n++; r.ma += ha; r.mb += hb; if (ha >= o.least - 1e-9) r.a++; if (hb >= o.least - 1e-9) r.b++; });
    return r.n > 3 ? { ...p, area: a, now: r.a / r.n, after: r.b / r.n, meanNow: r.ma / r.n, meanAfter: r.mb / r.n } : null;
  }).filter(Boolean);
  tell(0.8);
  // A wall of a building: points along it and up it, half a metre and a little in front of it; one that stands against
  // another building is not counted.
  const OUT = 0.75, sample = (F, f, zs, us) => us.flatMap(u => zs.map(z => ({ x: f.p[0] + (f.q[0] - f.p[0]) * u + f.nx * OUT, y: f.p[1] + (f.q[1] - f.p[1]) * u + f.ny * OUT, z })));
  const open = (F, p) => { const k = cellAt(F, p.x, p.y); return k >= 0 && F.z[k] < p.z; };
  const wallHours = (F, f, p) => { let h = 0; for (const u of S) if (u.dx * f.nx + u.dy * f.ny > 0.01 && free(F, p.x, p.y, p.z, u.tn, u.dx, u.dy, step)) h += dt; return h; };
  const levels = (z0, z1) => { const k = Math.max(1, Math.round((z1 - z0) / 3)); return Array.from({ length: k }, (_, i) => z0 + (z1 - z0) * (i + 0.5) / k); };
  // The neighbours: how much sun each wall gets now and with your building.
  const near = b => { const c = b.outer[0]; return b.outer.some(p => p[0] > w && p[0] < e && p[1] > s && p[1] < n) || (c[0] > w && c[0] < e && c[1] > s && c[1] < n); }, lost = [];
  if (both) o.after.forEach((b, id) => { if (b.mine || !near(b)) return; walls(b, 3).forEach(f => {
    const m = [(f.p[0] + f.q[0]) / 2, (f.p[1] + f.q[1]) / 2], k = cellAt(B, m[0] + f.nx * OUT, m[1] + f.ny * OUT); if (k < 0 || m[0] < w || m[0] > e || m[1] < s || m[1] > n) return;
    const l = Math.max(1, Math.min(12, Math.round(f.len / 4))), ps = sample(B, f, levels(Math.max(b.z0, B.g[k]), b.z1), Array.from({ length: l }, (_, i) => (i + 0.5) / l)); let c = 0, ha = 0, hb = 0;
    ps.forEach(p => { if (!open(B, p) || !open(A, p)) return; c++; ha += wallHours(A, f, p); hb += wallHours(B, f, p); }); if (c < ps.length / 3) return;
    if (ha - hb > 0.02 * c) lost.push({ id, p: f.p, q: f.q, az: f.az, len: f.len, now: ha / c, after: hb / c });
  }); });
  tell(0.9);
  // Your own walls: a field of about 1.5 m for the day, and the hours and the energy of a whole year.
  const own = []; if (both) o.own.forEach(b => walls(b, 1).forEach(f => {
    const cu = Math.max(1, Math.min(80, Math.round(f.len / 1.5))), cz = Math.max(1, Math.min(40, Math.round((b.z1 - b.z0) / 1.5))), v = new Float32Array(cu * cz); let sum = 0, c = 0;
    for (let j = 0; j < cz; j++) for (let i = 0; i < cu; i++) { const [p] = sample(B, f, [b.z1 - (b.z1 - b.z0) * (j + 0.5) / cz], [(i + 0.5) / cu]); if (!open(B, p)) { v[j * cu + i] = NaN; continue; } c++; sum += v[j * cu + i] = wallHours(B, f, p); }
    const r = { p: f.p, q: f.q, len: f.len, az: f.az, h: b.z1 - b.z0, cu, cz, v, mean: c ? sum / c : 0, hidden: c < cu * cz / 3 };
    if (o.year) Object.assign(r, yearOf(B, f, b, o.year)); own.push(r);
  }));
  return { now, after, nx, ny, cell, area: o.area, dayH: suns.length * dt, opens, lost: lost.sort((a, b) => (b.now - b.after) * b.len - (a.now - a.after) * a.len), own };
  // One year, hour by hour: the sun on up to twenty points of the wall; with the weather of a year also the energy: the sun itself,
  // the light of the part of the sky that the wall sees, and a fifth of all light thrown back by the ground.
  function yearOf(F, f, b, Y) {
    const H = b.z1 - b.z0, k = Math.max(1, Math.min(5, Math.round(H / 3))), zs = Array.from({ length: k }, (_, i) => b.z0 + H * (i + 0.5) / k), ps = sample(F, f, zs, [1 / 8, 3 / 8, 5 / 8, 7 / 8]).filter(p => open(F, p)), M = () => new Array(12).fill(0), sunM = M(), kwhM = Y.B ? M() : null; let could = 0, low = 0, high = 0; if (!ps.length) return { sunM, kwhM, could: 0, low: null, high: null };
    // The light on a wall from an even sky, of which it sees what lies above the height h in each direction.
    let sky = 0, all = 0; for (let a = 5; a < 360; a += 10) { const dx = Math.sin(a * rad), dy = Math.cos(a * rad), c = dx * f.nx + dy * f.ny; if (c <= 0) continue; all += c * ps.length; for (const p of ps) { let lo = 0, hi = 85; while (hi - lo > 3) { const m = (lo + hi) / 2; if (free(F, p.x, p.y, p.z, Math.tan(m * rad), dx, dy, step)) hi = m; else lo = m; } const h = (lo < 1 ? 0 : (lo + hi) / 2) * rad; sky += c * (1 - (2 * h + Math.sin(2 * h)) / Math.PI); } }
    const svf = all ? sky / all : 1, nLow = ps.filter(p => p.z === zs[0]).length, nHigh = ps.filter(p => p.z === zs[k - 1]).length;
    Y.suns.forEach((t, i) => {
      const D = Y.B ? (Y.D[i] || 0) * 0.5 * svf + (Y.G[i] || 0) * 0.1 : 0; if (t.alt <= 0) { if (Y.B && D) kwhM[t.m] += D / 1000; return; }
      const dx = Math.sin(t.az), dy = Math.cos(t.az), c = Math.cos(t.alt) * (dx * f.nx + dy * f.ny); let lit = 0;
      if (c > 0) { could++; const tn = Math.tan(t.alt); for (const p of ps) if (free(F, p.x, p.y, p.z, tn, dx, dy, step)) { lit++; if (p.z === zs[0]) low += 1 / nLow; if (p.z === zs[k - 1]) high += 1 / nHigh; } sunM[t.m] += lit / ps.length; }
      if (Y.B) kwhM[t.m] += ((t.alt > 3 * rad ? Math.min(1100, (Y.B[i] || 0) / Math.sin(t.alt)) : 0) * Math.max(0, c) * lit / ps.length + D) / 1000;
    });
    return { sunM, kwhM, could, low: nLow ? low : null, high: nHigh ? high : null };
  }
}
