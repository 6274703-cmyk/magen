// Run: npm i --no-save playwright && npx playwright install chromium && node tests/e2e.mjs [extension dir]
// Loads the real extension in Chromium and runs common detection methods against it.
// Every hostname resolves to a local server, so nothing leaves this machine.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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

// a site player with an ad first, in the shapes content/video.js knows, plus an IMA player
const item = o => JSON.stringify(o).replace(/"/g, '&quot;');
const VIDEO_PAGE = `<!doctype html><body>
<div class="flowplayer" id="own" data-item="${item({ sources: [{ src: 'http://v.test.com/own.mp4', type: 'video/mp4' }] })}"></div>
<div><div class="flowplayer" id="wfp_1"></div><div class="fp-playlist-external" rel="wfp_1">
  <a data-item="${item({ click: 'http://ad', fv_title: 'Video Ad:youp', sources: [{ src: 'http://v.test.com/ad.mp4', type: 'video/mp4' }] })}"></a>
  <a data-item="${item({ sources: [{ src: 'http://v.test.com/content.mp4', type: 'video/mp4' }] })}"></a></div></div>
<div class="flowplayer" id="odd" data-item="${item({ sources: [{ src: 'http://v.test.com/x', type: 'video/unknown' }] })}"></div>
<script>window.ima = 'none';</script>
<script src="http://imasdk.googleapis.com/js/sdkloader/ima3.js" onerror="ima = 'script error'"></script>
<script>
  if (window.google?.ima) {
    const c = new google.ima.AdDisplayContainer(document.body); c.initialize();
    const l = new google.ima.AdsLoader(c);
    l.addEventListener(google.ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED, () => { ima = 'ad'; }, false);
    l.addEventListener(google.ima.AdErrorEvent.Type.AD_ERROR, e => { ima = e.getError().getErrorCode() ? 'content' : ''; }, false);
    const r = new google.ima.AdsRequest(); r.adTagUrl = 'http://ads/vast'; l.requestAds(r);
  }
</script>`;
// ad script in the HTML itself, with an inline onerror detector
const PARSER_PAGE = `<!doctype html><body><script>window.st = '';</script>
<script src="http://cdn.adnxs.com/parser.js" onload="st += 'load'" onerror="st += 'error'"></script>
<script async src="http://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js" onerror="st += 'error'"></script>
<script>(window.adsbygoogle = window.adsbygoogle || []).push({});</script>
<script src="http://cdn.clean.com/lib.js"></script>
<iframe src="http://cdn.adnxs.com/frame"></iframe><ins class="adsbygoogle" id="i" style="display:block;height:50px">x</ins>`;

const PICK_PAGE = `<!doctype html><body style="margin:0"><iframe id="pickMe" src="http://v.test.com/csp" style="display:block;border:0;width:300px;height:120px"></iframe><p id="keep">article</p><div id="outer" style="padding:20px;width:300px"><div id="kidA" style="height:30px">a</div><div id="kidB" style="height:90px">b</div></div>`;

// banner markup as seen on the live sites; ids starting with "ad" must vanish, "ok" must stay
const T = 'https://track.hm-news.co.il/click?_d=x';
const CAP = '/viewArticle/1?Utype=capsule';
// kore: boxes without links. The photo viewer (full window) and a hidden one must survive.
const KORE_PAGE = `<!doctype html><body style="margin:0"><h1 id="ok1">site</h1>
<div id="ad1" style="position:fixed;left:0;top:50px;width:150px;height:600px"><div><iframe style="width:150px;height:600px"></iframe></div><div>X</div></div>
<div style="position:fixed;bottom:0"><div id="ad2"><img style="width:900px;height:80px"><span>X</span></div></div>
<section id="ok2"><article id="ok3"><a href="/viewArticle/2">news</a><h3>n</h3><img></article><article id="ad3"><a href="${CAP}">promo</a></article></section>
<div id="ad4"><h2>מקודם</h2><article><a href="${CAP}">p</a></article><article><a href="${CAP}">p</a></article></div>
<div id="ok4" style="position:fixed;inset:0"><img style="width:100%;height:100%"><b>X</b></div>
<div id="ok5"><p id="ok6">text of the story</p><div class="ultracap"><article id="ad6"><a href="${CAP}">p</a></article></div><p id="ok7">more text</p></div>
<script>setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<div id="ad5"><img style="width:728px;height:90px"><i>×</i></div>'), 100)</script>`;
// emess: the opening ad's dark layer, and promoted cards that differ from real ones only in their link
const EMESS_PAGE = `<!doctype html><body><h1 id="ok1">more <a id="ad1" class="clicka" href="https://clicka1.co.il/">Powered by</a></h1>
<div id="ad2" class="maavaron active" style="position:fixed;inset:0;background:#000a"><div class="box"><span class="X">x</span><div class="banner"></div></div></div>
<a id="ok2" class="news-item" href="/radio/1"><h3>news</h3></a><a id="ok3" class="news-item" href="https://www.emess.co.il/radio/2"><h3>news</h3></a>
<a id="ad3" class="news-item" href="https://bank.test.com/?utm_source=BO_emess"><h3>promo</h3></a><a id="ad4" class="news-item" href="/rec/3"><h3>promo</h3></a>
<div id="ad5" class="home-big-in"><a class="news-item" href="/rec/4">promo</a></div><div id="ok4" class="home-big-in"><a class="news-item" href="/radio/5">news</a></div>
<h2 id="ad6">paid</h2><div id="ad7" class="section-grid"><a class="news-item" href="/rec/6">p</a></div>
<h2 id="ok5">news</h2><div id="ok6" class="section-grid"><a class="news-item" href="/rec/7">p</a><a class="news-item" href="/radio/8">n</a></div>
<div class="onl_inner"><div id="ad8" class="item"><div class="content">bank <a href="/l1">x</a> *מקודם</div></div><div id="ok7" class="item"><div class="content">הנושא מקודם בכנסת</div></div></div>`;
// hagizra: an ad slot and a pop-up with a countdown; the site looks for hidden ads and then shows a wall
const GIZRA_PAGE = `<!doctype html><body style="margin:0"><div style="display:flex;height:600px"><main id="main" style="flex:1;background:#fff"><p id="news">news</p></main>
<aside id="col" style="width:342px"><a id="side" href="/api/r/a1"><img style="width:300px;height:200px"></a><a href="https://mail.google.com/mail/?view=cm">ad here</a></aside></div>
<div role="dialog" id="pop" style="position:fixed;inset:0;background:#0008"><div role="dialog"><button id="x" disabled>2</button><a href="/api/r/b2"><img style="width:300px;height:400px"></a></div></div>
<script>window.detected = false; window.popClosed = false;
x.onclick = () => { popClosed = true; pop.remove(); }; setTimeout(() => { x.disabled = false; }, 500);
setInterval(() => { for (const a of document.querySelectorAll('a[href^="/api/r/"]')) for (let e = a; e && e.nodeType === 1; e = e.parentElement) {
  const c = getComputedStyle(e), r = e.getBoundingClientRect();
  if (c.display === 'none' || c.visibility !== 'visible' || +c.opacity < 1 || !r.width || (e === a && !a.offsetHeight)) detected = true; } }, 100);
</script>`;
// the wall itself, as in the screenshot, next to an article that only talks about blockers
const WALL_PAGE = `<!doctype html><html style="overflow:hidden"><body><article id="art"><h1>uBlock Origin / AdBlock / Brave</h1><button>share</button></article>
<div id="dim" style="position:fixed;inset:0;background:#0008"></div>
<div id="wall" role="dialog" style="position:fixed;top:20px;left:20px"><h2>נדרשת הוספת האתר לרשימת ההחרגות</h2><ul><li>uBlock Origin: לחיצה</li><li>AdBlock / AdBlock Plus: לחיצה</li><li>Brave: לחיצה</li></ul><button>בדוק שוב</button></div>`;
// Angular: all windows share one container; a later window must still open after the wall is removed
const CDK_PAGE = `<!doctype html><body><app-channel><div id="root" style="height:300px;overflow:hidden"><header class="app-header">strip</header><div style="height:900px"></div></div></app-channel>
<div class="cdk-overlay-container" style="position:fixed;inset:0;pointer-events:none"><div class="cdk-overlay-backdrop" id="dim" style="position:absolute;inset:0">&nbsp;</div>
<div id="wall" style="position:absolute"><div role="dialog"><h2>נדרשת הוספת האתר לרשימת ההחרגות</h2><p>(uBlock Origin, AdBlock, Brave Shields או דומה)</p><button>בדוק שוב</button></div></div></div>
<script>root.scrollTop = 100; setTimeout(() => { root.scrollTop = 100; document.querySelector('.cdk-overlay-container').insertAdjacentHTML('beforeend', '<div id="login" role="dialog">login</div>'); }, 400);</script>`;
// hagizra: an opening ad that is only a picture, without an ad link; an ordinary window must stay
const NOTICE_PAGE = `<!doctype html><body><p id="under" style="position:absolute;inset:0;margin:0">news</p><div class="cdk-overlay-container"><div id="wrap"><div class="cdk-overlay-backdrop" id="dim" style="position:fixed;inset:0;background:#0008"></div>
<div class="cdk-overlay-pane"><div role="dialog" id="pop" style="position:fixed;top:0;left:0;pointer-events:auto"><div role="dialog" aria-label="תוכן נלווה"><button id="x" disabled aria-label="סגור תוכן נלווה">2</button><img alt="תוכן נלווה" style="width:300px;height:400px"><a href="https://mail.google.com/mail/?view=cm">ad here</a></div></div></div></div>
<div><div class="cdk-overlay-backdrop" id="dim2"></div><div class="cdk-overlay-pane"><div role="dialog" id="login"><button id="y">x</button><a href="https://mail.google.com/mail/?view=cm">contact</a></div></div></div></div>
<script>window.popClosed = window.loginClosed = false; x.onclick = () => { popClosed = true; wrap.remove(); }; y.onclick = () => { loginClosed = true; }; setTimeout(() => { x.disabled = false; }, 900);</script>`;
// prog: the opening ad is moved from a hidden pool into a window; ad cards leave holes in a grid
const PROG_PAGE = `<!doctype html><body><div id="top" class="p-pageWrapper"><h1 id="ok1">forum</h1><div class="prog-isx-pool" style="display:none"><div class="samCodeUnit"><div class="samItem" id="poolItem">ad</div></div></div>
<script>const it = document.querySelector('.prog-isx-pool .samItem');
if (it) { const o = document.createElement('div'); o.className = 'overlay'; o.id = 'ad1'; o.style.cssText = 'position:fixed;inset:0'; o.append(it); document.body.append(o); }</script>
<div class="prog-rg-grid"><div id="ad2" style="width:286px;height:224px"><div class="samItem"><a class="prog-rg-card is-ad">x</a></div></div><div id="ok2"><a class="prog-rg-card">y</a></div></div>
<div class="samBannerUnit2" id="ad3">b</div><div class="prog-tmx-slot" id="ad4"><article class="message message--post samItem">ad</article></div><article class="message message--post" id="ok3">post</article></div>
<style>.is-modalOpen{overflow:hidden!important}</style><script>setTimeout(() => { const open = (id, inner) => { document.body.classList.add('is-modalOpen');
document.querySelector('#top').insertAdjacentHTML('beforeend', '<div class="overlay-container is-active" id="' + id + '" style="position:fixed;inset:0"><div class="overlay"><a class="js-overlayClose">x</a><div class="overlay-content">' + inner + '</div></div></div>'); };
open('okLogin', '<div class="blockMessage">login</div>'); open('adWindow', '<div class="blockMessage"><div class="samItem"><div><a href="https://shop.test/"><img></a></div></div></div>');
window.locked = getComputedStyle(document.body).overflowY; adWindow.querySelector('.js-overlayClose').onclick = () => { window.adClosed = true; }; okLogin.querySelector('.js-overlayClose').onclick = () => { window.loginClosed = true; }; }, 100)</script></body>`;
const JDN_PAGE = `<!doctype html><body><a id="ad1" aria-label="פרסומת" href="https://shop.test/?x=1">b</a>
<a id="ad2" href="https://shop.test/?utm_source=JDN&utm_medium=b">b</a><div id="taboola-feed"><p id="ad3">t</p></div>
<div id="ok1"><a id="ok2" href="https://www.jdn.co.il/news/1/">news</a></div>`;
const HM_PAGE = `<!doctype html><body><main id="ok1"><div id="ad1"><a href="${T}"></a><iframe></iframe></div>
<article id="ad2"><a href="${T}">p</a><div><h3><a href="${T}">t</a></h3><p>promo</p></div></article>
<article id="ok2"><a href="/1/">x</a><h3>news</h3><p>text</p></article></main>
<article id="ok3"><h1>story</h1><p>a</p><div id="ad3"><a href="${T}">b</a></div><p id="ok4">b</p><p>c</p></article>
<div id="ok5"><p>a</p><a id="ad4" href="${T}">b</a><p>b</p></div>`;

// any site: ads that the site itself marks. ad* must vanish, ok* must stay
const MARKED_PAGE = `<!doctype html><body><h1 id="ok1">site</h1><nav id="ok2"><a aria-label="פרסומת" href="/ads"><img style="width:120px;height:50px"></a></nav>
<ul><li id="ok3">post</li><div id="ad1"><div>פרסומת</div><script></script><div><a href="https://shop.test/" rel="noopener sponsored"><img style="width:728px;height:90px;display:block"></a><span>מופעל ע"י <b>רשת</b></span></div></div><li id="ok4">post</li>
<div id="ad2"><div>פרסומת</div><div><iframe title="פרסומת" style="width:728px;height:90px;display:block" srcdoc="x"></iframe><a href="https://d.test/" style="position:absolute"></a></div></div></ul>
<article id="ad3" aria-label="פרסומת: חברה"><h3>promo</h3><p>text</p></article><article id="ok5" aria-label="פרסומת באינטרנט היא נושא הכתבה"><img style="width:728px;height:90px;display:block"><p>text</p></article>
<div id="ad4"><div>פרסומת</div><div><div><a href="https://a.test/" rel="sponsored"><img style="width:200px;height:200px"></a></div><div><a href="https://b.test/" rel="sponsored"><img style="width:200px;height:200px"></a></div></div></div>
<div id="ok6" style="width:220px"><a href="https://shop.test/p" rel="sponsored"><img id="ok7" style="width:200px;height:200px"></a><h3>product</h3><span>49 ILS</span></div>
<article id="ok8"><p>review <a id="ok9" href="https://shop.test/r" rel="sponsored">link</a></p><figure><a href="https://shop.test/r" rel="sponsored"><img id="ok10" style="width:728px;height:90px;display:block"></a></figure></article>
<div id="shell"><div><a href="https://c.test/" rel="sponsored"><img style="width:728px;height:90px;display:block"></a></div><div id="slot"></div></div>
<button id="ok11" aria-label="פרסומת"><img style="width:120px;height:50px"></button>
<script>setTimeout(() => { slot.innerHTML = '<p id="ok12">late content</p>'; }, 700)</script>`;
// Players that show an ad first. The sound files stand for videos, 20 seconds each.
const VAST = '<?xml version="1.0"?>\n<VAST version="3.0"><Ad id="1"><InLine></InLine></Ad></VAST>';
const PREROLL_PAGE = `<!doctype html><body style="margin:0">
<div id="p1" class="video-js"><video width="400" height="200"></video></div>
<div id="p2"><video width="400" height="200"></video><div class="cd">ניתן לדלג על הפרסומת בעוד 5</div></div>
<div id="p3"><video width="400" height="200"></video><div>כתבה על דילוג</div><p>פרסומת</p></div>
<div id="p4" style="position:relative;width:400px"><video width="400" height="200"></video><p class="cd" style="position:absolute;top:0;margin:0">פרסומת</p></div>
<script>
const wav = n => { const b = new DataView(new ArrayBuffer(44 + 8000 * 20)); const s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 36 + 160000, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); s(36, 'data'); b.setUint32(40, 160000, true);
  for (let i = 44; i < 160044; i++) b.setUint8(i, 128); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })) + '#' + n; };
window.go = async () => {
  const out = {}, x = (type, url) => new Promise(ok => { const r = new XMLHttpRequest(); r.open('GET', url); r.responseType = type; r.onload = () => ok(r); r.send(); });
  const ads = t => (t.match(/<Ad\\b/g) || []).length;
  out.fetch = ads(await (await fetch('/anyname')).text()); out.xhr = ads((await x('', '/anyname')).responseText);
  const r = await x('document', '/anyname'); out.doc = [r.response.documentElement.nodeName, r.response.querySelectorAll('Ad').length, r.responseXML === r.response];
  out.parsed = new DOMParser().parseFromString('<VAST><Ad/></VAST>', 'text/xml').querySelectorAll('Ad').length;
  out.rss = [ads(await (await fetch('/feed')).text()), (await x('document', '/feed')).response.querySelectorAll('Ad').length];
  for (const [p, on, off] of [[p1, () => p1.classList.add('vjs-ad-playing'), () => p1.classList.remove('vjs-ad-playing')], [p2, () => {}, () => p2.querySelector('.cd').remove()], [p4, () => {}, () => p4.querySelector('.cd').remove()]]) {
    const v = p.querySelector('video'); on(); v.src = wav('ad');
    v.addEventListener('ended', () => { off(); v.src = wav('video'); v.play(); }, { once: true }); v.play();
  }
  // later: Chrome itself sometimes pauses a player that starts together with others, also without Magen
  await new Promise(ok => setTimeout(ok, 700));
  const v3 = p3.querySelector('video'); v3.src = wav('video'); v3.play();
  await new Promise(ok => setTimeout(ok, 2500));
  out.players = [p1, p2, p3, p4].map(p => { const v = p.querySelector('video'); return [v.src.split('#')[1], v.paused, v.muted, v.currentTime > 0.3 && v.currentTime < 4].join(' '); });
  return out;
};
</script>`;
const PREROLL_OK = { fetch: 0, xhr: 0, doc: ['VAST', 0, true], parsed: 0, rss: [1, 1], players: Array(4).fill('video false false true') };
const prerollState = async context => {
  const p = await context.newPage();
  await p.goto('http://plain.test.com/preroll'); await p.waitForTimeout(300);
  const r = await p.evaluate(() => go()); await p.close(); return r;
};
// Ads known only by two signs together, next to look-alikes that have just one
const S_CARD = (id, href, extra = '') => `<a id="${id}" class="card" href="${href}"><img style="width:200px;height:120px"><h3>a headline of a story</h3>${extra}</a>`;
const S_PIC = (id, href, size) => `<div><a id="${id}" href="${href}"><img style="display:block;width:${size[0]}px;height:${size[1]}px"></a></div>`;
const SIGNALS_PAGE = `<!doctype html><body><nav>${S_PIC('ok1', 'https://partner.example/', [300, 100])}</nav>
<div>${[1, 2, 3, 4, 5, 6].map(i => S_CARD('ok2' + i, '/news/' + i)).join('')}${S_CARD('ok3', 'https://other.example/story')}${S_CARD('ad1', 'https://bank.example/?utm_source=site')}
${S_CARD('ad2', 'https://lawyer.example/', '<span>מקודם</span>')}${S_CARD('ok4', '/news/9', '<span>מקודם</span>')}
${[1, 2, 3].map(i => S_CARD('ad3' + i, '/rec/' + i, '<b>בשיתוף חברה</b>')).join('')}</div>
${S_PIC('ad4', 'https://shop.example/', [728, 90])}${S_PIC('ad5', 'http://track.test.com/click?d=1', [350, 200])}${S_PIC('ok5', 'https://logo.example/', [150, 60])}
${S_PIC('ok6', 'https://chat.whatsapp.com/x', [728, 90])}${S_PIC('ok7', '/contest', [728, 90])}
<div id="ad6" style="position:relative;width:300px;height:250px"><iframe style="width:300px;height:250px;border:0" srcdoc="x"></iframe><a href="https://cars.example/" style="position:absolute;inset:0"></a></div>
<section id="ad7">${[1, 2, 3, 4].map(i => `<a href="https://cars.example/${i}?utm_campaign=x"><img style="width:150px;height:90px">car</a>`).join('')}</section>
<div class="bbWrapper">${S_PIC('ok8', 'https://photos.example/', [300, 250])}</div><article><p>text <a id="ok9" href="https://src.example/?utm_source=x">source</a> of the story</p>
<figure id="ok10"><a href="https://src.example/"><img style="width:600px;height:200px"></a><figcaption>caption</figcaption></figure></article>
<div>${[1, 2, 3].map(i => S_CARD('ok13' + i, '/world/' + i)).join('')}<div id="ad8"><style>/*${'x'.repeat(900)}*/</style>${S_CARD('x8', '/world/8')}<div><i>תוכן מקודם <br> בשיתוף המחלקה <br>המסחרית</i></div></div></div>
<div id="ok14"><span>תוכן מקודם</span><p>the opened page is a paid one itself</p></div>
${S_PIC('late', 'https://shop.example/', [728, 91])}
<script>setTimeout(() => { late.href = '/own'; late.id = 'ok11'; document.body.append('x'); }, 600)</script>`;
const signsWrong = async context => {
  const p = await context.newPage();
  await p.goto('http://plain.test.com/signs'); await p.waitForTimeout(2500);
  const w = await p.evaluate(() => [...document.querySelectorAll('[id^=ad],[id^=ok]')].filter(e => e.checkVisibility() === e.id.startsWith('ad')).map(e => e.id));
  await p.close(); return w;
};
const markedWrong = async context => {
  const p = await context.newPage();
  await p.goto('http://plain.test.com/marked'); await p.waitForTimeout(1500);
  const w = await p.evaluate(() => [...document.querySelectorAll('[id^=ad],[id^=ok]')].filter(e => e.checkVisibility() === e.id.startsWith('ad')).map(e => e.id));
  await p.close(); return w;
};

// any site: class names and servers that only the wide lists know, plus things that must survive
const WIDE_PAGE = `<!doctype html><body><h1 id="ok1">site</h1>
<div class="ad-leaderboard" id="ad1">a<img></div><div id="ad_300x250"><b id="ad2">x</b></div>
<a id="ad3" href="https://shop.test/?utm_medium=banner"><img></a><a id="ok2" href="http://plain.test.com/?utm_medium=banner"><img></a><a id="ok3" href="https://shop.test/?utm_medium=banner">text</a>
<div class="ad-leaderboard" id="ok4"><h1>whole page</h1></div><p id="ok5" class="address header">contact</p>
<div class="adsbox" id="ok6">&nbsp;</div><div id="adlate1"></div>
<script src="http://x.popads.net/p.js"></script><script src="http://cdn.clean.com/lib.js"></script>
<script>setTimeout(() => { adlate1.textContent = 'late'; adlate1.className = 'ad-leaderboard'; document.body.insertAdjacentHTML('beforeend', '<section><div class="ad-leaderboard" id="adlate2">x</div></section>'); }, 50)</script>`;

const hits = [];
const server = createServer((q, s) => {
  hits.push(q.headers.host + q.url);
  if (q.url.endsWith('.js')) { s.setHeader('content-type', 'text/javascript'); return s.end('window.reached = (window.reached || 0) + 1;'); }
  s.setHeader('content-type', 'text/html; charset=utf-8');
  if (q.url.startsWith('/csp')) s.setHeader('content-security-policy', "script-src 'unsafe-inline' http://*.googlesyndication.com http://*.doubleclick.net http://*.adnxs.com http://*.fromlist.com http://*.clean.com");
  if (/^\/(anyname|feed)/.test(q.url)) { s.setHeader('content-type', 'text/xml'); s.end(q.url.startsWith('/feed') ? '<rss><Ad>a real tag</Ad></rss>' : VAST); return; }
  s.end(q.url.startsWith('/signs') ? SIGNALS_PAGE : q.url.startsWith('/preroll') ? PREROLL_PAGE : q.url.startsWith('/video') ? VIDEO_PAGE : q.url.startsWith('/cdk') ? CDK_PAGE : q.url.startsWith('/notice') ? NOTICE_PAGE : q.url.startsWith('/gizra') ? GIZRA_PAGE : q.url.startsWith('/wall') ? WALL_PAGE : q.url.startsWith('/banners') ? (q.headers.host.includes('jdn') ? JDN_PAGE : q.headers.host.includes('prog') ? PROG_PAGE : q.headers.host.includes('kore') ? KORE_PAGE : q.headers.host.includes('emess') ? EMESS_PAGE : HM_PAGE) : q.url.startsWith('/marked') ? MARKED_PAGE : q.url.startsWith('/wide') ? WIDE_PAGE : q.url.startsWith('/pick') ? PICK_PAGE : q.url.startsWith('/parser') ? PARSER_PAGE : PAGE);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;
const profile = mkdtempSync(join(tmpdir(), 'magen-'));
const launch = { channel: 'chromium', headless: true, executablePath: process.env.CHROME_PATH || undefined };
const args = ['--autoplay-policy=no-user-gesture-required', '--no-proxy-server', '--no-sandbox',
    `--host-resolver-rules=MAP * 127.0.0.1:${port}`, '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable'];
const ctx = await chromium.launchPersistentContext(profile, {
  ...launch, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, ...args]
});
const videoState = async context => {
  const p = await context.newPage();
  await p.goto('http://www.jdn.co.il/video'); await p.waitForTimeout(600);
  const r = await p.evaluate(() => ({
    ima, videos: [...document.querySelectorAll('video')].map(v => v.src), left: [...document.querySelectorAll('.flowplayer')].map(x => x.id)
  }));
  await p.close();
  return r;
};
const wrongBanners = async context => {
  const p = await context.newPage(), wrong = [];
  for (const h of ['www.jdn.co.il', 'hm-news.co.il', 'www.kore.co.il', 'www.emess.co.il', 'www.prog.co.il']) {
    await p.goto(`http://${h}/banners`); await p.waitForTimeout(800);
    wrong.push(...await p.evaluate(() => [...document.querySelectorAll('[id^=ad],[id^=ok]')]
      .filter(e => e.checkVisibility() === e.id.startsWith('ad')).map(e => location.hostname + ' ' + e.id)));
    if (h.includes('prog')) { const s = await p.evaluate(() => [locked, window.adClosed, window.loginClosed]); if (s[0] !== 'visible' || !s[1] || s[2]) wrong.push('prog window ' + s); }
  }
  await p.close();
  return wrong;
};
const quietState = async context => {
  const p = await context.newPage();
  await p.goto('http://hagizra.news/gizra'); await p.waitForTimeout(400);
  const before = await p.evaluate(() => [getComputedStyle(side).filter, getComputedStyle(pop).filter]);
  await p.waitForTimeout(1000);
  const after = await p.evaluate(() => ({ detected, closed: popClosed, news: news.checkVisibility() }));
  after.free = await p.evaluate(() => main.offsetWidth === document.documentElement.clientWidth
    && document.elementFromPoint(50, 100).closest('main') === main && col.offsetWidth === 342);
  // a wall added later must be gone before the next frame is painted
  after.flash = await p.evaluate(() => new Promise(ok => {
    document.body.insertAdjacentHTML('beforeend', '<div id="late" role="dialog" style="position:fixed;top:0"><h2>נדרשת הוספת האתר לרשימת ההחרגות</h2><p>(uBlock Origin, AdBlock, Brave Shields או דומה)</p><button>בדוק שוב</button></div>');
    requestAnimationFrame(() => ok(late.checkVisibility()));
  }));
  await p.goto('http://hagizra.news/cdk'); await p.waitForTimeout(800);
  after.cdk = await p.evaluate(() => [wall.checkVisibility(), dim.checkVisibility(), login.checkVisibility(), document.querySelector('header').getBoundingClientRect().top >= 0]);
  await p.goto('http://hagizra.news/notice'); await p.waitForTimeout(400);
  after.notice = await p.evaluate(() => [pop, dim, login, dim2].map(e => getComputedStyle(e).filter));
  after.notice.push(await p.evaluate(() => [[50, 100], [700, 300]].every(([x, y]) => document.elementFromPoint(x, y) === under)), await p.evaluate(() => getComputedStyle(login).pointerEvents));
  await p.waitForTimeout(1100);
  after.notice.push(...await p.evaluate(() => [popClosed, loginClosed]));
  await p.goto('http://any.test.com/wall'); await p.waitForTimeout(600);
  const wall = await p.evaluate(() => ['art', 'dim', 'wall'].map(i => document.getElementById(i).checkVisibility())
    .concat(getComputedStyle(document.documentElement).overflowY));
  await p.close();
  return { before, ...after, wall };
};
const QUIET_OK = { before: ['opacity(0)', 'opacity(0)'], detected: false, closed: true, news: true, free: true, flash: false, cdk: [false, false, true, true], notice: ['opacity(0)', 'opacity(0)', 'none', 'none', true, 'auto', true, false], wall: [true, false, false, 'auto'] };
const VIDEO_OK = { ima: 'content', videos: ['http://v.test.com/own.mp4', 'http://v.test.com/content.mp4'], left: ['odd'] };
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

  const vid = await videoState(ctx); show(vid);
  const epr = await prerollState(ctx); show(epr);
  check('the ad before a video is skipped on any site, the video plays', () => assert.deepEqual(epr, PREROLL_OK));
  const esw = await signsWrong(ctx);
  check('two signs of an ad hide it, one does not', () => assert.deepEqual(esw, []));
  const em = await markedWrong(ctx);
  check('ads the site marks itself are hidden, the rest stays', () => assert.deepEqual(em, []));
  check('video ads are skipped, unknown players are left alone', () => assert.deepEqual(vid, VIDEO_OK));

  const wb = await wrongBanners(ctx);
  check('site banners hidden, articles kept', () => assert.deepEqual(wb, []));

  const q1 = await quietState(ctx);
  check('quiet hiding is not noticed, walls are removed', () => assert.deepEqual(q1, QUIET_OK));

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

  console.log('userscript');
  const browser = await chromium.launch({ ...launch, args });
  const us = await browser.newContext();
  await us.addInitScript(`const unsafeWindow = window, GM_getValue = (k, d) => JSON.parse(localStorage.getItem(k)) ?? d,
  GM_setValue = (k, v) => localStorage.setItem(k, JSON.stringify(v)), GM_listValues = () => Object.keys(localStorage),
  GM_setClipboard = t => { window.copied = t; }, GM_registerMenuCommand = (n, f) => { (window.menu ||= {})[n] = f; };
${readFileSync(join(ext, 'magen.user.js'), 'utf8')}`);
  const up = await us.newPage();
  up.on('dialog', d => d.accept());
  const uerr = []; up.on('pageerror', e => uerr.push(String(e)));
  for (const path of ['', 'csp']) {
    hits.length = 0;
    await up.goto('http://news.test.com/' + path); await up.waitForTimeout(300);
    const u = await up.evaluate(() => run()); show(u);
    check(`detection methods find nothing ${path}`, () => {
      for (const k of ['adsense', 'gpt', 'otherAd', 'clean']) assert.equal(u[k], 'load', k);
      assert.equal(u.adsLoaded, true); assert.equal(u.slotRenderEnded, true); assert.equal(u.fetchGet, 'ok'); assert.equal(u.fetchHead, 'ok');
      assert.equal(u.baitOffscreen, 'visible'); assert.equal(u.baitClass, 'visible'); assert.equal(u.fab, 'present'); assert.deepEqual(uerr, []);
      assert.deepEqual(hits.filter(h => /googlesyndication|doubleclick|adnxs/.test(h)), []);
    });
  }
  const parser = async () => {
    await up.goto('http://news.test.com/parser'); await up.waitForTimeout(500);
    const r = await up.evaluate(() => ({ st, reached: window.reached, loaded: !!window.adsbygoogle?.loaded, frames: document.querySelectorAll('iframe').length, ins: getComputedStyle(document.getElementById('i')).display }));
    show(r); return r;
  };
  const WANT = { st: 'load', reached: 1, loaded: true, frames: 0, ins: 'none' };
  const p1 = await parser();
  check('ad scripts in the HTML do not run, and look loaded', () => assert.deepEqual(p1, WANT));
  await us.route(/adnxs|googlesyndication/, r => r.abort());
  const p2 = await parser();
  check('same when a network filter blocks them first', () => assert.deepEqual(p2, WANT));
  const upr = await prerollState(us); show(upr);
  check('the ad before a video is skipped on any site, the video plays', () => assert.deepEqual(upr, PREROLL_OK));
  const uv = await videoState(us); show(uv);
  check('video ads are skipped', () => assert.deepEqual(uv, VIDEO_OK));
  await up.goto('http://www.kore.co.il/banners');
  const pre = await up.evaluate(() => { const ask = type => new Promise(done => {
    const x = new XMLHttpRequest(); x.open('POST', '/system/ad_manager/get_all_banners');
    x.setRequestHeader('token', 't'); x.onload = () => done(x.status + x.responseText.slice(0, 20)); x.onerror = () => done('error');
    x.send('banners%5B0%5D%5Btype%5D=' + type); }); return Promise.all([ask('preroll'), ask('other')]); });
  check('kore: the video-opening ad request gets an empty list, others pass', () => { assert.equal(pre[0], '200{"banners":[]}'); assert.notEqual(pre[1], pre[0]); });
  await up.goto('http://www.jdn.co.il/banners');
  const vp = await up.evaluate(async () => [JSON.stringify(await (await fetch('/wp-admin/admin-ajax.php?action=jdn_vp_ad&tool=5')).json()), (await (await fetch('/wp-admin/admin-ajax.php?action=other')).text()).slice(0, 9)]);
  check('jdn: its player is told there is no ad, other requests pass', () => { assert.equal(vp[0], '{"success":false}'); assert.notEqual(vp[1], vp[0].slice(0, 9)); });
  await up.goto('http://www.kore.co.il/banners');
  const late = await up.evaluate(async () => { document.body.insertAdjacentHTML('beforeend', '<video id="late" class="video-before-init video-js"></video>');
    await new Promise(r => setTimeout(r, 200)); const v = document.getElementById('late'); const r = v.className + v.controls; v.remove(); return r; });
  check('kore: a player that has not started yet is left as it is', () => assert.equal(late, 'video-before-init video-jsfalse'));
  const usw = await signsWrong(us);
  check('two signs of an ad hide it, one does not', () => assert.deepEqual(usw, []));
  const um = await markedWrong(us);
  check('ads the site marks itself are hidden, the rest stays', () => assert.deepEqual(um, []));
  const uwb = await wrongBanners(us);
  check('site banners hidden, articles kept', () => assert.deepEqual(uwb, []));
  const q2 = await quietState(us);
  check('quiet hiding is not noticed, walls are removed', () => assert.deepEqual(q2, QUIET_OK));
  const wideState = async host => {
    hits.length = 0;
    await up.goto(`http://${host}/wide`); await up.waitForTimeout(300);
    const wrong = await up.evaluate(() => [...document.querySelectorAll('[id^=ad],[id^=ok]')].filter(e => e.checkVisibility() === e.id.startsWith('ad')).map(e => e.id));
    return { wrong, reached: await up.evaluate(() => window.reached) };
  };
  const w1 = await wideState('plain.test.com'); show(w1);
  check('any site: wide lists hide ads, stop ad servers, keep content', () => assert.deepEqual(w1, { wrong: [], reached: 1 }));
  const w2 = await wideState('register.local');
  check('wide lists stay off on the local network', () => { assert.ok(w2.wrong.includes('ad1')); });
  await up.goto('http://plain.test.com/wide');
  await up.evaluate(() => menu['כיבוי החסימה הרחבה באתר הזה']()); await up.waitForTimeout(300);
  const w3 = await wideState('plain.test.com');
  check('wide lists can be turned off for one site', () => assert.ok(w3.wrong.includes('ad1') && w3.reached === 2));
  // pick an ad inside an iframe, the way a user would
  await up.goto('http://news.test.com/pick'); await up.waitForTimeout(200);
  const shown = () => up.evaluate(() => ['pickMe', 'keep'].map(i => getComputedStyle(document.getElementById(i)).display));
  await up.evaluate(() => menu['בחירת פרסומת להסתרה']()); await up.waitForTimeout(100);
  await up.mouse.move(100, 60); await up.mouse.click(100, 60); await up.waitForTimeout(100);
  if (process.env.SHOT) await up.screenshot({ path: process.env.SHOT });
  // the panel sits in a closed shadow root: reach Save by keyboard (selector box, then Save)
  await up.keyboard.press('Tab'); await up.keyboard.press('Tab'); await up.keyboard.press('Enter'); await up.waitForTimeout(1200);
  const now = await shown();
  await up.reload(); await up.waitForTimeout(200);
  const later = await shown();
  await up.evaluate(() => menu['העתקת כל ההסתרות שלי']());
  const copied = await up.evaluate(() => window.copied);
  await up.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="late-ad" style="position:fixed;inset:0">SECRET</div>'); });
  await up.waitForTimeout(700);
  await up.evaluate(() => {
    document.getElementById('late-ad')?.remove();
    document.body.insertAdjacentHTML('beforeend', '<div class="samBannerUnit"><a href="https://shop.test/p?user=77"><img></a>SECRET</div>');
    menu['העתקת דוח פרסומות מהדף הזה']();
  });
  const report = await up.evaluate(() => window.copied);
  check('ad report has structure but no text or query strings', () => {
    assert.match(report, /link https:\/\/shop\.test\/p \| .*samBannerUnit/); assert.match(report, /frame .*iframe#pickMe/); assert.match(report, /covered \| div#late-ad/);
    assert.ok(!/SECRET|user=77|article/.test(report), report);
  });
  await up.evaluate(() => menu['ביטול ההסתרה האחרונה באתר הזה']());
  const undone = await shown();
  check('picked ad is hidden, stays hidden, and can be undone', () => {
    assert.deepEqual(now, ['none', 'block']); assert.deepEqual(later, ['none', 'block']);
    assert.equal(copied, 'news.test.com###pickMe'); assert.deepEqual(undone, ['block', 'block']);
  });
  // picks from before 1.7 are ignored until the user asks for them, and are never deleted
  await up.evaluate(() => localStorage.setItem('hide:news.test.com', '["#keep"]'));
  await up.reload(); await up.waitForTimeout(200);
  const aside = await shown();
  await up.evaluate(() => menu['החזרת ההסתרות הישנות שלי']()); await up.waitForTimeout(500);
  const back = await shown();
  await up.evaluate(() => menu['התעלמות מההסתרות הישנות שלי']()); await up.waitForTimeout(500);
  const kept = await up.evaluate(() => localStorage.getItem('hide:news.test.com'));
  check('old picks are set aside, can come back, and are not deleted', () => {
    assert.deepEqual(aside, ['block', 'block']); assert.deepEqual(back, ['block', 'none']); assert.equal(kept, '["#keep"]');
  });
  await up.evaluate(() => localStorage.removeItem('hide:news.test.com'));
  // outer -> largest child (B) -> next sibling (A) -> parent -> child again returns to A
  await up.goto('http://news.test.com/pick'); await up.waitForTimeout(200);
  const box = await up.evaluate(() => { const r = outer.getBoundingClientRect(); return [r.left + 5, r.top + 5]; });
  await up.evaluate(() => menu['בחירת פרסומת להסתרה']()); await up.waitForTimeout(100);
  await up.mouse.click(...box);
  const tab = async (n, k = 'Tab') => { for (let i = 0; i < n; i++) await up.keyboard.press(k); };
  const press = () => up.keyboard.press('Enter');
  await tab(5); await press();                 // child
  await tab(1); await press();                 // next
  if (process.env.SHOT) await up.screenshot({ path: process.env.SHOT });
  await tab(2, 'Shift+Tab'); await press();    // parent
  await tab(1); await press();                 // child
  await tab(3, 'Shift+Tab'); await press();    // save
  await up.waitForTimeout(1200);
  const kids = await up.evaluate(() => ['outer', 'kidA', 'kidB'].map(i => document.getElementById(i).checkVisibility()));
  check('picker moves to parent, child and sibling', () => assert.deepEqual(kids, [true, false, true]));
  check('no page errors', () => assert.deepEqual(uerr, []));
  await browser.close();
} finally { await ctx.close(); server.close(); rmSync(profile, { recursive: true, force: true }); }
console.log(failed ? `${failed} FAILED` : 'e2e passed');
process.exitCode = failed ? 1 : 0;
