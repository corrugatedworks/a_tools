// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Precedents, the data: buildings of Wikidata around a place or in the whole world, historic buildings of OpenStreetMap, and
// the Wikipedia articles that speak of an architectural competition. Everything ends in one list of items:
// { id: 'Q…' or 'way/…', name, lat, lng, architects, year, yearKind, type, style, country, lists, awards, comp, gone, file, links, kinds }
const WDQS = 'https://query.wikidata.org/sparql', WDAPI = 'https://www.wikidata.org/w/api.php', LIMIT = 300;

// Why a building is worth a look. One building can have more than one; the first that is switched on gives it its colour.
const KINDS = [
  { id: 'arch', label: 'Known architect', get colour() { return document.documentElement.dataset.theme === 'dark' ? '#f2efe8' : '#1b1b19'; } },
  { id: 'prize', label: 'Award or competition', colour: '#2f6fb0' },
  { id: 'listed', label: 'Listed', colour: '#3f8f6b' },
  { id: 'hist', label: 'Historic', colour: '#a9791c' },
  { id: 'other', label: 'Other buildings', colour: '#8f8d86' }
];

// Classes of Wikidata: a thing is a building when it belongs to one of these or to a class below them; the second list is historic too.
const BUILT = ['Q41176', 'Q12280'];   // building, bridge
const OLD = ['Q4989906', 'Q839954', 'Q35112127', 'Q1081138', 'Q57821', 'Q16560', 'Q23413', 'Q381885', 'Q44613', 'Q28077', 'Q186347', 'Q483453'];   // monument, archaeological site, historic building, historic site, fortification, palace, castle, tomb, monastery, hammam, caravanserai, fountain
// Classes that say nothing about the building: written only when there is no better one.
const VAGUE = /^(building|architectural structure|built structure|structure|historic building|cultural heritage|cultural property|heritage site|architectural landmark|tourist attraction|building complex|architectural ensemble|building or structure under construction|destroyed building or structure|.*(listed|protected).*(building|monument|site).*)$/i;
const OLD_YEAR = 1945;   // a building from before the middle of the last century counts as historic

const val = (r, k) => (r[k] ? r[k].value : ''), qid = u => u.split('/').pop();
const wait = ms => new Promise(r => setTimeout(r, ms));
// One question to Wikidata; a busy server is asked once more after a moment.
async function ask(query, signal, ms = 60000) {
  const go = () => ATools.fetchJson(WDQS + '?' + new URLSearchParams({ query, format: 'json' }), { headers: { Accept: 'application/sparql-results+json' }, signal }, ms);
  try { return (await go()).results.bindings; } catch (e) {
    if (signal && signal.aborted || !/^(429|50\d)$/.test(e.message)) throw e;
    await wait(3000); return (await go()).results.bindings;
  }
}

// ---------- The questions ----------
const ALL_TYPES = [...document.getElementById('type').options].filter(o => o.value).flatMap(o => o.value.split(' '));
// The whole world: the best known buildings that fit the filters.
function sparql(f) {
  const w = [];
  if (f.arch) w.push(`?b wdt:P84 wd:${f.arch.id} .`);
  else if (f.needArch) w.push('?b wdt:P84 ?anyArch .');
  const types = f.type || (!f.arch && !f.needArch && !f.style ? ALL_TYPES : null);   // keep it to buildings
  // A chosen type takes every subclass (a "concert hall" is a "music venue"); the default list one level, so it stays fast.
  if (types) w.push(`VALUES ?ty { ${types.map(q => 'wd:' + q).join(' ')} } ?b wdt:P31/wdt:P279${f.type ? '*' : '?'} ?ty .`);
  if (f.award) w.push('?b wdt:P166 ?anyAward .');
  if (f.listed) w.push('?b wdt:P1435 ?anyListing .');
  if (f.style) w.push(`?b wdt:P149 wd:${f.style.id} .`);
  if (f.country) w.push(`?b wdt:P17 wd:${f.country.id} .`);
  if (f.from != null || f.to != null) {
    w.push('?b wdt:P571|wdt:P1619 ?inc .');
    if (f.from != null) w.push(`FILTER(YEAR(?inc) >= ${Math.round(f.from)})`);
    if (f.to != null) w.push(`FILTER(YEAR(?inc) <= ${Math.round(f.to)})`);
  }
  if (f.photo) w.push('?b wdt:P18 ?anyImg .');
  return `SELECT DISTINCT ?b ?sl WHERE { ${w.join('\n  ')}\n  ?b wikibase:sitelinks ?sl . } ORDER BY DESC(?sl) LIMIT ${LIMIT}`;
}
// Which buildings a question is about: those around a point, or those of a list. It comes first in every question, and the server
// is told to keep that order: left to itself it starts from all the photos of Wikidata and does not finish in a minute.
const FIRST = 'hint:Query hint:optimizer "None" .';
const around = p => `SERVICE wikibase:around { ?b wdt:P625 ?loc . bd:serviceParam wikibase:center "Point(${p.lng.toFixed(5)} ${p.lat.toFixed(5)})"^^geo:wktLiteral ; wikibase:radius "${p.km}" . }`;
const these = ids => `VALUES ?b { ${ids.map(i => 'wd:' + i).join(' ')} }`;
const FACTS = { P625: 'at', P18: 'photo', P31: 'types', P84: 'archs', P1435: 'lists', P166: 'awards', P793: 'events', P149: 'styles', P571: 'made', P1619: 'opened', P576: 'gone', P17: 'countries' };
const factsQ = w => `SELECT ?b ?p ?v WHERE { ${FIRST} ${w} VALUES ?p { ${Object.keys(FACTS).map(p => 'wdt:' + p).join(' ')} } ?b ?p ?v }`;
const namesQ = w => `SELECT ?b ?sl ?n ?art WHERE { ${FIRST} ${w} ?b wikibase:sitelinks ?sl . OPTIONAL { ?b rdfs:label ?n FILTER(LANG(?n) = "en") } OPTIONAL { ?art schema:about ?b ; schema:isPartOf <https://en.wikipedia.org/> } }`;
// The classes above the given ones, as far as they are among the roots: upwards there are few, downwards from "building" there are thousands.
const classesQ = (types, roots) => `SELECT DISTINCT ?t ?r WHERE { ${FIRST} VALUES ?t { ${types.map(t => 'wd:' + t).join(' ')} } ?t wdt:P279* ?r . FILTER(?r IN (${roots.map(q => 'wd:' + q).join(', ')})) }`;
const parts = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// Names of anything on Wikidata: the English one, else the one all languages share, else the one in the language of the place.
// Also the year of birth, for architects. → Map id → { name, born }
async function names(ids, local, signal) {
  const out = new Map(), all = [...new Set(ids)];
  const read = async (list, filter) => {
    const rows = []; const jobs = parts(list, 250);
    const one = async () => { for (let j; (j = jobs.shift());) rows.push(...await ask(`SELECT ?x ?l ?bo WHERE { VALUES ?x { ${j.map(i => 'wd:' + i).join(' ')} } ?x rdfs:label ?l . ${filter} OPTIONAL { ?x wdt:P569 ?bo } }`, signal)); };
    await Promise.all([one(), one(), one()]); return rows;
  };
  const put = (r, better) => { const id = qid(val(r, 'x')), o = out.get(id), b = parseInt(val(r, 'bo'), 10); if (!o || better) out.set(id, { name: val(r, 'l'), born: Number.isFinite(b) ? b : null }); };
  (await read(all, 'FILTER(LANG(?l) IN ("en", "mul"))')).forEach(r => put(r, r.l['xml:lang'] === 'en'));
  const rest = all.filter(i => !out.has(i));
  if (rest.length) {
    const rows = await read(rest, ''), n = {}; rows.forEach(r => { const l = r.l['xml:lang']; n[l] = (n[l] || 0) + 1; });
    const rank = l => (local.includes(l) ? 1e9 : 0) + (n[l] || 0);   // without a known language: the one most of them have
    rows.sort((a, b) => rank(b.l['xml:lang']) - rank(a.l['xml:lang'])).forEach(r => put(r, false));
  }
  return out;
}

// The languages of the country of the place, as codes.
async function languagesOf(id, signal) {
  const r = await ask(`SELECT ?c WHERE { wd:${id} wdt:P37/wdt:P424 ?c }`, signal, 20000);
  const l = [...new Set(r.map(x => val(x, 'c')).filter(Boolean))]; return l.includes('es') && id === 'Q29' ? l.concat('ca') : l;   // Catalan is not a language of the whole of Spain, but Barcelona writes in it
}

// ---------- From the answers to the list ----------
// The year of the building. Wikidata keeps the founding of an institution in the same field as the building of its house: a year from
// before the architect was fifteen is not the year of the building.
function yearOf(made, opened, born, f = {}) {
  const inside = y => (f.from == null || y >= f.from) && (f.to == null || y <= f.to), own = made.filter(y => born == null || y >= born + 15).sort((a, b) => a - b);
  const y = own.find(inside) ?? own[0];
  if (y != null) return { year: y, yearKind: born == null ? 'Built or founded' : 'Built' };
  if (opened.length) return { year: opened.find(inside) ?? opened[0], yearKind: 'Opened' };
  return made.length ? { year: Math.min(...made), yearKind: 'First dated' } : { year: null, yearKind: '' };
}
async function readItems(w, f, signal, tell) {
  const [facts, base] = await Promise.all([ask(factsQ(w), signal), ask(namesQ(w), signal)]);
  const of = new Map(), get = id => { let o = of.get(id); if (!o) { o = { id }; Object.values(FACTS).forEach(k => { o[k] = []; }); of.set(id, o); } return o; };
  facts.forEach(r => { const k = FACTS[qid(val(r, 'p'))], o = get(qid(val(r, 'b'))), v = val(r, 'v'), isId = r.v.type === 'uri' && k !== 'photo'; if (r.v.type !== 'bnode' && !/genid/.test(v)) { const x = isId ? qid(v) : v; if (!o[k].includes(x)) o[k].push(x); } });
  base.forEach(r => { const o = of.get(qid(val(r, 'b'))); if (!o) return; o.links = +val(r, 'sl') || 0; o.name = o.name || val(r, 'n'); o.article = o.article || val(r, 'art'); });
  const types = [...new Set([...of.values()].flatMap(o => o.types))], asked = f.near && f.type || [], built = new Set(), old = new Set(), ofType = new Set();
  (await Promise.all(parts(types, 200).map(t => ask(classesQ(t, BUILT.concat(OLD, asked)), signal)))).flat().forEach(r => { const t = qid(val(r, 't')), root = qid(val(r, 'r')); if (asked.includes(root)) ofType.add(t); if (OLD.includes(root)) old.add(t); if (OLD.includes(root) || BUILT.includes(root)) built.add(t); });
  const list = [...of.values()].filter(o => (!f.near || ((o.archs.length || o.lists.length || o.types.some(t => built.has(t) || ofType.has(t))) && (!asked.length || o.types.some(t => ofType.has(t))) && (!f.arch || o.archs.includes(f.arch.id)) && (!f.style || o.styles.includes(f.style.id)))) && (!f.photo || o.photo.length));
  if (!list.length) return { items: [], languages: [] };
  tell('Reading the names…');
  const n = {}; if (f.near) list.forEach(o => o.countries.slice(0, 1).forEach(c => { n[c] = (n[c] || 0) + 1; }));
  const home = Object.keys(n).sort((a, b) => n[b] - n[a])[0], languages = home ? await languagesOf(home, signal).catch(() => []) : [];
  const L = await names(list.flatMap(o => [...(o.name ? [] : [o.id]), ...o.types, ...o.archs, ...o.lists, ...o.awards, ...o.styles, ...o.countries.slice(0, 1)]), languages, signal), nameOf = i => (L.get(i) || {}).name || '';
  // The few competitions that are written down as such (an event of the building).
  const ev = [...new Set(list.flatMap(o => o.events.concat(o.awards)))].filter(e => /^Q\d+$/.test(e));
  const contests = new Set(ev.length && ev.length < 400 ? (await ask(`SELECT DISTINCT ?x WHERE { ${FIRST} VALUES ?x { ${ev.map(e => 'wd:' + e).join(' ')} } ?x wdt:P31/wdt:P279* wd:Q635103 }`, signal).catch(() => [])).map(r => qid(val(r, 'x'))) : []);
  const years = a => a.map(v => parseInt(v, 10)).filter(Number.isFinite);
  const items = list.map(o => {
    const at = (o.at[0] || '').match(/Point\(([-\d.eE]+) ([-\d.eE]+)\)/), kinds = o.types.map(t => [t, nameOf(t)]).filter(t => t[1]);
    const type = kinds.find(t => built.has(t[0]) && !VAGUE.test(t[1])) || kinds.find(t => !VAGUE.test(t[1])) || kinds.find(t => !/under construction/.test(t[1])) || kinds[0];
    const births = o.archs.map(a => (L.get(a) || {}).born).filter(b => b != null), gone = years(o.gone);
    return { id: o.id, name: o.name || nameOf(o.id) || 'Building without a name', links: o.links || 0, article: o.article || '', file: o.photo[0] ? decodeURIComponent(o.photo[0].split('/').pop()) : '',
      lat: at ? +at[2] : null, lng: at ? +at[1] : null, architects: o.archs.map(nameOf).filter(Boolean).join('; '), ...yearOf(years(o.made), years(o.opened), births.length ? Math.min(...births) : null, f),
      type: type ? type[1] : '', style: o.styles.map(nameOf).filter(Boolean).join(', '), country: nameOf(o.countries[0]), lists: o.lists.map(nameOf).filter(Boolean).join('; '),
      awards: o.awards.filter(a => !contests.has(a)).map(nameOf).filter(Boolean).join('; '), comp: o.events.concat(o.awards).some(e => contests.has(e)) ? 'Wikidata' : '', gone: gone.length ? Math.max(...gone) : null, old: o.types.some(t => old.has(t)) };
  }).filter(it => inYears(it, f));
  items.forEach(sortKinds); return { items, languages };
}
const inYears = (it, f) => (f.from == null && f.to == null) || (it.year != null && it.yearKind !== 'First dated' && (f.from == null || it.year >= f.from) && (f.to == null || it.year <= f.to));
function sortKinds(it) {
  it.kinds = [it.architects && 'arch', (it.awards || it.comp) && 'prize', it.lists && 'listed', (it.old || (it.year != null && it.year <= OLD_YEAR)) && 'hist'].filter(Boolean);
  if (!it.kinds.length) it.kinds = ['other'];
  return it;
}

// ---------- OpenStreetMap: what its map calls historic or listed, and architects written on buildings ----------
const NOT_BUILDINGS = /^(memorial|boundary_stone|milestone|wayside_cross|wayside_shrine|cannon|aircraft|vehicle|tank|locomotive|railway_car|ship|wreck|stone|plaque|district|event|battlefield|no)$/;
const osmQ = p => `[out:json][timeout:25];(${['historic', 'heritage', 'architect', '"architect:wikidata"'].map(k => `nwr(around:${Math.round(p.km * 1000)},${p.lat.toFixed(5)},${p.lng.toFixed(5)})[${k}];`).join('')});out center tags qt;`;
const plain = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const apart = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));   // metres
// Adds them to the list: a building that is already there (the same Wikidata number, or the same name within 80 m) gets what it lacks.
function addOsm(items, elements, f) {
  const byId = new Map(items.map(i => [i.id, i])), byName = new Map(); items.forEach(i => { const k = plain(i.name); byName.set(k, (byName.get(k) || []).concat(i)); });
  let added = 0;
  elements.forEach(e => {
    const t = e.tags || {}, lat = e.lat ?? (e.center || {}).lat, lng = e.lon ?? (e.center || {}).lon; if (lat == null || t.boundary) return;
    const old = !!t.historic && !NOT_BUILDINGS.test(t.historic), listed = /^\d+$|^yes$/.test(t.heritage || ''), by = (t.architect || '').split(';').map(s => s.trim()).filter(Boolean).join('; ');
    if (!old && !listed && !by) return;
    const lists = listed ? (t['heritage:operator'] ? `Listed (${t['heritage:operator'].toUpperCase()}, on OpenStreetMap)` : 'Listed, on OpenStreetMap') : '', name = t['name:en'] || t.name || '', y = /^\d{4}\b/.test(t.start_date || '') ? parseInt(t.start_date, 10) : null;
    const q = /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : '', near = !q && (byName.get(plain(t.name)) || []).concat(byName.get(plain(t['name:en'])) || []).find(i => t.name && i.lat != null && apart(i, { lat, lng }) < 80), have = (q && byId.get(q)) || near;
    if (have) { have.architects = have.architects || by; have.lists = have.lists || lists; have.old = have.old || old; if (have.year == null && y != null) { have.year = y; have.yearKind = 'Built'; } have.osm = have.osm || `${e.type}/${e.id}`; sortKinds(have); return; }
    // The filters of the panel that OpenStreetMap cannot answer (a chosen architect, style or building type) leave its own buildings out.
    const it = { id: q || `${e.type}/${e.id}`, name, links: 0, article: '', file: /^File:/i.test(t.wikimedia_commons || '') ? t.wikimedia_commons.slice(5).replace(/_/g, ' ') : '', lat, lng, architects: by, year: y, yearKind: y == null ? '' : 'Built',
      type: (!/^(yes|building|heritage|monument)$/.test(t.historic || 'yes') ? t.historic : t.building && t.building !== 'yes' ? t.building : t.historic === 'monument' ? 'monument' : 'historic building').replace(/_/g, ' '), style: (t['building:architecture'] || '').replace(/_/g, ' '), country: '', lists, awards: '', comp: '', gone: null, old, osm: `${e.type}/${e.id}` };
    if (!it.name) it.name = it.type[0].toUpperCase() + it.type.slice(1) + ' without a name';
    if (byId.has(it.id) || f.arch || f.style || f.type || (f.photo && !it.file) || !inYears(it, f)) return;
    // A historic place is often drawn twice, as an area and as a point.
    const twin = name && (byName.get(plain(name)) || []).some(i => i.osm && apart(i, it) < 80); if (twin) return;
    byId.set(it.id, it); byName.set(plain(name), (byName.get(plain(name)) || []).concat(it)); items.push(sortKinds(it)); added++;
  });
  return added;
}

// ---------- Wikipedia: articles about buildings near the place that speak of an architectural competition ----------
const CONTEST = {
  en: ['architectural competition', 'architecture competition', 'design competition'], tr: ['mimari yarışma', 'mimari proje yarışması', 'proje yarışması', 'mimarlık yarışması'],
  de: ['Architekturwettbewerb', 'Architektenwettbewerb'], fr: ["concours d'architecture", 'concours architectural'], es: ['concurso de arquitectura', 'concurso arquitectónico', 'concurso de proyectos'],
  ca: ["concurs d'arquitectura", 'concurs arquitectònic'], it: ['concorso di architettura', 'concorso di progettazione', 'concorso architettonico'], pt: ['concurso de arquitetura', 'concurso de arquitectura'], nl: ['architectuurwedstrijd', 'ontwerpwedstrijd'],
  pl: ['konkurs architektoniczny'], sv: ['arkitekttävling'], da: ['arkitektkonkurrence'], nb: ['arkitektkonkurranse'], fi: ['arkkitehtikilpailu', 'arkkitehtuurikilpailu'], el: ['αρχιτεκτονικός διαγωνισμός', 'αρχιτεκτονικό διαγωνισμό']
};
async function addContests(items, p, languages, signal) {
  const byId = new Map(items.map(i => [i.id, i])), langs = ['en'].concat(languages.filter(l => l !== 'en' && CONTEST[l])).slice(0, 3);
  let n = 0;
  for (const l of langs) {   // one after the other: this server refuses quick questions
    const url = `https://${l}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: `nearcoord:${p.km}km,${p.lat.toFixed(4)},${p.lng.toFixed(4)} ${CONTEST[l].map(c => `"${c}"`).join(' OR ')}`, gsrlimit: 50, prop: 'pageprops', ppprop: 'wikibase_item', format: 'json', origin: '*' });
    let j = null;
    for (let k = 0; k < 3 && !(j && !j.error); k++) { if (k) await wait(2500 * k); try { j = await ATools.fetchJson(url, { signal }, 15000); } catch (e) { if (signal.aborted) throw e; j = null; } }
    if (!j || j.error) throw new Error('Wikipedia is busy');
    Object.values((j.query && j.query.pages) || {}).forEach(pg => {
      const it = byId.get((pg.pageprops || {}).wikibase_item); if (!it || it.comp) return;
      it.comp = 'Wikipedia'; it.compUrl = `https://${l}.wikipedia.org/wiki/${encodeURIComponent(pg.title.replace(/ /g, '_'))}`; it.article = it.article || it.compUrl; sortKinds(it); n++;
    });
  }
  return n;
}
