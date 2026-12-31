// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: the page itself, apart from the model: icons, messages and windows, buttons that stand for a list or a
// slider, the panel's edge and its grip, tooltips. It knows nothing of the other parts. The list of parts is in ../app.js.
import { TIPS } from './tips.js';

const $ = id => document.getElementById(id), all = (q, r = document) => [...r.querySelectorAll(q)];

// ---------- Icons ----------
const IC = { place: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', layers: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5', rep: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7', exp: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  meas: 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2', share: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', srch: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5', go: 'M5 12h14M13 6l6 6-6 6', chev: 'M7 10l5 5 5-5', x: 'M6 6l12 12M18 6L6 18',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8v.1', moon: 'M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z', more: 'M5 12h.1M12 12h.1M19 12h.1', ok: 'M5 12l5 5L19 7', back: 'M15 5l-7 7 7 7', undo: 'M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3', home: 'M4 11.5L12 4.5l8 7M6.5 9.5V19.5h11V9.5',
  warn: 'M12 4L2.5 20h19zM12 10v4.5M12 17v.1', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', reset: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5', talk: 'M4 5h16v11H10l-5 4v-4H4z', add: 'M12 5v14M5 12h14', play: 'M8 5l11 7-11 7z', pack: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z', dice: 'M6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4zM7.6 8.3a.7.7 0 1 0 1.4 0a.7.7 0 1 0-1.4 0M15 8.3a.7.7 0 1 0 1.4 0a.7.7 0 1 0-1.4 0M11.3 12a.7.7 0 1 0 1.4 0a.7.7 0 1 0-1.4 0M7.6 15.7a.7.7 0 1 0 1.4 0a.7.7 0 1 0-1.4 0M15 15.7a.7.7 0 1 0 1.4 0a.7.7 0 1 0-1.4 0', turn: 'M7 4L3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8', stop: 'M7 6h3v12H7zM14 6h3v12h-3z' };
export const ic = n => `<svg class="i i-${n}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n]}"/></svg>`;
export function setIcon(svg, n) { svg.dataset.i = n; svg.setAttribute('class', 'i i-' + n); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = `<path d="${IC[n]}"/>`; }
all('svg[data-i]').forEach(s => setIcon(s, s.dataset.i));

export const narrow = () => innerWidth <= 820, phone = () => narrow() || innerHeight <= 480;
export const app = $('app');

// ---------- Messages over the view, and windows ----------
// msg('Title.', 'One more sentence.', { warn, ic, links: [['Undo', fn]], close: fn, ms }): two at most, they go by themselves
// unless they hold a link. The notes about missing data (#dataNote, build.js) stay above them.
// A window over the whole page while long work runs: nothing else can be pressed until it ends, so that a press is not lost
// or done twice. It comes after a moment, or at once (now) for work that is done here and holds the page up. The work gets
// { tell(share done), stop(how to stop it) }; a Cancel button comes when it takes longer and can be stopped.
const BUSY = [];
export async function busyWhile(title, work, { now = false } = {}) {
  const me = { title, share: null, stop: null, seen: now, late: false };
  const show = () => {
    const b = BUSY.filter(x => x.seen).pop(), el = $('busy'); el.hidden = !b; if (!b) return;
    $('busyT').textContent = b.title; $('busyN').textContent = b.share == null ? '' : Math.min(99, Math.round(b.share * 100)) + ' %';
    $('busyB').hidden = b.share == null; $('busyB').firstElementChild.style.width = Math.min(99, 100 * (b.share || 0)) + '%';
    $('busyL').textContent = b.late ? 'A large area takes longer. You can come back later, but keep this page open.' : 'Please wait a moment.'; $('busyX').hidden = !(b.late && b.stop);
  };
  BUSY.push(me); show();
  const t = [setTimeout(() => { me.seen = true; show(); }, 300), setTimeout(() => { me.late = true; show(); }, 5000)];
  if (now) await painted();
  try { return await work({ tell: f => { me.share = f; show(); }, stop: f => { me.stop = f; show(); } }); }
  finally { t.forEach(clearTimeout); BUSY.splice(BUSY.indexOf(me), 1); show(); }
}
// Once the page has been drawn again (a page in the background is not drawn: then after a moment).
export const painted = () => new Promise(r => { const t = setTimeout(r, 250); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); setTimeout(r); })); });
$('busyX').addEventListener('click', () => { const b = BUSY.filter(x => x.seen).pop(); if (b && b.stop) b.stop(); });
addEventListener('keydown', e => { if ($('busy').hidden || $('busy').contains(e.target)) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.key === 'Tab' && !$('busyX').hidden) $('busyX').focus(); }, true);
export function msg(title, text = '', o = {}) {
  const m = document.createElement('div'); m.className = 'm' + (o.warn ? ' w' : ''); if (o.id) m.dataset.id = o.id;
  m.innerHTML = `${ic(o.warn ? 'info' : o.ic || 'ok')}<div><b></b><p></p>${(o.links || []).map(([t], i) => `<button type="button" class="link" data-l="${i}">${t}</button>`).join('')}</div><button type="button" class="ib" aria-label="Close">${ic('x')}</button>`;
  m.querySelector('b').textContent = title; m.querySelector('p').textContent = text;
  m.addEventListener('click', e => { const l = e.target.closest('[data-l]'); if (l) { m.remove(); const f = o.links[+l.dataset.l][1]; if (f) f(); } else if (e.target.closest('.ib')) { m.remove(); if (o.close) o.close(); } });
  const box = $('msg'); all(':scope>.m', box).filter(x => o.id && x.dataset.id === o.id).forEach(x => x.remove());
  all(':scope>.m', box).slice(0, -1).forEach(x => x.remove()); box.append(m);
  if (!o.links || o.ms) setTimeout(() => m.remove(), o.ms || 7000);
  return m;
}
export const clearMsg = id => all('#msg>.m').filter(m => !id || m.dataset.id === id).forEach(m => m.remove());
// The result of an export page, by the download button: a few numbers with their names, what to act on, and what the .zip
// holds. ABOUT[page]() gives the details behind the round i, as sentences.
export const ABOUT = {};   // on a phone there is room for one warning; more of them are behind the i, with the list of files
export function result(id, { nums = [], warn = [], done = [], files = [] }) {
  $(id).innerHTML = `<div class="nums">${nums.map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('')}</div>` + warn.map(w => `<p class="warnt">${ic('warn')}<span>${w}</span></p>`).join('') + (warn.length > 1 ? `<button type="button" class="warnt all" data-do="info">${ic('warn')}<span>${warn.length} things to check</span></button>` : '') + done.map(w => `<p class="done">${ic('info')}<span>${w}</span></p>`).join('') + (files.length > 1 ? `<p class="zip">${ic('pack')}<span><b>In the .zip</b>${files.join(', ')}</span></p>` : '');
  $(id).dataset.zip = files.length > 1 ? 1 : '';
}
// A longer text as a message: its first sentence is the title.
export const say = (text, o = {}) => { const k = String(text).search(/[.!?]\s/); return k < 0 ? msg(text, '', o) : msg(text.slice(0, k + 1), text.slice(k + 2), o); };
export function dlg(html) { const d = $('dlg'); d.innerHTML = html; if (!d.open) d.showModal(); return d; }
$('dlg').addEventListener('click', e => { if (e.target.id === 'dlg' || e.target.closest('[data-close]')) $('dlg').close(); });

// ---------- Buttons that stand for a list, a slider or a number ----------
// <div class="sg" data-for="xBase"> with a button for each value sets #xBase and fires its events; when it has no buttons
// of its own it takes them from the list. The state stays in the one control, so files, links and exports read it there.
export function put(id, v) { const el = $(id); if (el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
const same = (a, b) => a === b || (a !== '' && b !== '' && +a === +b);
const syncs = [];
export const onSync = fn => { syncs.push(fn); };   // more to refresh together with the controls
export function sync() {
  all('[data-for]').forEach(m => {
    const src = $(m.dataset.for); if (!src) return;
    if (m.type === 'checkbox') { m.checked = src.checked; m.disabled = src.disabled; return; }
    if (m.type === 'number') { if (document.activeElement !== m) m.value = +src.value || ''; return; }
    if (src.options && (m.dataset.list || !m.children.length)) { const o = [...src.options].map(x => [x.value, x.textContent]), k = JSON.stringify(o); if (m.dataset.list !== k) { m.dataset.list = k; m.innerHTML = o.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join(''); } }
    all('[data-v]', m).forEach(b => { const on = same(b.dataset.v, src.value) || b.dataset.also === src.value, op = src.options && [...src.options].find(x => x.value === b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (op) b.disabled = op.disabled; });
  });
  all('.sg:not([data-for])>button,#style>button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on')));
  all('.rw>input[type=checkbox]').forEach(i => i.parentElement.classList.toggle('off', i.disabled));
  all('input[type=range]').forEach(r => r.style.setProperty('--v', (r.value - r.min) / (r.max - r.min) * 100 + '%'));
  syncs.forEach(f => { try { f(); } catch (e) { console.error(e); } });
}
let soon = 0;
export const syncSoon = () => { if (!soon) soon = setTimeout(() => { soon = 0; sync(); }); };
for (const t of ['click', 'change', 'input']) document.addEventListener(t, syncSoon, true);
document.addEventListener('click', e => { const b = e.target.closest('[data-for] [data-v]'); if (b) put(b.closest('[data-for]').dataset.for, b.dataset.v); });
document.addEventListener('change', e => { const f = e.target.dataset && e.target.dataset.for; if (f && e.target.type === 'checkbox') put(f, e.target.checked); else if (f && +e.target.value > 0) put(f, e.target.value); });

// ---------- The panel: its width on a wide screen, its height on a phone; it opens and closes ----------
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const PW = 'atools.sm.panel', width = v => document.documentElement.style.setProperty('--pw', Math.max(300, Math.min(innerWidth * 0.5, v)) + 'px');
if (+store.get(PW)) width(+store.get(PW));
export const shut = on => app.classList.toggle('shut', on);
{ const edge = $('edge'), grip = $('grip'), panel = $('panel'); let d = null, y = null;
  edge.addEventListener('pointerdown', e => { d = 1; edge.setPointerCapture(e.pointerId); document.body.classList.add('resizing'); });
  edge.addEventListener('pointermove', e => { if (d) width(d = e.clientX); });
  for (const n of ['pointerup', 'pointercancel']) edge.addEventListener(n, () => { if (d > 1) store.set(PW, Math.round(d)); d = null; document.body.classList.remove('resizing'); });
  edge.addEventListener('dblclick', () => { document.documentElement.style.removeProperty('--pw'); store.set(PW, ''); });
  $('shut').addEventListener('click', () => shut(!app.classList.contains('shut')));
  grip.addEventListener('pointerdown', e => { y = { y: e.clientY, h: panel.offsetHeight, m: false }; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', e => { if (!y) return; const h = y.h + y.y - e.clientY; if (Math.abs(y.y - e.clientY) > 5) y.m = true; if (!y.m) return; shut(h < 90); document.documentElement.style.setProperty(app.classList.contains('inplace') ? '--shp' : '--sh2', Math.max(120, Math.min(innerHeight * 0.7, h)) + 'px'); });
  grip.addEventListener('pointerup', () => { if (y && !y.m) shut(!app.classList.contains('shut')); y = null; }); grip.addEventListener('pointercancel', () => { y = null; });
  grip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shut(!app.classList.contains('shut')); } });
}

// ---------- What each option does: on hover, on keyboard focus, on a long press ----------
// The text comes from tips.js: by "Group|Option" first, then by the option alone. An element's own title comes first
// of all (it is taken off, so that the browser does not show it a second time).
const labelOf = e => { if (e.dataset.name) return e.dataset.name; if (e.matches('.o')) return e.querySelector('b').textContent; const c = e.cloneNode(true); all('small,b,svg', c).forEach(x => x.remove()); return (c.textContent.trim() || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim(); };
export function tipFor(e) {   // [element, text] for what is under the pointer
  const o = e.closest('button,a.link,summary,label.rw,.num,.sl,#cube,input[type=range],a.logo'); if (!o || o.closest('dialog,.m,#load,.leaflet-container') || o.dataset.notip != null) return null;
  if (o.title) { o.dataset.tip = o.title; o.removeAttribute('title'); }
  if (o.dataset.tip) return [o, o.dataset.tip];
  if (o.id === 'cube') return [o, TIPS.cube];
  if (o.matches('input,select')) { const l = o.closest('.fld,.rw'), s = l && l.querySelector('span'), n = s ? s.textContent : ''; return [o, TIPS[o.getAttribute('aria-label')] || TIPS[n] || '']; }
  if (o.matches('label')) { const t = o.querySelector('span').textContent, i = o.querySelector('input'); return [o, (i.disabled && TIPS[t + '|off']) || TIPS[(o.closest('#gData') ? 'Load|' : '') + t] || TIPS[t] || '']; }
  const set = o.closest('[data-g]'), f = o.closest('.fld'), s = f && f.querySelector(':scope>span'), g = set ? set.dataset.g : s ? s.textContent : '', t = o.matches('summary') ? o.firstChild.textContent : labelOf(o);
  if (o.matches('summary') && o.closest('.dl')) return [o, TIPS['Make|' + t] || TIPS[t] || ''];
  if (/^1:\d/.test(t)) return [o, `1 cm on the paper is ${+t.slice(2).replace(',', '') / 100} m in the real world.`];
  if (g === 'Paper') return [o, `${{ A4: '297 × 210', A3: '420 × 297', A2: '594 × 420', A1: '841 × 594', A0: '1189 × 841' }[t]} mm.`];
  if (g === 'Base') return [o, `${t} of solid material under the lowest point.`];
  if (/^\d+$/.test(t) && /^(Material thickness|Thickness of)/.test(g)) return [o, `For sheets that are ${t} mm thick.${g === 'Material thickness' ? ' Thin sheets give finer steps and more plates.' : ''}`];
  if (g === 'Material thickness') return [o, `For sheets that are ${t} thick. Thin sheets give finer steps and more plates.`];
  return [o, TIPS[g + '|' + t] || TIPS[t] || TIPS[o.getAttribute('aria-label')] || ''];
}
{ const T = document.createElement('div'); T.id = 'tip'; T.setAttribute('role', 'tooltip'); T.hidden = true; document.body.append(T); let on = null, timer = 0, warm = 0, press = false, still = null;
  const hide = () => { clearTimeout(timer); if (!T.hidden) warm = Date.now(); T.hidden = true; if (on) on.removeAttribute('aria-describedby'); on = null; };
  const show = (o, t) => { if (!o.isConnected || !t) return; on = o; T.textContent = t; T.hidden = false; o.setAttribute('aria-describedby', 'tip');
    const r = o.getBoundingClientRect(), w = T.offsetWidth, h = T.offsetHeight, side = o.closest('#panel') && !narrow(); let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8;
    if (side) { x = $('panel').getBoundingClientRect().right + 10; y = r.top + r.height / 2 - h / 2; } else if (y + h > innerHeight - 6 || (o.closest('#bar,#extra,#jobs') && r.top > innerHeight / 2)) y = r.top - h - 8;
    T.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; T.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px'; };
  const wait = (e, ms) => { const r = tipFor(e.target.closest ? e.target : document.body); if (!r || !r[1]) return hide(); if (r[0] === on) return; hide(); timer = setTimeout(() => show(...r), Date.now() - warm < 400 ? 60 : ms); };
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || e.buttons) return; if (still) { if (Math.hypot(e.clientX - still[0], e.clientY - still[1]) < 12) return; still = null; warm = 0; } wait(e, 450); });
  document.addEventListener('pointerdown', e => { hide(); press = false; if (e.pointerType !== 'touch') return; const r = e.target.closest && tipFor(e.target); if (r && r[1] && !e.target.closest('#cube,input[type=range]')) timer = setTimeout(() => { press = true; show(...r); }, 550); });
  for (const n of ['pointercancel', 'scroll', 'wheel']) document.addEventListener(n, hide, true);
  document.addEventListener('pointermove', e => { if (e.pointerType === 'touch' && !press && Math.hypot(e.movementX, e.movementY) > 6) clearTimeout(timer); }); document.addEventListener('pointerup', () => { if (!press) clearTimeout(timer); });
  document.addEventListener('click', e => { if (!e.isTrusted) return; if (press) { press = false; e.stopPropagation(); e.preventDefault(); setTimeout(hide, 3500); } else { hide(); warm = 0; still = [e.clientX, e.clientY]; } }, true);
  document.addEventListener('contextmenu', e => { if (press || (e.target.closest('#stage') && !e.target.closest('#start,#map'))) e.preventDefault(); });
  document.addEventListener('focusin', e => { if (e.target.matches(':focus-visible') && !e.target.matches('input,select')) wait(e, 700); }); document.addEventListener('focusout', hide); document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
}

// ---------- Undo and redo: every step says how to take it back and how to do it again ----------
export const did = [], undone = [];
// choice: made with a control that shows what is chosen and takes it back itself (a list, a switch), so that no Undo button is
// offered beside it. Ctrl+Z takes it back too.
export const step = (undo, redo, choice = false) => { did.push([undo, redo, choice]); undone.length = 0; };
export const undo = () => { const a = did.pop(); if (a) { undone.push(a); a[0](); syncSoon(); } };
export const redo = () => { const a = undone.pop(); if (a) { did.push(a); a[1](); syncSoon(); } };
export const forget = () => { did.length = undone.length = 0; };
