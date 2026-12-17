// Stand-in for AdSense: behaves like a loader that found no ad to show.
(() => {
  const fill = () => {
    for (const ins of document.querySelectorAll('ins.adsbygoogle:not([data-adsbygoogle-status])')) {
      ins.setAttribute('data-adsbygoogle-status', 'done');
      ins.setAttribute('data-ad-status', 'unfilled');
      ins.append(document.createElement('div'));
    }
  };
  const queue = Array.isArray(window.adsbygoogle) ? window.adsbygoogle : [];
  window.adsbygoogle = { loaded: true, length: queue.length, push() { this.length++; fill(); return this.length; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();
})();
