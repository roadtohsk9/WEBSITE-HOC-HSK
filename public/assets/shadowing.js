const $ = (s) => document.querySelector(s);
const MAX_RECORD_MS = 20000;
let lessons = [];
let sentences = [];
let selected = null;   // { text, lessonId }
let recorder = null, chunks = [], stopTimer = null, stream = null;

async function init() {
  const me = await currentUser();
  if (!me) return (location.href = '/');
  if (me.role === 'admin') return (location.href = '/admin.html');
  $('#usernameLabel').textContent = me.username;
  $('#avatar').textContent = initials(me.username);
  $('#logoutBtn').addEventListener('click', logout);
  $('#courseSel').addEventListener('change', fillLessons);
  $('#lessonSel').addEventListener('change', loadSentences);
  $('#sentenceList').addEventListener('click', e => { const b = e.target.closest('[data-idx]'); if (b) pick(Number(b.dataset.idx)); });
  $('#listenBtn').addEventListener('click', () => { if (selected) RTH.speak(selected.text, 0.85); });
  $('#recBtn').addEventListener('click', toggleRecord);
  const data = await API.get('/api/data');
  lessons = data.lessons;
  const open = data.courses.filter(c => !c.locked);
  $('#courseSel').innerHTML = open.length ? open.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('') : '<option value="">Chưa mở cấp độ</option>';
  fillLessons();
  document.querySelectorAll('[data-ico]').forEach(el => { el.outerHTML = I(el.getAttribute('data-ico')); });
}

function fillLessons() {
  const course = $('#courseSel').value;
  const rows = lessons.filter(l => l.courseId === course && l.bookType === 'textbook');
  $('#lessonSel').innerHTML = rows.length ? rows.map(l => `<option value="${esc(l.id)}">${esc(l.title)}</option>`).join('') : '<option value="">Chưa có bài</option>';
  loadSentences();
}

// Tách câu tiếng Trung từ nội dung bài (bỏ thẻ HTML).
function splitSentences(html) {
  const text = String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[2-4]|blockquote)>/gi, '\n').replace(/<[^>]+>/g, '');
  const tmp = document.createElement('textarea'); tmp.innerHTML = text;
  return tmp.value.split(/[\n。！？!?]+/).map(s => s.trim()).filter(s => /[\u4e00-\u9fff]/.test(s) && s.length <= 120);
}

function loadSentences() {
  const lesson = lessons.find(l => l.id === $('#lessonSel').value);
  sentences = lesson ? splitSentences(lesson.content) : [];
  selected = null;
  $('#targetZh').textContent = 'Chọn một câu ở bên trái.';
  $('#sentenceList').innerHTML = sentences.length ? sentences.map((s, i) => `
    <button type="button" class="sentence-item" data-idx="${i}"><span class="n">${i + 1}</span><span class="zh">${esc(s)}</span></button>`).join('')
    : `<div class="empty">${I('book')}<span>Bài này chưa có câu tiếng Trung để luyện.</span></div>`;
}

function pick(index) {
  selected = { text: sentences[index], lessonId: $('#lessonSel').value };
  $('#targetZh').textContent = selected.text;
  document.querySelectorAll('.sentence-item').forEach(el => el.classList.toggle('on', Number(el.dataset.idx) === index));
  $('#feedback').innerHTML = '';
}

/* ---------- Ghi âm ---------- */
async function toggleRecord() {
  if (recorder && recorder.state === 'recording') return recorder.stop();
  if (!selected) return toast('Hãy chọn một câu trước.', 'error');
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('Trình duyệt không hỗ trợ ghi âm. Hãy dùng HTTPS hoặc localhost.', 'error');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch { return toast('Không mở được micro. Hãy cấp quyền micro cho trang.', 'error'); }
  chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  recorder.onstop = onRecordingDone;
  recorder.start();
  setRecording(true);
  stopTimer = setTimeout(() => { if (recorder && recorder.state === 'recording') recorder.stop(); }, MAX_RECORD_MS);
}

function setRecording(on) {
  $('#recBtn').classList.toggle('rec', on);
  $('#recBtn').innerHTML = I(on ? 'stop' : 'mic');
  $('#recStatus').textContent = on ? 'Đang ghi âm… nhấn lại để dừng.' : 'Đang gửi để AI chấm…';
  $('#listenBtn').disabled = on;
}

async function onRecordingDone() {
  clearTimeout(stopTimer);
  if (stream) stream.getTracks().forEach(t => t.stop());
  setRecording(false);
  const target = selected;
  const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
  $('#recBtn').disabled = true;
  $('#feedback').innerHTML = `<div class="empty"><span class="loader"></span><span>AI đang nghe và chấm bài…</span></div>`;
  try {
    const wav = await toWav16k(blob);
    const form = new FormData();
    form.append('audio', wav, 'shadowing.wav');
    form.append('text', target.text);
    form.append('lessonId', target.lessonId);
    const { result } = await API.post('/api/shadowing/evaluate', form);
    renderFeedback(result.feedback, result.score);
    $('#recStatus').textContent = 'Đã chấm xong. Bạn có thể ghi lại để cải thiện.';
  } catch (e) {
    $('#feedback').innerHTML = `<div class="empty">${I('x')}<span>${esc(e.message)}</span></div>`;
    $('#recStatus').textContent = 'Chưa chấm được. Thử ghi lại.';
  } finally {
    $('#recBtn').disabled = false;
  }
}

// Chuyển bản ghi về WAV PCM 16 kHz mono để Gemini nhận dạng ổn định trên mọi trình duyệt.
async function toWav16k(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close && ctx.close();
  const rate = 16000;
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return encodeWav(rendered.getChannelData(0), rate);
}

function encodeWav(samples, rate) {
  const dataLen = samples.length * 2;
  const view = new DataView(new ArrayBuffer(44 + dataLen));
  const write = (offset, s) => { for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + dataLen, true); write(8, 'WAVE');
  write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, dataLen, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

function list(items, fallback) {
  const arr = Array.isArray(items) ? items.filter(Boolean) : [];
  return arr.length ? `<ul>${arr.map(x => `<li>${esc(typeof x === 'string' ? x : x.problem || '')}</li>`).join('')}</ul>` : `<p class="muted">${fallback}</p>`;
}

function renderFeedback(fb, score) {
  const issues = Array.isArray(fb.issues) ? fb.issues : [];
  const confidence = { low: 'Độ tin cậy thấp: âm thanh có thể nhỏ hoặc nhiễu.', medium: 'Độ tin cậy trung bình.', high: 'Độ tin cậy cao.' }[fb.confidence] || '';
  $('#feedback').innerHTML = `
    <div class="fb">
      <div class="fb-head">
        <div class="big">${score}</div>
        <div><strong>${esc(fb.summary || 'Nhận xét từ AI')}</strong><div class="muted" style="font-size:13px;margin-top:4px">${esc(confidence)}</div></div>
      </div>
      <div class="fb-block"><h4>Điểm mạnh</h4>${list(fb.strengths, 'Chưa có nhận xét.')}</div>
      ${issues.length ? `<div class="fb-block"><h4>Cần sửa</h4>${issues.map(i => `<div class="issue"><b>${esc(i.syllable || '')}</b> ${esc(i.problem || '')}${i.tip ? `<div class="muted">Gợi ý: ${esc(i.tip)}</div>` : ''}</div>`).join('')}</div>` : ''}
      <div class="fb-block"><h4>Thanh điệu</h4><p>${esc(fb.toneNotes || '—')}</p></div>
      <div class="fb-block"><h4>Nhịp & ngữ điệu</h4><p>${esc(fb.rhythmNotes || '—')}</p></div>
      <div class="fb-block"><h4>Bài tập gợi ý</h4><p>${esc(fb.practiceTip || '—')}</p></div>
      <p class="muted hint">Đây là nhận xét của AI dựa trên âm thanh, mang tính tham khảo. Hãy so sánh với giáo viên khi có thể.</p>
    </div>`;
}

init().catch(e => toast(e.message, 'error'));
