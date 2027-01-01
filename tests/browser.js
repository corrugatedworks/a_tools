// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Browser regression checks with all network calls mocked. Run: node tests/browser.js
// Needs Playwright with Chromium, plus leaflet and earcut from npm (see tests/package.json).
// One file per topic, run in this order:
//   browser-shared.js        the mocked network, page() and runBtn(), ok() and the count of failures
//   browser-tools.js         every tool opens and runs, place search, hub, sheets, Zoning,
//                            shared layout, Climate
//   browser-place.js         what the tools share: the place, the area, the link, a phone; estimated uses
//   browser-drawings.js      Urban Analysis
//   browser-walk.js          Urban Analysis, the Walking sheet
//   browser-growth.js        Urban Analysis, the Growth sheet
//   browser-site-model.js    Site Model: build, layout, your files, laser, the downloads
//   browser-site-exports.js  the same page: NURBS, the 3D files read back, 3D print, maps, results card, imagery
//   browser-site-view.js     the same page: mouse, view cube, place names, land cover, sun and wind, project file,
//                            shared link
//   browser-site-cases.js    Site Model, own builds: heights by hand, tree heights, the Netherlands, trees off
//                            sports grounds
//   browser-site-area.js     Site Model, the Place page: an area drawn on the map and the model cut to it, search, your
//                            own files, the question before the page is left
//   browser-site-explore.js  Site Model, the Explore page: light, styles, layers, contour lines, the card of a building,
//                            Undo, notes and measuring; the Report page
//   browser-site-controls.js Site Model, controls no other part uses: what to load, shaping the ground, mouse, section
//   browser-site-cut.js      Site Model, the section along a drawn line, its .dxf; the old address of Site Section
//   browser-site-mine.js     Site Model, your own building, drawn or sent by Zoning
//   browser-site-ready.js    Site Model, ready-made 3D models: the marks, adding, limits, credits, print, link, Undo
//   browser-site-forms.js    Site Model, the estimated shapes of churches, inns, palaces and monuments, and their card
//   browser-site-structures.js  Site Model, bridges, aqueducts, gates, towers, walls of old sites, the roof of a stadium
//   browser-site-edge.js     Site Model, buildings with a shape cut by the edge of the square or of a drawn area; an antique theatre,
//                            a stadium by its use, houses of an old town, the ruin of a castle
//   browser-site-names.js   Site Model, names of buildings and the link on the card, the window of a build as a strip, the
//                            wheel in a level view, the panel on a phone; the city before its province in the search
//   browser-site-sun.js      Site Model, the sheet with the sun before and after your building
//   browser-site-water.js    Site Model, the surface or the bed of a river and the sea, chosen after the build
//   browser-site-making.js  Site Model, where something is made: 3D print, laser cutter, plan and section, Linework
//   browser-site-start.js    Site Model, the first load, landmarks and thin buildings on the laser page, a round area,
//                            sending a file
//   browser-site-laser.js    Site Model, the laser page in use: water lines, many thin plates, the wait with Cancel;
//                            another place after a model
//   browser-late.js          run last, they move the random seed of the fixture: OpenStreetMap busy,
//                            Precedents
//   browser-site-clicks.js   after them for the same reason: Site Model, what a click means, slim towers, the ground
//                            under bridges, the cut of a dome
//   browser-note.js          last: the line and the first-visit note about automatically built data
const { chromium, failed } = require('./browser-shared.js');

(async () => {
  const browser = await chromium.launch();
  // The note of the first visit is closed in every check, so that it does not change the room the pages have; its own
  // check (browser-note.js) starts as at a first visit.
  const fresh = browser.newContext.bind(browser);
  browser.firstVisit = fresh;
  browser.newContext = async o => { const c = await fresh(o); await c.addInitScript(() => { try { localStorage.setItem('atools.autoNote', '2'); } catch {} }); return c; };
  await require('./browser-tools.js')(browser);
  await require('./browser-place.js')(browser);
  await require('./browser-drawings.js')(browser);
  await require('./browser-walk.js')(browser);
  await require('./browser-growth.js')(browser);
  const site = await require('./browser-site-model.js')(browser);
  await require('./browser-site-exports.js')(site);
  await require('./browser-site-view.js')(site);
  await require('./browser-site-cases.js')(browser);
  await require('./browser-site-area.js')(browser);
  await require('./browser-site-explore.js')(browser);
  await require('./browser-site-controls.js')(browser);
  await require('./browser-site-cut.js')(browser);
  await require('./browser-site-mine.js')(browser);
  await require('./browser-site-ready.js')(browser);
  await require('./browser-site-forms.js')(browser);
  await require('./browser-site-structures.js')(browser);
  await require('./browser-site-edge.js')(browser);
  await require('./browser-site-names.js')(browser);
  await require('./browser-site-sun.js')(browser);
  await require('./browser-site-water.js')(browser);
  await require('./browser-site-making.js')(browser);
  await require('./browser-site-start.js')(browser);
  await require('./browser-site-laser.js')(browser);
  await require('./browser-late.js')(browser);
  await require('./browser-site-clicks.js')(browser);
  await require('./browser-note.js')(browser);

  await browser.close();
  console.log(failed() ? `\n${failed()} failed` : '\nall browser checks passed'); process.exit(failed() ? 1 : 0);
})();
