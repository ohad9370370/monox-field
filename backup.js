// גיבוי ידני: מוריד קובץ JSON עם כל מה שהמנהל רשאי לקרוא.
// ponytail: גיבוי ידני עד שלב 9 — שם גיבוי אוטומטי של Firestore (דורש Blaze).
import { collection, getDocs, getDoc, doc, query, where } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { db } from './firebase.js';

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
  };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `monox-backup-${data.exportedAt.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
}
