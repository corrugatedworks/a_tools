// a_tools site context for the Site Model report: residents around the site (GHS-POP, ghsl.js).
// ATContext.show(el, model) writes into el; model is { site, half }. It never blocks: the line says it is loading,
// then gives the figure or says it is unavailable.
(function () {
const NEAR = 1000;   // radius for residents (m)
const CREDIT = 'GHS-POP R2023A (2025), European Commission JRC (CC BY 4.0).';
const num = v => Math.round(v).toLocaleString('en-US');
const people = v => v < 1 ? 'no' : v < 100 ? 'fewer than 100' : 'about ' + num(+v.toPrecision(2));
const side = m => m >= 1000 ? `${+(m / 1000).toFixed(2)} km` : `${num(m)} m`;

// Residents in the model square and in the circle of NEAR metres: each cell counts where its middle lies.
function count(G, half, inside) {
  let square = 0, near = 0;
  G.each((x, y, v) => { if (Math.abs(x) <= half && Math.abs(y) <= half && (!inside || inside(x, y))) square += v; if (Math.hypot(x, y) <= NEAR) near += v; });
  return { square, near };
}
const popText = (p, half, inside) => `${people(p.square)} residents in the ${inside ? 'area of the model' : `model square (${side(2 * half)} × ${side(2 * half)})`} and ${people(p.near)} within ${side(NEAR)} of the site centre. This is a modelled 2025 estimate on cells of about 90 m, not a census count.`.replace(/^./, c => c.toUpperCase());

function draw(el) {
  el.innerHTML = `<div class="dq-head">Population</div><p class="hint">${el.atModel.context}</p><p class="hint">${CREDIT}</p>`;
}
// The figure stays on the model, so the report can be written again without asking the server again.
function show(el, model) {
  el.atModel = model;
  if (!model.context) {
    model.context = 'Loading…';
    new Promise(r => r(ATGhsl.population(model.site, Math.max(NEAR, model.half))))
      .then(G => popText(count(G, model.half, model.inside), model.half, model.inside))
      .catch(e => { console.warn(e); return 'The population figure is unavailable because the data source did not answer. Build the model again to retry.'; })
      .then(s => { model.context = s; if (el.atModel === model) draw(el); });
  }
  draw(el);
}
window.ATContext = { show, count, popText };
})();
