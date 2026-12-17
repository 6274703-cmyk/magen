import { DEFAULTS, getStats } from '../lib/storage.js';
import { resolveLang, applyI18n, t, fmtDate } from '../lib/i18n.js';
import { normalizeHost } from '../lib/rules.js';

const $ = id => document.getElementById(id);
const send = msg => chrome.runtime.sendMessage(msg);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) el.append(kid instanceof Node ? kid : document.createTextNode(kid ?? ''));
  return el;
}

let settings, lang;

async function readSettings() {
  const { settings: saved } = await chrome.storage.local.get('settings');
  settings = { ...structuredClone(DEFAULTS), ...(saved || {}) };
  lang = resolveLang(settings.lang);
}

async function act(msg) {
  const res = await send(msg);
  await refresh();
  return res;
}

async function refresh() {
  await readSettings();
  applyI18n(lang, settings.theme);
  $('mode').value = settings.mode;
  $('lang').value = settings.lang;
  $('theme').value = settings.theme;
  $('stealth').checked = settings.stealth;
  $('video').checked = settings.video;
  $('debug').checked = settings.debug;
  $('logging').checked = settings.logging;
  const cap = settings.mode[0].toUpperCase() + settings.mode.slice(1);
  $('modeHelp').textContent = t(lang, 'mode' + cap);
  await Promise.all([renderLists(), renderWhitelist(), renderCustom(), renderLog(), renderStats()]);
}

async function renderLists() {
  const box = $('listBox');
  box.replaceChildren();
  for (const l of settings.lists) {
    const cb = h('input', { type: 'checkbox', 'aria-label': l.name });
    cb.checked = l.enabled;
    cb.addEventListener('change', () => act({ type: 'toggleList', id: l.id, enabled: cb.checked }));
    const upd = h('button', { onclick: async e => { e.target.textContent = t(lang, 'updating'); e.target.disabled = true; await act({ type: 'updateLists', id: l.id }); } }, t(lang, 'listUpdate'));
    const rm = l.builtin ? '' : h('button', { onclick: () => act({ type: 'removeList', id: l.id }) }, t(lang, 'remove'));
    const meta = [
      l.lastUpdated ? t(lang, 'lastUpdated', { date: fmtDate(l.lastUpdated, lang) }) : t(lang, 'never'),
      l.lastUpdated ? t(lang, 'rules', { n: l.count }) : '',
      l.truncated ? t(lang, 'truncated') : ''
    ].filter(Boolean).join(' · ');
    box.append(h('div', { class: 'card' },
      h('div', { class: 'top' }, cb, h('span', { class: 'name' }, l.name), upd, rm),
      h('div', { class: 'meta', dir: 'ltr' }, l.url),
      h('div', { class: 'meta' }, meta),
      l.lastError ? h('div', { class: 'meta bad' }, t(lang, 'error', { e: l.lastError })) : ''));
  }
  const { status } = await chrome.storage.local.get('status');
  const b = $('budget');
  b.textContent = status ? t(lang, 'ruleBudget', { n: status.listRules }) + (status.truncated ? ' · ' + t(lang, 'truncated') : '') : '';
  if (status?.applyError) b.textContent += ' · ' + t(lang, 'applyError', { e: status.applyError });
}

function renderWhitelist() {
  const box = $('wlBox');
  box.replaceChildren();
  if (!settings.whitelist.length) { box.append(h('span', { class: 'muted' }, t(lang, 'noItems'))); return; }
  for (const host of settings.whitelist) {
    box.append(h('span', { class: 'chip' }, h('code', {}, host),
      h('button', { 'aria-label': t(lang, 'remove'), onclick: () => act({ type: 'toggleSite', host, enabled: true }) }, '×')));
  }
}

function renderCustom() {
  const box = $('customBox');
  box.replaceChildren();
  const entries = Object.entries(settings.customSelectors);
  if (!entries.length) { box.append(h('span', { class: 'muted' }, t(lang, 'noItems'))); return; }
  for (const [host, sels] of entries) {
    box.append(h('p', { class: 'host' }, host));
    for (const selector of sels) {
      box.append(h('div', { class: 'sel' }, h('code', {}, selector),
        h('button', { onclick: () => act({ type: 'removeSelector', host, selector }) }, t(lang, 'remove'))));
    }
  }
}

async function renderLog() {
  const { log = [] } = await chrome.storage.session.get('log');
  const body = $('logRows');
  body.replaceChildren();
  if (!log.length) { body.append(h('tr', {}, h('td', { colspan: 4, class: 'muted' }, t(lang, 'noItems')))); return; }
  for (const e of log) {
    body.append(h('tr', {},
      h('td', {}, new Date(e.t).toLocaleTimeString(lang === 'he' ? 'he-IL' : 'en-GB')),
      h('td', {}, e.ty),
      h('td', { class: 'u' }, e.u),
      h('td', {}, `${e.rs}#${e.r}`)));
  }
}

async function renderStats() {
  const st = await getStats();
  $('sNet').textContent = st.network;
  $('sCos').textContent = st.cosmetic;
  $('sSince').textContent = t(lang, 'since', { date: fmtDate(st.since, lang) });
}

$('mode').addEventListener('change', e => act({ type: 'patch', patch: { mode: e.target.value } }));
$('lang').addEventListener('change', e => act({ type: 'patch', patch: { lang: e.target.value } }));
$('theme').addEventListener('change', e => act({ type: 'patch', patch: { theme: e.target.value } }));
$('stealth').addEventListener('change', e => act({ type: 'patch', patch: { stealth: e.target.checked } }));
$('video').addEventListener('change', e => act({ type: 'patch', patch: { video: e.target.checked } }));
$('debug').addEventListener('change', e => act({ type: 'patch', patch: { debug: e.target.checked } }));
$('logging').addEventListener('change', e => act({ type: 'patch', patch: { logging: e.target.checked } }));
$('updateAll').addEventListener('click', async e => { e.target.disabled = true; await act({ type: 'updateLists' }); e.target.disabled = false; });
$('addList').addEventListener('click', async () => {
  $('listError').textContent = '';
  const url = $('newUrl').value.trim();
  if (!url) return;
  const res = await send({ type: 'addList', name: $('newName').value.trim(), url });
  if (res?.ok === false) $('listError').textContent = t(lang, 'error', { e: res.error });
  else { $('newUrl').value = ''; $('newName').value = ''; }
  await refresh();
});
$('wlAdd').addEventListener('click', async () => {
  const host = normalizeHost($('wlHost').value.trim());
  if (!host) return;
  $('wlHost').value = '';
  await act({ type: 'toggleSite', host, enabled: false });
});
$('logRefresh').addEventListener('click', renderLog);
$('logClear').addEventListener('click', () => act({ type: 'clearLog' }));
$('statsReset').addEventListener('click', () => act({ type: 'resetStats' }));

refresh();
