// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Board: the maps of the Urban Analysis, the sun and weather charts, and the drawings kept from the other tools, on one sheet.
const $ = id => document.getElementById(id);
const { r1, MONTH_NAMES } = ATClimate;

// ---------- Place, area, weather ----------
const saved = ATools.getSite();
let site = saved || { lat: 41.0082, lng: 28.9784, name: 'Istanbul' };
const pick = ATools.baseMap('pick', [site.lat, site.lng], saved ? 14 : 11, { start: true });
const marker = L.circleMarker([site.lat, site.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#c8553d', fillOpacity: 1 }).addTo(pick);
function setSite(s) { site = s; marker.setLatLng([s.lat, s.lng]); areaUi(); drawList(); }
// The area is the one of the Urban Analysis and the Site Model (ATools.getArea): a side of 500 m until one is chosen.
function areaUi() {
  const a = ATools.getArea() || 's500'; document.querySelectorAll('#radius button').forEach(b => b.classList.toggle('on', b.dataset.r === a));
  $('areaNow').textContent = /^s(500|1000)$/.test(a) ? '' : 'The maps use the area that you chose in Urban Analysis or in Site Model.'; $('areaNow').hidden = !$('areaNow').textContent;
  const q = new URLSearchParams({ at: `${site.lat.toFixed(5)},${site.lng.toFixed(5)}` }); if (site.name) q.set('n', site.name); $('toModel').href = '../terrain-model/index.html#' + q;
}
document.querySelectorAll('#radius button').forEach(b => b.onclick = () => { ATools.setSite(site); ATools.setArea(b.dataset.r); areaUi(); });
const lastYear = new Date().getFullYear() - 1, TEN = `${lastYear - 9}–${lastYear}`;
$('year').add(new Option(`Average of ${TEN}`, 'avg'));
for (let y = lastYear; y >= lastYear - 10; y--) $('year').add(new Option(y, y));

// ---------- The maps of the Urban Analysis ----------
// Its page is opened out of sight at this place and asked for sheets (the end of tools/urban-map/tool.js). It stays open until the
// next "Make sheet", so that a map chosen later is drawn at once.
let frame = null, MAPS = {}, URBAN = null;
function openMaps() {
  if (frame) frame.remove(); MAPS = {}; URBAN = null; ATools.setSite(site); if (!ATools.getArea()) ATools.setArea('s500');
  frame = document.createElement('iframe'); frame.id = 'maps'; frame.tabIndex = -1; frame.title = 'Urban Analysis'; frame.setAttribute('aria-hidden', 'true');
  const f = frame, ready = new Promise(r => { f.onload = r; }); f.src = '../urban-map/index.html'; $('board').after(f); return ready;
}
function askMaps(kinds) {
  const f = frame, same = location.protocol !== 'file:';
  return new Promise((res, rej) => {
    const end = (fn, v) => { removeEventListener('message', on); clearTimeout(t); fn(v); }, t = setTimeout(() => end(rej, new Error('timeout')), 180000);
    const on = e => {
      if (!f.contentWindow || e.source !== f.contentWindow || (same && e.origin !== location.origin) || !e.data || e.data.from !== 'urban-analysis') return;
      if (e.data.error) return end(rej, Object.assign(new Error(e.data.error), { why: e.data.error }));
      URBAN = e.data; e.data.sheets.forEach(s => { MAPS[s.kind] = own(s, s.kind); }); end(res);
    };
    addEventListener('message', on); f.contentWindow.postMessage({ ask: 'sheets', kinds }, same ? location.origin : '*');
  });
}
const mapsOn = () => Object.keys(FROM_URBAN).filter(k => !PL.off.includes(k));

// ---------- Sheet ----------
const key = (v, label) => [label, v];
let KEYS = [], NOTES = [], READY = {}, META = {}, EXT = [], RUN = 0;
async function make() {
  const s = site, y = $('year').value, me = ++RUN, year = y === 'avg' ? lastYear : +y, bad = [];
  $('make').disabled = true; READY = {}; KEYS = []; NOTES = []; META = { years: y === 'avg' ? TEN : y, at: s };
  $('status').innerHTML = '<span class="spinner"></span>The maps and the weather are loading…';

  // Sun is computed locally, so it appears at once.
  const drawSun = () => { $('sun').innerHTML = `<svg viewBox="0 0 300 300">${ATSun.pathSvg(s.lat, s.lng, { year, tz: d => ATSun.guessTz(s.lat, s.lng, d) })}</svg>`; };
  drawSun(); READY.sun = true; META.clock = 'Hours from the longitude';
  const jun = s.lat >= 0 ? [6, 21] : [12, 21], dec = s.lat >= 0 ? [12, 21] : [6, 21];
  const sun = {
    longDay: ATSun.dayLength(s.lat, s.lng, year, ...jun), shortDay: ATSun.dayLength(s.lat, s.lng, year, ...dec),
    highNoon: ATSun.noonAltitude(s.lat, s.lng, year, ...jun), lowNoon: ATSun.noonAltitude(s.lat, s.lng, year, ...dec)
  };
  ATSun.zone(s.lat, s.lng).then(z => { if (!z || me !== RUN) return; drawSun(); META.clock = `Hours: ${z.replace(/_/g, ' ')}`; compose(); });

  let d = null;
  const figures = () => {
    const keys = [], notes = [], hot = d && ATClimate.extremes(d).hot, cold = d && ATClimate.extremes(d).cold;
    if (URBAN) keys.push(...URBAN.figures);
    if (d) keys.push(key(r1(d.mean) + ' °C', 'Mean temperature'), key(`${r1(d.months[hot].max)} °C`, `Warmest days, ${MONTH_NAMES[hot]}`), key(`${r1(d.months[cold].min)} °C`, `Coldest nights, ${MONTH_NAMES[cold]}`),
      key(Math.round(d.rain).toLocaleString('en-US') + ' mm', 'Rain per year'), key(Math.round(d.sun).toLocaleString('en-US') + ' kWh/m²', 'Sun energy per year'));
    keys.push(key(`${r1(sun.longDay)} h and ${r1(sun.shortDay)} h`, 'Longest and shortest day'), key(`${Math.round(sun.highNoon)}° and ${Math.round(sun.lowNoon)}°`, 'Noon sun in summer and in winter'));
    if (URBAN) { const c = URBAN.cover; notes.push(`Buildings cover ${Math.round(c * 100)} % of the area. ${c > .35 ? 'They are close together. Look at the street fronts, courtyards and gaps before you place the new one.' : c > .15 ? 'There is space between them. The new one can close the block or leave it open.' : 'There is much open space. The new building will be seen from far away, so views and landscape matter.'}`); }
    notes.push(sun.lowNoon > 3
      ? `At noon the sun stands ${Math.round(sun.highNoon)}° high in summer and only ${Math.round(sun.lowNoon)}° in winter, so winter noon shadows are about ${r1(1 / Math.tan(sun.lowNoon * Math.PI / 180))} times the height of the building casting them.`
      : `The winter sun is very low (${Math.round(sun.lowNoon)}° at noon). For much of the year, daylight is more important than shade.`);
    if (d) notes.push(...ATClimate.notes(d).map(t => t.replace(/<[^>]+>/g, '')));
    KEYS = keys; NOTES = notes; READY.keys = true;
  };
  figures(); compose();
  const arrived = () => { if (me === RUN) { figures(); compose(); } };
  await Promise.all([
    openMaps().then(() => askMaps(mapsOn())).then(arrived, e => bad.push(`the maps (${e.why || 'Urban Analysis did not answer in time.'})`)),
    (y === 'avg' ? ATClimate.fetchYears(s, lastYear - 9, lastYear) : ATClimate.fetchYear(s, year)).then(v => {
      if (me !== RUN) return; d = v; $('wind').innerHTML = ATClimate.rose(d, 'year'); $('temp').innerHTML = ATClimate.chartTemp(d.months); $('rain').innerHTML = ATClimate.chartRainSun(d.months);
      READY.wind = READY.temp = READY.rain = true; arrived();
    }, e => bad.push(`the wind and the weather (${ATools.errorText(e, 'weather data')})`))
  ]);
  $('make').disabled = false; if (me !== RUN) return;
  $('status').textContent = bad.length ? `The sheet is ready without ${bad.join(' and ')} Press “Make sheet” to try again.` : 'The sheet is ready.' + (URBAN && URBAN.fallback ? ' OpenStreetMap is busy, so the maps have less detail for land use, stops and landmarks. Please make the sheet again later.' : '');
  if (matchMedia('(max-width: 820px)').matches && !$('acts').hidden) $('acts').scrollIntoView({ behavior: 'smooth' });   // on a phone the sheet is under the panel
}
$('make').onclick = () => { pick.atFull && pick.atFull(false); make(); };

// ---------- Composer ----------
const FROM_URBAN = { landuse: 'Land use', figure: 'Figure-ground', transport: 'Transport', open: 'Open space', landmarks: 'Landmarks', density: 'Density' };
const BUILT = { ...FROM_URBAN, sun: 'Sun path', wind: 'Wind rose', temp: 'Temperature', rain: 'Rain and sun', keys: 'Key figures' };
const PKEY = 'atools.sheet.panels', FIRST = { order: Object.keys(BUILT), off: ['transport', 'open', 'landmarks', 'density'] };
let PL = (() => { try { return JSON.parse(localStorage.getItem(PKEY)) || null; } catch { return null; } })() || FIRST;
if (!PL.order.includes('landuse')) PL = { order: [...Object.keys(FROM_URBAN), ...PL.order.filter(k => !FROM_URBAN[k])], off: PL.off.filter(k => !FROM_URBAN[k]).concat(FIRST.off) };   // a list from before the maps came from the Urban Analysis
const savePL = () => { try { localStorage.setItem(PKEY, JSON.stringify(PL)); } catch {} };
// The ids inside a drawing are its own on this page: two drawings may have been made with the same ones.
function own(x, k) { const P = `p${k}-`, f = t => t.replace(/\bid="/g, `id="${P}`).replace(/url\(#/g, `url(#${P}`).replace(/href="#/g, `href="#${P}`); return { ...x, svg: f(x.svg), signs: x.signs && { ...x.signs, svg: f(x.signs.svg) } }; }
// A drawing says its scale as "1:2000" in its line; its view box is in millimetres of its own sheet.
function onSheet(x) { const m = /(?:^|, )1:([\d,]+)/.exec(x.sub || ''), vb = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(x.svg); return m && vb ? { scale: +m[1].replace(/,/g, ''), mm: +vb[1], sub: x.sub.replace(m[0], '') } : { sub: x.sub }; }
const away = e => e.lat != null && Math.hypot((e.lat - site.lat) * 111, (e.lng - site.lng) * 111 * Math.cos(site.lat * Math.PI / 180)) > 1;
async function loadExt() {
  try { EXT = (await ATSheet.board.list()).map(e => own(e, e.id)); } catch { EXT = []; }
  EXT.forEach(e => { if (!PL.order.includes(e.id)) PL.order.push(e.id); });
  Object.keys(BUILT).forEach(k => { if (!PL.order.includes(k)) PL.order.push(k); });
  PL.order = PL.order.filter(k => BUILT[k] || EXT.some(e => e.id === k));
  drawList();
}
function drawList() {
  $('plist').innerHTML = PL.order.map((k, i) => {
    const e = EXT.find(x => x.id === k), on = !PL.off.includes(k), name = BUILT[k] || e.title, from = e ? [e.tool, e.site, away(e) && 'another place'].filter(Boolean).join(' · ') : FROM_URBAN[k] ? 'Urban Analysis' : '';
    return `<li class="${on ? '' : 'off'}${e ? ' ext' : ''}" data-k="${k}"><input type="checkbox"${on ? ' checked' : ''} aria-label="Show ${ATSheet.esc(name)}"><span class="nm">${ATSheet.esc(name)}${from ? `<small>${ATSheet.esc(from)}</small>` : ''}</span>`
      + `<span class="acts"><button data-a="up" title="Move up"${i ? '' : ' disabled'}>▲</button><button data-a="down" title="Move down"${i < PL.order.length - 1 ? '' : ' disabled'}>▼</button>${e ? '<button data-a="rm" title="Remove from the board">×</button>' : ''}</span></li>`;
  }).join('');
}
$('plist').addEventListener('click', async ev => {
  const li = ev.target.closest('li'); if (!li) return; const k = li.dataset.k, i = PL.order.indexOf(k), a = ev.target.dataset.a;
  if (ev.target.type === 'checkbox') PL.off = ev.target.checked ? PL.off.filter(x => x !== k) : PL.off.concat(k);
  else if (a === 'up' && i > 0) [PL.order[i - 1], PL.order[i]] = [PL.order[i], PL.order[i - 1]];
  else if (a === 'down' && i < PL.order.length - 1) [PL.order[i + 1], PL.order[i]] = [PL.order[i], PL.order[i + 1]];
  else if (a === 'rm') { await ATSheet.board.remove(k); PL.order = PL.order.filter(x => x !== k); EXT = EXT.filter(x => x.id !== k); }
  else return;
  savePL(); drawList(); compose();
  if (URBAN && FROM_URBAN[k] && !PL.off.includes(k) && !MAPS[k]) { try { await askMaps([k]); compose(); } catch { $('status').textContent = 'This map could not be made. Press “Make sheet” to try again.'; } }
});
const svgOf = id => { const sv = $(id).querySelector('svg'); return sv ? ATSheet.inline(sv) : null; };
function panelOf(k) {
  const e = EXT.find(x => x.id === k) || MAPS[k];
  if (e) { const o = onSheet(e); return { title: e.title, ...o, sub: [o.sub, e.site, FROM_URBAN[k] && `${URBAN.area}, north is up`].filter(Boolean).join(', '), body: e.svg, aspect: e.aspect }; }
  if (!READY[k]) return null;
  if (k === 'sun') return { title: BUILT.sun, sub: META.clock, body: svgOf('sun') };
  if (k === 'wind') return { title: BUILT.wind, sub: `Share of hours, ${META.years}`, body: svgOf('wind') };
  if (k === 'temp') return { title: BUILT.temp, sub: `Lowest, mean and highest, ${META.years}`, body: svgOf('temp') };
  if (k === 'rain') return { title: BUILT.rain, sub: `mm a month, kWh/m² a day`, body: svgOf('rain') };
  if (k === 'keys') return { title: BUILT.keys, body: keyTable() };
}
// The figures in two columns, so that they stay readable beside the charts.
function keyTable() { const n = Math.ceil(KEYS.length / 2); return ATSheet.table([['Figure', 'Value', 'Figure', 'Value'], ...KEYS.slice(0, n).map((k, i) => [...k, ...(KEYS[n + i] || ['', ''])])]); }
const paperPick = ATSheet.picker($('paper'), () => { compose(); paperSum(); });
const paperSum = () => { const p = paperPick.get(); $('makeSum').textContent = `${p.paper === 'auto' ? 'A3' : p.paper} ${p.orient}`; }; paperSum();
// The legend: a group for every panel that has signs, in two columns.
function legendOf(on) {
  const sw = rows => { const l = ATSheet.swatches(rows); return { svg: l.svg, h: l.h }; }, G = [];
  const wind = () => { const b = document.createElement('div'); b.innerHTML = ATClimate.roseLegend(); return sw([...b.querySelectorAll('span')].map(x => [x.textContent.trim(), x.querySelector('i').style.background])); };
  on.forEach(k => {
    const e = EXT.find(x => x.id === k) || MAPS[k];
    if (e) { if (e.signs) G.push([e.title, e.signs]); return; } if (!READY[k]) return;
    if (k === 'sun') G.push([BUILT.sun, sw([['21 Jun', '#c0392b', 'line'], ['20 Mar', '#5d8a3c', 'line'], ['21 Dec', '#2f5d8a', 'line']])]);
    if (k === 'wind') G.push([BUILT.wind + ' (m/s)', wind()]);
    if (k === 'temp') G.push([BUILT.temp, sw([['Lowest to highest', '#f3c9bd'], ['Mean of the month', '#c8553d', 'line'], ['Comfortable, 18–26 °C', '#e6efe0']])]);
    if (k === 'rain') G.push([BUILT.rain, sw([['Rain', '#5e8cb8'], ['Sun energy', '#e0a23a']])]);
  });
  if (!G.length) return null; const Y = [0, 0], W = 66; let svg = '';
  G.forEach(([t, l]) => { const c = Y[1] < Y[0] ? 1 : 0; svg += `<g transform="translate(${c * W} ${Y[c].toFixed(1)})"><text y="2.6" font-size="2.8" font-weight="650">${ATSheet.esc(t)}</text><g transform="translate(0 5)">${l.svg}</g></g>`; Y[c] += l.h + 9; });
  return { svg, w: 2 * W - 4, h: Math.max(...Y) };
}
// The maps and drawings take the upper part of the sheet, the charts and figures a band under them.
function arrange(on, A, k) {
  const list = on.map(x => { const p = panelOf(x); return p && { ...p, map: !BUILT[x] || !!FROM_URBAN[x] }; }).filter(Boolean), maps = list.filter(p => p.map), charts = list.filter(p => !p.map); let n = 0;
  [...maps, ...charts].forEach(p => { p.no = ++n; }); if (!maps.length || !charts.length) return ATSheet.panels(list, A, { k });
  const gap = 7 * k, h = (A.h - gap) * 0.4; return ATSheet.panels(maps, { ...A, h: A.h - gap - h }, { k }) + ATSheet.panels(charts, { ...A, y: A.y + A.h - h, h }, { k });
}
function sheet() {
  const p = paperPick.get(), on = PL.order.filter(k => !PL.off.includes(k)), s = META.at || site, L = legendOf(on), has = k => on.includes(k) && READY[k];
  const from = [...new Set([on.some(k => MAPS[k]) && URBAN.sources, ...on.map(k => (EXT.find(x => x.id === k) || {}).sources), (has('wind') || has('temp') || has('rain') || has('keys')) && META.years && `Weather: Open-Meteo, ERA5 ${META.years} (CC BY 4.0)`, has('sun') && 'The position of the sun is calculated',
    on.some(k => EXT.some(x => x.id === k && !x.sources)) && 'Other drawings: © OpenStreetMap contributors (ODbL) and the sources on their own sheets'].filter(Boolean).map(t => t.replace(/\.$/, '')))];
  return ATSheet.page({ w: p.w, h: p.h, kicker: 'Site analysis', title: $('title').value.trim() || 'Site analysis', subtitle: [$('author').value.trim(), s.name].filter(Boolean).join(' · '),
    site: s.name || '', coords: ATSheet.coords(s.lat, s.lng), north: false, legend: L ? L.svg : undefined, legendW: L && L.w, legendH: L && L.h, notes: NOTES,
    sources: `${from.join('. ')}. For early design, not for permits. Made with a_tools.`, scale: 'As shown', draw: A => arrange(on, A, Math.max(0.8, Math.min(1.6, ATSheet.layout(p.w, p.h).k))) });
}
function compose() {
  if (!Object.keys(READY).length && !EXT.some(e => !PL.off.includes(e.id))) return;
  const sv = sheet(); $('view').innerHTML = sv; const el = $('view').firstElementChild; el.removeAttribute('width'); el.removeAttribute('height');
  ['print', 'svg', 'png', 'share'].forEach(id => $(id).disabled = false); $('acts').hidden = false;
}
const fname = () => 'site-sheet-' + ATools.slug($('title').value.trim() || site.name || 'site');
$('print').onclick = () => { const p = paperPick.get(); ATSheet.print(sheet(), [p.w, p.h]); ATools.track && ATools.track('site-sheet/print'); };
$('svg').onclick = () => ATSheet.saveSvg(sheet(), fname() + '.svg');
$('png').onclick = () => ATSheet.png(sheet(), fname() + '.png', 200);
$('share').onclick = e => ATSheet.share(sheet(), fname(), e.currentTarget);
['title', 'author'].forEach(id => $(id).addEventListener('change', compose));
areaUi(); loadExt().then(compose);
window.addEventListener('focus', () => { areaUi(); loadExt().then(compose); });
ATPlace.mount({ map: pick, zoom: 14, onChange: setSite });
