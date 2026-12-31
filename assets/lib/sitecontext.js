// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools site context for the Site Model report: residents around the site (GHS-POP, ghsl.js).
// ATContext.load(model, inside, done) puts { square, near } into model.people, or { square: null } when the source did not answer,
// and calls done; model is { site, half }, inside(x, y) says what lies in a drawn area. It never blocks the report.
(function () {
const NEAR = 1000;   // radius for residents (m)
const about = 'The number of people is a modelled estimate for 2025 on cells of about 90 m, not a census. GHS-POP R2023A, European Commission JRC (CC BY 4.0).';
const people = v => v < 1 ? 'None' : v < 100 ? 'Under 100' : (+v.toPrecision(2)).toLocaleString('en-US');

// Residents in the model square (or in the drawn area) and in the circle of NEAR metres: each cell counts where its middle lies.
function count(G, half, inside) {
  let square = 0, near = 0;
  G.each((x, y, v) => { if (Math.abs(x) <= half && Math.abs(y) <= half && (!inside || inside(x, y))) square += v; if (Math.hypot(x, y) <= NEAR) near += v; });
  return { square, near };
}
// The figure stays on the model, so the report can be written again without asking the server again.
function load(model, inside, done) {
  if (model.asking) return; model.asking = true;
  new Promise(r => r(ATGhsl.population(model.site, Math.max(NEAR, model.half)))).then(G => count(G, model.half, inside)).catch(e => { console.warn(e); return { square: null }; })
    .then(p => { model.people = p; model.asking = false; done(); });
}
window.ATContext = { load, count, people, about };
})();
