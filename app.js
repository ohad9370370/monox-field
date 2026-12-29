import { onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc, USER_PROFILES, authErrorText, can, hasSigning } from './core.js';
import { auth, db, wipeAndSignOut } from './firebase.js';
import { renderUsers } from './users.js';
import { showCompanies, hideCompanies, stopCompanies } from './companies.js';
import { downloadBackup, lastBackup, BACKUP_DUE_DAYS } from './backup.js';
import { renderAudit } from './audit.js';
import { startI18n, langPickerHtml, bindLangPicker } from './i18n.js';

window.__monoxBooted = true;
startI18n();

// §16: שגיאה שלא נתפסה — הודעה עם רענון, בלי למחוק את מה שעל המסך (אולי טופס באמצע)
addEventListener('error', () => {
  if (document.getElementById('crash')) return;
  const p = document.createElement('p');
  p.id = 'crash'; p.className = 'offline'; p.setAttribute('role', 'alert');
  p.textContent = 'משהו השתבש במסך. מה שכבר נשמר לא אבד. ';
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = 'רענון';
  b.addEventListener('click', () => location.reload());
  p.append(b);
  document.body.prepend(p);
});

const root = document.getElementById('app');
const TITLE = '<h1>מונוקס — ניהול שטח</h1>';

// התקנה למסך הבית ופתיחה בלי קליטה. רק קוד במטמון הזה — הנתונים במטמון של Firestore
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

function syncOnline() {
  const el = document.getElementById('offline');
  if (el) el.hidden = navigator.onLine;
}
addEventListener('online', syncOnline);
addEventListener('offline', syncOnline);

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
    </form>
    <p>${langPickerHtml()}</p>`;
  bindLangPicker();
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
        ${can('viewSchedule', user) ? '<button type="button" class="secondary" id="today">היום שלי</button>' : ''}
        <button type="button" class="secondary" id="companies">תאגידים</button>
        ${(user.domains || []).some(hasSigning) ? '<button type="button" class="secondary" id="landings">נחיתות</button>' : ''}
        ${can('viewCalendar', user) ? '<button type="button" class="secondary" id="calendar">יומן</button>' : ''}
        ${can('viewRotation', user) && (user.domains || []).includes('building') ? '<button type="button" class="secondary" id="rotation">סבב</button>' : ''}
        ${can('viewRoute', user) ? '<button type="button" class="secondary" id="route">מסלול</button>' : ''}
        ${can('viewPerformance', user) ? '<button type="button" class="secondary" id="performance">ביצועים</button>' : ''}
        ${can('manageResources', user) ? '<button type="button" class="secondary" id="resources">מחתימים ומתורגמנים</button>' : ''}
        ${can('manageUsers', user) ? '<button type="button" class="secondary" id="users">ניהול משתמשים</button><button type="button" class="secondary" id="backup">גיבוי</button>' : ''}
        ${can('viewAudit', user) || can('manageUsers', user) ? '<button type="button" class="secondary" id="audit">יומן שינויים</button>' : ''}
        ${logoutButton()}
      </div>
    </header>
    <p id="offline" class="offline" role="status" hidden>אין קליטה. אפשר להמשיך לעבוד — מה שתשמרו יישלח כשהקליטה תחזור.</p>
    <p id="backupDue" class="offline" role="status" hidden></p>
    <div id="view"></div>`;
  bindLogout();
  syncOnline();
  if (can('manageUsers', user)) showBackupDue();
  const view = document.getElementById('view');
  showCompanies(view, user, can('viewSchedule', user) ? 'today' : 'list');
  document.getElementById('today')?.addEventListener('click', () => showCompanies(view, user, 'today'));
  document.getElementById('companies').addEventListener('click', () => showCompanies(view, user, 'list'));
  document.getElementById('landings')?.addEventListener('click', () => showCompanies(view, user, 'landings'));
  document.getElementById('resources')?.addEventListener('click', () => showCompanies(view, user, 'resources'));
  document.getElementById('performance')?.addEventListener('click', () => showCompanies(view, user, 'performance'));
  for (const id of ['calendar', 'rotation', 'route']) document.getElementById(id)?.addEventListener('click', () => showCompanies(view, user, id));
  document.getElementById('users')?.addEventListener('click', () => {
    hideCompanies();
    renderUsers(view, user, () => showCompanies(view, user));
  });
  document.getElementById('audit')?.addEventListener('click', () => {
    hideCompanies();
    renderAudit(view, user);
  });
  document.getElementById('backup')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const n = await downloadBackup(user);
      alert(`הגיבוי ירד: ${n.companies} תאגידים, ${n.meetings} פגישות, ${n.events} נחיתות, ${n.users} משתמשים, ${n.auditLog} רשומות יומן.`
        + (n.notRecorded ? `\nהקובץ ירד, אבל רישום הגיבוי נכשל (${n.notRecorded}). התזכורת לא תתאפס.` : ''));
      showBackupDue();
    } catch (err) {
      alert(`הגיבוי נכשל: ${err.code || err.message}`);
    }
    e.target.disabled = false;
  });
}

// תזכורת גיבוי למנהל משתמשים: עוד לא היה גיבוי, או שעברו 7 ימים
async function showBackupDue() {
  const el = document.getElementById('backupDue');
  if (!el) return;
  const b = await lastBackup();
  const at = b?.at?.toDate ? b.at.toDate() : null;
  const days = at ? Math.floor((Date.now() - at.getTime()) / 86400000) : null;
  if (days !== null && days < BACKUP_DUE_DAYS) { el.hidden = true; return; }
  // OX Agent: [html-xss-prevention] התאריך והשם מהמסד נכנסים דרך textContent, לא innerHTML
  el.textContent = days === null ? 'עוד לא נעשה גיבוי. ' : `הגיבוי האחרון לפני ${days} ימים (${b.byName || ''}). `;
  const go = document.createElement('button');
  go.type = 'button'; go.textContent = 'לגבות עכשיו';
  go.addEventListener('click', () => document.getElementById('backup')?.click());
  el.append(go);
  el.hidden = false;
}

function renderMessage(html) {
  root.innerHTML = `${TITLE}<p role="alert">${html}</p>${logoutButton()}`;
  bindLogout();
}

function logoutButton() {
  return `${langPickerHtml()}<button type="button" id="logout" class="secondary">יציאה</button>`;
}

function bindLogout() {
  document.getElementById('logout').addEventListener('click', wipeAndSignOut);
  bindLangPicker();
}
