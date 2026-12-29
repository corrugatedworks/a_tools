// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Test fixture: one page of the 3DBAG API (CityJSON features in RD New, as api.3dbag.nl answers) with gable-roofed
// houses placed in metres from (cx, cy). Each house: { id, ox, oy, w (east), d (north), e (eaves), r (ridge rise) },
// on ground at NAP g. Its LoD 2.2 solid is closed and faces outwards; its volume is w·d·e + w·d·r/2.
function bagPage({ cx, cy, g = 0.5, houses }) {
  const s = 0.001, q = v => Math.round(v / s);
  const features = houses.map(h => {
    const x0 = h.ox - h.w / 2, x1 = h.ox + h.w / 2, y0 = h.oy - h.d / 2, y1 = h.oy + h.d / 2, ym = h.oy, e = h.e, r = h.r;
    const P = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, e], [x1, y0, e], [x1, y1, e], [x0, y1, e], [x0, ym, e + r], [x1, ym, e + r],
      [x0, y0, -g], [x1, y0, -g], [x1, y1, -g], [x0, y1, -g]];   // the last four: the footprint (LoD 0) at NAP 0
    const vertices = P.map(([x, y, z]) => [q(x), q(y), q(z + g)]);
    const faces = [[0, 3, 2, 1], [0, 1, 5, 4], [2, 3, 7, 6], [3, 0, 4, 8, 7], [1, 2, 6, 9, 5], [4, 5, 9, 8], [6, 7, 8, 9]];
    const id = 'NL.IMBAG.Pand.' + h.id;
    return { type: 'CityJSONFeature', id, vertices, CityObjects: {
      [id]: { type: 'Building', attributes: { b3_h_maaiveld: g, b3_h_dak_max: g + e + r, b3_dak_type: 'slanted', b3_pw_datum: 2023 }, children: [id + '-0'], geometry: [{ lod: '0', type: 'MultiSurface', boundaries: [[[10, 11, 12, 13]]] }] },
      [id + '-0']: { type: 'BuildingPart', parents: [id], geometry: [{ lod: '2.2', type: 'Solid', boundaries: [faces.map(f => [f])],
        semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'WallSurface' }, { type: 'RoofSurface' }], values: [[0, 1, 1, 1, 1, 2, 2]] } }] } } };
  });
  return { type: 'FeatureCollection', metadata: { transform: { scale: [s, s, s], translate: [cx, cy, 0] } }, features, numberMatched: houses.length * 2, numberReturned: houses.length * 2, links: [] };
}
module.exports = { bagPage };
