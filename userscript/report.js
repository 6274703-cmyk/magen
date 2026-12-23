// "Copy a report on the ads here": the structure of elements that may be ads, for writing site rules.
// Holds no page text and no query strings (they can carry personal identifiers). Nothing is sent;
// it only goes to the clipboard.
// An ad that closes by itself is gone by the time the user asks for a report, so the windows that
// covered the middle of the page during the first 20 seconds are noted (elements only, no text).
const coveredBy = new Set();
if (window.top === window) {
  let left = 40;
  const look = setInterval(() => {
    if (!--left) clearInterval(look);
    for (const y of [0.5, 0.85]) {
      let box = null;
      for (let e = document.elementFromPoint(innerWidth / 2, innerHeight * y); e && e !== document.body; e = e.parentElement) {
        if (getComputedStyle(e).position === 'fixed') box = e;
      }
      if (box) coveredBy.add(box);
    }
  }, 500);
}

function buildReport(version) {
  const clean = raw => {
    try { const u = new URL(raw, location.href); return /^https?:$/.test(u.protocol) ? u.origin + u.pathname.slice(0, 80) : u.protocol; } catch { return ''; }
  };
  const name = el => {
    const r = el.getBoundingClientRect();
    const data = el.getAttributeNames().filter(a => a.startsWith('data-')).slice(0, 6).join(' ');
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].slice(0, 6).map(c => '.' + c).join('')
      + (data ? ` [${data}]` : '') + ` ${Math.round(r.width)}x${Math.round(r.height)}` + (el.checkVisibility() ? '' : ' hidden');
  };
  const path = el => {
    const out = [];
    for (let e = el, i = 0; e && e !== document.body && i < 5; e = e.parentElement, i++) out.push(name(e));
    return out.join(' < ');
  };
  const outside = a => { try { return /^http/.test(a.href) && !under(new URL(a.href).hostname, HOST); } catch { return false; } };
  const lines = new Set();
  const count = {};
  // a limit for each kind, so that many banners don't push out the rest
  const add = (kind, el, url) => { if ((count[kind] = (count[kind] || 0) + 1) <= 25) lines.add(`${kind} ${url ? clean(url) + ' ' : ''}| ${path(el)}`); };

  for (const e of coveredBy) add('covered', e);
  // links with a sign of an ad: "ad" were hidden by the general rule, "one" had too few signs
  for (const x of self.MAGEN_SIGNALS.all()) if (x.signs.length) add((x.ad ? 'ad ' : 'one ') + x.signs.join('+'), x.a, x.a.href);
  for (const f of document.querySelectorAll('iframe')) add('frame', f, f.src);
  for (const a of document.querySelectorAll('a[href]')) if (outside(a) && a.querySelector('img,video,picture')) add('link', a, a.href);
  for (const e of document.querySelectorAll('[class*="sam" i],[class*="banner" i],[id*="banner" i],[class*="sponsor" i],[class*="advert" i],ins')) add('class', e);
  for (const e of document.querySelectorAll('body *')) if (getComputedStyle(e).position === 'fixed') add('fixed', e);
  for (const s of document.scripts) if (s.src && !s.src.startsWith('data:')) add('script', s, s.src);
  return [`Magen ${version} ${location.origin}${location.pathname} ${innerWidth}x${innerHeight}`, ...lines].join('\n');
}
