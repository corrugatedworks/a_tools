// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the 3D view as a drawing in lines and areas (.svg), above all the isometric one. The list of parts is in
// ../app.js.
import './sectiondraw.js';   // first, so that the parts run in the order of ../app.js
import { asBlocks } from './ready.js';
import { $, M, segVal } from './site.js';
import { contours, CUT, cutPolys } from './area.js';
import { contourInterval, coverClause, ownCredit } from './build.js';
import { castBy, leafAttrs, planDefs, planTree, sheetSty, sideDefs, sideTreeAt } from './drawing.js';
import { buildingTris, camera, controls, DIR8, gridOut, levelsOf, shadowsOut, shownMarks, sun, VX } from './view.js';
import { layoutNames, NAME, NAME_COLOR, named, spotOf } from './labels.js';
import { thinTrees } from './print3d.js';
import { MINE_COLOR } from './mine.js';

// The eye: how a point of the model lands on the paper (metres, y up), how far away it is, and which way the eye looks.
function eyeOf() {
  camera.updateMatrixWorld(); const e = camera.matrixWorld.elements, side = [e[0], e[1], e[2]], up = [e[4], e[5], e[6]], back = [e[8], e[9], e[10]], c = [e[12], e[13], e[14]], persp = !!camera.isPerspectiveCamera;
  const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z, D = camera.position.distanceTo(controls.target), l = Math.hypot(back[0], back[1]);
  const h = l > 0.02 ? [back[0] / l, back[1] / l] : [-up[0], -up[1]];   // towards the eye, on the plan
  const near = D * 0.02, proj = persp ? (x, y, z) => { const a = x - c[0], b = y - c[1], d = z - c[2], w = Math.max(near, -dot(back, a, b, d)); return [dot(side, a, b, d) / w * D, dot(up, a, b, d) / w * D]; } : (x, y, z) => [dot(side, x, y, z), dot(up, x, y, z)];
  const far = Math.hypot(c[0], c[1]) > M.half * 1.1;   // the eye stands beside the model, not above it
  const to = persp ? (x, y, z) => { const v = [c[0] - x, c[1] - y, c[2] - z], n = Math.hypot(...v); return v.map(q => q / n); } : () => back;
  // On the plan: s across the line of sight, d along it (larger is farther).
  const across = persp && far ? (x, y) => { const a = x - c[0], b = y - c[1], w = -(a * h[0] + b * h[1]); return (a * -h[1] + b * h[0]) / Math.max(near, w); } : (x, y) => x * -h[1] + y * h[0];
  const away = persp && far ? (x, y) => Math.hypot(x - c[0], y - c[1]) : (x, y) => -(x * h[0] + y * h[1]);
  const size = persp ? (x, y, z) => D / Math.max(near, -dot(back, x - c[0], y - c[1], z - c[2])) : () => 1;
  const m = [...back].map(Math.abs), iso = !persp && Math.max(Math.abs(m[0] - m[1]), Math.abs(m[0] - m[2])) < 0.01;
  return { proj, to, across, away, size, persp, iso, back, from: DIR8[(Math.round(Math.atan2(back[0], back[1]) / (Math.PI / 4)) + 8) % 8], top: l < 0.02 };
}
const hex2 = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const lerp = (a, b, t) => a.map((v, i) => v + t * (b[i] - v));

export function viewSvg() {
  const E = eyeOf(), vx = VX(), T = M.T, st = sheetSty(), line = '#2b2a27', half = M.half, gz = (x, y) => (ATTerrain.at(T, x, y) - M.zRef) * vx;
  const all = [], Q = (x, y, z) => { const p = E.proj(x, y, z); all.push(p); return p; };
  let k = 1; const f = v => (v * k).toFixed(2), P = p => f(p[0]) + ',' + f(-p[1]), path = (r, close = true) => 'M' + r.map(P).join('L') + (close ? 'Z' : '');
  // ---------- What hides behind a hill ----------
  // For every point of a coarse grid, the height above which something standing there is seen over the ground in front.
  const N = Math.min(T.n, 180), gs = 2 * half / (N - 1), G = new Float32Array(N * N), H = new Float32Array(N * N).fill(-1e6), at = (A, x, y) => { const u = Math.max(0, Math.min(N - 1.001, (x + half) / gs)), v = Math.max(0, Math.min(N - 1.001, (y + half) / gs)), i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * N + i; return (A[q] * (1 - a) + A[q + 1] * a) * (1 - b) + (A[q + N] * (1 - a) + A[q + N + 1] * a) * b; };
  let steep = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i; G[q] = gz(-half + i * gs, -half + j * gs); if (i) steep = Math.max(steep, Math.abs(G[q] - G[q - 1]) / gs); if (j) steep = Math.max(steep, Math.abs(G[q] - G[q - N]) / gs); }
  const top = G.reduce((a, v) => Math.max(a, v), -1e9); let hides = false;
  if (!E.top) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * N + i, x = -half + i * gs, y = -half + j * gs, v = E.to(x, y, G[q]), l = Math.hypot(v[0], v[1]), tan = v[2] / l; if (l < 0.02 || tan > steep * 1.42) continue;
    const dx = v[0] / l * gs, dy = v[1] / l * gs; let m = -1e6; for (let s = 1; s < 2 * N; s++) { const px = x + dx * s, py = y + dy * s; if (Math.abs(px) > half || Math.abs(py) > half || G[q] + tan * gs * s > top + 1) break; m = Math.max(m, at(G, px, py) - tan * gs * s); }
    H[q] = m; if (m > G[q] + 0.05) hides = true;
  }
  const field = fn => { const z = new Float32Array(N * N); let min = 1e9; for (let q = 0; q < z.length; q++) { z[q] = fn(q); min = Math.min(min, z[q]); } return { n: N, step: gs, half, z, min }; }, over = (F, v) => ATTerrain.plateRegions(F, v);
  const dark = hides ? over(field(q => Math.max(-1, Math.min(9, H[q] - G[q]))), 0.4) : [], seen = regs => (dark.length ? ATLaser.without(regs, dark) : regs), sees = (x, y, z) => !hides || at(H, x, y) <= z + 0.4;
  // ---------- The ground: areas on the plan, laid over the relief ----------
  const area = [{ outer: CUT || [[-half, -half], [half, -half], [half, half], [-half, half]], holes: [] }], dense = (r, closed = true) => { const out = []; r.forEach((p, i) => { if (!closed && i === r.length - 1) { out.push(p); return; } const q = r[(i + 1) % r.length], n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (gs * 1.5)))); for (let j = 0; j < n; j++) out.push(lerp(p, q, j / n)); }); return out; };
  const flat = T.max - T.min < 0.01, drape = (r, closed = true, z = gz) => (flat ? r : dense(r, closed)).map(p => Q(p[0], p[1], z(p[0], p[1])));
  const inside = regs => (regs.length ? ATLaser.intersect(regs, area) : []), one = (regs, z = gz) => regs.map(g => [g.outer, ...(g.holes || [])].map(r => drape(r, true, z))), shapes = [];   // drawn after the scale is known
  const put = (id, attrs, items) => shapes.push([id, attrs, items]), fill = (regs, colour, z) => ({ rings: one(regs, z).flat(), attrs: `fill="${colour}" fill-rule="evenodd"` }), clean = l => l.map(p => ({ outer: p.outer, holes: p.holes || [] })), join = l => (l.length ? ATLaser.asRegions(l.flatMap(p => ATLaser.outlines([p.outer]))) : []);
  const s0 = sun.position.clone().normalize(), light = sun.intensity > 0 ? [s0.x, s0.y, s0.z] : ATSun.usual(M.site.lat).vec, gl = [fill(seen(area), st.ground)];
  // Slopes turned from the sun are darker, in four steps.
  if (!flat) { const F = field(q => { const i = q % N, j = (q / N) | 0, a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(N - 1, j + 1), nx = -(G[j * N + b] - G[j * N + a]) / ((b - a) * gs), ny = -(G[d * N + i] - G[c * N + i]) / ((d - c) * gs), l = Math.hypot(nx, ny, 1); return light[2] - (nx * light[0] + ny * light[1] + light[2]) / l; }); [0.06, 0.14, 0.24, 0.36].forEach(v => { const r = seen(inside(over(F, v))); if (r.length) gl.push({ ...fill(r, '#3a352b'), attrs: 'fill="#3a352b" fill-opacity="0.07" fill-rule="evenodd"' }); }); }
  // The cut sides of the block that face the eye.
  const ring = dense(area[0].outer), sides = []; let run = null, foot = -M.plinth;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], v = E.to((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0), n = [q[1] - p[1], p[0] - q[0]], l = Math.hypot(...n) || 1, on = (n[0] * v[0] + n[1] * v[1]) / l > 0.02, a = Math.atan2(n[1], n[0]); if (!on) { run = null; return; } if (!run || Math.abs(Math.atan2(Math.sin(a - run.a), Math.cos(a - run.a))) > 0.02) { run = { a, n: [n[0] / l, n[1] / l], pts: [p] }; sides.push(run); } run.pts.push(q); });
  const litOf = n => Math.max(0, n[0] * light[0] + n[1] * light[1]), wall = [];
  sides.forEach(r => { const up = r.pts.map(p => Q(p[0], p[1], gz(...p))), a = r.pts[0], b = r.pts[r.pts.length - 1]; wall.push({ rings: [[...up, Q(b[0], b[1], foot), Q(a[0], a[1], foot)]], attrs: `fill="${hex2(st.base, st.dark, 0.14 * (1 - litOf(r.n)))}" stroke="${line}" stroke-width="0.18" stroke-linejoin="round"` }); });
  put('Block', '', wall); put('Ground', '', gl);
  const L = M.lay, cov = ATLand.paintOrder(L.cover).map(p => fill(seen(inside(clean([p]))), st.cover[p.cls])).filter(x => x.rings.length); if (cov.length) put('Land cover', '', cov);
  const strip = l => ATLaser.asRegions(ATLaser.strips(l)), sea = r => (M.bathy ? (x, y) => Math.max(gz(x, y), -M.zRef * vx) : gz);
  if ($('sWater').checked) { const w = [...clean(cutPolys(L.sea)), ...clean(cutPolys(L.water)), ...strip(L.waterways.filter(w => !w.tunnel).map(w => ({ pts: w.pts, hw: Math.max(1, w.width) / 2 })))]; put('Water', `stroke="${st.waterLine}" stroke-width="0.12"`, w.map(p => fill(seen(inside([p])), st.water, sea())).filter(x => x.rings.length)); }
  const lines = (pts, closed = false) => { const r = flat ? pts : dense(closed ? [...pts, pts[0]] : pts, false), out = []; let cur = []; r.forEach(p => { if (sees(p[0], p[1], gz(...p)) && Math.abs(p[0]) <= half + 0.1 && Math.abs(p[1]) <= half + 0.1) cur.push(Q(p[0], p[1], gz(...p))); else { if (cur.length > 1) out.push(cur); cur = []; } }); if (cur.length > 1) out.push(cur); return out; };
  const ci = contourInterval(); if (ci) { const idx = z => Math.abs(z / (ci * 5) - Math.round(z / (ci * 5))) < 1e-6; put('Contours', 'fill="none" stroke="#6b685f" stroke-opacity="0.6"', contours(M.Tx, ci).map(l => ({ open: lines(l.pts, l.closed), attrs: `stroke-width="${idx(l.z) ? 0.15 : 0.08}"` })).filter(x => x.open.length)); }
  if ($('sRoads').checked) {
    const rs = L.roads.filter(r => !r.tunnel && !r.area && !(r.bridge && $('sBuild').checked)), of = (car, more) => seen(inside(strip(rs.filter(r => !!r.car === car).map(r => ({ pts: r.pts, hw: Math.max(1.2, r.width) / 2 + more })))));
    put('Roads', `stroke="${st.roadEdge}" stroke-width="0.12" stroke-linejoin="round"`, [fill(of(false, 0), st.path), fill(of(true, 0), st.road)].filter(x => x.rings.length));
    const rail = L.rails.filter(r => !r.tunnel && !(r.bridge && $('sBuild').checked)).map(r => ({ open: lines(r.pts), attrs: '' })).filter(x => x.open.length); if (rail.length) put('Rails', `fill="none" stroke="${st.rail}" stroke-width="0.25" stroke-dasharray="1.6 0.8"`, rail);
  }
  if ($('sFlow').checked) put('Flow lines', 'fill="none" stroke="#5f8fb5" stroke-linecap="round"', M.A.streams.map(s => ({ open: lines(s.pts), attrs: `stroke-width="${Math.max(0.15, Math.log10(s.area / 1e4 + 1) * 0.3).toFixed(2)}"` })).filter(x => x.open.length));
  const bs = $('sBuild').checked ? M.buildings : [], trees = $('sTrees').checked ? thinTrees(M.trees, 4000) : [];
  // Shadows on the ground: the outline of a building moved along the light by its height, and what lies between.
  if (shadowsOut() && segVal('style') !== 'ink' && light[2] > 0.08) {
    const rr = asBlocks(bs).flatMap(b => castBy(b.outer, b.z1 - b.z0, light));
    const sh = rr.length ? seen(inside(ATLaser.asRegions(ATLaser.outlines(rr)))) : []; if (sh.length) put('Shadows', '', [{ rings: one(sh).flat(), attrs: 'fill="#3a3933" fill-opacity="0.2" fill-rule="evenodd"' }]);
  }
  // ---------- What stands on the ground, from the back to the front ----------
  const ink = `stroke="${line}" stroke-width="0.12" stroke-linecap="round" stroke-linejoin="round"`, items = [];
  const shade = (base, n) => hex2(base, st.dark, Math.max(n[2] > 0.5 ? 0 : 0.06, Math.min(0.4, 0.3 - 0.45 * Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]))));
  const box = r => r.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const add = (plan, z, faces, name) => { if (!faces.length) return; const pts = faces.flatMap(x => x.rings || x.open || []).flat(), sd = plan.map(p => [E.across(p[0], p[1]), E.away(p[0], p[1])]), S = sd.map(q => q[0]); items.push({ box: box(pts), sd, s0: Math.min(...S), s1: Math.max(...S), d: sd.reduce((a, q) => a + q[1], 0) / sd.length, z, faces, name }); };
  bs.forEach(b => { try {
    const base = b.mine ? MINE_COLOR : st.house, { foot: z0, top: z1 } = levelsOf(b, vx), faces = [];
    if (hides && ![...b.outer].some(p => sees(p[0], p[1], z1))) return;
    if (b.lod2) {
      const E2 = new Map(), key = p => p.map(v => Math.round(v * 100)).join(), F = buildingTris(b, vx).map(t => { const [p, q, r] = t, n = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])], l = Math.hypot(...n) || 1, c = [0, 1, 2].map(i => (p[i] + q[i] + r[i]) / 3), v = E.to(...c), m = n.map(x => x / l); return { t, m, on: m[0] * v[0] + m[1] * v[1] + m[2] * v[2] > 0.001, d: E.away(c[0], c[1]) * Math.hypot(v[0], v[1]) - c[2] * v[2], c }; });
      F.filter(x => x.on && x.t.some(p => sees(...p))).sort((a, c) => c.d - a.d).forEach(x => { const col = shade(base, x.m); faces.push({ rings: [x.t.map(p => Q(...p))], attrs: `fill="${col}" stroke="${col}" stroke-width="0.08" stroke-linejoin="round"` }); });
      // Lines where the shape bends by more than 30 degrees, and along its outline.
      F.forEach(x => x.t.forEach((p, i) => { const q = x.t[(i + 1) % 3], a = key(p), c = key(q), id = a < c ? a + '|' + c : c + '|' + a; (E2.get(id) || E2.set(id, []).get(id)).push([x, p, q]); }));
      const edge = []; E2.forEach(l => { const on = l.filter(x => x[0].on); if (!on.length || (on.length === 2 && l.length === 2 && l[0][0].m.reduce((a, v, i) => a + v * l[1][0].m[i], 0) > 0.866) || !sees(...on[0][1])) return; edge.push([Q(...on[0][1]), Q(...on[0][2])]); }); if (edge.length) faces.push({ open: edge, attrs: `fill="none" ${ink}` });
    } else {
      [b.outer, ...(b.holes || [])].forEach((r0, hole) => { const r = (ATTerrain.signedArea(r0) > 0) === !hole ? r0 : r0.slice().reverse(), n = r.length, w = r.map((p, i) => { const q = r[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, m = [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0], c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], v = E.to(c[0], c[1], z1); return { p, q, m, on: m[0] * v[0] + m[1] * v[1] > 0.001, d: E.away(...c), l }; });
        w.map((x, i) => [x, w[(i + n - 1) % n], w[(i + 1) % n]]).filter(([x]) => x.on).sort((a, c) => c[0].d - a[0].d).forEach(([x, a, c]) => {
          // Over a hill in front, the wall starts where it comes into sight.
          const m = hides ? Math.max(1, Math.ceil(x.l / gs)) : 1, low = Array.from({ length: m + 1 }, (_, j) => { const u = lerp(x.p, x.q, j / m); return [u[0], u[1], hides ? Math.min(z1, Math.max(z0, at(H, u[0], u[1]))) : z0]; }), A = Q(x.p[0], x.p[1], z1), B = Q(x.q[0], x.q[1], z1), bot = low.map(p => Q(...p)), turn = o => !o.on || o.m[0] * x.m[0] + o.m[1] * x.m[1] < 0.94, col = shade(base, x.m);
          if (low.every(p => p[2] >= z1 - 0.01)) return;
          faces.push({ rings: [[A, B, ...bot.slice().reverse()]], attrs: `fill="${col}" stroke="${col}" stroke-width="0.05"` }, { open: [bot, ...(turn(a) ? [[bot[0], A]] : []), ...(turn(c) ? [[bot[m], B]] : [])], attrs: `fill="none" ${ink}` });
        }); });
      if (E.to(b.outer[0][0], b.outer[0][1], z1)[2] > 0) faces.push({ rings: [b.outer, ...(b.holes || [])].map(r => r.map(p => Q(p[0], p[1], z1))), attrs: `fill="${shade(base, [0, 0, 1])}" fill-rule="evenodd" ${ink}` });
    }
    add(b.outer, z1, faces, 'b');
  } catch (e) { console.warn(e); } });
  trees.forEach(t => {
    const z = gz(t.x, t.y); if (!sees(t.x, t.y, z + t.h * 0.7)) return;
    const h = t.h, r = Math.min(t.r, h * 0.6), a = Q(t.x, t.y, z), tip = Q(t.x, t.y, z + h), q = r * E.size(t.x, t.y, z), up = tip[1] - a[1], faces = [{ tree: [t, E.top ? Q(t.x, t.y, z + h) : a, q, up] }], mid = [a[0], a[1] + up / 2];
    const n = Array.from({ length: 6 }, (_, i) => [t.x + r * 0.7 * Math.cos(i * Math.PI / 3), t.y + r * 0.7 * Math.sin(i * Math.PI / 3)]); faces.push({ open: [[[mid[0] - q, mid[1] - Math.max(q, up / 2)], [mid[0] + q, mid[1] + Math.max(q, up / 2)]]], none: true }); add(n, z + h, faces, 't');
  });
  const order = behindFirst(items);
  const stand = (id, w) => put(id, '', order.filter(o => w.includes(o.name)).flatMap(o => o.faces)); stand(trees.length && bs.length ? 'Buildings and trees' : trees.length ? 'Trees' : 'Buildings', 'bt');
  // Scale marks, as in the view; their points count for the size of the sheet.
  const marks = gridOut() ? shownMarks() : { lines: [], texts: [] }, ticks = marks.lines.map(l => l.map(p => Q(...p))), nums = marks.texts.map(t => ({ ...t, q: Q(...t.p) }));
  // ---------- The sheet: a round scale at which the drawing fits on an A3, north, the names and what is drawn ----------
  const B = box(all), W = B[2] - B[0], round = [100, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 10000, 20000, 25000, 50000], ax = E.iso ? Math.sqrt(1.5) : 1, scale = round.find(s => W * 1000 * ax / s <= 390 && (B[3] - B[1]) * 1000 * ax / s <= 250) || 50000; k = 1000 * ax / scale;
  const pad = 12, x0 = B[0] * k - pad, y0 = -B[3] * k - pad, w = W * k + 2 * pad, h = (B[3] - B[1]) * k + 2 * pad + 16, esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), layer = (id, body, attrs = '') => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}" ${attrs}>${body}</g>\n`;
  const treeAt = (t, a, q, up) => (E.top ? `<g ${leafAttrs(st)}>${planTree(t, a[0] * k, -a[1] * k, q * k)}</g>` : sideTreeAt(t, f(a[0]), f(-a[1]), q * k, up * k, `fill="${st.tree}"`));
  const draw = x => (x.none ? '' : x.tree ? treeAt(...x.tree) : `<path d="${(x.rings || []).map(r => path(r)).join('')}${(x.open || []).map(r => path(r, false)).join('')}" ${x.attrs}/>`);
  let o = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${w.toFixed(1)}mm" height="${h.toFixed(1)}mm" viewBox="${x0.toFixed(2)} ${y0.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" font-family="Inter, Arial, sans-serif">\n<defs>${E.top ? planDefs(k, st) : sideDefs()}</defs>\n` + layer('Paper', `<rect x="${x0.toFixed(2)}" y="${y0.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#ffffff"/>`);
  shapes.forEach(([id, attrs, list]) => { if (list.length) o += layer(id, list.map(draw).join(''), attrs); });
  if ($('pNames').checked && $('sLabels').checked && (M.places || []).length) { const s = 0.22, n2 = v => v.toFixed(2), its = named().map(p => { const [x, y, z, up] = spotOf(p), q = E.proj(x, y, (z - M.zRef) * vx + up); return { p: { ...p, _side: null }, sx: q[0] * k, sy: -q[1] * k }; });
    o += layer('Names', layoutNames(its, { W: w, H: h, x0, y0, s, most: 40 }).map(n => n.rows.map((t, i) => `<text x="${n2(n.x)}" y="${n2(n.y + ((i + 0.5) * NAME.lh + 0.35) * NAME.fs * s)}" text-anchor="middle" font-size="${n2(NAME.fs * s)}" font-weight="${NAME.w}"${n.its[i] ? ' font-style="italic"' : ''} fill="${NAME_COLOR.light[0]}" stroke="#ffffff" stroke-width="${n2(3.4 * s)}" stroke-linejoin="round" paint-order="stroke">${esc(t)}</text>`).join('')).join('')); }
  if (ticks.length) o += layer('Scale marks', `<path d="${ticks.map(r => path(r, false)).join('')}" fill="none" stroke="#55524c" stroke-width="0.15"/>` + nums.map(t => `<text x="${f(t.q[0])}" y="${(-t.q[1] * k + 0.8).toFixed(2)}" text-anchor="${t.end ? 'end' : 'middle'}">${esc(t.text)}</text>`).join(''), 'font-size="2.6" font-weight="600" fill="#55524c"');
  // North: the way it runs on the drawing.
  const c = E.proj(0, 0, 0), nn = E.proj(0, half * 0.2, 0), an = Math.atan2(nn[0] - c[0], nn[1] - c[1]) * 180 / Math.PI, bx = x0 + pad, by = y0 + h;
  o += layer('North', `<g transform="translate(${(bx + 3).toFixed(2)} ${(by - 15).toFixed(2)}) rotate(${an.toFixed(1)})"><path d="M0,-5L2,3L0,1.6L-2,3Z" fill="${line}"/><text y="-6" text-anchor="middle" font-size="3" font-weight="700" fill="${line}">N</text></g>`);
  const src = [`Elevation: ${M.T.src}`, '© OpenStreetMap contributors (ODbL)', M.overture && M.from.overtureBuildings ? `Overture Maps ${M.overture.slice(0, 10)}` : '', M.lod2 ? `Buildings and roofs: ${M.lod2.credit}` : '', `Heights: OSM, else ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} R2023A (EC JRC)`, ownCredit(), coverClause()].filter(Boolean).join('; ');
  const what = E.top ? `Plan, 1:${scale}` : E.iso ? `Isometric view from the ${E.from}, 1:${scale} along all three directions` : E.persp ? `Perspective from the ${E.from}, not to scale` : `Parallel view from the ${E.from}, 1:${scale} along the lines that run across the drawing`;
  o += layer('Text', `<text x="${(bx + 11).toFixed(2)}" y="${(by - 14).toFixed(2)}" font-size="4.2" font-weight="700">${esc(M.site.name || 'Site')}</text><text x="${(bx + 11).toFixed(2)}" y="${(by - 9.6).toFixed(2)}" font-size="2.7">${esc(what + (vx === 1 ? '.' : `. The ground is raised × ${vx}, the buildings are not.`))}</text><text x="${(bx + 11).toFixed(2)}" y="${(by - 5.8).toFixed(2)}" font-size="1.9" fill="#5b5750">${esc(src + '. Made with a_tools.')}</text>`, `fill="${line}"`);
  return o + '</svg>\n';
}
// Buildings and trees in the order they are painted: whatever stands behind another one comes first. Two of them are
// compared along lines of sight on the plan, only where their pictures overlap; of two in the same place the higher one
// comes later.
function behindFirst(items) {
  items.sort((a, b) => b.d - a.d); const n = items.length, X0 = Math.min(...items.map(o => o.box[0])), X1 = Math.max(...items.map(o => o.box[2])), bins = Array.from({ length: 256 }, () => []), of = x => Math.max(0, Math.min(255, Math.floor((x - X0) / (X1 - X0 || 1) * 256))), first = items.map(() => []);
  const span = (o, s) => { let a = Infinity, b = -Infinity; o.sd.forEach((p, i) => { const q = o.sd[(i + 1) % o.sd.length]; if ((p[0] <= s) !== (q[0] <= s)) { const d = p[1] + (s - p[0]) / (q[0] - p[0]) * (q[1] - p[1]); a = Math.min(a, d); b = Math.max(b, d); } }); return [a, b]; };
  items.forEach((o, i) => { const done = new Set(); for (let c = of(o.box[0]); c <= of(o.box[2]); c++) { bins[c].forEach(j => { if (done.has(j)) return; done.add(j); const p = items[j];
    if (p.box[2] <= o.box[0] || o.box[2] <= p.box[0] || p.box[3] <= o.box[1] || o.box[3] <= p.box[1]) return; const lo = Math.max(o.s0, p.s0), hi = Math.min(o.s1, p.s1); if (hi - lo < 1e-9) return;
    let v = 0; [0.5, 0.15, 0.85].forEach(t => { const s = lo + (hi - lo) * t, a = span(o, s), b = span(p, s); if (!(a[1] >= a[0] && b[1] >= b[0])) return; const e = 0.02 * Math.min(a[1] - a[0], b[1] - b[0]) + 1e-6; v += a[0] >= b[1] - e ? 1 : b[0] >= a[1] - e ? -1 : o.z === p.z ? Math.sign(a[0] + a[1] - b[0] - b[1]) * 0.1 : o.z < p.z ? 0.5 : -0.5; });
    if (v > 0) first[j].push(i); else if (v < 0) first[i].push(j); }); bins[c].push(i); } });
  const state = new Uint8Array(n), out = [];
  for (let r = 0; r < n; r++) { if (state[r]) continue; const stack = [[r, 0]]; state[r] = 1; while (stack.length) { const t = stack[stack.length - 1], l = first[t[0]]; if (t[1] < l.length) { const j = l[t[1]++]; if (!state[j]) { state[j] = 1; stack.push([j, 0]); } } else { out.push(items[t[0]]); stack.pop(); } } }
  return out;
}
