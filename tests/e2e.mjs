// Run: npm i --no-save playwright && npx playwright install chromium && node tests/e2e.mjs [extension dir]
// Loads the real extension in Chromium and runs common detection methods against it.
// Every hostname resolves to a local server, so nothing leaves this machine.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const ext = resolve(process.argv[2] || new URL('..', import.meta.url).pathname);
const PAGE = `<!doctype html><body>
<ins class="adsbygoogle" id="slot"></ins>
<div class="real-ad" id="realAd" style="height:90px">ad</div>
<div id="gptSlot"></div>
<script>
  window.r = {};
  const load = (name, src) => new Promise(ok => {
    const s = document.createElement('script'); s.src = src;
    s.onload = () => { r[name] = 'load'; ok(); }; s.onerror = () => { r[name] = 'error'; ok(); };
    document.head.append(s);
  });
  const bait = (cls, style) => {
    const d = document.createElement('div'); d.className = cls; d.style.cssText = style; d.innerHTML = '&nbsp;';
    document.body.append(d); const bad = d.offsetHeight === 0 || getComputedStyle(d).display === 'none'; d.remove();
    return bad ? 'hidden' : 'visible';
  };
  r.canRunAds = typeof window.canRunAds;
  r.fab = typeof window.fuckAdBlock === 'undefined' ? 'missing' : 'present';
  window.googletag = { cmd: [() => {
    googletag.pubads().setTargeting('a', 'b').enableSingleRequest;
    googletag.pubads().addEventListener('slotRenderEnded', e => { r.slotRenderEnded = e.isEmpty; });
    googletag.defineSlot('/1/x', [300, 250], 'gptSlot').addService(googletag.pubads()).setTargeting('k', 'v');
    googletag.enableServices(); googletag.display('gptSlot');
  }] };
  window.run = async () => {
    await load('adsense', 'http://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js');
    await load('gpt', 'http://securepubads.g.doubleclick.net/tag/js/gpt.js');
    await load('otherAd', 'http://cdn.adnxs.com/x.js');
    await load('listAd', 'http://ads.fromlist.com/x.js');
    await load('clean', 'http://cdn.clean.com/lib.js');
    r.sheets = document.adoptedStyleSheets.length;
    r.adsLoaded = !!window.adsbygoogle?.loaded;
    r.slotStatus = document.getElementById('slot').dataset.adsbygoogleStatus || '';
    r.fetchGet = await fetch('http://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', { mode: 'no-cors' }).then(() => 'ok', () => 'failed');
    r.fetchHead = await fetch('http://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', { method: 'HEAD', mode: 'no-cors' }).then(() => 'ok', () => 'failed');
    r.baitOffscreen = bait('ad-banner', 'width:1px!important;height:1px!important;position:absolute!important;left:-10000px!important;top:-1000px!important');
    r.baitClass = bait('adsbox', '');
    r.realAd = getComputedStyle(document.getElementById('realAd')).display;
    await new Promise(ok => setTimeout(ok, 200));
    return r;
  };
</script>`;

const hits = [];
const server = createServer((q, s) => {
  hits.push(q.headers.host + q.url);
  if (q.url.endsWith('.js')) { s.setHeader('content-type', 'text/javascript'); return s.end('window.reached = (window.reached || 0) + 1;'); }
  s.setHeader('content-type', 'text/html');
  if (q.url.startsWith('/csp')) s.setHeader('content-security-policy', "script-src 'unsafe-inline' http://*.googlesyndication.com http://*.doubleclick.net http://*.adnxs.com http://*.fromlist.com http://*.clean.com");
  s.end(PAGE);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;
const profile = mkdtempSync(join(tmpdir(), 'magen-'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, executablePath: process.env.CHROME_PATH || undefined,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server', '--no-sandbox',
    `--host-resolver-rules=MAP * 127.0.0.1:${port}`, '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable']
});
let failed = 0;
const check = (name, fn) => { try { fn(); console.log('  ok  ', name); } catch (e) { failed++; console.error('  FAIL', name, '\n      ', e.message); } };
try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  const ui = await ctx.newPage();
  await ui.goto(`chrome-extension://${id}/options/options.html`);
  const send = m => ui.evaluate(x => chrome.runtime.sendMessage(x), m);
  await ui.waitForTimeout(1000);
  // a pretend downloaded list: one ad domain, and generic selectors that also match the baits
  await ui.evaluate(() => chrome.storage.local.set({
    'listdata:plowe': { network: [{ d: 'fromlist.com' }], generic: ['.ad-banner', '.adsbox', '.real-ad'], byHost: {} }
  }));
  const applied = await send({ type: 'apply' });
  check('Chrome accepts all rules', () => assert.equal(applied.error || applied.status.applyError, ''));

  const visit = async url => {
    hits.length = 0;
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.goto(url); await p.waitForTimeout(400);
    const r = await p.evaluate(() => run());
    await p.close();
    return { ...r, errors, adHits: hits.filter(h => /googlesyndication|doubleclick|adnxs|fromlist/.test(h)) };
  };
  const undetected = r => {
    for (const k of ['adsense', 'gpt', 'otherAd', 'listAd', 'clean']) assert.equal(r[k], 'load', k);
    assert.equal(r.adsLoaded, true); assert.equal(r.slotStatus, 'done'); assert.equal(r.slotRenderEnded, true);
    assert.equal(r.fetchGet, 'ok'); assert.equal(r.fetchHead, 'ok');
    assert.equal(r.baitOffscreen, 'visible'); assert.equal(r.baitClass, 'visible');
    assert.equal(r.canRunAds, 'boolean'); assert.equal(r.fab, 'present'); assert.equal(r.sheets, 0, 'stylesheet visible to page');
    assert.deepEqual(r.errors, []);
  };
  const show = r => process.env.VERBOSE && console.log(r);

  const a = await visit('http://news.test.com/'); show(a);
  check('detection methods find nothing', () => undetected(a));
  check('real ads are still hidden', () => assert.equal(a.realAd, 'none'));
  check('no request reached an ad server', () => assert.deepEqual(a.adHits, []));
  const b = await visit('http://news.test.com/csp'); show(b);
  check('same on a page with a strict CSP', () => { undetected(b); assert.deepEqual(b.adHits, []); });

  await send({ type: 'toggleStealth', host: 'test.com', enabled: false });
  const c = await visit('http://news.test.com/'); show(c);
  check('stealth off for one site: plain blocking', () => {
    assert.equal(c.adsense, 'error'); assert.equal(c.listAd, 'error'); assert.equal(c.canRunAds, 'undefined'); assert.deepEqual(c.adHits, []);
  });
  await send({ type: 'toggleStealth', host: 'test.com', enabled: true });

  await send({ type: 'toggleSite', host: 'news.test.com', enabled: false });
  const d = await visit('http://news.test.com/'); show(d);
  check('allowed site is untouched', () => {
    assert.ok(d.adHits.length >= 4); assert.equal(d.realAd, 'block'); assert.equal(d.canRunAds, 'undefined');
  });
  await send({ type: 'toggleSite', host: 'news.test.com', enabled: true });

  await send({ type: 'pause', minutes: null });
  const e = await visit('http://news.test.com/');
  check('pause turns everything off', () => { assert.ok(e.adHits.length >= 4); assert.equal(e.canRunAds, 'undefined'); });
  if (process.env.SHOT) {
    await send({ type: 'pause', minutes: 0 });
    await send({ type: 'patch', patch: { lang: 'he' } });
    await ui.reload(); await ui.waitForTimeout(500);
    await ui.screenshot({ path: process.env.SHOT });
    const pp = await ctx.newPage(); await pp.setViewportSize({ width: 340, height: 640 });
    await pp.goto(`chrome-extension://${id}/popup/popup.html`); await pp.waitForTimeout(500);
    await pp.screenshot({ path: process.env.SHOT.replace('.png', '-popup.png') });
  }
} finally { await ctx.close(); server.close(); rmSync(profile, { recursive: true, force: true }); }
console.log(failed ? `${failed} FAILED` : 'e2e passed');
process.exitCode = failed ? 1 : 0;
