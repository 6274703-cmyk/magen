import { DEFAULTS, getStats } from '../lib/storage.js';
import { resolveLang, applyI18n, t, fmtDate } from '../lib/i18n.js';
import { normalizeHost, hostMatches, ID } from '../lib/rules.js';

const $ = id => document.getElementById(id);
const send = msg => chrome.runtime.sendMessage(msg);

let tab = null, host = '', supported = false, settings = null, lang = 'en';

async function load() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { settings: saved } = await chrome.storage.local.get('settings');
  settings = { ...structuredClone(DEFAULTS), ...(saved || {}) };
  lang = resolveLang(settings.lang);
  supported = !!tab?.url && /^https?:/i.test(tab.url);
  host = supported ? normalizeHost(tab.url) : '';
  applyI18n(lang, settings.theme);
  await render();
}

async function render() {
  const whitelisted = supported && hostMatches(host, settings.whitelist);
  const on = supported && !whitelisted;

  $('site').textContent = supported ? host : (tab?.url ? new URL(tab.url).protocol : '');
  $('siteState').textContent = !supported ? t(lang, 'siteNA') : on ? t(lang, 'siteOn') : t(lang, 'siteOff');
  const toggle = $('siteToggle');
  toggle.disabled = !supported;
  toggle.setAttribute('aria-pressed', String(on));
  $('shieldLabel').textContent = on ? t(lang, 'siteOn') : supported ? t(lang, 'siteOff') : t(lang, 'siteNA');
  $('shieldHint').textContent = !supported ? '' : on ? t(lang, 'hintOn') : t(lang, 'hintOff');
  $('shieldTick').style.display = on ? '' : 'none';

  const paused = settings.paused && (!settings.pausedUntil || settings.pausedUntil > Date.now());
  $('banner').hidden = !paused;
  $('pauseRow').hidden = paused;
  $('pausedUntil').textContent = paused && settings.pausedUntil
    ? t(lang, 'pausedUntil', { time: new Date(settings.pausedUntil).toLocaleTimeString(lang === 'he' ? 'he-IL' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) })
    : '';

  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === settings.mode)));
  const cap = settings.mode.charAt(0).toUpperCase() + settings.mode.slice(1);
  $('modeDesc').textContent = t(lang, 'mode' + cap);

  const stealthOn = on && settings.stealth && !hostMatches(host, settings.stealthOff);
  $('stealth').disabled = !on || !settings.stealth;
  $('stealth').setAttribute('aria-pressed', String(stealthOn));
  $('stealth').textContent = t(lang, stealthOn ? 'stealthOn' : 'stealthOff');

  $('undo').disabled = !settings.lastCustom;
  $('pick').disabled = !supported;

  // per-page numbers
  let req = 0, hidden = 0;
  if (supported && tab?.id != null) {
    try {
      const { rulesMatchedInfo = [] } = await chrome.declarativeNetRequest.getMatchedRules({ tabId: tab.id });
      req = rulesMatchedInfo.filter(r => !(r.rule.rulesetId === '_dynamic' && r.rule.ruleId < ID.STEALTH_START)).length;
    } catch { /* quota or missing feedback permission: show 0 */ }
    const key = 'cos:' + tab.id;
    hidden = (await chrome.storage.session.get(key))[key] || 0;
  }
  $('statReq').textContent = req;
  $('statHidden').textContent = hidden;

  const st = await getStats();
  $('total').textContent = `${st.network + st.cosmetic} · ${t(lang, 'totalLabel', { date: fmtDate(st.since, lang) })}`;
}

async function change(msg, reload = true) {
  const res = await send(msg);
  if (res?.ok === false) console.warn('Magen:', res.error);
  const { settings: saved } = await chrome.storage.local.get('settings');
  settings = { ...structuredClone(DEFAULTS), ...(saved || {}) };
  if (reload && tab?.id != null && supported) await chrome.tabs.reload(tab.id);
  await render();
  if (reload) setTimeout(render, 2500);
}

$('siteToggle').addEventListener('click', () => {
  const currentlyOn = supported && !hostMatches(host, settings.whitelist);
  change({ type: 'toggleSite', host, enabled: !currentlyOn });
});
document.querySelectorAll('[data-mode]').forEach(b =>
  b.addEventListener('click', () => change({ type: 'patch', patch: { mode: b.dataset.mode } })));
document.querySelectorAll('[data-min]').forEach(b =>
  b.addEventListener('click', () => {
    const m = Number(b.dataset.min);
    change({ type: 'pause', minutes: m < 0 ? null : m });
  }));
$('resume').addEventListener('click', () => change({ type: 'pause', minutes: 0 }));
$('stealth').addEventListener('click', () =>
  change({ type: 'toggleStealth', host, enabled: hostMatches(host, settings.stealthOff) }));
$('undo').addEventListener('click', () => change({ type: 'undoLast' }));
$('pick').addEventListener('click', async () => {
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/picker.js'] });
  window.close();
});
$('openSettings').addEventListener('click', () => chrome.runtime.openOptionsPage());

load();
