export const STRINGS = {
  he: {
    appName: 'מגן',
    siteOn: 'החסימה פעילה באתר הזה', siteOff: 'החסימה כבויה באתר הזה', siteNA: 'אי אפשר לחסום בדף הזה',
    hintOn: 'לחיצה תכבה את החסימה באתר', hintOff: 'לחיצה תפעיל את החסימה מחדש',
    pausedBanner: 'החסימה מושהית בכל האתרים', pausedUntil: 'עד {time}', resume: 'חידוש',
    pauseTitle: 'השהיה', pause15: '15 דקות', pause60: 'שעה', pauseInf: 'עד שאחדש',
    thisPage: 'בדף הזה', blockedReq: 'בקשות שנחסמו', hiddenEl: 'אלמנטים שהוסתרו', totalLabel: 'סך הכול מאז {date}',
    mode: 'רמת חסימה', minimal: 'מינימלית', balanced: 'מאוזנת', aggressive: 'אגרסיבית',
    modeMinimal: 'רק שרתי פרסומות מובהקים',
    modeBalanced: 'פרסומות ומעקב, והסתרה באתרים נתמכים',
    modeAggressive: 'מוסיפה חסימת מעקב נרחבת. עלולה לשבור אתרים',
    stealthOn: 'הסתרת החסימה מהאתר: פעילה', stealthOff: 'הסתרת החסימה מהאתר: כבויה',
    stealthHint: 'כבו אם האתר לא עובד כמו שצריך',
    stealthLabel: 'הסתרת החסימה מאתרים', stealthHelp: 'האתר מקבל קבצים ריקים במקום שגיאות, כדי שלא יזהה חוסם. אפשר לכבות לאתר מסוים מהחלון הקופץ.',
    videoLabel: 'דילוג על פרסומות וידאו', videoHelp: 'הסרטון עצמו מתחיל מיד, בנגן רגיל באתרים נתמכים.',
    pick: 'בחירת אלמנט להסתרה', undoLast: 'ביטול הכלל האחרון', openSettings: 'הגדרות',
    reloads: 'הדף נטען מחדש אחרי כל שינוי',

    settingsTitle: 'הגדרות מגן',
    general: 'כללי', language: 'שפה', langAuto: 'אוטומטי', theme: 'מראה', themeAuto: 'לפי המערכת', themeLight: 'בהיר', themeDark: 'כהה',
    debugMode: 'מצב דיבוג', debugHelp: 'כותב לקונסולה (של הדף ושל ה-service worker) מה מוסתר ומה מוסר.',
    loggingLabel: 'שמירת יומן חסימות', loggingHelp: 'היומן נשמר בזיכרון הדפדפן בלבד, בלי פרמטרים מהכתובת, ונמחק בסגירת הדפדפן.',
    lists: 'רשימות סינון',
    listsHelp: 'רשימות מתעדכנות אוטומטית פעם ביום. אם העדכון נכשל, נשארת הגרסה האחרונה שעבדה. נתמכים כללי ||דומיין, קובצי hosts וכללי הסתרה פשוטים; כללים מורכבים מדולגים.',
    listUpdate: 'עדכון עכשיו', updateAll: 'עדכון כל הרשימות', addList: 'הוספת רשימה', add: 'הוספה', remove: 'הסרה',
    listUrl: 'כתובת https של הרשימה', listName: 'שם (לא חובה)',
    lastUpdated: 'עודכן {date}', never: 'עדיין לא עודכנה', rules: '{n} כללים', error: 'שגיאה: {e}',
    truncated: 'הרשימה גדולה מהמגבלה ונחתכה', updating: 'מעדכן…',
    ruleBudget: 'כללי רשת דינמיים בשימוש: {n}', applyError: 'Chrome דחה חלק מהכללים: {e}',
    whitelist: 'אתרים ברשימה לבנה', whitelistHelp: 'באתרים האלה מגן לא חוסם ולא מסתיר. הכתובת כוללת גם תת-דומיינים.',
    hostPlaceholder: 'example.com', noItems: 'אין פריטים',
    customRules: 'כללי הסתרה אישיים', customHelp: 'כללים שנוצרו בבורר האלמנטים.',
    log: 'יומן בקשות שנחסמו',
    logHelp: 'הרשומות האחרונות בלבד. היומן עובד בהתקנה כתיקייה לא ארוזה (Load unpacked).',
    logRefresh: 'רענון', logClear: 'ניקוי', time: 'שעה', type: 'סוג', url: 'כתובת', ruleCol: 'כלל',
    stats: 'סטטיסטיקה', statsNetwork: 'בקשות רשת שנחסמו', statsCosmetic: 'אלמנטים שהוסתרו או הוסרו',
    statsReset: 'איפוס', since: 'מאז {date}',
    privacy: 'פרטיות',
    privacyText: 'הכול רץ מקומית. מגן לא שולח היסטוריית גלישה, כתובות או נתוני שימוש לשום מקום ואין בו חשבון או ניתוח שימוש. הפנייה היחידה לרשת היא הורדת רשימות הסינון שהפעלתם, מהכתובות שמופיעות כאן.'
  },
  en: {
    appName: 'Magen',
    siteOn: 'Blocking is on for this site', siteOff: 'Blocking is off for this site', siteNA: 'Can’t block on this page',
    hintOn: 'Click to turn blocking off for this site', hintOff: 'Click to turn blocking back on',
    pausedBanner: 'Blocking is paused on all sites', pausedUntil: 'until {time}', resume: 'Resume',
    pauseTitle: 'Pause', pause15: '15 minutes', pause60: '1 hour', pauseInf: 'Until I resume',
    thisPage: 'On this page', blockedReq: 'Requests blocked', hiddenEl: 'Elements hidden', totalLabel: 'Total since {date}',
    mode: 'Blocking level', minimal: 'Minimal', balanced: 'Balanced', aggressive: 'Aggressive',
    modeMinimal: 'Clear-cut ad servers only',
    modeBalanced: 'Ads and tracking, plus hiding on supported sites',
    modeAggressive: 'Adds broad tracker blocking. May break sites',
    stealthOn: 'Hide blocking from this site: on', stealthOff: 'Hide blocking from this site: off',
    stealthHint: 'Turn off if the site misbehaves',
    stealthLabel: 'Hide blocking from sites', stealthHelp: 'Sites get empty files instead of errors, so they don’t notice a blocker. Can be turned off per site in the popup.',
    videoLabel: 'Skip video ads', videoHelp: 'The video itself starts right away, in a plain player on supported sites.',
    pick: 'Pick an element to hide', undoLast: 'Undo last rule', openSettings: 'Settings',
    reloads: 'The page reloads after each change',

    settingsTitle: 'Magen settings',
    general: 'General', language: 'Language', langAuto: 'Automatic', theme: 'Appearance', themeAuto: 'Match system', themeLight: 'Light', themeDark: 'Dark',
    debugMode: 'Debug mode', debugHelp: 'Writes what is hidden and removed to the console (page and service worker).',
    loggingLabel: 'Keep a blocked-requests log', loggingHelp: 'The log stays in browser memory only, without query strings, and is erased when the browser closes.',
    lists: 'Filter lists',
    listsHelp: 'Lists update automatically once a day. If an update fails, the last working version stays. Supported: ||domain rules, hosts files and simple hiding rules; complex rules are skipped.',
    listUpdate: 'Update now', updateAll: 'Update all lists', addList: 'Add a list', add: 'Add', remove: 'Remove',
    listUrl: 'List https URL', listName: 'Name (optional)',
    lastUpdated: 'Updated {date}', never: 'Not updated yet', rules: '{n} rules', error: 'Error: {e}',
    truncated: 'List exceeds the limit and was truncated', updating: 'Updating…',
    ruleBudget: 'Dynamic network rules in use: {n}', applyError: 'Chrome rejected some rules: {e}',
    whitelist: 'Allowed sites', whitelistHelp: 'Magen does not block or hide anything on these sites. An entry also covers its subdomains.',
    hostPlaceholder: 'example.com', noItems: 'Nothing here yet',
    customRules: 'Your hiding rules', customHelp: 'Rules created with the element picker.',
    log: 'Blocked-requests log',
    logHelp: 'Most recent entries only. The log works when the extension is loaded unpacked.',
    logRefresh: 'Refresh', logClear: 'Clear', time: 'Time', type: 'Type', url: 'URL', ruleCol: 'Rule',
    stats: 'Statistics', statsNetwork: 'Network requests blocked', statsCosmetic: 'Elements hidden or removed',
    statsReset: 'Reset', since: 'since {date}',
    privacy: 'Privacy',
    privacyText: 'Everything runs locally. Magen sends no browsing history, URLs or usage data anywhere, and has no account or analytics. The only network calls are downloads of the filter lists you enabled, from the addresses shown here.'
  }
};

export function resolveLang(pref) {
  if (pref === 'he' || pref === 'en') return pref;
  return (navigator.language || 'en').toLowerCase().startsWith('he') ? 'he' : 'en';
}

export function t(lang, key, vars = {}) {
  let s = (STRINGS[lang] && STRINGS[lang][key]) ?? STRINGS.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}

export function applyI18n(lang, theme = 'auto') {
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === 'he' ? 'rtl' : 'ltr';
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme; else delete root.dataset.theme;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(lang, el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(lang, el.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(lang, el.dataset.i18nTitle); });
}

export function fmtDate(ts, lang) {
  return new Date(ts).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
