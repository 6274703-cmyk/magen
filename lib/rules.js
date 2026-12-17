// Pure helpers that build declarativeNetRequest rules. No chrome.* calls here,
// so everything is unit-testable in Node.

export const ID = { PAUSE: 1, WHITELIST: 10, STEALTH_START: 100, VIDEO_START: 500, LIST_START: 1000 };
export const MAX_LIST_RULES = 25000;          // dynamic rule budget for filter lists
const DOMAINS_PER_RULE = 1000;
const MAX_STAND_INS = 2000;                   // Chrome caps redirect rules separately (5000)

export const RULESETS = ['minimal', 'balanced', 'aggressive'];

export function rulesetsForMode(mode) {
  if (mode === 'minimal') return ['minimal'];
  if (mode === 'aggressive') return ['minimal', 'balanced', 'aggressive'];
  return ['minimal', 'balanced'];
}

export function normalizeHost(input) {
  if (!input || typeof input !== 'string') return '';
  try {
    const url = new URL(input.includes('://') ? input : 'https://' + input);
    return url.hostname.replace(/^www\./, '').toLowerCase();
  } catch { return ''; }
}

// entry "example.com" covers example.com and any subdomain
export function hostMatches(host, entries) {
  return (entries || []).some(e => host === e || host.endsWith('.' + e));
}

export function buildWhitelistRules(hosts) {
  if (!hosts || !hosts.length) return [];
  return [{
    id: ID.WHITELIST, priority: 1000,
    action: { type: 'allowAllRequests' },
    condition: { requestDomains: [...new Set(hosts)], resourceTypes: ['main_frame', 'sub_frame'] }
  }];
}

// Pausing = one rule that allows every frame tree (needs a page reload to take effect).
export function buildPauseRule() {
  return {
    id: ID.PAUSE, priority: 1001,
    action: { type: 'allowAllRequests' },
    condition: { urlFilter: '|http', resourceTypes: ['main_frame', 'sub_frame'] }
  };
}

function condition(base, o) {
  const c = { ...base };
  if (o.t) c.resourceTypes = o.t;
  else if (o.x) c.excludedResourceTypes = o.x;
  if (o.p) c.domainType = o.p;
  if (o.i) c.initiatorDomains = o.i;
  if (o.e) c.excludedInitiatorDomains = o.e;
  if (o.c && c.urlFilter) c.isUrlFilterCaseSensitive = true;
  return c;
}

// entries: output of parseList().network. Pure-domain rules with identical options
// are merged into a few rules with big requestDomains arrays.
// With `standIn` ({ path, exclude }) blocked scripts from domain rules are answered with an
// empty stand-in file, so the page gets onload instead of onerror.
export function networkToDnr(entries, startId = ID.LIST_START, maxRules = MAX_LIST_RULES, standIn = null) {
  const rules = [];
  let id = startId, truncated = false, redirects = 0;
  const groups = new Map();
  const singles = [];

  for (const e of entries) {
    if (e.d) {
      const { d, ...opts } = e;
      const k = JSON.stringify(opts);
      if (!groups.has(k)) groups.set(k, { opts, domains: new Set() });
      groups.get(k).domains.add(d);
    } else singles.push(e);
  }

  for (const { opts, domains } of groups.values()) {
    const all = [...domains];
    for (let i = 0; i < all.length; i += DOMAINS_PER_RULE) {
      if (rules.length >= maxRules) { truncated = true; break; }
      rules.push({
        id: id++, priority: 1, action: { type: 'block' },
        condition: condition({ requestDomains: all.slice(i, i + DOMAINS_PER_RULE) }, opts)
      });
      const coversScripts = opts.t ? opts.t.includes('script') : !opts.x?.includes('script');
      if (standIn && coversScripts && redirects < MAX_STAND_INS && rules.length < maxRules) {
        redirects++;
        const exclude = [...new Set([...(opts.e || []), ...standIn.exclude])];
        rules.push({
          id: id++, priority: 2, action: { type: 'redirect', redirect: { extensionPath: standIn.path } },
          condition: condition(
            { requestDomains: all.slice(i, i + DOMAINS_PER_RULE) },
            { ...opts, x: undefined, t: ['script'], e: exclude.length ? exclude : undefined }
          )
        });
      }
    }
  }
  for (const e of singles) {
    if (rules.length >= maxRules) { truncated = true; break; }
    const { f, ...opts } = e;
    rules.push({ id: id++, priority: 1, action: { type: 'block' }, condition: condition({ urlFilter: f }, opts) });
  }
  return { rules, truncated };
}
