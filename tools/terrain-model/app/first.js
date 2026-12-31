// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// The window of the first visit: the place the map shows, what to look at there, a photograph. It opens once, and never
// for a returning visitor or a shared link (FIRST in site.js); nothing is built before "Try this place".
import './layout.js';   // first, so that the parts run in the order of ../app.js
import { $, bare, FIRST, fitMap, setSite, site, visit } from './site.js';
import { dlg, ic } from './frame.js';
import { PLACES } from './places.js';

const link = (t, u) => (u ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t), seen = new Set();
function show(p) {
  seen.add(p.id); const more = !!$('dlg').querySelector('.first');
  dlg(`<article class="first" aria-labelledby="fName"><figure><img src="places/${p.id}.jpg" width="640" height="400" alt="Photograph: ${p.name}"><button type="button" class="ib" data-close aria-label="Close" data-notip>${ic('x')}</button></figure>
<div><small class="cr">Photo: ${link(p.by, p.page)}, ${link(...p.lic)}, Wikimedia Commons, cropped</small><h2 id="fName">${p.name}</h2><p>${p.text}</p><p class="src">Source: ${link(...p.src)}</p>
<div class="two"><button type="button" class="btn pri" id="fTry">Try this place</button><button type="button" class="btn qt" id="fNext">Another place</button></div></div></article>`);
  $('fTry').onclick = () => { $('dlg').close(); $('build').click(); };
  $('fNext').onclick = () => { if (seen.size >= PLACES.length) seen.clear(); const left = PLACES.filter(q => !seen.has(q.id) && q !== p), q = left[Math.floor(Math.random() * left.length)]; visit(q); setSite(bare(q), false); fitMap(); show(q); };
  $(more ? 'fNext' : 'fTry').focus({ preventScroll: true });
}
if (FIRST) show(PLACES.find(p => p.name === site.name));
