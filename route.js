// תכנון מסלול (האפיון §7.7): מסמנים תאגידים, ומקבלים את סדר הנסיעה הקצר.
// החישוב כולו בדפדפן (core.buildRoute) — אין שרת מפות. נקודות המוצא והסיום נשמרות במכשיר.
import { esc, buildRoute, routeMapUrl, searchCompanies, ROUTE_DEFAULT_FROM } from './core.js';

const st = { picked: new Set(), q: '', scope: 'mine', result: null };
const KEY = { from: 'monox.route.from', to: 'monox.route.to' };
const hm = (m) => `<span dir="ltr">${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}</span>`;

export function startRoute(ids) {
  st.picked = new Set(ids || []);
  st.result = null;
}

// OX Agent: [javascript-xss-prevention] כל ערך מהמסד עובר esc() לפני innerHTML
export function drawRoute(root, companies, me) {
  const r = st.result;
  // מה שהוקלד נשמר בזיכרון המסך — סימון תאגיד לא מוחק אותו
  st.from ??= localStorage.getItem(KEY.from) || ROUTE_DEFAULT_FROM;
  st.to ??= localStorage.getItem(KEY.to) || '';
  const bar = () => `<button type="button" data-rt="build" ${st.picked.size ? '' : 'disabled'}>בנה מסלול${st.picked.size ? ` (${esc(st.picked.size)})` : ''}</button>
        ${st.picked.size ? '<button type="button" class="secondary" data-rt="clear">נקה סימון</button>' : ''}`;
  root.innerHTML = `
    <p class="muted">סמנו את התאגידים שאתם מגיעים אליהם, ותקבלו סדר נסיעה. הסדר לפי היישוב שבכתובת — שני תאגידים באותה עיר הם עצירה אחת.</p>
    <div class="card">
      <label>יוצאים מ־ <input id="rtFrom" autocomplete="off" value="${esc(st.from)}"></label>
      <label>מסיימים ב־ <input id="rtTo" autocomplete="off" placeholder="ריק = חזרה לנקודת המוצא" value="${esc(st.to)}"></label>
      <div class="bar" id="rtBar">${bar()}</div>
    </div>
    ${r?.error ? `<p role="alert" class="flag-overdue">${esc(r.error)} — נסו שם יישוב, למשל ${esc(ROUTE_DEFAULT_FROM)}.</p>` : ''}
    ${r && !r.error ? resultHtml(r) : ''}
    <h2>תאגידים</h2>
    <div class="bar">
      ${[['mine', 'שלי'], ['all', 'כולם']].map(([k, l]) => `<button type="button" class="${st.scope === k ? '' : 'secondary'}" data-rt="scope" data-scope="${k}" aria-pressed="${st.scope === k}">${l}</button>`).join('')}
    </div>
    <input type="search" id="rtQ" placeholder="חיפוש תאגיד…" aria-label="חיפוש תאגיד לסימון" value="${esc(st.q)}">
    <ul class="list" id="rtList"></ul>`;
  const list = () => {
    const base = st.scope === 'mine' ? companies.filter((c) => c.agentUid === me.uid) : companies;
    const found = searchCompanies(base, st.q);
    // המסומנים קודם, כדי שלא ייעלמו מתחת לחיפוש
    const shown = [...found.filter((c) => st.picked.has(c.id)), ...found.filter((c) => !st.picked.has(c.id))].slice(0, 60);
    document.getElementById('rtList').innerHTML = shown.map((c) => `<li><label class="check card">
      <input type="checkbox" data-pick="${esc(c.id)}" ${st.picked.has(c.id) ? 'checked' : ''}>
      <span><strong>${esc(c.name)}</strong> <span class="muted">${esc(c.address || 'אין כתובת')}</span></span></label></li>`).join('')
      || '<li class="muted">לא נמצאו תאגידים.</li>';
  };
  list();
  root.oninput = (e) => {
    if (e.target.id === 'rtQ') { st.q = e.target.value; list(); }
    if (e.target.id === 'rtFrom') st.from = e.target.value;
    if (e.target.id === 'rtTo') st.to = e.target.value;
  };
  // סימון: רק הכפתור מתעדכן. הרשימה לא מסתדרת מחדש מתחת לאצבע, והפוקוס נשאר
  root.onchange = (e) => {
    const id = e.target.dataset.pick;
    if (!id) return;
    if (e.target.checked) st.picked.add(id); else st.picked.delete(id);
    document.getElementById('rtBar').innerHTML = bar();
  };
  root.onclick = (e) => {
    const b = e.target.closest('[data-rt]');
    if (!b) return;
    if (b.dataset.rt === 'scope') st.scope = b.dataset.scope;
    if (b.dataset.rt === 'clear') { st.picked.clear(); st.result = null; }
    if (b.dataset.rt === 'build') {
      const { from, to } = st;
      st.result = buildRoute(companies.filter((c) => st.picked.has(c.id)), from, to);
      if (!st.result.error) { localStorage.setItem(KEY.from, from); localStorage.setItem(KEY.to, to); }
    }
    drawRoute(root, companies, me);
  };
}

function resultHtml(r) {
  const tel = (p) => String(p || '').split('/')[0].trim();
  return `<section class="card perf met" aria-label="המסלול">
    <div class="stats">
      <div class="stat"><span class="muted">עצירות</span><strong>${esc(r.stops.length)}</strong></div>
      <div class="stat"><span class="muted">ביקורים</span><strong>${esc(r.visits)}</strong></div>
      <div class="stat"><span class="muted">נסיעה</span><strong>${hm(r.driveMin)}</strong></div>
      <div class="stat"><span class="muted">אורך היום</span><strong class="${r.totalMin > 510 ? 'flag-attention' : 'ok'}">${hm(r.totalMin)}</strong></div>
    </div>
    ${r.totalMin > 510 ? '<p class="flag-attention">היום יוצא ארוך מ-8:30 שעות. שקלו להוריד עצירה.</p>' : ''}
    <ol class="route">
      <li><span class="muted">נקודת מוצא</span> <strong>${esc(r.from.city)}</strong></li>
      ${r.stops.map((s) => `<li><span class="muted">${esc(s.legMin)} דק׳</span> <strong>${esc(s.city)}</strong> (${esc(s.companies.length)})
        ${s.companies.map((c) => `<p>${esc(c.name)}${c.address ? ` · <span class="muted">${esc(c.address)}</span>` : ''}${c.phone ? ` · <a href="tel:${esc(tel(c.phone))}" dir="ltr">${esc(c.phone)}</a>` : ''}</p>`).join('')}</li>`).join('')}
      <li><span class="muted">${esc(r.backMin)} דק׳</span> <strong>${esc(r.to.city)}</strong></li>
    </ol>
    ${r.stops.length ? `<a class="button secondary" target="_blank" rel="noopener noreferrer" href="${esc(routeMapUrl(r))}">פתיחה בגוגל מפות</a>` : ''}
    ${r.skipped.length ? `<p class="flag-attention">לא נכנסו למסלול — אין יישוב מזוהה בכתובת: ${esc(r.skipped.map((c) => c.name).join(' · '))}</p>` : ''}
  </section>`;
}
