// Site Model: the 3D print. The list of parts is in ../app.js.
import './export.js';   // first, so that the parts run in the order of ../app.js
import * as THREE from 'three';
import { $, M } from './site.js';
import { CUT, extents, spans } from './area.js';
import { ABOUT, result } from './frame.js';
import { disposeGroup, parts, requestRender, VX, world } from './view.js';
import { wallShell } from './export.js';
import { explode } from './laser.js';

// ---------- 3D print ----------
// Print settings from the Export page: the scale (or the longest side to fit, "fit:200"), its own heights (xVx), one
// material (.stl) or several (.3mf), the base, the frame (your text, the
// scale and north arrow each optional, letters raised or cut in), the water lowered 1 mm, grooves in the water, and the
// trees (the Trees setting of the 3D files).
const printVx = () => +$('xVx').value || 1, oneColour = () => { const b = document.querySelector('[data-fmt="print"] .on'); return !!b && b.dataset.v === 'stl'; };
export function printOpts() {
  const v = $('xStl').value, fit = /^fit:/.test(v) ? +v.slice(4) : 0;
  return { scale: fit ? Math.max(...spans(M.half)) * 1000 / fit : Math.max(10, +v || 5000), fit, vx: printVx(), base: +$('xBase').value || 3, frame: $('xFrame').checked, water: $('xWaterIn').checked, hatch: $('xHatch').checked, trees: $('xTree').value !== 'off',
    frameText: $('xFrameText').value.trim().slice(0, 100), frameScale: $('xFrameScale').checked, frameNorth: $('xFrameNorth').checked, letters: $('xLetters').value };
}
export const printName = o => o.fit ? `${o.fit}mm` : `1to${Math.round(o.scale)}`;
// Letters of the print frame: Barlow Semi Condensed Medium (SIL Open Font License 1.1, from its Fontsource package),
// read with opentype.js (MIT). Both come from jsDelivr and are checked by their SHA-384; the Latin and the Latin
// Extended files together hold the Turkish letters. The letters become outlines in the print; the font file itself
// is neither changed nor kept.
const OT_JS = ['https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js', 'sha384-3TaxGqyHrMuRIWY5Z5WHNIzgNRqGIUJE+mk6tm+g1wkm9Ux2kUyOLfy9AsNWXA6u'];
const FONT_FILES = [['https://cdn.jsdelivr.net/npm/@fontsource/barlow-semi-condensed@5.3.1/files/barlow-semi-condensed-latin-500-normal.woff', 'sha384-SnoRg/0iQ//Hpz5nTXE8GlSL8lDdr9UPyoDiJbzxpU2MjEykvsH6nrgcm20k6iDy'],
  ['https://cdn.jsdelivr.net/npm/@fontsource/barlow-semi-condensed@5.3.1/files/barlow-semi-condensed-latin-ext-500-normal.woff', 'sha384-5be33adWZGBSLFffPHIXloLxi/DMBlTU1jneHpayAY3DgUqzZwY6nd1y3oS3XI5T']];
let PFONT = null, pfontWait = null, pfontFail = false;
export function printFont() {
  if (PFONT) return Promise.resolve(PFONT);
  return pfontWait || (pfontWait = (async () => {
    if (!window.opentype) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = OT_JS[0]; s.integrity = OT_JS[1]; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => no(new Error('opentype.js did not load')); document.head.appendChild(s); });
    const fonts = await Promise.all(FONT_FILES.map(async ([u, sri]) => { const r = await fetch(u, { integrity: sri }); if (!r.ok) throw new Error(`The font did not load (${r.status})`); return window.opentype.parse(await r.arrayBuffer()); }));
    return (PFONT = fonts);
  })().catch(e => { pfontWait = null; pfontFail = true; throw e; }));
}
// A line of text laid out with the font: per letter the font that has it, the kerning within one font. cap is the
// height of a capital letter in millimetres. Gives the contours (millimetres, baseline at y, starting at x) and the width.
function textLine(text, x, y, cap, shapes = true) {
  const [A, B] = PFONT, size = cap * A.unitsPerEm / (A.tables.os2.sCapHeight || 700), out = [];
  let pen = x, prev = null;
  for (const ch of String(text)) {
    const f = A.charToGlyphIndex(ch) || !B.charToGlyphIndex(ch) ? A : B, g = f.charToGlyph(ch), k = size / f.unitsPerEm;
    if (prev && prev.f === f) pen += f.getKerningValue(prev.g, g) * k;
    if (shapes) {
      let cur = null, last = null; const seg = Math.max(0.08, cap / 25);
      const to = p => { cur.push([pen + p[0], y - p[1]]); last = p; };
      g.getPath(0, 0, size).commands.forEach(c => {
        if (c.type === 'M') { if (cur && cur.length > 2) out.push(cur); cur = []; to([c.x, c.y]); }
        else if (c.type === 'L') to([c.x, c.y]);
        else if (c.type === 'Q' || c.type === 'C') { const p0 = last, n = Math.max(2, Math.ceil(Math.hypot(c.x - p0[0], c.y - p0[1]) / seg));
          for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t;
            to(c.type === 'Q' ? [u * u * p0[0] + 2 * u * t * c.x1 + t * t * c.x, u * u * p0[1] + 2 * u * t * c.y1 + t * t * c.y]
              : [u * u * u * p0[0] + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x, u * u * u * p0[1] + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y]); } }
        else if (c.type === 'Z') { if (cur && cur.length > 2) out.push(cur); cur = null; }
      });
      if (cur && cur.length > 2) out.push(cur);
    }
    pen += g.advanceWidth * k; prev = { f, g };
  }
  return { contours: out, width: pen - x };
}
// Contours joined into polygons with holes (outer anticlockwise, holes clockwise), thickened by grow millimetres so
// that thin strokes still print with a 0.4 mm nozzle.
function shapesOf(contours, grow) {
  const K = 1e4, CL = ClipperLib, c = new CL.Clipper(), paths = new CL.Paths();
  c.AddPaths(contours.map(r => r.map(([x, y]) => ({ X: Math.round(x * K), Y: Math.round(y * K) }))), CL.PolyType.ptSubject, true);
  c.Execute(CL.ClipType.ctUnion, paths, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  const tree = new CL.PolyTree(), co = new CL.ClipperOffset(2, 0.02 * K); co.AddPaths(paths, CL.JoinType.jtRound, CL.EndType.etClosedPolygon); co.Execute(tree, grow * K);
  const R = p => p.map(q => [q.X / K, q.Y / K]), turn = (r, ccw) => (ATTerrain.signedArea(r) > 0) === ccw ? r : r.slice().reverse(), res = [];
  // in: the hole (of another shape) a shape stands in, as [shape, hole number]; null for one standing free.
  const walk = (nodes, inn) => nodes.forEach(n => { if (n.IsHole()) return; const s = { outer: turn(R(n.Contour()), true), holes: n.Childs().map(h => turn(R(h.Contour()), false)), in: inn }; res.push(s); n.Childs().forEach((h, k) => walk(h.Childs(), [s, k])); });
  walk(tree.Childs(), null);
  return res;
}
// Lines of the free text: words wrapped into at most two lines of the given width; what does not fit is left out.
function wrapText(text, cap, width) {
  const words = String(text).trim().split(/\s+/).filter(Boolean), lines = [];
  let line = '', used = 0;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (textLine(t, 0, 0, cap, false).width <= width) { line = t; used++; continue; } if (lines.length === 1 || !line) break; lines.push(line); line = w; used++; if (textLine(w, 0, 0, cap, false).width > width) { line = ''; used--; break; } }
  if (line) lines.push(line);
  return { lines, cut: used < words.length };
}
const coordText = s => `${Math.abs(s.lat).toFixed(4)}° ${s.lat >= 0 ? 'N' : 'S'}   ${Math.abs(s.lng).toFixed(4)}° ${s.lng >= 0 ? 'E' : 'W'}`;
const scaleText = sc => `1:${Math.round(sc).toLocaleString('en-US').replace(/,/g, ' ')}`;
// The frame of the print: a rim fw wide around the block, ez high. Along the bottom the site name, your text (one or
// two lines; the band grows with it), the scale and a north arrow; along the top the coordinates in smaller letters
// and the a_tools mark. Letters raised 0.8 mm (their own shells) or cut 0.6 mm into the frame (then
// filled by the lettering body of the .3mf, empty in the .stl). Capitals at least 2.5 mm tall.
const FRAME = { fw: 5, ft: 7, capName: 4, capText: 3, capSmall: 2.5, raise: 0.8, cut: 0.6 };
// Around a circle the frame is a ring of one width, and its texts run along it: the name and your text along the bottom,
// north at the very top, the coordinates to its left, the scale and the mark to its right.
const isRound = () => !!(M && M.area && M.area.t === 'circle');
const ARC = { low: 160, high: 74 };   // degrees of the ring for the texts at the bottom, and on each side of the north arrow
function frameLayout(wide, o) {   // wide: the width of the block
  if (isRound()) return ringLayout(wide / 2, o);
  const { fw, capName, capText, capSmall } = FRAME, inner = wide + 2 * fw - 6;
  if (!PFONT) return { fw, ft: FRAME.ft, fs: 9, lines: [], cut: false, capT: capText, fits: 0 };
  // With no site name your text takes the name's row, beside the scale and north arrow (so its lines are shorter).
  const named = !!(M && M.site.name), nw = textLine('N', 0, 0, capSmall, false).width;
  const rightW = (o.frameScale ? textLine(scaleText(o.scale), 0, 0, 3, false).width + 4 : 0) + (o.frameNorth ? (capName + 1.6) * 0.55 + 0.8 + nw + 3 : 0), width = named ? inner : inner - rightW;
  let w = null, capT = capText;
  if (o.frameText) for (capT = capText; capT >= capSmall - 1e-9; capT -= 0.25) { w = wrapText(o.frameText, capT, width); if (!w.cut) break; }
  if (w && w.cut) { capT = capSmall; w = wrapText(o.frameText, capT, width); }
  const lines = w ? w.lines : [], pitch = capT * 1.55, fs = named || !lines.length ? 2 + capName + (lines.length ? capName * 0.35 + 0.6 + lines.length * pitch : 0) + 2.4 : 2 + capName + (lines.length - 1) * pitch + 2.4;
  const per = textLine('abcdefghijklmnopqrstuvwxyz ', 0, 0, capSmall, false).width / 27;
  return { fw, ft: FRAME.ft, fs: Math.max(9, fs), lines, cut: !!(w && w.cut), capT, pitch, named, fits: Math.floor(2 * width / per) };
}
function ringLayout(R, o) {
  const { capName, capText, capSmall } = FRAME, named = !!M.site.name; if (!PFONT) return { round: true, fw: 9, ft: 9, fs: 9, lines: [], cut: false, capT: capText, fits: 0 };
  const width = (R + 3) * ARC.low * Math.PI / 180; let w = null, capT = capText;
  if (o.frameText) for (capT = capText; capT >= capSmall - 1e-9; capT -= 0.25) { w = wrapText(o.frameText, capT, width); if (!w.cut) break; }
  if (w && w.cut) { capT = capSmall; w = wrapText(o.frameText, capT, width); }
  const lines = w ? w.lines : [], pitch = capT * 1.55, fw = Math.max(9, 2.2 + (named || !lines.length ? capName : capT) + (named ? lines.length : Math.max(0, lines.length - 1)) * pitch + 2.6), per = textLine('abcdefghijklmnopqrstuvwxyz ', 0, 0, capSmall, false).width / 27;
  return { round: true, fw, ft: fw, fs: fw, lines, cut: !!(w && w.cut), capT, pitch, named, fits: Math.floor(2 * width / per) };
}
// The letters of a round frame. R: the radius of the block. A line is laid out straight, then bent: at the top the letters
// stand with their feet to the middle, at the bottom with their heads, so all of them read from left to right.
function ringItems(R, o, L) {
  const { capName, capSmall } = FRAME, { fw } = L, items = [], rad = Math.PI / 180; let cut = L.cut;
  const bend = (contours, width, mid, foot, cap, low) => { const m = low ? foot - cap / 2 : foot + cap / 2; contours.forEach(c => items.push(c.map(([x, y]) => { const u = (x - width / 2) / m, t = low ? mid * rad + u : mid * rad - u, r = low ? foot - y : foot + y; return [r * Math.cos(t), r * Math.sin(t)]; }))); };
  // Bottom: the name on the inner row, then your text.
  let name = M.site.name || '', cap = capName, foot = R + 2.2 + capName; const room = (R + 3) * ARC.low * rad, wd = (t, c) => textLine(t, 0, 0, c, false).width;
  while (cap > capSmall && wd(name, cap) > room) cap = Math.max(capSmall, cap - 0.25);
  while (name.length > 1 && wd(name, cap) > room) { name = name.slice(0, -2) + '…'; cut = true; }
  if (name) { const t = textLine(name, 0, 0, cap); if (!L.lines.length) foot = R + fw / 2 + cap / 2; bend(t.contours, t.width, 270, foot, cap, true); } else foot = R + (L.lines.length > 1 ? 2.2 + L.capT : fw / 2 + L.capT / 2) - L.pitch;
  L.lines.forEach((ln, i) => { const t = textLine(ln, 0, 0, L.capT); bend(t.contours, t.width, 270, foot + (i + 1) * L.pitch, L.capT, true); });
  // Top: the arrow points to the north and stands there, with its letter on its left.
  const mid = R + fw / 2, side = (o.frameNorth ? 9 : 2) / mid / rad, most = ARC.high * rad * mid;
  if (o.frameNorth) { const h = capName + 1.6, w = h * 0.55, y = mid - h / 2; items.push([[0, y + h], [-w / 2, y], [0, y + h * 0.28], [w / 2, y]]); const n = textLine('N', 0, 0, capSmall); bend(n.contours, n.width, 90 + (w / 2 + 1 + n.width / 2) / mid / rad, mid - capSmall / 2, capSmall, false); }
  const small = mid - capSmall / 2, co = textLine(coordText(M.site), 0, 0, capSmall); if (co.width < most) bend(co.contours, co.width, 90 + side + ARC.high / 2, small, capSmall, false);
  // The scale, the mark and a_tools are one line.
  const line = [], put = t => line.push(...t.contours); let x = 0;
  if (o.frameScale) { const t = textLine(scaleText(o.scale), 0, 0, 3); put(t); x = t.width + 4; }
  const m = capSmall * 1.5, lw = 0.6, my = (capSmall - m) / 2, sq = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]], r = m * 0.16, dx = x + m - lw - 0.35 - r, dy = my + m - lw - 0.35 - r;
  line.push(sq(x, my, x + m, my + lw), sq(x + m - lw, my, x + m, my + m), sq(x, my + m - lw, x + m, my + m), sq(x, my, x + lw, my + m), Array.from({ length: 16 }, (_, k) => [dx + r * Math.cos(k * Math.PI / 8), dy + r * Math.sin(k * Math.PI / 8)]));
  const cr = textLine('a_tools', x + m + 1.2, 0, capSmall); put(cr); x += m + 1.2 + cr.width;
  bend(line, x, 90 - side - ARC.high / 2, small, capSmall, false);
  return { items, cut };
}
// B: the box of the block [west, east, south, north]; a drawn area fills it with its own outline (ring) as the opening.
function printFrame(B, ez, zb, o, L, ring = null) {
  const { fw, ft, fs } = L, { capName, capSmall } = FRAME, [W, E, So, No] = B, x0 = W - fw + 3, x1 = E + fw - 3, items = [], R = (E - W) / 2;
  const outer = L.round ? Array.from({ length: 192 }, (_, i) => [(R + fw) * Math.cos(i * Math.PI / 96), (R + fw) * Math.sin(i * Math.PI / 96)]) : [[W - fw, So - fs], [E + fw, So - fs], [E + fw, No + ft], [W - fw, No + ft]], inner = ring ? shapesOf([ring], -0.05)[0].outer.reverse() : [[W, So], [W, No], [E, No], [E, So]];
  let cut = L.cut;
  if (PFONT && L.round) { const t = ringItems(R, o, L); items.push(...t.items); cut = t.cut; }
  else if (PFONT) {
    const add = t => { items.push(...t.contours); return t.width; };
    // Bottom band, right: the north arrow, the scale to its left.
    const row = So - 2 - capName; let right = x1;
    if (o.frameNorth) { const h = capName + 1.6, w = h * 0.55, cx = right - w / 2, yb = row - 0.6;
      items.push([[cx, yb + h], [cx - w / 2, yb], [cx, yb + h * 0.28], [cx + w / 2, yb]]);
      const n = textLine('N', 0, 0, capSmall, false).width; add(textLine('N', cx - w / 2 - 0.8 - n, row, capSmall)); right = cx - w / 2 - 0.8 - n - 3; }
    if (o.frameScale) { const t = scaleText(o.scale), wd = textLine(t, 0, 0, 3, false).width; add(textLine(t, right - wd, row, 3)); right -= wd + 4; }
    // Bottom band, left: the name (smaller or shortened when the band is narrow), then your text.
    let name = M.site.name || '', cap = capName;   // no name: the coordinates are already along the top
    while (cap > capSmall && textLine(name, 0, 0, cap, false).width > right - x0) cap = Math.max(capSmall, cap - 0.25);
    while (name.length > 1 && textLine(name, 0, 0, cap, false).width > right - x0) { name = name.slice(0, -2) + '…'; cut = true; }
    if (name) add(textLine(name, x0, row, cap));
    L.lines.forEach((ln, i) => add(textLine(ln, x0, L.named ? row - capName * 0.35 - 0.6 - (i + 1) * L.pitch + L.capT * 0.3 : row - i * L.pitch, L.capT)));
    // Top band: the coordinates left, the mark with a_tools and the credit right.
    const tb = No + (ft - capSmall) / 2, credit = 'a_tools', cw = textLine(credit, 0, 0, capSmall, false).width, m = capSmall * 1.5, lw = 0.6;
    const mx = x1 - cw - 1.2 - m, my = No + (ft - m) / 2, sq = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
    items.push(sq(mx, my, mx + m, my + lw), sq(mx + m - lw, my, mx + m, my + m), sq(mx, my + m - lw, mx + m, my + m), sq(mx, my, mx + lw, my + m));
    const r = m * 0.16, dx = mx + m - lw - 0.35 - r, dy = my + m - lw - 0.35 - r; items.push(Array.from({ length: 16 }, (_, k) => [dx + r * Math.cos(k * Math.PI / 8), dy + r * Math.sin(k * Math.PI / 8)]));
    add(textLine(credit, x1 - cw, tb, capSmall));
    const co = coordText(M.site); if (textLine(co, 0, 0, capSmall, false).width < mx - x0 - 3) add(textLine(co, x0, tb, capSmall));
  }
  // Strokes of a 2.5 mm letter are about 0.3 mm: thickened to print.
  const shapes = items.length ? shapesOf(items, 0.06) : [], text = [], up = o.letters !== 'engraved';
  const rev = r => r.slice().reverse();
  let frame;
  if (up || !shapes.length) {
    frame = [...ATModel.walls([outer, inner], zb, ez), ...ATModel.cap([outer, inner], ez, true), ...ATModel.cap([outer, inner], zb, false)];
    if (up) shapes.forEach(s => { const rr = [s.outer, ...s.holes]; text.push([...ATModel.walls(rr, ez - 0.01, ez + FRAME.raise), ...ATModel.cap(rr, ez + FRAME.raise, true), ...ATModel.cap(rr, ez - 0.01, false)]); });
  } else {
    // Cut letters: the top of the frame with the letters as holes, their counters as islands, pockets with walls and floors.
    const zc = ez - FRAME.cut, topPolys = [[outer, inner, ...shapes.filter(s => !s.in).map(s => rev(s.outer))]];
    shapes.forEach(s => s.holes.forEach((h, k) => topPolys.push([rev(h), ...shapes.filter(t => t.in && t.in[0] === s && t.in[1] === k).map(t => rev(t.outer))])));
    frame = [...ATModel.walls([outer, inner], zb, ez), ...ATModel.cap([outer, inner], zb, false), ...topPolys.flatMap(p => ATModel.cap(p, ez, true))];
    shapes.forEach(s => { const rr = [s.outer, ...s.holes]; frame.push(...ATModel.walls(rr.map(rev), zc, ez), ...ATModel.cap(rr, zc, true));
      if (!o.stl) text.push([...ATModel.walls(rr, zc, ez), ...ATModel.cap(rr, ez, true), ...ATModel.cap(rr, zc, false)]); });
  }
  return { frame, text, cut, top: ez + (up && shapes.length ? FRAME.raise : 0) };
}
// The grooves in the water of the print: straight lines parallel to the frame, sized for a 0.4 mm nozzle (millimetres).
const GROOVE = { w: 0.6, d: 0.4, sp: 2.5 };
// Trees in the print: none whose crown would be under this width (mm), and at most so many.
const TREE_MIN = 0.8, TREE_MAX = 20000;
// Trees for the files: above max, the ones placed by rule are thinned evenly; mapped ones stay.
export function thinTrees(list, max) {
  if (list.length <= max) return list;
  const mapped = list.filter(t => t.src === 'osm').length, keep = Math.max(0, (max - mapped) / (list.length - mapped));
  return list.filter(t => t.src === 'osm' || ATLand.hash(t.x, t.y, 11) < keep);
}
// One tree as closed low-poly solids in millimetres: a six-sided crown (a cone for conifers) on a square trunk at least
// TREE_MIN wide; a small tree or a shrub is the crown alone. z0 is the surface under it; everything starts 0.3 mm below.
function treeSolids(t, x, y, z0, mm) {
  const D = 2 * t.r * mm, R = D / 2, H = Math.max(t.h * mm, D * 0.8), zb = z0 - 0.3, out = [];
  const ring = z => Array.from({ length: 6 }, (_, k) => [x + R * Math.cos(k * Math.PI / 3), y + R * Math.sin(k * Math.PI / 3), z]);
  const spindle = (lo, mid, hi) => { const r = ring(mid), tr = []; for (let k = 0; k < 6; k++) { const a = r[k], b = r[(k + 1) % 6]; tr.push([a, b, [x, y, hi]], [b, a, [x, y, lo]]); } return tr; };
  const cone = (zr, hi) => { const r = ring(zr), tr = []; for (let k = 0; k < 6; k++) { const a = r[k], b = r[(k + 1) % 6]; tr.push([a, b, [x, y, hi]], [b, a, [x, y, zr]]); } return tr; };
  const trunk = top => { const w = Math.max(TREE_MIN, D * 0.2) / 2, sq = [[x - w, y - w], [x + w, y - w], [x + w, y + w], [x - w, y + w]]; return [...ATModel.walls([sq], zb, top), ...ATModel.cap([sq], top, true), ...ATModel.cap([sq], zb, false)]; };
  const small = D < 2 * TREE_MIN;
  if (t.kind === 'shrub') out.push(spindle(zb, z0 + 0.4 * H, z0 + H));
  else if (t.kind === 'conifer') { if (small) out.push(cone(zb, z0 + H)); else out.push(cone(z0 + 0.15 * H, z0 + H), trunk(z0 + 0.3 * H)); }
  else if (small) out.push(spindle(zb, z0 + 0.5 * H, z0 + H));
  else out.push(spindle(z0 + 0.25 * H, z0 + 0.6 * H, z0 + H), trunk(z0 + 0.5 * H));
  return out;
}
// The ground of the print is cut along the outlines of the map, not cell by cell. Each kind of surface is a signed
// field on the print grid (millimetres, below zero inside): the water (sea, lakes and river areas, waterways by their
// width), the road recesses (one field per depth), the woods when they stand as a mass, and the green. Every grid cell
// is two triangles; on a triangle each field is linear, so its outline is a straight cut and the pieces stay convex.
// A point where an outline crosses an edge is made once and shared by the triangles on both sides, so the surfaces
// meet without gaps, and where two pieces stand at different heights a wall joins them.
const lowerBound = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
const segDist = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
// Grid nodes inside polygons, row by row (each polygon even-odd with its holes): span(k, i0, i1) for nodes i0 <= i < i1.
function scanPolys(polys, xs, ys, span) {
  polys.forEach(pg => { const rows = new Map();
    [pg.outer, ...(pg.holes || [])].forEach(r => r.forEach((a, n) => { const b = r[(n + 1) % r.length]; if (a[1] === b[1]) return;
      const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
      for (let k = lowerBound(ys, lo); k < ys.length && ys[k] < hi; k++) { const x = a[0] + (ys[k] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]); (rows.get(k) || rows.set(k, []).get(k)).push(x); } }));
    rows.forEach((c, k) => { c.sort((p, q) => p - q); for (let m = 0; m + 1 < c.length; m += 2) { const i0 = lowerBound(xs, c[m]), i1 = lowerBound(xs, c[m + 1]); if (i1 > i0) span(k, i0, i1); } });
  });
}
// Distance to the nearest edge of polygons (millimetres), up to R; edges lying on the square's edge (at ±E), or on the
// edge of a drawn area (skip), are left out.
function edgeDist(polys, E, B, skip = null) {
  const cells = new Map(), segs = [], key = (i, j) => (i + 50000) * 100000 + (j + 50000);
  const side = (a, b) => [0, 1].some(c => Math.abs(a[c]) === E && a[c] === b[c]);
  polys.forEach(pg => [pg.outer, ...(pg.holes || [])].forEach(r => r.forEach((a, n) => { const b = r[(n + 1) % r.length]; if (side(a, b) || (skip && skip(a, b))) return;
    if (Math.max(a[0], b[0]) < -E - B || Math.min(a[0], b[0]) > E + B || Math.max(a[1], b[1]) < -E - B || Math.min(a[1], b[1]) > E + B) return;
    const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / B));
    for (let s = 0; s < m; s++) { const x0 = a[0] + (b[0] - a[0]) * s / m, y0 = a[1] + (b[1] - a[1]) * s / m, x1 = a[0] + (b[0] - a[0]) * (s + 1) / m, y1 = a[1] + (b[1] - a[1]) * (s + 1) / m, kk = key(Math.floor((x0 + x1) / 2 / B), Math.floor((y0 + y1) / 2 / B));
      (cells.get(kk) || cells.set(kk, []).get(kk)).push(segs.length); segs.push([x0, y0, x1, y1]); } })));
  return (x, y, R) => { let d = R; const i0 = Math.floor((x - R) / B) - 1, i1 = Math.floor((x + R) / B) + 1, j0 = Math.floor((y - R) / B) - 1, j1 = Math.floor((y + R) / B) + 1;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) (cells.get(key(i, j)) || []).forEach(s => { const g = segs[s]; d = Math.min(d, segDist(x, y, g[0], g[1], g[2], g[3])); });
    return d; };
}
// The foot of a drawn area as triangles facing down: its edges are walked into rings, and every point of a ring is used,
// also those on a straight side, so that the foot fits the walls.
function footOf(rim) {
  const out = [];
  for (const [id, l] of rim) while (l.length) {
    const r = []; let [u, v] = l.pop(), ok = true; r.push(u);
    while (v.id !== id) { r.push(v); const n = rim.get(v.id); if (!n || !n.length) { ok = false; break; } [u, v] = n.pop(); }
    if (!ok || r.length < 3) continue;
    const n = r.length, T = window.earcut(r.flatMap(p => [p.x, p.y])), used = new Uint8Array(n), Q = []; T.forEach(k => { used[k] = 1; });
    for (let i = 0; i < T.length; i += 3) { let [a, b, c] = [T[i], T[i + 1], T[i + 2]]; if ((r[b].x - r[a].x) * (r[c].y - r[a].y) - (r[c].x - r[a].x) * (r[b].y - r[a].y) < 0) [b, c] = [c, b]; Q.push([a, b, c]); }
    while (Q.length) { const t = Q.pop(); let cutAt = -1, k = 0;
      for (; k < 3 && cutAt < 0; k++) { const a = t[k], b = t[(k + 1) % 3], m = (a + 1) % n; if (m !== b && !used[m]) { let j = m; while (!used[j]) j = (j + 1) % n; if (j === b) cutAt = m; } }
      if (cutAt < 0) { out.push([r[t[0]], r[t[2]], r[t[1]]].map(p => [p.x, p.y])); continue; }
      const a = t[k - 1], b = t[k % 3], c = t[(k + 1) % 3]; used[cutAt] = 1; Q.push([a, cutAt, c], [cutAt, b, c]); }
  }
  return out;
}
// Road recess depth (mm) from the road's width at print scale: a quarter of the width, at least 0.4 and at most 1 mm,
// never deeper than half the width; roads narrower than 0.4 mm (one nozzle) are not cut.
const recessDepth = w => (w < 0.4 ? 0 : Math.round(10 * Math.min(1, Math.max(0.4, w / 4), w / 2)) / 10);
// Closed print block in millimetres at 1:scale (ground with walls and a base, buildings sunk into it): the ground as one
// shell, each building and each tree as its own closed shell (a wall with its towers and merlons is one). Roads are empty recesses in the ground (recessDepth).
// Water lies 1 mm under the ground when asked, else level with it; in the .3mf it is a body of its own, 0.6 mm thick,
// either way. Green areas are flush with the
// ground, a coloured body 0.6 mm thick in the .3mf and no step in the one-colour .stl (o.stl). Woods stand as a mass
// as tall as their trees (0.6 to 3 mm) when the trees themselves are not printed. The water carries shallow grooves
// (GROOVE) when asked: in the ground of the .stl, on the water body of the .3mf. The frame with its lettering closes it.
export function printParts(scale, o = printOpts()) {
  const T = M.T, half = M.half, vx = o.vx || printVx(), mm = 1000 / scale, n0 = T.n, stepN = Math.max(1, Math.ceil(n0 / 401)), nx = Math.ceil((n0 - 1) / stepN) + 1;
  const zb = -o.base, Z = z => (z - T.min) * vx * mm + 0.6, S = half * mm, BX = extents(half).map(v => v * mm), dw = 1, C = ATLand.COVER, shells = [];
  const src = i => Math.min(n0 - 1, i * stepN), mmAt = s => (-half + s * T.step) * mm, srcAt = y => (y / mm + half) / T.step;
  const xs = Float64Array.from({ length: nx }, (_, i) => mmAt(src(i)));
  // Outlines in millimetres; a point on the square's edge is moved 1 mm out, so the nodes on the edge count as inside.
  const E = S + 1, cx = v => (Math.abs(Math.abs(v) - S) < 1e-6 ? Math.sign(v) * E : v), P = r => r.map(([x, y]) => [cx(x * mm), cx(y * mm)]), PG = pg => ({ outer: P(pg.outer), holes: (pg.holes || []).map(P) });
  const lay = M.lay, wPolys = [...lay.sea, ...lay.water].map(PG), wLines = lay.waterways.filter(w => !w.tunnel && w.width * mm >= 0.4).map(w => ({ pts: P(w.pts), hw: w.width * mm / 2 }));
  const inSq = pts => pts.some(([x, y]) => Math.abs(x) <= E && Math.abs(y) <= E);
  // Grid rows; with grooves also two rows close together at each edge of every groove, so its walls stand almost upright.
  let sys = Array.from({ length: nx }, (_, j) => src(j)), grooved = false;
  if (o.hatch && (wPolys.some(pg => inSq(pg.outer)) || wLines.some(w => inSq(w.pts)))) {
    grooved = true;
    const add = [], { w, sp } = GROOVE;
    for (let g = -S + sp / 2; g < S; g += sp) [g - w / 2, g - w / 2 + 0.02, g + w / 2 - 0.02, g + w / 2].forEach(y => { if (y > -S && y < S) add.push(srcAt(y)); });
    sys = [...sys, ...add].sort((a, b) => a - b).filter((s, k, a) => !k || s - a[k - 1] > 1e-7);
  }
  const ny = sys.length, ys = Float64Array.from(sys, mmAt), N = nx * ny, zg = new Float32Array(N), floor = new Uint8Array(N);
  for (let k = 0; k < ny; k++) { const j0 = Math.min(n0 - 1, Math.floor(sys[k])), j1 = Math.min(n0 - 1, j0 + 1), f = sys[k] - j0;
    for (let i = 0; i < nx; i++) { const c = src(i), z = T.z[j0 * n0 + c] * (1 - f) + T.z[j1 * n0 + c] * f, q = k * nx + i; zg[q] = Z(z);
      floor[q] = M.bathy && M.sea && M.sea[Math.round(sys[k]) * n0 + c] && z < -0.01 ? 1 : 0; } }
  let dx = 0, dy = 0; for (let i = 1; i < nx; i++) dx = Math.max(dx, xs[i] - xs[i - 1]); for (let k = 1; k < ny; k++) dy = Math.max(dy, ys[k] - ys[k - 1]);
  const diag = Math.hypot(dx, dy), band = 1.5 * diag, B = 2 * Math.max(dx, dy);
  // Fields: ins (1 inside) for every node, val(q) the signed distance, worked out only where an outline is near.
  const strokes = lines => { const f = new Float32Array(N).fill(Infinity);
    lines.forEach(({ pts, hw }) => { for (let n = 0; n + 1 < pts.length; n++) { const [ax, ay] = pts[n], [bx, by] = pts[n + 1], r = hw + band;
      const i0 = lowerBound(xs, Math.min(ax, bx) - r), i1 = lowerBound(xs, Math.max(ax, bx) + r), k0 = lowerBound(ys, Math.min(ay, by) - r), k1 = lowerBound(ys, Math.max(ay, by) + r);
      for (let k = k0; k < k1; k++) for (let i = i0; i < i1; i++) { const v = segDist(xs[i], ys[k], ax, ay, bx, by) - hw, q = k * nx + i; if (v < f[q]) f[q] = v; } } });
    return f; };
  // A drawn area: one more field, the outline itself; what lies outside is not made. The waters and greens were cut to that
  // outline before, so the grid points just outside it are read at the nearest place inside: a shore then runs on to the
  // edge, and does not follow it.
  const cut = CUT && { ring: P(CUT), ins: new Uint8Array(N), near: new Map() };
  if (cut) {
    const R = cut.ring, dist = edgeDist([{ outer: R }], E, B), memo = new Map(); scanPolys([{ outer: R }], xs, ys, (k, i0, i1) => cut.ins.fill(1, k * nx + i0, k * nx + i1));
    cut.val = q => { let v = memo.get(q); if (v === undefined) { const d = Math.max(1e-6, dist(xs[q % nx], ys[(q / nx) | 0], band)); memo.set(q, v = cut.ins[q] ? -d : d); } return v; };
    cut.on = (a, b) => dist(a[0], a[1], 0.05) < 0.03 && dist(b[0], b[1], 0.05) < 0.03 && dist((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.05) < 0.03;
    for (let q = 0; q < N; q++) { if (cut.ins[q]) continue; const i = q % nx, k = (q / nx) | 0; let by = false; for (let a = -1; a <= 1 && !by; a++) for (let b = -1; b <= 1; b++) if (i + a >= 0 && i + a < nx && k + b >= 0 && k + b < ny && cut.ins[q + b * nx + a]) { by = true; break; } if (!by) continue;
      let d = Infinity, at = null; for (let n = 0; n < R.length; n++) { const [ax, ay] = R[n], [bx, by2] = R[(n + 1) % R.length], ex = bx - ax, ey = by2 - ay, L = ex * ex + ey * ey, t = L ? Math.max(0, Math.min(1, ((xs[i] - ax) * ex + (ys[k] - ay) * ey) / L)) : 0, X = ax + t * ex, Y = ay + t * ey, h = Math.hypot(xs[i] - X, ys[k] - Y), l = Math.sqrt(L) || 1; if (h < d) { d = h; at = [X - ey / l * 0.04, Y + ex / l * 0.04]; } }
      cut.near.set(q, at); }
  }
  const atQ = q => (cut && cut.near.get(q)) || [xs[q % nx], ys[(q / nx) | 0]], holds = (pg, p) => ATTerrain.inside(p, pg.outer) && !pg.holes.some(h => ATTerrain.inside(p, h)), skip = cut && cut.on;
  const boxed = polys => polys.map(pg => { const xx = pg.outer.map(p => p[0]), yy = pg.outer.map(p => p[1]), m = f => (l => l.reduce((a, v) => f(a, v))); return { pg, w: m(Math.min)(xx), e: m(Math.max)(xx), s: m(Math.min)(yy), n: m(Math.max)(yy) }; });
  const patch = (polys, set) => { if (!cut) return; const L = boxed(polys); cut.near.forEach((p, q) => { let hit = null; for (const b of L) if (p[0] >= b.w && p[0] <= b.e && p[1] >= b.s && p[1] <= b.n && holds(b.pg, p)) hit = b.pg; set(q, hit); }); };
  const area = (polys, inPoly, dist, line) => { const ins = new Uint8Array(N), memo = new Float32Array(N).fill(NaN);
    for (let q = 0; q < N; q++) ins[q] = inPoly(q) || (line && line[q] < 0) ? 1 : 0;
    return { ins, val: q => { let v = memo[q]; if (v === v) return v; v = Infinity;
      if (polys) { const d = Math.max(1e-6, dist(...atQ(q), band)); v = inPoly(q) ? -d : d; }
      if (line) v = Math.min(v, line[q]); return (memo[q] = v); } }; };
  const fields = [];
  if (wPolys.length || wLines.length) {
    const inW = new Uint8Array(N); scanPolys(wPolys, xs, ys, (k, i0, i1) => inW.fill(1, k * nx + i0, k * nx + i1)); patch(wPolys, (q, pg) => { inW[q] = pg ? 1 : 0; });
    fields.push({ kind: 'water', ...area(wPolys.length ? wPolys : null, q => inW[q], edgeDist(wPolys, E, B, skip), wLines.length ? strokes(wLines) : null) });
  }
  const byDepth = new Map();
  lay.roads.forEach(r => { if (r.tunnel || r.bridge) return; const d = recessDepth(r.width * mm); if (d) (byDepth.get(d) || byDepth.set(d, []).get(d)).push({ pts: P(r.pts), hw: r.width * mm / 2 }); });
  [...byDepth.keys()].sort((a, b) => b - a).forEach(d => { const f = strokes(byDepth.get(d)); fields.push({ kind: 'road', d, ins: Uint8Array.from(f, v => (v < 0 ? 1 : 0)), val: q => f[q] }); });
  // Green from the land cover, painted like the map (smaller areas over larger ones). Woods stand as a mass only when
  // no tree is printed (Trees off, or every tree too small at this scale).
  const GREEN = new Set([C.grass, C.park, C.orchard, C.vineyard, C.scrub, C.wood, C.wetland, C.sport]);
  const cover = ATLand.paintOrder(lay.cover || []).map(pg => ({ ...PG(pg), c: C[pg.cls] })), cls = new Uint8Array(N);
  cover.forEach(pg => scanPolys([pg], xs, ys, (k, i0, i1) => cls.fill(pg.c, k * nx + i0, k * nx + i1))); patch(cover, (q, pg) => { cls[q] = pg ? pg.c : 0; });
  const printable = o.trees ? M.trees.filter(t => Math.abs(t.x) < half && Math.abs(t.y) < half && 2 * t.r * mm >= TREE_MIN) : [];
  const mass = !printable.length && cls.includes(C.wood), covDist = edgeDist(cover, E, B, skip);
  const hs = M.trees.map(t => t.h).filter(h => h > 0).sort((a, b) => a - b), woodH = Math.min(3, Math.max(0.6, (hs.length ? hs[hs.length >> 1] : 12) * mm));
  if (mass) fields.push({ kind: 'wood', ...area(cover, q => cls[q] === C.wood, covDist) });
  if (cover.length) fields.push({ kind: 'green', ...area(cover, q => GREEN.has(cls[q]) && !(mass && cls[q] === C.wood), covDist) });
  // Grooves on the open water (not on a loaded sea floor), at nodes whose four neighbours are water too.
  for (let k = fields.length - 1; k >= 0; k--) if (!fields[k].ins.includes(1)) fields.splice(k, 1);
  const F = fields.length, GR = F, EDGE = 15, wet = o.water ? dw : 0, W = fields.findIndex(f => f.kind === 'water'), deep = new Uint8Array(N);
  const inGroove = y => { const g = -S + GROOVE.sp / 2 + Math.round((y + S - GROOVE.sp / 2) / GROOVE.sp) * GROOVE.sp; return Math.abs(y - g) < GROOVE.w / 2 - 1e-6; };
  if (grooved && W >= 0) { const wi = fields[W].ins, open = q => wi[q] && !floor[q];
    for (let k = 1; k < ny - 1; k++) if (inGroove(ys[k])) for (let i = 1; i < nx - 1; i++) { const q = k * nx + i; deep[q] = open(q) && open(q - 1) && open(q + 1) && open(q - nx) && open(q + nx) ? 1 : 0; } }
  const gIn = !!o.stl, gd = GROOVE.d;
  // Height of each kind of piece over the measured ground: water and green lowered under their bodies, roads recessed.
  const dz = fields.map(f => (f.kind === 'water' ? -wet - (o.stl ? 0 : 0.6) : f.kind === 'road' ? -f.d : f.kind === 'green' && !o.stl ? -0.6 : 0)).concat([0]);
  const gq = fields.map((f, k) => k === W && gIn).concat([false]);
  // Bodies of the .3mf on the pieces of one kind: top and bottom over the ground of the piece.
  const bodyOf = new Map();
  if (W >= 0 && !o.stl) bodyOf.set(W, { tris: [], top: u => u.z - wet - u.g * gd, bot: u => u.z - wet - 0.6 });
  fields.forEach((f, k) => { if (f.kind === 'green' && !o.stl) bodyOf.set(k, { tris: [], top: u => u.z, bot: u => u.z - 0.6 });
    if (f.kind === 'wood') bodyOf.set(k, { tris: [], top: u => u.z + woodH, bot: u => u.z - 0.3 }); });
  // Vertices: grid nodes and the points where an outline crosses an edge, each made once.
  const sideOf = q => { const i = q % nx, k = (q / nx) | 0; return (i === 0 ? 1 : 0) | (i === nx - 1 ? 2 : 0) | (k === 0 ? 4 : 0) | (k === ny - 1 ? 8 : 0); };
  const NV = new Map(), node = q => NV.get(q) || (NV.set(q, { id: q, q, x: xs[q % nx], y: ys[(q / nx) | 0], z: zg[q], g: deep[q], side: sideOf(q), v: [] }), NV.get(q));
  const val = (u, k) => { let v = u.v[k]; if (v === undefined) v = u.v[k] = u.q !== undefined ? (k === EDGE ? cut : fields[k]).val(u.q) : val(u.pa, k) + u.t * (val(u.pb, k) - val(u.pa, k)); return v; };
  const XC = new Map(); let nid = N;
  const cross = (a, b, k) => { const lo = a.id < b.id ? a : b, hi = lo === a ? b : a, key = (lo.id * 4194304 + hi.id) * 16 + k; let X = XC.get(key); if (X) return X;
    const fl = val(lo, k), t = fl / (fl - val(hi, k)), L = (p, q) => p + t * (q - p);
    X = { id: nid++, x: L(lo.x, hi.x), y: L(lo.y, hi.y), z: L(lo.z, hi.z), g: L(lo.g, hi.g), side: (lo.side & hi.side) | (k === EDGE ? 16 : 0), pa: lo, pb: hi, t, v: [] }; X.v[k] = 0; XC.set(key, X); return X; };
  const topAt = (u, L) => { const c = u.tp || (u.tp = []); return c[L] || (c[L] = [u.x, u.y, u.z + dz[L] - (gq[L] ? u.g * gd : 0)]); };
  const base = u => [u.x, u.y, zb], tris = [], rim = new Map();   // rim: the edge of the foot of a drawn area, point after point
  let edgeTop = -Infinity;
  // A wall standing on the edge u→v between the top of a piece (Pu, Pv) and a lower or higher face (Qu, Qv); its sides
  // pass through every other height met at u and at v, so the walls around a point fit edge to edge.
  const wall = (out, u, v, Pu, Pv, Qu, Qv, lv) => {
    if (Pu[2] === Qu[2] && Pv[2] === Qv[2]) return;
    const chain = (w, a, b) => { const mids = (lv && lv.get(w.id) || []).filter(z => (z - a[2]) * (z - b[2]) < 0).sort((p, q) => (a[2] < b[2] ? p - q : q - p)); return a[2] === b[2] ? [a] : [a, ...mids.map(z => [w.x, w.y, z]), b]; };
    const Lc = chain(u, Pu, Qu), Rc = chain(v, Pv, Qv); let i = 0, j = 0;
    while (i < Lc.length - 1 || j < Rc.length - 1) {
      if (j === Rc.length - 1 || (i < Lc.length - 1 && (i + 1) / (Lc.length - 1) <= (j + 1) / (Rc.length - 1))) { out.push([Rc[j], Lc[i], Lc[i + 1]]); i++; } else { out.push([Rc[j + 1], Rc[j], Lc[i]]); j++; }
    }
  };
  const C0 = [0, 0, zb], onSide = (u, v) => u.side & v.side;
  const sideWall = (u, v, L, lv) => { const a = topAt(u, L), b = topAt(v, L); edgeTop = Math.max(edgeTop, a[2], b[2]); wall(tris, u, v, a, b, base(u), base(v), lv); if (cut) (rim.get(u.id) || rim.set(u.id, []).get(u.id)).push([u, v]); else tris.push([C0, base(v), base(u)]); };
  const slab = (bd, poly, walls) => { const t = poly.map(bd.top), b = poly.map(bd.bot), P3 = (u, z) => [u.x, u.y, z];
    for (let m = 1; m + 1 < poly.length; m++) { bd.tris.push([P3(poly[0], t[0]), P3(poly[m], t[m]), P3(poly[m + 1], t[m + 1])], [P3(poly[0], b[0]), P3(poly[m + 1], b[m + 1]), P3(poly[m], b[m])]); }
    poly.forEach((u, m) => { const n = (m + 1) % poly.length, v = poly[n]; if (walls(u, v)) bd.tris.push([P3(v, t[n]), P3(u, t[m]), P3(u, b[m])], [P3(v, t[n]), P3(u, b[m]), P3(v, b[n])]); }); };
  // Cut a convex piece by field k into the part inside and the part outside.
  const split = (pc, k) => { const s = pc.p.map(u => val(u, k) < 0); if (s.every(Boolean)) return [{ p: pc.p, m: pc.m | 1 << k }, null]; if (!s.some(Boolean)) return [null, pc];
    const a = [], b = []; pc.p.forEach((u, m) => { const n = (m + 1) % pc.p.length; (s[m] ? a : b).push(u); if (s[m] !== s[n]) { const X = cross(u, pc.p[n], k); a.push(X); b.push(X); } });
    return [{ p: a, m: pc.m | 1 << k }, { p: b, m: pc.m }]; };
  const firstBit = m => { for (let k = 0; k < F; k++) if (m >> k & 1) return k; return GR; };
  const tri = (qa, qb, qc) => {
    const inn = cut ? cut.ins[qa] + cut.ins[qb] + cut.ins[qc] : 3; if (!inn) return;
    let act = 0, cin = 0;
    for (let k = 0; k < F; k++) { const s = fields[k].ins[qa] + fields[k].ins[qb] + fields[k].ins[qc]; if (s === 3) cin |= 1 << k; else if (s) act |= 1 << k; }
    if (!act && inn === 3) {
      const L = firstBit(cin), bd = bodyOf.get(L), sd = [sideOf(qa), sideOf(qb), sideOf(qc)], qs = [qa, qb, qc];
      const pt = q => [xs[q % nx], ys[(q / nx) | 0], zg[q] + dz[L] - (gq[L] ? deep[q] * gd : 0)];
      tris.push([pt(qa), pt(qb), pt(qc)]);
      if (sd[0] | sd[1] | sd[2]) for (let m = 0; m < 3; m++) { const n = (m + 1) % 3; if (sd[m] & sd[n]) sideWall(node(qs[m]), node(qs[n]), L, null); }
      if (bd) { const pl = qs.map(node); slab(bd, pl, (u, v) => onSide(u, v)); }
      return;
    }
    let pcs = [{ p: [node(qa), node(qb), node(qc)], m: 0 }];
    if (inn < 3) { pcs = [split(pcs[0], EDGE)[0]].filter(x => x && x.p.length >= 3); if (!pcs.length) return; }
    for (let k = 0; k < F; k++) if (act >> k & 1) { const nx2 = []; pcs.forEach(pc => split(pc, k).forEach(x => { if (x && x.p.length >= 3) nx2.push(x); })); pcs = nx2; }
    // Pieces in this triangle: their labels, the edges they share (the cuts) and the heights met at each point.
    const lab = pcs.map(pc => firstBit(cin | pc.m)), own = new Map(), lv = new Map(), key = (u, v) => u.id * 4194304 + v.id;
    pcs.forEach((pc, n) => pc.p.forEach((u, m) => { own.set(key(u, pc.p[(m + 1) % pc.p.length]), n); const z = topAt(u, lab[n])[2], l = lv.get(u.id) || (lv.set(u.id, []), lv.get(u.id)); if (!l.includes(z)) l.push(z); if (u.side && !l.includes(zb)) l.push(zb); }));
    pcs.forEach((pc, n) => { const L = lab[n], p = pc.p, bd = bodyOf.get(L);
      for (let m = 1; m + 1 < p.length; m++) tris.push([topAt(p[0], L), topAt(p[m], L), topAt(p[m + 1], L)]);
      p.forEach((u, m) => { const v = p[(m + 1) % p.length], tw = own.get(key(v, u));
        if (tw !== undefined) { if (u.id < v.id && lab[tw] !== L) { wall(tris, u, v, topAt(u, L), topAt(v, L), topAt(u, lab[tw]), topAt(v, lab[tw]), lv); } }
        else if (onSide(u, v)) sideWall(u, v, L, lv); });
      if (bd) slab(bd, p, (u, v) => { const tw = own.get(key(v, u)); return tw !== undefined ? lab[tw] !== L : !!onSide(u, v); });
    });
  };
  for (let k = 0; k + 1 < ny; k++) for (let i = 0; i + 1 < nx; i++) { const a = k * nx + i, b = a + 1, c = a + nx + 1, d = a + nx; tri(a, b, c); tri(a, c, d); }
  if (cut) footOf(rim).forEach(t => tris.push(t.map(([x, y]) => [x, y, zb])));
  let top = -Infinity;
  const joined = new Set(), flatten = t => t.map(p => [p[0] * mm, p[1] * mm, p[2]]);
  (M.groups || []).forEach(g => { const bs = g.map(k => M.buildings[k]), s = wallShell(bs, b => Z(b.z0) - 0.4, b => Z(b.z0) + (b.z1 - b.z0) * mm); if (!s) return;
    shells.push(s.map(flatten)); bs.forEach(b => { joined.add(b); top = Math.max(top, Z(b.z0) + (b.z1 - b.z0) * mm); }); });
  M.buildings.forEach(b => { if (joined.has(b)) return; try { const z0 = Z(b.z0) + (b.lift != null ? b.lift * mm : -0.4), z1 = Z(b.z0) + (b.z1 - b.z0) * mm, rings = [b.outer, ...b.holes].map(r => r.map(p => [p[0] * mm, p[1] * mm])); top = Math.max(top, z1); shells.push([...ATModel.walls(rings, z0, z1), ...ATModel.cap(rings, z1, true), ...ATModel.cap(rings, z0, false)]); } catch (e) {} });
  const body = k => (bodyOf.has(k) ? bodyOf.get(k).tris : []), kindAt = kd => fields.findIndex(f => f.kind === kd);
  const water = W >= 0 ? body(W) : [], green = body(kindAt('green')), woods = body(kindAt('wood'));
  for (const t of tris) for (const p of t) top = Math.max(top, p[2]);
  for (const t of woods) for (const p of t) top = Math.max(top, p[2]);
  // Trees on what is under them (the ground, a green area, the floor of a road recess), none in the water.
  const trees = []; let treesLeft = 0;
  if (printable.length) {
    const seek = (a, v) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; } return lo; };
    const surf = (x, y) => { const i = seek(xs, x), k = seek(ys, y), u = Math.min(1, Math.max(0, (x - xs[i]) / (xs[i + 1] - xs[i]))), v = Math.min(1, Math.max(0, (y - ys[k]) / (ys[k + 1] - ys[k]))), q = k * nx + i;
      const qn = (v < 0.5 ? k : k + 1) * nx + (u < 0.5 ? i : i + 1); let L = GR; for (let f = 0; f < F; f++) if (fields[f].ins[qn]) { L = f; break; }
      if (L === W) return null;
      return zg[q] * (1 - u) * (1 - v) + zg[q + 1] * u * (1 - v) + zg[q + nx] * (1 - u) * v + zg[q + nx + 1] * u * v + (L < F && fields[L].kind === 'road' ? -fields[L].d : 0); };
    const list = thinTrees(printable, TREE_MAX);
    treesLeft = M.trees.length - list.length;
    list.forEach(t => { const x = t.x * mm, y = t.y * mm, z0 = surf(x, y); if (z0 == null) { treesLeft++; return; } treeSolids(t, x, y, z0, mm).forEach(s => { trees.push(s); for (const tr of s) top = Math.max(top, tr[2][2]); }); });
  } else if (o.trees) treesLeft = M.trees.length;
  // The frame: a rim around the block, 1 mm over its highest edge, with its lettering.
  let frame = [], text = [], fw = 0, fs = 0, ft = 0, frameCut = false;
  if (o.frame) {
    const L = frameLayout(BX[1] - BX[0], o), fr = printFrame(BX, edgeTop + 1, zb, o, L, cut && cut.ring.map(p => p.map(v => Math.max(-S, Math.min(S, v)))));
    ({ fw, fs, ft } = L); frame = fr.frame; text = fr.text; frameCut = fr.cut; top = Math.max(top, fr.top);
  }
  return { ground: tris, buildings: shells, water, green, woods, trees, treesLeft, grooved, grooveNodes: deep.reduce((s, v) => s + v, 0), recessed: [...byDepth.values()].reduce((s, a) => s + a.length, 0), woodH: woods.length ? woodH : 0, frame, text, frameCut, letters: !!(o.frame && PFONT), size: [BX[1] - BX[0] + 2 * fw, BX[3] - BX[2] + ft + fs, top - zb], scale: o.scale, mm };
}
export function printStl(scale, o = printOpts()) {
  const pp = printParts(scale || o.scale, { ...o, stl: true }), one = a => (a.length ? [{ tris: a }] : []);
  return ATModel.stl({ parts: [{ tris: pp.ground }, ...one(pp.woods), ...pp.buildings.map(tris => ({ tris })), ...pp.trees.map(tris => ({ tris })), ...one(pp.frame), ...pp.text.map(tris => ({ tris }))], head: `a_tools Site Model, millimetres at 1:${Math.round(pp.scale)}, Z up` });
}
// The bodies of the .3mf, each one filament colour (also the colours of the print preview).
export function printBodies(pp) {
  return [{ name: 'Ground', color: [205, 200, 188], shells: [pp.ground] }, { name: 'Buildings', color: [235, 232, 225], shells: pp.buildings },
    { name: 'Water', color: [110, 160, 190], shells: pp.water.length ? [pp.water] : [] }, { name: 'Green', color: [150, 172, 120], shells: pp.green.length ? [pp.green] : [] },
    { name: 'Woods', color: [104, 138, 88], shells: pp.woods.length ? [pp.woods] : [] }, { name: 'Trees', color: [92, 128, 78], shells: pp.trees },
    { name: 'Frame', color: [196, 170, 120], shells: pp.frame.length ? [pp.frame] : [] }, { name: 'Lettering', color: [40, 38, 34], shells: pp.text }];
}
export function print3mf(scale, o = printOpts()) {
  const pp = printParts(scale || o.scale, o);
  return ATExport.write3mf(printBodies(pp), { title: `${M.site.name || 'Site'} 1:${Math.round(pp.scale)}` });
}
// The size of the print and what to look out for, by the download button (without building the meshes).
export function printNote() {
  const el = $('printNote'); if (!el) return;
  $('xFrameOpts').hidden = !$('xFrame').checked;
  if ($('xFrame').checked && !PFONT && !pfontWait && !pfontFail) printFont().then(printNote, () => printNote());
  if (!M) { el.textContent = ''; return; }
  const o = printOpts(), mm = 1000 / o.scale, [W, D] = spans(M.half).map(v => v * mm), FL = frameLayout(W, o), top = Math.max((M.T.max - M.T.min) * o.vx, M.buildings.reduce((a, b) => Math.max(a, (b.z0 - M.T.min) * o.vx + b.z1 - b.z0), 0)) * mm + 0.6 + o.base;
  const small = o.trees ? M.trees.filter(t => 2 * t.r * mm < TREE_MIN).length : 0;
  const X = W + (o.frame ? 2 * FL.fw : 0), Y = D + (o.frame ? FL.ft + FL.fs : 0), n = v => v.toLocaleString('en-US'), warn = [];
  if (Math.max(X, Y) > 256) warn.push('Most printers hold 256 mm. Choose a smaller scale.'); else if (top > 256) warn.push('It is taller than most printers can print.');
  if (small && small === M.trees.length) warn.push('The trees are too small to print at this scale.');
  if (o.frame && FL.cut) warn.push('Your text on the frame is too long.');
  document.querySelector('[data-for="xStl"][type=number]').placeholder = o.fit ? Math.round(o.scale) : '';
  result('printNote', { nums: [[`${Math.round(X)} × ${Math.round(Y)} × ${Math.round(top)} mm`, 'size'], ['1:' + Math.round(o.scale), 'scale']], warn });
  SMALL = small === M.trees.length ? 0 : small;
  const fn = $('frameNote');
  if (fn) fn.textContent = !o.frame ? '' : !PFONT ? (pfontWait ? 'The letters of the frame are loading.' : 'The letters of the frame could not be loaded, so the frame has no lettering. Turn the frame off and on again to try once more.')
    : FL.cut ? `Your text is longer than the frame holds at this size: about ${FL.fits} characters fit on two lines, and the words after them are left out.`
    : `At this size about ${FL.fits} characters fit on two lines${o.frameText ? `; your text has ${o.frameText.length}` : ''}.`;
}
let SMALL = 0;   // trees too small for the scale, when others are printed
const ONE = [214, 210, 202];   // the print in one material
ABOUT.print = () => [$('printPrevNote').textContent, SMALL ? `${SMALL.toLocaleString('en-US')} trees are too small to print at this scale and are left out.` : '',
  'The model is a closed solid in millimetres, ready for the program of your printer.', 'Each building is a solid of its own that reaches a little into the ground.', 'Roads are shallow grooves. Roads narrower than 0.4 mm are left out.', 'With several materials, water, green areas, woods, trees and the frame are separate parts, so that each can have its own colour.'];
// Print preview: in the 3D view in place of the model, in the colours of the .3mf, or in one colour for one material.
export function modelShow() { return { ground: true, base: true, buildings: $('sBuild').checked, trees: $('sTrees').checked, labels: $('sLabels').checked, sea: true, paths: $('sPaths').checked, frame: $('sGrid').checked }; }
export function dropPrintPreview() { if (parts.print) { world.remove(parts.print); disposeGroup(parts.print); parts.print = null; } }
document.querySelector('[data-fmt="print"]').addEventListener('click', () => setTimeout(() => { if ($('xPreview').checked) printPreview(); }));
export async function printPreview() {
  if (!M) return;
  if ($('xPreview').checked && $('xFrame').checked && !PFONT) await printFont().catch(() => {});
  const on = $('xPreview').checked;
  dropPrintPreview(); $('printPrevNote').hidden = !on;
  if (on && $('lExplode').checked) { $('lExplode').checked = false; explode(); }
  Object.entries(modelShow()).forEach(([k, v]) => { if (parts[k]) parts[k].visible = on ? false : v; });
  if (on) {
    // Letters cut into the frame are shown open, so the cut can be seen; the .3mf fills them with the lettering body.
    const o = { ...printOpts(), stl: oneColour() }, pp = printParts(o.scale, o), gr = new THREE.Group(), cutIn = o.frame && o.letters === 'engraved', bodies = printBodies(pp).filter(b => b.shells.length && !(cutIn && b.name === 'Lettering'));
    bodies.forEach(b => {
      let n = 0; b.shells.forEach(s => { n += s.length; });
      const a = new Float32Array(n * 9); let q = 0;
      b.shells.forEach(s => s.forEach(t => t.forEach(p => { a[q++] = p[0]; a[q++] = p[1]; a[q++] = p[2]; })));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(`rgb(${(o.stl ? ONE : b.color).join(',')})`), roughness: 1 })); m.castShadow = m.receiveShadow = true; gr.add(m);
    });
    // Millimetres back to the metres of the view: the print's ground meets the model's ground.
    gr.scale.setScalar(1 / pp.mm); gr.position.z = (M.T.min - M.zRef) * VX() - 0.6 / pp.mm;
    parts.print = gr; world.add(gr);
    const f = v => Math.round(v).toLocaleString('en-US'), names = bodies.map(b => b.name.toLowerCase());
    $('printPrevNote').textContent = `The view shows the print as it will be written: ${f(pp.size[0])} × ${f(pp.size[1])} × ${f(pp.size[2])} mm at 1:${f(pp.scale)}, with ${f(new Set(M.buildings.map(b => b.grp || b)).size)} buildings`
      + `${pp.trees.length ? ` and ${f(M.trees.length - pp.treesLeft)} trees` : ''}.${o.stl ? '' : ` Its parts are ${names.join(', ')}.`}${pp.treesLeft && o.trees ? ` ${f(pp.treesLeft)} trees are left out because they are too small to print at this scale, stand in water, or are more than a print can hold.` : ''}${cutIn && !o.stl && pp.text.length ? ' The letters cut into the frame are shown open here. In the .3mf a dark body fills them.' : ''}`;
  }
  requestRender();
}
let prevT = null; const prevLater = () => { if (!$('xPreview').checked) return; clearTimeout(prevT); prevT = setTimeout(() => { if ($('xPreview').checked) printPreview(); }, 150); };
$('xPreview').addEventListener('change', printPreview);
$('xFrame').addEventListener('change', () => { pfontFail = false; });   // turned on again: try the letters once more
const PRINT_IN = ['xStl', 'xVx', 'xBase', 'xFrame', 'xWaterIn', 'xHatch', 'xTree', 'xFrameText', 'xFrameScale', 'xFrameNorth', 'xLetters'];
PRINT_IN.forEach(id => $(id).addEventListener('change', prevLater));
PRINT_IN.forEach(id => $(id).addEventListener('change', printNote));
$('xFrameText').addEventListener('input', printNote);
