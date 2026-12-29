// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools drawing sheets: one page language for every printed output.
// A nod to the drafting sheet (a double frame with grid references along the border, register marks, a ruled title
// block, an alternating scale bar, a stamped sheet number), set in Inter and JetBrains Mono on warm paper, with one
// accent colour. Any ISO size or a custom one, landscape or portrait; the drawing area is what is left of the page.
// Landscape: the title block is a column on the right. Portrait: it is a strip along the foot, and a legend, if any,
// gets a column on the right of the drawing.
//
// ATSheet.size(name, orient) → [w, h] mm            ATSheet.area(w, h, { legend }) → { x, y, w, h } drawing area
// ATSheet.fit(extentM, scales, paper, orient)      → scales at which an extent fits
// ATSheet.paperFor(wM, hM, scale, orient, opts)    → smallest ISO paper whose drawing area holds wM × hM metres at 1:scale
// ATSheet.frame(opts) → { svg: open <svg> with paper, frame and title block (close it with '</svg>'), area, page }
//   opts: { w, h (mm), title, kicker, subtitle, site, coords, scale, sheet: '06', of: '07', date, sources, notes: [lines],
//           north: true | false, scaleBar: { scale }, legend: svg string drawn at legendW × legendH mm (scaled to fit),
//           accent, ink, paper }
// ATSheet.panels(list, area, opts) → svg string: drawings laid out in a grid on the drawing area, each with a numbered
//   caption. list: [{ title, sub, body: svg string or <svg> element or canvas or image URL, aspect: w / h }]
// ATSheet.page(opts) → a whole sheet as one svg string (frame + opts.panels or opts.draw(area) → svg string)
// ATSheet.print(svgs, [w, h]) prints the sheets (one per page) at their paper size; ATSheet.png(svg, name, dpi);
// ATSheet.saveSvg(svg, name); ATSheet.dialog(opts) opens the sheet window: paper, orientation, preview, PDF / SVG / PNG.
// ATSheet.picker(el, onChange) draws paper and orientation buttons into el and remembers the choice.
(function () {
const PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
// Drawing scales: 1, 2, 5 in every decade (1:1 … 1:50 000).
const SCALES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
// The first of those scales at which a drawing needing 1:s fits (s itself when it is one of them).
const nice = s => SCALES.find(v => v >= s - 1e-6) || Math.ceil(s);
const CREDIT = '© 2026 Utku Coşkuner';
const MONO = 'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace';
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function size(name = 'A3', orient = 'landscape', custom = null) {
  const [a, b] = name === 'custom' && custom ? custom : PAPER[name] || PAPER.A3;
  return orient === 'portrait' ? [Math.min(a, b), Math.max(a, b)] : [Math.max(a, b), Math.min(a, b)];
}
// Margins, title block (column width or strip height), legend column and gutter, in mm, for a page w × h.
function layout(w, h) {
  const portrait = h > w * 1.02, m = Math.min(w, h) >= 500 ? 14 : Math.min(w, h) >= 280 ? 11 : 8;
  const k = Math.sqrt(Math.max(w, h) / 420);
  return { m, portrait, gutter: m * 0.7, tb: portrait ? Math.min(78, Math.max(40, 46 * k)) : Math.min(110, Math.max(70, w * 0.2)), lg: Math.min(110, Math.max(46, w * 0.22)), k };
}
// The drawing area of a page, to size a drawing before making it; opts.legend reserves the legend column in portrait.
// opts.overlay: the drawing fills the whole frame, in the proportions of the paper, and the title block (and the
// legend column in portrait) lie over it (frame({ overlay }) returns them apart, as .over, to draw last).
function area(w, h, opts = {}) {
  const L = layout(w, h), x = L.m + 4, y = L.m + 4;
  if (opts.overlay) return { x: L.m, y: L.m, w: w - 2 * L.m, h: h - 2 * L.m };
  if (!L.portrait) return { x, y, w: w - 2 * L.m - 8 - L.tb - L.gutter, h: h - 2 * L.m - 8 };
  const lg = opts.legend ? L.lg + L.gutter : 0;
  return { x, y, w: w - 2 * L.m - 8 - lg, h: h - 2 * L.m - 8 - L.tb - L.gutter };
}
// Where the title block (and the legend column in portrait) sit on the page, in mm: [{ x, y, w, h }].
function blocks(w, h, opts = {}) {
  const L = layout(w, h), m = L.m;
  if (!L.portrait) return [{ x: w - m - L.tb, y: m, w: L.tb, h: h - 2 * m }];
  const out = [{ x: m, y: h - m - L.tb, w: w - 2 * m, h: L.tb }];
  if (opts.legend) out.push({ x: w - m - L.lg, y: m, w: L.lg, h: h - 2 * m - L.tb - L.gutter });
  return out;
}
// Scales (from a list) at which an extent of extentM metres fits the drawing area of the paper.
function fit(extentM, scales = SCALES, paper = 'A3', orient = 'landscape') { const [w, h] = size(paper, orient), A = area(w, h), room = Math.min(A.w, A.h); return scales.filter(s => extentM * 1000 / s <= room); }
// The smallest ISO paper whose drawing area holds wM × hM metres at 1:scale.
function paperFor(wM, hM, scale, orient = 'landscape', opts = {}) {
  return Object.keys(PAPER).find(p => { const [w, h] = size(p, orient), A = area(w, h, opts); return wM * 1000 / scale <= A.w + 0.01 && hM * 1000 / scale <= A.h + 0.01; }) || null;
}
const smallest = (extentM, scale, orient = 'landscape') => paperFor(extentM, extentM, scale, orient) || 'A0';
// The page for a drawing of dw × dh mm at true scale: the chosen paper, or with 'auto' the smallest that holds it.
function pageFor(p, dw, dh, opts = {}) {
  let w = p.w, h = p.h;
  if (p.paper === 'auto') { const pa = Object.keys(PAPER).find(n => { const [a, b] = size(n, p.orient), A = area(a, b, opts); return dw <= A.w + 0.01 && dh <= A.h + 0.01; }) || 'A0'; [w, h] = size(pa, p.orient); }
  const A = area(w, h, opts); return { w, h, A, fits: dw <= A.w + 0.01 && dh <= A.h + 0.01 };
}
// A drawing made at true size (mm) on the area: centred if it fits, else shrunk to fit.
function atScale(svg, A, fits) { const d = body(svg); if (fits) { const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(d.svg || ''); if (m) return place(d, A.x + (A.w - +m[1]) / 2, A.y + (A.h - +m[2]) / 2, +m[1], +m[2]); } return place(d, A.x, A.y, A.w, A.h); }

// Words of a text in lines of at most `per` characters.
const lines = (t, per) => { const out = []; let line = ''; String(t).split(/\s+/).forEach(wd => { if ((line + ' ' + wd).trim().length > per && line) { out.push(line.trim()); line = ''; } line += ' ' + wd; }); if (line.trim()) out.push(line.trim()); return out; };

function frame(o) {
  const w = o.w || 420, h = o.h || 297, L = layout(w, h), m = L.m, ink = o.ink || '#1b1b19', paper = o.paper || '#ffffff', acc = o.accent || '#c8553d';
  const soft = '#6d6a63', faint = '#a8a398';
  const fs = v => +(v * Math.max(0.8, Math.min(1.6, L.k))).toFixed(2);   // type grows a little with the page
  const A = area(w, h, { legend: !!o.legend, overlay: !!o.overlay });
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" data-area="${[A.x, A.y, A.w, A.h].map(v => +v.toFixed(2)).join(' ')}" font-family="Inter, Helvetica, Arial, sans-serif" fill="${ink}">`;
  s += `<rect width="${w}" height="${h}" fill="${paper}"/>`;
  // Frame: a heavy outer line and a hairline inside it, with grid references in the band between.
  s += `<rect x="${m - 4}" y="${m - 4}" width="${w - 2 * m + 8}" height="${h - 2 * m + 8}" fill="none" stroke="${ink}" stroke-width="0.6"/>`;
  s += `<rect x="${m}" y="${m}" width="${w - 2 * m}" height="${h - 2 * m}" fill="none" stroke="${ink}" stroke-width="0.15"/>`;
  const cols = Math.max(4, Math.round((w - 2 * m) / 70)), rows = Math.max(3, Math.round((h - 2 * m) / 70)), ref = `font-family="${MONO}" font-size="${fs(2)}" text-anchor="middle" fill="${soft}"`;
  for (let i = 0; i < cols; i++) {
    const x0 = m + (w - 2 * m) * i / cols, cx = (m + (w - 2 * m) * (i + 0.5) / cols).toFixed(1);
    if (i) s += `<path d="M${x0.toFixed(1)} ${m - 4}V${m}M${x0.toFixed(1)} ${h - m}V${h - m + 4}" stroke="${ink}" stroke-width="0.15"/>`;
    s += `<text x="${cx}" y="${m - 1.2}" ${ref}>${i + 1}</text><text x="${cx}" y="${h - m + 3}" ${ref}>${i + 1}</text>`;
  }
  for (let j = 0; j < rows; j++) {
    const y0 = m + (h - 2 * m) * j / rows, cy = (m + (h - 2 * m) * (j + 0.5) / rows + 0.8).toFixed(1), c = String.fromCharCode(65 + j);
    if (j) s += `<path d="M${m - 4} ${y0.toFixed(1)}H${m}M${w - m} ${y0.toFixed(1)}H${w - m + 4}" stroke="${ink}" stroke-width="0.15"/>`;
    s += `<text x="${m - 2}" y="${cy}" ${ref}>${c}</text><text x="${w - m + 2}" y="${cy}" ${ref}>${c}</text>`;
  }
  // Register marks at the corners.
  [[m / 2, m / 2], [w - m / 2, m / 2], [m / 2, h - m / 2], [w - m / 2, h - m / 2]].forEach(([x, y]) => { s += `<g stroke="${faint}" stroke-width="0.15" fill="none"><circle cx="${x}" cy="${y}" r="1.6"/><path d="M${x - 2.6} ${y}H${x + 2.6}M${x} ${y - 2.6}V${y + 2.6}"/></g>`; });

  // Pieces of the title block, each drawn into a box at (X, y) with width bw.
  const rule = (x0, x1, yy, wgt = 0.15) => { s += `<path d="M${x0.toFixed(1)} ${yy.toFixed(1)}H${x1.toFixed(1)}" stroke="${ink}" stroke-width="${wgt}"/>`; };
  const vrule = (x, y0, y1, wgt = 0.15) => { s += `<path d="M${x.toFixed(1)} ${y0.toFixed(1)}V${y1.toFixed(1)}" stroke="${ink}" stroke-width="${wgt}"/>`; };
  const label = (t, X, yy) => { s += `<text x="${X.toFixed(1)}" y="${yy.toFixed(1)}" font-family="${MONO}" font-size="${fs(1.9)}" letter-spacing=".25" fill="${soft}">${esc(t).toUpperCase()}</text>`; };
  const text = (t, X, yy, size, weight = 400, col = ink, extra = '') => { s += `<text x="${X.toFixed(1)}" y="${yy.toFixed(1)}" font-size="${fs(size)}" font-weight="${weight}" fill="${col}"${extra}>${esc(t)}</text>`; };
  const per = (bw, size) => Math.max(8, Math.floor(bw / (fs(size) * 0.52)));
  // Kicker, title and subtitle; returns the y below them.
  const head = (X, y, bw, big = 6.2) => {
    s += `<rect x="${X.toFixed(1)}" y="${y.toFixed(1)}" width="${fs(2.4)}" height="${fs(2.4)}" fill="${acc}"/>`;
    s += `<text x="${(X + fs(4)).toFixed(1)}" y="${(y + fs(2.2)).toFixed(1)}" font-family="${MONO}" font-size="${fs(2.1)}" letter-spacing=".4" fill="${acc}">${esc((o.kicker || 'Site analysis').toUpperCase())}</text>`;
    y += fs(big + 3); lines(o.title || 'Drawing', per(bw, big) * 0.95).slice(0, 2).forEach((l, i) => { if (i) y += fs(big * 1.08); text(l, X, y, big, 650, ink, ' letter-spacing="-.15"'); }); y += fs(5);
    if (o.subtitle) lines(o.subtitle, per(bw, 2.8)).slice(0, 4).forEach(l => { text(l, X, y, 2.8, 400, soft); y += fs(3.8); });
    return y;
  };
  const siteCell = (X, y) => { label('Site', X, y); y += fs(4); text(o.site || '', X, y, 3.2, 600); y += fs(4); if (o.coords) { s += `<text x="${X.toFixed(1)}" y="${y.toFixed(1)}" font-family="${MONO}" font-size="${fs(2.1)}" fill="${soft}">${esc(o.coords)}</text>`; y += fs(4); } return y; };
  const notesCell = (X, y, bw, yMax) => {
    if (!o.notes || !o.notes.length) return y;
    label('Notes', X, y); y += fs(4);
    for (const n of o.notes) { const ls = lines(n, per(bw, 2.5)); if (y + (ls.length - 1) * fs(3.4) > yMax) return y; for (const l of ls) { text(l, X, y, 2.5); y += fs(3.4); } y += fs(1.4); }
    return y;
  };
  const sourcesCell = (X, yBottom, bw, maxLines = 12) => {
    const src = String(o.sources || '').replace(/\s*Made with a_tools\.?/g, '').trim(), ls = (src ? lines(src, per(bw, 1.9)).slice(0, maxLines - 1) : []).concat(['a_tools · ' + CREDIT]);
    ls.slice().reverse().forEach((l, i) => text(l, X, yBottom - i * fs(2.7), 1.9, 400, soft));
    const top = yBottom - ls.length * fs(2.7) - 0.6; label('Sources', X, top); return top - fs(3);
  };
  const scaleBar = (X, by, bw) => {
    if (!o.scaleBar || !o.scaleBar.scale) return;
    const mm = 1000 / o.scaleBar.scale, bar = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find(v => v * mm >= bw * 0.45) || 5000, b = bar * mm, sw = b / 5;
    for (let k = 0; k < 5; k++) s += `<rect x="${(X + k * sw).toFixed(2)}" y="${(by - 2).toFixed(1)}" width="${sw.toFixed(2)}" height="2" fill="${k % 2 ? paper : ink}" stroke="${ink}" stroke-width="0.15"/>`;
    s += `<text x="${X.toFixed(1)}" y="${(by - 3.2).toFixed(1)}" font-family="${MONO}" font-size="${fs(2)}">0</text><text x="${(X + b).toFixed(1)}" y="${(by - 3.2).toFixed(1)}" font-family="${MONO}" font-size="${fs(2)}" text-anchor="middle">${bar >= 1000 ? bar / 1000 + ' km' : bar + ' m'}</text>`;
  };
  const north = (nx, ny) => {
    if (o.north === false) return; const nr = fs(4.2);
    s += `<g transform="translate(${nx.toFixed(1)} ${ny.toFixed(1)})"><circle r="${nr}" fill="none" stroke="${ink}" stroke-width="0.15"/><path d="M0 ${-nr}L${(nr * 0.38).toFixed(2)} ${(nr * 0.55).toFixed(2)}L0 ${(nr * 0.25).toFixed(2)}Z" fill="${ink}"/><path d="M0 ${-nr}L${(-nr * 0.38).toFixed(2)} ${(nr * 0.55).toFixed(2)}L0 ${(nr * 0.25).toFixed(2)}Z" fill="none" stroke="${ink}" stroke-width="0.2"/>`
      + `<text y="${(-nr - 1.2).toFixed(1)}" font-size="${fs(2.6)}" font-weight="700" text-anchor="middle">N</text></g>`;
  };
  // Scale and date cells over the stamp and sheet number: a box x0..x1, y0..y1 split in two rows.
  const cells = (x0, x1, y0, y1, p) => {
    const ch = (y1 - y0) / 2, X = x0 + p, mid = (x0 + x1) / 2;
    rule(x0, x1, y0 + ch, 0.3); vrule(mid, y0, y0 + ch);
    label('Scale', X, y0 + fs(4)); text(typeof o.scale === 'string' ? o.scale : o.scale ? '1:' + o.scale : 'NTS', X, y0 + ch - fs(3), 4, 650);
    label('Date', mid + p, y0 + fs(4)); s += `<text x="${(mid + p).toFixed(1)}" y="${(y0 + ch - fs(3)).toFixed(1)}" font-family="${MONO}" font-size="${fs(2.6)}">${esc(o.date || new Date().toISOString().slice(0, 10))}</text>`;
    // The stamp: a ring with the tools' mark, and the sheet number set large beside it.
    const sx = Math.min(X + fs(19), x1 - p - fs(22)), sy = y1 - ch / 2 + fs(0.6), r = Math.min(fs(4.4), ch * 0.38);
    s += `<g transform="rotate(-8 ${sx.toFixed(1)} ${sy.toFixed(1)})"><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${r}" fill="none" stroke="${acc}" stroke-width="0.35"/><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${(r * 0.78).toFixed(2)}" fill="none" stroke="${acc}" stroke-width="0.15"/>`
      + `<text x="${sx.toFixed(1)}" y="${(sy + fs(0.9)).toFixed(1)}" font-family="${MONO}" font-size="${fs(2.1)}" font-weight="600" text-anchor="middle" fill="${acc}">a_t</text></g>`;
    label('Sheet', X, y1 - ch + fs(4));
    s += `<text x="${(x1 - p).toFixed(1)}" y="${(y1 - fs(3)).toFixed(1)}" font-size="${fs(8)}" font-weight="700" text-anchor="end" letter-spacing="-.2">${esc(o.sheet || '01')}<tspan font-size="${fs(3.2)}" font-weight="400" fill="${soft}"> / ${esc(o.of || '01')}</tspan></text>`;
  };
  // A legend drawn by the caller at legendW × legendH mm, scaled to a box.
  const legend = (X, y, bw, bh) => {
    const lw = o.legendW || 80, lh = o.legendH || 30, k = Math.max(0.3, Math.min(fs(1), bw / lw, bh / lh));
    s += `<g transform="translate(${X.toFixed(1)} ${y.toFixed(1)}) scale(${k.toFixed(3)})">${o.legend}</g>`; return y + lh * k;
  };
  const p = 4, cut = s.length;
  if (!L.portrait) {
    // Column on the right, from the top down: head, site, legend, notes; from the foot up: cells, scale bar and north, sources.
    const tw = L.tb, tx = w - m - tw, ty = m, th = h - 2 * m, X = tx + p, bw = tw - 2 * p, fy = ty + th, cellH = fs(12);
    s += `<g><rect x="${tx}" y="${ty}" width="${tw}" height="${th}" fill="${paper}" stroke="${ink}" stroke-width="0.15"/>`;
    let y = head(X, ty + p, bw); y += 2; rule(tx, tx + tw, y, 0.3); y += fs(5);
    y = siteCell(X, y); y += 1; rule(tx, tx + tw, y); y += fs(5);
    rule(tx, tx + tw, fy - 2 * cellH); cells(tx, tx + tw, fy - 2 * cellH, fy, p);
    const by = fy - 2 * cellH - fs(5); scaleBar(X, by, bw); north(tx + tw - p - fs(5), by - fs(6));
    const footTop = sourcesCell(X, by - fs(16), bw) - fs(2);
    if (o.legend) { label('Legend', X, y); y += fs(3); y = legend(X, y, bw, Math.max(20, footTop - y - fs(8) - (o.notes && o.notes.length ? fs(16) : 0))); y += fs(3); rule(tx, tx + tw, y); y += fs(5); }
    y = notesCell(X, y, bw, footTop - fs(3));
    s += '</g>';
  } else {
    // Strip along the foot: head | site, scale bar, north | notes, sources | cells; the legend gets a column on the right.
    const sh = L.tb, sy = h - m - sh, sx = m, sw = w - 2 * m, Y = sy + p;
    s += `<g><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="${paper}" stroke="${ink}" stroke-width="0.15"/>`;
    const c1 = sw * 0.36, c2 = sw * 0.2, c4 = Math.max(fs(44), sw * 0.2), c3 = sw - c1 - c2 - c4;
    const x1 = sx + c1, x2 = x1 + c2, x3 = x2 + c3; [x1, x2, x3].forEach(x => vrule(x, sy, sy + sh));
    head(sx + p, Y, c1 - 2 * p, Math.min(6.2, sh / fs(1) * 0.13));
    siteCell(x1 + p, Y + fs(1)); const by = sy + sh - fs(4); scaleBar(x1 + p, by, c2 - 2 * p - fs(10)); north(x2 - p - fs(5), by - fs(6));
    const top = sourcesCell(x2 + p, sy + sh - p, c3 - 2 * p, 5); notesCell(x2 + p, Y + fs(1), c3 - 2 * p, top - fs(2));
    cells(x3, sx + sw, sy, sy + sh, p);
    if (o.legend) {
      const lx = w - m - L.lg, ly = m, lh = sy - L.gutter - m;
      s += `<rect x="${lx.toFixed(1)}" y="${ly}" width="${L.lg.toFixed(1)}" height="${lh.toFixed(1)}" fill="${paper}" stroke="${ink}" stroke-width="0.15"/>`;
      label('Legend', lx + p, ly + p + fs(2)); legend(lx + p, ly + p + fs(5), L.lg - 2 * p, lh - 2 * p - fs(5));
    }
    s += '</g>';
  }
  if (o.overlay) return { svg: s.slice(0, cut), over: s.slice(cut), area: A, page: [w, h] };
  return { svg: s, over: '', area: A, page: [w, h] };
}

// ---------- Drawings on the sheet ----------
// Any drawing as { inner svg string, aspect }: an svg string or element (its viewBox), a canvas, or an image URL.
function body(b, aspect) {
  if (b == null) return { svg: '', aspect: aspect || 1.4 };
  if (typeof HTMLCanvasElement !== 'undefined' && b instanceof HTMLCanvasElement) return { url: b.toDataURL('image/png'), aspect: aspect || b.width / b.height };
  if (typeof HTMLImageElement !== 'undefined' && b instanceof HTMLImageElement) return { url: b.src, aspect: aspect || b.naturalWidth / b.naturalHeight };
  if (typeof b === 'string' && /^(data:|https?:|blob:)/.test(b)) return { url: b, aspect: aspect || 1.4 };
  let str = typeof b === 'string' ? b : new XMLSerializer().serializeToString(b);
  if (typeof b !== 'string' && !/viewBox=/.test(str.slice(0, 400))) { const r = b.getBoundingClientRect(); str = str.replace('<svg', `<svg viewBox="0 0 ${r.width} ${r.height}"`); }
  const vb = /viewBox="\s*([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)/.exec(str);
  // A table keeps its type size: it may grow a little, not to poster size.
  return { svg: str, aspect: aspect || (vb ? +vb[3] / +vb[4] : 1.4), maxH: vb && /data-table/.test(str.slice(0, 300)) ? +vb[4] * 1.3 : 0 };
}
// Place a drawing in a box, kept in proportion and centred.
function place(d, x, y, w, h) {
  const k = Math.min(w / d.aspect, h, d.maxH || Infinity), dw = k * d.aspect, dh = k, px = x + (w - dw) / 2, py = y + (h - dh) / 2;
  if (d.url) return `<image href="${esc(d.url)}" x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${dw.toFixed(2)}" height="${dh.toFixed(2)}" preserveAspectRatio="xMidYMid meet"${d.pixel ? ' style="image-rendering:pixelated"' : ''}/>`;
  if (!d.svg) return '';
  // Nested svg: strip the outer size so the box decides it.
  return d.svg.replace(/^[\s\S]*?<svg\b([^>]*)>/, (all, attrs) => `<svg${attrs.replace(/\s(width|height|x|y|style|class)="[^"]*"/g, '')} x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${dw.toFixed(2)}" height="${dh.toFixed(2)}" preserveAspectRatio="xMidYMid meet">`);
}
// Drawings in justified rows, in order: each row as tall as fills the width, the rows shrunk together to fit the
// height; the number of rows is the one that gives the drawings the most paper.
function rows(aspects, W, H, cap, gap) {
  const n = aspects.length, tot = aspects.reduce((a, b) => a + b, 0); let best = null;
  for (let r = 1; r <= n; r++) {
    const rs = []; let cur = [], acc = 0, done = 0;
    aspects.forEach((a, i) => { cur.push(i); acc += a; done += a; const left = r - rs.length - 1; if ((acc >= tot / r * 0.92 && left > 0 && n - i - 1 >= left) || n - i - 1 < left + 0) { rs.push(cur); cur = []; acc = 0; } });
    if (cur.length) rs.push(cur);
    const hs = rs.map(row => (W - gap * (row.length - 1)) / row.reduce((a, i) => a + aspects[i], 0));
    const room = H - rs.length * cap - gap * (rs.length - 1); if (room <= 0) continue;
    const f = Math.min(1, room / hs.reduce((a, b) => a + b, 0)), used = rs.reduce((a, row, k) => a + row.reduce((b, i) => b + (hs[k] * f) ** 2 * aspects[i], 0), 0);
    if (!best || used > best.used) best = { rs, hs: hs.map(h => h * f), used };
  }
  return best || { rs: [aspects.map((_, i) => i)], hs: [H / 2] };
}
// A map keeps a round scale on the sheet: p.mm is the width of its own drawing in mm, at 1:p.scale. The next round scale that fits
// the box is taken, so that it can be measured on the print; the sub line says it, with a bar beside it.
const ROUND = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 7.5];
function roundScale(s) { const e = Math.pow(10, Math.floor(Math.log10(s))); return Math.round(e * (ROUND.find(v => v * e >= s * 0.9999) || 10)); }
function scaled(p, x, y, bw, K, ink) {
  const s = roundScale(p.scale * p.mm / bw), k = p.scale * p.mm / (s * bw), m = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find(v => v * 1000 / s <= 22 * K) || 5, w = m * 1000 / s, X = x + bw - w;
  const bar = bw > 75 * K ? `<path d="M${X.toFixed(2)} ${(y + 5.6 * K).toFixed(2)}v${1.4 * K}h${w.toFixed(2)}v-${1.4 * K}" fill="none" stroke="${ink}" stroke-width="0.25"/><text x="${(X - 1.5 * K).toFixed(1)}" y="${(y + 7 * K).toFixed(1)}" font-size="${(2.3 * K).toFixed(2)}" text-anchor="end" fill="${ink}">${m >= 1000 ? m / 1000 + ' km' : m + ' m'}</text>` : '';
  return { k, bar, sub: [`1:${s}`, p.sub].filter(Boolean).join(', ') };
}
function panels(list, A, opts = {}) {
  const ink = opts.ink || '#1b1b19', soft = '#6d6a63', acc = opts.accent || '#c8553d', K = opts.k || 1, items = list.filter(Boolean).map(p => ({ ...p, d: { ...body(p.body, p.aspect), pixel: !!p.pixel } }));
  if (!items.length) return '';
  const capH = items.some(p => p.title) ? 9 * K : 0, gap = 7 * K, L = rows(items.map(p => Math.max(0.2, Math.min(6, p.d.aspect))), A.w, A.h, capH, gap);
  const totalH = L.hs.reduce((a, b) => a + b, 0) + L.rs.length * capH + gap * (L.rs.length - 1);
  let s = '', y = A.y + (A.h - totalH) / 2;
  L.rs.forEach((row, k) => {
    const h = L.hs[k], rowW = row.reduce((a, i) => a + h * Math.max(0.2, Math.min(6, items[i].d.aspect)), 0) + gap * (row.length - 1);
    let x = A.x + (A.w - rowW) / 2;
    row.forEach(i => {
      const p = items[i], bw = h * Math.max(0.2, Math.min(6, p.d.aspect)), at = p.scale && p.mm ? scaled(p, x, y, bw, K, ink) : null, sub = at ? at.sub : p.sub, f = at ? at.k : 1;
      if (p.title) {
        s += `<text x="${x.toFixed(1)}" y="${(y + 3.2 * K).toFixed(1)}" font-family="${MONO}" font-size="${(2.4 * K).toFixed(2)}" font-weight="600" fill="${acc}">${String(p.no || i + 1).padStart(2, '0')}</text>`
          + `<text x="${(x + 6 * K).toFixed(1)}" y="${(y + 3.2 * K).toFixed(1)}" font-size="${(3.2 * K).toFixed(2)}" font-weight="650" fill="${ink}">${esc(String(p.title).slice(0, Math.max(12, Math.floor((bw - 6 * K) / (1.75 * K)))))}</text>`;
        if (sub) s += `<text x="${(x + 6 * K).toFixed(1)}" y="${(y + 7 * K).toFixed(1)}" font-size="${(2.3 * K).toFixed(2)}" fill="${soft}">${esc(String(sub).slice(0, Math.max(10, Math.floor((bw - 6 * K) / (1.25 * K)))))}</text>`;
        if (at) s += at.bar;
        s += `<path d="M${x.toFixed(1)} ${(y + capH - 0.8).toFixed(1)}H${(x + bw).toFixed(1)}" stroke="${ink}" stroke-width="0.12"/>`;
      }
      s += place(p.d, x + bw * (1 - f) / 2, y + capH + h * (1 - f) / 2, bw * f, h * f);
      x += bw + gap;
    });
    y += h + capH + gap;
  });
  return s;
}
// An on-screen svg as a standalone string, with the styles the page's CSS gives it written onto each element.
const PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'display', 'visibility'];
function inline(el) {
  const c = el.cloneNode(true), a = [el, ...el.querySelectorAll('*')], b = [c, ...c.querySelectorAll('*')];
  if (a.length < 8000) a.forEach((n, i) => { if (!(n instanceof SVGElement)) return; const cs = getComputedStyle(n); b[i].setAttribute('style', PROPS.map(k => { const v = cs.getPropertyValue(k); return v ? `${k}:${v}` : ''; }).filter(Boolean).join(';')); });
  if (!c.getAttribute('viewBox')) { const r = el.getBoundingClientRect(); c.setAttribute('viewBox', `0 0 ${Math.round(r.width) || 400} ${Math.round(r.height) || 300}`); }
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(c);
}
// Panels from the cards of a tool's page (.card with an h3, a .sub and an svg or canvas); cards without a drawing
// give their text to the notes. Returns { panels, notes }.
function cards(root, opts = {}) {
  const panels = [], notes = [];
  [...root.querySelectorAll(opts.selector || '.card')].filter(c => c.offsetParent !== null && !c.closest('[hidden]')).forEach(c => {
    const h = c.querySelector('h3'), sub = c.querySelector('.sub'), d = c.querySelector('svg:not(.sw):not([width="15"]), canvas');
    const title = h ? h.textContent.trim() : '';
    if (d && (d.tagName.toLowerCase() === 'canvas' ? d.width > 40 : d.getBoundingClientRect().width > 60)) panels.push({ title, sub: sub ? sub.textContent.trim() : '', body: d.tagName.toLowerCase() === 'canvas' ? d : inline(d), wide: c.classList.contains('wide') });
    else { const t = [...c.querySelectorAll('li, p:not(.sub), .stat, tr, .checklist > div')].map(x => x.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8); if (t.length) notes.push((title ? title + ': ' : '') + t.join('; ')); }
  });
  return { panels, notes };
}
// The key figures of a panel of .stat boxes, as note lines ("Footprint 420 m²").
const stats = root => [...(root ? root.querySelectorAll('.stat') : [])].filter(x => x.offsetParent !== null).map(x => { const b = x.querySelector('b'), sp = x.querySelector('span'); return b && sp && b.textContent.trim() !== '–' ? `${sp.textContent.trim()}: ${b.textContent.trim()}` : ''; }).filter(Boolean);

// A whole sheet: frame plus panels, or a drawing made for the area.
function page(o) {
  const f = frame(o); let inner = '';
  if (o.draw) inner = o.draw(f.area) || '';
  else if (o.panels) inner = panels(o.panels, f.area, { ...o, k: Math.max(0.8, Math.min(1.6, layout(f.page[0], f.page[1]).k)) });
  return f.svg + inner + '</svg>';
}

// ---------- Output ----------
const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap';
// The printable document: one sheet per page at its paper size.
function printHtml(svgs, wh) {
  const [w, h] = wh || [420, 297];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(typeof document !== 'undefined' ? document.title : 'Sheet')}</title><link rel="stylesheet" href="${FONTS}"><style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0;padding:0}`
    + `.pg{width:${w}mm;height:${h}mm;overflow:hidden;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}.pg>svg{width:${w}mm;height:${h}mm;display:block}</style></head><body>`
    + [].concat(svgs).map(x => `<div class="pg">${x}</div>`).join('') + '</body></html>';
}
function print(svgs, wh) {
  const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(fr);
  const d = fr.contentDocument; d.open(); d.write(printHtml(svgs, wh)); d.close();
  // A page that draws in 3D can let go of its graphics memory while the print window is open (atools:print, atools:printed).
  const back = () => { ['pointerdown', 'focus', 'afterprint'].forEach(n => removeEventListener(n, back, true)); dispatchEvent(new Event('atools:printed')); };
  const go = () => {
    dispatchEvent(new Event('atools:print'));
    try { fr.contentWindow.addEventListener('afterprint', back); fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { console.warn(e); }
    ['pointerdown', 'focus', 'afterprint'].forEach(n => addEventListener(n, back, true)); setTimeout(() => fr.remove(), 60000);
  };
  (d.fonts && d.fonts.ready ? Promise.race([d.fonts.ready, new Promise(r => setTimeout(r, 2500))]) : Promise.resolve()).then(() => setTimeout(go, 200));
}
// Hands the sheets to the share window of the system as PNG pictures; where the browser cannot send a file, the link to
// the page is copied instead. btn: the button pressed. A large sheet takes so long to draw that some browsers then ask
// for a second press, and the button says so.
const ready = new WeakMap();
async function share(svgs, base, btn) {
  const list = [].concat(svgs), key = list.join(''), label = btn.dataset.label || (btn.dataset.label = btn.textContent), had = ready.get(btn);
  let files = had && had.key === key ? had.files : null;
  if (!files) {
    btn.disabled = true; btn.textContent = 'Preparing…';
    try { files = await Promise.all(list.map(async (x, i) => new File([await png(x, null, 150)], `${base}${list.length > 1 ? '-' + (i + 1) : ''}.png`, { type: 'image/png' }))); }
    catch (e) { console.warn(e); files = []; }
    btn.disabled = false; btn.textContent = label;
  }
  let can = false; try { can = !!files.length && !!navigator.canShare && navigator.canShare({ files }); } catch (e) { /* no share window */ }
  if (!can) return ATools.copyLink('This browser cannot send a file. ');
  try { await navigator.share({ files, title: base }); ready.delete(btn); btn.textContent = label; window.ATools && ATools.track && ATools.track('send/png'); }
  catch (e) {
    if (e.name === 'AbortError') return;   // closed by the person
    if (e.name === 'NotAllowedError' && !had) { ready.set(btn, { key, files }); btn.textContent = 'Press again to share'; } else ATools.copyLink('The file could not be sent. ');
  }
}
function saveSvg(svg, name = 'sheet.svg') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
// A picture of an .svg cannot load fonts, so the ones of the print are put into it: the same letters as in the PDF. Without
// a network the letters are the ones of the device, as in a print. Only the files whose characters are on the sheet.
let faces = null; const files = new Map();
async function withFonts(svg) {
  try {
    faces = faces || fetch(FONTS).then(r => (r.ok ? r.text() : Promise.reject(new Error('fonts')))).then(css => [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map(m => m[1]));
    const chars = new Set([...svg.replace(/<[^>]*>/g, '')].map(c => c.codePointAt(0))), has = f => { const u = /unicode-range:\s*([^;]+)/.exec(f); return !u || u[1].split(',').some(r => { const [a, b] = r.trim().slice(2).split('-'), lo = parseInt(a.replace(/\?/g, '0'), 16), hi = parseInt(b || a.replace(/\?/g, 'F'), 16); for (const c of chars) if (c >= lo && c <= hi) return true; return false; }); };
    const load = url => files.get(url) || files.set(url, fetch(url).then(r => (r.ok ? r.blob() : Promise.reject(new Error('font')))).then(b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); }))).get(url);
    const wait = new Promise((res, rej) => setTimeout(() => rej(new Error('late')), 6000)), css = await Promise.race([wait, faces.then(l => Promise.all(l.filter(has).map(async f => { const u = /url\(([^)]+)\)/.exec(f)[1].replace(/['"]/g, ''); return `@font-face{${f.replace(/url\([^)]+\)/, `url(${await load(u)})`)}}`; })))]);
    return svg.replace(/(<svg[^>]*>)/, (m, a) => `${a}<style>${css.join('')}</style>`);
  } catch (e) { faces = null; files.clear(); return svg; }
}
// A sheet as a PNG at dpi; resolves to the blob (and downloads it when a name is given). Large pages are capped at 12k px.
async function png(svg, name, dpi = 200) {
  svg = await withFonts(svg);
  return new Promise((res, rej) => {
    const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) || [0, 420, 297], touch = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;   // a phone holds 16 million pixels
    const k = Math.min(dpi / 25.4, 12000 / Math.max(+vb[1], +vb[2]), touch ? Math.sqrt(16e6 / (+vb[1] * +vb[2])) : Infinity);
    const c = document.createElement('canvas'); c.width = Math.round(+vb[1] * k); c.height = Math.round(+vb[2] * k);
    const img = new Image();
    img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => { c.width = c.height = 0; if (!b) return rej(new Error('This device cannot make a picture this large. Save it as .svg or .pdf.')); if (name) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); } res(b); }, 'image/png'); };
    img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

// ---------- Paper choice ----------
const PKEY = 'atools.paper';
function getPaper() { try { return Object.assign({ paper: 'A3', orient: 'landscape' }, JSON.parse(localStorage.getItem(PKEY)) || {}); } catch { return { paper: 'A3', orient: 'landscape' }; } }
function setPaper(p) { try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch {} }
// Paper and orientation buttons in el; onChange({ paper, orient, w, h }). opts.auto adds 'Auto' (smallest that holds the drawing).
function picker(el, onChange, opts = {}) {
  const st = getPaper(), names = (opts.auto ? ['auto'] : []).concat(Object.keys(PAPER));
  if (!opts.auto && st.paper === 'auto') st.paper = 'A3';
  el.innerHTML = `<div class="seg at-paper">${names.map(n => `<button type="button" data-p="${n}"${n === st.paper ? ' class="on"' : ''}>${n === 'auto' ? 'Auto' : n}</button>`).join('')}</div>`
    + `<div class="seg at-orient" style="margin-top:6px"><button type="button" data-o="landscape"${st.orient === 'landscape' ? ' class="on"' : ''}>Landscape</button><button type="button" data-o="portrait"${st.orient === 'portrait' ? ' class="on"' : ''}>Portrait</button></div>`;
  const emit = () => { const [w, h] = size(st.paper === 'auto' ? 'A3' : st.paper, st.orient); setPaper(st); onChange && onChange({ ...st, w, h }); };
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { st.paper = b.dataset.p; el.querySelectorAll('[data-p]').forEach(x => x.classList.toggle('on', x === b)); emit(); });
  el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { st.orient = b.dataset.o; el.querySelectorAll('[data-o]').forEach(x => x.classList.toggle('on', x === b)); emit(); });
  const [w, h] = size(st.paper === 'auto' ? 'A3' : st.paper, st.orient);
  return { get: () => { const [w2, h2] = size(st.paper === 'auto' ? 'A3' : st.paper, st.orient); return { ...st, w: w2, h: h2 }; }, set: p => { Object.assign(st, p); el.querySelectorAll('[data-p]').forEach(x => x.classList.toggle('on', x.dataset.p === st.paper)); el.querySelectorAll('[data-o]').forEach(x => x.classList.toggle('on', x.dataset.o === st.orient)); }, w, h };
}

// The sheet window: paper and orientation, a live preview, and PDF / SVG / PNG.
// opts: { name (file base), build({ paper, orient, w, h }) → svg string or [svg strings] (may be async), note }
let css = false;
function dialog(opts) {
  if (!css) {
    css = true; const st = document.createElement('style');
    st.textContent = `dialog.at-sheet{border:0;padding:0;border-radius:14px;width:min(1180px,calc(100vw - 32px));max-height:calc(100vh - 32px);box-shadow:0 30px 80px rgba(0,0,0,.35);background:var(--surface,#fff);color:var(--ink,#1b1b19)}
dialog.at-sheet::backdrop{background:rgba(20,20,18,.55);backdrop-filter:blur(2px)}
.at-sheet .sh-in{display:grid;grid-template-columns:250px 1fr;height:min(760px,calc(100vh - 32px))}
.at-sheet .sh-side{padding:18px;border-right:1px solid var(--line,#e3e0d8);display:flex;flex-direction:column;gap:12px;overflow:auto}
.at-sheet .sh-side h2{margin:0;font-size:17px}.at-sheet .sh-side .lab{font:600 10.5px/1 var(--mono,monospace);letter-spacing:.12em;text-transform:uppercase;color:var(--muted,#8a8882);margin:4px 0 6px}
.at-sheet .sh-prev{background:repeating-linear-gradient(45deg,#e9e6de 0 10px,#e3e0d7 10px 20px);display:grid;place-items:center;overflow:auto;padding:24px;position:relative;min-height:0}
.at-sheet .sh-prev .pages{display:grid;gap:18px;justify-items:center;width:100%}
.at-sheet .sh-prev .pages>svg{flex:none;box-shadow:0 2px 0 rgba(0,0,0,.08),0 12px 30px rgba(0,0,0,.18);background:#fff}
.at-sheet .sh-acts{display:grid;gap:6px;margin-top:auto}.at-sheet .sh-meta{font:12px/1.4 var(--mono,monospace);color:var(--ink-2,#4a4945)}
.at-sheet .x{position:absolute;right:10px;top:10px;width:30px;height:30px;border-radius:50%;border:0;background:rgba(255,255,255,.85);cursor:pointer;font-size:16px;z-index:2}
.at-sheet .seg button{min-width:0;padding:0 4px}
@media (max-width:760px){.at-sheet .sh-in{grid-template-columns:1fr;height:auto}.at-sheet .sh-prev{min-height:50vh}}`;
    document.head.appendChild(st);
  }
  const dl = document.createElement('dialog'); dl.className = 'at-sheet';
  dl.innerHTML = `<div class="sh-in"><div class="sh-side"><div><div class="lab">Sheet</div><h2>${esc(opts.title || 'Drawing sheet')}</h2></div>
    <div><div class="lab">Paper</div><div class="sh-pick"></div></div><div class="sh-meta"></div>${opts.note ? `<p class="hint" style="margin:0">${esc(opts.note)}</p>` : ''}
    <div class="sh-acts"><button class="btn primary sh-pdf" type="button">Print · PDF</button><div class="row"><button class="btn sh-svg" type="button">SVG</button><button class="btn sh-png" type="button">PNG</button><button class="btn sh-share" type="button">Share</button></div>${opts.noBoard ? '' : '<button class="btn sh-board" type="button" title="Keep this drawing for the Site Board">+ Site Board</button>'}<button class="btn sh-close" type="button">Close</button></div></div>
    <div class="sh-prev"><button class="x sh-close" type="button" aria-label="Close">×</button><div class="pages"></div></div></div>`;
  document.body.appendChild(dl);
  let cur = [], P = null, n = 0;
  const render = async p => {
    P = p; const my = ++n; dl.querySelector('.pages').innerHTML = '<p class="hint">Drawing the sheet…</p>';
    try {
      const out = [].concat(await opts.build(p)); if (my !== n) return; cur = out.filter(Boolean);
      const wh = cur[0] && /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(cur[0]); if (wh) P = { ...P, w: +wh[1], h: +wh[2] };
      const pg = dl.querySelector('.pages'), box = dl.querySelector('.sh-prev').getBoundingClientRect(); pg.innerHTML = cur.join('');
      pg.querySelectorAll(':scope > svg').forEach(sv => { const vb = sv.viewBox.baseVal, a = vb.width / vb.height, wd = Math.min(box.width - 48, (box.height - 48) * a); sv.removeAttribute('width'); sv.removeAttribute('height'); sv.style.width = wd + 'px'; sv.style.height = wd / a + 'px'; });
      const name = Object.keys(PAPER).find(k => { const [a, b] = PAPER[k]; return Math.abs(Math.max(P.w, P.h) - a) < 1 && Math.abs(Math.min(P.w, P.h) - b) < 1; }) || 'custom';
      dl.querySelector('.sh-meta').textContent = `${name} ${P.w > P.h ? 'landscape' : 'portrait'} · ${Math.round(P.w)} × ${Math.round(P.h)} mm${cur.length > 1 ? ` · ${cur.length} sheets` : ''}`;
    } catch (e) { console.error(e); dl.querySelector('.pages').innerHTML = `<p class="hint">The sheet could not be drawn: ${esc(e.message || e)}</p>`; }
  };
  const pk = picker(dl.querySelector('.sh-pick'), render, { auto: !!opts.auto });
  const base = (opts.name || 'sheet').replace(/\.\w+$/, '');
  dl.querySelector('.sh-pdf').onclick = () => { cur.length && print(cur, [P.w, P.h]); window.ATools && ATools.track && ATools.track((opts.name || 'sheet') + '/pdf'); };
  dl.querySelector('.sh-svg').onclick = () => cur.forEach((x, i) => saveSvg(x, `${base}${cur.length > 1 ? '-' + (i + 1) : ''}.svg`));
  dl.querySelector('.sh-png').onclick = () => cur.forEach((x, i) => png(x, `${base}${cur.length > 1 ? '-' + (i + 1) : ''}.png`, 200));
  dl.querySelector('.sh-share').onclick = e => { cur.length && share(cur, base, e.currentTarget); };
  dl.querySelectorAll('.sh-close').forEach(b => b.onclick = () => dl.close());
  const bb = dl.querySelector('.sh-board');
  if (bb) bb.onclick = async () => {
    const site = opts.site ? opts.site() : (window.ATools && ATools.getSite()) || {}, tool = (document.querySelector('.crumb b') || {}).textContent || document.title;
    try {
      for (const x of cur) { const c = crop(x); await board.add({ title: opts.title || tool, sub: (/<text[^>]*font-weight="650"[^>]*>([^<]*)</.exec(x) || [])[1] || '', tool, site: site.name || '', svg: c.svg, aspect: c.aspect }); }
      bb.textContent = '✓ On the site board'; bb.disabled = true;
      window.ATools && ATools.toast && ATools.toast('Added to the board of the Site Board.');
    } catch (e) { console.error(e); bb.textContent = 'Could not keep it here'; }
  };
  dl.addEventListener('close', () => dl.remove());
  dl.showModal(); render(pk.get());
  return dl;
}

// A table as a drawing: rows of cells (the first is the header; a row of [] is a rule), numbers right-aligned.
// opts.swatch(i) → a colour drawn before the first cell of row i.
function table(rows, opts = {}) {
  const fsz = 2.8, rh = 5, pad = 3, n = Math.max(...rows.map(r => r.length)), sw = opts.swatch ? 5 : 0;
  const wid = [...Array(n)].map((_, j) => Math.max(...rows.map(r => String(r[j] == null ? '' : r[j]).length)) * fsz * 0.52 + pad * 2 + (j ? 0 : sw));
  const short = [...Array(n)].map((_, j) => j > 0 && rows.slice(1).every(r => String(r[j] == null ? '' : r[j]).length <= 2));
  const W = wid.reduce((a, b) => a + b, 0), num = v => /^[-+−]?[\d.,\s]+(\s?(m²|m|%|h|km|mm|°C|ha))?$/.test(String(v).trim());
  let y = 0, o = '';
  rows.forEach((r, i) => {
    if (!r.length) { o += `<path d="M0 ${y + 1}H${W.toFixed(1)}" stroke="#1b1b19" stroke-width=".25"/>`; y += 2; return; }
    if (i === 0) o += `<path d="M0 ${y + rh + 0.6}H${W.toFixed(1)}" stroke="#1b1b19" stroke-width=".3"/>`;
    else o += `<path d="M0 ${(y + rh + 0.6).toFixed(1)}H${W.toFixed(1)}" stroke="#d8d3c8" stroke-width=".12"/>`;
    let x = 0;
    r.forEach((c, j) => {
      const t = esc(c == null ? '' : c), right = i > 0 && j > 0 && num(c), head = i === 0;
      if (j === 0 && i > 0 && opts.swatch && opts.swatch(i)) o += `<rect x="0" y="${(y + 1.6).toFixed(1)}" width="3" height="3" fill="${opts.swatch(i)}"/>`;
      const mid = short[j], tx = mid ? x + wid[j] / 2 : right ? x + wid[j] - pad : x + (j ? pad : sw);
      o += `<text x="${tx.toFixed(1)}" y="${(y + rh - 0.9).toFixed(1)}" font-size="${head ? 2.3 : fsz}"${head ? ` font-family="${MONO}" letter-spacing=".2" fill="#6d6a63"` : ''}${mid ? ' text-anchor="middle"' : right ? ' text-anchor="end"' : ''}${opts.bold && opts.bold(i) ? ' font-weight="650"' : ''}>${head ? t.toUpperCase() : t}</text>`;
      x += wid[j];
    });
    y += rh + 1.2;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" data-table="1" viewBox="0 -1 ${W.toFixed(1)} ${(y + 2).toFixed(1)}" font-family="Inter, Helvetica, Arial, sans-serif" fill="#1b1b19">${o}</svg>`;
}
// A legend of swatches: rows [label, colour, kind ('box' | 'line' | 'dot')] → { svg, w, h } for frame({ legend }).
function swatches(rows) {
  const svg = rows.map(([t, c, k], i) => { const y = i * 5; return (k === 'line' ? `<rect y="${y + 1.4}" width="6" height="1.2" fill="${c}"/>` : k === 'dot' ? `<circle cx="3" cy="${y + 2}" r="1.6" fill="${c}"/>` : `<rect y="${y}" width="6" height="3.8" fill="${c}"/>`) + `<text x="9" y="${y + 3}" font-size="2.8">${esc(t)}</text>`; }).join('');
  return { svg, w: 70, h: rows.length * 5 };
}
// The sheet window for a page of cards: its drawings as panels, its figures and text as notes.
// o: { title, kicker, name, root (element holding the cards), statsRoot, notes(), panels(), subtitle(), sources, selector,
//   site() (the place of the figures, when it can differ from the one chosen now) }
function fromPage(o) {
  const at = () => (o.site && o.site()) || (window.ATools && ATools.getSite()) || {};
  return dialog({ title: o.title, name: o.name || 'sheet', site: at, build: p => {
    const site = at(), c = cards(o.root || document.querySelector('.canvas') || document.body, o);
    const notes = [...(o.notes ? [].concat(o.notes()) : []), ...stats(o.statsRoot), ...c.notes].filter(Boolean);
    return page({ w: p.w, h: p.h, kicker: o.kicker || 'a_tools', title: typeof o.sheetTitle === 'function' ? o.sheetTitle() : o.sheetTitle || o.title, subtitle: o.subtitle ? o.subtitle() : '',
      site: site.name || '', coords: site.lat != null ? coords(site.lat, site.lng) : '', notes, sources: typeof o.sources === 'function' ? o.sources() : o.sources, north: !!o.north,
      legend: typeof o.legend === 'function' ? o.legend() : o.legend, legendW: o.legendW, legendH: o.legendH, sheet: o.sheet, of: o.of, panels: (o.panels ? o.panels() : []).concat(c.panels) });
  } });
}

// ---------- The board ----------
// Drawings kept from any tool's sheet window for the Site Board, in IndexedDB (they can be megabytes).
// Each: { id, title, sub, tool, site, lat, lng, svg (the drawing area of the sheet, in its mm), aspect, signs, sources, at }.
const board = (() => {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open('atools-board', 1); r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('items', mode), st = t.objectStore('items'), out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }));
  return {
    add: it => tx('readwrite', st => st.put({ id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), ...it })),
    list: () => tx('readonly', st => st.getAll()).then(a => (a || []).sort((x, y) => x.at - y.at)),
    remove: id => tx('readwrite', st => st.delete(id)),
    clear: () => tx('readwrite', st => st.clear())
  };
})();
// The drawing area of a sheet as its own svg (the frame stays outside the view).
function crop(svg) {
  const m = /data-area="([^"]+)"/.exec(svg); if (!m) return { svg, aspect: 1.4 };
  const [x, y, w, h] = m[1].split(' ').map(Number);
  const out = svg.replace(/^([\s\S]*?<svg\b[^>]*?)\swidth="[^"]*mm"\s+height="[^"]*mm"/, '$1').replace(/(<svg\b[^>]*?)viewBox="[^"]*"/, `$1viewBox="${x} ${y} ${w} ${h}"`);
  return { svg: out, aspect: w / h };
}

// Today's date and a site's coordinates as the sheets write them.
const coords = (lat, lng) => `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`;

const api = { blocks, nice, PAPER, SCALES, size, layout, area, fit, paperFor, smallest, pageFor, atScale, frame, panels, page, body, inline, cards, stats, place, print, printHtml, withFonts, png, saveSvg, share, picker, dialog, fromPage, swatches, table, board, crop, getPaper, setPaper, coords, esc, lines };
if (typeof window !== 'undefined') window.ATSheet = api;
if (typeof module !== 'undefined') module.exports = api;
})();
