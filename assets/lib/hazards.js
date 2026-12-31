// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools ground hazards around a site: earthquakes since 1900 (USGS catalogue) and active faults (GEM Global
// Active Faults). ATHazards.quakes(site, km) → [{ mag, year, km, place, x, y }]; ATHazards.faults(site, km) →
// [{ name, slip, rate, km, lines: [[[x, y]]] }] nearest first (x, y in km east and north of the site);
// ATHazards.svg(Q, F, km) → a map; ATHazards.notes(Q, F) → plain sentences.
(function () {
const rad = Math.PI / 180;
const xy = (o, lat, lng) => { const [kx, ky] = ATUtm.mpd(o.lat); return [(lng - o.lng) * kx / 1000, (lat - o.lat) * ky / 1000]; };
async function quakes(site, km = 150) {
  const url = 'https://earthquake.usgs.gov/fdsnws/event/1/query?' + new URLSearchParams({ format: 'geojson', latitude: site.lat.toFixed(4), longitude: site.lng.toFixed(4), maxradiuskm: km, minmagnitude: 4.5, starttime: '1900-01-01', orderby: 'magnitude', limit: 400 });
  const j = await ATools.fetchJson(url, {}, 30000);
  return (j.features || []).map(f => { const [lng, lat] = f.geometry.coordinates, p = xy(site, lat, lng); return { mag: f.properties.mag, year: new Date(f.properties.time).getUTCFullYear(), place: f.properties.place || '', x: p[0], y: p[1], km: Math.hypot(p[0], p[1]) }; });
}
// The GEM file is one 10 MB GeoJSON for the world: fetched once per session.
const GEM = 'https://raw.githubusercontent.com/GEMScienceTools/gem-global-active-faults/master/geojson/gem_active_faults_harmonized.geojson';
let gemP = null;
const first = v => { const m = /\(?\s*([-\d.]+)/.exec(String(v || '')); return m ? +m[1] : null; };
function segKm(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]); }
function nearFaults(gj, site, km) {
  const out = [], dLat = km * 1000 / ATUtm.mpd(site.lat)[1], dLng = km * 1000 / ATUtm.mpd(site.lat)[0];
  (gj.features || []).forEach(f => {
    const g = f.geometry; if (!g) return;
    const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    if (!parts.some(l => l.some(([lng, lat]) => Math.abs(lat - site.lat) < dLat && Math.abs(lng - site.lng) < dLng))) return;
    const lines = parts.map(l => l.map(([lng, lat]) => xy(site, lat, lng)));
    let d = Infinity; lines.forEach(l => { for (let i = 0; i + 1 < l.length; i++) d = Math.min(d, segKm([0, 0], l[i], l[i + 1])); });
    if (d <= km) out.push({ name: f.properties.name || '', slip: f.properties.slip_type || '', rate: first(f.properties.net_slip_rate), km: d, lines });
  });
  return out.sort((a, b) => a.km - b.km);
}
async function faults(site, km = 150) {
  if (!gemP) gemP = ATools.fetchJson(GEM, {}, 90000).catch(e => { gemP = null; throw e; });
  return nearFaults(await gemP, site, km);
}
function svg(Q, F, km = 150) {
  const S = 300, k = (S / 2 - 12) / km, X = x => (S / 2 + x * k).toFixed(1), Y = y => (S / 2 - y * k).toFixed(1);
  let o = `<svg viewBox="0 0 ${S} ${S}" font-family="Inter, sans-serif" font-size="8" fill="#4a4945"><rect width="${S}" height="${S}" fill="#fff"/>`;
  [25, 50, 100, 150].filter(r => r <= km).forEach(r => o += `<circle cx="${S / 2}" cy="${S / 2}" r="${(r * k).toFixed(1)}" fill="none" stroke="#e3e0d8"/><text x="${S / 2 + 2}" y="${(S / 2 - r * k - 2).toFixed(1)}">${r} km</text>`);
  F.forEach(f => f.lines.forEach(l => o += `<polyline points="${l.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}" fill="none" stroke="#a5402d" stroke-width="${f.km < 25 ? 1.8 : 1}" opacity=".85"/>`));
  Q.slice().sort((a, b) => a.mag - b.mag).forEach(q => o += `<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="${Math.max(1.5, (q.mag - 4) * 2.6).toFixed(1)}" fill="${q.mag >= 7 ? '#a5402d' : q.mag >= 6 ? '#e0a23a' : '#9fbcd6'}" fill-opacity=".7" stroke="#fff" stroke-width=".5"/>`);
  o += `<circle cx="${S / 2}" cy="${S / 2}" r="3.5" fill="#1b1b19" stroke="#fff"/><text x="${S - 10}" y="16" text-anchor="end" font-weight="600">N ↑</text>`;
  return o + '</svg>';
}
// The names of the faults come from outside and the notes are put in the page as HTML.
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function notes(Q, F) {
  const out = [], big = Q.filter(q => q.mag >= 6).sort((a, b) => a.km - b.km), top = Q.slice().sort((a, b) => b.mag - a.mag)[0];
  if (top) out.push(`<b>${Q.length} earthquakes of magnitude 4.5 or more</b> within 150 km since 1900; the largest M${top.mag.toFixed(1)} in ${top.year}, ${Math.round(top.km)} km away.`);
  else out.push('No earthquakes of magnitude 4.5 or more are recorded within 150 km since 1900.');
  if (big.length) out.push(`${big.length} of magnitude 6 or more; the nearest ${Math.round(big[0].km)} km away (M${big[0].mag.toFixed(1)}, ${big[0].year}).`);
  const f = F[0];
  if (f) out.push(`<b>Nearest active fault ${f.km < 1 ? 'under the site' : Math.round(f.km * 10) / 10 + ' km away'}</b>${f.name ? ': ' + esc(f.name) : ''}${f.slip ? ' (' + esc(f.slip.toLowerCase().replace(/_/g, ' ')) + ')' : ''}${f.rate ? `, slipping about ${f.rate} mm a year` : ''}.`);
  else out.push('No mapped active fault within 150 km.');
  if ((f && f.km < 25) || big.some(q => q.km < 50)) out.push('Before you decide on the structure and the massing, check the official earthquake map and the ground class (in Türkiye, the TDTH map of AFAD).');
  return out;
}
const api = { quakes, faults, nearFaults, svg, notes, GEM };
if (typeof window !== 'undefined') window.ATHazards = api;
})();
