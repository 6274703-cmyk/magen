// Finds ad boxes that have no telling link, class or id: a picture or frame with a small "X" to
// close it, and no other text. Used only on sites marked `boxes: true` in site-rules.js.
self.MAGEN_BOXES = (() => {
  const CLOSE = /^[xX×✕✖]$/;
  const CONTENT = 'article,h1,h2,h3,h4,p,form,input,textarea,nav,header,main';
  const hidden = new Map(); // element -> previous inline display
  let observer = null, timer = 0;

  const isBox = el => el && el !== document.body && el !== document.documentElement
    && el.querySelector('iframe,img,video') && !el.querySelector(CONTENT) && el.textContent.replace(/\s+/g, '').length <= 3;

  // Photo viewers also have a picture and an X, but they fill the window. Invisible boxes are left for later.
  function looksLikeBanner(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 40) return false;
    return !(r.width > innerWidth * 0.8 && r.height > innerHeight * 0.6);
  }

  function scan() {
    timer = 0;
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found = [];
    for (let n; (n = walker.nextNode());) if (n.data.length < 20 && CLOSE.test(n.data.trim())) found.push(n.parentElement);
    for (const x of found) {
      if (!x || [...hidden.keys()].some(h => h.contains(x))) continue;
      let el = x;
      for (let i = 0; i < 4 && el && !isBox(el); i++) el = el.parentElement;
      if (!isBox(el) || !looksLikeBanner(el)) continue;
      hidden.set(el, el.style.display);
      el.style.setProperty('display', 'none', 'important');
    }
  }
  const schedule = () => { timer ||= setTimeout(scan, 150); };

  return {
    start() {
      if (observer) return;
      observer = new MutationObserver(schedule);
      observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
      addEventListener('load', schedule, true); // pictures and frames get their size when they load
      schedule();
    },
    stop() {
      observer?.disconnect(); observer = null;
      clearTimeout(timer); timer = 0;
      removeEventListener('load', schedule, true);
      for (const [el, d] of hidden) el.style.display = d;
      hidden.clear();
    }
  };
})();
