import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { sanitizeLessonContent } from '../lib/lesson-content.js';

dotenv.config();
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const connectionString=process.env.DATABASE_URL;
if(!connectionString)throw new Error('DATABASE_URL is required.');
const pool=new Pool({connectionString,ssl:process.env.NODE_ENV==='production'?{rejectUnauthorized:false}:undefined});
const sourcePath=path.join(root,'data','db.json');

try {
  const legacy=JSON.parse(await fs.readFile(sourcePath,'utf8'));
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    for(const user of legacy.users||[]){
      await client.query(`INSERT INTO users (id,username,password_hash,role,access,created_at)
        VALUES ($1,$2,$3,$4,$5::jsonb,$6) ON CONFLICT (id) DO NOTHING`,
      [user.id,user.username,user.passwordHash,user.role,JSON.stringify(user.role==='student'&&!Array.isArray(user.access)?['hsk3','hsk4','hsk5','hsk6']:(user.access||[])),user.createdAt||new Date().toISOString()]);
    }
    for(const lesson of legacy.lessons||[]){
      await client.query(`INSERT INTO lessons
        (id,course_id,book_type,unit_title,section_title,title,subtitle,content,pinyin,translation,audio_url,image_url,vocabulary,quiz,intro_questions,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16)
        ON CONFLICT (id) DO NOTHING`,
      [lesson.id,lesson.courseId,lesson.bookType,lesson.unitTitle,lesson.sectionTitle||'',lesson.title,lesson.subtitle||'',
        sanitizeLessonContent(lesson.content||''),lesson.pinyin||'',lesson.translation||'',lesson.audioUrl||'',lesson.imageUrl||'',
        JSON.stringify(lesson.vocabulary||[]),JSON.stringify(lesson.quiz||[]),JSON.stringify(lesson.introQuestions||[]),lesson.createdAt||new Date().toISOString()]);
    }
    for(const task of legacy.hskkTasks||[]){
      await client.query(`INSERT INTO hskk_tasks
        (id,level,type,title,prompt,reference_text,audio_url,image_url,prep_sec,answer_sec,rubric,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
      [task.id,Number(task.level),task.type,task.title,task.prompt,task.referenceText||'',task.audioUrl||'',task.imageUrl||'',
        Number(task.prepSec||60),Number(task.answerSec||90),task.rubric||'',task.createdAt||new Date().toISOString()]);
    }
    for(const [userId,lessons] of Object.entries(legacy.progress||{})){
      for(const [lessonId,row] of Object.entries(lessons||{})){
        await client.query(`INSERT INTO student_progress (user_id,lesson_id,status,score,best_score,updated_at)
          VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id,lesson_id) DO NOTHING`,
        [userId,lessonId,row.status||'in-progress',row.score??null,row.bestScore??null,row.updatedAt||new Date().toISOString()]);
      }
    }
    for(const result of legacy.speakingResults||[]){
      await client.query(`INSERT INTO speaking_results
        (id,user_id,username,task_id,level,transcript,duration_ms,evaluation,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) ON CONFLICT (id) DO NOTHING`,
      [result.id,result.userId,result.username,result.taskId||null,Number(result.level),result.transcript||'',result.durationMs||null,
        JSON.stringify(result.evaluation||{}),result.createdAt||new Date().toISOString()]);
    }
    for(const annotation of legacy.lessonAnnotations||[]){
      await client.query(`INSERT INTO lesson_annotations
        (id,user_id,lesson_id,annotation_type,selected_text,start_offset,end_offset,prefix_context,suffix_context,note_text,color,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
      [annotation.id,annotation.userId,annotation.lessonId,annotation.annotation_type,annotation.selected_text,
        annotation.start_offset,annotation.end_offset,annotation.prefix_context||'',annotation.suffix_context||'',
        annotation.note_text||'',annotation.color||'#EFFF00',annotation.created_at||new Date().toISOString(),annotation.updated_at||new Date().toISOString()]);
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({users:legacy.users?.length||0,lessons:legacy.lessons?.length||0,hskkTasks:legacy.hskkTasks?.length||0,progressUsers:Object.keys(legacy.progress||{}).length,speakingResults:legacy.speakingResults?.length||0}));
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
