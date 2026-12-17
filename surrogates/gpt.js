// Stand-in for Google Publisher Tag: every slot "renders" empty, so waiting code continues.
(() => {
  const g = window.googletag = window.googletag || {};
  const queue = Array.isArray(g.cmd) ? g.cmd : [];
  const listeners = {}, slots = [];
  // Object whose unknown methods all return itself (the real API is mostly chainable setters).
  const chain = own => {
    const p = new Proxy(own, {
      get: (o, k) => (k in o ? o[k] : typeof k === 'symbol' || k === 'then' || k === 'toJSON' ? undefined : () => p)
    });
    return p;
  };
  const services = chain({
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); return services; },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter(x => x !== fn); return true; },
    getSlots: () => slots.slice(), getTargeting: () => [], getTargetingKeys: () => [],
    isInitialLoadDisabled: () => false,
    refresh(list) { (list || slots).forEach(render); }
  });
  const emit = (type, e) => (listeners[type] || []).forEach(fn => { try { fn(e); } catch (err) { console.error(err); } });
  const render = slot => setTimeout(() => {
    const e = { slot, isEmpty: true, size: null, serviceName: 'publisher_ads' };
    for (const type of ['slotRequested', 'slotResponseReceived', 'slotRenderEnded']) emit(type, e);
  }, 0);
  const makeSlot = (path, id) => {
    const slot = chain({
      getAdUnitPath: () => path, getSlotElementId: () => id || '', getTargeting: () => [],
      getTargetingKeys: () => [], getResponseInformation: () => null
    });
    slots.push(slot);
    return slot;
  };
  const sizeMapping = () => { const b = { addSize: () => b, build: () => [] }; return b; };
  Object.assign(g, {
    apiReady: true, pubadsReady: true,
    pubads: () => services, companionAds: () => services, content: () => services,
    defineSlot: (path, size, id) => makeSlot(path, id),
    defineOutOfPageSlot: () => null,
    destroySlots(list) { for (const s of list || slots.slice()) { const i = slots.indexOf(s); if (i >= 0) slots.splice(i, 1); } return true; },
    display(x) { const s = slots.find(y => y === x || y.getSlotElementId() === (x?.id || x)); if (s) render(s); },
    enableServices() {}, disablePublisherConsole() {}, openConsole() {}, setAdIframeTitle() {}, setConfig() {},
    getVersion: () => '', sizeMapping
  });
  const run = fn => { try { fn.call(g); } catch (err) { console.error(err); } };
  g.cmd = { push(...fns) { fns.forEach(run); return fns.length; } };
  queue.forEach(run);
})();
