// Keeps a page from noticing the blocking. Pure builders, no chrome.* calls.
// A blocked ad script normally fires onerror, which is what most detectors look for. These
// rules outrank the block rules and answer with a small local stand-in file instead.
import { SETS } from './block-sets.js';
import { ID, rulesetsForMode } from './rules.js';

export const NOOP = '/surrogates/noop.js';
export const STEALTH_SCRIPT_ID = 'magen-stealth';

// Stand-ins that imitate the API the page expects. `set` = the ruleset that blocks the original.
export const APIS = [
  { set: 'minimal', f: '||googlesyndication.com/pagead/js/adsbygoogle.js', to: '/surrogates/adsbygoogle.js' },
  { set: 'minimal', f: '||googletagservices.com/tag/js/gpt.js', to: '/surrogates/gpt.js' },
  { set: 'minimal', f: '||doubleclick.net/tag/js/gpt.js', to: '/surrogates/gpt.js' },
  { set: 'balanced', f: '||google-analytics.com/analytics.js', to: '/surrogates/analytics.js' }
];

// Ad / detection scripts that specific sites serve themselves (taken from Cleaner And Helper).
export const SITES = [
  { f: '||prog.co.il/js/siropu/am/core.min.js', from: ['prog.co.il'] },
  { f: '||jdn.co.il/wp-content/plugins/jdn_ads/', from: ['jdn.co.il'] },
  { f: '||jdn.co.il/wp-content/plugins/advanced-ads', from: ['jdn.co.il'] },
  { f: '||bahazit.co.il/wp-content/plugins/advanced-ads', from: ['bahazit.co.il'] },
  { f: '||cdn.jsdelivr.net/npm/lap-core-js', from: ['hm-news.co.il'] },
  { f: '||srv.hm-news.co.il', from: ['hm-news.co.il'] }
];

// Video ads. The IMA stand-in makes players go straight to the content; the site entries drop
// custom players, and content/video.js shows the plain video instead.
export const VIDEO = [
  { f: '||imasdk.googleapis.com/js/sdkloader/ima3.js', to: '/surrogates/ima3.js' },
  { f: '||imasdk.googleapis.com/js/sdkloader/ima3_debug.js', to: '/surrogates/ima3.js' },
  { f: '||hidabroot.org/themes/HDB/assets/videojs.nuevo.gold_hidabroot.org/videojs', to: NOOP, from: ['hidabroot.org'] }
];
export const VIDEO_SCRIPT_ID = 'magen-video';
export const PREROLL_SCRIPT_ID = 'magen-preroll';

export function buildVideoRules() {
  return VIDEO.map((v, i) => ({
    id: ID.VIDEO_START + i, priority: 20,
    action: { type: 'redirect', redirect: { extensionPath: v.to } },
    condition: { urlFilter: v.f, resourceTypes: ['script'], ...(v.from ? { initiatorDomains: v.from } : {}) }
  }));
}

export function buildStealthRules(mode, offHosts = []) {
  const sets = rulesetsForMode(mode);
  const rules = [];
  let id = ID.STEALTH_START;
  const add = (priority, to, cond) => rules.push({
    id: id++, priority,
    action: { type: 'redirect', redirect: { extensionPath: to } },
    condition: { ...cond, ...(offHosts.length ? { excludedInitiatorDomains: [...new Set(offHosts)] } : {}) }
  });

  const types = ['script', 'xmlhttprequest'];
  for (const a of APIS) if (sets.includes(a.set)) add(20, a.to, { urlFilter: a.f, resourceTypes: types });
  for (const name of sets) add(10, NOOP, { requestDomains: SETS[name].domains, resourceTypes: ['script'] });
  // Detectors also fetch() a well-known ad script. Only .js, so real ad calls stay blocked.
  add(10, NOOP, { urlFilter: '.js', requestDomains: SETS.minimal.domains, resourceTypes: ['xmlhttprequest'] });
  if (mode !== 'minimal') {
    for (const s of SITES) add(10, NOOP, { urlFilter: s.f, initiatorDomains: s.from, resourceTypes: ['script'] });
  }
  return rules;
}

const isIp = h => /^[\d.]+$/.test(h);
function exclude(script, hosts) {
  if (hosts.length) script.excludeMatches = [...new Set(hosts)].map(h => (isIp(h) ? `*://${h}/*` : `*://*.${h}/*`));
  return script;
}

export function stealthScript(excludedHosts = []) {
  const s = {
    id: STEALTH_SCRIPT_ID, js: ['content/stealth.js'], matches: ['http://*/*', 'https://*/*'],
    runAt: 'document_start', world: 'MAIN', allFrames: false, persistAcrossSessions: true
  };
  return exclude(s, excludedHosts);
}

export function videoScript(excludedHosts = []) {
  return exclude({
    id: VIDEO_SCRIPT_ID, js: ['content/video.js'], matches: ['http://*/*', 'https://*/*'],
    runAt: 'document_start', allFrames: false, persistAcrossSessions: true
  }, excludedHosts);
}

export function prerollScript(excludedHosts = []) {
  return exclude({
    id: PREROLL_SCRIPT_ID, js: ['content/preroll.js'], matches: ['http://*/*', 'https://*/*'],
    runAt: 'document_start', world: 'MAIN', allFrames: true, persistAcrossSessions: true
  }, excludedHosts);
}
