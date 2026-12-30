import { onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc, USER_PROFILES, authErrorText, can, hasSigning } from './core.js';
import { auth, db, wipeAndSignOut } from './firebase.js';
import { renderUsers } from './users.js';
import { showCompanies, hideCompanies, stopCompanies } from './companies.js';
import { downloadBackup, lastBackup, BACKUP_DUE_DAYS } from './backup.js';
import { renderAudit } from './audit.js';
import { startI18n, langPickerHtml, bindLangPicker } from './i18n.js';
import { icon } from './icons.js';

window.__monoxBooted = true;
startI18n();

// §16: שגיאה שלא נתפסה — הודעה עם רענון, בלי למחוק את מה שעל המסך (אולי טופס באמצע)
function showCrash(why) {
  if (document.getElementById('crash')) return;
  const p = document.createElement('p');
  p.id = 'crash'; p.className = 'offline'; p.setAttribute('role', 'alert');
  p.textContent = 'משהו השתבש במסך. מה שכבר נשמר לא אבד. ';
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = 'רענון';
  b.addEventListener('click', () => location.reload());
  const d = document.createElement('small');
  d.dataset.i18n = 'off'; d.dir = 'ltr';
  d.textContent = String(why || '').slice(0, 160); // textContent — לא HTML
  p.append(b, d);
  document.body.prepend(p);
}
addEventListener('error', (e) => showCrash(e.message));
addEventListener('unhandledrejection', (e) => showCrash(e.reason?.code || e.reason?.message || e.reason));

const root = document.getElementById('app');
const LOGO = `<span class="logo" aria-hidden="true">${icon('building')}</span>`;
const BRAND = `<div class="brand">${LOGO}<div><span>מונוקס</span><strong id="screenName">ניהול שטח</strong></div></div>`;
const TITLE = `<div class="hero">${LOGO}<h1>מונוקס — ניהול שטח</h1><p>כניסה לצוות השטח</p></div>`;

// התקנה למסך הבית ופתיחה בלי קליטה. רק קוד במטמון הזה — הנתונים במטמון של Firestore
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn); // בלי עבודה לא מקוונת — האפליקציה עדיין עובדת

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
  const slow = setTimeout(() => {
    root.innerHTML = `${TITLE}<p role="status">הטעינה לוקחת יותר מהרגיל. בדקו את הקליטה. אם האפליקציה פתוחה בלשונית נוספת — סגרו אותה ורעננו.</p>
      <div class="bar"><button type="button" id="reload">רענון</button></div>${logoutButton()}`;
    document.getElementById('reload').addEventListener('click', () => location.reload());
    bindLogout();
  }, 12000);
  let snap;
  try {
    snap = await getDoc(doc(db, 'users', fbUser.uid));
  } catch (e) {
    // כישלון קריאה חייב להיראות שונה מ"אין משתמש" (האפיון §11.2)
    return renderMessage('אין חיבור לשרת. בדקו את האינטרנט ורעננו את הדף.');
  } finally {
    clearTimeout(slow);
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
    <p class="lang-row">${langPickerHtml()}</p>`;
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

// סדר העדיפות בניווט: ארבעת הראשונים שמותרים למשתמש — בפס התחתון, השאר בגיליון "עוד".
// הכפתורים שומרים על ה-id הישן, כך שכל המאזינים למטה לא השתנו. screen=false: פעולה, לא מסך.
const NAV = [
  ['today', 'היום שלי', 'home', (u) => can('viewSchedule', u)],
  ['companies', 'תאגידים', 'building', () => true],
  ['landings', 'נחיתות', 'landing', (u) => (u.domains || []).some(hasSigning)],
  ['calendar', 'יומן', 'calendar', (u) => can('viewCalendar', u)],
  ['route', 'מסלול', 'route', (u) => can('viewRoute', u)],
  ['rotation', 'סבב', 'rotation', (u) => can('viewRotation', u) && (u.domains || []).includes('building')],
  ['performance', 'ביצועים', 'chart', (u) => can('viewPerformance', u)],
  ['resources', 'מחתימים ומתורגמנים', 'people', (u) => can('manageResources', u)],
  ['users', 'ניהול משתמשים', 'shield', (u) => can('manageUsers', u)],
  ['audit', 'יומן שינויים', 'history', (u) => can('viewAudit', u) || can('manageUsers', u)],
  ['backup', 'גיבוי', 'download', (u) => can('manageUsers', u), false],
];

function renderHome(user) {
  const profile = USER_PROFILES[user.profile];
  const items = NAV.filter(([, , , ok]) => ok(user));
  const primary = items.filter(([, , , , screen]) => screen !== false).slice(0, 4);
  const rest = items.filter((it) => !primary.includes(it));
  const initials = String(user.name || user.email || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('');
  const btn = (cls) => ([id, label, ico, , screen]) =>
    `<button type="button" class="${cls}" id="${id}" ${screen === false ? '' : 'data-nav'}>${icon(ico)}<span>${label}</span></button>`;
  root.innerHTML = `
    <header class="top">
      <div class="top-in">
        ${BRAND}
        <button type="button" class="avatar" id="openMore" aria-haspopup="dialog" aria-label="תפריט"><span data-i18n="off">${esc(initials)}</span></button>
      </div>
    </header>
    <p id="offline" class="offline" role="status" hidden>אין קליטה. אפשר להמשיך לעבוד — מה שתשמרו יישלח כשהקליטה תחזור.</p>
    <p id="backupDue" class="offline" role="status" hidden></p>
    <div id="view"></div>
    <nav class="tabbar" aria-label="ניווט ראשי">
      ${primary.map(btn('tab')).join('')}
      <button type="button" class="tab" id="moreBtn" aria-haspopup="dialog">${icon('grid')}<span>עוד</span></button>
    </nav>
    <dialog id="more" class="sheet" aria-label="תפריט">
      <div class="sheet-head">
        <span class="avatar" aria-hidden="true" data-i18n="off">${esc(initials)}</span>
        <div class="who"><strong>${esc(user.name || user.email)}</strong><span class="muted">${esc(profile ? profile.label : '')}</span></div>
        <button type="button" class="icon-btn" id="closeMore" aria-label="סגירה">${icon('x')}</button>
      </div>
      ${rest.length ? `<div class="tiles">${rest.map(btn('tile')).join('')}</div>` : ''}
      <div class="sheet-foot">
        ${langPickerHtml()}
        <button type="button" id="logout" class="danger">${icon('logout', 'flip')}<span>יציאה</span></button>
      </div>
    </dialog>`;
  bindLogout();
  syncOnline();
  if (can('manageUsers', user)) showBackupDue();
  const view = document.getElementById('view');
  const more = document.getElementById('more');
  const markNav = (id) => {
    for (const b of document.querySelectorAll('[data-nav], #moreBtn')) b.removeAttribute('aria-current');
    const inBar = document.querySelector(`.tabbar #${id}[data-nav]`);
    (inBar || document.getElementById('moreBtn')).setAttribute('aria-current', 'page');
    // שם המסך בכותרת — כך תמיד ברור איפה נמצאים
    const sub = document.getElementById('screenName');
    if (sub) sub.textContent = NAV.find(([k]) => k === id)?.[1] || 'ניהול שטח';
  };
  const openMore = () => more.showModal();
  document.getElementById('moreBtn').addEventListener('click', openMore);
  document.getElementById('openMore').addEventListener('click', openMore);
  document.getElementById('closeMore').addEventListener('click', () => more.close());
  // לחיצה על הרקע סוגרת; לחיצה על השוליים של הגיליון עצמו — לא
  more.addEventListener('click', (e) => {
    if (e.target !== more) return;
    const r = more.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) more.close();
  });
  const onNav = (e) => {
    const b = e.target.closest('button[data-nav]');
    if (!b) return;
    markNav(b.id);
    if (more.open) more.close();
    scrollTo({ top: 0 });
  };
  document.querySelector('.tabbar').addEventListener('click', onNav);
  more.addEventListener('click', onNav);
  document.getElementById('backup')?.addEventListener('click', () => more.open && more.close());
  markNav(can('viewSchedule', user) ? 'today' : 'companies');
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
        + (n.missing.length ? `\nבגיבוי אין את המחלקות שאינך משויך אליהן: ${n.missing.join(', ')}.` : '')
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
