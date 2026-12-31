// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the laser plates worked out beside the page, so that the page can be used and the work can be stopped
// meanwhile. A classic worker: the same two libraries as the page, and Clipper from an address made by the page, which has
// checked it. In: { clip, data }; out: { at } (share done), then { plates }, { error } or { broken } (it cannot run here).
self.window = self;
self.onmessage = e => {
  try { importScripts(e.data.clip, '../../../assets/lib/terrain.js', '../../../assets/lib/laser.js'); } catch (x) { self.postMessage({ broken: String(x && x.message) }); return; }
  let last = 0;
  try { self.postMessage({ plates: self.ATLaser.plates(e.data.data, at => { const t = Date.now(); if (t - last > 100) { last = t; self.postMessage({ at }); } }) }); } catch (x) { self.postMessage({ error: String(x && x.message) }); }
};
