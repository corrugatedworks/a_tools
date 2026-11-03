// a_tools drawing sheets: one page language for every printed output.
// A nod to the drafting sheet (a double frame with grid references along the border, register marks, a ruled title
// block, an alternating scale bar, a stamped sheet number), set in Inter and JetBrains Mono on warm paper, with one
// accent colour. Any ISO size or a custom one, landscape or portrait; the drawing area is what is left of the page.
// ATSheet.PAPER, ATSheet.size(name, orient) → [w, h] mm; ATSheet.fit(extentM, scales, paper) → scales that fit.
// ATSheet.frame(opts) → { svg: string (open <svg> with paper, frame and title block; close it with '</svg>'), area: { x, y, w, h } }
//   opts: { w, h (mm), title, kicker, subtitle, site, scale, sheet: '06', of: '07', date, sources, north: true,
//           scaleBar: { m, scale }, accent, ink, paper, notes: [lines], legend: svg string (drawn in the block) }
(function () {
const PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function size(name = 'A3', orient = 'landscape', custom = null) {
  const [a, b] = name === 'custom' && custom ? custom : PAPER[name] || PAPER.A3;
  return orient === 'portrait' ? [Math.min(a, b), Math.max(a, b)] : [Math.max(a, b), Math.min(a, b)];
}
// Title block width and the margins, in mm, for a page w × h.
const layout = (w, h) => { const m = w >= 800 ? 14 : w >= 500 ? 11 : 8, tb = Math.min(110, Math.max(70, w * 0.2)); return { m, tb, gutter: m * 0.7 }; };
// The drawing area of a page (left of the title block), to size a map before drawing it.
function area(w, h) { const L = layout(w, h); return { x: L.m + 4, y: L.m + 4, w: w - 2 * L.m - 8 - L.tb - L.gutter, h: h - 2 * L.m - 8 }; }
// Scales (from a list) at which an extent of extentM metres fits the drawing area of the paper.
function fit(extentM, scales, paper = 'A3', orient = 'landscape') { const [w, h] = size(paper, orient), A = area(w, h), room = Math.min(A.w, A.h); return scales.filter(s => extentM * 1000 / s <= room); }
// The smallest ISO paper on which an extent fits at a scale.
function smallest(extentM, scale, orient = 'landscape') { return Object.keys(PAPER).reverse().find(p => fit(extentM, [scale], p, orient).length) || 'A0'; }

function frame(o) {
  const w = o.w || 420, h = o.h || 297, L = layout(w, h), m = L.m, ink = o.ink || '#1b1b19', paper = o.paper || '#f6f3ec', acc = o.accent || '#c8553d';
  const soft = '#6d6a63', faint = '#a8a398', f = w / 420;   // type grows a little with the page
  const fs = v => (v * Math.max(0.8, Math.min(1.6, Math.sqrt(f)))).toFixed(2);
  const A = area(w, h), tx = w - m - L.tb, ty = m, tw = L.tb, th = h - 2 * m;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="Inter, Helvetica, Arial, sans-serif" fill="${ink}">`;
  s += `<rect width="${w}" height="${h}" fill="${paper}"/>`;
  // Frame: a heavy outer line and a hairline inside it, with grid references in the band between.
  s += `<rect x="${m - 4}" y="${m - 4}" width="${w - 2 * m + 8}" height="${h - 2 * m + 8}" fill="none" stroke="${ink}" stroke-width="0.6"/>`;
  s += `<rect x="${m}" y="${m}" width="${w - 2 * m}" height="${h - 2 * m}" fill="none" stroke="${ink}" stroke-width="0.15"/>`;
  const cols = Math.max(4, Math.round((w - 2 * m) / 70)), rows = Math.max(3, Math.round((h - 2 * m) / 70));
  for (let i = 0; i < cols; i++) {
    const x0 = m + (w - 2 * m) * i / cols, x1 = m + (w - 2 * m) * (i + 1) / cols, cx = (x0 + x1) / 2;
    if (i) s += `<path d="M${x0.toFixed(1)} ${m - 4}V${m}M${x0.toFixed(1)} ${h - m}V${h - m + 4}" stroke="${ink}" stroke-width="0.15"/>`;
    s += `<text x="${cx.toFixed(1)}" y="${m - 1.2}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2)}" text-anchor="middle" fill="${soft}">${i + 1}</text><text x="${cx.toFixed(1)}" y="${h - m + 3}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2)}" text-anchor="middle" fill="${soft}">${i + 1}</text>`;
  }
  for (let j = 0; j < rows; j++) {
    const y0 = m + (h - 2 * m) * j / rows, y1 = m + (h - 2 * m) * (j + 1) / rows, cy = (y0 + y1) / 2 + 0.8, L1 = String.fromCharCode(65 + j);
    if (j) s += `<path d="M${m - 4} ${y0.toFixed(1)}H${m}M${w - m} ${y0.toFixed(1)}H${w - m + 4}" stroke="${ink}" stroke-width="0.15"/>`;
    s += `<text x="${m - 2}" y="${cy.toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2)}" text-anchor="middle" fill="${soft}">${L1}</text><text x="${w - m + 2}" y="${cy.toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2)}" text-anchor="middle" fill="${soft}">${L1}</text>`;
  }
  // Register marks at the corners, and fold marks along the edges.
  [[m / 2, m / 2], [w - m / 2, m / 2], [m / 2, h - m / 2], [w - m / 2, h - m / 2]].forEach(([x, y]) => { s += `<g stroke="${faint}" stroke-width="0.15" fill="none"><circle cx="${x}" cy="${y}" r="1.6"/><path d="M${x - 2.6} ${y}H${x + 2.6}M${x} ${y - 2.6}V${y + 2.6}"/></g>`; });
  // Title block: ruled cells from the top down; the sheet number stamped at the foot.
  s += `<g><rect x="${tx}" y="${ty}" width="${tw}" height="${th}" fill="${paper}" stroke="${ink}" stroke-width="0.15"/>`;
  const p = 4, X = tx + p; let y = ty + p;
  const rule = (yy, wgt = 0.15) => { s += `<path d="M${tx} ${yy.toFixed(1)}H${tx + tw}" stroke="${ink}" stroke-width="${wgt}"/>`; };
  // Lines of a text that fit the block at a type size (Inter is about half an em wide per character).
  const wrap = (t, size) => { const per = Math.floor((tw - 2 * p) / (+fs(size) * 0.5)), out = []; let line = ''; String(t).split(' ').forEach(wd => { if ((line + ' ' + wd).trim().length > per && line) { out.push(line.trim()); line = ''; } line += ' ' + wd; }); if (line.trim()) out.push(line.trim()); return out; };
  const label = (t, yy) => { s += `<text x="${X}" y="${yy.toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(1.9)}" letter-spacing=".25" fill="${soft}">${esc(t).toUpperCase()}</text>`; };
  const text = (t, yy, size, weight = 400, col = ink) => { s += `<text x="${X}" y="${yy.toFixed(1)}" font-size="${fs(size)}" font-weight="${weight}" fill="${col}">${esc(t)}</text>`; };
  // Kicker and the drawing's title.
  s += `<rect x="${X}" y="${y}" width="${fs(2.4)}" height="${fs(2.4)}" fill="${acc}"/>`;
  s += `<text x="${X + +fs(4)}" y="${(y + +fs(2.2)).toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2.1)}" letter-spacing=".4" fill="${acc}">${esc((o.kicker || 'Site analysis').toUpperCase())}</text>`;
  y += +fs(9); text(o.title || 'Drawing', y, 6.2, 650); y += +fs(5);
  if (o.subtitle) wrap(o.subtitle, 2.8, soft).forEach(l => { text(l, y, 2.8, 400, soft); y += +fs(3.8); });
  y += 2; rule(y, 0.3); y += +fs(5);
  // Site.
  label('Site', y); y += +fs(4); text(o.site || '', y, 3.2, 600); y += +fs(4);
  if (o.coords) { s += `<text x="${X}" y="${y.toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2.1)}" fill="${soft}">${esc(o.coords)}</text>`; y += +fs(4); }
  y += 1; rule(y); y += +fs(5);
  // Legend, if any, drawn by the caller into a group placed here.
  if (o.legend) { label('Legend', y); y += +fs(3); s += `<g transform="translate(${X} ${y.toFixed(1)}) scale(${fs(1)})">${o.legend}</g>`; y += (o.legendH || 30) * +fs(1); rule(y); y += +fs(5); }
  if (o.notes && o.notes.length) {
    label('Notes', y); y += +fs(4);
    const per = Math.floor((tw - 2 * p) / (+fs(2.5) * 0.52));
    o.notes.forEach(n => { const words = String(n).split(' '); let line = ''; words.forEach(wd => { if ((line + ' ' + wd).length > per) { text(line.trim(), y, 2.5, 400, ink); y += +fs(3.4); line = ''; } line += ' ' + wd; }); if (line.trim()) { text(line.trim(), y, 2.5, 400, ink); y += +fs(3.4); } y += +fs(1.4); });
    rule(y); y += +fs(5);
  }
  // Foot of the block, from the bottom up: stamp and sheet number, scale and date cells, north and scale bar, sources.
  const fy = ty + th, cellH = +fs(12);
  rule(fy - cellH, 0.3); rule(fy - 2 * cellH);
  s += `<path d="M${tx + tw / 2} ${fy - 2 * cellH}V${fy - cellH}" stroke="${ink}" stroke-width="0.15"/>`;
  label('Scale', fy - 2 * cellH + +fs(4)); s += `<text x="${X}" y="${(fy - cellH - +fs(3)).toFixed(1)}" font-size="${fs(4)}" font-weight="650">${o.scale ? '1:' + o.scale : 'NTS'}</text>`;
  s += `<text x="${tx + tw / 2 + p}" y="${(fy - 2 * cellH + +fs(4)).toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(1.9)}" letter-spacing=".25" fill="${soft}">DATE</text><text x="${tx + tw / 2 + p}" y="${(fy - cellH - +fs(3)).toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2.6)}">${esc(o.date || new Date().toISOString().slice(0, 10))}</text>`;
  // The stamp: a ring with the tool's mark, and the sheet number set large beside it.
  const sx = X + +fs(19), sy = fy - cellH / 2 + +fs(0.6), r = +fs(4.4);
  s += `<g transform="rotate(-8 ${sx} ${sy})"><circle cx="${sx}" cy="${sy}" r="${r}" fill="none" stroke="${acc}" stroke-width="0.35"/><circle cx="${sx}" cy="${sy}" r="${(r * 0.78).toFixed(2)}" fill="none" stroke="${acc}" stroke-width="0.15"/>`
    + `<text x="${sx}" y="${(sy + +fs(0.9)).toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2.1)}" font-weight="600" text-anchor="middle" fill="${acc}">a_t</text></g>`;
  label('Sheet', fy - cellH + +fs(4)); s += `<text x="${tx + tw - p}" y="${(fy - +fs(3)).toFixed(1)}" font-size="${fs(8)}" font-weight="700" text-anchor="end" letter-spacing="-.2">${esc(o.sheet || '01')}<tspan font-size="${fs(3.2)}" font-weight="400" fill="${soft}"> / ${esc(o.of || '01')}</tspan></text>`;
  // North arrow and scale bar above the cells.
  let by = fy - 2 * cellH - +fs(5);
  if (o.scaleBar && o.scaleBar.scale) {
    const mm = 1000 / o.scaleBar.scale, bar = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find(v => v * mm >= tw * 0.45) || 2000, bw = bar * mm, seg = 5, sw = bw / seg;
    for (let k = 0; k < seg; k++) s += `<rect x="${(X + k * sw).toFixed(2)}" y="${(by - 2).toFixed(1)}" width="${sw.toFixed(2)}" height="2" fill="${k % 2 ? paper : ink}" stroke="${ink}" stroke-width="0.15"/>`;
    s += `<text x="${X}" y="${(by - 3.2).toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2)}">0</text><text x="${(X + bw).toFixed(1)}" y="${(by - 3.2).toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(2)}" text-anchor="middle">${bar} m</text>`;
  }
  if (o.north !== false) {
    const nx = tx + tw - p - +fs(5), ny = by - +fs(6), nr = +fs(4.2);
    s += `<g transform="translate(${nx} ${ny})"><circle r="${nr}" fill="none" stroke="${ink}" stroke-width="0.15"/><path d="M0 ${-nr}L${(nr * 0.38).toFixed(2)} ${(nr * 0.55).toFixed(2)}L0 ${(nr * 0.25).toFixed(2)}Z" fill="${ink}"/><path d="M0 ${-nr}L${(-nr * 0.38).toFixed(2)} ${(nr * 0.55).toFixed(2)}L0 ${(nr * 0.25).toFixed(2)}Z" fill="none" stroke="${ink}" stroke-width="0.2"/>`
      + `<text y="${(-nr - 1.2).toFixed(1)}" font-size="${fs(2.6)}" font-weight="700" text-anchor="middle">N</text></g>`;
  }
  by -= +fs(12);
  if (o.sources) {
    const per = Math.floor((tw - 2 * p) / (+fs(1.9) * 0.52)), words = String(o.sources).split(' '), lines = []; let line = '';
    words.forEach(wd => { if ((line + ' ' + wd).length > per) { lines.push(line.trim()); line = ''; } line += ' ' + wd; }); if (line.trim()) lines.push(line.trim());
    lines.reverse().forEach((l, i) => { s += `<text x="${X}" y="${(by - i * +fs(2.7)).toFixed(1)}" font-size="${fs(1.9)}" fill="${soft}">${esc(l)}</text>`; });
    s += `<text x="${X}" y="${(by - lines.length * +fs(2.7) - 0.6).toFixed(1)}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="${fs(1.9)}" letter-spacing=".25" fill="${soft}">SOURCES</text>`;
  }
  s += '</g>';
  return { svg: s, area: A, page: [w, h] };
}

window.ATSheet = { PAPER, size, area, fit, smallest, frame, esc };
})();
