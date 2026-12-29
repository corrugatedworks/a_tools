// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: what a building is called. The list of parts is in ../app.js.
// A name is a pair: the English one and the one that is used at the place, written "English / local" with the local one in
// italics wherever a text can have them. The English name comes from the map (name:en, else int_name), else from Wikidata.
// Nothing is translated here: a place that has no English name goes by its local name alone.
import './cube.js';   // first, so that the parts run in the order of ../app.js
import { M } from './site.js';

const info = id => (/^Q\d+$/.test(id || '') && window.ATData && ATData.wdInfo(id)) || null, low = s => s.toLocaleLowerCase('tr').replace(/\s+/g, ' ');
// The same letters without their marks: "Suleymaniye Camii" says nothing that "Süleymaniye Camii" does not.
const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]/gu, '');
export function pair(en, local) {
  en = String(en || '').trim(); local = String(local || '').trim(); if (!en || !local) return { en, local };
  return low(en) === low(local) ? { en, local: '' } : fold(en) === fold(local) ? { en: '', local } : { en, local };
}
const mainOf = b => (b.grp && b.grp.main !== b ? b.grp.main : null);   // a piece with no name of its own takes its building's
const whole = w => (w ? { ...w, name: w['@name'] || '' } : null);   // (its name may be that of the landmark)
const tagsOf = b => { const m = mainOf(b); return [whole(b.whole), b.tags, m && whole(m.whole), m && m.tags].filter(Boolean); };
const landmarkOf = b => { const m = mainOf(b); return b.landmark || (b.whole && b.whole.name) || (m && (m.landmark || (m.whole && m.whole.name))) || ''; };
// The Wikidata item of a building: the one that the map names, else the landmark that it was found to be.
export function itemOf(b) {
  const T = tagsOf(b), t = T.find(t => t.name && /^Q\d+$/.test(t.wikidata || '')) || T.find(t => /^Q\d+$/.test(t.wikidata || '')), lm = landmarkOf(b);
  if (t) return { id: t.wikidata, ...info(t.wikidata) };
  return (lm && M && (M.heritage || []).find(h => h.name === lm && Math.hypot(h.x - b.outer[0][0], h.y - b.outer[0][1]) < 500)) || null;
}
export function namesOf(b) {
  const t = tagsOf(b).find(t => t.name), it = itemOf(b) || {};
  if (!t) return it.en || it.local ? pair(it.en, it.local) : pair('', landmarkOf(b));
  return pair(t['name:en'] || t.int_name || it.en, it.local && ATFabric.genericName(t.name) ? it.local : t.name);
}
export const plainName = n => [n.en, n.local].filter(Boolean).join(' / ');
export const nameOf = b => plainName(namesOf(b));
const escN = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const nameHtml = n => [n.en && escN(n.en), n.local && `<i class="loc">${escN(n.local)}</i>`].filter(Boolean).join(' / ');
// A place of the list of names (shape.js, placeList), with the building it stands on: the building's names when it is the same
// place, else its own.
export function namesAt(p, b) {
  const own = p.src === 'wikidata' && info(p.id) ? pair(info(p.id).en, info(p.id).local) : pair(p.en, p.name); if (!b) return own;
  const n = namesOf(b), it = itemOf(b), same = (it && it.id === p.id) || [landmarkOf(b), ...tagsOf(b).map(t => t.name), n.en, n.local].includes(p.name);
  return !same ? own : n.en ? n : pair(own.en, n.local);
}
// Where to read more about a building: { url, text }, or null when no map or list names it.
export function linkOf(b) {
  const T = tagsOf(b), it = itemOf(b), wp = it && it.wiki, tag = T.map(t => { const v = t.wikipedia || '', m = /^([a-z-]{2,12}):(.+)$/.exec(v); if (m) return [m[1], m[2]]; const k = Object.keys(t).find(k => /^wikipedia:[a-z-]{2,12}$/.test(k) && !/^https?:/.test(t[k])); return k ? [k.slice(10), t[k]] : null; }).find(Boolean);
  const w = wp && wp[0] === 'en' ? wp : tag || wp; if (w) return { url: `https://${w[0]}.wikipedia.org/wiki/${w[1].trim().replace(/ /g, '_').split('#').map(encodeURIComponent).join('#')}`, text: `Read about it on Wikipedia${w[0] === 'en' ? '' : ` (in ${langName(w[0])})`}` };
  if (it && it.id) return { url: 'https://www.wikidata.org/wiki/' + it.id, text: 'See it on Wikidata' };
  const m = mainOf(b), osm = b.osm || (b.whole && b.whole['@osm']) || (m && (m.osm || (m.whole && m.whole['@osm']))); return osm && !(M && M.standIn) ? { url: 'https://www.openstreetmap.org/' + osm, text: 'See it on OpenStreetMap' } : null;
}
function langName(l) { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(l) || l; } catch (e) { return l; } }
