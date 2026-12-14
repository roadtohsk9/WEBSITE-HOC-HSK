import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function unusedPort(){
  const server=net.createServer();
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const {port}=server.address();
  await new Promise(resolve=>server.close(resolve));
  return port;
}

test('local HTTP flows preserve lesson, user, quiz and private annotation data across restart', {timeout:30000}, async t=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'road-hsk-test-'));
  const dbPath=path.join(temp,'db.json');
  const uploadPath=path.join(temp,'uploads');
  const fixture=JSON.parse(await fs.readFile(path.join(root,'data','db.json'),'utf8'));
  const admin=fixture.users.find(user=>user.role==='admin');
  const password=`Test-${crypto.randomUUID()}-Long!`;
  admin.username='test-admin';
  admin.passwordHash=await bcrypt.hash(password,4);
  await fs.writeFile(dbPath,JSON.stringify(fixture));
  const port=await unusedPort();
  const base=`http://127.0.0.1:${port}`;
  let child;
  const start=async()=>{
    child=spawn(process.execPath,[path.join(root,'server.js')],{
      cwd:root,
      env:{...process.env,NODE_ENV:'test',PORT:String(port),SESSION_SECRET:'test-session-secret-with-sufficient-length',LOCAL_DB_FILE:dbPath,LOCAL_UPLOAD_DIR:uploadPath,DATABASE_URL:'',SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',SUPABASE_SERVER_KEY:''},
      stdio:['ignore','pipe','pipe']
    });
    let output='';
    child.stdout.on('data',chunk=>{output+=chunk.toString();});
    child.stderr.on('data',chunk=>{output+=chunk.toString();});
    for(let i=0;i<100;i++){
      if(child.exitCode!==null)throw new Error(`Test server exited: ${output}`);
      try{const response=await fetch(`${base}/api/health`);if(response.ok)return;}
      catch{}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error(`Test server did not start: ${output}`);
  };
  const stop=async()=>{
    if(!child||child.exitCode!==null)return;
    child.kill();
    await new Promise(resolve=>child.once('exit',resolve));
  };
  const request=async(url,options={})=>{
    const response=await fetch(`${base}${url}`,options);
    const payload=await response.json().catch(()=>({}));
    return{response,payload};
  };
  const login=async(username,pass)=>{
    const {response,payload}=await request('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password:pass})});
    assert.equal(response.status,200);
    return response.headers.get('set-cookie').split(';')[0];
  };

  t.after(async()=>{await stop();await fs.rm(temp,{recursive:true,force:true});});
  await start();
  const health=await request('/api/health');
  assert.deepEqual(health.payload,{ok:true,app:'ROAD TO HSK 9',database:'local-json'});
  for(const page of ['/','/admin','/admin.html','/learn','/learn.html','/hskk','/hskk.html']){
    const {response}=await request(page);
    assert.equal(response.status,200,page);
  }
  assert.equal((await request('/api/admin/users')).response.status,401);
  const adminCookie=await login('test-admin',password);
  const headers={'content-type':'application/json',cookie:adminCookie};
  const initial=(await request('/api/data',{headers})).payload;
  const sourceLesson=initial.lessons[0];
  assert.ok(sourceLesson);

  const imageForm=new FormData();
  imageForm.append('bucket','lesson-media');
  imageForm.append('file',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'tiny.png');
  const uploaded=await request('/api/admin/upload',{method:'POST',headers:{cookie:adminCookie},body:imageForm});
  assert.equal(uploaded.response.status,200,JSON.stringify(uploaded.payload));
  assert.equal((await request(uploaded.payload.url)).response.status,200);
  const wav=Buffer.alloc(44);
  wav.write('RIFF',0);wav.writeUInt32LE(36,4);wav.write('WAVE',8);wav.write('fmt ',12);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);
  wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(0,40);
  const audioForm=new FormData();
  audioForm.append('bucket','hskk-media');
  audioForm.append('file',new Blob([wav],{type:'audio/wav'}),'sample.wav');
  const audioUploaded=await request('/api/admin/upload',{method:'POST',headers:{cookie:adminCookie},body:audioForm});
  assert.equal(audioUploaded.response.status,200,JSON.stringify(audioUploaded.payload));
  assert.equal(audioUploaded.payload.mimeType,'audio/wav');

  const lessonPayload={courseId:'hsk3',bookType:'textbook',unitTitle:'API test',title:'Sanitized lesson',content:'<p style="text-align:center" onclick="bad()">你好 <strong>中文</strong></p><script>bad()</script>',introQuestions:['你觉得什么最重要？'],pinyin:'nǐ hǎo',translation:'Xin chào',vocabulary:[],quiz:[]};
  const created=await request('/api/admin/lessons',{method:'POST',headers,body:JSON.stringify(lessonPayload)});
  assert.equal(created.response.status,201,JSON.stringify(created.payload));
  const lessonId=created.payload.lesson.id;
  assert.equal(created.payload.lesson.content,'<p style="text-align:center">你好 <strong>中文</strong></p>');
  const update=await request(`/api/admin/lessons/${lessonId}`,{method:'PUT',headers,body:JSON.stringify({...lessonPayload,content:'<p>更新后的内容</p>',introQuestions:['问题一','问题二']})});
  assert.equal(update.response.status,200);
  const dataAfterUpdate=(await request('/api/data',{headers})).payload;
  assert.equal(dataAfterUpdate.lessons.find(item=>item.id===lessonId).content,'<p>更新后的内容</p>');
  assert.deepEqual(dataAfterUpdate.lessons.find(item=>item.id===lessonId).introQuestions,['问题一','问题二']);

  const taskBody={level:4,type:'answer',title:'API task',prompt:'请回答问题。',prepSec:30,answerSec:45};
  const taskCreated=await request('/api/admin/hskk',{method:'POST',headers,body:JSON.stringify(taskBody)});
  assert.equal(taskCreated.response.status,201);
  const taskId=taskCreated.payload.task.id;
  assert.equal((await request(`/api/admin/hskk/${taskId}`,{method:'PUT',headers,body:JSON.stringify({...taskBody,title:'Updated task'})})).response.status,200);

  const usersBefore=(await request('/api/admin/users',{headers})).payload.users;
  assert.ok(usersBefore.every(user=>!Object.hasOwn(user,'passwordHash')));
  const studentCreated=await request('/api/admin/users',{method:'POST',headers,body:JSON.stringify({username:'api-student',password:'Student-Password-123!',access:['hsk3']})});
  assert.equal(studentCreated.response.status,201);
  const studentId=studentCreated.payload.user.id;

  const lessonText=sourceLesson.content.replace(/<br\s*\/?>/gi,'').replace(/<[^>]+>/g,'');
  const selected='自律是一种重要的能力';
  const startOffset=lessonText.indexOf(selected);
  const noteCreated=await request(`/api/lessons/${sourceLesson.id}/annotations`,{method:'POST',headers,body:JSON.stringify({annotation_type:'note',selected_text:selected,start_offset:startOffset,end_offset:startOffset+selected.length,prefix_context:lessonText.slice(Math.max(0,startOffset-48),startOffset),suffix_context:lessonText.slice(startOffset+selected.length,startOffset+selected.length+48),note_text:'Ý chính của đoạn.'})});
  assert.equal(noteCreated.response.status,201,JSON.stringify(noteCreated.payload));
  const annotationId=noteCreated.payload.annotation.id;
  const highlightText='面对困难时';
  const highlightOffset=lessonText.indexOf(highlightText);
  const highlightCreated=await request(`/api/lessons/${sourceLesson.id}/annotations`,{method:'POST',headers,body:JSON.stringify({annotation_type:'highlight',selected_text:highlightText,start_offset:highlightOffset,end_offset:highlightOffset+highlightText.length,prefix_context:lessonText.slice(Math.max(0,highlightOffset-48),highlightOffset),suffix_context:lessonText.slice(highlightOffset+highlightText.length,highlightOffset+highlightText.length+48)})});
  assert.equal(highlightCreated.response.status,201,JSON.stringify(highlightCreated.payload));
  const highlightId=highlightCreated.payload.annotation.id;
  const studentCookie=await login('api-student','Student-Password-123!');
  const studentHeaders={cookie:studentCookie};
  assert.deepEqual((await request(`/api/lessons/${sourceLesson.id}/annotations`,{headers:studentHeaders})).payload.annotations,[]);
  assert.equal((await request('/api/admin/users',{headers:studentHeaders})).response.status,403);
  assert.equal((await request(`/api/lessons/${sourceLesson.id}/annotations/${annotationId}`,{method:'PUT',headers:{...studentHeaders,'content-type':'application/json'},body:JSON.stringify({note_text:'not mine'})})).response.status,404);

  const studentLesson=initial.lessons.find(item=>item.quiz?.length);
  const studentData=(await request('/api/data',{headers:studentHeaders})).payload;
  assert.equal(Object.hasOwn(studentData.lessons.find(item=>item.id===studentLesson.id).quiz[0],'answer'),false);
  const answers=studentLesson.quiz.map(question=>({selected:Number(question.answer)}));
  const progress=await request('/api/progress',{method:'POST',headers:{...studentHeaders,'content-type':'application/json'},body:JSON.stringify({lessonId:studentLesson.id,status:'completed',answers})});
  assert.equal(progress.response.status,200,JSON.stringify(progress.payload));
  assert.equal(progress.payload.progress.score,100);

  await stop();
  await start();
  const restartedCookie=await login('test-admin',password);
  const restartedHeaders={'content-type':'application/json',cookie:restartedCookie};
  const restartedData=(await request('/api/data',{headers:restartedHeaders})).payload;
  assert.equal(restartedData.lessons.find(item=>item.id===lessonId).content,'<p>更新后的内容</p>');
  assert.equal((await request(`/api/lessons/${sourceLesson.id}/annotations`,{headers:restartedHeaders})).payload.annotations.length,2);
  assert.equal(restartedData.hskkTasks.find(item=>item.id===taskId)?.title,'Updated task');

  assert.equal((await request(`/api/lessons/${sourceLesson.id}/annotations/${annotationId}`,{method:'PUT',headers:restartedHeaders,body:JSON.stringify({note_text:'Đã sửa ghi chú.'})})).response.status,200);
  assert.equal((await request(`/api/lessons/${sourceLesson.id}/annotations/${highlightId}`,{method:'DELETE',headers:restartedHeaders})).response.status,200);
  assert.equal((await request(`/api/lessons/${sourceLesson.id}/annotations/${annotationId}`,{method:'DELETE',headers:restartedHeaders})).response.status,200);
  assert.equal((await request(`/api/admin/lessons/${lessonId}`,{method:'DELETE',headers:restartedHeaders})).response.status,200);
  assert.equal((await request(`/api/admin/hskk/${taskId}`,{method:'DELETE',headers:restartedHeaders})).response.status,200);
  assert.equal((await request(`/api/admin/users/${studentId}`,{method:'DELETE',headers:restartedHeaders})).response.status,200);
  assert.ok(!(await request('/api/data',{headers:restartedHeaders})).payload.hskkTasks.some(item=>item.id===taskId));
});
