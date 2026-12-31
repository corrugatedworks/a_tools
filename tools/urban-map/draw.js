// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: the styles, the map of a sheet as named layers, the legend, and the sheets. Everything is drawn in mm.
const RISO = { y: '#ffe800', b: '#0078bf', p: '#ff48b0' }, INK = '#1b1b19';
// A fill is a list of [colour, opacity]; '@…' is a hatch. Atlas is the white drawing of the Site Model's plans: white ground and
// buildings, thin dark lines, very little colour. Riso prints its colours over each other. Ink is black and white.
const STYLES = {
  atlas: {
    paper: '#ffffff', ground: '#ffffff', ink: INK, soft: '#6b6964', faint: '#8a8882', accent: '#c8553d', street: '#ffffff', kerb: '#aaa79f', house: INK, pale: '#aaa79f',
    f: {
      residential: [['#f4f0e6']], mixed: [['#ecd9c6']], commercial: [['#e3b5a5']], office: [['#cfb9ad']], hotel: [['#f2dcd4']], education: [['#b7c5cf']], health: [['#dbe4e9']],
      religious: [['#96938b']], civic: [['#55534e']], industrial: [['#cbc8c1']], transport: [['#e4e2dc']], sport: [['#d5dcc6']], unknown: [['#ffffff']],
      bldLight: [['#ffffff']], heritage: [['#e3b5a5']], fig: [[INK]], far: [['#dddbd5']],
      fl1: [['#f4f3ef']], fl2: [['#dddbd5']], fl3: [['#b9b6ae']], fl4: [['#827f78']], fl5: [['#3f3e3a']], flU: [['#ffffff']],
      water: [['#e2e9ec']], waterOn: [['#d3dfe4']], greenQuiet: [['#f1f3ea']], park: [['#dfe6d1']], play: [['#ecefdf']], wood: [['#cbd7bb']], cemetery: [['#e6e8de']], beach: [['#f5efdf']], square: [['#f3ece0']], tree: [['#a3b388', 0.6]],
      g1: [['#3f3e3a']], g2: [['#a8402a']], g3: [['#e39c86']], g4: [['#f3d5ca']]
    },
    road: { major: INK, secondary: '#55534e', tertiary: '#96938b', local: '', ped: '', foot: '#a8a59d', cycle: '#5f7f8f', rail: INK, tram: '#c8553d', metro: '#c8553d' },
    stop: { bus: '#ffffff', dolmus: '#ffffff', tram: '#ffffff', metro: INK, rail: INK, ferry: '#ffffff' }, mark: '#ffffff', markListed: INK, walk: ['#a8402a', '#dd8a72', '#edbfb0']
  },
  riso: {
    paper: '#fbf8f1', ground: '#fbf8f1', ink: '#1d3f8f', soft: '#3a5aa8', faint: '#6f86c0', accent: RISO.p, street: '#fbf8f1', kerb: '#c5d2e8', house: '', pale: '', over: true,
    f: {
      residential: [[RISO.y, 0.4]], mixed: [[RISO.y, 0.5], [RISO.p, 0.35]], commercial: [[RISO.p, 1]], office: [[RISO.p, 0.55]], hotel: [[RISO.p, 0.28]],
      education: [[RISO.b, 1]], health: [[RISO.b, 0.5]], religious: [[RISO.b, 0.32], [RISO.p, 0.32]], civic: [[RISO.b, 0.9], [RISO.p, 0.6]],
      industrial: [[RISO.b, 0.28], [RISO.y, 0.3]], transport: [[RISO.b, 0.16]], sport: [[RISO.y, 0.75], [RISO.b, 0.45]], unknown: [],
      bldLight: [[RISO.b, 0.14]], heritage: [[RISO.p, 1]], fig: [[RISO.b, 1]], far: [[RISO.b, 0.4]],
      fl1: [[RISO.b, 0.14]], fl2: [[RISO.b, 0.34]], fl3: [[RISO.b, 0.6]], fl4: [[RISO.b, 0.9]], fl5: [[RISO.b, 1], [RISO.p, 0.85]], flU: [],
      water: [[RISO.b, 0.12]], waterOn: [[RISO.b, 0.42]], greenQuiet: [[RISO.y, 0.22]], park: [[RISO.y, 0.7], [RISO.b, 0.38]], play: [[RISO.y, 0.85], [RISO.b, 0.2]],
      wood: [[RISO.y, 0.7], [RISO.b, 0.7]], cemetery: [[RISO.y, 0.3], [RISO.b, 0.3]], beach: [[RISO.y, 0.55]], square: [[RISO.p, 0.18], [RISO.y, 0.3]], tree: [[RISO.b, 0.7]],
      g1: [[RISO.b, 1]], g2: [[RISO.p, 1]], g3: [[RISO.p, 0.4], [RISO.y, 0.5]], g4: [[RISO.y, 0.7]]
    },
    road: { major: RISO.p, secondary: '#ff9dd4', tertiary: RISO.b, local: '', ped: '', foot: RISO.b, cycle: RISO.p, rail: RISO.b, tram: RISO.p, metro: RISO.p },
    stop: { bus: RISO.b, dolmus: RISO.b, tram: RISO.p, metro: RISO.p, rail: RISO.b, ferry: RISO.b }, mark: RISO.b, markListed: RISO.p, walk: ['#0078bf', RISO.p, '#ffb3dd']
  },
  ink: {
    paper: '#ffffff', ground: '#ffffff', ink: '#111111', soft: '#444444', faint: '#777777', accent: '#111111', street: '#ffffff', kerb: '#bdbdbd', house: '#111111', pale: '#999999',
    f: {
      residential: [['#ffffff']], mixed: [['@h45']], commercial: [['#111111']], office: [['@h45d']], hotel: [['@hz']], education: [['@x']], health: [['@h135']],
      religious: [['@v']], civic: [['#5a5a5a']], industrial: [['#a8a8a8']], transport: [['@vL']], sport: [['#e2e2e2']], unknown: [['#ffffff']],
      bldLight: [['#ffffff']], heritage: [['#111111']], fig: [['#111111']], far: [['@h45']],
      fl1: [['#ffffff']], fl2: [['@hzL']], fl3: [['@h45']], fl4: [['@x']], fl5: [['#111111']], flU: [['#ffffff']],
      water: [['@hzL']], waterOn: [['@hz']], greenQuiet: [['#ffffff']], park: [['#d0d0d0']], play: [['@vL']], wood: [['@h135']], cemetery: [['@x']], beach: [['#f3f3f3']], square: [['#ffffff']], tree: [['#111111']],
      g1: [['#111111']], g2: [['#707070']], g3: [['#b0b0b0']], g4: [['#dedede']]
    },
    road: { major: '#111111', secondary: '#444444', tertiary: '#888888', local: '', ped: '', foot: '#999999', cycle: '#111111', rail: '#111111', tram: '#111111', metro: '#111111' },
    stop: { bus: '#ffffff', dolmus: '#ffffff', tram: '#ffffff', metro: '#111111', rail: '#111111', ferry: '#ffffff' }, mark: '#ffffff', markListed: '#111111', walk: ['#111111', '#666666', '#aaaaaa']
  }
};
// Hatches in mm: [angle, distance, thickness]. On the map they are real lines clipped to the shape: a pattern is tiled again by
// Chrome's PDF writer (Ink sheets reached 30–90 MB). No dots: each one is printed as geometry. The legend uses the patterns.
const HATCH = { h45: [[45, .707, .12]], h45d: [[45, .354, .1]], h135: [[-45, .707, .12]], x: [[45, .566, .09], [-45, .566, .09]], hz: [[0, .6, .1]], hzL: [[0, 1.2, .07]], v: [[90, .6, .1]], vL: [[90, 1.2, .08]] };
function patterns(P, c) {
  const L = (id, w, body) => `<pattern id="${P}${id}" width="${w}" height="${w}" patternUnits="userSpaceOnUse"><rect width="${w}" height="${w}" fill="#fff"/><path d="${body[0]}" stroke="${c}" stroke-width="${body[1]}"/></pattern>`;
  return L('h45', 1, ['M-.25 .25L.25-.25M0 1L1 0M.75 1.25L1.25 .75', .12]) + L('h45d', .5, ['M-.125 .125L.125-.125M0 .5L.5 0M.375 .625L.625 .375', .1]) + L('x', .8, ['M0 0L.8 .8M.8 0L0 .8', .09]) + L('hz', .6, ['M0 .3H.6', .1])
    + L('hzL', 1.2, ['M0 .6H1.2', .07]) + L('v', .6, ['M.3 0V.6', .1]) + L('vL', 1.2, ['M.6 0V1.2', .08]) + L('h135', 1, ['M-.25 .75L.25 1.25M0 0L1 1M.75 -.25L1.25 .25', .12]);
}
let style = (() => { try { const v = localStorage.getItem('atools.um.style'); return STYLES[v] ? v : 'atlas'; } catch { return 'atlas'; } })();
const has = () => Object.values(STYLES[style].f).some(l => l.some(([c]) => c[0] === '@'));
let clipN = 0, hcN = 0;
function hatch(id, d, c) {
  const n = d.match(/-?\d+(?:\.\d+)?/g).map(Number); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
  x0 = Math.max(x0, -5); y0 = Math.max(y0, -5); x1 = Math.min(x1, PAGE.w + 5); y1 = Math.min(y1, PAGE.h + 5);
  const F = v => v.toFixed(2), from = (v, st) => Math.floor(v / st) * st;   // on a global grid, so neighbouring shapes line up
  return HATCH[id].map(([a, sp, w]) => {
    let p = ''; const k = sp * Math.SQRT2;
    if (a === 0) for (let y = from(y0, sp); y <= y1 + sp; y += sp) p += `M${F(x0)} ${F(y)}H${F(x1)}`;
    else if (a === 90) for (let x = from(x0, sp); x <= x1 + sp; x += sp) p += `M${F(x)} ${F(y0)}V${F(y1)}`;
    else if (a === 45) for (let q = from(x0 + y0, k); q <= x1 + y1 + k; q += k) p += `M${F(q - y0)} ${F(y0)}L${F(q - y1)} ${F(y1)}`;
    else for (let q = from(x0 - y1, k); q <= x1 - y0 + k; q += k) p += `M${F(q + y0)} ${F(y0)}L${F(q + y1)} ${F(y1)}`;
    return `<path d="${p}" stroke="${c}" stroke-width="${w}" fill="none"/>`;
  }).join('');
}

// ---------- The map ----------
// Streets: true width in metres, thickness on the transport map in mm at 1:1000, and the group in the legend.
const ROADW = {
  motorway: [22, 2.2, 'major'], trunk: [18, 2, 'major'], primary: [14, 1.8, 'major'], secondary: [12, 1.5, 'secondary'], tertiary: [9, 1.2, 'tertiary'],
  motorway_link: [7, 1.1, 'major'], trunk_link: [7, 1, 'major'], primary_link: [6, 1, 'major'], secondary_link: [6, 0.9, 'secondary'], tertiary_link: [6, 0.8, 'tertiary'],
  unclassified: [7, 0, 'local'], residential: [7, 0, 'local'], living_street: [5, 0, 'local'], service: [4, 0, 'local'], track: [3, 0, 'local'], pedestrian: [6, 0, 'ped'],
  footway: [0, 0.3, 'foot'], path: [0, 0.3, 'foot'], steps: [0, 0.3, 'foot'], cycleway: [0, 0.45, 'cycle']
};
const ORDER = Object.keys(ROADW).reverse(), dark = c => { const v = i => parseInt(c.slice(i, i + 2), 16); return (v(1) * 3 + v(3) * 6 + v(5)) / 10 < 140; };
const TITLES = { landuse: 'Land use', transport: 'Transport', open: 'Open space', landmarks: 'Landmarks', density: 'Density', figure: 'Figure-ground', walk: 'Walking distance', growth: 'Growth over the years', atlas: 'Atlas' };
const SUBS = { landuse: 'The main use of each building.', transport: 'Streets by class, railways and stops.', open: 'Parks, woods, squares, water and trees.', landmarks: 'Historic, public and religious buildings, squares and parks with a name.', density: 'The number of floors of each building.', figure: 'The buildings and the space between them.', atlas: 'Six maps of the same area. The full legends are on the single sheets.' };
const NOS = { landuse: '01', transport: '02', open: '03', landmarks: '04', density: '05', figure: '06', walk: '07', growth: '08', atlas: '00' }, KINDS = ['landuse', 'transport', 'open', 'landmarks', 'density', 'figure'];
const figVar = () => (document.querySelector('#fgVar button.on') || {}).dataset?.v || 'figure';
const layer = (id, body, attrs = '') => (body ? `<g id="${esc(id)}" inkscape:groupmode="layer" inkscape:label="${esc(id)}"${attrs ? ' ' + attrs : ''}>${body}</g>\n` : '');
const lineW = k => (k >= 1.9 ? 0.3 : k >= 0.9 ? 0.24 : k >= 0.45 ? 0.17 : k >= 0.19 ? 0.11 : 0.06);
const mapOf = kind => (kind === 'walk' ? walk.D : kind === 'growth' ? grown.D : data);
// The map of a sheet in the box x, y, w × h mm at 1:sc, with the site in its middle. pre: a word before the names of the layers.
const square = r => r.length === 4 && r.every(p => r.some(q => q !== p && q[0] === p[0]) && r.some(q => q !== p && q[1] === p[1]));
function mapLayer(kind, bx, sc, P, pre = '') {
  const D = mapOf(kind), st = STYLES[style], k = 1000 / sc, cx = bx.x + bx.w / 2, cy = bx.y + bx.h / 2, X = x => (cx + x * k).toFixed(2), Y = y => (cy - y * k).toFixed(2), small = !!pre;
  const vw = bx.w / 2 / k, vh = bx.h / 2 / k, seen = q => q[1] > -vw && q[0] < vw && q[3] > -vh && q[2] < vh, fig = kind === 'figure', fv = fig ? figVar() : '', neg = fv === 'inverse', paper = neg ? st.ink : fig ? st.paper : st.ground;
  const path = rs => rs.map(r => 'M' + r.map(p => X(p[0]) + ' ' + Y(p[1])).join('L') + 'Z').join(''), line = l => 'M' + l.map(p => X(p[0]) + ' ' + Y(p[1])).join('L');
  // Outlines one way and holes the other: shapes of one class share a path, and holes are made by winding.
  const orient = rs => rs.map((r, i) => { const hole = rs.length > 1 && rs.some((o, j) => j !== i && ATFabric.inside(r[0], o)); return (ATFabric.signedArea(r) > 0) === !hole ? r : r.slice().reverse(); });
  const over = st.over ? ' style="mix-blend-mode:multiply"' : '', out = [], add = (id, body, attrs) => { const g = layer(pre + id, body, attrs); if (g) out.push(g); };
  const paint = (d, key, edge = '') => {
    if (!d) return ''; const ls = st.f[key] || [], lined = edge ? `<path d="${d}" fill="none" ${edge}/>` : ''; let s = '';
    ls.forEach(([c, op = 1]) => {
      if (c[0] !== '@') { s += `<path d="${d}" fill="${c}"${op < 1 ? ` fill-opacity="${op}"` : ''}${over}/>`; return; }
      const id = 'hc' + (++hcN); s += `<path d="${d}" fill="#fff"/><clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${hatch(c.slice(1), d, st.ink)}</g>`;
    });
    return s + lined;
  };
  const byKey = (list, keyOf) => { const g = new Map(); list.forEach(x => { if (!seen(x.box)) return; const key = keyOf(x); g.set(key, (g.get(key) || '') + path(orient(x.r))); }); return g; };
  const paints = (g, edge) => [...g].map(([key, d]) => paint(d, key, typeof edge === 'function' ? edge(key) : edge)).join('');
  const open = kind === 'open', hair = `stroke="${st.pale || st.faint}" stroke-width="${(lineW(k) * 0.6).toFixed(2)}"`;

  // Ground.
  if (!fig || $('fgGreen').checked) add('Green spaces', paints(byKey(D.green.slice().sort((a, b) => Math.abs(ATFabric.signedArea(b.r[0])) - Math.abs(ATFabric.signedArea(a.r[0]))), x => (open ? greenKey(x.kind) : 'greenQuiet')), open ? hair : ''));
  if (open) add('Squares', paints(byKey(D.squares, () => 'square'), hair));
  if (kind === 'growth') grown.loops.forEach((l, i) => add('Settled ' + growName(i), paint(path(l), 'g' + (i + 1))));
  if (!fig || $('fgWater').checked) add('Water', paints(byKey(D.water, x => (open && x.t.natural !== 'sea' ? 'waterOn' : 'water')), neg ? '' : `stroke="${st.kerb}" stroke-width="0.12"`));

  // Streets: the space between two thin lines, at their true width. On the transport map the classes are lines of their own.
  const rs = D.roads.filter(r => ROADW[r.k] && r.line.length > 1 && seen(boxOf(r.line))).sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k)), e = Math.max(0.1, lineW(k) * 0.7), wide = r => Math.max(kind === 'growth' ? 0.5 : 0, ROADW[r.k][0] * k);
  const strokes = (list, c, w, extra = '') => { const g = new Map(); list.forEach(r => { const q = w(r).toFixed(2); g.set(q, (g.get(q) || '') + line(r.line)); }); return [...g].map(([q, d]) => `<path d="${d}" stroke="${c}" stroke-width="${q}"${extra}/>`).join(''); };
  const LINES = 'fill="none" stroke-linecap="round" stroke-linejoin="round"', space = rs.filter(r => wide(r) >= 0.45), thin = rs.filter(r => ROADW[r.k][0] && wide(r) < 0.45);
  if (!fig) {
    add('Paths', strokes(rs.filter(r => ROADW[r.k][2] === 'foot'), st.road.foot, () => Math.max(0.08, e * 0.8)), LINES);
    add('Street edges', strokes(space, st.kerb, r => wide(r) + 2 * e) + strokes(thin, st.kerb, () => 0.12), LINES);
    add('Streets', strokes(space, st.street, wide), LINES);
  } else if ($('fgRoads').checked) add('Street centre lines', strokes(rs, neg ? st.paper : st.faint, () => 0.15), LINES);
  const rw = mm => Math.max(mm / Math.sqrt(sc / 1000), 0.14);
  const ways = () => ['cycle', 'tertiary', 'secondary', 'major'].map(slot => strokes(rs.filter(r => ROADW[r.k][2] === slot), st.road[slot], r => rw(ROADW[r.k][1]))).join('');
  const rails = () => D.rails.filter(r => r.line.length > 1 && seen(boxOf(r.line))).map(r => { const t = railOf(r.k), d = line(r.line), w = Math.max(0.35, rw(0.7)); return `<path d="${d}" stroke="${st.road[t]}" stroke-width="${w.toFixed(2)}"${t === 'metro' ? ` stroke-dasharray="${(w * 3).toFixed(2)} ${(w * 2).toFixed(2)}" stroke-linecap="butt"` : ''}/>` + (t === 'rail' ? `<path d="${d}" stroke="${st.paper}" stroke-width="${(w * 0.55).toFixed(2)}" stroke-dasharray="${(w * 3).toFixed(2)}" stroke-linecap="butt"/>` : ''); }).join('');

  // Buildings. Shadows only where they do not hide what the map is about.
  const bs = D.buildings.filter(b => seen(b.box));
  if ((open || kind === 'landmarks') && $('shade').checked && k >= 0.19 && bs.length < 6000) {
    let d = ''; bs.forEach(b => { const h = 3 * (b.fl || 2) * 0.42, r = ATFabric.signedArea(b.r[0]) > 0 ? b.r[0] : b.r[0].slice().reverse(), [sx, sy, sz] = ATSun.usual(D.o.lat).vec, m = r.map(([x, y]) => [x - h * sx / sz, y - h * sy / sz]);
      d += path([m]); r.forEach((p, i) => { const j = (i + 1) % r.length, q = [p, r[j], m[j], m[i]]; d += path([ATFabric.signedArea(q) > 0 ? q : q.reverse()]); }); });
    add('Shadows', `<path d="${d}" fill="${st.over ? st.ink : '#3a3933'}" fill-opacity="${st.over ? 0.3 : 0.2}"/>`);
  }
  const keyOf = b => (kind === 'landuse' ? b.cls + (b.guess ? '~' : '') : kind === 'density' ? flKey(b.fl) + (b.flEst ? '~' : '') : fig ? 'fig' : kind === 'landmarks' && isOld(b.t) ? 'heritage' : (kind === 'transport' && someFar(D.N.toStop) && !b.stop) || (open && someFar(D.N.toGreen) && !b.green) ? 'far' : 'bldLight');
  // Solid edges only: Chrome's PDF writer turns every dash into geometry (a land-use sheet went from 3 MB to 120 KB without them).
  const full = `stroke="${st.house}" stroke-width="${lineW(k)}" stroke-linejoin="round"`, edge = key => (fig ? '' : !st.house ? (/unknown|flU/.test(key) ? `stroke="${st.faint}" stroke-width="0.12"` : '') : kind === 'transport' || /unknown|flU|~/.test(key) ? `stroke="${st.pale}" stroke-width="${lineW(k)}" stroke-linejoin="round"` : full);
  const groups = byKey(bs, keyOf); let houses = '';
  groups.forEach((d, key) => { houses += fig && fv !== 'figure' ? `<path d="${d}" fill="${neg ? st.paper : '#c6c3bb'}"/>` : paint(d, key.replace('~', ''), edge(key)); });
  add('Buildings', houses);
  if (kind === 'walk') walkLayers(st, add, X, Y, k);
  if (kind === 'growth') { add('Railways', rails(), LINES); add('Area of the other sheets', [[st.paper, 1.3], [st.ink, 0.5]].map(([c, w]) => `<path d="${path([data.ring])}" stroke="${c}" stroke-width="${w}"/>`).join(''), 'fill="none" stroke-linejoin="round"'); }
  const plot = plotRings();
  if (fig) {
    const own = fv === 'context' && bs.find(b => ATFabric.inside([0, 0], b.r[0])); if (own) add('Building on the site', `<path d="${path(orient(own.r))}" fill="${st.accent}"/>`);
    if ($('fgSite').checked) add('Site', `<circle cx="${X(0)}" cy="${Y(0)}" r="${Math.max(2.5, 18 * k).toFixed(2)}" fill="none" stroke="${neg ? st.paper : st.accent}" stroke-width="0.5"/>`);
  }
  if (kind === 'transport') { add('Street classes', ways(), LINES); add('Railways', rails(), LINES); }
  if (open) add('Trees', D.trees.filter(p => Math.abs(p[0]) < vw && Math.abs(p[1]) < vh).map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${Math.max(0.35, 2.6 * k).toFixed(2)}"/>`).join(''), `fill="${st.f.tree[0][0]}" fill-opacity="${st.f.tree[0][1] || 1}" stroke="${st.over ? 'none' : '#6f7f5a'}" stroke-width="0.08"`);

  // Around the area everything is lighter: the numbers count what is inside the line.
  const win = [[-vw, -vh], [vw, -vh], [vw, vh], [-vw, vh]];
  if (D === data) add('Outside the area', `<path d="${path([win, D.ring])}" fill="${paper}" fill-opacity="0.62" fill-rule="evenodd"/>`);
  // In the atlas the frame of a map is the edge of a square area itself: one frame, not one inside another.
  if (D === data && !(pre && square(D.ring))) add('Edge of the area', `<path d="${path([D.ring])}"/>`, `fill="none" stroke="${neg ? st.paper : st.ink}" stroke-width="${small ? 0.25 : 0.5}" stroke-linejoin="round"`);
  if (plot.length) add('Your plot', `<path d="${path(plot)}"/>`, `fill="none" stroke="${st.accent}" stroke-width="${small ? 0.3 : 0.6}" stroke-linejoin="round"`);
  if (!small && $('names').checked && (kind === 'transport' || kind === 'landmarks')) add('Street names', streetNames(rs, k, vw, vh, X, Y), `font-size="1.9" fill="${st.ink}" stroke="${paper}" stroke-width="0.7" stroke-linejoin="round" paint-order="stroke" text-anchor="middle"`);
  const z = small ? 0.55 : 1, dot = (p, c, t, r) => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${r.toFixed(2)}" fill="${c}" stroke="${dark(c) ? st.paper : st.ink}" stroke-width="${dark(c) ? 0.3 : 0.2}"/>` + (small ? '' : `<text x="${X(p[0])}" y="${(+Y(p[1]) + r * 0.45).toFixed(2)}" font-size="${(r * 1.25).toFixed(2)}" font-weight="700" fill="${dark(c) ? '#ffffff' : st.ink}" text-anchor="middle">${t}</text>`);
  if (kind === 'transport') add('Stops', D.stopsU.filter(s => Math.abs(s.p[0]) < vw && Math.abs(s.p[1]) < vh).map(s => dot(s.p, st.stop[s.kind], STOPL[s.kind], 1.6 * z)).join(''));
  if (kind === 'landmarks') add('Landmarks', D.marks.map((m, i) => dot(m.p, m.listed ? st.markListed : st.mark, i + 1, 2.1 * z)).join(''));
  const id = P + kind + 'clip', R = `x="${bx.x.toFixed(2)}" y="${bx.y.toFixed(2)}" width="${bx.w.toFixed(2)}" height="${bx.h.toFixed(2)}"`;
  return `<defs><clipPath id="${id}"><rect ${R}/></clipPath></defs><g clip-path="url(#${id})"><rect ${R} fill="${paper}"/>\n${out.join('')}</g><rect ${R} fill="none" stroke="${st.ink}" stroke-width="0.25"/>`;
}
// The plot chosen in another tool, in metres around the site.
function plotRings() { const p = ATools.getParcel(); return p && p.rings ? p.rings.map(r => r.map(([lat, lng]) => ATFabric.xy(lat, lng, data.o))).filter(r => r.length > 2 && r.some(q => Math.abs(q[0]) < data.w / 2 && Math.abs(q[1]) < data.h / 2)) : []; }
// The names of the streets, along the longest nearly straight piece of each, the main streets first, none over another.
function streetNames(rs, k, vw, vh, X, Y) {
  const by = new Map(); rs.forEach(r => { const n = (r.t.name || '').trim(); if (n && !/foot|cycle/.test(ROADW[r.k][2])) (by.get(n) || by.set(n, []).get(n)).push(r); });
  const rank = l => Math.max(...l.map(r => ORDER.indexOf(r.k))), put = []; let s = '';
  [...by].sort((a, b) => rank(b[1]) - rank(a[1])).forEach(([n, l]) => {
    const need = n.length * 1.02 + 3; let best = null;
    l.forEach(({ line: L }) => { let from = 0; for (let i = 1; i < L.length; i++) {
      const a = L[from], b = L[i], c = L[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (len * k >= need && Math.abs(m[0]) + len / 9 < vw && Math.abs(m[1]) + len / 9 < vh && data.inArea(m) && (!best || len > best.len)) best = { len, m, a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      if (c) { const t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(Math.sin(t)) > 0.14 || Math.cos(t) < 0) from = i; } } });
    if (!best) return; const x = +X(best.m[0]), y = +Y(best.m[1]); let g = -best.a * 180 / Math.PI; if (g > 90) g -= 180; if (g <= -90) g += 180;
    const c = Math.cos(g * Math.PI / 180), q = Math.sin(g * Math.PI / 180), pts = [-0.5, -0.25, 0, 0.25, 0.5].map(t => [x + t * (need - 3) * c, y + t * (need - 3) * q]);
    if (put.some(p => pts.some(o => Math.hypot(o[0] - p[0], o[1] - p[1]) < 2.8))) return; put.push(...pts);
    s += `<text transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${g.toFixed(1)})" y="0.65">${esc(n)}</text>`;
  });
  return s;
}

// ---------- Legend ----------
// One sign, 6 × 3.6 mm. Hatches come from patterns(P).
function sign(sw, x, y, P) {
  const st = STYLES[style], mid = y + 1.8, ln = (c, w, extra = '') => `<path d="M${x} ${mid}H${x + 6}" stroke="${c}" stroke-width="${w}"${extra}/>`;
  if (!sw) return '';
  if (sw.box) { const l = st.f[sw.box] || []; return l.map(([c, op = 1]) => `<rect x="${x}" y="${y}" width="6" height="3.6" fill="${c[0] === '@' ? `url(#${P}${c.slice(1)})` : c}" fill-opacity="${op}"${st.over ? ' style="mix-blend-mode:multiply"' : ''}/>`).join('') + (sw.box === 'fig' ? '' : `<rect x="${x}" y="${y}" width="6" height="3.6" fill="none" stroke="${/unknown|flU/.test(sw.box) || !st.house ? st.faint : st.house}" stroke-width="0.12"/>`); }
  if (sw.edge) return `<rect x="${x}" y="${y}" width="6" height="3.6" fill="none" stroke="${st.pale || st.faint}" stroke-width="0.25"/>`;
  if (sw.line) return st.road[sw.line] ? ln(st.road[sw.line], sw.w) : ln(st.kerb, 1.6) + ln(st.street, 1.3);
  if (sw.rail) return ln(st.road[sw.rail], 0.8, sw.rail === 'metro' ? ' stroke-dasharray="1.6 1"' : '') + (sw.rail === 'rail' ? ln(st.paper, 0.45, ' stroke-dasharray="1.5"') : '');
  if (sw.walk != null) return ln(st.walk[sw.walk], BANDW[sw.walk], ' stroke-linecap="round"');
  if (sw.ring) return ln(st.faint, 0.2, ' stroke-dasharray="1.2 .8"');
  if (sw.letter) return letterSign(st, x + 3, mid, sw.letter, 1.8);
  if (sw.tree) return `<circle cx="${x + 3}" cy="${mid}" r="1.3" fill="${st.f.tree[0][0]}" fill-opacity="${st.f.tree[0][1] || 1}"/>`;
  const c = sw.stop ? st.stop[sw.stop] : sw.listed ? st.markListed : st.mark;
  return `<circle cx="${x + 3}" cy="${mid}" r="1.7" fill="${c}" stroke="${dark(c) ? 'none' : st.ink}" stroke-width="0.2"/><text x="${x + 3}" y="${y + 2.55}" font-size="2.1" font-weight="700" fill="${dark(c) ? '#ffffff' : st.ink}" text-anchor="middle">${sw.stop ? STOPL[sw.stop] : sw.mark}</text>`;
}
const cutText = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
function legend(kind, P) {
  const st = STYLES[style], { groups, notes } = rowsOf(kind); let o = '', y = 1;
  const text = (t, x, yy, size, c, extra = '') => `<text x="${x}" y="${yy.toFixed(1)}" font-size="${size}" fill="${c}"${extra}>${esc(t)}</text>`;
  groups.forEach(g => {
    o += text(g.head, 0, y + 3, 2.8, st.ink, ' font-weight="650"') + (g.unit ? text(g.unit, 86, y + 3, 2.2, st.soft, ' text-anchor="end"') : ''); y += 6;
    g.rows.forEach(r => { const v = r.val != null ? cutText(String(r.val), 22) : ''; o += sign(r.sw, 0, y, P) + text(cutText(r.label, v ? 44 - v.length : 48), r.sw ? 8 : 0, y + 2.7, 2.8, st.ink) + (v ? text(v, 86, y + 2.7, kind === 'landmarks' ? 2.3 : 2.8, st.soft, ' text-anchor="end"') : ''); y += 4.7; }); y += 2;
  });
  if (notes.length) { o += text('Notes on the map', 0, y + 3, 2.8, st.ink, ' font-weight="650"'); y += 6; notes.concat(mapOf(kind) !== data ? [] : 'The numbers are for the area inside the line.').forEach(t => { ATSheet.lines(t, 60).forEach(l => { o += text(l, 0, y + 2.6, 2.6, st.soft); y += 3.6; }); y += 1; }); }
  legend.h = y + 1; return o;
}

// ---------- Sheets ----------
const sources = D => `Data © OpenStreetMap contributors (ODbL)${D.fallback ? ' via ' + (D.fallback === 'overture' ? 'Overture Maps (CDLA-P 2.0)' : 'OpenFreeMap') : ''}${D.ghsl || D.N.people ? `; ${[D.ghsl && 'heights GHS-BUILT-H 2018', D.N.people && 'residents GHS-POP 2025'].filter(Boolean).join(' and ')}, EC JRC (CC BY 4.0)` : ''}; downloaded ${D.day}. Things that are not in OpenStreetMap are missing. Made with a_tools.`;
const walkSources = () => `Streets and places © OpenStreetMap contributors (ODbL)${walk.fallback ? ' via ' + (walk.fallback === 'overture' ? 'Overture Maps (CDLA-P 2.0)' : 'OpenFreeMap') : ''}${walk.src ? `; heights ${walk.src}` : ''}${walk.pop ? '; residents GHS-POP 2025, EC JRC (CC BY 4.0)' : ''}; downloaded ${walk.day}. Places that are not in OpenStreetMap are missing. Made with a_tools.`;
const scaleOf = kind => (kind === 'atlas' ? atlasScale() : kind === 'walk' ? walkScale() : kind === 'growth' ? growScale() : S);
const siteName = () => $('title').value.trim() || data.o.name || '';
function sheetSvg(kind) {
  const D = data, st = STYLES[style], P = 'um' + (++clipN) + '-', atlas = kind === 'atlas', sc = scaleOf(kind), lg = legend(kind, P + 'L');   // ids unique per render
  const f = ATSheet.frame({ w: PAGE.w, h: PAGE.h, kicker: 'Urban analysis', title: TITLES[kind], subtitle: kind === 'walk' ? walkSub() : kind === 'growth' ? growSub() : SUBS[kind], site: siteName(), coords: ATSheet.coords(D.o.lat, D.o.lng), scale: sc, scaleBar: { scale: sc }, sheet: NOS[kind], of: '09', sources: kind === 'walk' ? walkSources() : kind === 'growth' ? growSources() : sources(D),
    legend: lg, legendW: 88, legendH: legend.h, accent: st.accent, ink: st.ink, paper: st.paper, overlay: true });
  const v = atlas ? PAGE.A : mapOf(kind) !== data ? ownBox(mapOf(kind), sc) : mapBox(), [, head, frame] = /^([\s\S]*?<svg\b[^>]*>)([\s\S]*)$/.exec(f.svg);
  return head.replace('<svg ', '<svg xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ').replace(/ data-area="[^"]*"/, '').replace(/>$/, ` data-area="${[v.x, v.y, v.w, v.h].map(n => n.toFixed(2)).join(' ')}">`)
    + (has() ? `<defs>${patterns(P + 'L', st.ink)}</defs>` : '') + layer('Frame', frame) + (atlas ? atlasMaps(P) : mapLayer(kind, v, sc, P)) + layer('Title block', f.over) + '</svg>';
}
// The atlas: all six maps on one sheet, at the first round scale at which the whole area fits its place. Each map fills its place
// with what is around the area, as far as it is loaded.
const ROUND = [500, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 7500, 10000, 12500, 15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000, 150000, 200000];
function atlasGrid() { const A = PAGE.A, m = 5, up = PAGE.h > PAGE.w, nc = up ? 2 : 3, nr = up ? 3 : 2, gap = 7, cap = 6; return { nc, gap, cap, x: A.x + m, y: A.y + m, foot: 15, nr, H: A.h - 2 * m, w: (A.w - 2 * m - gap * (nc - 1)) / nc, h: (A.h - 2 * m - gap * (nr - 1)) / nr - cap - 15 }; }
function atlasScale() { const g = atlasGrid(), [w, h] = extentOf(data.area); return ROUND.find(s => w * 1000 / s <= g.w - 2 && h * 1000 / s <= g.h - 2) || 250000; }
function atlasMaps(P) {
  const g = atlasGrid(), sc = atlasScale(), st = STYLES[style], [aw, ah] = extentOf(data.area), one = square(data.ring), w = Math.min(g.w, (one ? aw : data.w) * 1000 / sc), h = Math.min(g.h, (one ? ah : data.h) * 1000 / sc);
  const block = g.cap + h + g.foot, room = Math.min(24, (g.H - g.nr * block) / Math.max(1, g.nr - 1)), top = g.y + (g.H - g.nr * block - (g.nr - 1) * room) / 2;
  return KINDS.map((kd, i) => { const x = g.x + (i % g.nc) * (g.w + g.gap) + (g.w - w) / 2, y = top + Math.floor(i / g.nc) * (block + room) + g.cap;
    return keysOf(kd).map(([t, v], j) => `<text x="${x.toFixed(1)}" y="${(y + h + 4.4 + j * 4).toFixed(1)}" font-size="2.6" fill="${st.ink}">${esc(t)}</text><text x="${(x + w).toFixed(1)}" y="${(y + h + 4.4 + j * 4).toFixed(1)}" font-size="2.6" font-weight="650" text-anchor="end" fill="${st.ink}">${esc(v)}</text>`).join('') + `<text x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" font-size="3.2" font-weight="650" fill="${st.ink}">${esc(TITLES[kd])}</text>` + mapLayer(kd, { x, y, w, h }, sc, P, TITLES[kd] + ' - '); }).join('');
}

// ---------- Tables ----------
function csvText() {
  const D = data, N = D.N, out = [['sheet', 'item', 'count', 'value', 'unit', 'share_pct']], share = (a, b) => (100 * a / Math.max(1e-9, b)).toFixed(1);
  out.push(['area', areaText(D.area), '', Math.round(D.m2), 'm2', ''], ['area', 'land without the sea', '', Math.round(N.land), 'm2', share(N.land, D.m2)]);
  N.use.forEach(r => out.push(['land use', LUN[r.k], r.n, Math.round(r.a), 'm2 footprint', share(r.a, N.foot)]));
  N.ways.forEach(r => out.push(['transport', r.n, '', r.km.toFixed(3), 'km', ''])); out.push(['transport', 'streets per land', '', (N.street / (N.land / 1e6)).toFixed(2), 'km/km2', '']);
  N.stops.forEach(r => out.push(['transport', STOPN[r.k], r.c, '', '', ''])); if (N.toStop != null) out.push(['transport', `floor area within ${TO_STOP} m of a stop`, '', '', '', share(N.toStop, 1)]);
  N.open.forEach(r => out.push(['open space', r.n, '', Math.round(r.a), 'm2', share(r.a, D.m2)])); out.push(['open space', 'trees in OpenStreetMap', N.trees, '', '', '']); if (N.toGreen != null) out.push(['open space', `floor area within ${TO_GREEN} m of a green space`, '', '', '', share(N.toGreen, 1)]);
  D.marks.forEach((m, i) => out.push(['landmarks', `${i + 1}. ${m.name} (${m.kind})`, '', '', '', '']));
  N.floors.forEach(r => out.push(['density', r.n, r.c, Math.round(r.a), 'm2 footprint', share(r.a, N.foot)])); out.push(['density', 'floor area', '', Math.round(N.gfa), 'm2', ''], ['density', 'floor area ratio', '', N.far.toFixed(3), '', ''], ['density', 'ground covered by buildings', '', '', '', share(N.cover, 1)]);
  if (N.people) out.push(['density', 'residents (GHS-POP 2025)', N.people, '', '', ''], ['density', 'residents per hectare', '', (N.people / (N.land / 1e4)).toFixed(0), '1/ha', '']);
  if (walkReady()) { const W = walkNow(), u = W.by === 'time' ? 'min' : 'm', v = d => (W.by === 'time' ? (d / W.u).toFixed(1) : Math.round(d)); REACH[W.by].forEach((r, i) => out.push(['walking', `streets ${bandName(W, i)}`, '', W.km[i].toFixed(3), 'km', '']));
    W.needs.forEach(n => out.push(['walking', `nearest ${n.name.toLowerCase()}${n.near && n.near.name ? ` (${n.near.name})` : ''}`, n.in, n.near ? v(n.near.d) : '', u, ''])); if (W.people) W.people.forEach((p, i) => out.push(['walking', `residents within ${REACH[W.by][i]} ${u} (GHS-POP 2025)`, nice2(p), '', '', ''])); }
  if (growReady()) { const G = growNow(); G.all.forEach((v, i) => out.push(['growth', `settled on the map by ${GROW_Y + i}`, '', Math.round(v), 'm2', share(v, G.m2)])); G.own.forEach((v, i) => out.push(['growth', `settled in the area by ${GROW_Y + i}`, '', Math.round(v), 'm2', share(v, G.ownM2)])); }
  return out.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}
// Everything on the maps for a GIS program, in degrees: the property "layer" says what it is.
function geoText() {
  const D = data, [kx, ky] = ATUtm.mpd(D.o.lat), ll = p => [+(D.o.lng + p[0] / kx).toFixed(7), +(D.o.lat + p[1] / ky).toFixed(7)], F = [], add = (layer, type, coordinates, p = {}) => F.push({ type: 'Feature', properties: { layer, ...p }, geometry: { type, coordinates } });
  const shut = r => { const c = r.map(ll), a = c[0], b = c[c.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) c.push(a); return c; }, turn = (r, ccw) => ((ATFabric.signedArea(r) > 0) === ccw ? r : r.slice().reverse());
  const poly = (layer, rs, p) => { const outer = rs.filter((r, i) => !rs.some((o, j) => j !== i && ATFabric.inside(r[0], o))); add(layer, 'MultiPolygon', outer.map(o => [shut(turn(o, true)), ...rs.filter(r => r !== o && !outer.includes(r) && ATFabric.inside(r[0], o)).map(r => shut(turn(r, false)))]), p); };
  poly('area', [D.ring], { name: siteName() });
  D.buildings.forEach(b => poly('buildings', b.r, { id: b.id, use: LUN[b.cls], use_estimated: !!b.guess, floors: b.fl, floors_estimated: !!b.flEst, footprint_m2: Math.round(b.area), in_area: b.in, stop_within_400m: b.stop, green_within_300m: b.green, name: b.t.name }));
  D.roads.filter(r => r.line.length > 1).forEach(r => add('streets', 'LineString', r.line.map(ll), { class: r.k, name: r.t.name })); D.rails.filter(r => r.line.length > 1).forEach(r => add('railways', 'LineString', r.line.map(ll), { class: r.k }));
  D.green.forEach(g => poly('green spaces', g.r, { kind: g.kind, name: g.t.name })); D.squares.forEach(g => poly('squares', g.r, { name: g.t.name })); D.water.forEach(g => poly('water', g.r, { name: g.t.name, sea: g.t.natural === 'sea' }));
  D.stopsU.forEach(s => add('stops', 'Point', ll(s.p), { kind: s.kind, name: s.name })); D.marks.forEach((m, i) => add('landmarks', 'Point', ll(m.p), { number: i + 1, name: m.name, kind: m.kind, listed: m.listed, wikidata: m.wd || undefined })); D.trees.forEach(t => add('trees', 'Point', ll(t)));
  if (walkReady()) { const W = walkNow(); W.lines.forEach((l, i) => l.length && add('walking', 'MultiLineString', l.map(q => q.map(ll)), { from: i ? REACH[W.by][i - 1] : 0, to: REACH[W.by][i], unit: W.by === 'time' ? 'min' : 'm' })); W.needs.forEach(n => n.near && add('nearest places', 'Point', ll(n.near.p), { kind: n.name, name: n.near.name || undefined, walk: walkVal(W, n.near.d) })); }
  // Holes come after the outline around them: the smallest one that holds a point of theirs.
  if (growReady()) grown.loops.forEach((l, i) => {
    const outer = l.filter(r => ATFabric.signedArea(r) > 0).map(r => ({ r, b: boundsOf(r), holes: [] })).sort((a, b) => ATFabric.signedArea(a.r) - ATFabric.signedArea(b.r));
    l.filter(r => ATFabric.signedArea(r) < 0).forEach(r => { const [w, e, s, n] = boundsOf(r), q = [(r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2], m = [r[1][0] - r[0][0], r[1][1] - r[0][1]], u = Math.hypot(...m), at = [q[0] - m[1] / u, q[1] + m[0] / u]; const o = outer.find(x => x.b[0] < w && x.b[1] > e && x.b[2] < s && x.b[3] > n && ATFabric.inside(at, x.r)); if (o) o.holes.push(r); });
    if (outer.length) add('growth', 'MultiPolygon', outer.map(x => [shut(x.r), ...x.holes.map(shut)]), { settled: growName(i), source: 'World Settlement Footprint Evolution, DLR, CC BY 4.0' });
  });
  return JSON.stringify({ type: 'FeatureCollection', name: siteName(), attribution: `© OpenStreetMap contributors (ODbL)${growReady() ? '; growth © DLR (CC BY 4.0)' : ''}`, features: F });
}
