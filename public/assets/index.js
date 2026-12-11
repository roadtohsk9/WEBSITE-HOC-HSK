let appData = null;
const $ = (s) => document.querySelector(s);
async function init() {
  try {
    const me = await currentUser();
    if (!me) return bindLogin();
    if (me.role === 'admin') { location.href = '/admin.html'; return; }
    $('#loginScreen').classList.add('hidden'); $('#appShell').classList.remove('hidden');
    $('#userName').textContent = me.username; $('#userAvatar').textContent = initials(me.username);
    $('#todayLabel').textContent = new Intl.DateTimeFormat('vi-VN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(new Date());
    $('#logoutBtn').addEventListener('click', logout); $('#menuToggle').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
    const data = await API.get('/api/data'); appData = data; render();
  } catch (e) { toast(e.message,'error'); bindLogin(); }
}
function bindLogin() {
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); $('#loginBtn').disabled = true; $('#loginBtn').innerHTML = '<span class="loader"></span> Đang đăng nhập'; $('#loginError').textContent='';
    try { await API.post('/api/auth/login',{username:$('#username').value,password:$('#password').value}); location.reload(); }
    catch(err){ $('#loginError').textContent=err.message; $('#loginBtn').disabled=false; $('#loginBtn').innerHTML='Đăng nhập '+I('arrow'); }
  });
}
function courseProgress(courseId) {
  const lessons = appData.lessons.filter(l=>l.courseId===courseId);
  const done = lessons.filter(l=>appData.progress[l.id]?.status==='completed').length;
  return {done,total:lessons.length,pct:lessons.length?Math.round(done/lessons.length*100):0};
}
function openLesson(lesson) { location.href=`/learn.html?id=${encodeURIComponent(lesson.id)}`; }
function render() {
  const {courses,lessons,progress}=appData;
  const total=lessons.length, done=Object.values(progress).filter(p=>p.status==='completed').length;
  const scores=Object.values(progress).map(p=>Number(p.bestScore)).filter(n=>Number.isFinite(n)&&n>0);
  countUp($('#statLessons'),total); countUp($('#statDone'),done); scores.length?countUp($('#statAverage'),Math.round(scores.reduce((a,b)=>a+b,0)/scores.length),'/100'):$('#statAverage').textContent='—';
  $('#statStreak').textContent=done?'Đang lên':'Bắt đầu'; $('#lessonCountLabel').textContent=`${total} bài`;
  $('#courseCards').innerHTML=courses.map(c=>{const p=courseProgress(c.id);return `<article class="course-card"><div class="course-ico">${I('cap')}</div><div class="level">LEVEL ${c.level}</div><h3>${esc(c.name)}</h3><p>${esc(c.description||'')}</p><div class="progress-line"><i style="width:${p.pct}%"></i></div><div class="progress-meta"><span>${p.done}/${p.total} bài</span><span>${p.pct}%</span></div><button class="btn btn-light btn-sm" style="margin-top:14px;width:100%" data-course="${c.id}">Mở ${I('arrow')}</button></article>`}).join('');
  $('#courseCards').querySelectorAll('[data-course]').forEach(b=>b.addEventListener('click',()=>scrollToCourse(b.dataset.course)));
  $('#courseNav').innerHTML=courses.map(c=>{const rows=lessons.filter(l=>l.courseId===c.id);const unitGroups=[...new Set(rows.map(l=>l.unitTitle))];return `<div class="course-nav"><div class="course-head"><span>${esc(c.name)}</span><span class="course-tag">${rows.length}</span></div>${unitGroups.length?unitGroups.map(unit=>`<div class="lesson-nav"><b>${esc(unit)}</b>${rows.filter(l=>l.unitTitle===unit).map(l=>`<a href="/learn.html?id=${encodeURIComponent(l.id)}" style="display:block;margin-top:5px">${I('chevron')}${esc(l.title)}${l.bookType==='workbook'?' · BT':''}</a>`).join('')}</div>`).join(''):'<div class="lesson-nav">Trống</div>'}</div>`}).join('');
  const recent=lessons.slice().sort((a,b)=>new Date(b.updatedAt||b.createdAt||0)-new Date(a.updatedAt||a.createdAt||0)).slice(0,5);
  $('#recentLessons').innerHTML=recent.length?recent.map(l=>{const p=progress[l.id];return `<div class="activity-row"><div class="activity-bullet">${I(l.bookType==='workbook'?'pencil':'book')}</div><div style="min-width:0"><strong>${esc(l.title)}</strong><small>${esc(l.unitTitle)} · ${esc(l.courseId.toUpperCase())}</small></div><span class="activity-score">${p?.status==='completed'?I('check'):I('arrow')}</span><button class="btn btn-light btn-sm" data-open="${l.id}">Học</button></div>`}).join(''):'<div class="empty-state"><div class="empty-icon">'+I('book')+'</div><strong>Chưa có bài học</strong></div>';
  $('#recentLessons').querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>openLesson(lessons.find(l=>l.id===b.dataset.open))));
  const last=recent.find(l=>progress[l.id]?.status!=='completed')||recent[0];
  $('#continueBtn').onclick=()=>last?openLesson(last):toast('Chưa có bài học.');
  $('#adminLink').innerHTML=appData.role==='admin'?`<a class="side-link" href="/admin.html"><span class="side-ico">${I('settings')}</span>Quản trị</a>`:'';
}
function scrollToCourse(id){const card=document.querySelector(`[data-course="${id}"]`);card?.closest('.course-card')?.scrollIntoView({behavior:'smooth',block:'center'});document.querySelectorAll('.course-card').forEach(el=>el.style.outline='none');card?.closest('.course-card')?.style.setProperty('outline','2px solid #6c9de8');}
document.querySelector('[data-home]')?.addEventListener('click',()=>window.scrollTo({top:0,behavior:'smooth'}));
init();
