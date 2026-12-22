const $ = (s) => document.querySelector(s);
const T = (k, v) => RTH.t(k, v);
const RING = 2 * Math.PI * 52;
const SKILLS = [
  { id: 'listen', types: ['listen-retell'], icon: 'headphones' },
  { id: 'picture', types: ['picture'], icon: 'image' },
  { id: 'answer', types: ['answer'], icon: 'chat' },
  { id: 'opinion', types: ['opinion'], icon: 'bulb' },
  { id: 'other', types: ['read-aloud', 'custom'], icon: 'sparkles' }
];
let data, user, level = 4, skill = 'listen', task = null, rate = 1;
let phaseTotal = 0, remaining = 0, tick = null;
let stage = 'idle'; // idle | prep | ready | recording | processing | done
let recorder = null, mediaStream = null, recordedWav = null, chunks = [];
let meterCtx = null, analyser = null, meterRaf = 0;

const fmt = (sec) => { const n = Math.max(0, Math.floor(sec)); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
const skillOf = (type) => SKILLS.find(s => s.types.includes(type))?.id || 'other';
const tasksFor = (lvl, sk) => (data?.hskkTasks || []).filter(t => Number(t.level) === lvl && (!sk || skillOf(t.type) === sk));
const isLocked = (l) => data.role === 'student' && !data.access.includes(`hsk${l}`);
const busy = () => ['prep', 'ready', 'recording', 'processing'].includes(stage);

async function init() {
  try {
    user = await currentUser();
    if (!user) { $('#loginScreen').classList.remove('hidden'); $('#appShell').classList.add('hidden'); return; }
    RTH.showApp();
    $('#userLabel').textContent = user.username;
    $('#avatar').textContent = initials(user.username);
    $('#logoutBtn').addEventListener('click', logout);
    data = await API.get('/api/data');
    pickInitial();
    loadHistory();
    RTH.onLang(() => {
      renderLevels(); renderSkills(); renderTasks();
      if (!busy()) { if (isLocked(level)) renderLocked(); else if (task) renderPractice(); else renderEmpty(); }
      loadHistory();
    });
  } catch (e) {
    toast(e.message, 'error');
    $('#loginScreen').classList.remove('hidden');
    $('#appShell').classList.add('hidden');
  }
}

function pickInitial() {
  level = [4, 5, 6].find(l => !isLocked(l)) || 4;
  skill = SKILLS.find(s => tasksFor(level, s.id).length)?.id || 'listen';
  renderLevels(); renderSkills(); renderTasks();
  if (isLocked(level)) return renderLocked();
  const first = tasksFor(level, skill)[0];
  if (first) selectTask(first.id); else renderEmpty();
}

/* ---------- Cấp độ, dạng bài, danh sách đề ---------- */
function renderLevels() {
  $('#levelSeg').innerHTML = [4, 5, 6].map(l => `<button type="button" data-level="${l}" class="${l === level ? 'on' : ''} ${isLocked(l) ? 'locked' : ''}" aria-pressed="${l === level}">${isLocked(l) ? I('lock') : ''}HSK ${l}</button>`).join('');
  $('#levelSeg').querySelectorAll('[data-level]').forEach(b => b.onclick = () => setLevel(Number(b.dataset.level)));
}
function setLevel(l) {
  if (busy()) return toast(T('hskk.finishFirst'), 'error');
  resetRun(); task = null; level = l;
  skill = SKILLS.find(s => tasksFor(l, s.id).length)?.id || skill;
  renderLevels(); renderSkills(); renderTasks();
  if (isLocked(l)) return renderLocked();
  const first = tasksFor(l, skill)[0];
  if (first) selectTask(first.id); else renderEmpty();
}
function renderSkills() {
  $('#skillTabs').innerHTML = SKILLS.map(s => {
    const n = tasksFor(level, s.id).length;
    return `<button type="button" class="skill-tab ${s.id === skill ? 'on' : ''} ${n ? '' : 'zero'}" data-skill="${s.id}" aria-pressed="${s.id === skill}">
      <span class="ico">${I(s.icon)}</span><span>${T('hskk.skill.' + s.id)}</span><span class="n">${n} ${T('hskk.tasks').toLowerCase()}</span></button>`;
  }).join('');
  $('#skillTabs').querySelectorAll('[data-skill]').forEach(b => b.onclick = () => setSkill(b.dataset.skill));
}
function setSkill(id) {
  if (busy()) return toast(T('hskk.finishFirst'), 'error');
  if (skill === id && task && skillOf(task.type) === id) return;
  skill = id;
  renderSkills();
  const first = tasksFor(level, id)[0];
  if (first) selectTask(first.id); else { task = null; renderTasks(); renderEmpty(); }
}
function renderTasks() {
  const list = tasksFor(level, skill);
  $('#taskCount').textContent = list.length;
  $('#taskList').innerHTML = list.length ? list.map(t => {
    const missing = (t.type === 'listen-retell' && !t.audioUrl && !t.referenceText) || (t.type === 'picture' && !t.imageUrl);
    return `<button type="button" class="task-item ${task?.id === t.id ? 'on' : ''}" data-task="${esc(t.id)}">
      <b>${esc(t.title)}</b>
      <span class="meta"><span class="chip">${I('clock')}${Number(t.prepSec || 0)}s · ${Number(t.answerSec || 0)}s</span>${missing ? `<span class="chip warn">${I('question')}${T('hskk.missing')}</span>` : ''}</span></button>`;
  }).join('') : `<div class="empty">${I('inbox')}<span>${T('hskk.noTasks')}</span></div>`;
  $('#taskList').querySelectorAll('[data-task]').forEach(b => b.onclick = () => selectTask(b.dataset.task));
}

/* ---------- Phòng luyện ---------- */
function selectTask(id) {
  if (busy()) return toast(T('hskk.finishFirst'), 'error');
  const next = data.hskkTasks.find(t => t.id === id);
  if (!next) return;
  resetRun();
  task = next; skill = skillOf(task.type);
  renderSkills(); renderTasks(); renderPractice();
}
function resetRun() {
  clearInterval(tick); tick = null;
  stopMeter();
  if (recorder && recorder.state !== 'inactive') { recorder.onstop = null; try { recorder.stop(); } catch (e) {} }
  mediaStream?.getTracks().forEach(t => t.stop());
  mediaStream = null; recorder = null; recordedWav = null; stage = 'idle';
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  document.querySelector('#taskAudio')?.pause();
}
function renderLocked() { $('#practicePanel').innerHTML = `<div class="empty" style="min-height:440px">${I('lock')}<strong>${T('hskk.locked', { n: level })}</strong></div>`; }
function renderEmpty() { $('#practicePanel').innerHTML = `<div class="empty" style="min-height:440px">${I('mic')}<strong>${T('hskk.empty')}</strong></div>`; }

function renderPractice() {
  const t = task, prep = Number(t.prepSec || 0);
  const hasRef = !!t.referenceText, hasAudio = !!t.audioUrl;
  const canListen = hasAudio || hasRef;
  $('#practicePanel').innerHTML = `
    <div class="room-head"><span class="chip">HSK ${esc(t.level)} · ${T('hskk.skill.' + skillOf(t.type))}</span>
      <h2>${esc(t.title)}</h2><p class="rubric">${esc(t.rubric || T('hskk.r.' + skillOf(t.type)))}</p></div>
    <div class="prompt-card">
      <div class="prompt-label">${T('hskk.task')}</div>
      <div class="prompt-text">${esc(t.prompt || '')}</div>
      ${t.imageUrl ? `<img class="task-img" src="${esc(t.imageUrl)}" alt="">` : ''}
      ${hasAudio ? `<audio id="taskAudio" controls preload="metadata" src="${esc(t.audioUrl)}"></audio>` : ''}
    </div>
    <div class="tool-row">
      ${canListen ? `<button type="button" class="btn btn-soft btn-sm" id="listenBtn">${I('headphones')}<span>${T('hskk.playPrompt')}</span></button>` : ''}
      ${canListen ? `<div class="seg speed-seg" id="speedSeg" aria-label="${T('hskk.speed')}">${[0.7, 0.85, 1].map(v => `<button type="button" data-rate="${v}" class="${v === rate ? 'on' : ''}">${v === 1 ? '1×' : v + '×'}</button>`).join('')}</div>` : ''}
      <span class="spacer"></span>
      ${hasRef ? `<button type="button" class="btn btn-ghost btn-sm" id="refBtn">${I('eye')}<span>${T('hskk.showRef')}</span></button>` : ''}
    </div>
    ${hasRef ? `<div class="ref-box hidden" id="refBox">${esc(t.referenceText)}</div>` : ''}
    <div class="stage">
      <div class="timer" id="timer">
        <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/><circle class="prog" id="progRing" cx="60" cy="60" r="52"/></svg>
        <div class="timer-center"><strong id="timerText">${fmt(prep)}</strong><small id="stageLabel">${T('hskk.prep')}</small></div>
      </div>
      <div class="stage-main">
        <div class="meter" id="meter">${Array.from({ length: 30 }, (_, i) => `<i style="--k:${i}"></i>`).join('')}</div>
        <div class="stage-actions">
          <button class="btn btn-soft" id="prepBtn" type="button">${I('clock')}<span>${T('hskk.prep')}</span></button>
          <button class="btn" id="recBtn" type="button">${I('rec')}<span>${T('hskk.rec')}</span></button>
          <button class="btn btn-ghost" id="stopBtn" type="button" disabled>${I('stop')}<span>${T('hskk.stop')}</span></button>
        </div>
        <div class="status-line" id="statusLine"><span class="dot"></span><span id="statusText">${T('hskk.idle')}</span></div>
      </div>
    </div>
    <div id="recordPreview"></div>
    <div id="evaluationResult"></div>`;

  paintRing(1, prep);
  $('#prepBtn').onclick = startPrep;
  $('#recBtn').onclick = startRecording;
  $('#stopBtn').onclick = () => stopRecording(true);
  $('#listenBtn')?.addEventListener('click', playPrompt);
  $('#speedSeg')?.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => {
    rate = Number(b.dataset.rate);
    $('#speedSeg').querySelectorAll('[data-rate]').forEach(x => x.classList.toggle('on', x === b));
    const a = $('#taskAudio'); if (a) a.playbackRate = rate;
  });
  $('#refBtn')?.addEventListener('click', () => {
    const box = $('#refBox');
    const shown = box.classList.toggle('hidden') === false;
    $('#refBtn').innerHTML = `${I('eye')}<span>${T(shown ? 'hskk.hideRef' : 'hskk.showRef')}</span>`;
  });
  if (recordedWav) { setStatus(T('hskk.recorded'), 'ready'); showPreview(); }
  else setStatus(T('hskk.idle'), '');
  RTH.reveal($('#practicePanel'));
}

function setStatus(text, cls) {
  const el = $('#statusLine'); if (!el) return;
  el.className = 'status-line ' + (cls || '');
  $('#statusText').textContent = text;
}
function setListenLabel(on) {
  const b = $('#listenBtn'); if (!b) return;
  b.innerHTML = `${I(on ? 'stop' : 'headphones')}<span>${T(on ? 'hskk.stopPrompt' : 'hskk.playPrompt')}</span>`;
}
function playPrompt() {
  const a = $('#taskAudio');
  if (a) {
    if (!a.paused) { a.pause(); setListenLabel(false); return; }
    a.playbackRate = rate;
    a.onended = () => setListenLabel(false);
    a.play().then(() => setListenLabel(true)).catch(e => toast(e.message, 'error'));
    return;
  }
  if (task.referenceText) {
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); setListenLabel(false); return; }
    const u = RTH.speak(task.referenceText, rate);
    if (u) { setListenLabel(true); u.onend = u.onerror = () => setListenLabel(false); }
    return;
  }
  toast(T('hskk.noMedia'), 'error');
}

/* ---------- Bộ đếm giờ (vòng tròn) ---------- */
function paintRing(frac, total) {
  const ring = $('#progRing'); if (!ring) return;
  ring.style.strokeDasharray = RING;
  ring.style.strokeDashoffset = RING * (1 - Math.max(0, Math.min(1, frac)));
  if (total !== undefined) $('#timerText').textContent = fmt(total);
}
function paintTimer() {
  const el = $('#timerText'); if (el) el.textContent = fmt(remaining);
  paintRing(phaseTotal ? remaining / phaseTotal : 0);
}
function runPhase(sec, onEnd) {
  clearInterval(tick);
  phaseTotal = Math.max(0, sec); remaining = phaseTotal;
  paintTimer();
  if (phaseTotal <= 0) { onEnd(); return; }
  tick = setInterval(() => {
    remaining--; paintTimer();
    if (remaining <= 0) { clearInterval(tick); tick = null; onEnd(); }
  }, 1000);
}

/* ---------- Chuẩn bị & ghi âm ---------- */
function startPrep() {
  if (!task || stage === 'recording' || stage === 'processing') return;
  stage = 'prep';
  $('#prepBtn').disabled = true;
  $('#timer').classList.remove('ready', 'rec');
  $('#stageLabel').textContent = T('hskk.prep');
  setStatus(T('hskk.prepping'), 'live');
  runPhase(Number(task.prepSec || 0), () => {
    if (stage !== 'prep') return;
    stage = 'ready';
    $('#timer').classList.add('ready');
    $('#stageLabel').textContent = T('hskk.rec');
    setStatus(T('hskk.ready'), 'ready');
    toast(T('hskk.timeUp'));
  });
}

async function startRecording() {
  if (!task || stage === 'recording' || stage === 'processing') return;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error(T('hskk.micUnsupported'));
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'].find(x => MediaRecorder.isTypeSupported(x));
    chunks = [];
    recorder = new MediaRecorder(mediaStream, mime ? { mimeType: mime } : undefined);
    const type = recorder.mimeType || 'audio/webm';
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      stopMeter();
      mediaStream?.getTracks().forEach(t => t.stop()); mediaStream = null;
      stage = 'processing';
      prepareWav(new Blob(chunks, { type }));
    };
    recorder.start(500);
    stage = 'recording';
    $('#recBtn').disabled = true;
    $('#prepBtn').disabled = true;
    $('#stopBtn').disabled = false;
    $('#timer').classList.remove('ready');
    $('#timer').classList.add('rec');
    $('#stageLabel').textContent = T('hskk.rec');
    setStatus(T('hskk.recording'), 'live');
    startMeter(mediaStream);
    runPhase(Number(task.answerSec || 90), () => { if (stage === 'recording') stopRecording(false); });
  } catch (e) {
    stage = 'idle';
    toast(e.message, 'error');
  }
}

function stopRecording(manual) {
  if (!recorder || recorder.state === 'inactive') return;
  clearInterval(tick); tick = null;
  $('#timer').classList.remove('rec');
  $('#stopBtn').disabled = true;
  setStatus(T(manual ? 'hskk.processing' : 'hskk.timeUpRec'), '');
  recorder.stop();
}

async function prepareWav(blob) {
  let ctx = null;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error(T('hskk.audioUnsupported'));
    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const src = decoded.getChannelData(0);
    const targetRate = 16000;
    const targetLength = Math.floor(src.length * targetRate / decoded.sampleRate);
    const out = new Float32Array(targetLength);
    const ratio = decoded.sampleRate / targetRate;
    for (let i = 0; i < targetLength; i++) {
      const pos = i * ratio, left = Math.floor(pos), frac = pos - left;
      out[i] = (src[left] || 0) * (1 - frac) + (src[Math.min(left + 1, src.length - 1)] || 0) * frac;
    }
    recordedWav = encodeWav(out, targetRate);
    stage = 'done';
    $('#timer').classList.remove('ready', 'rec');
    $('#stageLabel').textContent = T('hskk.recorded');
    setStatus(T('hskk.recorded'), 'ready');
    showPreview();
  } catch (e) {
    stage = 'done';
    setStatus(T('hskk.noRecord'), '');
    toast(e.message, 'error');
  } finally {
    await ctx?.close().catch(() => {});
  }
}

function showPreview() {
  const url = URL.createObjectURL(recordedWav);
  $('#recordPreview').innerHTML = `<div class="card result" style="padding:16px">
    <div class="side-head"><h3>${I('headphones')} ${T('hskk.recorded')}</h3><span class="count">${(recordedWav.size / 1024).toFixed(0)} KB</span></div>
    <audio controls src="${url}" style="width:100%"></audio>
    <div class="stage-actions" style="margin-top:12px">
      <button class="btn" id="evaluateBtn" type="button">${I('sparkles')}<span>${T('hskk.score')}</span></button>
      <button class="btn btn-ghost" id="retryBtn" type="button">${I('repeat')}<span>${T('hskk.again')}</span></button>
    </div></div>`;
  $('#evaluateBtn').onclick = evaluateSpeech;
  $('#retryBtn').onclick = () => { resetRun(); renderPractice(); };
}

function startMeter(stream) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    meterCtx = new Ctx();
    const src = meterCtx.createMediaStreamSource(stream);
    analyser = meterCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);
    const bars = Array.from(document.querySelectorAll('#meter i'));
    $('#meter')?.classList.add('live');
    const loop = () => {
      if (!analyser) return;
      analyser.getByteFrequencyData(buf);
      const step = Math.floor(buf.length / bars.length);
      bars.forEach((b, i) => {
        let s = 0;
        for (let j = 0; j < step; j++) s += buf[i * step + j];
        const v = s / step / 255;
        b.style.height = (6 + Math.pow(v, 0.7) * 54) + 'px';
      });
      meterRaf = requestAnimationFrame(loop);
    };
    loop();
  } catch (e) { /* đo mức micro là tùy chọn */ }
}
function stopMeter() {
  cancelAnimationFrame(meterRaf);
  analyser = null;
  if (meterCtx) { meterCtx.close().catch(() => {}); meterCtx = null; }
  const m = $('#meter');
  if (m) { m.classList.remove('live'); m.querySelectorAll('i').forEach(b => b.style.height = ''); }
}

function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset, s) => { for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVE');
  write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/* ---------- Chấm điểm AI ---------- */
async function evaluateSpeech() {
  if (!recordedWav) return toast(T('hskk.noRecord'), 'error');
  const btn = $('#evaluateBtn');
  btn.disabled = true;
  btn.innerHTML = `<span class="loader"></span><span>${T('hskk.scoring')}</span>`;
  $('#evaluationResult').innerHTML = `<div class="empty"><span class="loader" style="width:26px;height:26px;border-color:var(--line-strong);border-top-color:var(--brand)"></span><strong>${T('hskk.scoring')}</strong></div>`;
  const form = new FormData();
  form.append('audio', recordedWav, 'answer.wav');
  form.append('taskId', task.id);
  form.append('level', task.level);
  form.append('taskType', task.type);
  form.append('prompt', task.prompt || '');
  form.append('referenceText', task.referenceText || '');
  try {
    const r = await API.post('/api/hskk/evaluate', form);
    renderResult(r);
    loadHistory();
    toast(T('hskk.evalDone'));
  } catch (e) {
    $('#evaluationResult').innerHTML = `<div class="note-warn">${esc(e.message)}</div>`;
    btn.disabled = false;
    btn.innerHTML = `${I('sparkles')}<span>${T('hskk.evalRetry')}</span>`;
  }
}

function renderResult(r) {
  const e = r.evaluation || {}, s = e.scores || {};
  const score = Math.max(0, Math.min(100, Number(e.overall || 0)));
  const keys = [['content', 'hskk.s.content'], ['completion', 'hskk.s.completion'], ['grammar', 'hskk.s.grammar'], ['vocabulary', 'hskk.s.vocabulary'], ['fluency_proxy', 'hskk.s.fluency'], ['pronunciation_proxy', 'hskk.s.pronunciation']];
  $('#evaluationResult').innerHTML = `<div class="result">
    <div class="score-hero">
      <div class="timer" style="width:112px;height:112px"><svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/><circle class="prog" id="scoreRing" cx="60" cy="60" r="52"/></svg>
        <div class="timer-center"><strong id="scoreNum">0</strong><small>/ 100</small></div></div>
      <div><div class="eyebrow">${T('hskk.report')}</div><h3>${esc(e.bandLabel || T('hskk.score'))}</h3><p>${esc(e.summary || '')}${e.confidence ? ` · ${esc(e.confidence)}` : ''}</p></div>
    </div>
    <div class="score-grid">${keys.map(([k, lb]) => { const v = Math.round(Number(s[k] || 0)); return `<div class="score-cell"><span>${T(lb)}</span><strong>${v}</strong><div class="bar"><i data-w="${v}" style="width:0"></i></div></div>`; }).join('')}</div>
    <div><div class="side-head"><h3>${T('hskk.transcript')}</h3></div><div class="transcript">${esc(r.transcript || T('hskk.noSpeech'))}</div></div>
    <div class="two-col">
      <div><h4>${T('hskk.strengths')}</h4><ul>${(e.strengths || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><h4>${T('hskk.improve')}</h4><ul>${(e.improvements || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
    ${e.correctedVersion ? `<div><div class="side-head"><h3>${T('hskk.suggest')}</h3></div><div class="transcript">${esc(e.correctedVersion)}</div></div>` : ''}
    <div class="note-warn">* ${esc(r.limitations || T('hskk.limit'))}</div>
  </div>`;
  $('#evaluateBtn')?.remove();
  RTH.countUp($('#scoreNum'), Math.round(score));
  RTH.ring($('#scoreRing'), score);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.querySelectorAll('#evaluationResult [data-w]').forEach(el => el.style.width = el.dataset.w + '%');
  }));
}

/* ---------- Lịch sử ---------- */
async function loadHistory() {
  try {
    const r = await API.get('/api/hskk/results');
    const rows = (r.results || []).slice(0, 8);
    $('#myResultsBody').innerHTML = rows.length
      ? `<div class="hist"><div class="hist-head"><span>${T('hskk.colDate')}</span><span>${T('hskk.colLevel')}</span><span>${T('hskk.colTask')}</span><span>${T('hskk.colScore')}</span></div>
        ${rows.map(x => {
          const tk = (data?.hskkTasks || []).find(z => z.id === x.taskId);
          return `<div class="hist-row"><span>${new Date(x.createdAt).toLocaleString(RTH.locale(), { dateStyle: 'short', timeStyle: 'short' })}</span><span class="chip">HSK ${esc(x.level)}</span><span class="t">${esc(tk?.title || '—')}</span><b>${Math.round(Number(x.evaluation?.overall || 0))}/100</b></div>`;
        }).join('')}</div>`
      : `<div class="empty">${I('mic')}<span>${T('hskk.noHistory')}</span></div>`;
  } catch (e) {
    $('#myResultsBody').innerHTML = `<div class="note-warn">${esc(e.message)}</div>`;
  }
}

init();
