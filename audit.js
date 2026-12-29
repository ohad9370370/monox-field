// יומן השינויים (שאלה פתוחה 7). מנהל מחלקה רואה את רשומות המחלקות שלו; מנהל משתמשים — הכול.
// התיחום נאכף בחוקים (auditLog read). השאילתה כאן חייבת לבקש רק מה שמותר, אחרת היא נדחית כולה.
// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
import { collection, query, where, orderBy, limit, getDocs } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { db } from './firebase.js';
import { esc, can, DOMAINS, AUDIT_ACTIONS } from './core.js';

const LIMIT = 150; // ponytail: בלי דפדוף. 150 האחרונות; אם יידרש — startAfter על at

export async function renderAudit(root, me, domain = '') {
  const admin = can('manageUsers', me);
  const mine = (me.domains || []).filter((d) => DOMAINS[d]);
  const choices = admin ? ['', ...mine] : mine.length > 1 ? ['', ...mine] : [];
  root.innerHTML = `<h1>יומן שינויים</h1>${pickerHtml(choices, domain, admin)}<p class="muted" role="status">טוען…</p>`;
  bindPicker(root, me);
  // המשתמש עשוי לעבור מסך לפני שהתשובה חוזרת: כותבים רק אם שורת הטעינה הזו עדיין על המסך
  const status = root.querySelector('[role=status]');
  const scope = domain ? [domain] : mine;
  let rows;
  try {
    const base = collection(db, 'auditLog');
    // מנהל משתמשים בלי סינון: הכול, כולל רשומות בלי מחלקה (משתמשים, מאגר)
    const q = admin && !domain ? query(base, orderBy('at', 'desc'), limit(LIMIT))
      : query(base, where('domain', 'in', scope), orderBy('at', 'desc'), limit(LIMIT));
    rows = (await getDocs(q)).docs.map((d) => d.data());
  } catch (e) {
    if (status.isConnected) status.textContent = `טעינת היומן נכשלה (${e.code || e.message}).`;
    return;
  }
  if (!status.isConnected) return;
  status.outerHTML = rows.length ? `
    <p class="muted">${esc(rows.length)} הרשומות האחרונות</p>
    <ul class="list">${rows.map(rowHtml).join('')}</ul>` : '<p class="muted">אין רשומות.</p>';
}

function pickerHtml(choices, domain, admin) {
  if (!choices.length) return '';
  return `<label>מחלקה <select id="auditDomain">${choices.map((d) => `<option value="${esc(d)}" ${d === domain ? 'selected' : ''}>${esc(d ? DOMAINS[d].label : admin ? 'הכול' : 'כל המחלקות שלי')}</option>`).join('')}</select></label>`;
}

function bindPicker(root, me) {
  document.getElementById('auditDomain')?.addEventListener('change', (e) => renderAudit(root, me, e.target.value));
}

function rowHtml(r) {
  const when = r.at?.toDate ? r.at.toDate().toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }) : '';
  return `<li class="card">
    <strong>${esc(AUDIT_ACTIONS[r.action] || r.action)}</strong> · ${esc(r.targetName || '')}
    <br><span class="muted"><span dir="ltr">${esc(when)}</span> · ${esc(r.byName || '')}${r.domain ? ` · ${esc(DOMAINS[r.domain]?.label || r.domain)}` : ''}</span>
    ${r.changes ? `<details><summary>פרטים</summary><pre dir="ltr" data-i18n="off">${esc(JSON.stringify(r.changes, null, 1))}</pre></details>` : ''}
  </li>`;
}
