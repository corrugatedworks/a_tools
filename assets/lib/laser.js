// a_tools laser files: plate sheets as vector layers (Cut, Score, Numbers) and writers for SVG, DXF, LightBurn
// (.lbrn2) and a vector PDF for Trotec / Epilog print drivers. Numbers are drawn with a single-stroke font, so they
// engrave as lines and need no font on the laser computer.
// Sheets come from ATExport.pack: [{ items: [{ p: piece, dx, dy }], over }]; a piece is
//   { outer, holes, score: [rings], lines: [open polylines], cut: [rings], label, labelAt, nums: [{ text, at, h }] }
// in millimetres, y up.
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
};
// Polylines of a text of cap height h (digit height), anchored at x, y: align 'middle' centres it on (x, y).
function strokeText(text, x, y, h, align = 'middle') {
  const s = h / 6, adv = 5.2 * s, chars = String(text).toLowerCase().split('').filter(c => G[c]);
  const w = chars.length * adv - 1.2 * s, x0 = align === 'middle' ? x - w / 2 : x, y0 = align === 'middle' ? y - h / 2 : y, out = [];
  chars.forEach((c, k) => G[c].forEach(st => out.push(st.map(([u, v]) => [x0 + k * adv + u * s, y0 + v * s]))));
  return out;
}

// ---------- Sheet layers ----------
// → { cut: [{ pts, closed }], score: [...], num: [...] } in sheet millimetres (y up).
function layers(sheet) {
  const cut = [], score = [], num = [];
  sheet.items.forEach(it => {
    const p = it.p, mv = r => r.map(([x, y]) => [x + it.dx, y + it.dy]);
    [p.outer, ...(p.holes || []), ...(p.cut || [])].forEach(r => cut.push({ pts: mv(r), closed: true }));
    (p.score || []).forEach(r => score.push({ pts: mv(r), closed: true }));
    (p.lines || []).forEach(l => score.push({ pts: mv(l), closed: false }));
    if (p.labelAt) strokeText(p.label, p.labelAt[0] + it.dx, p.labelAt[1] + it.dy, p.labelH || 4).forEach(l => num.push({ pts: l, closed: false }));
    (p.nums || []).forEach(t => strokeText(t.text, t.at[0] + it.dx, t.at[1] + it.dy, t.h || 2).forEach(l => num.push({ pts: l, closed: false })));
  });
  return { cut, score, num };
}
const LAYERS = [['cut', 'Cut', '#ff0000', [255, 0, 0]], ['score', 'Score', '#0000ff', [0, 0, 255]], ['num', 'Numbers', '#000000', [0, 0, 0]]];

// ---------- SVG ----------
function svg(sheets, W, H, title) {
  const gap = 30, tw = sheets.length * (W + gap) - gap, th = H + 24, f = v => v.toFixed(2);
  const d = l => 'M' + l.pts.map(([x, y]) => f(x) + ',' + f(H - y)).join('L') + (l.closed ? 'Z' : '');
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}mm" height="${th}mm" viewBox="0 0 ${tw} ${th}">\n<title>${title}</title>\n`;
  sheets.forEach((sh, k) => {
    const L = layers(sh);
    s += `<g id="sheet-${k + 1}" transform="translate(${k * (W + gap)} 0)">\n<rect id="sheet-${k + 1}-frame" width="${W}" height="${H}" fill="none" stroke="#999999" stroke-width="0.1" stroke-dasharray="2 2"/>\n`;
    s += `<text x="0" y="${H + 8}" font-family="Arial" font-size="5" fill="#999999">Sheet ${k + 1} of ${sheets.length}${sh.over ? ' (piece larger than the sheet)' : ''}</text>\n`;
    // Engrave and score first, cut last, so pieces stay in place until they are cut free.
    s += `<g id="sheet-${k + 1}-numbers" fill="none" stroke="#000000" stroke-width="0.1">` + L.num.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-score" fill="none" stroke="#0000ff" stroke-width="0.1">` + L.score.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n';
    s += `<g id="sheet-${k + 1}-cut" fill="none" stroke="#ff0000" stroke-width="0.1">` + L.cut.map(l => `<path d="${d(l)}"/>`).join('') + '</g>\n</g>\n';
  });
  return s + '</svg>\n';
}

// ---------- DXF (R12, millimetres; layers CUT, SCORE, NUMBERS, SHEET) ----------
const f3 = v => (Math.round(v * 1000) / 1000).toString();
function dxf(sheets, W, H) {
  const gap = 30, o = ['999', 'a_tools laser plates, millimetres. CUT red, SCORE blue, NUMBERS black (engrave as lines).', '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '4',
    '0', 'LAYER', '2', 'CUT', '70', '0', '62', '1', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SCORE', '70', '0', '62', '5', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'NUMBERS', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'SHEET', '70', '0', '62', '8', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (L, l, ox) => { o.push('0', 'POLYLINE', '8', L, '66', '1', '10', '0', '20', '0', '30', '0', '70', l.closed ? '1' : '0'); l.pts.forEach(([x, y]) => o.push('0', 'VERTEX', '8', L, '10', f3(x + ox), '20', f3(y), '30', '0')); o.push('0', 'SEQEND', '8', L); };
  sheets.forEach((sh, k) => {
    const ox = k * (W + gap), L = layers(sh);
    poly('SHEET', { pts: [[0, 0], [W, 0], [W, H], [0, H]], closed: true }, ox);
    L.num.forEach(l => poly('NUMBERS', l, ox)); L.score.forEach(l => poly('SCORE', l, ox)); L.cut.forEach(l => poly('CUT', l, ox));
  });
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\n') + '\n';
}

// ---------- LightBurn (.lbrn2) ----------
// Three layers: 00 Cut (red, cut through), 01 Score (blue, light line), 02 Numbers (black, light line). Power and
// speed are placeholders to set for the material; the sheets sit side by side in the workspace.
function lbrn2(sheets, W, H, { title = '' } = {}) {
  const gap = 30, f = v => v.toFixed(3), esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const setting = (i, name, power, speed, pri) => `    <CutSetting type="Cut">\n        <index Value="${i}"/>\n        <name Value="${name}"/>\n        <minPower Value="${power}"/>\n        <maxPower Value="${power}"/>\n        <speed Value="${speed}"/>\n        <priority Value="${pri}"/>\n    </CutSetting>\n`;
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<LightBurnProject AppVersion="1.4.03" FormatVersion="1" MaterialHeight="0" MirrorX="False" MirrorY="False">\n    <Notes ShowOnLoad="0" Notes="${esc(title + '. a_tools laser plates in mm. Set power and speed for your material: Cut goes through, Score and Numbers only mark. Numbers and Score run before Cut.')}"/>\n`;
  s += setting(0, 'Cut', 60, 10, 2) + setting(1, 'Score', 15, 100, 1) + setting(2, 'Numbers', 12, 120, 0);
  const shape = (l, idx, ox) => {
    const v = l.pts.map(([x, y]) => `V${f(x + ox)} ${f(y)}c0x1c1x1`).join(''), n = l.pts.length;
    const prims = [...Array(l.closed ? n : n - 1)].map((_, i) => `L${i} ${(i + 1) % n}`).join('');
    return `    <Shape Type="Path" CutIndex="${idx}">\n        <XForm>1 0 0 1 0 0</XForm>\n        <VertList>${v}</VertList>\n        <PrimList>${prims}</PrimList>\n    </Shape>\n`;
  };
  sheets.forEach((sh, k) => {
    const ox = k * (W + gap), L = layers(sh);
    L.num.forEach(l => { s += shape(l, 2, ox); }); L.score.forEach(l => { s += shape(l, 1, ox); }); L.cut.forEach(l => { s += shape(l, 0, ox); });
  });
  return s + '</LightBurnProject>\n';
}

// ---------- Vector PDF: one page per sheet, hairlines in pure RGB (red cut, blue score, black numbers) ----------
async function pdf(sheets, W, H, { title = '', hairline = 0.001 } = {}) {
  const pt = 72 / 25.4, enc = new TextEncoder(), objs = [];
  const add = body => { objs.push(body); return objs.length; };
  const deflate = async str => { const cs = new Blob([enc.encode(str)]).stream().pipeThrough(new CompressionStream('deflate')); return new Uint8Array(await new Response(cs).arrayBuffer()); };
  const catalog = add(null), pages = add(null), kids = [];
  for (const sh of sheets) {
    const L = layers(sh), f = v => v.toFixed(3);
    let c = `${f(pt)} 0 0 ${f(pt)} 0 0 cm ${hairline} w 1 J 1 j\n`;
    LAYERS.forEach(([k, , , [r, g, b]]) => {
      if (!L[k].length) return;
      c += `${r / 255} ${g / 255} ${b / 255} RG\n`;
      L[k].forEach(l => { c += l.pts.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? 'l' : 'm'}`).join(' ') + (l.closed ? ' h' : '') + ' S\n'; });
    });
    const data = await deflate(c);
    const content = add({ dict: `<< /Length ${data.length} /Filter /FlateDecode >>`, data });
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${(W * pt).toFixed(2)} ${(H * pt).toFixed(2)}] /Contents ${content} 0 R /Resources << >> >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${title.replace(/[()\\]/g, '').replace(/[^\x20-\x7e]/g, '?')}) /Producer (a_tools) >>`);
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

window.ATLaser = { strokeText, layers, svg, dxf, lbrn2, pdf, LAYERS };
})();
