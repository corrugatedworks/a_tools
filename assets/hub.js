// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// The hub: the block of the Site Model shows what is made from one model. A button brings its picture and its sentence.
// Pictures: assets/hub/site-<output>.webp and -dark.webp, made by tests/hub-images.js. Under "3D model" the models of a
// few places take turns (site-model-<id>.webp); each is loaded only when its turn comes.
{
  const SAY = {
    model: 'Export the model as .3dm, .dae, .dxf, .ifc, .glb or .obj.',
    plan: 'Export plans, sections along any line, and the sun before and after your own building, to scale, from A4 to A0, as .pdf or .svg.',
    laser: 'Export laser cutting files that are nearly ready to cut, as .dxf, .lbrn2, .pdf or .svg.',
    print: 'Export a print in several colours as .3mf, or in one colour as .stl.',
    maps: 'Export the elevation, slope, contours, buildings, roads, water, trees, land cover and flood areas as map layers, in .geojson, .shp, .tif, .kmz or .kml.'
  };
  const ALT = { model: '3D model of a part of Barcelona with its streets, trees and blocks', plan: 'Plan of the same part of Barcelona, with the buildings in black', laser: 'The same site built from laser cut plates', print: 'The same site as a 3D print', maps: '3D model of Hallstatt by its lake, with the slope of the ground in colour' };
  // id of the picture ('' is Barcelona), name on the picture, what it shows
  const TURNS = [['', 'Barcelona', ALT.model],
    ['mont-saint-michel', 'Mont-Saint-Michel', '3D model of Mont-Saint-Michel, the island with its abbey and village in the sea'],
    ['naarden', 'Naarden', '3D model of Naarden, a town inside a star fort with its moats'],
    ['sultanahmet', 'Sultanahmet, Istanbul', '3D model of Sultanahmet with Hagia Sophia and the Sultan Ahmed Mosque'],
    ['verdon', 'Verdon Gorge', '3D model of the deep and narrow Verdon Gorge'],
    ['giza', 'Giza Pyramids', '3D model of the pyramids of Giza at the edge of the city']];
  let turn = 0, timer = 0;
  const pics = document.getElementById('hPics'), say = document.getElementById('hSay'), outs = [...document.querySelectorAll('.h-out')];
  let now = 'model';
  const place = document.createElement('span');
  place.className = 'h-place'; pics.append(place);
  function show() {
    const k = now, t = k === 'model' ? turn : 0, [id, name, alt] = TURNS[t];
    const file = 'assets/hub/site-' + k + (id ? '-' + id : '') + (k !== 'plan' && ATools.theme() === 'dark' ? '-dark' : '') + '.webp';
    const all = () => pics.querySelectorAll('img');
    let im = [...all()].find(i => i.getAttribute('src') === file);
    if (!im) { im = new Image(); im.src = file; im.className = k; im.alt = k === 'model' ? alt : ALT[k]; pics.append(im); }
    // The old picture stays until the new one has come; if it does not come, the old one stays.
    im.decode().then(() => {
      if (k !== now || (k === 'model' && t !== turn)) return;
      for (const i of all()) { i.classList.toggle('on', i === im); i.setAttribute('aria-hidden', String(i !== im)); }
      place.textContent = name; place.hidden = k !== 'model';
    }).catch(() => {});
  }
  for (const b of outs) b.addEventListener('click', () => {
    now = b.dataset.out; turn = 0; run(); say.textContent = SAY[now];
    outs.forEach(o => { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', String(o === b)); });
    show();
  });
  // The next place every few seconds, not in a hidden tab. For those who ask for less motion it changes without the fade (hub.css).
  function run() {
    clearInterval(timer);
    if (now === 'model' && !document.hidden) timer = setInterval(() => { turn = (turn + 1) % TURNS.length; show(); }, 3500);
  }
  document.addEventListener('visibilitychange', run);
  window.addEventListener('atools:theme', show);
  show(); run();
}
