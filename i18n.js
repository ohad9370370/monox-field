// שלוש שפות (האפיון §12). המפתח במילון הוא הטקסט העברי עצמו; מה שאין לו תרגום נשאר בעברית.
//
// ההחלטה: התרגום קורה בשכבת התצוגה ולא בכל מחרוזת בקוד. צופה (MutationObserver) עובר על
// כל טקסט שנכנס לדף ומחליף אותו לפי המילון. מכאן שתי הבטחות האפיון מתקיימות מעצמן:
// - §12.4: הקוד ממשיך לעבוד בעברית, ולכן למסד נכתבת רק עברית — תרגום קורה אך ורק במסך.
// - §12.5: ערך מהמילון נכנס כ-textContent / setAttribute, לעולם לא כ-HTML, ולכן מילון
//   שמתורגמן ערך אינו יכול להזריק תגית.
// ponytail: נתון שזהה במקרה למחרוזת ממשק (תאגיד בשם "פעיל") יתורגם בתצוגה בלבד. אם יפריע —
// data-i18n="off" על האלמנט.
import { DICT } from './i18n-dict.js';
import { esc, formatDay } from './core.js';

export const LANGS = { he: { label: 'עברית', dir: 'rtl' }, en: { label: 'English', dir: 'ltr' }, th: { label: 'ไทย', dir: 'ltr' } };
const KEY = 'monox.lang';
const HEB = /[\u0590-\u05FF]/;

// תבניות עם {0}, {1} — הופכות לביטוי רגולרי פעם אחת. הספציפית קודם (יותר טקסט קבוע):
// "{0} מתוך {1} תאגידים" לפני "{0} מתוך {1}", אחרת הקצרה בולעת ומשאירה "תאגידים" בעברית
export function buildTemplates(dict) {
  const fixed = (k) => k.replace(/\{\d\}/g, '').length;
  return Object.keys(dict).filter((k) => k.includes('{0}')).map((k) => {
    const parts = k.split(/\{\d\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return { key: k, order: [...k.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])), re: new RegExp('^' + parts.join('(.+?)') + '$', 's') };
  }).sort((a, b) => fixed(b.key) - fixed(a.key));
}
const TEMPLATES = buildTemplates(DICT);

// מחרוזת מורכבת ("תאגיד בנייה · פעיל", "(₪ לעובד · תקן 5)", "ראשון 2026-12-27") מתורגמת חלק-חלק.
// המפרידים, התאריכים והמספרים בראש נשארים כמו שהם
const SPLIT = /(\s*·\s*|\s*[():]\s*|\s+—\s+|\s*\d{4}-\d{2}-\d{2}\s*|^\d+\.\s*)/;

// טהורה, לבדיקה: מחרוזת עברית → התרגום, או null אם אין
export function translateText(s, lang, dict = DICT, templates = TEMPLATES) {
  if (lang === 'he' || !s || !HEB.test(s)) return null;
  const whole = (p) => translateWhole(p, lang, dict, templates);
  const exact = dict[s.trim()]?.[lang];
  if (exact) return s.replace(s.trim(), exact);
  // "·" מפריד בין פריטים: כל קטע מתורגם כיחידה ("2 מתוך 10 · תפוקה גבוהה", "· תיעד/ה: דנה").
  // לכן אין במילון מפתח שמכיל "·" — תבנית שחוצה פריטים הייתה בולעת אותם
  const split = s.includes('·') ? pieces(s, DOT, (p) => whole(p) ?? pieces(p, SPLIT, whole)) : null;
  return split ?? whole(s) ?? pieces(s, SPLIT, whole);
}

const DOT = /(\s*·\s*)/;
function pieces(s, re, fn) {
  let changed = false;
  const out = s.split(re).map((p, i) => {
    if (i % 2 || !HEB.test(p)) return p;
    const r = fn(p);
    if (r === null) return p;
    changed = true; return r;
  });
  return changed ? out.join('') : null;
}

function translateWhole(s, lang, dict, templates) {
  const t = s.trim();
  const exact = dict[t]?.[lang];
  if (exact) return s.replace(t, exact);
  for (const tp of templates) {
    const m = t.match(tp.re);
    if (!m || !dict[tp.key]?.[lang]) continue;
    // חלק שהוצב יכול להיות בעצמו מחרוזת ממשק (שם שלב, שפה) — מתורגם אם יש לו ערך
    const vals = {};
    tp.order.forEach((n, i) => { vals[n] = dict[m[i + 1].trim()]?.[lang] || m[i + 1]; });
    return s.replace(t, dict[tp.key][lang].replace(/\{(\d)\}/g, (_, n) => vals[n] ?? ''));
  }
  return null;
}

export const currentLang = () => (LANGS[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : 'he');

const LOCALE = { he: 'he-IL', en: 'en-GB', th: 'th-TH' };
export const locale = () => LOCALE[currentLang()] || 'he-IL';
// תאריכים לתצוגה בשפת המשתמש. מסומנים data-i18n="off" — הם כבר בשפה הנכונה
export const dayText = (iso, opts) => formatDay(iso, locale(), opts);
// OX Agent: [javascript-xss-prevention] התאריך והשעה עוברים esc() לפני שהם נכנסים ל-HTML
export const dayHtml = (iso, opts = {}) => `<span data-i18n="off">${esc(dayText(iso, opts))}${opts.time ? ', ' + esc(opts.time) : ''}</span>`;
export const rangeHtml = (a, b) => `<span data-i18n="off">${esc(dayText(a))} – ${esc(dayText(b))}</span>`;
export const monthText = (iso) => new Date(iso.slice(0, 7) + '-15T12:00:00Z').toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const missing = new Set(); // מחרוזות עבריות שאין להן תרגום — לאיסוף בזמן פיתוח

const ATTRS = ['placeholder', 'aria-label', 'title'];
const SKIP = 'textarea, script, style, [data-i18n="off"]';

function fixText(n, lang) {
  if (n.parentElement?.closest(SKIP)) return;
  const out = translateText(n.nodeValue, lang);
  if (out !== null) n.nodeValue = out;
  else if (HEB.test(n.nodeValue)) missing.add(n.nodeValue.trim());
}

function fixAttrs(el, lang) {
  if (el.closest(SKIP)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const out = translateText(v, lang);
    if (out !== null) { if (out !== v) el.setAttribute(a, out); } else if (HEB.test(v)) missing.add(v.trim());
  }
}

// צומת שנוסף לדף, וכל מה שבתוכו
function fix(node, lang) {
  if (node.nodeType === Node.TEXT_NODE) return fixText(node, lang);
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  fixAttrs(node, lang);
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) fixText(n, lang); else fixAttrs(n, lang);
  }
}

export function startI18n() {
  const lang = currentLang();
  document.documentElement.lang = lang;
  document.documentElement.dir = LANGS[lang].dir;
  window.__i18nMissing = missing;
  if (lang === 'he') return;
  document.title = translateText(document.title, lang) ?? document.title;
  // alert/confirm של הקוד נשארים בעברית בקוד, ומתורגמים כאן בהצגה
  const tr = (msg) => String(msg).split('\n').map((l) => translateText(l, lang) ?? l).join('\n');
  const { alert: a, confirm: c } = window;
  window.alert = (m) => a.call(window, tr(m));
  window.confirm = (m) => c.call(window, tr(m));
  fix(document.body, lang);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') fixAttrs(m.target, lang);
      else m.addedNodes.forEach((n) => fix(n, lang));
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ATTRS });
  // §12.6: התאית לא אומתה בידי מתורגמן — אומרים את זה בתאית עצמה
  if (lang === 'th') {
    const p = document.createElement('p');
    p.className = 'offline'; p.dataset.i18n = 'off'; p.setAttribute('role', 'note');
    p.textContent = 'คำแปลภาษาไทยยังไม่ได้รับการตรวจสอบโดยนักแปล';
    document.body.prepend(p);
  }
}

// בורר השפה: שינוי נשמר במכשיר (לא במשתמש, §12.7) וטוען מחדש
export function langPickerHtml() {
  const lang = currentLang();
  return `<select id="lang" aria-label="שפה · Language · ภาษา" data-i18n="off">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === lang ? 'selected' : ''}>${v.label}</option>`).join('')}</select>`;
}
export function bindLangPicker() {
  document.getElementById('lang')?.addEventListener('change', (e) => { localStorage.setItem(KEY, e.target.value); location.reload(); });
}
