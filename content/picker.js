// Element picker - injected on demand from the popup (chrome.scripting.executeScript).
// Hover to highlight, click to choose, adjust the selector, preview, then save or cancel.
(() => {
  if (window.__magenPicker) { window.__magenPicker.start(); return; }

  const TEXT = {
    he: {
      hint: 'לחצו על אלמנט בדף כדי לבחור אותו. Esc לביטול.',
      selector: 'סלקטור', matches: n => `${n} התאמות`, parent: 'לאלמנט האב', child: 'לאלמנט הבן', next: 'לשכן הבא',
      noChild: 'אין אלמנט פנימי', noNext: 'אין שכן באותה רמה',
      preview: 'תצוגה מקדימה', undo: 'ביטול תצוגה', save: 'שמירה', cancel: 'ביטול',
      saved: 'הכלל נשמר', invalid: 'הסלקטור אינו תקין', broad: 'הסלקטור כולל את כל הדף ולכן לא יישמר',
      failed: 'השמירה נכשלה'
    },
    en: {
      hint: 'Click an element on the page to select it. Press Esc to cancel.',
      selector: 'Selector', matches: n => `${n} match${n === 1 ? '' : 'es'}`, parent: 'Select parent', child: 'Select child', next: 'Next sibling',
      noChild: 'No inner element', noNext: 'No sibling at this level',
      preview: 'Preview', undo: 'Undo preview', save: 'Save', cancel: 'Cancel',
      saved: 'Rule saved', invalid: 'This selector is not valid', broad: 'This selector matches the whole page and will not be saved',
      failed: 'Could not save'
    }
  };

  const GENERATED = /\d{4,}|^[a-f0-9]{8,}$|^(?:css|sc|jsx|_)-?[a-z0-9]{5,}$/i;
  let lang = 'en', host = null, shadow = null, hl = null, panel = null, ui = {};
  let current = null, active = false, previewSheet = null;

  async function start() {
    if (active) return;
    const { settings } = await chrome.storage.local.get('settings');
    const pref = settings?.lang || 'auto';
    lang = pref === 'he' || pref === 'en' ? pref : (navigator.language || '').toLowerCase().startsWith('he') ? 'he' : 'en';
    active = true;
    buildUi();
    window.addEventListener('keydown', onKey, true);
  }

  function stop() {
    active = false;
    clearPreview();
    window.removeEventListener('keydown', onKey, true);
    host?.remove(); host = shadow = hl = panel = null; current = null;
  }

  // A transparent layer takes the mouse, so ads inside iframes (which swallow their own events)
  // can be picked too, and nothing on the page gets clicked by accident.
  const under = e => document.elementsFromPoint(e.clientX, e.clientY).find(x => x !== host);

  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } }

  function outline(el) {
    if (!el || el === document.documentElement || el === document.body) { hl.style.display = 'none'; return; }
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { display: 'block', top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px' });
  }

  function choose(el) {
    if (!el || el === document.documentElement || el === document.body) return;
    current = el;
    outline(el);
    ui.hint.hidden = true; ui.body.hidden = false;
    setSelector(selectorFor(el));
  }

  // Moving around the tree. Going up remembers the way, so going down returns to the same element;
  // otherwise "child" means the largest one, and "next" cycles through its neighbours.
  const cameFrom = new WeakMap();
  const area = el => { const r = el.getBoundingClientRect(); return r.width * r.height; };
  const inner = el => [...(el?.children || [])].filter(c => area(c) > 0);
  function move(to, missing) {
    if (!to) return flash(missing, true);
    clearPreview();
    choose(to);
  }
  function toParent() {
    const p = current?.parentElement;
    if (!p || p === document.body || p === document.documentElement) return;
    cameFrom.set(p, current);
    move(p);
  }
  function toChild() {
    const back = cameFrom.get(current);
    const kids = inner(current);
    move(kids.includes(back) ? back : kids.sort((a, b) => area(b) - area(a))[0], TEXT[lang].noChild);
  }
  function toNext() {
    const all = inner(current?.parentElement);
    move(all.length > 1 ? all[(all.indexOf(current) + 1) % all.length] : null, TEXT[lang].noNext);
  }

  function setSelector(sel) {
    ui.input.value = sel;
    updateCount();
  }

  function matchesOf(sel) { try { return document.querySelectorAll(sel); } catch { return null; } }

  function updateCount() {
    const list = matchesOf(ui.input.value.trim());
    const el = list?.length === 1 ? list[0] : null;
    const r = el?.getBoundingClientRect();
    ui.count.textContent = !list ? TEXT[lang].invalid
      : TEXT[lang].matches(list.length) + (r ? ` · \u2066${el.tagName.toLowerCase()} ${Math.round(r.width)}×${Math.round(r.height)}\u2069` : '');
    ui.count.dataset.bad = list ? '' : '1';
  }

  function part(el, withNth) {
    if (el.id && !GENERATED.test(el.id)) return '#' + CSS.escape(el.id);
    let p = el.tagName.toLowerCase();
    const cls = [...el.classList].filter(c => !GENERATED.test(c)).slice(0, 2);
    if (cls.length) p += cls.map(c => '.' + CSS.escape(c)).join('');
    if (withNth && el.parentElement) {
      const sib = [...el.parentElement.children].filter(x => x.tagName === el.tagName);
      if (sib.length > 1) p += `:nth-of-type(${sib.indexOf(el) + 1})`;
    }
    return p;
  }

  function selectorFor(el) {
    for (const withNth of [false, true]) {
      const chain = [];
      for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
        chain.unshift(part(cur, withNth));
        const sel = chain.join(' > ');
        const found = matchesOf(sel);
        if (found && found.length === 1) return sel;
      }
    }
    return part(el, true);
  }

  function clearPreview() {
    if (previewSheet) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(x => x !== previewSheet);
      previewSheet = null;
    }
    if (ui.undo) { ui.undo.hidden = true; ui.preview.hidden = false; }
  }

  function preview() {
    const sel = ui.input.value.trim();
    if (!matchesOf(sel)) return;
    clearPreview();
    previewSheet = new CSSStyleSheet();
    // on sites that check their ads, a preview must not give the hiding away
    previewSheet.replaceSync(`${sel}{${self.MAGEN_PICK_STYLE || 'display:none!important'}}`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, previewSheet];
    ui.undo.hidden = false; ui.preview.hidden = true;
  }

  async function save() {
    const sel = ui.input.value.trim();
    const list = matchesOf(sel);
    if (!list) return flash(TEXT[lang].invalid, true);
    if ([...list].some(el => el === document.documentElement || el === document.body)) return flash(TEXT[lang].broad, true);
    try {
      const res = await chrome.runtime.sendMessage({ type: 'addSelector', host: location.hostname, selector: sel });
      if (res?.ok === false) throw new Error(res.error);
      clearPreview();
      flash(TEXT[lang].saved);
      setTimeout(stop, 900);
    } catch { flash(TEXT[lang].failed, true); }
  }

  function flash(msg, bad) { ui.count.textContent = msg; ui.count.dataset.bad = bad ? '1' : ''; }

  function buildUi() {
    const T = TEXT[lang];
    host = document.createElement('magen-picker');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .layer { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; }
        .hl { position: fixed; display: none; pointer-events: none; outline: 2px solid #1d6b57; outline-offset: -1px;
              background: rgba(29,107,87,.18); }
        .panel { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); pointer-events: auto;
                 width: min(520px, calc(100vw - 24px)); box-sizing: border-box; padding: 12px 14px;
                 background: #fff; color: #14202a; border: 1px solid #c9d3cf; border-radius: 12px;
                 box-shadow: 0 6px 24px rgba(0,0,0,.25); font: 14px/1.4 system-ui, "Segoe UI", "Arial Hebrew", sans-serif; }
        @media (prefers-color-scheme: dark) { .panel { background: #18232a; color: #dde7e3; border-color: #2c3b44; } }
        .hint { margin: 0; }
        textarea { width: 100%; box-sizing: border-box; min-height: 56px; margin: 6px 0; padding: 6px 8px; direction: ltr; text-align: left;
                   font: 12.5px/1.4 ui-monospace, Consolas, monospace; color: inherit; background: transparent;
                   border: 1px solid #8a9a95; border-radius: 8px; resize: vertical; }
        label { display: block; font-size: 12px; opacity: .75; }
        .count { font-size: 12.5px; min-height: 18px; } .count[data-bad="1"] { color: #b3261e; }
        .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
        button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid #8a9a95; background: transparent; color: inherit; cursor: pointer; }
        button.primary { background: #1d6b57; border-color: #1d6b57; color: #fff; }
        button:focus-visible { outline: 2px solid #1d6b57; outline-offset: 2px; }
        [hidden] { display: none !important; }
      </style>
      <div class="layer"></div>
      <div class="hl"></div>
      <div class="panel" dir="${lang === 'he' ? 'rtl' : 'ltr'}" role="dialog">
        <p class="hint">${T.hint}</p>
        <div class="body" hidden>
          <label>${T.selector}</label>
          <textarea spellcheck="false"></textarea>
          <div class="count" aria-live="polite"></div>
          <div class="row">
            <button class="primary save">${T.save}</button>
            <button class="preview">${T.preview}</button>
            <button class="undo" hidden>${T.undo}</button>
            <button class="parent">${T.parent}</button>
            <button class="child">${T.child}</button>
            <button class="next">${T.next}</button>
            <button class="cancel">${T.cancel}</button>
          </div>
        </div>
      </div>`;
    hl = shadow.querySelector('.hl');
    panel = shadow.querySelector('.panel');
    ui = {
      hint: shadow.querySelector('.hint'), body: shadow.querySelector('.body'),
      input: shadow.querySelector('textarea'), count: shadow.querySelector('.count'),
      preview: shadow.querySelector('.preview'), undo: shadow.querySelector('.undo')
    };
    const layer = shadow.querySelector('.layer');
    layer.addEventListener('mousemove', e => { if (!current) outline(under(e)); });
    layer.addEventListener('click', e => { clearPreview(); choose(under(e)); });
    ui.input.addEventListener('input', () => { clearPreview(); updateCount(); });
    shadow.querySelector('.save').addEventListener('click', save);
    ui.preview.addEventListener('click', preview);
    ui.undo.addEventListener('click', clearPreview);
    shadow.querySelector('.cancel').addEventListener('click', stop);
    shadow.querySelector('.parent').addEventListener('click', toParent);
    shadow.querySelector('.child').addEventListener('click', toChild);
    shadow.querySelector('.next').addEventListener('click', toNext);
    document.documentElement.appendChild(host);
  }

  window.__magenPicker = { start };
  start();
})();
