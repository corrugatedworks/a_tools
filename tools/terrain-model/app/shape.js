// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the loaded data turned into the model: the layers, the shaped ground, the buildings, the analysis and the
// trees. Nothing here touches the page, so that it runs beside it, in a worker (work.js), and a large area does not hold
// the page up. Needs the libraries of ../../../assets/lib, Clipper and earcut. The list of parts is in ../app.js.
import { cells, CUT, cutLine, cutPolys, inCut, lowHigh, many, nodes, setCut, wholeIn } from './area.js';

const tick = () => new Promise(r => setTimeout(r, 0));
// jo, OV, S2, W, BA, WD, CH, LB: the answers of the sources (null when one is missing); G and SRF: the GHSL answers as
// ATGhsl.still gives them; OWN: your own outlines ({ items, only }); set: the settings of the build; tell(step, state,
// note): how far it is. Gives the parts of the model that it worked out.
export async function shape({ o, half, area, SIZE, want, set, T0, jo, OV, S2, W, BA, WD, CH, LB, OWN, G: g0, SRF: s0 }, tell) {
  const G = ATGhsl.wake(g0), SRF = ATGhsl.wake(s0);
  const j = want.b ? withOwnBuildings(mergeSources(jo, OV, o, half), o, half, OWN) : mergeSources(jo, OV, o, half);

  // Layers from OSM.
  tell('shape', 'run'); setCut(area, half); await tick();
  const lay = j ? ATLand.parse(j, o, half) : { roads: [], rails: [], waterways: [], water: [], coast: [], cover: [], trees: [], rows: [], sea: [], metro: [] }, earth = lay.earth || {}; delete lay.earth;
  if (j && !lay.sea.length && j.sea.length) { const Lc = ATUtm.local(o), P = r => r.map(([lng, lat]) => Lc.xy(lat, lng)); lay.sea = j.sea.map(pg => ({ outer: P(pg.outer), holes: pg.holes.map(P) })); }
  if (!want.r) { lay.roads = []; lay.rails = []; }
  if (!want.w) { lay.water = []; lay.waterways = []; lay.sea = []; }
  if (!want.t) { lay.trees = []; lay.rows = []; }
  // Sea: flat at sea level (some elevation tiles carry the sea floor). The natural ground (Tn) keeps everything else
  // as measured; T is shaped below for the model.
  const seaMask = lay.sea.length ? maskOf(T0, lay.sea) : null, waterMask = maskOf(T0, [...lay.sea, ...lay.water], lay.waterways.filter(w => !w.tunnel));
  const openWater = lay.sea.length || lay.water.length ? maskOf(T0, [...lay.sea, ...lay.water]) : null;   // areas only: a flow line may follow a brook
  const Tn = { ...T0, z: Float32Array.from(T0.z) };
  if (seaMask) for (let k = 0; k < Tn.z.length; k++) if (seaMask[k]) Tn.z[k] = 0;
  ATTerrain.stats(Tn);
  // Sudden jumps eased for the model before it is shaped (pads and benches stay crisp on it): the shore of a flat
  // sea becomes a bank along the real coastline, and steps and teeth anywhere else join the ground around them. Smooth
  // slopes and the sea keep their heights; the analysis keeps the natural ground (Tn).
  const ease = easeGround(Tn, seaMask, lay.sea), T = ATTerrain.stats({ ...Tn, z: ease.z });
  const shaped = ease.n ? [`${ease.n.toLocaleString('en-US')} nodes of sudden jumps eased`] : [];
  // Town walls that only face the ramparts of a star fort are in the ground, not on it; the ground shows its banks too.
  const faced = !!(lay.walls && ATLand.revetted(lay.walls, earth.edges, T0.res)); if (faced) { lay.walls = lay.walls.filter(w => w.kind !== 'city'); earth.scarps = []; earth.ditches = []; }
  // The banks and ditches of forts and old sites, and the antique theatres on a slope, where the measured ground does not
  // show them; on both shaped grids (T and Tx), after the easing, which would wear them down.
  const works = ATTerrain.earthworks(Tn, earth), flat = new Set(works.theatres); works.apply(T);
  if (works.scarps + works.ditches) shaped.push(`${works.scarps} banks and ${works.ditches} ditches`); if (flat.size) shaped.push(`${flat.size} antique theatre${flat.size > 1 ? 's' : ''}`);
  const benchRoads = lay.roads.filter(r => r.car && !r.bridge && !r.tunnel && !r.area).map(r => ({ pts: r.pts, width: r.width }));
  if (set.bench && lay.roads.length) { ATTerrain.benches(T, benchRoads); shaped.push('road benches'); }
  // The sea stays at sea level: a bench along a shore road or a pad under a harbour building must not lift a sea node
  // (it left humps up to 1.8 m in the flat sea at Sinop, 134 nodes of 15 000).
  // So do the mapped rivers and lakes at the level of their water, as the measured ground is rough there (waterLevels).
  const deep = riverDepths(T, lay, seaMask), lakes = lay.water.filter(w => w.kind !== 'moat'), still = lakes.length ? maskOf(T, lakes).map((v, k) => (v && !(seaMask && seaMask[k]) && !(deep && deep[k]) ? 1 : 0)) : null;
  const level = still || deep ? ATTerrain.waterLevels(Tn, still, deep && Uint8Array.from(deep, v => (v ? 1 : 0))) : null;
  const flatSea = (G = T) => { if (!seaMask && !level) return; for (let k = 0; k < G.z.length; k++) { if (seaMask && seaMask[k]) G.z[k] = Tn.z[k]; else if (level && level[k] === level[k]) G.z[k] = level[k]; } ATTerrain.stats(G); };
  flatSea();
  // Ruins that are only a line on the ground: judged on the measured ground, before the pads flatten it.
  let traces = [];
  const massOpts = () => (traces = [], { flat, shown: (r, holes) => ATTerrain.remains(Tn, r, holes), trace: r => traces.push(r), fields: true, defH: set.defH, floorH: set.floorH, ground: (x, y) => ATTerrain.at(T, x, y), ghsl: G, heritage: WD });
  // Buildings cut to the square, or to the area drawn on the map, so the model has a clean edge.
  // One with a shape of its own (a roof, a nave, an arch) is shaped whole first and keeps that shape up to the edge.
  const cut = bs => cutShapes(bs, half);
  // Roof shapes from the data (roof:shape, building parts), and guessed house roofs when asked.
  let roofN = null;
  const roofed = bs => { if (set.roofs) roofN = ATFabric.roofs(bs, { floorH: set.floorH, guess: set.guess }); return bs; };
  // The likely form of the churches, large castles and palaces, caravanserais and antique theatres that the map gives only
  // as an outline (ATForms).
  let forms = null;
  const wholly = m => m.outer.every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half) && wholeIn(m.outer);
  const formed = bs => { const r = ATForms.apply(bs, { sites: (earth.sites || []).filter(s => s.castle).map(s => s.outer), roofs: set.roofs, hips: ATForms.pitched(o.lat, o.lng), old: ATLand.oldTown(earth) }), st = stageSolids(works.stages, bs, gAt); forms = { ...r.n, stage: st.length, roofs: !!set.roofs }; return r.list.concat(st); };
  const gAt = (x, y) => ATTerrain.at(T, x, y);
  // The model has two grounds: T with the surface of the water and Bed.T with the ground under it, and the page shows one or the
  // other (water.js). They differ only in the water, never under a building, so that nothing else moves. The depth of a
  // river is a usual one for its kind (ATLand.WATERWAY), as no source has it; lakes stay flat in both.
  const ways = lay.waterways.filter(w => !w.tunnel), under = bs => maskOf(T, bs, bs.map(b => ({ pts: [...b.outer, b.outer[0]], width: 2 * T.step })));
  const bedOf = (G, keep) => ATTerrain.riverBed(G, ways, deep, seaMask ? keep.map((v, k) => v || seaMask[k]) : keep);
  // An aqueduct or an old viaduct that the map draws as a building stands on arches and is no block, and gets no level ground;
  // nor is there a block where a road or a railway runs over a bridge.
  const SX = ATStructures, bands = [], overs = [...lay.roads.filter(r => r.car), ...lay.rails].filter(r => r.bridge && !r.tunnel);
  const solid = bs => { bands.length = 0; return bs.filter(b => { if (b.part || b.ruin || !b.tags) return true; if (SX.isArcade(b.tags) && SX.strip(b.outer)) { bands.push(b); return false; } return !(b.tags.building === 'bridge' && overs.some(r => r.pts.slice(1).some((p, i) => ATFabric.inside([(p[0] + r.pts[i][0]) / 2, (p[1] + r.pts[i][1]) / 2], b.outer)))); }); };
  let buildings = j && want.b ? solid(ATFabric.masses(j, o, half, massOpts())) : [];
  if (set.pads && buildings.length) { ATTerrain.pads(T, cut(buildings), Math.max(2, T.step * 1.5)); flatSea(); buildings = solid(ATFabric.masses(j, o, half, massOpts())); shaped.push('building pads'); }
  buildings = roofed(formed(buildings)); if (want.b) { SX.towers([], buildings, gAt); SX.canopies(buildings); } buildings = cut(buildings);
  lay.ruins = traces.flatMap(t => [t.outer, ...t.holes].map(r => ({ pts: [...r, r[0]], name: t.name })));
  let lod2 = null;
  if (LB && LB.buildings.length) { const r = mergeLod2(buildings, LB, T, half); buildings = cut(r.buildings); lod2 = { n: r.n, all: r.all, replaced: r.replaced, credit: LB.credit, src: LB.src }; }
  // The arches of an aqueduct go down to the bed of the river they cross.
  const under0 = arcadesHere(bands, lay) && (ways.length || deep) ? bedOf(T, under(buildings)) : T, bAt = (x, y) => ATTerrain.at(under0, x, y);
  // Castle and city walls, defensive towers and bridge decks stand on the shaped ground like buildings. No wall or tower
  // overlaps another or a mapped building.
  const trim = bs => cut(bs.filter(b => !b.cable || wholly(b)));
  // (The levels of an aqueduct are rows of arches and say nothing about its height.) What stands at its ends stops it.
  const tiers = b => b.known && !parseFloat(b.tags.height), stop = bands.map(b => b.outer).concat((lay.arcades || []).map(a => a.ring)), free = p => !buildings.some(b => Math.abs(b.outer[0][0] - p[0]) < 200 && Math.abs(b.outer[0][1] - p[1]) < 200 && ATFabric.inside(p, b.outer)) && !stop.some(r => ATFabric.inside(p, r)) && !lay.roads.some(r => !r.tunnel && !r.bridge && r.car && r.pts.some(q => Math.abs(q[0] - p[0]) < 300 && Math.abs(q[1] - p[1]) < 300) && SX.onLine(p, r.pts).d < r.width / 2 + 1);
  const arcades = want.b ? bands.flatMap(b => SX.arcade(b.outer, b.tags, bAt, { free, h: tiers(b) ? null : b.z1 - b.zm, known: b.known && !tiers(b), est: b.est === 'wikidata' ? 'wikidata' : null, name: b.landmark || b.tags.name || '' }) || []).concat((lay.arcades || []).flatMap(a => SX.arcade(a.ring, a.tags, bAt, { free, h: parseFloat(a.tags.height) || null, known: true }) || [])) : [];
  const ports = want.b ? SX.gates(lay.gates || [], buildings, lay.walls || [], lay.roads, gAt) : [];
  const walls = want.b ? cut(ATLand.wallSolids(lay.walls || [], lay.towers || [], gAt, [...buildings, ...arcades, ...ports])) : [];
  // What Wikidata knows of a bridge that the map names an item for: that it is an old one of stone, and how many arches it has.
  const known = new Map((WD || []).filter(w => w.arches).map(w => [w.id, w])); if (known.size) [...lay.roads, ...lay.rails, ...(lay.spans || [])].forEach(r => { const w = r.bridge && known.get(r.wd); if (w) { r.arches = true; if (w.spans) r.spans = w.spans; } });
  const below = arcades.map(b => b.outer), edge = CUT || [[-half, -half], [half, -half], [half, half], [-half, half]], decks = SX.bridges([...lay.roads, ...(lay.spans || [])], lay.rails, gAt, { supports: lay.supports || [], covered: p => below.some(r => Math.abs(r[0][0] - p[0]) < 40 && Math.abs(r[0][1] - p[1]) < 40 && ATFabric.inside(p, r)), edge });
  const works2 = want.b ? trim([...arcades, ...ports, ...SX.towers(lay.uprights || [], buildings, gAt), ...SX.dams(lay.dams || [], lay.water, gAt, T0.res)]) : [];
  // The walls inside old sites, on the part of them that is in the model.
  const inModel = pts => { const res = []; let run = []; ATTerrain.densify(pts, 2).forEach(p => { if (Math.abs(p[0]) < half - 0.5 && Math.abs(p[1]) < half - 0.5 && inCut(p[0], p[1])) run.push(p); else { if (run.length > 1) res.push(run); run = []; } }); if (run.length > 1) res.push(run); return res; };
  const sw = want.b && (lay.siteWalls || []).length ? SX.siteWalls(lay.siteWalls.flatMap(w => inModel(w.pts).map(pts => ({ ...w, pts }))), buildings.filter(b => b.ruin).map(b => b.outer), gAt) : { solids: [], lines: [], flat: [], more: 0 };
  lay.siteWalls = sw.lines; lay.moreWalls = sw.more; lay.ruins.push(...sw.flat);
  // Minarets, bell towers and monuments (OpenStreetMap nodes) by rule, next to the mosque or church they belong to.
  const spires = want.b ? cut(ATLand.spireSolids({ spires: lay.spires || [], monuments: lay.monuments || [] }, buildings, WD, gAt)) : [];
  const keep = under([...buildings, ...walls, ...works2.filter(b => b.work !== 'aqueduct'), ...sw.solids, ...spires]);
  buildings = buildings.concat(walls, works2, cut(sw.solids), spires, decks);
  // Tx: the same shaping on the measured ground, for the drawings and GIS files (the analysis uses Tn).
  let Tx = T;
  if (ease.n) {
    Tx = ATTerrain.stats({ ...Tn, z: Float32Array.from(Tn.z) });
    works.apply(Tx);
    if (set.bench && lay.roads.length) ATTerrain.benches(Tx, benchRoads);
    flatSea(Tx);
    if (set.pads) { ATTerrain.pads(Tx, [...new Set(buildings.filter(b => !b.wall && !b.bridge).map(b => (b.form ? b.form.raw : b)))].map(b => ({ outer: b.outer, holes: b.holes })), Math.max(2, T.step * 1.5)); flatSea(Tx); }
  }
  const Bed = { keep, T: bedOf(T, keep) }; Bed.Tx = Tx === T ? Bed.T : bedOf(Tx, keep); Bed.rivers = Bed.T.wet.includes(1);
  const floor = BA && seaMask ? layFloor(Bed, seaMask, BA) : null;
  if (Bed.rivers) shaped.push('river beds'); if (floor) shaped.push(`sea floor to ${Math.round(floor.depth)} m`);
  const landmarks = landmarkList(buildings);
  // How much of the built-up land has an outline (nothing to say without the satellite data or without buildings asked for).
  let outlineCover = null;
  if (SRF && want.b) { try { const sq = SRF.cells.filter(c => inCut(c.x, c.y)); outlineCover = ATGhsl.coverage({ ...SRF, cells: sq, total: sq.length === SRF.cells.length ? SRF.total : sq.reduce((a, c) => a + c.v, 0) }, buildings.map(b => (b.ruin || b.shell ? { ...b, holes: [] } : b)).concat(traces), half); outlineCover.from = outlineSources(buildings); } catch (e) { console.warn(e); } }
  tell('shape', 'ok', shaped.join(', ') || 'as measured');
  await tick();

  tell('analyse', 'run');
  // Slope, aspect, wetness, flow, flood and catchments describe the natural ground, before pads, benches and beds.
  const A = ATTerrain.analyse(Tn, { water: waterMask, sea: seaMask, open: openWater });
  const inside = nodes(T.n, half);
  if (inside) {   // a drawn area: the figures and the lines of the area, from an analysis of the whole square around it
    [...new Set([Tn, T, Tx, Bed.T, Bed.Tx])].forEach(G => lowHigh(G, half)); A.streams = A.streams.flatMap(s => cutLine(s.pts).filter(q => q.length > 1).map(q => ({ ...s, pts: q })));
    const n = new Map(); for (let k = 0; k < inside.length; k++) if (inside[k]) n.set(A.basin[k], (n.get(A.basin[k]) || 0) + 1); A.basins = A.basins.filter(b => n.get(b.id)).map(b => ({ ...b, area: n.get(b.id) * T.step ** 2 }));
  }
  const rep = ATTerrain.report(Tn, A, inside);
  tell('analyse', 'ok', `${A.streams.length} flow lines`);
  await tick();

  tell('assemble', 'run');
  const cover = ATLand.raster(lay, buildings, half, 1024);
  // Land cover in nine classes from the satellite scenes, the terrain and the mapped layers.
  const lc = S2 ? ATCover.classify({ s2: S2, winter: W, T: Tn, A, cover }) : null;
  let trees = want.t ? ATLand.trees(lay, cover, half, { s2: S2, lc, max: SIZE >= 3000 ? 60000 : 45000 }) : [], chmNote = null;
  // Measured tree heights, when the proxy answered: heights under the crowns, rule-placed trees without canopy
  // dropped, tall canopy with no tree given one (conifer or broadleaf from the winter scene).
  if (CH && want.t) {
    const r = ATCanopy.applyTo(trees, CH, { cover, max: SIZE >= 3000 ? 60000 : 45000 }); trees = r.trees;
    trees.forEach(t => { if (t.src === 'chm' && lc) t.kind = ATCover.leafAt(lc, t.x, t.y) || 'broad'; });
    chmNote = { changed: r.changed, removed: r.removed, added: r.added };
  }
  let places = placeList(OV, WD, o, half);
  // A drawn area: everything that is left on the ground is cut to it.
  if (inside) {
    const lines = l => l.flatMap(r => cutLine(r.pts).filter(q => q.length > 1).map(pts => (pts === r.pts ? r : { ...r, pts }))), mask = lc ? cells(lc.n, half) : null;
    ['roads', 'rails', 'waterways', 'metro', 'ruins', 'siteWalls'].forEach(k => { if (lay[k]) lay[k] = lines(lay[k]); }); lay.coast = lay.coast.flatMap(l => cutLine(l)); ['water', 'sea', 'cover'].forEach(k => { lay[k] = cutPolys(lay[k]); });
    trees = trees.filter(t => inCut(t.x, t.y)); places = places.filter(p => inCut(p.x, p.y));
    if (lc) { lc.count = lc.count.map(() => 0); for (let q = 0; q < mask.length; q++) if (mask[q]) lc.count[lc.cls[q]]++; lc.total = many(0, mask); }
  }
  const groups = groupBuildings(buildings);   // the pieces of one building as one object, from here on
  return { T, Tx, Tn, bed: Bed, floor, seaMask, eased: ease.n, works: { scarps: works.scarps, ditches: works.ditches, theatres: works.theatres.length, faced }, A, rep, lay, buildings, groups, trees, forms, cover: { size: cover.size, half: cover.half, cls: cover.cls }, outlineCover, lc, landmarks, chmNote, lod2, roofN,
    places, osmTime: j && j.osm3s ? j.osm3s.timestamp_osm_base : '', from: j ? j.from : {}, mapped: !!j };
}

const arcadesHere = (bands, lay) => bands.length + (lay.arcades || []).length > 0;
// The sea floor laid into the ground under the water (bed: { T, Tx, keep }); BA: the answer of ATOpen.bathymetry. Under a
// building in the sea (keep) the ground stays, as the foot it stands on. Also used by the page, when the floor is asked for
// after the model is built.
export function layFloor(bed, sea, BA) {
  let depth = 0; [...new Set([bed.T, bed.Tx])].forEach(G => { const was = Float32Array.from(G.z); depth = ATOpen.seaFloor(G, sea, BA); for (let k = 0; k < was.length; k++) if (sea[k]) { if (bed.keep[k]) G.z[k] = was[k]; else G.wet[k] = 1; } ATTerrain.stats(G); });
  return depth < 0 ? { src: BA.src, credit: BA.credit, depth } : null;
}
// How deep the bed of the mapped rivers and canals lies at each node (metres, 0 outside them), or null when there are none. An
// area that the map calls only water is a river when the line of one runs through it. Lakes, ponds and docks have none.
function riverDepths(T, lay, sea) {
  const W = ATLand.WATERWAY, n = T.n, out = new Float32Array(n * n), lines = lay.waterways.filter(w => !w.tunnel); let any = false;
  const through = pg => lines.filter(w => ATTerrain.densify(w.pts, 20).some(p => Math.abs(p[0]) <= T.half && Math.abs(p[1]) <= T.half && ATTerrain.inside(p, pg.outer) && !(pg.holes || []).some(h => ATTerrain.inside(p, h)))).map(w => w.depth);
  const by = new Map(); lay.water.forEach(pg => { const d = W[pg.kind] ? W[pg.kind][1] : pg.kind === 'water' ? Math.max(0, ...through(pg)) : 0; if (d) (by.get(d) || by.set(d, []).get(d)).push(pg); });
  by.forEach((pgs, d) => { const m = maskOf(T, pgs); for (let k = 0; k < m.length; k++) if (m[k] && !(sea && sea[k])) { out[k] = Math.max(out[k], d); any = true; } });
  return any ? out : null;
}

// The stage buildings of the antique theatres that are shaped into the ground, where the map says that the theatre is a
// building: as high as the rim when it stands (a Roman theatre), 6 m when it is a ruin. None where one is mapped.
export function stageSolids(stages, bs, ground) {
  return (stages || []).flatMap(s => {
    const B = s.tags.building; if (!B || B === 'no') return []; const outer = ATForms.stage(s.outer, s.out); if (!outer) return [];
    const mid = r => [0, 1].map(k => r.reduce((a, p) => a + p[k], 0) / r.length); if (bs.some(b => ATFabric.inside(mid(b.outer), outer))) return [];
    const h = B === 'ruins' ? 6 : Math.min(25, Math.max(8, s.rise)), gs = outer.map(p => ground(p[0], p[1])), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2;
    const m = { gid: s.gid, outer, holes: [], z0, zm, z1: zm + h, height: h, known: false, est: 'stage rule', tags: s.tags, landmark: s.tags.name || null, use: null, band: null };
    return ATForms.build(m, 'stage');
  });
}
// Which sources the outlines in the model come from, for the sentence that says they are incomplete.
function outlineSources(bs) {
  const b = bs.filter(x => !x.wall && !x.bridge), traced = x => x.tags && x.tags['overture:source'] != null, ovt = b.some(traced);
  const own = b.some(isOwn), osmOnly = b.some(x => !traced(x) && !isOwn(x)), names = [own && 'your file', osmOnly && 'OpenStreetMap', ovt && 'Overture'].filter(Boolean);
  return names.length ? names.join(names.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1') : 'the map data';
}
// Landmarks with their own height (the rules live in ATFabric.masses, shared by every tool); OSM and Overture
// landmarks without a Wikidata item keep the type defaults of ATFabric.estimate and are named here.
function landmarkList(buildings) {
  const out = [], seen = new Set();
  buildings.forEach(b => {
    const t = b.tags || {};
    if (b.bridge) return;
    if (b.form && b.split) { if (seen.has(b.gid)) return; seen.add(b.gid); }   // one line for the pieces of an estimated form
    if (b.wall) { if (b.landmark && !seen.has(b.landmark)) { seen.add(b.landmark); out.push({ name: b.landmark, h: b.height, why: b.est }); } return; }
    if (b.landmark) out.push({ name: b.landmark, h: +(b.form ? b.form.h : b.height || b.z1 - b.z0).toFixed(1), why: b.est });
    else if (!b.known && (t.historic || /^(mosque|church|cathedral|castle|tower)$/.test(t.building || '')) && t.name) { b.landmark = t.name; out.push({ name: t.name, h: +(b.z1 - b.z0).toFixed(1), why: 'type default' }); }
  });
  return out;
}
// Labels: Wikidata's listed and historic buildings first, then Overture places by rank and confidence, at most
// labels at least 70 m apart (more on large sites), 18 to 24 in all. Tier 1 (listed buildings, landmarks) to 3 (small
// places) sets the size of the name and who gives way first: Wikidata items are tier 1, Overture's landmarks 2.
// Firms and blocks of flats that the places data files as landmarks are not names for a site plan.
const NOT_A_PLACE = /([iİıI]n[şŞsS]aat|apartman|\bapt\b|\bhomes?\b|residen|\bltd\b|\ba\.?ş\b|emlak|gayrimenkul|construction|real estate|\bofis\b|plaza\s+\d)/i;
function placeList(OV, WD, o, half) {
  const Lc = ATUtm.local(o), out = [], gap = Math.max(70, half / 6), most = half <= 500 ? 24 : 18;
  const add = p => { if (out.length >= most || Math.abs(p.x) > half * 0.97 || Math.abs(p.y) > half * 0.97) return; if (out.some(q => Math.hypot(q.x - p.x, q.y - p.y) < gap || q.name === p.name)) return; out.push(p); };
  (WD || []).slice().sort((a, b) => b.listed - a.listed || (b.height || 0) - (a.height || 0)).forEach(h => add({ name: h.name, kind: h.kind, x: h.x, y: h.y, src: 'wikidata', id: h.id, listed: h.listed, tier: 1 }));
  ((OV && OV.places) || []).slice().sort((a, b) => b.rank - a.rank || b.conf - a.conf).forEach(p => { if (NOT_A_PLACE.test(p.name)) return; const [x, y] = Lc.xy(p.lat, p.lon); add({ name: p.name, en: p.en, kind: p.kind, x, y, src: 'overture', tier: p.rank >= 3 ? 2 : 3 }); });
  return out;
}
// Sudden jumps in the ground eased for the model: first the shore of a flat sea (a bank about two grid steps wide,
// at least 5 m, along the coastline), then every step, tooth or wall left (a slope break over 0.5 m between neighbours
// on a fine grid, more on coarse ones, where the ground itself bends more between nodes). On a grid coarser than 5 m
// no node moves more than half a grid step from its measured height (a 6.25 m grid: about 3 m), so a high sea cliff
// is only rounded at its edge and not cut down; the cap follows the grid step, not the size of the square. Gives the
// heights and how many nodes changed.
function easeGround(Tn, seaMask, seaPolys) {
  const s = Tn.step, cap = s > 5 + 1e-6 ? s / 2 : Infinity, bank = ATTerrain.shoreBank(Tn, seaMask, seaPolys, Math.max(5, 2 * s));
  if (cap < Infinity) for (let k = 0; k < bank.length; k++) bank[k] = Math.max(Tn.z[k] - cap, Math.min(Tn.z[k] + cap, bank[k]));
  const r = ATTerrain.easeJumps({ ...Tn, z: bank }, { thr: Math.max(0.5, 0.02 * s * s), fixed: seaMask, cap, base: Tn.z });
  let n = 0; for (let k = 0; k < r.z.length; k++) if (Math.abs(r.z[k] - Tn.z[k]) > 0.01) n++;
  return { z: r.z, n };
}
// 0/1 mask of the grid nodes inside polygons or under lines (drawn on a canvas, one pixel per node).
function maskOf(T, polys, lines = []) {
  const n = T.n, c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n, n) : Object.assign(document.createElement('canvas'), { width: n, height: n });
  // Polygons are cut at the edge of the square, which lies in the middle of the outermost row of nodes: a canvas fill
  // covers that pixel only by half and the row was left unmasked (the sea at the border kept the ground tiles' values
  // and the sea floor rose to a rim there). Points on the edge are pushed out by two pixels.
  const g = c.getContext('2d'), X = v => { const x = (v + T.half) / T.step + 0.5; return x < 0.75 ? x - 2 : x > n - 0.75 ? x + 2 : x; };
  g.fillStyle = g.strokeStyle = '#000'; g.lineCap = g.lineJoin = 'round';
  const path = r => r.forEach((p, i) => i ? g.lineTo(X(p[0]), X(p[1])) : g.moveTo(X(p[0]), X(p[1])));
  polys.forEach(pg => { g.beginPath(); [pg.outer, ...(pg.holes || [])].forEach(r => { path(r); g.closePath(); }); g.fill('evenodd'); });
  lines.forEach(w => { g.beginPath(); path(w.pts); g.lineWidth = Math.max(1, (w.width || 2) / T.step); g.stroke(); });
  const d = g.getImageData(0, 0, n, n).data, m = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) m[k] = d[4 * k + 3] > 127 ? 1 : 0;
  return m;
}

// OpenStreetMap first. Overture adds the buildings OSM does not have (a footprint whose middle is not inside an OSM
// building), and stands in for roads, water and land cover when the OSM query for them failed.
function mergeSources(jo, ov, o, half) {
  if (!jo && !ov) return null;
  const osmEls = jo ? jo.elements : [], restOk = jo && !jo.failed.includes('rest'), bldOk = jo && !jo.failed.includes('buildings');
  const isB = e => e.tags && e.tags.building, ovEls = ov ? ov.elements : [];
  const out = [...osmEls], from = { osmBuildings: osmEls.filter(isB).length, overtureBuildings: 0, overtureLayers: false };
  // Grid of OSM building outlines (local metres) for the inside test.
  const Lc = ATUtm.local(o), cell = 50, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  osmEls.filter(isB).forEach(e => (e.type === 'way' ? [e.geometry] : (e.members || []).filter(m => m.role !== 'inner').map(m => m.geometry)).forEach(g => {
    if (!g || g.length < 4) return; const r = g.map(q => Lc.xy(q.lat, q.lon)), xs = r.map(p => p[0]), ys = r.map(p => p[1]);
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(r); }
  }));
  // What a satellite picture takes for a building can be the ruin of a castle: where walls of its kind run along the outline.
  const walls = osmEls.filter(e => e.type === 'way' && e.geometry && ATLand.wallKind(e.tags || {}) === 'plain').flatMap(e => { const q = e.geometry.map(p => Lc.xy(p.lat, p.lon)); return q.slice(1).map((b, i) => [q[i], b]); });
  const beside = (p, [a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 4; };
  const walled = r => { const d = ATTerrain.densify([...r, r[0]], 2); return d.filter(p => walls.some(s => beside(p, s))).length > 0.35 * d.length; };
  ovEls.forEach(e => {
    const t = e.tags || {};
    if (t.building) {
      const g = e.type === 'way' ? e.geometry : e.members[0].geometry, r = g.map(q => Lc.xy(q.lat, q.lon));
      const c = ATTerrain.interiorPoint(r) || r[0];
      if (bldOk && (grid.get(key(c[0], c[1])) || []).some(rr => ATLand.inside(c, rr))) return;
      out.push(walls.length && !/openstreetmap/i.test(t['overture:source'] || '') && walled(r) ? { ...e, tags: { ...t, ruins: 'yes', 'atools:walls': 'castle' } } : e); from.overtureBuildings++;
    } else if (!restOk) { if (t['overture:cover'] && osmEls.length) return; out.push(e); from.overtureLayers = true; }
  });
  return { elements: out, osm3s: jo && jo.osm3s, sea: !restOk && ov ? ov.sea : [], from };
}

// ---------- Your own outlines ----------
export const isOwn = b => !!(b && b.tags && b.tags['atools:source'] === 'own file');
export function withOwnBuildings(j, o, half, OWN) {
  if (!OWN || !OWN.items || !OWN.items.length) return j;
  const Lc = ATUtm.local(o), lim = half + 60, els = [], outs = [], cell = 50, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell), only = OWN.only;
  let id = -9000000;
  const ll = r => { const c = r.map(([la, ln]) => ({ lat: la, lon: ln })); const a = c[0], z = c[c.length - 1]; if (a.lat !== z.lat || a.lon !== z.lon) c.push({ ...a }); return c; };
  OWN.items.forEach(it => {
    const loc = it.rings.map(r => r.map(([la, ln]) => Lc.xy(la, ln))), xs = loc[0].map(q => q[0]), ys = loc[0].map(q => q[1]);
    if (Math.min(...xs) > lim || Math.max(...xs) < -lim || Math.min(...ys) > lim || Math.max(...ys) < -lim) return;
    const t = { building: 'yes', 'atools:source': 'own file' };
    if (it.label) t.name = it.label; if (it.height) t.height = String(it.height); else if (it.levels) t['building:levels'] = String(it.levels);
    if (it.rings.length > 1) els.push({ type: 'relation', id: id--, tags: { ...t, type: 'multipolygon' }, members: it.rings.map((r, k) => ({ type: 'way', role: k ? 'inner' : 'outer', geometry: ll(r) })) });
    else els.push({ type: 'way', id: id--, tags: t, geometry: ll(it.rings[0]) });
    outs.push(loc[0]);
    for (let x = Math.floor(Math.min(...xs) / cell); x <= Math.floor(Math.max(...xs) / cell); x++) for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(loc[0]); }
  });
  const base = j || { elements: [], osm3s: null, sea: [], from: { osmBuildings: 0, overtureBuildings: 0, overtureLayers: false } };
  let dropped = 0;
  const kept = base.elements.filter(e => {
    const t = e.tags || {}, isB = t.building || t['building:part'] || (only && ATFabric.landmarkArea(t));
    if (!isB) return true;
    if (only) { dropped++; return false; }
    const g = e.type === 'way' ? e.geometry : e.members && e.members[0] && e.members[0].geometry;
    if (!g || g.length < 4) return true;
    const r = g.map(q => Lc.xy(q.lat, q.lon)), c = ATTerrain.interiorPoint(r) || r[0];
    if ((grid.get(key(c[0], c[1])) || []).some(rr => ATLand.inside(c, rr))) { dropped++; return false; }
    return true;
  });
  return { ...base, elements: kept.concat(els), from: { ...base.from, ownBuildings: els.length, ownDropped: dropped } };
}

// ---------- National LoD2 buildings ----------
// 3DBAG buildings take the place of the mapped buildings whose middle lies in their footprint. Inside the square they
// keep their roof shapes (triangles with heights above their ground, set on the model's ground at the footprint's middle
// height, the foot of the walls down to its lowest ground); those crossing the edge are cut to it (cutShapes).
export function mergeLod2(buildings, LB, T, half) {
  const at = (x, y) => ATTerrain.at(T, x, y), inSq = r => r.every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half);
  const bag = [];
  LB.buildings.forEach(b => {
    const outer = b.outer, here = inSq(outer) ? outer : clipSquare(outer, half);
    if (here.length < 3 || Math.abs(ATTerrain.signedArea(here)) < 2) return;
    const gs = outer.map(([x, y]) => at(x, y)), z0 = Math.min(...gs), zm = (z0 + Math.max(...gs)) / 2, h = Math.max(1, b.top - b.ground);
    bag.push({ gid: 'nl' + b.id, outer, holes: b.holes || [], z0, zm, z1: zm + h, height: h, known: false, est: '3dbag', tags: { building: 'yes', 'ref:bag:id': b.id },
      landmark: null, use: null, band: null, bag: { id: b.id, roof: b.roof, year: b.year }, lod2: { tris: b.tris, h } });
  });
  const C = 60, grid = new Map(), key = (i, j) => i + ',' + j;
  bag.forEach((b, k) => { const xs = b.outer.map(p => p[0]), ys = b.outer.map(p => p[1]);
    for (let i = Math.floor(Math.min(...xs) / C); i <= Math.floor(Math.max(...xs) / C); i++) for (let j = Math.floor(Math.min(...ys) / C); j <= Math.floor(Math.max(...ys) / C); j++) { const q = key(i, j); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(k); } });
  const covered = m => { if (m.wall || m.bridge) return false; const c = [m.outer.reduce((s, p) => s + p[0], 0) / m.outer.length, m.outer.reduce((s, p) => s + p[1], 0) / m.outer.length];
    return (grid.get(key(Math.floor(c[0] / C), Math.floor(c[1] / C))) || []).some(k => ATTerrain.inside(c, bag[k].outer)); };
  const kept = buildings.filter(m => !covered(m));
  return { buildings: kept.concat(bag), n: bag.filter(b => b.lod2).length, all: bag.length, replaced: buildings.length - kept.length };
}

// ---------- Pieces of one building ----------
// Which entries of the building list make one object in the 3D files (lists of indices). A merlon belongs to the wall
// piece it sits on, wall pieces and towers that touch are one wall, a building part (building:part) goes with what it
// touches (not with the neighbour of the building it stands in), a gate is an object of its own, a minaret or bell tower with the nearest place of worship (or part of one) within 6 m, the hall and courtyard
// cut from one mosque outline. Separate buildings never
// join, even when they touch.
export function buildingGroups(bs) {
  const kind = b => b.bridge ? 'bridge' : b.merlon ? 'merlon' : b.spire ? 'spire' : b.site ? 'site' : b.work === 'gate' ? 'gate' : b.wall ? 'wall' : b.tags && b.tags['building:part'] && !b.tags.building ? 'part' : 'bld';
  const tol = (a, b) => {
    const k = [a, b].sort().join('+');
    return { 'merlon+wall': 0.05, 'wall+wall': 0.3, 'bld+part': 0.3, 'part+part': 0.3 }[k] ?? -1;
  };
  const onTop = (a, b) => (a.up || b.up) && a.zr === b.zr;   // a building that starts on top of another one is one with it
  const homes = b => b.homes || (b.home ? [b.home] : []), strangers = (a, b) => { const p = homes(a), q = homes(b); return p.length > 0 && q.length > 0 && !p.some(h => q.includes(h)); };
  const K = bs.map(kind), box = bs.map(b => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; b.outer.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }); return [x0, y0, x1, y1]; });
  const up = bs.map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const ringD = (r, s) => { let d = Infinity; for (const p of r) for (let i = 0; i < s.length; i++) d = Math.min(d, segD(p, s[i], s[(i + 1) % s.length])); return d; };
  const dist = (a, b) => ATTerrain.inside(a.outer[0], b.outer) || ATTerrain.inside(b.outer[0], a.outer) ? 0 : Math.min(ringD(a.outer, b.outer), ringD(b.outer, a.outer));
  // A grid of 25 m cells over the boxes (grown by 6 m), so only near pairs are measured.
  const C = 25, cells = new Map(), key = (i, j) => i * 100003 + j;
  bs.forEach((b, i) => { if (K[i] === 'bridge') return; const [x0, y0, x1, y1] = box[i]; for (let cx = Math.floor((x0 - 6) / C); cx <= Math.floor((x1 + 6) / C); cx++) for (let cy = Math.floor((y0 - 6) / C); cy <= Math.floor((y1 + 6) / C); cy++) { const kk = key(cx, cy); (cells.get(kk) || cells.set(kk, []).get(kk)).push(i); } });
  const seen = new Set();
  cells.forEach(list => {
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const i = list[p], j = list[q], top = onTop(bs[i], bs[j]), t = tol(K[i], K[j]) < 0 && top ? 0.05 : tol(K[i], K[j]); if (t < 0 || (!top && (K[i] === 'part' || K[j] === 'part') && strangers(bs[i], bs[j]))) continue;
      const pk = i < j ? i * 1e6 + j : j * 1e6 + i; if (seen.has(pk)) continue; seen.add(pk);
      const A = box[i], B = box[j]; if (A[0] > B[2] + t || B[0] > A[2] + t || A[1] > B[3] + t || B[1] > A[3] + t) continue;
      if (root(i) !== root(j) && dist(bs[i], bs[j]) <= t) up[root(i)] = root(j);
    }
  });
  // The pieces cut from one outline (a mosque's hall and its courtyard) are one building.
  const cutFrom = new Map(); bs.forEach((b, i) => { if (!b.split) return; const j = cutFrom.get(b.split); if (j == null) cutFrom.set(b.split, i); else if (root(i) !== root(j)) up[root(i)] = root(j); });
  // A minaret or bell tower (a tower solid, or a building part tagged as one) joins the nearest place of worship, or
  // building part, whose outline is within 6 m.
  const towerPart = b => b.tags && /^(minaret|bell_tower|campanile)$/.test(b.tags['tower:type'] || b.tags['building:part'] || '');
  const worship = b => b.tags && (/^(mosque|church|cathedral|chapel|temple|synagogue)$/.test(b.tags.building || '') || b.tags.amenity === 'place_of_worship' || !!b.tags.religion);
  bs.forEach((s, i) => {
    if (K[i] !== 'spire' && !(K[i] === 'part' && towerPart(s))) return;
    const [x0, y0, x1, y1] = box[i], near = new Set(); let best = -1, bd = 6;
    for (let cx = Math.floor((x0 - 6) / C); cx <= Math.floor((x1 + 6) / C); cx++) for (let cy = Math.floor((y0 - 6) / C); cy <= Math.floor((y1 + 6) / C); cy++) (cells.get(key(cx, cy)) || []).forEach(j => near.add(j));
    near.forEach(j => { if (j === i || towerPart(bs[j]) || !(K[j] === 'part' || (K[j] === 'bld' && worship(bs[j])))) return; const d = dist(s, bs[j]); if (d <= bd) { bd = d; best = j; } });
    if (best >= 0 && root(i) !== root(best)) up[root(i)] = root(best);
  });
  const g = new Map(); bs.forEach((_, i) => { const r = root(i); (g.get(r) || g.set(r, []).get(r)).push(i); });
  return [...g.values()].sort((a, b) => a[0] - b[0]);
}
// The groups of the model: each piece knows its group (b.grp: its pieces and its main body, the largest piece that is
// not a wall, tower, minaret or merlon; for a wall alone its largest piece). A click selects the whole group, the laser
// numbers its pieces 12a, 12b, 12c. A building of several pieces (a mosque with its parts and minarets, a castle) keeps
// the heights of the data: no arrow and no fields (see editable).
export function groupBuildings(bs) {
  const gs = buildingGroups(bs); gs.forEach(g => groupOf(g.map(k => bs[k]))); return gs;
}
export function groupOf(pcs) {
  const area = b => Math.abs(ATTerrain.signedArea(b.outer)), body = pcs.filter(b => !b.wall && !b.spire && !b.merlon && !b.bridge), main = (body.length ? body : pcs).reduce((a, b) => (area(b) > area(a) ? b : a));
  const grp = { pieces: pcs, main }; pcs.forEach(b => { b.grp = grp; });
}

// The buildings cut to the model: the square, or the area drawn on the map. A shape (lod2) is cut as a solid and closed again;
// where that fails the piece becomes a plain block. What was cut keeps the building as the map has it, for a shape that is
// chosen on its card (uncut), and a form the outline of what is left of it (form.here).
export function cutShapes(bs, half) {
  const big = r => r.length >= 3 && Math.abs(ATTerrain.signedArea(r)), edge = CUT || [[-half, -half], [half, -half], [half, half], [-half, half]], inSq = r => r.every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half), here = new Map();
  const flat = b => cutPolys(clipToSquare(b, half)).map(q => ({ ...q, holes: q.holes.filter(h => big(h) > 1) })).filter(q => big(q.outer) > (b.wall ? 0.3 : 2));
  const left = f => { if (!here.has(f)) here.set(f, { ...f, here: flat({ outer: f.raw.outer, holes: f.raw.holes || [] }) }); return here.get(f); };
  return bs.flatMap(b => {
    if (inSq(b.outer) && wholeIn(b.outer)) { const holes = (b.holes || []).filter(h => big(h) > 1); b = b.holes && holes.length === b.holes.length ? b : { ...b, holes }; return [b.form && !(inSq(b.form.raw.outer) && wholeIn(b.form.raw.outer)) ? { ...b, form: left(b.form) } : b]; }
    const { lod2, solid, ...m } = b; if (m.form) m.form = left(m.form); else if (m.gid && !m.wall && !m.bridge && !m.part && !m.ruin) m.uncut = m.roof && m.roof.guessed ? { ...m, roof: null } : m;
    const pcs = flat(m); if (!pcs.length) return [];
    if (b.bay) {   // an opening that is cut is a closed one for the laser
      const e = clipPair(b.bay.ends, half), q = e.length ? cutLine(e) : []; if (q.length !== 1 || q[0].length < 2) return [];
      const ends = [q[0][0], q[0][q[0].length - 1]], same = ends.every((p, i) => Math.hypot(p[0] - b.bay.ends[i][0], p[1] - b.bay.ends[i][1]) < 0.01); if (!same) pcs.forEach(p => { p.bay = { ...b.bay, ends, open: false }; });
    }
    if (!lod2 || lod2.pos) return pcs.map(p => (lod2 ? { ...p, lod2: null } : p));
    const parted = T => { const t = ATStructures.trim(T, b.outer, edge); return t && t.length && ATFabric.closedSolid(t) ? pcs.length > 1 ? share(t, pcs) : [t] : null; }, T = parted(lod2.tris), S = T && solid ? parted(solid) : null;
    return pcs.map((p, i) => (T && T[i].length ? { ...p, lod2: { ...lod2, tris: T[i] }, ...(S && S[i].length ? { solid: S[i] } : {}) } : { ...p, lod2: null, roof: null }));
  });
}
// The triangles of a solid that fell into several pieces, for each of their outlines.
function share(tris, pcs) {
  const out = pcs.map(() => []), far = (p, r) => (ATTerrain.inside(p, r) ? 0 : Math.min(...r.map((a, i) => { const b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); })));
  tris.forEach(t => { const c = [0, 1].map(k => (t[0][k] + t[1][k] + t[2][k]) / 3); let k = 0, d = Infinity; pcs.forEach((p, i) => { const v = far(c, p.outer); if (v < d) { d = v; k = i; } }); out[k].push(t); }); return out;
}
// A straight line from a to b inside the square, or none.
function clipPair([a, b], half) {
  let t0 = 0, t1 = 1; for (const k of [0, 1]) { const d = b[k] - a[k]; if (Math.abs(d) < 1e-9) { if (Math.abs(a[k]) > half) return []; continue; } const u = (-half - a[k]) / d, v = (half - a[k]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
  const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return t1 - t0 > 1e-6 ? [at(t0), at(t1)] : [];
}
// A building cut by the square |x|, |y| <= half, as the pieces inside it: a concave outline can fall into several, and a
// courtyard that reaches the edge opens the outline there. A cut ring by ring would leave a bridge of no width along the
// edge, or a courtyard lying on the outline's edge, and the solid would not be closed. Outlines anticlockwise,
// courtyards clockwise; a building wholly inside comes back as it is.
export function clipToSquare(b, half) {
  const out = r => r.some(([x, y]) => Math.abs(x) > half || Math.abs(y) > half);
  if (!out(b.outer) && !b.holes.some(out)) return [b];
  const S = 1000, P = r => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) })), c = new ClipperLib.Clipper(), tree = new ClipperLib.PolyTree();
  c.AddPaths([b.outer, ...b.holes].map(P), ClipperLib.PolyType.ptSubject, true);
  c.AddPath(P([[-half, -half], [half, -half], [half, half], [-half, half]]), ClipperLib.PolyType.ptClip, true);
  c.Execute(ClipperLib.ClipType.ctIntersection, tree, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftNonZero);
  const R = p => p.map(q => [q.X / S, q.Y / S]), turn = (r, ccw) => (ATTerrain.signedArea(r) > 0) === ccw ? r : r.slice().reverse(), res = [];
  const walk = nodes => nodes.forEach(n => { if (n.IsHole()) return; res.push({ ...b, outer: turn(R(n.Contour()), true), holes: n.Childs().map(h => turn(R(h.Contour()), false)) }); n.Childs().forEach(h => walk(h.Childs())); });
  walk(tree.Childs());
  return res;
}
// Polygon cut to the square |x|, |y| <= h (Sutherland–Hodgman); keeps the ring's orientation.
export function clipSquare(ring, h) {
  let out = ring;
  for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const inp = out; out = []; if (!inp.length) break;
    const ins = p => sg * p[ax] <= h;
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i], q = inp[(i + 1) % inp.length], pi = ins(p), qi = ins(q);
      if (pi) out.push(p);
      if (pi !== qi) { const t = (sg * h - p[ax]) / (q[ax] - p[ax]); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    }
  }
  return out;
}
// The walls and towers of one group as one closed surface (ATModel.shell); null for other groups, or when they do not fit.
export function wallShell(bs, lo, hi) {
  if (bs.length < 2 || !bs.every(b => b.wall && !b.lod2)) return null;
  try { return ATModel.shell(bs, lo, hi); } catch (e) { console.warn(e); return null; }
}
