// Per-site cosmetic rules. Keys are registrable domains (subdomains match too).
//   hide    : selectors hidden with display:none (CSS, no flash)
//   remove  : selectors whose elements are removed as they appear (MutationObserver)
//   boxes   : true = also hide picture/frame boxes that have an X to close them (boxes.js)
//   quiet   : like hide, for sites that check their ads; also makes the user's own picks quiet
//   through : boxes that clicks and scrolling pass through to the page underneath
//   columns : side columns to take out of the layout quietly
//   lock    : page frames that must never scroll
//   unlock  : elements whose scrolling an ad window has locked
//   signed  : messages to hide when their text ends with "*מקודם" (marked.js)
//   popups  : ad windows to close with their own button once it is enabled
//   scripts : substrings; an injected <script> whose src or text contains one is removed (best effort)
// Selectors below were taken from the Cleaner And Helper extension; verify them on the live
// sites - any site redesign can break them. Applied in Balanced and Aggressive modes only.
// Markers that mean "ad" on any site. Keep this list narrow: it also runs on mail and work sites.
self.MAGEN_GENERIC = [
  'ins.adsbygoogle', 'div[id^="div-gpt-ad"]', 'iframe[id^="google_ads_iframe"]',
  'a[aria-label="פרסומת"]', 'a[title="פרסומת"]', 'a:has(> img[alt="פרסומת"])', 'iframe[title="פרסומת"]',
  '[id^="taboola-"]', '.trc_related_container', '.OUTBRAIN',
  'a[href*="Utype=capsule" i]' // promoted "article" of the Clicka network, used by many Hebrew news sites
];

self.MAGEN_SITE_RULES = {
  // Checks that its own ads are displayed, so they are only made transparent (quiet.js).
  'hagizra.news': {
    // The opening ad may be a bare picture without an ad link; the site itself names it "תוכן נלווה".
    quiet: ['a[href^="/api/r/"]', ':is([role="dialog"],dialog):has(a[href^="/api/r/"], [aria-label*="תוכן נלווה"], img[alt*="תוכן נלווה"])',
            '.cdk-overlay-backdrop:has(~ .cdk-overlay-pane :is(a[href^="/api/r/"], [aria-label*="תוכן נלווה"], img[alt*="תוכן נלווה"]))'],
    // the ad column on the left, recognised by its "advertise here" mail link even between ads
    columns: [{ sel: 'aside:has(app-side-rail, a[href^="/api/r/"], a[href*="mail.google.com/mail/"])', top: 64, width: 342 }],
    // the site keeps the ad window open for a few seconds; until then clicks and scrolling go through it
    through: ['.cdk-overlay-pane:has(a[href^="/api/r/"], [aria-label*="תוכן נלווה"], img[alt*="תוכן נלווה"])', '.cdk-overlay-backdrop:has(~ .cdk-overlay-pane :is(a[href^="/api/r/"], [aria-label*="תוכן נלווה"], img[alt*="תוכן נלווה"]))',
              ':is([role="dialog"],dialog):has(a[href^="/api/r/"], [aria-label*="תוכן נלווה"], img[alt*="תוכן נלווה"])'],
    // page frame: keeps the header strip from being scrolled out of view
    lock: ['app-channel > div:has(> header.app-header)', 'app-channel > div > div:has(> main)'],
    popups: [':is([role="dialog"],dialog):has(a[href^="/api/r/"], [aria-label*="תוכן נלווה"], img[alt*="תוכן נלווה"])']
  },
  'jdn.co.il': {
    boxes: true,
    hide: ["div[id^='advads']", "ul[id^='advads']", "div[id^='div-gpt-ad']", '.jdn-pirsum',
           // banners the site serves itself; paid links carry the site's own campaign tag
           'a[href*="utm_source=jdn" i]', 'a[href*="utm_medium=banner" i]', 'a[href*="#advertiseNow"]', 'a[href*="jbh.org.il/go/"]'],
    remove: [],
    scripts: ['advads', 'fortcdn.com']
  },
  'hm-news.co.il': {
    boxes: true,
    hide: ['#sticky_banner_left', '#sticky_banner_right', '#sticky_banner_bottom_desktop',
           '#sticky_banner_bottom_desktop_btn2', 'div.elementor-widget-html[id^=sticky_banner]',
           // every ad links through track.hm-news.co.il: hide the link, its box, and promoted cards.
           // The :not() parts keep real articles that merely contain an ad.
           'a[href*="//track.hm-news.co.il/"]',
           ':has(> a[href*="//track.hm-news.co.il/"]):not(:has(article, h1, p ~ p)):not(body)',
           'article:has(a[href*="//track.hm-news.co.il/"]):not(:has(h1, p ~ p ~ p))'],
    remove: [],
    scripts: []
  },
  'kore.co.il': {
    boxes: true,
    hide: ['#bottomFixed', 'a[href*="utm_medium=banner" i]', 'a[href*="clicka1.co.il"]',
           // promoted cards, and whole sections that hold nothing but promoted cards
           'article:has(a[href*="Utype=capsule" i]):not(:has(h1))',
           // (a story's own text can have promoted cards inside it: any paragraph or picture outside a card keeps the box)
           'div:has(article a[href*="Utype=capsule" i]):not(:has(h1, figure, p:not(article p), article a:not([href*="Utype=capsule" i]), article p ~ p ~ p))'],
    remove: [],
    scripts: []
  },
  'emess.co.il': {
    hide: [// opening ad: a dark layer over the whole page. Hiding only the banner in it leaves the layer.
           '.maavaron', '.maavaron-hp',
           // promoted cards look like articles, but lead to another site or to the paid section (/rec/)
           'a.news-item[href^="http"]:not([href*="//emess.co.il"], [href*=".emess.co.il"])',
           'a.news-item[href^="/rec/"]', '.home-big-in:has(> a[href^="/rec/"]:only-child)',
           // a section that holds nothing but paid cards, and its title
           '.section-grid:has(a[href^="/rec/"]):not(:has(a.news-item:not([href^="/rec/"])))',
           'h2:has(+ .section-grid a[href^="/rec/"]):not(:has(+ .section-grid a.news-item:not([href^="/rec/"])))',
           'a.clicka', '.keyz-widget'],
    signed: [{ box: '.onl_inner .item', text: '.content' }], // ads among the messages of the "online" box
    remove: [],
    scripts: []
  },
  'bahazit.co.il': {
    boxes: true,
    hide: ['.bahazitleft-side', '.bahazitright-side', '.bahazitfixed-footer', '.bahazithead',
           '.elementor-element-7c14956', 'div[data-advadstrackid]',
           'a[href*="utm_medium=banner" i]', 'a[href*="charidy.com/"]:has(img)'],
    remove: [],
    scripts: ['advads']
  },
  'prog.co.il': {
    hide: ['[class*="samBannerUnit"]', '.samTextUnit', '.prog-rg-card.is-ad',
           '.prog-tmx-slot', // ads dressed up as a forum post; real posts are never inside it
           '.prog-rg-grid > :has(> .samItem)', // the cell too, so the grid has no holes
           // opening ad that closes after a few seconds
           '[class^="prog-isx"]', '[class*=" prog-isx"]',
           'body > div:not(.p-pageWrapper):has(.samItem)', // an ad window outside the page itself
           '.overlay-container:has(.overlay-content > .blockMessage > .samItem)',
           '.samCodeUnit:not([data-position^=container_header])', '.sam-swiper-container',
           // the "please disable your ad blocker" notice and window, should a check still fire
           '#samNotice', '.samSupportUs', '.samSupportUsOverlay'],
    // the same ad as an XenForo window, seen in a report: .overlay-content > .blockMessage > .samItem
    popups: ['.overlay-container:has(.overlay-content > .blockMessage > .samItem)'],
    unlock: [':is(html,body).is-modalOpen:has(.overlay-content > .blockMessage > .samItem)'],
    remove: ['.prog-isx-pool'], // the opening ad is picked from here; with no pool there is none
    scripts: ['adBlockAction', 'samOverlay']
  },
  // Not a.tcs-card: that is how the forum shows its own road-test topics.
  'rechavimzelaze.ovh': {
    hide: ['#top-ad-widget', '#bottom-ads', '.forum-inline-ad', '.ec-ad'],
    remove: [],
    scripts: []
  }
};
