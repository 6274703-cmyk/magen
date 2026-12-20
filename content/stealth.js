// Magen stealth, page world, document_start (registered by background.js).
// Neutralises detection that does not depend on a network request.
(() => {
  // Flags that bait files such as /ads.js set. A missing flag means "blocked".
  for (const [k, value] of Object.entries({ canRunAds: true, canShowAds: true, isAdBlockActive: false })) {
    if (!(k in window)) Object.defineProperty(window, k, { value, writable: true, configurable: true, enumerable: false });
  }

  // FuckAdBlock / BlockAdBlock family: an object with the same API that always reports "not detected".
  class Detector {
    setOption() { return this; }
    check() { return true; }
    emitEvent() { return this; }
    clearEvent() { return this; }
    onDetected() { return this; }
    onNotDetected(fn) { if (typeof fn === 'function') setTimeout(fn, 1); return this; }
    on(detected, fn) { return detected ? this : this.onNotDetected(fn); }
  }
  const instance = new Detector();
  const define = (name, value) => {
    if (name in window) return;
    // Assignments are ignored; configurable so that the page's own declarations can't throw.
    Object.defineProperty(window, name, { get: () => value, set() {}, configurable: true, enumerable: false });
  };
  for (const n of ['FuckAdBlock', 'BlockAdBlock', 'SniffAdBlock']) {
    define(n, Detector);
    define(n[0].toLowerCase() + n.slice(1), instance);
  }

  // Siropu Ads Manager (XenForo forums such as prog.co.il) reports a blocker when its core script
  // did not run: it checks XF.samCoreLoaded when the page is ready. That script is one of the ones
  // we stop, so the flag is set here. Capture on document runs before jQuery's ready handler.
  document.addEventListener('DOMContentLoaded', () => {
    const xf = window.XF;
    if (xf && typeof xf.samItem === 'string' && xf.samCoreLoaded === undefined) xf.samCoreLoaded = true;
  }, true);
})();
