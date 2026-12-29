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

export const LANGS = { he: { label: 'עברית', dir: 'rtl' }, en: { label: 'English', dir: 'ltr' }, th: { label: 'ไทย', dir: 'ltr' } };
const KEY = 'monox.lang';
const HEB = /[\u0590-\u05FF]/;

// תבניות עם {0}, {1} — הופכות לביטוי רגולרי פעם אחת
const TEMPLATES = Object.keys(DICT).filter((k) => k.includes('{0}')).map((k) => {
  const parts = k.split(/\{\d\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return { key: k, order: [...k.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])), re: new RegExp('^' + parts.join('(.+?)') + '$', 's') };
});

// מחרוזת מורכבת ("תאגיד בנייה · פעיל", "(₪ לעובד · תקן 5)", "ראשון 2026-12-27") מתורגמת חלק-חלק.
// המפרידים, התאריכים והמספרים בראש נשארים כמו שהם
const SPLIT = /(\s*·\s*|\s*[():]\s*|\s+—\s+|\s*\d{4}-\d{2}-\d{2}\s*|^\d+\.\s*)/;

// טהורה, לבדיקה: מחרוזת עברית → התרגום, או null אם אין
export function translateText(s, lang, dict = DICT, templates = TEMPLATES) {
  if (lang === 'he' || !s || !HEB.test(s)) return null;
  const whole = translateWhole(s, lang, dict, templates);
  if (whole !== null) return whole;
  const parts = s.split(SPLIT);
  if (parts.length < 2) return null;
  let changed = false;
  const out = parts.map((p, i) => {
    if (i % 2 || !HEB.test(p)) return p;
    const r = translateWhole(p, lang, dict, templates);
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
