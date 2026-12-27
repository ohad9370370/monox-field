// חיבור ל-Firebase. הספרייה נטענת מ-CDN של גוגל — אין npm install.
// הקונפיג אינו סוד: הוא נשלח לכל דפדפן. גבול האבטחה הוא firestore.rules.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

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
