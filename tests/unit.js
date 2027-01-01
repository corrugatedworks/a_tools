// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Unit checks for shared libraries (no browser). Run: node tests/unit.js
// One file per topic, run in this order (a part may use what an earlier part made):
//   unit-shared.js     loads the libraries of assets/lib into one context (ctx), ok(), near() and the count of
//                      failures
//   unit-mesh.js       roof stripping, closed 3D meshes, roof shapes, the first writers (.obj, .dxf, .stl)
//   unit-terrain.js    UTM, contours, plates, the ground mesh, shaping, flow, land cover, sea floor, sun and wind
//   unit-mosaic.js     the quarterly cloudless satellite mosaic: quarter, tile names, joining, filling
//   unit-laser.js      how a DXF opens, laser files, sheets and boundary files
//   unit-heights.js    shared building heights, GHSL, coverage of the outlines, bare ground, national adapters
//   unit-sources.js    shapefile and ZIP, the source registry, the Content-Security-Policy of every page,
//                      OpenStreetMap and Wikidata against mocked servers; waits for every part and prints the
//                      result
//   unit-writers.js    cover classes, GeoTIFF, .dxf, packing of laser sheets, .glb, .dae, .3mf, .ifc, Overture
//                      tiles, drawing sheets, parcels
//   unit-landmarks.js  castles, walls and bridges, landmarks by rule, mosques, churches
//   unit-structures.js  bridges, aqueducts, gates, dams, towers of a kind, open roofs, walls of old sites, stadiums
//   unit-markets.js    covered markets drawn as a market area, buildings with many small domes
//   unit-forms.js      estimated forms: churches, hipped roofs, courtyards, stage buildings, monuments, plain walls
require('./unit-mesh.js');
require('./unit-terrain.js');
require('./unit-mosaic.js');
require('./unit-laser.js');
require('./unit-heights.js');
require('./unit-sources.js');
require('./unit-writers.js');
require('./unit-landmarks.js');
require('./unit-structures.js');
require('./unit-forms.js');
require('./unit-markets.js');
