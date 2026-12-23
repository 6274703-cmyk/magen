// Any site: hides what the site itself marks as an ad, in the words shown to screen readers
// ("פרסומת", "Advertisement") or with rel="sponsored" on a banner's link. Only the ad's own box goes:
// it grows outwards while there is nothing else in it, and comes back if real content turns up inside.
self.MAGEN_MARKED = (() => {
  const HOST = location.hostname.toLowerCase().replace(/^www\./, '');
  const OFF = ['mail.google.com', 'docs.google.com', 'drive.google.com', 'web.whatsapp.com', 'outlook.live.com', 'outlook.office.com', 'claude.ai'];
  const allowed = HOST.includes('.') && !/^[\d.]+$|\.(?:local|lan|home|internal)$/.test(HOST) && !OFF.some(d => HOST === d || HOST.endsWith('.' + d));

  // the whole label, or the label and then the advertiser's name: "פרסומת: שם", not "פרסומת באתר"
  const WORDS = '(?:פרסומת|מודעה ממומנת|תוכן ממומן|ממומן|advertisement|sponsored)';
  const NAMED = new RegExp(`^\\s*${WORDS}\\s*(?:[:|–-].*)?$`, 'i');
  const LABEL = new RegExp(`^(?:${WORDS}|ads?|[x×✕✖]|(?:מופעל ע["״]י|powered by|ads by).{0,25})$`, 'i');
  const MARKS = ['[aria-label*="פרסומת"]', '[aria-label*="ממומ"]', '[aria-label*="advertisement" i]', '[aria-label^="sponsored" i]',
    'iframe[title*="פרסומת"]', 'iframe[title*="advertisement" i]', 'img[alt="פרסומת"]', 'img[alt="advertisement" i]', 'a[rel~="sponsored"]'].join(',');
  const MEDIA = 'img,video,iframe,picture,object,embed';
  const NEVER = 'html,body,main,[role="main"],ul,ol,table,tbody,tr';
  const CONTENT = 'h1,main,form,input,textarea,[contenteditable="true"]';
  const SILENT = 'script,style,noscript,template,link,meta,br';
  const hidden = new Map(); // box -> { mark, display }
  let observer = null, timer = 0, nextSigns = 0;

  // Messages that are ads only by their last word. Looked for just where a site rule says.
  const SIGNED = /\*\s*(?:מקודם|ממומן|פרסומת)\s*$/;
  const signedOff = new Set();
  let signed = [];
  function scanSigned() {
    for (const { box, text } of signed) for (const el of document.querySelectorAll(box)) {
      if (SIGNED.test(el.querySelector(text)?.textContent || '')) { signedOff.add(el); el.style.setProperty('display', 'none', 'important'); }
      else if (signedOff.delete(el)) el.style.removeProperty('display');
    }
  }

  const inAd = el => { for (let e = el; e; e = e.parentElement) if (hidden.has(e)) return true; return false; };

  // Is there anything in `box` besides the ad `ad`, other hidden ads and a short label?
  function onlyAd(box, ad) {
    if (box.matches(NEVER) || box.querySelector(CONTENT)) return false;
    let text = '';
    const walk = node => {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { text += n.data + ' '; continue; }
        if (n.nodeType !== 1 || n === ad || hidden.has(n) || n.matches(SILENT)) continue;
        if (n.contains(ad)) { if (!walk(n)) return false; continue; }
        if (n.matches('a[href]') && !n.firstElementChild && !n.textContent.trim()) continue; // a see-through link laid over the ad
        // an empty element may be waiting for its content
        if (n.matches(MEDIA) || !n.textContent.trim()) return false;
        if (!walk(n)) return false;
      }
      return true;
    };
    if (!walk(box)) return false;
    text = text.replace(/\s+/g, ' ').trim();
    return !text || LABEL.test(text) || LABEL.test(text.replace(new RegExp(`^${WORDS}\\s*`, 'i'), ''));
  }

  // Not baits of 1px. No size at all: already hidden by another rule, and its box may go as well.
  // The picture is measured too, because a link around it is only as high as a line of text.
  const big = el => { const r = el.getBoundingClientRect(); return r.width >= 100 && r.height >= 40; };
  const banner = el => big(el) || [...el.querySelectorAll(MEDIA)].some(big) || (!el.checkVisibility() && !el.matches('a[rel~="sponsored"]'));

  // The element that is the ad, or null when the mark turns out to be about something else.
  function adOf(el) {
    if (el.matches('a[rel~="sponsored"]')) {
      if (/\bugc\b/i.test(el.rel) || !el.querySelector(MEDIA)) return null; // a text link, or a visitor's own
      if (new URL(el.href, location.href).hostname === location.hostname) return null;
      if (el.closest('p,figure,li,td,h1,h2,h3')) return null; // part of an article or a product list
      if (el.textContent.trim().length > 40) return null;
      // Shops and price lists: a picture inside a card that also has the product's name and price
      let card = el;
      while (card.parentElement && onlyAd(card.parentElement, card)) card = card.parentElement;
      const parent = card.parentElement;
      if (!parent || parent.matches(NEVER)) return el;
      const a = (card === el ? el.querySelector(MEDIA) : card).getBoundingClientRect(), p = parent.getBoundingClientRect();
      const words = [...parent.childNodes].filter(n => n !== card && !(n.nodeType === 1 && (n.matches(SILENT) || n.querySelector('a[rel~="sponsored"]'))))
        .map(n => n.textContent).join(' ').trim();
      return words && !LABEL.test(words) && p.width * p.height < a.width * a.height * 3 ? null : el;
    }
    const name = el.tagName === 'IFRAME' ? el.title || el.getAttribute('aria-label') : el.tagName === 'IMG' ? el.alt : el.getAttribute('aria-label');
    if (!NAMED.test(name || '') || el.matches('button,input,label,svg,i,' + NEVER)) return null;
    if (el.querySelector(CONTENT) || el.closest('nav,button,[role="menu"],[role="toolbar"]')) return null;
    if (el.tagName === 'IMG') return el.closest('a') || el;
    return el.matches('iframe,article') || el.querySelector(MEDIA) ? el : null;
  }

  const address = ad => (ad.matches('a[href]') ? ad : ad.querySelector('a[href]'))?.href || '';
  function hide(ad, bySigns = false) {
    let box = ad;
    for (let i = 0; i < 6 && box.parentElement && onlyAd(box.parentElement, box); i++) box = box.parentElement;
    if (hidden.has(box)) return;
    hidden.set(box, { ad, href: bySigns ? address(ad) : null, display: box.style.getPropertyValue('display'), priority: box.style.getPropertyPriority('display') });
    box.style.setProperty('display', 'none', 'important');
  }
  function show(box) {
    const { display, priority } = hidden.get(box);
    hidden.delete(box);
    if (display) box.style.setProperty('display', display, priority); else box.style.removeProperty('display');
  }

  function scan() {
    timer = 0;
    if (!document.body) return;
    scanSigned();
    // pages that reuse their elements: a box that is gone, or that now holds something else
    for (const [box, { ad, href }] of [...hidden]) {
      if (!box.isConnected) hidden.delete(box);
      else if (box !== ad && (!box.contains(ad) || !onlyAd(box, ad))) show(box);
      else if (href !== null && address(ad) !== href) show(box);
      else if (href === null && box === ad && !ad.matches(MARKS) && !ad.querySelector(MARKS)) show(box);
      else if (box.style.display !== 'none') box.style.setProperty('display', 'none', 'important');
    }
    const found = [];
    for (const el of document.querySelectorAll(MARKS)) {
      if (inAd(el)) continue;
      const ad = adOf(el);
      if (ad && banner(ad)) found.push(ad); // measured before anything is hidden
    }
    for (const ad of found) if (!inAd(ad)) hide(ad);
    // ads found by two signs together (signals.js); on heavy pages less often
    const now = performance.now();
    if (now >= nextSigns) {
      for (const ad of self.MAGEN_SIGNALS.ads()) if (!inAd(ad) && !ad.matches(NEVER)) hide(ad, true);
      const end = performance.now();
      nextSigns = end + Math.max(800, (end - now) * 20);
    } else timer ||= setTimeout(scan, nextSigns - now + 10);
    // a row of ads: once all of them are hidden, the row and its title go too
    for (const [box, { ad }] of [...hidden]) {
      if (hidden.has(box) && box.parentElement && !inAd(box.parentElement) && onlyAd(box.parentElement, box)) { const by = hidden.get(box).href !== null; show(box); hide(ad, by); }
    }
  }
  const schedule = () => { timer ||= setTimeout(scan, 200); };

  return {
    start(signedRules = []) {
      signed = signedRules;
      if (observer || !allowed) return;
      observer = new MutationObserver(schedule);
      observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label', 'rel'] });
      addEventListener('load', schedule, true); // pictures and frames get their size when they load
      schedule();
    },
    stop() {
      observer?.disconnect(); observer = null;
      clearTimeout(timer); timer = 0;
      removeEventListener('load', schedule, true);
      for (const box of [...hidden.keys()]) show(box);
      for (const el of signedOff) el.style.removeProperty('display');
      signedOff.clear();
    }
  };
})();
