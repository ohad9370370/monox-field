import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc, USER_PROFILES, authErrorText, can } from './core.js';
import { auth, db } from './firebase.js';
import { renderUsers } from './users.js';
import { showCompanies, hideCompanies, stopCompanies } from './companies.js';
import { downloadBackup } from './backup.js';

const root = document.getElementById('app');
const TITLE = '<h1>מונוקס — ניהול שטח</h1>';

onAuthStateChanged(auth, async (fbUser) => {
  stopCompanies();
  if (!fbUser) return renderLogin();
  root.innerHTML = `${TITLE}<p class="muted" role="status">טוען…</p>`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'users', fbUser.uid));
  } catch (e) {
    // כישלון קריאה חייב להיראות שונה מ"אין משתמש" (האפיון §11.2)
    return renderMessage('אין חיבור לשרת. בדקו את האינטרנט ורעננו את הדף.');
  }
  if (!snap.exists()) {
    return renderMessage(`אין לך עדיין הרשאה למערכת. העבירו למנהל את המזהה הזה: <code dir="ltr">${esc(fbUser.uid)}</code>`);
  }
  renderHome({ uid: fbUser.uid, email: fbUser.email, ...snap.data() });
});

function renderLogin() {
  root.innerHTML = `
    ${TITLE}
    <form id="login" class="card" novalidate>
      <label>מייל
        <input type="email" name="email" autocomplete="username" dir="ltr" required>
      </label>
      <label>סיסמה
        <input type="password" name="password" autocomplete="current-password" dir="ltr" required>
      </label>
      <p id="msg" role="alert"></p>
      <button type="submit">כניסה</button>
      <button type="button" id="forgot" class="link">שכחתי סיסמה</button>
    </form>`;
  const form = document.getElementById('login');
  const msg = document.getElementById('msg');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    try {
      await signInWithEmailAndPassword(auth, form.email.value.trim(), form.password.value);
    } catch (err) {
      msg.textContent = authErrorText(err.code);
      button.disabled = false;
    }
  });

  document.getElementById('forgot').addEventListener('click', async () => {
    const email = form.email.value.trim();
    if (!email) { msg.textContent = 'הקלידו קודם את המייל, ואז לחצו שוב'; return; }
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      if (err.code === 'auth/network-request-failed' || err.code === 'auth/too-many-requests') {
        msg.textContent = authErrorText(err.code);
        return;
      }
    }
    // אותה תשובה בין אם המייל רשום ובין אם לא — לא חושפים מי משתמש במערכת
    msg.textContent = 'אם המייל רשום במערכת, נשלח אליו קישור לאיפוס סיסמה.';
  });
}

function renderHome(user) {
  const profile = USER_PROFILES[user.profile];
  root.innerHTML = `
    <header class="top">
      <div>
        <strong>${esc(user.name || user.email)}</strong>
        <span class="muted">· ${esc(profile ? profile.label : '')}</span>
      </div>
      <div class="bar">
        ${can('manageUsers', user) ? '<button type="button" class="secondary" id="users">ניהול משתמשים</button><button type="button" class="secondary" id="backup">גיבוי</button>' : ''}
        ${logoutButton()}
      </div>
    </header>
    <div id="view"></div>`;
  bindLogout();
  const view = document.getElementById('view');
  showCompanies(view, user);
  document.getElementById('users')?.addEventListener('click', () => {
    hideCompanies();
    renderUsers(view, user, () => showCompanies(view, user));
  });
  document.getElementById('backup')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const n = await downloadBackup(user);
      alert(`הגיבוי ירד: ${n.companies} תאגידים, ${n.users} משתמשים, ${n.auditLog} רשומות יומן.`);
    } catch (err) {
      alert(`הגיבוי נכשל: ${err.code || err.message}`);
    }
    e.target.disabled = false;
  });
}

function renderMessage(html) {
  root.innerHTML = `${TITLE}<p role="alert">${html}</p>${logoutButton()}`;
  bindLogout();
}

function logoutButton() {
  return '<button type="button" id="logout" class="secondary">יציאה</button>';
}

function bindLogout() {
  document.getElementById('logout').addEventListener('click', () => signOut(auth));
}
