[← README](../README.md)

# The tools

### Sun Study

Now the *Sun* drawing of the Site Model (this address and the older Sun & Shadow, Sun Hours and Facade Sun open it): the sun before and after your own building.

### Climate and hazards

Hourly ERA5 weather (Open-Meteo) for the site: the average of the last ten whole years when first opened (`ATClimate.fetchYears`, one request of about 4 MB, kept in the page), or any one of the last eleven years (`fetchYear`). Rain, sun and degree days are per year; the hourly chart shows the mean of every hour of the calendar; a note gives the coldest, warmest, driest and wettest year and the hottest and coldest hour. The key figures stand at the top in two groups, Weather and Hazards and air; each hazard figure (strongest earthquake, nearest active fault, worst pollutant, days over 30 °C) leads to its card. Cards: monthly temperature band with comfort zone, comfort hours, wind rose by season, hourly temperature heatmap, rain and solar radiation, and rule-based design notes. Climate to 2050 (on demand, a heavy request for the weather server): daily values for 2005–2014 and 2041–2050 from the CMIP6 HighResMIP model EC-Earth3P-HR (high emissions) through Open-Meteo's climate API: annual mean temperature, days over 30 °C, and the change between the two decades. Weather answers are kept for the browser session, so a second press does not spend the server's quota. Air quality: the last three months of PM2.5, PM10, NO₂ and ozone from CAMS (Open-Meteo) as daily means against the WHO 2021 guidelines. Ground hazards (`assets/lib/hazards.js`): earthquakes of magnitude 4.5+ within 150 km since 1900 (USGS catalogue) and active faults within 150 km (GEM Global Active Faults, CC BY-SA 4.0), on a map with the nearest fault, its slip type and rate.

### Zoning

Plot size, setbacks, site coverage, FAR, height limit and floor heights in; buildable footprint, floors, floor area, governing rule, plan and massing out. Türkiye mode uses TAKS / KAKS (emsal) / Hmax terms. Pre-check only.

**Real parcel** (`assets/lib/parcel.js`): open the plot as KML, KMZ, GeoJSON or DXF (in Türkiye, download it from parselsorgu.tkgm.gov.tr by ada / parsel; the tool does not query TKGM itself), or tap its corners on the map. The street edge (longest by default, or chosen) takes the front setback, the edges facing away from it the rear one, the rest the side one; the buildable area is traced from a distance field, so concave plots work too, and site coverage shrinks it evenly. "Load the terrain and the buildings around" puts the envelope on the real ground (terrain engine) among its neighbours (shared data layer and heights), with the most the setbacks and height limit allow dashed. The parcel is shared: the Site Model draws and exports it. “Open this mass in the Site Model” carries the outline, the height and the floors there.

### Figure-Ground

Now a sheet of the Urban Analysis (the old address opens it): black on white, inverse, or context (buildings in grey, the site's block in the accent colour), with road centrelines, water, parks and green and the site ring as options, and a 300 dpi PNG of any sheet.

### Walkability

Now the Walking sheet of the Urban Analysis (the old address opens it).

### Site Board

A board composer: it draws no plan of its own. "Make sheet" opens the Urban Analysis out of sight at the place (an iframe, `#maps`) and asks it for sheets with a message (`{ ask: 'sheets', kinds }`; the answer is at the end of `tools/urban-map/tool.js`: the map without its frame, its signs, the sources, a few figures of the area). Land use and figure-ground are on at first; transport, open space, landmarks and density can be ticked and come without a new download. The area is the shared one (`ATools.getArea`), 500 m when none was chosen. With them stand the sun path, the wind rose, temperature, rain and sun (the average of ten years, or one year) and the key figures; the design notes go into the title block.

Drawings from the other tools are kept in the browser (IndexedDB): the plan, the section and the sun drawing of the Site Model ("Add" under Drawings), the sheets of the Urban Analysis, and “+ Site board” in any sheet window. They are listed with the built-in panels; each can be switched off, moved or removed, and one made more than 1 km away says "another place". The maps and drawings take the upper part of the sheet and the charts a band under them. A drawing that says its scale (1:2000) is drawn at the next round scale that fits (`ATSheet.panels`, `scale` and `mm`), so that it can be measured on the print, with a scale bar. Output: Print · PDF, SVG, PNG.

### 3D Context

Now part of the Site Model (the old address opens it): buildings and ground as OBJ, DXF, STL or Rhino from 250 m to 5 km, with the default height for buildings with none and the height per floor as settings.

### Precedents

Buildings worth a look around the site, up to 500 m, 1, 2 or 5 km away, the nearest first. They are sorted by what makes them interesting: a known architect (Wikidata P84, or `architect` in OpenStreetMap), an award or a competition (P166; an event P793 that is an architectural design competition; or a Wikipedia article about the building that names one), a listing (P1435, or `heritage` in OpenStreetMap), history (a historic class, a year up to 1945, or `historic` in OpenStreetMap without memorials and plaques), and other buildings, which are switched off at first. Each kind has a colour on the map and a switch in the results. The search starts by itself when the site or the distance changes. The map shows the site and the distance and moves only when one of these changes.

"Whole world" searches Wikidata by architect, building type (P31 with all subclasses), style (P149), country (P17), period and award or listing; the best known 300 (by sitelink count) come as a list. It needs at least one filter.

How it reads: the facts and the English names of everything within the distance come in two questions (`wikibase:around`, with the order of the joins fixed, because the server does not finish in a minute otherwise), then the classes above their types, then the names of architects, listings and types. A name that is missing in English is written in the language of the country. Usually 4 to 12 seconds; the centre of Paris or Barcelona about 30. OpenStreetMap and Wikipedia are added after the first results are shown, and a message says when one of them did not answer. Wikidata writes the founding of an institution and the year of its building in the same field: a year from before the architect was fifteen is shown as "first dated". Few countries have their lists of protected buildings on Wikidata, so a missing listing is written as "no record in open data", never as "not listed".

The detail view has the Wikipedia summary and the author and licence of the photo from the Commons API. Starred items form a board kept in the browser, printed as one drawing sheet (up to 12, photos fetched from Commons so SVG and PNG keep them, each photo credited) or exported as CSV. The parts: `data.js` (the questions and the list), `tool.js` (the page).

### Site Section

Now the *Section* drawing of the Site Model (the old address opens it), along any line drawn on the model.

### Urban Analysis

The place chosen in another tool is taken over; the area around it is a square, a circle, a rectangle or a polygon, with the rules of the Site Model (a side or a diameter from 50 m to 5 km, at most 25 km²). Everything is loaded from Overpass in one query for the whole paper: the numbers count what is inside the line of the area, the sheet also shows what is around it under a pale veil. The scale is the largest one that holds the area on the paper (A4 to A0), until another is chosen; a scale or a paper that shows more than is loaded loads it first. A large area gets only a narrow edge around it, so that no more than about 25 km² is asked for.

Eight sheets. Land use: buildings by use from their own tags (`building`, `amenity`, `shop`, `office`, `tourism`); a residential building with shops or cafés mapped inside it becomes "residential with shops"; untagged buildings take the use of the `landuse` area around them. Transport: streets by OSM class with km per class, rail, tram and metro lines, stops by mode (duplicates within 40 m merged), street names, and the share of floor area within 400 m of a stop. Open space: parks, woods, playgrounds, cemeteries, squares, water and trees, green space per resident (GHS-POP) and the share of floor area within 300 m of a public green space of 0.5 ha or more. Both distances are straight lines; stops and green spaces up to 400 m outside the sheet count. Landmarks: up to 30 named historic, listed, public and religious buildings, squares and parks, numbered from the top. Density: floors (from OpenStreetMap, else estimated from GHS-BUILT-H, then with a grey edge), floor area ratio, ground cover, residents per hectare. Figure-ground: black on white, inverse, or context. Atlas: the six maps on one sheet at a round scale, each with its main figures.

Walking distance (`walk.js`, loaded when its tab is opened, because it reaches further than the area; it has its own round scale): the streets and paths people may walk on become a network, in pieces of 40 m at most, and the shortest walk from the middle of the area is measured along it (Dijkstra). The start is the nearest point of a network that leads somewhere, not a path of a closed courtyard. By minutes: 5, 10 and 15 at 3.6, 4.8 or 6 km/h on flat ground. The slope is counted with the walking speed of Tobler (1993), as the mean of the way there and the way back, on the bare ground of the terrain engine (national lidar, GEM-15 or GEDTM30); stairs take at least twice as long as flat ground. The sheet says how many km of streets are lost to the slope. By distance, for a site in Türkiye: 500, 1,000 and 2,500 m, the approximate walking distances of the planning regulation (Mekânsal Planlar Yapım Yönetmeliği, article 12) for nurseries, primary schools, playgrounds and family health centres, middle schools, and high schools; the level of a school comes from `isced:level` or its name, and schools without either are counted in a note. The walk to a park or a school goes to its nearest edge. Residents: each cell of GHS-POP 2025 by the walk to its middle. Streets from the stand-in maps have no shared points at junctions: points within 2.5 m are joined, and an end within 6 m of another street is joined to it. The sheet gives numbers and no verdict.

Growth over the years (`growth.js`, loaded when its tab is opened; 6 × 6 km around the middle, more for a larger area, at its own round scale): World Settlement Footprint Evolution (DLR, CC BY 4.0) gives for squares of about 30 m the year, 1985 to 2015, in which a satellite first saw a settlement. The map service answers with a picture, one colour per year (`GROW_C`; compared with the original file, every colour is one year); the nearest colour is taken, and a picture with other colours is refused. The map shows four groups of years as outlines (`outlines`), with the main streets, railways and water of OpenStreetMap (without them when OpenStreetMap does not answer). The panel gives the km² of each group and the settled part of the area; the CSV has every year. The sheet says that the years are not building ages and that the data ends in 2015. Why not GHS-BUILT-S, which has 1975 to 2030: it shows cities before they were founded (Almere, begun in 1976, is there in 1975) and puts too little change into new districts.

Three styles: Atlas (the white drawing of the Site Model's plans: white ground and buildings, thin dark lines, very little colour), Riso (yellow, blue and pink printed over each other) and Ink (black and white with hatches). Exports: print or PDF of one sheet or all, SVG with named layers, 300 dpi PNG, the numbers as CSV, the sorted map as GeoJSON. The parts: `base.js` (the paper), `area.js`, `data.js`, `numbers.js`, `walk.js`, `growth.js`, `draw.js`, `tool.js` (the page).

### Programme

Taken off the hub in December 2026. The page stays at its address for a while, for people whose list is kept in their browser, and says so; after that it will be deleted.

An editable space list (area, number, zone) from templates (house, primary school, library, office floor, student housing), net / gross / floor-plate totals, an adjacency matrix (must / near / apart) and a force-laid bubble diagram with circle area proportional to floor area. Draggable; kept in the browser; CSV schedule and SVG diagram export.
