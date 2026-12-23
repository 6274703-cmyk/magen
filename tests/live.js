// Runs a userscript build on a live page and compares: (truth selector, script url) -> what stayed, what went.
(async (truth, src) => {
  const walk = async () => { for (let y = 0; y < document.documentElement.scrollHeight && y < 12000; y += 900) { scrollTo(0, y); await new Promise(r => setTimeout(r, 150)); } scrollTo(0, 0); };
  await new Promise(r => setTimeout(r, 3500)); await walk();
  const size = e => { const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); };
  const vis = e => e.checkVisibility() && e.getBoundingClientRect().height > 40;
  const txt = e => (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70);
  const T = truth ? [...document.querySelectorAll(truth)].filter(vis) : [];
  const before = [...document.querySelectorAll('a[href],iframe')].filter(vis).map(e => [e, size(e), txt(e)]);
  const code = await (await fetch(src)).text();
  new Function('unsafeWindow', 'GM_getValue', 'GM_setValue', 'GM_listValues', 'GM_setClipboard', 'GM_registerMenuCommand', code)(window, (k, d) => d, () => {}, () => [], () => {}, () => {});
  await new Promise(r => setTimeout(r, 3000)); await walk(); await new Promise(r => setTimeout(r, 2500));
  const u = a => [...new Set(a)], here = e => e.isConnected;
  return JSON.stringify({ u: location.href, truth: T.filter(here).length, left: u(T.filter(e => here(e) && vis(e)).map(e => size(e) + ' ' + (e.href || e.querySelector('a')?.href || '').slice(0, 70) + ' ' + txt(e))).slice(0, 10),
    gone: u(before.filter(([e]) => here(e) && !e.checkVisibility()).map(([e, s, t]) => { let h = ''; try { h = new URL(e.href || e.src).hostname + new URL(e.href || e.src).pathname.slice(0, 18); } catch {} return s + ' ' + h + ' ' + t; })).slice(0, 45), h1: [...document.querySelectorAll('h1')].filter(vis).length }, null, 1);
})
