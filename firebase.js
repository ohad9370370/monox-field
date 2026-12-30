// חיבור ל-Firebase. הספרייה נטענת מ-CDN של גוגל — אין npm install.
// הקונפיג אינו סוד: הוא נשלח לכל דפדפן. גבול האבטחה הוא firestore.rules.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager,
  terminate, clearIndexedDbPersistence, waitForPendingWrites,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

const firebaseConfig = {
  apiKey: 'AIzaSyAIcVO3WkR-bFrGXBFD0y1wqSitXkm3lgk',
  authDomain: 'monox-field.firebaseapp.com',
  projectId: 'monox-field',
  storageBucket: 'monox-field.firebasestorage.app',
  messagingSenderId: '120656340125',
  appId: '1:120656340125:web:a26b6d43092e4032422074',
};

export const app = initializeApp(firebaseConfig);
// מטמון מקומי: האפליקציה נפתחת ועובדת גם בלי קליטה (אתר, נתב"ג), ושמירות ממתינות בתור.
// לשונית אחת מחזיקה את המטמון. במטמון משותף לכמה לשוניות, לשונית ישנה שהאייפון הקפיא ברקע
// תקעה את החדשה על "טוען…" (כל לחיצה על הקישור בוואטסאפ פותחת לשונית). לשונית נוספת עובדת
// עם הרשת בלבד — ה-SDK עובר לבד לזיכרון כשהמטמון תפוס.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() }),
});
export const auth = getAuth(app);
auth.languageCode = 'he'; // מייל איפוס הסיסמה בעברית

// יצירת חשבון כניסה למשתמש אחר, בלי לנתק את המנהל המחובר.
// אין שרת (אין התקנות), ולכן יוצרים דרך מופע Firebase שני בדפדפן.
// הסיסמה אקראית ואף אחד לא רואה אותה: המשתמש קובע סיסמה דרך מייל האיפוס.
// ponytail: עד ש-Cloud Functions יהיו זמינות (Blaze); אז יצירה בשרת.
let secondaryAuth;
export async function createAuthAccount(email) {
  secondaryAuth ??= getAuth(initializeApp(firebaseConfig, 'secondary'));
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const password = btoa(String.fromCharCode(...bytes));
  const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
  await signOut(secondaryAuth);
  return cred.user.uid;
}

// בלי קליטה commit() לא מסתיים עד שהשרת מאשר, אבל הכתיבה כבר במטמון המקומי ומוצגת.
// אחרי 5 שניות ממשיכים (מחזיר true = "בתור"), והיא נשלחת לבד כשהקליטה חוזרת.
// דחייה שמגיעה אחר כך (למשל מהחוקים) מוצגת בהתראה, כי המסך כבר הראה הצלחה.
export async function commit(batch) {
  const p = batch.commit();
  const queued = await Promise.race([p.then(() => false), new Promise((r) => setTimeout(r, 5000, true))]);
  if (queued) p.catch((e) => alert(`שמירה שהמתינה לקליטה נדחתה (${e.code || e.message}). רעננו את הדף ובדקו.`));
  return queued;
}

// יציאה מוחקת את הנתונים מהמכשיר (פרטיות: טלפונים וכתובות של תאגידים).
// אם יש שמירות שעוד לא הגיעו לשרת — שואלים קודם, כי היציאה תמחק אותן.
export async function wipeAndSignOut() {
  const sent = await Promise.race([waitForPendingWrites(db).then(() => true), new Promise((r) => setTimeout(r, 3000, false))]);
  if (!sent && !confirm('יש שמירות שעוד לא נשלחו לשרת (אין קליטה). יציאה עכשיו תמחק אותן. לצאת בכל זאת?')) return;
  await signOut(auth);
  await terminate(db);
  await clearIndexedDbPersistence(db).catch(() => {}); // לשונית אחרת פתוחה — המחיקה תיכשל; ההתנתקות כבר בוצעה
  location.reload();
}
