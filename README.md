# a_tools

Free, browser-based design tools for architects and architecture students.

## Tools

| Tool | Status | Path |
| --- | --- | --- |
| Hub | Prototype | [`index.html`](index.html) |
| Sun Study (shadows, sun hours, facades) | Prototype | [`tools/sun-study/`](tools/sun-study/index.html) |
| Climate | Prototype | [`tools/climate/`](tools/climate/index.html) |
| Zoning | Prototype | [`tools/zoning/`](tools/zoning/index.html) |
| Walkability | Prototype | [`tools/walkability/`](tools/walkability/index.html) |
| Site Board | Prototype | [`tools/site-sheet/`](tools/site-sheet/index.html) |
| Precedents | Prototype | [`tools/precedents/`](tools/precedents/index.html) |
| Site Section | Prototype | [`tools/site-section/`](tools/site-section/index.html) |
| Urban Analysis | Prototype | [`tools/urban-map/`](tools/urban-map/index.html) |
| Isometric | Prototype | [`tools/iso-map/`](tools/iso-map/index.html) |
| Site Model | Prototype | [`tools/terrain-model/`](tools/terrain-model/index.html) |
| Programme | Experimental, not linked from the hub | [`tools/programme/`](tools/programme/index.html) |

## Run

There is no build step: every tool is a static page. Serve the repository with any static host, for example:

```
python -m http.server 8000
```

then open `http://localhost:8000/`.

## Test

```
cd tests
npm ci
node unit.js
node browser.js
```

`unit.js` needs only Node; `browser.js` uses Playwright with Chromium. Every network call is mocked. What the checks cover is in [`tests/README.md`](tests/README.md); they run on every push.

## Documentation

| Topic | File |
| --- | --- |
| What each tool does | [docs/tools.md](docs/tools.md) |
| Site Model: layout, data, buildings, vegetation | [docs/site-model.md](docs/site-model.md) |
| Site Model: castles, walls and landmarks | [docs/site-model-landmarks.md](docs/site-model-landmarks.md) |
| Site Model: ground shaping and analysis | [docs/site-model-analysis.md](docs/site-model-analysis.md) |
| Site Model: downloads (3D, drawing, GIS, laser) | [docs/site-model-exports.md](docs/site-model-exports.md) |
| Site Model: projects, links and your own files | [docs/site-model-files.md](docs/site-model-files.md) |
| Shared features and code, pilot settings | [docs/shared.md](docs/shared.md) |
| Data sources and credits | [docs/data-sources.md](docs/data-sources.md) ([plain words](https://corrugatedworks.github.io/a_tools/sources.html)) |
| Tree height proxy | [netlify/README.md](netlify/README.md) |

## License

The code is under the PolyForm Noncommercial License 1.0.0 (see `LICENSE`), © 2026 Utku Coşkuner: you may read, use and change it for any non-commercial purpose; selling it or using it commercially is not allowed. The data the tools read is **not** covered by it: each source keeps its own licence (ODbL for OpenStreetMap, CC BY 4.0 and so on, listed in [docs/data-sources.md](docs/data-sources.md)). Each sheet credits the sources it used.
