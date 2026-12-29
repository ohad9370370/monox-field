// יומן השינויים (שאלה פתוחה 7). מנהל מחלקה רואה את רשומות המחלקות שלו; מנהל משתמשים — הכול.
// התיחום נאכף בחוקים (auditLog read). השאילתה כאן חייבת לבקש רק מה שמותר, אחרת היא נדחית כולה.
// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
import { collection, query, where, orderBy, limit, getDocs } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { db } from './firebase.js';
import { esc, can, DOMAINS, AUDIT_ACTIONS, PERMISSIONS } from './core.js';
import { dayHtml } from './i18n.js';

const LIMIT = 150; // ponytail: בלי דפדוף. 150 האחרונות; אם יידרש — startAfter על at

export async function renderAudit(root, me, domain = '') {
  const admin = can('manageUsers', me);
  const mine = (me.domains || []).filter((d) => DOMAINS[d]);
  const choices = admin ? ['', ...mine] : mine.length > 1 ? ['', ...mine] : [];
  root.innerHTML = `${pickerHtml(choices, domain, admin)}<p class="muted" role="status">טוען…</p>`;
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

const PERM_LABEL = Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.label]));
const fieldName = (k) => (k.startsWith('perms.') && PERM_LABEL[k.slice(6)] ? `הרשאה — ${PERM_LABEL[k.slice(6)]}` : k);
const shown = (v) => (v === null || v === undefined || v === '' ? '—' : v === true ? 'כן' : v === false ? 'לא' : typeof v === 'object' ? JSON.stringify(v) : String(v));

// שורה לכל שדה שהשתנה: "שדה: לפני ← אחרי"
// OX Agent: [javascript-xss-prevention] שם השדה והערכים עוברים esc() לפני innerHTML
function changeLines(obj, prefix = '') {
  return Object.entries(obj || {}).flatMap(([k, v]) => {
    const key = prefix + k;
    const plain = v && typeof v === 'object' && !Array.isArray(v);
    if (plain && ('from' in v || 'to' in v)) return [`<li><b>${esc(fieldName(key))}</b>: ${esc(shown(v.from))} ← ${esc(shown(v.to))}</li>`];
    if (plain) return changeLines(v, key + '.');
    return [`<li><b>${esc(fieldName(key))}</b>: ${esc(shown(v))}</li>`];
  });
}

function rowHtml(r) {
  const d = r.at?.toDate ? r.at.toDate() : null;
  const tz = { timeZone: 'Asia/Jerusalem' };
  const when = d ? dayHtml(d.toLocaleDateString('sv-SE', tz), { time: d.toLocaleTimeString('en-GB', { ...tz, hour: '2-digit', minute: '2-digit' }) }) : '';
  return `<li class="card tight">
    <div><strong>${esc(AUDIT_ACTIONS[r.action] || r.action)}</strong>${r.targetName ? ` · ${esc(r.targetName)}` : ''}</div>
    <span class="muted">${when} · ${esc(r.byName || '')}${r.domain ? ` · ${esc(DOMAINS[r.domain]?.label || r.domain)}` : ''}</span>
    ${r.changes ? `<details><summary>פרטים</summary><ul class="changes">${changeLines(r.changes).join('')}</ul></details>` : ''}
  </li>`;
}
