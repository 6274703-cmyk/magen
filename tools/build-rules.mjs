// Generates rules/minimal.json, balanced.json, aggressive.json from the lists below.
// Edit the lists, run `node tools/build-rules.mjs`, reload the extension.
import { writeFileSync } from 'node:fs';

const ALL_TYPES = ['script', 'image', 'sub_frame', 'xmlhttprequest', 'stylesheet', 'media', 'font', 'ping', 'websocket', 'other'];

const SETS = {
  // Pure ad-serving infrastructure. Nothing a site needs in order to work.
  minimal: {
    domains: [
      'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'googletagservices.com',
      'adservice.google.com', 'adnxs.com', 'adsrvr.org', 'advertising.com', 'criteo.com', 'criteo.net',
      'rubiconproject.com', 'pubmatic.com', 'openx.net', 'casalemedia.com', 'smartadserver.com',
      'amazon-adsystem.com', 'moatads.com', '2mdn.net', 'serving-sys.com', 'adform.net', 'yieldmo.com',
      'media.net', 'bidswitch.net', 'contextweb.com', 'sharethrough.com', '33across.com', 'indexww.com',
      'lijit.com', 'teads.tv', 'adsafeprotected.com', 'zedo.com',
      // Israeli publisher ad endpoints seen in the Cleaner And Helper rules
      'advertising.jdn.co.il', 'ext.kore.co.il'
    ],
    filters: [
      { f: '||google.com/pagead/' },
      { f: '||google.com/adsense/' }
    ]
  },
  // Analytics and behaviour tracking.
  balanced: {
    domains: [
      'google-analytics.com', 'scorecardresearch.com', 'quantserve.com', 'quantcount.com',
      'hotjar.com', 'hotjar.io', 'mouseflow.com', 'crazyegg.com', 'chartbeat.com', 'chartbeat.net',
      'track.jdn.co.il'
    ],
    filters: [
      { f: '||jdn.co.il/wp-content/plugins/jdn_ads/', types: ['script'] },
      { f: '||srv.hm-news.co.il', types: ['script'] }
    ]
  },
  // Wider tracking. May break features on some sites - that is why it is opt-in.
  aggressive: {
    domains: [
      'googletagmanager.com', 'clarity.ms', 'bat.bing.com', 'analytics.tiktok.com', 'px.ads.linkedin.com',
      'ads.linkedin.com', 'snap.licdn.com', 'taboola.com', 'outbrain.com', 'revcontent.com', 'mgid.com',
      'fullstory.com', 'amplitude.com', 'segment.io', 'cdn.segment.com'
    ],
    filters: [
      { f: '||connect.facebook.net/*/fbevents.js' },
      { f: '||facebook.com/tr^' }
    ]
  }
};

for (const [name, set] of Object.entries(SETS)) {
  const rules = [];
  let id = 1;
  rules.push({
    id: id++, priority: 1, action: { type: 'block' },
    condition: { requestDomains: set.domains, resourceTypes: ALL_TYPES }
  });
  for (const { f, types } of set.filters) {
    rules.push({
      id: id++, priority: 1, action: { type: 'block' },
      condition: { urlFilter: f, resourceTypes: types || ALL_TYPES }
    });
  }
  writeFileSync(new URL(`../rules/${name}.json`, import.meta.url), JSON.stringify(rules, null, 2) + '\n');
  console.log(name, rules.length, 'rules,', set.domains.length, 'domains');
}
