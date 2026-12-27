import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc } from './core.js';
import { db } from './firebase.js';

const userName = 'אורח'; // יוחלף במשתמש המחובר בשלב 1

document.getElementById('app').innerHTML = `
  <h1>מונוקס — ניהול שטח</h1>
  <p>שלום, ${esc(userName)}.</p>
  <p class="muted" id="status" role="status">בודק חיבור ל-Firebase…</p>
`;

// בדיקת חיבור של שלב 0: החוקים נעולים, ולכן "אין הרשאה" = הגענו לשרת הנכון.
// יוחלף בכניסה אמיתית בשלב 1.
const status = document.getElementById('status');
getDoc(doc(db, '_ping', 'x'))
  .then(() => { status.textContent = '⚠️ הקריאה הצליחה — החוקים לא נעולים! לבדוק Firestore → Rules'; })
  .catch((e) => {
    status.textContent = e.code === 'permission-denied'
      ? '✅ מחובר ל-Firebase. החוקים נעולים, כמו שצריך.'
      : `❌ אין חיבור: ${e.code || e.message}`;
  });
