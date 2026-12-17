// Per-site cosmetic rules. Keys are registrable domains (subdomains match too).
//   hide    : selectors hidden with display:none (CSS, no flash)
//   remove  : selectors whose elements are removed as they appear (MutationObserver)
//   scripts : substrings; an injected <script> whose src or text contains one is removed (best effort)
// Selectors below were taken from the Cleaner And Helper extension; verify them on the live
// sites - any site redesign can break them. Applied in Balanced and Aggressive modes only.
self.MAGEN_SITE_RULES = {
  'jdn.co.il': {
    hide: ["div[id^='advads']", "ul[id^='advads']", "div[id^='div-gpt-ad']", '.jdn-pirsum'],
    remove: [],
    scripts: ['advads', 'fortcdn.com']
  },
  'hm-news.co.il': {
    hide: ['#sticky_banner_left', '#sticky_banner_right', '#sticky_banner_bottom_desktop',
           '#sticky_banner_bottom_desktop_btn2', 'div.elementor-widget-html[id^=sticky_banner]'],
    remove: [],
    scripts: []
  },
  'kore.co.il': {
    hide: ['#bottomFixed'],
    remove: [],
    scripts: []
  },
  'bahazit.co.il': {
    hide: ['.bahazitleft-side', '.bahazitright-side', '.bahazitfixed-footer', '.bahazithead',
           '.elementor-element-7c14956', 'div[data-advadstrackid]'],
    remove: [],
    scripts: ['advads']
  },
  'prog.co.il': {
    hide: ['.samBannerUnit', '.samBannerUnit1', '.samTextUnit',
           '.samCodeUnit:not([data-position^=container_header])', '.sam-swiper-container'],
    remove: [],
    scripts: ['adBlockAction', 'samOverlay']
  }
};
