// מסך התאגידים: רשימה + חיפוש, כרטיס, עריכה, לקיחת בעלות, מחיקה רכה.
// הנתונים מגיעים בסנכרון חי (onSnapshot) — שינוי של משתמש אחד נראה לאחרים בלי רענון.
// התיחום למחלקה הוא בשאילתה עצמה (where domain in), והחוקים דורשים אותו.
import { collection, query, where, onSnapshot, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {
  esc, can, DOMAINS, SECTORS, sectorsOf, fitSector, stageLabel, telHref, waHref,
  searchCompanies, canEditCompany, canClaimCompany, validateCompanyForm, diffFields,
  companyFlag, FLAGS, HEALTH, manualStages, todayIso, ACTIVE_STAGES,
} from './core.js';
import { db } from './firebase.js';
import { loadMeetings, meetingsHtml, drawMeetingForm } from './meetings.js';

const EDITABLE = ['name', 'sector', 'companyNumber', 'address', 'phone', 'emails', 'contacts', 'notes',
  'stage', 'health', 'nextAction'];
let meetings = { id: null, list: null }; // הפגישות של הכרטיס הפתוח

let ctx = null;      // { root, me }
let all = [];        // תאגידים שלא נמחקו, בתחום המחלקות של המשתמש
let loaded = false;
let loadError = '';
let unsub = null;
let view = { name: 'list', q: '', id: null };

export function showCompanies(root, me) {
  ctx = { root, me };
  if (!unsub) subscribe();
  view = { name: 'list', q: view.q, id: null };
  draw();
}

export function hideCompanies() { ctx = null; }

export function stopCompanies() {
  unsub?.();
  unsub = null; ctx = null; all = []; loaded = false; view = { name: 'list', q: '', id: null };
}

function subscribe() {
  const domains = ctx.me.domains || [];
  if (!domains.length) { loaded = true; return; }
  const q = query(collection(db, 'companies'), where('domain', 'in', domains));
  unsub = onSnapshot(q, (snap) => {
    all = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((c) => !c.deletedAt)
      .sort((a, b) => a.name.localeCompare(b.name, 'he'));
    loaded = true; loadError = '';
    // טופס פתוח לא מצויר מחדש — אחרת מה שהמשתמש מקליד נמחק
    if (ctx && view.name !== 'form' && view.name !== 'meeting') draw();
  }, (err) => {
    loadError = err.code || err.message;
    if (ctx) draw();
  });
}

function draw() {
  if (!ctx) return;
  if (view.name === 'card') {
    const c = all.find((x) => x.id === view.id);
    if (c) return drawCard(c);
    view = { name: 'list', q: view.q, id: null };
  }
  drawList();
}

// ---------- רשימה ----------

function drawList() {
  const { root, me } = ctx;
  root.onclick = onClick;
  if (!(me.domains || []).length) {
    root.innerHTML = '<p role="alert">לא שויכת לאף מחלקה, ולכן אין תאגידים להציג. פנו למנהל.</p>';
    return;
  }
  root.innerHTML = `
    <div class="bar">
      <input type="search" id="q" placeholder="חיפוש: שם, עיר, טלפון, איש קשר…" aria-label="חיפוש תאגיד" value="${esc(view.q)}">
      <button type="button" data-act="new">תאגיד חדש</button>
    </div>
    <p id="count" class="muted" role="status"></p>
    <ul class="list" id="results"></ul>`;
  const input = document.getElementById('q');
  input.addEventListener('input', () => { view.q = input.value; drawResults(); });
  drawResults();
}

function drawResults() {
  const count = document.getElementById('count');
  const ul = document.getElementById('results');
  if (!ul) return;
  if (loadError) { count.textContent = `טעינת התאגידים נכשלה (${loadError}). בדקו חיבור ורעננו.`; ul.innerHTML = ''; return; }
  if (!loaded) { count.textContent = 'טוען…'; return; }
  const found = searchCompanies(all, view.q);
  const today = todayIso();
  count.textContent = view.q ? `${found.length} מתוך ${all.length} תאגידים` : `${all.length} תאגידים`;
  ul.innerHTML = found.slice(0, 200).map((c) => `
    <li>
      <button type="button" class="card rowbtn" data-act="open" data-id="${esc(c.id)}">
        <strong>${esc(c.name)}</strong>
        <span class="muted">${esc(SECTORS[c.sector]?.label || '')} · ${esc(stageLabel(c.stage, c.domain))}${flagText(c, today)}</span>
        <span class="muted">${esc(c.agentName || 'לא משויך')}${c.address ? ' · ' + esc(c.address) : ''}</span>
      </button>
    </li>`).join('') + (found.length > 200 ? '<li class="muted">מוצגים 200 הראשונים. צמצמו את החיפוש.</li>' : '');
}

// "תקין" לא מוצג — רק מה שדורש תשומת לב
function flagText(c, today) {
  const f = companyFlag(c, today);
  return f === 'ok' ? '' : ` · <strong class="flag-${esc(f)}">${esc(FLAGS[f])}</strong>`;
}

// ---------- כרטיס ----------

function phoneLinks(phone) {
  if (!phone) return '';
  const wa = waHref(phone);
  return `<a href="${esc(telHref(phone))}" dir="ltr">${esc(phone)}</a>`
    + (wa ? ` · <a href="${esc(wa)}" target="_blank" rel="noopener">וואטסאפ</a>` : '');
}

function mailLink(email) {
  return email ? `<a href="mailto:${esc(encodeURIComponent(email))}" dir="ltr">${esc(email)}</a>` : '';
}

function drawCard(c) {
  const { root, me } = ctx;
  root.onclick = onClick;
  const editable = canEditCompany(c, me);
  const row = (label, html) => (html ? `<div class="kv"><span class="muted">${label}</span><span>${html}</span></div>` : '');
  const emails = c.emails || {};
  const today = todayIso();
  const na = c.nextAction;
  if (meetings.id !== c.id) {
    meetings = { id: c.id, list: null };
    loadMeetings(c).then((list) => {
      if (meetings.id !== c.id) return;
      meetings.list = list;
      const box = document.getElementById('meetings');
      if (box) box.innerHTML = meetingsHtml(list, c.domain);
    }, () => {
      const box = document.getElementById('meetings');
      if (box) box.innerHTML = '<p role="alert">טעינת הפגישות נכשלה.</p>';
    });
  }
  root.innerHTML = `
    <div class="bar"><button type="button" class="secondary" data-act="list">חזרה לרשימה</button></div>
    <article class="card">
      <h1>${esc(c.name)}</h1>
      <p class="muted">${esc(DOMAINS[c.domain]?.label || '')} · ${esc(SECTORS[c.sector]?.label || '')}</p>
      ${row('שלב', esc(stageLabel(c.stage, c.domain)) + flagText(c, today))}
      ${row('פעולה הבאה', na?.what ? `${esc(na.what)}${na.date ? ` · <span dir="ltr">${esc(na.date)}</span>` : ''}` : (ACTIVE_STAGES.includes(c.stage) ? '<strong>אין — צריך לקבוע</strong>' : ''))}
      ${row('קשר אחרון', c.lastContact ? `<span dir="ltr">${esc(c.lastContact)}</span>` : '')}
      ${row('איש שטח', esc(c.agentName || 'לא משויך'))}
      ${row('טלפון', phoneLinks(c.phone))}
      ${row('כתובת', c.address ? `${esc(c.address)} · <a href="https://waze.com/ul?q=${esc(encodeURIComponent(c.address))}&navigate=yes" target="_blank" rel="noopener">ניווט</a>` : '')}
      ${row('ח"פ', esc(c.companyNumber || ''))}
      ${row('מייל חשבונות', mailLink(emails.accounts))}
      ${row('מייל חשבוניות', mailLink(emails.billing))}
      ${(c.contacts || []).length ? `<h2>אנשי קשר</h2><ul class="contacts">${c.contacts.map((p) => `
        <li><strong>${esc(p.name)}</strong>${p.role ? ` <span class="muted">· ${esc(p.role)}</span>` : ''}<br>
          ${phoneLinks(p.phone)}${p.phone && p.email ? ' · ' : ''}${mailLink(p.email)}</li>`).join('')}</ul>` : ''}
      ${c.notes ? `<h2>הערות</h2><p class="notes">${esc(c.notes)}</p>` : ''}
      <h2>פגישות</h2>
      <div id="meetings">${meetingsHtml(meetings.list, c.domain)}</div>
      <p id="msg" role="alert"></p>
      <div class="bar">
        ${editable ? '<button type="button" data-act="meeting">תיעוד פגישה</button><button type="button" class="secondary" data-act="edit">עריכה</button>' : ''}
        ${canClaimCompany(c, me) ? '<button type="button" data-act="claim">לקחת בעלות</button>' : ''}
        ${c.agentUid === me.uid ? '<button type="button" class="secondary" data-act="release">שחרור בעלות</button>' : ''}
        ${editable && can('editAllCompanies', me) ? '<button type="button" class="danger" data-act="delete">מחיקה</button>' : ''}
      </div>
    </article>`;
}

// ---------- טופס ----------

function contactRow(p = {}) {
  return `
    <fieldset class="contact" data-cid="${esc(p.id || crypto.randomUUID().slice(0, 8))}">
      <legend>איש קשר</legend>
      <label>שם <input name="cname" maxlength="80" value="${esc(p.name || '')}"></label>
      <label>תפקיד <input name="crole" maxlength="80" value="${esc(p.role || '')}"></label>
      <label>טלפון <input name="cphone" type="tel" dir="ltr" maxlength="30" value="${esc(p.phone || '')}"></label>
      <label>מייל <input name="cemail" type="email" dir="ltr" maxlength="120" value="${esc(p.email || '')}"></label>
      <button type="button" class="danger" data-act="rmcontact">הסרת איש הקשר</button>
    </fieldset>`;
}

function sectorOptions(domain, selected) {
  return sectorsOf(domain).map((k) => `<option value="${esc(k)}" ${k === selected ? 'selected' : ''}>${esc(SECTORS[k].label)}</option>`).join('');
}

function drawForm(c) {
  const { root, me } = ctx;
  const isNew = !c;
  const domains = me.domains || [];
  if (isNew) c = { domain: domains[0], sector: sectorsOf(domains[0])[0], contacts: [], emails: {} };
  view = { name: 'form', q: view.q, id: isNew ? null : c.id };
  root.onclick = onClick;
  const emails = c.emails || {};
  root.innerHTML = `
    <form id="companyForm" class="card" novalidate>
      <h1>${isNew ? 'תאגיד חדש' : 'עריכת תאגיד'}</h1>
      <label>שם התאגיד <input name="name" maxlength="120" required value="${esc(c.name || '')}"></label>
      ${isNew && domains.length > 1 ? `
        <label>מחלקה
          <select name="domain">${domains.map((d) => `<option value="${esc(d)}" ${d === c.domain ? 'selected' : ''}>${esc(DOMAINS[d]?.label || d)}</option>`).join('')}</select>
        </label>` : `<p class="muted">${esc(DOMAINS[c.domain]?.label || '')}</p>`}
      <label>סיווג <select name="sector">${sectorOptions(c.domain, fitSector(c.sector, c.domain))}</select></label>
      <label>ח"פ <input name="companyNumber" dir="ltr" maxlength="20" value="${esc(c.companyNumber || '')}"></label>
      <label>טלפון <input name="phone" type="tel" dir="ltr" maxlength="30" value="${esc(c.phone || '')}"></label>
      <label>כתובת <input name="address" maxlength="200" placeholder="רחוב מספר עיר" value="${esc(c.address || '')}"></label>
      <label>מייל חשבונות <input name="accounts" type="email" dir="ltr" maxlength="120" value="${esc(emails.accounts || '')}"></label>
      <label>מייל חשבוניות <input name="billing" type="email" dir="ltr" maxlength="120" value="${esc(emails.billing || '')}"></label>
      <label>הערות <textarea name="notes" rows="4" maxlength="5000">${esc(c.notes || '')}</textarea></label>
      ${isNew ? '' : `
        <label>שלב <select name="stage">${manualStages(c.stage).map((s) => `<option value="${esc(s)}" ${s === c.stage ? 'selected' : ''}>${esc(s)}. ${esc(stageLabel(s, c.domain))}</option>`).join('')}</select></label>
        <label>מצב <select name="health">${Object.entries(HEALTH).map(([k, l]) => `<option value="${esc(k)}" ${k === (c.health || 'ok') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <fieldset>
          <legend>פעולה הבאה</legend>
          <label>מה <input name="naWhat" maxlength="200" value="${esc(c.nextAction?.what || '')}"></label>
          <label>עד מתי <input name="naDate" type="date" value="${esc(c.nextAction?.date || '')}"></label>
        </fieldset>`}
      <h2>אנשי קשר</h2>
      <div id="contacts">${(c.contacts || []).map(contactRow).join('')}</div>
      <button type="button" class="secondary" data-act="addcontact">הוספת איש קשר</button>
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירה</button>
        <button type="button" class="secondary" data-act="cancel">ביטול</button>
      </div>
    </form>`;
  const form = document.getElementById('companyForm');
  form.domain?.addEventListener('change', () => {
    form.sector.innerHTML = sectorOptions(form.domain.value, fitSector(form.sector.value, form.domain.value));
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); save(form, isNew ? null : c); });
}

function readForm(form, c) {
  const val = (n) => form[n].value.trim();
  const contacts = [...form.querySelectorAll('fieldset.contact')].map((f) => ({
    id: f.dataset.cid,
    name: f.querySelector('[name=cname]').value.trim(),
    role: f.querySelector('[name=crole]').value.trim(),
    phone: f.querySelector('[name=cphone]').value.trim(),
    email: f.querySelector('[name=cemail]').value.trim(),
  })).filter((p) => p.name || p.role || p.phone || p.email);
  return {
    id: c?.id,
    name: val('name').replace(/\s+/g, ' '),
    domain: c ? c.domain : (form.domain ? form.domain.value : ctx.me.domains[0]),
    sector: form.sector.value,
    companyNumber: val('companyNumber'),
    phone: val('phone'),
    address: val('address'),
    emails: { accounts: val('accounts'), billing: val('billing') },
    notes: form.notes.value.trim(),
    contacts,
    ...(c ? {
      stage: Number(form.stage.value),
      health: form.health.value,
      nextAction: val('naWhat') || form.naDate.value ? { what: val('naWhat'), date: form.naDate.value } : null,
    } : {}),
  };
}

function audit(batch, action, c, changes) {
  const { me } = ctx;
  batch.set(doc(collection(db, 'auditLog')), {
    at: serverTimestamp(), by: me.uid, byName: me.name || '',
    action, target: c.id, targetName: c.name, changes,
  });
}

async function save(form, c) {
  const { me } = ctx;
  const msg = document.getElementById('msg');
  const f = readForm(form, c);
  const err = validateCompanyForm(f, all, todayIso());
  if (err) { msg.textContent = err; return; }

  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  const batch = writeBatch(db);
  const stamp = { updatedAt: serverTimestamp(), updatedBy: me.uid };
  let id;
  try {
    if (!c) {
      const ref = doc(collection(db, 'companies'));
      id = ref.id;
      const mine = can('claimCompanies', me); // איש שטח שפותח ליד — הליד שלו
      const { id: _, ...fields } = f;
      const record = {
        ...fields, stage: 1,
        agentUid: mine ? me.uid : '', agentName: mine ? (me.name || '') : '',
        createdAt: serverTimestamp(), createdBy: me.uid, ...stamp, deletedAt: null,
      };
      batch.set(ref, record);
      audit(batch, 'company.create', { id, name: f.name }, { created: { ...fields, agentName: record.agentName } });
    } else {
      id = c.id;
      // ברירות המחדל של שדות שנוספו בשלב 3 — אחרת כל עריכה ראשונה נרשמת כשינוי שלהם
      const changes = diffFields({ ...c, health: c.health || 'ok', nextAction: c.nextAction || null }, f, EDITABLE);
      if (!Object.keys(changes).length) { view = { name: 'card', q: view.q, id }; draw(); return; }
      const update = Object.fromEntries(EDITABLE.map((k) => [k, f[k]]));
      batch.update(doc(db, 'companies', id), { ...update, ...stamp });
      audit(batch, 'company.update', { id, name: f.name }, changes);
    }
    await batch.commit();
  } catch (e) {
    button.disabled = false;
    msg.textContent = e.code === 'permission-denied' ? 'אין הרשאה לשמור את התאגיד הזה' : 'השמירה נכשלה. נסו שוב';
    return;
  }
  view = { name: 'card', q: view.q, id };
  draw();
}

// ---------- פעולות מהכרטיס ----------

// הסנכרון החי מצייר את הכרטיס מחדש אחרי ההצלחה, ולכן אין הודעת "נשמר"
async function quickUpdate(c, fields, action, changes) {
  const { me } = ctx;
  const batch = writeBatch(db);
  batch.update(doc(db, 'companies', c.id), { ...fields, updatedAt: serverTimestamp(), updatedBy: me.uid });
  audit(batch, action, c, changes);
  try {
    await batch.commit();
  } catch (e) {
    const m = document.getElementById('msg');
    if (m) m.textContent = e.code === 'permission-denied' ? 'אין הרשאה לפעולה הזו' : 'הפעולה נכשלה. נסו שוב';
  }
}

function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !ctx) return;
  const { me } = ctx;
  const act = b.dataset.act;
  const current = () => all.find((x) => x.id === view.id);
  if (act === 'open') { view = { name: 'card', q: view.q, id: b.dataset.id }; draw(); window.scrollTo(0, 0); }
  if (act === 'list') { view = { name: 'list', q: view.q, id: null }; draw(); }
  if (act === 'new') drawForm(null);
  if (act === 'edit') { const c = current(); if (c) drawForm(c); }
  if (act === 'meeting') {
    const c = current();
    if (!c) return;
    view = { name: 'meeting', q: view.q, id: c.id };
    drawMeetingForm(ctx.root, c, me, (saved) => {
      if (saved) meetings = { id: null, list: null }; // טעינה מחדש של הרשימה
      view = { name: 'card', q: view.q, id: c.id };
      draw();
    });
  }
  if (act === 'cancel') { view = { name: view.id ? 'card' : 'list', q: view.q, id: view.id }; draw(); }
  if (act === 'addcontact') document.getElementById('contacts').insertAdjacentHTML('beforeend', contactRow());
  if (act === 'rmcontact') b.closest('fieldset.contact').remove();
  if (act === 'claim') {
    const c = current();
    if (c) quickUpdate(c, { agentUid: me.uid, agentName: me.name || '' }, 'company.claim', { agentName: { from: '', to: me.name || '' } });
  }
  if (act === 'release') {
    const c = current();
    if (c && confirm(`לשחרר את הבעלות על ${c.name}? התאגיד יחזור להיות לא משויך.`)) {
      quickUpdate(c, { agentUid: '', agentName: '' }, 'company.release', { agentName: { from: c.agentName || '', to: '' } });
    }
  }
  if (act === 'delete') {
    const c = current();
    if (c && confirm(`למחוק את ${c.name}? התאגיד ייעלם מהרשימה. הרשומה נשמרת במסד ואפשר לשחזר אותה.`)) {
      quickUpdate(c, { deletedAt: serverTimestamp(), deletedBy: me.uid }, 'company.delete', { deleted: true });
    }
  }
}
