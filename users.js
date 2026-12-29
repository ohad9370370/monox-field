// מסך ניהול משתמשים. מוצג רק למי שיש לו manageUsers — אבל ההגנה האמיתית
// היא firestore.rules: גם מי שיעקוף את המסך לא יוכל לכתוב.
import { collection, getDocs, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { sendPasswordResetEmail } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { esc, DOMAINS, PERMISSIONS, USER_PROFILES, permsForProfile, can, validateUserForm, diffUser, authErrorText } from './core.js';
import { db, auth, createAuthAccount, commit } from './firebase.js';

let ctx; // { root, me, onBack }
let users = [];

export function renderUsers(root, me, onBack) {
  ctx = { root, me, onBack };
  showList();
}

async function showList(flash = '') {
  const { root } = ctx;
  root.onclick = null;
  root.innerHTML = '<p class="muted" role="status" id="usersLoading">טוען…</p>';
  const loading = document.getElementById('usersLoading');
  try {
    const snap = await getDocs(collection(db, 'users'));
    users = snap.docs
      .map((d) => ({ uid: d.id, ...d.data() }))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'));
  } catch (e) {
    if (!loading.isConnected) return;
    root.innerHTML = `<p role="alert">טעינת המשתמשים נכשלה (${esc(e.code || e.message)}).</p>
      <button type="button" class="secondary" data-act="back">חזרה</button>`;
    root.onclick = onClick;
    return;
  }
  if (!loading.isConnected) return; // המשתמש כבר עבר למסך אחר
  // השלמת הרשאות ברקע: רשומה אחת פגומה או חוסר קליטה לא חוסמים את הרשימה
  syncTeam().catch((e) => console.warn('השלמת הרשאות חסרות נכשלה', e));

  root.innerHTML = `
    
    <p role="status" class="ok">${esc(flash)}</p>
    <div class="bar">
      <button type="button" data-act="add">הוספת משתמש</button>
      <button type="button" class="secondary" data-act="back">חזרה</button>
    </div>
    <ul class="list">
      ${users.map((u) => `
        <li class="card row">
          <div>
            <strong>${esc(u.name)}</strong>
            <span class="muted">· ${esc(USER_PROFILES[u.profile]?.label || u.profile)}</span><br>
            <span class="muted" dir="ltr">${esc(u.email || '')}</span><br>
            <span class="muted">${esc((u.domains || []).map((d) => DOMAINS[d]?.label || d).join(' · '))}</span>
          </div>
          <button type="button" class="secondary" data-act="edit" data-uid="${esc(u.uid)}">עריכה</button>
        </li>`).join('')}
    </ul>`;
  root.onclick = onClick;
}

function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'back') { ctx.root.onclick = null; ctx.onBack(); }
  if (act === 'add') showForm(null);
  if (act === 'edit') showForm(users.find((u) => u.uid === b.dataset.uid));
  if (act === 'cancel') showList();
  if (act === 'remove') removeAccess(users.find((u) => u.uid === b.dataset.uid));
  if (act === 'invite') invite(users.find((u) => u.uid === b.dataset.uid), b);
}

// מייל הזמנה בנפרד מהיצירה: אפשר לפתוח את הצוות עכשיו ולהזמין ביום העלייה
async function invite(u, button) {
  if (!u?.email || !confirm(`לשלוח אל ${u.email} מייל לקביעת סיסמה?`)) return;
  button.disabled = true;
  const msg = document.getElementById('msg');
  try {
    await sendPasswordResetEmail(auth, u.email);
    msg.className = 'ok';
    msg.textContent = `נשלח מייל אל ${u.email}`;
  } catch (e) {
    msg.className = '';
    msg.textContent = e.code ? authErrorText(e.code) : 'השליחה נכשלה';
    button.disabled = false;
  }
}

function showForm(u) {
  const { root, me } = ctx;
  const isNew = !u;
  const isSelf = !isNew && u.uid === me.uid;
  if (isNew) u = { profile: 'field', domains: (me.domains || []).length === 1 ? [...me.domains] : [] };

  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];
  root.innerHTML = `
    <form id="userForm" class="card" novalidate>
      <h1>${isNew ? 'משתמש חדש' : 'עריכת משתמש'}</h1>
      <label>שם
        <input name="name" maxlength="60" required value="${esc(u.name || '')}">
      </label>
      ${isNew ? `
        <label>מייל
          <input type="email" name="email" dir="ltr" autocomplete="off" required>
        </label>
        <details>
          <summary>יש לו כבר חשבון כניסה?</summary>
          <label>מזהה קיים (UID)
            <input name="uid" dir="ltr" autocomplete="off">
          </label>
          <p class="muted">מופיע אצלו במסך "אין לך הרשאה". בלי מזהה — נוצר חשבון חדש.</p>
        </details>
        <label class="check"><input type="checkbox" name="invite" checked> לשלוח עכשיו מייל לקביעת סיסמה</label>` : `
        <p class="muted" dir="ltr">${esc(u.email || '')}</p>
        ${u.email ? `<button type="button" class="secondary" data-act="invite" data-uid="${esc(u.uid)}">שליחת מייל לקביעת סיסמה</button>` : ''}`}
      <label>פרופיל
        <select name="profile">
          ${Object.entries(USER_PROFILES).map(([k, p]) => `<option value="${esc(k)}" ${k === u.profile ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
        </select>
      </label>
      <fieldset>
        <legend>מחלקות</legend>
        ${Object.entries(DOMAINS).map(([k, d]) => `
          <label class="check"><input type="checkbox" name="domain" value="${esc(k)}" ${(u.domains || []).includes(k) ? 'checked' : ''}> ${esc(d.label)}</label>`).join('')}
      </fieldset>
      <fieldset>
        <legend>הרשאות</legend>
        <p class="muted">שינוי פרופיל מאפס את ההרשאות לברירת המחדל שלו.</p>
        ${groups.map((g) => `
          <h2>${esc(g)}</h2>
          ${PERMISSIONS.filter((p) => p.group === g).map((p) => `
            <label class="check"><input type="checkbox" name="perm" value="${esc(p.key)}" ${can(p.key, u) ? 'checked' : ''}> ${esc(p.label)}</label>`).join('')}`).join('')}
      </fieldset>
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירה</button>
        <button type="button" class="secondary" data-act="cancel">ביטול</button>
      </div>
      ${!isNew && !isSelf ? `<button type="button" class="danger" data-act="remove" data-uid="${esc(u.uid)}">הסרת גישה</button>` : ''}
    </form>`;
  root.onclick = onClick;

  const form = document.getElementById('userForm');
  form.profile.addEventListener('change', () => {
    const p = permsForProfile(form.profile.value);
    form.querySelectorAll('[name=perm]').forEach((c) => { c.checked = p[c.value]; });
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); save(form, u, isNew, isSelf); });
}

async function save(form, u, isNew, isSelf) {
  const { me } = ctx;
  const msg = document.getElementById('msg');
  const checked = (name) => [...form.querySelectorAll(`[name=${name}]:checked`)].map((c) => c.value);
  const perms = Object.fromEntries(PERMISSIONS.map((p) => [p.key, checked('perm').includes(p.key)]));
  const record = { name: form.name.value.trim(), profile: form.profile.value, domains: checked('domain'), perms };
  if (isNew) record.email = form.email.value.trim();
  else if (u.email) record.email = u.email;

  const err = validateUserForm(isNew ? record : { ...record, email: undefined }, isSelf ? me : null);
  msg.className = '';
  if (err) { msg.textContent = err; return; }

  let changes = isNew ? { created: record } : diffUser(u, record);
  // החוקים בודקים הרשאות רק כערך מפורש. רשומה שחסרים בה מפתחות (כמו המנהל
  // הראשון, שנוצר ידנית בקונסולה) נכתבת גם בלי שינוי נראה, כדי להשלים אותם.
  const complete = PERMISSIONS.every((p) => typeof u.perms?.[p.key] === 'boolean');
  if (!isNew && Object.keys(changes).length === 0 && complete) { showList('לא היה מה לשמור'); return; }
  if (!isNew && Object.keys(changes).length === 0) changes = { permsCompleted: true };

  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  msg.textContent = '';
  let uid = isNew ? form.uid.value.trim() : u.uid;
  let created = false;
  try {
    if (isNew && uid && users.some((x) => x.uid === uid)) throw new Error('exists');
    if (isNew && !uid) { uid = await createAuthAccount(record.email); created = true; }

    // הרשומה והתיעוד נכתבים יחד, או שאף אחד מהם לא (האפיון §10.1)
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), record);
    batch.set(doc(db, 'team', uid), teamOf(record));
    batch.set(doc(collection(db, 'auditLog')), {
      at: serverTimestamp(), by: me.uid, byName: me.name || '',
      action: isNew ? 'user.create' : 'user.update', target: uid, targetName: record.name, changes,
    });
    await commit(batch);
    if (isSelf) Object.assign(me, record);
  } catch (e) {
    button.disabled = false;
    if (e.message === 'exists') msg.textContent = 'למזהה הזה כבר יש משתמש ברשימה';
    else if (e.code?.startsWith('auth/')) msg.textContent = authErrorText(e.code);
    else if (e.code === 'permission-denied') msg.textContent = 'אין הרשאה לשמור את השינוי הזה';
    else msg.textContent = 'השמירה נכשלה. נסו שוב';
    // החשבון נוצר אבל הרשומה לא נשמרה: בלי המזהה אי אפשר לנסות שוב
    if (created) msg.textContent += ` — חשבון הכניסה כבר נוצר. בניסיון הבא הדביקו בשדה "מזהה קיים": ${uid}`;
    return;
  }

  let flash = `${record.name} נשמר/ה`;
  if (created && form.invite.checked) {
    try {
      await sendPasswordResetEmail(auth, record.email);
      flash += `. נשלח מייל לקביעת סיסמה אל ${record.email}`;
    } catch {
      flash += '. שליחת המייל נכשלה — בקשו ממנו ללחוץ "שכחתי סיסמה" במסך הכניסה';
    }
  }
  showList(flash);
}

// team/{uid}: עותק של שם, פרופיל ומחלקות, שכל אחד בפנים קורא (הסבב, היומן, בחירת מלווה).
// משתמשים עצמם נשארים קריאים רק למנהל, בגלל המייל וההרשאות. מסונכרן בכל פתיחה של המסך —
// כך גם משתמשים שנוצרו לפני שהיה team נכנסים אליו
const teamOf = (u) => ({ name: u.name, profile: u.profile, domains: u.domains || [] });
async function syncTeam() {
  const team = new Map((await getDocs(collection(db, 'team'))).docs.map((d) => [d.id, d.data()]));
  const batch = writeBatch(db);
  let n = 0;
  for (const u of users) {
    const t = team.get(u.uid); const w = teamOf(u);
    if (!t || t.name !== w.name || t.profile !== w.profile || String(t.domains) !== String(w.domains)) { batch.set(doc(db, 'team', u.uid), teamOf(u)); n++; }
  }
  for (const uid of team.keys()) if (!users.some((u) => u.uid === uid)) { batch.delete(doc(db, 'team', uid)); n++; }
  // הרשאה שנוספה למערכת אחרי שהמשתמש נוצר: משלימים את ברירת המחדל של הפרופיל, בלי לגעת בערך קיים.
  // בלי זה המסך מציג כפתור (ברירת מחדל) והשרת דוחה (קורא רק ערך מפורש).
  for (const u of users) {
    const def = permsForProfile(u.profile);
    const missing = PERMISSIONS.map((p) => p.key).filter((k) => typeof u.perms?.[k] !== 'boolean');
    if (!missing.length) continue;
    const perms = { ...Object.fromEntries(missing.map((k) => [k, !!def[k]])), ...u.perms };
    batch.update(doc(db, 'users', u.uid), { perms });
    batch.set(doc(collection(db, 'auditLog')), {
      at: serverTimestamp(), by: ctx.me.uid, byName: ctx.me.name || '',
      action: 'user.update', target: u.uid, targetName: u.name,
      changes: Object.fromEntries(missing.map((k) => [`perms.${k}`, { from: null, to: perms[k] }])),
    });
    u.perms = perms; n += 2;
  }
  if (n) await commit(batch);
}

async function removeAccess(u) {
  const { me } = ctx;
  if (!u || u.uid === me.uid) return;
  if (!confirm(`להסיר את הגישה של ${u.name}? חשבון הכניסה יישאר, אבל הוא לא יראה כלום במערכת.`)) return;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', u.uid));
    batch.delete(doc(db, 'team', u.uid));
    batch.set(doc(collection(db, 'auditLog')), {
      at: serverTimestamp(), by: me.uid, byName: me.name || '',
      action: 'user.remove', target: u.uid, targetName: u.name,
      changes: { removed: { name: u.name, profile: u.profile, domains: u.domains || [] } },
    });
    await commit(batch);
    showList(`הגישה של ${u.name} הוסרה`);
  } catch (e) {
    document.getElementById('msg').textContent = e.code === 'permission-denied' ? 'אין הרשאה' : 'ההסרה נכשלה. נסו שוב';
  }
}
