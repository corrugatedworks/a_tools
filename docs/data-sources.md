[← README](../README.md)

# Data sources and credits

This is `assets/lib/sources.js` as a table; the list in plain words is [sources.html](https://corrugatedworks.github.io/a_tools/sources.html). A source that is added, changed or removed goes into all three. The Site Board also shows the maps of the Urban Analysis, so their sources apply there too.

| Source | Used in | Licence | Address |
|---|---|---|---|
| Overpass API (overpass.openstreetmap.fr) | Site Model, Urban Analysis, Zoning, Precedents | ODbL | https://overpass.openstreetmap.fr |
| Overpass API (overpass-api.de) | Site Model, Urban Analysis, Zoning, Precedents | ODbL | https://overpass-api.de |
| Overpass API (maps.mail.ru) | Site Model, Urban Analysis, Zoning, Precedents | ODbL | https://maps.mail.ru |
| OpenFreeMap | Site Model, Urban Analysis, Zoning | ODbL | https://tiles.openfreemap.org |
| Overture Maps (PMTiles bucket) | Site Model, Urban Analysis, Zoning | ODbL · CDLA Permissive 2.0 | https://overturemaps-extras-us-west-2.s3.amazonaws.com |
| Nominatim (place search) | all six tools | ODbL | https://nominatim.openstreetmap.org |
| Photon (place search stand-in, komoot) | all six tools | ODbL | https://photon.komoot.io |
| OpenStreetMap standard tiles | all six tools | ODbL · OSMF tile policy | https://tile.openstreetmap.org |
| 3DBAG API (Netherlands, LoD 2.2 buildings) | Site Model | CC BY 4.0 | https://api.3dbag.nl |
| 3D Model Repository (3dmr.eu, ready-made models of single buildings) | Site Model | CC0 or CC BY 4.0, by model | https://3dmr.eu |
| TKGM parcel query (Türkiye) | Site Model | public query, no open licence stated; one parcel on request | https://cbsapi.tkgm.gov.tr |
| GHSL GHS-BUILT-H | Site Model, Urban Analysis, Zoning | CC BY 4.0 | https://jrc-ghsl.s3.amazonaws.com |
| GHSL GHS-BUILT-C (10 m height bands and use) | Site Model, Zoning | CC BY 4.0 | https://jrc-ghsl.s3.amazonaws.com |
| GHSL GHS-BUILT-S (10 m built-up surface, to check the building outlines) | Site Model | CC BY 4.0 | https://jrc-ghsl.s3.amazonaws.com |
| GHSL GHS-POP | Site Model, Urban Analysis | CC BY 4.0 | https://jrc-ghsl.s3.amazonaws.com |
| World Settlement Footprint Evolution (DLR) | Urban Analysis | CC BY 4.0 | https://geoservice.dlr.de |
| Wikidata Query Service | Precedents, Site Model, Zoning | CC0 | https://query.wikidata.org |
| Wikidata API (items near a point, and the entity API) | Site Model, Zoning | CC0 | https://www.wikidata.org |
| Wikidata API (search suggestions) | Precedents | CC0 | https://www.wikidata.org |
| Wikimedia Commons API | Precedents | per file | https://commons.wikimedia.org |
| Wikipedia page summaries | Precedents | CC BY-SA | https://en.wikipedia.org |
| Wikipedia search near a place (articles that name an architectural competition) | Precedents | CC BY-SA | https://en.wikipedia.org |
| Mapterhorn terrain tiles | Site Model, Urban Analysis, Zoning | open, per source | https://tiles.mapterhorn.com |
| AWS Terrain Tiles | Site Model, Urban Analysis, Zoning | open, per source (Mapzen) | https://s3.amazonaws.com |
| GEM-15 bare-ground model (15 m) | Site Model, Urban Analysis | CC BY 4.0 | https://storage.googleapis.com |
| GEDTM30 v1.2 bare-ground model (30 m, OpenGeoHub) | Site Model, Urban Analysis | CC BY 4.0 | https://s3.opengeohub.org |
| EMODnet Bathymetry WCS | Site Model | CC BY 4.0 | https://ows.emodnet-bathymetry.eu |
| Earth Search STAC (Sentinel-2) | Site Model | Copernicus, free and open | https://earth-search.aws.element84.com |
| Sentinel-2 COG bucket | Site Model | Copernicus, free and open | https://sentinel-cogs.s3.us-west-2.amazonaws.com |
| Satlas super-resolution 2023 (Allen Institute for AI) | Site Model | ODC-By 1.0 | https://se-tile-api.allen.ai |
| Sentinel-2 Global Mosaics, quarterly and cloudless (open copy on Source Cooperative) | Site Model | Copernicus, free and open | https://data.source.coop |
| Sentinel-2 cloudless 2016 (EOX), when the quarterly mosaic is not available | Site Model | CC BY 4.0 | https://tiles.maps.eox.at |
| Sentinel-2 cloudless 2025 (EOX), only behind the map where the place is chosen | Site Model | CC BY-NC-SA 4.0 | https://tiles.maps.eox.at |
| Meta / WRI Global Canopy Height v2 (open copy on Source Cooperative) | Site Model | CC BY 4.0 | https://data.source.coop |
| JRC Global Surface Water | Site Model | © EC JRC / Google, free use with credit | https://storage.googleapis.com |
| EFFIS burnt areas (Copernicus Emergency Management Service) | Site Model | CC BY 4.0 | https://maps.effis.emergency.copernicus.eu |
| OpenAerialMap catalogue | Site Model | per image | https://api.imagery.hotosm.org |
| Open-Meteo ERA5 archive | Climate and hazards, Site Model, Site Board | CC BY 4.0 | https://archive-api.open-meteo.com |
| Open-Meteo climate projections | Climate and hazards | CC BY 4.0 | https://climate-api.open-meteo.com |
| Open-Meteo air quality (CAMS) | Climate and hazards | Copernicus, free with credit | https://air-quality-api.open-meteo.com |
| Open-Meteo time zone | Site Model, Site Board | CC BY 4.0 | https://api.open-meteo.com |
| USGS earthquake catalogue | Climate and hazards | public domain | https://earthquake.usgs.gov |
| GEM Global Active Faults | Climate and hazards | CC BY-SA 4.0 | https://raw.githubusercontent.com |
| three.js (jsDelivr) | Site Model | MIT | https://cdn.jsdelivr.net |
| Leaflet (jsDelivr) | all six tools | BSD-2-Clause | https://cdn.jsdelivr.net |
| rhino3dm.js (jsDelivr) | Site Model | MIT | https://cdn.jsdelivr.net |
| earcut (jsDelivr) | Site Model | ISC | https://cdn.jsdelivr.net |
| pdf.js (jsDelivr) | Site Model | Apache 2.0 | https://cdn.jsdelivr.net |
| Clipper (jsDelivr) | Site Model | BSL-1.0 | https://cdn.jsdelivr.net |
| Manifold (jsDelivr) | Site Model | Apache 2.0 | https://cdn.jsdelivr.net |
| opentype.js (jsDelivr) | Site Model | MIT | https://cdn.jsdelivr.net |
| Barlow Semi Condensed font (Fontsource, jsDelivr) | Site Model | SIL Open Font License 1.1 | https://cdn.jsdelivr.net |
| Google Fonts (Public Sans, Schibsted Grotesk, Inter, JetBrains Mono) | all six tools | OFL | https://fonts.googleapis.com |
| GoatCounter (visit counter) | all six tools | service | https://gc.zgo.at |

Not asked for over the network, so not in the registry:

- **IPCC AR6 sea level projections** (WGI, Table 9.9), a few numbers written in the Site Model (`tools/terrain-model/app/paint.js`).
- **ESA WorldCover 2021** (CC BY 4.0), which the Site Model reads through Overture Maps.
- **ETOPO1** (NOAA, public domain), the sea floor outside Europe, which the Site Model reads through the AWS Terrain Tiles.
- **Photographs of the suggested places** in the Site Model, from Wikimedia Commons, kept in `tools/terrain-model/places/`; author and licence of each stand in `tools/terrain-model/app/places.js`.
- **Sun positions**, calculated with the equations of NOAA.

The old catalogue of OpenAerialMap (api.openaerialmap.org) answers only its own website, so the Site Model reads the STAC catalogue that the Humanitarian OpenStreetMap Team keeps of the same images (checked on 29.12.2026: no key, open to every website, and so are the image files). Images whose licence is missing or forbids commercial use are left out.
