// חיבור ל-Firebase. הספרייה נטענת מ-CDN של גוגל — אין npm install.
// הקונפיג אינו סוד: הוא נשלח לכל דפדפן. גבול האבטחה הוא firestore.rules.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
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
export const db = getFirestore(app);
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
