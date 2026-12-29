// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools sun and wind on a site: hours of direct sun and clear-sky irradiation over a surface model (ground,
// buildings, tree crowns), and a simple wind exposure / shelter map from upwind obstacles. Not CFD: the wind map
// only says where slopes, buildings and trees upwind are high enough to slow the wind.
// Grids are cells over the square |x|, |y| <= half, row 0 = north (like the Sentinel-2 grid).
// ATSunWind.surface({ T, buildings, trees, n }) → S = { n, step, half, z (surface), g (ground), roof (0/1), slope, aspect }
// ATSunWind.sun(S, lat, lng, days, { tz, stepMin }) → { hours, kwh } per cell; days: [{ Y, M, D, w }] (w = weight)
// ATSunWind.rose(hours, months) → { freq[8], speed[8], calm, n }  (hours from ATClimate.fetchYear)
// ATSunWind.exposure(S, rose, { reach }) → Float32 per cell: wind speed against the open site (1 = open)
(function () {
const rad = Math.PI / 180;

function surface({ T, buildings = [], trees = [], n = 201 }) {
  const half = T.half, step = 2 * half / n, N = n * n, z = new Float32Array(N), g = new Float32Array(N), roof = new Uint8Array(N), crown = new Uint8Array(N);
  const X = i => -half + (i + 0.5) * step, Y = j => half - (j + 0.5) * step;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = ATTerrain.at(T, X(i), Y(j)); g[j * n + i] = v; z[j * n + i] = v; }
  const cellsIn = (x0, y0, x1, y1, fn) => {
    const i0 = Math.max(0, Math.floor((x0 + half) / step)), i1 = Math.min(n - 1, Math.floor((x1 + half) / step));
    const j0 = Math.max(0, Math.floor((half - y1) / step)), j1 = Math.min(n - 1, Math.floor((half - y0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(i, j, X(i), Y(j));
  };
  buildings.forEach(b => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    b.outer.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
    let hit = false;
    const put = (i, j) => { const q = j * n + i; if (b.z1 > z[q]) z[q] = b.z1; roof[q] = 1; hit = true; };
    cellsIn(x0, y0, x1, y1, (i, j, x, y) => { if (ATTerrain.inside([x, y], b.outer) && !b.holes.some(h => ATTerrain.inside([x, y], h))) put(i, j); });
    if (!hit) cellsIn((x0 + x1) / 2, (y0 + y1) / 2, (x0 + x1) / 2, (y0 + y1) / 2, put);   // smaller than a cell
  });
  trees.forEach(t => {
    if (t.kind === 'shrub' && t.h < 2) return;
    cellsIn(t.x - t.r, t.y - t.r, t.x + t.r, t.y + t.r, (i, j, x, y) => {
      const q = j * n + i, d = Math.hypot(x - t.x, y - t.y); if (d > Math.max(t.r, step * 0.5)) return;
      const top = g[q] + t.h * (1 - 0.3 * (d / Math.max(t.r, 1e-3)) ** 2); if (top > z[q] && !roof[q]) { z[q] = top; crown[q] = 1; }
    });
  });
  // Ground slope and aspect (Horn), for the sun on sloping ground; roofs count as flat.
  const slope = new Float32Array(N), aspect = new Float32Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const G = (a, b) => g[Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))];
    const gx = ((G(i + 1, j - 1) + 2 * G(i + 1, j) + G(i + 1, j + 1)) - (G(i - 1, j - 1) + 2 * G(i - 1, j) + G(i - 1, j + 1))) / (8 * step);
    const gy = ((G(i - 1, j - 1) + 2 * G(i, j - 1) + G(i + 1, j - 1)) - (G(i - 1, j + 1) + 2 * G(i, j + 1) + G(i + 1, j + 1))) / (8 * step);   // row j-1 is north
    const q = j * n + i;
    if (roof[q]) continue;
    slope[q] = Math.atan(Math.hypot(gx, gy)); aspect[q] = Math.atan2(-gx, -gy);   // direction the slope faces, from north
  }
  let max = -Infinity; for (const v of z) if (v > max) max = v;
  return { n, step, half, z, g, roof, crown, slope, aspect, max };
}

// Cells lit by a sun at altitude alt and azimuth az (radians; azimuth from north, clockwise): march towards the sun
// until the ray clears the highest point of the model.
function lit(S, alt, az, out = new Uint8Array(S.n * S.n)) {
  const { n, step, half, z, max, crown } = S, dx = Math.sin(az), dy = Math.cos(az), tn = Math.tan(alt);
  out.fill(0);
  if (alt <= 0) return out;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // Tree tops are read a little above the crown, so neighbouring crowns of a wood do not shade each other.
    const q = j * n + i, z0 = z[q] + (crown && crown[q] ? 2.5 : 0.3), reach = (max - z0) / tn;
    let free = 1;
    for (let s = step * 0.75; s <= reach; s += s < 20 * step ? step * 0.75 : step * 1.5) {
      const x = -half + (i + 0.5) * step + dx * s, y = half - (j + 0.5) * step + dy * s;
      const a = Math.floor((x + half) / step), b = Math.floor((half - y) / step);
      if (a < 0 || b < 0 || a >= n || b >= n) break;   // past the edge: open sky
      if (z[b * n + a] > z0 + s * tn) { free = 0; break; }
    }
    out[q] = free;
  }
  return out;
}

// Sun positions through a day, clock time in UTC+tz (hours, or a function of the day), every stepMin minutes.
function positions(lat, lng, { Y, M, D }, tz = 0, stepMin = 20) {
  const out = [], off = typeof tz === 'function' ? tz({ Y, M, D }) : tz;
  for (let m = stepMin / 2; m < 1440; m += stepMin) {
    const s = ATSun.position(new Date(Date.UTC(Y, M - 1, D) + (m - off * 60) * 6e4), lat, lng);
    if (s.alt > 0.5 * rad) out.push({ t: m / 60, alt: s.alt, az: s.az });
  }
  return out;
}
// Clear-sky beam (Meinel) and a simple diffuse share, W/m².
const beam = alt => { const am = 1 / (Math.sin(alt) + 0.50572 * Math.pow(alt / rad + 6.07995, -1.6364)); return 1361 * Math.pow(0.7, Math.pow(am, 0.678)); };
async function sun(S, lat, lng, days, { tz = 0, stepMin = 20, onStep = null } = {}) {
  const N = S.n * S.n, hours = new Float32Array(N), kwh = new Float32Array(N), L = new Uint8Array(N), W = days.reduce((a, d) => a + (d.w || 1), 0);
  let k = 0;
  for (const d of days) {
    const ps = positions(lat, lng, d, tz, stepMin), w = (d.w || 1) / W, dt = stepMin / 60;
    for (const p of ps) {
      lit(S, p.alt, p.az, L);
      const B = beam(p.alt), Dh = 0.12 * B * Math.sin(p.alt) + 30;
      for (let q = 0; q < N; q++) {
        const sl = S.slope[q], cosI = Math.sin(p.alt) * Math.cos(sl) + Math.cos(p.alt) * Math.sin(sl) * Math.cos(p.az - S.aspect[q]);
        if (L[q] && cosI > 0) hours[q] += dt * w;
        kwh[q] += ((L[q] ? B * Math.max(0, cosI) : 0) + Dh * (1 + Math.cos(sl)) / 2) * dt * w / 1000;
      }
      if (onStep && ++k % 8 === 0) await onStep(k);
    }
  }
  return { hours, kwh };
}

// A year of hourly wind at 10 m (ERA5 via Open-Meteo, CC BY 4.0): only speed and direction, to stay light on the
// free API; one retry when it is busy or cannot be reached. → [{ month, ws, wd }]
async function fetchWind(site, year) {
  const url = 'https://archive-api.open-meteo.com/v1/archive?' + new URLSearchParams({ latitude: site.lat.toFixed(3), longitude: site.lng.toFixed(3),
    start_date: `${year}-01-01`, end_date: `${year}-12-31`, hourly: 'wind_speed_10m,wind_direction_10m', wind_speed_unit: 'ms', timezone: 'GMT' });
  let j;
  try { j = await ATools.fetchJson(url, {}, 40000); } catch (e) { if (e.name === 'AbortError' || /^4(?!29)\d\d$/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 4000)); j = await ATools.fetchJson(url, {}, 40000); }
  const h = j.hourly; if (!h || !h.time || !h.time.length) throw Object.assign(new Error('empty'), { why: 'No wind data came back for this place.' });
  return h.time.map((t, i) => ({ month: +t.slice(5, 7) - 1, ws: h.wind_speed_10m[i], wd: h.wind_direction_10m[i] })).filter(x => x.ws != null);
}
// Wind rose in eight directions from hourly ERA5 (wind from), for the given months (0–11; all when empty).
const DIR8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function rose(hours, months = null) {
  const freq = new Array(8).fill(0), sp = new Array(8).fill(0); let calm = 0, n = 0;
  hours.forEach(h => {
    if (months && months.length && !months.includes(h.month)) return;
    if (h.ws == null || h.wd == null) return;
    n++; if (h.ws < 0.5) { calm++; return; }
    const k = Math.round(h.wd / 45) % 8; freq[k]++; sp[k] += h.ws;
  });
  return { freq: freq.map(v => v / (n || 1)), speed: sp.map((v, k) => (freq[k] ? v / freq[k] : 0)), calm: calm / (n || 1), n, dirs: DIR8 };
}
// Wind exposure: for each direction, the steepest upwind horizon angle within `reach` metres (Winstral's Sx);
// sheltered cells slow down, crests speed up a little. Weighted by how often and how strongly the wind blows.
function exposure(S, R, { reach = 300 } = {}) {
  const { n, step, half, z } = S, N = n * n, out = new Float32Array(N), wsum = R.freq.reduce((a, f, k) => a + f * R.speed[k] ** 2, 0) || 1;
  for (let k = 0; k < 8; k++) {
    const w = R.freq[k] * R.speed[k] ** 2 / wsum; if (w < 1e-3) continue;
    const az = k * 45 * rad, dx = Math.sin(az), dy = Math.cos(az);   // towards where the wind comes from
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i, z0 = z[q] + 1.5;
      let sx = -Infinity, any = false;
      for (let s = step; s <= reach; s += s < 10 * step ? step : step * 2) {
        const a = Math.floor((-half + (i + 0.5) * step + dx * s + half) / step), b = Math.floor((half - (half - (j + 0.5) * step + dy * s)) / step);
        if (a < 0 || b < 0 || a >= n || b >= n) break;
        any = true; const ang = Math.atan((z[b * n + a] - z0) / s); if (ang > sx) sx = ang;
      }
      const deg = any ? sx / rad : 0;
      // 0° horizon: open (1). Shelter grows to about a third of the speed at 25°; a crest (negative) gains up to 20%.
      const f = deg >= 0 ? Math.max(0.3, 1 - deg / 36) : Math.min(1.2, 1 - deg / 60);
      out[q] += w * f;
    }
  }
  return out;
}
// Days to sum for a season: summer and winter solstices, the equinox, or the year (four days).
function seasonDays(season, Y, lat) {
  const s = lat >= 0 ? { summer: [6, 21], winter: [12, 21] } : { summer: [12, 21], winter: [6, 21] };
  if (season === 'summer') return [{ Y, M: s.summer[0], D: s.summer[1], w: 1 }];
  if (season === 'winter') return [{ Y, M: s.winter[0], D: s.winter[1], w: 1 }];
  if (season === 'equinox') return [{ Y, M: 3, D: 20, w: 1 }];
  return [{ Y, M: 6, D: 21, w: 1 }, { Y, M: 3, D: 20, w: 2 }, { Y, M: 12, D: 21, w: 1 }];
}
// Months of a season for the wind rose (northern hemisphere seasons mirrored south of the equator).
function seasonMonths(season, lat) {
  const m = { summer: [5, 6, 7], winter: [11, 0, 1], equinox: [2, 3, 4, 8, 9, 10], year: [] }[season] || [];
  return lat >= 0 || season === 'equinox' || season === 'year' ? m : m === undefined ? [] : { summer: [11, 0, 1], winter: [5, 6, 7] }[season];
}

window.ATSunWind = { fetchWind, surface, lit, positions, sun, beam, rose, exposure, seasonDays, seasonMonths, DIR8 };
})();
