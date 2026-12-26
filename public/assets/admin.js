
const $ = (selector) => document.querySelector(selector);

let data = null;
let activeTab = 'overview';

const taskTypes = {
  'listen-retell': 'Nghe và thuật lại',
  picture: 'Miêu tả tranh',
  answer: 'Trả lời câu hỏi',
  'read-aloud': 'Đọc to văn bản',
  opinion: 'Trình bày quan điểm',
  custom: 'Tùy chỉnh'
};

// =====================================================
// KHỞI TẠO TRANG ADMIN
// =====================================================
async function init() {
  try {
    const user = await currentUser();

    if (!user) {
      bindLogin();
      return;
    }

    if (user.role !== 'admin') {
      location.href = '/';
      return;
    }

    $('#loginScreen').classList.add('hidden');
    $('#adminApp').classList.remove('hidden');
    $('#adminName').textContent = user.username;
    $('#logoutBtn').onclick = logout;

    document.querySelectorAll('[data-tab]').forEach(button => {
      button.addEventListener('click', () => showTab(button.dataset.tab));
    });

    document.querySelectorAll('[data-goto]').forEach(button => {
      button.addEventListener('click', () => showTab(button.dataset.goto));
    });

    $('#accountForm').addEventListener('submit', createAccount);
    $('#refreshUsers').onclick = loadUsers;

    // BÀI HỌC
    $('#lessonForm').addEventListener('submit', saveLesson);
    $('#addVocab').onclick = () => addVocabRow();
    $('#addQuiz').onclick = () => addQuizRow();
    $('#resetLesson').onclick = resetLessonForm;
    $('#refreshLessons').onclick = loadData;

    // TRÌNH SOẠN THẢO
    bindRichEditor();

    const addIntroButton = $('#addIntroQuestion');

    if (addIntroButton) {
      addIntroButton.onclick = () => addIntroQuestion();
    }

    if (
      $('#introQuestionEditor') &&
      !$('#introQuestionEditor').children.length
    ) {
      addIntroQuestion();
    }

    // HSKK
    $('#hskkForm').addEventListener('submit', saveTask);
    $('#resetTask').onclick = resetTaskForm;
    $('#refreshTasks').onclick = loadData;

    // UPLOAD AUDIO / HÌNH ẢNH
    bindUpload('#lessonAudioFile', '#lessonAudioUrl', 'lesson-media');
    bindUpload('#lessonImageFile', '#lessonImageUrl', 'lesson-media');
    bindUpload('#taskAudioFile', '#taskAudioUrl', 'hskk-media');
    bindUpload('#taskImageFile', '#taskImageUrl', 'hskk-media');

    if ($('#vocabEditor') && !$('#vocabEditor').children.length) {
      addVocabRow();
    }

    if ($('#quizEditor') && !$('#quizEditor').children.length) {
      addQuizRow();
    }

    $('#refreshProgress').onclick = loadStudentProgress;
    $('#refreshSpeakingResults').onclick = loadSpeakingResults;

    data = await API.get('/api/data');

    await Promise.all([
      loadOverview(),
      loadUsers(),
      renderTables(),
      loadStudentProgress(),
      loadSpeakingResults()
    ]);

  } catch (error) {
    toast(error.message, 'error');
    bindLogin();
  }
}

// =====================================================
// ĐĂNG NHẬP / ĐIỀU HƯỚNG
// =====================================================
function bindLogin() {
  const form = $('#loginForm');

  if (!form || form.dataset.bound === '1') return;

  form.dataset.bound = '1';

  form.addEventListener('submit', async event => {
    event.preventDefault();

    $('#loginError').textContent = '';

    try {
      const result = await API.post('/api/auth/login', {
        username: $('#username').value,
        password: $('#password').value
      });

      if (result.user.role !== 'admin') {
        await API.post('/api/auth/logout', {});
        throw new Error('Tài khoản này không có quyền quản trị.');
      }

      location.reload();

    } catch (error) {
      $('#loginError').textContent = error.message;
    }
  });
}

function showTab(tab) {
  activeTab = tab;

  document.querySelectorAll('[data-tab]').forEach(button => {
    button.classList.toggle('active', button.dataset.tab === tab);
  });

  ['overview', 'accounts', 'content', 'hskk', 'dictation'].forEach(name => {
    const panel = $('#tab-' + name);

    if (panel) {
      panel.classList.toggle('hidden', name !== tab);
    }
  });

  const meta = {
    overview: ['Tổng quan', ''],
    accounts: ['Tài khoản', ''],
    content: ['Bài học', ''],
    hskk: ['Đề HSKK', ''],
    dictation: ['Nghe chép chính tả', 'Chủ đề, clip video và timeline']
  };

  if (meta[tab]) {
    $('#pageTitle').textContent = meta[tab][0];
    $('#pageSub').textContent = meta[tab][1];
  }

  if (tab === 'content') {
    $('#lessonFormTitle').textContent =
      $('#lessonId').value
        ? 'Chỉnh sửa nội dung học tập'
        : 'Tạo nội dung học tập';
  }

  if (tab === 'dictation' && window.loadDictationAdmin) window.loadDictationAdmin();

  if (tab === 'hskk') {
    $('#taskFormTitle').textContent =
      $('#taskId').value
        ? 'Chỉnh sửa đề luyện nói'
        : 'Thêm đề luyện nói HSKK';
  }
}

// =====================================================
// TRÌNH SOẠN THẢO BÀI KHÓA
// =====================================================
function sanitizeRichHTML(input = '') {

  const parsed = new DOMParser()
    .parseFromString(String(input), 'text/html');

  const allowedTags = new Set([
    'P', 'DIV', 'BR',
    'STRONG', 'B', 'EM', 'I', 'U',
    'UL', 'OL', 'LI',
    'H2', 'H3', 'H4',
    'BLOCKQUOTE'
  ]);

  const blockedTags = new Set([
    'SCRIPT', 'STYLE', 'IFRAME',
    'OBJECT', 'EMBED', 'SVG',
    'MATH', 'FORM', 'INPUT',
    'BUTTON', 'VIDEO', 'AUDIO'
  ]);

  function copyNode(node) {

    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.nodeValue || '');
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return document.createDocumentFragment();
    }

    const tag = node.tagName;

    if (blockedTags.has(tag)) {
      return document.createDocumentFragment();
    }

    const fragment = document.createDocumentFragment();

    if (!allowedTags.has(tag)) {
      node.childNodes.forEach(child => {
        fragment.appendChild(copyNode(child));
      });

      return fragment;
    }

    const clean = document.createElement(tag.toLowerCase());

    if (
      ['P', 'DIV', 'H2', 'H3', 'H4', 'BLOCKQUOTE'].includes(tag)
    ) {
      const align = (node.style?.textAlign || '').toLowerCase();

      if (['left', 'center', 'right', 'justify'].includes(align)) {
        clean.style.textAlign = align;
      }
    }

    node.childNodes.forEach(child => {
      clean.appendChild(copyNode(child));
    });

    fragment.appendChild(clean);

    return fragment;
  }

  const output = document.createElement('div');

  parsed.body.childNodes.forEach(node => {
    output.appendChild(copyNode(node));
  });

  return output.innerHTML;
}


// Chuyển nội dung bài cũ thành các đoạn
function toEditorHTML(value = '') {

  const rawValue = String(value || '');
  const decoded = document.createElement('textarea');
  let raw = rawValue;

  for (let i = 0; i < 2 && /&(?:amp;)?lt;\/?(?:p|div|br|strong|b|em|i|u|ul|ol|li|h[2-4]|blockquote)\b/i.test(raw); i += 1) {
    decoded.innerHTML = raw;
    raw = decoded.value;
  }

  if (/<\/?[a-z][^>]*>/i.test(raw)) {
    return sanitizeRichHTML(raw);
  }

  return raw
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map(block =>
      `<p>${esc(block).replace(/\n/g, '<br>') || '<br>'}</p>`
    )
    .join('');
}


// Đồng bộ nội dung trình soạn thảo
function syncLessonContent() {

  const editor = $('#lessonContentEditor');

  const contentField =
    $('#lessonContentValue') || $('[name="content"]');

  if (!contentField) return;

  if (editor) {
    contentField.value = sanitizeRichHTML(editor.innerHTML);
  }
}


// Kích hoạt nút định dạng
function bindRichEditor() {

  const editor = $('#lessonContentEditor');

  if (!editor || editor.dataset.bound === '1') return;

  editor.dataset.bound = '1';

  document.querySelectorAll('[data-format]').forEach(button => {

    button.addEventListener('mousedown', event => {
      event.preventDefault();
    });

    button.addEventListener('click', () => {

      editor.focus();

      document.execCommand(button.dataset.format, false, null);

      syncLessonContent();
    });

  });

  editor.addEventListener('input', syncLessonContent);
  editor.addEventListener('keyup', syncLessonContent);

  editor.addEventListener('paste', event => {
    event.preventDefault();
    const clipboard=event.clipboardData;
    const pastedHTML=clipboard?.getData('text/html');
    const pastedText=clipboard?.getData('text/plain')||'';
    const clean=pastedHTML?sanitizeRichHTML(pastedHTML):toEditorHTML(pastedText);
    document.execCommand('insertHTML',false,clean);
    syncLessonContent();
  });
}

// =====================================================
// CÂU HỎI ĐẦU BÀI
// =====================================================
function addIntroQuestion(value = '') {

  const container = $('#introQuestionEditor');

  if (!container) return;

  const wrap = document.createElement('div');

  wrap.className = 'repeater intro-question-row';

  const index = container.children.length + 1;

  wrap.innerHTML = `
    <div class="repeater-head">
      <strong>Câu hỏi đầu bài #${index}</strong>

      <button type="button" class="btn btn-light btn-sm move-up" aria-label="Chuyển lên">↑</button>
      <button type="button" class="btn btn-light btn-sm move-down" aria-label="Chuyển xuống">↓</button>

      <button type="button"
        class="btn btn-danger btn-sm remove-row">
        Xóa
      </button>
    </div>

    <textarea
      class="mini-input"
      data-intro-question
      rows="2"
      placeholder="Nhập câu hỏi đầu bài..."
    >${esc(value)}</textarea>
  `;

  wrap.querySelector('.remove-row').onclick = () => {wrap.remove();refreshIntroQuestionLabels();};
  wrap.querySelector('.move-up').onclick=()=>{if(wrap.previousElementSibling)container.insertBefore(wrap,wrap.previousElementSibling);refreshIntroQuestionLabels();};
  wrap.querySelector('.move-down').onclick=()=>{if(wrap.nextElementSibling)container.insertBefore(wrap.nextElementSibling,wrap);refreshIntroQuestionLabels();};

  container.appendChild(wrap);
  refreshIntroQuestionLabels();
}

function refreshIntroQuestionLabels(){
  document.querySelectorAll('#introQuestionEditor .intro-question-row').forEach((row,index)=>{
    const label=row.querySelector('.repeater-head strong');
    if(label)label.textContent=`Câu hỏi đầu bài #${index+1}`;
  });
}

function getIntroQuestions() {

  return [...document.querySelectorAll('[data-intro-question]')]
    .map(field => field.value.trim())
    .filter(Boolean);

}

// =====================================================
// TỔNG QUAN / TIẾN ĐỘ / KẾT QUẢ NÓI
// =====================================================
async function loadOverview() {

  const result = await API.get('/api/admin/overview');

  $('#adminStats').innerHTML = [
    [String(result.students), 'Học viên'],
    [String(result.lessons), 'Nội dung học tập'],
    [String(result.speakingTasks), 'Đề luyện nói'],
    [result.averageScore + '/100', 'Điểm trung bình']
  ].map(item => `
    <div class="admin-stat">
      <strong>${esc(item[0])}</strong>
      <span>${esc(item[1])}</span>
    </div>
  `).join('');
}

async function loadStudentProgress() {

  try {

    const result = await API.get('/api/admin/student-progress');

    $('#studentProgressTable').innerHTML =
      result.students.map(student => `
        <tr>
          <td><strong>${esc(student.username)}</strong></td>
          <td>${student.completed}</td>
          <td>${student.totalTouched}</td>
          <td>
            ${student.averageScore == null
              ? '—'
              : student.averageScore + '/100'}
          </td>
          <td>
            ${student.lastActive
              ? new Date(student.lastActive).toLocaleString('vi-VN')
              : 'Chưa hoạt động'}
          </td>
        </tr>
      `).join('') ||
      '<tr><td colspan="5">Chưa có học viên.</td></tr>';

  } catch (error) {
    toast(error.message, 'error');
  }
}

async function loadSpeakingResults() {

  try {

    const result = await API.get('/api/admin/speaking-results');

    $('#speakingResultsTable').innerHTML =
      result.results.map(item => `
        <tr>
          <td><strong>${esc(item.username)}</strong></td>
          <td>HSK ${item.level}</td>
          <td>
            <strong>
              ${item.overall == null
                ? '—'
                : Math.round(item.overall) + '/100'}
            </strong>
          </td>
          <td>${new Date(item.createdAt).toLocaleString('vi-VN')}</td>
          <td>${esc(item.summary || '—')}</td>
        </tr>
      `).join('') ||
      '<tr><td colspan="5">Chưa có báo cáo chấm nói.</td></tr>';

  } catch (error) {
    toast(error.message, 'error');
  }
}

// =====================================================
// QUẢN LÝ TÀI KHOẢN
// =====================================================
async function loadUsers() {

  const result = await API.get('/api/admin/users');

  $('#usersTable').innerHTML = result.users.map(user => {

    const access = Array.isArray(user.access) ? user.access : [];

    const rights = user.role === 'admin'
      ? '<span class="pill pill-green">Toàn quyền</span>'
      : `<div class="acc-chips">
          ${[3, 4, 5, 6].map(level => {

            const enabled = access.includes(`hsk${level}`);

            return `
              <button type="button"
                class="acc-chip ${enabled ? 'on' : 'off'}"
                data-access-user="${esc(user.id)}"
                data-access="hsk${level}"
                data-level="${level}"
                aria-pressed="${enabled}">
                ${enabled ? '' : I('lock')}HSK ${level}
              </button>
            `;

          }).join('')}
        </div>`;

    return `
      <tr>
        <td><strong>${esc(user.username)}</strong></td>

        <td>
          <span class="pill ${user.role === 'admin'
            ? 'pill-orange'
            : 'pill-green'}">
            ${user.role === 'admin' ? 'Quản trị' : 'Học viên'}
          </span>
        </td>

        <td>${new Date(user.createdAt).toLocaleDateString('vi-VN')}</td>

        <td>${rights}</td>

        <td>
          ${user.role === 'student'
            ? `<button class="btn btn-danger btn-sm"
                data-delete-user="${esc(user.id)}">
                ${I('trash')}
              </button>`
            : '—'}
        </td>
      </tr>
    `;

  }).join('') || '<tr><td colspan="5">Chưa có tài khoản.</td></tr>';

  // Xóa tài khoản
  $('#usersTable').querySelectorAll('[data-delete-user]')
    .forEach(button => {

      button.onclick = async () => {

        if (!confirm(
          'Xóa tài khoản này? Tiến độ học tập của tài khoản cũng sẽ bị xóa.'
        )) return;

        try {
          await API.del('/api/admin/users/' + button.dataset.deleteUser);

          toast('Đã xóa tài khoản.');

          await loadUsers();

        } catch (error) {
          toast(error.message, 'error');
        }
      };
    });

  // Bật / khóa quyền truy cập HSK
  $('#usersTable').querySelectorAll('[data-access-user]')
    .forEach(button => {

      button.onclick = async () => {

        const row = button.closest('tr');

        const userId = button.dataset.accessUser;
        const course = button.dataset.access;
        const level = button.dataset.level;

        const chips = [
          ...row.querySelectorAll(
            `[data-access-user="${CSS.escape(userId)}"]`
          )
        ];

        const current = chips
          .filter(chip => chip.classList.contains('on'))
          .map(chip => chip.dataset.access);

        const wasEnabled = current.includes(course);

        const next = wasEnabled
          ? current.filter(item => item !== course)
          : [...current, course];

        const updateButtons = accessList => {

          chips.forEach(chip => {

            const enabled = accessList.includes(chip.dataset.access);

            chip.classList.toggle('on', enabled);
            chip.classList.toggle('off', !enabled);

            chip.setAttribute('aria-pressed', String(enabled));

            chip.innerHTML =
              `${enabled ? '' : I('lock')}HSK ${chip.dataset.level}`;

          });
        };

        updateButtons(next);

        try {

          await API.put(
            '/api/admin/users/' + userId + '/access',
            { access: next }
          );

          toast(
            wasEnabled
              ? `Đã khóa HSK ${level}`
              : `Đã mở HSK ${level}`
          );

        } catch (error) {

          updateButtons(current);

          toast(error.message, 'error');
        }
      };
    });
}

async function createAccount(event) {

  event.preventDefault();

  const form = event.currentTarget;

  const username = form.elements.username.value.trim();
  const password = form.elements.password.value;

  const access = [
    ...form.querySelectorAll('input[name="access"]:checked')
  ].map(input => input.value);

  try {

    const result = await API.post('/api/admin/users', {
      username,
      password,
      access
    });

    toast(`Đã tạo tài khoản ${result.user.username}.`);

    form.reset();

    form.querySelectorAll('input[name="access"]').forEach(input => {
      input.checked = input.value === 'hsk3';
    });

    await loadUsers();

  } catch (error) {
    toast(error.message, 'error');
  }
}

// =====================================================
// TẢI DỮ LIỆU / VẼ BẢNG
// =====================================================
async function loadData() {

  data = await API.get('/api/data');

  await renderTables();
  await loadOverview();
}

async function renderTables() {

  if (!data) {
    data = await API.get('/api/data');
  }

  const lessons = data.lessons || [];
  const tasks = data.hskkTasks || [];

  $('#lessonsTable').innerHTML = lessons.map(lesson => `
    <tr>
      <td>
        <strong>${esc((lesson.courseId || '').toUpperCase())}</strong>
      </td>

      <td>
        <span class="pill ${lesson.bookType === 'workbook'
          ? 'pill-orange'
          : ''}">
          ${lesson.bookType === 'workbook'
            ? 'Sách bài tập'
            : 'Giáo trình'}
        </span>
      </td>

      <td>
        <strong>${esc(lesson.unitTitle || '')}</strong><br>
        ${esc(lesson.title || '')}
      </td>

      <td>
        ${(lesson.vocabulary || []).length} từ ·
        ${(lesson.quiz || []).length} câu
      </td>

      <td>
        <div style="display:flex;gap:6px">
          <button class="btn btn-light btn-sm"
            data-edit-lesson="${esc(lesson.id)}">
            ${I('pencil')}
          </button>

          <button class="btn btn-danger btn-sm"
            data-del-lesson="${esc(lesson.id)}">
            ${I('trash')}
          </button>
        </div>
      </td>
    </tr>
  `).join('') ||
  '<tr><td colspan="5">Chưa có nội dung nào.</td></tr>';

  $('#tasksTable').innerHTML = tasks.map(task => `
    <tr>
      <td><strong>HSK ${task.level}</strong></td>
      <td>${esc(taskTypes[task.type] || task.type)}</td>
      <td><strong>${esc(task.title)}</strong></td>

      <td>
        ${Number(task.prepSec || 0)}s /
        ${Number(task.answerSec || 0)}s
      </td>

      <td>
        <div style="display:flex;gap:6px">

          <button class="btn btn-light btn-sm"
            data-edit-task="${esc(task.id)}">
            ${I('pencil')}
          </button>

          <button class="btn btn-danger btn-sm"
            data-del-task="${esc(task.id)}">
            ${I('trash')}
          </button>

        </div>
      </td>
    </tr>
  `).join('') ||
  '<tr><td colspan="5">Chưa có đề HSKK.</td></tr>';

  $('#lessonsTable').querySelectorAll('[data-edit-lesson]')
    .forEach(button => {
      button.onclick = () => editLesson(button.dataset.editLesson);
    });

  $('#lessonsTable').querySelectorAll('[data-del-lesson]')
    .forEach(button => {
      button.onclick = () => deleteLesson(button.dataset.delLesson);
    });

  $('#tasksTable').querySelectorAll('[data-edit-task]')
    .forEach(button => {
      button.onclick = () => editTask(button.dataset.editTask);
    });

  $('#tasksTable').querySelectorAll('[data-del-task]')
    .forEach(button => {
      button.onclick = () => deleteTask(button.dataset.delTask);
    });
}

// =====================================================
// TỪ VỰNG
// =====================================================
function addVocabRow(v = {}) {

  const container = $('#vocabEditor');

  if (!container) return;

  const wrap = document.createElement('div');

  wrap.className = 'repeater vocab-row';

  wrap.innerHTML = `
    <div class="repeater-head">

      <strong>Từ vựng #${container.children.length + 1}</strong>

      <button type="button"
        class="btn btn-danger btn-sm remove-row">
        ${I('trash')}
      </button>

    </div>

    <div class="repeater-grid">

      <input class="mini-input"
        data-key="hanzi"
        placeholder="词语 / chữ Hán"
        value="${esc(v.hanzi || '')}">

      <input class="mini-input"
        data-key="pinyin"
        placeholder="Pinyin"
        value="${esc(v.pinyin || '')}">

      <input class="mini-input"
        data-key="meaning"
        placeholder="Nghĩa tiếng Việt"
        value="${esc(v.meaning || '')}">

      <input class="mini-input"
        data-key="example"
        placeholder="Ví dụ tiếng Trung"
        value="${esc(v.example || '')}">

    </div>
  `;

  wrap.querySelector('.remove-row').onclick = () => wrap.remove();

  container.appendChild(wrap);
}

// =====================================================
// CÂU HỎI TRẮC NGHIỆM
// =====================================================
function addQuizRow(question = {}) {

  const container = $('#quizEditor');

  if (!container) return;

  const index = container.children.length;

  const wrap = document.createElement('div');

  wrap.className = 'repeater quiz-row';

  wrap.innerHTML = `
    <div class="repeater-head">

      <strong>Câu hỏi #${index + 1}</strong>

      <button type="button"
        class="btn btn-danger btn-sm remove-row">
        ${I('trash')}
      </button>

    </div>

    <div class="field">

      <label>Nội dung câu hỏi</label>

      <textarea
        class="mini-input"
        data-key="question"
        rows="2"
        placeholder="Nhập câu hỏi"
      >${esc(question.question || '')}</textarea>

    </div>

    <div class="repeater-grid">

      ${[0, 1, 2, 3].map(index => `
        <input
          class="mini-input"
          data-option="${index}"
          placeholder="Đáp án ${String.fromCharCode(65 + index)}"
          value="${esc(question.options?.[index] || '')}">
      `).join('')}

      <div class="field">

        <label>Đáp án đúng</label>

        <select class="mini-input" data-key="answer">

          ${[0, 1, 2, 3].map(index => `
            <option value="${index}"
              ${Number(question.answer) === index ? 'selected' : ''}>
              ${String.fromCharCode(65 + index)}
            </option>
          `).join('')}

        </select>

      </div>

      <div class="field">

        <label>Giải thích</label>

        <input
          class="mini-input"
          data-key="explanation"
          value="${esc(question.explanation || '')}"
          placeholder="Giải thích đáp án">

      </div>

    </div>
  `;

  wrap.querySelector('.remove-row').onclick = () => wrap.remove();

  container.appendChild(wrap);
}

function getVocab() {

  return [...document.querySelectorAll('.vocab-row')]
    .map(row => Object.fromEntries(
      [...row.querySelectorAll('[data-key]')]
        .map(field => [
          field.dataset.key,
          field.value.trim()
        ])
    ))
    .filter(item => item.hanzi || item.meaning);
}

function getQuiz() {

  return [...document.querySelectorAll('.quiz-row')]
    .map(row => ({

      question:
        row.querySelector('[data-key="question"]').value.trim(),

      options: [
        ...row.querySelectorAll('[data-option]')
      ].map(field => field.value.trim()),

      answer: Number(
        row.querySelector('[data-key="answer"]').value
      ),

      explanation:
        row.querySelector('[data-key="explanation"]').value.trim()

    }))
    .filter(item => item.question);
}

// =====================================================
// TẠO / CẬP NHẬT / CHỈNH SỬA BÀI HỌC
// =====================================================
function resetLessonForm() {

  const form = $('#lessonForm');

  form.reset();

  $('#lessonId').value = '';

  const editor = $('#lessonContentEditor');

  if (editor) {
    editor.innerHTML = '';
  }

  const contentValue = $('#lessonContentValue');

  if (contentValue) {
    contentValue.value = '';
  }

  const introContainer = $('#introQuestionEditor');

  if (introContainer) {
    introContainer.innerHTML = '';
    addIntroQuestion();
  }

  $('#vocabEditor').innerHTML = '';
  $('#quizEditor').innerHTML = '';

  addVocabRow();
  addQuizRow();

  $('#lessonFormTitle').textContent = 'Tạo nội dung học tập';

  $('#lessonAudioFile').value = '';
  $('#lessonImageFile').value = '';
}

// =====================================================
// LƯU BÀI HỌC
// =====================================================
async function saveLesson(event) {

  event.preventDefault();

  syncLessonContent();

  const id = $('#lessonId').value;

  const form = event.currentTarget;

  const body = Object.fromEntries(
    new FormData(form)
  );

  delete body.id;

  const editor = $('#lessonContentEditor');

  const contentField =
    $('#lessonContentValue') || $('[name="content"]');

  if (editor) {
    body.content = sanitizeRichHTML(editor.innerHTML);
  } else if (contentField) {
    body.content = contentField.value;
  }

  body.introQuestions = getIntroQuestions();

  body.vocabulary = getVocab();

  body.quiz = getQuiz();

  try {

    if (id) {

      await API.put(
        '/api/admin/lessons/' + id,
        body
      );

      toast('Đã cập nhật bài học.');

    } else {

      await API.post(
        '/api/admin/lessons',
        body
      );

      toast('Đã thêm bài học vào kho.');
    }

    resetLessonForm();

    await loadData();

  } catch (error) {

    toast(error.message, 'error');

  }
}

// =====================================================
// CHỈNH SỬA BÀI HỌC
// =====================================================
function editLesson(id) {

  const lesson = (data?.lessons || [])
    .find(item => item.id === id);

  if (!lesson) return;

  showTab('content');

  $('#lessonId').value = lesson.id;

  [
    'courseId',
    'bookType',
    'unitTitle',
    'sectionTitle',
    'title',
    'subtitle',
    'pinyin',
    'translation',
    'audioUrl',
    'imageUrl'
  ].forEach(key => {

    const field = $(`[name="${key}"]`);

    if (field) {
      field.value = lesson[key] ?? '';
    }

  });

  const editor = $('#lessonContentEditor');

  const contentField =
    $('#lessonContentValue') || $('[name="content"]');

  if (editor) {

    editor.innerHTML = toEditorHTML(
      lesson.content || ''
    );

    syncLessonContent();

  } else if (contentField) {

    contentField.value = lesson.content || '';

  }

  const introContainer = $('#introQuestionEditor');

  if (introContainer) {

    introContainer.innerHTML = '';

    const questions = Array.isArray(lesson.introQuestions)
      ? lesson.introQuestions
      : [];

    questions.forEach(question => addIntroQuestion(question));

    if (!questions.length) {
      addIntroQuestion();
    }
  }

  $('#vocabEditor').innerHTML = '';
  $('#quizEditor').innerHTML = '';

  (lesson.vocabulary || []).forEach(item => addVocabRow(item));
  (lesson.quiz || []).forEach(item => addQuizRow(item));

  if (!(lesson.vocabulary || []).length) addVocabRow();
  if (!(lesson.quiz || []).length) addQuizRow();

  $('#lessonFormTitle').textContent = 'Chỉnh sửa nội dung học tập';

  $('#lessonForm').scrollIntoView({
    behavior: 'smooth'
  });
}

async function deleteLesson(id) {

  if (!confirm('Xóa bài học này khỏi kho nội dung?')) return;

  try {

    await API.del('/api/admin/lessons/' + id);

    toast('Đã xóa nội dung.');

    await loadData();

  } catch (error) {
    toast(error.message, 'error');
  }
}

// =====================================================
// UPLOAD AUDIO / HÌNH ẢNH
// =====================================================
function bindUpload(fileSelector, urlSelector, bucket) {

  const fileInput = $(fileSelector);
  const urlInput = $(urlSelector);

  if (!fileInput || !urlInput) return;

  fileInput.addEventListener('change', async event => {

    const file = event.target.files[0];

    if (!file) return;

    const form = new FormData();

    form.append('file', file);
    form.append('bucket', bucket);

    toast('Đang tải...');

    try {

      const result = await API.post(
        '/api/admin/upload',
        form
      );

      urlInput.value = result.url;

      toast('Đã tải lên.');

    } catch (error) {

      toast(error.message, 'error');

      event.target.value = '';
    }
  });
}

// =====================================================
// QUẢN LÝ ĐỀ HSKK
// =====================================================
function resetTaskForm() {

  $('#hskkForm').reset();

  $('#taskId').value = '';

  $('#taskAudioFile').value = '';
  $('#taskImageFile').value = '';

  $('#taskFormTitle').textContent = 'Thêm đề luyện nói HSKK';
}

async function saveTask(event) {

  event.preventDefault();

  const id = $('#taskId').value;

  const body = Object.fromEntries(
    new FormData(event.currentTarget)
  );

  delete body.id;

  body.level = Number(body.level);
  body.prepSec = Number(body.prepSec);
  body.answerSec = Number(body.answerSec);

  try {

    if (id) {

      await API.put(
        '/api/admin/hskk/' + id,
        body
      );

    } else {

      await API.post(
        '/api/admin/hskk',
        body
      );

    }

    toast(
      id
        ? 'Đã cập nhật đề nói.'
        : 'Đã thêm đề vào ngân hàng HSKK.'
    );

    resetTaskForm();

    await loadData();

  } catch (error) {

    toast(error.message, 'error');

  }
}

function editTask(id) {

  const task = (data?.hskkTasks || [])
    .find(item => item.id === id);

  if (!task) return;

  showTab('hskk');

  $('#taskId').value = task.id;

  [
    'level',
    'type',
    'title',
    'prepSec',
    'answerSec',
    'audioUrl',
    'imageUrl',
    'prompt',
    'referenceText',
    'rubric'
  ].forEach(key => {

    const field = $(`[name="${key}"]`);

    if (field) {
      field.value = task[key] ?? '';
    }

  });

  $('#taskFormTitle').textContent = 'Chỉnh sửa đề luyện nói';

  $('#hskkForm').scrollIntoView({
    behavior: 'smooth'
  });
}

async function deleteTask(id) {

  if (!confirm('Xóa đề luyện nói này?')) return;

  try {

    await API.del('/api/admin/hskk/' + id);

    toast('Đã xóa đề.');

    await loadData();

  } catch (error) {
    toast(error.message, 'error');
  }
}

// =====================================================
// KHỞI CHẠY
// =====================================================
init();
