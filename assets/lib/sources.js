// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools data source registry: every outside address the tools read from, in one list.
// Read by the nightly check (tests/sources-check.js, .github/workflows/sources.yml), which asks each one from the site's
// origin, as a browser would, and opens an issue when one stops answering or stops sending CORS headers.
// sources.html (plain words) and docs/data-sources.md (this list as a table) are written by hand and follow it: change them together.
//
// Entry: { id, name, licence, credit, tools: [...], probe: { url, tile, range, post, cors }, group, known }
// - credit: the line to print where the source is used (when it asks for one).
// - probe.url: a small request that shows the source works. {lat} {lng} are the test site (Kadıköy), {z}/{x}/{y} its
//   tile at probe.tile, {today} today's date.
// - probe.range: ask for the first kilobyte (cloud-optimised files); 206 or 200 both count.
// - probe.cors: false for files a page loads as <script> or <link> (no CORS needed); otherwise the answer must carry
//   Access-Control-Allow-Origin for the site.
// - group: mirrors of one service; the group fails only when every member fails.
// - nightly: false leaves the entry out of the nightly check (--only still asks it).
// - known: a problem already known and written down; the check lists it but does not fail on it. Remove it once fixed
//   (the check says so when the source answers properly again).
(function () {
const S = [
  // ---------- Maps and buildings ----------
  { id: 'overpass-fr', group: 'overpass', name: 'Overpass API (overpass.openstreetmap.fr)', licence: 'ODbL', tools: ['site-model', 'urban-map', 'zoning', 'precedents'],
    probe: { url: 'https://overpass.openstreetmap.fr/api/interpreter', post: '[out:json][timeout:20];node(40.985,29.024,40.99,29.03)[amenity];out 1;' } },
  { id: 'overpass-de', group: 'overpass', name: 'Overpass API (overpass-api.de)', licence: 'ODbL', tools: ['site-model', 'urban-map', 'zoning', 'precedents'],
    probe: { url: 'https://overpass-api.de/api/interpreter', post: '[out:json][timeout:20];node(40.985,29.024,40.99,29.03)[amenity];out 1;' } },
  { id: 'overpass-vk', group: 'overpass', name: 'Overpass API (maps.mail.ru)', licence: 'ODbL', tools: ['site-model', 'urban-map', 'zoning', 'precedents'],
    probe: { url: 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', post: '[out:json][timeout:20];node(40.985,29.024,40.99,29.03)[amenity];out 1;' } },
  { id: 'openfreemap', name: 'OpenFreeMap', licence: 'ODbL', tools: ['site-model', 'urban-map', 'zoning'],
    probe: { url: 'https://tiles.openfreemap.org/planet' } },
  { id: 'overture', name: 'Overture Maps (PMTiles bucket)', licence: 'ODbL · CDLA Permissive 2.0', tools: ['site-model', 'urban-map', 'zoning'],
    probe: { url: 'https://overturemaps-extras-us-west-2.s3.amazonaws.com/?list-type=2&prefix=tiles/&delimiter=/' } },
  { id: 'nominatim', name: 'Nominatim (place search)', licence: 'ODbL', tools: ['all'],
    probe: { url: 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=Kad%C4%B1k%C3%B6y' } },
  { id: 'photon', name: 'Photon (place suggestions and search stand-in, komoot)', licence: 'ODbL', credit: 'Place search by Photon (komoot), © OpenStreetMap contributors', tools: ['all'],
    probe: { url: 'https://photon.komoot.io/api/?limit=1&q=Kad%C4%B1k%C3%B6y' } },
  { id: 'osm-tiles', name: 'OpenStreetMap standard tiles', licence: 'ODbL · OSMF tile policy', tools: ['all'],
    probe: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tile: 12, cors: false } },

  // ---------- National data (assets/lib/opendata.js adapters, only where the site lies in the country) ----------
  { id: '3dbag', name: '3DBAG API (Netherlands, LoD 2.2 buildings)', licence: 'CC BY 4.0', tools: ['site-model'],
    credit: '3DBAG by the 3D geoinformation group, TU Delft, and 3DGI (CC BY 4.0), from BAG and AHN',
    probe: { url: 'https://api.3dbag.nl/collections/pand/items?bbox=84600,447000,84650,447050&limit=1' } },
  { id: '3dmr', name: '3D Model Repository (3dmr.eu, ready-made models of single buildings)', licence: 'CC0 or CC BY 4.0, by model', tools: ['site-model'],
    credit: 'Ready-made 3D models: title and author of each one, 3dmr.eu (CC0 or CC BY 4.0)',
    probe: { url: 'https://3dmr.eu/api/info/56' } },
  { id: 'tkgm', name: 'TKGM parcel query (Türkiye)', licence: 'public query, no open licence stated; one parcel on request', tools: ['site-model'],
    credit: 'Parcel: TKGM parcel query (Tapu ve Kadastro Genel Müdürlüğü)',
    probe: { url: 'https://cbsapi.tkgm.gov.tr/megsiswebapi.v3/api/parsel/{lat}/{lng}/' },
    nightly: false },   // a few queries a day per connection: the shared check server is refused (403)

  // ---------- Building heights and people ----------
  { id: 'ghsl-h', name: 'GHSL GHS-BUILT-H', licence: 'CC BY 4.0', tools: ['site-model', 'urban-map', 'zoning'],
    credit: 'GHS-BUILT-H R2023A, European Commission JRC (CC BY 4.0)',
    probe: { url: 'https://jrc-ghsl.s3.amazonaws.com/ghs-built-h-anbh/r2023a/4326/3asec/2018/GHS_BUILT_H_ANBH_E2018_GLOBE_R2023A_4326_3ss_V1_0.tif', range: true } },
  { id: 'ghsl-c', name: 'GHSL GHS-BUILT-C (10 m height bands and use)', licence: 'CC BY 4.0', tools: ['site-model', 'zoning'],
    credit: 'GHS-BUILT-C R2023A, European Commission JRC (CC BY 4.0)',
    probe: { url: 'https://jrc-ghsl.s3.amazonaws.com/ghs-built-c-msz/r2023a/54009/10m/2018/GHS_BUILT_C_MSZ_E2018_GLOBE_R2023A_54009_10_V1_0.tif', range: true } },
  { id: 'ghsl-s', name: 'GHSL GHS-BUILT-S (10 m built-up surface, to check the building outlines)', licence: 'CC BY 4.0', tools: ['site-model'],
    credit: 'GHS-BUILT-S R2023A (2018), European Commission JRC (CC BY 4.0)',
    probe: { url: 'https://jrc-ghsl.s3.amazonaws.com/ghs-built-s/r2023a/54009/10m/2018/GHS_BUILT_S_E2018_GLOBE_R2023A_54009_10_V1_0.tif', range: true } },
  { id: 'ghsl-pop', name: 'GHSL GHS-POP', licence: 'CC BY 4.0', tools: ['site-model', 'urban-map'], credit: 'GHS-POP R2023A (2025), European Commission JRC (CC BY 4.0)',
    probe: { url: 'https://jrc-ghsl.s3.amazonaws.com/ghs-pop/r2023a/4326/3asec/2025/GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0.tif', range: true } },
  { id: 'wsf-evo', name: 'World Settlement Footprint Evolution (DLR)', licence: 'CC BY 4.0', tools: ['urban-map'], credit: 'World Settlement Footprint Evolution 1985–2015, DLR (CC BY 4.0)',
    probe: { url: 'https://geoservice.dlr.de/eoc/land/wms?service=WMS&version=1.1.1&request=GetMap&layers=WSF_Evolution&styles=&srs=EPSG:4326&format=image/png&width=8&height=8&bbox=29.02,40.98,29.03,40.99' } },
  { id: 'wikidata-sparql', name: 'Wikidata Query Service', licence: 'CC0', tools: ['precedents', 'site-model', 'zoning'],
    probe: { url: 'https://query.wikidata.org/sparql?format=json&query=ASK%7B%7D' } },
  { id: 'wikidata-geosearch', name: 'Wikidata API (items near a point, and the entity API)', licence: 'CC0', tools: ['site-model', 'zoning'],
    probe: { url: 'https://www.wikidata.org/w/api.php?action=query&list=geosearch&gscoord=42.0247%7C35.1508&gsradius=500&gslimit=5&format=json&origin=*' } },
  { id: 'wikidata-api', name: 'Wikidata API (search suggestions)', licence: 'CC0', tools: ['precedents'],
    probe: { url: 'https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Sinan&language=en&limit=1&format=json&origin=*' } },
  { id: 'commons-api', name: 'Wikimedia Commons API', licence: 'per file', tools: ['precedents'],
    probe: { url: 'https://commons.wikimedia.org/w/api.php?action=query&meta=siteinfo&format=json&origin=*' } },
  { id: 'wikipedia-summary', name: 'Wikipedia page summaries', licence: 'CC BY-SA', tools: ['precedents'],
    probe: { url: 'https://en.wikipedia.org/api/rest_v1/page/summary/S%C3%BCleymaniye_Mosque' } },
  { id: 'wikipedia-search', name: 'Wikipedia search near a place (articles that name an architectural competition)', licence: 'CC BY-SA', tools: ['precedents'],
    probe: { url: 'https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=nearcoord%3A5km%2C39.925%2C32.837%20%22architectural%20competition%22&srlimit=1&format=json&origin=*' } },

  // ---------- Ground and sea floor ----------
  { id: 'mapterhorn', name: 'Mapterhorn terrain tiles', licence: 'open, per source', tools: ['site-model', 'urban-map', 'zoning'],
    probe: { url: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp', tile: 12 } },
  { id: 'aws-terrain', name: 'AWS Terrain Tiles', licence: 'open, per source (Mapzen)', tools: ['site-model', 'urban-map', 'zoning'],
    probe: { url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', tile: 12 } },
  { id: 'gem15', name: 'GEM-15 bare-ground model (15 m)', licence: 'CC BY 4.0', tools: ['site-model', 'urban-map'],
    credit: 'GEM-15 DTM, CC BY 4.0. This dataset is produced by Google',
    probe: { url: 'https://storage.googleapis.com/climate-and-sustainability/gem-15_v1.1.0/p40_p20/w29s40/dtm/zall/mosaic.tif', range: true } },
  { id: 'gedtm30', name: 'GEDTM30 v1.2 bare-ground model (30 m, OpenGeoHub)', licence: 'CC BY 4.0', tools: ['site-model', 'urban-map'],
    credit: 'GEDTM30 v1.2, OpenGeoHub (CC BY 4.0)',
    probe: { url: 'https://s3.opengeohub.org/global/dtm/v1.2/gedtm_rf_m_30m_s_20060101_20151231_go_epsg.4326.3855_v1.2.tif', range: true } },
  { id: 'emodnet', name: 'EMODnet Bathymetry WCS', licence: 'CC BY 4.0', tools: ['site-model'],
    probe: { url: 'https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean&format=image/tiff&subset=Lat(40.98,40.99)&subset=Long(29.02,29.03)' } },

  // ---------- Satellite and vegetation ----------
  { id: 'earth-search', name: 'Earth Search STAC (Sentinel-2)', licence: 'Copernicus, free and open', tools: ['site-model'],
    probe: { url: 'https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a' } },
  { id: 'sentinel-cogs', name: 'Sentinel-2 COG bucket', licence: 'Copernicus, free and open', tools: ['site-model'],
    probe: { url: 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/?list-type=2&prefix=sentinel-s2-l2a-cogs/35/T/&max-keys=1' } },
  { id: 'satlas-sr', name: 'Satlas super-resolution 2023 (Allen Institute for AI)', licence: 'ODC-By 1.0', tools: ['site-model'],
    credit: 'Satlas super-resolution 2023, Allen Institute for AI (ODC-By), AI-sharpened from Copernicus Sentinel-2',
    probe: { url: 'https://se-tile-api.allen.ai/mosaic/superres/sr2023/tci/{z}/{x}/{y}.webp', tile: 15 } },
  { id: 'sentinel-mosaic', name: 'Sentinel-2 Global Mosaics, quarterly and cloudless (open copy on Source Cooperative)', licence: 'Copernicus, free and open', tools: ['site-model'],
    credit: 'Contains modified Copernicus Sentinel data (Sentinel-2 Global Mosaics; copy on Source Cooperative by Taylor Geospatial Engine)',
    probe: { url: 'https://data.source.coop/tge-labs/sentinel-2-quarterly-cloudless-mosaics/2026/Q2/36TVK_0_0/B04.tif', range: true } },
  { id: 'eox-cloudless', name: 'Sentinel-2 cloudless 2016 (EOX), when the quarterly mosaic is not available', licence: 'CC BY 4.0', tools: ['site-model'],
    probe: { url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', tile: 12 } },
  { id: 'eox-cloudless-2025', name: 'Sentinel-2 cloudless 2025 (EOX), only behind the map where the place is chosen', licence: 'CC BY-NC-SA 4.0', tools: ['site-model'],
    probe: { url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg', tile: 12 } },
  { id: 'meta-chm', name: 'Meta / WRI Global Canopy Height v2 (open copy on Source Cooperative)', licence: 'CC BY 4.0', tools: ['site-model'],
    credit: 'Meta and World Resources Institute, Global Canopy Height v2 (2025), CC BY 4.0, copy on Source Cooperative',
    probe: { url: 'https://data.source.coop/tge-labs/meta-chm-v2/chm/1203232232.tif', range: true } },
  { id: 'jrc-gsw', name: 'JRC Global Surface Water', licence: '© EC JRC / Google, free use with credit', tools: ['site-model'],
    probe: { url: 'https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/{z}/{x}/{y}.png', tile: 10 } },
  { id: 'effis', name: 'EFFIS burnt areas (Copernicus Emergency Management Service)', licence: 'CC BY 4.0', tools: ['site-model'],
    probe: { url: 'https://maps.effis.emergency.copernicus.eu/effis?service=WFS&request=GetFeature&outputFormat=geojson&version=1.1.0&typename=ms:modis.ba.poly&srsName=EPSG:4326&bbox=26.42,40.09,26.45,40.12' } },
  { id: 'openaerialmap', name: 'OpenAerialMap catalogue', licence: 'per image', tools: ['site-model'],
    probe: { url: 'https://api.imagery.hotosm.org/stac/search?collections=openaerialmap&bbox=39.2,-6.9,39.3,-6.75&limit=1' } },

  // ---------- Sun, weather and climate ----------
  { id: 'om-archive', name: 'Open-Meteo ERA5 archive', licence: 'CC BY 4.0', tools: ['climate', 'site-model', 'site-sheet'],
    probe: { url: 'https://archive-api.open-meteo.com/v1/archive?latitude={lat}&longitude={lng}&start_date=2025-01-01&end_date=2025-01-01&hourly=wind_speed_10m' } },
  { id: 'om-climate', name: 'Open-Meteo climate projections', licence: 'CC BY 4.0', tools: ['climate'],
    probe: { url: 'https://climate-api.open-meteo.com/v1/climate?latitude={lat}&longitude={lng}&start_date=2050-01-01&end_date=2050-01-02&models=EC_Earth3P_HR&daily=temperature_2m_max' } },
  { id: 'om-air', name: 'Open-Meteo air quality (CAMS)', licence: 'Copernicus, free with credit', tools: ['climate'],
    probe: { url: 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lat}&longitude={lng}&hourly=pm10&past_days=1&forecast_days=1' } },
  { id: 'om-zone', name: 'Open-Meteo time zone', licence: 'CC BY 4.0', tools: ['site-model', 'site-sheet'],
    probe: { url: 'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lng}&timezone=auto' } },
  { id: 'usgs-quakes', name: 'USGS earthquake catalogue', licence: 'public domain', tools: ['climate'],
    probe: { url: 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude={lat}&longitude={lng}&maxradiuskm=100&minmagnitude=5&limit=1' } },
  { id: 'gem-faults', name: 'GEM Global Active Faults', licence: 'CC BY-SA 4.0', tools: ['climate'],
    probe: { url: 'https://raw.githubusercontent.com/GEMScienceTools/gem-global-active-faults/master/geojson/gem_active_faults_harmonized.geojson', range: true } },

  // ---------- Libraries and page services ----------
  { id: 'lib-three', name: 'three.js (jsDelivr)', licence: 'MIT', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', range: true } },
  { id: 'lib-leaflet', name: 'Leaflet (jsDelivr)', licence: 'BSD-2-Clause', tools: ['all'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js', range: true, cors: false } },
  { id: 'lib-rhino3dm', name: 'rhino3dm.js (jsDelivr)', licence: 'MIT', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/rhino3dm@8.35.0/rhino3dm.min.js', range: true } },
  { id: 'lib-earcut', name: 'earcut (jsDelivr)', licence: 'ISC', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/earcut@2.2.4/dist/earcut.min.js', range: true, cors: false } },
  { id: 'lib-pdfjs', name: 'pdf.js (jsDelivr)', licence: 'Apache 2.0', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs', range: true } },
  { id: 'lib-clipper', name: 'Clipper (jsDelivr)', licence: 'BSL-1.0', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.js', range: true } },
  { id: 'lib-manifold', name: 'Manifold (jsDelivr)', licence: 'Apache 2.0', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/manifold-3d@4.0.0/manifold.js', range: true } },
  { id: 'lib-opentype', name: 'opentype.js (jsDelivr)', licence: 'MIT', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js', range: true } },
  { id: 'font-barlow', name: 'Barlow Semi Condensed font (Fontsource, jsDelivr)', licence: 'SIL Open Font License 1.1', tools: ['site-model'],
    probe: { url: 'https://cdn.jsdelivr.net/npm/@fontsource/barlow-semi-condensed@5.3.1/files/barlow-semi-condensed-latin-500-normal.woff', range: true } },
  { id: 'fonts', name: 'Google Fonts (Public Sans, Schibsted Grotesk, Inter, JetBrains Mono)', licence: 'OFL', tools: ['all'],
    probe: { url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap', cors: false } },
  { id: 'goatcounter', name: 'GoatCounter (visit counter)', licence: 'service', tools: ['all'],
    probe: { url: 'https://gc.zgo.at/count.v4.js' } },
];
if (typeof window !== 'undefined') window.ATSources = S;
if (typeof module !== 'undefined') module.exports = S;
})();
