const $ = (s) => document.querySelector(s);
const T = (k, v) => RTH.t(k, v);
let appData = null, me = null;

async function init() {
  try {
    me = await currentUser();
    if (!me) return showLogin();
    if (me.role === 'admin') { location.href = '/admin.html'; return; }
    RTH.showApp();
    $('#userName').textContent = me.username;
    $('#userAvatar').textContent = initials(me.username);
    $('#logoutBtn').addEventListener('click', logout);
    $('#quickRead').addEventListener('click', () => continueLearning());
    $('#continueBtn').addEventListener('click', () => continueLearning());
    appData = await API.get('/api/data');
    RTH.dict.setLessons(appData.lessons);
    render();
    RTH.onLang(render);
  } catch (e) {
    toast(e.message, 'error');
    showLogin();
  }
}

function showLogin() {
  $('#loginScreen').classList.remove('hidden');
  $('#appShell').classList.add('hidden');
}

function lastLesson() {
  const { lessons, progress } = appData;
  const recent = sortedRecent();
  return recent.find(l => progress[l.id]?.status !== 'completed') || recent[0] || null;
}

function sortedRecent() {
  return appData.lessons.slice().sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
}

function continueLearning() {
  const last = lastLesson();
  if (!last) return toast(T('learn.noLessons'), 'error');
  location.href = `/learn.html?id=${encodeURIComponent(last.id)}`;
}

function render() {
  const { courses, lessons, progress } = appData;
  const total = lessons.length;
  const done = lessons.filter(l => progress[l.id]?.status === 'completed').length;
  const pct = total ? Math.round(done / total * 100) : 0;
  const scores = Object.values(progress).map(p => Number(p.bestScore)).filter(n => Number.isFinite(n) && n > 0);

  $('#greeting').textContent = T('home.hello', { name: me.username });
  $('#todayLabel').textContent = new Intl.DateTimeFormat(RTH.locale(), { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date());
  RTH.countUp($('#statLessons'), total);
  RTH.countUp($('#statDone'), done);
  if (scores.length) RTH.countUp($('#statAvg'), Math.round(scores.reduce((a, b) => a + b, 0) / scores.length));
  else $('#statAvg').textContent = '—';
  RTH.ring($('#overallRing'), pct);
  RTH.countUp($('#overallPct'), pct, '%');

  const last = lastLesson();
  $('#continueTitle').textContent = last ? last.title : T('home.nothing');
  $('#continueBtn').disabled = !last;

  $('#path').innerHTML = courses.length ? courses.map((c, idx) => {
    const rows = lessons.filter(l => l.courseId === c.id);
    const cDone = rows.filter(l => progress[l.id]?.status === 'completed').length;
    const units = [...new Set(rows.map(l => l.unitTitle || ''))];
    return `<details class="path-course" ${idx === 0 ? 'open' : ''}>
      <summary><span class="chev">${I('chevron')}</span>
        <span class="name">${esc(c.name)}<span class="desc">${esc(c.description || '')}</span></span>
        ${c.locked ? `<span class="chip warn">${I('lock')}${T('home.locked')}</span>` : `<span class="chip">${cDone}/${rows.length}</span>`}
      </summary>
      <div class="path-body">${units.length ? units.map(u => `<div class="unit-title">${esc(u)}</div>` + rows.filter(l => (l.unitTitle || '') === u).map(l =>
        `<a class="lesson-link" href="/learn.html?id=${encodeURIComponent(l.id)}"><span>${esc(l.title)}</span>${l.bookType === 'workbook' ? `<em class="chip">${T('learn.workbook')}</em>` : ''}${progress[l.id]?.status === 'completed' ? `<span class="done">${I('check')}</span>` : ''}</a>`).join('')).join('') : `<div class="muted" style="font-size:13px">${T('home.noPath')}</div>`}</div>
    </details>`;
  }).join('') : `<div class="empty">${I('cap')}<span>${T('home.noPath')}</span></div>`;

  const recent = sortedRecent().slice(0, 5);
  $('#recent').innerHTML = recent.length ? recent.map(l => {
    const completed = progress[l.id]?.status === 'completed';
    return `<a class="row" href="/learn.html?id=${encodeURIComponent(l.id)}">
      <span class="row-ico">${I(l.bookType === 'workbook' ? 'pencil' : 'book')}</span>
      <span class="row-body"><strong>${esc(l.title)}</strong><small>${esc(l.unitTitle || '')} · ${esc((l.courseId || '').toUpperCase())}</small></span>
      ${completed ? `<span class="chip ok">${I('check')}${T('home.done')}</span>` : I('chevron', 'arr')}
    </a>`;
  }).join('') : `<div class="empty">${I('book')}<span>${T('home.noRecent')}</span></div>`;

  RTH.reveal(document);
}

init();
