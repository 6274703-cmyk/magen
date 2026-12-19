// Run: node tests/run.mjs   (no dependencies)
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { parseList, isSafeSelector } from '../lib/abp-parser.js';
import {
  ID, rulesetsForMode, normalizeHost, hostMatches, buildWhitelistRules, buildPauseRule, networkToDnr
} from '../lib/rules.js';

import { buildUserscript } from '../tools/build-userscript.mjs';
import { buildStealthRules, buildVideoRules, stealthScript } from '../lib/stealth-rules.js';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ', name); }
  catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1; }
}

console.log('parser');
test('hosts lines become domain rules', () => {
  const r = parseList('# c\n127.0.0.1 localhost\n0.0.0.0 ads.example.com\n0.0.0.0 ads.example.com\n');
  assert.deepEqual(r.network, [{ d: 'ads.example.com' }]);
});
test('||domain^ with options', () => {
  const r = parseList('||tracker.net^$third-party,script,domain=a.com|~b.com');
  assert.deepEqual(r.network, [{ p: 'thirdParty', t: ['script'], i: ['a.com'], e: ['b.com'], d: 'tracker.net' }]);
});
test('path rules keep urlFilter', () => {
  const r = parseList('||example.com/ads/*.js$script');
  assert.deepEqual(r.network, [{ t: ['script'], f: '||example.com/ads/*.js' }]);
});
test('exceptions, regex, unsupported options, plain patterns are skipped', () => {
  const r = parseList('@@||ok.com^\n/ads\\d+/\n||a.com^$redirect=noop.js\n||b.com^$csp=x\n/banner.\n');
  assert.equal(r.network.length, 0);
  assert.equal(r.stats.skipped, 5);
});
test('cosmetic: generic and per-site, procedural skipped', () => {
  const r = parseList('##.ad-box\nsite.com##div[id^="ad"]\nsite.com#@#.ad-box\n##.x:has-text(Ad)\n~site.com##.neg');
  assert.deepEqual(r.generic, ['.ad-box']);
  assert.deepEqual(r.byHost, { 'site.com': ['div[id^="ad"]'] });
});
test('selector safety', () => {
  assert.equal(isSafeSelector('.a{color:red}'), false);
  assert.equal(isSafeSelector('.a /* x */'), false);
  assert.equal(isSafeSelector('div[id^="advads"]'), true);
});
test('limits truncate and flag', () => {
  const r = parseList('0.0.0.0 a.com\n0.0.0.0 b.com\n0.0.0.0 c.com', { maxNetwork: 2 });
  assert.equal(r.network.length, 2);
  assert.equal(r.stats.truncated, true);
});

console.log('rules');
test('domain rules merge per option signature', () => {
  const entries = [{ d: 'a.com' }, { d: 'b.com' }, { d: 'c.com', p: 'thirdParty' }, { f: '||x.com/ads' }];
  const { rules } = networkToDnr(entries, 1000, 100);
  assert.equal(rules.length, 3);
  assert.deepEqual(rules[0].condition.requestDomains, ['a.com', 'b.com']);
  assert.equal(rules[1].condition.domainType, 'thirdParty');
  assert.equal(rules[2].condition.urlFilter, '||x.com/ads');
  assert.deepEqual(rules.map(r => r.id), [1000, 1001, 1002]);
});
test('rule budget is enforced', () => {
  const entries = Array.from({ length: 10 }, (_, i) => ({ f: `||x${i}.com/a` }));
  const r = networkToDnr(entries, 1000, 4);
  assert.equal(r.rules.length, 4);
  assert.equal(r.truncated, true);
});
test('modes map to rulesets', () => {
  assert.deepEqual(rulesetsForMode('minimal'), ['minimal']);
  assert.deepEqual(rulesetsForMode('balanced'), ['minimal', 'balanced']);
  assert.deepEqual(rulesetsForMode('aggressive'), ['minimal', 'balanced', 'aggressive']);
  assert.deepEqual(rulesetsForMode('garbage'), ['minimal', 'balanced']);
});
test('whitelist and pause rules', () => {
  assert.deepEqual(buildWhitelistRules([]), []);
  const [w] = buildWhitelistRules(['a.com', 'a.com', 'b.org']);
  assert.equal(w.action.type, 'allowAllRequests');
  assert.deepEqual(w.condition.requestDomains, ['a.com', 'b.org']);
  assert.ok(w.priority > 1 && buildPauseRule().priority > w.priority);
  assert.ok(buildPauseRule().id < ID.LIST_START && w.id < ID.LIST_START);
});
test('host helpers', () => {
  assert.equal(normalizeHost('https://www.Example.com/path?q=1'), 'example.com');
  assert.equal(normalizeHost('sub.example.com'), 'sub.example.com');
  assert.equal(normalizeHost('not a url %%'), '');
  assert.ok(hostMatches('blog.example.com', ['example.com']));
  assert.ok(!hostMatches('notexample.com', ['example.com']));
});

console.log('stealth');
test('stand-ins outrank blocks but not the whitelist, and the files exist', () => {
  const rules = buildStealthRules('aggressive');
  for (const r of rules) {
    assert.ok(r.priority > 2 && r.priority < buildWhitelistRules(['a.com'])[0].priority);
    assert.ok(r.id >= ID.STEALTH_START && r.id < ID.LIST_START);
    assert.ok(existsSync(new URL('.' + r.action.redirect.extensionPath, root)), r.action.redirect.extensionPath);
  }
  assert.equal(new Set(rules.map(r => r.id)).size, rules.length);
});
test('video rules are valid and separate from stealth ids', () => {
  for (const r of buildVideoRules()) {
    assert.ok(r.id >= ID.VIDEO_START && r.id < ID.LIST_START);
    assert.ok(existsSync(new URL('.' + r.action.redirect.extensionPath, root)));
  }
  assert.ok(buildStealthRules('aggressive').every(r => r.id < ID.VIDEO_START));
});
test('magen.user.js is up to date (node tools/build-userscript.mjs)', () => {
  assert.equal(read('magen.user.js').replace(/\r\n/g, '\n'), buildUserscript());
  new Function(buildUserscript()); // must at least parse
});
test('wide lists are sorted and whole', () => {
  const w = JSON.parse(read('lists/wide.json'));
  for (const k of ['domains', 'simple', 'noGeneric']) {
    const l = w[k].split('\n').slice(1, -1);
    assert.ok(l.length > 100, k); assert.deepEqual(l, [...l].sort(), k);
  }
  for (const d of ['google.com', 'gstatic.com', 'cloudflare.com', 'jsdelivr.net', 'facebook.com', 'youtube.com', 'co.il', 'com'])
    assert.ok(!w.domains.includes(`\n${d}\n`), d);
});
test('stand-ins only cover what the mode blocks', () => {
  const filters = buildStealthRules('minimal').map(r => r.condition.urlFilter);
  assert.ok(!filters.some(f => f?.includes('google-analytics')));
});
test('per-site off reaches every rule and the page script', () => {
  for (const r of buildStealthRules('balanced', ['x.com'])) assert.deepEqual(r.condition.excludedInitiatorDomains, ['x.com']);
  assert.deepEqual(stealthScript(['x.com', '10.0.0.1']).excludeMatches, ['*://*.x.com/*', '*://10.0.0.1/*']);
  assert.equal(stealthScript().excludeMatches, undefined);
});
test('list domains get a script stand-in, respecting their options', () => {
  const standIn = { path: '/surrogates/noop.js', exclude: ['off.com'] };
  const { rules } = networkToDnr([{ d: 'a.com', e: ['b.com'] }, { d: 'img.com', t: ['image'] }], 1000, 100, standIn);
  assert.deepEqual(rules.map(r => r.action.type), ['block', 'redirect', 'block']);
  assert.deepEqual(rules[1].condition.excludedInitiatorDomains, ['b.com', 'off.com']);
  assert.deepEqual(rules[1].condition.resourceTypes, ['script']);
});

console.log('static rulesets');
const DOMAIN = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/;
for (const name of ['minimal', 'balanced', 'aggressive']) {
  test(`${name}.json is valid`, () => {
    const rules = JSON.parse(read(`rules/${name}.json`));
    const ids = new Set();
    for (const r of rules) {
      assert.ok(Number.isInteger(r.id) && !ids.has(r.id), 'unique integer id');
      ids.add(r.id);
      assert.equal(r.action.type, 'block');
      const c = r.condition;
      assert.ok(c.urlFilter || c.requestDomains, 'needs urlFilter or requestDomains');
      for (const d of c.requestDomains || []) assert.match(d, DOMAIN);
      if (c.urlFilter) assert.match(c.urlFilter, /^[\x21-\x7e]+$/);
      assert.ok(!(c.resourceTypes || []).includes('main_frame'), 'never block navigations');
    }
  });
}

console.log('manifest');
test('manifest references existing files', () => {
  const m = JSON.parse(read('manifest.json'));
  const files = [
    m.background.service_worker, m.action.default_popup, m.options_ui.page,
    ...Object.values(m.icons), ...m.content_scripts.flatMap(c => c.js),
    ...m.declarative_net_request.rule_resources.map(r => r.path)
  ];
  for (const f of files) assert.ok(existsSync(new URL(f, root)), `missing ${f}`);
  assert.equal(m.manifest_version, 3);
});
test('no remote code or inline handlers in extension pages', () => {
  for (const f of ['popup/popup.html', 'options/options.html']) {
    const html = read(f);
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), `${f}: inline script`);
    assert.ok(!/\son\w+=/.test(html), `${f}: inline handler`);
    assert.ok(!/https?:\/\//.test(html), `${f}: remote reference`);
  }
});
test('every data-i18n key exists in both languages', async () => {
  const src = read('lib/i18n.js');
  const keys = new Set();
  for (const f of ['popup/popup.html', 'options/options.html'])
    for (const m of read(f).matchAll(/data-i18n(?:-placeholder|-title)?="([^"]+)"/g)) keys.add(m[1]);
  const { STRINGS } = await import('../lib/i18n.js');
  for (const k of keys) for (const l of ['he', 'en']) assert.ok(STRINGS[l][k], `${l}.${k}`);
  assert.deepEqual(Object.keys(STRINGS.he).sort(), Object.keys(STRINGS.en).sort());
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
