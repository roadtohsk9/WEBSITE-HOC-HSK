const $ = s=>document.querySelector(s);
let data, user, currentLesson, currentBook='textbook', speechUtterance=null, quizSubmitted=false;
const audio=$('#lessonAudio');
async function init(){
  try{user=await currentUser();if(!user){bindLogin();return;}if(user.role==='admin'){location.href='/admin.html';return;}
    $('#loginScreen').classList.add('hidden');$('#appShell').classList.remove('hidden');$('#usernameLabel').textContent=user.username;$('#avatar').textContent=initials(user.username);$('#logoutBtn').onclick=logout;$('#backBtn').onclick=()=>location.href='/';
    data=await API.get('/api/data');const id=new URLSearchParams(location.search).get('id');currentLesson=id?data.lessons.find(l=>l.id===id):data.lessons[0];
    if(!currentLesson){$('#lessonContent').innerHTML=`<div class="empty-state"><strong>${id?'Bài học chưa được mở':'Chưa có bài học'}</strong></div>`;return;}
    currentBook=currentLesson.bookType||'textbook';renderLesson();setupAudio();setupSplitter();setupLearnControls();
    $('#textbookBtn').onclick=()=>switchBook('textbook');$('#workbookBtn').onclick=()=>switchBook('workbook');$('#vocabSearch').addEventListener('input',renderVocab);
    $('#completeBtn').onclick=completeLesson;
  }catch(e){toast(e.message,'error');bindLogin();}
}
function bindLogin(){$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();$('#loginError').textContent='';try{await API.post('/api/auth/login',{username:$('#username').value,password:$('#password').value});location.reload();}catch(err){$('#loginError').textContent=err.message;}});}
function switchBook(type){
  const unit=currentLesson.unitTitle;const candidate=data.lessons.find(l=>l.courseId===currentLesson.courseId&&l.unitTitle===unit&&l.bookType===type);
  if(!candidate){toast(type==='workbook'?'Chưa có sách bài tập.':'Không tìm thấy giáo trình tương ứng.');return;}
  currentLesson=candidate;currentBook=type;quizSubmitted=false;$('#textbookBtn').classList.toggle('active',type==='textbook');$('#workbookBtn').classList.toggle('active',type==='workbook');renderLesson();setupAudio();
}
function renderLesson(){
  const l=currentLesson;$('#courseCrumb').textContent=l.courseId.toUpperCase()+' · '+(l.bookType==='workbook'?'SÁCH BÀI TẬP':'GIÁO TRÌNH');$('#lessonTitle').textContent=l.title;
  $('#textbookBtn').classList.toggle('active',l.bookType==='textbook');$('#workbookBtn').classList.toggle('active',l.bookType==='workbook');
  const textLabel=l.bookType==='workbook'?'<span class="workbook-badge">SÁCH BÀI TẬP</span>':'';
  let image=l.imageUrl?`<img class="task-media" src="${esc(l.imageUrl)}" alt="Minh họa bài học">`:'';
  $('#lessonContent').innerHTML=`${textLabel}<div class="eyebrow">${esc(l.unitTitle||'BÀI HỌC')} ${l.sectionTitle?'· '+esc(l.sectionTitle):''}</div><h2>${esc(l.title)}</h2>${l.subtitle?`<p class="muted" style="margin-top:-8px">${esc(l.subtitle)}</p>`:''}${image}<div class="lesson-copy">${esc(l.content||'Đang cập nhật.')}</div>${l.pinyin?`<div class="pinyin-text"><b>Pinyin</b><br>${esc(l.pinyin)}</div>`:''}${l.translation?`<div class="lesson-translation"><b>Nghĩa</b><br>${esc(l.translation)}</div>`:''}${renderQuiz(l.quiz||[])}`;
  $('#vocabCount').textContent=`${(l.vocabulary||[]).length} từ`;renderVocab();
  $('#audioTitle').textContent=l.bookType==='workbook'?'Audio bài tập':'Audio bài khóa';$('#audioStatus').textContent=l.audioUrl?'Tệp audio':'Giọng đọc máy';
  const p=data.progress[l.id];$('#completeBtn').innerHTML=(p?.status==='completed'?`<span class="btn-label">Đã xong</span> `:`<span class="btn-label">Hoàn thành</span> `)+I('check');
  $('#lessonFootnote').textContent=`${l.courseId.toUpperCase()} · ${l.unitTitle||''}`;
  $('#lessonContent').querySelectorAll('[data-quiz-submit]').forEach(b=>b.addEventListener('click',submitQuiz));
  applyLessonFont();
}
function renderVocab(){const filter=($('#vocabSearch').value||'').trim().toLowerCase();const rows=(currentLesson.vocabulary||[]).filter(v=>`${v.hanzi} ${v.pinyin} ${v.meaning} ${v.example}`.toLowerCase().includes(filter));
  $('#vocabContent').innerHTML=rows.length?`<table class="vocab-table"><thead><tr><th>词语</th><th>PINYIN · NGHĨA · VÍ DỤ</th></tr></thead><tbody>${rows.map(v=>`<tr><td>${esc(v.hanzi)}<small>${esc(v.pinyin)}</small></td><td><b style="color:#4c6280">${esc(v.meaning)}</b>${v.example?`<small style="margin-top:5px;color:#8c9bb0">${esc(v.example)}</small>`:''}</td></tr>`).join('')}</tbody></table>`:'<div class="empty-state">Không có kết quả.</div>';
}
function renderQuiz(questions){if(!questions.length)return '<div class="empty-state"><strong>Chưa có bài tập</strong></div>';
  return `<div style="margin-top:26px"><div class="section-heading"><div><h2>Kiểm tra nhanh</h2></div><span class="pill">${questions.length} câu</span></div><form id="quizForm">${questions.map((q,i)=>`<div class="quiz-card" data-q="${i}"><strong>${i+1}. ${esc(q.question)}</strong>${(q.options||[]).map((op,j)=>`<label class="quiz-option"><input type="radio" name="q${i}" value="${j}"> <span>${String.fromCharCode(65+j)}. ${esc(op)}</span></label>`).join('')}<div class="quiz-feedback hidden" id="feedback-${i}"></div></div>`).join('')}<button type="button" class="btn btn-primary" data-quiz-submit>Nộp bài </button><span id="quizScore" style="margin-left:12px;color:#3c6fac;font-weight:800"></span></form></div>`;
}
async function submitQuiz(){if(quizSubmitted)return;const questions=currentLesson.quiz||[];let correct=0;questions.forEach((q,i)=>{const selected=document.querySelector(`input[name="q${i}"]:checked`);const value=selected?Number(selected.value):-1;const isCorrect=value===Number(q.answer);if(isCorrect)correct++;const box=$(`#feedback-${i}`);box.classList.remove('hidden');box.classList.add(isCorrect?'good':'bad');box.textContent=`${isCorrect?'Chính xác!':'Chưa chính xác.'} ${q.explanation||''}`;});
  const score=questions.length?Math.round(correct/questions.length*100):0;$('#quizScore').textContent=`Kết quả: ${correct}/${questions.length} · ${score}/100`;quizSubmitted=true;
  try{await API.post('/api/progress',{lessonId:currentLesson.id,status:'in-progress',score});data.progress[currentLesson.id]={...(data.progress[currentLesson.id]||{}),score,bestScore:Math.max(Number(data.progress[currentLesson.id]?.bestScore||0),score)};toast('Đã lưu điểm.');}catch(e){toast(e.message,'error');}
}
async function completeLesson(){try{await API.post('/api/progress',{lessonId:currentLesson.id,status:'completed'});data.progress[currentLesson.id]={...(data.progress[currentLesson.id]||{}),status:'completed'};$('#completeBtn').innerHTML='<span class="btn-label">Đã xong</span> '+I('check');toast('Đã hoàn thành!');}catch(e){toast(e.message,'error');}}
function setupAudio(){audio.pause();audio.removeAttribute('src');audio.load();const src=currentLesson.audioUrl||'';if(src){audio.src=src;$('#audioStatus').textContent='Tệp audio';$('#playBtn').innerHTML=I('play');}else{$('#audioStatus').textContent='Giọng đọc máy';$('#playBtn').innerHTML=I('play');}$('#audioProgress').style.width='0%';$('#audioTime').textContent='00:00 / 00:00';}
$('#playBtn').addEventListener('click',async()=>{if(currentLesson?.audioUrl){if(audio.paused){try{await audio.play();$('#playBtn').innerHTML=I('pause');}catch(e){toast('Không thể phát tệp audio: '+e.message,'error');}}else{audio.pause();$('#playBtn').innerHTML=I('play');}}
 else {if(!('speechSynthesis'in window)){toast('Trình duyệt không hỗ trợ đọc văn bản.');return;}if(speechSynthesis.speaking){speechSynthesis.cancel();$('#playBtn').innerHTML=I('play');return;}const u=new SpeechSynthesisUtterance(currentLesson.content||currentLesson.title);u.lang='zh-CN';u.rate=Number($('#speedSelect').value);u.onend=()=>$('#playBtn').innerHTML=I('play');speechUtterance=u;speechSynthesis.speak(u);$('#playBtn').innerHTML=I('pause');}});
$('#speedSelect').addEventListener('change',()=>{audio.playbackRate=Number($('#speedSelect').value);if(speechSynthesis.speaking){speechSynthesis.cancel();toast('Nhấn phát lại để đổi tốc độ.');$('#playBtn').innerHTML=I('play');}});
$('#volumeRange').addEventListener('input',e=>audio.volume=Number(e.target.value));audio.addEventListener('timeupdate',()=>{const pct=audio.duration?audio.currentTime/audio.duration*100:0;$('#audioProgress').style.width=pct+'%';$('#audioTime').textContent=`${formatDuration(audio.currentTime)} / ${formatDuration(audio.duration)}`;});audio.addEventListener('loadedmetadata',()=>$('#audioTime').textContent=`00:00 / ${formatDuration(audio.duration)}`);audio.addEventListener('ended',()=>$('#playBtn').innerHTML=I('play'));
$('#audioTrack').addEventListener('click',e=>{if(!currentLesson?.audioUrl||!audio.duration)return;const r=e.currentTarget.getBoundingClientRect();audio.currentTime=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*audio.duration;});
function setupSplitter(){const workspace=$('#splitWorkspace'),splitter=$('#splitter');let drag=false;const key='road-hsk-split';const saved=Number(localStorage.getItem(key));if(saved>=25&&saved<=75)workspace.style.gridTemplateColumns=`minmax(280px,${saved}fr) 7px minmax(270px,${100-saved}fr)`;
  const move=e=>{if(!drag)return;const rect=workspace.getBoundingClientRect();const x=e.clientX-rect.left;const pct=Math.max(25,Math.min(75,x/rect.width*100));workspace.style.gridTemplateColumns=`minmax(280px,${pct}fr) 7px minmax(270px,${100-pct}fr)`;localStorage.setItem(key,String(pct));};
  splitter.onpointerdown=e=>{drag=true;splitter.classList.add('dragging');splitter.setPointerCapture(e.pointerId);};splitter.onpointermove=move;splitter.onpointerup=()=>{drag=false;splitter.classList.remove('dragging');};splitter.onpointercancel=()=>{drag=false;splitter.classList.remove('dragging');};
}

let lessonFontSize=20;
function applyLessonFont(){const stored=Number(localStorage.getItem('road-hsk-lesson-font'));if(stored>=17&&stored<=26)lessonFontSize=stored;const copy=$('#lessonContent')?.querySelector('.lesson-copy');if(copy)copy.style.fontSize=`${lessonFontSize}px`;}
function setupLearnControls(){
  const expandBtn=$('#expandBtn');
  const setExpand=active=>{document.body.classList.toggle('expand-mode',active);expandBtn.innerHTML=I(active?'compress':'expand');expandBtn.setAttribute('aria-pressed',String(active));expandBtn.title=active?'Thu nhỏ (F)':'Mở rộng (F)';localStorage.setItem('road-hsk-expand',active?'1':'0');};
  setExpand(localStorage.getItem('road-hsk-expand')==='1');
  expandBtn.addEventListener('click',async()=>{const active=!document.body.classList.contains('expand-mode');setExpand(active);if(active&&document.documentElement.requestFullscreen&&!document.fullscreenElement){try{await document.documentElement.requestFullscreen();}catch(_){}}else if(!active&&document.fullscreenElement){try{await document.exitFullscreen();}catch(_){}}});
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&document.body.classList.contains('expand-mode'))setExpand(false);});
  document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){const el=e.target;if(el?.matches('input,textarea,select')||el?.isContentEditable)return;e.preventDefault();expandBtn.click();}});

  const zoomKey='road-hsk-lesson-font';const stored=Number(localStorage.getItem(zoomKey));if(stored>=17&&stored<=26)lessonFontSize=stored;applyLessonFont();
  $('#zoomOutBtn').onclick=()=>{lessonFontSize=Math.max(17,lessonFontSize-1);localStorage.setItem(zoomKey,String(lessonFontSize));applyLessonFont();};
  $('#zoomInBtn').onclick=()=>{lessonFontSize=Math.min(26,lessonFontSize+1);localStorage.setItem(zoomKey,String(lessonFontSize));applyLessonFont();};

  const workspace=$('#splitWorkspace'),collapseBtn=$('#collapseVocabBtn');
  const setCollapsed=collapsed=>{workspace.classList.toggle('vocab-collapsed',collapsed);collapseBtn.classList.toggle('collapsed',collapsed);collapseBtn.innerHTML=I(collapsed?'back':'chevron');collapseBtn.title=collapsed?'Mở rộng từ vựng':'Thu gọn từ vựng';collapseBtn.setAttribute('aria-pressed',String(collapsed));localStorage.setItem('road-hsk-vocab-collapsed',collapsed?'1':'0');};
  setCollapsed(localStorage.getItem('road-hsk-vocab-collapsed')==='1');collapseBtn.onclick=()=>setCollapsed(!workspace.classList.contains('vocab-collapsed'));
}
init();
