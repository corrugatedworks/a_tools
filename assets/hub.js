  const $ = id => document.getElementById(id);
  function showNow() {
    const s = ATools.getSite();
    // The name can come from a shared link or a place search: written as text, never as HTML.
    const el = $('siteNow'), b = document.createElement('b');
    el.textContent = '';
    if (s) { b.textContent = s.name || (+s.lat).toFixed(4) + ', ' + (+s.lng).toFixed(4); el.append('Your site: ', b); }
  }
  $('go').onclick = async () => {
    const q = $('q').value.trim(); if (!q) return;
    const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) { ATools.setSite({ lat: +m[1], lng: +m[2] }); showNow(); return; }
    $('siteNow').innerHTML = '<span class="spinner"></span>Finding…';
    try {
      const s = await ATools.geocode(q);
      if (!s) { $('siteNow').textContent = 'Place not found. Try a district or city name.'; return; }
      ATools.setSite(s); showNow();
    } catch { $('siteNow').textContent = 'Search failed. You can still set the site inside each tool.'; }
  };
  $('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
  showNow();
