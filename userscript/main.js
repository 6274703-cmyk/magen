// Userscript engine. Bundled by tools/build-userscript.mjs, where `window` is the page's window and
// CONFIG, STAND_INS and SITE_RULES are defined. A userscript has no network blocking, so this stops ad
// scripts in the page instead, and turns failures caused by another filter into successful loads.
const HOST = location.hostname.toLowerCase().replace(/^www\./, '');
const under = (host, domain) => host === domain || host.endsWith('.' + domain);
const compile = f => { const [, host, path] = /^\|\|([^/]+)(.*)$/.exec(f); return u => under(u.hostname, host) && u.pathname.startsWith(path); };
//#wide
if (wideOn) {
//#preroll
}
const apis = CONFIG.apis.map(a => ({ match: compile(a.f), to: a.to }));
const local = CONFIG.sites.filter(s => s.from.some(d => under(HOST, d))).map(s => compile(s.f));
const filters = CONFIG.filters.map(compile);

// name of the stand-in for an ad URL, or '' when the URL is not an ad
function standInFor(raw) {
  let u;
  try { u = new URL(raw, document.baseURI); } catch { return ''; }
  if (!/^https?:$/.test(u.protocol)) return '';
  const api = apis.find(a => a.match(u));
  if (api) return api.to;
  // a site visiting its own domain is never treated as an ad
  if (local.some(m => m(u)) || filters.some(m => m(u))) return 'noop';
  return CONFIG.domains.some(d => under(u.hostname, d) && !under(HOST, d)) || wide.isAd(u) ? 'noop' : '';
}
const perform = name => { try { STAND_INS[name]?.(); } catch (e) { console.debug('[Magen]', e); } };

// --- scripts created by code: swap the address before the browser fetches it
const real = new WeakMap(); // script element -> { url, name }
const EMPTY = 'data:text/javascript,';
const scriptProto = window.HTMLScriptElement.prototype;
const srcDesc = Object.getOwnPropertyDescriptor(scriptProto, 'src');
const setAttribute = window.Element.prototype.setAttribute;
const getAttribute = window.Element.prototype.getAttribute;
function divert(el, url) {
  const name = standInFor(url);
  if (!name) { real.delete(el); return false; }
  real.set(el, { url: String(url), name });
  srcDesc.set.call(el, EMPTY);
  return true;
}
Object.defineProperty(scriptProto, 'src', {
  ...srcDesc,
  get() { const r = real.get(this); return r ? new URL(r.url, document.baseURI).href : srcDesc.get.call(this); },
  set(v) { if (!divert(this, v)) srcDesc.set.call(this, v); }
});
window.Element.prototype.setAttribute = function (k, v) {
  if (this instanceof window.HTMLScriptElement && String(k).toLowerCase() === 'src' && divert(this, v)) return;
  return setAttribute.call(this, k, v);
};
window.Element.prototype.getAttribute = function (k) {
  const r = real.get(this);
  return r && String(k).toLowerCase() === 'src' ? r.url : getAttribute.call(this, k);
};

// --- outcome of a diverted script, or of one that a network filter blocked: always "loaded"
const settle = e => {
  const el = e.target;
  if (!(el instanceof window.HTMLScriptElement)) return;
  const r = real.get(el);
  const name = r ? r.name : e.type === 'error' ? standInFor(el.src) : '';
  if (!name) return;
  if (e.type === 'load') { if (e.isTrusted) perform(name); return; }
  e.stopImmediatePropagation();
  perform(name);
  el.dispatchEvent(new Event('load'));
};
document.addEventListener('load', settle, true); // load events never reach window
window.addEventListener('error', settle, true);

// --- fetch / XHR probes for a well-known ad script
const isProbe = url => { const n = standInFor(url); return n && /\.js(?:$|[?#])/.test(String(url)); };
const { fetch } = window;
window.fetch = function (input, init) {
  const url = input instanceof window.Request ? input.url : input;
  return isProbe(url) ? Promise.resolve(new window.Response('', { status: 200 })) : fetch.call(this, input, init);
};
const { open } = window.XMLHttpRequest.prototype;
window.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
  return open.call(this, method, isProbe(url) ? EMPTY : url, ...rest);
};

// --- parts already in the HTML: caught while parsing, before they execute
const rules = Object.entries(SITE_RULES).filter(([d]) => under(HOST, d)).map(([, r]) => r);
const all = k => rules.flatMap(r => r[k] || []);
const removeSel = all('remove').join(',');
const inline = all('scripts');
const handle = n => {
  if (n.nodeType !== 1) return;
  if (n.tagName === 'SCRIPT') {
    const src = getAttribute.call(n, 'src');
    if (src && src !== EMPTY) {
      const name = standInFor(src);
      if (name) {
        n.type = 'text/plain'; // stops execution
        perform(name);
        setTimeout(() => n.dispatchEvent(new Event('load')), 0);
        return;
      }
    }
    if (inline.some(p => ((src || '') + ' ' + n.textContent).includes(p))) { n.type = 'text/plain'; n.remove(); }
    return;
  }
  if (n.tagName === 'IFRAME' && n.src && standInFor(n.src)) { n.remove(); return; }
  if (removeSel && n.matches(removeSel)) { n.remove(); return; }
  if (n.firstElementChild) for (const c of n.querySelectorAll('script,iframe' + (removeSel && ',' + removeSel))) handle(c);
};
new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(handle); }).observe(document, { childList: true, subtree: true });
if (document.documentElement) handle(document.documentElement);

// --- hiding
const BAIT = CONFIG.baitStyle.map(x => `[style*="${x}"]`).concat('body > div:empty').join(','); // empty: shows nothing anyway
const sheet = new window.CSSStyleSheet();
const quiet = all('quiet');
if (quiet.length) self.MAGEN_PICK_STYLE = self.MAGEN_QUIET.STYLE;
const refreshHiding = () => sheet.replaceSync([
  self.MAGEN_QUIET.columnCss(all('columns')),
  self.MAGEN_QUIET.lockCss(all('lock')),
  self.MAGEN_QUIET.unlockCss(all('unlock')),
  self.MAGEN_QUIET.throughCss(all('through')),
  // picked by the user: exactly as chosen
  quiet.length ? self.MAGEN_QUIET.css([...quiet, ...mine.get()]) : mine.get().map(s => `${s}{display:none!important}`).join('\n'),
  ...[...GENERIC, ...all('hide')].map(s => `:is(${s}):not(${BAIT}){display:none!important}`)
].join('\n'));
refreshHiding();
self.MAGEN_QUIET.start(all('popups'));
if (rules.some(r => r.boxes)) self.MAGEN_BOXES.start();
if (wideOn && window.top === window && !quiet.length) self.MAGEN_MARKED.start(all('signed'));
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
startWideHiding();

// --- menu: hide one specific ad. Choices are kept by Tampermonkey and survive script updates.
if (window.top === window) {
  GM_registerMenuCommand('בחירת פרסומת להסתרה', openPicker);
  GM_registerMenuCommand('ביטול ההסתרה האחרונה באתר הזה', () => { mine.undo(); refreshHiding(); });
  if (oldPicks || GM_listValues().some(k => k.startsWith('hide:') && GM_getValue(k, []).length)) {
    GM_registerMenuCommand(oldPicks ? 'התעלמות מההסתרות הישנות שלי' : 'החזרת ההסתרות הישנות שלי', () => {
      GM_setValue('oldPicks', !oldPicks);
      location.reload();
    });
  }
  if (wideOn || GM_getValue(wideKey, false)) GM_registerMenuCommand(wideOn ? 'כיבוי החסימה הרחבה באתר הזה' : 'הפעלת החסימה הרחבה באתר הזה', () => {
    GM_setValue(wideKey, wideOn);
    location.reload();
  });
  GM_registerMenuCommand('העתקת דוח פרסומות מהדף הזה', () => {
    GM_setClipboard(buildReport(VERSION));
    alert('הדוח הועתק. אפשר להדביק אותו ל-Claude.\nהוא כולל את מבנה הדף וכתובות, בלי הטקסט שבדף.');
  });
  GM_registerMenuCommand('העתקת כל ההסתרות שלי', () => {
    const lines = GM_listValues().filter(k => /^(?:hide|pick):/.test(k)).flatMap(k => GM_getValue(k, []).map(s => `${k.slice(5)}##${s}`));
    if (lines.length) GM_setClipboard(lines.join('\n'));
    alert(lines.length ? `הועתקו ${lines.length} הסתרות` : 'עדיין לא בחרת פרסומות להסתרה');
  });
}
