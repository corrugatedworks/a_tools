// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: builds a 3D site model from open data and exports it. See ../../README.md for data sources.
//
// The code is in app/, one file per topic. The parts run as one program, in this order:
//   tips.js     the explanation of every option, shown on hover, on focus and with a long press
//   frame.js    icons, messages, windows, tooltips, buttons that stand for a list, the panel's size, undo
//   area.js     areas that are not a square (circle, polygon, rectangle): their size and code in links, and cutting
//               lines, polygons and the ground to them
//   site.js     shared state (site, SIZE, AREA, DETAIL, M = the built model), site picker, progress card
//   overlay.js  the drawn map as lines over the satellite picture where the place is chosen
//   build.js    Build model: loads every source, puts the model together (M); water history; sources that did not
//               answer, Retry and the late OpenStreetMap answer; coverage of the building outlines
//   shape.js    the loaded data turned into the model: layers, shaped ground, buildings, analysis, trees
//   beside.js   hands long work to a worker (work.js), which runs what jobs.js lists: the loading of large sources,
//               shape.js, solids.js (3D print), outlines.js (outlines, edges) and the writers of the 3D files
//   paint.js    looks (Clay, Atlas, Ink, Satellite) and map colours, 3DBAG buildings, the plan painted on the
//               ground
//   change.js   change between two years and the fires: scenes, fires on record, the slider, the sheet with the figures
//   view.js     3D scene, sun, views and sections, mouse and trackpad, how the model is fitted
//   cube.js     the view cube (faces, edges, corners)
//   labels.js   place names in the view and on the plan sheet
//   inspect.js  click: what is there; Measure; building heights by hand
//   readyview.js the ready-made 3D models on the page: the marks, the note, the list; ready.js finds, loads and places
//               them, readymesh.js reads their shape
//   report.js   look controls, legend, report and data quality
//   export.js   scene for the 3D files (.3dm, .dxf, .glb, .ifc…), the download buttons
//   print3d.js  3D print: frame and lettering, trees, water and road recesses, .stl and .3mf, print preview
//   joined.js   the buildings of the 3D print: the pieces of each joined into one solid, thin ones made thicker
//   edges.js    the written print: every edge belongs to two faces, also where solids touch
//   geodata.js  GeoTIFF, GeoJSON, shapefiles, KMZ
//   drawing.js  plan drawing to scale (.svg, .pdf, print)
//   mine.js     your own building, drawn or sent by Zoning, in the place of the buildings of the map
//   forms.js    church towers, domes and the estimated shapes of historic buildings, chosen on the card of a building
//   sunplan.js  the sheet "Sun before and after"; sunwork.js works it out beside the page
//   cutline.js  where the model is cut open: west to east, north to south or along a drawn line; the streets it crosses
//   sectiondraw.js  the section drawn to scale, where the cut stands in the view
//   viewdraw.js the 3D view as a drawing in lines and areas, such as the isometric one
//   laser.js    laser plates, sheets and files; buildings picked for 3D printing
//   water.js    the surface of rivers and the sea, or the ground under them, for the view and every file
//   files.js    your files (parcel, reference model, underlay, building outlines), project file, shared link
//   draw.js     drawing the area on the map and changing it
//   layout.js   the four steps (Place, Explore, Report, Export) and their panel, the layers, the export pages, the
//               default view; opens a shared link at the start
//   first.js    the window of the first visit; places.js holds the places it shows, their texts and pictures
// Each part names what it takes from the others in its import lines, and what it gives them with "export". The order
// holds because the first import of every part is the part before it: keep that line first. A name from another part
// can be read but not assigned; the few that are set from elsewhere have a function for it (setM, setPin…).
import './app/first.js';
// The same files once more, so that the browser fetches them all at once and not one after another.
import './app/tips.js';
import './app/frame.js';
import './app/area.js';
import './app/cutline.js';
import './app/mine.js';
import './app/ready.js';
import './app/forms.js';
import './app/sunplan.js';
import './app/site.js';
import './app/build.js';
import './app/paint.js';
import './app/change.js';
import './app/view.js';
import './app/cube.js';
import './app/names.js';
import './app/labels.js';
import './app/inspect.js';
import './app/readyview.js';
import './app/report.js';
import './app/export.js';
import './app/print3d.js';
import './app/geodata.js';
import './app/drawing.js';
import './app/sectiondraw.js';
import './app/viewdraw.js';
import './app/laser.js';
import './app/water.js';
import './app/files.js';
import './app/draw.js';
import './app/layout.js';
import './app/places.js';
