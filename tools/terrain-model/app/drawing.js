// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the plan drawn to scale. The list of parts is in ../app.js.
import './geodata.js';   // first, so that the parts run in the order of ../app.js
import { $, M, modelText, rad, segVal, MS } from './site.js';
import { contours, CUT, spans } from './area.js';
import { busyWhile, dlg, msg, result, syncSoon } from './frame.js';
import { viewPx } from './export.js';
import { contourInterval, coverClause, ownCredit } from './build.js';
import { demCredit, GRID_KINDS, gridMap, isDark, lcRamp, lineLook, mapColor, sty, STYLE } from './paint.js';
import { buildingTris, gridOut, heavy, shadowsOut, sun, sunTz, VX } from './view.js';
import { layoutNames, NAME, named, spotOf } from './labels.js';
import { fmtH } from './inspect.js';
import { seasonText } from './report.js';
import { analysisPolys, lcPolys, outlinesReady, slrPolys } from './geodata.js';
import { laserInfo, laserUi, sheetWH } from './laser.js';
import { PARCEL, UNDER } from './files.js';
import { many, planLeftOut, sectionNeeds, sectionSize, sectionSvg, sideRoom } from './sectiondraw.js';
import { PROG } from './layout.js';
import { MINE_COLOR, mineIn } from './mine.js';
import { asBlocks } from './ready.js';
import { sunDayText, sunLimit, sunning, sunNow, sunReady, sunSvg } from './sunplan.js';

// ---------- Plan drawing to scale ----------
// The page: ISO paper and orientation, laid out by ATSheet (frame, title block and the drawing area).
const SCALES = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];   // 1, 2, 5 in every decade
const MORE = [100, 200, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000];   // for models, where 1:2500 is usual too
const paperWH = () => ATSheet.size($('pPaper').value, $('pOrient').value);
const cutting = () => $('pWhat').value === 'section' && !!M, drawn = s => (cutting() ? sectionSize(s) : [MS(), MS()]);   // metres
const inPaper = (s, way = $('pOrient').value) => { const [pw, ph] = ATSheet.size($('pPaper').value, way), A = ATSheet.area(pw, ph, { legend: true }), [w, h] = drawn(s), side = cutting() ? sideRoom() : 0; return w * 1000 / s + side <= A.w + 0.01 && h * 1000 / s + side <= A.h + 0.01; };
// The scales are three buttons and a number: the buttons are the largest scale that fits, one larger and one smaller. A
// typed scale stays, also when it does not fit: the page says so. auto: the scales chosen here and not by the person.
// The paper follows the drawing in the same way: the smallest that holds it at its scale, until the person chooses one.
// #pOwn keeps what the person chose, also in a project and a link: p the paper, o the way it stands.
const auto = {}, own = k => $('pOwn').value.includes(k), mine = k => { if (!own(k)) $('pOwn').value += k; }, model = () => (M ? spans(M.half) : [MS(), MS()]);
function scales(id, list, fits, built, el = $(id), larger = 1) {
  let k = list.findIndex(fits); if (k < 0) k = list.length - 1;
  const from = Math.max(0, Math.min(list.length - 3, k - larger)), three = list.slice(from, from + 3), box = document.querySelector(`[data-scales="${id}"]`), key = three.join();
  if (box.dataset.k !== key) { box.dataset.k = key; box.dataset.for = id; box.innerHTML = three.map(s => `<button type="button" data-v="${s}">1:${s}</button>`).join(''); }
  if (!el.value || el.value === String(auto[id]) || (built && !fits(+el.value))) { auto[id] = list[k]; el.value = list[k]; }
}
const BIG = 'A2';   // the scale is chosen for this paper
function sheetFor(built) {
  if (sunning()) { if (!own('p')) $('pPaper').value = 'A3'; if (!own('o')) $('pOrient').value = 'landscape'; return; }   // its maps are not to scale
  if (!own('p')) { $('pPaper').value = BIG; if (!own('o')) $('pOrient').value = 'landscape'; }
  const both = cutting() && !own('p') && !own('o') ? ['landscape', 'portrait'] : [$('pOrient').value];
  scales('pScale', SCALES, s => both.some(v => inPaper(s, v)), built); fitPaper();
}
function fitPaper() {
  if (own('p')) return;
  // Sections may also stand on an upright paper, where that one is smaller, until the person chooses.
  const s = +$('pScale').value, side = cutting() ? sideRoom() : 0, both = !own('o') ? (cutting() ? ['landscape', 'portrait'] : ['landscape']) : [$('pOrient').value];
  for (const { size: [w, h], most = 'A0' } of cutting() ? sectionNeeds(s) : [{ size: drawn(s) }]) for (const p of ['A4', 'A3', 'A2', 'A1', 'A0']) {
    // Of two ways that hold the drawing, the one that it fills better.
    const free = v => { const A = ATSheet.area(...ATSheet.size(p, v), { legend: true }), x = 1 - (w * 1000 / s + side) / A.w, y = 1 - (h * 1000 / s + side) / A.h; return Math.min(x, y) < -1e-4 ? 9 : Math.max(x, y); }, o = both.slice().sort((a, b) => free(a) - free(b))[0];
    if (free(o) < 9) { $('pPaper').value = p; $('pOrient').value = o; return; } if (p === most) break;
  }
  $('pPaper').value = BIG;
}
export function scaleOptions(built = false) {   // built: another place was built, so a scale that no longer fits is chosen again
  const mm = s => model().map(v => v * 1000 / s), [W, H] = sheetWH('lSheet');
  sheetFor(built);
  scales('lScale', MORE, s => { const [w, h] = mm(s); return (w <= W - 10 && h <= H - 10) || (h <= W - 10 && w <= H - 10); }, built);
  // The print keeps its scale when another place is built; only the buttons follow the size of the model.
  const x = $('xStl'), was = x.value; scales('xStl', MORE, s => Math.max(...mm(s)) <= 256, false, x, 0); x.value = was;
  planNote();
  if (document.querySelector('.dl[data-tab="laser"]').hidden) laserUi(); else laserInfo();   // the plates take seconds on a dense site: they wait for their tab
}
$('pPaper').addEventListener('change', () => { mine('p'); scaleOptions(); });
$('pOrient').addEventListener('change', () => { mine('o'); scaleOptions(); });
['secN', 'secPlan', 'secLine', 'secDeep', 'secDims'].forEach(id => $(id).addEventListener('change', () => { auto.pScale = +$('pScale').value; scaleOptions(); }));
$('pFile').addEventListener('change', () => planNote());
['sShadow', 'sGrid', 'pShadow', 'pGrid'].forEach(id => $(id).addEventListener('change', previewSoon));
// The size of This view is that of the view on the screen.
new ResizeObserver(() => { if (M && $('pWhat').value === 'view') planNote(); }).observe($('stage'));
['sunOn', 'mine'].forEach(id => $(id).addEventListener('change', () => { if (sunning()) planNote(); }));
$('pScale').addEventListener('change', () => { auto.pScale = 0; fitPaper(); planNote(); });
$('lScale').addEventListener('change', () => { auto.lScale = 0; });
function planNote() {
  const what = $('pWhat').value; previewSoon();
  if (what === 'view') { if ($('pFile').value === 'svg') return result('planNote', { nums: [['A3 or smaller', 'size']] }); const [w, h] = viewPx(); return result('planNote', { nums: [[`${w} × ${h}`, 'pixels']] }); }
  if (what === 'sun') return result('planNote', { nums: [[sunDayText(), 'sun'], [$('pPaper').value, 'paper']], warn: [sunLimit()].filter(Boolean) });
  const s = +$('pScale').value, cm = v => String(+(v / s * 100).toFixed(1)), [w, h] = drawn(s), over = !inPaper(s), n = cutting() ? many() : 1;
  result('planNote', { nums: [[`${cm(w)} × ${cm(h)} cm`, n > 1 ? n + ' sections' : what], ['1:' + s, 'scale'], [$('pPaper').value, 'paper']], warn: over ? [n > 1 ? `The ${n} sections do not fit on this paper. Choose fewer sections, a smaller scale or a larger paper size.` : `The ${what} does not fit on this paper. Choose a smaller scale or a larger paper size.`] : cutting() && planLeftOut() ? ['There is no room for the plan on this paper. Choose a smaller scale or a larger paper size.'] : [] });
}
export const sheetSvg = () => (sunning() ? sunSvg() : cutting() ? sectionSvg() : planSvg());
// The sheet as a picture shows it: like the view, white lines on dark with Linework in the dark theme (without a map, whose
// colours have a meaning, and not the sun drawing). White becomes the dark of the view, black its light
// lines, and every grey stays between them, so that no tone falls together with the ground. The .pdf and the .svg stay dark on white, for paper.
export const pictureSvg = () => { const s = sheetSvg(); return !sunning() && lineLook() && isDark() && !$('mapOn').value ? s.replace(/<\/svg>\s*$/, [['#ffffff', 'difference'], ['#e1e0dd', 'multiply'], ['#1b1c1e', 'screen']].map(([c, m]) => `<rect width="100%" height="100%" fill="${c}" style="mix-blend-mode:${m}"/>`).join('') + '</svg>') : s; };
// The sheet at 300 dots an inch; a large one at as many as a browser can hold.
export const sheetPng = () => { const [w, h] = paperWH(); return ATSheet.png(pictureSvg(), null, Math.min(300, Math.sqrt(6e7 / (w * h)) * 25.4)); };
window.addEventListener('atools:theme', () => previewSoon());
// The sheet as it will be saved, small, on the page; it follows the paper, the scale and the cut.
let prevT = 0, prevUrl = '';
export function previewSoon() { clearTimeout(prevT); prevT = setTimeout(preview, 350); }
async function preview() {
  const on = () => M && PROG === 'plan' && $('pWhat').value !== 'view'; if (!on()) return;
  $('sheetBox').classList.toggle('old', sunning() && !sunNow());   // the sheet from before stands there, pale, until the new one is ready
  if (sunning() && !sunNow()) {   // beside the page, so that the building can be changed meanwhile; the page says that it is being worked out
    try { await sunReady().done; } catch (e) { if (!e.stopped) { console.warn(e); msg('The sun could not be worked out.', '', { warn: 1, id: 'sun' }); } return; }
    if (sunNow() && on() && sunning()) { $('sheetBox').classList.remove('old'); show(); syncSoon(); } return;
  }
  if (heavy() && !sunning()) return busyWhile('Drawing the sheet', async b => { const m = M, j = outlinesReady(); b.stop(j.stop); try { await j.done; } catch (e) { if (!e.stopped) throw e; return; } if (M === m && on()) show(); }, { now: true });
  show();
}
let shown = 0;
async function show() {
  const my = ++shown;
  try { const svg = await ATSheet.withFonts($('pFile').value === 'png' ? pictureSvg() : sheetSvg()); if (my !== shown) return; const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); $('sheetImg').src = url; if (prevUrl) URL.revokeObjectURL(prevUrl); prevUrl = url; } catch (e) { console.warn(e); }
}
$('sheetBox').addEventListener('click', () => { if ($('sheetImg').src) dlg(`<img class="sheet" src="${$('sheetImg').src}" alt="The sheet"><button type="button" class="btn qt wide" data-close>Close</button>`); });
$('pWhat').addEventListener('change', () => { auto.pScale = +$('pScale').value; scaleOptions(); });
$('secPos').addEventListener('input', () => { if (cutting()) setTimeout(planNote); }); $('secFlip').addEventListener('change', () => { if (cutting()) planNote(); });
$('secDir').addEventListener('click', () => { if (cutting()) setTimeout(scaleOptions); });   // another cut has another length
scaleOptions();
// The colours of the drawings: white roofs and almost no colour, soft greens with Atlas, the tones of timber with the wood
// model. leaf: trees from above (fill, its opacity, line); tree: trees from the side; dot: the marks on the ground.
const BARE = { farmland: '#fafaf7', grass: '#f8f8f6', park: '#f6f6f3', orchard: '#f8f8f6', vineyard: '#fafaf7', scrub: '#f3f3f0', wood: '#f0f0ec', wetland: '#f1f4f4', sand: '#fcfbf9', sport: '#fafaf8' };
const PALE = { ground: '#ffffff', water: '#e2e9ec', waterLine: '#a9b4b8', cover: BARE, house: '#ffffff', road: '#ffffff', path: '#ffffff', roadEdge: '#aaa79f', leaf: ['#ffffff', 0.55, '#7b7972'], tree: '#8f8e88', dot: '#8d8b84', dark: '#74726c', base: '#efeeeb' };
const TONES = {
  map: PALE, ink: PALE,
  atlas: { ...PALE, ground: '#f3f4e9', base: '#e9ead9', water: '#d3e0e3', cover: { farmland: '#efeedb', grass: '#e7ebd6', park: '#e1e7cd', orchard: '#dfe6ca', vineyard: '#ecebd4', scrub: '#dbe2c6', wood: '#d3dcbc', wetland: '#dbe6df', sand: '#f6f1e2', sport: '#e9edda' }, leaf: ['#a3b388', 0.6, '#6f7f5a'], tree: '#8b9d72', dot: '#8f9c78' },
  wood: { house: '#f4e6cd', leaf: ['#b98c55', 0.55, '#7a5228'], tree: '#9c6e3c', dot: '#8f6334', dark: '#6e4a24', base: '#d9b98a', water: '#8f6334', cover: { farmland: '#dab784', grass: '#c39a63', park: '#b98c55', orchard: '#b98c55', vineyard: '#d0aa74', scrub: '#ab7d48', wood: '#9c6e3c', wetland: '#a5784a', sand: '#e2c598', sport: '#c39a63' } },
};
export const sheetSty = () => { const k = segVal('style'), a = k === 'sat' ? 'atlas' : k; return { ...(k === 'sat' ? STYLE.atlas : sty()), ...(TONES[a] || TONES.map) }; };
const INK = '#1f1e1b';
// ---------- Symbols ----------
// A number from 0 to 1 that is always the same for the same place, so that a drawing looks the same each time.
const chance = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }, n3 = v => +v.toFixed(3);
const rayOf = (a, r) => `${n3(Math.cos(a) * r)},${n3(Math.sin(a) * r)}`, TAU = 2 * Math.PI;
const usual = mm => { const l = M.trees.filter(t => t.kind !== 'shrub').map(t => t.r).sort((a, b) => a - b); return Math.max(0.05, (l[l.length >> 1] || 3) * mm); };   // the usual radius of a tree in mm
// Trees from above, of radius 1: a crown with branches, a conifer with needles, a shrub. w: the width of the line.
function crown(i, w, far) {
  const n = 12 + i, c = Array.from({ length: n }, (_, k) => [(k + 0.5 * chance(k, i)) / n * TAU, 0.88 + 0.12 * chance(k, i + 9)]), edge = c.map(([a, r], k) => { const q = c[(k + 1) % n]; return (k ? '' : 'M' + rayOf(a, r)) + `A0.2,0.2 0 0 1 ${rayOf(q[0], q[1])}`; }).join('') + 'Z';
  let arms = ''; for (let k = 0; k < 8; k++) { const a = (k + 0.6 * chance(k, i + 20)) / 8 * TAU, r = 0.6 + 0.22 * chance(k, i + 30), m = r * 0.5; arms += `M0,0L${rayOf(a + 0.12, m)}L${rayOf(a, r)}M${rayOf(a + 0.12, m)}L${rayOf(a + 0.45, r * 0.92)}M${rayOf(a + 0.06, r * 0.72)}L${rayOf(a - 0.24, r * 1.04)}`; }
  return `<g id="crown${i}" stroke-linejoin="round" stroke-linecap="round"><path d="${edge}" stroke-width="${n3(w)}"/>${far ? '' : `<path d="${arms}" fill="none" stroke-width="${n3(w * 0.6)}"/>`}</g>`;
}
const needles = (w, far) => `<g id="crownC" stroke-linejoin="round"><path d="${Array.from({ length: 32 }, (_, k) => (k ? 'L' : 'M') + rayOf(k / 32 * TAU, k % 2 ? 0.8 : 1)).join('')}Z" stroke-width="${n3(w)}"/>${far ? '' : `<path d="${Array.from({ length: 16 }, (_, k) => 'M' + rayOf(k / 16 * TAU, 0.12) + 'L' + rayOf(k / 16 * TAU, 0.86)).join('')}" fill="none" stroke-width="${n3(w * 0.6)}"/>`}</g>`;
// The marks on green land: dots, closer together in woods, and furrows on fields. On a small scale they stay as they are.
const dots = (id, n, d, colour) => `<pattern id="${id}" width="${d}" height="${d}" patternUnits="userSpaceOnUse"><path d="${Array.from({ length: n }, (_, k) => `M${n3(0.2 + chance(k, n) * (d - 0.4))},${n3(0.2 + chance(n, k + 3) * (d - 0.4))}h0`).join('')}" fill="none" stroke="${colour}" stroke-width="0.19" stroke-linecap="round"/></pattern>`;
const MARK = { farmland: 'rows', vineyard: 'rows', orchard: 'rows', grass: 'dots', park: 'dots', sport: 'dots', wetland: 'dots', wood: 'dotsW', scrub: 'dotsW' };
export function planDefs(mm, st) {
  const r = usual(mm), far = r < 1.2, w = Math.min(0.12, (far ? 0.045 : 0.075) / r);   // small trees have no branches
  return [0, 1, 2, 3].map(i => crown(i, w, far)).join('') + needles(w, far) + `<circle id="crownS" r="1" stroke-width="${n3(w)}"/>` + dots('dots', 110, 12, st.dot) + dots('dotsW', 230, 12, st.dot) + `<pattern id="rows" width="1.1" height="1.1" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><path d="M0.5,0V1.1" stroke="${st.dot}" stroke-opacity="0.6" stroke-width="0.06"/></pattern>`;
}
export const planTree = (t, x, y, r) => { const id = r < 0.5 || t.kind === 'shrub' ? 'S' : t.kind === 'conifer' ? 'C' : Math.floor(chance(t.x, t.y) * 4); return `<use xlink:href="#crown${id}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${Math.round(chance(t.y, t.x) * 360)}) scale(${r.toFixed(2)})"/>`; };
const woods = () => M.trees.length > 1500;   // so many trees are drawn lighter, so that a wood does not become one dark area
export const leafAttrs = st => `fill="${st.leaf[0]}" fill-opacity="${st.leaf[1]}" stroke="${st.leaf[2]}"${woods() ? ' stroke-opacity="0.6"' : ''}`;
// Trees from the side, one wide to each side of the trunk and one high: soft crowns of a few areas that lie over each
// other. The colour comes from where they are used.
const blob = (x, y, rx, ry, s, n = 9) => { const c = Array.from({ length: n }, (_, k) => { const a = k / n * TAU, r = 0.84 + 0.16 * chance(k, s); return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r]; }); return c.map((p, k) => { const q = c[(k + 1) % n]; return (k ? '' : `M${n3(p[0])},${n3(p[1])}`) + `A${n3(rx * 0.42)},${n3(ry * 0.42)} 0 0 1 ${n3(q[0])},${n3(q[1])}`; }).join('') + 'Z'; };
const sideTree = i => `<g id="tree${i}"><path d="M-0.05,0L-0.025,-0.5H0.025L0.05,0Z" fill-opacity="0.9"/><path d="${blob(0, -0.61, 0.88, 0.37, i + 1, 13)}" fill-opacity="0.5"/>${[0, 1, 2, 3, 4].map(k => `<path d="${blob(-0.5 + 0.25 * k + 0.16 * (chance(k, i) - 0.5), -0.5 - 0.3 * chance(k, i + 5), 0.32 + 0.14 * chance(k, i + 7), 0.14 + 0.06 * chance(i, k), k + 7 * i)}" fill-opacity="0.32"/>`).join('')}</g>`;
export const sideDefs = () => [0, 1, 2, 3].map(sideTree).join('') + `<g id="treeC"><path d="M-0.04,0V-0.2H0.04V0Z" fill-opacity="0.9"/><path d="M0,-1${[0.3, 0.52, 0.72, 0.9].map((r, k) => `L${r},${n3(-0.76 + k * 0.2)}L${n3(r * 0.62)},${n3(-0.77 + k * 0.2)}`).join('')}L-0.56,-0.17${[0.9, 0.72, 0.52, 0.3].map((r, k) => `L${-r},${n3(-0.16 - k * 0.2)}L${n3(-[0.45, 0.32, 0.19, 0][k])},${n3(k < 3 ? -0.37 - k * 0.2 : -1)}`).join('')}Z" fill-opacity="0.6"/><path d="M0,-1L0.42,-0.2H0Z" fill-opacity="0.25"/></g><g id="treeS"><path d="${blob(0, -0.48, 1, 0.5, 3, 8)}" fill-opacity="0.5"/></g>`;
export const sideTreeAt = (t, x, y, r, h, more) => `<use xlink:href="#tree${t.kind === 'shrub' ? 'S' : t.kind === 'conifer' ? 'C' : Math.floor(chance(t.x, t.y) * 4)}" transform="translate(${x} ${y}) scale(${(chance(t.y, t.x) < 0.5 ? -r : r).toFixed(2)} ${h.toFixed(2)})" ${more}${woods() ? ' opacity="0.5"' : ''}/>`;
// ---------- Light ----------
// The way to the sun of the view, or to the usual one of the place when that one is down; the shadows of blocks on level ground, as rings to unite.
export const lightNow = () => { const s = sun.position.clone().normalize(); return sun.intensity > 0 && s.z > 0.08 ? [s.x, s.y, s.z] : ATSun.usual(M.site.lat).vec; };
export function castBy(r, h, light) { const dx = -light[0] / light[2] * h, dy = -light[1] / light[2] * h, out = [r, r.map(p => [p[0] + dx, p[1] + dy])]; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; out.push([p, q, [q[0] + dx, q[1] + dy], [p[0] + dx, p[1] + dy]]); }); return out; }
const unite = rr => (rr.length ? ATLaser.asRegions(ATLaser.outlines(rr)) : []);
// The shadows of higher buildings on lower flat roofs, on sites where that does not take long.
function roofShadows(bs, light) {
  if (bs.length > 6000) return []; const S = 80, cells = new Map(), out = [], k = Math.hypot(light[0], light[1]) / light[2], box = b => b.outer.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const all = bs.map(b => ({ b, x: box(b) })), each = (x, f) => { for (let i = Math.floor(x[0] / S); i <= Math.floor(x[2] / S); i++) for (let j = Math.floor(x[1] / S); j <= Math.floor(x[3] / S); j++) f(i + ',' + j); };
  all.forEach(o => { const l = Math.min(300, (o.b.z1 - o.b.z0) * k), dx = -light[0] / Math.hypot(light[0], light[1]) * l || 0, dy = -light[1] / Math.hypot(light[0], light[1]) * l || 0; o.s = [o.x[0] + Math.min(0, dx), o.x[1] + Math.min(0, dy), o.x[2] + Math.max(0, dx), o.x[3] + Math.max(0, dy)]; each(o.s, c => (cells.get(c) || cells.set(c, []).get(c)).push(o)); });
  all.forEach(o => { const near = new Set(), rr = []; each(o.x, c => (cells.get(c) || []).forEach(q => near.add(q))); near.forEach(q => { const h = q.b.z1 - o.b.z1; if (q === o || h < 1.5 || q.s[2] < o.x[0] || q.s[0] > o.x[2] || q.s[3] < o.x[1] || q.s[1] > o.x[3]) return; rr.push(...castBy(q.b.outer, h, light)); });
    if (rr.length) out.push(...ATLaser.intersect(unite(rr), [{ outer: o.b.outer, holes: o.b.holes || [] }])); });
  return out;
}
// The edges of a roof where two faces that are turned to the eye meet at more than 30 degrees. seen: whether a face with
// this normal is turned to the eye.
export function creases(tris, seen) {
  const E = new Map(), key = p => p.map(v => Math.round(v * 100)).join(), res = [];
  tris.forEach(t => { const [a, b, c] = t, n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])], l = Math.hypot(...n); if (l < 1e-6) return;
    const m = n.map(v => v / l); if (!seen(m)) return; t.forEach((p, i) => { const q = t[(i + 1) % 3], k1 = key(p), k2 = key(q), k = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1; (E.get(k) || E.set(k, []).get(k)).push([m, p, q]); }); });
  E.forEach(l => { if (l.length === 2 && l[0][0].reduce((s, v, i) => s + v * l[1][0][i], 0) < 0.866) res.push([l[0][1], l[0][2]]); });
  return res;
}
// The parts of a plan as vector shapes. at: metres to the millimetres of the sheet; keep: leaves out what lies outside.
export function planParts(at, mm, st, keep = () => true) {
  const d = r => r.map((p, i) => { const q = at(p); return (i ? 'L' : 'M') + q[0].toFixed(2) + ',' + q[1].toFixed(2); }).join(''), dp = pg => [pg.outer, ...(pg.holes || [])].map(r => d(r) + 'Z').join(''), L = M.lay;
  const line = (pts, stroke, w, more = 'stroke-linecap="round" stroke-linejoin="round"') => `<path d="${d(pts)}" fill="none" stroke="${stroke}" stroke-width="${w}" ${more}/>`, rs = L.roads.filter(r => !r.tunnel && !r.area && keep(r.pts)).sort((a, b) => a.width - b.width), cars = rs.filter(r => r.car);
  return { d, dp,
    cover: () => ATLand.paintOrder(L.cover).filter(p => keep(p.outer)).map(p => { const o = `<path d="${dp(p)}" fill-rule="evenodd"`; return `${o} fill="${st.cover[p.cls]}"/>` + (MARK[p.cls] ? `${o} fill="url(#${MARK[p.cls]})"/>` : ''); }).join(''),
    water: () => [...L.sea, ...L.water].filter(p => keep(p.outer)).map(p => `<path d="${dp(p)}" fill="${st.water}" fill-rule="evenodd"/>`).join('') + L.waterways.filter(w => !w.tunnel && keep(w.pts)).map(w => line(w.pts, st.water, Math.max(0.25, w.width * mm).toFixed(2))).join(''),
    contours: (lines, isIdx) => lines.filter(l => keep(l.pts)).map(l => `<path d="${d(l.pts)}${l.closed ? 'Z' : ''}" fill="none" stroke="#6b685f" stroke-opacity="${isIdx(l.z) ? 0.7 : 0.45}" stroke-width="${isIdx(l.z) ? 0.16 : 0.08}"/>`).join(''),
    roads: () => cars.map(r => line(r.pts, st.roadEdge, (r.width * mm + 0.2).toFixed(2))).join('') + cars.map(r => line(r.pts, st.road, Math.max(0.15, r.width * mm).toFixed(2))).join('') +
      rs.filter(r => !r.car).map(r => line(r.pts, st.roadEdge, 0.12, 'stroke-dasharray="0.8 0.5"')).join('') + L.rails.filter(r => !r.tunnel && keep(r.pts)).map(r => line(r.pts, '#4a4945', 0.2, 'stroke-dasharray="2 1"')).join(''),
    trees: () => M.trees.filter(t => (t.kind !== 'shrub' || t.r * mm > 0.3) && keep([[t.x, t.y]])).map(t => { const q = at([t.x, t.y]); return planTree(t, q[0], q[1], Math.max(0.2, t.r * mm)); }).join(''),
    // Shadows on the ground, of the buildings and, round, of the trees.
    shadows: light => { const l = asBlocks().filter(b => keep(b.outer)), f = [-light[0] / light[2], -light[1] / light[2]]; return `<path d="${unite(l.flatMap(b => castBy(b.outer, b.z1 - b.z0, light))).map(dp).join('')}" fill-rule="evenodd"/>` + `<g fill-opacity="${usual(mm) < 1.2 ? 0.16 : 0.45}">${M.trees.filter(t => t.kind !== 'shrub' && t.r * mm > 0.4 && keep([[t.x, t.y]])).map(t => { const q = at([t.x + f[0] * t.h * 0.3, t.y + f[1] * t.h * 0.3]); return `<circle cx="${q[0].toFixed(2)}" cy="${q[1].toFixed(2)}" r="${(t.r * mm * 0.95).toFixed(2)}"/>`; }).join('')}</g>`; },
    onRoofs: light => `<path d="${roofShadows(asBlocks().filter(b => keep(b.outer)), light).map(dp).join('')}" fill-rule="evenodd"/>`,
    buildings: () => M.buildings.filter(b => keep(b.outer)).map(b => `<path d="${dp(b)}" fill-rule="evenodd"${b.bridge ? ' stroke-width="0.06"' : b.mine ? ` fill="${MINE_COLOR}"` : ''}/>` + (b.lod2 && !(b.model && b.model.tris > 20000) ? creases([...buildingTris(b, VX())], m => m[2] > 0.02).map(l => `<path d="${d(l)}" stroke-width="0.08"/>`).join('') : '')).join('') };
}
export const roofAttrs = (st, mm) => `fill="${st.house}" stroke="${INK}" stroke-width="${mm >= 1.9 ? 0.3 : mm >= 0.9 ? 0.24 : mm >= 0.45 ? 0.17 : mm >= 0.19 ? 0.11 : 0.06}" stroke-linejoin="round"`, SHADE = 'fill="#3a3933" fill-opacity="0.34"', fifth = ci => z => Math.abs(z / (ci * 5) - Math.round(z / (ci * 5))) < 1e-6;
export function planSvg() {
  const [pw, ph] = paperWH(), scale = +$('pScale').value, mm = 1000 / scale, side = MS() * mm, half = M.half, st = sheetSty();
  const PA = ATSheet.area(pw, ph, { legend: true }), ox = +(PA.x + (PA.w - side) / 2).toFixed(2), oy = +(PA.y + (PA.h - side) / 2).toFixed(2), X = x => (ox + (x + half) * mm).toFixed(2), Y = y => (oy + (half - y) * mm).toFixed(2);
  const at = p => [ox + (p[0] + half) * mm, oy + (half - p[1]) * mm], part = planParts(at, mm, st), { d, dp } = part;
  const layerG = (id, body, attrs = '') => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}" ${attrs}>${body}</g>\n`;
  const L = M.lay, ci = contourInterval() || M.interval, lines = contours(M.Tx, ci);
  const isIdx = fifth(ci);
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${pw}mm" height="${ph}mm" viewBox="0 0 ${pw} ${ph}" data-area="${ox} ${oy} ${side.toFixed(2)} ${side.toFixed(2)}" font-family="Inter, Arial, sans-serif">\n`;
  s += `<defs><clipPath id="sq">${CUT ? `<path d="${d(CUT)}Z"/>` : `<rect x="${ox}" y="${oy}" width="${side}" height="${side}"/>`}</clipPath>${planDefs(mm, st)}</defs>\n`;
  s += layerG('Sheet', titleBlock(pw, ph, scale, ci, st));
  s += `<g clip-path="url(#sq)">\n`;
  s += layerG('Ground', `<rect x="${ox}" y="${oy}" width="${side}" height="${side}" fill="${st.ground}"/>`);
  const kind = $('mapOn').value;
  if (kind && kind !== 'hist' && kind !== 'lc') {
    const img = mapImage(kind); if (img) s += layerG('Analysis map', `<image x="${ox}" y="${oy}" width="${side}" height="${side}" preserveAspectRatio="none" href="${img}"/>`);
  }
  if (M.lc) { const lr = lcRamp(); s += layerG('Land cover (Sentinel-2)', lcPolys().map(c => `<g id="lc-${c.key}" inkscape:label="${c.name}">${c.polys.map(pg => `<path d="${dp(pg)}" fill="${lr[c.id - 1]}" fill-rule="evenodd"/>`).join('')}</g>`).join(''), kind === 'lc' ? '' : 'style="display:none"'); }
  if (UNDER) { const u = UNDER, w = +$('undW').value * mm, h = w * u.h / u.w, cx = +X(+$('undX').value), cy = +Y(+$('undY').value); s += layerG('Underlay', `<image x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none" transform="rotate(${-(+$('undR').value)} ${cx.toFixed(2)} ${cy.toFixed(2)})" opacity="${$('undOp').value}" href="${u.canvas.toDataURL('image/jpeg', 0.85)}"/>`); }
  s += layerG('Land cover', part.cover(), kind ? 'opacity="0.55"' : '');
  s += layerG('Water', part.water());
  s += layerG('Contours', part.contours(lines, isIdx));
  s += layerG('Roads', part.roads());
  if (['flood', 'basins', 'slr'].includes(kind)) {
    const AP = analysisPolys(), pgs = kind === 'flood' ? AP.flood.filter(f => f.level === 2).flatMap(f => f.polys) : kind === 'basins' ? AP.basins.flatMap(b => b.polys) : slrPolys($('slrSel').value).flatMap(l => l.polys);
    s += layerG('Analysis outlines', pgs.map(pg => `<path d="${dp(pg)}" fill="none" stroke="#2f6690" stroke-width="0.25"/>`).join(''));
  }
  if ($('sMetro').checked && L.metro) s += layerG('Metro (underground)', L.metro.map(r => `<path d="${d(r.pts)}" fill="none" stroke="#b4552d" stroke-width="0.35" stroke-dasharray="3 1.5"/>`).join(''));
  if (L.ruins && L.ruins.length) s += layerG('Ruins', L.ruins.map(r => `<path d="${d(r.pts)}" fill="none" stroke="#6b5f4e" stroke-width="0.13"/>`).join(''));
  if ($('sFlow').checked) s += layerG('Flow lines', M.A.streams.map(f => `<path d="${d(f.pts)}" fill="none" stroke="#5f8fb5" stroke-width="${Math.max(0.15, Math.log10(f.area / 1e4 + 1) * 0.35).toFixed(2)}" stroke-linecap="round"/>`).join(''));
  const light = lightNow(), dim = shadowsOut();
  if (dim) s += layerG('Shadows', part.shadows(light), SHADE);
  s += layerG('Trees', part.trees(), leafAttrs(st));
  s += layerG('Buildings', part.buildings(), roofAttrs(st, mm));
  if (dim) s += layerG('Shadows on roofs', part.onRoofs(light), SHADE.replace('0.34', '0.2'));
  const eb = M.buildings.filter(b => b.edited);   // heights set by hand, written on the roofs
  if (eb.length) s += layerG('Heights edited by hand', eb.map(b => { const c = ATTerrain.interiorPoint(b.outer) || b.outer[0]; return `<text x="${X(c[0])}" y="${(+Y(c[1]) + 0.8).toFixed(2)}">${fmtH(b.z1 - b.z0)} m</text>`; }).join(''), `font-size="2.2" font-weight="600" fill="#c8553d" text-anchor="middle" stroke="#ffffff" stroke-width="0.5" paint-order="stroke"`);
  // Contour labels on index contours, upright, with a white halo.
  const labels = [];
  lines.filter(l => isIdx(l.z) && l.pts.length > 8).forEach(l => {
    let len = 0; for (let i = 1; i < l.pts.length; i++) len += Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]);
    if (len * mm < 40) return;
    const every = 140 / mm; let acc = 0, next = every / 2;
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], sl = Math.hypot(b[0] - a[0], b[1] - a[1]); acc += sl;
      if (acc >= next) { next += every; let ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) / rad; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; labels.push(`<text x="${X(b[0])}" y="${Y(b[1])}" transform="rotate(${ang.toFixed(1)} ${X(b[0])} ${Y(b[1])})" dy="0.7">${Math.round(l.z)}</text>`); }
    }
  });
  if (M.parcel) s += layerG('Parcel', M.parcel.rings.map(r => `<path d="${d(r)}${r.closed ? 'Z' : ''}"/>`).join(''), `fill="none" stroke="#c8553d" stroke-width="0.5" stroke-dasharray="2.5 1.2"`);
  if ($('pNames').checked) s += layerG('Labels', planNames(at, ox, oy, side, side), `font-family="Inter, Arial, sans-serif" stroke-linejoin="round" stroke-linecap="round"`);
  s += layerG('Contour labels', labels.join(''), `font-size="2" fill="#6b6355" text-anchor="middle" stroke="#ffffff" stroke-width="0.6" paint-order="stroke"`);
  s += '</g>\n';
  // Frame, ticks every grid step with local metres.
  const gs = [50, 100, 200, 250, 500, 1000].find(v => MS() / v <= 10), tk = [];
  for (let v = 0; gridOut() && v <= MS() + 1e-6; v += gs) {
    const p = ox + v * mm, q = oy + side - v * mm;
    tk.push(`<path d="M${p.toFixed(2)},${oy + side} v2 M${p.toFixed(2)},${oy} v-2 M${ox},${q.toFixed(2)} h-2 M${ox + side},${q.toFixed(2)} h2"/>`);
    tk.push(`<text x="${p.toFixed(2)}" y="${oy + side + 5}" text-anchor="middle" stroke="none">${v}</text>`);
  }
  if (CUT) s += layerG('Edge of the area', `<path d="${d(CUT)}Z"/>`, 'fill="none" stroke="#1b1b19" stroke-width="0.35" stroke-linejoin="round"');
  s += layerG('Frame', `<rect x="${ox}" y="${oy}" width="${side}" height="${side}" fill="none" stroke-width="${CUT ? 0.12 : 0.35}"/>` + tk.join(''), `stroke="#1b1b19" stroke-width="0.18" fill="#1b1b19" font-size="2.2"`);
  return s + '</svg>\n';
}
// Names on the plan in vector: black text with a thick white halo (0.22 mm a screen pixel), the same layout as in the view.
export function planNames(at, ox, oy, w, h) {
  const s = 0.22, esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const items = named().map(p => { const q = at(spotOf(p)); return { p: { ...p, _side: null }, sx: q[0], sy: q[1] }; }), f = v => v.toFixed(2);
  return layoutNames(items, { W: w, H: h, x0: ox, y0: oy, s, most: 40 }).map(n => `<g inkscape:label="${esc(n.text)}">` + n.rows.map((t, i) =>
    `<text x="${f(n.x)}" y="${f(n.y + ((i + 0.5) * NAME.lh + 0.35) * NAME.fs * s)}" text-anchor="middle" font-size="${f(NAME.fs * s)}" font-weight="${NAME.w}"${n.its[i] ? ' font-style="italic"' : ''} fill="#111111" stroke="#ffffff" stroke-width="${f(7.8 * s)}" stroke-linejoin="round" paint-order="stroke">${esc(t)}</text>`).join('') + '</g>').join('');
}
// The sources of a drawing, as its sheet and the Site Board name them.
export const sourceText = () => [`Elevation: ${M.T.src}${demCredit() ? ', ' + demCredit() : ''}`, '© OpenStreetMap contributors (ODbL)', M.overture && M.from.overtureBuildings ? `Overture Maps ${M.overture.slice(0, 10)} (buildings incl. Microsoft ML footprints)` : '', M.lod2 ? `Buildings and roofs: ${M.lod2.credit}` : '', M.parcel && PARCEL && PARCEL.credit ? PARCEL.credit : '', `Heights: OSM, else ${ATGhsl.names(M.ghsl) || 'GHS-BUILT-H'} R2023A (EC JRC)`, M.s2 ? 'Vegetation: Copernicus Sentinel-2' : '', ownCredit(), coverClause()].filter(Boolean).join('; ');
// The a_tools sheet around the plan: title, site, legend (with the sun paths and the wind rose), notes and sources.
function titleBlock(pw, ph, scale, ci, st) {
  const half = M.half, Lc = ATUtm.local(M.site), z = ATUtm.toUtm(M.site.lat, M.site.lng), sw = Lc.ll(-half, -half), ne = Lc.ll(half, half);
  const rows = [['Buildings', st.house], ...(mineIn().length ? [['The proposed building', MINE_COLOR]] : []), ['Trees (mapped or placed by rule)'], ['Water', st.water], ['Woods', st.cover.wood, 'dotsW'], ['Parks and grass', st.cover.park, 'dots'], ['Fields', st.cover.farmland, 'rows']];
  let lg = rows.map(([t, c, m], i) => (c ? [c, m && `url(#${m})`].filter(Boolean).map(v => `<rect x="0" y="${i * 5.4}" width="6" height="3.8" fill="${v}" stroke="${i ? '#8d877b' : INK}" stroke-width="${i ? 0.1 : 0.2}"/>`).join('') : `<g ${leafAttrs(st)}>${planTree({ x: 1, y: 2 }, 2, i * 5.4 + 1.9, 2)}${planTree({ x: 3, y: 5, kind: 'conifer' }, 4.9, i * 5.4 + 2.2, 1.4)}</g>`) + `<text x="9" y="${i * 5.4 + 3}" font-size="2.7">${t}</text>`).join('');
  let lh = rows.length * 5.4 + 3;
  lg += `<g transform="translate(0 ${lh})"><g transform="scale(${36 / 300})">${ATSun.pathSvg(M.site.lat, M.site.lng, { year: new Date().getFullYear(), tz: sunTz }).replace(/<rect[^>]*\/>/, '')}</g><text y="40" font-size="2.3" fill="#4a4945">Sun paths: 21 Jun, equinox, 21 Dec</text>`;
  const rs = $('rose').querySelector('svg'); if (rs) lg += `<g transform="translate(42 0) scale(${36 / 160})">${rs.innerHTML}</g><text x="42" y="40" font-size="2.3" fill="#4a4945">Wind ${M.wind ? M.wind.year : ''}, ${seasonText(true)}</text>`;
  lg += '</g>'; lh += 43;
  const src = sourceText();
  const f = ATSheet.frame({ w: pw, h: ph, kicker: 'Site Model · site plan', title: M.site.name || 'Site', subtitle: `${M.area ? modelText() : (MS() >= 1000 ? MS() / 1000 + ' km' : MS() + ' m') + ' square'}. Contours every ${ci} m, every fifth labelled (m above sea level).`,
    site: M.site.name || 'Site', coords: ATSheet.coords(M.site.lat, M.site.lng), scale, scaleBar: { scale }, legend: lg, legendW: 80, legendH: lh, paper: '#ffffff',
    notes: [`UTM ${z.zone}${z.south ? 'S' : 'N'} ${Math.round(z.e)} E ${Math.round(z.n)} N at the centre.`, `Extent ${sw.lat.toFixed(5)}–${ne.lat.toFixed(5)} N, ${sw.lng.toFixed(5)}–${ne.lng.toFixed(5)} E.`, ...(gridOut() ? ['Ticks on the frame: local metres from the south-west corner.'] : [])],
    sources: src + '. Made with a_tools.' });
  return f.svg.replace(/^<svg[^>]*>/, '');
}

// The analysis map alone as a PNG data URL (north-up, the square).
function mapImage(kind) {
  const c = document.createElement('canvas'), T = M.T, n = T.n; c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n), hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  if (GRID_KINDS.includes(kind)) { const gm = gridMap(kind); if (!gm || !gm.cls) return null; c.width = c.height = gm.n; const im2 = g.createImageData(gm.n, gm.n); for (let q = 0; q < gm.n * gm.n; q++) { const k = gm.cls(q); if (k < 0 || !gm.ramp[k]) continue; const [r, gg, b] = hex(gm.ramp[k]); im2.data.set([r, gg, b, 255], 4 * q); } g.putImageData(im2, 0, 0); return c.toDataURL('image/png'); }
  const mc = mapColor(kind); if (!mc) return null;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const col = mc((n - 1 - j) * n + i); if (!col) continue; const [r, gg, b] = hex(col); im.data.set([r, gg, b, 255], 4 * (j * n + i)); }
  g.putImageData(im, 0, 0); return c.toDataURL('image/png');
}
export function printPlan() { ATSheet.print(sheetSvg().replace(/^<\?xml[^>]*>\s*/, ''), paperWH()); }
