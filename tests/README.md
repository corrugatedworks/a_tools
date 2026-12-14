# Regression checks

Every network call is mocked, so these run offline. They guard bugs that were found and fixed:

- `unit.js` (Node only): the nearest-cell terrain staircase (`destair`), roof stripping of the elevation surface model (`openProfile`, `openGrid`), and closed, correctly sized 3D meshes and OBJ / DXF / STL writers (`assets/lib/model.js`); for the Site Model: UTM and Sentinel-2 tile names, rule-based land cover on a synthetic four-quarter scene (evergreen and deciduous woods, water, a mapped building, outlines of 8 ha), change since 2017 and burn severity classes, the sea floor under a sea mask (never above −0.5 m, deepening offshore, land untouched), sun and wind next to a 20 m wall (35 m of shade at 30° sun, 14.5 h of sun on 21 June and 9.5 h on 21 December at 40° N, none behind the wall in winter; a winter wind rose; 30% wind speed in the lee), laser layers (cut, score, single-stroke numbers), a LightBurn file with three layers and closed paths, a vector PDF whose cross-reference points at its objects, boundaries from KML (holes left out), GeoJSON and DXF (metres and UTM), and the ZIP reader against the writer, contours and laser plates on a cone, building pads, road benches and stream beds, flow lines and aspect on a tilted valley, catchments, height above drainage, TPI and curvature on two side-by-side valleys, sea level rise that floods the shore but not a hollow behind a ridge, multipolygon ring assembly, the GeoTIFF header, the shapefile / dBASE / ZIP writers (header lengths, clockwise outer rings, UTF-8 names, CRC-32), DXF polyface chunking and sheet packing; drawing sheets (paper sizes, the drawing area in landscape and portrait, the smallest paper for a scale, Auto paper for a section, the frame's stamp, number and scale, tables, drawings laid out in rows without overlap); castles and bridges (a closed castle wall stands as pieces following the slope, with merlons and four corner towers; a bridge deck keeps the level of its banks over a valley); parcels (setbacks per edge, the buildable area of a rectangle and an L-shaped plot, the coverage inset, lat/lng to local metres).
- `unit.js` also checks the shared building heights (the same building gets the same height with a 150 m or 500 m call and with other ids; a Wikidata height lifts a mosque to 31 m, the rule gives a small one 10 m; OSM levels stay) and the data layer (query area from a bbox or `around:`, themes from OSM keys, OpenFreeMap features read as OSM tags).
- `browser.js` (Playwright + Chromium):
  - Sun Study: one footprint and the same neighbours give shadows, sun hours (with the rule check and the map legend) and four facades with design notes; the old Sun & Shadow, Sun Hours and Facade Sun addresses open the matching tab;
  - 3D Context opens the Site Model; the hub shows five steps of a project and eleven tools without badges; the library programme links to a library precedent search;
  - with Overpass down, the old Figure-Ground address opens the Urban Map's figure-ground sheet, drawn from the data layer's fallback (a stand-in here), which it names; the black on white, inverse and context drawings differ and the PNG export is on;
  - every tool opens and runs its main action on a dense synthetic scene (`fixtures/dense.js`) without page errors;
  - Site Section cuts all buildings on a long line and keeps the ground under the roofs;
  - Isometric on real OpenStreetMap extracts of Çimenlik Kalesi, Süleymaniye Camii and Selimiye Camii (`fixtures/*.json`, © OpenStreetMap contributors, ODbL): city walls, castle area as ground, the dome on the main part, a dome on the türbe, minaret heights, an untagged dome part above the prayer hall, exports;
  - a coastline that ends inside the square still closes the sea;
  - the tool panel widens by dragging its edge, up to half the window and not below 300 px, and remembers its width;
  - Site Model on the shared layout: after the build the results card shows the site and five tabs, the view tools appear and every setup step is ticked; the ground layer picker has its six categories (Terrain 7, Vegetation 8, Imagery 3…), sets the map with its legend under the row and a water section as the flood icon, switches to an imagery texture (instead of the map, or under it with “Maps over the imagery”) and back to plain, turns a layer off when it is pressed again, and keeps its legend through every redraw; the viewer has no right button and zooms to the cursor; the view goes dark with the theme; a left-drag orbits around the point under the cursor (it stays put on the screen while the centre moves); the view cube looks from the north and from the top; place names keep their size on the screen when zooming; a click on a building or the ground says what is there; Measure gives the distance, height difference and slope between two points, beside the results card; at 1280 px after the build the setup is a 56 px strip of four steps (three ticked), the tool bar stays clear of the card, the card folds to its tabs, a changed setting lights Rebuild and its strip button and changed back is quiet again, the strip reads in the dark theme, and a step opens the setup with the tool bar wrapping clear of the card;
  - Sun Study by hand (late, for the same reason): a picked building's facades are analysed with the default weather year (the stand-in has no radiation, so it ends on sun hours instead of stopping half way); the sun hours square sits on the building and moves with its corner handle; while drawing, a click on a neighbour places a corner instead of picking it;
  - Walkability: a stand-in T-junction without a shared point, and a street cut at a tile edge, still connect;
  - OpenStreetMap busy (run last, since it calls the fixture again and so moves its random seed): busy for a moment, the Urban Map waits and asks again instead of using the stand-in; busy for longer, it draws from the stand-in and says so in the card, keeps the sheets when OpenStreetMap answers in the background and draws them again with its data when "Update the sheets" is pressed; the atlas takes a standard scale;
  - Urban Map, Iso Map and Site Section on the shared layout: their downloads sit in the results card (the checks open its Export tab or click them from the page);
  - Precedents: the map fills the view and the results sit in the card over it (the grid no longer shares the card's class name); the card's ⤢ makes it cover the map beside the panel; a tap on the map sets the site; while a search runs, Find reads Cancel and stops it;
  - the shared layout (`fixtures/layout.html`): the page opens light even with a dark system setting, and the top bar switch picks dark, which is kept after a reload, and prints stay light; a page without `data-themes` stays light with no switch; switches toggle from their label; only the setup steps scroll while the main action stays at the foot of the panel; the results card is hidden until there is a result, shows one tab at a time, stays inside the view and scrolls inside, folds to its title and tabs; a fold shows its summary and is remembered open; a done step gets a tick;
  - Site Model NURBS export: the .3dm holds the ground as one NURBS surface and every building as an extrusion;
  - Climate: the climate to 2050 card reads a +1.x °C warming from a 0.04 °C/year projection, and the air quality card names PM2.5 as the main concern; the ground hazards card counts the earthquakes, names the largest and the nearest active fault with its slip;
  - Precedents: a chosen type takes every subclass, and the award and listed heritage filters reach the Wikidata query;
  - Walkability on stand-in data: streets with geometry but no node ids (OpenFreeMap, Overture) still form a network that reaches all six needs;
  - Zoning on a real parcel: a TKGM-style GeoJSON pentagon gives its own area (1,444 m²), coverage footprint (578 m²), floor area and floors, drawn in plan and 3D and shared with the other tools;
  - Urban Analysis keeps clip ids unique across all the printed sheets, which print at the chosen paper;
  - one sheet language: the Programme sheet window shows the frame with three drawings, and switching to A1 portrait redraws it at 594 × 841 mm; the Zoning sheet carries the plan, the massing and the figures as notes; “+ Site board” keeps the zoning drawing, which the Site Board lists with its seven panels, draws on the board and can remove;
  - Site Model builds from a synthetic Terrarium tile (`fixtures/terrarium.png`) and the dense scene, makes every download (including shapefiles and KMZ), makes the same `.3dm` twice (rhino3dm used to crash the page on the second), turns mocked Wikidata listed and historic buildings into labels (not a hotel) in the GeoJSON and plan, gives a listed mosque its Wikidata height (42 m), sums up the new analyses in the site report, draws every analysis map with a legend, and switches views and styles without errors; then, with a synthetic Sentinel-2 stand-in (summer, winter, 2017 and pre-fire scenes), draws the land cover, leaf type, NDMI, NDWI, NDBI, change and burn maps, picks conifers for evergreen woods, and puts the land cover and change outlines into the GeoJSON, plan SVG and 3D layers; loads a parcel (GeoJSON), a reference model (OBJ) and an underlay image and finds them in the plan, the 3D file and on the laser plates with streets, building outlines and numbers; shows and hides the exploded plate preview; makes the LightBurn, laser PDF, building block PDF and CSV files; saves a project file and opens it again (same site, size, settings, map, style, parcel, underlay and Sentinel-2 scene IDs); builds Kadıköy 1 km with the Slope layer and a turned camera, presses Share and opens the copied link in a fresh load (same site, size, layer, settings and camera); moves the sun with the time and day, plays the day, draws the wind rose (mocked Open-Meteo year), the sun hours, irradiation and wind exposure maps, and exports the sun paths, map outlines and the shown map as a GeoTIFF. three.js and rhino3dm are served from `node_modules`.

Run:

```
cd tests
npm install
npx playwright install chromium
npm test
```

On Windows `npx playwright install chromium` can stall while unpacking. The checks run headless, so only the headless shell is needed: download `https://playwright.azureedge.net/builds/chromium/1148/chromium-headless-shell-win64.zip`, unpack it with Windows `tar -xf` into `%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-1148\` (so that `chrome-win\headless_shell.exe` is there) and create empty `INSTALLATION_COMPLETE` and `DEPENDENCIES_VALIDATED` files beside it.

- Site Model with a tree height proxy (`?chm=`): a synthetic 1024 × 1024 canopy GeoTIFF (15 m in the west half, bare in the east) served with range requests and CORS from another origin; trees take 15 m, none stand on the bare half, the *Tree height* map has a legend, GeoJSON marks measured trees, and `?chm=` with no address turns it off.

`netlify/functions/chm.mjs` is the proxy itself; it has no automatic test here (it needs Netlify), but it was checked with a stubbed `fetch`: range passed through with CORS, other paths refused, ranges over 8 MB refused.

GitHub Actions runs the same on every push and pull request (`.github/workflows/tests.yml`).

## Nightly data source check

`sources-check.js` is not part of `npm test`: it needs the network. It asks every outside source in
`assets/lib/sources.js` for a small answer from the site's origin (`Origin: https://corrugatedworks.github.io`, the first
kilobyte of cloud-optimised files), as a browser would, and checks the status and the CORS header; three tries 15 s
apart. Mirrors of one service (the Overpass servers) share a `group`, which fails only when all of them fail. A problem
already written down is marked `known` on its entry: it is listed but not counted, and the check says when it is gone.

    node tests/sources-check.js                      # all sources
    node tests/sources-check.js --only overture,ghsl-h
    node tests/sources-check.js --report report.md   # also write the issue text

`.github/workflows/sources.yml` runs it every night (05:17 in Türkiye) and by hand from the Actions tab. When sources
fail it opens one issue labelled `data-sources` (GitHub e-mails the owner), updates its text on later nights and closes
it when every source answers again. A new source goes into `assets/lib/sources.js` with a small probe address.
