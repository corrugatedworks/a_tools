// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Urban Analysis: the page. First the place and the area; then the sheets, with their numbers and their files in the panel.

// ---------- Scale and paper ----------
const SCALES = [500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000]; let ownScale = false;
const nowArea = () => (data && tab !== 'map' ? data.area : AREA), fits = s => { const [w, h] = extentOf(nowArea()); return w * 1000 / s <= PAGE.A.w - 6 && h * 1000 / s <= PAGE.A.h - 6; };
// The largest drawing that fits the paper, until the person chooses a scale; a scale that no longer fits is left.
function pickScale() { if (!ownScale || !fits(S)) { ownScale = false; S = SCALES.find(fits) || 200000; } scaleUi(); }
function scaleUi() {
  const i = SCALES.findIndex(fits), list = SCALES.slice(i < 0 ? -3 : i, i < 0 ? undefined : i + 4);
  $('scale').innerHTML = list.map(s => `<button type="button" data-s="${s}"${s === S ? ' class="on"' : ''}>1:${s}</button>`).join('');
  $('scale').querySelectorAll('button').forEach(b => b.onclick = () => setScale(+b.dataset.s)); $('scaleOwn').value = S;
}
function setScale(s) {
  const bad = !(s >= 100) || !fits(s); $('scaleBad').hidden = !bad;
  if (bad) { $('scaleBad').textContent = `At 1:${s || 0} the area does not fit on this paper. Choose a smaller scale or a larger paper size.`; $('scaleOwn').value = S; return; }
  S = s; ownScale = true; scaleUi(); redraw();
}
$('scaleOwn').addEventListener('change', e => setScale(Math.round(+e.target.value)));
const paperPick = ATSheet.picker($('paper'), p => { setPage(p); $('scaleBad').hidden = true; pickScale(); redraw(); });
setPage(paperPick.get());
// The sheet again, from what is loaded; when the paper now shows more than that, it is loaded first.
function redraw() {
  if (!data || tab === 'map') { showArea(); return; }
  const v = paperWindow(data.area); if (v.w > data.w * 1.001 || v.h > data.h * 1.001) run(null, data.o, data.area); else showTab(tab);
}

// ---------- Place ----------
let searching = !CHOSEN;
function placeUi() { $('placeNow').textContent = site.name || ATSheet.coords(site.lat, site.lng); $('search').hidden = !searching; $('change').hidden = searching; }
$('change').onclick = () => { searching = true; placeUi(); $('q').focus(); };
function takePlace(s) { site = named = { lat: s.lat, lng: s.lng, name: s.name }; ATools.setSite(s); keepArea(); searching = false; $('q').value = ''; placeUi(); showArea(true); }
$('go').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return; $('status').textContent = '';
  const at = ATools.parseCoords(q); if (at && at.error) { $('status').textContent = at.error; return; }
  try {
    const s = at || await ATools.geocode(q); if (!s) { $('status').textContent = 'This place was not found. Try another name, or ' + TAP[1] + ' the map.'; return; }
    takePlace(s);
  } catch { $('status').textContent = `The search did not work. ${TAP[0]} the map instead.`; }
};
ATools.suggest($('q'), s => { $('status').textContent = ''; takePlace(s); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });

// ---------- Sheets ----------
const TABS = document.querySelectorAll('#tabs button');
TABS.forEach(b => b.onclick = () => { if (!b.disabled) showTab(b.dataset.t); });
$('back').onclick = () => showTab('map');
// Two sheets reach further than the area: each loads its own data when it is opened, and has its own scale.
const OWN = { walk: [walkReady, getWalk], growth: [growReady, getGrowth] };
function showTab(t) {
  if (t !== 'map' && !data) return;
  if (OWN[t] && !OWN[t][0]()) { OWN[t][1]().then(ok => { if (ok) showTab(t); else if (tab === t && !OWN[t][0]()) showTab('transport'); }); return; }
  const from = tab; tab = t;
  TABS.forEach(x => { x.classList.toggle('on', x.dataset.t === t); if (x.dataset.t === t) x.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  $('um').dataset.step = t === 'map' ? 'area' : 'sheet'; $('map').hidden = t !== 'map'; $('sheet').hidden = t === 'map';
  if ((from === 'map') !== (t === 'map')) { low(true); pickScale(); }
  if (t === 'map') { map.invalidateSize(); showArea(from !== 'map'); return; }
  $('sheet').classList.remove('big'); $('sheet').innerHTML = `<div class="um-page" style="--ar:${(PAGE.w / PAGE.h).toFixed(4)}">${sheetSvg(t)}</div>`; panelNumbers(t);
  $('walkGroup').hidden = t !== 'walk'; $('walkBy').hidden = !inTR(data.o); $('walkTime').hidden = walkBy() !== 'time'; $('scaleGroup').hidden = !!OWN[t] || t === 'atlas';
  $('fgGroup').hidden = t !== 'figure' && t !== 'atlas'; $('shadeL').hidden = !/open|landmarks|atlas/.test(t); $('namesL').hidden = !/transport|landmarks/.test(t);
  if (location.hash.slice(1) !== t) history.replaceState(null, '', '#' + t);
}
// A click makes the sheet larger around that point, the next one shows the whole of it again.
$('sheet').addEventListener('click', e => {
  const w = $('sheet'), p = w.firstElementChild; if (!p) return; const r = p.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  if (w.classList.toggle('big')) { const v = w.getBoundingClientRect(); w.scrollTo(fx * p.offsetWidth - v.width / 2, fy * p.offsetHeight - v.height / 2); }
});
function panelNumbers(kind) {
  const st = STYLES[style], { groups, notes } = rowsOf(kind); let n = 0;
  const pic = sw => { if (!sw) return ''; const P = 'sw' + (++clipN) + '-'; return `<svg viewBox="-0.1 -0.1 6.2 3.8" aria-hidden="true">${has() && sw.box ? `<defs>${patterns(P, st.ink)}</defs>` : ''}${sign(sw, 0, 0, P)}</svg>`; };
  $('rcTitle').textContent = TITLES[kind]; $('rcMeta').textContent = `${siteName() || 'The site'}, ${kind === 'walk' ? 'from the middle of the area' : kind === 'growth' ? `${fmt(grown.R / 500, 1).replace('.0', '')} × ${fmt(grown.R / 500, 1).replace('.0', '')} km around the middle of the area` : areaText(data.area)}`;
  $('cnt').innerHTML = groups.map(g => `<table class="um-group"><tr><th>${esc(g.head)}</th>${g.unit ? `<th>${esc(g.unit)}</th>` : ''}</tr>${g.rows.map(r => `<tr><td${r.val == null ? ' colspan="2"' : ''}>${pic(r.sw)}${r.wd ? `<a href="https://www.wikidata.org/wiki/${esc(r.wd)}" target="_blank" rel="noopener">${esc(r.label)}</a>` : esc(r.label)}</td>${r.val == null ? '' : `<td>${esc(r.val)}</td>`}</tr>`).join('')}</table>`).join('')
    + (notes.length ? `<ul class="um-notes">${notes.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
}
const again = () => { if (data && tab !== 'map') showTab(tab); };
document.querySelectorAll('#fgVar button').forEach(b => b.onclick = () => { document.querySelectorAll('#fgVar button').forEach(x => x.classList.toggle('on', x === b)); again(); });
['fgRoads', 'fgWater', 'fgGreen', 'fgSite', 'shade', 'names', 'title', 'slope'].forEach(id => $(id).addEventListener('change', again));
['walkBy', 'speed'].forEach(id => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => { document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); if (tab === 'walk') again(); }));
const STYLE_HINT = { atlas: 'White with thin lines and little colour, like the plans of the Site Model.', riso: 'Yellow, blue and pink printed over each other, like a risograph print. Buildings with mixed uses get mixed colours.', ink: 'Black and white with hatches. It is good for photocopies and next to drawings made with a pen.' };
function setStyle(v) {
  style = v; try { localStorage.setItem('atools.um.style', v); } catch {}
  document.querySelectorAll('#style button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('styleHint').textContent = STYLE_HINT[v]; again();
}
document.querySelectorAll('#style button').forEach(b => b.onclick = () => setStyle(b.dataset.v));

// ---------- Loading ----------
const within = (p, ms) => Promise.race([p.catch(() => null), new Promise(r => setTimeout(r, ms, null))]);
const summary = more => { const N = data.N, n = N.stops.reduce((a, r) => a + r.c, 0), one = (v, a, b) => `${fmt(v)} ${v === 1 ? a : b}`; return `The area has ${one(N.n, 'building', 'buildings')}, ${fmt(N.street, 1)} km of streets, ${one(n, 'stop', 'stops')} and ${one(data.marks.length, 'landmark', 'landmarks')}${more || ''}.`; };
// With the stand-in (OpenStreetMap busy), a note says so; when OpenStreetMap answers later, a button there draws the sheets again
// with its data: not by itself, so that a sheet does not change while it is being read or printed.
function note(html, btn) { const n = $('osmNote'); n.hidden = !html; n.innerHTML = html || ''; if (btn) { const b = document.createElement('button'); b.className = 'btn'; b.id = 'osmUpdate'; b.style.marginTop = '8px'; b.textContent = 'Update the sheets'; b.onclick = btn; n.append(document.createElement('br'), b); } }
async function run(_, o = { ...site }, a = structuredClone(AREA)) {
  if (tab === 'map') pickScale(); let next = ''; const { w, h } = paperWindow(a), run0 = ++RUNS, mine = () => run0 === RUNS;
  $('run').disabled = true; $('status').textContent = ''; note('');
  try {
    await ATools.busyWhile('Making the sheets', async b => {
      let off = false; b.stop(() => { off = true; RUNS++; });
      const R = Math.max(w, h) / 2, ghP = within(ATGhsl.load(o, R).then(g => (g.cells ? g : null)), 25000), popP = within(ATGhsl.population(o, R), 25000);
      const onOsm = async j2 => {
        if (!mine() || !data || !data.fallback) return; const [g, pop] = await Promise.all([ghP, popP]);
        note('<b>The data from OpenStreetMap has arrived.</b> It has more detail than the map these sheets were drawn from.', async () => {
          const d = await build(j2, o, w, h, a, g, pop); d.fallback = j2.fallback; d.day = new Date().toISOString().slice(0, 10); data = d; note(''); $('status').textContent = summary(' (OpenStreetMap)'); again();
        });
      };
      const onGiveUp = () => { if (mine() && data && data.fallback) note('<b>These sheets use a map with less detail</b> for land use, stops and landmarks, because OpenStreetMap did not answer. Please make the sheets again later.'); };
      const [j, g, pop] = await Promise.all([ATools.overpass(query(o, w, h), 120000, { merge: true, onOsm, onGiveUp }), ghP, popP]); if (off) return;
      b.tell(0); const d = await build(j, o, w, h, a, g, pop, b.tell); if (off) return;
      d.fallback = j.fallback; d.day = new Date().toISOString().slice(0, 10);
      if (!d.buildings.length && !d.roads.length) { data = null; TABS.forEach(x => { x.disabled = x.dataset.t !== 'map'; }); showTab('map'); $('status').textContent = 'OpenStreetMap has nothing inside this area. Move it, or make it larger.'; return; }
      data = d; $('status').textContent = summary();
      if (data.fallback && $('osmNote').hidden) note(`<b>OpenStreetMap is busy</b>, so these sheets use ${data.fallback === 'overture' ? 'Overture Maps' : 'OpenFreeMap'}, which has less detail for land use, stops and landmarks. When OpenStreetMap answers, a button here will let you update the sheets.`);
      TABS.forEach(x => { x.disabled = false; }); ATools.track('urban-map/make');
      const want = tab !== 'map' ? tab : location.hash.slice(1); await pause(); showTab(want === 'atlas' || KINDS.includes(want) ? want : 'landuse'); next = OWN[want] ? want : '';
    });
  } catch (e) { if (!e.stopped) { console.warn(e); $('status').textContent = ATools.errorText(e, 'map data'); if (tab !== 'map') ATools.toast($('status').textContent); } }
  $('run').disabled = false; areaUi(); if (next) showTab(next);
}
$('run').onclick = () => run();

// ---------- Files ----------
const base = () => `urban-${ATools.slug(siteName() || 'site')}`;
const long = (title, work) => (data.buildings.length > 4000 ? ATools.busyWhile(title, work, { now: true }) : work());   // many buildings hold the page up for a moment
$('svg').onclick = () => long('Making the file', async () => ATools.download(`${base()}-${tab}-1-${scaleOf(tab)}.svg`, '<?xml version="1.0" encoding="UTF-8"?>\n' + sheetSvg(tab), 'image/svg+xml'));
$('png').onclick = () => ATools.busyWhile('Making the file', () => ATSheet.png(sheetSvg(tab), `${base()}-${tab}.png`, 300));
$('share').onclick = e => ATSheet.share(sheetSvg(tab), `${base()}-${tab}`, e.currentTarget);
$('csv').onclick = () => ATools.download(base() + '.csv', csvText(), 'text/csv');
$('geo').onclick = () => long('Making the file', async () => ATools.download(base() + '.geojson', geoText(), 'application/geo+json'));
$('toBoard').onclick = async () => { const c = ATSheet.crop(sheetSvg(tab)); await ATSheet.board.add({ title: TITLES[tab], sub: `1:${scaleOf(tab)}`, tool: 'Urban Analysis', site: siteName(), lat: data.o.lat, lng: data.o.lng, svg: c.svg, aspect: c.aspect, signs: signsOf(tab), sources: sourcesOf(tab) }); ATools.toast('Added to the board of the Site Board.'); };
// What a map needs beside itself on another sheet: its signs with their names, without the numbers and the notes.
function signsOf(kind) {
  const st = STYLES[style], P = 'sg' + (++clipN) + '-', rows = rowsOf(kind).groups.flatMap(g => g.rows).filter(r => r.sw); if (!rows.length || kind === 'atlas') return null;
  return { svg: (has() ? `<defs>${patterns(P, st.ink)}</defs>` : '') + rows.map((r, i) => sign(r.sw, 0, i * 4.7, P) + `<text x="8" y="${(i * 4.7 + 2.7).toFixed(1)}" font-size="2.8" fill="${st.ink}">${esc(cutText(r.label, 34))}</text>`).join(''), h: rows.length * 4.7 };
}
const sourcesOf = kind => (kind === 'walk' ? walkSources() : kind === 'growth' ? growSources() : sources(data)).replace(' Made with a_tools.', '');
function printSheets(kinds) { ATSheet.print(kinds.map(k => sheetSvg(k)), [PAGE.w, PAGE.h]); ATools.track('urban-map/print'); }
$('print1').onclick = () => long('Making the sheet', async () => printSheets([tab]));
// The walk and the growth are loaded for it when they were not opened yet; without them the other sheets are printed.
$('printAll').onclick = async () => { const more = []; for (const k of Object.keys(OWN)) if (OWN[k][0]() || await OWN[k][1]()) more.push(k); long('Making the sheets', async () => printSheets(['atlas', ...KINDS, ...more])); };

// ---------- The panel of a phone ----------
{
  let y0 = null, moved = false; const el = $('pull');
  el.addEventListener('pointerdown', e => { y0 = e.clientY; moved = false; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (y0 != null && Math.abs(e.clientY - y0) > 24) { low(e.clientY > y0); moved = true; } });
  el.addEventListener('pointerup', () => { y0 = null; }); el.addEventListener('click', () => { if (!moved) low($('um').classList.contains('tall')); moved = false; });
}
window.addEventListener('atools:theme', () => showArea());
setStyle(style); placeUi(); pickScale(); areaUi(true); showArea(); setTimeout(fitArea, 0);

// ---------- The Site Board ----------
// The Site Board opens this page out of sight and asks for sheets: { ask: 'sheets', kinds }. The answer has the maps without their
// frames, their signs, the sources and a few figures of the area; or { error }. Only a page of this site is answered.
if (parent !== window) {
  let first = null;
  addEventListener('message', async e => {
    const q = e.data; if (e.source !== parent || (e.origin !== location.origin && location.protocol !== 'file:') || !q || q.ask !== 'sheets') return;
    const say = o => parent.postMessage({ from: 'urban-analysis', ...o }, location.protocol === 'file:' ? '*' : location.origin);
    await (first = first || run()); if (!data) return say({ error: $('status').textContent || 'The maps could not be made.' });
    const N = data.N; pickScale();
    say({ sheets: q.kinds.filter(k => KINDS.includes(k)).map(k => { const c = ATSheet.crop(sheetSvg(k)); return { kind: k, title: TITLES[k], sub: `1:${scaleOf(k)}`, svg: c.svg, aspect: c.aspect, signs: signsOf(k) }; }),
      sources: sourcesOf('landuse'), fallback: !!data.fallback, area: areaText(data.area), cover: N.cover, figures: ['figure', 'density'].flatMap(keysOf) });
  });
}

