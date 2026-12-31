// נחיתות (אירועי החתמה): רשימה וכיסוי, כרטיס, פתיחה ועריכה, ביטול, סגירה בדיווח.
// פתיחה של נחיתה ראשונה לתאגיד מעלה אותו לשלב 7 באותו batch (האפיון §8.1).
// החוקים בודקים את ההמרה, את חישוב המחתימים ואת ההרשאה לכל פעולה.
import { collection, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {
  esc, can, SIGNING, signersNeededFor, landingGaps, translatorMatch, validateEvent, validateClose,
  todayIso, stageLabel, diffFields, canFixReport, isoDay,
} from './core.js';
import { db, commit } from './firebase.js';
import { dayHtml } from './i18n.js';

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML

export const STATUS = { scheduled: 'מתוכננת', completed: 'דווחה', cancelled: 'בוטלה' };
const label = (domain) => (SIGNING[domain] || SIGNING.building).label;
const nameOf = (list, id) => list.find((x) => x.id === id)?.name || 'לא ידוע';

// שורה ברשימת הנחיתות / בכרטיס התאגיד: תאריך, תאגיד, מצב, ופערים אם יש
// לוח הסבב, לפער "אף אחד לא משובץ לנתב"ג". null = למשתמש אין סבב (אין בנייה)
let plan = null;
export function setDutyPlan(p) { plan = p; }

export function eventRow(ev, today, showCompany = true) {
  const gaps = ev.status !== 'scheduled' ? [] : landingGaps(ev, today, plan);
  return `
    <li>
      <button type="button" class="card rowbtn" data-act="event" data-id="${esc(ev.id)}">
        <strong>${dayHtml(ev.date, { time: ev.time })}${showCompany ? ' · ' + esc(ev.companyName) : ''}</strong>
        <span class="muted">${esc(STATUS[ev.status] || '')} · ${esc(ev.workerCount || '?')} עובדים${ev.nationality ? ' · ' + esc(ev.nationality) : ''} · מחתימים ${esc((ev.signers || []).length)}/${esc(ev.signersNeeded)}</span>
        ${gaps.length ? `<span class="flag-overdue">${gaps.map(esc).join(' · ')}</span>` : (ev.status === 'scheduled' ? '<span class="ok">מכוסה</span>' : '')}
      </button>
    </li>`;
}

export function eventCardHtml(ev, { me, signers, translators, today }) {
  const row = (l, html) => (html ? `<div class="kv"><span class="muted">${l}</span><span>${html}</span></div>` : '');
  const gaps = ev.status !== 'scheduled' ? [] : landingGaps(ev, today, plan);
  const open = ev.status === 'scheduled';
  return `
    <div class="bar"><button type="button" class="secondary" data-act="back">חזרה</button></div>
    <article class="card">
      <h1>${esc(label(ev.domain))} · ${esc(ev.companyName)}</h1>
      <p class="muted">${esc(STATUS[ev.status])}</p>
      ${gaps.length ? `<p role="note" class="flag-overdue"><strong>פערים:</strong> ${gaps.map(esc).join(' · ')}</p>` : ''}
      ${row('מתי', dayHtml(ev.date, { time: ev.time }))}
      ${row('מנהל', esc(ev.agentName || 'אין'))}
      ${row('עובדים', esc(ev.workerCount || 'לא ידוע'))}
      ${row('לאום', esc(ev.nationality))}
      ${row('טיסה', ev.flightNumber ? `<span dir="ltr">${esc(ev.flightNumber)}</span>` : '')}
      ${row('איש קשר', esc(ev.contactPerson))}
      ${row('מחתימים', `${esc((ev.signers || []).length)} מתוך ${esc(ev.signersNeeded)}${ev.signersNeededBy ? ` <span class="muted">(החישוב: ${esc(ev.signersNeededAuto)}, שינה: ${esc(ev.signersNeededByName)})</span>` : ''}`)}
      ${(ev.signers || []).length ? `<ul class="contacts">${ev.signers.map((id) => `<li>${esc(nameOf(signers, id))}</li>`).join('')}</ul>` : ''}
      ${row('מתורגמן', ev.translator ? `${esc(ev.translator.name)} <span class="muted">· ${esc(ev.translator.language)}</span>` : '')}
      ${ev.notes ? `<h2>הערות</h2><p class="notes">${esc(ev.notes)}</p>` : ''}
      ${ev.status === 'completed' ? `
        <h2>דיווח סיום</h2>
        ${row('הגיעו', esc(ev.arrived))}
        ${row('הוחתמו', esc(ev.signedTotal))}
        ${(ev.signerResults || []).length ? `<ul class="contacts">${ev.signerResults.map((r) => `<li>${esc(nameOf(signers, r.signerId))}: ${esc(r.signed)}</li>`).join('')}</ul>` : ''}
        ${ev.landingNotes ? `<p class="notes">${esc(ev.landingNotes)}</p>` : ''}
        ${row('תוקן', ev.correctedAt ? dayHtml(isoDay(ev.correctedAt)) : '')}` : ''}
      <p id="msg" role="alert"></p>
      <div class="bar">
        ${open && can('closeLandings', me) && ev.date <= today ? '<button type="button" data-act="closeEvent">דיווח סיום</button>' : ''}
        ${canFixReport(ev, me) ? '<button type="button" class="secondary" data-act="closeEvent">תיקון הדיווח</button>' : ''}
        ${open && can('createLandings', me) ? `<button type="button" class="secondary" data-act="editEvent">עריכה</button><button type="button" class="danger" data-act="cancelEvent">ביטול ה${esc(label(ev.domain))}</button>` : ''}
      </div>
    </article>`;
}

function audit(batch, me, action, ev, changes) {
  batch.set(doc(collection(db, 'auditLog')), {
    at: serverTimestamp(), by: me.uid, byName: me.name || '',
    action, target: ev.id, targetName: ev.companyName, changes, domain: ev.domain,
  });
}

// ---------- פתיחה ועריכה ----------

export function drawEventForm(root, ev, { me, companies, signers, translators, companyId }, done) {
  const today = todayIso();
  const isNew = !ev;
  const e = ev || { companyId: companyId || '', date: today, time: '', workerCount: 0, nationality: '', flightNumber: '', contactPerson: '', signers: [], translator: null, notes: '' };
  const choosable = companies.filter((c) => SIGNING[c.domain] && (me.domains || []).includes(c.domain));
  // כותרת: "נחיתה" בבנייה, "החתמה" בחקלאות — לפי התאגיד, או המחלקה היחידה של המשתמש
  const mySigning = (me.domains || []).filter((d) => SIGNING[d]);
  const formDomain = companies.find((c) => c.id === e.companyId)?.domain || e.domain || (mySigning.length === 1 ? mySigning[0] : 'building');
  const override = can('overrideStaffing', me);
  const activeSigners = signers.filter((s) => s.active || e.signers.includes(s.id));
  const activeTr = translators.filter((t) => t.active || t.id === e.translator?.translatorId);
  root.innerHTML = `
    <form id="eventForm" class="card" novalidate>
      <h1>${isNew ? `${esc(label(formDomain))} חדשה` : `עריכת ${esc(label(formDomain))}`}</h1>
      ${isNew ? `<label>תאגיד
        <input name="company" list="companyList" autocomplete="off" value="${esc(choosable.find((c) => c.id === e.companyId)?.name || '')}" required>
        <datalist id="companyList">${choosable.map((c) => `<option value="${esc(c.name)}"></option>`).join('')}</datalist>
      </label>` : `<p class="muted">${esc(e.companyName)}</p>`}
      <label>תאריך <input name="date" type="date" ${isNew ? `min="${esc(today)}"` : ''} value="${esc(e.date)}" required></label>
      <label>שעה <input name="time" type="time" value="${esc(e.time)}"></label>
      <label>כמה עובדים <input name="workerCount" type="number" inputmode="numeric" min="0" max="500" value="${esc(e.workerCount || '')}"></label>
      <p class="muted" id="auto" role="status"></p>
      ${override ? `<label>מחתימים נדרשים בפועל <input name="signersNeeded" type="number" inputmode="numeric" min="0" max="100" value="${esc(e.signersNeeded ?? '')}"></label>` : ''}
      <label>לאום <input name="nationality" maxlength="40" value="${esc(e.nationality)}"></label>
      <label>מספר טיסה <input name="flightNumber" maxlength="20" dir="ltr" value="${esc(e.flightNumber)}"></label>
      <label>איש קשר בנחיתה <input name="contactPerson" maxlength="80" value="${esc(e.contactPerson)}"></label>
      <fieldset><legend>מחתימים</legend>
        ${activeSigners.length ? activeSigners.map((s) => `<label class="check"><input type="checkbox" name="signer" value="${esc(s.id)}" ${e.signers.includes(s.id) ? 'checked' : ''}> ${esc(s.name)}</label>`).join('')
          : '<p class="muted">אין מחתימים במאגר עדיין.</p>'}
      </fieldset>
      <label>מתורגמן
        <select name="translator"><option value="">— אין עדיין —</option>${activeTr.map((t) => `<option value="${esc(t.id)}" ${t.id === e.translator?.translatorId ? 'selected' : ''}>${esc(t.name)} · ${esc(t.language)}</option>`).join('')}</select>
      </label>
      <p class="muted" id="trMatch" role="status"></p>
      <label>הערות <textarea name="notes" rows="3" maxlength="2000">${esc(e.notes)}</textarea></label>
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירה</button>
        <button type="button" class="secondary" id="evCancel">ביטול</button>
      </div>
    </form>`;
  const form = document.getElementById('eventForm');
  const company = () => (isNew ? choosable.find((c) => c.name === form.company.value.trim()) : companies.find((c) => c.id === e.companyId));
  const hints = () => {
    const domain = company()?.domain || e.domain || 'building';
    const auto = signersNeededFor(Number(form.workerCount.value), domain);
    document.getElementById('auto').textContent = `לפי החישוב: ${auto} מחתימים (אחד לכל 6 עובדים)`;
    const t = translators.find((x) => x.id === form.translator.value);
    const m = t ? translatorMatch(t.language, form.nationality.value) : 'unknown';
    document.getElementById('trMatch').textContent = m === 'mismatch' ? `שימו לב: ${t.name} דובר/ת ${t.language}, לא את שפת ${form.nationality.value.trim()}` : '';
  };
  hints();
  form.addEventListener('input', hints);
  document.getElementById('evCancel').addEventListener('click', () => done(false));
  form.addEventListener('submit', (x) => { x.preventDefault(); saveEvent(form, e, isNew, company(), { me, translators, today, override }, done); });
}

async function saveEvent(form, e, isNew, c, { me, translators, today, override }, done) {
  const msg = document.getElementById('msg');
  if (!c) { msg.textContent = 'בחרו תאגיד מהרשימה'; return; }
  const workerCount = Number(form.workerCount.value || 0);
  const auto = signersNeededFor(workerCount, c.domain);
  const wanted = override && form.signersNeeded.value !== '' ? Number(form.signersNeeded.value) : auto;
  // עקיפה נשמרת רק אם היא שונה מהחישוב; מי שלא רשאי לעקוף — שומר על העקיפה הקיימת אם כמות העובדים לא השתנתה
  const keepOld = !override && !isNew && e.signersNeededBy && workerCount === e.workerCount;
  const staffing = keepOld
    ? { signersNeededAuto: e.signersNeededAuto, signersNeeded: e.signersNeeded, signersNeededBy: e.signersNeededBy, signersNeededByName: e.signersNeededByName }
    : { signersNeededAuto: auto, signersNeeded: wanted, signersNeededBy: wanted === auto ? '' : me.uid, signersNeededByName: wanted === auto ? '' : (me.name || '') };
  const t = translators.find((x) => x.id === form.translator.value);
  const f = {
    companyId: c.id, date: form.date.value, time: form.time.value,
    workerCount, nationality: form.nationality.value.trim(), flightNumber: form.flightNumber.value.trim(),
    contactPerson: form.contactPerson.value.trim(), notes: form.notes.value.trim(),
    signers: [...form.querySelectorAll('[name=signer]:checked')].map((i) => i.value),
    translator: t ? { translatorId: t.id, name: t.name, language: t.language } : null,
    ...staffing,
  };
  const err = validateEvent(f, today, isNew);
  if (err) { msg.textContent = err; return; }

  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  const batch = writeBatch(db);
  const stamp = { updatedAt: serverTimestamp(), updatedBy: me.uid };
  let ref, changes;
  if (isNew) {
    ref = doc(collection(db, 'events'));
    batch.set(ref, {
      type: 'landing', status: 'scheduled', domain: c.domain, companyName: c.name,
      agentUid: c.agentUid || '', agentName: c.agentName || '',
      ...f, createdAt: serverTimestamp(), createdBy: me.uid, ...stamp,
    });
    changes = { created: { date: f.date, workerCount: f.workerCount } };
    // נחיתה ראשונה = התאגיד פעיל (שלב 7 נקבע רק כאן)
    if (c.stage !== 7) {
      batch.update(doc(db, 'companies', c.id), { stage: 7, convertedAt: f.date, firstEvent: ref.id, ...stamp });
      changes.stage = { from: c.stage, to: 7 };
    }
  } else {
    ref = doc(db, 'events', e.id);
    batch.update(ref, { ...f, ...stamp });
    changes = diffFields(e, f, Object.keys(f));
  }
  audit(batch, me, isNew ? 'event.create' : 'event.update', { id: ref.id, companyName: c.name, domain: c.domain }, changes);
  let queued;
  try {
    queued = await commit(batch);
  } catch (x) {
    button.disabled = false;
    msg.textContent = x.code === 'permission-denied' ? 'אין הרשאה לשמור את הנחיתה הזו' : 'השמירה נכשלה. נסו שוב';
    return;
  }
  done(true, queued, ref.id);
}

export async function cancelEvent(ev, me) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'events', ev.id), { status: 'cancelled', updatedAt: serverTimestamp(), updatedBy: me.uid });
  audit(batch, me, 'event.cancel', ev, { status: { from: ev.status, to: 'cancelled' } });
  return commit(batch);
}

// ---------- סגירה בדיווח ----------

// נחיתה שכבר דווחה — אותו טופס, ממולא, כתיקון (correctedBy/At; closedBy/At נשארים)
export function drawCloseForm(root, ev, { me, signers }, done) {
  const fix = ev.status === 'completed';
  const was = Object.fromEntries((ev.signerResults || []).map((r) => [r.signerId, r.signed]));
  const assigned = fix && ev.signerResults?.length ? ev.signerResults.map((r) => r.signerId) : (ev.signers || []);
  root.innerHTML = `
    <form id="closeForm" class="card" novalidate>
      <h1>${fix ? 'תיקון הדיווח' : 'דיווח סיום'}</h1>
      <p class="muted">${esc(ev.companyName)} · ${dayHtml(ev.date)} · צפויים ${esc(ev.workerCount || '?')}</p>
      <label>כמה עובדים הגיעו <input name="arrived" type="number" inputmode="numeric" min="0" max="1000" value="${esc(fix ? ev.arrived : ev.workerCount || '')}" required></label>
      <fieldset><legend>כמה החתים כל מחתים</legend>
        ${assigned.length ? assigned.map((id) => `<label>${esc(nameOf(signers, id))} <input name="signed" data-id="${esc(id)}" type="number" inputmode="numeric" min="0" max="1000" value="${esc(was[id] ?? 0)}"></label>`).join('')
          : '<label>סך הכל הוחתמו <input name="signed" data-id="" type="number" inputmode="numeric" min="0" max="1000" value="${esc(fix ? ev.signedTotal : 0)}"></label>'}
      </fieldset>
      <p class="muted" id="total" role="status"></p>
      <label>הערות <textarea name="landingNotes" rows="3" maxlength="2000">${esc(fix ? ev.landingNotes || '' : '')}</textarea></label>
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירת הדיווח</button>
        <button type="button" class="secondary" id="clCancel">ביטול</button>
      </div>
    </form>`;
  const form = document.getElementById('closeForm');
  const read = () => ({
    arrived: form.arrived.value.trim() === '' ? NaN : Number(form.arrived.value),
    signerResults: [...form.querySelectorAll('[name=signed]')].map((i) => ({ signerId: i.dataset.id, signed: Number(i.value || 0) })),
    landingNotes: form.landingNotes.value.trim(),
  });
  const total = () => { const r = read(); document.getElementById('total').textContent = `סך הכל הוחתמו: ${r.signerResults.reduce((s, x) => s + x.signed, 0)}`; };
  total();
  form.addEventListener('input', total);
  document.getElementById('clCancel').addEventListener('click', () => done(false));
  form.addEventListener('submit', async (x) => {
    x.preventDefault();
    const msg = document.getElementById('msg');
    const r = read();
    const err = validateClose(r);
    if (err) { msg.textContent = err; return; }
    const signedTotal = r.signerResults.reduce((s, y) => s + y.signed, 0);
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    const batch = writeBatch(db);
    const stamp = { updatedAt: serverTimestamp(), updatedBy: me.uid };
    if (fix) {
      const changes = diffFields(ev, { ...r, signedTotal }, ['arrived', 'signedTotal', 'signerResults', 'landingNotes']);
      if (!Object.keys(changes).length) { done(false); return; }
      batch.update(doc(db, 'events', ev.id), { ...r, signedTotal, correctedBy: me.uid, correctedAt: serverTimestamp(), ...stamp });
      audit(batch, me, 'event.fix', ev, changes);
    } else {
      batch.update(doc(db, 'events', ev.id), { status: 'completed', ...r, signedTotal, closedBy: me.uid, closedAt: serverTimestamp(), ...stamp });
      audit(batch, me, 'event.close', ev, { arrived: r.arrived, signedTotal });
    }
    let queued;
    try {
      queued = await commit(batch);
    } catch (y) {
      button.disabled = false;
      msg.textContent = y.code === 'permission-denied' ? 'אין הרשאה לדווח על הנחיתה הזו' : 'השמירה נכשלה. נסו שוב';
      return;
    }
    done(true, queued);
  });
}

// ניקוד בכרטיס התאגיד (האפיון §7.2–7.4)
export function scoreHtml(sc, tier, verdict, tierLabel, c) {
  if (!SIGNING[c.domain]) return '';
  const toneClass = { ok: 'ok', warn: 'flag-attention', none: 'muted' }[verdict.tone];
  return `
    <p class="small ${toneClass}">${esc(verdict.text)}</p>
    ${sc.planned ? `<div class="kv"><span class="muted">תפוקה</span><span>${esc(sc.done)} דווחו מתוך ${esc(sc.planned)} · הגיעו ${esc(sc.arrived)} · נפתחו ${esc(sc.accounts)} חשבונות${sc.rate !== null ? ` · יחס ${esc(sc.rate)}%` : ''}</span></div>` : ''}
    ${sc.rank ? `<div class="kv"><span class="muted">דירוג</span><span>${esc(sc.rank)} מתוך ${esc(sc.of)} · ${esc(tierLabel)}</span></div>` : ''}
    ${c.convertedAt ? `<div class="kv"><span class="muted">${esc(stageLabel(7, c.domain))} מאז</span><span>${dayHtml(c.convertedAt)}</span></div>` : ''}`;
}
