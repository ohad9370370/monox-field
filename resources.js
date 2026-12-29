// מאגר המחתימים והמתורגמנים (manageResources). לא מוחקים — מוציאים מהמאגר (active: false),
// כי נחיתות שכבר היו מפנות אליהם.
import { collection, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc } from './core.js';
import { db, commit } from './firebase.js';

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
export function resourcesHtml(signers, translators) {
  const row = (kind, r) => `
    <li class="card row">
      <span><strong>${esc(r.name)}</strong>${r.language ? ` <span class="muted">· ${esc(r.language)}</span>` : ''}
        ${r.phone ? ` · <a href="tel:${esc(r.phone.replace(/[^\d+]/g, ''))}" dir="ltr">${esc(r.phone)}</a>` : ''}
        ${r.active ? '' : ' <span class="muted">· לא במאגר</span>'}</span>
      <button type="button" class="secondary" data-act="resEdit" data-kind="${kind}" data-id="${esc(r.id)}">עריכה</button>
    </li>`;
  const byName = (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'he');
  return `
    <h1>מחתימים ומתורגמנים</h1>
    <h2>מחתימים (${esc(signers.filter((s) => s.active).length)})</h2>
    <button type="button" data-act="resNew" data-kind="signers">מחתים חדש</button>
    <ul class="list">${[...signers].sort(byName).map((s) => row('signers', s)).join('') || '<li class="muted">אין עדיין.</li>'}</ul>
    <h2>מתורגמנים (${esc(translators.filter((t) => t.active).length)})</h2>
    <button type="button" data-act="resNew" data-kind="translators">מתורגמן חדש</button>
    <ul class="list">${[...translators].sort(byName).map((t) => row('translators', t)).join('') || '<li class="muted">אין עדיין.</li>'}</ul>`;
}

export function drawResourceForm(root, kind, r, me, done) {
  const tr = kind === 'translators';
  const x = r || { name: '', phone: '', language: '', active: true };
  root.innerHTML = `
    <form id="resForm" class="card" novalidate>
      <h1>${r ? 'עריכת' : 'הוספת'} ${tr ? 'מתורגמן' : 'מחתים'}</h1>
      <label>שם <input name="name" maxlength="60" value="${esc(x.name)}" required></label>
      <label>טלפון <input name="phone" type="tel" maxlength="30" dir="ltr" value="${esc(x.phone)}"></label>
      ${tr ? `<label>שפה <input name="language" maxlength="40" value="${esc(x.language)}" required>
        <span class="muted">בלי שפה אין התאמה ללאום בנחיתה</span></label>` : ''}
      <label class="check"><input type="checkbox" name="active" ${x.active ? 'checked' : ''}> במאגר (אפשר לשבץ)</label>
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירה</button>
        <button type="button" class="secondary" id="resCancel">ביטול</button>
      </div>
    </form>`;
  const form = document.getElementById('resForm');
  document.getElementById('resCancel').addEventListener('click', () => done(false));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('msg');
    const f = { name: form.name.value.trim(), phone: form.phone.value.trim(), active: form.active.checked };
    if (tr) f.language = form.language.value.trim();
    if (!f.name) { msg.textContent = 'חסר שם'; return; }
    if (tr && !f.language) { msg.textContent = 'חסרה שפה'; return; }
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    const ref = r ? doc(db, kind, r.id) : doc(collection(db, kind));
    const batch = writeBatch(db);
    batch.set(ref, { ...f, updatedAt: serverTimestamp(), updatedBy: me.uid });
    batch.set(doc(collection(db, 'auditLog')), {
      at: serverTimestamp(), by: me.uid, byName: me.name || '',
      action: `${kind}.${r ? 'update' : 'create'}`, target: ref.id, targetName: f.name, changes: f,
    });
    let queued;
    try {
      queued = await commit(batch);
    } catch (x2) {
      button.disabled = false;
      msg.textContent = x2.code === 'permission-denied' ? 'אין הרשאה לנהל את המאגר' : 'השמירה נכשלה. נסו שוב';
      return;
    }
    done(true, queued);
  });
}
