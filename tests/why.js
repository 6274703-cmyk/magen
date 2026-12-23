// (script url) -> who hid each link that was visible before: Magen (inline or its sheet) or the page itself; and time spent.
(async src => {
  await new Promise(r => setTimeout(r, 3500));
  const before = [...document.querySelectorAll('a[href]')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height > 40);
  const code = await (await fetch(src)).text();
  let long = 0; try { new PerformanceObserver(l => { for (const e of l.getEntries()) long += e.duration; }).observe({ entryTypes: ['longtask'] }); } catch {}
  const set = CSSStyleDeclaration.prototype.setProperty, mine = new Set(); let on = false;
  CSSStyleDeclaration.prototype.setProperty = function (k, v, p) { if (k === 'display' && v === 'none' && p === 'important') mine.add(this); return set.call(this, k, v, p); };
  const sheets = document.adoptedStyleSheets.length, t = performance.now();
  new Function('unsafeWindow', 'GM_getValue', 'GM_setValue', 'GM_listValues', 'GM_setClipboard', 'GM_registerMenuCommand', code)(window, (k, d) => d, () => {}, () => [], () => {}, () => {});
  const start = Math.round(performance.now() - t);
  await new Promise(r => setTimeout(r, 9000));
  const out = {}; const put = (k, s) => { (out[k] ||= new Set()).add(s); };
  for (const a of before) {
    if (!a.isConnected || a.checkVisibility()) continue;
    let e = a; while (e && getComputedStyle(e).display !== 'none') e = e.parentElement;
    const who = !e ? 'other' : mine.has(e.style) ? 'signs' : document.adoptedStyleSheets.slice(sheets).some(s => [...s.cssRules].some(r => { try { return /display:\s*none/.test(r.cssText) && e.matches(r.selectorText); } catch { return false; } })) ? 'lists' : 'page';
    put(who, a.href.slice(8, 60) + ' < ' + (e ? e.tagName + '.' + String(e.className).slice(0, 50) : ''));
  }
  return JSON.stringify({ start, long: Math.round(long), links: document.links.length, ...Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].slice(0, 14)])) }, null, 1);
})
