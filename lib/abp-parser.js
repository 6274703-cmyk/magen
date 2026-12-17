// Parses filter lists into a compact, DNR-friendly form.
//
// Supported (deliberately conservative - "when in doubt, don't block"):
//   * hosts-file lines            0.0.0.0 ads.example.com
//   * network rules               ||example.com^   ||example.com/path*   with options
//       options: third-party, 1p, match-case, domain=a|~b, resource types (and ~types)
//   * cosmetic rules              ##.selector   site.com##.selector
// Everything else (exceptions @@, regex, redirect/csp/removeparam options,
// scriptlets, procedural cosmetic filters, ...) is counted as "skipped".

export const TYPE_MAP = {
  script: 'script', image: 'image', stylesheet: 'stylesheet', subdocument: 'sub_frame',
  xmlhttprequest: 'xmlhttprequest', xhr: 'xmlhttprequest', media: 'media', font: 'font',
  ping: 'ping', websocket: 'websocket', other: 'other', object: 'object'
};

export const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const HOSTS_RE = /^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([^\s#]+)/;
const UNSUPPORTED_COSMETIC =
  /:(?:-abp-|has-text|xpath|matches-|upward|nth-ancestor|remove|style|watch-attr|min-text-length|others|contains|-js-)/i;

export function isSafeSelector(sel) {
  if (!sel || sel.length > 300) return false;
  if (sel[0] === '^' || sel[0] === '+' || sel[0] === '$') return false;
  if (/[{};]|\/\*/.test(sel)) return false;
  if (UNSUPPORTED_COSMETIC.test(sel)) return false;
  return true;
}

function parseNetwork(line) {
  let pattern = line.slice(2);
  let optStr = '';
  const di = pattern.lastIndexOf('$');
  if (di !== -1) {
    const tail = pattern.slice(di + 1);
    if (!/^[a-z0-9_~=|.,*-]+$/i.test(tail)) return null;
    optStr = tail;
    pattern = pattern.slice(0, di);
  }
  if (!pattern || !/^[\x21-\x7e]+$/.test(pattern)) return null;

  const rule = {};
  const types = [], excluded = [], inc = [], exc = [];
  for (const raw of optStr ? optStr.split(',') : []) {
    const opt = raw.trim().toLowerCase();
    if (!opt || opt === 'important') continue;
    if (opt === 'third-party' || opt === '3p') rule.p = 'thirdParty';
    else if (opt === '~third-party' || opt === '1p' || opt === 'first-party') rule.p = 'firstParty';
    else if (opt === 'match-case') rule.c = true;
    else if (opt.startsWith('domain=')) {
      for (const d of opt.slice(7).split('|')) {
        const neg = d.startsWith('~');
        const name = neg ? d.slice(1) : d;
        if (!DOMAIN_RE.test(name)) return null;
        (neg ? exc : inc).push(name);
      }
    } else if (TYPE_MAP[opt]) types.push(TYPE_MAP[opt]);
    else if (opt[0] === '~' && TYPE_MAP[opt.slice(1)]) excluded.push(TYPE_MAP[opt.slice(1)]);
    else return null; // unsupported option -> don't guess
  }
  if (types.length) rule.t = [...new Set(types)];
  else if (excluded.length) rule.x = [...new Set(excluded)];
  if (inc.length) rule.i = [...new Set(inc)];
  if (exc.length) rule.e = [...new Set(exc)];

  const bare = pattern.replace(/\^$/, '');
  if (DOMAIN_RE.test(bare)) rule.d = bare.toLowerCase();
  else {
    if (!/^[a-z0-9]/i.test(pattern)) return null;
    rule.f = '||' + pattern;
  }
  return rule;
}

export function parseList(text, limits = {}) {
  const maxNet = limits.maxNetwork ?? 30000;
  const maxGeneric = limits.maxGeneric ?? 1500;
  const maxHost = limits.maxHostCosmetic ?? 8000;

  const network = [], generic = [], byHost = {};
  const seenNet = new Set(), seenGen = new Set();
  let skipped = 0, hostCount = 0, truncated = false;

  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '!' || line[0] === '[') continue;
    if (line[0] === '#' && line[1] !== '#') continue; // hosts-file comment

    const hm = HOSTS_RE.exec(line);
    if (hm) {
      const d = hm[1].toLowerCase();
      if (!DOMAIN_RE.test(d)) { skipped++; continue; }
      const rule = { d };
      const key = JSON.stringify(rule);
      if (seenNet.has(key)) continue;
      seenNet.add(key);
      if (network.length >= maxNet) { truncated = true; continue; }
      network.push(rule);
      continue;
    }

    if (/#[@?$%]#/.test(line)) { skipped++; continue; }

    const ci = line.indexOf('##');
    if (ci !== -1) {
      const domains = line.slice(0, ci);
      const sel = line.slice(ci + 2).trim();
      if (!isSafeSelector(sel) || !/^[a-z0-9.,~*_-]*$/i.test(domains) || domains.includes('~') || domains.includes('*')) {
        skipped++; continue;
      }
      if (!domains) {
        if (seenGen.has(sel)) continue;
        if (generic.length >= maxGeneric) { truncated = true; continue; }
        seenGen.add(sel); generic.push(sel);
      } else {
        for (const d of domains.split(',')) {
          const host = d.toLowerCase();
          if (!DOMAIN_RE.test(host)) continue;
          if (hostCount >= maxHost) { truncated = true; break; }
          (byHost[host] ||= []).push(sel);
          hostCount++;
        }
      }
      continue;
    }

    if (line.startsWith('@@') || !line.startsWith('||')) { skipped++; continue; }
    const rule = parseNetwork(line);
    if (!rule) { skipped++; continue; }
    const key = JSON.stringify(rule);
    if (seenNet.has(key)) continue;
    seenNet.add(key);
    if (network.length >= maxNet) { truncated = true; continue; }
    network.push(rule);
  }

  return {
    network, generic, byHost,
    stats: { network: network.length, generic: generic.length, hostCosmetic: hostCount, skipped, truncated }
  };
}
