// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
const $ = id => document.getElementById(id);
const { MONTH_NAMES, chartTemp, chartHeat, chartComfort, chartRainSun, r1 } = ATClimate;
let data = null, shown = null, windSeason = 'year', run = 0;

// ---------- Location ----------
const saved = ATools.getSite();
let site = saved || { lat: 41.0082, lng: 28.9784, name: 'Istanbul' };
const pick = ATools.baseMap('pick', [site.lat, site.lng], saved ? 12 : 10, { start: true });
const marker = L.circleMarker([site.lat, site.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#c8553d', fillOpacity: 1 }).addTo(pick);
function setSite(s) { site = s; marker.setLatLng([s.lat, s.lng]); if (!$('load').disabled) otherPlace(); }
// The figures stay on the page when the place changes: say which place they are of. The sheet carries that place too.
const nameOf = s => s.name || 'the place you chose first';
function otherPlace() {
  if (!shown) return; const same = shown.lat === site.lat && shown.lng === site.lng;
  $('status').textContent = same ? '' : `The figures on this page are still those of ${nameOf(shown)}. Press “Analyse climate” to load the new place.`;
}
ATPlace.mount({ map: pick, zoom: 11, onChange: setSite });
// The average of the last ten whole years comes first; any of them can be looked at by itself.
const lastYear = new Date().getFullYear() - 1, TEN = `${lastYear - 9}–${lastYear}`;
$('year').add(new Option(`Average of ${TEN}`, 'avg'));
for (let y = lastYear; y >= lastYear - 10; y--) $('year').add(new Option(y, y));
const yearSum = () => { $('loadSum').textContent = $('year').value === 'avg' ? TEN : $('year').value; }; yearSum(); $('year').addEventListener('change', yearSum);

// ---------- Data ----------
async function load() {
  const y = $('year').value, me = ++run, label = y === 'avg' ? TEN : y, here = site;
  $('status').innerHTML = `<span class="spinner"></span>Loading the weather of ${label}…`;
  document.querySelectorAll('#cres .stat b').forEach(b => { b.textContent = '–'; });   // never the figures of another place
  $('wHead').textContent = y === 'avg' ? `Weather, the average of ${TEN}` : `Weather of ${y}`;
  const more = Promise.allSettled([ATClimate.fetchAir(here), ATHazards.quakes(here, 150), ATHazards.faults(here, 150)]);
  more.then(R => { if (me === run) hazardStats(R); });
  $('load').disabled = $('print').disabled = true;
  try {
    data = y === 'avg' ? await ATClimate.fetchYears(here, lastYear - 9, lastYear) : await ATClimate.fetchYear(here, y);
    $('status').textContent = `Loaded ${data.n.toLocaleString('en-US')} hours for ${label}.`;
    shown = here; render(); if (site !== here) otherPlace();
  } catch (e) {
    data = null; shown = here;
    // The other cards (hazards, climate to 2050, air quality) come from other servers: show them anyway.
    $('status').textContent = ATools.errorText(e, 'weather data') + ' The cards below come from other sources.';
    $('sheet').innerHTML = '';
  }
  extras(more, here);
  $('load').disabled = $('print').disabled = false;
}

// The hazards at the top of the page: each figure leads to its card.
function hazardStats([A, Q, F]) {
  const top = Q.status === 'fulfilled' && Q.value.slice().sort((a, b) => b.mag - a.mag)[0], f = F.status === 'fulfilled' && F.value[0];
  const air = A.status === 'fulfilled' && worstAir(A.value);
  $('hQuake').textContent = top ? `M${top.mag.toFixed(1)} (${top.year}), ${Math.round(top.km)} km away` : Q.status === 'fulfilled' ? 'None over M4.5' : '–';
  $('hFault').textContent = f ? (f.km < 1 ? 'Under 1 km' : `${f.km < 10 ? r1(f.km) : Math.round(f.km)} km`) : F.status === 'fulfilled' ? 'None within 150 km' : '–';
  $('hAir').textContent = air ? `${air.name.replace(/ \(.*/, '')}, ${r1(air.mean / air.year)} times` : '–';
}
const worstAir = a => a.slice().sort((x, y) => y.mean / y.year - x.mean / x.year)[0];
document.querySelectorAll('#hStats .stat').forEach(b => { b.onclick = () => { const c = $(b.dataset.to); if (c) c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }; });

// Hazards, air quality and the future climate: three more cards under the weather.
async function extras(more, site) {
  const add = (id, h, sub) => { const c = document.createElement('div'); c.className = 'card wide'; c.id = id; c.innerHTML = `<h3>${h}</h3><p class="sub">${sub}</p><div class="body"><span class="spinner"></span>Loading…</div>`; $('sheet').appendChild(c); return c.querySelector('.body'); };
  const hb = add('cHaz', 'Ground hazards', 'Earthquakes of magnitude 4.5+ since 1900 (USGS) and active faults (GEM) within 150 km; circles grow with magnitude');
  const fb = add('cFuture', 'Climate to 2050', 'Annual mean temperature (thin line, the mean of each ten years in red) and days over 30 °C (bars), 2005–2014 against 2041–2050, model EC-Earth3P-HR (CMIP6 HighResMIP, high emissions)');
  const ab = add('cAir', 'Air quality, last three months', 'Daily means from the Copernicus Atmosphere Monitoring Service (CAMS, about 11 km in Europe, 40 km elsewhere), against the WHO 2021 guidelines');
  const [A, Qs, Fs] = await more;
  // The projection is a heavy request for the weather server: only on demand.
  fb.innerHTML = '<button class="btn" type="button" id="futLoad">Load the projection</button> <span class="hint">This is a large download. The weather server allows only a few an hour.</span>';
  $('futLoad').onclick = async () => { fb.innerHTML = '<span class="spinner"></span>Loading…'; future(await ATClimate.fetchFuture(site).then(value => ({ status: 'fulfilled', value }), reason => ({ status: 'rejected', reason }))); };
  if (Qs.status === 'fulfilled' || Fs.status === 'fulfilled') { const q = Qs.status === 'fulfilled' ? Qs.value : [], f = Fs.status === 'fulfilled' ? Fs.value : [];
    hb.innerHTML = `<div style="display:grid;grid-template-columns:minmax(0,300px) 1fr;gap:18px;align-items:start">${ATHazards.svg(q, f, 150)}<ul class="notes">${ATHazards.notes(q, f).map((t, i) => `<li data-i="${i + 1}"><span>${t}</span></li>`).join('')}</ul></div>`
      + (Qs.status !== 'fulfilled' ? `<p class="hint">${ATools.errorText(Qs.reason, 'the earthquake catalogue')}</p>` : '') + (Fs.status !== 'fulfilled' ? `<p class="hint">${ATools.errorText(Fs.reason, 'the fault map')}</p>` : ''); }
  else hb.textContent = ATools.errorText(Qs.reason, 'earthquake and fault data');
  const future = F => {
  if (F.status === 'fulfilled') { const f = F.value, d = f.fut.t - f.base.t;
    fb.innerHTML = ATClimate.chartFuture(f) + `<ul class="notes" style="margin-top:10px"><li data-i="1"><span><b>${d >= 0 ? '+' : ''}${r1(d)} °C</b> warmer on average in 2041–2050 than in 2005–2014 (${r1(f.base.t)} → ${r1(f.fut.t)} °C).</span></li>`
      + `<li data-i="2"><span><b>${Math.round(f.base.hot)} → ${Math.round(f.fut.hot)}</b> days a year over 30 °C. ${f.fut.hot - f.base.hot > 10 ? 'The building will need shade, cooling at night and cool places outdoors.' : 'There will be few extra hot days, but the windows still need shade.'}</span></li>`
      + `<li data-i="3"><span>Rain ${Math.round(f.base.rain)} → ${Math.round(f.fut.rain)} mm a year. This comes from one climate model and one scenario, so the numbers are only a guide.</span></li></ul>`; }
  else fb.textContent = ATools.errorText(F.reason, 'the climate projection');
  };
  if (A.status === 'fulfilled' && A.value.length) { const a = A.value, worst = worstAir(a);
    ab.innerHTML = ATClimate.chartAir(a) + `<p class="hint">${worst.mean > worst.year ? `${worst.name} is the main concern here (${Math.round(worst.mean)} µg/m³, WHO annual guideline ${worst.year}). Keep bedrooms and air intakes away from the busiest road, and think about filtering the air.` : 'All four pollutants are within the WHO annual guidelines on average.'} These are only three months, so the average of the year can be different.</p>`; }
  else ab.textContent = ATools.errorText(A.reason, 'air quality data');
}

// ---------- Render ----------
function render() {
  const d = data, ms = d.months;
  const { hot, cold } = ATClimate.extremes(d), many = d.years.length > 1;
  $('hHeat').textContent = Math.round(d.over30);
  $('kT').textContent = r1(d.mean) + ' °C';
  $('kRange').textContent = r1(d.range) + ' °C';
  $('kHot').textContent = `${MONTH_NAMES[hot]} ${r1(ms[hot].max)} °C`;
  $('kCold').textContent = `${MONTH_NAMES[cold]} ${r1(ms[cold].min)} °C`;
  $('kHDD').textContent = Math.round(d.hdd).toLocaleString('en-US');
  $('kCDD').textContent = Math.round(d.cdd).toLocaleString('en-US');
  $('kRain').textContent = Math.round(d.rain) + ' mm';
  $('kSun').textContent = Math.round(d.sun).toLocaleString('en-US') + ' kWh/m²';

  $('sheet').innerHTML = `
    <div class="card wide"><h3>Design notes</h3><p class="sub">Notes on the form, the openings and the materials, from ${many ? 'the average weather' : 'the weather'} of ${d.year}</p><ul class="notes" id="notes"></ul></div>
    <div class="card" id="cHeat"><h3>Temperature by month</h3><p class="sub">Mean daily min–max band, monthly mean line, comfort zone 18–26 °C</p>${chartTemp(ms)}
      <div class="legend"><span><i style="background:#f3c9bd"></i>Daily min–max</span><span><i style="background:#c8553d"></i>Mean</span><span><i style="background:#e6efe0"></i>Comfort</span></div></div>
    <div class="card"><h3>Wind rose</h3><p class="sub">Share of hours from each direction, by wind speed (m/s)</p>
      <div class="chips noprint" id="seasons">
        <button class="chip" data-s="year">Year</button><button class="chip" data-s="winter">Winter</button>
        <button class="chip" data-s="spring">Spring</button><button class="chip" data-s="summer">Summer</button><button class="chip" data-s="autumn">Autumn</button>
      </div><div id="rose"></div>
      <div class="legend">${ATClimate.roseLegend()}</div></div>
    <div class="card wide"><h3>Hourly temperature</h3><p class="sub">${many ? 'The average of the ten years for every hour, so single hot or cold days do not show' : 'Every hour of the year'}: day of year across, hour of day down</p>${chartHeat(d.typical)}
      <div class="legend"><span><i style="background:#2f5d8a"></i>&lt; 0 °C</span><span><i style="background:#9fbcd6"></i>10</span><span><i style="background:#f4f1ea"></i>20</span><span><i style="background:#e58a6e"></i>30</span><span><i style="background:#8e2a1a"></i>&gt; 38 °C</span></div></div>
    <div class="card"><h3>Comfort hours</h3><p class="sub">Share of hours below 18 °C, between 18–26 °C, above 26 °C</p>${chartComfort(ms)}
      <div class="legend"><span><i style="background:#9fbcd6"></i>Cold</span><span><i style="background:#cfe0c3"></i>Comfortable</span><span><i style="background:#e58a6e"></i>Hot</span></div></div>
    <div class="card"><h3>Rain and sun</h3><p class="sub">Monthly precipitation (mm) and daily solar radiation (kWh/m²)</p>${chartRainSun(ms)}
      <div class="legend"><span><i style="background:#5e8cb8"></i>Precipitation</span><span><i style="background:#e0a23a"></i>Solar radiation</span></div></div>`;
  document.querySelectorAll('#seasons .chip').forEach(c => c.onclick = () => { windSeason = c.dataset.s; drawRose(); });
  drawRose();
  $('notes').innerHTML = ATClimate.notes(d).map((t, i) => `<li data-i="${i + 1}"><span>${t}</span></li>`).join('');
}

function drawRose() {
  document.querySelectorAll('#seasons .chip').forEach(c => c.classList.toggle('on', c.dataset.s === windSeason));
  $('rose').innerHTML = ATClimate.rose(data, windSeason);
}

$('load').onclick = () => { pick.atFull && pick.atFull(false); load(); };
$('print').onclick = () => ATSheet.fromPage({ title: 'Climate and hazards', kicker: 'Climate and hazards', subtitle: () => data ? (data.years.length > 1 ? `Weather: the average of ${data.year}` : `Weather of ${data.year}`) : '', name: 'climate-sheet', site: () => shown, root: $('sheet'), statsRoot: $('cres'),
  sources: 'Weather: Open-Meteo historical archive (ERA5 reanalysis, ECMWF / Copernicus). Earthquakes: USGS. Active faults: GEM Global Active Faults, CC BY-SA 4.0. Air quality: CAMS / Copernicus. Comfort band 18–26 °C is a rule of thumb. Made with a_tools.' });
