const $ = id => document.getElementById(id);
const { r1, MONTH_NAMES } = ATClimate;
let R = 500;

// ---------- Location ----------
const saved = ATools.getSite();
let site = saved || { lat: 41.0082, lng: 28.9784, name: 'Istanbul' };
const pick = ATools.baseMap('pick', [site.lat, site.lng], saved ? 14 : 11, { start: true });
const marker = L.circleMarker([site.lat, site.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#c8553d', fillOpacity: 1 }).addTo(pick);
function setSite(s, save = true) {
  site = s; marker.setLatLng([s.lat, s.lng]);
  $('where').textContent = (s.name ? s.name + ' · ' : '') + s.lat.toFixed(4) + ', ' + s.lng.toFixed(4);
  if (save) ATools.setSite(s);
}
setSite(site, false);
pick.on('click', e => setSite({ lat: e.latlng.lat, lng: e.latlng.lng }));
$('go').onclick = async () => {
  const q = $('q').value.trim(); if (!q) return;
  try { const s = await ATools.geocode(q); if (!s) return alert('This place was not found.'); pick.setView([s.lat, s.lng], 14); setSite(s); }
  catch { alert('The search did not work. Tap the map instead.'); }
};
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
document.querySelectorAll('#radius button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#radius button').forEach(x => x.classList.toggle('on', x === b)); R = +b.dataset.r;
});
const lastYear = new Date().getFullYear() - 1;
for (let y = lastYear; y >= lastYear - 10; y--) $('year').add(new Option(y, y));
$('title').addEventListener('input', () => $('bTitle').textContent = $('title').value.trim() || 'Site analysis');

// ---------- Sheet ----------
const wait = t => `<div class="wait">${t}</div>`;
const key = (v, label) => `<div><b>${v}</b>${label}</div>`;

async function make() {
  const s = site, year = +$('year').value;
  $('make').disabled = true;
  $('status').innerHTML = '<span class="spinner"></span>Loading buildings and a year of weather…';
  $('bTitle').textContent = $('title').value.trim() || 'Site analysis';
  const author = $('author').value.trim();
  $('bMeta').textContent = [s.name, `${s.lat.toFixed(4)}° ${s.lat >= 0 ? 'N' : 'S'}, ${Math.abs(s.lng).toFixed(4)}° ${s.lng >= 0 ? 'E' : 'W'}`, author, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · ');
  ['axo', 'wind', 'temp', 'rain'].forEach(id => $(id).innerHTML = wait('<span class="spinner"></span>Loading…'));
  $('fgSub').textContent = 'Loading buildings…';
  $('notes').innerHTML = ''; $('bKeys').innerHTML = '';

  // Sun is computed locally, so it appears at once.
  const drawSun = () => { $('sun').innerHTML = `<svg viewBox="0 0 300 300">${ATSun.pathSvg(s.lat, s.lng, { year, tz: d => ATSun.guessTz(s.lat, s.lng, d) })}</svg>`; };
  drawSun();
  const jun = s.lat >= 0 ? [6, 21] : [12, 21], dec = s.lat >= 0 ? [12, 21] : [6, 21];
  const sun = {
    longDay: ATSun.dayLength(s.lat, s.lng, year, ...jun), shortDay: ATSun.dayLength(s.lat, s.lng, year, ...dec),
    highNoon: ATSun.noonAltitude(s.lat, s.lng, year, ...jun), lowNoon: ATSun.noonAltitude(s.lat, s.lng, year, ...dec)
  };
  $('sunLegend').innerHTML = `<span><i style="background:#c0392b"></i>21 Jun</span><span><i style="background:#5d8a3c"></i>20 Mar</span><span><i style="background:#2f5d8a"></i>21 Dec</span><span id="sunClock">Times estimated from the longitude</span>`;
  ATSun.zone(s.lat, s.lng).then(z => { if (!z) return; drawSun(); $('sunClock').textContent = `Clock time of ${z.replace(/_/g, ' ')}, summer time included`; });

  const [fab, cli, gh] = await Promise.allSettled([ATFabric.load(s, R), ATClimate.fetchYear(s, year), ATData.context(s, Math.min(R, 250))]);
  const C = gh.status === 'fulfilled' ? gh.value : null, G = C && C.ghsl;
  const geo = fab.status === 'fulfilled' ? fab.value : null, d = cli.status === 'fulfilled' ? cli.value : null;

  let st = null;
  if (geo) {
    $('fg').innerHTML = ATFabric.svg(geo, { id: 'sheet' });
    st = ATFabric.stats(geo);
    $('fgSub').textContent = `${2 * R >= 1000 ? (2 * R / 1000) + ' km' : 2 * R + ' m'} square around the site · ${st.count.toLocaleString('en-US')} buildings`;
    $('fgLegend').innerHTML = `<span><i style="background:#111"></i>Buildings</span><span><i style="background:#c9c6bd"></i>Streets</span><span><i style="background:#dfe8d6"></i>Green</span><span><i style="background:#d6e3ee"></i>Water</span><span><i style="background:#c8553d;border-radius:50%"></i>Site</span>`;
    // Massing of the nearest 500 m, from the same download; unknown heights from GHSL, else 3 floors.
    const RA = Math.min(R, 250), ms = ATFabric.masses(geo.raw, s, RA, { defH: 9, floorH: 3, ghsl: G, heritage: C && C.heritage });
    const known = ms.filter(m => m.known).length;
    $('axo').innerHTML = `<svg viewBox="0 0 1000 820">${ATAxo.svg(ms, { R: RA, H: 820 })}</svg>`;
    try { // crop to the drawing so the model fills its panel
      const sv = $('axo').firstChild, n = sv.querySelector('.axo-n');
      if (n) n.remove();
      const bb = sv.getBBox(), m = 12;
      if (bb.width > 50) sv.setAttribute('viewBox', `${bb.x - m} ${bb.y - m} ${bb.width + 2 * m} ${bb.height + 2 * m}`);
      if (n) { n.setAttribute('transform', `translate(${bb.x + bb.width - 24} ${bb.y + 24})`); sv.appendChild(n); }
    } catch (e) {}
    $('axoSub').textContent = `${2 * RA} m square seen from the south-west · ${ms.length ? Math.round(100 * known / ms.length) : 0}% of heights from OSM, the rest 9 m`;
  } else {
    $('fgSub').textContent = ATools.errorText(fab.reason, 'buildings');
    $('axo').innerHTML = wait('No buildings to show.');
  }
  if (d) {
    $('wind').innerHTML = ATClimate.rose(d, 'year');
    $('windLegend').innerHTML = ATClimate.roseLegend();
    $('temp').innerHTML = ATClimate.chartTemp(d.months);
    $('rain').innerHTML = ATClimate.chartRainSun(d.months);
  } else {
    ['wind', 'temp', 'rain'].forEach(id => $(id).innerHTML = wait(ATools.errorText(cli.reason, 'weather data')));
  }

  // Key figures
  const keys = []; KEYS = [];
  if (d) {
    const { hot, cold } = ATClimate.extremes(d);
    keys.push(key(r1(d.mean) + ' °C', 'Mean temperature'), key(`${r1(d.months[hot].max)} / ${r1(d.months[cold].min)} °C`, `${MONTH_NAMES[hot]} max / ${MONTH_NAMES[cold]} min`),
      key(Math.round(d.rain) + ' mm', 'Rain per year'), key(Math.round(d.sun).toLocaleString('en-US') + ' kWh/m²', 'Solar per year'));
  }
  keys.push(key(`${r1(sun.longDay)} / ${r1(sun.shortDay)} h`, 'Longest / shortest day'), key(`${Math.round(sun.highNoon)}° / ${Math.round(sun.lowNoon)}°`, 'Noon sun summer / winter'));
  if (st) keys.push(key(Math.round(st.coverage * 100) + '%', 'Built coverage'), key(st.grain, `Grain · median ${Math.round(st.median)} m²`));
  $('bKeys').innerHTML = keys.join('');
  KEYS = keys.map(k => { const m = /<b>(.*?)<\/b>(.*)<\/div>/.exec(k); return m ? [m[2], m[1]] : null; }).filter(Boolean);

  // Notes: site fabric and sun first, then climate.
  const notes = [];
  if (st) notes.push(`<b>Buildings cover ${Math.round(st.coverage * 100)} % of the area.</b> ${st.coverage > .35 ? 'The buildings are close together. Look at the street fronts, courtyards and gaps before you place the new one.' : st.coverage > .15 ? 'There is space between the buildings. The new one can close the block or leave it open.' : 'There is much open space. The new building will be seen from far away, so views and landscape matter.'}`);
  notes.push(sun.lowNoon > 3
    ? `<b>Sun.</b> At noon the sun stands ${Math.round(sun.highNoon)}° high in summer and only ${Math.round(sun.lowNoon)}° in winter, so winter noon shadows are about ${r1(1 / Math.tan(sun.lowNoon * Math.PI / 180))} times the height of the building casting them.`
    : `<b>Sun.</b> The winter sun is very low (${Math.round(sun.lowNoon)}° at noon). For much of the year, daylight is more important than shade.`);
  if (d) notes.push(...ATClimate.notes(d));
  $('notes').innerHTML = notes.map((t, i) => `<li data-i="${i + 1}"><span>${t}</span></li>`).join('');
  $('bFoot').textContent = `Sources: © OpenStreetMap contributors${G ? ` · ${ATGhsl.names(G)} 2018, EC JRC (heights not in OSM)` : ''} · Open-Meteo, ERA5 reanalysis ${year} · sun position computed. Early design guidance, not for permits or engineering. Made with a_tools.`;

  $('status').textContent = geo && d ? 'Sheet ready.' : 'The sheet is ready without ' + [geo ? '' : `the buildings (${ATools.errorText(fab.reason, 'buildings')})`, d ? '' : `the wind and climate panels (${ATools.errorText(cli.reason, 'weather data')})`].filter(Boolean).join(' and ') + '. Press "Make sheet" to try again.';
  $('make').disabled = false;
  READY = { fg: !!geo, axo: !!geo, sun: true, wind: !!d, temp: !!d, rain: !!d, keys: KEYS.length > 0 }; META = { year, G: G ? { cells: G.cells, cls: !!G.cls } : null };
  ['print', 'svg', 'png'].forEach(id => $(id).disabled = false);
  compose();
}

$('make').onclick = () => { pick.atFull && pick.atFull(false); make(); };

// ---------- Composer ----------
// Panels drawn here (off screen, then inlined with their styles) and drawings kept from the other tools (ATSheet.board).
const BUILT = { fg: 'Figure-ground', axo: '3D context', sun: 'Sun path', wind: 'Wind rose', temp: 'Temperature', rain: 'Rain and sun', keys: 'Key figures' };
let KEYS = [], READY = {}, META = {}, EXT = [];
const PKEY = 'atools.sheet.panels';
let PL = (() => { try { return JSON.parse(localStorage.getItem(PKEY)) || null; } catch { return null; } })() || { order: Object.keys(BUILT), off: [] };
const savePL = () => { try { localStorage.setItem(PKEY, JSON.stringify(PL)); } catch {} };
async function loadExt() {
  try { EXT = await ATSheet.board.list(); } catch { EXT = []; }
  EXT.forEach(e => { if (!PL.order.includes(e.id)) PL.order.push(e.id); });
  Object.keys(BUILT).forEach(k => { if (!PL.order.includes(k)) PL.order.push(k); });
  PL.order = PL.order.filter(k => BUILT[k] || EXT.some(e => e.id === k));
  drawList();
}
function drawList() {
  $('plist').innerHTML = PL.order.map((k, i) => {
    const e = EXT.find(x => x.id === k), on = !PL.off.includes(k), name = BUILT[k] || e.title;
    return `<li class="${on ? '' : 'off'}${e ? ' ext' : ''}" data-k="${k}"><input type="checkbox"${on ? ' checked' : ''} aria-label="Show ${ATSheet.esc(name)}"><span class="nm">${ATSheet.esc(name)}${e ? `<small>${ATSheet.esc([e.tool, e.site].filter(Boolean).join(' · '))}</small>` : ''}</span>`
      + `<span class="acts"><button data-a="up" title="Move up"${i ? '' : ' disabled'}>▲</button><button data-a="down" title="Move down"${i < PL.order.length - 1 ? '' : ' disabled'}>▼</button>${e ? '<button data-a="rm" title="Remove from the board">×</button>' : ''}</span></li>`;
  }).join('');
  $('pHint').hidden = EXT.length > 0;
}
$('plist').addEventListener('click', async ev => {
  const li = ev.target.closest('li'); if (!li) return; const k = li.dataset.k, i = PL.order.indexOf(k), a = ev.target.dataset.a;
  if (ev.target.type === 'checkbox') PL.off = ev.target.checked ? PL.off.filter(x => x !== k) : PL.off.concat(k);
  else if (a === 'up' && i > 0) [PL.order[i - 1], PL.order[i]] = [PL.order[i], PL.order[i - 1]];
  else if (a === 'down' && i < PL.order.length - 1) [PL.order[i + 1], PL.order[i]] = [PL.order[i], PL.order[i + 1]];
  else if (a === 'rm') { await ATSheet.board.remove(k); PL.order = PL.order.filter(x => x !== k); EXT = EXT.filter(x => x.id !== k); }
  else return;
  savePL(); drawList(); compose();
});
const svgOf = id => { const el = $(id); const sv = el && (el.tagName.toLowerCase() === 'svg' ? el : el.querySelector('svg')); return sv ? ATSheet.inline(sv) : null; };
function panelOf(k) {
  const e = EXT.find(x => x.id === k);
  if (e) return { title: e.title, sub: [e.sub, e.site].filter(Boolean).join(' · '), body: e.svg, aspect: e.aspect };
  if (!READY[k]) return null;
  const sub = id => ($(id) || {}).textContent || '';
  if (k === 'fg') return { title: BUILT.fg, sub: sub('fgSub'), body: svgOf('fg') };
  if (k === 'axo') return { title: BUILT.axo, sub: sub('axoSub'), body: svgOf('axo') };
  if (k === 'sun') return { title: BUILT.sun, sub: '21 Dec, 20 Mar, 21 Jun · rings at 0°, 30°, 60°', body: svgOf('sun') };
  if (k === 'wind') return { title: BUILT.wind, sub: `Hours by direction and speed (m/s), ${META.year}`, body: svgOf('wind') };
  if (k === 'temp') return { title: BUILT.temp, sub: 'Daily min–max, monthly mean, comfort 18–26 °C', body: svgOf('temp') };
  if (k === 'rain') return { title: BUILT.rain, sub: 'Monthly rain (mm), daily solar radiation (kWh/m²)', body: svgOf('rain') };
  if (k === 'keys') return { title: BUILT.keys, body: ATSheet.table([['Figure', 'Value'], ...KEYS]) };
}
const paperPick = ATSheet.picker($('paper'), () => { compose(); paperSum(); });
const paperSum = () => { const p = paperPick.get(); $('makeSum').textContent = `${p.paper === 'auto' ? 'A3' : p.paper} ${p.orient}`; }; paperSum();
function sheet() {
  const p = paperPick.get(), on = PL.order.filter(k => !PL.off.includes(k)), s = site;
  const legend = [...(on.includes('fg') && READY.fg ? [['Buildings', '#111'], ['Streets', '#c9c6bd'], ['Green', '#dfe8d6'], ['Water', '#d6e3ee']] : []),
    ...(on.includes('sun') ? [['Sun 21 Jun', '#c0392b', 'line'], ['Sun 20 Mar', '#5d8a3c', 'line'], ['Sun 21 Dec', '#2f5d8a', 'line']] : []),
    ...(on.includes('temp') && READY.temp ? [['Temperature min–max', '#f3c9bd'], ['Monthly mean', '#c8553d', 'line'], ['Comfort 18–26 °C', '#e6efe0']] : []),
    ...(on.includes('rain') && READY.rain ? [['Rain', '#5e8cb8'], ['Solar radiation', '#e0a23a']] : [])];
  const sw = ATSheet.swatches(legend), notes = [...document.querySelectorAll('#notes li')].map(li => li.textContent.replace(/\s+/g, ' ').trim());
  return ATSheet.page({ w: p.w, h: p.h, kicker: 'Site analysis', title: $('title').value.trim() || 'Site analysis', subtitle: [$('author').value.trim(), s.name].filter(Boolean).join(' · '),
    site: s.name || '', coords: ATSheet.coords(s.lat, s.lng), north: false, legend: legend.length ? sw.svg : undefined, legendW: sw.w, legendH: sw.h, notes,
    sources: `© OpenStreetMap contributors (ODbL)${META.G ? `; ${ATGhsl.names(META.G)} 2018, EC JRC (heights not in OSM)` : ''}; Open-Meteo, ERA5 reanalysis ${META.year || ''}; sun position computed${EXT.some(e => !PL.off.includes(e.id)) ? '; other drawings as credited on their own sheets' : ''}. Early design guidance. Made with a_tools.`,
    panels: on.map(panelOf).filter(Boolean) });
}
function compose() {
  if (!Object.keys(READY).length && !EXT.some(e => !PL.off.includes(e.id))) return;
  const sv = sheet(); $('view').innerHTML = sv; const el = $('view').firstElementChild; el.removeAttribute('width'); el.removeAttribute('height');
  ['print', 'svg', 'png'].forEach(id => $(id).disabled = false);
}
const fname = () => 'site-sheet-' + ATools.slug($('title').value.trim() || site.name || 'site');
$('print').onclick = () => { const p = paperPick.get(); ATSheet.print(sheet(), [p.w, p.h]); ATools.track && ATools.track('site-sheet/print'); };
$('svg').onclick = () => ATSheet.saveSvg(sheet(), fname() + '.svg');
$('png').onclick = () => ATSheet.png(sheet(), fname() + '.png', 200);
['title', 'author'].forEach(id => $(id).addEventListener('change', compose));
loadExt().then(compose);
window.addEventListener('focus', () => loadExt().then(compose));
