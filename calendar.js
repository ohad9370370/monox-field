// יומן (האפיון §9.2): אישי · חודשי · צוות. איש שטח רואה את עצמו; שאר הפרופילים — את הצוות.
// ייצוא ICS ליומן של הטלפון.
// ponytail: לוח הסבב נטען 120 יום אחורה — חודש ישן יותר יוצג בלי תורנויות
import { esc, DUTY, addDays, calendarItems, buildIcs, effectiveDay } from './core.js';
import { DOW, dowOf } from './rotation.js';
import { dayHtml, dayText, monthText } from './i18n.js';
import { icon } from './icons.js';

const KIND = { landing: 'נחיתה', action: 'לעשות', meeting: 'פגישה', airport: 'נתב"ג' };

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
function itemRow(it) {
  const act = it.kind === 'landing' ? `data-act="event" data-id="${esc(it.id)}"` : it.companyId ? `data-act="open" data-id="${esc(it.companyId)}"` : '';
  const body = `<span class="chip ${esc(it.kind)}">${esc(KIND[it.kind])}</span>
    ${it.time ? `<span dir="ltr">${esc(it.time)}</span>` : ''} <strong>${esc(it.title)}</strong>
    ${it.status === 'completed' ? '<span class="muted">· דווחה</span>' : ''}`;
  return `<li>${act ? `<button type="button" class="card rowbtn cal-item" ${act}>${body}</button>` : `<div class="card cal-item">${body}</div>`}</li>`;
}

function dayList(items) {
  const days = [...new Set(items.map((i) => i.date))];
  return days.map((d) => `<h3>${esc(dowOf(d))}, ${dayHtml(d)}</h3>
    <ul class="list">${items.filter((i) => i.date === d).map(itemRow).join('')}</ul>`).join('');
}

export function calendarHtml({ mode, agentUid, agents, date, today, data }) {
  const agent = agents.find((a) => a.uid === agentUid) || agents[0];
  const tabs = { personal: 'יומן אישי', month: 'חודש', ...(agents.length > 1 ? { team: 'מה כל אחד עושה' } : {}) };
  let body = '';
  if (mode === 'team') {
    body = `<label>יום <input type="date" data-caldate value="${esc(date)}"></label>
      ${agents.map((a) => {
        const items = calendarItems(a.uid, date, date, data).filter((i) => i.kind !== 'airport');
        const eff = data.plan ? effectiveDay(data.plan, a.uid, date, data.events) : 'field';
        return `<h2>${esc(a.name)} ${data.plan ? `<span class="chip ${esc(eff)}">${esc(DUTY[eff])}</span>` : ''}</h2>
          ${items.length ? `<ul class="list">${items.map(itemRow).join('')}</ul>` : '<p class="muted">אין כלום ביום הזה.</p>'}`;
      }).join('')}`;
  } else if (mode === 'month') {
    const first = date.slice(0, 8) + '01';
    const start = addDays(first, -new Date(first + 'T12:00:00Z').getUTCDay());
    const items = agent ? calendarItems(agent.uid, start, addDays(start, 41), data) : [];
    const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
    body = `<div class="pager">
        <button type="button" class="icon-btn" data-act="calMonth" data-delta="-1" aria-label="חודש קודם" title="חודש קודם">${icon('prev', 'flip')}</button>
        <strong data-i18n="off">${esc(monthText(first))}</strong>
        <button type="button" class="icon-btn" data-act="calMonth" data-delta="1" aria-label="חודש הבא" title="חודש הבא">${icon('next', 'flip')}</button>
      </div>
      <div class="month" aria-label="${esc(monthText(first))}">
        ${DOW.map((d) => `<div class="dow" aria-hidden="true">${esc(d)}</div>`).join('')}
        ${cells.map((d) => {
          const mine = items.filter((i) => i.date === d);
          const kinds = [...new Set(mine.map((i) => i.kind))];
          return `<button type="button" class="day ${d.slice(0, 7) === first.slice(0, 7) ? '' : 'other'} ${d === today ? 'today' : ''}"
              data-act="calDay" data-date="${esc(d)}" aria-label="${esc(dayText(d, { weekday: true }))} · ${esc(mine.length)} פריטים">
            <span>${esc(Number(d.slice(8)))}</span>
            ${kinds.map((k) => `<i class="dot ${esc(k)}" title="${esc(KIND[k])}"></i>`).join('')}
          </button>`;
        }).join('')}
      </div>
      <p class="muted">${Object.entries(KIND).map(([k, l]) => `<i class="dot ${k}"></i> ${esc(l)}`).join(' · ')}</p>
      ${(() => { const sel = items.filter((i) => i.date === date); return sel.length ? dayList(sel) : `<p class="muted">${esc(`אין כלום ב-${dayText(date)}.`)}</p>`; })()}`;
  } else {
    const items = agent ? calendarItems(agent.uid, addDays(today, -7), addDays(today, 30), data) : [];
    body = `<p class="muted">שבוע אחורה, חודש קדימה.</p>
      ${items.length ? dayList(items) : '<p class="muted">אין כלום ביומן.</p>'}
      <button type="button" class="secondary" data-act="ics">ייצוא ליומן בטלפון (ICS)</button>`;
  }
  return `
    <div class="bar">${Object.entries(tabs).map(([k, l]) => `<button type="button" class="${k === mode ? '' : 'secondary'}" data-act="calMode" data-mode="${k}" aria-pressed="${k === mode}">${esc(l)}</button>`).join('')}</div>
    ${agents.length > 1 && mode !== 'team' ? `<div class="bar">${agents.map((a) => `<button type="button" class="${a.uid === agent?.uid ? '' : 'secondary'}" data-act="calAgent" data-uid="${esc(a.uid)}" aria-pressed="${a.uid === agent?.uid}">${esc(a.name)}</button>`).join('')}</div>` : ''}
    ${body}`;
}

// מהיום עד חודשיים קדימה, בלי פגישות שכבר היו
export function downloadIcs(agent, today, data) {
  const items = calendarItems(agent.uid, today, addDays(today, 60), data).filter((i) => i.kind !== 'meeting');
  if (!items.length) return false;
  const url = URL.createObjectURL(new Blob([buildIcs(items, new Date().toISOString())], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `monox-${today}.ics`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000); // מיד — Safari בטלפון מבטל את ההורדה
  return true;
}
