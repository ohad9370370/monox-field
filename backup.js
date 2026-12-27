// גיבוי ידני: מוריד קובץ JSON עם כל מה שהמנהל רשאי לקרוא.
// ponytail: גיבוי ידני עד שלב 9 — שם גיבוי אוטומטי של Firestore (דורש Blaze).
import { collection, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { db } from './firebase.js';

export async function downloadBackup(me) {
  const read = async (q) => (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
  const data = {
    exportedAt: new Date().toISOString(),
    exportedBy: me.uid,
    users: await read(collection(db, 'users')),
    // כולל תאגידים שנמחקו (מחיקה רכה) — גיבוי שלם
    companies: await read(query(collection(db, 'companies'), where('domain', 'in', me.domains))),
    auditLog: await read(collection(db, 'auditLog')),
  };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `monox-backup-${data.exportedAt.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return { users: data.users.length, companies: data.companies.length, auditLog: data.auditLog.length };
}
