// Source of truth for the static rulesets (tools/build-rules.mjs) and for the stand-in
// redirects (lib/stealth-rules.js). After editing: node tools/build-rules.mjs
export const SETS = {
  // Pure ad-serving infrastructure. Nothing a site needs in order to work.
  minimal: {
    domains: [
      'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'googletagservices.com',
      'adservice.google.com', 'adnxs.com', 'adsrvr.org', 'advertising.com', 'criteo.com', 'criteo.net',
      'rubiconproject.com', 'pubmatic.com', 'openx.net', 'casalemedia.com', 'smartadserver.com',
      'amazon-adsystem.com', 'moatads.com', '2mdn.net', 'serving-sys.com', 'adform.net', 'yieldmo.com',
      'media.net', 'bidswitch.net', 'contextweb.com', 'sharethrough.com', '33across.com', 'indexww.com',
      'lijit.com', 'teads.tv', 'adsafeprotected.com', 'zedo.com',
      'taboola.com', 'outbrain.com', 'revcontent.com', 'mgid.com',
      // Israeli publisher ad endpoints seen in the Cleaner And Helper rules
      'advertising.jdn.co.il', 'ext.kore.co.il', 'media.aso1.net', 'easy-click.online'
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
      'ads.linkedin.com', 'snap.licdn.com', 
      'fullstory.com', 'amplitude.com', 'segment.io', 'cdn.segment.com'
    ],
    filters: [
      { f: '||connect.facebook.net/*/fbevents.js' },
      { f: '||facebook.com/tr^' }
    ]
  }
};
