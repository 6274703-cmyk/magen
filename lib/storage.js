// Settings schema + helpers shared by the service worker and extension pages.

export const DEFAULT_LISTS = [
  {
    id: 'plowe',
    name: 'Peter Lowe’s Ad and tracking server list',
    url: 'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext',
    enabled: true, builtin: true, lastUpdated: 0, lastError: '', count: 0, truncated: false
  },
  {
    id: 'easylist',
    name: 'EasyList',
    url: 'https://easylist.to/easylist/easylist.txt',
    enabled: false, builtin: true, lastUpdated: 0, lastError: '', count: 0, truncated: false
  },
  {
    id: 'easyprivacy',
    name: 'EasyPrivacy',
    url: 'https://easylist.to/easylist/easyprivacy.txt',
    enabled: false, builtin: true, lastUpdated: 0, lastError: '', count: 0, truncated: false
  }
];

export const DEFAULTS = {
  mode: 'balanced',            // minimal | balanced | aggressive
  paused: false,
  pausedUntil: 0,              // 0 = until resumed
  whitelist: [],               // hosts (covers subdomains)
  stealth: true,               // hide the blocking from the page (stand-ins, bait exemption)
  stealthOff: [],              // hosts where stealth is off (covers subdomains)
  video: true,                 // skip video ads
  customSelectors: {},         // host -> [css selectors] (element picker)
  lastCustom: null,            // { host, selector } for "undo last rule"
  lists: DEFAULT_LISTS,
  lang: 'auto',                // auto | he | en
  theme: 'auto',               // auto | light | dark
  debug: false,
  logging: true
};

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...structuredClone(DEFAULTS), ...(settings || {}) };
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
}

export async function getStats() {
  const { stats } = await chrome.storage.local.get('stats');
  return { network: 0, cosmetic: 0, since: Date.now(), ...(stats || {}) };
}
