// סבב (האפיון §9.3): לוח שבועי — לכל יום עבודה, לכל איש שטח: נתב"ג או שטח.
// כל אחד משבץ את עצמו; setAnyDuty משבץ אחרים. החוקים אוכפים את אותו דבר.
import { collection, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc, can, DUTY, dayPlanId, dutyOf, effectiveDay, landingsOn, weekDates } from './core.js';
import { db, commit } from './firebase.js';
import { dayHtml, dayText, rangeHtml } from './i18n.js';
import { icon } from './icons.js';

export const DOW = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const dowOf = (iso) => DOW[new Date(iso + 'T12:00:00Z').getUTCDay()];

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
export function rotationHtml({ anchor, today, agents, plan, events, me }) {
  const dates = weekDates(anchor);
  const mayEdit = (uid) => uid === me.uid || can('setAnyDuty', me);
  return `
    <div class="pager">
      <button type="button" class="icon-btn" data-act="rotWeek" data-delta="-7" aria-label="שבוע קודם" title="שבוע קודם">${icon('prev', 'flip')}</button>
      <strong>${rangeHtml(dates[0], dates[6])}</strong>
      <button type="button" class="icon-btn" data-act="rotWeek" data-delta="7" aria-label="שבוע הבא" title="שבוע הבא">${icon('next', 'flip')}</button>
    </div>
    <p class="muted"><span class="chip airport">${esc(DUTY.airport)}</span> בנתב"ג, מלווה את הנחיתה ·
      <span class="chip field">${esc(DUTY.field)}</span> יוצא לפגישות. מי שמנהל נחיתה באותו יום נספר בנתב"ג גם בלי שיבוץ.</p>
    ${agents.length ? '' : '<p class="muted">אין עדיין אנשי שטח ברשימת הצוות.</p>'}
    ${dates.slice(0, 5).map((d) => {
      const n = landingsOn(events, d).length;
      return `
        <section class="card rot-day ${d === today ? 'today' : ''}" aria-label="${esc(dayText(d, { weekday: true }))}">
          <h2>${esc(dowOf(d))} <span class="muted">${dayHtml(d)}</span>
            ${n ? `<span class="chip airport">${esc(n)} נחיתות</span>` : '<span class="muted">אין נחיתה</span>'}</h2>
          ${agents.map((a) => {
            const duty = dutyOf(plan, a.uid, d);
            const eff = effectiveDay(plan, a.uid, d, events);
            const ghost = duty === 'airport' && eff === 'field';
            return `<div class="rot-row">
              <span>${esc(a.name)}</span>
              ${mayEdit(a.uid)
                ? `<select data-duty data-uid="${esc(a.uid)}" data-name="${esc(a.name)}" data-date="${esc(d)}" class="${esc(eff)}"
                     aria-label="שיבוץ ${esc(a.name)} · ${esc(dayText(d, { weekday: true }))}">
                     ${Object.entries(DUTY).map(([k, l]) => `<option value="${k}" ${k === duty ? 'selected' : ''}>${esc(l)}</option>`).join('')}
                   </select>`
                : `<span class="chip ${esc(eff)}">${esc(DUTY[eff])}</span>`}
            </div>
            ${ghost ? '<p class="flag-attention small">שובץ לנתב"ג ואין נחיתה — נספר כיום שטח</p>' : ''}`;
          }).join('')}
        </section>`;
    }).join('')}`;
}

export function setDuty(me, { uid, name, date }, duty) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'dayPlan', dayPlanId(uid, date)), {
    uid, name, date, duty, setBy: me.uid, setByName: me.name || '', updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'auditLog')), {
    at: serverTimestamp(), by: me.uid, byName: me.name || '', action: 'duty.set', target: uid, targetName: name,
    changes: { date, duty: DUTY[duty] }, domain: 'building',
  });
  return commit(batch);
}
