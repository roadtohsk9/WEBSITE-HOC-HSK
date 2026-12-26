const $ = (s) => document.querySelector(s);
const VIEWS = ['viewCats', 'viewClips', 'viewPractice', 'viewResult'];
let clip = null;          // clip đang luyện: { id, title, mediaUrl, mediaType, segments }
let current = 0;          // chỉ số đoạn hiện tại
let typed = [];           // chữ học viên đã gõ, theo từng đoạn
let revealed = new Set(); // các đoạn đã mở transcript ít nhất một lần
let transcripts = new Map();
let stopAt = null;        // dừng phát khi tới cuối đoạn
let media = null;         // <video> hoặc <audio>
let categoryName = '';

async function init() {
  const me = await currentUser();
  if (!me) return (location.href = '/');
  if (me.role === 'admin') return (location.href = '/admin.html');
  $('#usernameLabel').textContent = me.username;
  $('#avatar').textContent = initials(me.username);
  $('#logoutBtn').addEventListener('click', logout);
  $('#backToCats').addEventListener('click', showCategories);
  $('#backToClips').addEventListener('click', () => showClips(clip && clip.categoryId));
  $('#playSeg').addEventListener('click', () => playSegment(current));
  $('#replaySeg').addEventListener('click', () => playSegment(current));
  $('#prevSeg').addEventListener('click', () => goTo(current - 1));
  $('#nextSeg').addEventListener('click', () => (current === clip.segments.length - 1 ? submit() : goTo(current + 1)));
  $('#typing').addEventListener('input', e => { typed[current] = e.target.value; });
  $('#toggleTranscript').addEventListener('click', toggleTranscript);
  $('#retryClip').addEventListener('click', () => openClip(clip.id));
  $('#otherClip').addEventListener('click', () => showClips(clip.categoryId));
  $('#catList').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) showClips(b.dataset.cat, b.dataset.name); });
  $('#clipList').addEventListener('click', e => { const b = e.target.closest('[data-clip]'); if (b) openClip(b.dataset.clip); });
  document.addEventListener('keydown', onKey);
  await showCategories();
}

function setView(id) {
  VIEWS.forEach(v => $('#' + v).classList.toggle('hidden', v !== id));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function showCategories() {
  setView('viewCats');
  const { categories } = await API.get('/api/dictation/categories');
  $('#catEmpty').classList.toggle('hidden', categories.length > 0);
  $('#catList').innerHTML = categories.map(c => `
    <button type="button" class="cat-card" data-cat="${esc(c.id)}" data-name="${esc(c.name)}">
      <strong>${esc(c.name)}</strong>
      <small>${esc(c.description || '')}</small>
      <span class="chip" style="justify-self:start">${c.clipCount} clip</span>
    </button>`).join('');
}

async function showClips(categoryId, name) {
  const { clips } = await API.get(`/api/dictation/categories/${encodeURIComponent(categoryId)}/clips`);
  categoryName = name || categoryName || '';
  $('#catName').textContent = categoryName;
  $('#clipList').innerHTML = clips.length ? clips.map(c => `
    <button type="button" class="clip-row" data-clip="${esc(c.id)}">
      <span><strong>${esc(c.title)}</strong><small>${c.segmentCount} đoạn · ${fmt(c.duration)} · ${c.mediaType === 'audio' ? 'Âm thanh' : 'Video'}</small></span>
      ${I('chevron')}
    </button>`).join('') : `<div class="empty">${I('headphones')}<span>Chủ đề này chưa có clip.</span></div>`;
  clip = clip && clip.categoryId === categoryId ? clip : { categoryId };
  clip.categoryId = categoryId;
  setView('viewClips');
  document.querySelectorAll('[data-ico]').forEach(el => { el.outerHTML = I(el.getAttribute('data-ico')); });
}

function fmt(sec) {
  const n = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

async function openClip(id) {
  const { clip: meta } = await API.get(`/api/dictation/clips/${encodeURIComponent(id)}`);
  clip = { ...meta, categoryId: meta.categoryId };
  current = 0;
  typed = new Array(clip.segments.length).fill('');
  revealed = new Set();
  transcripts = new Map();
  $('#clipName').textContent = clip.title;
  mountMedia();
  setView('viewPractice');
  goTo(0);
  document.querySelectorAll('[data-ico]').forEach(el => { el.outerHTML = I(el.getAttribute('data-ico')); });
}

function mountMedia() {
  const box = $('#mediaBox');
  const isAudio = clip.mediaType === 'audio';
  box.innerHTML = isAudio ? '<audio controls preload="metadata"></audio>' : '<video controls playsinline preload="metadata"></video>';
  media = box.firstElementChild;
  media.src = clip.mediaUrl;
  media.addEventListener('timeupdate', () => {
    if (stopAt !== null && media.currentTime >= stopAt) { media.pause(); stopAt = null; }
  });
  media.addEventListener('error', () => toast('Không tải được media của clip này.', 'error'));
}

function goTo(index) {
  if (index < 0 || index >= clip.segments.length) return;
  current = index;
  $('#typing').value = typed[current] || '';
  $('#segCounter').textContent = `Đoạn ${current + 1}/${clip.segments.length}`;
  $('#segProgress').style.width = `${(current / clip.segments.length) * 100}%`;
  $('#prevSeg').disabled = current === 0;
  $('#nextSeg').innerHTML = current === clip.segments.length - 1 ? `${I('check')}<span>Nộp bài</span>` : '<span>Đoạn tiếp theo</span>';
  setTranscriptOpen(false); // mỗi đoạn bắt đầu với transcript đã ẩn
  playSegment(current);
  $('#typing').focus();
}

function playSegment(index) {
  const seg = clip.segments[index];
  if (!seg || !media) return;
  const start = () => { media.currentTime = seg.start; stopAt = seg.end; media.play().catch(() => toast('Trình duyệt chặn phát tự động. Nhấn Play để nghe.')); };
  if (media.readyState >= 1) start();
  else media.addEventListener('loadedmetadata', start, { once: true });
}

async function toggleTranscript() {
  const isOpen = !$('#transcriptBox').classList.contains('hidden');
  if (isOpen) return setTranscriptOpen(false);
  if (!transcripts.has(current)) {
    const { text } = await API.get(`/api/dictation/clips/${encodeURIComponent(clip.id)}/segments/${current}`);
    transcripts.set(current, text);
  }
  revealed.add(current); // đã mở transcript: báo cho kết quả và lời khuyên nghe lại
  setTranscriptOpen(true);
}

function setTranscriptOpen(open) {
  const box = $('#transcriptBox');
  box.classList.toggle('hidden', !open);
  box.textContent = open ? (transcripts.get(current) || '') : '';
  $('#toggleTranscript').innerHTML = `${I(open ? 'x' : 'eye')}<span>${open ? 'Ẩn transcript' : 'Xem transcript'}</span>`;
}

function onKey(e) {
  if (!$('#viewPractice') || $('#viewPractice').classList.contains('hidden')) return;
  if (e.target.id === 'typing') return;
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (media) media.paused ? playSegment(current) : media.pause(); }
}

async function submit() {
  const expectedCount = clip.segments.length;
  if (typed.filter(t => t && t.trim()).length < expectedCount && !confirm('Có đoạn chưa gõ. Bạn vẫn muốn nộp bài?')) return;
  try {
    const result = await API.post(`/api/dictation/clips/${encodeURIComponent(clip.id)}/results`, { typed, revealed: [...revealed] });
    if (media) media.pause();
    renderResult(result);
    RTH.celebrate({
      eyebrow: 'Hoàn thành chép chính tả',
      title: result.score >= 80 ? 'Chính tả rất chuẩn!' : 'Bạn đã hoàn thành clip',
      message: revealed.size ? `Bạn đã mở transcript ở ${revealed.size} đoạn. Hãy nghe lại những đoạn đó để nhớ lâu hơn.` : 'Làm tốt lắm, bạn không cần xem transcript lần nào.',
      stats: [['Điểm', `${result.score}/100`], ['Đoạn', `${expectedCount}`], ['Xem transcript', `${revealed.size}`]],
      actions: [{ label: 'Làm lại clip', onClick: () => openClip(clip.id) }, { label: 'Clip khác', onClick: () => showClips(clip.categoryId) }]
    });
  } catch (e) { toast(e.message, 'error'); }
}

function renderResult(result) {
  setView('viewResult');
  $('#resultScore').textContent = `Điểm: ${result.score}/100`;
  $('#resultNote').textContent = `${clip.title} · ${result.details.length} đoạn`;
  $('#resultList').innerHTML = result.details.map((d, i) => `
    <article class="result-item">
      <div><span class="score-badge">${d.score}%</span> · Đoạn ${i + 1}${d.revealed ? ' · đã xem transcript' : ''}</div>
      <div class="expected">${esc(d.expected)}</div>
      <div class="muted">Bạn gõ: ${esc(d.typed || '—')}</div>
    </article>`).join('');
}

init().catch(e => toast(e.message, 'error'));
