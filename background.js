// Magen service worker.
// Owns: DNR rulesets/dynamic rules, filter-list updates, settings writes, stats and log.
import { DEFAULTS, getSettings, saveSettings, getStats } from './lib/storage.js';
import { parseList } from './lib/abp-parser.js';
import {
  ID, MAX_LIST_RULES, RULESETS, rulesetsForMode, normalizeHost, buildWhitelistRules, buildPauseRule, networkToDnr
} from './lib/rules.js';
import {
  buildStealthRules, buildVideoRules, stealthScript, videoScript, prerollScript, NOOP, STEALTH_SCRIPT_ID, VIDEO_SCRIPT_ID, PREROLL_SCRIPT_ID
} from './lib/stealth-rules.js';

const dnr = chrome.declarativeNetRequest;

// ---------- serialisation ----------
let chain = Promise.resolve();
function serial(fn) {
  const p = chain.then(fn);
  chain = p.catch(() => {});
  return p;
}
let statsChain = Promise.resolve();
function statsSerial(fn) {
  const p = statsChain.then(fn);
  statsChain = p.catch(() => {});
  return p;
}

async function mutate(fn) {
  return serial(async () => {
    const s = await getSettings();
    const out = await fn(s);
    await saveSettings(s);
    return out;
  });
}

const dbg = (...a) => { getSettings().then(s => s.debug && console.debug('[Magen]', ...a)); };

// ---------- apply settings to the browser ----------
async function applyAll() {
  const s = await getSettings();
  const now = Date.now();
  if (s.paused && s.pausedUntil && s.pausedUntil <= now) {
    s.paused = false; s.pausedUntil = 0;
    await saveSettings(s);
  }

  const enable = rulesetsForMode(s.mode);
  await dnr.updateEnabledRulesets({
    enableRulesetIds: enable,
    disableRulesetIds: RULESETS.filter(r => !enable.includes(r))
  });

  const base = [...buildWhitelistRules(s.whitelist), ...(s.paused ? [buildPauseRule()] : [])];
  const pageRules = [
    ...(s.stealth ? buildStealthRules(s.mode, s.stealthOff) : []),
    ...(s.video ? buildVideoRules() : [])
  ];

  const entries = [];
  const cosmetic = { generic: new Set(), byHost: {} };
  let hostN = 0;
  for (const l of s.lists) {
    if (!l.enabled) continue;
    const key = 'listdata:' + l.id;
    const d = (await chrome.storage.local.get(key))[key];
    if (!d) continue;
    entries.push(...(d.network || []));
    for (const sel of d.generic || []) if (cosmetic.generic.size < 1500) cosmetic.generic.add(sel);
    for (const [h, sels] of Object.entries(d.byHost || {})) {
      for (const sel of sels) {
        if (hostN >= 8000) break;
        (cosmetic.byHost[h] ||= []).push(sel);
        hostN++;
      }
    }
  }

  const { rules: listRules, truncated } = networkToDnr(
    entries, ID.LIST_START, MAX_LIST_RULES, s.stealth ? { path: NOOP, exclude: s.stealthOff } : null
  );
  const status = { at: now, listRules: listRules.length, truncated, applyError: '' };
  try {
    await setDynamicRules([...base, ...pageRules, ...listRules]);
  } catch (e) {
    status.applyError = String(e.message || e);
    status.listRules = 0;
    await setDynamicRules([...base, ...pageRules]); // keep whitelist/pause working even if a list rule is rejected
  }

  try { await syncScripts(s); }
  catch (e) { status.applyError ||= String(e.message || e); }

  await chrome.storage.local.set({
    status,
    cosmeticCache: { generic: [...cosmetic.generic], byHost: cosmetic.byHost }
  });

  if (s.paused && s.pausedUntil) chrome.alarms.create('magen-resume', { when: s.pausedUntil });
  else chrome.alarms.clear('magen-resume');
  dbg('applied', { mode: s.mode, whitelist: s.whitelist.length, listRules: status.listRules });
  return { ok: true, status };
}

// Page scripts that depend on settings. Registered dynamically so that they never run on
// allowed sites or while paused.
async function syncScripts(s) {
  const ids = [STEALTH_SCRIPT_ID, VIDEO_SCRIPT_ID, PREROLL_SCRIPT_ID];
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids });
  if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: existing.map(x => x.id) });
  if (s.paused) return;
  const scripts = [];
  if (s.stealth) scripts.push(stealthScript([...s.whitelist, ...s.stealthOff]));
  if (s.video) scripts.push(videoScript(s.whitelist), prerollScript(s.whitelist));
  if (scripts.length) await chrome.scripting.registerContentScripts(scripts);
}

async function setDynamicRules(addRules) {
  const existing = await dnr.getDynamicRules();
  await dnr.updateDynamicRules({ removeRuleIds: existing.map(r => r.id), addRules });
}

// ---------- filter lists ----------
async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-cache', credentials: 'omit' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    if (text.length > 40_000_000) throw new Error('list too large');
    return text;
  } finally { clearTimeout(timer); }
}

// Fetch + parse happen outside the serial queue; only the commit is serialised.
// On any failure the previous parsed version stays in place.
async function updateLists(ids) {
  const s = await getSettings();
  const targets = s.lists.filter(l => (ids ? ids.includes(l.id) : l.enabled));
  const results = {};
  for (const l of targets) {
    try {
      const text = await fetchText(l.url);
      const p = parseList(text);
      if (!p.network.length && !p.generic.length && !Object.keys(p.byHost).length) {
        throw new Error('no supported rules found');
      }
      await chrome.storage.local.set({
        ['listdata:' + l.id]: { network: p.network, generic: p.generic, byHost: p.byHost, parsedAt: Date.now() }
      });
      results[l.id] = { ok: true, count: p.stats.network, truncated: p.stats.truncated };
    } catch (e) {
      results[l.id] = { ok: false, error: e.name === 'AbortError' ? 'timeout' : String(e.message || e) };
    }
  }
  await mutate(s2 => {
    for (const l of s2.lists) {
      const r = results[l.id];
      if (!r) continue;
      if (r.ok) { l.lastUpdated = Date.now(); l.lastError = ''; l.count = r.count; l.truncated = r.truncated; }
      else l.lastError = r.error;
    }
  });
  await serial(applyAll);
  return results;
}

// ---------- stats / log ----------
let logBuf = [], logTimer = null;

function safeUrl(u) {
  try { const x = new URL(u); return (x.origin + x.pathname).slice(0, 200); } catch { return ''; }
}
function safeOrigin(u) {
  try { return new URL(u).origin; } catch { return ''; }
}

async function flushLog() {
  logTimer = null;
  const batch = logBuf; logBuf = [];
  if (!batch.length) return;
  const s = await getSettings();
  await statsSerial(async () => {
    const st = await getStats();
    st.network += batch.length;
    await chrome.storage.local.set({ stats: st });
    if (s.logging) {
      const { log = [] } = await chrome.storage.session.get('log');
      await chrome.storage.session.set({ log: [...batch.reverse(), ...log].slice(0, 300) });
    }
  });
}

// Only fires for unpacked ("Load unpacked") installs - exactly what this project targets.
dnr.onRuleMatchedDebug?.addListener(info => {
  const { rule, request } = info;
  if (rule.rulesetId === '_dynamic' && rule.ruleId < ID.STEALTH_START) return; // allow-rules
  logBuf.push({
    t: Date.now(), u: safeUrl(request.url), ty: request.type,
    rs: rule.rulesetId, r: rule.ruleId, tab: request.tabId, i: safeOrigin(request.initiator)
  });
  if (!logTimer) logTimer = setTimeout(flushLog, 1000);
});

async function addCosmetic(n, tabId) {
  if (!n || n < 0) return;
  await statsSerial(async () => {
    const st = await getStats();
    st.cosmetic += n;
    await chrome.storage.local.set({ stats: st });
  });
  if (tabId != null && tabId >= 0) {
    const key = 'cos:' + tabId;
    const cur = (await chrome.storage.session.get(key))[key] || 0;
    await chrome.storage.session.set({ [key]: cur + n });
  }
}

// ---------- message API ----------
const MODES = ['minimal', 'balanced', 'aggressive'];
const HOST_RE = /^[a-z0-9.-]+$/;

function fromExtensionPage(sender) {
  // The settings page opens in a tab, so sender.tab is set for it too; the browser-supplied URL decides.
  return typeof sender.url === 'string' && sender.url.startsWith(chrome.runtime.getURL(''));
}

async function handle(msg, sender) {
  if (sender.id !== chrome.runtime.id) throw new Error('forbidden');
  const contentOk = ['cosmetic', 'addSelector', 'css'];
  if (!contentOk.includes(msg?.type) && !fromExtensionPage(sender)) throw new Error('forbidden');

  switch (msg.type) {
    case 'apply':
      return serial(applyAll);

    case 'patch': {
      const p = msg.patch || {};
      await mutate(s => {
        if (MODES.includes(p.mode)) s.mode = p.mode;
        if (['auto', 'he', 'en'].includes(p.lang)) s.lang = p.lang;
        if (['auto', 'light', 'dark'].includes(p.theme)) s.theme = p.theme;
        if (typeof p.stealth === 'boolean') s.stealth = p.stealth;
        if (typeof p.video === 'boolean') s.video = p.video;
        if (typeof p.debug === 'boolean') s.debug = p.debug;
        if (typeof p.logging === 'boolean') s.logging = p.logging;
      });
      return serial(applyAll);
    }

    case 'toggleSite': {
      const host = normalizeHost(msg.host);
      if (!host || !HOST_RE.test(host)) throw new Error('bad host');
      await mutate(s => {
        const covers = e => host === e || host.endsWith('.' + e);
        if (msg.enabled) s.whitelist = s.whitelist.filter(e => !covers(e));
        else if (!s.whitelist.includes(host)) s.whitelist.push(host);
        s.whitelist = s.whitelist.slice(0, 900);
      });
      return serial(applyAll);
    }

    case 'toggleStealth': {
      const host = normalizeHost(msg.host);
      if (!host || !HOST_RE.test(host)) throw new Error('bad host');
      await mutate(s => {
        const covers = e => host === e || host.endsWith('.' + e);
        if (msg.enabled) s.stealthOff = s.stealthOff.filter(e => !covers(e));
        else if (!s.stealthOff.some(covers)) s.stealthOff.push(host);
        s.stealthOff = s.stealthOff.slice(0, 900);
      });
      return serial(applyAll);
    }

    case 'pause': {
      await mutate(s => {
        if (msg.minutes === 0) { s.paused = false; s.pausedUntil = 0; }
        else { s.paused = true; s.pausedUntil = msg.minutes ? Date.now() + Number(msg.minutes) * 60000 : 0; }
      });
      return serial(applyAll);
    }

    case 'addList': {
      let u;
      try { u = new URL(msg.url); } catch { throw new Error('bad url'); }
      if (u.protocol !== 'https:') throw new Error('https only');
      const id = 'u' + Date.now().toString(36);
      await mutate(s => {
        s.lists.push({
          id, name: String(msg.name || u.hostname).slice(0, 80), url: u.href,
          enabled: true, builtin: false, lastUpdated: 0, lastError: '', count: 0, truncated: false
        });
      });
      return updateLists([id]);
    }

    case 'toggleList': {
      let needsData = false;
      await mutate(s => {
        const l = s.lists.find(x => x.id === msg.id);
        if (l) { l.enabled = !!msg.enabled; needsData = l.enabled && !l.lastUpdated; }
      });
      return needsData ? updateLists([msg.id]) : serial(applyAll);
    }

    case 'removeList': {
      await mutate(s => { s.lists = s.lists.filter(l => l.id !== msg.id || l.builtin); });
      await chrome.storage.local.remove('listdata:' + msg.id);
      return serial(applyAll);
    }

    case 'updateLists':
      return updateLists(msg.id ? [msg.id] : null);

    case 'cosmetic':
      await addCosmetic(Number(msg.n) || 0, sender.tab?.id);
      return { ok: true };

    case 'css': {
      const target = { tabId: sender.tab.id, documentIds: [sender.documentId] };
      if (msg.add) await chrome.scripting.insertCSS({ target, css: msg.add, origin: 'USER' });
      if (msg.remove) await chrome.scripting.removeCSS({ target, css: msg.remove, origin: 'USER' });
      return { ok: true };
    }

    case 'addSelector': {
      const host = normalizeHost(msg.host);
      const selector = String(msg.selector || '').trim();
      if (!host || !HOST_RE.test(host) || !selector || selector.length > 500 || /[{};]/.test(selector)) {
        throw new Error('invalid');
      }
      await mutate(s => {
        const list = (s.customSelectors[host] ||= []);
        if (!list.includes(selector)) list.push(selector);
        s.lastCustom = { host, selector };
      });
      return { ok: true };
    }

    case 'removeSelector':
      await mutate(s => {
        const list = s.customSelectors[msg.host] || [];
        s.customSelectors[msg.host] = list.filter(x => x !== msg.selector);
        if (!s.customSelectors[msg.host].length) delete s.customSelectors[msg.host];
        if (s.lastCustom?.host === msg.host && s.lastCustom?.selector === msg.selector) s.lastCustom = null;
      });
      return { ok: true };

    case 'undoLast':
      await mutate(s => {
        const lc = s.lastCustom;
        if (!lc) return;
        const list = (s.customSelectors[lc.host] || []).filter(x => x !== lc.selector);
        if (list.length) s.customSelectors[lc.host] = list; else delete s.customSelectors[lc.host];
        s.lastCustom = null;
      });
      return { ok: true };

    case 'resetStats':
      await statsSerial(() => chrome.storage.local.set({ stats: { network: 0, cosmetic: 0, since: Date.now() } }));
      return { ok: true };

    case 'clearLog':
      await chrome.storage.session.remove('log');
      return { ok: true };

    default:
      throw new Error('unknown message');
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handle(msg, sender).then(sendResponse, e => sendResponse({ ok: false, error: String(e.message || e) }));
  return true;
});

// ---------- lifecycle ----------
function ensureAlarms() {
  chrome.alarms.get('magen-update', a => {
    if (!a) chrome.alarms.create('magen-update', { periodInMinutes: 1440, delayInMinutes: 60 });
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  await serial(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    if (!settings) await saveSettings(structuredClone(DEFAULTS));
  });
  await dnr.setExtensionActionOptions({ displayActionCountAsBadgeText: true });
  ensureAlarms();
  await serial(applyAll);
  updateLists(null).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarms();
  dnr.setExtensionActionOptions({ displayActionCountAsBadgeText: true });
  serial(applyAll);
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'magen-update') updateLists(null).catch(() => {});
  if (alarm.name === 'magen-resume') {
    mutate(s => { s.paused = false; s.pausedUntil = 0; }).then(() => serial(applyAll));
  }
});

chrome.tabs.onRemoved.addListener(tabId => chrome.storage.session.remove('cos:' + tabId));
