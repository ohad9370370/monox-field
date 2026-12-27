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
