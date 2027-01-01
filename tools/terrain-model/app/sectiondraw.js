// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the section drawn to scale, where the cut stands in the view. The list of parts is in ../app.js.
import { creases, fifth, leafAttrs, lightNow, planDefs, planParts, roofAttrs, SHADE, sheetSty, sideDefs, sideTreeAt } from './drawing.js';   // first, so that the parts run in the order of ../app.js
import { $, M } from './site.js';
import { contours, CUT, inCut } from './area.js';
import { cutFrame, cutLoops, onModel, spans, streets } from './cutline.js';
import { contourInterval, coverClause, ownCredit } from './build.js';
import { buildingTris, VX } from './view.js';
import { MINE_COLOR } from './mine.js';

const FOOT = 0.03;   // the ground shown under the lowest point of the cut, as a share of the width
const within = p => Math.abs(p[0]) < M.half + 1e-6 && Math.abs(p[1]) < M.half + 1e-6 && inCut(...p), written = () => $('secDims').checked;   // written: with heights, levels and the widths of the streets
export const sideRoom = () => (written() ? 22 : 12);   // mm: both sides of the section together
const beside = (b, F) => { const us = b.outer.map(F.u); return Math.max(...us) < F.u0 || Math.min(...us) > F.u1; };   // beside the ends of a drawn line
// mm: millimetres on the paper for a metre, so that the widths of the streets have room under the ground.
const heights = (F, vx = VX(), mm = 1) => { let lo = Infinity, hi = -Infinity; const n = 200; for (let i = 0; i <= n; i++) { const p = F.at(F.u0 + (F.u1 - F.u0) * i / n, 0); if (within(p)) lo = Math.min(lo, ATTerrain.at(M.T, p[0], p[1]) * vx); } if (lo === Infinity) lo = M.T.min * vx;
  for (let j = 0; j <= 60; j++) for (let i = 0; i <= n; i++) { const p = F.at(F.u0 + (F.u1 - F.u0) * i / n, F.see * j / 60); if (within(p)) hi = Math.max(hi, ATTerrain.at(M.T, p[0], p[1]) * vx); } if (hi === -Infinity) hi = M.T.max * vx;
  M.buildings.forEach(b => { const d = F.d(b.outer[0]); if (d > -30 && d < F.see + 30 && !beside(b, F)) hi = Math.max(hi, ATModel.levels(b, vx).top); }); if ($('sTrees').checked) M.trees.forEach(t => { const d = F.d([t.x, t.y]); if (d > 0 && d < F.see && F.u([t.x, t.y]) > F.u0 && F.u([t.x, t.y]) < F.u1) hi = Math.max(hi, ATTerrain.at(M.T, t.x, t.y) * vx + t.h); });
  const w = F.u1 - F.u0; return [lo - Math.max(3, FOOT * w, written() ? 9 / mm : 0), hi + (written() ? 7 / mm : 0)]; };
// The cuts of the sheet, the farthest one first: the one in the view, or several at equal distances, one of which is the
// one in the view. Of several, each shows what stands before the next one.
export const many = () => (cutFrame().free ? 1 : +$('secN').value || 1);   // a drawn line is one section
function cuts() {
  const n = many(); if (n < 2) return [cutFrame()];
  const cell = 2 / n, t = (+$('secPos').value + 1) % cell, all = Array.from({ length: n }, (_, k) => cutFrame(undefined, -1 + t + k * cell)).sort((a, b) => a.c - b.c);
  all.forEach((f, k) => { if (all[k + 1]) f.see = Math.min(f.see, all[k + 1].c - f.c); }); return all.reverse();
}
const LETTERS = 12, FOOTER = 8, STRIP = 40, GAP = 10;   // mm: between the plan and the sections, under them, the lowest plan, between two sections
// The size of the sections in metres at a scale: their width, and their heights with the space between them.
export function sectionSize(s) { const l = cuts(), h = l.reduce((a, F) => { const [lo, hi] = heights(F, undefined, 1000 / s); return a + hi - lo; }, 0); return [l[0].u1 - l[0].u0, h + (l.length - 1) * GAP * s / 1000]; }
// The lowest plan, in mm: a strip around one cut, or all that lies between several cuts.
const lowest = mm => { const l = cuts(); return l.length > 1 ? Math.max(STRIP, (l[0].c - l[l.length - 1].c) * mm + 12) : STRIP; };
// The sizes the paper is chosen for, the best first: with the whole plan over several sections, up to a paper of a usual
// size; with the lowest plan; without a plan.
export function sectionNeeds(s) {
  const [w, h] = sectionSize(s), F = cutFrame(), add = v => [w, h + (v + LETTERS + FOOTER) * s / 1000];
  return [...($('secPlan').checked ? [...(many() > 1 ? [{ size: add((F.deep + F.far) * 1000 / s), most: 'A2' }] : []), { size: add(lowest(1000 / s)), ...(many() > 1 ? { most: 'A1' } : {}) }] : []), { size: [w, h] }];
}
// Where things stand on the sheet, in mm: the plan takes the room that the sections leave; without a plan, or with room
// to spare, the sections stand farther apart. All of it is in the middle of the paper.
function layout() {
  const [pw, ph] = ATSheet.size($('pPaper').value, $('pOrient').value), scale = +$('pScale').value, mm = 1000 / scale, vx = VX(), Fs = cuts(), F = cutFrame(), W = F.u1 - F.u0, A = ATSheet.area(pw, ph, { legend: true }), n = Fs.length;
  const zs = Fs.map(f => heights(f, vx, mm)), tall = zs.map(([lo, hi]) => (hi - lo) * mm), free = A.h - FOOTER - tall.reduce((a, v) => a + v, 0), room = $('secPlan').checked ? Math.min((F.deep + F.far) * mm, free - (n - 1) * GAP - LETTERS) : 0, hs = room >= Math.min(lowest(mm), (F.deep + F.far) * mm) - 0.01 && room > 0 ? room : 0;
  const left = free - (hs ? hs + LETTERS : 0), gap = n > 1 ? Math.max(GAP, Math.min(32, left / (n + 1))) : 0, all = (hs ? hs + LETTERS : 0) + tall.reduce((a, v) => a + v, 0) + (n - 1) * gap, top = A.y + Math.max(0, (A.h - all) / 2);
  let y = top + (hs ? hs + LETTERS : 0); const oy = tall.map(h => { y += h; const v = y; y += gap; return v; });
  return { pw, ph, scale, mm, vx, Fs, F, W, zs, oy, hs, top, ox: A.x + (A.w - W * mm) / 2, box: [top + (hs ? hs + LETTERS : 0), oy[n - 1]] };
}
export const planLeftOut = () => $('secPlan').checked && !layout().hs;   // the plan is asked for, but the paper has no room

const lerp = (a, b, t) => a.map((v, i) => v + t * (b[i] - v));
// The part of a triangle behind the cut.
function behind(tri, d) {
  const out = []; tri.forEach((p, i) => { const q = tri[(i + 1) % 3], a = d(p), b = d(q); if (a >= 0) out.push(p); if ((a >= 0) !== (b >= 0)) out.push(lerp(p, q, a / (a - b))); });
  return out.length > 2 ? out : null;
}
const K = 1000, C = () => ClipperLib;
function union(polys) {
  const c = new (C().Clipper)(), out = new (C().Paths)(); let up = polys.map(r => r.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }))).filter(r => Math.abs(C().Clipper.Area(r)) > 500);
  up.forEach(r => { if (C().Clipper.Area(r) < 0) r.reverse(); }); if (!up.length) return [];
  if (up.length > 400) {   // the many faces of a ready-made model: neighbours first, in small heaps
    const at = r => Math.floor(r[0].X / 3000) * 4096 + Math.floor(r[0].Y / 3000), join = l => { const c = new (C().Clipper)(), o = new (C().Paths)(); c.AddPaths(l, C().PolyType.ptSubject, true); c.Execute(C().ClipType.ctUnion, o, C().PolyFillType.pftNonZero, C().PolyFillType.pftNonZero); return C().Clipper.CleanPolygons(o, 5).filter(r => r.length > 2); };
    let l = up.map(r => [at(r), [r]]).sort((a, b) => a[0] - b[0]).map(x => x[1]); while (l.length > 1) { const n = []; for (let i = 0; i < l.length; i += 40) n.push(join(l.slice(i, i + 40).flat())); l = n; } up = l[0];
  }
  c.AddPaths(up, C().PolyType.ptSubject, true); c.Execute(C().ClipType.ctUnion, out, C().PolyFillType.pftNonZero, C().PolyFillType.pftNonZero);
  return out.map(r => r.map(p => [p.X / K, p.Y / K]));
}
// The parts of a building that the cut goes through, as loops of [u, z].
function cutParts(b, F, vx) {
  const ds = b.outer.map(F.d); if (Math.max(...ds) <= 0 || Math.min(...ds) >= 0) return [];
  const { foot: z0, top: z1 } = ATModel.levels(b, vx), lift = M.zRef * vx; let l = b.lod2 ? cutLoops([...buildingTris(b, vx)], F) : [];
  if (!l.length || l.some(r => r.length < 3)) l = spans(b, F).map(([p, q]) => [[p, z0 - lift], [q, z0 - lift], [q, z1 - lift], [p, z1 - lift]]);
  return l.map(r => r.map(([u, z]) => [u, z + lift]));
}
function grown(rs, d) {
  const o = new (C().ClipperOffset)(4, 25), out = new (C().Paths)(); o.AddPaths(rs.map(r => r.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }))), C().JoinType.jtMiter, C().EndType.etClosedPolygon); o.Execute(out, d * K);
  return out.map(r => r.map(p => [p.X / K, p.Y / K]));
}
// The cut through each building as one outline: its pieces (a hall, its drum, its dome) lie against and in each other, and
// drawn apart they look like stacked boxes. Gaps of up to 1.2 m between two pieces (a drum mapped from 40 m on a roof that
// ends at 39 m) are closed, and so are small hollows between them. cut: [{ b, r }] → [{ b, rings }]
function cutWhole(cut) {
  const by = new Map(); cut.forEach(({ b, r }) => { const g = b.bridge || b.wall ? b : b.grp || b, o = by.get(g) || by.set(g, { b, rs: [] }).get(g); o.rs.push(r); });
  return [...by.values()].map(({ b, rs }) => { const u = rs.length > 1 ? grown(grown(union(rs), 0.6), -0.6).filter(r => { const a = ATTerrain.signedArea(r); return a > 0 || a < -30; }) : rs; return { b, rings: u.length ? u : rs }; });
}
// The ground along a line at a distance d behind the cut: its pieces inside the area, as [[u, z, place], …].
const groundAt = (F, d, st, vx) => onModel(F.at(F.u0, d), F.at(F.u1, d)).map(([a, b]) => { const ua = F.u(a), ub = F.u(b), n = Math.max(1, Math.ceil(Math.abs(ub - ua) / st)); return Array.from({ length: n + 1 }, (_, i) => { const p = lerp(a, b, i / n); return [F.u(p), ATTerrain.at(M.T, p[0], p[1]) * vx, p]; }); });
// The height of each building over its cut, on the roof: the widest first, where there is room for the number.
function roofNumbers(cut, X, Y, ends) {
  const by = new Map(); cut.forEach(({ b, r }) => { if (b.bridge || b.merlon) return; const g = b.grp || b, us = r.map(p => +X(p[0])), o = by.get(g) || by.set(g, { x0: Infinity, x1: -Infinity, y: Infinity, all: b.grp ? b.grp.pieces : [b] }).get(g); o.x0 = Math.min(o.x0, ...us); o.x1 = Math.max(o.x1, ...us); o.y = Math.min(o.y, ...r.map(p => +Y(p[1]))); });
  const l = [...by.values()], set = [], x0 = +X(ends[0]), x1 = +X(ends[1]); let s = '';
  l.slice().sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0)).forEach(o => {
    const c = (o.x0 + o.x1) / 2, h = Math.max(...o.all.map(b => b.z1)) - Math.min(...o.all.map(b => b.z0)); if (o.x1 - o.x0 < 2.4 || h < 1 || c < x0 || c > x1 || set.some(v => Math.abs(v - c) < 13)) return;
    set.push(c); const y = Math.min(...l.filter(q => q.x1 > c - 5 && q.x0 < c + 5).map(q => q.y));   // over the neighbours too
    s += `<path d="M${c.toFixed(2)},${(y - 2.4).toFixed(2)}V${(o.y - 0.4).toFixed(2)}"/><text x="${c.toFixed(2)}" y="${(y - 3.2).toFixed(2)}" text-anchor="middle" stroke="#ffffff" stroke-width="1" stroke-linejoin="round" paint-order="stroke">${Math.round(h)} m</text>`;
  });
  return s;
}
const letter = (i, x, y) => `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" text-anchor="middle" font-size="3.4" font-weight="700" fill="#1b1b19">${typeof i === 'string' ? i : 'ABCDEFG'[i]}</text>`;   // the names of several sections, or an end of a drawn line
// The plan over the section, as wide as it and turned the same way, with the line of the cut (in the middle, if the
// area reaches as far). h: its height in mm.
function planStrip(F, Fs, mm, ox, y0, h, W) {
  const off = Fs.map(f => f.c - F.c), mid = (off[0] + off[off.length - 1]) / 2, d0 = Math.min(F.deep - h / mm, Math.max(-F.far, mid - h / mm / 2)), w = W * mm, at = p => [ox + (F.u(p) - F.u0) * mm, y0 + h - (F.d(p) - d0) * mm], st = sheetSty(), ci = contourInterval() || M.interval, light = lightNow(), dim = $('sShadow').checked;
  const keep = r => { let a = Infinity, b = -Infinity; for (const p of r) { const d = F.d(p); if (d < a) a = d; if (d > b) b = d; } return b > d0 && a < d0 + h / mm; }, part = planParts(at, mm, st, keep), ycs = off.map(v => +(y0 + h - (v - d0) * mm).toFixed(2)), box = `x="${ox.toFixed(2)}" y="${y0.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"`, g = (body, a = '') => `<g ${a}>${body}</g>`;
  const h2 = M.half, edge = CUT || (F.free ? [[-h2, -h2], [h2, -h2], [h2, h2], [-h2, h2]] : null);   // beside a slanting line the corners of the square show
  return `<defs>${planDefs(mm, st)}<clipPath id="strip"><rect ${box}/></clipPath>${edge ? `<clipPath id="stripArea"><path d="${part.d(edge)}Z"/></clipPath>` : ''}</defs><g clip-path="url(#strip)">` + g(`<rect ${box} fill="${st.ground}"/>` + part.cover() + part.water() + part.contours(contours(M.Tx, ci), fifth(ci)) + part.roads() + (dim ? g(part.shadows(light), SHADE) : '') + g(part.trees(), leafAttrs(st)) + g(part.buildings(), roofAttrs(st, mm)) + (dim ? g(part.onRoofs(light), SHADE.replace('0.34', '0.2')) : ''), edge ? 'clip-path="url(#stripArea)"' : '') +
    ycs.map(yc => `<path d="M${ox.toFixed(2)},${yc}h${w.toFixed(2)}" stroke="#ffffff" stroke-width="1.8"/><path d="M${ox.toFixed(2)},${yc}h${w.toFixed(2)}" stroke="#111111" stroke-width="0.7" stroke-dasharray="6 1.5 1 1.5"/>`).join('') + (edge ? `<path d="${part.d(edge)}Z" fill="none" stroke="#1b1b19" stroke-width="0.35"/>` : '') + `</g><rect ${box} fill="none" stroke="#1b1b19" stroke-width="0.3"/>` + (Fs.length > 1 ? ycs.map((y, i) => (y > y0 && y < y0 + h ? letter(i, ox - 4, y + 1.2) : '')).join('') : F.free ? letter(F.ends[0], ox - 4, ycs[0] + 1.2) + letter(F.ends[1], ox + w + 4, ycs[0] + 1.2) : '');
}
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

export function sectionSvg() {
  const L = layout(), { pw, ph, mm, W, ox, box } = L, l = L.Fs.map((F, i) => oneSection(F, L.zs[i], L.oy[i], L, L.Fs.length > 1 ? i : -1));
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${pw}mm" height="${ph}mm" viewBox="0 0 ${pw} ${ph}" data-area="${ox.toFixed(2)} ${box[0].toFixed(2)} ${(W * mm).toFixed(2)} ${(box[1] - box[0]).toFixed(2)}" font-family="Inter, Arial, sans-serif">\n`;
  s += `<defs>${sideDefs()}<linearGradient id="band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfdcdf"/><stop offset="1" stop-color="#cfdcdf" stop-opacity="0"/></linearGradient></defs>` + group('Sheet', title(L, l.flatMap(o => o.line)));
  s += l.map(o => o.s).join(''); if (L.hs) s += group('Plan with the cut', planStrip(L.F, L.Fs, mm, ox, L.top, L.hs, W));
  return s + '</svg>\n';
}
// The crests of the ground as the eye sees them. Z: for each depth, from the front to the back, column → [u, z]; least: how
// far the ground has to fall behind a crest. → runs of { k: depth, at: [u, z] }.
export function crests(Z, least) {
  const cols = new Map(), open = [], done = []; Z.forEach((m, k) => m.forEach((q, j) => (cols.get(j) || cols.set(j, []).get(j)).push({ k, at: q })));
  [...cols.keys()].sort((a, b) => a - b).forEach(j => {
    const l = cols.get(j), found = []; let best = null, low = Infinity;
    l.forEach(o => { if (!best || o.at[1] > best.at[1]) { if (best && best.at[1] - low >= least) found.push(best); best = o; low = Infinity; } else low = Math.min(low, o.at[1]); }); if (best && best.at[1] - low >= least) found.push(best);
    const left = open.splice(0); found.forEach(o => { const i = left.findIndex(r => r.j === j - 1 && Math.abs(r[r.length - 1].k - o.k) <= 3), r = i < 0 ? [] : left.splice(i, 1)[0]; r.push(o); r.j = j; open.push(r); }); done.push(...left);
  });
  return [...done, ...open].filter(r => r.length > 2);
}
const group = (id, body, attrs = '') => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}" ${attrs}>${body}</g>\n`;
// One section as layers: its lowest line stands at oy on the sheet. nr: its place among several, which gives it a letter.
function oneSection(F, [lo, hi], oy, { mm, vx, W, ox }, nr) {
  const T = M.T, ink0 = '#1b1b19', X = u => (ox + (u - F.u0) * mm).toFixed(2), Y = z => (oy - (z - lo) * mm).toFixed(2);
  const path = (r, close = true) => r.map((p, i) => (i ? 'L' : 'M') + X(p[0]) + ',' + Y(p[1])).join('') + (close ? 'Z' : ''), layer = (id, body, attrs) => group(nr < 0 ? id : id + ' ' + 'ABCDEFG'[nr], body, attrs);
  // What stands behind the cut gets lighter with the distance: buildings light grey, trees as soft crowns.
  const away = d => Math.sqrt(Math.min(1, Math.max(0, d / Math.max(1, F.see)))), look = sheetSty(), tone = (d, b) => `fill="${b && b.mine ? mix(MINE_COLOR, '#ffffff', 0.3 + 0.3 * away(d)) : mix('#d9d8d4', '#f4f4f2', away(d))}"`, ink = d => `stroke="${mix('#96948d', '#c9c7c1', away(d))}" stroke-width="${(0.13 - 0.07 * away(d)).toFixed(2)}"`;
  const st = Math.max(T.step, W / 400), ground = d => groundAt(F, d, st, vx);
  const fill = g => path([...g, [g[g.length - 1][0], lo], [g[0][0], lo]]);
  // Everything behind the cut, from the back to the front: slices of the ground (they hide what stands lower behind
  // them), the walls of the buildings that face the eye, buildings with a roof shape as a whole, and trees.
  const items = [], N = 70, top = new Map(), step = F.see / N, held0 = Array.from({ length: N }, () => new Map()), col = u => Math.round((u - F.u0) / st), soil = d => `fill="${mix(mix(look.ground, '#d8d5cc', 0.32), look.ground, 0.75 * away(d))}"`;
  // A building with a roof shape is drawn whole at its mean depth d: the ground under it and behind its front, though nearer
  // than d, must not cover it, and stays as low there as in front of it.
  const hold = (R, d) => {
    const P = R.map(p => [F.u(p), F.d(p)]), a = Math.max(0, col(Math.max(F.u0, Math.min(...P.map(p => p[0]))))), e = col(Math.min(F.u1, Math.max(...P.map(p => p[0]))));
    for (let j = a; j <= e; j++) { const u = F.u0 + j * st; let from = Infinity; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; if ((p[0] <= u) !== (q[0] <= u)) from = Math.min(from, p[1] + (q[1] - p[1]) * (u - p[0]) / (q[0] - p[0])); }); if (from === Infinity) continue;
      from = Math.max(0, from); const at = F.at(u, from), z = ATTerrain.at(T, at[0], at[1]) * vx; for (let k = Math.max(0, Math.ceil(from / step - 0.5)); k < N && (k + 0.5) * step < d; k++) if (!(held0[k].get(j) <= z)) held0[k].set(j, z); }
  };
  // Where the foot of a wall shows: the highest ground in front of it. peak: that ground for each depth and column.
  const slices = Array.from({ length: N }, (_, k) => ground(step * (k + 0.5))), peak = []; slices.forEach((l, k) => { const m = peak[k] = new Map(peak[k - 1]); l.forEach(g => g.forEach(q => { const j = col(q[0]); if (!(m.get(j) >= q[1])) m.set(j, q[1]); })); });
  const footLine = (foot, z1, l, r, dl, dr) => {
    const us = [l]; for (let j = Math.floor((l - F.u0) / st) + 1; F.u0 + j * st < r - 1e-6; j++) if (F.u0 + j * st > l + 1e-6) us.push(F.u0 + j * st); us.push(r);
    return us.map(u => { const d = dl + (dr - dl) * (u - l) / (r - l || 1), m = peak[Math.min(N, Math.ceil(d / step - 0.5)) - 1], x = (u - F.u0) / st, i = Math.floor(x + 1e-6), a = m && m.get(i), b = m && m.get(i + 1), p = F.at(u, d); let z = foot;
      if (within(p)) z = Math.max(z, ATTerrain.at(T, p[0], p[1]) * vx); if (a !== undefined) z = Math.max(z, b === undefined ? a : a + (b - a) * (x - i)); return [u, Math.min(z, z1)]; });
  };
  const cut = [];
  if ($('sBuild').checked) M.buildings.forEach(b => { try {
    const ds = b.outer.map(F.d), dmin = Math.min(...ds), dmax = Math.max(...ds); if (dmax <= 0 || dmin >= F.see || (F.free && beside(b, F))) return;
    const { foot, top: z1 } = ATModel.levels(b, vx), lift = M.zRef * vx;
    if (dmin < 0) cutParts(b, F, vx).forEach(r => cut.push({ b, r }));
    if (b.lod2) { const tris = buildingTris(b, vx).map(t => t.map(p => [p[0], p[1], p[2] + lift])), seen = tris.map(t => behind(t, F.d)).filter(Boolean).map(r => r.map(p => [F.u(p), p[2]])), d = Math.max(0.01, ds.reduce((a, v) => a + Math.max(0, v), 0) / ds.length); hold(b.outer, d);
      items.push([d, `<path d="${union(seen).map(r => path(r)).join('')}" ${tone(d)} ${ink(d)}/>${creases(tris, m => m[0] * F.q[0] + m[1] * F.q[1] <= -0.02).filter(([p, q]) => F.d(p) > 0 && F.d(q) > 0).map(l => `<path d="${path(l.map(p => [F.u(p), p[2]]), false)}" ${ink(d)}/>`).join('')}`]); return; }
    const R = b.outer, n = R.length;
    const front = R.map((p, i) => { const q = R[(i + 1) % n]; return F.u(q) - F.u(p) > 0.01; });   // the outline runs anticlockwise: these face the eye
    R.forEach((p, i) => { if (!front[i]) return; let a = p, q = R[(i + 1) % n], da = F.d(a), dq = F.d(q); if (da <= 0 && dq <= 0) return;
      const open = [da < 0, dq < 0]; if (open[0]) { a = lerp(a, q, da / (da - dq)); da = 0; } else if (open[1]) { q = lerp(a, q, da / (da - dq)); dq = 0; }
      const turn = (j, k) => { if (!front[j]) return true; const v = m => { const s = R[m], e = R[(m + 1) % n], l = Math.hypot(e[0] - s[0], e[1] - s[1]); return [(e[0] - s[0]) / l, (e[1] - s[1]) / l]; }, x = v(j), y = v(k); return x[0] * y[0] + x[1] * y[1] < 0.94; };
      const ua = F.u(a), uq = F.u(q), d = (da + dq) / 2, L = open[0] || turn((i + n - 1) % n, i), Q = open[1] || turn((i + 1) % n, i);
      // A wall that runs away from the eye stands in pieces, each at its own depth among what is around it.
      const n2 = Math.min(40, Math.max(1, Math.ceil(Math.abs(dq - da) / Math.max(4, step)))), on = (v, k) => v + (uq - ua) * k / n2;
      for (let k = 0; k < n2; k++) { const l = on(ua, k), r = on(ua, k + 1), lap = 0.05 / mm, dm = da + (dq - da) * (k + 0.5) / n2, low = footLine(foot, z1, l, r, da + (dq - da) * k / n2, da + (dq - da) * (k + 1) / n2), wide = low.map(([u, z], i) => [i ? (i === low.length - 1 && k < n2 - 1 ? u + lap : u) : k ? u - lap : u, z]), x0 = wide[0][0], x1 = wide[wide.length - 1][0], end = (q, yes) => (yes ? `M${X(q[0])},${Y(q[1])}V${Y(z1)}` : '');
        items.push([dm, `<path d="${fill(wide)}" ${soil(dm)} stroke="none"/><path d="${path([...wide, [x1, z1], [x0, z1]])}" ${tone(d, b)} stroke="none"/><path d="M${X(l)},${Y(z1)}H${X(r)}${path(low, false)}${end(low[0], !k && L)}${end(low[low.length - 1], k === n2 - 1 && Q)}" fill="none" ${ink(d)}/>`]); } });
  } catch (e) { console.warn(e); } });
  if ($('sTrees').checked) M.trees.map(t => [F.d([t.x, t.y]), t]).filter(([d, t]) => { const u = F.u([t.x, t.y]); return d > 0 && d < F.see && u > F.u0 - t.r && u < F.u1 + t.r; }).sort((a, b) => a[0] - b[0]).slice(0, 2500).forEach(([d, t]) => {
    const u = F.u([t.x, t.y]), z = ATTerrain.at(T, t.x, t.y) * vx, h = t.h;
    items.push([d, sideTreeAt(t, X(u), Y(z), t.r * mm, h * mm, `fill="${mix(look.tree, '#e3e3df', 0.75 * away(d))}" stroke="none"`)]); });
  // The ground behind the cut, in a pale tone, so that a slope does not look like a hole in the drawing, with a line along
  // each crest that hides lower ground behind it.
  const Z = []; for (let k = 0; k < N; k++) { const d = step * (k + 0.5), at = Z[k] = new Map(); slices[k].forEach(g => { const low = g.map(q => { const j = col(q[0]), h = held0[k].get(j); if (!(top.get(j) >= q[1])) top.set(j, q[1]); at.set(j, q); return h < q[1] ? [q[0], h] : q; }); items.push([d, `<path d="${fill(low)}" ${soil(d)} stroke="none"/>`]); }); }
  crests(Z, Math.max(0.5 * vx, 0.3 / mm)).forEach(r => r.slice(1).forEach((q, i) => { const d = step * (Math.max(q.k, r[i].k) + 0.5); items.push([d - 1e-6, `<path d="${path([r[i].at, q.at], false)}" fill="none" ${ink(d)}/>`]); }));
  items.sort((a, b) => b[0] - a[0]);
  // The levels: a line for each step of height, at least 6 mm apart, with its height above the sea; metres along the foot.
  const lev = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => v * vx * mm >= 6) || 1000, L0 = Math.ceil(lo / vx / lev) * lev, levels = []; for (let z = L0; z * vx <= hi + 1e-6; z += lev) levels.push(z);
  const gs = [10, 20, 50, 100, 200, 250, 500, 1000].find(v => W / v <= 10) || 2000, foot = []; for (let v = 0; v <= W + 1e-6; v += gs) foot.push(v);
  const line = ground(0), sky = [...top.entries()].sort((a, b) => a[0] - b[0]).map(([j, z]) => [Math.min(F.u1, F.u0 + j * st), z]);
  // Water at the cut: a line on lakes, rivers and a flat sea; where the bed is chosen, the water stands over it.
  const wet = [...M.lay.sea, ...M.lay.water], isWet = p => wet.some(g => ATTerrain.inside(p, g.outer) && !(g.holes || []).some(h => ATTerrain.inside(p, h))), wat = [];
  if (wet.length) line.forEach(g => { let run = []; const end = () => { if (run.length > 1) wat.push(run); run = []; }; g.forEach(q => { if (isWet(q[2])) run.push(q); else end(); }); end(); });
  let s = '';
  // Heights and metres are layers that are switched off: the drawing has no text, and an .svg can show them.
  const off = written() ? '' : 'style="display:none" ', held = F.free ? 'clip-path="url(#ends)" ' : '';   // held: nothing stands out beside the ends of a drawn line
  if (held) s += `<clipPath id="ends"><rect x="${X(F.u0)}" y="${(+Y(hi) - 20).toFixed(2)}" width="${(W * mm).toFixed(2)}" height="${(+Y(lo) - +Y(hi) + 40).toFixed(2)}"/></clipPath>`;
  s += layer('Levels', levels.map(z => `<path d="M${X(F.u0)},${Y(z * vx)}H${X(F.u1)}" stroke-dasharray="1.2 1.2"/><path d="M${X(F.u0)},${Y(z * vx)}h-2M${X(F.u1)},${Y(z * vx)}h2"/><text x="${(+X(F.u0) - 3).toFixed(2)}" y="${(+Y(z * vx) + 0.75).toFixed(2)}" text-anchor="end" stroke="none">${z} m</text>`).join(''), off + 'stroke="#a8a398" stroke-width="0.1" fill="#4a4945" font-size="2.2"');
  s += layer('Behind the cut', (sky.length > 1 ? `<path d="${fill(sky)}"/><path d="${path(sky, false)}" fill="none" stroke="#b9b7b0" stroke-width="0.1"/>` : '') + items.map(i => i[1]).join(''), held + 'fill="#ffffff" stroke-linejoin="round" stroke-linecap="round"');
  s += layer('Cut buildings', cutWhole(cut).map(c => `<path d="${c.rings.map(r => path(r)).join('')}" fill-rule="evenodd"${c.b.mine ? ` fill="${MINE_COLOR}"` : ''}/>`).join(''), held + `fill="#ffffff" stroke="${ink0}" stroke-width="${mm >= 0.9 ? 0.6 : 0.4}" stroke-linejoin="round"`);
  // The water is a pale band under its surface: down to the bed where that is chosen, or fading out. The ground is one
  // heavy line; on lakes and rivers of unknown depth it ends at the shore.
  const level = q => ATTerrain.at(M.ground.surface.T, q[2][0], q[2][1]) * vx, deepOf = r => M.water === 'bed' && r.some(q => level(q) - q[1] > 0.3), pale = wat.filter(r => !deepOf(r)), hid = new Set(pale.flatMap(r => r.slice(1, -1))), solid = line.flatMap(g => { const out = []; let run = []; g.forEach(q => { if (hid.has(q)) { if (run.length > 1) out.push(run); run = []; } else run.push(q); }); if (run.length > 1) out.push(run); return out; });
  const white = r => `<path d="${path([...r, [r[r.length - 1][0], lo], [r[0][0], lo]])}" fill="#ffffff" stroke="none"/>`;
  s += layer('Water', line.map(white).join('') + wat.map(r => { if (deepOf(r)) { const up = r.map(q => [q[0], Math.max(q[1], level(q))]); return `<path d="${path([...r, ...up.slice().reverse()])}" fill="#dbe5e7" stroke="none"/><path d="${path(up, false)}" fill="none" stroke="#93a4a8" stroke-width="0.12"/>`; } const y = Math.min(...r.map(q => +Y(q[1]))), x = +X(r[0][0]), w = +X(r[r.length - 1][0]) - x; return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="4" fill="url(#band)"/><path d="${path(r, false)}" fill="none" stroke="#93a4a8" stroke-width="0.15"/>`; }).join(''));
  s += layer('Cut ground', solid.map(g => `<path d="${path(g, false)}"/>`).join(''), `fill="none" stroke="${ink0}" stroke-width="${mm >= 0.9 ? 1 : 0.75}" stroke-linejoin="round" stroke-linecap="round"`);
  s += layer('Heights of the buildings', roofNumbers(cut, X, Y, [F.u0, F.u1]), off + `stroke="${ink0}" stroke-width="0.2" fill="${ink0}" font-size="3" font-weight="600"`);
  // The width of each street between its buildings, under the lowest ground between them.
  const low = (a, b) => Math.min(...line.flat().filter(q => q[0] >= a - st && q[0] <= b + st).map(q => q[1]));
  s += layer('Widths of the streets', streets(F).filter(w => w.w * mm >= 6).map(w => { const y = +Y(low(w.a, w.b)) + 3, x = (+X(w.a) + +X(w.b)) / 2; return `<path d="M${X(w.a)},${y.toFixed(2)}H${X(w.b)}M${X(w.a)},${(y - 1).toFixed(2)}v2M${X(w.b)},${(y - 1).toFixed(2)}v2"/><text x="${x.toFixed(2)}" y="${(y + 3.2).toFixed(2)}" text-anchor="middle" stroke="none">${w.w.toFixed(1)} m</text>`; }).join(''), off + `stroke="${ink0}" stroke-width="0.2" fill="${ink0}" font-size="2.6" font-weight="600"`);
  s += layer('Metres', foot.map(v => `<path d="M${X(F.u0 + v)},${Y(lo)}v2"/><text x="${X(F.u0 + v)}" y="${(+Y(lo) + 5).toFixed(2)}" text-anchor="middle" stroke="none">${v}</text>`).join('') + [F.u0, F.u1].map((u, i) => `<text x="${X(u)}" y="${(+Y(hi) - 7.5).toFixed(2)}" text-anchor="middle" stroke="none" font-size="4" font-weight="700">${F.ends[i]}</text>`).join(''), off + 'stroke="#1b1b19" stroke-width="0.18" fill="#1b1b19" font-size="2.2"');
  if (F.free && line.length && !written()) s += layer('Ends', letter(F.ends[0], ox - 4, +Y(line[0][0][1]) + 1.2) + letter(F.ends[1], ox + W * mm + 4, +Y(line[line.length - 1].slice(-1)[0][1]) + 1.2));
  if (nr >= 0) s += layer('Name', letter(nr, ox - 4, +Y(line.length ? line[0][0][1] : lo) + 1.2));
  return { s, line };
}
// The sections as a .dxf (R12) in metres: x along the cut, y the height above the sea; several stand beside each other.
// Every outline behind the cut is whole, also where another one hides it.
export function sectionDxf() {
  const vx = VX(), Fs = cuts().reverse(), view = ATExport.dxfView(), o = [], layers = [['GROUND', 7], ['CUT', 7], ['BEHIND', 8], ['LEVELS', 9], ['TEXT', 8]], n3 = v => v.toFixed(3); let x0 = 0;
  const poly = (l, r, shut) => { o.push('0', 'POLYLINE', '8', l, '66', '1', '10', '0', '20', '0', '30', '0', '70', shut ? '1' : '0'); r.forEach(([x, y]) => { view.grow(x0 + x, y, 0); o.push('0', 'VERTEX', '8', l, '10', n3(x0 + x), '20', n3(y), '30', '0'); }); o.push('0', 'SEQEND', '8', l); };
  const text = (l, x, y, h, t) => o.push('0', 'TEXT', '8', l, '10', n3(x0 + x), '20', n3(y), '30', '0', '40', n3(h), '1', String(t).replace(/[^\x20-\x7e]/g, '?'));
  Fs.forEach((F, i) => {
    const W = F.u1 - F.u0, big = Math.max(0.6, W / 150), cut = [], line = groundAt(F, 0, Math.max(M.T.step, W / 400), vx), low = Math.min(...line.flatMap(g => g.map(q => q[1])), Infinity);
    line.forEach(g => poly('GROUND', g.map(q => [q[0], q[1]])));
    if ($('sBuild').checked) M.buildings.forEach(b => { try {
      const ds = b.outer.map(F.d), a = Math.min(...ds), e = Math.max(...ds); if (e <= 0 || a >= F.see || beside(b, F)) return; if (a < 0) { cutParts(b, F, vx).forEach(r => cut.push({ b, r })); return; }
      const { foot, top } = ATModel.levels(b, vx), us = b.outer.map(F.u), l = Math.min(...us), r = Math.max(...us), lift = M.zRef * vx;
      (b.lod2 ? union(buildingTris(b, vx).map(t => t.map(p => [F.u(p), p[2] + lift]))) : [[[l, foot], [r, foot], [r, top], [l, top]]]).forEach(q => poly('BEHIND', q, true));
    } catch (err) { console.warn(err); } });
    cutWhole(cut).forEach(c => c.rings.forEach(r => poly('CUT', r, true)));
    streets(F).forEach(s => { const y = low - 2 * big; poly('TEXT', [[s.a, y], [s.b, y]]); text('TEXT', s.a, y - 1.6 * big, big, `${s.w.toFixed(1)} m ${s.name || ''}`.trim()); });
    const lev = [1, 2, 5, 10, 20, 50, 100].find(v => W / v < 60) || 200, hi = heights(F, vx)[1]; for (let z = Math.floor(low / vx / lev) * lev; z * vx <= hi; z += lev) { poly('LEVELS', [[F.u0, z * vx], [F.u1, z * vx]]); text('LEVELS', F.u1 + big, z * vx, big, `${z} m`); }
    text('TEXT', F.u0, low - 6 * big, 1.6 * big, Fs.length > 1 ? 'ABCDEFG'[Fs.length - 1 - i] : `${F.ends[0]} - ${F.ends[1]}`); x0 += 1.25 * W;
  });
  const out = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', ...view.header, '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', ...view.table, '0', 'TABLE', '2', 'LAYER', '70', String(layers.length), ...layers.flatMap(([n, c]) => ['0', 'LAYER', '2', n, '70', '0', '62', String(c), '6', 'CONTINUOUS']), '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES', ...o, '0', 'ENDSEC', '0', 'EOF']; view.fill(out);
  return ['999', `a_tools Site Model section, metres, x along the cut, y above the sea${vx === 1 ? '' : `, ground raised x ${vx}`}. (c) OpenStreetMap contributors (ODbL); elevation ${M.T.src}`.replace(/[^\x20-\x7e]/g, '?'), ...out].join('\r\n') + '\r\n';
}
// The section of the report: through the middle of the area from west to east, true to scale, or with the heights drawn
// larger on flat ground (times). Behind it stand the buildings of the next 15 % of the depth, as plain outlines.
export function miniSection() {
  const F = { ...cutFrame('ns', 0, false), see: Infinity }, W = F.u1 - F.u0, st = Math.max(M.T.step, W / 200), line = groundAt(F, 0, st, 1).filter(g => g.length > 1); if (!line.length) return null;
  const zs = line.flatMap(g => g.map(q => q[1])), low = Math.min(...zs), high = Math.max(...zs), cut = [], back = [];
  M.buildings.forEach(b => { if (b.bridge) return; const ds = b.outer.map(F.d), a = Math.min(...ds), e = Math.max(...ds); if (e <= 0 || a > 0.15 * W) return; if (a < 0) { cutParts(b, F, 1).forEach(r => cut.push(r)); return; } const us = b.outer.map(F.u); back.push([a, Math.min(...us), Math.max(...us), b.z0, b.z1]); });
  const top = Math.max(high, ...cut.flatMap(r => r.map(p => p[1])), ...back.map(q => q[4])), times = [1, 2, 3, 5, 10].find(v => (top - low) * v >= 0.07 * W) || 10, mm = 300 / W, foot = 14, H = (top - low) * times * mm + foot + 3;
  const P = ([u, z]) => `${((u - F.u0) * mm).toFixed(1)},${(H - foot - (z - low) * times * mm).toFixed(1)}`, path = (r, end = 'Z') => 'M' + r.map(P).join('L') + end, close = g => path(g, `L${P(g[g.length - 1]).split(',')[0]},${H}L${P(g[0]).split(',')[0]},${H}Z`);
  const svg = `<svg viewBox="0 0 300 ${H.toFixed(1)}" role="img" aria-label="Section of the ground from west to east">${HATCH('hatchR', 4, 'var(--s2)', 'var(--i2)', 0.5)}<g fill="var(--s2)" stroke="var(--i2)" stroke-width="0.4" stroke-opacity="0.7">${back.sort((a, b) => b[0] - a[0]).slice(-600).map(([, a, b, z0, z1]) => `<path d="${path([[a, z0], [a, z1], [b, z1], [b, z0]])}"/>`).join('')}</g>${line.map(g => `<path d="${close(g)}" fill="url(#hatchR)"/><path d="${path(g, '')}" fill="none" stroke="var(--ink)" stroke-width="1.4" stroke-linejoin="round"/>`).join('')}<path d="${cut.map(r => path(r)).join('')}" fill="var(--ink)"/></svg>`;
  return { svg, low, high, times, cut: cut.length };
}
// The hatch of the cut ground: fine lines at 45 degrees on a light tone.
const HATCH = (id, d, paper = '#ece6da', line = '#8f8674', w = 0.22) => `<defs><pattern id="${id}" width="${d}" height="${d}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${d}" height="${d}" fill="${paper}" stroke="none"/><path d="M0 0V${d}" stroke="${line}" stroke-width="${w}"/></pattern></defs>`;
// The sheet around it, with a small plan that shows where the cut is.
function title({ pw, ph, scale, F, Fs, vx }, line) {
  const half = M.half, k = 60 / (2 * half), P = p => `${((p[0] + half) * k).toFixed(1)},${((half - p[1]) * k).toFixed(1)}`, ring = r => 'M' + r.map(P).join('L') + 'Z', sq = CUT || [[-half, -half], [half, -half], [half, half], [-half, half]];
  const n = Fs.length, g = [F.q[0], -F.q[1]], tip = q => `M${q[0]} ${q[1]}l${g[0] * 5} ${g[1] * 5}m${-g[0] * 1.8 - g[1] * 1.2} ${-g[1] * 1.8 - g[0] * 1.2}l${g[0] * 1.8 + g[1] * 1.2} ${g[1] * 1.8 + g[0] * 1.2}l${-g[0] * 1.8 + g[1] * 1.2} ${-g[1] * 1.8 + g[0] * 1.2}`;
  const legend = `<path d="${ring(sq)}" fill="#ffffff" stroke="#1b1b19" stroke-width="0.25"/><path d="${M.buildings.map(x => ring(x.outer)).join('')}" fill="#c9c6bf"/>${Fs.map((f, i) => { const [pa, pb] = [f.u0, f.u1].map(u => P(f.at(u, 0)).split(',').map(Number)); return `<path d="M${pa}L${pb}${n > 1 ? '' : tip(pa) + tip(pb)}" fill="none" stroke="#1b1b19" stroke-width="0.7"/>` + (n > 1 ? letter(i, pb[0] + 3 * F.t[0], pb[1] - 3 * F.t[1] + 1.2) : F.free ? letter(F.ends[0], pa[0] - 3 * F.t[0], pa[1] + 3 * F.t[1] + 1.2) + letter(F.ends[1], pb[0] + 3 * F.t[0], pb[1] - 3 * F.t[1] + 1.2) : ''); }).join('')}<text y="${n > 1 ? 70 : 65}" font-size="2.7">The ${n > 1 ? 'cuts' : 'cut'}, seen towards the ${F.look}</text>`;
  const zs = line.flatMap(g => g.map(q => q[1] / vx)), low = Math.round(Math.min(...zs)), high = Math.round(Math.max(...zs));
  const src = [`Elevation: ${M.T.src}`, '© OpenStreetMap contributors (ODbL)', M.overture && M.from.overtureBuildings ? `Overture Maps ${M.overture.slice(0, 10)}` : '', M.lod2 ? `Buildings and roofs: ${M.lod2.credit}` : '', `Heights: OSM, else ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} R2023A (EC JRC)`, ownCredit(), coverClause()].filter(Boolean).join('; ');
  return ATSheet.frame({ w: pw, h: ph, kicker: 'Site Model · section', title: M.site.name || 'Site', subtitle: `${n > 1 ? n + ' sections' : 'Section'} ${F.name}, ${F.free ? Math.round(F.u1) + ' m long, ' : ''}seen towards the ${F.look}.${vx === 1 ? '' : ` The ground is raised × ${vx}, the buildings are not.`}`, site: M.site.name || 'Site', coords: ATSheet.coords(M.site.lat, M.site.lng), scale, scaleBar: { scale }, north: false,
    legend, legendW: 80, legendH: n > 1 ? 73 : 68, paper: '#ffffff', notes: [`The ground on ${n > 1 ? 'these lines' : 'this line'} is ${low === high ? low : `${low} to ${high}`} m above the sea.`, n > 1 && `The cuts are ${Math.round(Fs[0].c - Fs[1].c)} m apart. Each section shows what stands before the next cut.`, F.see < F.deep && `What stands more than ${Math.round(F.see)} m behind the ${n > 1 ? 'cuts' : 'cut'} is not drawn.`].filter(Boolean), sources: src + '. Made with a_tools.' }).svg.replace(/^<svg[^>]*>/, '');
}
