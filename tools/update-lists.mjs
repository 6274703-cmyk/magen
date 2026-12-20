// Downloads EasyList + EasyList Hebrew and writes lists/wide.json, the compact form that the
// userscript uses on every site. Then: bump the version, node tools/build-userscript.mjs, tests.
// All values are strings of lines, so that the userscript can search them without parsing them.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseList, isSafeSelector, DOMAIN_RE } from '../lib/abp-parser.js';

const EL = 'https://raw.githubusercontent.com/easylist/easylist/master/easylist/easylist_';
const get = async url => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
};
const dir = process.argv[2]; // optional: a folder that already holds the files
const load = url => dir ? readFileSync(`${dir}/${url.split('/').pop()}`, 'utf8') : get(url);
const [servers, third, allow, generic, exceptions, hebrew] = await Promise.all([
  ...['adservers', 'thirdparty', 'allowlist', 'general_hide', 'allowlist_general_hide'].map(n => load(`${EL}${n}.txt`)),
  load('https://raw.githubusercontent.com/easylist/EasyListHebrew/master/EasyListHebrew.txt')
]);
// The file must pass family-safe web filters, so lines with improper names are left out entirely.
// Matching too much is fine: it only means one ad server less.
const IMPROPER = /sex|porn|p0rn|xxx|adult|nud[ei]|naked|erot|hentai|milf|fetish|bdsm|boob|tits|titty|pussy|cock|dick|penis|vagin|anal|blowjob|cum(?:s|m|shot)|fuck|fap|wank|slut|whore|bitch|hooker|escort|horny|kink|lust|orgas|orgy|strip(?:per|chat|cash)|webcam|cams?\b|camgirl|chaturb|livejasmin|jerk|playboy|brazz|xham|xvid|xnx|tube8|redtube|youjizz|jizz|incest|lesb|gay|shemale|tranny|teen|girl|babe|wom[ae]n|lad(?:y|ies)|bikini|lingerie|dating|hookup|flirt|singles|affair|mistress|seduc|naught|sensual|amateur|eroge?|\bero-|friendfinder|love|s?darot|underage|22bet|livepartners|wife|ucams|viagra|cialis|onlyfans|casino|gambl|poker|\bslots|betting|\bbet|bet\b|dildo|vibrator|condom|ass(?:es)?\b|bang|squirt|swinger|spank|cuck|rape|torrent|pirat|putlocker|123movie|fmovie/i;
const clean = t => t.split(/\r?\n/).filter(l => !IMPROPER.test(l)).join('\n');
const lines = t => clean(t).split('\n').filter(l => l && !/^[![]/.test(l));
const under = (h, d) => h === d || h.endsWith('.' + d);

// --- ad servers, and ad paths (optionally only on some sites)
const net = parseList(clean([servers, third, hebrew].join('\n')).replace(/\^\$document$/gm, '^'), { maxNetwork: 1e6 }).network;
const all = new Set(), paths = new Set();
for (const r of net) {
  if ((r.t && !r.t.some(t => t === 'script' || t === 'sub_frame')) || r.x?.includes('script') || r.p === 'firstParty' || r.e) continue;
  if (r.d && !r.i) { all.add(r.d); continue; }
  const m = /^\|\|([a-z0-9.-]+)(\/[\w./%-]*)?\^?$/i.exec(r.f || '||' + r.d);
  if (m && (m[2]?.length > 1 || r.i)) paths.add(`${m[1].toLowerCase()}${m[2] || '/'} ${(r.i || []).join(',')}`.trim());
}
const hasParent = d => { for (let i = d.indexOf('.'); i > 0; i = d.indexOf('.', i + 1)) if (all.has(d.slice(i + 1))) return true; return false; };
// Most of EasyList's ad servers are throwaway names with no meaning, used by pop-ups on shady sites.
// Keep the ones named after ads, the well-known companies, and the hand-kept lists.
const hand = new Set(parseList(clean(hebrew), { maxNetwork: 1e6 }).network.map(r => r.d));
const ADS = /^ads?[.-]|adserv|adtech|admanag|adnet|advert|banner|criteo|taboola|outbrain|rubicon|openx|teads|sharethrough|yieldmo|mgid|revcontent|quantserve|scorecardresearch|zedo|undertone|connatix|primis|vidoomy|seedtag|magnite|triplelift|33across|gumgum|sovrn|smaato|inmobi|applovin|vungle|chartboost|unruly|infolinks|zergnet|dianomi|pubmatic|smartad|adform|adroll|bidswitch|casalemedia|contextweb|indexww|lijit|media\.net$|moatads|popads\.net$|serving-sys|spotx|yieldlab/;
const domains = [...all].filter(d => !hasParent(d) && (hand.has(d) || ADS.test(d))).sort();

// --- addresses that must load because sites break without them
const allowed = new Set(), noGeneric = new Set();
for (const l of [...lines(allow), ...lines(hebrew)]) {
  const m = /^@@\|\|([a-z0-9.-]+)([^$]*)(?:\$(.*))?$/i.exec(l);
  if (!m) continue;
  const host = m[1].toLowerCase(), options = (m[3] || '').split(',');
  if (options.some(o => o === 'generichide' || o === 'elemhide' || o === 'document')) { noGeneric.add(host); continue; }
  if (!domains.some(d => under(host, d))) continue;
  const from = (options.find(o => o.startsWith('domain=')) || '').slice(7).split('|').filter(d => d && d[0] !== '~');
  allowed.add(`${host}${/^\/[^*^|?]*/.exec(m[2])?.[0] || '/'} ${from.join(',')}`.trim());
}

// Rules for single sites come from the Hebrew list only: the international list names thousands of
// foreign sites, many of them improper, that nobody here visits.
// --- hiding. Simple ".class" / "#id" selectors are looked up by name; the rest are applied as they are.
const ok = s => isSafeSelector(s) && !/^(html|body)\b[^ >]*$/.test(s);
const simple = new Set(), complex = new Set(), hosts = new Set(), except = new Set();
for (const l of [...lines(generic), ...lines(hebrew)]) {
  const m = /^([^#]*)#(@?)#(.+)$/.exec(l);
  if (!m || /[~*]/.test(m[1]) || !ok(m[3].trim())) continue;
  const at = m[1].toLowerCase().split(',').filter(d => DOMAIN_RE.test(d)).join(','), sel = m[3].trim();
  if (m[1] && !at) continue;
  if (m[2]) { if (at) except.add(`${at}##${sel}`); } else if (at) hosts.add(`${at}##${sel}`);
  else (/^[.#][\w-]+$/.test(sel) ? simple : complex).add(sel);
}
for (const l of lines(exceptions)) { const m = /^([^#~*]+)#@#(.+)$/.exec(l); if (m) except.add(`${m[1]}##${m[2]}`); }

const israeli = /\.il(?:[,#]|$)|^[^#]*\b(?:google|microsoft|bing|wikipedia|github|youtube)\./;
for (const x of [...except]) if (!israeli.test(x)) except.delete(x);
for (const x of [...noGeneric]) if (!israeli.test(x)) { const l = lines(hebrew).some(h => h.includes(x)); if (!l) noGeneric.delete(x); }
for (const x of [...allowed]) if (!/\.il\b/.test(x) && x.includes(' ')) allowed.delete(x);

// No addresses of foreign sites: they say little about Israeli pages and many are improper.
const hebrewText = clean(hebrew);
for (const x of [...complex]) if (/https?:|\/\/|\.(?:com|net|org|top|xyz|online)\b/i.test(x)) complex.delete(x);
for (const x of [...paths]) if (!hebrewText.includes(x.split(' ')[0].replace(/\/$/, ''))) paths.delete(x);

const join = s => '\n' + [...s].sort().join('\n') + '\n';
const out = {
  updated: new Date().toISOString().slice(0, 10),
  domains: join(domains), paths: join(paths), allowed: join(allowed),
  simple: join(simple), complex: join(complex), hosts: join(hosts), except: join(except), noGeneric: join(noGeneric)
};
writeFileSync(new URL('../lists/wide.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
for (const [k, v] of Object.entries(out)) console.log(k, v.split('\n').length - 2, v.length);
