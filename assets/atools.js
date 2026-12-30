// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// a_tools shared helpers: the site (location) that every tool shares, plus small utilities.
(function () {
  const KEY = 'atools.site';

  // Pilot settings. Both keys are public by design (they only allow sending, not reading).
  // feedbackKey: Web3Forms access key; feedback arrives by e-mail. Empty = open a GitHub issue instead.
  // goatcounter: GoatCounter site code (cookie-free visit counter). Empty = no counting.
  // chmProxy: address of the tree height proxy (netlify/README.md), e.g. 'https://atools-chm.netlify.app'. Empty =
  // Site Model trees keep their rule-of-thumb heights. A browser can also set its own with ?chm=<address> (it asks first).
  const CONFIG = { feedbackKey: '570641e2-fbff-4422-aceb-2da7ce0e2be6', goatcounter: 'corrugatedcardboard', repo: 'corrugatedworks/a_tools', chmProxy: '' };
  // A proxy must be https (http only on this computer), and a new one from a link is kept only when the user says yes,
  // so a link from someone else cannot quietly send this browser's tree height reads (and its sites) to their server.
  const proxyOk = v => { try { const u = new URL(v); return !u.search && !u.hash && !u.username && (u.protocol === 'https:' || (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))); } catch { return false; } };
  const proxyClean = v => String(v || '').trim().replace(/\/+$/, '');
  let chmAsked = null;   // the ?chm= value already handled on this page
  function chmProxy() {
    try {
      const q = new URLSearchParams(location.search).get('chm');
      if (q !== null && q !== chmAsked) {
        chmAsked = q;
        const v = proxyClean(q);
        if (!v) localStorage.removeItem('atools.chmProxy');
        else if (v !== localStorage.getItem('atools.chmProxy')) {
          if (!proxyOk(v)) toast('The tree height proxy was not used: its address must start with https://.', 9000);
          else if (confirm(`Read tree heights through ${v} in this browser from now on?\n\nSay yes only if you set up this proxy yourself or trust who did. Open the page with ?chm= (empty) to forget it.`)) localStorage.setItem('atools.chmProxy', v);
        }
      }
      const v = proxyClean(localStorage.getItem('atools.chmProxy') || CONFIG.chmProxy);
      return proxyOk(v) ? v : '';
    } catch { const v = proxyClean(CONFIG.chmProxy); return proxyOk(v) ? v : ''; }
  }

  function getSite() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  }
  function setSite(site) {
    try { localStorage.setItem(KEY, JSON.stringify(site)); } catch {}
    showSite();
  }
  // The shared parcel (a plot outline the user loaded or drew): { name, rings: [[[lat, lng]]], source }.
  const PKEY = 'atools.parcel';
  function getParcel() { if (linkParcel) return linkParcel; try { return JSON.parse(localStorage.getItem(PKEY)) || null; } catch { return null; } }
  function setParcel(p) { linkParcel = null; try { if (p) localStorage.setItem(PKEY, JSON.stringify(p)); else localStorage.removeItem(PKEY); } catch {} }
  // The area chosen around the place, shared by the tools that work on an area, written as in the links of the Site Model:
  // s500 (a square, its side), c250 (a circle, its radius), r300x200 or p-100,-80;120,-80;… (corners), metres around the site.
  // A polygon belongs to its place: when the place has moved since, it is not used.
  const AKEY = 'atools.area', AREAS = /^(s\d{2,4}|c\d{2,4}|r\d{2,5}x\d{2,5}|p-?\d+,-?\d+(;-?\d+,-?\d+){2,199})$/;
  function getArea() {
    try { const a = JSON.parse(localStorage.getItem(AKEY)), s = getSite(); return a && AREAS.test(a.code) && (a.code[0] !== 'p' || (s && Math.abs(a.lat - s.lat) < 1e-5 && Math.abs(a.lng - s.lng) < 1e-5)) ? a.code : ''; } catch { return ''; }
  }
  function setArea(code) { const s = getSite() || {}; try { if (AREAS.test(code)) localStorage.setItem(AKEY, JSON.stringify({ code, lat: s.lat, lng: s.lng })); } catch {} }

  // ---------- A link to a tool: the place, the area, the page and the settings ----------
  // #at=41.0082,28.9784&n=Name&area=s500&view=landuse&_id=value… It stands after the #, so it is not sent to any server. It is
  // made only when "Copy link" is pressed. Opening it sets the place before the tool starts, and the settings when it is ready.
  // (The Site Model has links of its own, with the same first words.) A tool can add what is not in a control of its panel:
  // ATools.inLink(key, () => text or '', text => …).
  const LINK = document.querySelector('.tool') && /^#at=-?\d/.test(location.hash) ? new URLSearchParams(location.hash.slice(1)) : null, inLinkMore = [];
  let linkParcel = null;
  if (LINK) {
    const [lat, lng] = LINK.get('at').split(',').map(Number);
    if (Math.abs(lat) <= 85 && Math.abs(lng) <= 180) { try { localStorage.setItem(KEY, JSON.stringify({ lat, lng, name: (LINK.get('n') || '').slice(0, 120) })); } catch {} setArea(LINK.get('area') || ''); }
    // The parcel of a link is for this page only: your own one is not lost.
    const ring = (LINK.get('parcel') || '').split(';').map(p => p.split(',').map(Number)).filter(p => p.length === 2 && p.every(isFinite)); if (ring.length > 2) linkParcel = { name: 'Parcel of the link', rings: [ring], source: 'link' };
    history.replaceState(history.state, '', location.pathname + location.search + (/^[a-z-]{1,20}$/.test(LINK.get('view') || '') ? '#' + LINK.get('view') : ''));
  }
  const controls = () => [...document.querySelectorAll('.tool input[id], .tool select[id], .tool textarea[id]')].filter(e => !e.disabled && !/^(file|button|hidden)$/.test(e.type) && e.id !== 'q' && !e.closest('[data-nolink]'));
  const segs = () => [...document.querySelectorAll('.tool .seg[id]')].filter(e => !e.closest('[data-nolink]')), segAt = g => [...g.querySelectorAll('button')].findIndex(b => b.classList.contains('on'));
  const segAt0 = Object.fromEntries(segs().map(g => [g.id, segAt(g)]));
  const first = e => (e.tagName !== 'SELECT' ? e.defaultValue : (([...e.options].find(o => o.defaultSelected) || e.options[0] || {}).value));
  function link() {
    const s = getSite(), q = new URLSearchParams(); if (!s) return location.href;
    q.set('at', `${(+s.lat).toFixed(5)},${(+s.lng).toFixed(5)}`); if (s.name) q.set('n', s.name); if (getArea()) q.set('area', getArea());
    if (/^#[a-z-]{1,20}$/.test(location.hash)) q.set('view', location.hash.slice(1));
    segs().forEach(g => { const i = segAt(g); if (i >= 0 && i !== segAt0[g.id]) q.set('_' + g.id, i); });
    controls().forEach(e => { if (/^(checkbox|radio)$/.test(e.type)) { if (e.checked !== e.defaultChecked) q.set('_' + e.id, +e.checked); } else if (e.value !== first(e)) q.set('_' + e.id, e.value); });
    const p = window.ATParcel && getParcel(); if (p && p.rings && p.rings[0] && p.rings[0].length < 80) q.set('parcel', p.rings[0].map(c => c.map(v => (+v).toFixed(6)).join(',')).join(';'));
    inLinkMore.forEach(([k, get]) => { const v = get(); if (v) q.set(k, v); });
    return location.href.split('#')[0] + '#' + q.toString().replace(/%2C/g, ',').replace(/%3B/g, ';');
  }
  function openLink() {
    if (!LINK) return;
    segs().forEach(g => { const b = LINK.has('_' + g.id) && g.querySelectorAll('button')[+LINK.get('_' + g.id)]; if (b && !b.classList.contains('on') && !b.disabled) b.click(); });
    controls().forEach(e => {
      const v = LINK.get('_' + e.id); if (v == null) return;
      if (/^(checkbox|radio)$/.test(e.type)) e.checked = v === '1'; else { const was = e.value; e.value = v; if (e.tagName === 'SELECT' && e.selectedIndex < 0) e.value = was; }
      ['input', 'change'].forEach(n => e.dispatchEvent(new Event(n, { bubbles: true })));
    });
    inLinkMore.forEach(([k, , set]) => { if (LINK.get(k)) set(LINK.get(k)); });
  }
  const inLink = (key, get, set) => inLinkMore.push([key, get, set]);
  async function copyLink(first = '') { const u = link(); try { await navigator.clipboard.writeText(u); toast(first + 'The link is copied. It opens this page with the same place and settings.', 6000); } catch { prompt('Copy this link:', u); } track('link/copy'); }
  function addLinkButton() {
    const bar = document.querySelector('.topbar'); if (!bar || !document.querySelector('.tool') || bar.querySelector('.link-btn')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'link-btn'; b.textContent = 'Copy link'; b.title = 'Copy a link to this page with the place and the settings';
    b.onclick = () => copyLink();
    bar.insertBefore(b, bar.querySelector('.src-link') || bar.querySelector('.fb-open') || document.getElementById('sitePill'));
  }
  // Header pill showing the shared site, if any.
  function showSite() {
    const el = document.getElementById('sitePill');
    if (!el) return;
    const s = getSite();
    el.hidden = !s;
    if (s) el.textContent = (s.name ? s.name + ' · ' : '') + `${(+s.lat).toFixed(4)}, ${(+s.lng).toFixed(4)}`;
  }

  // fetch() + JSON with a time limit; throws an Error whose .why is a sentence for the user.
  async function fetchJson(url, opts = {}, ms = 30000) {
    // opts.signal (the caller's) stops it too, e.g. a Cancel button.
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
    if (opts.signal) { if (opts.signal.aborted) ctl.abort(); else opts.signal.addEventListener('abort', () => ctl.abort()); }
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
  }

  // Overpass (OpenStreetMap) query; tries the main server, then public mirrors. When the first server fails, the
  // shared data layer (assets/lib/data.js, loaded on demand) starts reading the same area from OpenFreeMap (OSM
  // vector tiles), then Overture Maps, and that answer is used if every mirror fails too.
  // opts.merge: add the buildings Overture has and OpenStreetMap lacks (for drawings and 3D of buildings).
  // The JSON says where it came from: j.fallback = 'openfreemap' | 'overture' (absent for Overpass).
  // Servers, in the order they are asked. overpass.private.coffee and overpass.kumi.systems answered 200 with an XML
  // "runtime error" (their database is missing) on every call on 21.12.2026 and are left out; the French community
  // server answered a 1 km building query in 0.4 s (the main server 20-60 s, maps.mail.ru 12 s or 504).
  const OVERPASS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
  // The whole time budget for OpenStreetMap in one place (milliseconds; the tests read it as ATools.overpassBudget()).
  //   first    the first server of a try may take this long, the others `mirror`
  //   wait     old behaviour (no standInAfter): keep trying this long after every server failed, before the stand-in
  //   standIn  Site Model default: use the stand-in when OpenStreetMap has not answered after this long
  //   stagger  hedging (standInAfter): the next server is asked when the one before has not answered after this long
  //   retry, retries   after a stand-in is used, OpenStreetMap is asked again every `retry`, `retries` times
  const BUDGET = { first: 60000, mirror: 30000, wait: 75000, standIn: 21000, stagger: 4000, retry: 30000, retries: 10 };
  const budget = () => ({ ...BUDGET, wait: window.ATOOLS_OSM_WAIT != null ? window.ATOOLS_OSM_WAIT : BUDGET.wait, retry: window.ATOOLS_OSM_RETRY != null ? window.ATOOLS_OSM_RETRY : BUDGET.retry,
    stagger: window.ATOOLS_OSM_STAGGER != null ? window.ATOOLS_OSM_STAGGER : BUDGET.stagger });
  const SELF = (document.currentScript && document.currentScript.src) || '';
  let dataP = null;
  function dataLayer() {
    if (window.ATData) return Promise.resolve(window.ATData);
    if (!dataP) dataP = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = SELF ? SELF.replace(/atools\.js(\?.*)?$/, 'lib/data.js') : '../../assets/lib/data.js';
      s.onload = () => res(window.ATData); s.onerror = () => { dataP = null; rej(new Error('data.js')); }; document.head.appendChild(s);
    });
    return dataP;
  }
  // Busy servers usually answer again within a minute, and the stand-ins lack most of the detail (land use, stops,
  // landmarks), so by default: when every mirror fails, keep trying for `wait` before falling back. With opts.onOsm the
  // fallback answer is used at once, but OpenStreetMap is asked again in the background every `retry` for a few
  // minutes, and onOsm(j) gets its answer to redraw with; opts.onGiveUp() when it never answers.
  // opts.standInAfter (ms): do not wait for the servers to fail, use the stand-in when OpenStreetMap has not answered by
  // then (the servers are asked one after the other, 4 s apart, the first answer wins), and go on asking in the background.
  // (Tests set window.ATOOLS_OSM_WAIT / ATOOLS_OSM_RETRY / ATOOLS_OSM_STAGGER.)
  // No area in any tool is larger than a 5 km square (half = 2500 m). Everything that sets an area goes through clampHalf.
  // One exception: a polygon or a rectangle drawn in the Site Model, which may be up to 10 km across (half = MAX_DRAWN).
  const MAX_HALF = 2500, MAX_DRAWN = 5000;
  const clampHalf = (h, max = MAX_HALF) => Math.min(max, Math.max(1, +h || 0));
  const sleep = t => new Promise(r => setTimeout(r, t));
  const hopeless = e => /too (big|large)/.test((e && e.why) || '') || navigator.onLine === false;
  // An answer that is a page, a runtime error or has no elements counts as a failure.
  function checkAnswer(j) {
    if (!j || !Array.isArray(j.elements)) throw Object.assign(new Error('no elements'), { why: 'The data server sent an empty answer.' });
    // Overpass reports its own timeouts inside a 200 response.
    if (j.remark && /runtime error|timed out|out of memory/i.test(j.remark))
      throw Object.assign(new Error(j.remark), { why: 'The area is too large, or the server is too busy right now.' });
    return j;
  }
  async function overpassOnce(q, ms, first, onFail) {
    let last;
    for (let i = 0; i < OVERPASS.length; i++) {
      try {
        return { j: checkAnswer(await fetchJson(OVERPASS[i], { method: 'POST', body: 'data=' + encodeURIComponent(q) }, first && !i ? ms : Math.min(ms, BUDGET.mirror))) };
      } catch (e) { last = e; if (i === 0 && onFail) onFail(); }
    }
    return { last };
  }
  // One try over the servers with hedging: the next server is asked when the one before has failed or has not answered
  // within `stagger`; the first good answer wins and the others are stopped.
  function overpassHedged(q, ms) {
    return new Promise(resolve => {
      const ctl = new AbortController(), stagger = budget().stagger;
      let started = 0, failed = 0, last, over = false, timer;
      const finish = r => { over = true; clearTimeout(timer); ctl.abort(); resolve(r); };
      const next = () => {
        clearTimeout(timer);
        if (over || started >= OVERPASS.length) return;
        const i = started++;
        fetchJson(OVERPASS[i], { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: ctl.signal }, i ? Math.min(ms, BUDGET.mirror) : ms).then(checkAnswer).then(
          j => { if (!over) finish({ j }); },
          e => { if (over) return; last = e; if (++failed >= OVERPASS.length) finish({ last }); else next(); });
        if (started < OVERPASS.length) timer = setTimeout(next, stagger);
      };
      next();
    });
  }
  // Tries again and again until `total` ms have passed; { j } on success, else { last }.
  async function overpassChain(q, ms, total) {
    const t0 = Date.now(); let r;
    for (let k = 0; ; k++) {
      r = await overpassHedged(q, ms);
      const left = total - (Date.now() - t0);
      if (r.j || hopeless(r.last) || left <= 0) return r;
      await sleep(Math.min([5000, 10000, 20000][k] || 30000, left));
    }
  }
  async function overpassEarly(q, ms, opts, startBackup, getBackup, done) {
    const B = budget(), after = opts.standInAfter, chain = overpassChain(q, ms, after + B.retries * B.retry);
    // The stand-in is read from 8 s on, so that it is ready when the wait is over.
    const early = setTimeout(startBackup, Math.min(after, 8000));
    const quick = await Promise.race([chain, sleep(after).then(() => null)]);
    clearTimeout(early);
    if (quick && quick.j) return done(quick.j);
    startBackup();
    const bk = getBackup().then(j => ({ standIn: j }), () => ({ standIn: null }));
    const first = await Promise.race([chain.then(r => ({ r })), bk]);
    if (first.r && first.r.j) return done(first.r.j);
    let stand = first.standIn;
    if (stand === undefined) stand = (await bk).standIn;
    if (!stand) { const r = first.r || await chain; if (r.j) return done(r.j); throw r.last; }
    toast(stand.fallback === 'openfreemap' ? 'OpenStreetMap is slow right now, so this map uses OpenFreeMap. It has less detail and is updated once a week.' : 'OpenStreetMap is slow to answer, so this map starts with Overture Maps data.', 9000);
    (first.r ? Promise.resolve(first.r) : chain).then(r => {
      if (r.j && !hopeless(r.last)) Promise.resolve(done(r.j)).then(opts.onOsm || (() => {}));
      else if (opts.onGiveUp) opts.onGiveUp();
    });
    return done(stand);
  }
  async function overpass(q, ms = BUDGET.first, opts = {}) {
    let backup = null;
    const startBackup = () => { if (!backup && !opts.direct) { backup = dataLayer().then(D => D.fallback(q)); backup.catch(() => {}); } };
    const done = j => opts.merge ? merged(j, q) : j;
    if (opts.standInAfter != null && !opts.direct) return overpassEarly(q, ms, opts, startBackup, () => backup, done);
    let r = await overpassOnce(q, ms, true, startBackup);
    if (r.j) return done(r.j);
    if (opts.direct) throw r.last;   // the caller wants OpenStreetMap itself, not a stand-in
    // Wait for OpenStreetMap a little, unless the query itself is too big or the browser is offline.
    const B = budget();
    for (let t0 = Date.now(), k = 0; !hopeless(r.last) && Date.now() - t0 < B.wait; k++) {
      toast('The OpenStreetMap servers are busy: trying again…', 6000);
      await sleep(Math.min([5000, 10000, 20000][k] || 30000, Math.max(0, B.wait - (Date.now() - t0))));
      const again = await overpassOnce(q, ms, false); if (again.j) return done(again.j); r = again;
    }
    let j;
    try { j = await backup; } catch (e) { throw r.last; }
    if (!j) throw r.last;
    toast(j.fallback === 'openfreemap' ? 'The OpenStreetMap servers are busy, so this map uses OpenFreeMap (updated weekly, with less detail).' : 'OpenStreetMap could not be reached, so this map uses Overture Maps data.', 9000);
    if (opts.onOsm && !hopeless(r.last)) (async () => {
      for (let k = 0; k < B.retries; k++) { await sleep(B.retry); const again = await overpassOnce(q, ms, false); if (again.j) { opts.onOsm(await done(again.j)); return; } }
      if (opts.onGiveUp) opts.onGiveUp();
    })();
    else if (opts.onGiveUp) opts.onGiveUp();
    return done(j);
  }
  const merged = (j, q) => dataLayer().then(D => D.mergeBuildings(j, q)).catch(() => j);

  // A short message at the bottom of the window that goes away by itself.
  function toast(text, ms = 7000) {
    let el = document.getElementById('atToast');
    if (!el) { el = document.createElement('div'); el.id = 'atToast'; el.className = 'at-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = text; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), ms);
  }
  // One-line message for a failed load, e.g. errorText(e, 'buildings').
  const errorText = (e, what) => `${what[0].toUpperCase() + what.slice(1)} could not be loaded. ${e && e.why ? e.why + ' ' : ''}Please try again in a minute${/too (big|large)/.test((e && e.why) || '') ? ' or pick a smaller area' : ''}.`;

  // Coordinates as people write them, in every search box: "41.01, 28.97", "49°57′35.43″K, 15°17′23.56″D", "N 49.96 E 15.29".
  // Letters: N, S, E, W and the Turkish K, G, D, B. O is east in German and west in French, so it is not guessed.
  // → null (not coordinates, so it is a name), { lat, lng } or { error: a sentence for the person }.
  const BAD_PAIR = 'These coordinates are not on the map. Write the latitude first and then the longitude, for example 37.3131, 40.7350.';
  function parseCoords(q) {
    let s = String(q).trim().toUpperCase(); const L = '([NSEWKGDBO])';
    // Decimal commas, when there are two of them apart: "49,95984 15,28988". (One alone, "41,29", is a pair.)
    const commas = s.match(/\d+,\d+/g);
    if (commas && commas.length === 2 && !s.includes('.') && /\d+,\d+[^\d]*[\s;][^\d]*\d+,\d+/.test(s)) s = s.replace(/(\d),(\d)/g, '$1.$2');
    // Degrees, minutes and seconds without their marks, "49 57 35 N 15 17 23 E": only with a letter for both.
    const g = '(\\d{1,3})\\s+(\\d{1,2}(?:\\.\\d+)?)(?:\\s+(\\d{1,2}(?:\\.\\d+)?))?', marked = (d, m, sec) => `${d}°${m}′${sec ? sec + '″' : ''}`;
    let bare = s.match(new RegExp(`^${g}\\s*${L}\\s*[,;/]?\\s*${g}\\s*${L}$`));
    if (bare) s = `${marked(...bare.slice(1, 4))}${bare[4]}, ${marked(...bare.slice(5, 8))}${bare[8]}`;
    else if ((bare = s.match(new RegExp(`^${L}\\s*${g}\\s*[,;/]?\\s*${L}\\s*${g}$`)))) s = `${bare[1]}${marked(...bare.slice(2, 5))}, ${bare[5]}${marked(...bare.slice(6, 9))}`;
    const num = '(\\d+(?:\\.\\d+|,\\d+(?=\\s*[°º˚]))?)', part2 = '(\\d+(?:[.,]\\d+)?)';
    const body = `([-+−])?\\s*${num}(?:\\s*[°º˚](?:\\s*${part2}\\s*['′’ʹ](?![''′’]))?(?:\\s*${part2}\\s*(?:["″”“ʺ]|['′’]{2}))?)?`;
    const first = /^[NSEWKGDBO]/.test(s), part = first ? `${L}\\s*${body}` : `${body}(?:\\s*${L}(?![A-Z]))?`;
    const m = s.match(new RegExp(`^${part}(?:\\s*[,;/]\\s*|\\s+|(?<=[°º˚"″”'′’NSEWKGDBO])(?=[-+−\\dNSEWKGDBO]))${part}[.]?$`));
    if (!m) return null;
    const read = i => { const g = m.slice(i, i + 5), letter = first ? g[0] : g[4], [sign, deg, min, sec] = first ? g.slice(1) : g, n = x => +String(x || 0).replace(',', '.');
      return { letter, sign, bad: n(min) >= 60 || n(sec) >= 60 || (!!sign && !!letter), v: (n(deg) + n(min) / 60 + n(sec) / 3600) * (sign === '-' || sign === '−' ? -1 : 1) }; };
    const a = read(1), b = read(6);
    if (a.letter === 'O' || b.letter === 'O') return { error: 'The letter O means east in German and west in French, Spanish and Italian. Please write E for east or W for west.' };
    const axis = p => (!p.letter ? null : 'NSKG'.includes(p.letter) ? 'lat' : 'lng'), x = axis(a), y = axis(b);
    if (a.bad || b.bad || (x && x === y)) return { error: BAD_PAIR };
    const turned = x === 'lng' || y === 'lat', val = p => (p.letter && 'SGWB'.includes(p.letter) ? -p.v : p.v);
    const lat = +val(turned ? b : a).toFixed(7), lng = +val(turned ? a : b).toFixed(7);
    return Math.abs(lat) > 85 || Math.abs(lng) > 180 ? { error: BAD_PAIR } : { lat, lng };
  }

  // Place search: Nominatim, with Photon (komoot, the same OpenStreetMap data) as a stand-in when Nominatim fails,
  // finds nothing, or has not answered within GEO_SLOW; then whichever finds the place first. → { lat, lng, name, by }
  // or null when neither finds it. A toast says when Photon answered. (Tests set window.ATOOLS_GEO_SLOW.)
  const GEO_SLOW = () => window.ATOOLS_GEO_SLOW != null ? window.ATOOLS_GEO_SLOW : 4000;
  // Every place the search found, for a tool that shows a list: hit.all = [{ lat, lng, name, detail, full }], the one taken
  // first. It is not enumerable, so that a stored or copied site stays { lat, lng, name, by }.
  function found(hit, rows) {
    const seen = new Set(), all = rows.map(([lat, lng, w]) => ({ lat, lng, name: w[0], detail: w.slice(1).filter(x => !/^\d[\d\s-]*$/.test(x)).filter((x, i, a) => x && x !== w[0] && a.indexOf(x) === i).filter((x, i, a) => i < 2 || i === a.length - 1).join(', '), full: w.slice(0, 2).join(', ') }))
      .sort((a, b) => (b.lat === hit.lat && b.lng === hit.lng) - (a.lat === hit.lat && a.lng === hit.lng)).filter(r => { const k = r.name + '|' + r.detail; return !seen.has(k) && seen.add(k); });
    return Object.defineProperty(hit, 'all', { value: all });
  }
  // A province, a state or a small country often has the name of its city, and its middle is open country. The city is then
  // the place that is meant: the largest settlement of that name inside the region comes first. A name of the city may end
  // in the Turkish word for the centre of a province or for its municipality. rows: { name, kind, box: [w, s, e, n], lat, lng }.
  const REGION = /^(country|state|province|region|county|state_district|district|department|prefecture)$/, TOWNS = ['city', 'municipality', 'town', 'borough', 'village'];
  const plainPlace = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/\s+(merkez|belediyesi)$/, '').trim();
  function cityFirst(rows, q) {
    const a = rows[0]; if (!a || !REGION.test(a.kind) || !a.box) return rows;
    const names = [a.name, String(q).split(',')[0]].map(plainPlace), rank = r => TOWNS.indexOf(r.kind);
    const c = rows.filter(r => rank(r) >= 0 && names.includes(plainPlace(r.name)) && r.lng >= a.box[0] && r.lat >= a.box[1] && r.lng <= a.box[2] && r.lat <= a.box[3]).reduce((m, r) => (m && rank(m) <= rank(r) ? m : r), null);
    return c ? [c, ...rows.filter(r => r !== c)] : rows;
  }
  // (Nominatim refuses a program that does not say who it is, with 403; a page on the web is let through by its address.)
  async function nominatim(q) {
    const j = await fetchJson('https://nominatim.openstreetmap.org/search?format=json&limit=10&q=' + encodeURIComponent(q), {}, 15000);
    if (!j[0]) return null;
    const w = r => r.display_name.split(',').map(x => x.trim());
    const rows = cityFirst(j.map(r => ({ name: r.name || w(r)[0], kind: r.addresstype || r.type || '', box: r.boundingbox && [2, 0, 3, 1].map(i => +r.boundingbox[i]), lat: +r.lat, lng: +r.lon, w: w(r) })), q);
    return found({ lat: rows[0].lat, lng: rows[0].lng, name: rows[0].w.slice(0, 2).filter((x, i, a) => a.indexOf(x) === i).join(', '), by: 'nominatim' }, rows.map(r => [r.lat, r.lng, r.w]));
  }
  async function photonRows(q, opts = {}) {
    const j = await fetchJson('https://photon.komoot.io/api/?limit=10&q=' + encodeURIComponent(q), opts, 12000), all = ((j && j.features) || []).filter(f => f.geometry);
    return cityFirst(all.map(f => { const p = f.properties || {}, e = p.extent; return { f, name: p.name, kind: (p.osm_value === 'administrative' ? p.type : p.osm_value) || '', box: e && [e[0], Math.min(e[1], e[3]), e[2], Math.max(e[1], e[3])], lng: +f.geometry.coordinates[0], lat: +f.geometry.coordinates[1] }; }), q).map(r => r.f);
  }
  const photonHit = g => { const r = g.properties || {}; return [+g.geometry.coordinates[1], +g.geometry.coordinates[0], [r.name, r.district, r.city || r.county, r.state, r.country].filter(Boolean)]; };
  async function photon(q) {
    const fs = await photonRows(q); if (!fs.length) return null;
    // Photon does not rank places by size: when the first answer is a settlement, take the largest settlement of
    // that name ("Kadıköy": the Istanbul district, not a village of that name). Other answers (a castle) stay first.
    const RANK = ['city', 'town', 'borough', 'suburb', 'quarter', 'neighbourhood', 'village', 'hamlet'], rk = f => { const i = RANK.indexOf((f.properties || {}).osm_value); return i < 0 ? 99 : i; };
    const f = rk(fs[0]) === 99 ? fs[0] : fs.filter(g => rk(g) < 99 && (g.properties || {}).name === fs[0].properties.name).reduce((a, g) => rk(g) < rk(a) ? g : a);
    const p = f.properties || {}, [lng, lat] = f.geometry.coordinates;
    const name = [p.name, p.district, p.city || p.county, p.state].filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 2).join(', ');
    return found({ lat: +lat, lng: +lng, name: name || q, by: 'photon' }, fs.map(g => { const h = photonHit(g); if (!(g.properties || {}).name) h[2].unshift(q); return h; }));
  }
  // The first of the promises to give a place; null when all give none; throws when all fail.
  const firstHit = ps => new Promise((res, rej) => {
    let left = ps.length, err = null, none = false;
    const one = () => { if (!--left) none || !err ? res(null) : rej(err); };
    ps.forEach(p => p.then(r => { if (r) res(r); else { none = true; one(); } }, e => { err = err || e; one(); }));
  });
  async function geocode(q) {
    const n = nominatim(q); n.catch(() => {});
    let timer, first;
    try { first = await Promise.race([n, new Promise(r => { timer = setTimeout(() => r('slow'), GEO_SLOW()); })]); }
    catch (e) { first = e; }
    finally { clearTimeout(timer); }
    if (first && first.by) return first;
    const p = photon(q);
    let hit;
    try { hit = await (first === 'slow' ? firstHit([n, p]) : firstHit([p])); }
    catch (e) { if (first === null) return null; throw first instanceof Error ? first : e; }
    if (hit && hit.by === 'photon')
      toast(first === null ? 'This place was found with a second search service, Photon (OpenStreetMap data).' : 'The place search (Nominatim) is busy, so this place was found with Photon (OpenStreetMap data).', 7000);
    return hit;
  }

  // Suggestions under a search box while a place is typed. They come from Photon alone: the rules of Nominatim forbid asking it
  // while somebody types. A request goes out after a short pause, from three letters on, and stops the one before it. When
  // Photon does not answer, no list comes, and Enter searches as it always does.
  // suggest(input, pick): pick({ lat, lng, name }) is called with the place that was chosen (its name also goes into the box).
  // Call it before the page listens to the keys of the box itself. The list lies over the page, below the box or above it,
  // wherever there is more room (on a phone the keyboard takes the lower half).
  const SUGGEST_WAIT = 300, SUGGEST_FROM = 3;
  let suggestN = 0;
  function suggest(input, pick) {
    const id = 'atSuggest' + (++suggestN), el = document.createElement('div'), list = document.createElement('div'), credit = document.createElement('small');
    el.className = 'at-suggest'; el.hidden = true; list.id = id; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Suggested places');
    credit.textContent = 'Suggestions from Photon, © OpenStreetMap contributors'; el.append(list, credit); document.body.append(el);
    for (const [k, v] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id, autocomplete: 'off' })) input.setAttribute(k, v);
    let rows = [], at = -1, timer = 0, ctl = null;
    const mark = i => {
      at = i; [...list.children].forEach((o, k) => { o.classList.toggle('on', k === i); o.setAttribute('aria-selected', k === i); });
      if (i < 0) input.removeAttribute('aria-activedescendant'); else { input.setAttribute('aria-activedescendant', list.children[i].id); list.children[i].scrollIntoView({ block: 'nearest' }); }
    };
    const close = () => { clearTimeout(timer); if (ctl) ctl.abort(); ctl = null; el.hidden = true; input.setAttribute('aria-expanded', 'false'); mark(-1); };
    const put = () => {
      if (el.hidden) return; const r = (input.closest('.in, .row') || input).getBoundingClientRect(), v = window.visualViewport, top = v ? v.offsetTop : 0, end = top + (v ? v.height : innerHeight);
      const below = end - r.bottom - 12, above = r.top - top - 12, up = below < 240 && above > below;
      Object.assign(el.style, { left: r.left + 'px', width: r.width + 'px', maxHeight: Math.max(96, Math.min(360, up ? above : below)) + 'px', top: up ? 'auto' : r.bottom + 4 + 'px', bottom: up ? innerHeight - r.top + 4 + 'px' : 'auto' });
    };
    const choose = i => { const f = rows[i]; if (!f) return; close(); input.value = f.name; pick({ lat: f.lat, lng: f.lng, name: f.full }); };
    const show = all => {
      rows = all; list.textContent = '';
      rows.forEach((f, i) => { const o = document.createElement('div'); o.id = `${id}-${i}`; o.setAttribute('role', 'option'); o.append(Object.assign(document.createElement('span'), { textContent: f.name }), Object.assign(document.createElement('small'), { textContent: f.detail })); o.onclick = () => choose(i); list.append(o); });
      el.hidden = !rows.length; input.setAttribute('aria-expanded', String(!el.hidden)); mark(-1); el.scrollTop = 0; put();
    };
    input.addEventListener('input', e => {
      const q = input.value.trim(); clearTimeout(timer); if (ctl) ctl.abort(); ctl = null;
      if ([...q].length < SUGGEST_FROM || parseCoords(q) || /^[-+\d.,;°\s]+$/.test(q)) return close();
      timer = setTimeout(async () => {
        const mine = ctl = new AbortController();
        try { const fs = (await photonRows(q, { signal: mine.signal })).filter(g => (g.properties || {}).name); if (ctl === mine && document.activeElement === input) show(fs.length ? found({}, fs.map(photonHit)).all.slice(0, 6) : []); }
        catch { if (ctl === mine) close(); }
      }, SUGGEST_WAIT);
    });
    input.addEventListener('keydown', e => {
      if (e.isComposing) return; const open = !el.hidden, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.key === 'Enter') { if (open && at >= 0) { stop(); choose(at); } else close(); }
      else if (open && e.key === 'Escape') { stop(); close(); }
      else if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { stop(); const n = rows.length + 1; mark((at + 1 + (e.key === 'ArrowDown' ? 1 : n - 1)) % n - 1); }
    });
    el.addEventListener('mousedown', e => e.preventDefault());   // the box keeps the keyboard until a place is chosen
    input.addEventListener('blur', close);
    window.addEventListener('scroll', e => { if (e.target !== el) put(); }, true); window.addEventListener('resize', put);
    if (window.visualViewport) for (const n of ['resize', 'scroll']) visualViewport.addEventListener(n, put);
  }

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    track('download/' + String(name).split('.').pop());
  }
  function downloadSvg(svgEl, name) {
    const s = svgEl.cloneNode(true);
    s.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    download(name, '<?xml version="1.0"?>\n' + s.outerHTML, 'image/svg+xml');
  }

  // ASCII file-name part from a place name: "Kadıköy, İstanbul" → "kadikoy-istanbul".
  const slug = s => String(s || 'site').replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';

  // Standard light basemap for all map tools.
  function baseMap(id, center, zoom, opts = {}) {
    const map = L.map(id).setView(center, zoom);
    // OpenStreetMap standard tiles (no key needed), greyed in CSS for a calm base.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 21, maxNativeZoom: 19, className: 'atools-tiles',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    L.control.scale({ metric: true, imperial: false, maxWidth: 160 }).addTo(map);
    if (!document.querySelector('.tool > .panel')) {   // no panel to say it in: at the lower left of the map, across from its credit
      const Auto = L.Control.extend({ onAdd: () => autoLine('div') });
      map.addControl(new Auto({ position: 'bottomleft' }));
    }
    // A small map in the tool panel opens full size over the drawing area: at the start (opts.start) and from its ⤢ button.
    const box = map.getContainer();
    // The map takes the whole of its box when a panel beside it closes, opens or is pulled wider, not only with the window.
    new ResizeObserver(() => { if (box.clientWidth && box.clientHeight) map.invalidateSize({ animate: false }); }).observe(box);
    if (box.closest('.panel')) {
      const bar = document.createElement('div'); bar.className = 'map-full-bar';
      bar.innerHTML = `<span>${matchMedia('(hover: none)').matches ? 'Tap' : 'Click'} the map to choose the place, or search in the panel.</span><button type="button" class="btn primary">Use this place</button>`;
      const fit = () => setTimeout(() => map.invalidateSize(), 50);
      const open = on => { box.classList.toggle('map-full', on); bar.hidden = !on; fit(); };
      bar.querySelector('button').onclick = () => open(false);
      box.parentNode.insertBefore(bar, box.nextSibling); bar.hidden = true;
      const Ex = L.Control.extend({ onAdd: () => { const b = L.DomUtil.create('a', 'leaflet-bar map-expand'); b.href = '#'; b.title = 'Full size'; b.textContent = '⤢'; L.DomEvent.on(b, 'click', e => { L.DomEvent.stop(e); open(!box.classList.contains('map-full')); }); return b; } });
      map.addControl(new Ex({ position: 'topright' }));
      if (opts.start && !matchMedia('(max-width: 820px)').matches) open(true);   // on a phone it would hide the search
      map.atFull = open;
    }
    return map;
  }

  // ---------- Visit counter (GoatCounter, no cookies, no personal data) ----------
  function startCounter() {
    if (!CONFIG.goatcounter || /^(localhost|127\.|file)/.test(location.hostname || 'file')) return;
    const sc = document.createElement('script');
    sc.async = true; sc.src = 'https://gc.zgo.at/count.v4.js'; sc.crossOrigin = 'anonymous';   // a fixed version, checked below
    sc.integrity = 'sha384-nRw6qfbWyJha9LhsOtSb2YJDyZdKvvCFh0fJYlkquSFjUxp9FVNugbfy8q1jdxI+';
    sc.dataset.goatcounter = `https://${CONFIG.goatcounter}.goatcounter.com/count`;
    document.head.appendChild(sc);
  }
  function track(name) {
    try { if (window.goatcounter && goatcounter.count) goatcounter.count({ path: name, title: name, event: true }); } catch (e) {}
  }

  // ---------- Feedback ----------
  const toolName = () => (document.querySelector('.crumb b') || {}).textContent || 'Home';
  function feedbackDialog() {
    let d = document.getElementById('atFeedback');
    if (d && d.dataset.done) { d.remove(); d = null; }
    if (!d) {
      d = document.createElement('dialog'); d.id = 'atFeedback'; d.className = 'fb';
      d.innerHTML = `<form method="dialog" class="fb-form">
        <h2>Feedback</h2>
        <p class="fb-lead">a_tools is still being tested. Write to me about what worked, what did not and what was missing.</p>
        <div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"><input name="botcheck" type="text" tabindex="-1" autocomplete="off"></div>
        <label>Tool</label><div class="fb-tool"></div>
        <label>How useful was it?</label>
        <div class="fb-rate" role="radiogroup">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="rate" value="${n}"><span>${n}</span></label>`).join('')}</div>
        <div class="fb-scale"><span>Not useful</span><span>Very useful</span></div>
        <label for="fbRole">You are</label>
        <select id="fbRole" name="role"><option value="">Choose…</option><option>Architecture student</option><option>Architect</option><option>Teacher / academic</option><option>Urban planner</option><option>Other</option></select>
        <label for="fbMsg">Your message</label>
        <textarea id="fbMsg" name="msg" rows="5" required placeholder="What did you try? What was missing or wrong?"></textarea>
        <label for="fbMail">E-mail <span class="unit">optional, if you want an answer</span></label>
        <input id="fbMail" name="mail" type="email" autocomplete="email" aria-describedby="fbMailNote">
        <p class="fb-lead" id="fbMailNote">I use your e-mail address only to answer you. The message is sent through <a href="https://web3forms.com" target="_blank" rel="noopener">Web3Forms</a>.</p>
        <p class="fb-note" aria-live="polite"></p>
        <div class="fb-actions"><button type="button" class="btn fb-close">Close</button><button class="btn primary" value="send">Send</button></div>
      </form>`;
      document.body.appendChild(d); d.querySelector('.fb-close').onclick = () => d.close();   // not a submit button: Enter in the e-mail field would press it
      d.querySelector('form').addEventListener('submit', async ev => {
        if (ev.submitter && ev.submitter.value !== 'send') return;
        ev.preventDefault();
        const f = ev.target, note = f.querySelector('.fb-note'), btn = ev.submitter;
        const data = { tool: toolName(), rating: (f.rate.value || '–') + ' / 5', role: f.role.value || '–', message: f.msg.value.trim(),
          email: f.mail.value.trim(), page: location.pathname, site: (getSite() || {}).name || '–' };
        // A trap for robots: people do not see this field, and the keyboard and screen readers pass over it. When it is filled,
        // nothing is sent. It is emptied, so that a person whose browser filled it can press Send again.
        if (f.botcheck.value) { f.botcheck.value = ''; note.textContent = 'The message was not sent, because a hidden field that only robots fill was filled in. Press Send again to send it.'; return; }
        if (!data.message) { note.textContent = 'Please write a message first.'; return; }
        if (!CONFIG.feedbackKey) {   // no inbox yet: hand over to a prefilled GitHub issue
          const body = `**Tool:** ${data.tool}\n**Useful:** ${data.rating}\n**Role:** ${data.role}\n\n${data.message}`;
          window.open(`https://github.com/${CONFIG.repo}/issues/new?labels=feedback&title=${encodeURIComponent('Feedback: ' + data.tool)}&body=${encodeURIComponent(body)}`, '_blank', 'noopener');
          d.close(); return;
        }
        btn.disabled = true; note.textContent = 'Sending…';
        try {
          const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ access_key: CONFIG.feedbackKey, subject: `a_tools feedback: ${data.tool} (${data.rating})`, from_name: 'a_tools', replyto: data.email || undefined, ...data, botcheck: '' }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || j.success === false) throw new Error();
          track('feedback/sent'); d.dataset.done = '1';
          f.innerHTML = '<h2>Thank you</h2><p class="fb-lead">I have received your message. Thank you for writing to me.</p><div class="fb-actions"><button class="btn primary" value="cancel">Close</button></div>';
        } catch (e) { note.textContent = 'The message was not sent. Check your connection and try again.'; }
        btn.disabled = false;
      });
    }
    d.querySelector('.fb-tool') && (d.querySelector('.fb-tool').textContent = toolName());
    d.showModal();
  }
  function addFeedbackButton() {
    const bar = document.querySelector('.topbar'); if (!bar || bar.querySelector('.fb-open')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fb-open'; b.textContent = 'Feedback';
    b.addEventListener('click', feedbackDialog);
    const pill = document.getElementById('sitePill'); bar.insertBefore(b, pill || null);
    document.querySelectorAll('[data-feedback]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); feedbackDialog(); }));
  }

  // The tools draw what open data says, and it can be wrong. Every tool says so in one line on the screen, and at the
  // first visit in a note at the foot of the window, until it is closed. Nothing is added to files or drawings.
  // The hub and the sources page (main.hub) show no such data.
  const AUTO = 'Automatically built from open data, may contain errors.', KEYNOTE = 'atools.autoNote', NOTED = '2';   // (raised when the note says something new, so that it is shown once more)
  const FREE = 'Free for non-commercial use only. Commercial use is not allowed.', terms = () => `<a href="${ROOT}sources.html#terms">Terms</a>`;
  const isTool = () => !document.querySelector('main.hub');
  const autoLine = tag => { const el = document.createElement(tag); el.className = 'at-auto'; el.textContent = AUTO; return el; };
  function addAutoNote() {
    if (!isTool()) return;
    // It stands at the foot of the tool's panel, under the credit where there is one. In the Site Model, while the map is
    // shown, it is beside the credit of the map instead (see baseMap).
    const host = document.querySelector('.tool > .panel > .action-bar') || document.querySelector('.tool > .panel') || document.getElementById('panel');
    if (host && !host.querySelector('.at-auto')) {
      host.appendChild(autoLine('p'));
      const free = document.createElement('p'); free.className = 'at-free'; free.innerHTML = `${FREE} ${terms()}`; host.appendChild(free);
    }
    try { if (localStorage.getItem(KEYNOTE) === NOTED) return; } catch {}
    const note = document.createElement('aside'); note.className = 'at-note'; note.setAttribute('aria-label', 'About the data');
    // The Site Model's note has the warning of its "About this model" (app/report.js).
    const short = document.getElementById('aboutModel') ? 'This model is built automatically from open data. Buildings, heights and terrain can be missing or wrong. Check it against a survey or official records before relying on it for professional or academic work.'
      : 'The results shown here are generated automatically from open data and may be incomplete or inaccurate. Check them against official records before relying on them for professional or academic work.';
    note.innerHTML = `<p>${short} <button type="button" class="at-note-fb">Found an error? Send feedback</button><br><b>${FREE}</b> ${terms()}</p><button type="button" class="at-note-x" aria-label="Close this note"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>`;
    document.body.appendChild(note);
    // The page gives the note its own room (--at-note-h), so it never lies over a control.
    const room = h => { document.documentElement.style.setProperty('--at-note-h', h + 'px'); window.dispatchEvent(new Event('resize')); };
    const size = new ResizeObserver(() => room(note.offsetHeight)); size.observe(note);
    note.querySelector('.at-note-fb').onclick = feedbackDialog;
    note.querySelector('.at-note-x').onclick = () => {
      size.disconnect(); note.remove(); room(0);
      try { localStorage.setItem(KEYNOTE, NOTED); } catch {}
    };
  }

  // Credit and the data sources page, on every page: a link in the top bar, a line at the foot of the tool panel
  // (under the main action when the panel has one, so it does not scroll away).
  const CREDIT = '© 2026 Utku Coşkuner';
  const ROOT = SELF ? SELF.replace(/assets\/atools\.js.*$/, '') : '';
  function addCredit() {
    const bar = document.querySelector('.topbar');
    if (bar && !bar.querySelector('.src-link') && !/sources\.html$/.test(location.pathname)) {
      const a = document.createElement('a'); a.className = 'src-link'; a.href = ROOT + 'sources.html'; a.textContent = 'Data sources';
      bar.insertBefore(a, bar.querySelector('.fb-open') || document.getElementById('sitePill') || null);
    }
    const panel = document.querySelector('.tool > .panel > .action-bar') || document.querySelector('.tool > .panel');
    if (panel && !panel.querySelector('.credit')) { const p = document.createElement('p'); p.className = 'credit'; p.innerHTML = `a_tools · ${CREDIT} · <a href="${ROOT}sources.html">Data sources</a>`; panel.appendChild(p); }
  }
  // The tool panel can be widened by dragging its right edge: from 300 px to half the window, remembered.
  // A tool may start wider: <main class="tool" data-panel-w="384">.
  function panelGrip() {
    const tool = document.querySelector('.tool'), panel = tool && tool.querySelector(':scope > .panel'); if (!panel || tool.querySelector('.panel-grip')) return;
    const KEYW = 'atools.panelW', min = 300, max = () => Math.max(min, Math.round(window.innerWidth / 2));
    const set = w => { w = Math.round(Math.max(min, Math.min(max(), w))); tool.style.setProperty('--panel-w', w + 'px'); grip.style.left = w + 'px'; return w; };
    const W0 = +tool.dataset.panelW || 360;
    const grip = document.createElement('div'); grip.className = 'panel-grip'; grip.title = 'Drag to widen the panel; double-click to reset';
    tool.appendChild(grip);
    let w0 = W0; try { w0 = +localStorage.getItem(KEYW) || W0; } catch {}
    set(w0);
    const kick = () => window.dispatchEvent(new Event('resize'));   // maps and 3D views fit their new size
    grip.addEventListener('pointerdown', e => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add('on'); document.body.classList.add('resizing');
      const left = tool.getBoundingClientRect().left;
      const move = ev => { set(ev.clientX - left); kick(); };
      const up = () => { grip.removeEventListener('pointermove', move); grip.classList.remove('on'); document.body.classList.remove('resizing'); try { localStorage.setItem(KEYW, parseInt(tool.style.getPropertyValue('--panel-w'))); } catch {} kick(); };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', up, { once: true });
    });
    grip.addEventListener('dblclick', () => { set(W0); try { localStorage.removeItem(KEYW); } catch {} kick(); });
    window.addEventListener('resize', () => { const w = parseInt(tool.style.getPropertyValue('--panel-w')) || W0; if (w > max()) set(w); });
  }
  // ---------- Theme: light or dark, on pages with <html data-themes> ----------
  // Light until the top bar switch picks dark (remembered); the system setting is not followed. Sheets and prints stay
  // light (atools.css).
  const TKEY = 'atools.theme', root = document.documentElement;
  const themed = () => root.hasAttribute('data-themes');
  function theme() { return root.getAttribute('data-theme') || 'light'; }
  function setTheme(t, keep = true) {
    if (!themed()) return;
    if (t !== 'light' && t !== 'dark') { try { t = localStorage.getItem(TKEY); } catch { t = null; } if (t !== 'light' && t !== 'dark') t = 'light'; keep = false; }
    root.setAttribute('data-theme', t);
    if (keep) try { localStorage.setItem(TKEY, t); } catch {}
    const b = document.querySelector('.theme-btn');
    if (b) { b.title = t === 'dark' ? 'Light theme' : 'Dark theme'; b.setAttribute('aria-label', 'Dark theme'); b.setAttribute('aria-pressed', String(t === 'dark')); }
    window.dispatchEvent(new CustomEvent('atools:theme', { detail: t }));   // 3D views and maps can repaint
  }
  function addThemeButton() {
    const bar = document.querySelector('.topbar'); if (!themed() || !bar || bar.querySelector('.theme-btn')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'theme-btn';
    b.addEventListener('click', () => setTheme(theme() === 'dark' ? 'light' : 'dark'));
    bar.insertBefore(b, document.getElementById('sitePill') || null);
    setTheme();
  }
  setTheme();   // as early as possible, before the page paints

  // ---------- Layout helpers (atools.css: steps, folds, results card) ----------
  // A setup step is done: its number becomes a tick. el: the step's .group (or the .step itself).
  function stepDone(el, done = true) {
    const s = el && (el.classList.contains('step') ? el : el.querySelector('.step'));
    if (s) { s.classList.toggle('done', !!done); if (!s.dataset.n) s.dataset.n = s.textContent; s.textContent = done ? '' : s.dataset.n; }
    const p = s && s.closest('.panel'); if (p && p._strip) p._strip.refresh();
  }
  // The setup panel folds to a thin strip of its step numbers (and the main action); a step opens it at that step.
  // Returns { fold(on), folded() }. Not on narrow screens, where the panel sits under the view.
  function panelStrip(panel) {
    if (typeof panel === 'string') panel = document.querySelector(panel);
    if (!panel) return null;
    if (panel._strip) return panel._strip;
    const tool = panel.closest('.tool'), body = panel.querySelector('.panel-body'), main = panel.querySelector('.action-bar .btn.main');
    const nav = document.createElement('nav'); nav.className = 'step-strip'; nav.setAttribute('aria-label', 'Setup steps');
    const shut = document.createElement('button'); shut.type = 'button'; shut.className = 'panel-fold'; shut.textContent = '‹'; shut.title = 'Fold the setup to a strip';
    panel.append(nav, shut);
    const kick = () => window.dispatchEvent(new Event('resize'));   // maps and 3D views fit their new size
    const narrow = () => window.matchMedia('(max-width: 820px)').matches;
    const folded = () => tool.classList.contains('strip');
    const fold = on => {
      on = !!on && !narrow(); if (on === folded()) return;
      tool.classList.toggle('strip', on); kick();
    };
    function refresh() {
      const groups = [...panel.querySelectorAll('.panel-body .group')].filter(g => g.querySelector('.group-title .step'));
      nav.innerHTML = '<button type="button" class="strip-open" title="Open the setup">›</button>' + groups.map((g, i) => {
        const st = g.querySelector('.step'), t = [...g.querySelector('.group-title').childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
        return `<button type="button" class="strip-step" data-i="${i}" title="${t}"><span class="step${st.classList.contains('done') ? ' done' : ''}">${st.classList.contains('done') ? '' : st.textContent}</span></button>`;
      }).join('') + (main ? `<button type="button" class="strip-main${main.classList.contains('dirty') ? ' dirty' : ''}"${main.disabled ? ' disabled' : ''} title="${(main.querySelector('.action-label') || main).textContent.trim()}">↻</button>` : '');
      nav._groups = groups;
    }
    nav.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('strip-main')) { if (main && !main.disabled) main.click(); return; }
      fold(false);
      const g = b.dataset.i != null && nav._groups[+b.dataset.i];
      if (g && body) body.scrollTop = g.offsetTop - body.offsetTop - 8;
    });
    shut.addEventListener('click', () => fold(true));
    if (main) new MutationObserver(refresh).observe(main, { attributes: true, attributeFilter: ['class', 'disabled'], childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', () => { if (narrow() && folded()) tool.classList.remove('strip'); });
    refresh();
    panel._strip = { fold, folded, refresh };
    return panel._strip;
  }
  // The line a shut fold shows after its title, e.g. "contours 2 m".
  function foldSummary(el, text) {
    const sm = el && el.querySelector(':scope > summary'); if (!sm) return;
    let s = sm.querySelector('.fold-sum'); if (!s) { s = document.createElement('span'); s.className = 'fold-sum'; sm.appendChild(s); }
    s.textContent = text || '';
  }
  // Folds with data-fold="name" remember whether they were left open.
  function rememberFolds() {
    document.querySelectorAll('details.fold[data-fold]').forEach(d => {
      if (d.dataset.wired) return; d.dataset.wired = '1';
      const k = 'atools.fold.' + d.dataset.fold;
      try { const v = localStorage.getItem(k); if (v) d.open = v === '1'; } catch {}
      d.addEventListener('toggle', () => { try { localStorage.setItem(k, d.open ? '1' : '0'); } catch {} });
    });
  }
  // The results card: tabs show one pane each; the fold button shrinks the card to its tab row.
  // Returns { show(tab), tab(), open(on) }; 'atools:tab' fires on the card when the tab changes.
  // The fold button sits in the title row (.rc-top), or after the tabs when there is none.
  function resultsCard(el) {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return null;
    if (el._rc) return el._rc;
    const tabs = [...el.querySelectorAll('.rc-tabs [data-tab]')], panes = [...el.querySelectorAll('.rc-pane[data-tab]')];
    const head = el.querySelector('.rc-top') || el.querySelector('.rc-tabs');
    let min = el.querySelector('.rc-min');
    if (head && !min) { min = document.createElement('button'); min.type = 'button'; min.className = 'rc-min'; head.appendChild(min); }
    const fold = on => { el.classList.toggle('min', on); if (min) { min.textContent = on ? '▸' : '▾'; min.title = on ? 'Open the card' : 'Fold the card'; min.setAttribute('aria-expanded', String(!on)); } };
    const show = t => {
      if (!tabs.some(b => b.dataset.tab === t)) t = tabs[0] && tabs[0].dataset.tab;
      tabs.forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      panes.forEach(p => { p.hidden = p.dataset.tab !== t; });
      fold(false);
      el.dispatchEvent(new CustomEvent('atools:tab', { detail: t }));
    };
    tabs.forEach(b => { b.type = 'button'; b.setAttribute('role', 'tab'); b.addEventListener('click', () => show(b.dataset.tab)); });
    if (min) min.addEventListener('click', () => fold(!el.classList.contains('min')));
    // The view tools over the same view keep clear of the card: its width (and margin) is kept in --rc-space.
    const room = () => { const w = el.offsetWidth; el.parentElement && el.parentElement.style.setProperty('--rc-space', w ? w + 14 + 'px' : '0px'); };
    if (window.ResizeObserver) new ResizeObserver(room).observe(el);
    room();
    fold(false);
    show((tabs.find(b => b.classList.contains('on')) || tabs[0] || {}).dataset?.tab);
    el._rc = { show, tab: () => (tabs.find(b => b.classList.contains('on')) || {}).dataset?.tab, open: on => { el.hidden = !on; } };
    return el._rc;
  }

  window.ATools = { CREDIT, getSite, setSite, getArea, setArea, link, inLink, getParcel, setParcel, showSite, geocode, suggest, parseCoords, download, downloadSvg, copyLink, baseMap, fetchJson, overpass, overpassBudget: budget, MAX_HALF, MAX_DRAWN, clampHalf, overpassServers: OVERPASS, errorText, slug, feedback: feedbackDialog, track, chmProxy, toast, busyWhile, dataLayer,
    theme, setTheme, stepDone, foldSummary, resultsCard, panelStrip };
  // A window over the whole page while long work runs, as in the Site Model: nothing else can be pressed until it ends. It comes
  // after a moment, or at once (now) for work that holds the page up. The work gets { tell(share done), stop(fn) }: with stop
  // the work can be cancelled, and a Cancel button comes when it takes longer. A cancelled call fails with { stopped: true }.
  async function busyWhile(title, work, { now = false } = {}) {
    let el = document.getElementById('atBusy'), stop = null, late = false, share = null, leave;
    if (!el) { el = document.createElement('div'); el.id = 'atBusy'; el.className = 'at-busy'; el.hidden = true; el.innerHTML = '<div role="status"><div class="t"><i class="spinner"></i><b></b><span></span></div><div class="b" hidden><i></i></div><p></p><button type="button" class="btn" hidden>Cancel</button></div>'; document.body.appendChild(el); }
    const q = s => el.querySelector(s), show = () => {
      q('b').textContent = title; q('span').textContent = share == null ? '' : Math.min(99, Math.round(100 * share)) + ' %'; q('.b').hidden = share == null; q('.b i').style.width = Math.min(99, 100 * (share || 0)) + '%';
      q('p').textContent = late ? 'A large area takes longer. You can come back later, but keep this page open.' : 'Please wait a moment.'; q('button').hidden = !(late && stop);
    };
    show(); el.hidden = !now; q('button').onclick = () => { stop(); leave(Object.assign(new Error('stopped'), { stopped: true })); };
    const t = [setTimeout(() => { el.hidden = false; }, 300), setTimeout(() => { late = true; show(); }, 5000)];
    if (now) await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
    try { return await Promise.race([work({ tell: f => { share = f; show(); }, stop: f => { stop = f; show(); } }), new Promise((_, no) => { leave = no; })]); }
    finally { t.forEach(clearTimeout); el.hidden = true; }
  }

  startCounter();
  // The height of the view tool bar (it wraps when narrow) in --vt-h on its parent, so a compass can sit under it.
  function toolBarHeight() {
    if (!window.ResizeObserver) return;
    document.querySelectorAll('.view-tools').forEach(t => new ResizeObserver(() => t.parentElement.style.setProperty('--vt-h', t.offsetHeight + 'px')).observe(t));
  }
  document.addEventListener('DOMContentLoaded', () => { showSite(); addFeedbackButton(); addThemeButton(); addCredit(); addAutoNote(); addLinkButton(); openLink(); panelGrip(); rememberFolds(); toolBarHeight(); });
})();
