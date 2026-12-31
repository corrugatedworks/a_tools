// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools laser files: plate sheets as vector layers (Cut, Score, Numbers) and writers for SVG, DXF, LightBurn
// (.lbrn2) and a vector PDF for Trotec / Epilog print drivers. Numbers are drawn with a single-stroke font, so they
// engrave as lines and need no font on the laser computer.
// Sheets come from ATExport.pack: [{ items: [{ p: piece, dx, dy }], over }]; a piece is
//   { outer, holes, score: [rings], lines: [open polylines], cut: [rings], label, labelAt, nums: [{ text, at, h }], kind }
// in millimetres, y up. kind (also on a ring of score or cut, as a property of the list) is the name of a group, such as
// MOSQUES, whose lines get their own layers in the DXF. A sheet may hold notes: [{ x, y, w, h, text }], rectangles with a
// name around such a group, which are never cut.
(function () {
// ---------- Single-stroke font (4 × 6 units, baseline 0) ----------
const G = {
  0: [[[0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0], [0, 1]], [[0, 1], [4, 5]]],
  1: [[[1, 5], [2, 6], [2, 0]], [[1, 0], [3, 0]]],
  2: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]],
  3: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]], [[1.5, 3], [3, 3]]],
  4: [[[3, 0], [3, 6], [0, 2], [4, 2]]],
  5: [[[4, 6], [0, 6], [0, 3.5], [3, 3.5], [4, 2.5], [4, 1], [3, 0], [0, 0]]],
  6: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.5], [3, 3.5], [0, 3.5]]],
  7: [[[0, 6], [4, 6], [1.5, 0]]],
  8: [[[1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3]]],
  9: [[[4, 2.5], [1, 2.5], [0, 3.5], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  a: [[[0.5, 4], [3, 4], [4, 3], [4, 0]], [[4, 2.3], [1, 2.3], [0, 1.5], [0, 0.8], [0.8, 0], [4, 0]]],
  b: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 3], [3, 4], [0, 4]]],
  c: [[[4, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  d: [[[4, 6], [4, 0], [1, 0], [0, 1], [0, 3], [1, 4], [4, 4]]],
  e: [[[0, 2], [4, 2], [4, 3], [3, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  f: [[[1.5, 0], [1.5, 5], [2.5, 6], [4, 6]], [[0, 4], [3.5, 4]]],
  g: [[[4, 4], [4, -1], [3, -2], [0.5, -2]], [[4, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  h: [[[0, 6], [0, 0]], [[0, 4], [3, 4], [4, 3], [4, 0]]],
  i: [[[2, 0], [2, 4]], [[2, 5.4], [2, 6]]],
  j: [[[3, 4], [3, -1], [2, -2], [0.5, -2]], [[3, 5.4], [3, 6]]],
  k: [[[0, 6], [0, 0]], [[4, 4], [0, 1.5]], [[1.3, 2.3], [4, 0]]],
  l: [[[1.5, 6], [1.5, 1], [2.5, 0], [3.5, 0]]],
  m: [[[0, 0], [0, 4], [1.5, 4], [2, 3.5], [2, 0]], [[2, 3.5], [2.5, 4], [3.5, 4], [4, 3.5], [4, 0]]],
  n: [[[0, 0], [0, 4], [3, 4], [4, 3], [4, 0]]],
  o: [[[1, 0], [0, 1], [0, 3], [1, 4], [3, 4], [4, 3], [4, 1], [3, 0], [1, 0]]],
  p: [[[0, -2], [0, 4], [3, 4], [4, 3], [4, 1], [3, 0], [0, 0]]],
  q: [[[4, -2], [4, 4], [1, 4], [0, 3], [0, 1], [1, 0], [4, 0]]],
  r: [[[0, 0], [0, 4]], [[0, 2.5], [1.5, 4], [4, 4]]],
  s: [[[4, 4], [1, 4], [0, 3.2], [1, 2.2], [3, 1.8], [4, 0.8], [3, 0], [0, 0]]],
  t: [[[1.5, 6], [1.5, 1], [2.5, 0], [4, 0]], [[0, 4], [3.5, 4]]],
  u: [[[0, 4], [0, 1], [1, 0], [4, 0], [4, 4]]],
  v: [[[0, 4], [2, 0], [4, 4]]],
  w: [[[0, 4], [1, 0], [2, 2.5], [3, 0], [4, 4]]],
  x: [[[0, 4], [4, 0]], [[0, 0], [4, 4]]],
  y: [[[0, 4], [2, 0]], [[4, 4], [1, -2]]],
  z: [[[0, 4], [4, 4], [0, 0], [4, 0]]],
  '.': [[[1.8, 0], [2.2, 0], [2.2, 0.4], [1.8, 0.4], [1.8, 0]]],
  '-': [[[0.5, 3], [3.5, 3]]],
  ' ': [],
  ':': [[[2, 0.6], [2, 1.2]], [[2, 3.2], [2, 3.8]]],
  ',': [[[2.2, 0.6], [1.4, -1]]],
  '·': [[[2, 2.8], [2, 3.4]]],
  '×': [[[0.8, 1], [3.2, 3.4]], [[0.8, 3.4], [3.2, 1]]],
  '/': [[[0, 0], [4, 6]]],
  '(': [[[3, 6.5], [1.5, 5], [1.5, 1], [3, -0.5]]],
  ')': [[[1, 6.5], [2.5, 5], [2.5, 1], [1, -0.5]]],
  '+': [[[2, 1], [2, 5]], [[0, 3], [4, 3]]],
  'ş': [[[4, 4], [1, 4], [0, 3.2], [1, 2.2], [3, 1.8], [4, 0.8], [3, 0], [0, 0]], [[2, 0], [2, -0.8], [1.2, -1.6]]],
  "'": [[[2, 6], [2, 4.6]]],
  '&': [[[4, 0], [0.8, 4.6], [1.2, 5.8], [2.2, 6], [2.8, 5.2], [2.4, 4.2], [0.4, 2.4], [0, 1.2], [1, 0], [2.4, 0], [4, 2.2]]],
  A: [[[0, 0], [2, 6], [4, 0]], [[0.7, 2], [3.3, 2]]],
  B: [[[0, 3.2], [3, 3.2], [4, 2.4], [4, 0.9], [3, 0], [0, 0], [0, 6], [2.7, 6], [3.6, 5.2], [3.6, 4], [2.7, 3.2]]],
  D: [[[0, 0], [0, 6], [2.5, 6], [4, 4.5], [4, 1.5], [2.5, 0], [0, 0]]],
  E: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3.2], [3, 3.2]]],
  F: [[[4, 6], [0, 6], [0, 0]], [[0, 3.2], [3, 3.2]]],
  G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.8], [2.4, 2.8]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3.2], [4, 3.2]]],
  I: [[[2, 0], [2, 6]]],
  J: [[[3.5, 6], [3.5, 1], [2.5, 0], [1, 0], [0, 1]]],
  K: [[[0, 0], [0, 6]], [[4, 6], [0, 2.4]], [[1.4, 3.7], [4, 0]]],
  L: [[[0, 6], [0, 0], [4, 0]]],
  M: [[[0, 0], [0, 6], [2, 2.6], [4, 6], [4, 0]]],
  N: [[[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
  P: [[[0, 0], [0, 6], [3, 6], [4, 5.2], [4, 3.6], [3, 2.8], [0, 2.8]]],
  Q: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]], [[2.6, 1.6], [4.2, -0.4]]],
  R: [[[0, 0], [0, 6], [3, 6], [4, 5.2], [4, 3.8], [3, 3], [0, 3]], [[2, 3], [4, 0]]],
  S: [[[4, 5.2], [3, 6], [1, 6], [0, 5.2], [0, 4], [1, 3.2], [3, 2.8], [4, 2], [4, 0.8], [3, 0], [1, 0], [0, 0.8]]],
  T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]],
  V: [[[0, 6], [2, 0], [4, 6]]],
  W: [[[0, 6], [0.8, 0], [2, 4], [3.2, 0], [4, 6]]],
  X: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]],
  Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  Z: [[[0, 6], [4, 6], [0, 0], [4, 0]]],
  'U': [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
  'C': [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  '©': [[[1, 0.4], [3, 0.4], [4.4, 1.8], [4.4, 4.2], [3, 5.6], [1, 5.6], [-0.4, 4.2], [-0.4, 1.8], [1, 0.4]], [[3, 3.9], [2.5, 4.3], [1.5, 4.3], [1, 3.8], [1, 2.2], [1.5, 1.7], [2.5, 1.7], [3, 2.1]]],
};
// A letter the font has: itself, or the letter without its accent (ö → o, É → E, ı → i; ş is drawn), or its small letter.
const fold = c => { if (G[c]) return c; const d = c === 'ı' ? 'i' : c === '’' ? "'" : c === '–' ? '-' : c.normalize('NFD')[0]; return G[d] ? d : d.toLowerCase(); };
// Can the font write this text? Not when more than a letter in five is missing (other alphabets).
const canWrite = t => { const l = [...String(t)]; return l.length > 0 && l.filter(c => G[fold(c)]).length >= l.length * 0.8; };
// Polylines of a text of cap height h (digit height), anchored at x, y: align 'middle' centres it on (x, y). a: turned
// by a radians about x, y.
function strokeText(text, x, y, h, align = 'middle', a = 0) {
  const s = h / 6, adv = 5.2 * s, chars = [...String(text)].map(fold).filter(c => G[c]);
  const w = chars.length * adv - 1.2 * s, x0 = align === 'middle' ? -w / 2 : 0, y0 = align === 'middle' ? -h / 2 : 0, out = [], c = Math.cos(a), sn = Math.sin(a);
  chars.forEach((ch, k) => G[ch].forEach(st => out.push(st.map(([u, v]) => { const px = x0 + k * adv + u * s, py = y0 + v * s; return [x + px * c - py * sn, y + px * sn + py * c]; }))));
  return out;
}
// The cap height at which a text fits a round room of radius d (its box's corners inside), at most max.
function fitH(text, d, max = 1.6) { const n = [...String(text)].length, k = 0.8667 * n - 0.2; return Math.min(max, 0.85 * d / Math.sqrt(k * k / 4 + 0.25)); }
// The point of a piece with the most room around it: { at, d } (d: distance to the nearest edge), by a grid search
// refined twice around the best point. Holes count as edges.
function roomPoint(outer, holes = []) {
  const rings = [outer, ...holes], xs = outer.map(q => q[0]), ys = outer.map(q => q[1]);
  const dist = (x, y) => { let m = Infinity; rings.forEach(r => { for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0; m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } }); return m; };
  const ok = (x, y) => inside([x, y], outer) && !holes.some(h => inside([x, y], h));
  let best = null, cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, sx = (Math.max(...xs) - Math.min(...xs)) / 2, sy = (Math.max(...ys) - Math.min(...ys)) / 2;
  for (let round = 0; round < 3; round++) {
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const x = cx + sx * i / 4, y = cy + sy * j / 4; if (!ok(x, y)) continue; const d = dist(x, y); if (!best || d > best.d) best = { at: [x, y], d }; }
    if (!best) break;
    [cx, cy] = best.at; sx /= 3; sy /= 3;
  }
  return best || { at: labelPoint(outer, holes, 0.5), d: 0 };
}

// ---------- Plate geometry (Clipper) ----------
// Regions are [{ outer, holes }] with open rings (outer anticlockwise, holes clockwise) in metres. Clipper works on
// whole numbers: millimetres here. Its paths read even-odd for regions and non-zero for its own results.
const CL = () => { const C = (typeof window !== 'undefined' && window.ClipperLib) || globalThis.ClipperLib; return !C || C.quick ? C : quicken(C); };
// Clipper 6.4.2 keeps its starting points and its heights in linked lists that it walks for every new one, and goes over
// all the edges in sight several times at every height. On a whole site that is most of the time the plates take. These
// methods do the same steps in the same order, so the results are the same to the last digit; only the bookkeeping is
// another: the starting points are sorted once, the heights are in a heap, and edges that go on are passed over quickly.
function quicken(C) {
  const B = C.ClipperBase.prototype, P = C.Clipper.prototype, round = C.Clipper.Round, slow = P.ProcessEdgesAtTopOfScanbeam;
  if (C.use_xyz || !B.InsertScanbeam || !P.BuildIntersectList || !slow) { C.quick = true; return C; }
  // The two are methods of the base class; Clipper has copies of them.
  const set = (name, f) => { B[name] = f; if (P[name]) P[name] = f; };
  set('InsertLocalMinima', function (lm) { (this.lms || (this.lms = [])).push(lm); this.m_MinimaList = lm; });
  set('DisposeLocalMinimaList', function () { this.lms = []; this.m_MinimaList = null; this.m_CurrentLM = null; });
  const reset = B.Reset;
  set('Reset', function () {
    // Highest Y first; of two at the same Y the one that came later.
    const l = (this.lms || []).slice().reverse().sort((a, b) => b.Y - a.Y); l.forEach((m, i) => { m.Next = l[i + 1] || null; });
    this.m_MinimaList = l[0] || null; this.beams = []; reset.call(this);
  });
  set('InsertScanbeam', function (y) {   // a heap with the highest Y on top; the same Y twice is dropped on the way out
    const h = this.beams; let i = h.length; while (i > 0) { const j = (i - 1) >> 1, v = h[j]; if (v >= y) { if (v === y) return; break; } i = j; }
    i = h.length; h.push(y); while (i > 0) { const j = (i - 1) >> 1; if (h[j] >= y) break; h[i] = h[j]; i = j; } h[i] = y;
  });
  set('PopScanbeam', function (Y) {
    const h = this.beams; if (!h.length) { Y.v = 0; return false; }
    const top = h[0]; Y.v = top;
    do { const y = h.pop(), n = h.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && h[c + 1] > h[c]) c++; if (h[c] <= y) break; h[i] = h[c]; i = c; } h[i] = y; } } while (h.length && h[0] === top);
    return true;
  });
  const topX = (e, y) => (y === e.Top.Y ? e.Top.X : e.Bot.X + round(e.Dx * (y - e.Bot.Y)));
  P.BuildIntersectList = function (topY) {
    let e = this.m_ActiveEdges, prev = null, sorted = true; if (e === null) return;
    this.m_SortedEdges = e;
    while (e !== null) {
      const x = topX(e, topY); e.PrevInSEL = e.PrevInAEL; e.NextInSEL = e.NextInAEL; e.Curr.X = x;
      if (prev !== null && prev.Curr.X > x) sorted = false; prev = e; e = e.NextInAEL;
    }
    if (sorted) { if (prev.PrevInSEL !== null) prev.PrevInSEL.NextInSEL = null; this.m_SortedEdges = null; return; }
    let moved = true;
    while (moved && this.m_SortedEdges !== null) {
      moved = false; e = this.m_SortedEdges;
      while (e.NextInSEL !== null) {
        const n = e.NextInSEL;
        if (e.Curr.X > n.Curr.X) {
          const node = new C.IntersectNode(), pt = node.Pt; this.IntersectPoint(e, n, pt);
          if (pt.Y < topY) { pt.X = topX(e, topY); pt.Y = topY; }
          node.Edge1 = e; node.Edge2 = n; this.m_IntersectList.push(node); this.SwapPositionsInSEL(e, n); moved = true;
        } else e = n;
      }
      if (e.PrevInSEL !== null) e.PrevInSEL.NextInSEL = null; else break;
    }
    this.m_SortedEdges = null;
  };
  const flat = e => C.ClipperBase.IsHorizontal(e);
  P.ProcessEdgesAtTopOfScanbeam = function (topY) {
    if (this.StrictlySimple) return slow.call(this, topY);
    let e = this.m_ActiveEdges, left = 0;   // left: the edges that the second round has to find
    while (e !== null) {
      if (e.Top.Y !== topY) { e.Curr.Y = topY; e = e.NextInAEL; continue; }   // it goes on; its X is set already (BuildIntersectList)
      let end = this.IsMaxima(e, topY); if (end) { const pair = this.GetMaximaPairEx(e); end = pair === null || !flat(pair); }
      if (end) { const p = e.PrevInAEL; this.DoMaxima(e); e = p === null ? this.m_ActiveEdges : p.NextInAEL; continue; }
      if (this.IsIntermediate(e, topY) && flat(e.NextInLML)) { e = this.UpdateEdgeIntoAEL(e); if (e.OutIdx >= 0) this.AddOutPt(e, e.Bot); this.AddEdgeToSEL(e); } else { e.Curr.X = topX(e, topY); e.Curr.Y = topY; left++; }
      e = e.NextInAEL;
    }
    if (this.m_SortedEdges !== null) { left = Infinity; this.ProcessHorizontals(); }   // a flat edge may leave others behind
    this.m_Maxima = null;
    for (e = this.m_ActiveEdges; left > 0 && e !== null; e = e.NextInAEL) {
      if (e.Top.Y !== topY || !this.IsIntermediate(e, topY)) continue; left--;
      const op = e.OutIdx >= 0 ? this.AddOutPt(e, e.Top) : null; e = this.UpdateEdgeIntoAEL(e);
      const p = e.PrevInAEL, n = e.NextInAEL, joins = o => o !== null && o.Curr.X === e.Bot.X && o.Curr.Y === e.Bot.Y && op !== null && o.OutIdx >= 0 && o.Curr.Y === o.Top.Y && C.ClipperBase.SlopesEqual5(e.Curr, e.Top, o.Curr, o.Top, this.m_UseFullRange) && e.WindDelta !== 0 && o.WindDelta !== 0;
      if (joins(p)) this.AddJoin(op, this.AddOutPt(p, e.Bot), e.Top); else if (joins(n)) this.AddJoin(op, this.AddOutPt(n, e.Bot), e.Top);
    }
  };
  C.quick = true; return C;
}
const SC = 1000;
const ringArea = r => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const unclose = r => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r);
const orient = (r, sg) => (Math.sign(ringArea(r)) === sg ? r : r.slice().reverse());
const toPath = r => unclose(r).map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) }));
const fromPath = p => p.map(q => [q.X / SC, q.Y / SC]);
const regPaths = regions => regions.flatMap(g => [orient(g.outer, 1), ...g.holes.map(h => orient(h, -1))]).map(toPath);
// subject (regions, even-odd) minus / plus clip (paths, non-zero) → regions, or paths with asPaths.
function clipOp(type, subj, clip, { subjFill = 'even', asPaths = false } = {}) {
  const C = CL(), c = new C.Clipper(), F = f => (f === 'even' ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero);
  c.AddPaths(subj, C.PolyType.ptSubject, true); if (clip.length) c.AddPaths(clip, C.PolyType.ptClip, true);
  const ct = { diff: C.ClipType.ctDifference, union: C.ClipType.ctUnion, inter: C.ClipType.ctIntersection }[type];
  if (asPaths) { const out = []; c.Execute(ct, out, F(subjFill), C.PolyFillType.pftNonZero); return out; }
  const tree = new C.PolyTree(); c.Execute(ct, tree, F(subjFill), C.PolyFillType.pftNonZero);
  const res = [], walk = node => node.Childs().forEach(o => {
    const g = { outer: orient(fromPath(o.Contour()), 1), holes: [] };
    o.Childs().forEach(h => { g.holes.push(orient(fromPath(h.Contour()), -1)); walk(h); });
    if (g.outer.length >= 3) res.push(g);
  });
  walk(tree); return res;
}
// Offset paths by d metres (rings closed: true grow or shrink as polygons; lines get a band on both sides, with round
// ends: square ones left a wedge where two streets meet at an angle and where one leaves the square at a slant). sharp: corners stay corners.
function offset(paths, d, kind, sharp = false) {
  const C = CL(), co = new C.ClipperOffset(2, 0.05 * SC), out = [];
  co.AddPaths(paths, sharp ? C.JoinType.jtMiter : C.JoinType.jtRound, { line: C.EndType.etOpenRound, band: C.EndType.etClosedLine, polygon: C.EndType.etClosedPolygon }[kind]);
  co.Execute(out, d * SC); return out;
}
// Strips along lines: [{ pts, hw, closed }] (hw: half width; closed: a band on both sides of a ring) → paths. A line that
// ends where it starts (a roundabout, a loop road) is a ring: toPath drops its last point, and as an open line it would
// lose the segment that closes it.
function strips(lines) {
  const by = new Map(), out = [];
  lines.forEach(l => { const ring = l.closed || (l.pts.length > 3 && unclose(l.pts) !== l.pts), k = l.hw + (ring ? 'c' : 'o'); if (!by.has(k)) by.set(k, { hw: l.hw, closed: ring, paths: [] }); by.get(k).paths.push(toPath(l.pts)); });
  by.forEach(g => out.push(...offset(g.paths, g.hw, g.closed ? 'band' : 'line')));
  return out.length ? clipOp('union', out, [], { subjFill: 'nonzero', asPaths: true }) : [];
}
// Streets one plate down: on every plate above the base, the street strips that the next plate does not cover are cut
// away up to the next plate's contour, so each street lies on the plate below, its road bed. regions: one list per
// plate (0 = the base square); roads: paths from strips. The base keeps its streets (they are scored there).
function lowerRoads(regions, roads) {
  if (!roads.length) return regions;
  return regions.map((rg, k) => {
    if (k === 0 || !rg.length) return rg;
    const next = regions[k + 1] || [], cut = next.length ? clipOp('diff', roads, regPaths(next), { subjFill: 'nonzero', asPaths: true }) : roads;
    return cut.length ? clipOp('diff', regPaths(rg), cut) : rg;
  });
}
// The parts of regions a that lie inside regions b (both [{ outer, holes }]).
const intersect = (a, b) => (a.length && b.length ? clipOp('inter', regPaths(a), regPaths(b)) : []);
// ---------- Contours and buildings: no cut line through a building, none closer than gap to another ----------
// Works on Clipper paths (outer rings positive, holes negative).
const U = (a, b = []) => (a.length || b.length ? clipOp('union', a, b, { subjFill: 'nonzero', asPaths: true }) : []);
const D = (a, b) => (a.length && b.length ? clipOp('diff', a, b, { subjFill: 'nonzero', asPaths: true }) : a);
const I = (a, b) => (a.length && b.length ? clipOp('inter', a, b, { subjFill: 'nonzero', asPaths: true }) : []);
const grow = (p, d) => (p.length ? offset(p, d, 'polygon', true) : []);
const areaP = p => p.reduce((s, q) => s + CL().Clipper.Area(q), 0) / SC / SC;
const boxP = ps => { const b = [Infinity, Infinity, -Infinity, -Infinity]; ps.forEach(p => p.forEach(q => { if (q.X < b[0]) b[0] = q.X; if (q.Y < b[1]) b[1] = q.Y; if (q.X > b[2]) b[2] = q.X; if (q.Y > b[3]) b[3] = q.Y; })); return b; };
const meet = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const rectP = (x0, y0, x1, y1) => [[{ X: x0, Y: y0 }, { X: x1, Y: y0 }, { X: x1, Y: y1 }, { X: x0, Y: y1 }]];
// The parts of a shape at least 2r wide (corners stay sharp), and the shape with the gaps narrower than 2r filled.
const wide = (p, r) => I(p, grow(grow(p, -r), r * 1.002));
const filled = (p, r) => U(p, grow(grow(p, r), -r * 1.002));
const pieces = (p, min) => p.filter(q => CL().Clipper.Area(q) / SC / SC > min).length;
// Hairline slits and spikes left where two shapes share an edge.
const clean = (p, e) => grow(grow(grow(p, -e), 2 * e), -e);
// Does the outline turn back on itself somewhere (a spike without width)?
const spiky = ps => ps.some(p => p.some((b, i) => { const a = p[(i || p.length) - 1], c = p[(i + 1) % p.length], ux = b.X - a.X, uy = b.Y - a.Y, vx = c.X - b.X, vy = c.Y - b.Y; return ux * vx + uy * vy < -0.99 * Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)); }));
// The places where the outline of a shape comes nearer than gap to itself or to another of its outlines, but for the two
// sides of one corner: [{ X, Y, d }], the middle between the two lines and their distance (whole numbers). at: boxes; only
// the outline in or beside them is looked at.
function narrows(paths, gap, at = null) {
  const G = gap * SC * 0.98, CS = G * 1.4, grid = new Map(), out = [], key = (i, j) => i * 1000003 + j, near = at && at.map(b => [b[0] - G, b[1] - G, b[2] + G, b[3] + G]);
  const N = paths.reduce((s, p) => s + p.length, 0), ax = new Float64Array(N), ay = new Float64Array(N), vx = new Float64Array(N), vy = new Float64Array(N), len = new Float64Array(N), pos = new Float64Array(N), ring = new Int32Array(N), per = [], look = [];
  let n = 0;
  paths.forEach((p, r) => { let s = 0; for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], dx = b.X - a.X, dy = b.Y - a.Y, l = Math.sqrt(dx * dx + dy * dy); if (!l) continue;
    const x0 = Math.min(a.X, b.X), x1 = Math.max(a.X, b.X), y0 = Math.min(a.Y, b.Y), y1 = Math.max(a.Y, b.Y);
    ax[n] = a.X; ay[n] = a.Y; vx[n] = dx; vy[n] = dy; len[n] = l; pos[n] = s; ring[n] = r; s += l;
    const on = !near || near.some(q => x0 <= q[2] && x1 >= q[0] && y0 <= q[3] && y1 >= q[1]); if (on) look.push(n);
    if (!near || near.some(q => x0 - G <= q[2] && x1 + G >= q[0] && y0 - G <= q[3] && y1 + G >= q[1])) for (let i = Math.floor((x0 - G) / CS); i <= Math.floor((x1 + G) / CS); i++) for (let j = Math.floor((y0 - G) / CS); j <= Math.floor((y1 + G) / CS); j++) { const c = grid.get(key(i, j)); if (c) c.push(n); else grid.set(key(i, j), [n]); }
    n++;
  } per[r] = s; });
  const G2 = G * G;
  for (const g of look) { const m = Math.max(1, Math.ceil(len[g] / (G / 5))); for (let q = 0; q < m; q++) {
    const t = q / m, x = ax[g] + vx[g] * t, y = ay[g] + vy[g] * t; if (near && !near.some(b => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3])) continue;
    const c = grid.get(key(Math.floor(x / CS), Math.floor(y / CS))); if (!c) continue;
    const s = pos[g] + t * len[g]; let best = G2, bx = 0, by = 0;
    for (let i = 0; i < c.length; i++) {
      const o = c[i]; if (o === g) continue;
      const rx = x - ax[o], ry = y - ay[o], l = len[o]; let u = (rx * vx[o] + ry * vy[o]) / (l * l); u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = rx - u * vx[o], ey = ry - u * vy[o], d2 = ex * ex + ey * ey; if (d2 >= best) continue;
      if (ring[o] === ring[g]) { const w = Math.abs(s - pos[o] - u * l), way = Math.min(w, per[ring[g]] - w); if (way < G || way * way < 16 * d2) continue; }
      best = d2; bx = x - ex / 2; by = y - ey / 2;
    }
    if (best < G2) out.push({ X: bx, Y: by, d: Math.sqrt(best) });
  } }
  return out;
}
// Those places put right: a strip of board at least half of gap wide is widened to gap, a thinner one is cut away, and a
// slit is opened to gap, or filled where a building or the next plate stands beside it. keep: stays board, free: stays
// clear, within: the most the shape may cover. Where neither works, keep gives way: first to soft (the buildings alone,
// so the next plate juts out by a corner), then altogether. Islands and openings too small to handle go.
function widen(X, gap, keep, free, within, soft = []) {
  const disc = q => { const R = gap * SC * 0.505, p = []; for (let i = 0; i < 16; i++) p.push({ X: Math.round(q.X + R / Math.cos(Math.PI / 16) * Math.cos(i * Math.PI / 8)), Y: Math.round(q.Y + R / Math.cos(Math.PI / 16) * Math.sin(i * Math.PI / 8)) }); return p; };
  const big = l => l.filter(p => Math.abs(CL().Clipper.Area(p)) / SC / SC > gap * gap * 0.6);
  if (spiky(X)) X = clean(X, gap * 0.01);
  let at = null;
  for (let round = 0; round < 7; round++) {
    if (round === 3) keep = soft; else if (round === 5) keep = [];
    const bad = narrows(X, gap, at); if (!bad.length) break;
    // Places near each other are put right together.
    const spots = U(bad.filter((q, i) => !i || Math.hypot(q.X - bad[i - 1].X, q.Y - bad[i - 1].Y) > gap * SC * 0.05).map(disc)).filter(p => CL().Clipper.Area(p) > 0), add = [], cut = [], boxes = spots.map(p => boxP([p])), sum = spots.map(() => ({ d: 0, n: 0, board: 0 }));
    const Xb = X.map(p => boxP([p])), inX = q => X.reduce((c, p, i) => (q.X >= Xb[i][0] && q.X <= Xb[i][2] && q.Y >= Xb[i][1] && q.Y <= Xb[i][3] && CL().Clipper.PointInPolygon({ X: Math.round(q.X), Y: Math.round(q.Y) }, p) ? !c : c), false);
    bad.forEach(q => { const i = boxes.findIndex((b, k) => q.X >= b[0] && q.X <= b[2] && q.Y >= b[1] && q.Y <= b[3] && CL().Clipper.PointInPolygon({ X: Math.round(q.X), Y: Math.round(q.Y) }, spots[k])); if (i < 0) return; const s = sum[i]; s.n++; s.d += q.d; if (s.n <= 9 && inX(q)) s.board++; });
    at = boxes;
    const share = K => { const a = spots.map(() => 0); K.forEach(p => { const b = boxP([p]), i = boxes.findIndex((q, k) => meet(q, b) && CL().Clipper.PointInPolygon(p[0], spots[k])); if (i >= 0) a[i] += CL().Clipper.Area(p) / SC / SC; }); return a; };
    const near = (l, e = 0) => l.filter(p => { const b = boxP([p]); return boxes.some(q => meet([q[0] - e, q[1] - e, q[2] + e, q[3] + e], b)); }), kept = share(I(I(spots, near(keep)), X)), taken = share(I(spots, near(free)));
    spots.forEach((p, i) => {
      const s = sum[i], strip = s.board > Math.min(9, s.n) / 2, ok = kept[i] < gap * gap * 0.002, room = taken[i] < gap * gap * 0.002;
      const fill = strip ? s.d / Math.max(1, s.n) > gap * SC * 0.5 && room : !ok && room;
      (round < 2 ? fill || !ok : !ok && room) ? add.push(p) : cut.push(p);
    });
    if (add.length) X = U(X, within ? D(I(add, within), free) : D(add, free));
    if (cut.length) {
      // What the cut leaves too thin goes with it, and so does the thorn at the end of a tapering strip.
      const by = d => U(cut.flatMap(p => { const b = boxP([p]), e = d * gap * SC; return rectP(b[0] - e, b[1] - e, b[2] + e, b[3] + e); })), hold = near(keep, 4 * gap * SC);
      X = D(X, D(cut, hold));
      const part = I(X, by(3)), core = grow(part, -gap * 0.49), thin = [...I(D(part, grow(core, gap * 0.491)), by(1.5)), ...I(D(part, offset(core, gap * 0.495, 'polygon')), grow(U(cut), gap))];
      if (thin.length) X = D(X, D(U(thin), hold));
    }
    if (spiky(X)) X = clean(X, gap * 0.01);
  }
  return big(X);
}
// Where every contour runs around the buildings, and the plate every building stands on, decided as one draws it by hand:
// from the top plate down, a contour that meets a building passes behind it, so the plate has a notch and the building
// sits in it, on a plate below. Only where the notch would break the plate apart, leave a strip thinner than gap or be
// narrower than gap itself does the contour pass in front, and the building then stands on this plate.
//   plates: the contour plates [regions] (0 = the base), blocks: [{ ring, k }] (k: the plate at the height of the
//   building's foot), roads: strip paths cut one plate down, gap: the least distance between two cut lines, half: half
//   the side of the square, area: its outline when it is not a square, holes: the buildings are cut out of the plate they stand on. Metres. →
//   { plates (before the streets), board (after them), seat: [plate of each block], open: per plate [{ outer, holes, of }]
//   (the openings, of: indices of blocks), scored: blocks that got no opening, front: how many contours pass in front }
// Openings nearer than gap to each other become one. An opening nearer than gap to the plate's edge or to a street cut
// joins it as a notch (the building then stands one plate lower), or the edge moves away from it, by the same rule; where
// neither works, and where the notch towards a street does not, the outline is scored instead.
function seatPlates({ plates, blocks, roads = [], gap, half, holes = false, area = null, tell = null }) {
  const r = gap / 2, g2 = gap * gap, h = Math.round(half * SC), S = area ? [toPath(area)] : rectP(-h, -h, h, h), T = Math.round(gap * 8 * SC), M = gap * 4 * SC;
  const B = blocks.map((b, i) => { const p = I(U([toPath(orient(b.ring, 1))]), S); return { i, p, k: b.k, flat: b.flat, area: areaP(p), box: boxP(p), s: -1 }; });
  let todo = B.filter(b => b.area > 0), up = [], front = 0;
  const out = { plates: [], board: [], open: [], seat: B.map(() => 0), scored: [], front: 0 };
  const paths = l => l.flatMap(b => b.p);
  // Buildings of a list that a set of paths touches (by the boxes of the parts in common).
  const touching = (l, X, min = 0) => { const hit = I(paths(l), X).filter(p => Math.abs(CL().Clipper.Area(p)) / SC / SC > min).map(p => boxP([p])); return l.filter(b => hit.some(q => meet(q, b.box))); };
  // May shape p be cut out of the board Y0 (in the window W)? → null, or the crumbs of board to take away with it.
  // split: the board may fall into more pieces, if none is a crumb (a street has cut the plate into blocks already).
  const mayNotch = (Y0, p, W, area, split = false) => {
    const Y = D(Y0, p); let firm = wide(Y, r), crumbs = [], was0 = null; const was = () => was0 || (was0 = wide(Y0, r));
    if (pieces(firm, g2 * 0.6) > 1 && pieces(firm, g2 * 0.6) > pieces(was(), g2 * 0.6)) {   // it would break the plate apart
      if (!split) return null;
      const big = clipOp('union', firm, [], { subjFill: 'nonzero' }).filter(g => areaP([toPath(g.outer)]) > g2 * 5);
      crumbs = D(firm, regPaths(big)); firm = regPaths(big);
    }
    const lost = areaP(Y) - areaP(firm), most = Math.max(g2, area / 2);
    if (lost > most && lost - Math.max(0, areaP(Y0) - areaP(was())) > most) return null;   // too much board left thinner than gap
    const air = D(W, Y); return areaP(I(D(air, wide(air, r)), p)) < g2 * 0.12 ? crumbs : null;   // the notch itself is wide enough
  };
  const windowOf = b => { const x0 = Math.floor((b[0] - M) / T) * T, y0 = Math.floor((b[1] - M) / T) * T, x1 = Math.ceil((b[2] + M) / T) * T, y1 = Math.ceil((b[3] + M) / T) * T; return { key: [x0, y0, x1, y1].join(), box: [x0, y0, x1, y1], p: rectP(x0, y0, x1, y1) }; };
  for (let k = plates.length - 1; k >= 0; k--) {
    let X = U(regPaths(plates[k]), up);
    if (k > 0) X = U(I(filled(wide(X, r), r), S), up);
    const stand = new Set(), away = new Set();
    // Only the buildings within a few gaps of this plate, or of a building that touches it (a long one takes the contour
    // to its far end), matter here.
    const at = touching(todo, X), here = k > 0 ? touching(todo, grow(U(X, paths(at)), gap * 8)) : todo;
    let list = here.length === todo.length ? at : touching(here, X), fronts = [];
    const put = (P, within) => widen(P, gap, U(paths([...stand]), up), paths(here.filter(b => !stand.has(b))), within, paths([...stand]));
    if (k > 0 && !list.length) X = put(X, S);
    for (let round = 0; list.length && round < 4; round++) {
      const cache = new Map(), added = [];
      list.sort((a, b) => b.area - a.area).forEach(b => {
        const W = windowOf(b.box); let Y0 = cache.get(W.key); if (!Y0) cache.set(W.key, Y0 = I(X, W.p));
        const near = l => l.filter(o => o !== b && meet(o.box, W.box));
        Y0 = D(U(Y0, near(added).flatMap(o => o.p)), paths(near([...away])));
        const cov = areaP(I(b.p, Y0)) / b.area;
        if (cov < 0.001) { away.add(b); return; }
        if (cov > 0.995) { stand.add(b); if (cov < 0.99999) added.push({ p: b.p, box: b.box }); return; }
        if (k > 0 && round < 3 && mayNotch(Y0, b.p, W.p, b.area)) { away.add(b); stand.delete(b); return; }
        stand.add(b); away.delete(b); front++;
        const p = D(I(grow(b.p, holes && k >= b.k ? gap * 1.01 : r), S), paths(near(here.filter(o => !stand.has(o)))));
        added.push({ p: U(p, b.p), box: boxP(p) });
      });
      fronts = added.flatMap(o => o.p);
      const free = paths(here.filter(b => !stand.has(b)));
      X = D(U(X, fronts), free);
      if (k > 0) X = put(D(I(filled(U(wide(X, r), up), r), S), free), S);
      list = stand.size ? touching([...stand], D(paths([...stand]), X), g2 * 0.002) : [];
    }
    // Wedged between a notch and a building that has to stand, with no room in front: the contour goes behind these too.
    const settle = (known = null) => { for (let i = 0; k > 0 && i < 8 && stand.size; i++) {   // known: worked out already for the first round
      const l = !i && known || touching([...stand], D(paths([...stand]), X), g2 * 0.002); if (!l.length) return;
      l.forEach(b => stand.delete(b)); X = put(D(X, paths(l)), S);
    } };
    settle(list);
    // The streets, cut one plate down where the next plate does not cover them, but for the parts under a building
    // and those narrower than gap; then the strips thinner than gap beside them go too.
    const streets = P => {
      if (k === 0 || !roads.length) return P;
      const cut = D(D(I(roads, P), up), paths([...stand])); if (!cut.length) return P;
      let b = U(wide(I(filled(D(P, cut), r), P), r), up);
      const bare = () => (stand.size ? touching([...stand], D(paths([...stand]), b), g2 * 0.002) : []);
      for (let i = 0, l = bare(); i < 3; i++) { if (l.length) b = U(b, I(grow(paths(l), i ? gap : r), P)); b = put(b, P); l = bare(); if (!l.length) break; }
      return b;
    };
    let board = streets(X), open = [];
    if (holes) {
      const groups = l => clipOp('union', widen(wide(filled(U(paths(l)), r), r), gap, [], [], null), [], { subjFill: 'nonzero' }).map(g => { const p = [toPath(g.outer)], q = { outer: g.outer, holes: [], p, box: boxP(p), area: areaP(p) }; q.of = l.filter(b => meet(b.box, q.box) && areaP(I(b.p, p)) > b.area / 2); return q; }).filter(g => g.of.length);
      const tight = (p, bd, W) => areaP(D(grow(p, gap * 0.99), W ? I(bd, W.p) : bd)) > g2 * 0.01, cuts = () => [...stand].filter(b => k >= b.k && !b.flat);
      const near = g => { const W = windowOf(g.box); return { W, bd: I(board, W.p) }; };
      // First by the rule of the contours; where only a street is in the way, or there is no room in front either, the
      // notch may part the board.
      for (let pass = 0; pass < 2; pass++) {
        let moved = false;
        groups(cuts()).forEach(g => {
          const { W, bd } = near(g); if (!tight(g.p, bd)) return;
          const mine = paths(g.of), p = D(g.p, U(up, paths([...stand].filter(b => !g.of.includes(b) && meet(b.box, W.box))))), street = k > 0 && !tight(g.p, I(X, W.p));
          const crumbs = k > 0 ? mayNotch(bd, p, W.p, g.area, pass > 0 || street) : null;
          if (crumbs) { const q = D(U([...p, ...mine], crumbs), up); X = D(X, q); board = D(board, q); g.of.forEach(b => stand.delete(b)); moved = true; return; }
          if (pass || k === 0 || street) return;
          front++; moved = true; X = U(X, D(I(grow(g.p, gap * 1.01), S), paths(here.filter(b => !stand.has(b) && meet(b.box, W.box)))));
        });
        if (moved) { if (k > 0) { X = put(D(U(wide(X, r), up), paths(here.filter(b => !stand.has(b)))), S); settle(); } board = streets(X); }
      }
      // What still has no room keeps its outline scored.
      for (let i = 0; i < 2; i++) groups(cuts()).forEach(g => { const { bd } = near(g); if (tight(g.p, bd)) { const bad = i ? g.of : g.of.filter(b => tight(b.p, bd)); (bad.length ? bad : g.of).forEach(b => { b.flat = true; }); } });
      open = groups(cuts());
      const got = new Set(open.flatMap(g => g.of)); cuts().forEach(b => { if (!got.has(b)) out.scored.push(b.i); }); stand.forEach(b => { if (b.flat) out.scored.push(b.i); });
    }
    stand.forEach(b => { b.s = k; out.seat[b.i] = k; });
    todo = todo.filter(b => b.s < 0);
    const reg = p => (p.length ? clipOp('union', p, [], { subjFill: 'nonzero' }) : []);
    out.plates[k] = reg(X); out.board[k] = board === X ? out.plates[k] : reg(board);
    out.open[k] = open.map(g => ({ outer: g.outer, holes: [], of: g.of.map(b => b.i) }));
    up = X; if (tell) tell(1 - k / plates.length);
  }
  out.front = front; return out;
}
// The pieces made on a 3D printer have a flat foot. Each stands on the highest plate that has board under all of it, so
// one plate lower where a street is cut away under it (sink: one more, so that it stands in an opening on flat land too),
// and the plates above that one are cut away under it, fit wider on every side, so it goes down into them. This comes
// after the contours and the streets, which take no notice of these pieces. Strips of board narrower than gap beside such an opening go with it, and so do the crumbs it splits off,
// but nothing under a building (stand: per plate its outlines) or under the plate above.
//   board: the plates, prints: [regions], one list for each piece. Metres.
//   → { board, seat: [plate of each piece] }
function slotPlates({ board, prints, gap, fit = 0, stand = [], area = null, half, sink = false }) {
  const r = gap / 2, h = Math.round(half * SC), S = area ? [toPath(area)] : rectP(-h, -h, h, h), size = p => Math.abs(areaP(p)), G = board.map(regPaths);
  const P = prints.map(g => { const p = U(regPaths(g)), on = I(p, S), a = size(on); let k = board.length - 1; while (k > 0 && !(a > 0 && size(I(on, G[k])) > 0.99 * a)) k--; return { p: fit ? grow(p, fit) : p, on, k: sink && k > 0 ? k - 1 : k }; });
  const out = board.slice(); let up = [];
  for (let k = board.length - 1; k >= 0; k--) {
    const cut = U(P.filter(q => q.k < k).flatMap(q => q.p)); let Y = regPaths(board[k]); const hit = cut.length ? I(cut, Y) : [];
    if (hit.length) {
      const hold = U([...up, ...D(U([...(stand[k] || []).map(q => toPath(orient(q, 1))), ...P.filter(q => q.k === k).flatMap(q => q.on)]), cut)]), near = grow(hit, gap * 1.5), was = clipOp('union', Y, [], { subjFill: 'nonzero' });
      Y = D(Y, cut); Y = D(Y, D(I(D(Y, wide(Y, r)), near), hold));
      const crumb = gap * gap * 5, held = g => size(I(regPaths([g]), hold)) > gap * gap * 0.002, before = g => was.some(w => areaP([toPath(w.outer)]) <= crumb && window.ATTerrain.inside(g.outer[0], w.outer));
      out[k] = clipOp('union', Y, [], { subjFill: 'nonzero' }).filter(g => size(regPaths([g])) > crumb || held(g) || before(g));
    }
    up = regPaths(out[k]);
  }
  return { board: out, seat: P.map(q => q.k) };
}
// Douglas–Peucker for closed rings.
function simplify(r, tol) {
  if (r.length < 8) return r;
  const keep = new Uint8Array(r.length); keep[0] = keep[r.length - 1] = 1;
  const st = [[0, r.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = r[a], [bx, by] = r[b], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((r[i][0] - ax) * dy - (r[i][1] - ay) * dx) / l; if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  const out = r.filter((_, i) => keep[i]); return out.length >= 3 ? out : r;
}
// All the ground plates of a model, from plain data to plain data (metres), so that it runs in a worker too.
// T: { n, half, step, min, z }, the ground; base, stepM, nPl: the height of plate 0, the height of a plate, how many;
// area: the outline of an area that is not the square; sea: 1 where the sea is, seaMode: 'off' ends the plates at the
// shore, 'surface' gives the outline of the sea; fine: detail smaller than this is left out; gap: as in seatPlates;
// beds, cuts: the lines of the streets drawn and of those cut; blocks, holes: as in seatPlates; hollow: { rim, ribs };
// prints, fit, sink: as in slotPlates.
// tell(share done).
function plates({ T, base, stepM, nPl, half, area, sea, seaMode, fine, gap, beds, cuts, blocks, holes, hollow: hs, prints = [], fit = 0, sink = false }, tell = null) {
  const at = window.ATTerrain.plateRegions, say = f => tell && tell(f), thin = rg => rg.map(g => ({ outer: simplify(g.outer, fine), holes: g.holes.map(h => simplify(h, fine)) }));
  const inArea = rg => (area ? intersect(rg, [{ outer: area, holes: [] }]) : rg), regions = [];
  for (let k = 0; k < nPl; k++) { regions.push(k === 0 ? [{ outer: area || [[-half, -half], [half, -half], [half, half], [-half, half]], holes: [] }] : inArea(thin(at(T, base + k * stepM)))); say(0.06 * (k + 1) / nPl); }
  // The sea left out: every plate, the base too, ends at the shore. Kept flat: its outline, for the hatch.
  if (seaMode === 'off') { const land = thin(at(T, 0.5, sea.map(v => 1 - v))); for (let k = 0; k < nPl; k++) regions[k] = intersect(regions[k], land); }
  const water = seaMode === 'surface' ? inArea(at(T, 0.5, sea)) : [];
  let note = '', roads = [], cut = [];
  if (beds) try { roads = strips(beds); cut = strips(cuts); } catch (e) { console.warn(e); roads = []; cut = []; note = 'The streets could not be cut down a plate here, so they are scored.'; }
  const Z = seatPlates({ plates: regions, blocks, roads: cut, gap, half, holes, area, tell: f => say(0.06 + 0.9 * f) });
  let printSeat = [];
  if (prints.length) {
    const stand = regions.map(() => []); blocks.forEach((b, i) => stand[Z.seat[i]].push(b.ring));
    const s = slotPlates({ board: Z.board, prints, gap, fit, stand, area, half, sink }); Z.board = s.board; printSeat = s.seat;
  }
  let final = Z.board;
  // Blocks in building openings stand on the plate below: keep it whole under them.
  if (hs) try { final = hollow(Z.board, hs.rim, Z.open.map(l => l.map(g => g.outer)), hs.ribs, gap); } catch (e) { console.warn(e); }
  say(1); return { regions: final, stacked: Z.board, note, sea: water, roads, seat: Z.seat, printSeat, open: Z.open, front: Z.front, scored: Z.scored.length };
}
// Is the ring nowhere as wide as gap? Its own cut lines then lie nearer than gap to each other, whatever is around it.
const slim = (ring, gap) => !grow([toPath(orient(ring, 1))], -gap / 2).length;
// The courtyards of a building as they can be cut: the wings around and between them stay at least gap wide (a courtyard
// gives way where they are thinner), and a courtyard is at least min wide. One that would lose more than half is left out,
// so the building is solid there. Clockwise rings.
function courtyards(outer, holes, gap, min) {
  const room = grow([toPath(orient(outer, 1))], -gap), done = [];
  return holes.map(h => [toPath(orient(h, 1))]).sort((a, b) => areaP(b) - areaP(a)).flatMap(h => {
    const big = wide(D(I(h, room), grow(done, gap)), min / 2).filter(q => areaP([q]) > 0).sort((a, b) => areaP([b]) - areaP([a]))[0];
    if (!big || areaP([big]) < areaP(h) / 2) return []; done.push(big); return [orient(fromPath(big), -1)];
  });
}
// Regions a without regions b.
const without = (a, b) => (a.length && b.length ? clipOp('diff', regPaths(a), regPaths(b)) : a);
// Water on the plates, for the hatch: for every plate the part of its top that is water and stays in sight, so not under
// the next plate (next: the plates before the hollows), nor in an opening of its own, nor under keepOut (paths: the
// buildings and the street beds). water: regions that may overlap (a lake drawn twice, a river over its lake).
function waterTops(regions, next, water, keepOut = []) {
  const all = water.length ? clipOp('union', regPaths(water), [], { subjFill: 'nonzero', asPaths: true }) : [];
  const open = all.length && keepOut.length ? clipOp('diff', all, keepOut, { asPaths: true }) : all;
  return regions.map((rg, k) => {
    if (!open.length || !rg.length) return [];
    const on = clipOp('inter', open, regPaths(rg)), up = next[k + 1] || [];
    return on.length && up.length ? clipOp('diff', regPaths(on), regPaths(up)) : on;
  });
}
// Outlines that touch or leave a gap under 2 d between them, as one shape: [{ outer, holes }] (metres).
const merge = (rings, d) => asRegions(offset(offset(outlines(rings), d, 'polygon', true), -d, 'polygon', true));
// Rings and strip paths as one list of paths for keepOut.
const outlines = (rings, paths = []) => [...rings.filter(r => r.length >= 3).map(r => toPath(orient(r, 1))), ...paths];
// Strip paths as regions.
const asRegions = paths => (paths.length ? clipOp('union', paths, [], { subjFill: 'nonzero' }) : []);
// Open polylines (mm) cut to the inside of regions [{ outer, holes }] (mm) → open polylines.
function clipLines(lines, regions) {
  if (!lines.length || !regions.length) return [];
  const C = CL(), c = new C.Clipper();
  lines.forEach(l => c.AddPath(l.map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) })), C.PolyType.ptSubject, false));
  c.AddPaths(regPaths(regions), C.PolyType.ptClip, true);
  const tree = new C.PolyTree(); c.Execute(C.ClipType.ctIntersection, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftEvenOdd);
  return C.Clipper.OpenPathsFromPolyTree(tree).map(fromPath).filter(l => l.length > 1);
}
// Hollow plates: the part of a plate more than rim inside the next plate's outline (and its holes) is cut away; the
// rim carries the plate above. keep[k]: rings on plate k (building holes) whose blocks stand on the plate below, which
// stays whole under them and a rim around. ribs { pitch, width }: an opening wider than pitch keeps bars of that width
// across it, so a wide hollow cannot sag or break. The bars lie on one grid for all the plates, pitch apart and through
// the middle of the model, so the ribs of a plate stand on the ribs of the plate below: the opening below holds the one
// above, so it has every bar that crosses it. The base stays whole. gap: parts of an opening narrower than this stay board.
function hollow(regions, rim, keep = [], ribs = null, gap = 0) {
  return regions.map((rg, k) => {
    const next = regions[k + 1];
    if (k === 0 || !next || !next.length || !rg.length) return rg;
    let inner = offset(regPaths(next), -rim, 'polygon');
    const spans = inner;   // the bars follow the openings before the blocks' supports split them, so they are the same on every plate
    const kp = (keep[k + 1] || []).filter(r => r.length >= 3);
    if (kp.length && inner.length) inner = clipOp('diff', inner, offset(kp.map(r => toPath(orient(r, 1))), rim, 'polygon'), { subjFill: 'nonzero', asPaths: true });
    const C = CL(); inner = inner.filter(p => { const a = C.Clipper.Area(p) / SC / SC; return a < 0 || a > rim * rim * 4; });
    if (ribs && inner.length) {
      const bars = [], w = Math.round(ribs.width * SC / 2), P = Math.round(ribs.pitch * SC);
      const box = (x0, y0, x1, y1) => bars.push([{ X: x0, Y: y0 }, { X: x1, Y: y0 }, { X: x1, Y: y1 }, { X: x0, Y: y1 }]);
      spans.filter(p => C.Clipper.Area(p) > 0).forEach(p => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        p.forEach(q => { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); });
        if (x1 - x0 > P) for (let i = Math.ceil((x0 - w) / P); i * P - w <= x1; i++) box(i * P - w, y0 - SC, i * P + w, y1 + SC);
        if (y1 - y0 > P) for (let j = Math.ceil((y0 - w) / P); j * P - w <= y1; j++) box(x0 - SC, j * P - w, x1 + SC, j * P + w);
      });
      // Left over beside a bar: small openings, and slits narrower than half a rib, stay board.
      if (bars.length) inner = clipOp('diff', inner, bars, { subjFill: 'nonzero', asPaths: true }).filter(p => { const a = C.Clipper.Area(p) / SC / SC; return a < 0 || (a > rim * rim && offset([p], -ribs.width / 4, 'polygon').length > 0); });
    }
    if (gap) inner = widen(wide(inner, gap / 2), gap, [], [], inner);
    return inner.some(p => C.Clipper.Area(p) > 0) ? clipOp('diff', regPaths(rg), inner) : rg;
  });
}
// A point inside a piece and outside its holes, close to its longest outer edge (labels stay on the rim of hollow plates).
function labelPoint(outer, holes = [], d = 3) {
  const inPiece = p => inside(p, outer) && !holes.some(h => inside(p, h));
  let best = -1, bi = 0;
  for (let i = 0; i < outer.length; i++) { const a = outer[i], b = outer[(i + 1) % outer.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; bi = i; } }
  const a = outer[bi], b = outer[(bi + 1) % outer.length], dx = (b[0] - a[0]) / best, dy = (b[1] - a[1]) / best;
  for (const t of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const off of [d, d / 2, d * 2, d * 4]) for (const sg of [1, -1]) {
    const p = [a[0] + (b[0] - a[0]) * t - dy * off * sg, a[1] + (b[1] - a[1]) * t + dx * off * sg]; if (inPiece(p)) return p;
  }
  return outer[0];
}
// The angle (radians) that turns a ring onto its minimum-area bounding rectangle, so its sides run along the axes:
// rotating the ring by -angle does it. Convex hull, then each hull edge as the axis (rotating calipers, brute force).
function rectAngle(ring) {
  const P = ring.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), H = [];
  for (const dir of [1, -1]) { const lo = H.length; for (const q of dir > 0 ? P : P.slice().reverse()) { while (H.length >= lo + 2 && cr(H[H.length - 2], H[H.length - 1], q) <= 0) H.pop(); H.push(q); } H.pop(); }
  let best = 0, area = Infinity;
  H.forEach((a, i) => {
    const b = H[(i + 1) % H.length], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(-t), s = Math.sin(-t);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    H.forEach(([x, y]) => { const u = x * c - y * s, v = x * s + y * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); });
    if ((x1 - x0) * (y1 - y0) < area - 1e-9) { area = (x1 - x0) * (y1 - y0); best = t; }
  });
  return best;
}
function inside(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; }
  return c;
}

// Guide (score) lines of a piece, made safe for the laser: every guide becomes an open polyline (a ring starts and ends
// at its first point, so no closing segment is burnt twice), and no two lines ever lie on each other. A cut line wins
// over a guide, also over one that runs beside it nearer than 0.5 mm, and of two guides the first stays: the buildings (rings in piece.score), the outline of the next plate
// (rings in piece.next), then piece.lines in their order. Guides that cross each other stay whole. Nothing is drawn
// outside the piece or over its openings. All of them end up in piece.lines. Millimetres.
function guides(p, eps = 0.12, step = 0.6, beside = 0.5) {
  const CS = 5, key = (i, j) => i * 100003 + j;
  const put = (grid, a, b) => {
    const x0 = Math.min(a[0], b[0]) - beside, x1 = Math.max(a[0], b[0]) + beside, y0 = Math.min(a[1], b[1]) - beside, y1 = Math.max(a[1], b[1]) + beside;
    for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++) for (let j = Math.floor(y0 / CS); j <= Math.floor(y1 / CS); j++) { const g = grid.get(key(i, j)); if (g) g.push([a, b]); else grid.set(key(i, j), [[a, b]]); }
  };
  // Is the point on a line of the grid? With a direction (ux, uy): on one that runs the same way, within some 15°.
  const on = (grid, x, y, eps, ux, uy) => (grid.get(key(Math.floor(x / CS), Math.floor(y / CS))) || []).some(([a, b]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < eps && (ux === undefined || Math.abs(ux * dy - uy * dx) < 0.26 * Math.sqrt(l2));
  });
  const red = new Map(), blue = new Map();
  [p.outer, ...(p.holes || []), ...(p.cut || [])].map(unclose).forEach(r => r.forEach((a, k) => put(red, a, r[(k + 1) % r.length])));
  const ox = p.outer.map(q => q[0]), oy = p.outer.map(q => q[1]), bx0 = Math.min(...ox), bx1 = Math.max(...ox), by0 = Math.min(...oy), by1 = Math.max(...oy);
  const solid = (x, y) => x >= bx0 && x <= bx1 && y >= by0 && y <= by1 && inside([x, y], p.outer) && !(p.holes || []).some(h => inside([x, y], h));
  const ring = r => { const u = unclose(r); return Object.assign([...u, u[0]], r.kind ? { kind: r.kind } : {}); }, out = [];
  [...(p.score || []).map(ring), ...(p.next || []).map(ring), ...(p.lines || [])].forEach(line => {
    const runs = []; let run = [];
    const flush = () => { if (run.length > 1) runs.push(run); run = []; };
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (!l) continue;
      const at = t => [a[0] + dx * t, a[1] + dy * t], free = t => { const [x, y] = at(t); return !on(red, x, y, eps) && !on(red, x, y, beside, dx / l, dy / l) && !on(blue, x, y, eps, dx / l, dy / l) && solid(x, y); };
      // Where a guide meets a line it may not lie on, it ends within a hair of it.
      const edge = (t0, t1) => { for (let q = 0; q < 6; q++) { const m = (t0 + t1) / 2; if (free(m)) t0 = m; else t1 = m; } return t0; };
      const n = Math.max(1, Math.ceil(l / step)); let was = free(0);
      if (!was) flush(); else if (!run.length) run.push(a);
      for (let j = 1; j <= n; j++) {
        const now = free(j / n);
        if (now && !was) run = [at(edge(j / n, (j - 1) / n))];
        if (!now && was) { run.push(at(edge((j - 1) / n, j / n))); flush(); }
        was = now;
      }
      if (was) run.push(b);
    }
    flush();
    runs.filter(r => r.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - r[i - 1][0], q[1] - r[i - 1][1]) : 0), 0) > eps).forEach(r => { if (line.kind) r.kind = line.kind; out.push(r); r.forEach((q, i) => { if (i) put(blue, r[i - 1], q); }); });
  });
  p.next = [];
  p.lines = out; p.score = []; return p;
}

// ---------- Groups of pieces with a name ----------
// The pieces of one landmark laid side by side in a rectangle with its name, as one or more pieces for the packing:
// { outer, holes: [], parts: [{ p, dx, dy }], note: text, variants }. The two variants are a wide and a tall rectangle, so
// nothing is turned and the name stays upright. A group that is larger than a sheet of W × H becomes several.
const NOTE = { pad: 4, h: 3 };   // room between the rectangle and the pieces, height of the letters (mm)
const textW = (t, h) => (0.8667 * [...String(t)].length - 0.2) * h;
function cluster(pieces, text, W, H, gap) {
  const T = window.ATExport, box = r => r.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]), { pad, h } = NOTE, top = h + 2.5;
  const mw = W - 2 * gap - 2 * pad, mh = H - 2 * gap - 2 * pad - top;
  const flat = pieces.map(p => { const b = box(p.outer); if (b[3] - b[1] <= b[2] - b[0]) return { p, b }; const q = T.turnPiece(p, Math.PI / 2); return { p: q, b: box(q.outer) }; }).map(o => ({ ...o, w: o.b[2] - o.b[0], t: o.b[3] - o.b[1] })).sort((a, b) => b.t - a.t || b.w - a.w);
  const large = flat.filter(o => o.w > mw || o.t > mh).map(o => o.p), list = flat.filter(o => o.w <= mw && o.t <= mh), most = Math.max(0, ...list.map(o => o.w));
  if (!list.length) return large;
  // Rows of pieces no wider than wide; a group taller than high goes on in the next one.
  const lay = (items, wide, high) => { const out = []; let g = null, x = 0, y = 0, row = 0;
    items.forEach(o => { if (g && x > 0 && x + o.w > wide) { x = 0; y += row + gap; row = 0; } if (!g || y + o.t > high) { g = { parts: [], w: 0, h: 0, items: [] }; out.push(g); x = y = row = 0; }
      g.parts.push({ p: o.p, dx: pad + x - o.b[0], dy: pad + y - o.b[1] }); g.items.push(o); x += o.w + gap; row = Math.max(row, o.t); g.w = Math.max(g.w, x - gap); g.h = Math.max(g.h, y + row); });
    return out; };
  const made = g => { const w = Math.max(g.w, Math.min(mw, textW(text, h * 0.6))) + 2 * pad, t = g.h + 2 * pad + top; return { outer: [[0, 0], [w, 0], [w, t], [0, t]], holes: [], parts: g.parts, note: text }; };
  const side = Math.sqrt(list.reduce((a, o) => a + (o.w + gap) * (o.t + gap), 0)), clampW = v => Math.min(mw, Math.max(most, v));
  return [...large, ...lay(list, clampW(side * 1.3), Math.min(mh, 250)).map(g => { const a = made(g), other = lay(g.items, clampW(Math.sqrt(g.w * g.h) * 0.7), mh); return { ...a, variants: other.length === 1 ? [a, made(other[0])] : [a] }; })];
}
// The sheets with such groups opened again: their pieces as items of their own, the rectangles as notes.
const ungroup = sheets => sheets.map(s => ({ ...s, items: s.items.flatMap(it => (it.p.parts ? it.p.parts.map(q => ({ p: q.p, dx: it.dx + q.dx, dy: it.dy + q.dy })) : [it])),
  notes: s.items.filter(it => it.p.parts).map(it => ({ x: it.dx, y: it.dy, w: it.p.outer[2][0], h: it.p.outer[2][1], text: it.p.note })) }));
// A note as lines: the rectangle, and its name in its upper left corner, smaller or shortened when it is long.
function noteLines({ x, y, w, h, text }) {
  let t = String(text), s = NOTE.h; while (s > NOTE.h * 0.6 && textW(t, s) > w - 3) s -= 0.1; while (t.length > 1 && textW(t, s) > w - 3) t = t.slice(0, t.endsWith('.') ? -3 : -2) + '.';
  return [{ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }, ...strokeText(t, x + 1.5, y + h - s - 1.5, s, 'left').map(pts => ({ pts, closed: false }))];
}

// ---------- The bed of a 3D printer ----------
// Pieces { outer, holes, ... } (mm, as they stand on the model) side by side on as few beds as they need: each is turned
// onto its smallest rectangle, then fitted by its true shape, on the smallest of the sizes (squares, mm) that holds them
// all, else on as many of the largest as it takes. A piece larger than that gets a bed of its own size.
// → [{ W, H, over, items: [{ p, a, dx, dy }] }]: a point of the piece is turned by a about 0, 0 and then moved by dx, dy.
const BEDS = [60, 80, 100, 120, 150, 180, 200, 220, 256], FINE = 2;   // FINE: the pieces are fitted at twice their size, so the raster of the fitting is 1 mm and not 2
function beds(pieces, { sizes = BEDS, gap = 3 } = {}) {
  const T = window.ATExport, box = r => r.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  if (!pieces.length) return [];
  // (nums: turnPiece adds up the turns there)
  const up = r => r.map(([x, y]) => [x * FINE, y * FINE]), laid = pieces.map(p => T.turnPiece({ of: p, outer: up(p.outer), holes: (p.holes || []).map(up), nums: [{ at: [0, 0], a: 0 }] }, -rectAngle(p.outer)));
  const area = laid.reduce((s, q) => s + Math.abs(ringArea(q.outer)) - q.holes.reduce((t, h) => t + Math.abs(ringArea(h)), 0), 0) / FINE / FINE, most = sizes[sizes.length - 1];
  let S = most, l = null;
  for (const s of sizes) { if (s < most && area > s * s) continue; S = s; l = T.pack(laid, s * FINE, s * FINE, gap * FINE, { mode: 'shape' }); if (l.length === 1 && !l[0].over) break; }
  return l.map(s => { const b = s.over ? box(s.items[0].p.outer) : null, items = s.items.map(it => ({ p: it.p.of, a: it.p.nums[0].a, dx: it.dx / FINE, dy: it.dy / FINE })); return { W: b ? (b[2] - b[0]) / FINE + 2 * gap : S, H: b ? (b[3] - b[1]) / FINE + 2 * gap : S, over: !!s.over, items }; });
}

// ---------- Sheet layers ----------
// → { cut: [{ pts, closed }], score: [...], num: [...], txt: [{ text, x, y, h, a }] } in sheet millimetres (y up).
// text: the numbers and labels as real text (txt, centred on x, y, turned by a radians) instead of single-stroke lines.
function layers(sheet, { text = false } = {}) {
  const cut = [], score = [], num = [], txt = [];
  const put = (t, x, y, h, a = 0) => { if (text) txt.push({ text: String(t), x, y, h, a }); else strokeText(t, x, y, h, 'middle', a).forEach(l => num.push({ pts: l, closed: false })); };
  sheet.items.forEach(it => {
    const p = it.p, mv = r => r.map(([x, y]) => [x + it.dx, y + it.dy]), of = r => { const k = r.kind || p.kind; return k ? { kind: k } : {}; };
    [p.outer, ...(p.holes || []), ...(p.cut || [])].forEach(r => cut.push({ pts: mv(r), closed: true, ...of(r) }));
    (p.score || []).forEach(r => score.push({ pts: mv(r), closed: true, ...of(r) }));
    (p.lines || []).forEach(l => score.push({ pts: mv(l), closed: false, ...of(l) }));
    if (p.labelAt) put(p.label, p.labelAt[0] + it.dx, p.labelAt[1] + it.dy, p.labelH || 4);
    (p.nums || []).forEach(t => put(t.text, t.at[0] + it.dx, t.at[1] + it.dy, t.h || 2, t.a || 0));
  });
  return { cut, score, num, txt, notes: (sheet.notes || []).flatMap(noteLines) };
}
const LAYERS = [['cut', 'Cut', '#ff0000', [255, 0, 0]], ['score', 'Score', '#0000ff', [0, 0, 255]], ['num', 'Numbers', '#000000', [0, 0, 0]]];
const CREDIT = '© 2026 Utku Coşkuner';
// The preview beside the sheets (never cut): { lines: [{ pts, closed }], w, h, title: [text lines] } in mm, its drawing
// from 0, 0 to w, h; the title (and the credit) stand above it in single-stroke letters. → lines, width and height. Its
// notes (the landmarks with their names) are drawn with it, or come back apart as notes.
function previewLines(pv, apart = false) {
  if (!pv) return null;
  const notes = (pv.notes || []).flatMap(noteLines), out = apart ? pv.lines.slice() : [...pv.lines, ...notes], th = Math.max(4, Math.min(8, pv.w / 60));
  [...(pv.title || []), CREDIT].forEach((t, i) => strokeText(t, 0, pv.h + th * 1.2 + (pv.title.length - i) * th * 1.7, th, 'left').forEach(l => out.push({ pts: l, closed: false })));
  return { lines: out, notes, w: pv.w, h: pv.h + th * 1.2 + (pv.title.length + 1) * th * 1.7 + th };
}
const PGAP = 60;   // between the preview and the first sheet

// ---------- SVG ----------
const deg = a => Math.round((a || 0) * 1800 / Math.PI) / 10;
function svg(sheets, W, H, title, { preview, text = false } = {}) {
  const P = previewLines(preview), x0 = P ? P.w + PGAP : 0, gap = 30, tw = x0 + sheets.length * (W + gap) - gap, y0 = Math.min(0, H - (P ? P.h : 0)), th = H + 24 - y0, f = v => v.toFixed(2);
  const d = l => 'M' + l.pts.map(([x, y]) => f(x) + ',' + f(H - y)).join('L') + (l.closed ? 'Z' : '');
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}mm" height="${th}mm" viewBox="0 ${f(y0)} ${tw} ${f(th)}">\n<title>${esc(title)} · ${CREDIT}</title>\n`;
  if (P) s += `<g id="preview" fill="none" stroke="#888888" stroke-width="0.2"><desc>A preview, not for cutting.</desc>` + P.lines.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n';
  sheets.forEach((sh, k) => {
    const L = layers(sh, { text });
    s += `<g id="sheet-${k + 1}" transform="translate(${x0 + k * (W + gap)} 0)">\n<rect id="sheet-${k + 1}-frame" width="${W}" height="${H}" fill="none" stroke="#999999" stroke-width="0.1" stroke-dasharray="2 2"/>\n`;
    s += `<text x="0" y="${H + 8}" font-family="Arial" font-size="5" fill="#999999">Sheet ${k + 1} of ${sheets.length}${sh.over ? ' (piece larger than the sheet)' : ''}</text>\n`;
    // Engrave and score first, cut last, so pieces stay in place until they are cut free.
    s += `<g id="sheet-${k + 1}-numbers" fill="none" stroke="#000000" stroke-width="0.1">` + L.num.map(l => `<path d="${d(l)}"/>`).join('') +
      L.txt.map(t => `<text x="${f(t.x)}" y="${f(H - t.y + t.h / 2)}" font-family="Arial" font-size="${f(t.h / 0.716)}" text-anchor="middle" fill="#000000" stroke="none"${t.a ? ` transform="rotate(${-deg(t.a)} ${f(t.x)} ${f(H - t.y)})"` : ''}>${esc(t.text)}</text>`).join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-score" fill="none" stroke="#0000ff" stroke-width="0.1">` + L.score.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-cut" fill="none" stroke="#ff0000" stroke-width="0.1">` + L.cut.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n</g>\n';
  });
  return s + '</svg>\n';
}

// ---------- DXF (R12, millimetres; layers CUT, SCORE, NUMBERS, SHEET, PREVIEW) ----------
// Landmarks have layers of their own (CUT_MOSQUES, SCORE_MOSQUES), in the colours of CUT and SCORE, so a laser that goes
// by colour treats them alike. The names around them are on the white layer NOTES_LAYER, which is switched off before
// cutting; a text on that layer says so.
const NOTES_LAYER = 'ANNOTATION_DO_NOT_CUT';
const f3 = v => (Math.round(v * 1000) / 1000).toString();
function dxf(sheets, W, H, { preview, text = false } = {}) {
  const P = previewLines(preview, true), x0 = P ? P.w + PGAP : 0, view = window.ATExport.dxfView(), LS = sheets.map(sh => layers(sh, { text })), used = k => [...new Set(LS.flatMap(L => L[k].map(l => l.kind)).filter(Boolean))].sort();
  const own = [...used('cut').map(k => ['CUT_' + k, '1']), ...used('score').map(k => ['SCORE_' + k, '5'])], noted = LS.some(L => L.notes.length) || !!(P && P.notes.length); if (noted) own.push([NOTES_LAYER, '255']);
  const gap = 30, o = ['999', 'a_tools laser plates, millimetres. CUT red, SCORE blue, NUMBERS black (engrave), PREVIEW grey (all plates stacked: do not cut). ' + (noted ? `Landmarks are on layers of their own (CUT_..., SCORE_...). ${NOTES_LAYER} is white and names them: switch this layer off before cutting. ` : '') + CREDIT.replace('©', '(c)').replace('ş', 's'), '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', ...view.header, '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', ...view.table, '0', 'TABLE', '2', 'LAYER', '70', String(5 + own.length),
    '0', 'LAYER', '2', 'CUT', '70', '0', '62', '1', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SCORE', '70', '0', '62', '5', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'NUMBERS', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SHEET', '70', '0', '62', '8', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'PREVIEW', '70', '0', '62', '8', '6', 'CONTINUOUS', ...own.flatMap(([n, c]) => ['0', 'LAYER', '2', n, '70', '0', '62', c, '6', 'CONTINUOUS']), '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (L, l, ox) => { o.push('0', 'POLYLINE', '8', L, '66', '1', '10', '0', '20', '0', '30', '0', '70', l.closed ? '1' : '0'); l.pts.forEach(([x, y]) => { view.grow(x + ox, y, 0); o.push('0', 'VERTEX', '8', L, '10', f3(x + ox), '20', f3(y), '30', '0'); }); o.push('0', 'SEQEND', '8', L); };
  if (P) { P.lines.forEach(l => poly('PREVIEW', l, 0)); P.notes.forEach(l => poly(NOTES_LAYER, l, 0)); }
  if (noted) strokeText('Switch this layer off before cutting.', x0, -14, 6, 'left').forEach(pts => poly(NOTES_LAYER, { pts, closed: false }, 0));
  sheets.forEach((sh, k) => {
    const ox = x0 + k * (W + gap), L = LS[k], on = (n, l) => (l.kind ? n + '_' + l.kind : n);
    poly('SHEET', { pts: [[0, 0], [W, 0], [W, H], [0, H]], closed: true }, ox);
    L.num.forEach(l => poly('NUMBERS', l, ox));
    L.txt.forEach(t => o.push('0', 'TEXT', '8', 'NUMBERS', '10', f3(t.x + ox), '20', f3(t.y), '30', '0', '40', f3(t.h), '1', t.text.replace(/×/g, 'x').replace(/[^\x20-\x7e]/g, '?'), '50', String(deg(t.a)), '72', '1', '73', '2', '11', f3(t.x + ox), '21', f3(t.y), '31', '0'));
    L.score.forEach(l => poly(on('SCORE', l), l, ox)); L.cut.forEach(l => poly(on('CUT', l), l, ox)); L.notes.forEach(l => poly(NOTES_LAYER, l, ox));
  });
  o.push('0', 'ENDSEC', '0', 'EOF');
  view.fill(o);
  return o.join('\n') + '\n';
}

// ---------- LightBurn (.lbrn2) ----------
// Three layers: 00 Cut (red, cut through), 01 Score (blue, light line), 02 Numbers (black, light line). Power and
// speed are placeholders to set for the material; the sheets sit side by side in the workspace. The preview is on the
// tool layer T1 (index 30) and the names of the landmarks on T2 (index 31), which LightBurn never sends to the laser.
function lbrn2(sheets, W, H, { title = '', preview } = {}) {
  const P = previewLines(preview, true), x0 = P ? P.w + PGAP : 0;
  const gap = 30, f = v => v.toFixed(3), esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const setting = (i, name, power, speed, pri) => `    <CutSetting type="Cut">\n        <index Value="${i}"/>\n        <name Value="${name}"/>\n        <minPower Value="${power}"/>\n        <maxPower Value="${power}"/>\n        <speed Value="${speed}"/>\n        <priority Value="${pri}"/>\n    </CutSetting>\n`;
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<LightBurnProject AppVersion="1.4.03" FormatVersion="1" MaterialHeight="0" MirrorX="False" MirrorY="False">\n    <Notes ShowOnLoad="0" Notes="${esc(title + '. a_tools laser plates in mm. Set power and speed for your material: Cut goes through, Score and Numbers only mark. Numbers and Score run before Cut. The preview on the left (all plates stacked) is on the tool layer T1 and is not cut. ' + CREDIT)}"/>\n`;
  s += setting(0, 'Cut', 60, 10, 2) + setting(1, 'Score', 15, 100, 1) + setting(2, 'Numbers', 12, 120, 0);
  const shape = (l, idx, ox) => {
    const v = l.pts.map(([x, y]) => `V${f(x + ox)} ${f(y)}c0x1c1x1`).join(''), n = l.pts.length;
    const prims = [...Array(l.closed ? n : n - 1)].map((_, i) => `L${i} ${(i + 1) % n}`).join('');
    return `    <Shape Type="Path" CutIndex="${idx}">\n        <XForm>1 0 0 1 0 0</XForm>\n        <VertList>${v}</VertList>\n        <PrimList>${prims}</PrimList>\n    </Shape>\n`;
  };
  if (P) { P.lines.forEach(l => { if (l.pts.length > 1) s += shape(l, 30, 0); }); P.notes.forEach(l => { s += shape(l, 31, 0); }); }
  sheets.forEach((sh, k) => {
    const ox = x0 + k * (W + gap), L = layers(sh);
    L.num.forEach(l => { s += shape(l, 2, ox); }); L.score.forEach(l => { s += shape(l, 1, ox); }); L.cut.forEach(l => { s += shape(l, 0, ox); }); L.notes.forEach(l => { s += shape(l, 31, ox); });
  });
  return s + '</LightBurnProject>\n';
}

// ---------- Vector PDF: one page per sheet, hairlines in pure RGB (red cut, blue score, black numbers) ----------
// With a preview, page 1 shows it in grey (all plates stacked, not for the laser) and the sheets follow.
async function pdf(sheets, W, H, { title = '', hairline = 0.001, preview, text = false } = {}) {
  const pt = 72 / 25.4, enc = new TextEncoder(), objs = [];
  const add = body => { objs.push(body); return objs.length; };
  const deflate = async str => { const cs = new Blob([enc.encode(str)]).stream().pipeThrough(new CompressionStream('deflate')); return new Uint8Array(await new Response(cs).arrayBuffer()); };
  const catalog = add(null), pages = add(null), kids = [], f = v => v.toFixed(3);
  const font = text ? add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>') : 0;
  const page = async (c, w, h) => {
    const data = await deflate(c);
    const content = add({ dict: `<< /Length ${data.length} /Filter /FlateDecode >>`, data });
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${(w * pt).toFixed(2)} ${(h * pt).toFixed(2)}] /Contents ${content} 0 R /Resources << ${font ? `/Font << /F1 ${font} 0 R >> ` : ''}>> >>`));
  };
  // Real text in Helvetica (cap height 0.718 of the size), centred on its point and turned with it.
  const HW = { ' ': 0.278, '.': 0.278, ':': 0.278, '×': 0.584 };
  const pdfText = t => {
    const fs = t.h / 0.718, w = [...t.text].reduce((a, ch) => a + (HW[ch] || 0.556), 0) * fs, c = Math.cos(t.a), s = Math.sin(t.a), ux = -w / 2, uy = -t.h / 2;
    const str = [...t.text].map(ch => (ch === '×' ? '\\327' : /[()\\]/.test(ch) ? '\\' + ch : /[\x20-\x7e]/.test(ch) ? ch : '?')).join('');
    return `BT /F1 ${f(fs)} Tf ${f(c)} ${f(s)} ${f(-s)} ${f(c)} ${f(t.x + ux * c - uy * s)} ${f(t.y + ux * s + uy * c)} Tm (${str}) Tj ET\n`;
  };
  const P = previewLines(preview);
  if (P) {
    let c = `${f(pt)} 0 0 ${f(pt)} 0 0 cm 1 0 0 1 10 10 cm 0.25 w 1 J 1 j 0.45 0.45 0.45 RG\n`;
    P.lines.forEach(l => { c += l.pts.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? 'l' : 'm'}`).join(' ') + (l.closed ? ' h' : '') + ' S\n'; });
    await page(c, P.w + 20, P.h + 20);
  }
  for (const sh of sheets) {
    const L = layers(sh, { text });
    let c = `${f(pt)} 0 0 ${f(pt)} 0 0 cm ${hairline} w 1 J 1 j\n`;
    if (L.txt.length) c += '0 0 0 rg\n' + L.txt.map(pdfText).join('');
    LAYERS.forEach(([k, , , [r, g, b]]) => {
      if (!L[k].length) return;
      c += `${r / 255} ${g / 255} ${b / 255} RG\n`;
      L[k].forEach(l => { c += l.pts.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? 'l' : 'm'}`).join(' ') + (l.closed ? ' h' : '') + ' S\n'; });
    });
    await page(c, W, H);
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${title.replace(/[()\\]/g, '').replace(/[^\x20-\x7e]/g, '?')}) /Author (${CREDIT.replace('©', '\\(c\\)').replace('ş', 's')}) /Producer (a_tools) >>`);
  const parts = [enc.encode('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')], offs = []; let len = parts[0].length;
  objs.forEach((o, i) => {
    offs.push(len);
    const head = enc.encode(`${i + 1} 0 obj\n`), body = typeof o === 'string' ? enc.encode(o + '\nendobj\n') : null;
    if (body) { parts.push(head, body); len += head.length + body.length; }
    else { const a = enc.encode(o.dict + '\nstream\n'), b = enc.encode('\nendstream\nendobj\n'); parts.push(head, a, o.data, b); len += head.length + a.length + o.data.length + b.length; }
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${len}\n%%EOF\n`;
  parts.push(enc.encode(xref));
  return new Blob(parts, { type: 'application/pdf' });
}

window.ATLaser = { plates, simplify, strokeText, fitH, roomPoint, clipLines, intersect, waterTops, seatPlates, slotPlates, slim, courtyards, without, outlines, asRegions, layers, svg, dxf, lbrn2, pdf, LAYERS, CREDIT, strips, lowerRoads, hollow, labelPoint, ringArea, guides, rectAngle, merge, cluster, ungroup, beds, canWrite, NOTES_LAYER };
})();
