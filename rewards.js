// תנאי תגמול בכרטיס התאגיד (האפיון §8.3): הצגה, עדכון, בקשה לאישור, אישור ודחייה.
// ההחלטה (להחיל / לבקש / לחסום) ב-core.rewardSubmitOutcome; החוקים אוכפים את אותו דבר בשרת.
import { collection, doc, writeBatch, serverTimestamp, deleteField } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { esc, can, canEditCompany, REWARD_PARTS, rewardSubmitOutcome, rewardOverCap, validateRewards } from './core.js';
import { db, commit } from './firebase.js';

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
const fmt = (key, v) => (v === undefined || v === null ? '—' : `<span dir="ltr">${esc(key === 'transferPct' ? v + '%' : v + ' ₪')}</span>`);
const line = (r) => REWARD_PARTS.map((p) => `${esc(p.label)}: ${fmt(p.key, r?.[p.key])}`).join(' · ');

export function rewardsHtml(c, me, caps) {
  const req = c.rewardRequest;
  const mayEdit = can('approveRewards', me) || (can('editRewards', me) && canEditCompany(c, me));
  return `
    <h2>תנאי תגמול</h2>
    <p>${c.rewards ? line(c.rewards) : '<span class="muted">לא הוזנו עדיין.</span>'}</p>
    ${req ? `<p role="note" class="flag-attention"><strong>ממתין לאישור:</strong> ${line(req.proposed)}
      <span class="muted">· ביקש/ה: ${esc(req.byName)}</span></p>` : ''}
    <div class="bar">
      ${mayEdit ? '<button type="button" class="secondary" data-act="rewardEdit">עדכון תנאים</button>' : ''}
      ${req && can('approveRewards', me) ? '<button type="button" data-act="rewardApprove">אישור הבקשה</button><button type="button" class="danger" data-act="rewardReject">דחייה</button>' : ''}
      ${req && req.by === me.uid && canEditCompany(c, me) && !can('approveRewards', me) ? '<button type="button" class="secondary" data-act="rewardWithdraw">ביטול הבקשה</button>' : ''}
    </div>
    ${!can('approveRewards', me) && mayEdit ? `<p class="muted"><span>התקרה במחלקה:</span> ${line(caps)}. <span>העלאה מעל התנאים הקיימים נשלחת לאישור.</span></p>` : ''}`;
}

function audit(batch, me, action, c, changes) {
  batch.set(doc(collection(db, 'auditLog')), {
    at: serverTimestamp(), by: me.uid, byName: me.name || '', action, target: c.id, targetName: c.name, changes, domain: c.domain,
  });
}

export function drawRewardForm(root, c, me, caps, done) {
  const cur = c.rewards || {};
  root.innerHTML = `
    <form id="rewardForm" class="card" novalidate>
      <h1>תנאי תגמול</h1>
      <p class="muted">${esc(c.name)}</p>
      ${REWARD_PARTS.map((p) => `
        <label>${esc(p.label)} <span class="muted">(${esc(p.unit)} · תקן ${esc(p.std)}${can('approveRewards', me) ? '' : ` · תקרה ${esc(caps[p.key])}`})</span>
          <input name="${p.key}" type="number" inputmode="decimal" min="0" step="${p.step}" value="${esc(cur[p.key] ?? p.std)}" required>
        </label>`).join('')}
      <p class="muted" id="outcome" role="status"></p>
      <p id="msg" role="alert"></p>
      <div class="bar">
        <button type="submit">שמירה</button>
        <button type="button" class="secondary" id="rwCancel">ביטול</button>
        ${can('approveRewards', me) && (c.rewards || c.rewardRequest) ? '<button type="button" class="danger" id="rwReset">איפוס תגמול</button>' : ''}
      </div>
    </form>`;
  const form = document.getElementById('rewardForm');
  const read = () => Object.fromEntries(REWARD_PARTS.map((p) => [p.key, form[p.key].value === '' ? NaN : Number(form[p.key].value)]));
  const hint = () => {
    const o = rewardSubmitOutcome(c.rewards || null, read(), can('approveRewards', me), caps);
    document.getElementById('outcome').textContent = o.action === 'blocked'
      ? `מעל התקרה: ${o.fields.map((k) => REWARD_PARTS.find((p) => p.key === k).label).join(', ')}. רק מנהל עם הרשאת אישור יכול.`
      : o.action === 'request' ? 'זו העלאה — היא תישלח לאישור, והתנאים הקיימים נשארים עד אז.' : '';
  };
  hint();
  form.addEventListener('input', hint);
  document.getElementById('rwCancel').addEventListener('click', () => done(false));
  // איפוס (approveRewards בלבד, וכך גם בחוקים): כאילו לא נקבע תגמול מעולם — התנאים והבקשה נמחקים
  document.getElementById('rwReset')?.addEventListener('click', async () => {
    if (!confirm(`לאפס את תנאי התגמול של ${c.name}? כל מה שנקבע יימחק, וגם בקשה שממתינה לאישור.`)) return;
    const batch = writeBatch(db);
    batch.update(doc(db, 'companies', c.id), { rewards: deleteField(), rewardRequest: deleteField(), updatedAt: serverTimestamp(), updatedBy: me.uid });
    audit(batch, me, 'reward.reset', c, { rewards: { from: c.rewards || null, to: null }, ...(c.rewardRequest ? { request: { from: c.rewardRequest.proposed, to: null } } : {}) });
    let queued;
    try {
      queued = await commit(batch);
    } catch (x) {
      document.getElementById('msg').textContent = x.code === 'permission-denied' ? 'אין הרשאה לשנות את התנאים האלה' : 'השמירה נכשלה. נסו שוב';
      return;
    }
    done(true, queued, 'reset');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('msg');
    const r = read();
    const err = validateRewards(r);
    if (err) { msg.textContent = err; return; }
    const o = rewardSubmitOutcome(c.rewards || null, r, can('approveRewards', me), caps);
    if (o.action === 'blocked') { msg.textContent = `מעל התקרה: ${rewardOverCap(r, caps).map((k) => REWARD_PARTS.find((p) => p.key === k).label).join(', ')}`; return; }
    const batch = writeBatch(db);
    const stamp = { updatedAt: serverTimestamp(), updatedBy: me.uid };
    if (o.action === 'apply') {
      // מנהל שמחיל ישירות מבטל גם בקשה פתוחה — התנאים כבר נקבעו
      batch.update(doc(db, 'companies', c.id), { rewards: r, ...(c.rewardRequest && can('approveRewards', me) ? { rewardRequest: deleteField() } : {}), ...stamp });
      audit(batch, me, 'reward.apply', c, { rewards: { from: c.rewards || null, to: r } });
    } else {
      batch.update(doc(db, 'companies', c.id), { rewardRequest: { proposed: r, by: me.uid, byName: me.name || '', at: serverTimestamp() }, ...stamp });
      audit(batch, me, 'reward.request', c, { rewards: { from: c.rewards || null, to: r } });
    }
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    let queued;
    try {
      queued = await commit(batch);
    } catch (x) {
      button.disabled = false;
      msg.textContent = x.code === 'permission-denied' ? 'אין הרשאה לשנות את התנאים האלה' : 'השמירה נכשלה. נסו שוב';
      return;
    }
    done(true, queued, o.action);
  });
}

// אישור: הבקשה הופכת לתנאים. דחייה וביטול: הבקשה נמחקת, התנאים נשארים
export function resolveReward(c, me, action) {
  const batch = writeBatch(db);
  const fields = { rewardRequest: deleteField(), updatedAt: serverTimestamp(), updatedBy: me.uid };
  if (action === 'approve') fields.rewards = c.rewardRequest.proposed;
  batch.update(doc(db, 'companies', c.id), fields);
  audit(batch, me, `reward.${action}`, c, { rewards: { from: c.rewards || null, to: c.rewardRequest.proposed }, requestedBy: c.rewardRequest.byName });
  return commit(batch);
}
