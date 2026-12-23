// Measures content/signals.js on a live page: (truth selector, base url) -> report. Marks nothing, hides nothing.
(async (truth, base) => {
  await new Promise(r => setTimeout(r, 4000));
  for (let y = 0; y < document.documentElement.scrollHeight && y < 12000; y += 900) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
  scrollTo(0, 0);
  const s = {}; new Function('self', await (await fetch(base + 'content/signals.js')).text())(s);
  const t0 = performance.now(), all = s.MAGEN_SIGNALS.all(), ms = Math.round(performance.now() - t0);
  const link = a => { try { const u = new URL(a.href); return u.hostname + decodeURI(u.pathname).slice(0, 25) + (u.search ? '?' + [...u.searchParams.keys()].slice(0, 3) : ''); } catch { return ''; } };
  const size = e => { const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); };
  const txt = e => (e.innerText || '').replace(/\s+/g, ' ').slice(0, 55);
  const d = x => x.signs.join('+') + (x.bare ? ' B' : '') + ' | ' + link(x.a) + ' | ' + size(x.a) + ' | ' + txt(x.a);
  const T = truth ? [...document.querySelectorAll(truth)].filter(e => e.checkVisibility() && e.getBoundingClientRect().height > 40) : [];
  const ads = all.filter(x => x.ad), hit = (t, x) => x.a === t || t.contains(x.a) || x.card.contains(t);
  const u = a => [...new Set(a)], missed = T.filter(t => !ads.some(x => hit(t, x)));
  return JSON.stringify({ u: location.href, ms, links: document.links.length, nAds: ads.length, truth: T.length, caught: T.length - missed.length,
    missed: u(missed.map(t => t.tagName + '.' + String(t.className).slice(0, 30) + ' ' + size(t) + ' ' + (t.href || t.querySelector('a')?.href || '').slice(0, 80) + ' ' + txt(t))).slice(0, 15),
    extra: u(ads.filter(x => !T.some(t => hit(t, x))).map(d)).slice(0, 25), sample: u(ads.map(d)).slice(0, 6),
    one: u(all.filter(x => !x.ad && x.signs.length && !(x.signs.length === 1 && x.signs[0] === 'out' && !x.bare)).map(d)).slice(0, 14) }, null, 1);
})
