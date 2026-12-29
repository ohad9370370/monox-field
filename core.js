// ליבה טהורה: בלי DOM, בלי Firebase, בלי מצב. רצה גם בדפדפן וגם ב-node --test.

// בריחת HTML לכל ערך שנכנס ל-innerHTML. מהדמו, ובנוסף גרש בודד
// כדי שגם מאפיין בגרשיים בודדים יהיה בטוח.
export function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---------- מחלקות (האפיון §4.1). המפתחות זהים לדמו ----------
export const DOMAINS = {
  building:    { label: 'בנייה ושירותי קרקע' },
  agriculture: { label: 'חקלאות' },
  care:        { label: 'סיעוד ומלונאות' },
};

// ---------- 17 ההרשאות (האפיון §6.1). מועתק מהדמו ----------
export const PERMISSIONS = [
  { group: 'מסכים', key: 'viewSchedule',    label: 'הלו״ז שלי' },
  { group: 'מסכים', key: 'viewCalendar',    label: 'יומן' },
  { group: 'מסכים', key: 'viewRotation',    label: 'סבב' },
  { group: 'מסכים', key: 'viewPerformance', label: 'ביצועים' },
  { group: 'מסכים', key: 'viewCoverage',    label: 'כיסוי נחיתות' },
  { group: 'מסכים', key: 'viewRoute',       label: 'תכנון מסלול' },
  { group: 'מסכים', key: 'viewOverview',    label: 'סקירה כללית' },
  { group: 'נחיתות', key: 'createLandings',   label: 'פתיחת נחיתה' },
  { group: 'נחיתות', key: 'overrideStaffing', label: 'שינוי כמות מחתימים' },
  { group: 'נחיתות', key: 'closeLandings',    label: 'דיווח סיום נחיתה' },
  { group: 'נחיתות', key: 'manageResources',  label: 'ניהול מחתימים ומתורגמנים' },
  { group: 'תאגידים', key: 'claimCompanies',   label: 'לקיחת בעלות' },
  { group: 'תאגידים', key: 'editAllCompanies', label: 'עריכת כל תאגיד' },
  { group: 'תגמולים', key: 'editRewards',    label: 'קביעת תנאי תגמול' },
  { group: 'תגמולים', key: 'approveRewards', label: 'אישור תגמולים' },
  { group: 'צוות', key: 'setAnyDuty',  label: 'שיבוץ אחרים לסבב' },
  { group: 'צוות', key: 'manageUsers', label: 'ניהול משתמשים והרשאות' },
];

// ---------- ארבעה פרופילים (האפיון §3.2) ----------
// הפרופיל הוא ערכת פתיחה, לא כלל קשיח. ההבדל בין מנהל מחלקה להנהלה
// הוא מפתח אחד בדיוק: manageUsers — ויש עליו בדיקה.
export const USER_PROFILES = {
  field:       { label: 'איש/אשת שטח',   role: 'field' },
  coordinator: { label: 'רכז/ת תאגידים', role: 'management' },
  manager:     { label: 'מנהל/ת מחלקה',  role: 'management' },
  exec:        { label: 'הנהלה',         role: 'management' },
};

export function defaultPermsFor(role) {
  const field = {
    viewSchedule: true, viewCalendar: true, viewRotation: true,
    viewPerformance: false, viewCoverage: false, viewRoute: true, viewOverview: false,
    createLandings: false, overrideStaffing: false, closeLandings: true, manageResources: false,
    claimCompanies: true, editAllCompanies: false,
    editRewards: true, approveRewards: false,
    setAnyDuty: false, manageUsers: false,
  };
  const management = {
    viewSchedule: false, viewCalendar: true, viewRotation: true,
    viewPerformance: false, viewCoverage: true, viewRoute: true, viewOverview: true,
    createLandings: true, overrideStaffing: true, closeLandings: true, manageResources: true,
    claimCompanies: false, editAllCompanies: true,
    editRewards: false, approveRewards: false,
    setAnyDuty: false, manageUsers: false,
  };
  return { ...(role === 'field' ? field : management) };
}

export function permsForProfile(profile) {
  const key = USER_PROFILES[profile] ? profile : 'field';
  const p = defaultPermsFor(USER_PROFILES[key].role);
  if (key === 'field') return p;
  Object.assign(p, { createLandings: true, overrideStaffing: true, viewCoverage: true, manageResources: true });
  if (key === 'coordinator') return p;
  Object.assign(p, { viewPerformance: true, setAnyDuty: true, viewSchedule: true, viewOverview: true, editRewards: true, approveRewards: true });
  if (key === 'manager') return p;
  p.manageUsers = true;
  return p;
}

// סדר ההכרעה (§6.2): ערך מפורש תמיד גובר; אחרת ברירת המחדל של הפרופיל.
// נוחות בלבד — האכיפה האמיתית ב-firestore.rules.
export function can(perm, user) {
  if (!user) return false;
  const p = user.perms;
  if (p && typeof p[perm] === 'boolean') return p[perm];
  return !!permsForProfile(user.profile)[perm];
}

// ---------- ניהול משתמשים ----------

// בדיקת טופס משתמש. מחזירה הודעת שגיאה, או '' אם תקין.
// self = הרשומה הנוכחית של המנהל, כשהוא עורך את עצמו.
export function validateUserForm(f, self) {
  const name = (f.name || '').trim();
  if (!name) return 'חסר שם';
  if (name.length > 60) return 'השם ארוך מדי';
  if (f.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return 'המייל לא תקין';
  if (!USER_PROFILES[f.profile]) return 'פרופיל לא מוכר';
  if (!f.domains || f.domains.length === 0) return 'צריך לבחור לפחות מחלקה אחת';
  if (self) {
    // האפיון §6.5: מי שמוריד לעצמו מחלקה או ניהול משתמשים ננעל בחוץ
    if (!f.perms || f.perms.manageUsers !== true) return 'אי אפשר להוריד מעצמך את ניהול המשתמשים';
    if ((self.domains || []).some((d) => !f.domains.includes(d))) return 'אי אפשר להסיר מחלקה מעצמך';
  }
  return '';
}

// מה השתנה ברשומת משתמש — ליומן השינויים. ההרשאות מושוות לפי can(),
// כך ש"מפורש true" מול "ברירת מחדל true" אינו נרשם כשינוי.
export function diffUser(before, after) {
  const out = {};
  for (const k of ['name', 'email', 'profile']) {
    const a = before[k] ?? null, b = after[k] ?? null;
    if (a !== b) out[k] = { from: a, to: b };
  }
  const da = [...(before.domains || [])].sort(), db = [...(after.domains || [])].sort();
  if (da.join() !== db.join()) out.domains = { from: da, to: db };
  const perms = {};
  for (const { key } of PERMISSIONS) {
    const a = can(key, before), b = can(key, after);
    if (a !== b) perms[key] = { from: a, to: b };
  }
  if (Object.keys(perms).length) out.perms = perms;
  return out;
}

// ---------- תאגידים (האפיון §4.4, §5.1, §8.1) ----------

export const SECTORS = {
  construction: { domain: 'building',    label: 'תאגיד בנייה' },
  ground:       { domain: 'building',    label: 'שירותי קרקע' },
  agriculture:  { domain: 'agriculture', label: 'חקלאות' },
  nursing:      { domain: 'care',        label: 'סיעוד' },
  hotel:        { domain: 'care',        label: 'מלונאות' },
};

export function sectorsOf(domain) {
  return Object.keys(SECTORS).filter((k) => SECTORS[k].domain === domain);
}

// סיווג שלא מתאים למחלקה נופל לברירת המחדל *של אותה מחלקה* (§4.4)
export function fitSector(sector, domain) {
  return SECTORS[sector]?.domain === domain ? sector : sectorsOf(domain)[0];
}

export const STAGES = {
  1: 'ליד', 2: 'נוצר קשר', 3: 'פגישה ראשונה', 4: 'בתהליך',
  5: 'סיכום עקרוני', 6: 'ממתין לנחיתה ראשונה', 7: 'פעיל', 8: 'רדום',
};

// שלב 6 הוא היחיד ששמו נגזר מהמחלקה
export function stageLabel(stage, domain) {
  if (Number(stage) !== 6) return STAGES[stage] || '';
  if (domain === 'agriculture') return 'ממתין להחתמה ראשונה';
  if (domain === 'care') return 'ממתין להפעלה';
  return STAGES[6];
}

// ---------- מסע התאגיד: שלב + מצב (האפיון §5) ----------

// שלבים שבהם חובה פעולה הבאה עם תאריך
export const ACTIVE_STAGES = [2, 3, 4, 5, 6];

// מצב שנשמר במסד. "תקוע" ו"באיחור" אינם נשמרים — הם מחושבים
export const HEALTH = { ok: 'תקין', attention: 'דורש טיפול', frozen: 'מוקפא' };
export const FLAGS = { ...HEALTH, stuck: 'תקוע', overdue: 'באיחור' };

export const OUTCOMES = { positive: 'חיובית', neutral: 'ניטרלית', concern: 'דורש טיפול' };

// היום כ-YYYY-MM-DD לפי השעון המקומי (toISOString היה נותן את אתמול אחרי חצות UTC)
export function todayIso(d = new Date()) {
  return d.toLocaleDateString('sv-SE');
}

// תקוע = שלב פעיל בלי פעולה הבאה עם תאריך. מוקפא גובר על הכול.
// ערך מצב לא מוכר מהמסד נקרא כ"תקין" — בדמו ערך כזה הפיל את כל הרינדור.
export function companyFlag(c, today) {
  if (c.health === 'frozen') return 'frozen';
  if (ACTIVE_STAGES.includes(c.stage)) {
    const na = c.nextAction;
    if (!na?.what || !na?.date) return 'stuck';
    if (na.date < today) return 'overdue';
  }
  return HEALTH[c.health] ? c.health : 'ok';
}

// שלבים שאפשר לבחור ביד. 7 ("פעיל") לעולם לא — הוא נגזר מנחיתה ראשונה
// (שלב 5 בתוכנית). מתאגיד פעיל יוצאים רק לרדום.
export function manualStages(current) {
  return current === 7 ? [7, 8] : [1, 2, 3, 4, 5, 6, 8];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function nextActionError(stage, na, today) {
  const what = (na?.what || '').trim();
  if (ACTIVE_STAGES.includes(stage) && (!what || !na?.date)) {
    return 'מלאו פעולה הבאה ותאריך. תאגיד בשלב פעיל בלי פעולה הבאה נחשב תקוע';
  }
  if (what.length > 200) return 'הפעולה הבאה ארוכה מדי';
  if (na?.date && !DATE_RE.test(na.date)) return 'תאריך הפעולה הבאה לא תקין';
  if (na?.date && na.date < today) return 'תאריך הפעולה הבאה כבר עבר';
  return '';
}

// בדיקת טופס פגישה. מחזירה הודעת שגיאה, או '' אם תקין.
export function validateMeeting(m, stageBefore, today) {
  if (!DATE_RE.test(m.date || '')) return 'חסר תאריך פגישה';
  if (m.date > today) return 'אי אפשר לתעד פגישה עתידית';
  const notes = (m.notes || '').trim();
  if (!notes) return 'כתבו סיכום קצר של הפגישה';
  if (notes.length > 5000) return 'הסיכום ארוך מדי';
  if (!OUTCOMES[m.outcome]) return 'בחרו איך הפגישה הסתיימה';
  if (!manualStages(stageBefore).includes(m.stageAfter)) return 'שלב לא מותר';
  if (m.helpNeeded && !(m.helpWhat || '').trim()) return 'כתבו במה צריך עזרה';
  return nextActionError(m.stageAfter, m.nextAction, today);
}

// טלפון לקישור tel: — ספרות ו-+ בלבד
export function telHref(phone) {
  const t = String(phone || '').replace(/[^0-9+]/g, '');
  return t ? `tel:${t}` : '';
}

// טלפון לקישור וואטסאפ: 050-1234567 → 972501234567
export function waHref(phone) {
  let d = String(phone || '').replace(/[^0-9]/g, '');
  if (d.startsWith('0')) d = '972' + d.slice(1);
  return d.length >= 9 ? `https://wa.me/${d}` : '';
}

// חיפוש חופשי: שם, ח"פ, טלפון, כתובת, אנשי קשר. מילים מרובות = כולן חייבות להופיע.
export function searchCompanies(list, q) {
  const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const digits = (s) => String(s || '').replace(/[^0-9]/g, '');
  return list.filter((c) => {
    const hay = [c.name, c.companyNumber, c.address, c.phone, c.notes,
      ...(c.contacts || []).flatMap((p) => [p.name, p.role, p.phone])].join(' ').toLowerCase();
    const hayDigits = digits(hay);
    return words.every((w) => hay.includes(w) || (digits(w).length >= 3 && hayDigits.includes(digits(w))));
  });
}

// מי רשאי לערוך תאגיד. נוחות בלבד — אותו כלל נאכף ב-firestore.rules.
export function canEditCompany(c, user) {
  if (!c || !user) return false;
  if (!(user.domains || []).includes(c.domain)) return false;
  return can('editAllCompanies', user) || c.agentUid === user.uid;
}

export function canClaimCompany(c, user) {
  return !!c && !!user && !c.agentUid && (user.domains || []).includes(c.domain) && can('claimCompanies', user);
}

export function validateCompanyForm(f, existing = [], today = todayIso()) {
  const name = (f.name || '').trim();
  if (!name) return 'חסר שם תאגיד';
  if (name.length > 120) return 'השם ארוך מדי';
  if (!SECTORS[f.sector] || SECTORS[f.sector].domain !== f.domain) return 'הסיווג לא מתאים למחלקה';
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (existing.some((c) => c.id !== f.id && !c.deletedAt && norm(c.name) === norm(name))) return 'כבר יש תאגיד בשם הזה';
  for (const p of f.contacts || []) if (!(p.name || '').trim()) return 'לכל איש קשר צריך שם';
  // שלב ופעולה הבאה נבדקים רק בעריכה (תאגיד חדש תמיד ליד), ורק כשמשהו בהם
  // השתנה — אחרת אי אפשר היה לתקן טלפון בתאגיד שכבר תקוע
  const before = existing.find((c) => c.id === f.id);
  if (before && f.stage !== undefined) {
    if (f.stage !== before.stage && !manualStages(before.stage).includes(f.stage)) return 'שלב לא מותר';
    if (f.health && !HEALTH[f.health]) return 'מצב לא מוכר';
    const touched = f.stage !== before.stage
      || (f.nextAction?.what || '') !== (before.nextAction?.what || '')
      || (f.nextAction?.date || '') !== (before.nextAction?.date || '');
    if (touched) return nextActionError(f.stage, f.nextAction, today);
  }
  return '';
}

// JSON שלא תלוי בסדר המפתחות: Firestore מחזיר מפות בסדר שונה ממה שנכתב,
// ובלי זה כל עריכה נרשמה ביומן כשינוי באנשי הקשר ובמיילים
function stableJson(v) {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

// מה השתנה ברשומה — ליומן השינויים
export function diffFields(before, after, keys) {
  const out = {};
  for (const k of keys) {
    const a = before?.[k] ?? null, b = after?.[k] ?? null;
    if (stableJson(a) !== stableJson(b)) out[k] = { from: a, to: b };
  }
  return out;
}

// ---------- ייבוא מהדמו ----------

// מהדמו: סטטוס ישן → שלב (LEGACY_STAGE_MAP)
const LEGACY_STAGE = { prospect: 1, contacted: 2, scheduled: 3, attention: 4, active: 7, converted: 7 };

// RTDB מחזיר מערך, מערך עם חורים, או אובייקט — לפי איך שנשמר
export function listFrom(raw) {
  return (Array.isArray(raw) ? raw : Object.values(raw || {})).filter((x) => x && typeof x === 'object');
}

// מזהה מסמך יציב: אותו תאגיד מקבל אותו מזהה בכל הרצה, ולכן ייבוא חוזר לא משכפל
export function demoDocId(c) {
  const raw = String(c.id ?? '').trim();
  const id = raw || `noid-${String(c.name || '').trim()}`;
  const safe = id.replace(/\//g, '_');
  return (safe === '.' || safe === '..' || safe.startsWith('__') || safe === 'noid-') ? null : safe.slice(0, 200);
}

// רשומת דמו → שדות התאגיד החדש. פונקציה טהורה; חותמות הזמן והכותב
// נוספים בזמן הכתיבה. כללי המיגרציה (האפיון §11.3): לא ממציאה ערכים —
// מה שלא ידוע נשאר ריק — והרשומה המקורית נשמרת שלמה ב-legacy, כך
// שאפשר לשחזר כל שדה גם אם המיפוי כאן טעה.
export function companyFromDemo(c, uidByName = {}) {
  const str = (v, max = 500) => (v === null || v === undefined ? '' : String(v)).trim().slice(0, max);
  const domain = DOMAINS[c.domain] ? c.domain : 'building';
  const stage = Number.isInteger(c.stage) && c.stage >= 1 && c.stage <= 8
    ? c.stage
    : (LEGACY_STAGE[c.status] || (c.type === 'existing' ? 7 : 1));
  const agentUid = (c.agent && uidByName[c.agent]) || '';
  const emails = c.emails && typeof c.emails === 'object'
    ? { accounts: str(c.emails.accounts, 120), billing: str(c.emails.billing, 120) }
    : { accounts: str(c.email, 120), billing: '' };
  const contacts = listFrom(c.contacts).slice(0, 50).map((p, i) => ({
    id: str(p.id, 40) || `c${i + 1}`,
    name: str(p.name, 80), role: str(p.role, 80), phone: str(p.phone, 30), email: str(p.email, 120),
  }));
  return {
    name: str(c.name, 120).replace(/\s+/g, ' ') || '(ללא שם)',
    domain,
    sector: fitSector(c.sector, domain),
    stage,
    agentUid,
    agentName: agentUid ? str(c.agent, 60) : '',
    companyNumber: str(c.companyNumber, 20),
    address: str(c.address, 200),
    phone: str(c.phone, 30),
    emails,
    contacts,
    notes: str(c.notes, 5000),
    legacy: JSON.stringify(c),
  };
}

// הודעת שגיאה בעברית לקוד שגיאה של Firebase Auth
export function authErrorText(code) {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'מייל או סיסמה שגויים';
    case 'auth/missing-password':
      return 'צריך להקליד סיסמה';
    case 'auth/too-many-requests':
      return 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות';
    case 'auth/network-request-failed':
      return 'אין חיבור לאינטרנט';
    case 'auth/user-disabled':
      return 'המשתמש חסום. פנו למנהל';
    case 'auth/email-already-in-use':
      return 'המייל כבר רשום. אם יש לו מזהה (UID), הדביקו אותו בשדה "מזהה קיים"';
    case 'auth/weak-password':
      return 'הסיסמה חלשה מדי';
    default:
      return 'משהו השתבש. נסו שוב';
  }
}

// ---------- היום שלי (האפיון §9.1) ----------
export const WEEKLY_MEETING_TARGET = 4; // רצפה, לא תקרה. זהה בכל המחלקות היום

// שבוע עבודה ישראלי: ראשון עד שבת. חישוב ב-UTC בצהריים — בלי הפתעות שעון קיץ
export function weekRange(today) {
  const d = new Date(today + 'T12:00:00Z');
  const day = (n) => new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10);
  return { start: day(-d.getUTCDay()), end: day(6 - d.getUTCDay()) };
}

// פגישה נספרת למי שמוביל את התאגיד, גם כשמישהו אחר תיעד אותה
export function meetingsInWeek(list, uid, today) {
  const { start, end } = weekRange(today);
  return list.filter((m) => m.leadAgentUid === uid && m.date >= start && m.date <= end).length;
}

// מה שלא מטופל עולה לראש. בתוך אותו מצב — לפי תאריך הפעולה הבאה, בלי תאריך בסוף
const URGENCY = { overdue: 0, stuck: 1, attention: 2, ok: 3, frozen: 4 };
export function byUrgency(list, today) {
  return list
    .map((c) => ({ c, f: URGENCY[companyFlag(c, today)], d: c.nextAction?.date || '9999' }))
    .sort((a, b) => a.f - b.f || a.d.localeCompare(b.d) || a.c.name.localeCompare(b.c.name, 'he'))
    .map((x) => x.c);
}

// ---------- אירועי החתמה (האפיון §4.2, §5.2, §7.1, §7.6) ----------
// בבנייה ובחקלאות יש אירוע החתמה מרוכז; בסיעוד אין, והמסכים שלו לא קיימים שם.
export const SIGNING = {
  building:    { label: 'נחיתה', plural: 'נחיתות', hasFlight: true, ratio: 6 },
  agriculture: { label: 'החתמה', plural: 'החתמות', hasFlight: false, ratio: 6 },
};
export function hasSigning(domain) { return Boolean(SIGNING[domain]); }
function signLabel(domain) { return (SIGNING[domain] || SIGNING.building).label; }
function signPlural(domain) { return (SIGNING[domain] || SIGNING.building).plural; }

export function signersNeededFor(workerCount, domain) {
  const n = Number(workerCount) || 0;
  return n <= 0 ? 0 : Math.ceil(n / (SIGNING[domain] || SIGNING.building).ratio);
}

// הלאום בנחיתה אינו שם השפה — "הודו" אינו "הינדית". מועתק מהדמו
export const NATION_LANGS = {
  'הודו': ['הינדית', 'אנגלית', "פנג'אבית", 'טמילית'],
  'סין': ['סינית', 'מנדרינית'],
  'מולדובה': ['רומנית', 'רוסית'],
  'אוקראינה': ['אוקראינית', 'רוסית'],
  'רוסיה': ['רוסית'],
  'סרי לנקה': ['סינהלית', 'טמילית', 'אנגלית'],
  'נפאל': ['נפאלית'],
  'תאילנד': ['תאית'],
  'אוזבקיסטן': ['אוזבקית', 'רוסית'],
  'טורקיה': ['טורקית'],
  'פיליפינים': ['טגלוג', 'אנגלית'],
  'מרוקו': ['ערבית', 'צרפתית'],
};

export function langsForNationality(nat) {
  const n = String(nat || '').trim();
  if (!n) return [];
  const key = Object.keys(NATION_LANGS).find((k) => n.includes(k) || k.includes(n));
  return key ? NATION_LANGS[key] : [];
}

// כשאחד הנתונים חסר — לא מכריעים. מיפוי חסר אינו אזהרה
export function translatorMatch(language, nat) {
  const langs = langsForNationality(nat);
  const mine = String(language || '').trim();
  if (!langs.length || !mine) return 'unknown';
  return langs.some((l) => mine.includes(l) || l.includes(mine)) ? 'match' : 'mismatch';
}

// הפערים בנחיתה אחת. ריק = מכוסה.
// ponytail: הפער "אף אחד לא משובץ לנתב"ג" נשען על לוח הסבב — נכנס בשלב 6
export function landingGaps(ev, today) {
  const gaps = [];
  const missing = (Number(ev.signersNeeded) || 0) - (ev.signers || []).length;
  if (missing === 1) gaps.push('חסר מחתים אחד');
  else if (missing > 1) gaps.push(`חסרים ${missing} מחתימים`);
  if (!ev.translator?.name) gaps.push('אין מתורגמן');
  else if (translatorMatch(ev.translator.language, ev.nationality) === 'mismatch') {
    gaps.push(`המתורגמן דובר ${ev.translator.language} ולא את שפת ${String(ev.nationality).trim()}`);
  }
  if (!ev.agentUid) gaps.push(`אין מנהל ${signLabel(ev.domain)}`);
  if (!ev.workerCount) gaps.push('לא ידוע כמה עובדים');
  if (ev.date < today && ev.status === 'scheduled') gaps.push('עבר התאריך ולא דווח סיום');
  return gaps;
}

function addDays(iso, n) {
  return new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}

// מה שמסך הכיסוי עוסק בו: שבועיים קדימה, ועבר שלא נסגר
export function coverageWindow(events, today) {
  const horizon = addDays(today, 14);
  return events
    .filter((e) => e.status !== 'cancelled' && e.date <= horizon && (e.date >= today || e.status === 'scheduled'))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
}

// ---------- ניקוד תאגיד (האפיון §7.2–7.4) ----------
// מכל האירועים, פעם אחת לכל ציור. רק מי שכבר הפיק חשבונות מדורג:
// היעדר תפוקה הוא היעדר נתונים, לא מקום אחרון.
export function scoreboard(events) {
  const byId = {};
  for (const e of events) {
    if (e.status === 'cancelled' || !e.companyId) continue;
    const s = byId[e.companyId] ??= { planned: 0, expected: 0, done: 0, arrived: 0, accounts: 0, lastLanding: '' };
    s.planned++;
    s.expected += Number(e.workerCount) || 0;
    if (e.date > s.lastLanding) s.lastLanding = e.date;
    if (e.status === 'completed') {
      s.done++;
      s.arrived += Number(e.arrived) || 0;
      s.accounts += Number(e.signedTotal) || 0;
    }
  }
  const ranked = Object.keys(byId).filter((id) => byId[id].accounts > 0)
    .sort((a, b) => byId[b].accounts - byId[a].accounts);
  ranked.forEach((id, i) => { byId[id].rank = i + 1; });
  return { byId, rankedCount: ranked.length };
}

export function companyScore(board, id) {
  const s = board.byId[id] || { planned: 0, expected: 0, done: 0, arrived: 0, accounts: 0, lastLanding: '' };
  return { ...s, rank: s.rank || null, of: board.rankedCount, rate: s.arrived ? Math.round((s.accounts / s.arrived) * 100) : null };
}

export const VALUE_TIERS = { high: 'תפוקה גבוהה', mid: 'תפוקה בינונית', low: 'תפוקה נמוכה', none: 'טרם הפיק' };
export function valueTier(sc) {
  if (!sc.accounts) return 'none';
  if (sc.rank <= Math.ceil(sc.of * 0.2)) return 'high';
  if (sc.rank <= Math.ceil(sc.of * 0.6)) return 'mid';
  return 'low';
}

// משפט אחד על מה שהמספרים אומרים. "צמרת" = מקום ≤ max(10, 15%) — במחלקה קטנה לא רק הראשון חזק
export function scoreVerdict(sc, domain) {
  const one = signLabel(domain), many = signPlural(domain);
  if (!sc.planned) return { tone: 'none', text: `עדיין לא הייתה ${one}. אין נתוני תפוקה.` };
  if (!sc.done) {
    return { tone: 'none', text: sc.planned === 1 ? `${one} אחת נקבעה ולא נסגרה בדיווח.` : `${sc.planned} ${many} נקבעו, אף אחת לא נסגרה בדיווח.` };
  }
  const strong = sc.rank && sc.rank <= Math.max(10, Math.ceil(sc.of * 0.15));
  const weakRate = sc.rate !== null && sc.rate < 60;
  if (strong && !weakRate) return { tone: 'ok', text: 'מהתאגידים החזקים שלכם.' };
  if (sc.done === 1 && weakRate) return { tone: 'warn', text: `${one} אחת ויחס החתמה חלש. שווה לבדוק למה.` };
  if (weakRate) return { tone: 'warn', text: 'יחס החתמה מתחת ל-60%.' };
  if (sc.done === 1) return { tone: 'warn', text: `${one} אחת בלבד עד כה.` };
  return { tone: 'ok', text: `${sc.done} ${many} שנסגרו בדיווח.` };
}

// ---------- טפסי נחיתה ----------
const isCount = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;

export function validateEvent(f, today, isNew = true) {
  if (!f.companyId) return 'בחרו תאגיד';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) return 'תאריך לא תקין';
  if (isNew && f.date < today) return 'אי אפשר לפתוח נחיתה בתאריך שעבר';
  if (f.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time)) return 'שעה לא תקינה';
  if (!isCount(f.workerCount, 500)) return 'מספר עובדים: מספר שלם בין 0 ל-500';
  if (!isCount(f.signersNeeded, 100)) return 'מספר מחתימים לא תקין';
  if ((f.signers || []).length > f.signersNeeded) return `שובצו ${f.signers.length} מחתימים, ונדרשים רק ${f.signersNeeded}`;
  for (const [k, max] of [['nationality', 40], ['flightNumber', 20], ['contactPerson', 80], ['notes', 2000]]) {
    if ((f[k] || '').length > max) return 'אחד השדות ארוך מדי';
  }
  return '';
}

export function validateClose(f) {
  if (!isCount(f.arrived, 1000)) return 'כמה הגיעו: מספר שלם';
  if (f.signerResults.some((r) => !isCount(r.signed, 1000))) return 'מספר החתמות לכל מחתים: מספר שלם';
  const total = f.signerResults.reduce((s, r) => s + r.signed, 0);
  if (total > f.arrived) return `סך ההחתמות (${total}) גדול ממספר העובדים שהגיעו (${f.arrived})`;
  if ((f.landingNotes || '').length > 2000) return 'ההערות ארוכות מדי';
  return '';
}

// ---------- ביצועים (האפיון §9.4) ----------
// תאריך של יום מתוך מחרוזת או Timestamp של Firestore
export function isoDay(v) {
  if (!v) return '';
  if (typeof v === 'string') return v.slice(0, 10);
  return v.seconds ? new Date(v.seconds * 1000).toLocaleDateString('sv-SE') : '';
}

export function periodRange(mode, today) {
  if (mode === 'week') return weekRange(today);
  const [y, m] = today.split('-').map(Number);
  const first = mode === 'quarter' ? Math.floor((m - 1) / 3) * 3 + 1 : m;
  const last = mode === 'quarter' ? first + 2 : m;
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, last, 0)).getUTCDate();
  return { start: `${y}-${pad(first)}-01`, end: `${y}-${pad(last)}-${pad(lastDay)}` };
}

// דוח לאיש שטח אחד בתקופה. מקבל את הנתונים במפורש — בלי מצב גלובלי
export function agentReport(uid, range, { companies, meetings, events, today }) {
  const inRange = (d) => d >= range.start && d <= range.end;
  const led = meetings.filter((m) => m.leadAgentUid === uid && inRange(m.date));
  const landings = events.filter((e) => e.agentUid === uid && e.status === 'completed' && inRange(e.date));
  const signed = landings.reduce((s, e) => s + (Number(e.signedTotal) || 0), 0);
  const arrived = landings.reduce((s, e) => s + (Number(e.arrived) || 0), 0);
  const mine = companies.filter((c) => c.agentUid === uid);
  return {
    led: led.length,
    accompanied: meetings.filter((m) => inRange(m.date) && (m.accompaniedBy || []).some((a) => a.uid === uid)).length,
    advances: led.filter((m) => m.stageAfter > m.stageBefore).length,
    landings: landings.length, signed, arrived,
    rate: arrived ? Math.round((signed / arrived) * 100) : null,
    // תאגיד שהיה פעיל לפני המערכת אין לו convertedAt — לא נספר כהמרה
    converted: mine.filter((c) => c.stage === 7 && c.convertedAt && inRange(c.convertedAt)),
    // תאגידים מיובאים (legacy) אינם לידים חדשים — תאריך היצירה שלהם הוא יום הייבוא
    newLeads: mine.filter((c) => !c.legacy && inRange(isoDay(c.createdAt))).length,
    pipeline: mine.length,
    stuck: mine.filter((c) => ['stuck', 'overdue'].includes(companyFlag(c, today))),
    helps: led.filter((m) => m.helpNeeded),
  };
}

// אנשי השטח שמופיעים בנתונים. איש שטח לא קורא את רשימת המשתמשים, ולכן זה המקור
export function knownAgents(companies, meetings, events) {
  const map = new Map();
  const add = (uid, name) => { if (uid && !map.has(uid)) map.set(uid, name || ''); };
  companies.forEach((c) => add(c.agentUid, c.agentName));
  meetings.forEach((m) => { add(m.leadAgentUid, m.leadAgentName); (m.accompaniedBy || []).forEach((a) => add(a.uid, a.name)); });
  events.forEach((e) => add(e.agentUid, e.agentName));
  return [...map].map(([uid, name]) => ({ uid, name })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
}

// ---------- תנאי תגמול (האפיון §8.3) ----------
// מה שהסכמנו לתת לתאגיד. התקרות חלות על מי שאין לו approveRewards
export const REWARD_PARTS = [
  { key: 'salary', label: 'העברת שכר', unit: '₪ לעובד', std: 5, step: 1 },
  { key: 'topup', label: 'טעינת סלולר', unit: '₪ לעובד', std: 10, step: 1 },
  { key: 'transferPct', label: 'העברות לחו״ל', unit: '% מסך ההעברות', std: 0.3, step: 0.1 },
];
export const DEFAULT_REWARD_CAPS = { salary: 5, topup: 10, transferPct: 0.4 };

export function capsFor(settings) {
  return { ...DEFAULT_REWARD_CAPS, ...(settings?.rewardCaps || {}) };
}

export function rewardOverCap(proposed, caps) {
  return REWARD_PARTS.filter((p) => Number(proposed[p.key]) > Number(caps[p.key])).map((p) => p.key);
}

// היעדר תנאים קודמים אינו העלאה — זו הזנה ראשונה
export function rewardIsIncrease(current, proposed) {
  if (!current) return false;
  return REWARD_PARTS.some((p) => Number(proposed[p.key]) > (Number(current[p.key]) || 0));
}

export function rewardSubmitOutcome(current, proposed, canApprove, caps) {
  if (canApprove) return { action: 'apply' };
  const over = rewardOverCap(proposed, caps);
  if (over.length) return { action: 'blocked', fields: over };
  return { action: rewardIsIncrease(current, proposed) ? 'request' : 'apply' };
}

export function validateRewards(r) {
  const ok = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
  if (!ok(r.salary, 1000) || !ok(r.topup, 1000)) return 'סכום לעובד: מספר בין 0 ל-1000';
  if (!ok(r.transferPct, 10)) return 'אחוז העברות: מספר בין 0 ל-10';
  return '';
}

export function validateSettings(s) {
  const err = validateRewards(s.rewardCaps);
  if (err) return err;
  const t = s.targets;
  if (![t.monthlyLeads, t.quarterlyConversions].every((n) => Number.isInteger(n) && n >= 0 && n <= 1000)) return 'יעד: מספר שלם (0 = אין יעד)';
  return '';
}
