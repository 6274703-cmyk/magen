// Any site: finds ads by how they behave, not by the site's class names. One sign alone is never
// enough, because ordinary articles show each of them now and then; two different ones together are.
//   out     : the link leaves the site
//   tracked : the link counts clicks: a campaign tag, or a redirect address made for counting
//   label   : a short line in the card says "מקודם", "ממומן", "בשיתוף ..."
//   shape   : nothing but a picture, in the proportions of a banner
//   counter : the address exists only to count the click (track.site.co.il/click); a strong form of tracked
//   section : a part of the site (/rec/...) in which every card is labelled as an ad
//   block   : a box of four links or more, all to one foreign site and all with a campaign tag
//   declared: the site says in full "תוכן מקודם" on one card among ordinary ones (strong enough alone)
//   odd     : looks exactly like the site's own cards, but they stay in the site and it doesn't
// marked.js does the hiding. A link with one sign only goes into the ad report.
self.MAGEN_SIGNALS = (() => {
  const HOST = location.hostname.toLowerCase();
  const OFF = /(^|\.)(?:google\.[a-z.]+|bing\.com|duckduckgo\.com|github\.com|youtube\.com|facebook\.com|whatsapp\.com|70-60\.com)$/;
  // "a.b.co.il" -> "b.co.il"
  const site = host => { const p = host.split('.'); return p.slice(/^(?:co|com|org|net|ac|gov|muni|k12)$/.test(p[p.length - 2] || '') && p[p.length - 1].length === 2 ? -3 : -2).join('.'); };
  const HOME = site(HOST);

  const CAMPAIGN = /[?&](?:utm_(?:source|medium|campaign|content)|gclid|fbclid|utype|ucid|uaid|aff(?:iliate)?(?:_?id)?|clickid)=/i;
  const COUNTER = /^(?:track|trk|click|clicks|clk|ads?|adserver|srv|go|redirect)\d*\./i;
  const COUNTER_PATH = /^\/(?:api\/r|click|clicks|track|adclick|ads?\/click|banner|banners|out|redirect)(?:[/?.]|$)/i;
  // a site's own channels and apps, and sharing: not an ad by themselves
  const SOCIAL = /(^|\.)(?:whatsapp\.com|wa\.me|t\.me|telegram\.(?:me|org)|facebook\.com|twitter\.com|x\.com|instagram\.com|youtube\.com|youtu\.be|tiktok\.com|linkedin\.com|spotify\.com|apple\.com|play\.google\.com|news\.google\.com|google\.com)$/i;
  const LABEL = /^[*\s]*(?:מקודם|תוכן מקודם|כתבה מקודמת|ממומן|מודעה|פרסומת|תוכן (?:ממומן|שיווקי|פרסומי|מסחרי)|בשיתוף(?:\s.{1,30})?|מטעם המפרסם|sponsored(?: by .{1,30})?|promoted|advertorial|advertisement)[*\s]*$/i;
  const LABEL_END = /(?:כתבה מקודמת|תוכן (?:ממומן|שיווקי|מקודם))\s*$/;
  // the full wording only; a lone "מקודם" can be a promoted forum post or a shop's tag
  const DECLARED = /^\s*(?:תוכן (?:מקודם|ממומן|שיווקי|פרסומי|מסחרי)|כתבה מקודמת|sponsored content|advertorial)\s*$/i;
  const SIZES = [[300, 250], [336, 280], [250, 250], [728, 90], [970, 90], [970, 250], [468, 60], [320, 50], [320, 100], [160, 600], [120, 600], [300, 600], [300, 100]];
  const MEDIA = 'img,video,picture,object,embed,canvas';

  const VISITORS = '.bbWrapper,.message-body,.postbody,.comment,.comments,[itemprop="text"]'; // what visitors wrote

  const url = a => { try { const u = new URL(a.href, location.href); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
  const words = el => (el.innerText || '').replace(/\s+/g, ' ').trim();
  const look = a => a.tagName + '.' + [...a.classList].filter(c => !/\d/.test(c)).sort().join('.') + '<' + (a.parentElement?.tagName || '');

  function labelled(box) {
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n, i = 0; (n = w.nextNode()) && i < 60; i++) {
      const t = n.data.trim();
      if (t && t.length < 60 && (LABEL.test(t) || LABEL_END.test(t))) return true;
    }
    return false;
  }
  // the card around the link: grows while every link in it leads to the same place
  function cardOf(a) {
    let box = a;
    for (let i = 0; i < 4; i++) {
      const p = box.parentElement;
      if (!p || p.matches('body,main,section,ul,ol,table,tr,nav,header,footer') || p.querySelector('h1,form,input')) break;
      if ([...p.querySelectorAll('a[href]')].some(x => x.href !== a.href) || p.textContent.length > 400) break;
      box = p;
    }
    return box;
  }
  function bannerShape(a) {
    // the picture, not the link: a link may be as wide as the page around a small logo
    const pictures = a.querySelectorAll(MEDIA);
    for (const m of pictures.length ? pictures : [a]) {
      const { width: w, height: h } = m.getBoundingClientRect();
      if (SIZES.some(([x, y]) => Math.abs(w - x) <= 3 && Math.abs(h - y) <= 3)) return true;
      if ((h >= 50 && w >= 250 && w / h >= 3) || (h >= 300 && w >= 100 && h / w >= 1.8)) return true;
    }
    return false;
  }

  // the whole box around a foreign widget, without text that isn't part of it
  function blockOf(a, home) {
    let box = null;
    for (let e = a.parentElement, i = 0; e && i < 7 && !e.matches('body,main') && !e.querySelector('h1,main,[contenteditable="true"]'); e = e.parentElement, i++) {
      const links = [...e.querySelectorAll('a[href]')].map(url);
      if (links.some(u => !u || site(u.hostname) !== home)) break;
      if (box && e.textContent.length - box.textContent.length > 150) break;
      if (links.length >= 4 && links.filter(u => CAMPAIGN.test(u.search)).length >= links.length * 0.8) box = e;
    }
    return box;
  }
  const part = u => (/^\/([a-z][\w-]{1,20})\/./i.exec(u.pathname) || [])[1] || '';

  function judge(a, looks, sections) {
    const u = url(a);
    if (!u) return null;
    const signs = [];
    const social = SOCIAL.test(u.hostname);
    const out = site(u.hostname) !== HOME;
    const counter = COUNTER.test(u.hostname) || COUNTER_PATH.test(u.pathname);
    if (out && !social) signs.push('out');
    if (counter) signs.push('counter');
    if (counter || CAMPAIGN.test(u.search)) signs.push('tracked');
    const media = a.querySelector(MEDIA);
    let card = cardOf(a);
    const text = words(a);
    // a see-through link laid over a picture, a frame or a background, with no words in the box
    const cover = !media && !text && !!a.parentElement && words(a.parentElement).length <= 3;
    if (!media && !cover && !card.querySelector(MEDIA)) return null; // plain text links are left alone
    if (a.closest('nav,[role="navigation"],form,[contenteditable="true"]')) return null;
    if (!signs.length && a.textContent.length > 600) return null;
    if (/\bugc\b/i.test(a.rel) || a.closest(VISITORS)) return null;
    if (labelled(card)) {
      signs.push('label');
      if (!out && sections.has(part(u))) signs.push('section');
    }
    if (!signs.length) return null;
    const bare = cover || (media && (text.length <= 3 || LABEL.test(text)));
    if (cover && !signs.includes('label')) card = a.parentElement;
    if (bare) {
      // a picture inside running text or with a caption belongs to the article
      const p = a.closest('p,figure,td');
      if (!counter && p && ((p.tagName === 'FIGURE' && !signs.includes('tracked')) || words(p).length > 3)) return { a, card, signs: [], bare };
      if (bannerShape(a)) signs.push('shape');
    } else if (out && !social) {
      const own = looks.get(look(a));
      if (own && own.inside >= 5 && own.inside > own.outside * 2) signs.push('odd');
    }
    if (out && !social && signs.includes('tracked') && !signs.includes('label')) {
      const block = blockOf(a, site(u.hostname));
      if (block) { signs.push('block'); return { a, card: block, signs, bare: false }; }
    }
    return { a, card, signs, bare, cover };
  }
  // Cards that the site itself declares as paid, also when they lead to a page of its own. The card is
  // the biggest box around the label whose links all lead to one page; beside it there must be others.
  function declared() {
    const found = new Map();
    const pages = el => new Set([...el.querySelectorAll('a[href]')].map(url).filter(Boolean).map(u => u.origin + u.pathname));
    // page builders put a <style> inside every card, which is not text
    const written = el => [...el.querySelectorAll('style,script')].reduce((sum, x) => sum - x.textContent.length, el.textContent.length);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (n.data.length > 60 || !DECLARED.test(n.data)) continue;
      const label = n.parentElement;
      if (label.closest('script,style,nav,form,[contenteditable="true"],' + VISITORS)) continue;
      let card = null, around = null;
      for (let e = label, i = 0; e && i < 16 && !e.matches('body,main'); e = e.parentElement, i++) {
        if (e.matches('h1') || e.querySelector('h1,form,input')) break;
        const to = pages(e);
        if (to.size > 1) { around = to; break; }
        if (written(e) > 600) break;
        if (to.size) card = e;
      }
      if (card && around?.size >= 3) found.set(card, [...pages(card)][0]);
    }
    // a page that lists paid articles only: the visitor asked for them
    const paid = new Set(found.values());
    const cards = new Set([...document.querySelectorAll('a[href]')].filter(a => a.textContent.trim().length >= 15 && !a.closest('nav,header,footer')).map(url)
      .filter(u => u && site(u.hostname) === HOME).map(u => u.origin + u.pathname));
    if (!paid.size || [...cards].filter(p => !paid.has(p)).length < paid.size) return [];
    return [...found.keys()].map(card => ({ a: card.matches('a[href]') ? card : card.querySelector('a[href]'), card, signs: ['declared'], bare: false }));
  }
  // leaving the site and looking odd because of it is one sign, not two
  function isAd({ signs, bare }) {
    const has = s => signs.includes(s);
    if (has('label')) return has('out') || has('tracked') || has('section');
    if (has('block') || has('declared')) return true;
    if (bare) return (has('out') && (has('shape') || has('tracked'))) || has('counter');
    return has('out') && has('tracked') && has('odd');
  }

  function judgeAll() {
    if (!document.body || OFF.test(HOST)) return [];
    const links = [...document.querySelectorAll('a[href]')];
    const looks = new Map();
    for (const a of links) {
      if (!a.classList.length && !a.querySelector(MEDIA)) continue;
      const u = url(a), k = look(a);
      if (!u) continue;
      if (!looks.has(k)) looks.set(k, { inside: 0, outside: 0 });
      looks.get(k)[site(u.hostname) === HOME ? 'inside' : 'outside']++;
    }
    // sections: three cards or more, every one labelled, while the site also has cards that are not
    const parts = new Map();
    let plain = 0;
    for (const a of links) {
      const u = url(a);
      if (!u || site(u.hostname) !== HOME || !a.querySelector(MEDIA) || a.textContent.trim().length < 10) continue;
      const k = part(u), on = labelled(a);
      if (!on) plain++;
      if (!parts.has(k)) parts.set(k, [new Set(), 0]);
      if (on) parts.get(k)[0].add(u.pathname); else parts.get(k)[1]++;
    }
    const sections = new Set([...parts].filter(([k, [on, off]]) => k && on.size >= 3 && !off && plain >= 5).map(([k]) => k));
    const big = el => [el, ...el.querySelectorAll(MEDIA)].some(e => { const r = e.getBoundingClientRect(); return r.width >= 100 && r.height >= 40; });
    return [...links.filter(a => a.checkVisibility() && big(a)).map(a => judge(a, looks, sections)).filter(Boolean),
      ...declared().filter(x => x.card.checkVisibility())];
  }
  return {
    ads: () => [...new Set(judgeAll().filter(isAd).map(x => (x.bare && !x.cover && !x.signs.includes('label') ? x.a : x.card)))],
    all: () => judgeAll().map(x => ({ ...x, ad: isAd(x) }))
  };
})();
