// The hub: the block of the Site Model shows what is made from one model. A button brings its picture and its sentence.
// Pictures: assets/hub/site-<output>.webp and -dark.webp, made by tests/hub-images.js (which prints the numbers of the plates).
{
  const SAY = {
    model: 'The model opens in Rhino, SketchUp, AutoCAD, Revit, Archicad and Blender.',
    plan: 'Plans, sections and isometric views are drawn to scale, from A4 to A0.',
    laser: 'At 1:1000 this site is 38 plates of 5 mm, on 18 sheets of 70 × 100 cm.',
    print: 'At 1:5000 this site is a print of 10 × 10 cm.',
    maps: 'The slope, the heights and the outlines open in QGIS and Google Earth.'
  };
  const ALT = { model: '3D model of the old town of Mardin on its slope', plan: 'Line plan of the same part of Mardin', laser: 'The same site built from laser cut plates', print: 'The same site as a 3D print', maps: 'The same site with the slope of the ground in colour' };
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
