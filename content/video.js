// Magen video layer: plays the content directly instead of the site's ad-first player.
// Site players: only on the sites below. FV Flowplayer with an ad first in its list: anywhere. Markup knowledge comes from the Cleaner And Helper extension.
// If the real video can't be identified or can't be played natively, the original player stays.
(() => {
  const HOST = location.hostname.toLowerCase().replace(/^www\./, '');
  const parse = x => { try { return JSON.parse(x); } catch { return null; } };
  const isAd = item => 'click' in item || /^\s*video ad\b/i.test(item.fv_title || '');

  function playable(source) {
    const src = typeof source === 'string' ? source : source?.src;
    const type = source?.type || '';
    let url;
    try { url = new URL(src, location.href); } catch { return null; }
    if (!src || !/^https?:$/.test(url.protocol)) return null;
    const hls = /\.m3u8$/i.test(url.pathname) ? 'application/vnd.apple.mpegurl' : type;
    if (hls && !document.createElement('video').canPlayType(hls)) return null;
    return url.href;
  }
  function swap(target, source) {
    const src = playable(source);
    if (!src) return;
    const v = document.createElement('video');
    v.src = src; v.controls = true; v.preload = 'metadata';
    v.dataset.magen = 'video';
    v.style.cssText = 'max-width:100%;max-height:80vh';
    target.replaceWith(v);
  }

  // FV Flowplayer: the item is on the player itself, or in a playlist that starts with the ad
  const flowplayer = p => {
    const own = parse(p.dataset.item);
    if (own && !isAd(own)) return swap(p, own.sources?.[0]);
    const lists = [...(p.parentNode?.querySelectorAll('div.fp-playlist-external') || [])];
    const list = lists.find(l => l.getAttribute('rel') === p.id) || (lists.length === 1 ? lists[0] : null);
    const items = [...(list?.querySelectorAll('a[data-item]') || [])].map(a => parse(a.dataset.item)).filter(Boolean);
    swap(p, items.find(x => !isAd(x))?.sources?.[0]);
  };
  const wpVideo = d => { const s = d.querySelector('source'); if (s) swap(d, { src: s.src, type: s.type }); };
  const jetVideo = w => {
    const o = w.querySelector('.jet-video__overlay');
    const url = parse(o?.dataset.elementorLightbox)?.url;
    if (url) swap(o.parentNode, url);
  };
  const elite = p => {
    const o = parse(p.querySelector('div#elite_options')?.textContent);
    if (o) swap(p, o.html5videos_hd || o.html5videos_sd);
  };
  const native = v => { v.classList.remove('video-js'); v.controls = true; };

  const SITES = {
    'jdn.co.il': { '.flowplayer': flowplayer, '.wp-video': wpVideo },
    'hm-news.co.il': { 'div.flowplayer': flowplayer, '.elementor-widget-jet-video': jetVideo },
    'bahazit.co.il': { '.Elite_video_player': elite },
    'hidabroot.org': { 'video.video-js': native }
    // not kore.co.il: its player starts late and needs its class names. Its ads: content/stealth.js
  };

  // kcm.fm plays an audio ad first; ending it moves the player on to the broadcast.
  if (HOST === 'kcm.fm') {
    const skip = () => document.querySelector('audio')?.dispatchEvent(new Event('ended'));
    if (document.readyState === 'complete') skip(); else addEventListener('load', skip, { once: true });
    return;
  }

  const key = Object.keys(SITES).find(k => HOST === k || HOST.endsWith('.' + k));
  if (!key) {
    // the player's own data names the ad ("Video Ad" or a click address), so no site list is needed
    const start = () => {
      for (const p of document.querySelectorAll('div.flowplayer:not([data-magen])')) {
        const list = [...(p.parentNode?.querySelectorAll('div.fp-playlist-external a[data-item]') || [])].map(a => parse(a.dataset.item));
        if ([parse(p.dataset.item), ...list].some(x => x && isAd(x))) try { flowplayer(p); } catch (e) { console.debug('[Magen] video', e); }
      }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    return;
  }
  const run = () => {
    for (const [sel, fn] of Object.entries(SITES[key])) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.dataset.magen) continue;
        try { fn(el); } catch (e) { console.debug('[Magen] video', e); }
      }
    }
  };
  // Registered at document_start, so this runs before the players' own ready handlers.
  document.addEventListener('DOMContentLoaded', run);
  if (document.readyState !== 'loading') run();
  new MutationObserver(() => { if (document.readyState !== 'loading') run(); }).observe(document, { childList: true, subtree: true });
})();
