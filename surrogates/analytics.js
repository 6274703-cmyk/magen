// Stand-in for analytics.js. Runs hitCallback, because sites use it to follow links and submit forms.
(() => {
  const name = window.GoogleAnalyticsObject || 'ga';
  const queue = window[name]?.q || [];
  const tracker = { get() {}, set() {}, send(...a) { done(a); } };
  const done = args => {
    const o = args.find(x => x && typeof x === 'object');
    if (typeof o?.hitCallback === 'function') setTimeout(o.hitCallback, 0);
  };
  const ga = (...a) => { if (typeof a[0] === 'function') setTimeout(() => a[0](tracker), 0); else done(a); };
  Object.assign(ga, { loaded: true, create: () => tracker, getByName: () => tracker, getAll: () => [tracker], remove() {} });
  window[name] = ga;
  for (const a of queue) ga(...a);
})();
