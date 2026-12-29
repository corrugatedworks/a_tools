// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools tree height proxy (Netlify Functions, v2).
// Passes range requests for the Meta / WRI Global Canopy Height v2 tiles (CC BY 4.0) from the public AWS bucket to
// the Terrain Model in the browser, adding the CORS headers the bucket does not send. Only that dataset can be
// read through it; nothing is stored.
// GET /chm/<quadkey>.tif   (quadkey: digits 0–3, 6 to 12 of them; the v2 tiles use zoom-10 quadkeys)
const UPSTREAM = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/';
const MAX_RANGE = 8 * 1024 * 1024;   // one request reads at most 8 MB (a COG header or a few 512 × 512 tiles)

// Sites allowed to use the proxy (comma separated in the ALLOWED_ORIGINS environment variable).
const allowed = () => (process.env.ALLOWED_ORIGINS || 'https://corrugatedworks.github.io,http://localhost:8000,http://127.0.0.1:8000')
  .split(',').map(s => s.trim()).filter(Boolean);

function cors(origin) {
  const list = allowed(), ok = list.includes('*') || list.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? (list.includes('*') ? '*' : origin) : list[0],
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, ETag',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export default async (req, context) => {
  const origin = req.headers.get('origin') || '', head = cors(origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: head });
  // Only the allowed sites: a browser always sends Origin on these cross-site reads, so a request without it, or from
  // another site, is someone else using the free quota (hotlinking, scripts) and is refused before anything is fetched.
  const list = allowed();
  if (!list.includes('*') && !list.includes(origin)) return new Response('Forbidden', { status: 403, headers: head });
  const key = (context.params && context.params.key) || new URL(req.url).pathname.split('/').pop();
  const m = /^([0-3]{6,12})\.tif$/.exec(key || '');
  if (!m) return new Response('Not found', { status: 404, headers: head });
  const range = req.headers.get('range') || '';
  const r = /^bytes=(\d+)-(\d+)$/.exec(range);
  if (range && (!r || +r[2] - +r[1] + 1 > MAX_RANGE)) return new Response('Range too large', { status: 416, headers: head });
  if (!range && req.method === 'GET') return new Response('Ask for a byte range', { status: 416, headers: head });
  const up = await fetch(UPSTREAM + m[1] + '.tif', { method: req.method, headers: range ? { Range: range } : {} });
  const out = new Headers(head);
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) { const v = up.headers.get(h); if (v) out.set(h, v); }
  out.set('Cache-Control', 'public, max-age=604800, immutable');
  return new Response(req.method === 'HEAD' ? null : up.body, { status: up.status, headers: out });
};

export const config = { path: '/chm/:key' };
