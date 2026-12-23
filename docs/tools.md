[← README](../README.md)

# The tools

### Sun Study

One page for the three sun tools (the old addresses open the matching tab): your building, drawn or picked from the map, its height and the neighbouring buildings within 300 m are loaded once with the shared heights; a height set by hand on a neighbour counts in every tab.

#### Shadows (was Sun & Shadow Study)


Pick a site on the map, draw a building footprint, set its height, and see:

- shadows of the building and its neighbours (from OpenStreetMap) for any date and time
- a 9:00 / 12:00 / 15:00 overlay and a day animation
- sun altitude, azimuth, sunrise, sunset, shadow length
- a sun path diagram (21 Dec, equinox, 21 Jun), exportable as SVG
- a printable sheet (browser print → Save as PDF)

### Climate

One year of hourly ERA5 weather (Open-Meteo) for the site: monthly temperature band with comfort zone, comfort hours, wind rose by season, hourly temperature heatmap, rain and solar radiation, and rule-based design notes. Climate to 2050 (on demand, a heavy request for the weather server): daily values for 2005–2014 and 2041–2050 from the CMIP6 HighResMIP model EC-Earth3P-HR (high emissions) through Open-Meteo's climate API: annual mean temperature, days over 30 °C, and the change between the two decades. Weather answers are kept for the browser session, so a second press does not spend the server's quota. Air quality: the last three months of PM2.5, PM10, NO₂ and ozone from CAMS (Open-Meteo) as daily means against the WHO 2021 guidelines. Ground hazards (`assets/lib/hazards.js`): earthquakes of magnitude 4.5+ within 150 km since 1900 (USGS catalogue) and active faults within 150 km (GEM Global Active Faults, CC BY-SA 4.0), on a map with the nearest fault, its slip type and rate.

### Zoning

Plot size, setbacks, site coverage, FAR, height limit and floor heights in; buildable footprint, floors, floor area, governing rule, plan and massing out. Türkiye mode uses TAKS / KAKS (emsal) / Hmax terms. Pre-check only.

**Real parcel** (`assets/lib/parcel.js`): open the plot as KML, KMZ, GeoJSON or DXF (in Türkiye, download it from parselsorgu.tkgm.gov.tr by ada / parsel; the tool does not query TKGM itself), or tap its corners on the map. The street edge (longest by default, or chosen) takes the front setback, the edges facing away from it the rear one, the rest the side one; the buildable area is traced from a distance field, so concave plots work too, and site coverage shrinks it evenly. "Load the terrain and the buildings around" puts the envelope on the real ground (terrain engine) among its neighbours (shared data layer and heights), with the most the setbacks and height limit allow dashed. The parcel is shared: the Site Model draws and exports it, the Site Section marks where the line crosses it.

### Figure-Ground

Now a sheet of the Urban Analysis (the old address opens it): black on white, inverse, or context (buildings in grey, the site's block in the accent colour), with road centrelines, water, parks and green and the site ring as options, and a 300 dpi PNG of any sheet.

### Walkability

The OSM footpath and street network within a 15-minute walk, coloured by 5 / 10 / 15 minute bands (in-browser Dijkstra), with daily-need places (food, grocery, schools, health, transit, parks) counted per band and a 15-minute neighbourhood score.

### Site Board

A board composer. Pick the site and the paper, press Make sheet: the figure-ground, 3D context, sun path, wind rose, temperature, rain and sun and key figures are drawn, the design notes go into the title block. Any sheet window in the other tools (and the Urban Analysis and the Site Model plan) has “+ Site board”, which keeps that drawing in the browser (IndexedDB); kept drawings are listed with the built-in panels, each can be switched off, moved up or down, or removed, and the board is laid out on the chosen paper as one drawing sheet (Print · PDF, SVG, PNG).

### 3D Context

Now part of the Site Model (the old address opens it): buildings and ground as OBJ, DXF, STL or Rhino from 250 m to 5 km, with the default height for buildings with none and the height per floor as settings.

### Precedents

Searches Wikidata (SPARQL at query.wikidata.org) for buildings by architect (P84), building type (P31, one subclass level), style (P149), country (P17), inception year (P571) and distance from the site (`wikibase:around` on P625). By default only items with a photo (P18) and a known architect. A chosen building type takes all its subclasses (P279*), and two more filters keep award winners (P166) or listed heritage (P1435). The best known 300 (by sitelink count) come back as cards with Commons thumbnails, a map view and a detail view with the English Wikipedia summary and the photo's author and licence from the Commons API. Starred items form a board kept in the browser, printed as one drawing sheet (up to 12, photos fetched from Commons so SVG and PNG keep them, each photo credited) or exported as CSV. Architect, style and country fields use `wbsearchentities` suggestions.

### Site Section

Draw a line A–B (up to 1 km) on the map. Terrain: the Site Model's engine (Mapterhorn or AWS terrain tiles, 30 m or finer, one sample every 4 m), falling back to Copernicus DEM (90 m) via the Open-Meteo elevation API. Buildings and streets: Overpass around the line. Buildings the line crosses are cut (even-odd intervals of the line against each footprint, holes included) and drawn in black; buildings on the chosen side within a set depth are projected onto the section plane and drawn as a lighter elevation, far to near, standing on the ground level at their own centre. Streets crossed are marked with their width (`width` tag, else lanes or a default per road class). For the widest street crossed, W is the distance between the first cut buildings either side and H their mean height. Spot levels every 5–250 m and at building bases. Exports: SVG, DXF (R12 polylines and text in metres, x from A, y above sea level) and a drawing sheet at a true scale (1:100 to 1:5000, each listed with the smallest paper that holds it; Auto picks that paper) with optional vertical exaggeration.

### Urban Analysis

Pick a scale (1:500 to 1:5000) and a paper (A4 to A0, landscape or portrait); the frame is the drawing area of that sheet at that scale and load everything in it from Overpass in one query. Four sheets share the frame. Land use: buildings coloured by use from their own tags (`building`, `amenity`, `shop`, `office`, `tourism`); a residential building with shops or cafés mapped inside it becomes "residential with shops"; untagged buildings take the use of the `landuse` area around them, else stay "not tagged"; counts and footprint share per use. Transport: streets drawn by OSM road class (the usual proxy for traffic) with km per class in the frame, rail, tram and metro lines, and stops by mode (bus, dolmuş, tram, metro, rail, ferry; duplicates of the same stop within 40 m merged). Open space: parks, playgrounds, woods, cemeteries, beaches, squares and water with their area inside the frame, and mapped trees. Landmarks: named historic, listed (`heritage`), museum, attraction and tower features, numbered from the top. Three graphic styles: Atlas (muted flat colour on a pale ground, white party walls, one red accent), Riso (three overprinted inks, yellow, blue and pink, with multiply blending and a slight misregistration; mixed uses read as mixed inks) and Ink (black and white hatches and dot screens that photocopy cleanly). Exports: SVG and 300 dpi PNG per sheet, CSV of all counts, and a print of one sheet or all of them at the chosen paper size.

### Isometric

A 300 m to 1 km square around the site drawn as an isometric A3 sheet from eight directions, in three styles (Warm, Clay, Ink). One Overpass query brings buildings, building parts, streets, coastline, water, green, squares, trees, city walls, towers and minarets; terrain comes from the Site Model engine (see below). The sea is built from `natural=coastline` (land on the left), clipped to the square. Heights: OSM `height`, else `building:levels` × 3.2 m, else a Wikidata landmark height, else type defaults for monuments (minaret 45 m, mosque body scaled to its footprint with a dome on the main part, keep 20 m, defensive tower 14 m, city wall 10 m × 4 m, tomb with a dome), else an estimate: the GHSL built-height layer (GHS-BUILT-H 2018, average building height per 90 m cell, CC BY 4.0, read from its cloud-optimised GeoTIFF with range requests through `assets/lib/ghsl.js`) scaled by footprint size with ±1 floor of jitter and kept inside the height band of its 10 m GHS-BUILT-C class (or that band alone), falling back to footprint size alone, or a fixed floor count. A large `historic=castle` area is ground, not a building; walls get crenellations; `roof:shape=pyramidal|cone` and `dome` are drawn. Exports: SVG and PNG (4200 × 2970 px) of the poster, a drawing sheet on any paper (the diorama in the a_tools frame with its legend and notes), and the same scene as a 3D model (OBJ, DXF with 3D faces plus street, green, water and tree layers, and binary STL with a closed base for 3D printing) through `assets/lib/model.js`.

The ground comes from the Site Model engine (Mapterhorn: Copernicus GLO-30 or national lidar; AWS Terrain Tiles as the fallback), about 10 m apart, with roofs stripped by an opening, instead of a 12 × 12 grid of 90 m points: hills read as hills. Terrain can be flat, true, exaggerated × 2 or **stepped like a contour model** (plates of 1–50 m, about a dozen over the site, cut with `ATTerrain.plateRegions`, stacked with their walls and alternating tones). Buildings use the shared heights (Wikidata landmarks, GHSL with the position jitter). The Site Model's Drawing tab opens the isometric drawing of the same site and size, and the Isometric links back for the 3D files.

### Programme

An editable space list (area, number, zone) from templates (house, primary school, library, office floor, student housing), net / gross / floor-plate totals, an adjacency matrix (must / near / apart) and a force-laid bubble diagram with circle area proportional to floor area. Draggable; kept in the browser; CSV schedule and SVG diagram export.
