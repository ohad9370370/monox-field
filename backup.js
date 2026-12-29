// גיבוי ידני: מוריד קובץ JSON עם כל מה שהמנהל רשאי לקרוא.
// ponytail: גיבוי ידני עם תזכורת אחרי 7 ימים (החלטת אוהד, 2026-12-29). גיבוי אוטומטי של
// Firestore דורש Blaze — מעבר אליו: Firestore → Disaster Recovery → Backup schedule.
import { collection, getDocs, getDoc, doc, query, where, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { db, commit } from './firebase.js';
import { DOMAINS } from './core.js';

export const BACKUP_DUE_DAYS = 7;

// מתי הגיבוי האחרון. null = עוד לא היה, או שאין הרשאה לקרוא
export async function lastBackup() {
  try {
    const s = await getDoc(doc(db, 'meta', 'backup'));
    return s.exists() ? s.data() : null;
  } catch { return null; }
}

export async function downloadBackup(me) {
  const read = async (q) => (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
  const data = {
    exportedAt: new Date().toISOString(),
    exportedBy: me.uid,
    users: await read(collection(db, 'users')),
    // כולל תאגידים שנמחקו (מחיקה רכה) — גיבוי שלם
    companies: await read(query(collection(db, 'companies'), where('domain', 'in', me.domains))),
    meetings: await read(query(collection(db, 'meetings'), where('domain', 'in', me.domains))),
    events: await read(query(collection(db, 'events'), where('domain', 'in', me.domains))),
    signers: await read(collection(db, 'signers')),
    translators: await read(collection(db, 'translators')),
    settings: (await Promise.all(me.domains.map((d) => getDoc(doc(db, 'settings', d))))).filter((s) => s.exists()).map((s) => ({ id: s.id, ...s.data() })),
    auditLog: await read(collection(db, 'auditLog')),
    dayPlan: (me.domains || []).includes('building') ? await read(collection(db, 'dayPlan')) : [],
  };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `monox-backup-${data.exportedAt.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  // הגיבוי מכיל רק את המחלקות של מי שמגבה — אומרים אילו חסרות
  const missing = Object.keys(DOMAINS).filter((d) => !(me.domains || []).includes(d));
  const counts = Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
  // §13.2 סעיף 8: ייצוא מתועד — מי ייצא, מתי, כמה. וזה גם מה שהתזכורת קוראת.
  // OX Agent: [html-authorization-security] הכתיבה ל-meta/backup מותרת רק למנהל משתמשים (firestore.rules)
  const batch = writeBatch(db);
  batch.set(doc(db, 'meta', 'backup'), { at: serverTimestamp(), by: me.uid, byName: me.name || '' });
  batch.set(doc(collection(db, 'auditLog')), {
    at: serverTimestamp(), by: me.uid, byName: me.name || '', action: 'backup.export', target: '', targetName: 'גיבוי', changes: counts,
  });
  // הקובץ כבר ירד; כישלון התיעוד לא הופך את הגיבוי לכישלון, אבל צריך להיראות
  const out = { ...counts, missing: missing.map((d) => DOMAINS[d].label) };
  try { await commit(batch); } catch (e) { return { ...out, notRecorded: e.code || 'error' }; }
  return out;
}
