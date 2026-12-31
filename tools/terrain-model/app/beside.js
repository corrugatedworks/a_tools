// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// Site Model: hands long work to a worker (work.js) and gives its result, so that the page never stands still. Where a
// worker cannot run (a page opened from the disk) the same work is done in the page. The list of parts is in ../app.js.
let libs = null, idle = [], rest = 0;   // up to three workers wait for the next work; after a while without any they are let go, with their memory
// Clipper and earcut as the page has them: the same address, checked again with the same integrity value.
const libUrls = () => libs || (libs = Promise.all([/clipper-lib/, /earcut/].map(async re => {
  const s = [...document.scripts].find(x => re.test(x.src)), r = await fetch(s.src, { integrity: s.integrity }); if (!r.ok) throw new Error(s.src);
  return URL.createObjectURL(new Blob([await r.text()], { type: 'text/javascript' }));
})).catch(e => { libs = null; throw e; }));
// job: a name in jobs.js; args: its arguments, plain data; tell(...): how far it is; here(...args, tell): the same work in
// the page. → { done: a promise of the result, stop() }; a stopped work fails with { stopped: true }.
export function beside(job, args, tell, here) {
  let w = null, off = false, halt = null; const halted = new Promise((_, no) => { halt = () => no(Object.assign(new Error('stopped'), { stopped: true })); }); halted.catch(() => {});
  const inPage = why => { if (why) console.warn('In the page: ' + why); return new Promise(r => setTimeout(r, 50)).then(() => here(...args, tell)); };
  const done = libUrls().then(urls => new Promise((res, rej) => {
    if (off) return;
    try { w = idle.pop() || new Worker(new URL('./work.js', import.meta.url)); } catch (e) { res(inPage(e.message)); return; }
    const end = keep => { const k = w; w = null; k.onmessage = k.onerror = null; if (keep && idle.length < 3) idle.push(k); else k.terminate(); clearTimeout(rest); rest = setTimeout(() => idle.splice(0).forEach(x => x.terminate()), 5000); };
    w.onmessage = ({ data: d }) => {
      if (d.tell) { tell(...d.tell); return; }
      end(!d.broken); if ('ok' in d) res(d.ok); else if (d.broken) res(inPage(d.broken)); else rej(Object.assign(new Error(d.error), { why: d.why }));
    };
    w.onerror = e => { e.preventDefault(); end(false); res(inPage(e.message || 'the worker did not start')); };
    try { w.postMessage({ libs: urls, job, args }); } catch (e) { end(false); res(inPage(e.message)); }
  }), e => (off ? new Promise(() => {}) : inPage(e.message)));
  return { done: Promise.race([done, halted]), stop() { off = true; if (w) { w.terminate(); w = null; } halt(); } };
}
// The sources whose answers take long to read are read there too.
['ATTerrain', 'ATOverture', 'ATSentinel', 'ATCanopy'].forEach(lib => {
  const load = window[lib].load;
  window[lib].load = (...a) => {
    const { onStep = () => {}, ...o } = a.length > (lib === 'ATCanopy' ? 3 : 2) ? a.pop() || {} : {};
    return beside('load', [lib, [...a, o]], onStep, (l, args, tell) => load(...args.slice(0, -1), { ...args[args.length - 1], onStep: tell })).done;
  };
});
