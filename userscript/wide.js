// Wide blocking: EasyList and EasyList Hebrew on every site, not only those in site-rules.js.
// WIDE (lists/wide.json) holds sorted lines that are searched in place, so nothing is parsed up front.
const wideKey = 'narrow:' + HOST;
const wideOn = !GM_getValue(wideKey, false)
  // local network (store devices, the register) and work tools: never
  && HOST.includes('.') && !/^[\d.]+$|\.(?:local|lan|home|internal)$/.test(HOST)
  && !['mail.google.com', 'docs.google.com', 'drive.google.com', 'web.whatsapp.com', 'outlook.live.com', 'outlook.office.com', 'claude.ai'].some(d => under(HOST, d));

const wide = (() => {
  const parents = host => { const p = host.split('.'); return p.slice(0, -1).map((_, i) => p.slice(i).join('.')); };
  // binary search for a whole line
  const has = (text, line) => {
    let lo = 0, hi = text.length - 1;
    while (lo < hi) {
      const start = text.lastIndexOf('\n', (lo + hi) >> 1) + 1;
      const end = text.indexOf('\n', start);
      if (end < 0) return false;
      const s = text.slice(start, end);
      if (s === line) return true;
      if (s < line) lo = end; else hi = start - 1;
    }
    return false;
  };
  // selectors of the "a.com,b.com##selector" lines that apply to this site
  const forHost = text => {
    const out = [];
    for (const d of parents(HOST)) for (let i = text.indexOf(d); i > 0; i = text.indexOf(d, i + 1)) {
      if (!'\n,'.includes(text[i - 1]) || !',#'.includes(text[i + d.length])) continue;
      out.push(text.slice(text.indexOf('##', i) + 2, text.indexOf('\n', i)));
    }
    return out;
  };
  const paths = text => text.split('\n').filter(Boolean).map(l => l.split(' '))
    .filter(([, from]) => !from || from.split(',').some(d => under(HOST, d)))
    .map(([f]) => { const i = f.indexOf('/'); return { host: f.slice(0, i), path: f.slice(i) }; });
  let block, allow;
  const hit = (list, u) => list.some(x => u.pathname.startsWith(x.path) && under(u.hostname, x.host));
  const known = new Map();
  const listed = host => {
    if (!known.has(host)) known.set(host, parents(host).some(d => has(WIDE.domains, d) && !under(HOST, d)));
    return known.get(host);
  };
  return {
    has, forHost,
    isAd(u) {
      if (!wideOn) return false;
      block ||= paths(WIDE.paths);
      if (!listed(u.hostname) && !hit(block, u)) return false;
      allow ||= paths(WIDE.allowed);
      return !hit(allow, u);
    },
    genericOff: () => parents(HOST).some(d => has(WIDE.noGeneric, d))
  };
})();

// Hiding in the page itself. Sites that check their own ads get only their quiet rules.
function startWideHiding() {
  if (!wideOn || window.top !== window || quiet.length) return;
  const sheet = new window.CSSStyleSheet();
  const off = new Set(wide.forHost(WIDE.except));
  const add = css => { try { sheet.insertRule(css, sheet.cssRules.length); } catch { /* selector this browser doesn't know */ } };
  // never a container of the page's real content
  const rule = s => `:is(${s}):not(${BAIT}):not(html,body,:has(h1,main)){display:none!important}`;
  for (const s of wide.forHost(WIDE.hosts)) if (!off.has(s)) add(`${s}{display:none!important}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  if (wide.genericOff()) return;
  // as written: wrapping these in rule() stops the browser from indexing them and slows heavy pages
  for (const s of WIDE.complex.split('\n')) if (s && !off.has(s)) add(`${s}{display:none!important}`);
  // banners that sites serve themselves: a picture that links to another site, tagged as a banner
  add(rule(`a[href^="http"][href*="utm_medium=banner" i]:not([href*="//${HOST}"],[href*="//www.${HOST}"]):has(img,video)`));

  // Class names that sites plant to detect blockers: an element with nothing inside is left alone.
  const PLANTED = /^[.#](?:adsbox|ad-?s?|ads?-?banner|banner[-_]?ads?|pub_\d+x\d+m?|text[-_]?ads?|text-ad-links|ad-?placement|ad-?placeholder|ad-?badge|doubleclick|sponsored.*|adsbygoogle|ad[-_]?(?:box|unit|container|wrapper|slot|text)|prebid|carbon-?ads)$/i;
  const names = new Set(WIDE.simple.split('\n'));
  const seen = new Set();
  const look = name => {
    if (seen.has(name)) return;
    seen.add(name);
    if (names.has(name) && !off.has(name)) {
      add(rule(name[0] + window.CSS.escape(name.slice(1)) + (PLANTED.test(name) ? ':has(*)' : '')));
    }
  };
  const one = el => { for (const c of el.classList) look('.' + c); const id = getAttribute.call(el, 'id'); if (id) look('#' + id); };
  const scan = n => { one(n); if (n.firstElementChild) n.querySelectorAll('[class],[id]').forEach(one); };
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'attributes') one(m.target);
      else for (const n of m.addedNodes) if (n.nodeType === 1) (document.readyState === 'loading' ? one : scan)(n);
    }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'id'] });
  document.addEventListener('DOMContentLoaded', () => scan(document.documentElement));
  if (document.documentElement) scan(document.documentElement);
}
