# a_tools

Free, browser-based design tools for architects and architecture students.

Work in progress and the approved next steps (UI/UX redesign): see [`NEXT.md`](NEXT.md).

## Tools

| Tool | Status | Path |
| --- | --- | --- |
| Hub | Prototype | [`index.html`](index.html) |
| Sun Study (shadows, sun hours, facades) | Prototype | [`tools/sun-study/`](tools/sun-study/index.html) |
| Site Climate | Prototype | [`tools/climate/`](tools/climate/index.html) |
| Zoning Envelope | Prototype | [`tools/zoning/`](tools/zoning/index.html) |
| Walkability | Prototype | [`tools/walkability/`](tools/walkability/index.html) |
| Site Analysis Sheet | Prototype | [`tools/site-sheet/`](tools/site-sheet/index.html) |
| Precedent Finder | Prototype | [`tools/precedents/`](tools/precedents/index.html) |
| Site Section | Prototype | [`tools/site-section/`](tools/site-section/index.html) |
| Urban Analysis Map | Prototype | [`tools/urban-map/`](tools/urban-map/index.html) |
| Isometric Map | Prototype | [`tools/iso-map/`](tools/iso-map/index.html) |
| Terrain Model | Prototype | [`tools/terrain-model/`](tools/terrain-model/index.html) |
| Programme & Adjacency | Experimental, not linked from the hub | [`tools/programme/`](tools/programme/index.html) |

### Sun Study

One page for the three sun tools (the old addresses open the matching tab): your building, drawn or picked from the map, its height and the neighbouring buildings within 300 m are loaded once with the shared heights; a height set by hand on a neighbour counts in every tab.

#### Shadows (was Sun & Shadow Study)


Pick a site on the map, draw a building footprint, set its height, and see:

- shadows of the building and its neighbours (from OpenStreetMap) for any date and time
- a 9:00 / 12:00 / 15:00 overlay and a day animation
- sun altitude, azimuth, sunrise, sunset, shadow length
- a sun path diagram (21 Dec, equinox, 21 Jun), exportable as SVG
- a printable sheet (browser print → Save as PDF)

### Site Climate

One year of hourly ERA5 weather (Open-Meteo) for the site: monthly temperature band with comfort zone, comfort hours, wind rose by season, hourly temperature heatmap, rain and solar radiation, and rule-based design notes. Climate to 2050 (on demand, a heavy request for the weather server): daily values for 2005–2014 and 2041–2050 from the CMIP6 HighResMIP model EC-Earth3P-HR (high emissions) through Open-Meteo's climate API: annual mean temperature, days over 30 °C, and the change between the two decades. Weather answers are kept for the browser session, so a second press does not spend the server's quota. Air quality: the last three months of PM2.5, PM10, NO₂ and ozone from CAMS (Open-Meteo) as daily means against the WHO 2021 guidelines. Ground hazards (`assets/lib/hazards.js`): earthquakes of magnitude 4.5+ within 150 km since 1900 (USGS catalogue) and active faults within 150 km (GEM Global Active Faults, CC BY-SA 4.0), on a map with the nearest fault, its slip type and rate.

### Zoning Envelope

Plot size, setbacks, site coverage, FAR, height limit and floor heights in; buildable footprint, floors, floor area, governing rule, plan and massing out. Türkiye mode uses TAKS / KAKS (emsal) / Hmax terms. Pre-check only.

**Real parcel** (`assets/lib/parcel.js`): open the plot as KML, KMZ, GeoJSON or DXF (in Türkiye, download it from parselsorgu.tkgm.gov.tr by ada / parsel; the tool does not query TKGM itself), or tap its corners on the map. The street edge (longest by default, or chosen) takes the front setback, the edges facing away from it the rear one, the rest the side one; the buildable area is traced from a distance field, so concave plots work too, and site coverage shrinks it evenly. "Load the terrain and the buildings around" puts the envelope on the real ground (terrain engine) among its neighbours (shared data layer and heights), with the most the setbacks and height limit allow dashed. The parcel is shared: the Terrain Model draws and exports it, the Site Section marks where the line crosses it.

### Figure-Ground

Now a sheet of the Urban Analysis Map (the old address opens it): black on white, inverse, or context (buildings in grey, the site's block in the accent colour), with road centrelines, water, parks and green and the site ring as options, and a 300 dpi PNG of any sheet.

### Walkability

The OSM footpath and street network within a 15-minute walk, coloured by 5 / 10 / 15 minute bands (in-browser Dijkstra), with daily-need places (food, grocery, schools, health, transit, parks) counted per band and a 15-minute neighbourhood score.

### Site Analysis Sheet

A board composer. Pick the site and the paper, press Make sheet: the figure-ground, 3D context, sun path, wind rose, temperature, rain and sun and key figures are drawn, the design notes go into the title block. Any sheet window in the other tools (and the Urban Analysis Map and the Terrain Model plan) has “+ Site board”, which keeps that drawing in the browser (IndexedDB); kept drawings are listed with the built-in panels, each can be switched off, moved up or down, or removed, and the board is laid out on the chosen paper as one drawing sheet (Print · PDF, SVG, PNG).

### 3D Context

Now part of the Terrain Model (the old address opens it): buildings and ground as OBJ, DXF, STL or Rhino from 250 m to 5 km, with the default height for buildings with none and the height per floor as settings.

### Precedent Finder

Searches Wikidata (SPARQL at query.wikidata.org) for buildings by architect (P84), building type (P31, one subclass level), style (P149), country (P17), inception year (P571) and distance from the site (`wikibase:around` on P625). By default only items with a photo (P18) and a known architect. A chosen building type takes all its subclasses (P279*), and two more filters keep award winners (P166) or listed heritage (P1435). The best known 300 (by sitelink count) come back as cards with Commons thumbnails, a map view and a detail view with the English Wikipedia summary and the photo's author and licence from the Commons API. Starred items form a board kept in the browser, printed as one drawing sheet (up to 12, photos fetched from Commons so SVG and PNG keep them, each photo credited) or exported as CSV. Architect, style and country fields use `wbsearchentities` suggestions.

### Site Section

Draw a line A–B (up to 1 km) on the map. Terrain: the Terrain Model's engine (Mapterhorn or AWS terrain tiles, 30 m or finer, one sample every 4 m), falling back to Copernicus DEM (90 m) via the Open-Meteo elevation API. Buildings and streets: Overpass around the line. Buildings the line crosses are cut (even-odd intervals of the line against each footprint, holes included) and drawn in black; buildings on the chosen side within a set depth are projected onto the section plane and drawn as a lighter elevation, far to near, standing on the ground level at their own centre. Streets crossed are marked with their width (`width` tag, else lanes or a default per road class). For the widest street crossed, W is the distance between the first cut buildings either side and H their mean height. Spot levels every 5–250 m and at building bases. Exports: SVG, DXF (R12 polylines and text in metres, x from A, y above sea level) and a drawing sheet at a true scale (1:100 to 1:5000, each listed with the smallest paper that holds it; Auto picks that paper) with optional vertical exaggeration.

### Urban Analysis Map

Pick a scale (1:500 to 1:5000) and a paper (A4 to A0, landscape or portrait); the frame is the drawing area of that sheet at that scale and load everything in it from Overpass in one query. Four sheets share the frame. Land use: buildings coloured by use from their own tags (`building`, `amenity`, `shop`, `office`, `tourism`); a residential building with shops or cafés mapped inside it becomes "residential with shops"; untagged buildings take the use of the `landuse` area around them, else stay "not tagged"; counts and footprint share per use. Transport: streets drawn by OSM road class (the usual proxy for traffic) with km per class in the frame, rail, tram and metro lines, and stops by mode (bus, dolmuş, tram, metro, rail, ferry; duplicates of the same stop within 40 m merged). Open space: parks, playgrounds, woods, cemeteries, beaches, squares and water with their area inside the frame, and mapped trees. Landmarks: named historic, listed (`heritage`), museum, attraction and tower features, numbered from the top. Three graphic styles: Atlas (muted flat colour on a pale ground, white party walls, one red accent), Riso (three overprinted inks, yellow, blue and pink, with multiply blending and a slight misregistration; mixed uses read as mixed inks) and Ink (black and white hatches and dot screens that photocopy cleanly). Exports: SVG and 300 dpi PNG per sheet, CSV of all counts, and a print of one sheet or all of them at the chosen paper size.

### Isometric Map

A 300 m to 1 km square around the site drawn as an isometric A3 sheet from eight directions, in three styles (Warm, Clay, Ink). One Overpass query brings buildings, building parts, streets, coastline, water, green, squares, trees, city walls, towers and minarets; terrain comes from the Terrain Model engine (see below). The sea is built from `natural=coastline` (land on the left), clipped to the square. Heights: OSM `height`, else `building:levels` × 3.2 m, else a Wikidata landmark height, else type defaults for monuments (minaret 45 m, mosque body scaled to its footprint with a dome on the main part, keep 20 m, defensive tower 14 m, city wall 10 m × 4 m, tomb with a dome), else an estimate: the GHSL built-height layer (GHS-BUILT-H 2018, average building height per 90 m cell, CC BY 4.0, read from its cloud-optimised GeoTIFF with range requests through `assets/lib/ghsl.js`) scaled by footprint size with ±1 floor of jitter, falling back to footprint size alone, or a fixed floor count. A large `historic=castle` area is ground, not a building; walls get crenellations; `roof:shape=pyramidal|cone` and `dome` are drawn. Exports: SVG and PNG (4200 × 2970 px) of the poster, a drawing sheet on any paper (the diorama in the a_tools frame with its legend and notes), and the same scene as a 3D model (OBJ, DXF with 3D faces plus street, green, water and tree layers, and binary STL with a closed base for 3D printing) through `assets/lib/model.js`.

The ground comes from the Terrain Model engine (Mapterhorn: Copernicus GLO-30 or national lidar; AWS Terrain Tiles as the fallback), about 10 m apart, with roofs stripped by an opening, instead of a 12 × 12 grid of 90 m points: hills read as hills. Terrain can be flat, true, exaggerated × 2 or **stepped like a contour model** (plates of 1–50 m, about a dozen over the site, cut with `ATTerrain.plateRegions`, stacked with their walls and alternating tones). Buildings use the shared heights (Wikidata landmarks, GHSL with the position jitter). The Terrain Model's Drawing tab opens the isometric drawing of the same site and size, and the Isometric Map links back for the 3D files.

### Terrain Model

**Layout** (the first tool on the shared layout, light and dark): the setup on the left in four numbered steps (Site, Data, Shape the ground, Your files) with **Build model** fixed at the foot of the panel; once built, a card over the view with **Layers** (the ground layer, contour lines, what is shown), **View** (style, heights), **Analysis** (sun and wind), **Report** and **Export**. The **ground layer** picker groups the 25 maps and 3 imagery textures by category (Terrain, Water, Vegetation, Change, Sun & wind, Imagery); each row's icon is the map's own legend, the chosen row opens to its legend, and rows without data for the site are dimmed. **Viewer**: left-drag orbits around the point under the cursor, Shift+drag or the middle button pans, two fingers pan on a trackpad, the wheel zooms to the cursor, double-click glides to a point; the right button is not used (Opera's mouse gestures). 3D / Axo / Plan / Section, Reset, heights ×1–3 and a compass (click: north up) over the view. In the dark theme the view goes dark; the model keeps its style colours and the downloads stay light.

A 500 m to 5 km square around the site turned into a 3D model in the browser, from open data fetched live (nothing is stored on a server). Sources, all loaded in parallel with a progress card:

- **Elevation**: [Mapterhorn](https://mapterhorn.com) terrain tiles (Terrarium-encoded WebP, best zoom found by probing; Copernicus GLO-30 in most of the world, finer national lidar where available), falling back to the AWS Terrain Tiles (Terrarium PNG). Sampled with bicubic interpolation onto a 201, 401 or 801 node grid.
- **Roads, rail, water, land cover, mapped trees and buildings**: one Overpass query (with mirrors). Multipolygons are assembled from member ways; the sea comes from the coastline.
- **More buildings, and a stand-in when Overpass is busy**: [Overture Maps](https://overturemaps.org) monthly PMTiles, read with range requests (`assets/lib/pmtiles.js`, `assets/lib/overture.js`; newest release found from the public bucket listing). Overture buildings include footprints traced from satellite imagery by Microsoft, Google and others; those whose middle is not inside an OSM building are added. When the OSM query for roads, water and land cover fails, Overture's transportation and base themes (roads, rail, rivers, streams, sea, land use, trees, ESA WorldCover land cover) take its place. The OSM data comes as two smaller queries (buildings, everything else) so one busy server does not lose both.
- **Building heights**: OSM `height` / `building:levels` (or Overture's), else the GHSL built-height layer (as in the Isometric Map), else a default.
- **Vegetation and imagery**: the clearest Sentinel-2 L2A scene of the latest summer and of the latest winter (Element 84 Earth Search STAC, with an S3 listing fallback by MGRS tile), read straight from their cloud-optimised GeoTIFFs with range requests (`assets/lib/cog.js`: TIFF/BigTIFF, deflate, predictor 2). Bands red, green, near-infrared and short-wave infrared (B11, B12; 20 m) give NDVI, NDWI (water), NDMI (moisture), NDBI (built-up) and NBR (burn); the scene classification masks cloud, shadow and snow; the true-colour image drapes the Satellite style, or the EOX Sentinel-2 cloudless 2016 mosaic (CC BY 4.0; later years are non-commercial, so not used). Earth Search scenes flagged `earthsearch:boa_offset_applied` already have the 2022 baseline offset removed, although their `raster:bands` still list −0.1; the reader honours the flag.
- **Land cover**: nine classes on the 10 m grid by rule (`assets/lib/landcover.js`, not a trained model): trees, shrubs/maquis, grass/meadow, fields, wetland, bare ground, paved ground, buildings, water. Mapped OSM/Overture buildings, roads, water, woods and fields come first; then NDVI, NDWI and NDBI, the summer–winter NDVI swing (fields on flat ground swing; trees on slopes keep green), slope and wetness; a 3 × 3 majority filter. Trees that stay green in winter are evergreen (drawn as conifers), those that drop are deciduous. Outlines go into GeoJSON, shapefiles, KMZ, the plan SVG and the 3D files (layer *Land cover*).
- **Change since 2017 and burn scars** (read when the map is first chosen): the clearest summer 2017 scene (L2A on Earth Search starts in November 2016) against today's — new building or paving, vegetation lost or gained, water gained or lost; and dNBR between a summer scene 10–26 months earlier and today (USGS severity classes).
- **Water history**: JRC Global Surface Water occurrence 1984–2021.
- **Sea floor**: EMODnet Bathymetry DTM (~115 m, European seas, CC BY 4.0) through its WCS, tried first; else the AWS Terrain Tiles at zoom 10, which carry ETOPO1 bathymetry (finer zooms set the sea to 0). The model ground (contours, laser plates, STL, 3D files) gets the sea floor, never above −0.5 m and deepening at least 1:40 off the shore; a pale sea surface sits at 0 m. Slope, flood and sea level analyses keep the sea at 0 m.
- **Place names**: Wikidata items in the square that are listed (P1435) or are castles, mosques, churches, towers, museums and the like (SPARQL, CC0), then Overture places (landmarks, culture, parks, civic buildings); 18–24 labels, spaced out. In 3D, the plan SVG, GeoJSON, KMZ and the 3D files.
- **ESA WorldCover 2021** (CC BY 4.0) as the simplified `land_cover` polygons of Overture's base theme (the WorldCover COGs on AWS send no CORS header): shown as a map and compared with the rule-based land cover (agreement and the main differences in the legend).
- **OpenAerialMap**: a texture option. The newest openly licensed drone or aerial image (CC BY, CC0, ODbL; no NC/ND) covering at least 30% of the square, read from its cloud-optimised GeoTIFF (JPEG tiles, overviews, EPSG:4326, 3857 or UTM) and credited per image.

**Castles, city walls and bridges**: castle and city walls (`barrier=city_wall`, `historic=castle_wall | citywalls`, a castle drawn as a closed `barrier=wall`) stand on the slope as 8–10 m walls (or their `height` / `width` tags) in pieces of at most 8 m, with merlons and a tower wherever the wall turns by more than 30°; mapped defensive towers stand as octagons. Bridges (`bridge=yes`) span straight between where they leave and land on the ground, never dipping into the valley, as 1.2 m decks. In the 3D files they are the layers Buildings::Walls and towers and Bridges. Tested on Kars Kalesi and the bridges over the Kars Çayı. The stand-ins used when OpenStreetMap is busy (OpenFreeMap, Overture) have no walls or bridge flags, so these are then asked from OpenStreetMap in a small query of their own; if that fails too, the status line says they are missing.

The ground is then shaped like a site model: roads get level benches across the slope (a running mean along the centre line), mapped streams get beds that never rise downstream, and each building sits on a pad at the median ground under its footprint. On the natural ground (sea flattened to 0 m) the tool computes:

- slope (Horn), aspect, hillshade
- roughness (TRI, against the ground 10 m around), landform position (TPI against a window a tenth of the site wide, 30–150 m, sorted into Weiss's valley / lower slope / flat / mid-slope / upper slope / ridge classes) and curvature (Laplacian over 10 m)
- hydrology: priority-flood fill, D8 flow accumulation, flow lines above 2 ha, topographic wetness
- flood screening: height above the nearest drainage (HAND), where drainage is mapped water (rivers, lakes, sea) or a flow line draining at least 25 ha (or 1/16 of a large site); ground that drains out of the square first has no value
- catchments: one per stream segment between confluences, per outlet on the edge and per outlet into the sea, small ones merged downstream until each is at least 4% of the land
- sea level rise: land at or below a raised sea and connected to it (flood fill from the sea), for the IPCC AR6 WGI Table 9.9 global means against 1995–2014 (2050 and 2100: SSP1-2.6 median, SSP2-4.5 median, SSP5-8.5 upper likely) or a fixed +1 to +5 m

Sun and wind (`assets/lib/sunwind.js`):

- the sun stands where it is on 21 June, the equinox, 21 December or today at the chosen clock time (UTC+3 in Türkiye, else from the longitude), with a "Play the day" animation from sunrise to sunset; three.js shadows fall from the ground, buildings and trees; the three sun paths are drawn as arcs on a dome over the site, with hour marks
- hours of direct sun and clear-sky solar irradiation (kWh/m² a day; Meinel beam, isotropic diffuse sky, slope and orientation) on a surface model of the ground, roofs and tree crowns (5 m cells up to 1 km, 200 × 200 cells beyond), for 21 June, the equinox, 21 December or an average day of the year; shadows by marching towards the sun past the highest point
- wind: an eight-direction wind rose of last year's hourly ERA5 wind (Open-Meteo archive, only speed and direction) for summer, winter, spring and autumn or the year, and a wind exposure map: for each direction the steepest upwind horizon within 150–400 m (Winstral's Sx), sheltered cells slowing to about a third, crests gaining up to 20%, weighted by frequency × speed². A rule of thumb, not CFD, and the legend says so.

These maps go into the "Map shown .tif" GeoTIFF (values: hours, kWh/m², speed ratio), the plan SVG (as the analysis map, with the sun path diagram and the wind rose in the title block) and the 3D files (class outlines on *Analysis* sub-layers, sun paths on *Sun paths*).

These are shown as maps on the ground with legends and summarised in a site report (relief, slope classes, aspect shares, low ground near water, catchments or land lost to the sea by 2100; green and sealed shares from the land cover, evergreen share, new building since 2017 once read, deepest sea floor, landmarks with their own height, prevailing wind). The analysis colours follow the style: as drawn in Atlas and Satellite, half way to a warm grey in Clay, greys by lightness in Ink.

Landmarks: a building with no height of its own that holds a Wikidata item takes the item's height (P2048), else a rule for its kind (castles 14 m, clock towers 18 m, towers 20 m, mosques and churches from the span of the hall, tombs and baths 7 m); OSM and Overture landmarks keep the type defaults of `fabric.js` (minarets 45 m, castles 20 m, mosques by area). The height source goes into the GeoJSON and the building name into the 3D files.

Large sites: a 5 km square around Çanakkale (6 500 buildings, 36 000 trees) builds in about a minute; its `.3dm` is about 35 MB and takes 17 s to write; the browser holds about 350 MB. Above 30 000 trees the trees placed by rule are thinned evenly in the downloads (mapped trees stay). The sun maps take about 16 s at 5 km.

Trees: mapped trees and rows from OSM, woods, orchards, parks and scrub filled at their typical spacing, plus trees and shrubs of the satellite land cover where nothing is mapped (seeded, so a rebuild is the same); conifer or broadleaf shapes follow the winter scene. With a tree height proxy set (`netlify/`, see `netlify/README.md`; `chmProxy` in `assets/atools.js` or `?chm=<address>` once per browser), trees take their measured heights from the Meta / WRI Global Canopy Height v2 (1 m, CC BY 4.0; `assets/lib/canopy.js`), rule-placed trees on bare ground are dropped and tall canopy with no tree gets one; a *Tree height* map shows the canopy. Without the proxy nothing changes.

View: perspective, axonometric, plan and a moving section (N–S or E–W) with a cut face; four looks (Clay, Atlas, Ink, Satellite) and analysis maps (elevation, slope, aspect, wetness, water history, vegetation, land cover, evergreen and deciduous, moisture, water and built-up indices, change since 2017, burn scars) draped on the ground; vertical exaggeration 1–4×; sun shadows. Built with three.js.

Downloads:
- **3D**: Rhino `.3dm` (rhino3dm.js, metres, layers and sub-layers, trees as block instances; as meshes, or NURBS: the ground as one cubic surface through the elevation grid and buildings, walls and bridges as capped extrusions), DXF R12 (polyface meshes, layers, tree blocks), OBJ, and a closed STL for 3D printing at a chosen scale. Local coordinates or UTM; lines draped or flat; trees as 3D blocks, points, or left out.
- **Drawing**: layered plan SVG (contours with labels, roads, water, buildings, trees, title block), A-size PDF at a true scale, view PNG and a 4096 px plan PNG.
- **GIS**: GeoTIFF elevation, slope and height above water, and of whichever map is shown (float32, EPSG:4326); GeoJSON of all layers; zipped ESRI shapefiles of every layer (WGS 84, UTF-8 attributes; `assets/lib/gisfiles.js`), including flood bands (1, 2, 5 m above water), catchments and sea level rise; Google Earth KMZ with the plan as a ground overlay, buildings extruded to their heights and the analysis outlines; KML outline. The 3D files carry the 2 m flood band, catchments and 2100 sea level rise as closed curves on Analysis layers.
- **Laser** (`assets/lib/laser.js`): contour plates at the chosen scale, sheet thickness and height exaggeration (at most 150), packed onto sheets, in three layers: Cut (red), Score (blue: where the next plate sits, building outlines, street edges or centre lines split where they cross from one plate to the next, your parcel) and Numbers (black, a single-stroke font engraved as lines, so no font is needed on the laser computer). Buildings can also be cut as holes for blocks. Files: SVG, DXF (mm), LightBurn `.lbrn2` (layers Cut, Score, Numbers with placeholder power and speed; numbers and scores run before cuts) and a vector PDF with one page per sheet and pure RGB hairlines for the Trotec and Epilog print drivers. A building block sheet (PDF) cuts every footprint with its number and its height at the scale engraved beside it, numbered from the north-west row by row like the numbers on the plates; a CSV lists number, name, height, height at the scale, sheets needed, base and height source. An exploded 3D preview spreads the plates apart with the buildings on them.

**Project file**: *Save project* writes a small `.atools-terrain` JSON to your computer with the site, size and every setting (data, shaping, look, map, sun and season, downloads, laser), the camera, your parcel and underlay (as a JPEG), and the Sentinel-2 scene IDs, Overture release and wind year of the model. *Open project* puts it all back and builds the model again from the live data, asking Earth Search for the same scenes by ID and Overture for the same release while they are still published. Reference models are not stored; the file says to open them again. Nothing is kept on a server.

**Your files** (`assets/lib/importfiles.js`, read in the browser, never uploaded): a parcel boundary from KML, KMZ (a small ZIP reader in `gisfiles.js`), GeoJSON or DXF (DXF coordinates as degrees, UTM in the site's zone or metres from the site, whichever fits), drawn on the ground, in the plan SVG, the 3D files, GeoJSON, shapefiles, KMZ and scored on the laser plates, with its area in the report; a reference model (`.3dm` through rhino3dm: meshes and the render meshes of polysurfaces and extrusions, in the file's units; `.obj` and `.glb` through the three.js loaders, Y up) placed by east, north, height, turn and scale, moved to the site centre when its coordinates are far off; and an underlay plan (image, or the first page of a PDF through pdf.js 3.11 from cdnjs) on the ground with opacity, centre, width and turn, also in the plan SVG.

Libraries: `assets/lib/terrain.js` (DEM loading, shaping, contours, plates, analysis), `land.js` (OSM parsing, land cover raster, tree placement), `sentinel.js` (scenes, bands, indices, EOX cloudless), `landcover.js` (nine-class land cover, change, burn), `opendata.js` (bathymetry, Wikidata, OpenAerialMap), `sunwind.js` (surface model, sun hours, irradiation, wind rose and exposure), `laser.js` (laser layers, stroke font, SVG, DXF, LightBurn, PDF), `importfiles.js` (boundaries, underlays), `canopy.js` (measured tree heights through the proxy), `cog.js` (COG and GeoTIFF reader: overviews, deflate, JPEG, strips), `pmtiles.js` (PMTiles v3 and vector tile decoding), `overture.js`, `utm.js` (UTM and MGRS), `export3d.js` (3dm, DXF, OBJ, GeoTIFF and laser writers) and `gisfiles.js` (ZIP, shapefile and dBASE writers).

Data credits: Mapterhorn (see its attribution page; Copernicus DEM © DLR/Airbus, ESA), AWS Terrain Tiles (Mapzen, various sources), © OpenStreetMap contributors (ODbL), Overture Maps Foundation (ODbL / CDLA Permissive 2.0; includes Microsoft and Google building footprints), Copernicus Sentinel-2 data (modified), Sentinel-2 cloudless 2016 by EOX IT Services GmbH (CC BY 4.0), EMODnet Bathymetry (CC BY 4.0), ETOPO1 (NOAA NCEI), ESA WorldCover 2021 (CC BY 4.0, via Overture), Wikidata (CC0), OpenAerialMap images (licence per image), ERA5 wind via Open-Meteo (CC BY 4.0), Meta and WRI Global Canopy Height v2 (CC BY 4.0, through the proxy), JRC Global Surface Water (Pekel et al. 2016, © EC JRC/Google), GHSL (EC JRC, CC BY 4.0), sea level projections IPCC AR6 WGI (Fox-Kemper et al. 2021, Table 9.9).

### Programme & Adjacency

An editable space list (area, number, zone) from templates (house, primary school, library, office floor, student housing), net / gross / floor-plate totals, an adjacency matrix (must / near / apart) and a force-laid bubble diagram with circle area proportional to floor area. Draggable; kept in the browser; CSV schedule and SVG diagram export.

**Site picker at full size**: in Terrain Model, Site Sheet and Site Climate the site map opens over the whole drawing area at the start ("Use this place" or the main button folds it back into the panel); every small map in a panel has a ⤢ button to open it full size.

**Walkability population**: residents within 5, 10 and 15 minutes from GHS-POP 2025 (EC JRC, about 90 m cells, read from its cloud-optimised GeoTIFF like the GHSL heights), each cell by the walking time to its middle.

**Wider panel**: drag the right edge of any tool's panel to widen it (300 px up to half the window, remembered; double-click resets).

**Data sources page** (`sources.html`, linked from the top bar of every page): every source in plain words, grouped as maps and buildings, building heights, ground and sea floor, satellite and vegetation, sun, weather and climate, people and heritage; what each gives, where it is read from, its licence and the tools that use it; what happens to your own files; and the sources left out for licence reasons. Every page and every sheet carries © 2026 Utku Coşkuner.

**One sheet language** (`assets/lib/sheet.js`): every printed output is a drafting sheet: a double frame with grid references (1, 2, 3… across, A, B, C… down), register marks, a ruled title block (kicker, title, site and coordinates, legend, notes, sources, scale bar and north point, scale and date cells, the a_t stamp and the sheet number), Inter and JetBrains Mono on warm paper, one accent colour. Any ISO paper from A4 to A0, landscape (title block as a column on the right) or portrait (title strip along the foot, legend in a column). Drawings made to a scale choose the smallest paper that holds them (Auto) or tell you when they would be shrunk. The sheet window (paper, orientation, live preview, Print · PDF, SVG, PNG) is the same in every tool: Urban Analysis Map, Isometric Map, Site Section, Terrain Model (plan), Sun Study (shadows, sun hours, facades), Zoning Envelope, Site Climate, Walkability, Programme (bubble diagram, schedule, adjacency matrix) and the Precedent board. Several drawings on one sheet are laid out in justified rows; tables keep their type size.

**Shared data layer** (`assets/lib/data.js`, loaded on demand by `ATools.overpass`): every OpenStreetMap query goes to Overpass and its mirrors first. When the first server fails, the same area is read in the background from **OpenFreeMap** (OpenStreetMap vector tiles in the OpenMapTiles schema, rebuilt weekly; buildings with heights, roads, water, land cover, parks, points of interest), then from **Overture Maps** if that fails too; whichever answers is used when every mirror is down, and a short message says where the map came from. Tools that draw buildings ask for a merge: Overture adds the footprints OpenStreetMap lacks (Microsoft, Google and Esri footprints traced from imagery). **When OpenStreetMap is busy**, the tools wait and ask its servers again for about 75 seconds before using a stand-in, since the stand-ins lack most of the detail (land use, stops, landmarks); the Urban Analysis Map then draws from the stand-in and says so in a note at the head of its card, keeps asking OpenStreetMap in the background for a few minutes, and when it answers the note offers "Update the sheets" (the sheets do not change by themselves).

**Shared building heights** (`ATFabric.masses` with `ATData.context`): OSM height or levels first; else GHSL (GHS-BUILT-H, the average built height of each ~90 m cell, from satellite data) spread over the footprint, with a ±1 floor jitter tied to the building's position so every tool and source gives the same height; landmarks take their Wikidata height (P2048) or a rule for their kind (castles 14 m, clock towers 18 m, towers 20 m, mosques and churches from the span of the hall, tombs and baths 7 m). Terrain Model, Isometric Map, Site Section, Site Sheet and Sun Study use the same call.

The hub lists the tools in the order of a project: 01 Understand the site (Urban Analysis Map, Site Climate, Walkability), 02 Model the site (Terrain Model, Isometric Map), 03 Test the design (Zoning Envelope, Sun Study, Site Section), 04 Present (Site Analysis Sheet), 05 Brief (Programme & Adjacency, Precedent Finder). The Programme links each template to the Precedent Finder (`?type=library`, `school`, `house`, `office`, `housing`, …), which starts that search.

All tools share `assets/atools.css` and `assets/atools.js`. Calculations used by more than one tool live in `assets/lib/`: `sun.js` (sun position, sun path), `climate.js` (Open-Meteo download, climate summary, charts, design notes) `fabric.js` (OSM buildings, figure-ground drawing, building masses with heights, roof stripping for the elevation model) and `model.js` (3D meshes and OBJ / DXF / STL writers). Also, the site set on the hub (or in any tool) is stored in the browser and reused by the others.

**Shared layout** (`assets/atools.css`, `assets/atools.js`, all pieces in one page: `tests/fixtures/layout.html`): light and dark themes for pages that carry `<html data-themes>` (the system setting until the top bar switch picks one, kept in the browser; prints and sheets stay light), setup steps that take a tick when done (`ATools.stepDone`), switches in a plain two-column grid (`.switches`), folding sections whose shut line sums up what is set inside (`details.fold`, `ATools.foldSummary`), a panel whose main action stays at its foot while the steps scroll (`.panel.staged`, `.action-bar`), a results card with a title, tabs and folds that floats over the view (`.results`, `ATools.resultsCard`), file rows with an add link (`.file-row`), and a tool bar, compass and hint line over the view (`.view-tools`, `.compass`, `.view-hint`). The top bar carries the site with its coordinates and a small theme switch. On it so far: Terrain Model, Urban Analysis Map, Isometric Map and Site Section (setup on the left, the sheets or the section in the view, a card over the view with the counts, drawing options and downloads). The other tools move to it one by one; until then they stay light. Drawing scales are 1, 2 and 5 in every decade (1:1 … 1:50 000, `ATSheet.SCALES`); a drawing that must fit a box takes the first of them that fits (`ATSheet.nice`), so the Urban Map atlas reads 1:5000, not 1:4230.

Each tool is a single static HTML file with no build step. Regression checks live in `tests/` (see `tests/README.md`) and run on every push. Open it in a browser or serve the repo with any static host.

Data: map tiles © OpenStreetMap contributors (openstreetmap.org standard tiles, greyed in CSS); buildings via the Overpass API; place search via Nominatim. Neighbour heights come from OSM `height` / `building:levels` tags and are often missing, so the tool falls back to an editable default.

## Pilot settings

`assets/atools.js` has a small `CONFIG` block at the top:

- `feedbackKey`: a [Web3Forms](https://web3forms.com) access key. Feedback from the **Feedback** button arrives by e-mail. Left empty, the button opens a prefilled GitHub issue instead.
- `goatcounter`: a [GoatCounter](https://www.goatcounter.com) site code for a cookie-free visit and download counter. Left empty, nothing is counted.

Both keys are public by design: they can only send, not read.
