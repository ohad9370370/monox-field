// פגישות: טופס תיעוד ורשימה בכרטיס התאגיד.
// פגישה נכתבת באותו batch עם עדכון התאגיד (שלב, פעולה הבאה, קשר אחרון)
// ועם רשומת יומן. החוקים בודקים שהשלב בפגישה ובתאגיד זהה.
import { collection, query, where, getDocs, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc, stageLabel, manualStages, validateMeeting, todayIso, OUTCOMES, ACTIVE_STAGES } from './core.js';
import { db, commit } from './firebase.js';
import { dayHtml } from './i18n.js';

// התיחום למחלקה חייב להופיע בשאילתה — החוקים דורשים אותו
export async function loadMeetings(c) {
  const q = query(collection(db, 'meetings'), where('companyId', '==', c.id), where('domain', '==', c.domain));
  return (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
export function meetingsHtml(list, domain) {
  if (!list) return '<p class="muted">טוען פגישות…</p>';
  if (!list.length) return '<p class="muted">עוד לא תועדו פגישות.</p>';
  return `<ul class="contacts">${list.map((m) => `
    <li>
      <strong>${dayHtml(m.date)}</strong> · ${esc(OUTCOMES[m.outcome] || '')}
      ${m.stageAfter !== m.stageBefore ? ` · <span>${esc(stageLabel(m.stageBefore, domain))} ← ${esc(stageLabel(m.stageAfter, domain))}</span>` : ''}
      <span class="muted"> · תיעד/ה: ${esc(m.loggedByName || '')}</span>
      ${m.accompaniedBy?.length ? `<span class="muted"> · הצטרפו: ${esc(m.accompaniedBy.map((a) => a.name).join(', '))}</span>` : ''}
      ${m.participants?.length ? `<br><span class="muted">עם: ${esc(m.participants.map((p) => p.name).join(', '))}</span>` : ''}
      <p class="notes">${esc(m.notes)}</p>
      ${m.helpNeeded ? `<p role="note"><strong>צריך עזרה:</strong> ${esc(m.helpWhat)}</p>` : ''}
    </li>`).join('')}</ul>`;
}

// agents: אנשי שטח שאפשר לסמן כמצטרפים (בלי המוביל ובלי מי שמתעד)
export function drawMeetingForm(root, c, me, done, agents = []) {
  const others = agents.filter((a) => a.uid !== me.uid && a.uid !== c.agentUid);
  const today = todayIso();
  const na = c.nextAction || {};
  root.innerHTML = `
    <form id="meetingForm" class="card" novalidate>
      <h1>תיעוד פגישה</h1>
      <p class="muted">${esc(c.name)}</p>
      <label>תאריך <input name="date" type="date" max="${esc(today)}" value="${esc(today)}" required></label>
      <label>איך הסתיימה
        <select name="outcome">${Object.entries(OUTCOMES).map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join('')}</select>
      </label>
      <label>סיכום <textarea name="notes" rows="4" maxlength="5000" required></textarea></label>
      ${(c.contacts || []).length ? `<fieldset><legend>עם מי נפגשנו</legend>${c.contacts.map((p) => `
        <label class="check"><input type="checkbox" name="participant" value="${esc(p.id)}"> ${esc(p.name)}${p.role ? ` <span class="muted">· ${esc(p.role)}</span>` : ''}</label>`).join('')}
      </fieldset>` : ''}
      ${others.length ? `<fieldset><legend>מי מהצוות הצטרף</legend>${others.map((a) => `
        <label class="check"><input type="checkbox" name="accompanied" value="${esc(a.uid)}" data-name="${esc(a.name)}"> ${esc(a.name)}</label>`).join('')}
      </fieldset>` : ''}
      <label>שלב אחרי הפגישה
        <select name="stage">${manualStages(c.stage).map((s) => `<option value="${esc(s)}" ${s === c.stage ? 'selected' : ''}>${esc(s)}. ${esc(stageLabel(s, c.domain))}</option>`).join('')}</select>
      </label>
      <fieldset>
        <legend>פעולה הבאה <span class="muted" id="naHint"></span></legend>
        <label>מה <input name="naWhat" maxlength="200" value="${esc(na.what || '')}"></label>
        <label>עד מתי <input name="naDate" type="date" min="${esc(today)}" value="${esc(na.date && na.date >= today ? na.date : '')}"></label>
      </fieldset>
      <label class="check"><input type="checkbox" name="help"> צריך עזרה מהמנהל</label>
      <label id="helpWrap" hidden>במה <input name="helpWhat" maxlength="500"></label>
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירה</button>
        <button type="button" class="secondary" id="mCancel">ביטול</button>
      </div>
    </form>`;
  const form = document.getElementById('meetingForm');
  const hint = () => {
    document.getElementById('naHint').textContent = ACTIVE_STAGES.includes(Number(form.stage.value)) ? '(חובה בשלב הזה)' : '';
  };
  hint();
  form.stage.addEventListener('change', hint);
  form.help.addEventListener('change', () => { document.getElementById('helpWrap').hidden = !form.help.checked; });
  document.getElementById('mCancel').addEventListener('click', () => done(false));
  form.addEventListener('submit', (e) => { e.preventDefault(); save(form, c, me, today, done); });
}

async function save(form, c, me, today, done) {
  const msg = document.getElementById('msg');
  const picked = new Set([...form.querySelectorAll('[name=participant]:checked')].map((i) => i.value));
  const m = {
    date: form.date.value,
    notes: form.notes.value.trim(),
    outcome: form.outcome.value,
    stageAfter: Number(form.stage.value),
    nextAction: { what: form.naWhat.value.trim(), date: form.naDate.value },
    helpNeeded: form.help.checked,
    helpWhat: form.help.checked ? form.helpWhat.value.trim() : '',
  };
  const err = validateMeeting(m, c.stage, today);
  if (err) { msg.textContent = err; return; }

  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  const nextAction = m.nextAction.what ? m.nextAction : null;
  const ref = doc(collection(db, 'meetings'));
  const batch = writeBatch(db);
  batch.set(ref, {
    ...m, nextAction,
    companyId: c.id, companyName: c.name, domain: c.domain,
    loggedBy: me.uid, loggedByName: me.name || '',
    leadAgentUid: c.agentUid || '', leadAgentName: c.agentName || '',
    participants: (c.contacts || []).filter((p) => picked.has(p.id)).map((p) => ({ contactId: p.id, name: p.name, role: p.role || '' })),
    // ליווי נספר בביצועים בנפרד מהובלה (האפיון §5.3)
    accompaniedBy: [...form.querySelectorAll('[name=accompanied]:checked')].map((i) => ({ uid: i.value, name: i.dataset.name })),
    stageBefore: c.stage,
    createdAt: serverTimestamp(),
  });
  // פגישה ישנה שמתועדת באיחור לא מחזירה אחורה את "קשר אחרון"
  const company = { stage: m.stageAfter, updatedAt: serverTimestamp(), updatedBy: me.uid };
  if (!c.lastContact || m.date > c.lastContact) company.lastContact = m.date;
  if (nextAction) company.nextAction = nextAction;
  batch.update(doc(db, 'companies', c.id), company);
  const changes = { meeting: ref.id, outcome: m.outcome };
  if (m.stageAfter !== c.stage) changes.stage = { from: c.stage, to: m.stageAfter };
  if (nextAction && (nextAction.what !== c.nextAction?.what || nextAction.date !== c.nextAction?.date)) {
    changes.nextAction = { from: c.nextAction || null, to: nextAction };
  }
  batch.set(doc(collection(db, 'auditLog')), {
    at: serverTimestamp(), by: me.uid, byName: me.name || '',
    action: 'meeting.create', target: c.id, targetName: c.name, changes, domain: c.domain,
  });
  let queued;
  try {
    queued = await commit(batch);
  } catch (e) {
    button.disabled = false;
    msg.textContent = e.code === 'permission-denied' ? 'אין הרשאה לתעד פגישה בתאגיד הזה' : 'השמירה נכשלה. נסו שוב';
    return;
  }
  done(true, queued);
}
