# NEXT: where the work stands and what comes next

A handover note for the next working session (a person or Claude). Read this first, then `README.md` and
`tests/README.md`.

## How to work in this repo

- Static site, no build step. GitHub Pages serves **`main`** (Settings → Pages). A merged PR is live in 1–2 minutes;
  if the "pages build and deployment" run fails at *deploy* (a GitHub-side timeout), re-run it from Actions.
- Work on a branch, open a PR to `main`; the owner merges. Say before pushing more to a branch whose PR may be
  merged at that moment (commits pushed after a merge are left out and need a new PR).
- Tests: `node tests/unit.js` (seconds) and `node tests/browser.js` (3–4 minutes, Playwright with Chromium, needs
  `npm ci` in `tests/`, which installs the locked versions). Run the tool's own
  checks while working and the full suite once before a PR. Keep `README.md` and `tests/README.md` up to date.
- Site language is English; the owner speaks Turkish (answer in Turkish, short and plain).
- Rules: everything is read live in the browser (no server, no stored data); no non-commercial data
  (GlobalBuildingAtlas, FABDEM, MERIT, EOX cloudless 2017+); nothing drawn from Esri, Google or Mapbox imagery; check
  CORS before adding a source; GEM-15 (Google's 15 m elevation model, CC BY 4.0) may be used: the owner decided on
  14.12.2026 that it is an elevation model, not imagery, so the imagery rule does not apply to it; never touch the `corrugatedworks/udp` repository; no model names in commits or PRs.
  Never name other 3D map or site-model products or websites (ones looked at for ideas) in files, commits, PR titles
  or bodies, or issues; write the ideas as our own. A removal commit or PR does not say what was removed.
- When the owner says so in chat, Claude may merge a PR.
- Security: every page has a Content-Security-Policy meta tag. No inline `<script>` and no `on…=` attributes: a tool's
  code is in `tools/<tool>/tool.js` (the hub's in `assets/hub.js`, the Site Model's in `app.js`). Scripts only from the
  site and jsDelivr; a new CDN file gets an `integrity` hash (files a library loads itself are fetched with
  `fetch(url, { integrity })`, as pdf.js and the rhino3dm `.wasm` are). The Site Model import map's hash is in its
  policy: change the map and `node tests/unit.js` prints the new hash. Outside text (OSM, Wikidata, place search,
  links, files) is never put into `innerHTML` unescaped.
- Credit line on every page and sheet: "© 2026 Utku Coşkuner" (`ATools.CREDIT`, `ATSheet` CREDIT). Visits are counted
  with GoatCounter (`corrugatedcardboard`).
- Test sites: Çanakkale (40.1467, 26.4086), Şirince (37.944, 27.428), Kadıköy (40.9875, 29.0263), Kars Kalesi
  (40.6098, 43.0930: castle walls and bridges).

## Live-service facts worth knowing

- Overpass (OpenStreetMap) is often busy. `ATools.overpass` then falls back to OpenFreeMap, then Overture, and shows
  a toast. The stand-ins have **no castle walls, towers or bridge flags and no node ids**. Site Model asks for
  walls and bridges in a small direct query (`{ direct: true }`), and Walkability builds its network from geometry.
- Open-Meteo weighs requests by data size and limits per minute and per day. Keep requests small; answers are kept in
  `sessionStorage` (`ATClimate` `cached`). The climate projection loads only on demand (two decades).
- GHSL files (heights 32-bit, population 64-bit, 4326; built-up classes 8-bit, 10 m, Mollweide) are read by range
  requests in `assets/lib/ghsl.js`.
- Photon (place search stand-in) has no size ranking and no country bias: plain "Kadıköy" puts a village first.

## Decided UI / UX direction (approved by the owner, not built yet)

Static mock-ups were shown; the owner approved this direction. It applies to every tool, with Site Model first.

1. **Themes:** light and dark, both. Light by default (not the system setting), a switch in the top bar. Sheets and prints stay
   light. One accent colour (terracotta). Fonts: Inter and JetBrains Mono.
2. **Left panel = setup only**, in numbered steps (Site, Data, Shape the ground, Your files). Done steps get a ✓.
   - Toggles are switches in a plain two-column grid, **without frames** around each one, aligned.
   - **The main action (e.g. "Build model") sits fixed at the bottom-left of the panel**; only the list above it
     scrolls. It shows the chosen settings ("1 km · standard"); Save / Open project under it.
   - "Your files" (parcel, reference model, underlay) belongs to setup.
3. **Results card on the right**, only after the model exists, floating over the view.
   - Tabs: **Layers · View · Analysis · Report · Export**.
   - The card is as tall as its content (no empty space). Sections fold with ▾ / ▸; when shut they show a summary
     ("Lines · contours 2 m", "Show · 5 of 6"). The card grows down and scrolls inside when it reaches the bottom.
   - Sun and wind go to Analysis, the site report to Report, downloads to Export.
4. **Words:** "Look" becomes **View**; "Map on the ground" becomes **Ground layer**; contours are a separate
   **Lines** section ("Contour interval"). The ground layer is the most important choice and must be prominent.
5. **Ground layer picker (25 maps + 3 imagery textures):** not a grid of tiles.
   - Category chips on top: Terrain (7) · Water (4) · Vegetation (8) · Change (2) · Sun & wind (3) · Imagery (3).
   - Below, the maps of that category as compact rows: icon, name, one-line description. The chosen row opens to show
     its legend.
   - **Icons are the maps' real legends** (the owner liked the aspect wheel): ramps as a strip for continuous maps,
     class squares for classified ones, the compass wheel for aspect, a water-level section for flood and sea level.
   - The card header always shows the current layer ("Ground layer · Slope ▾"). Layers with no data for the site are
     dimmed.
   - Approved by the owner.
6. **3D viewer:**
   - No right-button use: Opera's mouse gestures (right-hold + drag) go back or reload the page.
   - Left-drag orbits **around the point clicked** (not the middle of the square: on a 5 km site it always orbited the
     centre). Shift+drag or the middle button pans; two fingers pan on a trackpad.
   - The wheel zooms to the cursor; double-click focuses.
   - Add a compass / view cube, Reset, and preset views. A short hint line at the bottom of the view.
7. **Hub:** keep the structure of the approved mock (big title, site search, workflow strip 01–05, numbered tool
   cards), but **no illustrative drawings** (they read as AI-made). Use real outputs as card images: e.g. Kars terrain
   model, a Kadıköy urban analysis sheet, a Şirince isometric, rendered with the tools and saved as static images.

Mock-ups were made as static HTML (not in the repo). Rebuild them from this description if needed.

## Order of work

1. ~~Design foundation~~ **done**: theme tokens and dark mode (opt-in per page with `<html data-themes>`), theme
   switch, switches, folding sections, fixed main action bar (terracotta, settings inside), results card with title and
   tabs, file rows, view tool bar / compass / hint line, arranged like the approved mock-up. All pieces in one page:
   `tests/fixtures/layout.html` (the pattern to copy); helpers `ATools.setTheme / stepDone / foldSummary / resultsCard`.
   A page that opts in must not hard-code light colours (use the tokens: `--surface`, `--ink`, `--on-ink`, `--map-bg`…);
   the 3D view listens to the `atools:theme` event to repaint its background.
2. ~~Site Model on the new layout~~ **done**: steps, fixed Build model, results card (Layers · View · Analysis ·
   Report · Export), ground layer picker with legend icons, viewer (orbit around the point, Shift / middle pan,
   trackpad pan, zoom to cursor, double-click focus, no right button), Reset, heights button, compass, hint line,
   dark view. Open: in the dark theme the model itself keeps its light style colours (a dark clay style would need
   the plan and PNG exports to keep using the light one); a view cube was left out (the compass turns north up).
3. The same pattern for the other tools. **Done:** Urban Map, Iso Map, Site Section (card: Counts · Drawing · Export,
   Drawing · Export, Result · Export; the sheet area leaves room for the card), Sun Study (the card follows the mode:
   shadows, sun hours, facades; each mode's main action at the foot), Zoning (figures above the drawings, "Make the
   sheet" fixed), Walkability (Within reach · Network · Export). Climate (key figures above the
   charts), Site Sheet (the board stays paper in the dark theme). Programme (areas above
   the diagram), Precedents (the board as step 3; its result grid had the card's class name). **All tools are done.** Sheets that read figures from the page now read them from the card or the figures row.
4. ~~The hub with real images~~ **done**: "Site analysis in seconds", adjacent cells on thin rules with square corners,
   Archivo and IBM Plex Mono, the tools' own output as pictures (grey, colour and a slight zoom on hover), made by
   `tests/hub-images.js` from live data (Kadıköy, Moda, Kars Kalesi). The whole site opens light.

## Last done: roof shapes, data quality, 3D print package (20.12.2026)

From a study of other site-model tools and published work (notes outside the repo), the owner approved ten items on
20.12.2026: **1** roof shapes from the data, **2** data quality pills, **3** 3D print package, **4** a section along any
line (DXF, SVG, PNG; ×1/2/5), **5** a vector axonometric drawing (SVG, PDF: hidden lines, three styles, labels),
**6** purpose presets (item 3 of "Next options"), **8** view analysis and sky view factor from a clicked point,
**11** site shapes (circle, hexagon, drawn polygon) with the boundary on a SITE layer in every export, **12** roads at
their real width with kerbs (DXF / 3dm surfaces), **13** building classes as layers (residential, public, commercial,
industrial, utility). 1–3 are built (this PR); **next: 4, 5, 6, 8, 11, 12, 13** in that order unless the owner says
otherwise.
- **Roofs** (`ATFabric.roofs`, `roofPlan`, `roofSolid`, `obb` in `assets/lib/fabric.js`): `roof:shape` and friends from
  OSM and Overture; the roof is the lowest of 1–4 planes over the footprint, walls follow the roof line (only true bends
  go into the outline, so the floor and wall feet stay watertight). Only on outlines filling ≥ 70% of their smallest
  rectangle, without holes, wholly inside the square. Stored as `b.lod2 = { tris, h }` like 3DBAG, so `lodTris` and
  every mesh export carry it; NURBS, print, laser, sections and sun/wind keep blocks to the ridge. `building:part` is in
  the Overpass building query (`assets/lib/land.js`); parts covering ≥ ⅓ of an outline replace it. Switches `dRoofs`
  (on), `dRoofGuess` (off). Live: Sultanahmet 500 m, 59 roofs (45 domes, 12 minaret caps), 81 parts.
- **Data quality** (`GL_KIND`, `glKind`, `dqPill`, `dataQuality()` in `app.js`; `.dq-*` in `terrain-model.css`).
- **Print** (`printOpts`, `printParts`, `cellSlab`, `textBoxes`, `FONT5`, `printNote`): `xStl` takes `fit:<mm>` too;
  `xBase`, `xFrame`, `xWaterIn`. Galata 500 m at 200 mm: 3MF 6.4 MB in 1.9 s, every body closed.
- Open: guessed roofs need Overpass answering (on a busy day Şirince gave 4 buildings); colour bodies follow the
  print grid (≤ 401 points a side), so green and road edges are stepped at about 0.5 mm; not yet sliced in Bambu
  Studio or PrusaSlicer.
- **Handover (20.12.2026):** PR #51 (branch `site-model-roofs-badges-print`) is open, has main 3aef2d7 (#49, the
  strict CSP) merged in, passes both suites, and is not merged (the owner decides). Laser work is PR #52 (laser-cut
  session); it overlaps #51 only in `SETTINGS`, the `download()` lines and `tests/browser.js`: whichever merges second
  merges `main` and resolves. Start the next items from #51's branch while it is unmerged (stack), else from `main`.
  Follow the CSP rules under "How to work" (no inline script or `on…=`, new CDN files with `integrity`, ask before
  changing the import map). Do not edit the laser functions (`laser`, `laserParams`, `blockSheets`, `blockCsv`,
  `explode`, `assets/lib/laser.js`, the laser tab). Starting points for the next items:
  - **4 section line:** `section()` and `#secBox` in `app.js` (today N–S / E–W only); draw a polyline on the plan.
  - **5 axonometric drawing:** new export next to `planSvg`; hidden lines from the 3D view; `assets/lib/sheet.js`.
  - **6 purpose presets:** a short choice before the first build that sets the Data, detail and Export settings.
  - **8 view and sky view factor:** from the horizon scan in `assets/lib/sunwind.js`; a clicked point.
  - **11 site shapes:** the square is built into the build (`half`, `clipSquare`, `cut`); a SITE layer in exports.
  - **12 road surfaces:** widths are already in `assets/lib/land.js` (`width`, `lanes`); export surfaces with kerbs.
  - **13 building classes:** OSM `building` values plus the GHSL use into five layers in the 3D and plan exports.

## Earlier: Site Model exports by program and the true scale (item 5 of "Next options", 15.12.2026, PR #45)

- **Scale:** the shared local plane took 110 540 m a degree of latitude, so plans and models were 0.45–0.65% short
  north–south. `ATUtm.mpd(lat)` gives metres per degree from the WGS84 radii; `ATUtm.local` and every inline
  conversion (libraries, Site Model, and the tools that share `fabric.js`, which now load `utm.js`) use it. Fixtures
  take it from `tests/fixtures/utm.js`. The Zoning test parcel now reads 1,452 m², its area in UTM (was 1,444).
- **New files** in Export › 3D, grouped by program (Rhino, CAD, Blender / web, SketchUp, BIM, 3D print): `.glb`,
  `.dae`, `.ifc` (IFC4, IfcMapConversion with UTM) and `.3mf` (ground and buildings in two colours). With UTM these
  three stay near 0, 0 and write the site's UTM point; `.3dm`, `.dxf`, `.obj` keep full UTM numbers. The `.3dm` now
  sets Rhino's location and gives a parent layer its own colour. Checked: Khronos glTF validator (0 errors), Blender
  5.2 imports the `.glb`, web-ifc opens the `.ifc` (geometry, map conversion), three.js loaders in `tests/browser.js`.
- Open: no Blender with COLLADA here (removed in Blender 5), so the `.dae` is checked with three.js only; not opened
  in SketchUp, ArchiCAD or Revit; OBJ has no `.mtl` (colours come with `.glb` / `.dae`); IFC leaves lines and labels out.

## Earlier: place names redrawn (15.12.2026, PR #44)

The owner found the labels ugly. Names are now drawn on a 2D layer over the view (`namesCv`, `drawNames`), one
layout for the view, plan PNG (`planPng`) and plan SVG (`planNames`): `layoutNames` tries four sides per dot, tier
first (1 Wikidata, 2 Overture landmarks, 3 the rest), never overlaps, keeps clear of the card and tool bar, caps the
view at 5–16. `NOT_A_PLACE` drops firms and flats; all-caps names get sentence case, "(İstanbul)" is cut. Waiting
for the owner's view of the screenshots (sizes, ink and halo are in `NAME` and `nameInk`).

## Earlier: data gaps in Site Model (part A of "Next options", 14.12.2026, PR #43)

One commit per item; all read live in the browser, CORS and Range checked first (results in the table of part A).
- **Satlas 2.5 m imagery**: first row of Ground layer › Imagery, above Sentinel-2 (`ATSentinel.satlas`, WebP tiles of
  `se-tile-api.allen.ai/mosaic/superres/sr2023/tci`, ODC-By; finest at z15 with 512 px tiles). The row says it is
  sharpened by AI. The plan PNG now has a credit line at its foot (`creditStrip`, the image shown); KMZ and GeoJSON
  attribution name the image (`imgCredit`). The plan SVG / PDF draws no imagery, so it is unchanged.
- **Ground: Surface or Bare ground** (Data step, `#ground`, link `ground=bare`): GEM-15 DTM v1.1 (15 m, public Google
  bucket `climate-and-sustainability/gem-15_v1.1.0/<p40_p20>/w<lng>s<lat>/dtm/zall/mosaic.tif`, UTM, float), else
  GEDTM30 v1.2 (30 m, one world COG; float with predictor 2, which `cog.js` now reads); national lidar from Mapterhorn
  (zoom ≥ 13) is kept; gaps from the surface tiles. Progress, report, credits name the source and shares
  (`ATTerrain.load(..., { ground })`, `bareHeights`, `cogHeights`, `T.ground`). The owner allowed GEM-15 on 14.12.2026
  (an elevation model, not imagery); the rule is in "How to work".
- **Measured tree heights without the proxy**: `ATCanopy.MIRROR` = `data.source.coop/tge-labs/meta-chm-v2` (same quadkey
  names, CORS); the switch is always shown and on; a proxy (`chmProxy`, `?chm=`) is used instead when set.
- **National adapters** (`ATOpen.national(site)` in `assets/lib/opendata.js`): Netherlands 3DBAG LoD 2.2 roofs (switch
  *Roof shapes (3DBAG)*, up to 1 km squares, `mergeLod2` / `lodTris` in the app); Türkiye *+ TKGM* parcel at the site
  centre. TKGM allows only a few queries a day from one connection (403 "Günlük sorgu limitini aştınız"); the note says so.
- Live: Kars Kalesi 1 km bare ground (GEM-15, 1% from GEDTM30) with Satlas; Kadıköy 500 m trees from the open copy (392
  measured); Delft 500 m 3DBAG (953 buildings, 829 with roofs, 896 OSM outlines replaced; OBJ, GeoJSON, info card);
  TKGM parcel read live from Node (Kadıköy Caferağa 146/12); in the browser pane the daily limit was already used up.
- Open: NURBS, 3D print, laser and sections keep 3DBAG buildings as blocks to the ridge; the TKGM parcel is the one at
  the site centre only (no pick by click); no open DEM or building data for Türkiye was found. The local plane's scale (0.5–0.7% short north–south) is fixed in the exports PR.

## Earlier: building heights by hand in Site Model (item 1 of "Next options", 14.12.2026, PR #40)

- A click on a building selects it: an accent outline, an arrow on the roof and the info card with its height, the
  source (`est`: OSM, Wikidata, landmark rule, GHSL 90 m, GHSL 10 m class, rule), metres and floors fields (*Height per
  floor*), Undo (Ctrl+Z), Reset, Reset all. Dragging the arrow changes the height in half metres (the roof follows the
  pointer when close, at most 0.5 m a pixel far away); hidden in Plan. The edit card is the existing click info card
  (`#vInfo.edit`), no right button.
- State in `ED` in `tools/terrain-model/app.js` (`applyEdits`, `setHeight`, `undoEdit`, `resetEdits`, `select`,
  `placeArrow`): building id → height from the base (lowest ground) to the roof, so `z1 = z0 + h` and every export that
  reads `z0 / z1` follows. Ids: `ATFabric.outlineId` (`gid` on each mass), a hash of the outer ring's lat/lon as the data
  gives it, so it does not depend on the site, size, radius or the order of sources. The dense test scene and some
  real data (a way and a relation on one outline) give two masses one id: both take the edit; counts go by id.
- A Rebuild with the site centre within 50 m keeps the edits (ids that are not found stay stored); another site clears
  them. Project file: `edits`; link: `bh=id-h_id-h`. GeoJSON `edited`, CSV `edited`, `.3dm` / OBJ names "(edited)", plan
  layer *Heights edited by hand*, site report count. Sun and wind maps are traced again after an edit.
- Live: Kadıköy 500 m (900 buildings, 899 ids): typed 30 m, dragged to 55.5 m, Undo, GeoJSON / plan / print / CSV, Reset
  all, link with `bh=`; light and dark checked on the test scene.
- Open: no multi-select; walls, towers and bridges are not editable; Iso Map and the other tools do not read the edits.

## Earlier: no trees on sports grounds (PR #39, merged 14.12.2026)

- Seen at ODTÜ Devrim Stadyumu: the campus forest multipolygon was painted over the pitch and filled with trees.
  `ATLand.raster` now paints cover polygons largest first (`ATLand.paintOrder`, also used by the ground and plan SVG
  drawings), so the smaller polygon wins; water, roads and buildings stay on top. New cover class **sport** (code 13).
  Raster codes are now two-channel colours (`ATLand.CODE_RGB`) spread so that an anti-aliased edge never reads as
  another class (with `v × 20` the straight edge of a track on empty ground read as a line of vineyard). Sport: `leisure=pitch|stadium|track|sports_centre` and `golf=fairway|green|tee|driving_range`;
  an open `leisure=track` line is not an area. No cover or satellite trees on it, nor on blended edge pixels next to it;
  the land cover keeps it grass or bare (`landcover.js`), the canopy step adds no tree there (`canopy.js`).
- Live: ODTÜ 500 m, no tree on the field, track or stadium, 640 in the campus woods. No tree on any sports polygon at
  ODTÜ (12 tennis courts, basketball, volleyball, football), Atatürk Olimpiyat Stadyumu 1 km and Şükrü Saracoğlu 1 km. Kars Kalesi built without errors,
  but the only Overpass mirror answering that day had no walls there (not this change).

## Earlier: GHS-BUILT-C and Photon (PR #38 with #37, merged 14.12.2026)

- Part A of "Next options" below (`RD.md` §0 item 6, §3.2, §3.9). Both are in the registry (`assets/lib/sources.js`: `ghsl-c`,
  `photon`, with a `credit` line) and on `sources.html`; the nightly check covers them.
- **GHS-BUILT-C** (10 m, 2018, CC BY 4.0): the **MSZ** file (`ghs-built-c-msz/…_54009_10_V1_0.tif`), not FUN: MSZ has
  both the use and the height band (11–15 residential, 21–25 non-residential; ≤3, 3–6, 6–15, 15–30, >30 m); FUN has
  only the use. Mollweide, one byte per cell, deflate, 512 px tiles (about 40 kB). `ATGhsl.classes(site, R)` reads only
  the tiles around the site and maps local metres to cells with one affine step (checked: right within a few metres
  over 2.4 km); `ATGhsl.built` = H with the classes on `.cls`, used by `ATData.context`, so every tool that calls it
  gets it. A dropped GHSL range request is tried once more (a build failed once on the first try).
- Heights (`ATFabric.estimate` / `masses`): order unchanged (OSM → Wikidata / landmark rule → type rules → GHSL), same
  position jitter; the GHSL-H estimate is clamped to the band of the class most cells under the footprint have, or the
  band alone gives it (`ATFabric.band`, `inBand`, `bandFloors`). Masses carry `use`, `band`; `est` is `ghsl-c` when the
  class was used. Iso Map has its own copy of the height code and uses the same helpers. Urban Analysis still uses
  GHS-BUILT-H alone (its floor count; not asked for).
- Site Model: two build steps (H 90 m, C 10 m with the use mix), the building info and GeoJSON (`use`, `height_band`)
  show the use, the site report adds "Buildings with a height band" and "Residential by GHSL use class". Credit lines
  in Site Model, Iso Map, Site Section, Site Sheet and Sun Study name GHS-BUILT-C when it was used (`ATGhsl.names`).
  Seen live in Kadıköy: GHSL marks the centre 99% residential (few non-residential cells).
- **Photon** (`ATools.geocode`): Nominatim first; Photon when Nominatim fails, finds nothing or has not answered in 4 s
  (`window.ATOOLS_GEO_SLOW` in tests), then whichever finds the place first; a toast says so. Photon does not rank by
  size, so of the answers with the first one's name the largest settlement wins (else "Kadıköy" is a village near
  Ankara). The result carries `by: 'nominatim' | 'photon'`.
- Checks: `tests/unit.js` (bands, use, Mollweide, the reader against a made-up file), `tests/browser.js` (place search
  down / empty / slow / not found). Search-as-you-type with Photon (`RD.md` §3.9) is not done.

## Earlier: Site Model step strip and Rebuild (14.12.2026)

- Option 2 below (`RD.md` §0 item 3, §6.2 "Yerleşim"). After a build the setup panel folds to a 56 px strip of its step
  numbers (a step opens the panel at that step; ‹ folds it; ↻ is the main action). Not under 820 px.
- **Build model** becomes **Rebuild**: quiet (`.btn.main.quiet`) while it would build the same model, lit
  (`.dirty`, also on the strip's ↻) when a setting the build reads differs from the model's: site, size, detail, the Data
  switches, building heights, the Shape switches (`BUILD_IDS`, `buildSig()` in `tools/terrain-model/app.js`). Build
  notes (data not reached) show as a toast while the panel is folded.
- The results card folds to its title and tabs (▾, as before). The card's width goes into `--rc-space` on the view
  (`ATools.resultsCard`), so the view tool bar wraps beside it instead of running under it (Reset was covered at
  1280 px); the bar's height is in `--vt-h`, so the view cube sits under it.
- Shared pieces: `ATools.panelStrip(panel)`, `.tool.strip`, `.step-strip` in `assets/atools.css` / `atools.js`, wired
  in `tests/fixtures/layout.html`; other tools can call it after their result. The Share link is unchanged.
- Check in `tests/browser.js` (1280 px: strip, card clear of the tool bar and folded, Rebuild lit and quiet, dark strip,
  a step opens the panel).
- Open: the card width is not draggable yet, and the bottom sheet under 1024 px (§6.2) is not done.

## Earlier: Site Model shareable link (PR #33, merged 14.12.2026)

- The address keeps the model in its `#` part (`stateOf()`, `linkHash()`, `stateFromHash()`, `applyState()`);
  *Share* on the results card copies it. 3 km and 5 km links wait for the build. Files are not in links.
- `RD.md` and the data source registry (`assets/lib/sources.js`) are on `main` (PR #32, merged 14.12.2026); the nightly
  check runs from `.github/workflows/sources.yml`. Next road map items: see `RD.md` §0 and §7.

## Next options, ranked (updated 14.12.2026, kept at the owner's request)

Value: H / M / L. Size: S / M / L. The owner's order: **the data sources first (A), then building height editing
(item 1)**. Done and on `main`: PR #32 (registry, nightly check, `RD.md`), the Site Model step strip (PR #36),
GHS-BUILT-C and Photon (PR #38), no trees on sports grounds (PR #39). Item 1 built (PR open, 14.12.2026). The data
gaps of part A (Satlas, bare ground, canopy without proxy, 3DBAG, TKGM) built (PR open, 14.12.2026). **Next:
item 2** unless the owner says otherwise.

**A. Data sources (state on 14.12.2026).** The registry `assets/lib/sources.js` lists every source the tools use (42
after the data-gaps PR). CORS results: `RD.md` Ek A, and for the data-gaps sources the "Earlier: data gaps" section above.

| Source | For | State |
|---|---|---|
| GHS-BUILT-C (10 m) | height and use of untagged buildings | done (PR #38) |
| Photon | fallback for place search | done (PR #38) |
| Satlas super-resolution 2023 (2.5 m, ODC-By) | imagery texture, above Sentinel-2 | done (data-gaps PR) |
| GEM-15 DTM (15 m) and GEDTM30 (30 m) | Ground › Bare ground (GLO-30 is a surface model: high in towns and woods) | done (data-gaps PR) |
| Meta / WRI canopy v2, open copy on Source Cooperative | measured tree heights without the proxy | done (data-gaps PR) |
| 3DBAG (Netherlands, LoD 2.2) | real roof shapes, first LoD2 adapter | done (data-gaps PR) |
| TKGM parcel query (Türkiye) | parcel at the site centre | done, a few queries a day per connection |
| Türkiye: open national DEM or buildings | better ground and buildings | blocked: none open found (İBB, İzmir CKAN have no CORS) |
| Landsat C2 L2 surface temperature (Planetary Computer, free token) | urban heat map | not started |
| NASA POWER, Global Solar Atlas | sun and climate | not started |
| Open-Meteo Flood | river flood | not started |
| Macrostrat | geology | not started |
| CORINE land cover (EEA) | land cover layer (its server was down in the test) | not started |

**B. Product work**

| # | Work | Value / size | Depends on |
|---|---|---|---|
| 1 | ~~**Edit building heights in the 3D view**~~ done (PR #40): click a building, drag an arrow or click it and type a value (m or floors); edits go to every export (3dm, stl, laser, plan), the project file and the Share link; undo / reset all. The click on a building already says what is there (`infoAt`) | H / M | next, asked by the owner on 14.12.2026 |
| 2 | Staged build: show the ground as soon as it loads, buildings and analyses after. Today the "Building model" progress card shows during the build (1 km ~50–60 s), but the model appears only at the end | M / M | – |
| 3 | Purpose presets: Laser model · Rhino context · Analysis sheet · 3D print, a short choice before the first build | H / M | – |
| 4 | Parcel analysis: cut/fill volume, slope, level difference, best orientation | H / M | – |
| 5 | ~~Export by target program~~ done (exports PR, 15.12.2026), plus glTF/GLB (later IFC4, 3MF), with a coordinate system choice (UTM; absolute, or centred with the offset kept in the file) | H / M–L | – |
| 6 | Urban heat map (Landsat, see A) | H / M | A |
| 7 | Fault, earthquake and population lines in the Site Model report (code exists) | M–H / S | – |
| 8 | QR code for Share, drawn in the page, no outside service | M / S | – |
| 9 | CORINE land cover layer (see A) | M / S–M | A |
| 10 | Iso Map bridges as decks, as in Site Model | M / S–M | – |
| 11 | Results card: width by dragging; a bottom sheet under 1024 px (`RD.md` §6.2) | M / S | – |
| 12 | Dark clay style for the model in the dark theme (exports stay light) | L / M | – |
| 13 | OpenAerialMap via the proxy (`chmProxy`) | L–M / S | the owner deploys the Netlify proxy (free tier) |

After these (road map phase 2, size L): sky view factor and viewshed; a DSM − DTM map ("building and tree height")
from the two Ground choices. Smaller ideas: a
frame and label for printed models; a page that shows which data covers a given place (built from the registry).

## Later (open items)

- New data sources still to add: CORINE land cover (EEA ArcGIS, CORS echoes origin), annual land cover 2017–2023
  (Planetary Computer: token, STAC, COG; partly overlaps the Sentinel-2 maps, lowest priority).
- OpenAerialMap needs the Netlify proxy (its API allows only map.openaerialmap.org); see `netlify/README.md`, and set
  `chmProxy` in `assets/atools.js` once the proxy is deployed.
- Iso Map: bridges are still draped on the ground there (Site Model has bridge decks).
