// Magen cosmetic layer (content script, document_start, top frame only).
// 1) hides known ad containers with a user-origin stylesheet, inserted by background.js. Unlike
//    document.adoptedStyleSheets, the page can neither see nor remove it.
// 2) a shared MutationObserver removes late-injected ad nodes / scripts that site rules name
// Network blocking is NOT done here - that is declarativeNetRequest's job.
(() => {
  const HOST = location.hostname.toLowerCase().replace(/^www\./, '');
  const suffixes = [];
  { const parts = HOST.split('.'); for (let i = 0; i <= parts.length - 2; i++) suffixes.push(parts.slice(i).join('.')); }
  const covers = list => (list || []).some(e => HOST === e || HOST.endsWith('.' + e));

  // Detectors plant a fake ad and check whether it got hidden. Baits sit far off screen or are 1px,
  // so leaving them alone shows nothing to the user. Done in CSS because detectors measure synchronously.
  const BAIT_STYLE = ['-999', '-1000', '-2000', '-3000', '-5000', 'height:1px', 'height: 1px']
    .map(x => `[style*="${x}"]`).concat('body > div:empty').join(','); // empty: shows nothing anyway
  const BAIT_CLASS = /^\.(?:adsbox|pub_300x250m?|pub_728x90)$/;
  const spareBaits = sel => `:is(${sel}):not(${BAIT_STYLE})`;

  let css = '', observer = null, debug = false, reported = 0;

  const log = (...a) => { if (debug) console.debug('[Magen]', ...a); };
  const validSelector = sel => { try { document.createDocumentFragment().querySelector(sel); return true; } catch { return false; } };

  async function load() {
    const { settings, cosmeticCache } = await chrome.storage.local.get(['settings', 'cosmeticCache']);
    const s = settings || {};
    debug = !!s.debug;

    if (s.paused && (!s.pausedUntil || s.pausedUntil > Date.now())) return teardown();
    if (covers(s.whitelist)) return teardown();

    const mode = s.mode || 'balanced';
    const stealth = s.stealth !== false && !covers(s.stealthOff);
    let boxes = false;
    const quiet = new Set(), signed = [], popups = [], columns = [], lock = [], unlock = [], through = [];
    const own = new Set(), hide = new Set(), remove = new Set(), scripts = new Set();

    // user rules from the element picker: always on (the user asked for them)
    for (const sfx of suffixes) for (const sel of (s.customSelectors || {})[sfx] || []) own.add(sel);

    if (mode !== 'minimal') {
      for (const sel of self.MAGEN_GENERIC || []) hide.add(sel);
      for (const sfx of suffixes) {
        const r = self.MAGEN_SITE_RULES?.[sfx];
        if (r) {
          boxes ||= !!r.boxes;
          (r.quiet || []).forEach(x => quiet.add(x));
          signed.push(...(r.signed || []));
          popups.push(...(r.popups || []));
          through.push(...(r.through || []));
          unlock.push(...(r.unlock || []));
          columns.push(...(r.columns || []));
          lock.push(...(r.lock || []));
          (r.hide || []).forEach(x => hide.add(x));
          (r.remove || []).forEach(x => remove.add(x));
          (r.scripts || []).forEach(x => scripts.add(x));
        }
        for (const sel of cosmeticCache?.byHost?.[sfx] || []) hide.add(sel);
      }
      for (const sel of cosmeticCache?.generic || []) hide.add(sel);
    }

    let listed = [...hide].filter(validSelector);
    if (stealth) listed = listed.filter(x => !BAIT_CLASS.test(x)).map(spareBaits);
    const picked = [...own].filter(validSelector);
    const silent = [...quiet].filter(validSelector);
    const active = [...(quiet.size ? [] : picked), ...listed];
    applyHide(active, quiet.size ? [...silent, ...picked] : [], columns, lock, unlock, through);
    self.MAGEN_PICK_STYLE = quiet.size ? self.MAGEN_QUIET.STYLE : '';
    if (stealth || popups.length) self.MAGEN_QUIET.start(popups); else self.MAGEN_QUIET.stop();
    if (boxes) self.MAGEN_BOXES.start(); else self.MAGEN_BOXES.stop();
    if (mode !== 'minimal' && !quiet.size) self.MAGEN_MARKED.start(signed); else self.MAGEN_MARKED.stop();
    startEngine([...remove].filter(validSelector), [...scripts]);
    log('active on', HOST, { mode, stealth, hide: active.length, remove: remove.size, scripts: scripts.size });
    scheduleReport(active);
  }

  function teardown() {
    setCss('');
    self.MAGEN_BOXES.stop();
    self.MAGEN_MARKED.stop();
    self.MAGEN_QUIET.stop();
    if (observer) { observer.disconnect(); observer = null; }
  }

  function setCss(next) {
    if (next === css) return;
    chrome.runtime.sendMessage({ type: 'css', add: next, remove: css }).catch(() => {});
    css = next;
  }

  function applyHide(selectors, silent, columns, lock, unlock, through) {
    // one rule per selector so a single bad selector can't invalidate the rest
    setCss([...selectors.map(sel => `${sel}{display:none!important}`), self.MAGEN_QUIET.css(silent), self.MAGEN_QUIET.columnCss(columns), self.MAGEN_QUIET.lockCss(lock), self.MAGEN_QUIET.unlockCss(unlock), self.MAGEN_QUIET.throughCss(through)].join('\n').trim());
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
