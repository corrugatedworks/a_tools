// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools climate library: download one year or several years of ERA5 hours from Open-Meteo, summarise them, and draw the charts.
// Used by tools/climate and tools/site-sheet. Every chart function returns an SVG string.
(function () {
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const BINS = [[0, 2], [2, 4], [4, 6], [6, 8], [8, Infinity]];
const BIN_COLORS = ['#d9e4ee', '#9fbcd6', '#5e8cb8', '#2f5d8a', '#1b3553'];
const SEASONS = { year: null, winter: [11, 0, 1], spring: [2, 3, 4], summer: [5, 6, 7], autumn: [8, 9, 10] };

// Answers kept for the browser session: Open-Meteo counts requests by the amount of data, and a repeated
// press must not use the quota up.
async function cached(key, make) {
  try { const v = sessionStorage.getItem(key); if (v) return JSON.parse(v); } catch {}
  const v = await make(); try { sessionStorage.setItem(key, JSON.stringify(v)); } catch {} return v;
}
// One year, or the average of the years a to b. Several years are megabytes: they stay in the page, not in the session storage.
const fetchYear = (site, y) => fetchYears(site, y, y), several = {};
async function fetchYears(site, a, b) {
  const url = 'https://archive-api.open-meteo.com/v1/archive?' + new URLSearchParams({
    latitude: site.lat.toFixed(4), longitude: site.lng.toFixed(4), start_date: `${a}-01-01`, end_date: `${b}-12-31`,
    hourly: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,shortwave_radiation',
    wind_speed_unit: 'ms', timezone: 'auto'
  });
  const get = () => ATools.fetchJson(url, {}, 60000), one = String(a) === String(b);
  const j = one ? await cached('atools.om.' + url, get) : await (several[url] ||= get().catch(e => { delete several[url]; throw e; }));
  if (!j.hourly || !j.hourly.time || !j.hourly.time.length) throw Object.assign(new Error('empty'), { why: 'No weather data came back for this place and year.' });
  const d = analyse(j.hourly, one ? a : `${a}–${b}`);
  d.lat = site.lat;
  return d;
}

// Hours of one year or of several: sums (rain, sun, degree days) are per year; extremes are of the whole time.
function analyse(h, year) {
  const n = h.time.length;
  const hours = h.time.map((t, i) => ({
    month: +t.slice(5, 7) - 1, day: dayOfYear(t), date: t.slice(0, 10), hour: +t.slice(11, 13),
    T: h.temperature_2m[i], RH: h.relative_humidity_2m[i], P: h.precipitation[i] || 0,
    ws: h.wind_speed_10m[i], wd: h.wind_direction_10m[i], G: h.shortwave_radiation[i] || 0
  })).filter(x => x.T != null);
  const days = {};
  hours.forEach(x => { (days[x.date] ||= { month: x.month, y: +x.date.slice(0, 4), T: [], P: 0 }).T.push(x.T); days[x.date].P += x.P; });
  const dayStats = Object.values(days).map(d => ({ month: d.month, y: d.y, rain: d.P, max: Math.max(...d.T), min: Math.min(...d.T), mean: avg(d.T) }));
  // Each year by itself, and how many there are.
  const years = [...new Set(dayStats.map(d => d.y))].map(y => { const ds = dayStats.filter(d => d.y === y); return { y, mean: avg(ds.map(d => d.mean)), rain: sum(ds.map(d => d.rain)), over30: ds.filter(d => d.max > 30).length }; }), N = years.length || 1;
  const months = MONTHS.map((_, m) => {
    const hs = hours.filter(x => x.month === m), ds = dayStats.filter(d => d.month === m);
    const nd = ds.length || 1;
    return {
      max: avg(ds.map(d => d.max)), min: avg(ds.map(d => d.min)), mean: avg(hs.map(x => x.T)),
      absMax: Math.max(...hs.map(x => x.T)), absMin: Math.min(...hs.map(x => x.T)),
      rain: sum(hs.map(x => x.P)) / N, sun: sum(hs.map(x => x.G)) / 1000 / nd,  // kWh/m²/day
      RH: avg(hs.map(x => x.RH)),
      cold: hs.filter(x => x.T < 18).length / hs.length, hot: hs.filter(x => x.T > 26).length / hs.length
    };
  });
  return {
    n: hours.length, year, years, hours, months, typical: N > 1 ? typical(hours) : hours,
    over30: avg(years.map(y => y.over30)), absMax: Math.max(...months.map(m => m.absMax)), absMin: Math.min(...months.map(m => m.absMin)),
    mean: avg(hours.map(x => x.T)),
    range: avg(dayStats.map(d => d.max - d.min)),
    hdd: sum(dayStats.map(d => Math.max(0, 18 - d.mean))) / N,
    cdd: sum(dayStats.map(d => Math.max(0, d.mean - 24))) / N,
    rain: sum(hours.map(x => x.P)) / N,
    sun: sum(hours.map(x => x.G)) / 1000 / N
  };
}
// The mean temperature of every hour of the calendar over several years (days counted on a leap year, so that 1 March is one column).
function typical(hours) {
  const at = {};
  hours.forEach(x => { const day = Math.round((Date.UTC(2024, x.month, +x.date.slice(8, 10)) - Date.UTC(2024, 0, 1)) / 864e5), c = at[day * 24 + x.hour] ||= { day, hour: x.hour, s: 0, n: 0 }; c.s += x.T; c.n++; });
  return Object.values(at).map(c => ({ day: c.day, hour: c.hour, T: c.s / c.n }));
}
function dayOfYear(t) { const d = new Date(t.slice(0, 10) + 'T00:00:00Z'); return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5); }
const sum = a => a.reduce((s, x) => s + x, 0);
const avg = a => a.length ? sum(a) / a.length : 0;
const r1 = x => (Math.round(x * 10) / 10).toFixed(1);


// Monthly temperature band chart
function chartTemp(ms) {
  const W = 360, H = 220, l = 30, r = 8, t = 10, b = 22;
  const lo = Math.floor(Math.min(...ms.map(m => m.min), 0) / 5) * 5, hi = Math.ceil(Math.max(...ms.map(m => m.max), 30) / 5) * 5;
  const x = i => l + (i + .5) * (W - l - r) / 12, y = v => t + (hi - v) / (hi - lo) * (H - t - b);
  let s = `<svg viewBox="0 0 ${W} ${H}">`;
  s += `<rect x="${l}" y="${y(26)}" width="${W - l - r}" height="${y(18) - y(26)}" fill="#e6efe0"/>`;
  for (let v = lo; v <= hi; v += 5) s += `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" stroke="#f0eee8"/><text x="${l - 5}" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="#8a8882">${v}</text>`;
  s += `<path d="${ms.map((m, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(m.max)).join('')}${ms.slice().reverse().map((m, i) => 'L' + x(11 - i) + ' ' + y(m.min)).join('')}Z" fill="#f3c9bd" opacity=".9"/>`;
  s += `<path d="${ms.map((m, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(m.mean)).join('')}" fill="none" stroke="#c8553d" stroke-width="2"/>`;
  ms.forEach((m, i) => s += `<circle cx="${x(i)}" cy="${y(m.mean)}" r="2.5" fill="#c8553d"/><text x="${x(i)}" y="${H - 7}" text-anchor="middle" font-size="9" fill="#8a8882">${MONTHS[i]}</text>`);
  return s + `<text x="${l}" y="8" font-size="9" fill="#8a8882">°C</text></svg>`;
}

// Day × hour heatmap
function heatColor(T) {
  const stops = [[-5, [47, 93, 138]], [10, [159, 188, 214]], [20, [244, 241, 234]], [30, [229, 138, 110]], [38, [142, 42, 26]]];
  if (T <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) if (T <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [bb, cb] = stops[i], k = (T - a) / (bb - a);
    return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * k)).join(',')})`;
  }
  return `rgb(${stops[stops.length - 1][1]})`;
}
function chartHeat(hours) {
  const W = 730, H = 150, l = 26, t = 4, b = 18, cw = (W - l) / 366, ch = (H - t - b) / 24;
  let s = `<svg viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">`;
  hours.forEach(x => s += `<rect x="${(l + x.day * cw).toFixed(2)}" y="${(t + x.hour * ch).toFixed(2)}" width="${(cw + .3).toFixed(2)}" height="${(ch + .3).toFixed(2)}" fill="${heatColor(x.T)}"/>`);
  [0, 6, 12, 18].forEach(hh => s += `<text x="${l - 4}" y="${t + hh * ch + 7}" text-anchor="end" font-size="8" fill="#8a8882">${hh}h</text>`);
  [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334].forEach((dd, i) => s += `<text x="${l + dd * cw + 2}" y="${H - 5}" font-size="8" fill="#8a8882">${MONTH_NAMES[i]}</text>`);
  return s + '</svg>';
}

// Comfort stacked bars
function chartComfort(ms) {
  const W = 360, H = 200, l = 30, r = 8, t = 10, b = 22, bw = (W - l - r) / 12;
  const y = v => t + (1 - v) * (H - t - b);
  let s = `<svg viewBox="0 0 ${W} ${H}">`;
  [0, .5, 1].forEach(v => s += `<text x="${l - 5}" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="#8a8882">${v * 100}%</text>`);
  ms.forEach((m, i) => {
    const x = l + i * bw + 2, w = bw - 4, ok = 1 - m.cold - m.hot;
    s += `<rect x="${x}" y="${y(m.cold)}" width="${w}" height="${y(0) - y(m.cold)}" fill="#9fbcd6"/>`;
    s += `<rect x="${x}" y="${y(m.cold + ok)}" width="${w}" height="${y(m.cold) - y(m.cold + ok)}" fill="#cfe0c3"/>`;
    s += `<rect x="${x}" y="${y(1)}" width="${w}" height="${y(m.cold + ok) - y(1)}" fill="#e58a6e"/>`;
    s += `<text x="${x + w / 2}" y="${H - 7}" text-anchor="middle" font-size="9" fill="#8a8882">${MONTHS[i]}</text>`;
  });
  return s + '</svg>';
}

// Rain bars + sun line
function chartRainSun(ms) {
  const W = 360, H = 200, l = 30, r = 30, t = 10, b = 22, bw = (W - l - r) / 12;
  const rMax = Math.max(50, ...ms.map(m => m.rain)) * 1.1, sMax = Math.max(4, ...ms.map(m => m.sun)) * 1.1;
  const yR = v => t + (1 - v / rMax) * (H - t - b), yS = v => t + (1 - v / sMax) * (H - t - b);
  let s = `<svg viewBox="0 0 ${W} ${H}">`;
  [0, .5, 1].forEach(k => {
    s += `<line x1="${l}" x2="${W - r}" y1="${yR(rMax * k)}" y2="${yR(rMax * k)}" stroke="#f0eee8"/>`;
    s += `<text x="${l - 5}" y="${yR(rMax * k) + 3}" text-anchor="end" font-size="9" fill="#5e8cb8">${Math.round(rMax * k)}</text>`;
    s += `<text x="${W - r + 5}" y="${yS(sMax * k) + 3}" font-size="9" fill="#c08a1e">${(sMax * k).toFixed(1)}</text>`;
  });
  ms.forEach((m, i) => s += `<rect x="${l + i * bw + 4}" y="${yR(m.rain)}" width="${bw - 8}" height="${yR(0) - yR(m.rain)}" fill="#5e8cb8" rx="2"/>` +
    `<text x="${l + (i + .5) * bw}" y="${H - 7}" text-anchor="middle" font-size="9" fill="#8a8882">${MONTHS[i]}</text>`);
  s += `<path d="${ms.map((m, i) => (i ? 'L' : 'M') + (l + (i + .5) * bw) + ' ' + yS(m.sun)).join('')}" fill="none" stroke="#e0a23a" stroke-width="2"/>`;
  ms.forEach((m, i) => s += `<circle cx="${l + (i + .5) * bw}" cy="${yS(m.sun)}" r="2.5" fill="#e0a23a"/>`);
  return s + '</svg>';
}

// Wind rose
function windFreq(data, season) {
  const months = SEASONS[season];
  const hs = data.hours.filter(x => x.ws != null && x.wd != null && (!months || months.includes(x.month)));
  const f = DIRS.map(() => BINS.map(() => 0));
  hs.forEach(x => {
    const s = Math.round(((x.wd % 360) / 22.5)) % 16, bi = BINS.findIndex(([a, b]) => x.ws >= a && x.ws < b);
    f[s][bi]++;
  });
  return { f: f.map(r => r.map(c => c / hs.length)), calm: hs.filter(x => x.ws < 0.5).length / hs.length };
}
function rose(data, season = 'year') {
  const { f } = windFreq(data, season);
  const totals = f.map(r => sum(r)), mx = Math.max(...totals);
  const ring = mx > .15 ? .05 : mx > .08 ? .025 : .01;
  const top = Math.ceil(mx / ring) * ring;
  const cx = 160, cy = 160, R = 120, half = Math.PI / 16 * .9;
  let s = `<svg viewBox="0 0 320 320">`;
  for (let v = ring; v <= top + 1e-9; v += ring) {
    s += `<circle cx="${cx}" cy="${cy}" r="${R * v / top}" fill="none" stroke="#e3e0d8"/>`;
  }
  // Ring labels go in the calmest gap between two sectors, drawn last with a white halo, so they never sit on a bar.
  let gi = 0; totals.forEach((_, i) => { if (totals[i] + totals[(i + 1) % 16] < totals[gi] + totals[(gi + 1) % 16]) gi = i; });
  const ga = (gi + .5) * Math.PI / 8;
  let ringLabels = '';
  const every = R * ring / top < 24 ? 2 : 1;   // too tight for a label on every ring
  for (let v = ring * every; v <= top + 1e-9; v += ring * every) ringLabels += `<text x="${(cx + R * v / top * Math.sin(ga)).toFixed(1)}" y="${(cy - R * v / top * Math.cos(ga) + 3).toFixed(1)}" text-anchor="middle" font-size="8" fill="#8a8882" stroke="#fff" stroke-width="2.5" paint-order="stroke">${Math.round(v * 100)}%</text>`;
  const arc = (a, r0, r1) => {
    const p = (ang, rr) => [cx + rr * Math.sin(ang), cy - rr * Math.cos(ang)];
    const [a0, a1] = [a - half, a + half];
    const [x1, y1] = p(a0, r1), [x2, y2] = p(a1, r1), [x3, y3] = p(a1, r0), [x4, y4] = p(a0, r0);
    return `M${x1} ${y1}A${r1} ${r1} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r0} ${r0} 0 0 0 ${x4} ${y4}Z`;
  };
  f.forEach((row, i) => {
    let acc = 0;
    const a = i * Math.PI / 8;
    row.forEach((v, bi) => {
      if (!v) return;
      const r0 = R * acc / top, r1 = R * (acc + v) / top;
      s += `<path d="${arc(a, r0, r1)}" fill="${BIN_COLORS[bi]}" stroke="#fff" stroke-width=".5"/>`;
      acc += v;
    });
  });
  s += ringLabels;
  [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, a]) => {
    const rr = a * Math.PI / 180;
    s += `<text x="${cx + (R + 16) * Math.sin(rr)}" y="${cy - (R + 16) * Math.cos(rr) + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="#4a4945">${t}</text>`;
  });
  return s + '</svg>';
}
function roseLegend() {
  return BINS.map((b, i) => `<span><i style="background:${BIN_COLORS[i]}"></i>${b[1] === Infinity ? '>' + b[0] : b[0] + '–' + b[1]}</span>`).join('');
}
function prevailing(data, season) {
  const { f } = windFreq(data, season), t = f.map(r => sum(r));
  const i = t.indexOf(Math.max(...t));
  return { dir: DIRS[i], share: t[i] };
}
// Summer and winter seasons for the site's hemisphere.
const localSeason = (lat, s) => lat >= 0 ? s : { summer: 'winter', winter: 'summer' }[s];
function extremes(d) {
  const ms = d.months;
  return { hot: ms.reduce((b, m, i) => m.max > ms[b].max ? i : b, 0), cold: ms.reduce((b, m, i) => m.min < ms[b].min ? i : b, 0) };
}

// Rule-based design clues
function notes(d) {
  const ms = d.months, out = [], lat = d.lat;
  const south = lat >= 0 ? 'south' : 'north';
  const summer = lat >= 0 ? [5, 6, 7] : [11, 0, 1];
  const sumRH = avg(summer.map(i => ms[i].RH));
  const hotHours = avg(ms.map(m => m.hot)), coldHours = avg(ms.map(m => m.cold));
  if (d.hdd > 2 * d.cdd && d.hdd > 1500)
    out.push(`<b>Heating matters most here</b> (${Math.round(d.hdd)} heating degree days, ${Math.round(d.cdd)} cooling). A compact building with good insulation suits this climate, with most windows on the ${south} side for winter sun.`);
  else if (d.cdd > d.hdd)
    out.push(`<b>Cooling matters most here</b> (${Math.round(d.cdd)} cooling degree days, ${Math.round(d.hdd)} heating). Windows need shade, above all on the west side. A light-coloured or ventilated roof helps.`);
  else
    out.push(`<b>The building needs both heating and cooling.</b> ${Math.round(d.hdd)} heating and ${Math.round(d.cdd)} cooling degree days. ${south[0].toUpperCase() + south.slice(1)} windows with a fixed overhang get sun in winter and shade in summer.`);
  if (d.range >= 10)
    out.push(`<b>Days are much warmer than nights</b> (${r1(d.range)} °C of difference). Heavy materials inside the building and fresh air at night keep the indoor temperature steady.`);
  else if (sumRH > 70 && hotHours > .15)
    out.push(`<b>Summers are warm and humid</b> (${Math.round(sumRH)} % humidity). Heavy materials help little. Cross-ventilation, raised floors and shading that lets air through work better.`);
  const pw = prevailing(d, localSeason(lat, 'summer')), ww = prevailing(d, localSeason(lat, 'winter'));
  out.push(`<b>Wind.</b> Summer winds come mostly from the ${pw.dir} (${Math.round(pw.share * 100)}% of hours); winter winds from the ${ww.dir} (${Math.round(ww.share * 100)}%). Place the openings so that the summer wind can blow through the building, and protect the entrances and outdoor spaces from the winter wind.`);
  if (d.rain > 1000) out.push(`<b>It rains a lot</b> (${Math.round(d.rain)} mm a year). Wide roof overhangs, covered paths and good drainage are useful here.`);
  else if (d.rain < 400) out.push(`<b>It rains little</b> (${Math.round(d.rain)} mm a year). Rain water tanks, courtyards and plants that need little water suit this place.`);
  else out.push(`<b>Moderate rainfall (${Math.round(d.rain)} mm/year).</b> Wettest month is ${MONTH_NAMES[ms.reduce((b, m, i) => m.rain > ms[b].rain ? i : b, 0)]}.`);
  out.push(`<b>Solar resource ${Math.round(d.sun).toLocaleString('en-US')} kWh/m² per year.</b> ${d.sun > 1500 ? 'This is a lot of sun. Solar panels and solar water heating work well, and windows need shade.' : d.sun > 1100 ? 'This is enough sun for solar panels, so keep the roof free for them.' : 'There is little sun here, so keep the windows free of shade.'}`);
  if (d.years && d.years.length > 1) {
    const by = k => d.years.slice().sort((a, b) => a[k] - b[k]), T = by('mean'), R = by('rain'), z = T.length - 1;
    out.push(`<b>One year is not like another.</b> The mean temperature was between ${r1(T[0].mean)} °C (${T[0].y}) and ${r1(T[z].mean)} °C (${T[z].y}), and the rain between ${Math.round(R[0].rain)} mm (${R[0].y}) and ${Math.round(R[z].rain)} mm (${R[z].y}). The hottest hour of these years was ${r1(d.absMax)} °C and the coldest ${r1(d.absMin)} °C. Check the design against these too, not only against the average.`);
  }
  out.push(`<b>Comfort.</b> ${Math.round((1 - hotHours - coldHours) * 100)}% of hours fall between 18 and 26 °C outdoors. ${coldHours > hotHours ? 'Most of the other hours are colder.' : 'Most of the other hours are hotter.'}`);
  return out;
}

// ---------- Future climate (CMIP6 HighResMIP via Open-Meteo, high emissions) ----------
// Daily values 1991–2050 from one high-resolution model; → { years: [{ y, t, hot, rain }], base, fut, model }.
const FUT_MODEL = 'EC_Earth3P_HR';
// Two ten-year windows (2005–2014 and 2041–2050) rather than sixty years: a third of the request weight.
const WIN = [[2005, 2014], [2041, 2050]];
async function fetchFuture(site) {
  const one = ([a, b]) => { const url = 'https://climate-api.open-meteo.com/v1/climate?' + new URLSearchParams({ latitude: site.lat.toFixed(2), longitude: site.lng.toFixed(2),
    start_date: a + '-01-01', end_date: b + '-12-31', models: FUT_MODEL, daily: 'temperature_2m_mean,temperature_2m_max,precipitation_sum' }); return cached('atools.om.' + url, () => ATools.fetchJson(url, {}, 45000)); };
  const js = []; for (const w of WIN) js.push(await one(w));
  if (js.some(j => !j.daily || !j.daily.time)) throw Object.assign(new Error('empty'), { why: 'No climate projection came back for this place.' });
  const D = { time: [], temperature_2m_mean: [], temperature_2m_max: [], precipitation_sum: [] };
  js.forEach(j => Object.keys(D).forEach(k => D[k].push(...j.daily[k])));
  return future(D);
}
function future(D) {
  const by = {};
  D.time.forEach((t, i) => { const y = +t.slice(0, 4), r = by[y] || (by[y] = { y, ts: 0, n: 0, hot: 0, rain: 0 }), tm = D.temperature_2m_mean[i], tx = D.temperature_2m_max[i], p = D.precipitation_sum[i];
    if (tm != null) { r.ts += tm; r.n++; } if (tx != null && tx > 30) r.hot++; if (p != null) r.rain += p; });
  const years = Object.values(by).filter(r => r.n > 300).map(r => ({ y: r.y, t: r.ts / r.n, hot: r.hot, rain: r.rain }));
  const avg = (a, b, k) => { const xs = years.filter(r => r.y >= a && r.y <= b); return xs.reduce((s, r) => s + r[k], 0) / Math.max(1, xs.length); };
  const per = (a, b) => ({ t: avg(a, b, 't'), hot: avg(a, b, 'hot'), rain: avg(a, b, 'rain') });
  return { years, base: per(...WIN[0]), fut: per(...WIN[1]), model: FUT_MODEL, win: WIN };
}
function chartFuture(F) {
  const W = 640, H = 230, L = 40, R = 40, T = 16, B = 28, ys = F.years, t0 = Math.floor(Math.min(...ys.map(r => r.t)) - 0.5), t1 = Math.ceil(Math.max(...ys.map(r => r.t)) + 0.5), hmax = Math.max(10, ...ys.map(r => r.hot));
  const X = y => L + (y - 2004) / (2051 - 2004) * (W - L - R), Y = t => T + (t1 - t) / (t1 - t0) * (H - T - B), Yh = h => H - B - h / hmax * (H - T - B) * 0.45;
  let o = `<svg viewBox="0 0 ${W} ${H}" style="max-width:820px" font-family="Inter, sans-serif" font-size="10" fill="#4a4945"><rect width="${W}" height="${H}" fill="#fff"/>`;
  o += `<rect x="${X(2021)}" y="${T}" width="${X(2050) - X(2021)}" height="${H - T - B}" fill="#f6efe9"/><text x="${X(2021) + 4}" y="${T + 11}" fill="#a5402d">projection</text>`;
  ys.forEach(r => o += `<rect x="${(X(r.y) - 3).toFixed(1)}" y="${Yh(r.hot).toFixed(1)}" width="6" height="${(H - B - Yh(r.hot)).toFixed(1)}" fill="#e0a23a" opacity=".55"/>`);
  for (let t = t0; t <= t1; t++) o += `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" stroke="#eee"/><text x="${L - 6}" y="${Y(t) + 3}" text-anchor="end">${t}°</text>`;
  [2005, 2010, 2015, 2020, 2030, 2041, 2050].forEach(y => o += `<text x="${X(y)}" y="${H - 10}" text-anchor="middle">${y}</text>`);
  // Each window: the years (thin) and its mean (thick).
  [F.win[0], F.win[1]].forEach(([a, b], k) => { const w = ys.filter(r => r.y >= a && r.y <= b), m = k ? F.fut.t : F.base.t;
    o += `<polyline points="${w.map(r => X(r.y).toFixed(1) + ',' + Y(r.t).toFixed(1)).join(' ')}" fill="none" stroke="#e6a99a" stroke-width="1"/>`
      + `<line x1="${X(a)}" x2="${X(b)}" y1="${Y(m).toFixed(1)}" y2="${Y(m).toFixed(1)}" stroke="#c8553d" stroke-width="2.4"/><text x="${X(b) + 4}" y="${(Y(m) + 3).toFixed(1)}" fill="#c8553d" font-weight="600">${m.toFixed(1)}°</text>`; });
  o += `<text x="${W - R + 4}" y="${H - B}" fill="#b9801f">${hmax}</text><text x="${W - R + 4}" y="${H - B - (H - T - B) * 0.45 - 2}" fill="#b9801f">days</text>`;
  return o + '</svg>';
}

// ---------- Air quality (CAMS via Open-Meteo, last three months) against the WHO 2021 guidelines ----------
const WHO = { pm2_5: { name: 'PM2.5', year: 5, day: 15 }, pm10: { name: 'PM10', year: 15, day: 45 }, nitrogen_dioxide: { name: 'NO₂', year: 10, day: 25 }, ozone: { name: 'O₃ (8 h peak)', year: 60, day: 100 } };
async function fetchAir(site) {
  const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?' + new URLSearchParams({ latitude: site.lat.toFixed(4), longitude: site.lng.toFixed(4), hourly: Object.keys(WHO).join(','), past_days: 92, forecast_days: 1 });
  const j = await ATools.fetchJson(url, {}, 30000);
  if (!j.hourly || !j.hourly.time) throw Object.assign(new Error('empty'), { why: 'No air quality data came back for this place.' });
  return air(j.hourly);
}
function air(Hr) {
  return Object.entries(WHO).map(([k, g]) => {
    const v = Hr[k] || [], days = {}; v.forEach((x, i) => { if (x == null) return; const d = Hr.time[i].slice(0, 10); (days[d] || (days[d] = [])).push(x); });
    const dm = Object.values(days).filter(a => a.length >= 18).map(a => k === 'ozone' ? Math.max(...a.map((_, i) => { const w = a.slice(i, i + 8); return w.reduce((s, q) => s + q, 0) / w.length; })) : a.reduce((s, q) => s + q, 0) / a.length);
    const mean = dm.reduce((s, q) => s + q, 0) / Math.max(1, dm.length);
    return { k, ...g, mean, over: dm.filter(x => x > g.day).length, days: dm.length };
  }).filter(r => r.days);
}
function chartAir(A) {
  const W = 640, rh = 34, H = A.length * rh + 30, L = 110, R = 175, vmax = Math.max(...A.map(r => Math.max(r.mean, r.day))) * 1.1, X = v => L + v / vmax * (W - L - R);
  let o = `<svg viewBox="0 0 ${W} ${H}" style="max-width:820px" font-family="Inter, sans-serif" font-size="11" fill="#1b1b19"><rect width="${W}" height="${H}" fill="#fff"/>`;
  A.forEach((r, i) => { const y = 10 + i * rh, bad = r.mean > r.day ? '#a5402d' : r.mean > r.year ? '#e0a23a' : '#5d8a3c';
    o += `<text x="${L - 10}" y="${y + 15}" text-anchor="end" font-weight="600">${r.name}</text><rect x="${L}" y="${y + 4}" width="${(X(r.mean) - L).toFixed(1)}" height="16" rx="3" fill="${bad}"/>`
      + `<line x1="${X(r.year)}" x2="${X(r.year)}" y1="${y}" y2="${y + 24}" stroke="#1b1b19" stroke-dasharray="2 2"/><line x1="${X(r.day)}" x2="${X(r.day)}" y1="${y}" y2="${y + 24}" stroke="#1b1b19"/>`
      + `<text x="${W - R + 10}" y="${y + 15}" fill="#4a4945">${Math.round(r.mean)} µg/m³ · ${r.over}/${r.days} days over</text>`; });
  o += `<text x="${L}" y="${H - 6}" fill="#8a8882" font-size="10">Bars: mean daily value. Dashed line: WHO annual guideline. Solid line: WHO 24-hour guideline (ozone: 8-hour peak season).</text>`;
  return o + '</svg>';
}

window.ATClimate = { fetchFuture, future, chartFuture, fetchAir, air, chartAir, WHO, MONTHS, MONTH_NAMES, DIRS, BINS, BIN_COLORS, SEASONS, fetchYear, fetchYears, analyse, extremes, localSeason,
  chartTemp, chartHeat, chartComfort, chartRainSun, rose, roseLegend, prevailing, notes, r1 };
})();
