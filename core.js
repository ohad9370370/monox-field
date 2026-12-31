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
  { group: 'צוות', key: 'viewAudit',   label: 'יומן שינויים של המחלקה' },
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
    setAnyDuty: false, manageUsers: false, viewAudit: false,
  };
  const management = {
    viewSchedule: false, viewCalendar: true, viewRotation: true,
    viewPerformance: false, viewCoverage: true, viewRoute: true, viewOverview: true,
    createLandings: true, overrideStaffing: true, closeLandings: true, manageResources: true,
    claimCompanies: false, editAllCompanies: true,
    editRewards: false, approveRewards: false,
    setAnyDuty: false, manageUsers: false, viewAudit: false,
  };
  return { ...(role === 'field' ? field : management) };
}

export function permsForProfile(profile) {
  const key = USER_PROFILES[profile] ? profile : 'field';
  const p = defaultPermsFor(USER_PROFILES[key].role);
  if (key === 'field') return p;
  Object.assign(p, { createLandings: true, overrideStaffing: true, viewCoverage: true, manageResources: true });
  if (key === 'coordinator') return p;
  Object.assign(p, { viewPerformance: true, setAnyDuty: true, viewSchedule: true, viewOverview: true, editRewards: true, approveRewards: true, viewAudit: true });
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
// תאריך לתצוגה: "27 בדצמבר", "יום ראשון, 27 בדצמבר". הנתון נשאר ISO — זו התצוגה בלבד.
// השנה מופיעה רק כשאינה השנה הנוכחית. קלט שאינו תאריך חוזר כמו שהוא
// יחס החתמה מתחת לזה = חלש. מקור אחד לכרטיס התאגיד ולמסך הביצועים
export const WEAK_RATE = 60;

export function formatDay(iso, loc = 'he-IL', { weekday = false, today = todayIso() } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return String(iso ?? '');
  const opts = { day: 'numeric', month: 'long', timeZone: 'UTC' };
  if (weekday) opts.weekday = 'long';
  if (iso.slice(0, 4) !== today.slice(0, 4)) opts.year = 'numeric';
  return new Date(iso + 'T12:00:00Z').toLocaleDateString(loc, opts);
}

export function todayIso(d = new Date()) {
  return d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' }); // "היום" של המחלקה, גם בטלפון שמכוון לאזור אחר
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
  // אותם גבולות כמו בחוקים — הודעה ברורה במקום "אין הרשאה"
  if ((m.participants || []).length > 20) return 'אפשר לרשום עד 20 משתתפים';
  if ((m.accompaniedBy || []).length > 10) return 'אפשר לסמן עד 10 מצטרפים';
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
  if ((f.contacts || []).length > 50) return 'אפשר עד 50 אנשי קשר'; // כמו בחוקים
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
export const WEEKLY_MEETING_TARGET = 4; // רצפה, לא תקרה. ברירת המחדל; כל מחלקה קובעת לעצמה ב-settings
export const meetingTargetFor = (settings) => settings?.targets?.weeklyMeetings ?? WEEKLY_MEETING_TARGET;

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
// plan: לוח הסבב (מזהה → שיבוץ). בלעדיו לא בודקים את פער התורנות
export function landingGaps(ev, today, plan) {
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
  if (plan && SIGNING[ev.domain]?.hasFlight && !airportDutyOn(plan, ev.date)) gaps.push('אף אחד לא משובץ לנתב"ג');
  if (ev.date < today && ev.status === 'scheduled') gaps.push('עבר התאריך ולא דווח סיום');
  return gaps;
}

export function addDays(iso, n) {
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
  const weakRate = sc.rate !== null && sc.rate < WEAK_RATE;
  if (strong && !weakRate) return { tone: 'ok', text: 'מהתאגידים החזקים שלכם.' };
  if (sc.done === 1 && weakRate) return { tone: 'warn', text: `${one} אחת ויחס החתמה חלש. שווה לבדוק למה.` };
  if (weakRate) return { tone: 'warn', text: `יחס החתמה מתחת ל-${WEAK_RATE}%.` };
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

// תיקון דיווח שגוי: מי שדיווח, או מי שפותח נחיתות (מנהל). החוקים אוכפים את אותו דבר
export function canFixReport(ev, me) {
  return ev?.status === 'completed' && can('closeLandings', me)
    && (ev.closedBy === me?.uid || can('createLandings', me));
}

// ---------- ביצועים (האפיון §9.4) ----------
// תאריך של יום מתוך מחרוזת או Timestamp של Firestore
export function isoDay(v) {
  if (!v) return '';
  if (typeof v === 'string') return v.slice(0, 10);
  return v.seconds ? new Date(v.seconds * 1000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' }) : '';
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
  if (!Number.isInteger(t.weeklyMeetings) || t.weeklyMeetings < 1 || t.weeklyMeetings > 50) return 'יעד פגישות בשבוע: מספר שלם בין 1 ל-50';
  return '';
}

// ---------- סיעוד: חשבון ראשון (שאלה פתוחה 1, הוכרעה 2026-12-29) ----------
// בסיעוד אין החתמה קבוצתית. התאגיד עובר אלינו כשנפתח החשבון הראשון של עובד ממנו —
// זה האירוע שמעלה לשלב 7, כמו נחיתה בבנייה. נאכף גם בחוקים (careConverting).
export function firstAccountError(c, date, today) {
  if (c.domain !== 'care') return 'חשבון ראשון רק בסיעוד';
  if (c.firstAccountAt || c.stage === 7) return 'התאגיד כבר פעיל';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return 'תאריך לא תקין';
  if (date > today) return 'אי אפשר לסמן חשבון שעוד לא נפתח';
  return '';
}

// ---------- יומן שינויים (שאלה פתוחה 7, הוכרעה 2026-12-29) ----------
// מנהל מחלקה רואה את רשומות המחלקה שלו; רשומה בלי מחלקה (משתמשים, מאגר משותף) —
// רק מנהל משתמשים. האכיפה בחוקים; זה רק התווית.
export const AUDIT_ACTIONS = {
  'company.create': 'תאגיד חדש', 'company.update': 'עריכת תאגיד', 'company.delete': 'מחיקת תאגיד',
  'company.claim': 'לקיחת בעלות', 'company.release': 'שחרור בעלות', 'company.import': 'ייבוא מהדמו',
  'company.firstAccount': 'חשבון ראשון', 'meeting.create': 'תיעוד פגישה',
  'event.create': 'פתיחת אירוע', 'event.update': 'עריכת אירוע', 'event.cancel': 'ביטול אירוע', 'event.close': 'דיווח סיום', 'event.fix': 'תיקון דיווח',
  'reward.apply': 'תנאי תגמול', 'reward.request': 'בקשת תגמול', 'reward.approve': 'אישור תגמול',
  'reward.reject': 'דחיית תגמול', 'reward.withdraw': 'ביטול בקשת תגמול', 'reward.reset': 'איפוס תגמול', 'settings.update': 'יעדים ותקרות',
  'duty.set': 'שיבוץ בסבב', 'backup.export': 'גיבוי', 'user.create': 'משתמש חדש', 'user.update': 'עריכת משתמש', 'user.remove': 'הסרת גישה',
  'signers.create': 'מחתים חדש', 'signers.update': 'עריכת מחתים', 'translators.create': 'מתורגמן חדש', 'translators.update': 'עריכת מתורגמן',
};

// ---------- סבב: נתב"ג או שטח (האפיון §8.4, §9.3) ----------
export const DUTY = { field: 'יום שטח', airport: 'מנהל נחיתה' };
export const dayPlanId = (uid, date) => `${uid}_${date}`;

export function weekDates(today) {
  const { start } = weekRange(today);
  return [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(start, n));
}
// שבוע עבודה: ראשון עד חמישי
export const workWeek = (today) => weekDates(today).slice(0, 5);

// ימי עבודה בטווח, עד היום (ימי שטח "בפועל" — לא סופרים את העתיד)
export function workDaysIn(range, today) {
  const out = [];
  for (let d = range.start; d <= range.end && d <= today; d = addDays(d, 1)) {
    if (new Date(d + 'T12:00:00Z').getUTCDay() <= 4) out.push(d);
  }
  return out;
}

export function dutyOf(plan, uid, date) {
  return plan[dayPlanId(uid, date)]?.duty === 'airport' ? 'airport' : 'field';
}

export function airportDutyOn(plan, date) {
  return Object.values(plan).some((p) => p.date === date && p.duty === 'airport');
}

export function landingsOn(events, date) {
  return events.filter((e) => e.date === date && e.status !== 'cancelled');
}

// המציאות גוברת על התכנון: יום נתב"ג רק כשיש בו נחיתה, ומי שמנהל נחיתה באותו יום
// נמצא בנתב"ג גם אם לא שובץ. שיבוץ לנתב"ג בלי נחיתה = יום שטח
export function effectiveDay(plan, uid, date, events) {
  const day = landingsOn(events, date);
  if (!day.length) return 'field';
  return dutyOf(plan, uid, date) === 'airport' || day.some((e) => e.agentUid === uid) ? 'airport' : 'field';
}

export function fieldDaysIn(dates, uid, plan, events) {
  return dates.filter((d) => effectiveDay(plan, uid, d, events) === 'field').length;
}

// ---------- יומן (האפיון §9.2) ----------
// מה קורה לאיש שטח בטווח: נחיתות שהוא מנהל, פעולות הבאות בתאגידים שלו,
// פגישות שתועדו, ותורנות נתב"ג
export function calendarItems(uid, from, to, { events, companies, meetings, plan }) {
  const inR = (d) => d && d >= from && d <= to;
  const items = [
    ...events.filter((e) => e.agentUid === uid && e.status !== 'cancelled' && inR(e.date))
      .map((e) => ({ date: e.date, time: e.time || '', kind: 'landing', title: e.companyName, id: e.id, companyId: e.companyId, status: e.status, ev: e })),
    ...companies.filter((c) => c.agentUid === uid && inR(c.nextAction?.date))
      .map((c) => ({ date: c.nextAction.date, time: '', kind: 'action', title: `${c.name}: ${c.nextAction.what || 'פעולה הבאה'}`, id: c.id, companyId: c.id })),
    ...meetings.filter((m) => (m.leadAgentUid === uid || (m.accompaniedBy || []).some((a) => a.uid === uid)) && inR(m.date))
      .map((m) => ({ date: m.date, time: '', kind: 'meeting', title: m.companyName, id: m.companyId + m.date, companyId: m.companyId })),
    ...Object.values(plan || {}).filter((p) => p.uid === uid && p.duty === 'airport' && inR(p.date))
      .map((p) => ({ date: p.date, time: '', kind: 'airport', title: 'תורנות נתב"ג', id: p.date })),
  ];
  const order = { airport: 0, landing: 1, meeting: 2, action: 3 };
  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99') || order[a.kind] - order[b.kind]);
}

// קובץ ICS ליומן של הטלפון. אירוע בלי שעה = יום שלם; עם שעה = שעה אחת, בשעון ישראל
const icsText = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ICS_KIND = { landing: 'נחיתה', action: 'לעשות', meeting: 'פגישה', airport: 'נתב"ג' };
export function buildIcs(items, stampIso) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Monox//Field//HE', 'CALSCALE:GREGORIAN'];
  const stamp = stampIso.replace(/[-:]/g, '').slice(0, 15) + 'Z';
  for (const it of items) {
    const d = it.date.replace(/-/g, '');
    L.push('BEGIN:VEVENT', `UID:${it.kind}-${it.id}-${d}@monox-field`, `DTSTAMP:${stamp}`);
    if (it.time) {
      const [h, m] = it.time.split(':').map(Number);
      // שעה אחרי ההתחלה; נחיתה ב-23:xx מסתיימת למחרת ב-00:xx (לא אירוע באורך אפס)
      const mm = String(m).padStart(2, '0');
      const end = h >= 23 ? `${addDays(it.date, 1).replace(/-/g, '')}T00${mm}00` : `${d}T${String(h + 1).padStart(2, '0')}${mm}00`;
      L.push(`DTSTART;TZID=Asia/Jerusalem:${d}T${it.time.replace(':', '')}00`, `DTEND;TZID=Asia/Jerusalem:${end}`);
    } else {
      L.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${addDays(it.date, 1).replace(/-/g, '')}`);
    }
    L.push(`SUMMARY:${icsText(`${ICS_KIND[it.kind]} — ${it.title}`)}`, 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.join('\r\n');
}

// ---------- תכנון מסלול (האפיון §7.7–7.8) ----------
// הרזולוציה היא יישוב, לא רחוב: אין גיאוקודינג ואין קריאת שרת. שני תאגידים
// באותה עיר הם עצירה אחת. מספיק כדי לענות "באיזה סדר לנסוע", לא לדקות מדויקות
export const CITY_GEO = [
  { city: 'תל אביב', lat: 32.0853, lon: 34.7818, alias: ['ת"א', 'ת״א'] },
  { city: 'רמת גן', lat: 32.0684, lon: 34.8248 },
  { city: 'בני ברק', lat: 32.0809, lon: 34.8338 },
  { city: 'גבעתיים', lat: 32.0723, lon: 34.8122 },
  { city: 'חולון', lat: 32.0158, lon: 34.7874 },
  { city: 'אזור', lat: 32.0197, lon: 34.8003 },
  { city: 'אור יהודה', lat: 32.0300, lon: 34.8500 },
  { city: 'פתח תקוה', lat: 32.0840, lon: 34.8878, alias: ['פתח תקווה', 'פ"ת', 'פ״ת', 'קריית מטלון'] },
  { city: 'ראש העין', lat: 32.0955, lon: 34.9560 },
  { city: 'קרית אונו', lat: 32.0553, lon: 34.8556, alias: ['קריית אונו'] },
  { city: 'יהוד', lat: 32.0333, lon: 34.8917 },
  { city: 'כפר קאסם', lat: 32.1150, lon: 34.9770 },
  { city: 'איירפורט סיטי', lat: 32.0000, lon: 34.8790 },
  { city: 'הרצליה', lat: 32.1624, lon: 34.8447 },
  { city: 'הוד השרון', lat: 32.1500, lon: 34.8900 },
  { city: 'כפר סבא', lat: 32.1750, lon: 34.9070 },
  { city: 'נתניה', lat: 32.3215, lon: 34.8532 },
  { city: 'בני דרור', lat: 32.2600, lon: 34.9100 },
  { city: 'עמק חפר', lat: 32.3600, lon: 34.9000 },
  { city: 'עולש', lat: 32.3300, lon: 34.9500 },
  { city: 'טייבה', lat: 32.2650, lon: 35.0080 },
  { city: 'ראשון לציון', lat: 31.9730, lon: 34.7925, alias: ['ראשל"צ', 'ראשל״צ'] },
  { city: 'רחובות', lat: 31.8942, lon: 34.8117 },
  { city: 'נס ציונה', lat: 31.9300, lon: 34.7990, alias: ['נסציונה'] },
  { city: 'יבנה', lat: 31.8783, lon: 34.7395 },
  { city: 'גדרה', lat: 31.8138, lon: 34.7783 },
  { city: 'כנות', lat: 31.7900, lon: 34.7700 },
  { city: 'חפץ חיים', lat: 31.7800, lon: 34.8100 },
  { city: 'קיבוץ חולדה', lat: 31.8330, lon: 34.8830, alias: ['חולדה'] },
  { city: 'ירושלים', lat: 31.7683, lon: 35.2137, alias: ['ירשולים', 'הר החוצבים'] },
  { city: 'מבשרת ציון', lat: 31.7970, lon: 35.1470 },
  { city: 'מודיעין', lat: 31.8928, lon: 35.0104 },
  { city: 'שילת', lat: 31.9250, lon: 35.0250 },
  { city: 'שער בנימין', lat: 31.8700, lon: 35.2800 },
  { city: 'אשדוד', lat: 31.8014, lon: 34.6435 },
  { city: 'אשקלון', lat: 31.6688, lon: 34.5715 },
  { city: 'קרית גת', lat: 31.6100, lon: 34.7642, alias: ['קריית גת'] },
  { city: 'מבקיעים', lat: 31.6280, lon: 34.5680 },
  { city: 'באר שבע', lat: 31.2530, lon: 34.7915, alias: ['ב"ש', 'ב״ש'] },
  { city: 'עומר', lat: 31.2680, lon: 34.8470 },
  { city: 'נתיבות', lat: 31.4200, lon: 34.5885 },
  { city: 'שדרות', lat: 31.5250, lon: 34.5960 },
  { city: 'נגב מערבי', lat: 31.2100, lon: 34.3300 },
  { city: 'אילת', lat: 29.5577, lon: 34.9519 },
  { city: 'חדרה', lat: 32.4340, lon: 34.9196 },
  { city: 'אור עקיבא', lat: 32.5100, lon: 34.9200 },
  { city: 'קיסריה', lat: 32.5000, lon: 34.8950 },
  { city: 'כפר קרע', lat: 32.5060, lon: 35.0470 },
  { city: 'יקנעם עילית', lat: 32.6600, lon: 35.1100, alias: ['יוקנעם', 'יקנעם'] },
  { city: 'טירת הכרמל', lat: 32.7600, lon: 34.9700 },
  { city: 'חיפה', lat: 32.7940, lon: 34.9896 },
  { city: 'נשר', lat: 32.7700, lon: 35.0400 },
  { city: 'עפולה', lat: 32.6078, lon: 35.2897 },
  { city: 'נוף הגליל', lat: 32.7100, lon: 35.3200 },
  { city: 'נצרת', lat: 32.7000, lon: 35.3000 },
  { city: 'עילוט', lat: 32.7300, lon: 35.2500 },
  { city: 'דיר חנא', lat: 32.8600, lon: 35.3600, alias: ['ד.ר חנא'] },
];
// נקודות מוצא שמקלידים בשם ולא לפי עיר — נבדקות לפני הערים
export const ROUTE_PLACES = [
  { city: 'פארק עופר פתח תקוה', lat: 32.1012, lon: 34.8567, alias: ['פארק עופר', 'עופר פארק'] },
  { city: 'נתב"ג', lat: 32.0004, lon: 34.8706, alias: ['נתב״ג', 'נתבג', 'בן גוריון', 'בן-גוריון'] },
];
export const ROUTE_DEFAULT_FROM = 'פארק עופר פתח תקוה';
export const ROUTE_VISIT_MIN = 48; // 40 לפגישה ועוד 8 לחניה והמתנה

// ההתאמה שנגמרת אחרונה בטקסט מנצחת: "שדרות ירושלים 1 יבנה" היא יבנה,
// ו"אור יהודה" לא נבלעת ב"יהוד"
export function matchPlace(text, extra = []) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  let best = null; let bestEnd = -1; let bestLen = 0;
  for (const p of [...extra, ...CITY_GEO]) {
    for (const al of [p.city, ...(p.alias || [])]) {
      const pos = s.lastIndexOf(al);
      if (pos < 0) continue;
      const end = pos + al.length;
      if (end > bestEnd || (end === bestEnd && al.length > bestLen)) { best = p; bestEnd = end; bestLen = al.length; }
    }
  }
  return best;
}

// דקות נהיגה: קו אוויר × 1.3, ומהירות לפי אורך הקטע
export function legMinutes(a, b) {
  if (!a || !b) return 0;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  const km = 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3;
  if (km < 0.5) return 0;
  const kmh = km < 5 ? 24 : km < 15 ? 38 : km < 40 ? 62 : 82;
  return Math.round((km / kmh) * 60);
}

function routeMinutes(stops, from, to) {
  let total = 0; let prev = from;
  for (const s of stops) { total += legMinutes(prev, s); prev = s; }
  return total + legMinutes(prev, to);
}

// שכן קרוב, ואז 2-opt עד שאין שיפור (נקודות הקצה קבועות)
export function orderStops(stops, from, to) {
  if (stops.length <= 1) return stops.slice();
  const left = stops.slice(); let seq = []; let cur = from;
  while (left.length) {
    let bi = 0; let bd = Infinity;
    left.forEach((s, i) => { const d = legMinutes(cur, s); if (d < bd) { bd = d; bi = i; } });
    seq.push(left[bi]); cur = left[bi]; left.splice(bi, 1);
  }
  let improved = true; let guard = 0;
  while (improved && guard++ < 100) {
    improved = false;
    for (let i = 0; i < seq.length - 1; i++) {
      for (let j = i + 1; j < seq.length; j++) {
        const cand = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)];
        if (routeMinutes(cand, from, to) < routeMinutes(seq, from, to)) { seq = cand; improved = true; }
      }
    }
  }
  return seq;
}

// תאגיד שכתובתו לא זוהתה יוצא ל-skipped ומוצג — לא נעלם בשקט
export function buildRoute(companies, fromText, toText) {
  const from = matchPlace(fromText, ROUTE_PLACES);
  const to = String(toText || '').trim() ? matchPlace(toText, ROUTE_PLACES) : from;
  if (!from) return { error: 'לא זיהינו את נקודת המוצא', stops: [], skipped: [] };
  if (!to) return { error: 'לא זיהינו את נקודת הסיום', stops: [], skipped: [] };
  const skipped = []; const byCity = new Map();
  for (const c of companies) {
    const geo = matchPlace(c.address);
    if (!geo) { skipped.push(c); continue; }
    if (!byCity.has(geo.city)) byCity.set(geo.city, { ...geo, companies: [] });
    byCity.get(geo.city).companies.push(c);
  }
  let prev = from;
  const stops = orderStops([...byCity.values()], from, to).map((s) => {
    const legMin = legMinutes(prev, s); prev = s;
    return { ...s, legMin };
  });
  const backMin = legMinutes(prev, to);
  const visits = stops.reduce((n, s) => n + s.companies.length, 0);
  const driveMin = stops.reduce((n, s) => n + s.legMin, 0) + backMin;
  const workMin = visits * ROUTE_VISIT_MIN;
  return { error: '', from, to, stops, skipped, backMin, driveMin, workMin, totalMin: driveMin + workMin, visits };
}

export function routeMapUrl(r) {
  if (!r || r.error || !r.stops.length) return '';
  const pt = (p) => `${p.lat},${p.lon}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${pt(r.from)}&destination=${pt(r.to)}&waypoints=${encodeURIComponent(r.stops.map(pt).join('|'))}&travelmode=driving`;
}

// ערים שבהן לאיש השטח יש לפחות min תאגידים — יום שטח אחד מכסה כמה ביקורים.
// כל שלב פרט לרדום (8): סינון ל"פעילים" הוציא את שלב 1, רוב הרשימה
export function cityClusters(companies, uid, min = 2) {
  const by = new Map();
  for (const c of companies) {
    if (c.agentUid !== uid || c.stage === 8) continue;
    const geo = matchPlace(c.address);
    if (!geo) continue;
    if (!by.has(geo.city)) by.set(geo.city, []);
    by.get(geo.city).push(c);
  }
  return [...by].filter(([, list]) => list.length >= min)
    .map(([city, list]) => ({ city, companies: list }))
    .sort((a, b) => b.companies.length - a.companies.length || a.city.localeCompare(b.city, 'he'));
}
