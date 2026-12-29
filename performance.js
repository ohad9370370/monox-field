// ביצועים (האפיון §9.4): המסך של ישיבת הסיכום — לכל איש שטח בתקופה.
// ויעדים ותקרות תגמול לכל מחלקה (approveRewards).
import { doc, writeBatch, collection, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {
  esc, DOMAINS, SIGNING, meetingTargetFor, REWARD_PARTS, periodRange, agentReport, capsFor, validateSettings,
  workDaysIn, fieldDaysIn, WEAK_RATE,
} from './core.js';
import { db, commit } from './firebase.js';
import { rangeHtml } from './i18n.js';

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
const MODES = { week: 'שבועי', month: 'חודשי', quarter: 'רבעוני' };

export function performanceHtml({ mode, today, agents, data, settings, pending, canSettings, domains, plan }) {
  const range = periodRange(mode, today);
  // ימי שטח בפועל: ימי עבודה עד היום, פחות ימי נתב"ג שהיו בהם נחיתות (רק כשיש סבב)
  const workDays = plan ? workDaysIn(range, today) : null;
  // היעד לפגישות: יעד שבועי של המחלקה; בחודש וברבעון — לפי מספר השבועות בתקופה
  const weeks = mode === 'week' ? 1 : mode === 'month' ? 4 : 13;

  // יעדי לידים והמרות מוגדרים לכל מחלקה; לאיש שטח — לפי המחלקה של התאגידים שלו
  const settingsOf = (uid) => settings[data.companies.find((c) => c.agentUid === uid)?.domain];
  const targetsOf = (uid) => settingsOf(uid)?.targets || {};
  const stat = (label, v, cls = '') => `<div class="stat"><span class="muted">${esc(label)}</span><strong class="${cls}">${v}</strong></div>`;
  const signing = domains.some((d) => SIGNING[d]);
  return `
    ${pending.length ? `
      <h2>בקשות תגמול ממתינות (${esc(pending.length)})</h2>
      <ul class="list">${pending.map((c) => `<li><button type="button" class="card rowbtn" data-act="open" data-id="${esc(c.id)}">
        <strong>${esc(c.name)}</strong><span class="muted">ביקש/ה: ${esc(c.rewardRequest.byName)}</span></button></li>`).join('')}</ul>` : ''}
    <div class="bar">
      ${Object.entries(MODES).map(([k, l]) => `<button type="button" class="${k === mode ? '' : 'secondary'}" data-act="perfMode" data-mode="${k}" aria-pressed="${k === mode}">${esc(l)}</button>`).join('')}
      ${canSettings ? '<button type="button" class="secondary" data-act="settings">יעדים ותקרות</button>' : ''}
    </div>
    <p class="muted" role="status">${rangeHtml(range.start, range.end)}</p>
    ${agents.length ? agents.map((a) => {
      const r = agentReport(a.uid, range, data);
      const meetTarget = meetingTargetFor(settingsOf(a.uid)) * weeks;
      const met = r.led >= meetTarget;
      const t = targetsOf(a.uid);
      const leadsTarget = mode === 'month' ? t.monthlyLeads || 0 : 0;
      const convTarget = mode === 'quarter' ? t.quarterlyConversions || 0 : 0;
      return `
        <article class="card perf ${met ? 'met' : ''}">
          <h2>${esc(a.name || 'ללא שם')}</h2>
          <div class="stats">
            ${stat('פגישות', `${esc(r.led)} מתוך ${esc(meetTarget)}`, met ? 'ok' : 'flag-attention')}
            ${workDays ? stat('ימי שטח בפועל', `${esc(fieldDaysIn(workDays, a.uid, plan, data.events))} מתוך ${esc(workDays.length)}`) : ''}
            ${stat('ליווי', esc(r.accompanied))}
            ${stat('קידומי שלב', esc(r.advances))}
            ${stat('לידים חדשים', leadsTarget ? `${esc(r.newLeads)} מתוך ${esc(leadsTarget)}` : esc(r.newLeads), leadsTarget ? (r.newLeads >= leadsTarget ? 'ok' : 'flag-attention') : '')}
            ${stat('המרות', convTarget ? `${esc(r.converted.length)} מתוך ${esc(convTarget)}` : esc(r.converted.length), convTarget ? (r.converted.length >= convTarget ? 'ok' : 'flag-attention') : '')}
            ${signing ? stat('נחיתות שניהל', esc(r.landings)) : ''}
            ${signing ? stat('הוחתמו', esc(r.signed)) : ''}
            ${r.rate !== null ? stat('יחס החתמה', `<span dir="ltr">${esc(r.rate)}%</span>`, r.rate >= WEAK_RATE ? 'ok' : 'flag-attention') : ''}
            ${stat('תאגידים', esc(r.pipeline))}
          </div>
          ${r.converted.length ? `<p class="ok">המרות בתקופה: ${esc(r.converted.map((c) => c.name).join(', '))}</p>` : ''}
          ${r.stuck.length ? `<p class="flag-overdue">תקועים או באיחור (${esc(r.stuck.length)}): ${esc(r.stuck.slice(0, 5).map((c) => c.name).join(', '))}${r.stuck.length > 5 ? ' ועוד' : ''}</p>` : ''}
          ${r.helps.length ? `<div role="note" class="help"><strong>ביקש/ה עזרה</strong>${r.helps.map((m) => `<p>${esc(m.companyName || '')}${m.helpWhat ? ' — ' + esc(m.helpWhat) : ''}</p>`).join('')}</div>` : ''}
        </article>`;
    }).join('') : '<p class="muted">אין עדיין אנשי שטח עם תאגידים, פגישות או נחיתות.</p>'}`;
}

export function drawSettingsForm(root, me, settings, done) {
  const domains = (me.domains || []).filter((d) => DOMAINS[d]);
  root.innerHTML = `
    <form id="settingsForm" class="card" novalidate>
      <h1>יעדים ותקרות</h1>
      <p class="muted">התקרות חלות על מי שאין לו הרשאת אישור תגמולים. יעד 0 = אין יעד.</p>
      ${domains.map((d) => {
        const caps = capsFor(settings[d]);
        const t = settings[d]?.targets || {};
        return `<fieldset data-domain="${esc(d)}"><legend>${esc(DOMAINS[d].label)}</legend>
          ${REWARD_PARTS.map((p) => `<label>תקרת ${esc(p.label)} <span class="muted">(${esc(p.unit)})</span>
            <input name="${p.key}" type="number" inputmode="decimal" min="0" step="${p.step}" value="${esc(caps[p.key])}"></label>`).join('')}
          <label>יעד פגישות בשבוע, לאיש שטח <input name="weeklyMeetings" type="number" inputmode="numeric" min="1" value="${esc(meetingTargetFor(settings[d]))}"></label>
          <label>יעד לידים חדשים בחודש, לאיש שטח <input name="monthlyLeads" type="number" inputmode="numeric" min="0" value="${esc(t.monthlyLeads || 0)}"></label>
          <label>יעד המרות ברבעון, לאיש שטח <input name="quarterlyConversions" type="number" inputmode="numeric" min="0" value="${esc(t.quarterlyConversions || 0)}"></label>
        </fieldset>`;
      }).join('')}
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירה</button>
        <button type="button" class="secondary" id="stCancel">ביטול</button>
      </div>
    </form>`;
  const form = document.getElementById('settingsForm');
  document.getElementById('stCancel').addEventListener('click', () => done(false));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('msg');
    const num = (fs, n) => (fs.querySelector(`[name=${n}]`).value === '' ? NaN : Number(fs.querySelector(`[name=${n}]`).value));
    const batch = writeBatch(db);
    const changes = {};
    for (const fs of form.querySelectorAll('fieldset[data-domain]')) {
      const d = fs.dataset.domain;
      const s = {
        rewardCaps: Object.fromEntries(REWARD_PARTS.map((p) => [p.key, num(fs, p.key)])),
        targets: { weeklyMeetings: num(fs, 'weeklyMeetings'), monthlyLeads: num(fs, 'monthlyLeads'), quarterlyConversions: num(fs, 'quarterlyConversions') },
      };
      const err = validateSettings(s);
      if (err) { msg.textContent = `${DOMAINS[d].label}: ${err}`; return; }
      const was = capsFor(settings[d]);
      const wasT = settings[d]?.targets || {};
      if (REWARD_PARTS.every((p) => s.rewardCaps[p.key] === was[p.key])
        && s.targets.weeklyMeetings === meetingTargetFor(settings[d])
        && s.targets.monthlyLeads === (wasT.monthlyLeads || 0) && s.targets.quarterlyConversions === (wasT.quarterlyConversions || 0)) continue;
      batch.set(doc(db, 'settings', d), { ...s, updatedAt: serverTimestamp(), updatedBy: me.uid });
      changes[d] = { from: settings[d] ? { rewardCaps: settings[d].rewardCaps, targets: settings[d].targets } : null, to: s };
      batch.set(doc(collection(db, 'auditLog')), {
        at: serverTimestamp(), by: me.uid, byName: me.name || '', action: 'settings.update', target: d, targetName: 'יעדים ותקרות', changes: changes[d], domain: d,
      });
    }
    if (!Object.keys(changes).length) { done(false); return; }
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    let queued;
    try {
      queued = await commit(batch);
    } catch (x) {
      button.disabled = false;
      msg.textContent = x.code === 'permission-denied' ? 'אין הרשאה לשנות יעדים ותקרות' : 'השמירה נכשלה. נסו שוב';
      return;
    }
    done(true, queued);
  });
}
