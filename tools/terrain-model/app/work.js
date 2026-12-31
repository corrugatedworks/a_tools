// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: long work done beside the page, so that the page never stands still: a classic worker with the same libraries
// as the page. Clipper and earcut come from addresses made by the page, which has checked them (beside.js). In: { libs,
// job, args }; out: { tell } (how far it is), then { ok }, { error, why } or { broken } (it cannot run here).
self.window = self;
let ready = null;
// The one helper of ../../../assets/atools.js that the libraries need here; the rest of that file is about the page.
self.ATools = { async fetchJson(url, opts = {}, ms = 30000) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    if (r.status === 429) throw Object.assign(new Error('429'), { why: 'The data server is busy (too many requests).' });
    if (!r.ok) throw Object.assign(new Error(String(r.status)), { why: `The data server answered with an error (${r.status}).` });
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') e.why = 'The data server took too long to answer.';
    else if (!e.why) e.why = navigator.onLine === false ? 'You seem to be offline.' : 'The data server could not be reached.';
    throw e;
  } finally { clearTimeout(timer); }
} };
const start = libs => {
  importScripts(...libs, ...['fabric', 'forms', 'ghsl', 'model', 'utm', 'cog', 'terrain', 'structures', 'land', 'sentinel', 'landcover', 'opendata', 'pmtiles', 'overture', 'export3d', 'gisfiles', 'canopy', 'laser'].map(f => `../../../assets/lib/${f}.js`));
  return import('./jobs.js');
};
self.onmessage = async e => {
  const { libs, job, args } = e.data; let J;
  try { J = await (ready || (ready = start(libs))); } catch (x) { self.postMessage({ broken: String(x && x.message) }); return; }
  try { const ok = await J.JOBS[job](...args, (...a) => self.postMessage({ tell: a })); self.postMessage({ ok }); }
  catch (x) { self.postMessage(x && x.name === 'DataCloneError' ? { broken: x.message } : { error: String(x && x.message), why: x && x.why }); }
};
