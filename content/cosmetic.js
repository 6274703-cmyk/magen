// Magen cosmetic layer (content script, document_start, top frame only).
// 1) hides known ad containers with an adopted stylesheet (invisible to the page, CSP-proof)
// 2) a shared MutationObserver removes late-injected ad nodes / scripts that site rules name
// Network blocking is NOT done here - that is declarativeNetRequest's job.
(() => {
  const HOST = location.hostname.toLowerCase().replace(/^www\./, '');
  const suffixes = [];
  { const parts = HOST.split('.'); for (let i = 0; i <= parts.length - 2; i++) suffixes.push(parts.slice(i).join('.')); }
  const covers = list => (list || []).some(e => HOST === e || HOST.endsWith('.' + e));

  let sheet = null, observer = null, debug = false, reported = 0;

  const log = (...a) => { if (debug) console.debug('[Magen]', ...a); };
  const validSelector = sel => { try { document.createDocumentFragment().querySelector(sel); return true; } catch { return false; } };

  async function load() {
    const { settings, cosmeticCache } = await chrome.storage.local.get(['settings', 'cosmeticCache']);
    const s = settings || {};
    debug = !!s.debug;

    if (s.paused && (!s.pausedUntil || s.pausedUntil > Date.now())) return teardown();
    if (covers(s.whitelist)) return teardown();

    const mode = s.mode || 'balanced';
    const hide = new Set(), remove = new Set(), scripts = new Set();

    // user rules from the element picker: always on (the user asked for them)
    for (const sfx of suffixes) for (const sel of (s.customSelectors || {})[sfx] || []) hide.add(sel);

    if (mode !== 'minimal') {
      for (const sfx of suffixes) {
        const r = self.MAGEN_SITE_RULES?.[sfx];
        if (r) {
          (r.hide || []).forEach(x => hide.add(x));
          (r.remove || []).forEach(x => remove.add(x));
          (r.scripts || []).forEach(x => scripts.add(x));
        }
        for (const sel of cosmeticCache?.byHost?.[sfx] || []) hide.add(sel);
      }
      for (const sel of cosmeticCache?.generic || []) hide.add(sel);
    }

    applyHide([...hide].filter(validSelector));
    startEngine([...remove].filter(validSelector), [...scripts]);
    log('active on', HOST, { mode, hide: hide.size, remove: remove.size, scripts: scripts.size });
    scheduleReport([...hide]);
  }

  function teardown() {
    if (sheet) { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(x => x !== sheet); sheet = null; }
    if (observer) { observer.disconnect(); observer = null; }
  }

  function applyHide(selectors) {
    if (!sheet) { sheet = new CSSStyleSheet(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; }
    // one rule per selector so a single bad selector can't invalidate the rest
    sheet.replaceSync(selectors.map(sel => `${sel}{display:none!important}`).join('\n'));
  }

  function startEngine(removeSel, scriptPatterns) {
    if (observer) { observer.disconnect(); observer = null; }
    if (!removeSel.length && !scriptPatterns.length) return;
    const joined = removeSel.join(',');
    let removed = 0;

    const handle = node => {
      if (node.nodeType !== 1) return;
      if (node.tagName === 'SCRIPT' && scriptPatterns.length) {
        const hay = (node.src || '') + ' ' + (node.textContent || '');
        if (scriptPatterns.some(p => hay.includes(p))) { node.remove(); removed++; log('removed script', node.src || '(inline)'); return; }
      }
      if (joined) {
        if (node.matches(joined)) { node.remove(); removed++; return; }
        if (node.firstElementChild) for (const el of node.querySelectorAll(joined)) { el.remove(); removed++; }
      }
    };

    observer = new MutationObserver(muts => {
      for (const m of muts) for (const n of m.addedNodes) handle(n);
      if (removed) { chrome.runtime.sendMessage({ type: 'cosmetic', n: removed }).catch(() => {}); removed = 0; }
    });
    observer.observe(document, { childList: true, subtree: true });
    handle(document.documentElement);
  }

  // Approximate "hidden elements" count for the popup (checked twice; reports the delta).
  function scheduleReport(selectors) {
    const count = () => {
      let n = 0;
      for (const sel of selectors) { try { n += document.querySelectorAll(sel).length; } catch {} if (n > 500) break; }
      return n;
    };
    const send = () => {
      const n = count();
      if (n > reported) { chrome.runtime.sendMessage({ type: 'cosmetic', n: n - reported }).catch(() => {}); reported = n; }
    };
    setTimeout(send, 2000);
    setTimeout(send, 7000);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.settings || changes.cosmeticCache)) load();
  });

  load();
})();
