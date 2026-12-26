const $ = (s) => document.querySelector(s);
const WEEKDAY_LABEL = { 0: 'CN', 1: 'T2', 2: 'T3', 3: 'T4', 4: 'T5', 5: 'T6', 6: 'T7' };
let state = null;
let me = null;

function localDayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function init() {
  me = await currentUser();
  if (!me) return (location.href = '/');
  if (me.role === 'admin') return (location.href = '/admin.html');
  $('#usernameLabel').textContent = me.username;
  $('#avatar').textContent = initials(me.username);
  $('#logoutBtn').addEventListener('click', logout);
  $('#goalForm').addEventListener('submit', saveGoals);
  $('#examSetup').addEventListener('submit', startExam);
  $('#notifyBtn').addEventListener('click', enableNotifications);
  $('#reminderClose').addEventListener('click', () => $('#reminderBanner').classList.add('hidden'));
  $('#words').addEventListener('click', onWordAction);
  $('#notes').addEventListener('click', onNoteAction);
  $('#examArea').addEventListener('click', onExamClick);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  await loadCourses();
  await load();
  setInterval(checkReminder, 60000);
}

async function loadCourses() {
  const data = await API.get('/api/data');
  const open = data.courses.filter(c => !c.locked);
  $('#examCourse').innerHTML = open.length
    ? open.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')
    : '<option value="">Chưa mở cấp độ nào</option>';
}

async function load() {
  try {
    state = await API.get('/api/study/summary');
    render();
  } catch (e) { toast(e.message, 'error'); }
}

function render() {
  const { summary, goals, words, mistakes, notes } = state;
  const { goal } = summary;
  $('#heroSub').textContent = summary.minutesToday >= goal.dailyMinutes
    ? 'Bạn đã đạt mục tiêu hôm nay. Tuyệt vời!'
    : `Còn ${goal.dailyMinutes - summary.minutesToday} phút nữa là đạt mục tiêu hôm nay.`;
  $('#dailyPct').textContent = `${goal.dailyPct}%`;
  RTH.ring($('#dailyRing'), goal.dailyPct);
  RTH.countUp($('#statMinutes'), summary.minutesToday);
  $('#statMinutesGoal').textContent = `/ ${goal.dailyMinutes} phút hôm nay`;
  RTH.countUp($('#statWeek'), goal.weekLessons);
  $('#statWeekGoal').textContent = `/ ${goal.weeklyLessons} bài tuần này`;
  RTH.countUp($('#statStreak'), summary.streak);

  $('#goalMinutes').value = goals.dailyMinutes;
  $('#goalLessons').value = goals.weeklyLessons;
  $('#goalTime').value = goals.reminderTime || '';
  document.querySelectorAll('#goalDays input').forEach(input => {
    input.checked = (goals.reminderDays || []).includes(Number(input.value));
  });

  const a = summary.todayActivity;
  $('#activity').innerHTML = [
    ['Bài học hoàn thành', a.lessons], ['Bài kiểm tra nhanh', a.quizzes], ['Đề luyện', a.exams],
    ['Chính tả', a.dictations], ['Shadowing', a.shadowing]
  ].map(([label, n]) => `<div class="activity-row"><span>${label}</span><strong>${n}</strong></div>`).join('');

  $('#wordCount').textContent = `${words.length} từ`;
  $('#words').innerHTML = words.length ? words.map(w => `
    <div class="word-row ${w.status === 'mastered' ? 'done' : ''}" data-word="${esc(w.id)}">
      <span class="hz">${esc(w.hanzi)}</span>
      <span class="mn">${esc(w.pinyin || '')} ${esc(w.meaning || '')}</span>
      <button class="icon-btn sm" data-action="toggle" title="${w.status === 'mastered' ? 'Đánh dấu chưa thuộc' : 'Đã thuộc'}"><i data-ico="check"></i></button>
      <button class="icon-btn sm" data-action="delete" title="Xóa"><i data-ico="trash"></i></button>
    </div>`).join('') : emptyBox('book', 'Chưa có từ nào. Mở một bài học và thêm từ từ trợ lý.');

  $('#mistakeCount').textContent = mistakes.length;
  $('#mistakes').innerHTML = mistakes.length ? mistakes.map(m => `
    <article class="mistake">
      <div class="mistake-meta">${m.source === 'exam' ? 'Luyện đề' : 'Bài tập'} · ${esc(m.lessonTitle || '')}</div>
      <strong>${esc(m.question)}</strong>
      <div>Bạn chọn: <span class="bad-text">${esc(m.yourAnswer)}</span> · Đáp án: <span class="ok-text">${esc(m.correctAnswer)}</span></div>
      ${m.explanation ? `<div class="muted">${esc(m.explanation)}</div>` : ''}
    </article>`).join('') : emptyBox('check', 'Chưa có lỗi sai nào. Làm bài tập hoặc luyện đề để theo dõi.');

  $('#notes').innerHTML = notes.length ? notes.slice(0, 6).map(n => `
    <div class="note-row" data-note="${esc(n.id)}"><p>${esc(n.body)}</p><button class="icon-btn sm" data-action="delete" title="Xóa"><i data-ico="trash"></i></button></div>`).join('')
    : `<p class="muted hint">Chưa có ghi chú. Ghi chú được tạo từ trợ lý trong bài học.</p>`;

  document.querySelectorAll('[data-ico]').forEach(el => { el.outerHTML = I(el.getAttribute('data-ico')); });
  checkReminder();
}

function emptyBox(icon, text) { return `<div class="empty">${I(icon)}<span>${esc(text)}</span></div>`; }

async function saveGoals(event) {
  event.preventDefault();
  $('#goalError').textContent = '';
  const reminderDays = [...document.querySelectorAll('#goalDays input:checked')].map(i => Number(i.value));
  try {
    const result = await API.put('/api/study/goals', {
      dailyMinutes: Number($('#goalMinutes').value),
      weeklyLessons: Number($('#goalLessons').value),
      reminderTime: $('#goalTime').value,
      reminderDays
    });
    state.goals = result.goals;
    await load();
    toast('Đã lưu mục tiêu.');
  } catch (e) { $('#goalError').textContent = e.message; }
}

/* ---------- Nhắc học ---------- */
function checkReminder() {
  if (!state) return;
  const { goals, summary } = state;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const due = goals.reminderTime && (goals.reminderDays || []).includes(now.getDay())
    && hhmm >= goals.reminderTime && summary.minutesToday < goals.dailyMinutes;
  $('#reminderBanner').classList.toggle('hidden', !due);
  if (!due) return;
  $('#reminderText').textContent = `Đã đến giờ học (${goals.reminderTime}). Hôm nay bạn còn ${goals.dailyMinutes - summary.minutesToday} phút để đạt mục tiêu.`;
  $('#notifyBtn').classList.toggle('hidden', !('Notification' in window) || Notification.permission === 'granted');
  const key = `rth-remind-${localDayKey()}`;
  let shown = null; try { shown = localStorage.getItem(key); } catch (e) {}
  if (!shown && 'Notification' in window && Notification.permission === 'granted') {
    new Notification('ROAD TO HSK 9', { body: $('#reminderText').textContent });
    try { localStorage.setItem(key, '1'); } catch (e) {}
  }
}

async function enableNotifications() {
  if (!('Notification' in window)) return toast('Trình duyệt không hỗ trợ thông báo.', 'error');
  const permission = await Notification.requestPermission();
  if (permission === 'granted') { toast('Đã bật thông báo nhắc học.'); checkReminder(); }
}

/* ---------- Từ cần học & ghi chú ---------- */
async function onWordAction(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const id = button.closest('[data-word]').dataset.word;
  const word = state.words.find(w => w.id === id);
  if (!word) return;
  try {
    if (button.dataset.action === 'toggle') {
      await API.put(`/api/study/words/${encodeURIComponent(id)}`, { status: word.status === 'mastered' ? 'learning' : 'mastered' });
    } else {
      await API.del(`/api/study/words/${encodeURIComponent(id)}`);
    }
    await load();
  } catch (e) { toast(e.message, 'error'); }
}

async function onNoteAction(event) {
  const button = event.target.closest('[data-action="delete"]');
  if (!button) return;
  const id = button.closest('[data-note]').dataset.note;
  try { await API.del(`/api/study/notes/${encodeURIComponent(id)}`); await load(); }
  catch (e) { toast(e.message, 'error'); }
}

/* ---------- Luyện đề ---------- */
let currentExam = null;

async function startExam(event) {
  event.preventDefault();
  const courseId = $('#examCourse').value;
  const count = $('#examCount').value;
  if (!courseId) return toast('Chưa có cấp độ nào được mở.', 'error');
  $('#examArea').innerHTML = `<div class="empty"><span class="loader"></span><span>Đang tạo đề…</span></div>`;
  try {
    const { questions } = await API.get(`/api/exam/questions?courseId=${encodeURIComponent(courseId)}&count=${encodeURIComponent(count)}`);
    currentExam = questions;
    $('#examArea').innerHTML = `<form id="examForm" class="exam-form">${questions.map((q, i) => `
      <fieldset class="quiz-card">
        <legend class="q-title">${i + 1}. ${esc(q.question)}</legend>
        ${q.options.map((op, j) => `<label class="quiz-option"><input type="radio" name="e${i}" value="${j}"><span>${String.fromCharCode(65 + j)}. ${esc(op)}</span></label>`).join('')}
      </fieldset>`).join('')}
      <div class="btn-row"><button class="btn" type="submit" data-exam-submit>Nộp bài</button></div>
    </form>`;
    $('#examForm').addEventListener('submit', submitExam);
    $('#examArea').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    $('#examArea').innerHTML = `<div class="empty">${I('x')}<span>${esc(e.message)}</span></div>`;
  }
}

async function submitExam(event) {
  event.preventDefault();
  if (!currentExam) return;
  const items = currentExam.map((q, i) => {
    const checked = document.querySelector(`input[name="e${i}"]:checked`);
    return { key: q.key, selected: checked ? Number(checked.value) : -1 };
  });
  const unanswered = items.filter(i => i.selected < 0).length;
  if (unanswered && !confirm(`Còn ${unanswered} câu chưa chọn. Bạn vẫn muốn nộp bài?`)) return;
  try {
    const result = await API.post('/api/exam/submit', { items });
    renderExamResult(result);
    currentExam = null;
    await load();
    RTH.celebrate({
      eyebrow: 'Hoàn thành đề luyện',
      title: result.score >= 80 ? 'Kết quả rất tốt!' : 'Bạn đã hoàn thành đề luyện',
      message: 'Xem lại các câu sai bên dưới để củng cố kiến thức.',
      stats: [['Điểm', `${result.score}/100`], ['Đúng', `${result.correctCount}/${result.total}`]],
      actions: [{ label: 'Xem lỗi sai', onClick: () => $('#mistakes').scrollIntoView({ behavior: 'smooth' }) }, { label: 'Đóng' }]
    });
  } catch (e) { toast(e.message, 'error'); }
}

function renderExamResult(result) {
  $('#examArea').innerHTML = `
    <div class="score-hero">
      <div><div class="eyebrow">KẾT QUẢ</div><h3>${result.score}/100 · đúng ${result.correctCount}/${result.total}</h3></div>
    </div>
    <div class="list" style="margin-top:12px">${result.items.map((item, i) => `
      <article class="mistake ${item.correct ? 'ok' : 'bad'}">
        <div class="mistake-meta">Câu ${i + 1} · ${esc(item.lessonTitle)}</div>
        <strong>${esc(item.question)}</strong>
        <div>Bạn chọn: <span class="${item.correct ? 'ok-text' : 'bad-text'}">${esc(item.yourAnswer)}</span>${item.correct ? '' : ` · Đáp án: <span class="ok-text">${esc(item.correctAnswer)}</span>`}</div>
        ${item.explanation ? `<div class="muted">${esc(item.explanation)}</div>` : ''}
      </article>`).join('')}</div>`;
}

function onExamClick(event) {
  if (event.target.closest('[data-exam-submit]')) return;
}

init();
