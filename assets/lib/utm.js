// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools map projections: WGS84 lat/lng ↔ UTM (Krüger series, accurate to millimetres inside a zone),
// the local site plane every tool uses (metres east/north of the site point), and Sentinel-2 MGRS tile names.
(function () {
const rad = Math.PI / 180, a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
const n = f / (2 - f), A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
const be = [n / 2 - 2 * n * n / 3 + 37 * n ** 3 / 96, n * n / 48 + n ** 3 / 15, 17 * n ** 3 / 480];
const de = [2 * n - 2 * n * n / 3 - 2 * n ** 3, 7 * n * n / 3 - 8 * n ** 3 / 5, 56 * n ** 3 / 15];

const zoneOf = (lat, lng) => Math.min(60, Math.floor((lng + 180) / 6) + 1);
// lat/lng → { e, n, zone, south } in the given zone (default: the point's own zone).
function toUtm(lat, lng, zone = zoneOf(lat, lng), south = lat < 0) {
  const l0 = ((zone - 1) * 6 - 180 + 3) * rad, phi = lat * rad, lam = lng * rad - l0;
  const e2 = 2 * Math.sqrt(n) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e2 * Math.atanh(e2 * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let E = eta, N = xi;
  for (let j = 1; j <= 3; j++) { E += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); N += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return { e: 500000 + k0 * A * E, n: (south ? 10000000 : 0) + k0 * A * N, zone, south };
}
function fromUtm(e, nn, zone, south) {
  const xi = (nn - (south ? 10000000 : 0)) / (k0 * A), eta = (e - 500000) / (k0 * A);
  let x = xi, y = eta;
  for (let j = 1; j <= 3; j++) { x -= be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); y -= be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
  const chi = Math.asin(Math.sin(x) / Math.cosh(y));
  let phi = chi; for (let j = 1; j <= 3; j++) phi += de[j - 1] * Math.sin(2 * j * chi);
  return { lat: phi / rad, lng: ((zone - 1) * 6 - 180 + 3) + Math.atan2(Math.sinh(y), Math.cos(x)) / rad };
}
const epsg = u => (u.south ? 32700 : 32600) + u.zone;

// Metres per degree of longitude and of latitude at a latitude on the WGS84 ellipsoid: [east, north]. The prime
// vertical radius gives the parallel (N cos φ), the meridian radius M the north–south length (110 574 m a degree at the
// equator, 111 035 m at 40°, 111 250 m at 52°). The last answer is kept: callers ask for the same latitude many times.
const e2 = f * (2 - f);
let mpdLat = NaN, mpdVal = null;
function mpd(lat) {
  if (lat === mpdLat) return mpdVal;
  const s = Math.sin(lat * rad), w = 1 - e2 * s * s;
  mpdLat = lat; mpdVal = [a * Math.cos(lat * rad) / Math.sqrt(w) * rad, a * (1 - e2) / (w * Math.sqrt(w)) * rad];
  return mpdVal;
}

// Local site plane: x east, y north in metres from the site point, with the ellipsoid's scale at the site's latitude
// (true to a few parts in a million north–south; east–west a 5 km square is off by at most 0.03 % at its north and
// south edges, where the parallels are shorter or longer). Every tool and library goes through mpd for this plane.
const local = o => {
  const [kx, ky] = mpd(o.lat);
  return { kx, ky, xy: (lat, lng) => [(lng - o.lng) * kx, (lat - o.lat) * ky], ll: (x, y) => ({ lat: o.lat + y / ky, lng: o.lng + x / kx }) };
};

// Letters of the 100 km square that holds a UTM position, and of the latitude band.
const BANDS = 'CDEFGHJKLMNPQRSTUVWX', bandOf = lat => BANDS[Math.max(0, Math.min(19, Math.floor((lat + 80) / 8)))];
const square = (zone, e, nn) => ['STUVWXYZ', 'ABCDEFGH', 'JKLMNPQR'][zone % 3][Math.floor(e / 100000) - 1] + 'ABCDEFGHJKLMNPQRSTUV'[(Math.floor(nn / 100000) + (zone % 2 ? 0 : 5)) % 20];
// The zone the MGRS grid uses for a point: as zoneOf, but wider zones for south-west Norway and Svalbard.
function gridZone(lat, lng) {
  if (lat >= 56 && lat < 64 && lng >= 3 && lng < 12) return 32;
  if (lat >= 72 && lng >= 0 && lng < 42) return lng < 9 ? 31 : lng < 21 ? 33 : lng < 33 ? 35 : 37;
  return zoneOf(lat, lng);
}
// Sentinel-2 tile (MGRS 100 km square), e.g. "35TMK", for the square whose tile covers the point.
// Tiles are 109.8 km wide from the square's west and north edges, so pass the area's north-west corner.
function mgrs(lat, lng) {
  const u = toUtm(lat, lng), band = bandOf(lat), sq = square(u.zone, u.e, u.n);
  return { zone: u.zone, band, sq, id: u.zone + band + sq };
}

window.ATUtm = { toUtm, fromUtm, zoneOf, epsg, mpd, local, mgrs, gridZone, bandOf, square };
})();
