// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Nightly data source check: asks every source in assets/lib/sources.js for a small answer from the site's origin, as
// a browser would, and checks the status and the CORS header. Needs network; not part of `npm test`.
// Run: node tests/sources-check.js [--report report.md] [--only id,id]
// Exit code 1 when a source (or every mirror of a group) fails after three tries.
const fs = require('fs'), path = require('path');
const SOURCES = require(path.join(__dirname, '..', 'assets', 'lib', 'sources.js'));
const ORIGIN = 'https://corrugatedworks.github.io';
const SITE = { lat: 40.9875, lng: 29.0263 };   // Kadıköy
const TRIES = 3, WAIT = 15000, TIMEOUT = 45000;
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };

function tile(z) {
  const n = 2 ** z, r = SITE.lat * Math.PI / 180;
  return { z, x: Math.floor((SITE.lng + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n) };
}
function url(p) {
  const t = tile(p.tile || 10);
  return p.url.replace(/\{lat\}/g, SITE.lat).replace(/\{lng\}/g, SITE.lng).replace(/\{today\}/g, new Date().toISOString().slice(0, 10))
    .replace(/\{z\}/g, t.z).replace(/\{x\}/g, t.x).replace(/\{y\}/g, t.y);
}

async function once(s) {
  const p = s.probe, u = url(p), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT), t0 = Date.now();
  const headers = { Origin: ORIGIN, 'User-Agent': 'a_tools source check (+https://github.com/corrugatedworks/a_tools)' };
  if (p.range) headers.Range = 'bytes=0-1023';
  if (p.post) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  try {
    const r = await fetch(u, { method: p.post ? 'POST' : 'GET', headers, body: p.post ? 'data=' + encodeURIComponent(p.post) : undefined, signal: ctl.signal });
    await r.arrayBuffer();
    const acao = r.headers.get('access-control-allow-origin'), ms = Date.now() - t0;
    if (!r.ok) return { ok: false, why: `HTTP ${r.status}`, ms };
    if (p.cors !== false && acao !== '*' && acao !== ORIGIN) return { ok: false, why: `no CORS header (HTTP ${r.status})`, ms };
    return { ok: true, why: `HTTP ${r.status}`, ms };
  } catch (e) {
    return { ok: false, why: e.name === 'AbortError' ? `no answer in ${TIMEOUT / 1000} s` : (e.cause && e.cause.code) || e.message, ms: Date.now() - t0 };
  } finally { clearTimeout(timer); }
}
async function check(s) {
  let res;
  for (let i = 0; i < TRIES; i++) {
    res = await once(s);
    if (res.ok) return { ...res, tries: i + 1 };
    if (i < TRIES - 1) await new Promise(r => setTimeout(r, WAIT));
  }
  return { ...res, tries: TRIES };
}

(async () => {
  const only = arg('--only'), list = only ? SOURCES.filter(s => only.split(',').includes(s.id)) : SOURCES.filter(s => s.nightly !== false);
  const results = await Promise.all(list.map(async s => ({ s, r: await check(s) })));
  // A group (mirrors) fails only when all its members fail.
  const groupOk = {};
  results.forEach(({ s, r }) => { if (s.group) groupOk[s.group] = groupOk[s.group] || r.ok; });
  const known = results.filter(({ s, r }) => !r.ok && s.known);
  const failed = results.filter(({ s, r }) => !r.ok && !s.known && !(s.group && groupOk[s.group]));
  const warned = results.filter(({ s, r }) => !r.ok && !s.known && s.group && groupOk[s.group]);
  const fixed = results.filter(({ s, r }) => r.ok && s.known);

  results.forEach(({ s, r }) => console.log(`${r.ok ? 'ok  ' : failed.some(f => f.s === s) ? 'FAIL' : s.known ? 'know' : 'warn'} ${s.id.padEnd(18)} ${String(r.ms).padStart(6)} ms  ${r.why}${r.tries > 1 ? ` (${r.tries} tries)` : ''}${s.known ? (r.ok ? ' · answers now: remove its known note' : ' · known: ' + s.known) : ''}`));
  console.log(`\n${results.length - failed.length - warned.length - known.length} ok, ${warned.length} mirror(s) down, ${known.length} known, ${failed.length} failing`);

  const report = arg('--report');
  if (report) {
    const row = ({ s, r }) => `| ${s.name} | \`${s.id}\` | ${r.why} | ${s.tools.join(', ')} |`;
    const md = [
      `Nightly check of ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC: each source asked from \`${ORIGIN}\` (as a browser would), three tries 15 s apart.`,
      '', `**${failed.length} failing** (the tools that use them lose that data until it answers again):`, '',
      '| Source | id | Problem | Tools |', '| --- | --- | --- | --- |', ...failed.map(row),
      ...(warned.length ? ['', 'Mirrors down (others in their group answered):', '', '| Source | id | Problem | Tools |', '| --- | --- | --- | --- |', ...warned.map(row)] : []),
      ...(known.length ? ['', 'Known problems (marked `known` in the list, not counted):', '', ...known.map(({ s }) => `- ${s.name}: ${s.known}`)] : []),
      ...(fixed.length ? ['', 'Marked `known` but answering now (remove the note):', '', ...fixed.map(({ s }) => `- ${s.name}`)] : []),
      '', 'The list of sources is `assets/lib/sources.js`; the check is `tests/sources-check.js`. This issue is updated each night and closed by itself when every source answers again.',
    ].join('\n');
    fs.writeFileSync(report, md);
  }
  process.exit(failed.length ? 1 : 0);
})();
