const $ = s=>document.querySelector(s);
let data, user, currentLesson, currentBook='textbook', speechUtterance=null, quizSubmitted=false;
let annotations=[], pendingSelection=null;
const audio=$('#lessonAudio');
async function init(){
  try{user=await currentUser();if(!user){bindLogin();return;}if(user.role==='admin'){location.href='/admin.html';return;}
    $('#loginScreen').classList.add('hidden');$('#appShell').classList.remove('hidden');$('#usernameLabel').textContent=user.username;$('#avatar').textContent=initials(user.username);$('#logoutBtn').onclick=logout;$('#backBtn').onclick=()=>location.href='/';
    data=await API.get('/api/data');const id=new URLSearchParams(location.search).get('id');currentLesson=id?data.lessons.find(l=>l.id===id):data.lessons[0];
    if(!currentLesson){$('#lessonContent').innerHTML=`<div class="empty-state"><strong>${id?'Bài học chưa được mở':'Chưa có bài học'}</strong></div>`;return;}
    currentBook=currentLesson.bookType||'textbook';await renderLesson();setupAudio();setupSplitter();setupLearnControls();setupAnnotations();
    $('#textbookBtn').onclick=()=>switchBook('textbook');$('#workbookBtn').onclick=()=>switchBook('workbook');$('#vocabSearch').addEventListener('input',renderVocab);
    $('#completeBtn').onclick=completeLesson;
  }catch(e){toast(e.message,'error');bindLogin();}
}
function bindLogin(){$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();$('#loginError').textContent='';try{await API.post('/api/auth/login',{username:$('#username').value,password:$('#password').value});location.reload();}catch(err){$('#loginError').textContent=err.message;}});}
async function switchBook(type){
  const unit=currentLesson.unitTitle;const candidate=data.lessons.find(l=>l.courseId===currentLesson.courseId&&l.unitTitle===unit&&l.bookType===type);
  if(!candidate){toast(type==='workbook'?'Chưa có sách bài tập.':'Không tìm thấy giáo trình tương ứng.');return;}
  currentLesson=candidate;currentBook=type;quizSubmitted=false;$('#textbookBtn').classList.toggle('active',type==='textbook');$('#workbookBtn').classList.toggle('active',type==='workbook');await renderLesson();setupAudio();
}
async function renderLesson(){
  const l=currentLesson;$('#courseCrumb').textContent=l.courseId.toUpperCase()+' · '+(l.bookType==='workbook'?'SÁCH BÀI TẬP':'GIÁO TRÌNH');$('#lessonTitle').textContent=l.title;
  $('#textbookBtn').classList.toggle('active',l.bookType==='textbook');$('#workbookBtn').classList.toggle('active',l.bookType==='workbook');
  const textLabel=l.bookType==='workbook'?'<span class="workbook-badge">SÁCH BÀI TẬP</span>':'';
  let image=l.imageUrl?`<img class="task-media" src="${esc(l.imageUrl)}" alt="Minh họa bài học">`:'';
  const introQuestions=Array.isArray(l.introQuestions)?l.introQuestions.filter(Boolean):[];
  $('#lessonContent').innerHTML=`${textLabel}<div class="eyebrow">${esc(l.unitTitle||'BÀI HỌC')} ${l.sectionTitle?'· '+esc(l.sectionTitle):''}</div><h2>${esc(l.title)}</h2>${l.subtitle?`<p class="muted" style="margin-top:-8px">${esc(l.subtitle)}</p>`:''}${image}${introQuestions.length?`<section class="intro-questions"><h3>Câu hỏi đầu bài</h3><ol>${introQuestions.map(q=>`<li>${esc(q)}</li>`).join('')}</ol></section>`:''}<div class="lesson-copy">${sanitizeLessonHTML(l.content||'Đang cập nhật.')}</div>${l.pinyin?`<div class="pinyin-text"><b>Pinyin</b><br>${esc(l.pinyin)}</div>`:''}${l.translation?`<div class="lesson-translation"><b>Nghĩa</b><br>${esc(l.translation)}</div>`:''}${renderQuiz(l.quiz||[])}`;
  const copy=$('#lessonContent').querySelector('.lesson-copy');
  if(copy) copy.dataset.originalHtml=copy.innerHTML;
  await loadAnnotations();
  $('#vocabCount').textContent=`${(l.vocabulary||[]).length} từ`;renderVocab();
  $('#audioTitle').textContent=l.bookType==='workbook'?'Audio bài tập':'Audio bài khóa';$('#audioStatus').textContent=l.audioUrl?'Tệp audio':'Giọng đọc máy';
  const p=data.progress[l.id];$('#completeBtn').innerHTML=(p?.status==='completed'?`<span class="btn-label">Đã xong</span> `:`<span class="btn-label">Hoàn thành</span> `)+I('check');
  $('#lessonFootnote').textContent=`${l.courseId.toUpperCase()} · ${l.unitTitle||''}`;
  $('#lessonContent').querySelectorAll('[data-quiz-submit]').forEach(b=>b.addEventListener('click',submitQuiz));
  applyLessonFont();
}
function sanitizeLessonHTML(value=''){
  const allowed=new Set(['P','DIV','BR','STRONG','B','EM','I','U','UL','OL','LI','H2','H3','H4','BLOCKQUOTE']);
  const source=String(value??'');
  const decoded=document.createElement('textarea');
  let html=source;
  for(let i=0;i<2&&/&(?:amp;)?lt;\/?(?:p|div|br|strong|b|em|i|u|ul|ol|li|h[2-4]|blockquote)\b/i.test(html);i++){decoded.innerHTML=html;html=decoded.value;}
  if(!/<\/?(?:p|div|br|strong|b|em|i|u|ul|ol|li|h[2-4]|blockquote)(?:\s|>|\/)/i.test(html)){
    html=html.replace(/\r\n?/g,'\n').split(/\n{2,}/).map(block=>`<p>${esc(block).replace(/\n/g,'<br>')||'<br>'}</p>`).join('');
  }
  const parsed=new DOMParser().parseFromString(html,'text/html');
  const copy=node=>{
    if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.nodeValue||'');
    if(node.nodeType!==Node.ELEMENT_NODE)return document.createDocumentFragment();
    if(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH'].includes(node.tagName))return document.createDocumentFragment();
    const fragment=document.createDocumentFragment();
    if(!allowed.has(node.tagName)){node.childNodes.forEach(child=>fragment.append(copy(child)));return fragment;}
    const clean=document.createElement(node.tagName.toLowerCase());
    if(['P','DIV','H2','H3','H4','BLOCKQUOTE'].includes(node.tagName)){
      const align=(node.style.textAlign||'').toLowerCase();
      if(['left','center','right','justify'].includes(align))clean.style.textAlign=align;
    }
    node.childNodes.forEach(child=>clean.append(copy(child)));
    fragment.append(clean);
    return fragment;
  };
  const output=document.createElement('div');
  parsed.body.childNodes.forEach(node=>output.append(copy(node)));
  return output.innerHTML;
}
function renderVocab(){const filter=($('#vocabSearch').value||'').trim().toLowerCase();const rows=(currentLesson.vocabulary||[]).filter(v=>`${v.hanzi} ${v.pinyin} ${v.meaning} ${v.example}`.toLowerCase().includes(filter));
  $('#vocabContent').innerHTML=rows.length?`<table class="vocab-table"><thead><tr><th>词语</th><th>PINYIN · NGHĨA · VÍ DỤ</th></tr></thead><tbody>${rows.map(v=>`<tr><td>${esc(v.hanzi)}<small>${esc(v.pinyin)}</small></td><td><b style="color:#4c6280">${esc(v.meaning)}</b>${v.example?`<small style="margin-top:5px;color:#8c9bb0">${esc(v.example)}</small>`:''}</td></tr>`).join('')}</tbody></table>`:'<div class="empty-state">Không có kết quả.</div>';
}
function setupAnnotations(){
  const toolbar=document.createElement('div');
  toolbar.className='annotation-toolbar hidden';
  toolbar.innerHTML=`<button type="button" data-annotation-highlight><span class="annotation-color-chip" aria-hidden="true"></span>Tô sáng</button><button type="button" data-annotation-note>${I('pencil')}Ghi chú</button>`;
  document.body.append(toolbar);
  const popover=document.createElement('div');
  popover.className='annotation-popover hidden';
  popover.innerHTML='<label for="annotationNoteText">Ghi chú</label><textarea id="annotationNoteText" rows="4" maxlength="4000" placeholder="Viết ghi chú cho đoạn đã chọn..."></textarea><div><button type="button" data-note-cancel>Hủy</button><button type="button" data-note-save>Lưu</button></div>';
  document.body.append(popover);
  const list=document.createElement('section');
  list.className='annotation-list';
  list.innerHTML='<div class="section-heading"><h3>Ghi chú &amp; tô sáng</h3></div><div data-annotation-list></div>';
  $('#vocabPane').append(list);
  renderAnnotations();
  const root=$('#lessonContent');
  root.addEventListener('mouseup',event=>{if(event.target.closest('.annotation-toolbar,.annotation-popover'))return;setTimeout(()=>captureSelection(event.target.closest('.lesson-copy'),toolbar),0);});
  root.addEventListener('touchend',event=>setTimeout(()=>captureSelection(event.target.closest('.lesson-copy'),toolbar),0),{passive:true});
  root.addEventListener('keyup',event=>setTimeout(()=>captureSelection(event.target.closest('.lesson-copy'),toolbar),0));
  document.addEventListener('mousedown',event=>{if(!event.target.closest('.annotation-toolbar,.annotation-popover,#lessonContent')){toolbar.classList.add('hidden');popover.classList.add('hidden');pendingSelection=null;}});
  toolbar.querySelector('[data-annotation-highlight]').onclick=()=>saveAnnotation('highlight');
  toolbar.querySelector('[data-annotation-note]').onclick=()=>openNotePopover(popover);
  popover.querySelector('[data-note-cancel]').onclick=()=>popover.classList.add('hidden');
  popover.querySelector('[data-note-save]').onclick=saveNote;
  list.addEventListener('click',async event=>{
    const button=event.target.closest('[data-annotation-action]');
    if(!button)return;
    const annotation=annotations.find(item=>item.id===button.dataset.annotationId);
    if(!annotation)return;
    if(button.dataset.annotationAction==='edit'){
      pendingSelection={...annotation,start:annotation.start_offset,end:annotation.end_offset};
      openNotePopover(popover,annotation);
    }else{
      try{await API.del(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations/${encodeURIComponent(annotation.id)}`);annotations=annotations.filter(item=>item.id!==annotation.id);renderAnnotations();}
      catch(error){toast(error.message,'error');}
    }
  });
}
function captureSelection(root,toolbar){
  if(!root)return toolbar.classList.add('hidden');
  const selection=window.getSelection();
  if(!selection||selection.isCollapsed||!selection.toString().trim())return toolbar.classList.add('hidden');
  const range=selection.getRangeAt(0);
  if(!root.contains(range.commonAncestorContainer))return toolbar.classList.add('hidden');
  const start=offsetForPoint(root,range.startContainer,range.startOffset);
  const end=offsetForPoint(root,range.endContainer,range.endOffset);
  if(start==null||end==null||end<=start)return toolbar.classList.add('hidden');
  const text=root.textContent||'';
  pendingSelection={selected_text:text.slice(start,end),start,end,prefix_context:text.slice(Math.max(0,start-48),start),suffix_context:text.slice(end,end+48)};
  const rect=range.getBoundingClientRect();
  toolbar.style.left=`${Math.max(8,Math.min(window.innerWidth-toolbar.offsetWidth-8,rect.left+rect.width/2-toolbar.offsetWidth/2))}px`;
  toolbar.style.top=`${Math.max(8,rect.top-44)}px`;
  toolbar.classList.remove('hidden');
}
function offsetForPoint(root,target,offset){
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let total=0,node;
  while((node=walker.nextNode())){
    if(node===target)return total+Math.min(offset,node.nodeValue.length);
    total+=node.nodeValue.length;
  }
  return null;
}
async function loadAnnotations(){
  annotations=[];
  if(!currentLesson)return;
  try{
    const result=await API.get(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations`);
    annotations=Array.isArray(result.annotations)?result.annotations:[];
    renderAnnotations();
  }catch(error){toast(error.message,'error');}
}
function resolveAnnotationRange(root,annotation){
  const text=root.textContent||'';
  const selected=String(annotation.selected_text||'');
  if(!selected)return null;
  const start=Number(annotation.start_offset),end=Number(annotation.end_offset);
  if(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>start&&text.slice(start,end)===selected){
    const prefix=String(annotation.prefix_context||''),suffix=String(annotation.suffix_context||'');
    const prefixMatches=!prefix||text.slice(Math.max(0,start-prefix.length),start)===prefix;
    const suffixMatches=!suffix||text.slice(end,end+suffix.length)===suffix;
    if(prefixMatches&&suffixMatches)return{start,end};
  }
  const matches=[],contextMatches=[];
  let cursor=0,index;
  while((index=text.indexOf(selected,cursor))!==-1){
    const prefix=String(annotation.prefix_context||'');
    const suffix=String(annotation.suffix_context||'');
    matches.push(index);
    if(text.slice(Math.max(0,index-prefix.length),index)===prefix&&text.slice(index+selected.length,index+selected.length+suffix.length)===suffix)contextMatches.push(index);
    cursor=index+1;
  }
  const candidates=contextMatches.length?contextMatches:matches;
  if(candidates.length!==1)return null;
  return{start:candidates[0],end:candidates[0]+selected.length};
}
function wrapTextRange(root,start,end,annotationId){
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const nodes=[];let total=0,node;
  while((node=walker.nextNode())){const nodeStart=total,nodeEnd=total+node.nodeValue.length;total=nodeEnd;if(nodeEnd>start&&nodeStart<end&&!node.parentElement.closest('mark'))nodes.push({node,nodeStart,nodeEnd});}
  nodes.reverse().forEach(({node:part,nodeStart,nodeEnd})=>{
    const from=Math.max(start,nodeStart)-nodeStart,to=Math.min(end,nodeEnd)-nodeStart;
    if(to<=from)return;
    if(to<part.length)part.splitText(to);
    const selected=from?part.splitText(from):part;
    const mark=document.createElement('mark');
    mark.className='annotation-highlight';
    mark.dataset.annotationId=annotationId;
    selected.parentNode.insertBefore(mark,selected);
    mark.append(selected);
  });
}
function renderAnnotations(){
  const root=$('#lessonContent .lesson-copy');
  if(!root)return;
  root.innerHTML=root.dataset.originalHtml||root.innerHTML;
  const highlights=annotations.filter(item=>item.annotation_type==='highlight').map(item=>({item,range:resolveAnnotationRange(root,item)})).filter(entry=>entry.range).sort((a,b)=>b.range.start-a.range.start);
  highlights.forEach(({item,range})=>wrapTextRange(root,range.start,range.end,item.id));
  const container=$('[data-annotation-list]');
  if(!container)return;
  container.innerHTML=annotations.length?annotations.map(item=>`<article class="annotation-item"><p>${esc(item.selected_text)}</p>${item.annotation_type==='note'?`<small>${esc(item.note_text||'')}</small>`:'<small>Tô sáng</small>'}<div>${item.annotation_type==='note'?`<button type="button" data-annotation-action="edit" data-annotation-id="${esc(item.id)}">Sửa</button>`:''}<button type="button" data-annotation-action="delete" data-annotation-id="${esc(item.id)}">Xóa</button></div></article>`).join(''):'<p class="muted">Chưa có ghi chú hoặc đoạn tô sáng.</p>';
}
async function saveAnnotation(type,noteText=''){
  if(!pendingSelection)return;
  const payload={annotation_type:type,selected_text:pendingSelection.selected_text,start_offset:pendingSelection.start,end_offset:pendingSelection.end,prefix_context:pendingSelection.prefix_context,suffix_context:pendingSelection.suffix_context,note_text:noteText,color:'#EFFF00'};
  try{const result=await API.post(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations`,payload);annotations.push(result.annotation);renderAnnotations();document.querySelector('.annotation-toolbar')?.classList.add('hidden');document.querySelector('.annotation-popover')?.classList.add('hidden');pendingSelection=null;}
  catch(error){toast(error.message,'error');}
}
function openNotePopover(popover,annotation=null){
  if(!pendingSelection)return;
  const rect=window.getSelection()?.rangeCount?window.getSelection().getRangeAt(0).getBoundingClientRect():null;
  popover.style.left=rect?`${Math.max(8,Math.min(window.innerWidth-300,rect.left))}px`:`${Math.max(8,window.innerWidth/2-145)}px`;
  popover.style.top=rect?`${Math.min(window.innerHeight-180,rect.bottom+8)}px`:`${Math.max(8,window.innerHeight/2-90)}px`;
  popover.querySelector('textarea').value=annotation?.note_text||'';
  popover.dataset.annotationId=annotation?.id||'';
  popover.classList.remove('hidden');
}
async function saveNote(){
  if(!pendingSelection)return;
  const popover=document.querySelector('.annotation-popover');
  const noteText=popover.querySelector('textarea').value.trim();
  if(!noteText){toast('Vui lòng nhập nội dung ghi chú.','error');return;}
  const id=popover.dataset.annotationId;
  if(!id)return saveAnnotation('note',noteText);
  try{const result=await API.put(`/api/lessons/${encodeURIComponent(currentLesson.id)}/annotations/${encodeURIComponent(id)}`,{note_text:noteText});annotations=annotations.map(item=>item.id===id?result.annotation:item);renderAnnotations();popover.classList.add('hidden');pendingSelection=null;}
  catch(error){toast(error.message,'error');}
}
function renderQuiz(questions){if(!questions.length)return '<div class="empty-state"><strong>Chưa có bài tập</strong></div>';
  return `<div style="margin-top:26px"><div class="section-heading"><div><h2>Kiểm tra nhanh</h2></div><span class="pill">${questions.length} câu</span></div><form id="quizForm">${questions.map((q,i)=>`<div class="quiz-card" data-q="${i}"><strong>${i+1}. ${esc(q.question)}</strong>${(q.options||[]).map((op,j)=>`<label class="quiz-option"><input type="radio" name="q${i}" value="${j}"> <span>${String.fromCharCode(65+j)}. ${esc(op)}</span></label>`).join('')}<div class="quiz-feedback hidden" id="feedback-${i}"></div></div>`).join('')}<button type="button" class="btn btn-primary" data-quiz-submit>Nộp bài </button><span id="quizScore" style="margin-left:12px;color:#3c6fac;font-weight:800"></span></form></div>`;
}
async function submitQuiz(){
  if(quizSubmitted)return;
  const questions=currentLesson.quiz||[];
  const answers=questions.map((_,index)=>({selected:Number(document.querySelector(`input[name="q${index}"]:checked`)?.value??-1)}));
  try{
    const result=await API.post('/api/progress',{lessonId:currentLesson.id,status:'in-progress',answers});
    const graded=result.quizResult;
    if(!graded)throw new Error('Không nhận được kết quả chấm bài.');
    graded.answers.forEach((answer,index)=>{
      const correct=answer.selected===answer.correct;
      const box=$(`#feedback-${index}`);
      box.classList.remove('hidden');
      box.classList.add(correct?'good':'bad');
      box.textContent=`${correct?'Chính xác!':'Chưa chính xác.'} ${answer.explanation||''}`;
    });
    const score=graded.score;
    $('#quizScore').textContent=`Kết quả: ${graded.correctCount}/${graded.totalCount} · ${score}/100`;
    data.progress[currentLesson.id]={...(data.progress[currentLesson.id]||{}),...result.progress};
    quizSubmitted=true;
    toast('Đã lưu điểm.');
  }catch(error){toast(error.message,'error');}
}
async function completeLesson(){try{await API.post('/api/progress',{lessonId:currentLesson.id,status:'completed'});data.progress[currentLesson.id]={...(data.progress[currentLesson.id]||{}),status:'completed'};$('#completeBtn').innerHTML='<span class="btn-label">Đã xong</span> '+I('check');toast('Đã hoàn thành!');}catch(e){toast(e.message,'error');}}
function setupAudio(){audio.pause();audio.removeAttribute('src');audio.load();const src=currentLesson.audioUrl||'';if(src){audio.src=src;$('#audioStatus').textContent='Tệp audio';$('#playBtn').innerHTML=I('play');}else{$('#audioStatus').textContent='Giọng đọc máy';$('#playBtn').innerHTML=I('play');}$('#audioProgress').style.width='0%';$('#audioTime').textContent='00:00 / 00:00';}
$('#playBtn').addEventListener('click',async()=>{if(currentLesson?.audioUrl){if(audio.paused){try{await audio.play();$('#playBtn').innerHTML=I('pause');}catch(e){toast('Không thể phát tệp audio: '+e.message,'error');}}else{audio.pause();$('#playBtn').innerHTML=I('play');}}
 else {if(!('speechSynthesis'in window)){toast('Trình duyệt không hỗ trợ đọc văn bản.');return;}if(speechSynthesis.speaking){speechSynthesis.cancel();$('#playBtn').innerHTML=I('play');return;}const speakText=$('#lessonContent .lesson-copy')?.textContent||currentLesson.title;const u=new SpeechSynthesisUtterance(speakText);u.lang='zh-CN';u.rate=Number($('#speedSelect').value);u.onend=()=>$('#playBtn').innerHTML=I('play');speechUtterance=u;speechSynthesis.speak(u);$('#playBtn').innerHTML=I('pause');}});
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
