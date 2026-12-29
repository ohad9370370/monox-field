// המסכים הראשיים: היום שלי, תאגידים (רשימה, כרטיס, עריכה, בעלות, מחיקה רכה),
// נחיתות וכיסוי, מאגר מחתימים ומתורגמנים. מצב אחד ומפת לחיצות אחת לכולם.
// הנתונים מגיעים בסנכרון חי (onSnapshot) — שינוי של משתמש אחד נראה לאחרים בלי רענון.
// התיחום למחלקה הוא בשאילתה עצמה (where domain in), והחוקים דורשים אותו.
import { collection, query, where, onSnapshot, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {
  esc, can, DOMAINS, SECTORS, sectorsOf, fitSector, stageLabel, telHref, waHref,
  searchCompanies, canEditCompany, canClaimCompany, validateCompanyForm, diffFields,
  companyFlag, FLAGS, HEALTH, manualStages, todayIso, ACTIVE_STAGES,
  USER_PROFILES, meetingTargetFor, firstAccountError, meetingsInWeek, byUrgency,
  hasSigning, SIGNING, coverageWindow, landingGaps, scoreboard, companyScore, valueTier, scoreVerdict, VALUE_TIERS,
  knownAgents, capsFor, addDays, cityClusters,
} from './core.js';
import { rotationHtml, setDuty } from './rotation.js';
import { calendarHtml, downloadIcs } from './calendar.js';
import { drawRoute, startRoute } from './route.js';
import { eventRow, eventCardHtml, drawEventForm, drawCloseForm, cancelEvent, scoreHtml, setDutyPlan } from './events.js';
import { resourcesHtml, drawResourceForm } from './resources.js';
import { rewardsHtml, drawRewardForm, resolveReward } from './rewards.js';
import { performanceHtml, drawSettingsForm } from './performance.js';
import { db, commit } from './firebase.js';
import { loadMeetings, meetingsHtml, drawMeetingForm } from './meetings.js';
import { dayHtml, dayText, locale } from './i18n.js';

const EDITABLE = ['name', 'sector', 'companyNumber', 'address', 'phone', 'emails', 'contacts', 'notes',
  'stage', 'health', 'nextAction'];
const QUEUED = 'נשמר במכשיר. יישלח לשרת כשתחזור הקליטה.';
const MY_CAP = 12; // רשימה ארוכה בטלפון היא גלילה אינסופית. הדחופים כבר בראש
let meetings = { id: null, list: null }; // הפגישות של הכרטיס הפתוח

let ctx = null;      // { root, me }
let all = [];        // תאגידים שלא נמחקו, בתחום המחלקות של המשתמש
let loaded = false;
let loadError = '';
let unsub = null;
let mine = null;     // כל הפגישות במחלקות שלי (טבעת שבועית, ביצועים); 'error' אם הטעינה נכשלה
let settings = {};   // הגדרות לכל מחלקה: תקרות תגמול ויעדים
let unsubMine = null;
let events = [];     // נחיתות בתחום המחלקות שיש בהן החתמה
let signers = [];
let translators = [];
let unsubMore = [];  // נחיתות, מחתימים, מתורגמנים, סבב, צוות
let plan = null;     // לוח הסבב: מזהה → שיבוץ. null למי שאין לו בנייה (אין נתב"ג)
let team = [];       // שם, פרופיל ומחלקות של כל המשתמשים
let home = 'list';   // 'today' | 'list' | 'landings' | 'resources' — לאן "חזרה" מחזירה
const FORMS = ['form', 'meeting', 'eventForm', 'closeForm', 'resForm', 'rewardForm', 'settingsForm', 'route'];
let view = { name: 'list', q: '', id: null, all: false, poolQ: '' };

export function showCompanies(root, me, tab = home) {
  ctx = { root, me };
  home = tab;
  if (!unsub) subscribe();
  view = { ...view, name: home, id: null };
  draw();
}

export function hideCompanies() { ctx = null; }

export function stopCompanies() {
  unsub?.(); unsubMine?.(); unsubMore.forEach((u) => u());
  unsub = null; unsubMine = null; unsubMore = []; mine = null; ctx = null; all = []; loaded = false;
  events = []; signers = []; translators = []; settings = {}; plan = null; team = []; setDutyPlan(null);
  view = { name: 'list', q: '', id: null, all: false, poolQ: '' };
}

function subscribe() {
  const domains = ctx.me.domains || [];
  if (!domains.length) { loaded = true; mine = []; return; }
  const q = query(collection(db, 'companies'), where('domain', 'in', domains));
  unsub = onSnapshot(q, (snap) => {
    all = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((c) => !c.deletedAt)
      .sort((a, b) => a.name.localeCompare(b.name, 'he'));
    loaded = true; loadError = '';
    redraw();
  }, (err) => {
    loadError = err.code || err.message;
    if (ctx) draw();
  });
  // ponytail: כל הפגישות במחלקה, מסונן לתקופה בלקוח. באלפים — סינון תאריך בשאילתה + אינדקס מורכב
  const qm = query(collection(db, 'meetings'), where('domain', 'in', domains));
  unsubMine = onSnapshot(qm, (snap) => {
    mine = snap.docs.map((d) => d.data());
    if (view.name === 'card') { meetings.id = null; redraw(); } // הכרטיס טוען את הפגישות שלו מחדש
    if (['today', 'performance', 'calendar'].includes(view.name)) redraw();
  }, () => { mine = 'error'; if (['today', 'performance', 'calendar'].includes(view.name)) redraw(); });
  for (const d of domains) {
    unsubMore.push(onSnapshot(doc(db, 'settings', d), (snap) => { settings[d] = snap.exists() ? snap.data() : null; redraw(); },
      (err) => console.warn('settings', err.code)));
  }

  // ponytail: כל הנחיתות במחלקה, בזמן אמת — מזה מחושבים הניקוד והכיסוי. באלפים: חלון תאריכים + ניקוד שמור
  const signing = domains.filter(hasSigning);
  if (signing.length) {
    unsubMore.push(onSnapshot(query(collection(db, 'events'), where('domain', 'in', signing)), (snap) => {
      events = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      updateGapBadge();
      redraw();
    }, (err) => console.warn('events', err.code)));
  }
  unsubMore.push(onSnapshot(collection(db, 'team'), (snap) => {
    team = snap.docs.map((d) => ({ uid: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
    redraw();
  }, (err) => console.warn('team', err.code)));
  // ponytail: 120 יום אחורה מספיק לרבעון הנוכחי ולחודשים האחרונים ביומן
  if (domains.includes('building')) {
    unsubMore.push(onSnapshot(query(collection(db, 'dayPlan'), where('date', '>=', addDays(todayIso(), -120))), (snap) => {
      plan = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
      setDutyPlan(plan);
      updateGapBadge();
      redraw();
    }, (err) => console.warn('dayPlan', err.code)));
  }
  for (const [name, set] of [['signers', (l) => { signers = l; }], ['translators', (l) => { translators = l; }]]) {
    unsubMore.push(onSnapshot(collection(db, name), (snap) => {
      set(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      redraw();
    }, (err) => console.warn(name, err.code)));
  }
}

// נחיתות של תאגידים שנמחקו לא נספרות בניקוד ולא מוצגות (כמו בדמו: הניקוד נבנה מהתאגידים הקיימים)
function liveEvents() {
  const ids = new Set(all.map((c) => c.id));
  return events.filter((e) => ids.has(e.companyId));
}

// מונה הפערים על לשונית הנחיתות — הדרך לדעת שיש עבודה בלי להיכנס למסך
function updateGapBadge() {
  const tab = document.getElementById('landings');
  if (!tab || !ctx || !can('viewCoverage', ctx.me)) return;
  const today = todayIso();
  const n = coverageWindow(liveEvents(), today).filter((e) => e.status === 'scheduled' && landingGaps(e, today, plan).length).length;
  // מספר על האייקון; הכפתור עצמו (אייקון + תווית) לא נדרס
  let b = tab.querySelector('.badge');
  if (!n) { b?.remove(); tab.removeAttribute('aria-label'); return; }
  if (!b) { b = document.createElement('span'); b.className = 'badge'; b.setAttribute('aria-hidden', 'true'); tab.append(b); }
  b.textContent = String(n);
  tab.setAttribute('aria-label', `נחיתות (${n} עם פערים)`);
}

// טופס פתוח לא מצויר מחדש — אחרת מה שהמשתמש מקליד נמחק
// עדכון חי לא גונב פוקוס ולא מוחק: ברשימה מתעדכנות רק התוצאות; בשאר — ערכים שהוקלדו (כמו
// תאריך "חשבון ראשון"), הפוקוס והסמן חוזרים. שדה מזוהה לפי id, או בסבב לפי איש+יום
const fieldKey = (el) => (el.id ? '#' + CSS.escape(el.id)
  : el.dataset.uid && el.dataset.date ? `[data-uid="${CSS.escape(el.dataset.uid)}"][data-date="${CSS.escape(el.dataset.date)}"]` : null);
function redraw() {
  if (!ctx || FORMS.includes(view.name)) return;
  if (view.name === 'list' && document.getElementById('q')) { drawResults(); return; }
  const typed = [...ctx.root.querySelectorAll('input[id], textarea[id]')]
    .filter((el) => el.type !== 'checkbox' && el.value !== el.defaultValue).map((el) => [el.id, el.value]);
  const a = document.activeElement;
  const k = a && ctx.root.contains(a) && a.matches('input, textarea, select') ? fieldKey(a) : null;
  const sel = k && a.matches('input, textarea') ? [a.selectionStart, a.selectionEnd] : null;
  draw();
  for (const [id, v] of typed) { const n = document.getElementById(id); if (n && n.value === n.defaultValue) n.value = v; }
  const n = k && ctx.root.querySelector(k);
  if (!n) return;
  n.focus({ preventScroll: true });
  try { if (sel) n.setSelectionRange(...sel); } catch { /* שדה תאריך — אין סמן */ }
}

function draw() {
  if (!ctx) return;
  if (view.name === 'card') {
    const c = all.find((x) => x.id === view.id);
    if (c) return drawCard(c);
    view = { ...view, name: home, id: null };
  }
  if (view.name === 'event') {
    const ev = events.find((x) => x.id === view.id);
    if (ev) return drawEvent(ev);
    view = { ...view, name: home, id: null };
  }
  updateGapBadge();
  ctx.root.oninput = onInput;
  ctx.root.onchange = onChange;
  if (view.name === 'route') { window.scrollTo(0, 0); return drawRoute(ctx.root, all, ctx.me); }
  if (view.name === 'rotation') return drawRotation();
  if (view.name === 'calendar') return drawCalendar();
  if (view.name === 'today') return drawToday();
  if (view.name === 'landings') return drawLandings();
  if (view.name === 'resources') return drawResources();
  if (view.name === 'performance') return drawPerformance();
  drawList();
}

// ---------- נחיתות וכיסוי (האפיון §8.2, §9.5) ----------

function drawLandings() {
  const { root, me } = ctx;
  root.onclick = onClick;
  const today = todayIso();
  let list = view.allEvents ? liveEvents().sort((a, b) => b.date.localeCompare(a.date)) : coverageWindow(liveEvents(), today);
  if (view.onlyGaps) list = list.filter((e) => e.status === 'scheduled' && landingGaps(e, today, plan).length);
  root.innerHTML = `
    <div class="bar">
      ${can('createLandings', me) ? '<button type="button" data-act="newEvent">נחיתה חדשה</button>' : ''}
      <label class="check"><input type="checkbox" data-act="onlyGaps" ${view.onlyGaps ? 'checked' : ''}> רק עם פערים</label>
      <label class="check"><input type="checkbox" data-act="allEvents" ${view.allEvents ? 'checked' : ''}> כל הנחיתות, גם ישנות</label>
    </div>
    <p class="muted" role="status">${view.allEvents ? 'כל הנחיתות, מהחדשה לישנה' : 'שבועיים קדימה, ונחיתות שעברו ולא דווחו'} · ${esc(list.length)}</p>
    <ul class="list">${list.map((e) => eventRow(e, today)).join('') || '<li class="muted">אין נחיתות להציג.</li>'}</ul>`;
}

function drawEvent(ev) {
  ctx.root.onclick = onClick;
  ctx.root.innerHTML = eventCardHtml(ev, { me: ctx.me, signers, translators, today: todayIso() });
}

function drawPerformance() {
  const { root, me } = ctx;
  root.onclick = onClick;
  if (mine === null || !loaded) { root.innerHTML = '<p class="muted" role="status">טוען…</p>'; return; }
  // כמו liveEvents: פגישה בתאגיד שנמחק לא נספרת
  const live = new Set(all.map((c) => c.id));
  const meetingsList = mine === 'error' ? [] : mine.filter((m) => live.has(m.companyId));
  const evs = liveEvents();
  const byUid = new Map([...fieldTeam(me), ...knownAgents(all, meetingsList, evs)].map((a) => [a.uid, a]));
  root.innerHTML = performanceHtml({
    mode: view.perfMode || 'week', today: todayIso(),
    agents: [...byUid.values()].sort((a, b) => a.name.localeCompare(b.name, 'he')),
    data: { companies: all, meetings: meetingsList, events: evs, today: todayIso() },
    plan,
    settings, domains: me.domains || [],
    pending: can('approveRewards', me) ? all.filter((c) => c.rewardRequest) : [],
    canSettings: can('approveRewards', me),
  });
}

// אנשי השטח במחלקות שלי (או במחלקה אחת), מרשימת הצוות
function fieldTeam(me, domain) {
  return team.filter((t) => t.profile === 'field' && (t.domains || []).some((d) => (domain ? d === domain : (me.domains || []).includes(d))))
    .map((t) => ({ uid: t.uid, name: t.name }));
}

// איש שטח רואה ביומן רק את עצמו; שאר הפרופילים — את אנשי השטח
function calendarAgents(me) {
  const self = [{ uid: me.uid, name: me.name || '' }];
  if (USER_PROFILES[me.profile]?.role === 'field') return self;
  const list = fieldTeam(me);
  return list.length ? list : self;
}

function calendarData() {
  const live = new Set(all.map((c) => c.id));
  return { events: liveEvents(), companies: all, meetings: mine && mine !== 'error' ? mine.filter((m) => live.has(m.companyId)) : [], plan: plan || {} };
}

function drawRotation() {
  const { root, me } = ctx;
  root.onclick = onClick;
  let agents = fieldTeam(me, 'building');
  if (!agents.some((a) => a.uid === me.uid) && USER_PROFILES[me.profile]?.role === 'field') agents = [{ uid: me.uid, name: me.name || '' }, ...agents];
  root.innerHTML = plan === null ? '<p class="muted" role="status">טוען…</p>'
    : rotationHtml({ anchor: view.rotAnchor || todayIso(), today: todayIso(), agents, plan, events: liveEvents(), me });
}

function drawCalendar() {
  const { root, me } = ctx;
  root.onclick = onClick;
  const agents = calendarAgents(me);
  root.innerHTML = calendarHtml({
    mode: view.calMode || 'personal', agentUid: view.calAgent || agents[0].uid, agents,
    date: view.calDate || todayIso(), today: todayIso(), data: { ...calendarData(), plan },
  });
}

function onChange(e) {
  const t = e.target;
  if (t.matches('select[data-duty]')) {
    setDuty(ctx.me, t.dataset, t.value).then((queued) => { if (queued) alert(QUEUED); },
      (x) => { alert(x.code === 'permission-denied' ? 'אין הרשאה לשבץ את האדם הזה' : 'השמירה נכשלה. נסו שוב'); draw(); });
  }
  if (t.matches('input[data-caldate]') && t.value) { view.calDate = t.value; draw(); }
}

function drawResources() {
  ctx.root.onclick = onClick;
  ctx.root.innerHTML = resourcesHtml(signers, translators);
}

// ---------- היום שלי (האפיון §9.1) ----------
// OX Agent: [javascript-xss-prevention] כל ערך מהנתונים עובר esc() לפני innerHTML

function drawToday() {
  const { root, me } = ctx;
  root.onclick = onClick;
  root.oninput = onInput;
  if (!(me.domains || []).length) {
    root.innerHTML = '<p role="alert">לא שויכת לאף מחלקה, ולכן אין תאגידים להציג. פנו למנהל.</p>';
    return;
  }
  if (loadError) { root.innerHTML = `<p role="alert">טעינת התאגידים נכשלה (${esc(loadError)}). בדקו חיבור ורעננו.</p>`; return; }
  if (!loaded) { root.innerHTML = '<p class="muted" role="status">טוען…</p>'; return; }
  const today = todayIso();
  const my = byUrgency(all.filter((c) => c.agentUid === me.uid), today);
  const due = my.filter((c) => c.nextAction?.date === today);
  const todayEvents = liveEvents().filter((e) => e.date === today && e.agentUid === me.uid && e.status !== 'cancelled');
  const shown = view.all ? my : my.slice(0, MY_CAP);
  const naLine = (c) => (c.nextAction?.what ? `${esc(c.nextAction.what)} · ${dayHtml(c.nextAction.date)}` : 'אין פעולה הבאה');
  root.innerHTML = `
    ${greetHtml(me)}
    ${weekHtml(me, today)}
    <h2>להיום</h2>
    ${todayEvents.length ? `<ul class="list">${todayEvents.map((e) => eventRow(e, today)).join('')}</ul>` : ''}
    ${due.length ? `<ul class="list">${due.map((c) => companyRow(c, today, esc(c.nextAction.what))).join('')}</ul>`
      : (todayEvents.length ? '' : '<p class="muted">אין פעולות שנקבעו להיום.</p>')}
    <h2>התאגידים שלי (${esc(my.length)})</h2>
    ${my.length ? `<ul class="list">${shown.map((c) => companyRow(c, today, naLine(c))).join('')}</ul>`
      : '<p class="muted">אין לך עדיין תאגידים. אפשר לקחת בעלות מהרשימה למטה, או ממסך התאגידים.</p>'}
    ${my.length > MY_CAP ? `<button type="button" class="secondary" data-act="toggleall">${view.all ? `רק ${esc(MY_CAP)} הדחופים` : `כל ${esc(my.length)} התאגידים`}</button>` : ''}
    ${clustersHtml(me)}
    ${can('claimCompanies', me) ? `
      <h2>תאגידים לא משויכים</h2>
      <p class="muted">כשמתחילים לעבוד מול תאגיד — לוקחים עליו בעלות.</p>
      <input type="search" id="poolq" placeholder="חיפוש בתאגידים הפנויים…" aria-label="חיפוש בתאגידים הלא משויכים" value="${esc(view.poolQ)}">
      <p id="poolcount" class="muted" role="status"></p>
      <ul class="list" id="pool"></ul>` : ''}`;
  drawPool();
}

// ערים עם כמה תאגידים שלי — הצעה ליום שטח אחד (האפיון §7.8)
function clustersHtml(me) {
  const cl = cityClusters(all, me.uid).slice(0, 5);
  if (!cl.length || !can('viewRoute', me)) return '';
  return `<h2>ימי שטח מוצעים</h2>
    <ul class="list">${cl.map((x) => `<li class="card cluster"><span><strong>${esc(x.city)}</strong> <span class="muted">· ${esc(x.companies.length)} תאגידים</span></span>
      <button type="button" class="secondary" data-act="routeCluster" data-city="${esc(x.city)}">לתכנן מסלול</button></li>`).join('')}</ul>`;
}

// ברכה ותאריך בראש "היום שלי" — לפי שעון ישראל, התאריך בשפת המסך
function greetHtml(me) {
  const now = new Date();
  const h = Number(now.toLocaleString('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Jerusalem' }));
  const g = h < 5 || h >= 21 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : 'ערב טוב';
  const date = now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jerusalem' });
  const first = String(me.name || '').trim().split(/\s+/)[0];
  return `<div class="greet"><p class="muted" data-i18n="off">${esc(date)}</p>
    <h1><span>${g}</span>${first ? `, <span data-i18n="off">${esc(first)}</span>` : ''}</h1></div>`;
}

function weekHtml(me, today) {
  if (mine === null) return '<p class="muted" role="status">טוען פגישות…</p>';
  if (mine === 'error') return '<p role="alert">טעינת הפגישות שלי נכשלה.</p>';
  const done = meetingsInWeek(mine, me.uid, today);
  // מנהל אינו נמדד בארבע פגישות — רואה פעילות, בלי יעד
  if (USER_PROFILES[me.profile]?.role !== 'field') {
    return `<div class="card week"><span class="muted">הפעילות שלי השבוע</span><strong>${esc(done)} פגישות</strong></div>`;
  }
  // ponytail: איש שטח בכמה מחלקות נמדד לפי הראשונה. היום אין כזה
  const t = meetingTargetFor(settings[(me.domains || [])[0]]);
  const note = done >= t ? '<span class="ok">היעד הושג. היעד הוא רצפה — כל פגישה נוספת נספרת.</span>'
    : `<span class="flag-attention">חסרות ${esc(t - done)} פגישות ליעד.</span>`;
  return `<div class="card week">
    <span class="muted">פגישות השבוע</span>
    <strong>${esc(done)} מתוך ${esc(t)}</strong>
    <progress max="${esc(t)}" value="${esc(Math.min(done, t))}" aria-label="פגישות השבוע מול היעד"></progress>
    ${note}
  </div>`;
}

// מצויר בנפרד מהמסך כדי שהקלדה בחיפוש לא תאבד את הפוקוס
function drawPool() {
  const ul = document.getElementById('pool');
  if (!ul) return;
  const found = searchCompanies(all.filter((c) => !c.agentUid), view.poolQ);
  document.getElementById('poolcount').textContent = `${found.length} תאגידים פנויים`;
  ul.innerHTML = found.slice(0, 50).map((c) => `
    <li class="card row">
      <span><strong>${esc(c.name)}</strong> <span class="muted">· ${esc(stageLabel(c.stage, c.domain))}</span></span>
      ${canClaimCompany(c, ctx.me) ? `<button type="button" data-act="claim" data-id="${esc(c.id)}">לקחת בעלות</button>` : ''}
    </li>`).join('') + (found.length > 50 ? '<li class="muted">מוצגים 50 הראשונים. צמצמו את החיפוש.</li>' : '');
}

function onInput(e) {
  if (e.target.id === 'poolq') { view.poolQ = e.target.value; drawPool(); }
}

// שורת תאגיד ברשימות: שם, שורה ראשונה קבועה, שורה שנייה לפי ההקשר
function companyRow(c, today, sub) {
  return `
    <li>
      <button type="button" class="card rowbtn" data-act="open" data-id="${esc(c.id)}">
        <strong>${esc(c.name)}</strong>
        <span class="muted">${esc(SECTORS[c.sector]?.label || '')} · ${esc(stageLabel(c.stage, c.domain))}${flagText(c, today)}</span>
        <span class="muted">${sub}</span>
      </button>
    </li>`;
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
  ul.innerHTML = found.slice(0, 200)
    .map((c) => companyRow(c, today, esc(c.agentName || 'לא משויך') + (c.address ? ' · ' + esc(c.address) : ''))).join('') + (found.length > 200 ? '<li class="muted">מוצגים 200 הראשונים. צמצמו את החיפוש.</li>' : '');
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
  const sc = companyScore(scoreboard(liveEvents()), c.id);
  const mineEvents = events.filter((e) => e.companyId === c.id).sort((a, b) => b.date.localeCompare(a.date));
  if (meetings.id !== c.id) {
    meetings = { id: c.id, list: null };
    loadMeetings(c).then((list) => {
      if (meetings.id !== c.id) return;
      meetings.list = list;
      const box = document.getElementById('meetings');
      if (box) box.innerHTML = meetingsHtml(list, c.domain);
    }, () => {
      meetings.id = null; // בציור הבא — ניסיון חוזר, ולא "טוען…" לתמיד
      const box = document.getElementById('meetings');
      if (box) box.innerHTML = '<p role="alert">טעינת הפגישות נכשלה.</p>';
    });
  }
  root.innerHTML = `
    <div class="bar"><button type="button" class="secondary" data-act="list">חזרה</button></div>
    <article class="card">
      <h1>${esc(c.name)}</h1>
      <p class="muted">${esc(DOMAINS[c.domain]?.label || '')} · ${esc(SECTORS[c.sector]?.label || '')}</p>
      ${row('שלב', esc(stageLabel(c.stage, c.domain)) + flagText(c, today))}
      ${row('פעולה הבאה', na?.what ? `${esc(na.what)}${na.date ? ` · ${dayHtml(na.date)}` : ''}` : (ACTIVE_STAGES.includes(c.stage) ? '<strong>אין — צריך לקבוע</strong>' : ''))}
      ${row('קשר אחרון', c.lastContact ? dayHtml(c.lastContact) : '')}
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
      ${hasSigning(c.domain) ? `
        <h2>${esc(SIGNING[c.domain].plural)}</h2>
        ${scoreHtml(sc, valueTier(sc), scoreVerdict(sc, c.domain), VALUE_TIERS[valueTier(sc)], c)}
        ${mineEvents.length ? `<ul class="list">${mineEvents.map((e) => eventRow(e, today, false)).join('')}</ul>` : ''}
        ${can('createLandings', me) ? `<div class="bar"><button type="button" class="secondary" data-act="newEvent">${esc(SIGNING[c.domain].label)} חדשה</button></div>` : ''}` : ''}
      ${c.domain === 'care' ? firstAccountHtml(c, editable, today) : ''}
      ${rewardsHtml(c, me, capsFor(settings[c.domain]))}
      <h2>פגישות</h2>
      <div id="meetings">${meetingsHtml(meetings.list, c.domain)}</div>
      <p id="msg" role="alert" class="ok">${flashHtml()}</p>
      <div class="bar">
        ${editable ? '<button type="button" data-act="meeting">תיעוד פגישה</button><button type="button" class="secondary" data-act="edit">עריכה</button>' : ''}
        ${canClaimCompany(c, me) ? '<button type="button" data-act="claim">לקחת בעלות</button>' : ''}
        ${c.agentUid === me.uid ? '<button type="button" class="secondary" data-act="release">שחרור בעלות</button>' : ''}
        ${editable && can('editAllCompanies', me) ? '<button type="button" class="danger" data-act="delete">מחיקה</button>' : ''}
      </div>
    </article>`;
}

// סיעוד: החשבון הראשון שנפתח מעביר לפעיל (אין שם החתמה קבוצתית)
function firstAccountHtml(c, editable, today) {
  if (c.firstAccountAt) return `<h2>חשבון ראשון</h2><p>נפתח חשבון ראשון: ${dayHtml(c.firstAccountAt)}</p>`;
  if (c.stage === 7) return '';
  return `<h2>חשבון ראשון</h2>
    <p class="muted">כשנפתח החשבון הראשון של עובד מהתאגיד — מסמנים כאן, והתאגיד עובר לשלב "פעיל".</p>
    ${editable ? `<div class="bar"><label>תאריך <input type="date" id="faDate" value="${esc(today)}" max="${esc(today)}"></label>
      <button type="button" class="secondary" data-act="firstAccount">נפתח חשבון ראשון</button></div>` : ''}`;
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
  view = { ...view, name: 'form', id: isNew ? null : c.id };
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
    action, target: c.id, targetName: c.name, changes, domain: c.domain,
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
  let id, queued;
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
      audit(batch, 'company.create', { id, name: f.name, domain: f.domain }, { created: { ...fields, agentName: record.agentName } });
    } else {
      id = c.id;
      // ברירות המחדל של שדות שנוספו בשלב 3 — אחרת כל עריכה ראשונה נרשמת כשינוי שלהם
      const changes = diffFields({ ...c, health: c.health || 'ok', nextAction: c.nextAction || null }, f, EDITABLE);
      if (!Object.keys(changes).length) { view = { ...view, name: 'card', id }; draw(); return; }
      const update = Object.fromEntries(EDITABLE.map((k) => [k, f[k]]));
      batch.update(doc(db, 'companies', id), { ...update, ...stamp });
      audit(batch, 'company.update', { id, name: f.name, domain: c.domain }, changes);
    }
    queued = await commit(batch);
  } catch (e) {
    button.disabled = false;
    msg.textContent = e.code === 'permission-denied' ? 'אין הרשאה לשמור את התאגיד הזה' : 'השמירה נכשלה. נסו שוב';
    return;
  }
  view = { ...view, name: 'card', id };
  draw();
  if (queued) notify(QUEUED);
}

// ---------- פעולות מהכרטיס ----------

// הסנכרון החי מצייר את הכרטיס מחדש אחרי ההצלחה, ולכן אין הודעת "נשמר"
async function quickUpdate(c, fields, action, changes) {
  const { me } = ctx;
  const batch = writeBatch(db);
  batch.update(doc(db, 'companies', c.id), { ...fields, updatedAt: serverTimestamp(), updatedBy: me.uid });
  audit(batch, action, c, changes);
  try {
    if (await commit(batch)) notify(QUEUED);
  } catch (e) {
    notify(e.code === 'permission-denied' ? 'אין הרשאה לפעולה הזו' : 'הפעולה נכשלה. נסו שוב', true);
  }
}

// הודעה בשורת ההודעות של המסך הפתוח (בכרטיס). ברשימות אין שורה כזו — שם התראה
// ההודעה האחרונה שורדת כמה שניות: עדכון חי מהשרת מצייר את הכרטיס מחדש מיד אחרי השמירה
let flash = null;
const flashHtml = () => (flash && Date.now() - flash.at < 6000 ? esc(flash.text) : '');

function notify(text, error = false) {
  flash = error ? null : { text, at: Date.now() };
  const m = document.getElementById('msg');
  if (!m) { alert(text); return; }
  m.textContent = text;
  m.classList.toggle('ok', !error);
}

function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !ctx) return;
  const { me } = ctx;
  const act = b.dataset.act;
  const current = () => all.find((x) => x.id === (b.dataset.id || view.id));
  if (act === 'open') { view = { ...view, name: 'card', id: b.dataset.id }; draw(); window.scrollTo(0, 0); }
  if (act === 'list') { view = { ...view, name: home, id: null }; draw(); }
  if (act === 'toggleall') { view.all = !view.all; draw(); }
  if (act === 'new') drawForm(null);
  if (act === 'edit') { const c = current(); if (c) drawForm(c); }
  if (act === 'meeting') {
    const c = current();
    if (!c) return;
    view = { ...view, name: 'meeting', id: c.id };
    drawMeetingForm(ctx.root, c, me, (saved, queued) => {
      if (saved) meetings = { id: null, list: null }; // טעינה מחדש של הרשימה
      view = { ...view, name: 'card', id: c.id };
      draw();
      if (queued) notify(QUEUED);
    }, knownAgents(all, mine === 'error' || !mine ? [] : mine, events));
  }
  if (act === 'cancel') { view = { ...view, name: view.id ? 'card' : home }; draw(); }
  if (act === 'event') { view = { ...view, ret: { name: view.name, id: view.id }, name: 'event', id: b.dataset.id }; draw(); window.scrollTo(0, 0); }
  if (act === 'back') { view = { ...view, ...(view.name === 'event' && view.ret ? view.ret : { name: home, id: null }), ret: null }; draw(); }
  if (act === 'onlyGaps') { view.onlyGaps = b.checked; draw(); }
  if (act === 'allEvents') { view.allEvents = b.checked; draw(); }
  if (act === 'newEvent' || act === 'editEvent') {
    const ev = act === 'editEvent' ? events.find((x) => x.id === view.id) : null;
    const back = { name: view.name, id: view.id, ret: view.ret };
    view = { ...view, name: 'eventForm' };
    drawEventForm(ctx.root, ev, { me, companies: all, signers, translators, companyId: back.name === 'card' ? back.id : '' }, (saved, queued, id) => {
      view = saved && !ev ? { ...view, name: 'event', id, ret: { name: back.name, id: back.id } } : { ...view, ...back };
      draw();
      if (queued) notify(QUEUED);
    });
  }
  if (act === 'closeEvent') {
    const ev = events.find((x) => x.id === view.id);
    if (!ev) return;
    view = { ...view, name: 'closeForm' };
    drawCloseForm(ctx.root, ev, { me, signers }, (saved, queued) => {
      view = { ...view, name: 'event' };
      draw();
      if (queued) notify(QUEUED);
    });
  }
  if (act === 'cancelEvent') {
    const ev = events.find((x) => x.id === view.id);
    // ponytail: הביטול לא מחזיר את התאגיד משלב 7 — זו החלטת אפיון; בינתיים לפחות אומרים את זה
    const converted = all.find((x) => x.id === ev?.companyId)?.firstEvent === ev?.id;
    const what = (SIGNING[ev?.domain] || SIGNING.building).label;
    if (ev && confirm(`לבטל את ה${what} של ${ev.companyName} ב-${dayText(ev.date)}? היא תישאר ברשומות כמבוטלת.`
      + (converted ? `\nשימו לב: ה${what} הזו העבירה את התאגיד לשלב פעיל, והוא יישאר פעיל. אם זו טעות — עדכנו את השלב בכרטיס.` : ''))) {
      cancelEvent(ev, me).then((queued) => { if (queued) notify(QUEUED); },
        (e2) => notify(e2.code === 'permission-denied' ? 'אין הרשאה לבטל' : 'הביטול נכשל. נסו שוב', true));
    }
  }
  if (act === 'perfMode') { view.perfMode = b.dataset.mode; draw(); }
  if (act === 'rotWeek') { view.rotAnchor = addDays(view.rotAnchor || todayIso(), Number(b.dataset.delta)); draw(); }
  if (act === 'calMode') { view.calMode = b.dataset.mode; draw(); }
  if (act === 'calAgent') { view.calAgent = b.dataset.uid; draw(); }
  if (act === 'calDay') { view.calDate = b.dataset.date; draw(); }
  if (act === 'calMonth') {
    const [y, m] = (view.calDate || todayIso()).split('-').map(Number);
    view.calDate = new Date(Date.UTC(y, m - 1 + Number(b.dataset.delta), 1)).toISOString().slice(0, 10);
    draw();
  }
  if (act === 'ics') {
    const agents = calendarAgents(me);
    const agent = agents.find((a) => a.uid === view.calAgent) || agents[0];
    if (!downloadIcs(agent, todayIso(), calendarData())) notify('אין מה לייצא: אין נחיתות, תורנויות או פעולות בחודשיים הקרובים.');
  }
  if (act === 'routeCluster') {
    const cl = cityClusters(all, me.uid).find((x) => x.city === b.dataset.city);
    startRoute(cl ? cl.companies.map((c) => c.id) : []);
    view = { ...view, name: 'route' };
    draw();
  }
  if (act === 'settings') {
    view = { ...view, name: 'settingsForm' };
    drawSettingsForm(ctx.root, me, settings, (saved, queued) => {
      view = { ...view, name: 'performance' };
      draw();
      if (queued) alert(QUEUED);
    });
  }
  if (act === 'rewardEdit') {
    const c = current();
    if (!c) return;
    view = { ...view, name: 'rewardForm' };
    drawRewardForm(ctx.root, c, me, capsFor(settings[c.domain]), (saved, queued, action) => {
      view = { ...view, name: 'card', id: c.id };
      draw();
      if (queued) notify(QUEUED);
      else if (action === 'request') notify('ההעלאה נשלחה לאישור.');
    });
  }
  if (act === 'rewardApprove' || act === 'rewardReject' || act === 'rewardWithdraw') {
    const c = current();
    const kind = { rewardApprove: 'approve', rewardReject: 'reject', rewardWithdraw: 'withdraw' }[act];
    const ask = { approve: 'לאשר את התנאים המבוקשים?', reject: 'לדחות את הבקשה? התנאים הקיימים יישארו.', withdraw: 'לבטל את הבקשה?' }[kind];
    if (c?.rewardRequest && confirm(ask)) {
      resolveReward(c, me, kind).then((queued) => { if (queued) notify(QUEUED); },
        (e2) => notify(e2.code === 'permission-denied' ? 'אין הרשאה לפעולה הזו' : 'הפעולה נכשלה. נסו שוב', true));
    }
  }
  if (act === 'resNew' || act === 'resEdit') {
    const kind = b.dataset.kind;
    const r = act === 'resEdit' ? (kind === 'signers' ? signers : translators).find((x) => x.id === b.dataset.id) : null;
    view = { ...view, name: 'resForm' };
    drawResourceForm(ctx.root, kind, r, me, (saved, queued) => {
      view = { ...view, name: 'resources' };
      draw();
      if (queued) alert(QUEUED);
    });
  }
  if (act === 'addcontact') document.getElementById('contacts').insertAdjacentHTML('beforeend', contactRow());
  if (act === 'rmcontact') b.closest('fieldset.contact').remove();
  if (act === 'claim') {
    const c = current();
    if (c && !b.disabled) {
      b.disabled = true;
      quickUpdate(c, { agentUid: me.uid, agentName: me.name || '' }, 'company.claim', { agentName: { from: '', to: me.name || '' } })
        .finally(() => { b.disabled = false; });
    }
  }
  if (act === 'release') {
    const c = current();
    if (c && confirm(`לשחרר את הבעלות על ${c.name}? התאגיד יחזור להיות לא משויך.`)) {
      quickUpdate(c, { agentUid: '', agentName: '' }, 'company.release', { agentName: { from: c.agentName || '', to: '' } });
    }
  }
  if (act === 'firstAccount') {
    const c = current();
    const date = document.getElementById('faDate')?.value || '';
    const err = c ? firstAccountError(c, date, todayIso()) : 'הפעולה נכשלה. נסו שוב';
    if (err) { notify(err, true); return; }
    if (confirm(`לסמן שנפתח חשבון ראשון ב-${c.name} בתאריך ${dayText(date)}? התאגיד יעבור לשלב "פעיל".`)) {
      quickUpdate(c, { stage: 7, convertedAt: date, firstAccountAt: date }, 'company.firstAccount', { stage: { from: c.stage, to: 7 }, firstAccountAt: date });
    }
  }
  if (act === 'delete') {
    const c = current();
    if (c && confirm(`למחוק את ${c.name}? התאגיד ייעלם מהרשימה. הרשומה נשמרת במסד ואפשר לשחזר אותה.`)) {
      quickUpdate(c, { deletedAt: serverTimestamp(), deletedBy: me.uid }, 'company.delete', { deleted: true });
    }
  }
}
