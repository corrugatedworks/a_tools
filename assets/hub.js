// The hub: the block of the Site Model shows what is made from one model. A button brings its picture and its sentence.
// Pictures: assets/hub/site-<output>.webp and -dark.webp, made by tests/hub-images.js.
{
  const SAY = {
    model: 'Export the model as .3dm, .dae, .dxf, .ifc, .glb or .obj.',
    plan: 'Export drawings to scale, from A4 to A0, as .pdf, .svg or .png.',
    laser: 'Export laser cutting files that are nearly ready to cut, as .dxf, .lbrn2, .pdf or .svg.',
    print: 'Export a print in several colours as .3mf, or in one colour as .stl.',
    maps: 'Export the elevation, slope, contours, buildings, roads, water, trees, land cover and flood areas as map layers, in .geojson, .shp, .tif, .kmz or .kml.'
  };
  const ALT = { model: '3D model of a part of Barcelona with its streets, trees and blocks', plan: 'Plan of the same part of Barcelona, with the buildings in black', laser: 'The same site built from laser cut plates', print: 'The same site as a 3D print', maps: '3D model of Hallstatt by its lake, with the slope of the ground in colour' };
  const pics = document.getElementById('hPics'), say = document.getElementById('hSay'), outs = [...document.querySelectorAll('.h-out')];
  let now = 'model';
  function show() {
    const file = 'assets/hub/site-' + now + (now !== 'plan' && ATools.theme() === 'dark' ? '-dark' : '') + '.webp', k = now;
    let im = [...pics.children].find(i => i.getAttribute('src') === file);
    if (!im) { im = new Image(); im.src = file; im.className = k; im.alt = ALT[k]; pics.append(im); }
    // The old picture stays until the new one has come; if it does not come, the old one stays.
    im.decode().then(() => { if (k === now) for (const i of pics.children) { i.classList.toggle('on', i === im); i.setAttribute('aria-hidden', String(i !== im)); } }).catch(() => {});
  }
  for (const b of outs) b.addEventListener('click', () => {
    now = b.dataset.out; say.textContent = SAY[now];
    outs.forEach(o => { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', String(o === b)); });
    show();
  });
  window.addEventListener('atools:theme', show);
  show();
}
