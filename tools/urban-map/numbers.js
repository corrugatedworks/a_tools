// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: the numbers of the area. Everything counts only what is inside the area; a building counts where its middle is.
const FL = [['fl1', '1–2 floors', 1, 2], ['fl2', '3–4 floors', 3, 4], ['fl3', '5–6 floors', 5, 6], ['fl4', '7–9 floors', 7, 9], ['fl5', '10 floors or more', 10, 999]];
const flKey = n => n == null ? 'flU' : (FL.find(r => n >= r[2] && n <= r[3]) || FL[4])[0];
const greenKey = k => /cemetery/.test(k) ? 'cemetery' : /pitch|playground/.test(k) ? 'play' : /wood|forest|scrub/.test(k) ? 'wood' : /beach/.test(k) ? 'beach' : 'park';
const STOPL = { bus: 'B', dolmus: 'D', tram: 'T', metro: 'M', rail: 'R', ferry: 'F' };
const STOPN = { bus: 'Bus stops', dolmus: 'Dolmuş stops', tram: 'Tram stops', metro: 'Metro entrances', rail: 'Rail stations', ferry: 'Ferry piers' };
const WAYS = [['Motorway, trunk, primary', 'major', 1.6, /^(motorway|trunk|primary)/], ['Secondary', 'secondary', 1.3, /^secondary/], ['Tertiary', 'tertiary', 1.1, /^tertiary/], ['Local streets', 'local', 0.9, /^(residential|unclassified|living_street|service|track)$/],
  ['Pedestrian streets', 'ped', 0.9, /^pedestrian$/], ['Footpaths, steps', 'foot', 0.3, /^(footway|path|steps)$/], ['Cycleways', 'cycle', 0.4, /^cycleway$/]];
const railOf = k => (k === 'subway' ? 'metro' : /tram|light_rail/.test(k) ? 'tram' : 'rail');
const nice2 = v => { const k = 10 ** (Math.floor(Math.log10(v || 1)) - 1); return +(Math.round(v / k) * k).toPrecision(12); };   // two figures: an estimate

function numbers(D, pop) {
  const B = D.buildings.filter(b => b.in), sum = (l, f) => l.reduce((s, x) => s + f(x), 0), N = { n: B.length, foot: sum(B, b => b.area), gfa: sum(B, b => b.area * (b.fl || 0)), est: B.filter(b => b.flEst).length, noFl: B.filter(b => b.fl == null).length };
  // Uses, by number and by footprint.
  const by = {}; B.forEach(b => { const u = by[b.cls] || (by[b.cls] = { k: b.cls, n: 0, a: 0 }); u.n++; u.a += b.area; });
  N.use = Object.values(by).sort((a, b) => (a.k === 'unknown') - (b.k === 'unknown') || b.a - a.a);
  N.guess = B.filter(b => b.guess).length; N.guessA = sum(B, b => (b.guess ? b.area : 0));
  N.shops = D.pois.filter(p => POI_COM(p.t) && D.inArea(p.p)).length;
  N.floors = FL.map(([k, n]) => ({ k, n, c: 0, a: 0 })).concat([{ k: 'flU', n: 'Height not known', c: 0, a: 0 }]); B.forEach(b => { const r = N.floors.find(q => q.k === flKey(b.fl)); r.c++; r.a += b.area; }); N.floors = N.floors.filter(r => r.c);
  // Streets: cut into short pieces, so that a street over the edge counts up to it.
  N.km = {};
  D.roads.forEach(r => { let L = 0; for (let i = 0; i + 1 < r.line.length; i++) { const a = r.line[i], b = r.line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 10)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; if (D.inArea([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])) L += l / n; } } if (L) N.km[r.k] = (N.km[r.k] || 0) + L / 1000; });
  N.ways = WAYS.map(([n, slot, w, re]) => ({ n, slot, w, km: sum(Object.entries(N.km).filter(([k]) => re.test(k)), e => e[1]) })).filter(r => r.km >= 0.005);
  N.street = sum(N.ways.filter(r => !/foot|cycle/.test(r.slot)), r => r.km);
  N.stops = Object.keys(STOPL).map(k => ({ k, c: D.stopsU.filter(s => s.kind === k && D.inArea(s.p)).length })).filter(r => r.c);
  // Shapes that lie over each other (a playground in a park, a wood in a park) count once: each point takes the first that holds it.
  const kinds = [['Sea', 'water', D.water.filter(g => g.t.natural === 'sea')], ['Water', 'waterOn', D.water.filter(g => g.t.natural !== 'sea')], ['Playgrounds, sports grounds', 'play', D.green.filter(g => greenKey(g.kind) === 'play')], ['Cemeteries', 'cemetery', D.green.filter(g => greenKey(g.kind) === 'cemetery')], ['Beaches', 'beach', D.green.filter(g => greenKey(g.kind) === 'beach')],
    ['Woods and scrub', 'wood', D.green.filter(g => greenKey(g.kind) === 'wood')], ['Parks, gardens, grass', 'park', D.green.filter(g => greenKey(g.kind) === 'park')], ['Squares, pedestrian areas', 'square', D.squares]];
  const [w, e, s, n] = boundsOf(D.ring), st = Math.max(2, Math.sqrt((e - w) * (n - s) / 60000)), got = kinds.map(() => 0); let all = 0, green = 0, publicG = 0;
  const pub = D.green.filter(g => PUBLIC_GREEN.test(g.kind) && g.t.access !== 'private'), holds = (g, p) => inBox(p, g.box) && g.r.reduce((c, r) => c !== ATFabric.inside(p, r), false);
  for (let y = s + st / 2; y < n; y += st) {
    const row = kinds.map(k => k[2].filter(g => g.box[2] <= y && g.box[3] >= y)), pr = pub.filter(g => g.box[2] <= y && g.box[3] >= y);
    for (let x = w + st / 2; x < e; x += st) { const p = [x, y]; if (!D.inArea(p)) continue; all++; const i = row.findIndex(l => l.some(g => holds(g, p))); if (i >= 0) { got[i]++; if (i > 1 && i < 7 && i !== 4) green++; } if (pr.some(g => holds(g, p))) publicG++; }
  }
  const per = D.m2 / Math.max(1, all); N.open = kinds.map(([n, k], i) => ({ n, k, a: got[i] * per })).filter(r => r.a >= 1); N.open.sort((a, b) => (/^water/.test(a.k)) - (/^water/.test(b.k)) || b.a - a.a);
  N.green = green * per; N.publicGreen = publicG * per; N.land = Math.max(1, D.m2 - got[0] * per); N.trees = D.trees.filter(D.inArea).length;
  N.cover = N.foot / N.land; N.far = N.gfa / N.land;
  // Shares of the floor area near a stop and near a green space. Without floors the footprint counts once.
  const fa = b => b.area * (b.fl || 1), tot = sum(B, fa) || 1; N.toStop = D.stops.length ? sum(B.filter(b => b.stop), fa) / tot : null; N.toGreen = D.green.length ? sum(B.filter(b => b.green), fa) / tot : null;
  // Residents from the 100 m cells of GHS-POP: each piece of the area takes its share of the cell it is in.
  if (pop && pop.raw) { const [mx, my] = ATUtm.mpd(D.o.lat), cell = pop.raw.h.sx * mx * pop.raw.h.sy * my, q = 20; let r = 0; for (let x = w + q / 2; x < e; x += q) for (let y = s + q / 2; y < n; y += q) if (D.inArea([x, y])) r += pop.at(x, y) * q * q / cell; N.people = r >= 50 ? nice2(r) : 0; }
  N.med = B.map(b => b.area).sort((a, b) => a - b)[B.length >> 1] || 0;
  return N;
}

const isOld = t => !!t.heritage || (!!t.historic && t.historic !== 'no');
// Buildings far from a stop or a green space are marked only where some are near: else a sentence is enough.
const someFar = v => v != null && v > 0 && v < 0.9995;
// The rows and the sentences of one sheet, for its legend and for the panel. A row: { sw: its sign, label, val }.
const pct = v => (v > 0 && v < 0.005 ? 'under 1 %' : Math.round(100 * v) + ' %'), ha = v => fmt(v / 1e4, v < 1e5 ? 2 : 1) + ' ha', box = key => ({ box: key });
function rowsOf(kind) {
  if (kind === 'walk') return walkRows(); if (kind === 'growth') return growRows();
  const D = data, N = D.N, out = [], notes = [], put = (head, unit, rows) => rows.length && out.push({ head, unit, rows });
  const people = N.people ? `About ${fmt(N.people)} people live in the area (GHS-POP, 2025).` : '';
  if (kind === 'landuse') {
    put('Building use', 'buildings · footprint', [...N.use.map(r => ({ sw: box(r.k), label: LUN[r.k], val: `${fmt(r.n)} · ${pct(r.a / N.foot)}` })), ...(N.guess ? [{ sw: { edge: 1 }, label: 'Use estimated, grey edge', val: `${fmt(N.guess)} · ${pct(N.guessA / N.foot)}` }] : [])]);
    const top = N.use.find(r => r.k !== 'unknown'), no = N.use.find(r => r.k === 'unknown');
    notes.push(`There are ${fmt(N.n)} buildings with ${ha(N.foot)} of footprint.`, top && `The most common use is ${LUN[top.k].toLowerCase()}, with ${pct(top.a / N.foot)} of the footprint.`, N.guess && `${pct(N.guess / N.n)} of the buildings have no use of their own in OpenStreetMap. Theirs is estimated from the land use around them, so check it on site.`, N.shops && `${fmt(N.shops)} shops, cafés, offices and services are mapped as points.`, no && no.a / N.foot > 0.005 && `The use of ${pct(no.a / N.foot)} of the footprint is not in OpenStreetMap. Check it on site.`);
  } else if (kind === 'transport') {
    put('Streets', 'km', N.ways.map(r => ({ sw: { line: r.slot, w: r.w }, label: r.n, val: fmt(r.km, 1) })));
    put('Railways', '', [['rail', 'Railway'], ['tram', 'Tram'], ['metro', 'Metro']].filter(([k]) => D.rails.some(r => railOf(r.k) === k)).map(([k, n]) => ({ sw: { rail: k }, label: n })));
    put('Stops', 'number', N.stops.map(r => ({ sw: { stop: r.k }, label: STOPN[r.k], val: r.c })));
    if (someFar(N.toStop)) put('Access', '', [{ sw: box('far'), label: `More than ${TO_STOP} m from a stop` }]);
    notes.push(`There are ${fmt(N.street / (N.land / 1e6), 1)} km of streets per km², without footpaths and cycleways.`, N.toStop != null ? `${pct(N.toStop)} of the floor area is within ${TO_STOP} m of a stop, in a straight line.` : 'No stops are mapped here.', 'The thickness of a street shows its class and not the real traffic.');
  } else if (kind === 'open') {
    put('Open space', 'area · share', N.open.map(r => ({ sw: box(r.k), label: r.n, val: `${ha(r.a)} · ${fmt(100 * r.a / D.m2, 1)} %` })));
    put('Trees', 'number', [{ sw: { tree: 1 }, label: 'Trees in OpenStreetMap', val: fmt(N.trees) }]);
    if (someFar(N.toGreen)) put('Access', '', [{ sw: box('far'), label: `More than ${TO_GREEN} m from a green space` }]);
    notes.push(`Green spaces cover ${fmt(100 * N.green / N.land, 1)} % of the land.`, N.people && N.publicGreen ? `There are about ${fmt(nice2(N.publicGreen / N.people), N.publicGreen / N.people < 10 ? 1 : 0)} m² of public green space per resident.` : '', N.toGreen != null ? `${pct(N.toGreen)} of the floor area is within ${TO_GREEN} m of a public green space of 0.5 ha or more, in a straight line.` : '');
  } else if (kind === 'landmarks') {
    put('Landmarks', '', D.marks.map((m, i) => ({ sw: { mark: i + 1, listed: m.listed }, label: m.name, val: m.kind[0].toUpperCase() + m.kind.slice(1), wd: m.wd })));
    if (D.buildings.some(b => b.in && isOld(b.t))) put('Buildings', '', [{ sw: box('heritage'), label: 'Historic or listed building' }]);
    notes.push(D.marks.length ? D.marks.some(m => m.listed) && 'A filled circle is a listed building or place.' : 'No named historic places, monuments, attractions or civic buildings are mapped here.');
  } else if (kind === 'density') {
    put('Height', 'buildings · footprint', [...N.floors.map(r => ({ sw: box(r.k), label: r.n, val: `${fmt(r.c)} · ${pct(r.a / N.foot)}` })), ...(N.est && N.est < N.n ? [{ sw: { edge: 1 }, label: 'Floors estimated, grey edge', val: fmt(N.est) }] : [])]);
    put('Density', '', [{ label: 'Floor area ratio', val: fmt(N.far, 2) }, { label: 'Ground covered by buildings', val: pct(N.cover) }, { label: 'Average floors', val: fmt(N.gfa / Math.max(1, N.foot), 1) }, ...(N.people ? [{ label: 'Residents per hectare', val: fmt(nice2(N.people / (N.land / 1e4))) }] : [])]);
    notes.push(`There are about ${ha(N.gfa)} of floor area on ${ha(N.land)} of land.`, people, N.est && `${pct(N.est / N.n)} of the buildings have no height in OpenStreetMap. Their floors are estimated from the average height around them (GHS-BUILT-H, 2018).`, N.noFl && `${fmt(N.noFl)} buildings have no height at all. Check them on site.`, D.gap > 0.15 && `Buildings are missing in OpenStreetMap here: ${pct(D.gap)} of the built land has none. The floor area ratio is a minimum.`);
  } else {
    put(kind === 'atlas' ? 'The area' : 'Figure-ground', '', [{ sw: kind === 'atlas' ? null : box('fig'), label: 'Buildings', val: fmt(N.n) }, { label: 'Ground covered by buildings', val: pct(N.cover) }, ...(kind === 'atlas' ? [{ label: 'Floor area ratio', val: fmt(N.far, 2) }, { label: 'Green spaces', val: `${fmt(100 * N.green / N.land, 1)} %` }, { label: 'Streets', val: fmt(N.street, 1) + ' km' }, ...(N.people ? [{ label: 'Residents', val: fmt(N.people) }] : [])] : [{ label: 'Median footprint', val: fmt(N.med) + ' m²' }])]);
  }
  return { groups: out, notes: notes.filter(Boolean) };
}
// The three figures under each map of the atlas.
function keysOf(kind) {
  const D = data, N = D.N;
  return ({ landuse: N.use.filter(r => r.k !== 'unknown').slice(0, 3).map(r => [LUN[r.k], pct(r.a / N.foot)]),
    transport: [['Streets', fmt(N.street, 1) + ' km'], ['Stops', fmt(N.stops.reduce((a, r) => a + r.c, 0))], N.toStop != null && [`Floor area within ${TO_STOP} m of a stop`, pct(N.toStop)]],
    open: [['Green spaces', fmt(100 * N.green / N.land, 1) + ' %'], N.people && ['Public green space per resident', fmt(N.publicGreen / N.people, 1) + ' m²'], N.toGreen != null && [`Floor area within ${TO_GREEN} m of a green space`, pct(N.toGreen)]],
    landmarks: [['Landmarks', fmt(D.marks.length)], ['Listed', fmt(D.marks.filter(m => m.listed).length)]],
    density: [['Floor area ratio', fmt(N.far, 2)], ['Average floors', fmt(N.gfa / Math.max(1, N.foot), 1)], N.people && ['Residents per hectare', fmt(nice2(N.people / (N.land / 1e4)))]],
    figure: [['Buildings', fmt(N.n)], ['Ground covered by buildings', pct(N.cover)], ['Median footprint', fmt(N.med) + ' m²']] })[kind].filter(Boolean);
}
