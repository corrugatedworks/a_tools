// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the estimated forms of buildings (assets/lib/forms.js) as they are chosen by hand on the card of a building: a
// church tower, a dome, or no estimated form at all. FORM.of: building id (gid) → the choice as short text (ATForms.CODE);
// the link (bf=id-choice_id-choice), the project file and Undo carry it. M.first keeps the buildings as they were shaped. The
// list of parts is in ../app.js.
import { M } from './site.js';
import { groupOf } from './shape.js';

export const FORM = { of: new Map() };
const plain = b => (!b.form && b.roof && b.roof.guessed ? base(b) : b);
const base = b => { const { grp, h0, z10, edited, form, ...m } = b; return m.roof && m.roof.guessed ? { ...m, roof: null, lod2: null } : m; };   // a guessed roof goes when a dome comes
// Puts the chosen forms into the model; placeMine() has to follow. Gives whether anything is another one now.
export function placeForms() {
  if (!M) return false; const sig = JSON.stringify([...FORM.of]); if (M.formSig === sig || (!M.first && !FORM.of.size)) return false;
  const B = M.unready || M.before; if (B) { M.trees = B.trees; M.before = M.unready = null; }   // (your building and the ready-made models are placed again after this)
  const F = M.first || (M.first = { buildings: M.buildings, groups: M.groups || M.buildings.map((_, i) => [i]) }), roads = (M.lay.roads || []).map(r => r.pts), list = [], seen = new Set();
  M.groups = F.groups.map(g => {
    const pcs = g.flatMap(i => {
      const b = F.buildings[i], code = b.gid && !b.wall && !b.bridge ? FORM.of.get(b.gid) : null; if (!code) return [b];
      const at = b.gid + (b.form ? '' : i); if (seen.has(at)) return []; seen.add(at);   // the other pieces of a form
      if (!b.form && !ATForms.roomy(plain(b)) && !ATForms.offers(plain(b))) return [b];
      const raw = b.form ? b.form.raw : base(b), kind = b.form ? b.form.kind : null;
      let r = null; try { r = ATForms.build(raw, kind, code, { roads, roofs: !M.forms || M.forms.roofs !== false, hips: ATForms.pitched(M.site.lat, M.site.lng) }); } catch (e) { console.error(e); }
      return r || [{ ...raw, form: { kind, raw, code, h: raw.z1 - raw.zm, hips: true } }];
    });
    if (pcs.length) groupOf(pcs); return pcs.map(b => list.push(b) - 1);
  }).filter(g => g.length);
  M.buildings = list; M.formSig = sig; M.wallBlocks = null; return true;
}
// The pieces of one form have the height of the building together: factor k on what each was made with.
export const ofForm = b => !!(b && b.form && b.split);
export const heightOf = b => (ofForm(b) ? b.form.now || b.form.h : b.height || b.z1 - b.z0);
// Buildings to count, or to write as an outline with a height: the pieces of a form are one, with the outline of the map.
export function oneEach(bs) {
  const seen = new Set(); return bs.flatMap(b => { if (!ofForm(b)) return [b]; if (seen.has(b.form)) return []; seen.add(b.form); const h = heightOf(b); return [{ ...b, outer: b.form.raw.outer, holes: b.form.raw.holes, height: h, z1: b.zm + h, lod2: null }]; });
}
// The buildings of the map, the only way to count them: the parts of one building (a mosque with its minarets) are one, and
// stand here as their main body. Walls, bridges and your own drawn building are no buildings of the map.
export function buildingsOf(bs) {
  const by = new Map(), area = b => Math.abs(ATTerrain.signedArea(b.outer));
  oneEach(bs.filter(b => !b.wall && !b.bridge && !b.mine)).forEach(b => { const k = b.grp || b, was = by.get(k); if (!was || (!b.spire && (was.spire || area(b) > area(was)))) by.set(k, b); });
  return [...by.values()];
}
// The stage building that was taken off at a point of the ground: { gid }, or null.
export const stageAt = (x, y) => (M && M.first ? M.first.buildings : []).find(b => b.form && b.form.kind === 'stage' && FORM.of.has(b.gid) && ATTerrain.inside([x, y], b.outer)) || null;

// ---------- The card ----------
const pick = (id, label, v, list) => `<div class="fld"><span>${label}</span><select id="${id}" class="sl" aria-label="${label}">${list.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`;
const SHAPE = { church: ['Nave, estimated', 'Plain block'], hall: ['Hipped roof, estimated', 'Flat roof'], yard: ['Courtyard, estimated', 'No courtyard'], stage: ['Stage, estimated', 'No stage'] };
const domeOf = b => { const d = (b.grp ? b.grp.pieces : [b]).find(p => p.role === 'dome'); if (!d) return 0; const x = d.outer.map(p => p[0]); return Math.round(Math.max(...x) - Math.min(...x)); };
const aboutOf = b => { const id = (b.tags || {}).wikidata; return (id && (M.heritage || []).find(h => h.id === id)) || null; };   // what Wikidata says of the item that the map names
export function formFields(b) {
  const o = !b.mine && !b.model && ATForms.offers(plain(b), aboutOf(b)); if (!o) return ''; const c = ATForms.choice(o.code), tower = o.tower && !c.plain && (b.grp ? b.grp.pieces : [b]).some(p => p.role === 'nave');
  const by = o.kind === 'hall' && !b.form.hips ? ['h', ''] : ['', 'x'], on = o.kind && ATForms.drawn(b.form);   // what turns the shape on and off
  if (o.ring) return pick('bfShape', 'Roof', c.ring ? 'r' : '', [['', 'No roof'], ['r', 'Over the stands']]);
  return (o.kind ? pick('bfShape', 'Shape', by[on ? 0 : 1], [[by[0], SHAPE[o.kind][0]], [by[1], SHAPE[o.kind][1]]]) : '') +
    (tower ? pick('bfTower', 'Tower', c.tower, [['', 'No tower'], ['a', 'One in front'], ['b', 'Two in front'], ['c', 'Over the middle']]) : '') +
    (o.dome ? pick('bfDome', 'Dome', o.auto && c.plain ? 'x' : c.dome, [...(o.auto ? [['', 'Many small domes'], ['x', 'No dome']] : [['', 'No dome']]), ['m', 'In the middle'], ['f', 'At the entrance'], ...(o.many && !o.auto ? [['g', 'Many small domes']] : [])]) + (c.dome && c.dome !== 'g' ? `<div class="fld"><span>Width of the dome</span><span class="step"><input class="num" id="bfWide" type="number" min="2" max="60" step="1" inputmode="numeric" aria-label="Width of the dome" value="${domeOf(b)}"><i>m</i></span></div>` : '') : '');
}
// The choice that the fields of the card stand for now.
export function formCode(el, b) {
  const v = id => { const e = el.querySelector('#' + id); return e ? e.value : ''; }, d = v('bfDome'), w = Math.round(+v('bfWide')), old = ATForms.choice(b.form ? b.form.code : '');
  const wide = d && w >= 2 && (old.wide || w !== domeOf(b)) ? Math.min(60, w) : ''; if (d === 'g' || d === 'x') return d; return v('bfShape') + v('bfTower') + (d ? d + wide : '');
}
export const formFacts = b => {
  const f = b.form; if (!f) return []; const c = ATForms.choice(f.code), out = [], up = (b.grp ? b.grp.pieces : [b]).some(p => p.spire || p.role === 'tower');
  if (f.kind === 'bowl') return ['You added a roof over the stands. The stands and the roof are an estimate, made from the outline on the map'];
  if (ATForms.drawn(f)) out.push({ church: 'The nave and the roof are an estimate, made from the outline on the map', hall: 'The hipped roof is an estimate, as large historic buildings usually have one', yard: 'The courtyard is an estimate, as buildings of this kind have one and the map does not show it', stage: 'The stage building is an estimate, made from the outline and the open side of the theatre' }[f.kind]);
  else if (f.kind === 'hall') out.push('The map does not say what the roof looks like, so it is drawn flat');
  if (b.towerH && !up) out.push(`The known height of ${(+b.towerH).toFixed(1).replace(/\.0$/, '')} m is probably that of a tower. The map does not say where the tower stands`);
  if (c.dome === 'g') out.push('You added the small domes');
  else if (c.tower || c.dome) out.push(`You added the ${[c.tower && (c.tower === 'b' ? 'towers' : 'tower'), c.dome && 'dome'].filter(Boolean).join(' and the ')}`);
  return out.filter(Boolean);
};
