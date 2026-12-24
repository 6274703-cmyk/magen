// Any site: skips the ad that runs before a video. The video itself is never touched.
// Page world, document_start, every frame (players often sit in an iframe).
// 1) Players ask for the ad in a standard format, VAST or VMAP. Whatever address it comes from, the
//    page reads the standard "no ad" answer instead, which players follow with the video itself.
// 2) An ad that plays anyway is recognised by what its player says about it, muted and run to its end.
(() => {
  if (/(^|\.)youtube(?:-nocookie)?\.com$/.test(location.hostname)) return; // has its own way with ads

  const AD_TEXT = /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]{0,300}?-->\s*)?<(VAST|VideoAdServingTemplate|(?:vmap:)?VMAP)\b/;
  const EMPTY = root => /VMAP/.test(root)
    ? '<vmap:VMAP xmlns:vmap="http://www.iab.net/videosuite/vmap" version="1.0"></vmap:VMAP>'
    : '<VAST version="3.0"></VAST>';
  const clean = text => { const m = typeof text === 'string' && AD_TEXT.exec(text.slice(0, 1000)); return m ? EMPTY(m[1]) : text; };

  const parser = window.DOMParser.prototype;
  const parse = parser.parseFromString;
  parser.parseFromString = function (text, type) { return parse.call(this, clean(text), type); };
  const cleanDoc = doc => {
    const root = doc?.documentElement?.nodeName || '';
    return /^(?:VAST|VideoAdServingTemplate|(?:vmap:)?VMAP)$/.test(root) ? parse.call(new window.DOMParser(), EMPTY(root), 'text/xml') : doc;
  };

  const xhr = window.XMLHttpRequest.prototype;
  const docs = new WeakMap(); // the same document on every read
  for (const k of ['response', 'responseText', 'responseXML']) {
    const d = Object.getOwnPropertyDescriptor(xhr, k);
    Object.defineProperty(xhr, k, { ...d, get() {
      const v = d.get.call(this);
      if (typeof v === 'string') return clean(v);
      if (v?.nodeType !== 9) return v;
      if (!docs.has(v)) docs.set(v, cleanDoc(v));
      return docs.get(v);
    } });
  }
  const response = window.Response.prototype;
  const { text } = response;
  response.text = function () { return text.call(this).then(clean); };

  // --- an ad that is already playing
  const AD_STATE = '.vjs-ad-playing,.jw-flag-ads'; // set by video.js and JW Player only while an ad plays
  const SAYS_AD = /(?:דלג|דילוג|לדלג|skip).{0,20}(?:פרסומת|מודעה|\bad\b)|(?:פרסומת|מודעה|\bad\b).{0,20}(?:דלג|דילוג|לדלג|skip)/i;
  const LABEL = /^\s*(?:פרסומת|מודעה|advertisement)\s*:?\s*$/i; // the skip button may come only after some seconds
  const LONGEST = 120; // seconds; anything longer is not taken for an ad
  const done = new WeakMap(); // media element -> address of the ad that was ended
  const checked = new WeakMap(); // media element -> time of the last look

  // "Skip ad", or just "ad", shown on top of the player
  // on the picture itself, not next to it: a banner beside a video can say "ad" too
  const over = (e, m) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return x > m.left && x < m.right && y > m.top && y < m.bottom; };
  function skipButton(media) {
    const m = media.getBoundingClientRect();
    let box = media.parentElement;
    for (let i = 0; i < 4 && box?.parentElement && box !== document.body; i++) {
      const r = box.parentElement.getBoundingClientRect();
      if (r.width * r.height > m.width * m.height * 1.5) break;
      box = box.parentElement;
    }
    if (!box || box === document.body || box.textContent.length > 3000) return null;
    return [...box.querySelectorAll('button,[role="button"],a,div,span,p')]
      .find(e => e.textContent.length < 60 && (SAYS_AD.test(e.textContent) || (LABEL.test(e.textContent) && over(e, m)))
        && e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) || null;
  }

  function look(e) {
    const media = e.target;
    if (!(media instanceof window.HTMLMediaElement) || media.paused) return;
    if (!(media.duration > 0 && media.duration <= LONGEST) || done.get(media) === media.currentSrc) return;
    const now = performance.now();
    if (e.type === 'timeupdate' && now - (checked.get(media) || -1e9) < 400) return;
    checked.set(media, now);
    const button = media.closest(AD_STATE) ? null : skipButton(media);
    if (!button && !media.closest(AD_STATE)) return;
    done.set(media, media.currentSrc);
    const { muted } = media;
    media.muted = true;
    // the same element often goes on to play the video
    const restore = () => { media.muted = muted; for (const t of ['ended', 'loadstart', 'emptied']) media.removeEventListener(t, restore); };
    for (const t of ['ended', 'loadstart', 'emptied']) media.addEventListener(t, restore);
    media.currentTime = media.duration;
    if (button && !LABEL.test(button.textContent)) button.click(); // a label may be a link to the advertiser
  }
  for (const t of ['playing', 'timeupdate', 'durationchange']) document.addEventListener(t, look, true);
})();
