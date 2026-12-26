const $ = (s) => document.querySelector(s);
const T = (k, v) => RTH.t(k, v);
const audio = $('#lessonAudio');
let data, user, currentLesson, currentBook = 'textbook', quizSubmitted = false;
let annotations = [], pendingSelection = null, speaking = null;

async function init() {
  try {
    user = await currentUser();
    if (!user) { $('#loginScreen').classList.remove('hidden'); $('#appShell').classList.add('hidden'); return; }
    if (user.role === 'admin') { location.href = '/admin.html'; return; }
    RTH.showApp();
    $('#usernameLabel').textContent = user.username;
    $('#avatar').textContent = initials(user.username);
    $('#logoutBtn').addEventListener('click', logout);
    $('#backBtn').addEventListener('click', () => { history.length > 1 ? history.back() : (location.href = '/'); });

    data = await API.get('/api/data');
    RTH.dict.setLessons(data.lessons);
    const id = new URLSearchParams(location.search).get('id');
    currentLesson = id ? data.lessons.find(l => l.id === id) : data.lessons[0];
    if (!currentLesson) {
      $('#lessonContent').innerHTML = `<div class="empty">${I('book')}<span>${id ? T('learn.noLesson') : T('learn.noLessons')}</span></div>`;
      $('#lessonTitle').textContent = id ? T('learn.noLesson') : T('learn.noLessons');
      $('#dock').classList.add('hidden');
      return;
    }
    currentBook = currentLesson.bookType || 'textbook';
    await renderLesson();
    setupAudio();
    setupAnnotations();
    setupControls();
    $('#textbookBtn').addEventListener('click', () => switchBook('textbook'));
    $('#workbookBtn').addEventListener('click', () => switchBook('workbook'));
    $('#vocabSearch').addEventListener('input', renderVocab);
    $('#completeBtn').addEventListener('click', completeLesson);
    RTH.onLang(async () => { if (currentLesson) { await renderLesson(); setupAudioLabels(); setupControlLabels(); } });
  } catch (e) {
    toast(e.message, 'error');
    $('#loginScreen').classList.remove('hidden');
    $('#appShell').classList.add('hidden');
  }
}

async function switchBook(type) {
  const candidate = data.lessons.find(l => l.courseId === currentLesson.courseId && l.unitTitle === currentLesson.unitTitle && l.bookType === type);
  if (!candidate) { toast(type === 'workbook' ? T('learn.noWorkbook') : T('learn.noTextbook'), 'error'); return; }
  currentLesson = candidate; currentBook = type; quizSubmitted = false;
  await renderLesson();
  setupAudio();
}

async function renderLesson() {
  const l = currentLesson;
  const isWorkbook = l.bookType === 'workbook';
  document.title = `${l.title} · ROAD TO HSK 9`;
  $('#courseCrumb').textContent = `${(l.courseId || '').toUpperCase()} · ${isWorkbook ? T('learn.workbookBadge') : T('learn.textbookBadge')}`;
  $('#lessonTitle').textContent = l.title;
  $('#textbookBtn').classList.toggle('on', !isWorkbook);
  $('#workbookBtn').classList.toggle('on', isWorkbook);
  const badge = isWorkbook ? `<span class="workbook-badge">${T('learn.workbookBadge')}</span>` : '';
  const image = l.imageUrl ? `<img class="task-media" src="${esc(l.imageUrl)}" alt="">` : '';
  const intro = Array.isArray(l.introQuestions) ? l.introQuestions.filter(Boolean) : [];
  $('#lessonContent').innerHTML =
    `<header class="lesson-head">${badge}<div class="eyebrow">${esc(l.unitTitle || '')}${l.sectionTitle ? ' · ' + esc(l.sectionTitle) : ''}</div>` +
    `<h2>${esc(l.title)}</h2>${l.subtitle ? `<p class="sub">${esc(l.subtitle)}</p>` : ''}</header>` +
    image +
    (intro.length ? `<section class="intro-questions"><h3>${T('learn.intro')}</h3><ol>${intro.map(q => `<li>${esc(q)}</li>`).join('')}</ol></section>` : '') +
    `<div class="lesson-copy">${sanitizeLessonHTML(l.content || T('learn.updating'))}</div>` +
    (l.pinyin ? `<div class="pinyin-text"><b>Pinyin</b>${esc(l.pinyin)}</div>` : '') +
    (l.translation ? `<div class="lesson-translation"><b>${T('learn.meaning')}</b>${esc(l.translation)}</div>` : '') +
    renderQuiz(l.quiz || []);
  const copy = $('#lessonContent .lesson-copy');
  if (copy) copy.dataset.originalHtml = copy.innerHTML;
  await loadAnnotations();
  $('#vocabCount').textContent = T('learn.vocabCount', { n: (l.vocabulary || []).length });
  renderVocab();
  const p = data.progress[l.id];
  setCompleteButton(p?.status === 'completed');
  $('#lessonContent').querySelectorAll('[data-quiz-submit]').forEach(b => b.addEventListener('click', submitQuiz));
  applyLessonFont();
}

function setCompleteButton(done) {
  $('#completeBtn').innerHTML = `${I('check')}<span>${done ? T('learn.completed') : T('learn.complete')}</span>`;
  $('#completeBtn').classList.toggle('btn-soft', done);
}

function sanitizeLessonHTML(value = '') {
  const allowed = new Set(['P', 'DIV', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'H2', 'H3', 'H4', 'BLOCKQUOTE']);
  const decoded = document.createElement('textarea');
  let html = String(value ?? '');
  for (let i = 0; i < 2 && /&(?:amp;)?lt;\/?(?:p|div|br|strong|b|em|i|u|ul|ol|li|h[2-4]|blockquote)\b/i.test(html); i++) { decoded.innerHTML = html; html = decoded.value; }
  if (!/<\/?(?:p|div|br|strong|b|em|i|u|ul|ol|li|h[2-4]|blockquote)(?:\s|>|\/)/i.test(html)) {
    html = html.replace(/\r\n?/g, '\n').split(/\n{2,}/).map(block => `<p>${esc(block).replace(/\n/g, '<br>') || '<br>'}</p>`).join('');
  }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const copy = node => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH'].includes(node.tagName)) return document.createDocumentFragment();
    const fragment = document.createDocumentFragment();
    if (!allowed.has(node.tagName)) { node.childNodes.forEach(child => fragment.append(copy(child))); return fragment; }
    const clean = document.createElement(node.tagName.toLowerCase());
    if (['P', 'DIV', 'H2', 'H3', 'H4', 'BLOCKQUOTE'].includes(node.tagName)) {
      const align = (node.style.textAlign || '').toLowerCase();
      if (['left', 'center', 'right', 'justify'].includes(align)) clean.style.textAlign = align;
    }
    node.childNodes.forEach(child => clean.append(copy(child)));
    fragment.append(clean);
    return fragment;
  };
  const output = document.createElement('div');
  parsed.body.childNodes.forEach(node => output.append(copy(node)));
  return output.innerHTML;
}

function renderVocab() {
  const filter = ($('#vocabSearch').value || '').trim().toLowerCase();
  const rows = (currentLesson.vocabulary || []).filter(v => `${v.hanzi} ${v.pinyin} ${v.meaning} ${v.example}`.toLowerCase().includes(filter));
  $('#vocabContent').innerHTML = rows.length
    ? `<div class="vocab-list">${rows.map((v, i) => `<article class="vocab-item rv in" style="--i:${i}" data-speak="${esc(v.hanzi)}" title="${T('dict.listen')}">
        <div class="top"><span class="hz">${esc(v.hanzi)}</span><span class="py">${esc(v.pinyin)}</span></div>
        <div class="mn">${esc(v.meaning)}</div>${v.example ? `<div class="ex">${esc(v.example)}</div>` : ''}</article>`).join('')}</div>`
    : `<div class="empty">${I('search')}<span>${T('learn.noVocab')}</span></div>`;
}

/* ---------- Ghi chú & tô sáng ---------- */
function setupAnnotations() {
  const toolbar = document.createElement('div');
  toolbar.className = 'annotation-toolbar hidden';
  toolbar.innerHTML = `<button type="button" data-annotation-highlight><span class="annotation-color-chip" aria-hidden="true"></span><span data-i18n="learn.highlight">Tô sáng</span></button><button type="button" data-annotation-note>${I('pencil')}<span data-i18n="learn.note">Ghi chú</span></button>`;
  document.body.append(toolbar);

  const popover = document.createElement('div');
  popover.className = 'annotation-popover hidden';
  popover.innerHTML = `<label for="annotationNoteText" data-i18n="learn.note">Ghi chú</label><textarea id="annotationNoteText" rows="4" maxlength="4000" data-i18n-ph="learn.notePh"></textarea><div><button type="button" data-note-cancel data-i18n="learn.cancel">Hủy</button><button type="button" data-note-save data-i18n="learn.save">Lưu</button></div>`;
  document.body.append(popover);

  const list = document.createElement('section');
  list.className = 'annotation-list';
  list.innerHTML = `<div class="side-head" style="margin:4px 0 0"><h3 data-i18n="learn.notes">Ghi chú & tô sáng</h3></div><div data-annotation-list></div>`;
  $('#vocabPane .side-body').append(list);
  RTH.applyStatic(toolbar); RTH.applyStatic(popover); RTH.applyStatic(list);
  renderAnnotations();

  const root = $('#lessonContent');
  const later = (target) => setTimeout(() => captureSelection(target.closest('.lesson-copy'), toolbar), 0);
  root.addEventListener('mouseup', e => { if (!e.target.closest('.annotation-toolbar,.annotation-popover')) later(e.target); });
  root.addEventListener('touchend', e => later(e.target), { passive: true });
  root.addEventListener('keyup', e => later(e.target));
  document.addEventListener('mousedown', e => {
    if (!e.target.closest('.annotation-toolbar,.annotation-popover,#lessonContent')) { toolbar.classList.add('hidden'); popover.classList.add('hidden'); pendingSelection = null; }
  });
  // Nhấp đúp chữ Hán để tra từ điển toàn cục
  root.addEventListener('dblclick', () => {
    const text = (window.getSelection()?.toString() || '').trim();
    if (/[\u4e00-\u9fff]/.test(text) && text.length <= 12) RTH.dict.open(text);
  });
  toolbar.querySelector('[data-annotation-highlight]').onclick = () => saveAnnotation('highlight');
  toolbar.querySelector('[data-annotation-note]').onclick = () => openNotePopover(popover);
  popover.querySelector('[data-note-cancel]').onclick = () => popover.classList.add('hidden');
  popover.querySelector('[data-note-save]').onclick = saveNote;
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-annotation-action]');
    if (!button) return;
    const annotation = annotations.find(item => item.id === button.dataset.annotationId);
    if (!annotation) return;
    if (button.dataset.annotationAction === 'edit') {
      pendingSelection = { ...annotation, start: annotation.start_offset, end: annotation.end_offset };
      openNotePopover(popover, annotation);
    } else {
      try {
        await API.del(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations/${encodeURIComponent(annotation.id)}`);
        annotations = annotations.filter(item => item.id !== annotation.id);
        renderAnnotations();
      } catch (error) { toast(error.message, 'error'); }
    }
  });
}

function captureSelection(root, toolbar) {
  if (!root) return toolbar.classList.add('hidden');
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.toString().trim()) return toolbar.classList.add('hidden');
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return toolbar.classList.add('hidden');
  const start = offsetForPoint(root, range.startContainer, range.startOffset);
  const end = offsetForPoint(root, range.endContainer, range.endOffset);
  if (start == null || end == null || end <= start) return toolbar.classList.add('hidden');
  const text = root.textContent || '';
  pendingSelection = { selected_text: text.slice(start, end), start, end, prefix_context: text.slice(Math.max(0, start - 48), start), suffix_context: text.slice(end, end + 48) };
  const rect = range.getBoundingClientRect();
  toolbar.style.left = `${Math.max(8, Math.min(window.innerWidth - toolbar.offsetWidth - 8, rect.left + rect.width / 2 - toolbar.offsetWidth / 2))}px`;
  toolbar.style.top = `${Math.max(8, rect.top - 52)}px`;
  toolbar.classList.remove('hidden');
}

function offsetForPoint(root, target, offset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0, node;
  while ((node = walker.nextNode())) {
    if (node === target) return total + Math.min(offset, node.nodeValue.length);
    total += node.nodeValue.length;
  }
  return null;
}

async function loadAnnotations() {
  annotations = [];
  if (!currentLesson) return;
  try {
    const result = await API.get(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations`);
    annotations = Array.isArray(result.annotations) ? result.annotations : [];
    renderAnnotations();
  } catch (error) { toast(error.message, 'error'); }
}

function resolveAnnotationRange(root, annotation) {
  const text = root.textContent || '';
  const selected = String(annotation.selected_text || '');
  if (!selected) return null;
  const start = Number(annotation.start_offset), end = Number(annotation.end_offset);
  if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start && text.slice(start, end) === selected) {
    const prefix = String(annotation.prefix_context || ''), suffix = String(annotation.suffix_context || '');
    const prefixMatches = !prefix || text.slice(Math.max(0, start - prefix.length), start) === prefix;
    const suffixMatches = !suffix || text.slice(end, end + suffix.length) === suffix;
    if (prefixMatches && suffixMatches) return { start, end };
  }
  const matches = [], contextMatches = [];
  let cursor = 0, index;
  while ((index = text.indexOf(selected, cursor)) !== -1) {
    const prefix = String(annotation.prefix_context || ''), suffix = String(annotation.suffix_context || '');
    matches.push(index);
    if (text.slice(Math.max(0, index - prefix.length), index) === prefix && text.slice(index + selected.length, index + selected.length + suffix.length) === suffix) contextMatches.push(index);
    cursor = index + 1;
  }
  const candidates = contextMatches.length ? contextMatches : matches;
  if (candidates.length !== 1) return null;
  return { start: candidates[0], end: candidates[0] + selected.length };
}

function wrapTextRange(root, start, end, annotationId) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let total = 0, node;
  while ((node = walker.nextNode())) {
    const nodeStart = total, nodeEnd = total + node.nodeValue.length; total = nodeEnd;
    if (nodeEnd > start && nodeStart < end && !node.parentElement.closest('mark')) nodes.push({ node, nodeStart, nodeEnd });
  }
  nodes.reverse().forEach(({ node: part, nodeStart, nodeEnd }) => {
    const from = Math.max(start, nodeStart) - nodeStart, to = Math.min(end, nodeEnd) - nodeStart;
    if (to <= from) return;
    if (to < part.length) part.splitText(to);
    const selected = from ? part.splitText(from) : part;
    const mark = document.createElement('mark');
    mark.className = 'annotation-highlight';
    mark.dataset.annotationId = annotationId;
    selected.parentNode.insertBefore(mark, selected);
    mark.append(selected);
  });
}

function renderAnnotations() {
  const root = $('#lessonContent .lesson-copy');
  if (!root) return;
  root.innerHTML = root.dataset.originalHtml || root.innerHTML;
  const highlights = annotations.filter(item => item.annotation_type === 'highlight')
    .map(item => ({ item, range: resolveAnnotationRange(root, item) })).filter(entry => entry.range)
    .sort((a, b) => b.range.start - a.range.start);
  highlights.forEach(({ item, range }) => wrapTextRange(root, range.start, range.end, item.id));
  const container = $('[data-annotation-list]');
  if (!container) return;
  container.innerHTML = annotations.length
    ? annotations.map(item => `<article class="item"><p>${esc(item.selected_text)}</p>${item.annotation_type === 'note' ? `<small>${esc(item.note_text || '')}</small>` : `<small>${T('learn.highlight')}</small>`}<div>${item.annotation_type === 'note' ? `<button type="button" data-annotation-action="edit" data-annotation-id="${esc(item.id)}">${T('learn.edit')}</button>` : ''}<button type="button" data-annotation-action="delete" data-annotation-id="${esc(item.id)}">${T('learn.delete')}</button></div></article>`).join('')
    : `<p class="muted" style="font-size:13px">${T('learn.noNotes')}</p>`;
}

async function saveAnnotation(type, noteText = '') {
  if (!pendingSelection) return;
  const payload = { annotation_type: type, selected_text: pendingSelection.selected_text, start_offset: pendingSelection.start, end_offset: pendingSelection.end, prefix_context: pendingSelection.prefix_context, suffix_context: pendingSelection.suffix_context, note_text: noteText, color: '#EFFF00' };
  try {
    const result = await API.post(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations`, payload);
    annotations.push(result.annotation);
    renderAnnotations();
    document.querySelector('.annotation-toolbar')?.classList.add('hidden');
    document.querySelector('.annotation-popover')?.classList.add('hidden');
    pendingSelection = null;
  } catch (error) { toast(error.message, 'error'); }
}

function openNotePopover(popover, annotation = null) {
  if (!pendingSelection) return;
  const sel = window.getSelection();
  const rect = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  popover.style.left = rect ? `${Math.max(8, Math.min(window.innerWidth - 310, rect.left))}px` : `${Math.max(8, window.innerWidth / 2 - 150)}px`;
  popover.style.top = rect ? `${Math.min(window.innerHeight - 200, rect.bottom + 8)}px` : `${Math.max(8, window.innerHeight / 2 - 90)}px`;
  popover.querySelector('textarea').value = annotation?.note_text || '';
  popover.dataset.annotationId = annotation?.id || '';
  popover.classList.remove('hidden');
  popover.querySelector('textarea').focus();
}

async function saveNote() {
  if (!pendingSelection) return;
  const popover = document.querySelector('.annotation-popover');
  const noteText = popover.querySelector('textarea').value.trim();
  if (!noteText) { toast(T('learn.noteEmpty'), 'error'); return; }
  const id = popover.dataset.annotationId;
  if (!id) return saveAnnotation('note', noteText);
  try {
    const result = await API.put(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations/${encodeURIComponent(id)}`, { note_text: noteText });
    annotations = annotations.map(item => item.id === id ? result.annotation : item);
    renderAnnotations();
    popover.classList.add('hidden');
    pendingSelection = null;
  } catch (error) { toast(error.message, 'error'); }
}

/* ---------- Kiểm tra nhanh ---------- */
function renderQuiz(questions) {
  if (!questions.length) return `<div class="empty">${I('pencil')}<span>${T('learn.noQuiz')}</span></div>`;
  return `<section class="quiz"><div class="sec-head"><h2 style="font-size:19px">${T('learn.quiz')}</h2><span class="chip">${T('learn.quizCount', { n: questions.length })}</span></div>
    <form id="quizForm">${questions.map((q, i) => `<div class="quiz-card rv in" data-q="${i}"><strong>${i + 1}. ${esc(q.question)}</strong>${(q.options || []).map((op, j) =>
      `<label class="quiz-option"><input type="radio" name="q${i}" value="${j}"><span>${String.fromCharCode(65 + j)}. ${esc(op)}</span></label>`).join('')}<div class="quiz-feedback hidden" id="feedback-${i}"></div></div>`).join('')}
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button type="button" class="btn" data-quiz-submit>${T('learn.submit')}</button><span id="quizScore" class="quiz-result"></span></div></form></section>`;
}

async function submitQuiz() {
  if (quizSubmitted) return;
  const questions = currentLesson.quiz || [];
  const answers = questions.map((_, index) => ({ selected: Number(document.querySelector(`input[name="q${index}"]:checked`)?.value ?? -1) }));
  try {
    const result = await API.post('/api/progress', { lessonId: currentLesson.id, status: 'in-progress', answers });
    const graded = result.quizResult;
    if (!graded) throw new Error('Không nhận được kết quả chấm bài.');
    graded.answers.forEach((answer, index) => {
      const correct = answer.selected === answer.correct;
      const box = $(`#feedback-${index}`);
      box.classList.remove('hidden');
      box.classList.add(correct ? 'good' : 'bad');
      box.textContent = `${correct ? T('learn.correct') : T('learn.wrong')} ${answer.explanation || ''}`;
    });
    $('#quizScore').textContent = `${T('learn.score')}: ${graded.correctCount}/${graded.totalCount} · ${graded.score}/100`;
    data.progress[currentLesson.id] = { ...(data.progress[currentLesson.id] || {}), ...result.progress };
    quizSubmitted = true;
    toast(T('learn.scoreSaved'));
    const pct = graded.score;
    RTH.celebrate({
      eyebrow: 'Hoàn thành kiểm tra nhanh',
      title: pct >= 80 ? 'Làm rất tốt!' : 'Bạn đã làm xong bài kiểm tra',
      message: pct >= 80 ? 'Bạn nắm vững nội dung bài này.' : 'Xem lại phần giải thích ở các câu sai, rồi thử lại sau.',
      stats: [['Điểm', `${pct}/100`], ['Đúng', `${graded.correctCount}/${graded.totalCount}`]],
      actions: [{ label: 'Tiếp tục' }]
    });
  } catch (error) { toast(error.message, 'error'); }
}

async function completeLesson() {
  try {
    await API.post('/api/progress', { lessonId: currentLesson.id, status: 'completed' });
    data.progress[currentLesson.id] = { ...(data.progress[currentLesson.id] || {}), status: 'completed' };
    setCompleteButton(true);
    toast(T('learn.completedToast'));
    const sameCourse = data.lessons.filter(l => l.courseId === currentLesson.courseId && l.bookType === currentLesson.bookType);
    const idx = sameCourse.findIndex(l => l.id === currentLesson.id);
    const next = sameCourse[idx + 1];
    const done = Object.values(data.progress).filter(p => p.status === 'completed').length;
    RTH.celebrate({
      eyebrow: 'Hoàn thành bài học',
      title: 'Chúc mừng bạn đã hoàn thành bài học!',
      message: currentLesson.title,
      stats: [['Bài đã xong', `${done}`], ['Bài trong cấp', `${sameCourse.length}`]],
      actions: next
        ? [{ label: 'Bài tiếp theo', href: `/learn.html?id=${encodeURIComponent(next.id)}` }, { label: 'Để sau' }]
        : [{ label: 'Về trang chủ', href: '/' }]
    });
  } catch (e) { toast(e.message, 'error'); }
}

/* ---------- Âm thanh (thanh tác vụ) ---------- */
function setupAudio() {
  audio.pause(); audio.removeAttribute('src'); audio.load();
  if (currentLesson.audioUrl) audio.src = currentLesson.audioUrl;
  audio.playbackRate = Number($('#speedSelect').value);
  $('#audioProgress').style.width = '0%';
  $('#audioTime').textContent = '00:00 / 00:00';
  setAudioState(false);
  setupAudioLabels();
}

function setupAudioLabels() {
  const l = currentLesson;
  if (!l) return;
  $('#audioTitle').textContent = l.bookType === 'workbook' ? T('learn.audioWorkbook') : T('learn.audioText');
  $('#audioStatus').textContent = l.audioUrl ? T('learn.audioFile') : T('learn.audioTts');
  $('#playBtn').title = $('#playBtn').title || T('learn.play');
  setAudioState(!audio.paused || !!speaking);
}

function setAudioState(on) {
  $('#dock').classList.toggle('playing', on);
  $('#playBtn').innerHTML = I(on ? 'pause' : 'play');
  $('#playBtn').title = on ? T('learn.pause') : T('learn.play');
  $('#playBtn').setAttribute('aria-label', $('#playBtn').title);
}

async function togglePlay() {
  if (currentLesson?.audioUrl) {
    if (audio.paused) {
      try { await audio.play(); setAudioState(true); }
      catch (e) { toast(T('learn.playError') + e.message, 'error'); }
    } else { audio.pause(); setAudioState(false); }
    return;
  }
  if (!('speechSynthesis' in window)) { toast(T('learn.ttsUnsupported'), 'error'); return; }
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); speaking = null; setAudioState(false); return; }
  const text = $('#lessonContent .lesson-copy')?.textContent || currentLesson.title;
  const u = RTH.speak(text, Number($('#speedSelect').value));
  if (!u) return;
  speaking = u;
  setAudioState(true);
  u.onend = u.onerror = () => { speaking = null; setAudioState(false); };
}

function setupControls() {
  const expandBtn = $('#expandBtn');
  const setExpand = active => {
    document.body.classList.toggle('expand-mode', active);
    expandBtn.innerHTML = I(active ? 'compress' : 'expand');
    expandBtn.setAttribute('aria-pressed', String(active));
    expandBtn.title = T(active ? 'learn.unfocus' : 'learn.focus');
    expandBtn.setAttribute('aria-label', expandBtn.title);
    try { localStorage.setItem('rth-expand', active ? '1' : '0'); } catch (e) {}
  };
  let stored0 = null; try { stored0 = localStorage.getItem('rth-expand'); } catch (e) {}
  setExpand(stored0 === '1');
  expandBtn.addEventListener('click', async () => {
    const active = !document.body.classList.contains('expand-mode');
    setExpand(active);
    if (active && document.documentElement.requestFullscreen && !document.fullscreenElement) { try { await document.documentElement.requestFullscreen(); } catch (_) {} }
    else if (!active && document.fullscreenElement) { try { await document.exitFullscreen(); } catch (_) {} }
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('expand-mode')) setExpand(false); });

  // Cỡ chữ bài đọc
  $('#fontRange').addEventListener('input', e => setFont(Number(e.target.value)));
  const widthRange = $('#widthRange');
  const setWidth = v => {
    document.documentElement.style.setProperty('--read-w', v + 'px');
    widthRange.value = v; $('#widthOut').textContent = v;
    try { localStorage.setItem('rth-width', String(v)); } catch (e) {}
  };
  let storedW = null; try { storedW = Number(localStorage.getItem('rth-width')); } catch (e) {}
  setWidth(storedW >= 560 && storedW <= 1100 ? storedW : 860);
  widthRange.addEventListener('input', e => setWidth(Number(e.target.value)));
  $('#vocabToggleBtn').addEventListener('click', () => $('#collapseVocabBtn').click());

  // Thu gọn từ vựng
  const workspace = $('#splitWorkspace'), collapseBtn = $('#collapseVocabBtn');
  const setCollapsed = collapsed => {
    workspace.classList.toggle('vocab-collapsed', collapsed);
    collapseBtn.innerHTML = I('x');
    collapseBtn.style.transform = '';
    collapseBtn.title = T(collapsed ? 'learn.expand' : 'learn.collapse');
    collapseBtn.setAttribute('aria-label', collapseBtn.title);
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    try { localStorage.setItem('rth-vocab-collapsed', collapsed ? '1' : '0'); } catch (e) {}
    $('#vocabToggleBtn')?.classList.toggle('on', !collapsed);
  };
  let stored1 = null; try { stored1 = localStorage.getItem('rth-vocab-collapsed'); } catch (e) {}
  setCollapsed(stored1 !== '0'); // ngăn từ vựng mặc định đóng
  collapseBtn.onclick = () => setCollapsed(!workspace.classList.contains('vocab-collapsed'));

  // Tab trên điện thoại
  document.querySelectorAll('#mobileTabs [data-tab]').forEach(btn => btn.addEventListener('click', () => {
    workspace.dataset.tab = btn.dataset.tab;
    document.querySelectorAll('#mobileTabs [data-tab]').forEach(b => b.classList.toggle('on', b === btn));
  }));

  // Thanh âm thanh
  $('#playBtn').addEventListener('click', togglePlay);
  $('#speedSelect').addEventListener('change', () => {
    audio.playbackRate = Number($('#speedSelect').value);
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); speaking = null; setAudioState(false); toast(T('learn.play')); }
  });
  $('#volumeRange').addEventListener('input', e => audio.volume = Number(e.target.value));
  audio.addEventListener('timeupdate', () => {
    const pct = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
    $('#audioProgress').style.width = pct + '%';
    $('#audioTime').textContent = `${formatDuration(audio.currentTime)} / ${formatDuration(audio.duration)}`;
  });
  audio.addEventListener('loadedmetadata', () => $('#audioTime').textContent = `00:00 / ${formatDuration(audio.duration)}`);
  audio.addEventListener('play', () => setAudioState(true));
  audio.addEventListener('pause', () => setAudioState(false));
  audio.addEventListener('ended', () => setAudioState(false));
  $('#audioTrack').addEventListener('click', e => {
    if (!currentLesson?.audioUrl || !audio.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * audio.duration;
  });

  // Phím tắt: F = tập trung, Space = phát/dừng, ←/→ = tua 5 giây
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable;
    if (typing || document.querySelector('.dict-overlay.open')) return;
    if (e.key.toLowerCase() === 'f' && !e.repeat) { e.preventDefault(); expandBtn.click(); }
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && currentLesson?.audioUrl && audio.duration) {
      e.preventDefault();
      audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
    }
  });
  setupControlLabels();
}

function setupControlLabels() {
  const expandBtn = $('#expandBtn');
  expandBtn.title = T(document.body.classList.contains('expand-mode') ? 'learn.unfocus' : 'learn.focus');
  expandBtn.setAttribute('aria-label', expandBtn.title);
  const collapseBtn = $('#collapseVocabBtn');
  const collapsed = $('#splitWorkspace').classList.contains('vocab-collapsed');
  collapseBtn.title = T(collapsed ? 'learn.expand' : 'learn.collapse');
  collapseBtn.setAttribute('aria-label', collapseBtn.title);
  $('#vocabCount').textContent = currentLesson ? T('learn.vocabCount', { n: (currentLesson.vocabulary || []).length }) : '';
  $('#lessonContent').title = T('learn.hint');
  if (currentLesson) setCompleteButton(data.progress[currentLesson.id]?.status === 'completed');
}

let lessonFontSize = 20;
function setFont(v) {
  lessonFontSize = Math.max(17, Math.min(26, v));
  $('#fontRange').value = lessonFontSize; $('#fontOut').textContent = lessonFontSize;
  try { localStorage.setItem('rth-font', String(lessonFontSize)); } catch (e) {}
  applyLessonFont();
}
function applyLessonFont() {
  let stored = null; try { stored = Number(localStorage.getItem('rth-font')); } catch (e) {}
  if (stored >= 17 && stored <= 26) lessonFontSize = stored;
  const copy = $('#lessonContent .lesson-copy');
  if (copy) copy.style.fontSize = `${lessonFontSize}px`;
  const fr = $('#fontRange'); if (fr) { fr.value = lessonFontSize; $('#fontOut').textContent = lessonFontSize; }
}


/* ---------- Trợ lý học: tra từ, hỏi AI, ghi chú, từ cần học ---------- */
let assistTab = 'dict';
let assistOpen = false;

function firstHanzi(text) {
  const m = String(text || '').match(/[\u4e00-\u9fff]+/);
  return m ? m[0].slice(0, 20) : '';
}

function setupAssistant() {
  const panel = $('#assistPanel');
  const btn = $('#assistBtn');
  const setOpen = (open) => {
    assistOpen = open;
    panel.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', String(open));
    btn.classList.toggle('on', open);
    if (open) renderAssistTab();
  };
  btn.addEventListener('click', () => setOpen(!assistOpen));
  $('#assistClose').addEventListener('click', () => setOpen(false));
  panel.querySelectorAll('[data-atab]').forEach(b => b.addEventListener('click', () => {
    assistTab = b.dataset.atab;
    panel.querySelectorAll('[data-atab]').forEach(x => x.classList.toggle('on', x === b));
    renderAssistTab();
  }));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && assistOpen && !document.querySelector('.dict-overlay.open')) setOpen(false);
  });
  // Ghi thời gian học mỗi phút khi tab đang mở
  setInterval(() => {
    if (document.hidden || !currentLesson) return;
    API.post('/api/study/time', { minutes: 1, lessonId: currentLesson.id }).catch(() => {});
  }, 60000);
}

function renderAssistTab() {
  if (assistTab === 'dict') return renderAssistDict();
  if (assistTab === 'note') return renderAssistNote();
  return renderAssistWords();
}

function selectedChinese() {
  const sel = (window.getSelection && window.getSelection().toString() || '').trim();
  return /[\u4e00-\u9fff]/.test(sel) && sel.length <= 40 ? sel : '';
}

function renderAssistDict(query) {
  const body = $('#assistBody');
  const initial = query != null ? query : (body.dataset.query || selectedChinese());
  body.dataset.query = initial;
  body.innerHTML = `
    <label class="input-wrap"><input class="input" id="assistQuery" type="search" autocomplete="off" placeholder="Nhập chữ Hán, pinyin hoặc nghĩa…" value="${esc(initial)}"></label>
    <div id="assistResults" class="list"></div>
    <div id="assistAi"></div>`;
  const input = $('#assistQuery');
  const run = () => {
    const q = input.value.trim();
    body.dataset.query = q;
    const hits = q ? RTH.dict.search(q).slice(0, 6) : [];
    $('#assistAi').innerHTML = '';
    $('#assistResults').innerHTML = hits.length
      ? hits.map((h, i) => `<div class="word-row">
          <span class="hz">${esc(h.hanzi)}</span><span class="mn">${esc(h.pinyin)} · ${esc(h.meaning)}</span>
          <button type="button" class="icon-btn sm" data-add-local="${i}" title="Học hôm nay">${I('plus')}</button>
          <button type="button" class="icon-btn sm" data-speak="${esc(h.hanzi)}" title="Nghe">${I('headphones')}</button></div>`).join('')
      : (q ? `<p class="muted hint">Không có trong các bài đã mở. Bấm “Hỏi AI” để tra.</p>` : '');
    $('#assistResults').dataset.hits = JSON.stringify(hits);
    if (firstHanzi(q)) $('#assistAi').innerHTML = `<div class="btn-row"><button type="button" class="btn btn-soft btn-sm" id="askAi">${I('sparkles')}Hỏi AI về “${esc(firstHanzi(q))}”</button></div>`;
  };
  input.addEventListener('input', run);
  body.addEventListener('click', async e => {
    const add = e.target.closest('[data-add-local]');
    if (add) {
      const h = JSON.parse($('#assistResults').dataset.hits || '[]')[Number(add.dataset.addLocal)];
      if (h) await addWord({ hanzi: h.hanzi, pinyin: h.pinyin, meaning: h.meaning, example: h.example });
    }
    if (e.target.closest('#askAi')) askAi(firstHanzi(input.value));
    if (e.target.closest('[data-add-ai]')) await addWord({ hanzi: e.target.closest('[data-add-ai]').dataset.hanzi, pinyin: e.target.closest('[data-add-ai]').dataset.py, meaning: e.target.closest('[data-add-ai]').dataset.mn, example: '' });
  });
  if (initial) run();
}

async function askAi(hanzi) {
  const box = $('#assistAi');
  box.innerHTML = `<div class="empty"><span class="loader"></span><span>AI đang tra “${esc(hanzi)}”…</span></div>`;
  try {
    const { word } = await API.post('/api/ai/word', { hanzi });
    const examples = (word.examples || []).map(x => `<div><div class="hz" style="font-size:16px">${esc(x.zh)}</div><div class="muted">${esc(x.pinyin || '')}</div><div>${esc(x.vi || '')}</div></div>`).join('');
    box.innerHTML = `<div class="ai-card">
      <div class="hz">${esc(word.hanzi || hanzi)}</div>
      <div><strong style="color:var(--brand)">${esc(word.pinyin || '')}</strong> · ${esc(word.partOfSpeech || '')}</div>
      <div><strong>Nghĩa:</strong> ${esc(word.meaningVi || '')}</div>
      ${examples ? `<div style="display:grid;gap:8px">${examples}</div>` : ''}
      ${word.usageNote ? `<div class="muted">${esc(word.usageNote)}</div>` : ''}
      <div class="btn-row"><button type="button" class="btn btn-sm" data-add-ai data-hanzi="${esc(word.hanzi || hanzi)}" data-py="${esc(word.pinyin || '')}" data-mn="${esc(word.meaningVi || '')}">${I('plus')}Học hôm nay</button></div>
    </div>`;
  } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

async function addWord(word) {
  try {
    const result = await API.post('/api/study/words', { ...word, lessonId: currentLesson && currentLesson.id });
    toast(result.existed ? 'Từ này đã có trong danh sách hôm nay.' : 'Đã thêm vào danh sách học hôm nay.');
  } catch (e) { toast(e.message, 'error'); }
}

function renderAssistNote() {
  const body = $('#assistBody');
  const sel = window.getSelection ? window.getSelection().toString().trim() : '';
  const quote = sel ? `“${sel.slice(0, 300)}”\n` : '';
  body.innerHTML = `
    <label class="field"><span class="muted" style="font-size:12.5px;font-weight:700">Ghi chú cho bài “${esc(currentLesson ? currentLesson.title : '')}”</span>
      <textarea id="noteText" class="typing" style="min-height:120px;font:500 14.5px/1.6 var(--sans)" maxlength="4000" placeholder="Viết ghi chú…">${esc(quote)}</textarea></label>
    <div class="btn-row"><button type="button" class="btn btn-sm" id="saveNote">Lưu ghi chú</button></div>
    <div id="noteList" class="list"></div>`;
  $('#saveNote').addEventListener('click', async () => {
    const text = $('#noteText').value.trim();
    if (!text) return toast(T('learn.noteEmpty'), 'error');
    try {
      await API.post('/api/study/notes', { body: text, lessonId: currentLesson && currentLesson.id });
      $('#noteText').value = '';
      toast('Đã lưu ghi chú.');
      loadNoteList();
    } catch (e) { toast(e.message, 'error'); }
  });
  loadNoteList();
}

async function loadNoteList() {
  const list = $('#noteList');
  if (!list) return;
  try {
    const { notes } = await API.get('/api/study/summary');
    const mine = notes.filter(n => !currentLesson || n.lessonId === currentLesson.id).slice(0, 8);
    list.innerHTML = mine.length ? mine.map(n => `<div class="note-row" data-note="${esc(n.id)}"><p>${esc(n.body)}</p><button type="button" class="icon-btn sm" data-note-del="${esc(n.id)}" title="Xóa">${I('trash')}</button></div>`).join('')
      : '<p class="muted hint">Chưa có ghi chú cho bài này.</p>';
    list.onclick = async e => {
      const b = e.target.closest('[data-note-del]');
      if (!b) return;
      try { await API.del(`/api/study/notes/${encodeURIComponent(b.dataset.noteDel)}`); loadNoteList(); }
      catch (err) { toast(err.message, 'error'); }
    };
  } catch (e) { list.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

async function renderAssistWords() {
  const body = $('#assistBody');
  body.innerHTML = '<div class="empty"><span class="loader"></span><span>Đang tải…</span></div>';
  try {
    const { words } = await API.get('/api/study/summary');
    body.innerHTML = `<p class="muted hint">${words.length} từ cần học. Đánh dấu ✓ khi đã thuộc.</p>
      <div class="list">${words.length ? words.map(w => `<div class="word-row ${w.status === 'mastered' ? 'done' : ''}" data-w="${esc(w.id)}">
        <span class="hz">${esc(w.hanzi)}</span><span class="mn">${esc(w.pinyin || '')} ${esc(w.meaning || '')}</span>
        <button type="button" class="icon-btn sm" data-w-toggle="${w.status === 'mastered' ? 'learning' : 'mastered'}" title="Đã thuộc">${I('check')}</button>
        <button type="button" class="icon-btn sm" data-w-del title="Xóa">${I('trash')}</button></div>`).join('') : '<p class="muted hint">Chưa có từ nào. Hãy tra từ và bấm “Học hôm nay”.</p>'}</div>
      <p><a class="btn btn-ghost btn-sm" href="/study.html">Mở chế độ học tập</a></p>`;
    body.onclick = async e => {
      const row = e.target.closest('[data-w]');
      if (!row) return;
      const id = encodeURIComponent(row.dataset.w);
      try {
        if (e.target.closest('[data-w-toggle]')) await API.put(`/api/study/words/${id}`, { status: e.target.closest('[data-w-toggle]').dataset.wToggle });
        else if (e.target.closest('[data-w-del]')) await API.del(`/api/study/words/${id}`);
        else return;
        renderAssistWords();
      } catch (err) { toast(err.message, 'error'); }
    };
  } catch (e) { body.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

setupAssistant();

init();
