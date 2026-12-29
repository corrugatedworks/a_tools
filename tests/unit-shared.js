// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks: loads the libraries of assets/lib into one context (ctx), ok(), near() and the count of failures. The list of parts is in unit.js.
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const ctx = { window: {}, console, setTimeout, clearTimeout, AbortController, Blob, Response, CompressionStream, DecompressionStream, earcut: require('earcut'), ClipperLib: require('clipper-lib'), Math, TextEncoder, Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, ArrayBuffer, DataView, Map, Set, TextDecoder };
vm.createContext(ctx);
['assets/lib/fabric.js', 'assets/lib/forms.js', 'assets/lib/model.js', 'assets/lib/utm.js', 'assets/lib/cog.js', 'assets/lib/terrain.js', 'assets/lib/structures.js', 'assets/lib/land.js', 'assets/lib/export3d.js', 'assets/lib/pmtiles.js', 'assets/lib/overture.js', 'assets/lib/gisfiles.js', 'assets/lib/sentinel.js', 'assets/lib/landcover.js', 'assets/lib/opendata.js', 'assets/lib/sun.js', 'assets/lib/sunwind.js', 'assets/lib/laser.js', 'assets/lib/importfiles.js', 'assets/lib/data.js', 'assets/lib/sheet.js', 'assets/lib/parcel.js', 'assets/lib/ghsl.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
const { ATGhsl: GH, ATFabric: F, ATModel: M, ATUtm: U, ATTerrain: TR, ATLand: LD, ATExport: EX, ATPmtiles: PM, ATOverture: OV, ATGis: GIS, ATSentinel: S2, ATCover: CV, ATOpen: OD, ATSun: SUN, ATSunWind: SW, ATLaser: LZ, ATImport: IM, ATData: DA } = ctx.window;
ctx.ATUtm = U; ctx.ATGis = GIS; ctx.ATForms = ctx.window.ATForms; ctx.ATFabric = F;
ctx.ATSun = SUN;
ctx.ATSentinel = S2; ctx.ATTerrain = TR; ctx.ATCog = ctx.window.ATCog;
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const near = (a, b, e) => Math.abs(a - b) <= e;

module.exports = { ctx, CV, DA, EX, F, fs, GH, GIS, IM, LD, LZ, M, near, OD, ok, OV, path, PM, root, SW, TR, U, vm,
  failed: () => fails };
