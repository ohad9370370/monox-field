import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, PERMISSIONS, USER_PROFILES, defaultPermsFor, permsForProfile, can, authErrorText, validateUserForm, diffUser } from './core.js';
import { weekRange, meetingsInWeek, byUrgency } from './core.js';

const okForm = { name: 'עידו', email: 'ido@example.com', profile: 'field', domains: ['building'], perms: permsForProfile('field') };

test('validateUserForm: טופס תקין עובר', () => {
  assert.equal(validateUserForm(okForm), '');
  assert.equal(validateUserForm({ ...okForm, email: undefined }), ''); // עריכה — המייל לא נשלח
});

test('validateUserForm: חוסרים נתפסים', () => {
  assert.notEqual(validateUserForm({ ...okForm, name: '  ' }), '');
  assert.notEqual(validateUserForm({ ...okForm, email: 'לא-מייל' }), '');
  assert.notEqual(validateUserForm({ ...okForm, profile: 'boss' }), '');
  assert.notEqual(validateUserForm({ ...okForm, domains: [] }), '');
});

test('validateUserForm: מנהל לא נועל את עצמו בחוץ', () => {
  const self = { profile: 'exec', domains: ['building', 'care'], perms: { manageUsers: true } };
  const form = { name: 'אוהד', profile: 'exec', domains: ['building', 'care'], perms: permsForProfile('exec') };
  assert.equal(validateUserForm(form, self), '');
  assert.match(validateUserForm({ ...form, perms: { ...form.perms, manageUsers: false } }, self), /ניהול המשתמשים/);
  assert.match(validateUserForm({ ...form, domains: ['building'] }, self), /מחלקה/);
  assert.equal(validateUserForm({ ...form, domains: ['building', 'care', 'agriculture'] }, self), ''); // הוספה מותרת
});

test('diffUser: רק מה שהשתנה, וברירת מחדל ≠ שינוי', () => {
  const before = { name: 'אוהד', profile: 'exec', domains: ['care', 'building'], perms: { manageUsers: true } };
  const same = { name: 'אוהד', profile: 'exec', domains: ['building', 'care'], perms: permsForProfile('exec') };
  assert.deepEqual(diffUser(before, same), {});
  const changed = { ...same, name: 'אוהד כ', perms: { ...same.perms, approveRewards: false } };
  assert.deepEqual(diffUser(before, changed), {
    name: { from: 'אוהד', to: 'אוהד כ' },
    perms: { approveRewards: { from: true, to: false } },
  });
});

test('esc: בורח מכל תו מסוכן', () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
});

test('esc: ריק ולא-מחרוזת', () => {
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
  assert.equal(esc('תאגיד א'), 'תאגיד א');
});

test('הרשאות: 18 מפתחות (17 מהדמו + יומן שינויים, שלב 8), וכל פרופיל מגדיר את כולם', () => {
  const keys = PERMISSIONS.map((p) => p.key);
  assert.equal(keys.length, 18);
  assert.equal(new Set(keys).size, 18);
  for (const profile of Object.keys(USER_PROFILES)) {
    assert.deepEqual(Object.keys(permsForProfile(profile)).sort(), [...keys].sort(), profile);
  }
});

test('הנהלה = מנהל מחלקה + manageUsers, ותו לא', () => {
  const exec = permsForProfile('exec');
  const manager = permsForProfile('manager');
  const diff = Object.keys(exec).filter((k) => exec[k] !== manager[k]);
  assert.deepEqual(diff, ['manageUsers']);
  assert.equal(exec.manageUsers, true);
});

test('איש שטח לא מנהל משתמשים; פרופיל לא מוכר = איש שטח', () => {
  assert.equal(permsForProfile('field').manageUsers, false);
  assert.deepEqual(permsForProfile('???'), defaultPermsFor('field'));
});

test('can: ערך מפורש גובר על הפרופיל, בשני הכיוונים', () => {
  assert.equal(can('manageUsers', { profile: 'exec' }), true);
  assert.equal(can('manageUsers', { profile: 'exec', perms: { manageUsers: false } }), false);
  assert.equal(can('viewPerformance', { profile: 'field', perms: { viewPerformance: true } }), true);
  assert.equal(can('manageUsers', null), false);
});

test('authErrorText: סיסמה שגויה ומשתמש לא קיים נראים אותו דבר', () => {
  assert.equal(authErrorText('auth/invalid-credential'), authErrorText('auth/user-not-found'));
  assert.equal(authErrorText('auth/something-new'), 'משהו השתבש. נסו שוב');
});

// ---------- תאגידים ----------
import { SECTORS, sectorsOf, fitSector, stageLabel, telHref, waHref, searchCompanies, canEditCompany, canClaimCompany, validateCompanyForm, diffFields } from './core.js';

test('סיווג: לכל מחלקה יש סיווג, וסיווג זר נופל לברירת המחדל שלה', () => {
  for (const d of ['building', 'agriculture', 'care']) assert.ok(sectorsOf(d).length > 0, d);
  assert.equal(fitSector('ground', 'building'), 'ground');
  assert.equal(fitSector('nursing', 'building'), 'construction');
  assert.equal(fitSector(undefined, 'care'), 'nursing');
  assert.equal(Object.keys(SECTORS).length, 5);
});

test('stageLabel: שלב 6 לפי מחלקה', () => {
  assert.equal(stageLabel(6, 'building'), 'ממתין לנחיתה ראשונה');
  assert.equal(stageLabel(6, 'agriculture'), 'ממתין להחתמה ראשונה');
  assert.equal(stageLabel(6, 'care'), 'ממתין להפעלה');
  assert.equal(stageLabel(7, 'care'), 'פעיל');
  assert.equal(stageLabel(99, 'building'), '');
});

test('קישורי טלפון ווואטסאפ', () => {
  assert.equal(telHref('050-123 4567'), 'tel:0501234567');
  assert.equal(waHref('050-123 4567'), 'https://wa.me/972501234567');
  assert.equal(waHref('+972 50 1234567'), 'https://wa.me/972501234567');
  assert.equal(waHref(''), '');
  assert.equal(telHref('"><script>'), ''); // שום דבר חוץ מספרות לא נכנס ל-href
});

const companies = [
  { id: 'a', name: 'אלפא כוח אדם', phone: '03-5551234', address: 'הרצל 1 חולון', contacts: [{ name: 'משה', phone: '052-7654321' }] },
  { id: 'b', name: 'בטא שירותים', companyNumber: '515123456', address: 'ויצמן 5 חיפה', contacts: [] },
];

test('searchCompanies: שם, עיר, איש קשר, וטלפון בלי מקפים', () => {
  assert.deepEqual(searchCompanies(companies, '').map((c) => c.id), ['a', 'b']);
  assert.deepEqual(searchCompanies(companies, 'חיפה').map((c) => c.id), ['b']);
  assert.deepEqual(searchCompanies(companies, 'משה').map((c) => c.id), ['a']);
  assert.deepEqual(searchCompanies(companies, '0527654321').map((c) => c.id), ['a']);
  assert.deepEqual(searchCompanies(companies, 'אלפא חולון').map((c) => c.id), ['a']);
  assert.deepEqual(searchCompanies(companies, 'אלפא חיפה').map((c) => c.id), []);
});

test('canEditCompany / canClaimCompany: בעלות, הרשאה ומחלקה', () => {
  const field = { uid: 'u1', profile: 'field', domains: ['building'] };
  const coord = { uid: 'u2', profile: 'coordinator', domains: ['building'] };
  const mine = { domain: 'building', agentUid: 'u1' };
  const other = { domain: 'building', agentUid: 'u9' };
  const free = { domain: 'building', agentUid: '' };
  const care = { domain: 'care', agentUid: 'u1' };
  assert.equal(canEditCompany(mine, field), true);
  assert.equal(canEditCompany(other, field), false);
  assert.equal(canEditCompany(other, coord), true);    // editAllCompanies
  assert.equal(canEditCompany(care, field), false);    // מחוץ למחלקה — גם אם שלו
  assert.equal(canClaimCompany(free, field), true);
  assert.equal(canClaimCompany(free, coord), false);   // לרכז אין claimCompanies
  assert.equal(canClaimCompany(mine, field), false);   // כבר משויך
});

test('validateCompanyForm: שם, סיווג וכפילות', () => {
  const ok = { name: 'גמא', domain: 'building', sector: 'construction', contacts: [] };
  assert.equal(validateCompanyForm(ok, companies), '');
  assert.notEqual(validateCompanyForm({ ...ok, name: ' ' }), '');
  assert.match(validateCompanyForm({ ...ok, sector: 'nursing' }), /סיווג/);
  assert.match(validateCompanyForm({ ...ok, name: '  אלפא   כוח אדם ' }, companies), /כבר יש/);
  assert.equal(validateCompanyForm({ ...ok, id: 'a', name: 'אלפא כוח אדם' }, companies), ''); // עריכת עצמו
  assert.match(validateCompanyForm({ ...ok, contacts: [{ name: '' }] }), /איש קשר/);
});

test('diffFields: רק שדות שהשתנו, כולל מערכים', () => {
  const a = { name: 'א', contacts: [{ name: 'משה' }], phone: '1' };
  const b = { name: 'א', contacts: [{ name: 'משה' }, { name: 'דנה' }], phone: '1' };
  assert.deepEqual(Object.keys(diffFields(a, b, ['name', 'contacts', 'phone'])), ['contacts']);
  assert.deepEqual(diffFields(a, a, ['name', 'contacts']), {});
});

test('diffFields: סדר מפתחות שונה (כמו ש-Firestore מחזיר) אינו שינוי', () => {
  const stored = { emails: { billing: '', accounts: 'a@x' }, contacts: [{ phone: '1', id: 'c1', name: 'משה' }] };
  const form = { emails: { accounts: 'a@x', billing: '' }, contacts: [{ id: 'c1', name: 'משה', phone: '1' }] };
  assert.deepEqual(diffFields(stored, form, ['emails', 'contacts']), {});
});

// ---------- ייבוא מהדמו ----------
import { listFrom, demoDocId, companyFromDemo } from './core.js';

test('listFrom: מערך, מערך עם חורים, אובייקט', () => {
  assert.equal(listFrom([{ a: 1 }, null, { b: 2 }]).length, 2);
  assert.equal(listFrom({ x: { a: 1 }, y: { b: 2 } }).length, 2);
  assert.deepEqual(listFrom(null), []);
});

test('demoDocId: יציב, בלי לוכסן, ונופל לשם כשאין מזהה', () => {
  assert.equal(demoDocId({ id: 'c17' }), 'c17');
  assert.equal(demoDocId({ id: 42 }), '42');
  assert.equal(demoDocId({ id: 'a/b' }), 'a_b');
  assert.equal(demoDocId({ name: 'אלפא' }), 'noid-אלפא');
  assert.equal(demoDocId({}), null);
  assert.equal(demoDocId({ id: '__x' }), null);
});

test('companyFromDemo: מיפוי מלא, בלי להמציא', () => {
  const demo = {
    id: 'c1', name: '  אלפא   כוח אדם ', status: 'active', agent: 'עידו', email: 'a@x.co',
    sector: 'nursing', phone: '050-1', contacts: [{ name: 'משה', phone: '052' }, null],
    convertedAt: undefined, rewardHistory: [{ at: '2026-01-01' }],
  };
  const r = companyFromDemo(demo, { 'עידו': 'uid-ido' });
  assert.equal(r.name, 'אלפא כוח אדם');
  assert.equal(r.domain, 'building');             // אין מחלקה → בנייה, כמו domainOf בדמו
  assert.equal(r.sector, 'construction');         // nursing לא מתאים לבנייה → ברירת המחדל של בנייה
  assert.equal(r.stage, 7);                       // status active → 7
  assert.equal(r.agentUid, 'uid-ido');
  assert.equal(r.agentName, 'עידו');
  assert.deepEqual(r.emails, { accounts: 'a@x.co', billing: '' });
  assert.equal(r.contacts.length, 1);
  assert.equal(r.contacts[0].id, 'c1');
  assert.deepEqual(JSON.parse(r.legacy).rewardHistory, demo.rewardHistory); // המקור נשמר
});

test('companyFromDemo: שלב קיים נשמר; איש שטח לא מוכר → לא משויך', () => {
  const r = companyFromDemo({ name: 'ב', stage: 5, agent: 'מישהו', domain: 'care', sector: 'hotel', emails: { accounts: 'x', billing: 'y' } }, {});
  assert.equal(r.stage, 5);
  assert.equal(r.agentUid, '');
  assert.equal(r.agentName, '');
  assert.equal(r.domain, 'care');
  assert.equal(r.sector, 'hotel');
  assert.equal(r.emails.billing, 'y');
  assert.equal(companyFromDemo({ name: 'ג', stage: 99 }).stage, 1);
  assert.equal(companyFromDemo({ name: 'ד', type: 'existing' }).stage, 7);
});

// ---------- מסע התאגיד ----------
import { companyFlag, manualStages, validateMeeting, todayIso, formatDay } from './core.js';

test('companyFlag: תקוע, באיחור, מוקפא, וערך לא מוכר', () => {
  const T = '2026-12-27';
  assert.equal(companyFlag({ stage: 1 }, T), 'ok');                                   // ליד לא חייב פעולה הבאה
  assert.equal(companyFlag({ stage: 3 }, T), 'stuck');
  assert.equal(companyFlag({ stage: 3, nextAction: { what: 'להתקשר', date: '' } }, T), 'stuck');
  assert.equal(companyFlag({ stage: 3, nextAction: { what: 'להתקשר', date: '2026-12-26' } }, T), 'overdue');
  assert.equal(companyFlag({ stage: 3, nextAction: { what: 'להתקשר', date: T } }, T), 'ok');
  assert.equal(companyFlag({ stage: 3, health: 'frozen' }, T), 'frozen');             // מוקפא גובר על תקוע
  assert.equal(companyFlag({ stage: 7, health: 'attention' }, T), 'attention');
  assert.equal(companyFlag({ stage: 7, health: 'garbage' }, T), 'ok');
});

test('manualStages: 7 לעולם לא נבחר; מפעיל יוצאים רק לרדום', () => {
  assert.ok(!manualStages(3).includes(7));
  assert.deepEqual(manualStages(7), [7, 8]);
});

test('validateMeeting', () => {
  const T = '2026-12-27';
  const ok = { date: T, notes: 'נפגשנו', outcome: 'positive', stageAfter: 3, nextAction: { what: 'הצעת מחיר', date: '2026-12-30' } };
  assert.equal(validateMeeting(ok, 2, T), '');
  assert.match(validateMeeting({ ...ok, notes: '  ' }, 2, T), /סיכום/);
  assert.match(validateMeeting({ ...ok, date: '2026-12-28' }, 2, T), /עתידית/);
  assert.match(validateMeeting({ ...ok, stageAfter: 7 }, 2, T), /שלב/);
  assert.match(validateMeeting({ ...ok, nextAction: { what: '', date: '' } }, 2, T), /פעולה הבאה/);
  assert.match(validateMeeting({ ...ok, nextAction: { what: 'x', date: '2026-12-01' } }, 2, T), /עבר/);
  assert.equal(validateMeeting({ ...ok, stageAfter: 8, nextAction: { what: '', date: '' } }, 2, T), ''); // רדום לא חייב
  assert.match(validateMeeting({ ...ok, helpNeeded: true, helpWhat: '' }, 2, T), /עזרה/);
  assert.equal(validateMeeting({ ...ok, stageAfter: 7, nextAction: {} }, 7, T), '');   // נשאר פעיל
});

test('validateCompanyForm: שלב ופעולה הבאה נבדקים רק כשהשתנו', () => {
  const T = '2026-12-27';
  const before = { id: 'a', name: 'א', domain: 'building', sector: 'construction', stage: 4 }; // תקוע כבר עכשיו
  const f = { ...before, phone: '050', stage: 4, health: 'ok', nextAction: { what: '', date: '' } };
  assert.equal(validateCompanyForm(f, [before], T), '');                              // תיקון טלפון בתאגיד תקוע עובר
  assert.match(validateCompanyForm({ ...f, stage: 5 }, [before], T), /פעולה הבאה/);
  assert.match(validateCompanyForm({ ...f, stage: 7 }, [before], T), /שלב/);
  assert.equal(validateCompanyForm({ ...f, stage: 5, nextAction: { what: 'חוזה', date: T } }, [before], T), '');
});

test('todayIso: תאריך מקומי בפורמט YYYY-MM-DD', () => {
  assert.equal(todayIso(new Date('2026-01-05T10:00:00Z')), '2026-01-05');
  // לפי שעון ישראל, לא לפי אזור הזמן של המכשיר: 23:30 UTC בחורף = 01:30 למחרת בישראל
  assert.equal(todayIso(new Date('2026-12-29T23:30:00Z')), '2026-12-30');
  assert.equal(todayIso(new Date('2026-07-01T20:59:00Z')), '2026-07-01');
});

test('calendarItems: בלי לוח סבב (מחלקה שאינה בנייה) — לא נופל', () => {
  assert.deepEqual(calendarItems('a', '2026-01-01', '2026-01-31', { events: [], companies: [], meetings: [], plan: null }), []);
});

test('validateClose: "כמה הגיעו" ריק נדחה, לא נספר כ-0', () => {
  assert.equal(validateClose({ arrived: NaN, signerResults: [], landingNotes: '' }), 'כמה הגיעו: מספר שלם');
  assert.equal(validateClose({ arrived: 0, signerResults: [], landingNotes: '' }), '');
});

test('גבולות החוקים מוצגים בטופס', () => {
  const contacts = Array.from({ length: 51 }, (_, i) => ({ name: 'א' + i }));
  assert.equal(validateCompanyForm({ name: 'ת', sector: Object.keys(SECTORS)[0], domain: SECTORS[Object.keys(SECTORS)[0]].domain, contacts }), 'אפשר עד 50 אנשי קשר');
});

test('formatDay: תאריך קריא, שנה רק כשהיא אחרת', () => {
  assert.equal(formatDay('2026-12-27', 'he-IL', { today: '2026-12-30' }), '27 בדצמבר');
  assert.equal(formatDay('2027-01-02', 'he-IL', { today: '2026-12-30' }), '2 בינואר 2027');
  assert.equal(formatDay('2026-12-27', 'he-IL', { weekday: true, today: '2026-12-30' }), 'יום ראשון, 27 בדצמבר');
  assert.equal(formatDay('2026-12-27', 'en-GB', { today: '2026-12-30' }), '27 December');
  assert.equal(formatDay('', 'he-IL'), '');
  assert.equal(formatDay('לא תאריך', 'he-IL'), 'לא תאריך');
});

test('weekRange: שבוע ישראלי, ראשון עד שבת', () => {
  assert.deepEqual(weekRange('2026-12-29'), { start: '2026-12-27', end: '2027-01-02' }); // שלישי
  assert.deepEqual(weekRange('2026-12-27'), { start: '2026-12-27', end: '2027-01-02' }); // ראשון
  assert.deepEqual(weekRange('2027-01-02'), { start: '2026-12-27', end: '2027-01-02' }); // שבת
});

test('meetingsInWeek: רק פגישות שהוא מוביל, רק השבוע', () => {
  const list = [
    { leadAgentUid: 'a', date: '2026-12-27' },
    { leadAgentUid: 'a', date: '2027-01-02' },
    { leadAgentUid: 'a', date: '2026-12-26' }, // שבוע קודם
    { leadAgentUid: 'b', date: '2026-12-28' },
  ];
  assert.equal(meetingsInWeek(list, 'a', '2026-12-29'), 2);
  assert.equal(meetingsInWeek([], 'a', '2026-12-29'), 0);
});

test('byUrgency: באיחור ותקוע בראש, אחריהם לפי תאריך הפעולה הבאה', () => {
  const T = '2026-12-29';
  const list = [
    { name: 'מוקפא', stage: 3, health: 'frozen' },
    { name: 'תקין בלי תאריך', stage: 1 },
    { name: 'תקין מחר', stage: 3, nextAction: { what: 'x', date: '2026-12-30' } },
    { name: 'תקין היום', stage: 3, nextAction: { what: 'x', date: T } },
    { name: 'תקוע', stage: 4 },
    { name: 'באיחור', stage: 2, nextAction: { what: 'x', date: '2026-12-01' } },
    { name: 'דורש טיפול', stage: 7, health: 'attention' },
  ];
  assert.deepEqual(byUrgency(list, T).map((c) => c.name),
    ['באיחור', 'תקוע', 'דורש טיפול', 'תקין היום', 'תקין מחר', 'תקין בלי תאריך', 'מוקפא']);
  assert.equal(list[0].name, 'מוקפא'); // לא משנה את המערך המקורי
});

// ---------- שלב 5: נחיתות ----------
import {
  signersNeededFor, langsForNationality, translatorMatch, landingGaps, coverageWindow,
  scoreboard, companyScore, valueTier, scoreVerdict, validateEvent, validateClose, hasSigning,
} from './core.js';

test('signersNeededFor: מחתים לכל 6 עובדים', () => {
  assert.equal(signersNeededFor(0, 'building'), 0);
  assert.equal(signersNeededFor(1, 'building'), 1);
  assert.equal(signersNeededFor(6, 'building'), 1);
  assert.equal(signersNeededFor(7, 'building'), 2);
  assert.equal(signersNeededFor(18, 'agriculture'), 3);
  assert.equal(signersNeededFor('abc', 'building'), 0);
});

test('hasSigning: בנייה וחקלאות כן, סיעוד לא', () => {
  assert.equal(hasSigning('building'), true);
  assert.equal(hasSigning('agriculture'), true);
  assert.equal(hasSigning('care'), false);
});

test('התאמת מתורגמן: מכריעים רק כששני הנתונים ידועים', () => {
  assert.deepEqual(langsForNationality('הודו'), ['הינדית', 'אנגלית', "פנג'אבית", 'טמילית']);
  assert.deepEqual(langsForNationality(''), []);
  assert.equal(translatorMatch('רוסית', 'מולדובה'), 'match');
  assert.equal(translatorMatch('תאית', 'הודו'), 'mismatch');
  assert.equal(translatorMatch('תאית', 'ארץ לא מוכרת'), 'unknown');
  assert.equal(translatorMatch('', 'הודו'), 'unknown');
});

const EV = {
  type: 'landing', status: 'scheduled', domain: 'building', date: '2026-12-30', time: '08:00',
  companyId: 'co1', agentUid: 'u1', workerCount: 12, nationality: 'הודו',
  signers: ['s1', 's2'], signersNeeded: 2, translator: { translatorId: 't1', name: 'רג׳', language: 'הינדית' },
};

test('landingGaps: נחיתה מכוסה מחזירה רשימה ריקה', () => {
  assert.deepEqual(landingGaps(EV, '2026-12-29'), []);
});

test('landingGaps: כל פער נתפס', () => {
  const T = '2026-12-29';
  assert.deepEqual(landingGaps({ ...EV, signers: ['s1'] }, T), ['חסר מחתים אחד']);
  assert.deepEqual(landingGaps({ ...EV, signers: [] }, T), ['חסרים 2 מחתימים']);
  assert.deepEqual(landingGaps({ ...EV, translator: null }, T), ['אין מתורגמן']);
  assert.deepEqual(landingGaps({ ...EV, translator: { ...EV.translator, language: 'תאית' } }, T), ['המתורגמן דובר תאית ולא את שפת הודו']);
  assert.deepEqual(landingGaps({ ...EV, agentUid: '' }, T), ['אין מנהל נחיתה']);
  assert.deepEqual(landingGaps({ ...EV, workerCount: 0, signersNeeded: 0 }, T), ['לא ידוע כמה עובדים']);
  assert.deepEqual(landingGaps({ ...EV, date: '2026-12-28' }, T), ['עבר התאריך ולא דווח סיום']);
  assert.deepEqual(landingGaps({ ...EV, date: '2026-12-28', status: 'completed' }, T), []);
  assert.deepEqual(landingGaps({ ...EV, domain: 'agriculture', agentUid: '' }, T), ['אין מנהל החתמה']);
});

test('coverageWindow: שבועיים קדימה ועבר שלא דווח, בלי מבוטלות', () => {
  const T = '2026-12-29';
  const list = [
    { id: 'a', date: '2027-01-12', time: '', status: 'scheduled' },  // יום 14 — בפנים
    { id: 'b', date: '2027-01-13', time: '', status: 'scheduled' },  // יום 15 — בחוץ
    { id: 'c', date: '2026-12-01', time: '', status: 'scheduled' },  // עבר שלא דווח
    { id: 'd', date: '2026-12-01', time: '', status: 'completed' },  // עבר שדווח
    { id: 'e', date: '2026-12-30', time: '', status: 'cancelled' },
    { id: 'f', date: T, time: '09:00', status: 'completed' },       // היום, דווח — בפנים
    { id: 'g', date: T, time: '07:00', status: 'scheduled' },
  ];
  assert.deepEqual(coverageWindow(list, T).map((e) => e.id), ['c', 'g', 'f', 'a']);
});

const EVS = [
  { companyId: 'A', status: 'completed', date: '2026-10-01', workerCount: 10, arrived: 10, signedTotal: 9 },
  { companyId: 'A', status: 'completed', date: '2026-11-01', workerCount: 10, arrived: 10, signedTotal: 9 },
  { companyId: 'B', status: 'completed', date: '2026-11-05', workerCount: 10, arrived: 10, signedTotal: 5 },
  { companyId: 'C', status: 'scheduled', date: '2027-01-05', workerCount: 20 },
  { companyId: 'C', status: 'cancelled', date: '2026-12-05', workerCount: 20, arrived: 20, signedTotal: 20 },
];

test('scoreboard: מבוטלות לא נספרות; רק מי שהפיק מדורג', () => {
  const b = scoreboard(EVS);
  assert.deepEqual(companyScore(b, 'A'), { planned: 2, expected: 20, done: 2, arrived: 20, accounts: 18, lastLanding: '2026-11-01', rank: 1, of: 2, rate: 90 });
  assert.equal(companyScore(b, 'B').rank, 2);
  assert.deepEqual(companyScore(b, 'C'), { planned: 1, expected: 20, done: 0, arrived: 0, accounts: 0, lastLanding: '2027-01-05', rank: null, of: 2, rate: null });
  assert.equal(companyScore(b, 'nobody').planned, 0);
});

test('valueTier: עשירון עליון, אמצע, תחתית, טרם הפיק', () => {
  const evs = Array.from({ length: 10 }, (_, i) => ({ companyId: 'c' + i, status: 'completed', date: '2026-11-01', arrived: 100, signedTotal: 100 - i }));
  const b = scoreboard(evs);
  assert.equal(valueTier(companyScore(b, 'c0')), 'high');
  assert.equal(valueTier(companyScore(b, 'c1')), 'high');  // 20% מ-10 = 2
  assert.equal(valueTier(companyScore(b, 'c2')), 'mid');
  assert.equal(valueTier(companyScore(b, 'c5')), 'mid');   // 60% מ-10 = 6
  assert.equal(valueTier(companyScore(b, 'c6')), 'low');
  assert.equal(valueTier(companyScore(b, 'x')), 'none');
});

test('scoreVerdict: לפי סדר הקדימויות', () => {
  const b = scoreboard(EVS);
  assert.equal(scoreVerdict(companyScore(b, 'x'), 'building').text, 'עדיין לא הייתה נחיתה. אין נתוני תפוקה.');
  assert.equal(scoreVerdict(companyScore(b, 'C'), 'building').text, 'נחיתה אחת נקבעה ולא נסגרה בדיווח.');
  assert.equal(scoreVerdict(companyScore(b, 'A'), 'building').tone, 'ok');        // בצמרת, יחס 90%
  assert.equal(scoreVerdict(companyScore(b, 'B'), 'agriculture').text, 'החתמה אחת ויחס החתמה חלש. שווה לבדוק למה.');
});

test('validateEvent', () => {
  const T = '2026-12-29';
  const ok = { companyId: 'co1', date: '2026-12-30', time: '08:00', workerCount: 12, nationality: 'הודו', signersNeeded: 2, signers: [] };
  assert.equal(validateEvent(ok, T), '');
  assert.notEqual(validateEvent({ ...ok, companyId: '' }, T), '');
  assert.notEqual(validateEvent({ ...ok, date: '30/12/2026' }, T), '');
  assert.notEqual(validateEvent({ ...ok, time: '25:00' }, T), '');
  assert.equal(validateEvent({ ...ok, time: '' }, T), '');                        // שעה לא ידועה עדיין
  assert.notEqual(validateEvent({ ...ok, workerCount: -1 }, T), '');
  assert.notEqual(validateEvent({ ...ok, workerCount: 2.5 }, T), '');
  assert.notEqual(validateEvent({ ...ok, signers: ['a', 'b', 'c'] }, T), '');      // יותר מחתימים ממה שנדרש
  assert.notEqual(validateEvent({ ...ok, date: '2026-12-01' }, T, true), '');      // נחיתה חדשה בעבר
  assert.equal(validateEvent({ ...ok, date: '2026-12-01' }, T, false), '');        // עריכה של קיימת — מותר
});

test('validateClose: אי אפשר להחתים יותר ממי שהגיע', () => {
  assert.equal(validateClose({ arrived: 10, signerResults: [{ signerId: 'a', signed: 6 }, { signerId: 'b', signed: 4 }] }), '');
  assert.notEqual(validateClose({ arrived: 10, signerResults: [{ signerId: 'a', signed: 11 }] }), '');
  assert.notEqual(validateClose({ arrived: -1, signerResults: [] }), '');
  assert.notEqual(validateClose({ arrived: 5, signerResults: [{ signerId: 'a', signed: 1.5 }] }), '');
});

// ---------- שלב 6: ביצועים, יעדים, תגמולים ----------
import {
  periodRange, agentReport, knownAgents, isoDay,
  DEFAULT_REWARD_CAPS, capsFor, rewardOverCap, rewardIsIncrease, rewardSubmitOutcome, validateRewards, validateSettings,
} from './core.js';

test('periodRange: שבוע, חודש, רבעון', () => {
  assert.deepEqual(periodRange('week', '2026-12-29'), { start: '2026-12-27', end: '2027-01-02' });
  assert.deepEqual(periodRange('month', '2026-12-29'), { start: '2026-12-01', end: '2026-12-31' });
  assert.deepEqual(periodRange('month', '2027-02-10'), { start: '2027-02-01', end: '2027-02-28' });
  assert.deepEqual(periodRange('quarter', '2026-12-29'), { start: '2026-10-01', end: '2026-12-31' });
  assert.deepEqual(periodRange('quarter', '2027-01-01'), { start: '2027-01-01', end: '2027-03-31' });
});

test('isoDay: מחרוזת, Timestamp של Firestore, או כלום', () => {
  assert.equal(isoDay('2026-12-29T10:00:00Z'), '2026-12-29');
  assert.equal(isoDay({ seconds: Date.parse('2026-12-29T10:00:00Z') / 1000 }), '2026-12-29');
  assert.equal(isoDay(null), '');
});

test('agentReport: מה שהוביל, מה שליווה, נחיתות, המרות, לידים חדשים', () => {
  const R = { start: '2026-12-01', end: '2026-12-31' };
  const data = {
    today: '2026-12-29',
    companies: [
      { id: 'c1', agentUid: 'a', stage: 7, convertedAt: '2026-12-10', createdAt: '2026-11-01' },
      { id: 'c2', agentUid: 'a', stage: 3, createdAt: '2026-12-05' },                       // ליד חדש, תקוע
      { id: 'c3', agentUid: 'a', stage: 1, createdAt: '2026-12-27', legacy: '{}' },         // מיובא — לא ליד חדש
      { id: 'c4', agentUid: 'b', stage: 7, convertedAt: '2026-12-11' },
      { id: 'c5', agentUid: 'a', stage: 7 },                                                // פעיל מלפני המערכת
    ],
    meetings: [
      { leadAgentUid: 'a', date: '2026-12-02', stageBefore: 2, stageAfter: 3, companyId: 'c2' },
      { leadAgentUid: 'a', date: '2026-12-03', stageBefore: 3, stageAfter: 3, helpNeeded: true, helpWhat: 'מחיר', companyId: 'c2' },
      { leadAgentUid: 'a', date: '2026-11-30', stageBefore: 1, stageAfter: 2 },             // מחוץ לתקופה
      { leadAgentUid: 'b', date: '2026-12-04', stageBefore: 1, stageAfter: 1, accompaniedBy: [{ uid: 'a', name: 'א' }] },
    ],
    events: [
      { agentUid: 'a', status: 'completed', date: '2026-12-10', arrived: 10, signedTotal: 8 },
      { agentUid: 'a', status: 'scheduled', date: '2026-12-30' },
      { agentUid: 'b', status: 'completed', date: '2026-12-10', arrived: 10, signedTotal: 10 },
    ],
  };
  const r = agentReport('a', R, data);
  assert.equal(r.led, 2);
  assert.equal(r.accompanied, 1);
  assert.equal(r.advances, 1);
  assert.equal(r.landings, 1);
  assert.equal(r.signed, 8);
  assert.equal(r.rate, 80);
  assert.deepEqual(r.converted.map((c) => c.id), ['c1']);
  assert.equal(r.newLeads, 1);
  assert.equal(r.pipeline, 4);
  assert.deepEqual(r.stuck.map((c) => c.id), ['c2']);
  assert.equal(r.helps.length, 1);
});

test('knownAgents: מכל המקורות, בלי ריקים ובלי כפולים', () => {
  const list = knownAgents(
    [{ agentUid: 'a', agentName: 'אורי' }, { agentUid: '', agentName: '' }, { agentUid: 'a', agentName: 'אורי' }],
    [{ leadAgentUid: 'b', leadAgentName: 'בני', accompaniedBy: [{ uid: 'c', name: 'גלי' }] }],
    [{ agentUid: 'b', agentName: 'בני' }],
  );
  assert.deepEqual(list, [{ uid: 'a', name: 'אורי' }, { uid: 'b', name: 'בני' }, { uid: 'c', name: 'גלי' }]);
});

test('capsFor: ברירת מחדל כשאין הגדרה, וערך שמור גובר', () => {
  assert.deepEqual(capsFor(null), DEFAULT_REWARD_CAPS);
  assert.deepEqual(capsFor({ rewardCaps: { salary: 7 } }), { salary: 7, topup: 10, transferPct: 0.4 });
});

test('rewardSubmitOutcome: חוסם מעל תקרה, מעכב העלאה, מאשר הורדה והזנה ראשונה', () => {
  const caps = DEFAULT_REWARD_CAPS;
  const cur = { salary: 4, topup: 8, transferPct: 0.3 };
  assert.deepEqual(rewardOverCap({ salary: 6, topup: 10, transferPct: 0.5 }, caps), ['salary', 'transferPct']);
  assert.equal(rewardIsIncrease(null, { salary: 5, topup: 10, transferPct: 0.3 }), false);
  assert.equal(rewardIsIncrease(cur, { salary: 5, topup: 8, transferPct: 0.3 }), true);
  assert.deepEqual(rewardSubmitOutcome(cur, { salary: 6, topup: 8, transferPct: 0.3 }, false, caps), { action: 'blocked', fields: ['salary'] });
  assert.deepEqual(rewardSubmitOutcome(cur, { salary: 5, topup: 8, transferPct: 0.3 }, false, caps), { action: 'request' });
  assert.deepEqual(rewardSubmitOutcome(cur, { salary: 3, topup: 8, transferPct: 0.3 }, false, caps), { action: 'apply' });
  assert.deepEqual(rewardSubmitOutcome(null, { salary: 5, topup: 10, transferPct: 0.4 }, false, caps), { action: 'apply' });
  assert.deepEqual(rewardSubmitOutcome(cur, { salary: 20, topup: 8, transferPct: 0.3 }, true, caps), { action: 'apply' }); // מאשר — בלי תקרה
});

test('validateRewards ו-validateSettings', () => {
  assert.equal(validateRewards({ salary: 5, topup: 10, transferPct: 0.3 }), '');
  assert.notEqual(validateRewards({ salary: -1, topup: 10, transferPct: 0.3 }), '');
  assert.notEqual(validateRewards({ salary: NaN, topup: 10, transferPct: 0.3 }), '');
  assert.notEqual(validateRewards({ salary: 5, topup: 10, transferPct: 11 }), '');
  assert.equal(validateSettings({ rewardCaps: { salary: 5, topup: 10, transferPct: 0.4 }, targets: { weeklyMeetings: 4, monthlyLeads: 8, quarterlyConversions: 0 } }), '');
  assert.notEqual(validateSettings({ rewardCaps: { salary: 5, topup: 10, transferPct: 0.4 }, targets: { weeklyMeetings: 4, monthlyLeads: 2.5, quarterlyConversions: 0 } }), '');
});

// ---------- שלב 7: סבב, יומן, מסלול ----------
import {
  weekDates, workWeek, workDaysIn, dayPlanId, dutyOf, airportDutyOn, effectiveDay, fieldDaysIn,
  calendarItems, buildIcs, matchPlace, legMinutes, buildRoute, routeMapUrl, cityClusters,
} from './core.js';

const PLAN7 = {
  [dayPlanId('a', '2026-12-28')]: { uid: 'a', date: '2026-12-28', duty: 'airport' },
  [dayPlanId('a', '2026-12-29')]: { uid: 'a', date: '2026-12-29', duty: 'airport' },
  [dayPlanId('b', '2026-12-30')]: { uid: 'b', date: '2026-12-30', duty: 'field' },
};
const EVS7 = [
  { id: 'e1', agentUid: 'b', date: '2026-12-28', status: 'scheduled', domain: 'building', companyName: 'אלפא', time: '06:30' },
  { id: 'e2', agentUid: 'b', date: '2026-12-30', status: 'scheduled', domain: 'building', companyName: 'בטא' },
  { id: 'e3', agentUid: 'a', date: '2026-12-31', status: 'cancelled', domain: 'building', companyName: 'גמא' },
];

test('weekDates, workWeek, workDaysIn', () => {
  assert.deepEqual(weekDates('2026-12-29'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(workWeek('2026-12-29'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  // עד היום בלבד, בלי שישי ושבת
  assert.deepEqual(workDaysIn({ start: '2026-12-24', end: '2026-12-31' }, '2026-12-29'), ['2026-12-24', '2026-12-27', '2026-12-28', '2026-12-29']);
});

test('effectiveDay: נחיתה קובעת, שיבוץ בלי נחיתה הוא יום שטח', () => {
  assert.equal(dutyOf(PLAN7, 'a', '2026-12-28'), 'airport');
  assert.equal(dutyOf(PLAN7, 'a', '2026-12-30'), 'field');
  assert.equal(effectiveDay(PLAN7, 'a', '2026-12-28', EVS7), 'airport');   // משובץ ויש נחיתה
  assert.equal(effectiveDay(PLAN7, 'a', '2026-12-29', EVS7), 'field');     // משובץ, אין נחיתה
  assert.equal(effectiveDay(PLAN7, 'b', '2026-12-30', EVS7), 'airport');   // לא משובץ, אבל מנהל את הנחיתה
  assert.equal(effectiveDay(PLAN7, 'a', '2026-12-31', EVS7), 'field');     // הנחיתה בוטלה
  assert.equal(fieldDaysIn(workWeek('2026-12-29'), 'a', PLAN7, EVS7), 4);
  assert.equal(airportDutyOn(PLAN7, '2026-12-28'), true);
  assert.equal(airportDutyOn(PLAN7, '2026-12-30'), false);
});

test('landingGaps: פער תורנות רק כשיש לוח ורק בנחיתה בנתב"ג', () => {
  const ev = { domain: 'building', date: '2026-12-30', signersNeeded: 0, signers: [], translator: { name: 'x', language: 'רוסית' }, agentUid: 'b', workerCount: 6, status: 'scheduled' };
  assert.ok(landingGaps(ev, '2026-12-29', PLAN7).includes('אף אחד לא משובץ לנתב"ג'));
  assert.ok(!landingGaps({ ...ev, date: '2026-12-28' }, '2026-12-27', PLAN7).includes('אף אחד לא משובץ לנתב"ג'));
  assert.ok(!landingGaps(ev, '2026-12-29').includes('אף אחד לא משובץ לנתב"ג'));
  assert.ok(!landingGaps({ ...ev, domain: 'agriculture' }, '2026-12-29', PLAN7).includes('אף אחד לא משובץ לנתב"ג'));
});

test('calendarItems: נחיתות, פעולות, פגישות ותורנות — ממוין', () => {
  const items = calendarItems('a', '2026-12-27', '2027-01-02', {
    events: [...EVS7, { id: 'e4', agentUid: 'a', date: '2026-12-29', time: '08:00', status: 'scheduled', companyName: 'דלתא' }],
    companies: [{ id: 'c1', name: 'אלפא', agentUid: 'a', nextAction: { what: 'להתקשר', date: '2026-12-29' } }, { id: 'c2', agentUid: 'b', nextAction: { date: '2026-12-29' } }],
    meetings: [{ companyId: 'c9', companyName: 'זטא', leadAgentUid: 'b', date: '2026-12-28', accompaniedBy: [{ uid: 'a' }] }],
    plan: PLAN7,
  });
  assert.deepEqual(items.map((i) => [i.date, i.kind]), [
    ['2026-12-28', 'airport'], ['2026-12-28', 'meeting'],
    ['2026-12-29', 'landing'], ['2026-12-29', 'airport'], ['2026-12-29', 'action'],
  ]);
  assert.equal(items[4].title, 'אלפא: להתקשר');
});

test('buildIcs: נחיתה ב-23:30 מסתיימת למחרת', () => {
  const ics = buildIcs([{ date: '2026-12-31', time: '23:30', kind: 'landing', title: 'x', id: '1' }], '2026-12-01T00:00:00Z');
  assert.match(ics, /DTEND;TZID=Asia\/Jerusalem:20270101T003000/);
});

test('buildIcs: יום שלם, שעה בשעון ישראל, ובריחת תווים', () => {
  const ics = buildIcs([
    { date: '2026-12-29', time: '', kind: 'action', title: 'אלפא, בע"מ; בדיקה', id: 'c1' },
    { date: '2026-12-30', time: '06:30', kind: 'landing', title: 'בטא', id: 'e2' },
  ], '2026-12-29T10:11:12.000Z');
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261229\r\nDTEND;VALUE=DATE:20261230/);
  assert.match(ics, /DTSTART;TZID=Asia\/Jerusalem:20261230T063000\r\nDTEND;TZID=Asia\/Jerusalem:20261230T073000/);
  assert.match(ics, /SUMMARY:לעשות — אלפא\\, בע"מ\\; בדיקה/);
  assert.match(ics, /DTSTAMP:20261229T101112Z/);
  assert.match(ics, /END:VCALENDAR$/);
});

test('matchPlace: ההתאמה האחרונה בכתובת מנצחת', () => {
  assert.equal(matchPlace('שדרות ירושלים 1 יבנה').city, 'יבנה');
  assert.equal(matchPlace('הברזל 3 אור יהודה').city, 'אור יהודה');
  assert.equal(matchPlace('ז\'בוטינסקי 7 פ"ת').city, 'פתח תקוה');
  assert.equal(matchPlace('רחוב לא ידוע 4'), null);
});

test('buildRoute: עצירה לכל עיר, לא מזוהה ב-skipped, זמן ביקור 48', () => {
  const r = buildRoute([
    { id: '1', name: 'א', address: 'הרצל 1 חולון' },
    { id: '2', name: 'ב', address: 'סוקולוב 2 חולון' },
    { id: '3', name: 'ג', address: 'הנשיא 5 חיפה' },
    { id: '4', name: 'ד', address: '' },
  ], 'פארק עופר', '');
  assert.equal(r.error, '');
  assert.equal(r.stops.length, 2);
  assert.equal(r.visits, 3);
  assert.equal(r.workMin, 144);
  assert.deepEqual(r.skipped.map((c) => c.id), ['4']);
  assert.equal(r.to.city, 'פארק עופר פתח תקוה');
  assert.ok(r.totalMin === r.driveMin + r.workMin);
  assert.match(routeMapUrl(r), /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=/);
  assert.equal(buildRoute([], 'שום מקום', '').error, 'לא זיהינו את נקודת המוצא');
  assert.equal(legMinutes({ lat: 32, lon: 34.8 }, { lat: 32, lon: 34.8 }), 0);
});

test('cityClusters: לפחות 2, בלי רדומים, רק שלי', () => {
  const cl = cityClusters([
    { agentUid: 'a', stage: 1, address: 'א 1 חולון' }, { agentUid: 'a', stage: 3, address: 'ב 2 חולון' },
    { agentUid: 'a', stage: 8, address: 'ג 3 חולון' }, { agentUid: 'a', stage: 1, address: 'ד 4 חיפה' },
    { agentUid: 'b', stage: 1, address: 'ה 5 חיפה' },
  ], 'a');
  assert.deepEqual(cl.map((c) => [c.city, c.companies.length]), [['חולון', 2]]);
});

// ---------- שלב 7ב: שפות ----------
import { translateText, buildTemplates } from './i18n.js';

test('translateText: תבנית ספציפית לפני כללית, וקטעים אחרי "·"', () => {
  const dict = {
    '{0} מתוך {1}': { en: '{0} of {1}' },
    '{0} מתוך {1} תאגידים': { en: '{0} of {1} companies' },
    'תיעד/ה: {0}': { en: 'Logged by: {0}' },
    'פעיל': { en: 'Active' },
  };
  const tpl = buildTemplates(dict);
  assert.equal(translateText('12 מתוך 224 תאגידים', 'en', dict, tpl), '12 of 224 companies');
  assert.equal(translateText('3 מתוך 4', 'en', dict, tpl), '3 of 4');
  assert.equal(translateText('· תיעד/ה: דנה', 'en', dict, tpl), '· Logged by: דנה');
  assert.equal(translateText('פעיל · תיעד/ה: דנה', 'en', dict, tpl), 'Active · Logged by: דנה');
  assert.equal(translateText('2 מתוך 10 · פעיל', 'en', dict, tpl), '2 of 10 · Active'); // התבנית לא בולעת את הפריט הבא
});

test('translateText: מדויק, תבנית, ושמירת רווחים', () => {
  const dict = {
    'תאגידים': { en: 'Companies', th: 'บริษัท' },
    'חסרים {0} מחתימים': { en: '{0} signers missing' },
    'המתורגמן דובר {0} ולא את שפת {1}': { en: 'The translator speaks {0}, not the language of {1}' },
    'רוסית': { en: 'Russian' },
  };
  const tpl = buildTemplates(dict);
  assert.equal(translateText('  תאגידים ', 'en', dict, tpl), '  Companies ');
  assert.equal(translateText('תאגידים', 'th', dict, tpl), 'บริษัท');
  assert.equal(translateText('חסרים 3 מחתימים', 'en', dict, tpl), '3 signers missing');
  // ערך שהוצב ויש לו תרגום — מתורגם; שם מהנתונים — נשאר
  assert.equal(translateText('המתורגמן דובר רוסית ולא את שפת הודו', 'en', dict, tpl), 'The translator speaks Russian, not the language of הודו');
  assert.equal(translateText('תאגידים', 'he', dict, tpl), null);           // עברית — אין מה לעשות
  assert.equal(translateText('Companies', 'en', dict, tpl), null);          // אין עברית
  assert.equal(translateText('לא במילון', 'en', dict, tpl), null);          // חוסר תרגום → נשאר בעברית
  assert.equal(translateText('חסרים 3 מחתימים', 'th', dict, tpl), null);    // אין תאית לתבנית
});

test('המילון: כל ערך מחרוזת, אותם {n} כמו במפתח', async () => {
  const { DICT } = await import('./i18n-dict.js');
  for (const [k, v] of Object.entries(DICT)) {
    const want = (k.match(/\{\d\}/g) || []).sort().join();
    for (const lang of ['en', 'th']) {
      assert.equal(typeof v[lang], 'string', `${k} חסר ${lang}`);
      assert.equal((v[lang].match(/\{\d\}/g) || []).sort().join(), want, `${k} → ${lang}: מצייני מקום לא תואמים`);
    }
  }
});

test('§12.5: ערך זדוני במילון נשאר טקסט — i18n.js לא כותב HTML', async () => {
  const evil = { 'תאגידים': { en: '<img src=x onerror=alert(1)>' } };
  assert.equal(translateText('תאגידים', 'en', evil, []), '<img src=x onerror=alert(1)>'); // מחרוזת, לא תגית
  const src = (await import('node:fs')).readFileSync(new URL('./i18n.js', import.meta.url), 'utf8');
  // הערך נכנס רק דרך nodeValue / setAttribute / textContent
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

// ---------- שלב 8: סיעוד, יעד פגישות, יומן ----------
import { firstAccountError, meetingTargetFor, AUDIT_ACTIONS } from './core.js';

test('firstAccountError: רק סיעוד, רק פעם אחת, לא בעתיד', () => {
  const care = { domain: 'care', stage: 4 };
  assert.equal(firstAccountError(care, '2026-12-29', '2026-12-29'), '');
  assert.equal(firstAccountError(care, '2026-12-01', '2026-12-29'), '');
  assert.notEqual(firstAccountError(care, '2026-12-30', '2026-12-29'), '');        // עתיד
  assert.notEqual(firstAccountError(care, '29/12/2026', '2026-12-29'), '');        // פורמט
  assert.notEqual(firstAccountError({ ...care, domain: 'building' }, '2026-12-29', '2026-12-29'), '');
  assert.notEqual(firstAccountError({ ...care, firstAccountAt: '2026-11-01' }, '2026-12-29', '2026-12-29'), '');
  assert.notEqual(firstAccountError({ ...care, stage: 7 }, '2026-12-29', '2026-12-29'), '');
});

test('יעד פגישות לכל מחלקה: ברירת מחדל 4, ערך מוגדר גובר, 1–50', () => {
  assert.equal(meetingTargetFor(null), 4);
  assert.equal(meetingTargetFor({ targets: { monthlyLeads: 3 } }), 4);
  assert.equal(meetingTargetFor({ targets: { weeklyMeetings: 6 } }), 6);
  const s = (w) => ({ rewardCaps: { salary: 5, topup: 10, transferPct: 0.4 }, targets: { weeklyMeetings: w, monthlyLeads: 0, quarterlyConversions: 0 } });
  assert.equal(validateSettings(s(6)), '');
  assert.notEqual(validateSettings(s(0)), '');
  assert.notEqual(validateSettings(s(51)), '');
  assert.notEqual(validateSettings(s(4.5)), '');
});

test('הרשאת יומן שינויים: מנהל מחלקה והנהלה כן, איש שטח ורכז לא', () => {
  assert.equal(permsForProfile('manager').viewAudit, true);
  assert.equal(permsForProfile('exec').viewAudit, true);
  assert.equal(permsForProfile('field').viewAudit, false);
  assert.equal(permsForProfile('coordinator').viewAudit, false);
});

test('כל פעולה שנכתבת ליומן יש לה תווית', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = new URL('./', import.meta.url);
  const src = readdirSync(dir).filter((f) => f.endsWith('.js') && !f.includes('test')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const used = new Set([...src.matchAll(/'((?:company|meeting|event|reward|settings|duty|user|backup)\.(?!js')[a-zA-Z]+)'/g)].map((m) => m[1]));
  for (const a of used) assert.ok(AUDIT_ACTIONS[a], `חסרה תווית: ${a}`);
});

// כל מודול שהאפליקציה טוענת חייב להיות ברשימת ההורדה המקבילה (index.html) ובמטמון הלא-מקוון (sw.js).
// מודול שנשכח מ-sw.js = האפליקציה לא נפתחת בלי קליטה
test('כל מודול נמצא ב-modulepreload וב-sw.js', async () => {
  const fs = await import('node:fs');
  const imported = new Set(['app.js']);
  for (const f of fs.readdirSync('.').filter((f) => f.endsWith('.js') && !/test|^import|^sw/.test(f))) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/from '\.\/([\w-]+\.js)'/g)) imported.add(m[1]);
  }
  const html = fs.readFileSync('index.html', 'utf8');
  const sw = fs.readFileSync('sw.js', 'utf8');
  for (const m of imported) {
    assert.ok(html.includes(`rel="modulepreload" href="${m}"`), `חסר ב-index.html: ${m}`);
    assert.ok(sw.includes(`'${m}'`), `חסר ב-sw.js: ${m}`);
  }
});

// תחביר: `node --check` על קובץ .js לא מזהה שגיאות במודולים (בלי package.json הוא לא יודע שזה מודול).
// כאן כל קובץ נבדק כמודול. שגיאת תחביר בדפדפן = מסך לבן לכולם
test('כל קבצי האפליקציה תקינים תחבירית כמודול', async () => {
  const fs = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  for (const f of fs.readdirSync('.').filter((f) => f.endsWith('.js') && f !== 'sw.js')) {
    const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(f), encoding: 'utf8' });
    assert.equal(r.status, 0, `${f}: ${r.stderr.split('\n').slice(0, 4).join(' ')}`);
  }
  const sw = spawnSync(process.execPath, ['--check', 'sw.js'], { encoding: 'utf8' }); // sw.js הוא סקריפט רגיל
  assert.equal(sw.status, 0, sw.stderr);
});

import { canFixReport } from './core.js';

test('canFixReport: מי שדיווח או מנהל; לא נחיתה פתוחה; לא איש שטח אחר', () => {
  const ev = { status: 'completed', closedBy: 'a' };
  const field = (uid) => ({ uid, profile: 'field', perms: defaultPermsFor('field') });
  const boss = { uid: 'm', profile: 'manager', perms: permsForProfile('manager') };
  assert.equal(canFixReport(ev, field('a')), true);
  assert.equal(canFixReport(ev, field('b')), false);
  assert.equal(canFixReport(ev, boss), true);
  assert.equal(canFixReport({ ...ev, status: 'scheduled' }, boss), false);
  assert.equal(canFixReport({ ...ev, status: 'cancelled' }, field('a')), false);
  assert.equal(canFixReport(ev, { ...field('a'), perms: { ...defaultPermsFor('field'), closeLandings: false } }), false);
});
