// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the kinds of work that can run beside the page (work.js). Each takes its arguments and tell(), which says how
// far it is, and gives plain data. The list of parts is in ../app.js.
import { setCut } from './area.js';
import { classOutlines, coverOutlines, creases, groundLines, groundOutlines, placer, riseOutlines } from './outlines.js';
import { shape } from './shape.js';
import { joinReady, printedShape } from './joined.js';
import { readyWork } from './readymesh.js';
import { sunWork } from './sunwork.js';
import { print3mf, printFont, printStl, printView, use } from './solids.js';

const TYPE = { '3dm': 'application/octet-stream', dxf: 'application/dxf', obj: 'text/plain', glb: 'model/gltf-binary', dae: 'model/vnd.collada+xml', ifc: 'application/x-step', stl: 'model/stl', '3mf': 'model/3mf' };
const file = (data, kind) => new Blob([data], { type: TYPE[kind] });   // a file goes back to the page without being copied
// The long steps of the laser page (laserSteps in laser.js), for all the plates at once.
const LASER = {
  // The edges of the street beds on the part of every plate that stays in sight. S: the plates, H: the buildings on each.
  beds: (S, H, beds, tell) => S.map((rg, k) => { tell(k / S.length); return ATLaser.clipLines(beds, ATLaser.without(rg, [...(S[k + 1] || []), ...H[k]])); }),
  water(regions, next, water, keepOut) { try { return ATLaser.waterTops(regions, next, water, keepOut); } catch (e) { console.warn(e); return []; } },
  rows: (rows, tops) => tops.map(rg => (rg.length ? ATLaser.clipLines(rows, rg) : [])),
  guides: (pieces, tell) => pieces.map((pc, i) => { tell(i / pieces.length); return ATLaser.guides(pc).lines; }),
  open: (regions, holes) => regions.map((rg, k) => ATLaser.without(rg, holes[k]))
};
export const JOBS = {
  shape,
  // A library's load(), whose last argument is { onStep, … }.
  load: (lib, args, tell) => { const a = args.slice(), o = a.pop(); return self[lib].load(...a, { ...o, onStep: tell }); },
  // The outlines that are still lacking (outlinesReady in geodata.js).
  outlines(m, lack) {
    setCut(m.area, m.half);
    return { ground: lack.ground ? groundOutlines(m) : null, cover: lack.cover ? coverOutlines(m) : null, rise: lack.rise.map(([s, l]) => [s, riseOutlines(m, l)]), extra: lack.extra.map(([k, r, labels]) => [k, classOutlines(r, m.half, labels)]) };
  },
  // A 3D file from the export scene X (without its function P).
  async write(kind, X, name) {
    X = { ...X, P: placer(X.place) }; const E = ATExport;
    return file(kind === '3dm' ? await E.write3dm(X) : kind === 'dxf' ? E.writeDxf(X) : kind === 'obj' ? E.writeObj(X) : kind === 'glb' ? E.writeGlb(X) : kind === 'dae' ? E.writeDae(X) : E.writeIfc(X, { file: name }), kind);
  },
  // The 3D print of the model m: a file, or the solids for the view.
  async print(kind, o, m) {
    setCut(m.area, m.half); use(m); await Promise.all([joinReady(), o.frame && printFont().catch(() => {})]);
    return kind === 'view' ? printView(o) : file(kind === 'stl' ? printStl(o.scale, o) : await print3mf(o.scale, o), kind);
  },
  sun: (o, tell) => sunWork(o, tell),   // the sheet "Sun before and after" (sunplan.js)
  ready: (buf, around, high) => readyWork(buf, around, high),   // a ready-made 3D model of a building (ready.js)
  // The printed buildings of the laser page with their own shapes (shapesReady in laser.js).
  async printed(l, mm, tell) { if (!await joinReady()) return null; return l.map((s, k) => { tell(k / l.length); try { return printedShape(s, mm); } catch (e) { console.warn(e); return { tris: null, gone: 0, plain: 1 }; } }); },
  laser: (step, args, tell) => LASER[step](...args, tell),
  edges: (pos, T, rings, vx, zRef) => { const soft = []; return { solid: creases(pos, 25, soft), soft: Float32Array.from(soft), foot: groundLines(T, rings, vx, zRef) }; }
};
