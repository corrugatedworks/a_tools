// Site Model: the section drawn to scale, where the cut stands in the view. The list of parts is in ../app.js.
import './drawing.js';   // first, so that the parts run in the order of ../app.js
import { $, M, segVal } from './site.js';
import { CUT, cutLine, extents, inCut } from './area.js';
import { coverClause, ownCredit } from './build.js';
import { sty } from './paint.js';
import { buildingTris, VX } from './view.js';

// The cut runs along u and is looked at from the front; d is the distance behind it. An east–west cut looks north, a
// north–south cut looks east, as in the view, where the part behind the cut stays.
function frameOf() {
  const ew = segVal('secDir') === 'ew', half = M.half, c = +$('secPos').value * half * 0.98, [w, e, s, n] = extents(half);
  return ew ? { ew, c, u: p => -p[1], d: p => p[0] - c, at: (u, d) => [c + d, -u], u0: -n, u1: -s, deep: e - c, ends: ['N', 'S'], look: 'east', name: 'north–south' }
    : { ew, c, u: p => p[0], d: p => p[1] - c, at: (u, d) => [u, c + d], u0: w, u1: e, deep: n - c, ends: ['W', 'E'], look: 'north', name: 'east–west' };
}
const FOOT = 0.03;   // the ground shown under the lowest point of the cut, as a share of the width
const heights = F => { const vx = VX(); let lo = Infinity, hi = M.T.max * vx; const n = 200; for (let i = 0; i <= n; i++) { const p = F.at(F.u0 + (F.u1 - F.u0) * i / n, 0); if (inCut(...p)) lo = Math.min(lo, ATTerrain.at(M.T, p[0], p[1]) * vx); } if (lo === Infinity) lo = M.T.min * vx; M.buildings.forEach(b => { if (F.d(b.outer[0]) > -30) hi = Math.max(hi, b.z0 * vx + b.z1 - b.z0); }); const w = F.u1 - F.u0; return [lo - Math.max(3, FOOT * w), hi]; };
// The size of the drawing in metres: its width, and its height with the levels.
export function sectionSize() { const F = frameOf(), [lo, hi] = heights(F); return [F.u1 - F.u0, hi - lo]; }

const lerp = (a, b, t) => a.map((v, i) => v + t * (b[i] - v));
// The part of a triangle behind the cut.
function behind(tri, d) {
  const out = []; tri.forEach((p, i) => { const q = tri[(i + 1) % 3], a = d(p), b = d(q); if (a >= 0) out.push(p); if ((a >= 0) !== (b >= 0)) out.push(lerp(p, q, a / (a - b))); });
  return out.length > 2 ? out : null;
}
const K = 1000, C = () => ClipperLib;
function union(polys) {
  const c = new (C().Clipper)(), out = new (C().Paths)(), up = polys.map(r => r.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }))).filter(r => Math.abs(C().Clipper.Area(r)) > 500);
  up.forEach(r => { if (C().Clipper.Area(r) < 0) r.reverse(); }); if (!up.length) return [];
  c.AddPaths(up, C().PolyType.ptSubject, true); c.Execute(C().ClipType.ctUnion, out, C().PolyFillType.pftNonZero, C().PolyFillType.pftNonZero);
  return out.map(r => r.map(p => [p.X / K, p.Y / K]));
}
// Edges of a roof that the eye sees: where two faces turned to the front meet at more than 30 degrees.
function creases(tris, F) {
  const E = new Map(), key = p => p.map(v => Math.round(v * 100)).join(), res = [];
  tris.forEach(t => { const [a, b, c] = t, n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])], l = Math.hypot(...n); if (l < 1e-6) return;
    const m = n.map(v => v / l); if ((F.ew ? m[0] : m[1]) > -0.02) return; t.forEach((p, i) => { const q = t[(i + 1) % 3], k1 = key(p), k2 = key(q), k = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1; (E.get(k) || E.set(k, []).get(k)).push([m, p, q]); }); });
  E.forEach(l => { if (l.length === 2 && l[0][0].reduce((s, v, i) => s + v * l[1][0][i], 0) < 0.866) res.push([l[0][1], l[0][2]]); });
  return res;
}
// The loops in which the cut goes through a building, as [u, z].
function cutLoops(tris, F) {
  const next = new Map(), key = p => p.map(v => Math.round(v * 200)).join(), pts = new Map(), res = [];
  tris.forEach(t => { const x = []; t.forEach((p, i) => { const q = t[(i + 1) % 3], a = F.d(p), b = F.d(q); if ((a > 0) !== (b > 0)) { const m = lerp(p, q, a / (a - b)); x.push([a > 0, [F.u(m), m[2]]]); } }); if (x.length !== 2) return;
    const [from, to] = x[0][0] ? [x[0][1], x[1][1]] : [x[1][1], x[0][1]], k = key(from), j = key(to); if (k === j) return; pts.set(k, from); pts.set(j, to); (next.get(k) || next.set(k, []).get(k)).push(j); });
  for (const [s, l] of next) while (l.length) { const r = [pts.get(s)]; let k = l.pop(), n = 0; while (k !== s && n++ < 5000) { r.push(pts.get(k)); const m = next.get(k); if (!m || !m.length) break; k = m.pop(); } if (r.length > 1) res.push(r); }
  return res;
}
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

export function sectionSvg() {
  const [pw, ph] = ATSheet.size($('pPaper').value, $('pOrient').value), scale = +$('pScale').value, mm = 1000 / scale, vx = VX(), T = M.T, F = frameOf(), [lo, hi] = heights(F), W = F.u1 - F.u0, poche = segVal('style') === 'sat' ? '#3b3934' : sty().section;
  const A = ATSheet.area(pw, ph, { legend: true }), ox = A.x + (A.w - W * mm) / 2, oy = A.y + (A.h + (hi - lo) * mm) / 2, X = u => (ox + (u - F.u0) * mm).toFixed(2), Y = z => (oy - (z - lo) * mm).toFixed(2);
  const path = (r, close = true) => r.map((p, i) => (i ? 'L' : 'M') + X(p[0]) + ',' + Y(p[1])).join('') + (close ? 'Z' : ''), layer = (id, body, attrs = '') => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}" ${attrs}>${body}</g>\n`;
  const ink = d => { const t = Math.min(1, Math.max(0, d / Math.max(1, F.deep))); return `stroke="${mix('#2b2a27', '#aaa69d', Math.sqrt(t))}" stroke-width="${(0.2 - 0.12 * Math.sqrt(t)).toFixed(2)}"`; };
  // The ground along a line at a distance d behind the cut: its pieces inside the area, as [[u, z], …].
  const st = Math.max(T.step, W / 400), ground = d => cutLine([F.at(F.u0, d), F.at(F.u1, d)]).map(([a, b]) => { const ua = F.u(a), ub = F.u(b), n = Math.max(1, Math.ceil(Math.abs(ub - ua) / st)); return Array.from({ length: n + 1 }, (_, i) => { const p = lerp(a, b, i / n); return [F.u(p), ATTerrain.at(T, p[0], p[1]) * vx, p]; }); });
  const fill = g => path([...g, [g[g.length - 1][0], lo], [g[0][0], lo]]);
  // Everything behind the cut, from the back to the front: slices of the ground (they hide what stands lower behind
  // them), the walls of the buildings that face the eye, buildings with a roof shape as a whole, and trees.
  const items = [], N = 70, top = new Map();
  for (let k = 1; k <= N; k++) { const d = F.deep * (k - 0.5) / N; ground(d).forEach(g => { items.push([d, `<path d="${fill(g)}" stroke="none"/>`]); g.forEach(([u, z]) => { const j = Math.round((u - F.u0) / st); if (!(top.get(j) >= z)) top.set(j, z); }); }); }
  const cut = [];
  if ($('sBuild').checked) M.buildings.forEach(b => { try {
    const ds = b.outer.map(F.d), dmin = Math.min(...ds), dmax = Math.max(...ds); if (dmax <= 0) return;
    const z0 = b.z0 * vx, z1 = z0 + b.z1 - b.z0, lift = M.zRef * vx;
    if (dmin < 0) { const tris = [...buildingTris(b, vx)]; let l = b.lod2 ? cutLoops(tris, F) : []; if (!l.length || l.some(r => r.length < 3)) l = spans(b, F).map(([p, q]) => [[p, z0 - lift], [q, z0 - lift], [q, z1 - lift], [p, z1 - lift]]); l.forEach(r => cut.push(r.map(([u, z]) => [u, z + lift]))); }
    if (b.lod2) { const tris = buildingTris(b, vx).map(t => t.map(p => [p[0], p[1], p[2] + lift])), seen = tris.map(t => behind(t, F.d)).filter(Boolean).map(r => r.map(p => [F.u(p), p[2]])), d = Math.max(0.01, ds.reduce((a, v) => a + Math.max(0, v), 0) / ds.length);
      items.push([d, `<path d="${union(seen).map(r => path(r)).join('')}" ${ink(d)}/>${creases(tris, F).filter(([p, q]) => F.d(p) > 0 && F.d(q) > 0).map(l => `<path d="${path(l.map(p => [F.u(p), p[2]]), false)}" ${ink(d)}/>`).join('')}`]); return; }
    const foot = b.lift != null ? z0 + b.lift : z0, R = b.outer, n = R.length;
    const front = R.map((p, i) => { const q = R[(i + 1) % n]; return F.u(q) - F.u(p) > 0.01; });   // the outline runs anticlockwise: these face the eye
    R.forEach((p, i) => { if (!front[i]) return; let a = p, q = R[(i + 1) % n], da = F.d(a), dq = F.d(q); if (da <= 0 && dq <= 0) return;
      const open = [da < 0, dq < 0]; if (open[0]) { a = lerp(a, q, da / (da - dq)); da = 0; } else if (open[1]) { q = lerp(a, q, da / (da - dq)); dq = 0; }
      const turn = (j, k) => { if (!front[j]) return true; const v = m => { const s = R[m], e = R[(m + 1) % n], l = Math.hypot(e[0] - s[0], e[1] - s[1]); return [(e[0] - s[0]) / l, (e[1] - s[1]) / l]; }, x = v(j), y = v(k); return x[0] * y[0] + x[1] * y[1] < 0.94; };
      const ua = F.u(a), uq = F.u(q), d = (da + dq) / 2, L = open[0] || turn((i + n - 1) % n, i), Q = open[1] || turn((i + 1) % n, i), line = `M${X(ua)},${Y(foot)}${L ? 'L' : 'M'}${X(ua)},${Y(z1)}L${X(uq)},${Y(z1)}${Q ? 'L' : 'M'}${X(uq)},${Y(foot)}L${X(ua)},${Y(foot)}`;
      items.push([d, `<path d="${path([[ua, foot], [ua, z1], [uq, z1], [uq, foot]])}" stroke="none"/><path d="${line}" fill="none" ${ink(d)}/>`]); });
  } catch (e) { console.warn(e); } });
  if ($('sTrees').checked) M.trees.map(t => [F.d([t.x, t.y]), t]).filter(([d]) => d > 0).sort((a, b) => a[0] - b[0]).slice(0, 2500).forEach(([d, t]) => {
    const u = F.u([t.x, t.y]), z = ATTerrain.at(T, t.x, t.y) * vx, h = t.h, r = t.r, y0 = t.kind === 'shrub' ? 0 : 0.25 * h, c = ink(d).replace(/#\w+/, mix('#7d8f6c', '#c3cab9', d / Math.max(1, F.deep)));
    items.push([d, (t.kind === 'conifer' ? `<path d="${path([[u - r, z + 0.15 * h], [u + r, z + 0.15 * h], [u, z + h]])}" ${c}/>` : `<ellipse cx="${X(u)}" cy="${Y(z + (h + y0) / 2)}" rx="${(r * mm).toFixed(2)}" ry="${((h - y0) / 2 * mm).toFixed(2)}" ${c}/>`) + (t.kind === 'shrub' ? '' : `<path d="M${X(u)},${Y(z)}V${Y(z + (t.kind === 'conifer' ? 0.15 * h : y0))}" ${c}/>`)]); });
  items.sort((a, b) => b[0] - a[0]);
  // The levels: a line for each step of height, at least 6 mm apart, with its height above the sea; metres along the foot.
  const lev = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => v * vx * mm >= 6) || 1000, L0 = Math.ceil(lo / vx / lev) * lev, levels = []; for (let z = L0; z * vx <= hi + 1e-6; z += lev) levels.push(z);
  const gs = [10, 20, 50, 100, 200, 250, 500, 1000].find(v => W / v <= 10) || 2000, foot = []; for (let v = 0; v <= W + 1e-6; v += gs) foot.push(v);
  const line = ground(0), sky = [...top.entries()].sort((a, b) => a[0] - b[0]).map(([j, z]) => [Math.min(F.u1, F.u0 + j * st), z]);
  // Water at the cut: a line on lakes, rivers and a flat sea; where the sea floor is modelled, the water stands over it.
  const wet = [...M.lay.sea, ...M.lay.water], isWet = p => wet.some(g => ATTerrain.inside(p, g.outer) && !(g.holes || []).some(h => ATTerrain.inside(p, h))), wat = [];
  if (wet.length) line.forEach(g => { let run = []; const end = () => { if (run.length > 1) wat.push(run); run = []; }; g.forEach(q => { if (isWet(q[2])) run.push(q); else end(); }); end(); });
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${pw}mm" height="${ph}mm" viewBox="0 0 ${pw} ${ph}" data-area="${ox.toFixed(2)} ${(oy - (hi - lo) * mm).toFixed(2)} ${(W * mm).toFixed(2)} ${((hi - lo) * mm).toFixed(2)}" font-family="Inter, Arial, sans-serif">\n`;
  s += layer('Sheet', title(pw, ph, scale, F, vx, lev));
  s += layer('Levels', levels.map(z => `<path d="M${X(F.u0)},${Y(z * vx)}H${X(F.u1)}" stroke-dasharray="1.2 1.2"/><path d="M${X(F.u0)},${Y(z * vx)}h-2M${X(F.u1)},${Y(z * vx)}h2"/><text x="${(+X(F.u0) - 3).toFixed(2)}" y="${(+Y(z * vx) + 0.75).toFixed(2)}" text-anchor="end" stroke="none">${z} m</text>`).join(''), 'stroke="#a8a398" stroke-width="0.1" fill="#4a4945" font-size="2.2"');
  s += layer('Behind the cut', (sky.length > 1 ? `<path d="${fill(sky)}" stroke="#aaa69d" stroke-width="0.1"/>` : '') + items.map(i => i[1]).join(''), 'fill="#ffffff" stroke-linejoin="round" stroke-linecap="round"');
  s += layer('Water', wat.map(r => (r.some(q => q[1] < -0.3) ? `<path d="${path([...r, [r[r.length - 1][0], 0], [r[0][0], 0]])}" fill="#bcd3e0" stroke="none"/>` : `<path d="${path(r, false)}" fill="none" stroke="#4f8fb8" stroke-width="1.1"/>`)).join(''));
  s += layer('Cut ground', line.map(g => `<path d="${fill(g)}"/>`).join(''), `fill="${poche}" stroke="${poche}" stroke-width="0.35" stroke-linejoin="round"`);
  s += layer('Cut buildings', cut.map(r => `<path d="${path(r)}"/>`).join(''), `fill="${poche}" stroke="${poche}" stroke-width="0.35" stroke-linejoin="round"`);
  s += layer('Metres', foot.map(v => `<path d="M${X(F.u0 + v)},${Y(lo)}v2"/><text x="${X(F.u0 + v)}" y="${(+Y(lo) + 5).toFixed(2)}" text-anchor="middle" stroke="none">${v}</text>`).join('') + [F.u0, F.u1].map((u, i) => `<text x="${X(u)}" y="${(+Y(hi) - 4).toFixed(2)}" text-anchor="middle" stroke="none" font-size="4" font-weight="700">${F.ends[i]}</text>`).join(''), 'stroke="#1b1b19" stroke-width="0.18" fill="#1b1b19" font-size="2.2"');
  return s + '</svg>\n';
}
// Where the cut passes through the outline of a building: pairs along u.
function spans(b, F) {
  const x = []; [b.outer, ...b.holes].forEach(r => r.forEach((p, i) => { const q = r[(i + 1) % r.length], a = F.d(p), c = F.d(q); if ((a > 0) !== (c > 0)) x.push(F.u(lerp(p, q, a / (a - c)))); }));
  x.sort((a, c) => a - c); const out = []; for (let i = 0; i + 1 < x.length; i += 2) out.push([x[i], x[i + 1]]); return out;
}
// The sheet around it, with a small plan that shows where the cut is.
function title(pw, ph, scale, F, vx, lev) {
  const half = M.half, k = 60 / (2 * half), P = p => `${((p[0] + half) * k).toFixed(1)},${((half - p[1]) * k).toFixed(1)}`, ring = r => 'M' + r.map(P).join('L') + 'Z', sq = CUT || [[-half, -half], [half, -half], [half, half], [-half, half]];
  const a = F.at(F.u0, 0), b = F.at(F.u1, 0), g = F.ew ? [1, 0] : [0, -1], pa = P(a).split(',').map(Number), pb = P(b).split(',').map(Number), tip = q => `M${q[0]} ${q[1]}l${g[0] * 5} ${g[1] * 5}m${-g[0] * 1.8 - g[1] * 1.2} ${-g[1] * 1.8 - g[0] * 1.2}l${g[0] * 1.8 + g[1] * 1.2} ${g[1] * 1.8 + g[0] * 1.2}l${-g[0] * 1.8 + g[1] * 1.2} ${-g[1] * 1.8 + g[0] * 1.2}`;
  const legend = `<path d="${ring(sq)}" fill="#ffffff" stroke="#1b1b19" stroke-width="0.25"/><path d="${M.buildings.map(x => ring(x.outer)).join('')}" fill="#8d877b"/><path d="M${pa}L${pb}${tip(pa)}${tip(pb)}" fill="none" stroke="#c8553d" stroke-width="0.6"/><text y="65" font-size="2.7">The cut, seen towards the ${F.look}</text>`;
  const src = [`Elevation: ${M.T.src}`, '© OpenStreetMap contributors (ODbL)', M.overture && M.from.overtureBuildings ? `Overture Maps ${M.overture.slice(0, 10)}` : '', M.lod2 ? `Buildings and roofs: ${M.lod2.credit}` : '', `Heights: OSM, else ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} R2023A (EC JRC)`, ownCredit(), coverClause()].filter(Boolean).join('; ');
  return ATSheet.frame({ w: pw, h: ph, kicker: 'Terrain model · section', title: M.site.name || 'Site', subtitle: `Section ${F.name}, seen towards the ${F.look}.${vx === 1 ? '' : ` The ground is raised × ${vx}, the buildings are not.`}`, site: M.site.name || 'Site', coords: ATSheet.coords(M.site.lat, M.site.lng), scale, scaleBar: { scale }, north: false,
    legend, legendW: 80, legendH: 68, paper: '#ffffff', notes: [`Heights are in metres above the sea, with a line every ${lev} m.`, `The numbers under the drawing are metres from the ${{ W: 'west', N: 'north' }[F.ends[0]]} end.`], sources: src + '. Made with a_tools.' }).svg.replace(/^<svg[^>]*>/, '');
}
