// For sites that check whether their own ads are still on the page.
//  * quiet hiding: the ad is transparent but keeps its place, size and computed visibility
//  * ad pop-ups are closed with their own button as soon as the site enables it
//  * "turn off your ad blocker" windows are removed (any site)
self.MAGEN_QUIET = (() => {
  const NAMES = [/ublock/i, /adblock(?! ?plus)/i, /adblock ?plus/i, /adguard/i, /\bbrave\b/i, /ghostery/i, /חוסם (?:ה)?פרסומות/, /ad ?blocker/i, /allowlist|whitelist|רשימת (?:ה)?החרגות/i];
  const WINDOWS = '[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog,body > div,body > div > div';
  let observer = null, timer = 0, popups = [];
  const closed = new WeakSet();

  function closePopups() {
    for (const sel of popups) for (const box of document.querySelectorAll(sel)) {
      const b = box.querySelector('button,.js-overlayClose');
      if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true' || closed.has(b)) continue;
      closed.add(b);
      b.click();
    }
  }

  // A floating window, short, with a button, that names at least two blockers or settings.
  const isWall = el => {
    const text = el.textContent;
    return text.length > 40 && text.length < 2500 && NAMES.filter(n => n.test(text)).length >= 2 && el.querySelector('button,a');
  };
  const floats = el => getComputedStyle(el).position === 'fixed' || el.matches('dialog[open]');
  function removeWalls() {
    for (const el of document.querySelectorAll(WINDOWS)) {
      if (el.dataset.magen === 'wall' || !isWall(el)) continue;
      let top = null;
      // Angular sites keep one permanent container for all windows. Hiding it would break every later
      // window, so there only the wall's own branch goes, with the dimming layer before it.
      const shared = el.closest('.cdk-overlay-container');
      if (shared && shared !== el) {
        top = el;
        while (top.parentElement !== shared) top = top.parentElement;
        const dim = top.previousElementSibling;
        if (dim?.matches('.cdk-overlay-backdrop')) dim.style.setProperty('display', 'none', 'important');
      } else if (!shared) {
        for (let a = el; a && a !== document.body; a = a.parentElement) if (floats(a) && isWall(a)) top = a;
      }
      if (!top) continue;
      top.dataset.magen = 'wall';
      top.style.setProperty('display', 'none', 'important');
      // the dimming layer is often a sibling: full window, fixed, no content
      for (const s of top.parentElement.children) {
        if (s === top || !floats(s) || s.textContent.trim() || s.querySelector('img,video,iframe,input,button')) continue;
        const r = s.getBoundingClientRect();
        if (r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.95) s.style.setProperty('display', 'none', 'important');
      }
      for (const s of [document.documentElement, document.body]) {
        const c = getComputedStyle(s);
        if (/hidden|clip/.test(c.overflowY)) s.style.setProperty('overflow', 'auto', 'important');
        if (c.pointerEvents === 'none') s.style.setProperty('pointer-events', 'auto', 'important');
      }
      document.querySelectorAll('[inert]').forEach(x => x.removeAttribute('inert'));
    }
  }
  const run = () => { timer = 0; if (document.body) { closePopups(); removeWalls(); } };

  const STYLE = 'filter:opacity(0)!important';
  // A new window is checked before it is painted, so it doesn't flash.
  const addsWall = ms => ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && isWall(n)));

  return {
    STYLE,
    css: sels => sels.map(s => `${s}{${STYLE}}`).join('\n'),
    // Boxes that must stay put: not scrollable, not even by the page's own scripts.
    lockCss: sels => sels.map(s => `${s}{overflow:clip!important;min-height:0!important}`).join('\n'),
    throughCss: sels => sels.map(s => `${s},${s} *{pointer-events:none!important}`).join('\n'),
    unlockCss: sels => sels.map(s => `${s}{overflow:visible!important}`).join('\n'),
    // Frees the space of a side column: it leaves the layout and lies, transparent and at its full
    // size, underneath the content.
    columnCss: cols => cols.map(c => `${c.sel}{${STYLE};position:fixed!important;z-index:-1!important;`
      + `top:${c.top}px!important;bottom:0!important;left:0!important;right:auto!important;width:${c.width}px!important}`).join('\n'),
    start(popupSelectors = []) {
      popups = popupSelectors;
      if (observer) return;
      observer = new MutationObserver(ms => {
        if (document.body && addsWall(ms)) removeWalls();
        timer ||= setTimeout(run, 200);
      });
      observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'open'] });
      timer ||= setTimeout(run, 200);
    },
    stop() { observer?.disconnect(); observer = null; clearTimeout(timer); timer = 0; }
  };
})();
