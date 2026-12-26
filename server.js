import express from 'express';
import session from 'express-session';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fileTypeFromBuffer } from 'file-type';
import { Pool } from 'pg';
import connectPgSimple from 'connect-pg-simple';
import { createClient } from '@supabase/supabase-js';
import { sanitizeLessonContent } from './lib/lesson-content.js';
import { parseTimeline, sanitizeGoals, defaultGoals, buildSummary, collectMistakes, sanitizeWordQuery, buildShadowingPrompt, buildWordPrompt, scoreDictation, gradeAnswers, dayKey, WORD_STATUSES } from './lib/learning.js';

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const isProduction = process.env.NODE_ENV === 'production';
if (isProduction) app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 3000);
const DB_FILE = !isProduction&&process.env.LOCAL_DB_FILE
  ? path.resolve(process.env.LOCAL_DB_FILE)
  : path.join(__dirname, 'data', 'db.json');
const UPLOAD_DIR = !isProduction&&process.env.LOCAL_UPLOAD_DIR
  ? path.resolve(process.env.LOCAL_UPLOAD_DIR)
  : path.join(__dirname, 'uploads');
const databaseUrl = process.env.DATABASE_URL;
if (isProduction && !databaseUrl) throw new Error('Production cần DATABASE_URL trỏ tới Supabase PostgreSQL.');
if (isProduction && String(process.env.SESSION_SECRET||'').length<32) throw new Error('Production cần SESSION_SECRET dài ít nhất 32 ký tự.');
if (isProduction && !(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVER_KEY)) throw new Error('Production cần SUPABASE_SERVICE_ROLE_KEY để lưu media.');
if (isProduction && !process.env.SUPABASE_URL) throw new Error('Production cần SUPABASE_URL.');
if (!isProduction) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
// ============================================
// SUPABASE POSTGRESQL SSL CONFIGURATION
// ============================================

function normalizeCaCertificate(value = '') {
  return String(value)
    .trim()
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}


// Loại bỏ tham số SSL trong URL để tránh pg ghi đè
// cấu hình SSL và chứng chỉ CA được khai báo riêng.
function removeConnectionStringSslOptions(rawUrl) {
  let parsed;

  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(
      'DATABASE_URL không hợp lệ. Kiểm tra connection string Supabase.'
    );
  }

  const sslParameters = new Set([
    'sslmode',
    'sslrootcert',
    'sslcert',
    'sslkey',
    'ssl'
  ]);

  for (const key of [...parsed.searchParams.keys()]) {
    if (sslParameters.has(key.toLowerCase())) {
      parsed.searchParams.delete(key);
    }
  }

  return parsed.toString();
}


// Đọc chứng chỉ CA từ Render Environment
const supabaseCaCert = normalizeCaCertificate(
  process.env.SUPABASE_CA_CERT || ''
);


// Kiểm tra chứng chỉ
if (isProduction && !supabaseCaCert) {
  throw new Error(
    'Thiếu SUPABASE_CA_CERT. Hãy thêm chứng chỉ CA của Supabase vào Render Environment.'
  );
}

if (
  isProduction &&
  (
    !supabaseCaCert.includes('-----BEGIN CERTIFICATE-----') ||
    !supabaseCaCert.includes('-----END CERTIFICATE-----')
  )
) {
  throw new Error(
    'SUPABASE_CA_CERT không đúng định dạng PEM.'
  );
}


// Tạo PostgreSQL connection pool
const pgPool = databaseUrl
  ? new Pool({
      connectionString: isProduction
        ? removeConnectionStringSslOptions(databaseUrl)
        : databaseUrl,

      ...(isProduction
        ? {
            ssl: {
              ca: supabaseCaCert,
              rejectUnauthorized: true
            }
          }
        : {}),

      max: Number(process.env.PG_POOL_MAX || 10),

      idleTimeoutMillis: 30000,

      connectionTimeoutMillis: 10000
    })
  : null;


// ============================================
// SUPABASE STORAGE CLIENT
// ============================================

const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVER_KEY;

const supabase =
  process.env.SUPABASE_URL && supabaseKey
    ? createClient(
        process.env.SUPABASE_URL,
        supabaseKey,
        {
          auth: {
            autoRefreshToken: false,
            persistSession: false
          }
        }
      )
    : null;


// ============================================
// POSTGRES SESSION STORE
// ============================================

const PgSessionStore = connectPgSimple(session);
function legacySampleSeed() {
  const adminUsername = process.env.ADMIN_USERNAME || '';
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const studentUsername = process.env.DEMO_STUDENT_USERNAME || '';
  const studentPassword = process.env.DEMO_STUDENT_PASSWORD || '';
  const salt = bcrypt.hashSync(adminPassword, 10);
  const studentHash = bcrypt.hashSync(studentPassword, 10);
  const sampleLesson = {
    id: 'sample-hsk3-lesson-1', courseId: 'hsk3', bookType: 'textbook',
    unitTitle: 'BÀI KHÓA SỐ 1 · 自律成长', sectionTitle: 'Phần 1 · Bài khóa chính',
    title: '自律让生活更美好', subtitle: 'Kỷ luật tự giác giúp cuộc sống tốt đẹp hơn',
    content: '每个人都希望自己能够不断进步，但是进步不是一天就能实现的。\n\n自律是一种重要的能力。它不是要求我们每天都做到完美，而是帮助我们在面对困难时，仍然坚持自己的目标。\n\n例如，我们可以每天安排三十分钟学习汉语，复习新词，听一段录音，并且记录自己的问题。时间长了，这些小习惯就会带来很大的变化。\n\n当然，学习过程中也会遇到压力。这个时候，我们不应该因为一次失败就放弃，而应该调整计划，继续努力。真正的成长，来自每天一点一点的积累。',
    pinyin: 'Měi ge rén dōu xīwàng zìjǐ nénggòu búduàn jìnbù... ',
    translation: 'Ai cũng mong bản thân không ngừng tiến bộ, nhưng sự tiến bộ không thể đạt được chỉ trong một ngày. Tự giác là một năng lực quan trọng. Đó không phải là yêu cầu chúng ta ngày nào cũng hoàn hảo, mà là giúp ta kiên trì với mục tiêu khi gặp khó khăn.',
    audioUrl: '', imageUrl: '',
    vocabulary: [
      { hanzi: '自律', pinyin: 'zìlǜ', meaning: 'tự giác, kỷ luật bản thân', example: '自律是一种重要的能力。' },
      { hanzi: '进步', pinyin: 'jìnbù', meaning: 'tiến bộ', example: '每个人都希望自己能够不断进步。' },
      { hanzi: '坚持', pinyin: 'jiānchí', meaning: 'kiên trì', example: '我们应该坚持自己的目标。' },
      { hanzi: '调整', pinyin: 'tiáozhěng', meaning: 'điều chỉnh', example: '我们可以调整学习计划。' },
      { hanzi: '积累', pinyin: 'jīlěi', meaning: 'tích lũy', example: '真正的成长来自每天的积累。' }
    ],
    quiz: [
      { question: '根据课文，自律的主要作用是什么？', options: ['让我们每天都做到完美', '帮助我们在困难时坚持目标', '让我们不用安排学习时间', '保证我们不会失败'], answer: 1, explanation: '课文强调，自律帮助我们面对困难时仍然坚持目标。' },
      { question: '作者建议怎样学习汉语？', options: ['只在考试前复习', '每天安排固定时间学习', '只学习新词，不听录音', '遇到压力就停止学习'], answer: 1, explanation: '文中举例每天安排三十分钟，复习、听录音并记录问题。' }
    ],
    createdAt: new Date().toISOString()
  };
  const workbook = {
    ...sampleLesson, id: 'sample-hsk3-workbook-1', bookType: 'workbook',
    unitTitle: 'BÀI KHÓA SỐ 1 · 自律成长', sectionTitle: 'Phần 2 · Luyện đọc hiểu',
    title: '课文理解与词语运用', subtitle: 'Bài tập củng cố bài khóa số 1',
    content: '一、阅读课文，判断下列说法是否正确。\n二、选择合适的词语完成句子。\n三、用“坚持、调整、积累”各写一个句子。\n\n请先独立完成题目，再查看解析。',
    vocabulary: [
      { hanzi: '判断', pinyin: 'pànduàn', meaning: 'phán đoán; nhận định', example: '请判断下面的说法是否正确。' },
      { hanzi: '合适', pinyin: 'héshì', meaning: 'phù hợp', example: '选择一个合适的答案。' }
    ],
    quiz: [
      { question: '“真正的成长，来自每天一点一点的积累。”这句话强调什么？', options: ['一夜成功', '长期积累', '停止计划', '只靠运气'], answer: 1, explanation: '“一点一点的积累”强调长期、持续的努力。' }
    ]
  };
  const hskkTasks = [
    { id: 'sample-speaking-4-1', level: 4, type: 'listen-retell', title: '听后复述 · 练习 01', prompt: '请听录音，然后用自己的话复述主要内容。请让管理员上传本题配套音频。', referenceText: '一个人要想取得进步，首先要有明确的目标。每天坚持学习，及时总结经验，遇到困难时不要轻易放弃。只有长期努力，才能看到明显的变化。', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 90, rubric: 'Nắm đúng ý chính, thuật lại đầy đủ, trình tự rõ ràng và dùng lời văn của mình.' },
    { id: 'sample-speaking-4-2', level: 4, type: 'listen-retell', title: '听后复述 · 练习 02', prompt: '请听录音，然后复述主要信息。请让管理员上传本题配套音频。', referenceText: '很多人喜欢旅行，因为旅行不仅可以让我们放松心情，还能帮助我们了解不同地方的文化和生活方式。', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 90, rubric: 'Nắm đủ thông tin quan trọng, diễn đạt tự nhiên.' },
    { id: 'sample-speaking-4-3', level: 4, type: 'picture', title: '看图说话 · 练习 01', prompt: '请根据图片描述场景，并说明你对这个场景的看法。请让管理员上传图片。', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 90, answerSec: 90, rubric: 'Miêu tả đủ người/vật/hành động/bối cảnh; trình bày mạch lạc.' },
    { id: 'sample-speaking-4-4', level: 4, type: 'answer', title: '回答问题 · 练习 01', prompt: '你认为学习外语最重要的是什么？请说明理由。', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 60, answerSec: 60, rubric: 'Trả lời đúng trọng tâm, nêu lý do và ví dụ.' },
    { id: 'sample-speaking-4-5', level: 4, type: 'answer', title: '回答问题 · 练习 02', prompt: '你喜欢和朋友一起学习，还是一个人学习？为什么？', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 60, answerSec: 60, rubric: 'Nêu rõ lựa chọn, lý do và ví dụ phù hợp.' },
    { id: 'sample-speaking-5-1', level: 5, type: 'listen-retell', title: '听后复述 · 练习 01', prompt: '请听录音，然后用自己的话复述主要内容。请让管理员上传本题配套音频。', referenceText: '在现代社会，信息更新的速度越来越快。我们不仅要学会获取信息，还要判断信息是否可靠。独立思考和持续学习，能够帮助我们更好地适应变化。', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Khái quát luận điểm chính, giữ logic, không bỏ sót chi tiết quan trọng.' },
    { id: 'sample-speaking-5-2', level: 5, type: 'listen-retell', title: '听后复述 · 练习 02', prompt: '请听录音，然后复述内容中的主要观点和例子。请让管理员上传音频。', referenceText: '团队合作需要每个人承担责任，也需要成员之间保持沟通。当意见不一致时，应该先了解对方的想法，再寻找双方都能接受的解决办法。', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Trình bày luận điểm và ví dụ rõ ràng, liên kết tự nhiên.' },
    { id: 'sample-speaking-5-3', level: 5, type: 'picture', title: '看图说话 · 练习 01', prompt: '请观察图片，描述画面内容，并谈谈图片反映的社会现象。请让管理员上传图片。', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Mô tả hình ảnh chính xác và mở rộng nhận xét có căn cứ.' },
    { id: 'sample-speaking-5-4', level: 5, type: 'answer', title: '回答问题 · 练习 01', prompt: '你认为科技的发展给人们的生活带来了哪些变化？请举例说明。', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Lập luận có cấu trúc, dùng ví dụ cụ thể, từ vựng phong phú.' },
    { id: 'sample-speaking-5-5', level: 5, type: 'answer', title: '回答问题 · 练习 02', prompt: '面对压力时，你通常会采取什么方法？这些方法为什么有效？', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Quan điểm rõ, giải thích thuyết phục và có trải nghiệm minh họa.' },
    { id: 'sample-speaking-6-1', level: 6, type: 'listen-retell', title: '听后复述 · 练习 01', prompt: '请听录音，概括核心观点、论据及结论。请让管理员上传本题音频。', referenceText: '在全球化背景下，文化交流日益频繁。不同文化之间既存在差异，也有许多共同之处。只有在尊重差异的基础上展开对话，才能促进相互理解。', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Nắm luận điểm/luận cứ/kết luận, tóm lược cô đọng và logic.' },
    { id: 'sample-speaking-6-2', level: 6, type: 'listen-retell', title: '听后复述 · 练习 02', prompt: '请听录音，整理关键信息并复述讲话者的主要观点。请让管理员上传音频。', referenceText: '人工智能提高了许多行业的效率，但技术进步也带来了隐私保护、就业结构和责任归属等新问题。社会需要在鼓励创新的同时建立合理的规则。', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Tóm tắt chính xác, phân biệt luận điểm chính và ví dụ.' },
    { id: 'sample-speaking-6-3', level: 6, type: 'picture', title: '看图说话 · 练习 01', prompt: '请根据图片分析其中反映的问题，提出你的看法和建议。请让管理员上传图片。', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Phân tích hình ảnh, nêu vấn đề, đánh giá và đề xuất giải pháp.' },
    { id: 'sample-speaking-6-4', level: 6, type: 'answer', title: '回答问题 · 练习 01', prompt: '有人认为，终身学习已经成为现代人的必然选择。你是否同意？请展开论述。', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Lập luận sâu, phản biện hợp lý, ví dụ thuyết phục.' },
    { id: 'sample-speaking-6-5', level: 6, type: 'answer', title: '回答问题 · 练习 02', prompt: '在经济发展与环境保护之间，应该如何寻找平衡？请结合实际情况谈一谈。', referenceText: '', audioUrl: '', imageUrl: '', prepSec: 120, answerSec: 120, rubric: 'Phân tích đa chiều, kết luận rõ ràng, dùng ngôn ngữ chính xác.' }
  ];  return {
    users: [
      { id: 'admin-1', username: adminUsername, passwordHash: salt, role: 'admin', createdAt: new Date().toISOString() },
      { id: 'student-1', username: studentUsername, passwordHash: studentHash, role: 'student', access: ['hsk3','hsk4','hsk5','hsk6'], createdAt: new Date().toISOString() }
    ],
    courses: [
      { id: 'hsk3', name: 'HSK 3', level: 3, description: 'Nền tảng trung cấp · Bài khóa và bài tập' },
      { id: 'hsk4', name: 'HSK 4', level: 4, description: 'Mở rộng vốn từ và khả năng diễn đạt' },
      { id: 'hsk5', name: 'HSK 5', level: 5, description: 'Đọc hiểu chuyên sâu và diễn đạt học thuật' },
      { id: 'hsk6', name: 'HSK 6', level: 6, description: 'Nâng cao · Phân tích và lập luận' }
    ],
    lessons: [sampleLesson, workbook],
    hskkTasks,
    progress: {},
    speakingResults: []
  };
}

function seedDb() {
  const username=String(process.env.ADMIN_USERNAME||'').trim();
  const password=String(process.env.ADMIN_PASSWORD||'');
  if(!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)||password.length<12) {
    throw new Error('Tạo database mới cần ADMIN_USERNAME hợp lệ và ADMIN_PASSWORD dài ít nhất 12 ký tự.');
  }
  const state=emptyDb();
  state.users.push({id:`admin-${crypto.randomBytes(8).toString('hex')}`,username,passwordHash:bcrypt.hashSync(password,10),role:'admin',createdAt:new Date().toISOString()});
  return state;
}

function emptyDb() {
  return {
    users: [],
    courses: [
      { id: 'hsk3', name: 'HSK 3', level: 3, description: 'Nền tảng trung cấp · Bài khóa và bài tập' },
      { id: 'hsk4', name: 'HSK 4', level: 4, description: 'Mở rộng vốn từ và khả năng diễn đạt' },
      { id: 'hsk5', name: 'HSK 5', level: 5, description: 'Đọc hiểu chuyên sâu và diễn đạt học thuật' },
      { id: 'hsk6', name: 'HSK 6', level: 6, description: 'Nâng cao · Phân tích và lập luận' }
    ],
    lessons: [],
    hskkTasks: [],
    progress: {},
    quizResults: [],
    speakingResults: [],
    lessonAnnotations: [],
    studyGoals: {},
    studyEvents: [],
    vocabWords: [],
    studyNotes: [],
    shadowingResults: [],
    dictationCategories: [],
    dictationClips: [],
    dictationResults: []
  };
}
let db = databaseUrl
  ? emptyDb()
  : (fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : seedDb());
db.quizResults ||= [];
db.lessonAnnotations ||= [];
for (const key of ['studyEvents','vocabWords','studyNotes','shadowingResults','dictationCategories','dictationClips','dictationResults']) db[key] ||= [];
db.studyGoals ||= {};
const ALL_COURSES = ['hsk3','hsk4','hsk5','hsk6'];
function cleanAccess(list) { const values = Array.isArray(list) ? list : []; return ALL_COURSES.filter(course => values.includes(course)); }
function accessOf(sessionUser) { if (!sessionUser) return []; if (sessionUser.role === 'admin') return [...ALL_COURSES]; const dbUser = db.users.find(u => u.id === sessionUser.id); if (!dbUser || dbUser.role !== 'student') return []; return cleanAccess(dbUser.access); }
let accessMigrated = false;
if (Array.isArray(db.users)) {
  for (const user of db.users) if (user.role === 'student' && !Object.prototype.hasOwnProperty.call(user, 'access')) { user.access = [...ALL_COURSES]; accessMigrated = true; }
}
if (!isProduction && !pgPool && (!fs.existsSync(DB_FILE) || accessMigrated)) void saveDb();
function makeId(prefix = 'item') { return `${prefix}-${crypto.randomBytes(6).toString('hex')}`; }

function cloneState(value) {
  return JSON.parse(JSON.stringify(value));
}

function progressRows(state) {
  return Object.entries(state.progress || {}).flatMap(([userId, lessons]) =>
    Object.entries(lessons || {}).map(([lessonId, row]) => ({ userId, lessonId, ...row }))
  );
}

async function syncCollection(client, oldRows, newRows, keyOf, upsert, remove) {
  const oldMap = new Map(oldRows.map(row => [keyOf(row), row]));
  const newMap = new Map(newRows.map(row => [keyOf(row), row]));
  for (const [key, row] of newMap) {
    if (JSON.stringify(oldMap.get(key)) !== JSON.stringify(row)) await upsert(client, row);
  }
  for (const [key, row] of oldMap) {
    if (!newMap.has(key)) await remove(client, row);
  }
}

async function persistPostgresState() {
  const client = await pgPool.connect();
  const previous = persistedSnapshot || emptyDb();
  try {
    await client.query('BEGIN');
    await syncCollection(client, previous.users, db.users, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO users (id, username, password_hash, role, access, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)
        ON CONFLICT (id) DO UPDATE SET username=EXCLUDED.username,password_hash=EXCLUDED.password_hash,
        role=EXCLUDED.role,access=EXCLUDED.access,updated_at=EXCLUDED.updated_at`,
      [row.id,row.username,row.passwordHash,row.role,JSON.stringify(row.access||[]),row.createdAt,row.updatedAt||row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM users WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.lessons, db.lessons, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO lessons
        (id,course_id,book_type,unit_title,section_title,title,subtitle,content,pinyin,translation,audio_url,image_url,vocabulary,quiz,intro_questions,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16,$17)
        ON CONFLICT (id) DO UPDATE SET course_id=EXCLUDED.course_id,book_type=EXCLUDED.book_type,
        unit_title=EXCLUDED.unit_title,section_title=EXCLUDED.section_title,title=EXCLUDED.title,
        subtitle=EXCLUDED.subtitle,content=EXCLUDED.content,pinyin=EXCLUDED.pinyin,
        translation=EXCLUDED.translation,audio_url=EXCLUDED.audio_url,image_url=EXCLUDED.image_url,
        vocabulary=EXCLUDED.vocabulary,quiz=EXCLUDED.quiz,intro_questions=EXCLUDED.intro_questions,
        updated_at=EXCLUDED.updated_at`,
      [row.id,row.courseId,row.bookType,row.unitTitle,row.sectionTitle||'',row.title,row.subtitle||'',
        sanitizeLessonContent(row.content||''),row.pinyin||'',row.translation||'',row.audioUrl||'',row.imageUrl||'',
        JSON.stringify(row.vocabulary||[]),JSON.stringify(row.quiz||[]),JSON.stringify(row.introQuestions||[]),row.createdAt,row.updatedAt||row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM lessons WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.hskkTasks, db.hskkTasks, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO hskk_tasks
        (id,level,type,title,prompt,reference_text,audio_url,image_url,prep_sec,answer_sec,rubric,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET level=EXCLUDED.level,type=EXCLUDED.type,title=EXCLUDED.title,
        prompt=EXCLUDED.prompt,reference_text=EXCLUDED.reference_text,audio_url=EXCLUDED.audio_url,
        image_url=EXCLUDED.image_url,prep_sec=EXCLUDED.prep_sec,answer_sec=EXCLUDED.answer_sec,
        rubric=EXCLUDED.rubric,updated_at=EXCLUDED.updated_at`,
      [row.id,Number(row.level),row.type,row.title,row.prompt,row.referenceText||'',row.audioUrl||'',row.imageUrl||'',
        Number(row.prepSec||60),Number(row.answerSec||90),row.rubric||'',row.createdAt,row.updatedAt||row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM hskk_tasks WHERE id=$1',[row.id]); });
    await syncCollection(client, progressRows(previous), progressRows(db), row => `${row.userId}:${row.lessonId}`, async (c, row) => {
      await c.query(`INSERT INTO student_progress (user_id,lesson_id,status,score,best_score,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (user_id,lesson_id) DO UPDATE SET status=EXCLUDED.status,score=EXCLUDED.score,
        best_score=EXCLUDED.best_score,updated_at=EXCLUDED.updated_at`,
      [row.userId,row.lessonId,row.status||'in-progress',row.score??null,row.bestScore??null,row.updatedAt||new Date().toISOString()]);
    }, async (c, row) => { await c.query('DELETE FROM student_progress WHERE user_id=$1 AND lesson_id=$2',[row.userId,row.lessonId]); });
    await syncCollection(client, previous.quizResults, db.quizResults, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO quiz_results (id,user_id,lesson_id,score,correct_count,total_count,answers,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
        ON CONFLICT (id) DO UPDATE SET score=EXCLUDED.score,correct_count=EXCLUDED.correct_count,
        total_count=EXCLUDED.total_count,answers=EXCLUDED.answers`,
      [row.id,row.userId,row.lessonId,row.score,row.correctCount,row.totalCount,JSON.stringify(row.answers||[]),row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM quiz_results WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.speakingResults, db.speakingResults, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO speaking_results (id,user_id,username,task_id,level,transcript,duration_ms,evaluation,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
        ON CONFLICT (id) DO UPDATE SET username=EXCLUDED.username,task_id=EXCLUDED.task_id,
        level=EXCLUDED.level,transcript=EXCLUDED.transcript,duration_ms=EXCLUDED.duration_ms,
        evaluation=EXCLUDED.evaluation`,
      [row.id,row.userId,row.username,row.taskId||null,row.level,row.transcript||'',row.durationMs||null,
        JSON.stringify(row.evaluation||{}),row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM speaking_results WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.lessonAnnotations, db.lessonAnnotations, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO lesson_annotations
        (id,user_id,lesson_id,annotation_type,selected_text,start_offset,end_offset,prefix_context,suffix_context,note_text,color,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET selected_text=EXCLUDED.selected_text,start_offset=EXCLUDED.start_offset,
        end_offset=EXCLUDED.end_offset,prefix_context=EXCLUDED.prefix_context,suffix_context=EXCLUDED.suffix_context,
        note_text=EXCLUDED.note_text,color=EXCLUDED.color,updated_at=EXCLUDED.updated_at`,
      [row.id,row.userId,row.lessonId,row.annotation_type,row.selected_text,row.start_offset,row.end_offset,
        row.prefix_context||'',row.suffix_context||'',row.note_text||'',row.color||'#EFFF00',row.created_at,row.updated_at]);
    }, async (c, row) => { await c.query('DELETE FROM lesson_annotations WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.dictationCategories || [], db.dictationCategories, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO dictation_categories (id,name,description,sort_order,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,sort_order=EXCLUDED.sort_order,updated_at=EXCLUDED.updated_at`,
      [row.id,row.name,row.description||'',Number(row.sortOrder)||0,row.createdAt,row.updatedAt||row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM dictation_categories WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.dictationClips || [], db.dictationClips, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO dictation_clips (id,category_id,title,media_url,media_type,segments,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)
        ON CONFLICT (id) DO UPDATE SET category_id=EXCLUDED.category_id,title=EXCLUDED.title,media_url=EXCLUDED.media_url,
        media_type=EXCLUDED.media_type,segments=EXCLUDED.segments,updated_at=EXCLUDED.updated_at`,
      [row.id,row.categoryId,row.title,row.mediaUrl,row.mediaType,JSON.stringify(row.segments||[]),row.createdAt,row.updatedAt||row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM dictation_clips WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.dictationResults || [], db.dictationResults, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO dictation_results (id,user_id,clip_id,score,total_segments,details,created_at)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (id) DO NOTHING`,
      [row.id,row.userId,row.clipId,row.score,row.totalSegments,JSON.stringify(row.details||[]),row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM dictation_results WHERE id=$1',[row.id]); });
    await syncCollection(client, Object.entries(previous.studyGoals || {}).map(([userId,g])=>({userId,...g})), Object.entries(db.studyGoals).map(([userId,g])=>({userId,...g})), row => row.userId, async (c, row) => {
      await c.query(`INSERT INTO study_goals (user_id,daily_minutes,weekly_lessons,reminder_time,reminder_days,updated_at)
        VALUES ($1,$2,$3,$4,$5::jsonb,$6)
        ON CONFLICT (user_id) DO UPDATE SET daily_minutes=EXCLUDED.daily_minutes,weekly_lessons=EXCLUDED.weekly_lessons,
        reminder_time=EXCLUDED.reminder_time,reminder_days=EXCLUDED.reminder_days,updated_at=EXCLUDED.updated_at`,
      [row.userId,row.dailyMinutes,row.weeklyLessons,row.reminderTime||'',JSON.stringify(row.reminderDays||[]),row.updatedAt||new Date().toISOString()]);
    }, async (c, row) => { await c.query('DELETE FROM study_goals WHERE user_id=$1',[row.userId]); });
    await syncCollection(client, previous.studyEvents || [], db.studyEvents, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO study_events (id,user_id,event_type,day,minutes,lesson_id,score,details,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$9)
        ON CONFLICT (id) DO UPDATE SET minutes=EXCLUDED.minutes,score=EXCLUDED.score,details=EXCLUDED.details,updated_at=EXCLUDED.updated_at`,
      [row.id,row.userId,row.type,row.day,row.minutes||0,row.lessonId||null,row.score??null,JSON.stringify(row.details||{}),row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM study_events WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.vocabWords || [], db.vocabWords, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO vocab_words (id,user_id,hanzi,pinyin,meaning,example,lesson_id,status,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status,pinyin=EXCLUDED.pinyin,meaning=EXCLUDED.meaning,example=EXCLUDED.example,updated_at=EXCLUDED.updated_at`,
      [row.id,row.userId,row.hanzi,row.pinyin||'',row.meaning||'',row.example||'',row.lessonId||null,row.status||'learning',row.createdAt,row.updatedAt||row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM vocab_words WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.studyNotes || [], db.studyNotes, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO study_notes (id,user_id,lesson_id,body,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO UPDATE SET body=EXCLUDED.body,updated_at=EXCLUDED.updated_at`,
      [row.id,row.userId,row.lessonId||null,row.body,row.createdAt,row.updatedAt||row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM study_notes WHERE id=$1',[row.id]); });
    await syncCollection(client, previous.shadowingResults || [], db.shadowingResults, row => row.id, async (c, row) => {
      await c.query(`INSERT INTO shadowing_results (id,user_id,lesson_id,sentence,score,feedback,created_at)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (id) DO NOTHING`,
      [row.id,row.userId,row.lessonId||null,row.sentence,row.score,JSON.stringify(row.feedback||{}),row.createdAt]);
    }, async (c, row) => { await c.query('DELETE FROM shadowing_results WHERE id=$1',[row.id]); });
    await client.query('COMMIT');
    persistedSnapshot = cloneState(db);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
// ==========================================
// TẠO TÀI KHOẢN ADMIN BAN ĐẦU TRÊN SUPABASE
// ==========================================

async function ensureInitialAdmin() {

  if (!pgPool) return;

  // Nếu đã có Admin thì không tạo thêm
  const existingAdmin = db.users.find(
    user => user.role === 'admin'
  );

  if (existingAdmin) {
    console.log('Admin account already exists.');
    return;
  }

  const username = String(
    process.env.ADMIN_USERNAME || ''
  ).trim();

  const password = String(
    process.env.ADMIN_PASSWORD || ''
  );

  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    throw new Error(
      'ADMIN_USERNAME chưa hợp lệ trên Render.'
    );
  }

  if (password.length < 12) {
    throw new Error(
      'ADMIN_PASSWORD phải có ít nhất 12 ký tự.'
    );
  }

  // Không cho phép trùng username học viên
  const duplicated = db.users.some(
    user =>
      user.username.toLowerCase() === username.toLowerCase()
  );

  if (duplicated) {
    throw new Error(
      'Username ADMIN_USERNAME đã được tài khoản khác sử dụng.'
    );
  }

  const now = new Date().toISOString();

  const adminUser = {
    id: makeId('admin'),
    username,
    passwordHash: await bcrypt.hash(password, 12),
    role: 'admin',
    access: [...ALL_COURSES],
    createdAt: now,
    updatedAt: now
  };

  db.users.push(adminUser);

  try {
    await saveDb();

    console.log(
      'Initial ROAD TO HSK 9 admin account created.'
    );

  } catch (error) {

    db.users = db.users.filter(
      user => user.id !== adminUser.id
    );

    throw error;
  }
}
let persistedSnapshot = null;
let persistQueue = Promise.resolve();
async function saveDb() {
  if (!pgPool) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    return;
  }
  const task=persistQueue.then(()=>persistPostgresState());
  persistQueue=task.catch(()=>{});
  await task;
}

async function loadPostgresState() {
  const [users, lessons, hskkTasks, progress, quizResults, speakingResults, lessonAnnotations] = await Promise.all([
    pgPool.query('SELECT * FROM users ORDER BY created_at'),
    pgPool.query('SELECT * FROM lessons ORDER BY created_at'),
    pgPool.query('SELECT * FROM hskk_tasks ORDER BY created_at'),
    pgPool.query('SELECT * FROM student_progress'),
    pgPool.query('SELECT * FROM quiz_results ORDER BY created_at'),
    pgPool.query('SELECT * FROM speaking_results ORDER BY created_at'),
    pgPool.query('SELECT * FROM lesson_annotations ORDER BY created_at')
  ]);
  const state=emptyDb();
  state.users=users.rows.map(row=>({id:row.id,username:row.username,passwordHash:row.password_hash,role:row.role,access:row.access||[],createdAt:row.created_at,updatedAt:row.updated_at}));
  state.lessons=lessons.rows.map(row=>({id:row.id,courseId:row.course_id,bookType:row.book_type,unitTitle:row.unit_title,sectionTitle:row.section_title,title:row.title,subtitle:row.subtitle,content:sanitizeLessonContent(row.content||''),pinyin:row.pinyin,translation:row.translation,audioUrl:row.audio_url,imageUrl:row.image_url,vocabulary:row.vocabulary||[],quiz:row.quiz||[],introQuestions:row.intro_questions||[],createdAt:row.created_at,updatedAt:row.updated_at}));
  state.hskkTasks=hskkTasks.rows.map(row=>({id:row.id,level:row.level,type:row.type,title:row.title,prompt:row.prompt,referenceText:row.reference_text,audioUrl:row.audio_url,imageUrl:row.image_url,prepSec:row.prep_sec,answerSec:row.answer_sec,rubric:row.rubric,createdAt:row.created_at,updatedAt:row.updated_at}));
  for(const row of progress.rows){state.progress[row.user_id]||={};state.progress[row.user_id][row.lesson_id]={status:row.status,score:row.score,bestScore:row.best_score,updatedAt:row.updated_at};}
  state.quizResults=quizResults.rows.map(row=>({id:row.id,userId:row.user_id,lessonId:row.lesson_id,score:row.score,correctCount:row.correct_count,totalCount:row.total_count,answers:row.answers||[],createdAt:row.created_at}));
  state.speakingResults=speakingResults.rows.map(row=>({id:row.id,userId:row.user_id,username:row.username,taskId:row.task_id,level:row.level,transcript:row.transcript,durationMs:row.duration_ms,evaluation:row.evaluation||{},createdAt:row.created_at}));
  state.lessonAnnotations=lessonAnnotations.rows.map(row=>({id:row.id,userId:row.user_id,lessonId:row.lesson_id,annotation_type:row.annotation_type,selected_text:row.selected_text,start_offset:row.start_offset,end_offset:row.end_offset,prefix_context:row.prefix_context,suffix_context:row.suffix_context,note_text:row.note_text,color:row.color,created_at:row.created_at,updated_at:row.updated_at}));
  const [dCats, dClips, dResults, goalRows, events, vocab, notes, shadow] = await Promise.all([
    pgPool.query('SELECT * FROM dictation_categories ORDER BY sort_order'),
    pgPool.query('SELECT * FROM dictation_clips ORDER BY created_at'),
    pgPool.query('SELECT * FROM dictation_results ORDER BY created_at'),
    pgPool.query('SELECT * FROM study_goals'),
    pgPool.query('SELECT * FROM study_events ORDER BY created_at'),
    pgPool.query('SELECT * FROM vocab_words ORDER BY created_at'),
    pgPool.query('SELECT * FROM study_notes ORDER BY created_at'),
    pgPool.query('SELECT * FROM shadowing_results ORDER BY created_at')
  ]);
  state.dictationCategories=dCats.rows.map(r=>({id:r.id,name:r.name,description:r.description,sortOrder:r.sort_order,createdAt:r.created_at,updatedAt:r.updated_at}));
  state.dictationClips=dClips.rows.map(r=>({id:r.id,categoryId:r.category_id,title:r.title,mediaUrl:r.media_url,mediaType:r.media_type,segments:r.segments||[],createdAt:r.created_at,updatedAt:r.updated_at}));
  state.dictationResults=dResults.rows.map(r=>({id:r.id,userId:r.user_id,clipId:r.clip_id,score:r.score,totalSegments:r.total_segments,details:r.details||[],createdAt:r.created_at}));
  for(const r of goalRows.rows){state.studyGoals[r.user_id]={dailyMinutes:r.daily_minutes,weeklyLessons:r.weekly_lessons,reminderTime:r.reminder_time,reminderDays:r.reminder_days||[],updatedAt:r.updated_at};}
  state.studyEvents=events.rows.map(r=>({id:r.id,userId:r.user_id,type:r.event_type,day:r.day,minutes:r.minutes,lessonId:r.lesson_id,score:r.score,details:r.details||{},createdAt:r.created_at}));
  state.vocabWords=vocab.rows.map(r=>({id:r.id,userId:r.user_id,hanzi:r.hanzi,pinyin:r.pinyin,meaning:r.meaning,example:r.example,lessonId:r.lesson_id,status:r.status,createdAt:r.created_at,updatedAt:r.updated_at}));
  state.studyNotes=notes.rows.map(r=>({id:r.id,userId:r.user_id,lessonId:r.lesson_id,body:r.body,createdAt:r.created_at,updatedAt:r.updated_at}));
  state.shadowingResults=shadow.rows.map(r=>({id:r.id,userId:r.user_id,lessonId:r.lesson_id,sentence:r.sentence,score:r.score,feedback:r.feedback||{},createdAt:r.created_at}));
  db=state;
  persistedSnapshot=cloneState(state);
}

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: 'roadhsk.sid', secret: process.env.SESSION_SECRET || 'local-development-only-session-secret-change-me',
  resave: false, saveUninitialized: false,
  store: pgPool ? new PgSessionStore({ pool: pgPool, tableName: 'user_sessions', createTableIfMissing: false }) : undefined,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 1000 * 60 * 60 * 12 }
}));
app.use('/uploads', express.static(UPLOAD_DIR));
// ======================================
// ROAD TO HSK 9 - ROUTE TRANG WEB
// ======================================

const PUBLIC_DIR = path.join(__dirname, 'public');

// Hàm mở trang HTML
const sendPublicPage = (filename) => {
  return (req, res, next) => {
    res.sendFile(
      path.join(PUBLIC_DIR, filename),
      (err) => {
        if (err) {
          console.error('Không tìm thấy trang:', filename, err);
          next(err);
        }
      }
    );
  };
};

// Trang chủ học viên
app.get('/', sendPublicPage('index.html'));

// Trang quản trị Admin
app.get(
  ['/admin', '/admin/', '/admin.html'],
  sendPublicPage('admin.html')
);

// Trang học tập
app.get(
  ['/learn', '/learn/', '/learn.html'],
  sendPublicPage('learn.html')
);

// Phòng luyện HSKK
app.get(
  ['/hskk', '/hskk/', '/hskk.html'],
  sendPublicPage('hskk.html')
);

// Phục vụ CSS, JavaScript, hình ảnh
app.use(express.static(PUBLIC_DIR));

const requireLogin = (req, res, next) => req.session.user ? next() : res.status(401).json({ error: 'Vui lòng đăng nhập.' });
const requireAdmin = (req, res, next) => req.session.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Chỉ quản trị viên được thực hiện thao tác này.' });

app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    try {
      if (new URL(origin).origin !== `${req.protocol}://${req.get('host')}`) return res.status(403).json({ error: 'Yêu cầu không cùng nguồn.' });
    } catch {
      return res.status(403).json({ error: 'Origin không hợp lệ.' });
    }
  }
  next();
});
app.get('/api/health', async (_req, res) => {
  if (!pgPool) return res.json({ ok: true, app: 'ROAD TO HSK 9', database: 'local-json' });
  try {
    await pgPool.query('SELECT 1');
    res.json({ ok: true, app: 'ROAD TO HSK 9', database: 'connected' });
  } catch (error) {
    console.error('Health check database error:', error);
    res.status(503).json({ ok: false, app: 'ROAD TO HSK 9', database: 'unavailable' });
  }
});
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  const user = db.users.find(u => u.username === String(username || '').trim());
  if (!user || !await bcrypt.compare(String(password || ''), user.passwordHash)) return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu chưa đúng.' });
  req.session.user = { id: user.id, username: user.username, role: user.role };
  req.session.save(error => {
    if (error) return res.status(500).json({ error: 'Không thể tạo phiên đăng nhập.' });
    res.json({ user: req.session.user });
  });
});
app.post('/api/auth/logout', (req, res, next) => req.session.destroy(error => error ? next(error) : res.clearCookie('roadhsk.sid').json({ ok: true })));
app.get('/api/me', (req, res) => {
  const sessionUser = req.session.user || null;
  res.json({ user: sessionUser ? { ...sessionUser, access: accessOf(sessionUser) } : null });
});
app.get('/api/data', requireLogin, (req, res) => {
  const userProgress = db.progress[req.session.user.id] || {};
  const access = accessOf(req.session.user);
  const isAdmin = req.session.user.role === 'admin';
  const visibleLessons=(isAdmin?db.lessons:db.lessons.filter(lesson=>access.includes(lesson.courseId))).map(lesson=>({
    ...lesson,
    content:sanitizeLessonContent(lesson.content||''),
    quiz:isAdmin?lesson.quiz:(lesson.quiz||[]).map(({answer,...question})=>question)
  }));
  res.json({
    courses: db.courses.map(course => ({ ...course, locked: isAdmin ? false : !access.includes(course.id) })),
    lessons: visibleLessons,
    hskkTasks: isAdmin ? db.hskkTasks : db.hskkTasks.filter(task => access.includes(`hsk${Number(task.level)}`)),
    progress: userProgress,
    role: req.session.user.role,
    access
  });
});
app.post('/api/progress', requireLogin, async (req, res, next) => {
  const { lessonId, status } = req.body || {};
  const lesson = db.lessons.find(l => l.id === lessonId);
  if (!lesson) return res.status(404).json({ error: 'Không tìm thấy bài học.' });
  if (!accessOf(req.session.user).includes(lesson.courseId)) return res.status(403).json({ error: 'Tài khoản chưa được mở quyền cấp độ này.' });
  if (status && !['in-progress','completed'].includes(status)) return res.status(400).json({ error: 'Trạng thái tiến độ không hợp lệ.' });
  let score,answerRecord,correctCount=0,totalCount=0;
  const quizSubmission=req.body?.score!==undefined||Array.isArray(req.body?.answers);
  if(quizSubmission){
    const quiz=Array.isArray(lesson.quiz)?lesson.quiz:[];
    if(!quiz.length||!Array.isArray(req.body.answers)||req.body.answers.length!==quiz.length)return res.status(400).json({error:'Câu trả lời trắc nghiệm không hợp lệ.'});
    totalCount=quiz.length;
    answerRecord=req.body.answers.map((answer,index)=>{
      const selected=Number(answer?.selected);
      const options=Array.isArray(quiz[index].options)?quiz[index].options:[];
      const valid=Number.isInteger(selected)&&selected>=0&&selected<options.length;
      const isCorrect=valid&&selected===Number(quiz[index].answer);
      if(isCorrect)correctCount+=1;
      return{selected:valid?selected:-1,correct:Number(quiz[index].answer),explanation:String(quiz[index].explanation||'')};
    });
    score=Math.round(correctCount/totalCount*100);
  }
  db.progress[req.session.user.id] ||= {};
  const old = db.progress[req.session.user.id][lessonId] || {};
  const hadPrevious=Object.prototype.hasOwnProperty.call(db.progress[req.session.user.id],lessonId);
  const previousProgress=hadPrevious?{...old}:null;
  const timestamp=new Date().toISOString();
  db.progress[req.session.user.id][lessonId] = {
    ...old, status: status || old.status || 'in-progress',
    score: score!==undefined ? score : old.score,
    bestScore: score!==undefined ? Math.max(Number(old.bestScore || 0), score) : old.bestScore,
    updatedAt: timestamp
  };
  const quizResult=quizSubmission?{id:makeId('quiz'),userId:req.session.user.id,lessonId,score,correctCount,totalCount,answers:answerRecord,createdAt:timestamp}:null;
  if(quizResult)db.quizResults.push(quizResult);
  const learningEvents=[];
  const eventDay=dayKey(),eventUser=req.session.user.id;
  if(quizSubmission)learningEvents.push({id:makeId('event'),userId:eventUser,type:'quiz',day:eventDay,minutes:0,lessonId,score,details:{correctCount,totalCount},createdAt:timestamp});
  if(status==='completed'&&!(previousProgress&&previousProgress.status==='completed'))learningEvents.push({id:makeId('event'),userId:eventUser,type:'lesson',day:eventDay,minutes:0,lessonId,score:null,details:{},createdAt:timestamp});
  db.studyEvents.push(...learningEvents);
  try{await saveDb();res.json({ progress: db.progress[req.session.user.id][lessonId],quizResult:quizSubmission?{score,correctCount,totalCount,answers:answerRecord}:undefined });}
  catch(error){
    if(hadPrevious)db.progress[req.session.user.id][lessonId]=previousProgress;
    else delete db.progress[req.session.user.id][lessonId];
    if(quizResult)db.quizResults=db.quizResults.filter(item=>item.id!==quizResult.id);
    db.studyEvents=db.studyEvents.filter(item=>!learningEvents.includes(item));
    next(error);
  }
});

function canAccessLesson(sessionUser, lesson) {
  return Boolean(lesson && (sessionUser.role === 'admin' || accessOf(sessionUser).includes(lesson.courseId)));
}
app.get('/api/lessons/:lessonId/annotations', requireLogin, (req,res)=>{
  const lesson=db.lessons.find(item=>item.id===req.params.lessonId);
  if(!lesson)return res.status(404).json({error:'Không tìm thấy bài học.'});
  if(!canAccessLesson(req.session.user,lesson))return res.status(403).json({error:'Tài khoản chưa được mở quyền cấp độ này.'});
  const userAnnotations=db.lessonAnnotations.filter(item=>item.lessonId===lesson.id&&item.userId===req.session.user.id);
  res.json({annotations:userAnnotations});
});
app.post('/api/lessons/:lessonId/annotations',requireLogin,async(req,res,next)=>{
  const lesson=db.lessons.find(item=>item.id===req.params.lessonId);
  if(!lesson)return res.status(404).json({error:'Không tìm thấy bài học.'});
  if(!canAccessLesson(req.session.user,lesson))return res.status(403).json({error:'Tài khoản chưa được mở quyền cấp độ này.'});
  const body=req.body||{};
  if(!['highlight','note'].includes(body.annotation_type))return res.status(400).json({error:'Loại ghi chú không hợp lệ.'});
  const selectedText=String(body.selected_text||'');
  const start=Number(body.start_offset),end=Number(body.end_offset);
  if(!selectedText.trim()||selectedText.length>10000||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end-start!==selectedText.length)return res.status(400).json({error:'Đoạn văn được chọn không hợp lệ.'});
  if(body.annotation_type==='note'&&!String(body.note_text||'').trim())return res.status(400).json({error:'Ghi chú không được để trống.'});
  const now=new Date().toISOString();
  const annotation={id:makeId('annotation'),userId:req.session.user.id,lessonId:lesson.id,annotation_type:body.annotation_type,selected_text:selectedText,start_offset:start,end_offset:end,prefix_context:String(body.prefix_context||'').slice(-100),suffix_context:String(body.suffix_context||'').slice(0,100),note_text:String(body.note_text||'').slice(0,4000),color:'#EFFF00',created_at:now,updated_at:now};
  db.lessonAnnotations.push(annotation);
  try{await saveDb();res.status(201).json({annotation});}
  catch(error){db.lessonAnnotations=db.lessonAnnotations.filter(item=>item.id!==annotation.id);next(error);}
});
app.put('/api/lessons/:lessonId/annotations/:annotationId',requireLogin,async(req,res,next)=>{
  const annotation=db.lessonAnnotations.find(item=>item.id===req.params.annotationId&&item.lessonId===req.params.lessonId&&item.userId===req.session.user.id);
  if(!annotation)return res.status(404).json({error:'Không tìm thấy ghi chú.'});
  if(annotation.annotation_type!=='note')return res.status(400).json({error:'Chỉ có thể chỉnh sửa nội dung ghi chú.'});
  const noteText=String(req.body?.note_text||'').trim();
  if(!noteText||noteText.length>4000)return res.status(400).json({error:'Ghi chú cần có từ 1 đến 4000 ký tự.'});
  const previous=annotation.note_text;annotation.note_text=noteText;annotation.updated_at=new Date().toISOString();
  try{await saveDb();res.json({annotation});}
  catch(error){annotation.note_text=previous;next(error);}
});
app.delete('/api/lessons/:lessonId/annotations/:annotationId',requireLogin,async(req,res,next)=>{
  const index=db.lessonAnnotations.findIndex(item=>item.id===req.params.annotationId&&item.lessonId===req.params.lessonId&&item.userId===req.session.user.id);
  if(index<0)return res.status(404).json({error:'Không tìm thấy ghi chú.'});
  const [removed]=db.lessonAnnotations.splice(index,1);
  try{await saveDb();res.json({ok:true});}
  catch(error){db.lessonAnnotations.splice(index,0,removed);next(error);}
});

app.get('/api/admin/users', requireLogin, requireAdmin, (req, res) => res.json({ users: db.users.map(({ passwordHash, ...u }) => u) }));
app.post('/api/admin/users', requireLogin, requireAdmin, async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) return res.status(400).json({ error: 'Username phải dài 3–32 ký tự, chỉ gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.' });
  if (password.length < 8) return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 8 ký tự.' });
  if (db.users.some(u => u.username.toLowerCase() === username.toLowerCase())) return res.status(409).json({ error: 'Username đã tồn tại.' });
  const access = cleanAccess(req.body?.access);
  const user = { id: makeId('user'), username, passwordHash: await bcrypt.hash(password, 10), role: 'student', access: req.body?.access === undefined ? ['hsk3'] : access, createdAt: new Date().toISOString() };
  db.users.push(user);
  try{await saveDb();}
  catch(error){db.users=db.users.filter(item=>item.id!==user.id);console.error('Create student error:',error);return res.status(500).json({error:'Không thể lưu tài khoản.'});}
  const { passwordHash, ...safeUser } = user;
  res.status(201).json({ user: safeUser });
});
app.put('/api/admin/users/:id/access', requireLogin, requireAdmin, async (req, res, next) => {
  const target = db.users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  if (target.role !== 'student') return res.status(400).json({ error: 'Chỉ tài khoản học viên có thể thay đổi quyền cấp độ.' });
  const previous=target.access;
  target.access = cleanAccess(req.body?.access);
  try{await saveDb();res.json({ access: target.access });}
  catch(error){target.access=previous;next(error);}
});
app.delete('/api/admin/users/:id', requireLogin, requireAdmin, async (req, res, next) => {
  if (req.params.id === req.session.user.id) return res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
  const target = db.users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  if (target.role === 'admin') return res.status(400).json({ error: 'Không thể xóa tài khoản admin bằng thao tác này.' });
  const previous={users:db.users,progress:cloneState(db.progress),annotations:db.lessonAnnotations,quizzes:db.quizResults,speaking:db.speakingResults};
  db.users = db.users.filter(u => u.id !== target.id); delete db.progress[target.id];
  db.lessonAnnotations=db.lessonAnnotations.filter(item=>item.userId!==target.id);
  db.quizResults=db.quizResults.filter(item=>item.userId!==target.id);
  db.speakingResults=db.speakingResults.filter(item=>item.userId!==target.id);
  const learningSnap=removeUserLearningData(target.id);
  try{await saveDb();res.json({ ok: true });}
  catch(error){db.users=previous.users;db.progress=previous.progress;db.lessonAnnotations=previous.annotations;db.quizResults=previous.quizzes;db.speakingResults=previous.speaking;restoreLearningData(learningSnap);next(error);}
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${path.extname(file.originalname).toLowerCase().slice(0, 10)}`)
});
const upload = multer({ storage: isProduction ? multer.memoryStorage() : storage, limits: { fileSize: 25 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  const ok = /^(audio\/(mpeg|mp3|wav|ogg|webm|mp4|aac|x-m4a)|video\/(mp4|webm)|image\/(png|jpeg|jpg|webp|gif))$/.test(file.mimetype);
  const error=ok?null:Object.assign(new Error('Chỉ nhận tệp audio hoặc hình ảnh phổ biến.'),{status:415});
  cb(error, ok);
} });
const memoryUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  const ok = /^audio\//.test(file.mimetype);
  const error=ok?null:Object.assign(new Error('Tệp nộp phải là audio.'),{status:415});
  cb(error, ok);
} });
const supportedMedia = new Set(['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/webm','video/webm','video/mp4','audio/mp4','audio/aac','image/png','image/jpeg','image/webp','image/gif']);
app.post('/api/admin/upload', requireLogin, requireAdmin, upload.single('file'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'Chưa chọn tệp.' });
  try {
    const buffer=req.file.buffer||await fs.promises.readFile(req.file.path);
    const detected=await fileTypeFromBuffer(buffer);
    if(!detected||!supportedMedia.has(detected.mime))return res.status(400).json({error:'Định dạng nội dung tệp không được hỗ trợ.'});
    const isImage=detected.mime.startsWith('image/');
    const isAudio=['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/webm','video/webm','video/mp4','audio/mp4','audio/aac'].includes(detected.mime);
    if(!(isImage||isAudio)||isImage!==req.file.mimetype.startsWith('image/'))return res.status(400).json({error:'Định dạng file không phù hợp với nội dung thực tế.'});
    if(supabase){
      const bucket=req.body?.bucket==='hskk-media'?'hskk-media':'lesson-media';
      const ext=path.extname(req.file.originalname).toLowerCase().replace(/[^.a-z0-9]/g,'').slice(0,8)||`.${detected.ext}`;
      const objectPath=`${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
      const {error}=await supabase.storage.from(bucket).upload(objectPath,buffer,{contentType:detected.mime,upsert:false});
      if(error)throw new Error(`Supabase Storage upload failed: ${error.message}`);
      const {data:publicData}=supabase.storage.from(bucket).getPublicUrl(objectPath);
      return res.json({url:publicData.publicUrl,originalName:req.file.originalname,mimeType:detected.mime,size:req.file.size});
    }
    res.json({ url: `/uploads/${req.file.filename}`, originalName: req.file.originalname, mimeType: detected.mime, size: req.file.size });
  } catch(error) {
    next(error);
  }
});

function validateLesson(body) {
  const required = ['courseId', 'bookType', 'unitTitle', 'title'];
  for (const key of required) if (!String(body[key] || '').trim()) return `${key} không được để trống.`;
  if (!['textbook', 'workbook'].includes(body.bookType)) return 'Loại sách không hợp lệ.';
  if (!db.courses.some(c => c.id === body.courseId)) return 'Cấp HSK không hợp lệ.';
  if (body.vocabulary && !Array.isArray(body.vocabulary)) return 'Danh sách từ vựng không hợp lệ.';
  if (body.quiz && !Array.isArray(body.quiz)) return 'Danh sách câu hỏi không hợp lệ.';
  if (body.introQuestions && !Array.isArray(body.introQuestions)) return 'Câu hỏi đầu bài không hợp lệ.';
  return null;
}
app.post('/api/admin/lessons', requireLogin, requireAdmin, async (req, res, next) => {
  const error = validateLesson(req.body || {}); if (error) return res.status(400).json({ error });
  const now=new Date().toISOString();
  const lesson = { ...req.body, content:sanitizeLessonContent(req.body.content||''),introQuestions:Array.isArray(req.body.introQuestions)?req.body.introQuestions.map(item=>String(item).trim()).filter(Boolean):[],id: makeId('lesson'), createdAt: now };
  db.lessons.push(lesson);
  try{await saveDb();res.status(201).json({ lesson });}
  catch(saveError){db.lessons=db.lessons.filter(item=>item.id!==lesson.id);next(saveError);}
});
app.put('/api/admin/lessons/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const index = db.lessons.findIndex(l => l.id === req.params.id); if (index < 0) return res.status(404).json({ error: 'Không tìm thấy nội dung.' });
  const error = validateLesson(req.body || {}); if (error) return res.status(400).json({ error });
  const previous=db.lessons[index];
  db.lessons[index] = { ...previous, ...req.body,content:sanitizeLessonContent(req.body.content||''),introQuestions:Array.isArray(req.body.introQuestions)?req.body.introQuestions.map(item=>String(item).trim()).filter(Boolean):[], id: req.params.id, updatedAt: new Date().toISOString() };
  try{await saveDb();res.json({ lesson: db.lessons[index] });}
  catch(saveError){db.lessons[index]=previous;next(saveError);}
});
app.delete('/api/admin/lessons/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const lesson=db.lessons.find(l=>l.id===req.params.id);
  if(!lesson)return res.status(404).json({error:'Không tìm thấy bài học.'});
  const oldLessons=db.lessons,oldProgress=cloneState(db.progress),oldAnnotations=db.lessonAnnotations,oldQuiz=db.quizResults;
  db.lessons = db.lessons.filter(l => l.id !== req.params.id);
  db.lessonAnnotations=db.lessonAnnotations.filter(item=>item.lessonId!==req.params.id);
  db.quizResults=db.quizResults.filter(item=>item.lessonId!==req.params.id);
  for(const rows of Object.values(db.progress))delete rows[req.params.id];
  try{await saveDb();res.json({ ok: true });}
  catch(saveError){db.lessons=oldLessons;db.progress=oldProgress;db.lessonAnnotations=oldAnnotations;db.quizResults=oldQuiz;next(saveError);}
});

app.post('/api/admin/hskk', requireLogin, requireAdmin, async (req, res, next) => {
  const b = req.body || {};
  if (![4, 5, 6].includes(Number(b.level)) || !b.title || !b.type || !b.prompt) return res.status(400).json({ error: 'Vui lòng nhập cấp độ, dạng bài, tiêu đề và yêu cầu.' });
  const task = { ...b, level: Number(b.level), prepSec: Number(b.prepSec || 60), answerSec: Number(b.answerSec || 90), id: makeId('speaking'), createdAt: new Date().toISOString() };
  db.hskkTasks.push(task);
  try{await saveDb();res.status(201).json({ task });}
  catch(saveError){db.hskkTasks=db.hskkTasks.filter(item=>item.id!==task.id);next(saveError);}
});
app.put('/api/admin/hskk/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const i = db.hskkTasks.findIndex(t => t.id === req.params.id); if (i < 0) return res.status(404).json({ error: 'Không tìm thấy đề.' });
  const previous=db.hskkTasks[i];
  db.hskkTasks[i] = { ...db.hskkTasks[i], ...req.body, level: Number(req.body.level), prepSec: Number(req.body.prepSec || 60), answerSec: Number(req.body.answerSec || 90), id: req.params.id, updatedAt: new Date().toISOString() };
  try{await saveDb();res.json({ task: db.hskkTasks[i] });}
  catch(saveError){db.hskkTasks[i]=previous;next(saveError);}
});
app.delete('/api/admin/hskk/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const oldTasks=db.hskkTasks,oldResults=db.speakingResults;db.hskkTasks=db.hskkTasks.filter(t=>t.id!==req.params.id);
  if(oldTasks.length===db.hskkTasks.length)return res.status(404).json({error:'Không tìm thấy đề.'});
  db.speakingResults=db.speakingResults.map(result=>result.taskId===req.params.id?{...result,taskId:null}:result);
  try{await saveDb();res.json({ok:true});}
  catch(saveError){db.hskkTasks=oldTasks;db.speakingResults=oldResults;next(saveError);}
});
app.get('/api/admin/student-progress', requireLogin, requireAdmin, (_req, res) => {
  const students = db.users.filter(u => u.role === 'student').map(u => {
    const rows = Object.values(db.progress[u.id] || {});
    const scores = rows.map(p => Number(p.bestScore)).filter(Number.isFinite);
    const last = rows.map(p => p.updatedAt).filter(Boolean).sort().at(-1) || null;
    return { id: u.id, username: u.username, completed: rows.filter(p => p.status === 'completed').length, totalTouched: rows.length, averageScore: scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length) : null, lastActive: last };
  });
  res.json({ students });
});
app.get('/api/admin/speaking-results', requireLogin, requireAdmin, (_req, res) => {
  res.json({ results: db.speakingResults.slice().reverse().map(r => ({ id:r.id, username:r.username, level:r.level, taskId:r.taskId, overall:r.evaluation?.overall ?? null, createdAt:r.createdAt, summary:r.evaluation?.summary || '' })) });
});
app.get('/api/admin/overview', requireLogin, requireAdmin, (_req, res) => {
  const studentIds = db.users.filter(u => u.role === 'student').map(u => u.id);
  const allProgress = studentIds.flatMap(id => Object.values(db.progress[id] || {}));
  const scores = allProgress.map(p => Number(p.bestScore)).filter(Number.isFinite);
  res.json({ students: studentIds.length, lessons: db.lessons.length, speakingTasks: db.hskkTasks.length, completed: allProgress.filter(p => p.status === 'completed').length, averageScore: scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length) : 0 });
});

// DeepSeek ASR transcribes speech; the LLM scores content and gives an explicitly labelled pronunciation proxy.
// The transcript endpoint does not provide phoneme- or tone-level scoring, so the app must not present it as such.
app.post('/api/hskk/evaluate', requireLogin, memoryUpload.single('audio'), async (req, res) => {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Chưa cấu hình DEEPSEEK_API_KEY. Hãy thêm API key vào tệp .env rồi khởi động lại máy chủ.' });
  if (!req.file) return res.status(400).json({ error: 'Bạn chưa tải bản ghi âm lên.' });
  if (req.file.size > 8 * 1024 * 1024) return res.status(413).json({ error: 'Bản ghi vượt quá 8 MB. Vui lòng ghi âm ngắn hơn.' });
  const taskForLevel = db.hskkTasks.find(t => t.id === req.body.taskId);
  const level = Number(req.body.level || taskForLevel?.level || 0);
  if (!accessOf(req.session.user).includes(`hsk${level}`)) return res.status(403).json({ error: 'Tài khoản chưa được mở quyền cấp độ này.' });
  try {
    const form = new FormData();
    form.append('file', new Blob([req.file.buffer], { type: req.file.mimetype || 'audio/wav' }), 'answer.wav');
    const asrRes = await fetch('https://api.deepseek.com/v1/tools/asr', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(120000) });
    if (!asrRes.ok) throw new Error(`DeepSeek ASR trả về ${asrRes.status}: ${(await asrRes.text()).slice(0, 400)}`);
    const asr = await asrRes.json();
    const task = db.hskkTasks.find(t => t.id === req.body.taskId);
    const prompt = String(req.body.prompt || task?.prompt || '').slice(0, 4000);
    const reference = String(req.body.referenceText || task?.referenceText || '').slice(0, 6000);
    const transcript = String(asr.text || '').slice(0, 10000);
    const scoringPrompt = `Bạn là giám khảo luyện thi Nói tiếng Trung HSK 3.0. Chấm bài nói theo đề và nội dung nhận dạng được. Trả về JSON thuần đúng schema. Không tự bịa lỗi âm vị vì bạn chỉ nhận được bản phiên âm ASR, không nghe trực tiếp âm thanh.\nCấp độ: ${req.body.level || task?.level || 'không rõ'}\nDạng bài: ${req.body.taskType || task?.type || 'không rõ'}\nYêu cầu: ${prompt}\nVăn bản tham chiếu: ${reference || 'Không có'}\nBản nhận dạng ASR: ${transcript}\n\nHãy chấm: content (0-100), completion (0-100), grammar (0-100), vocabulary (0-100), fluency_proxy (0-100), pronunciation_proxy (0-100). pronunciation_proxy chỉ là chỉ báo gián tiếp dựa trên mức độ ASR nhận dạng được và sự nhất quán văn bản, không phải điểm phát âm/ thanh điệu chuẩn. Nếu không đủ dữ liệu, ghi rõ confidence thấp và tránh khẳng định. Tính overall (0-100) theo trọng số: content 30%, completion 20%, grammar 15%, vocabulary 15%, fluency_proxy 10%, pronunciation_proxy 10%. Trả về object gồm overall, bandLabel, scores (các mục trên), confidence ('low'|'medium'|'high'), summary, strengths (mảng 2-3 ý), improvements (mảng 2-3 ý), correctedVersion, estimatedIssues (mảng). Tất cả lời khuyên bằng tiếng Việt, ví dụ tiếng Trung nếu hữu ích.`;
    const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
    const llmRes = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [ { role: 'system', content: 'Bạn chấm bài luyện nói tiếng Trung. Luôn trung thực về giới hạn dữ liệu. Chỉ trả JSON hợp lệ.' }, { role: 'user', content: scoringPrompt } ], response_format: { type: 'json_object' }, thinking: { type: 'disabled' }, temperature: 0.2, max_tokens: 1800 }),
      signal: AbortSignal.timeout(120000)
    });
    if (!llmRes.ok) throw new Error(`DeepSeek Chat trả về ${llmRes.status}: ${(await llmRes.text()).slice(0, 400)}`);
    const completion = await llmRes.json();
    let evaluation;
    try { evaluation = JSON.parse(completion.choices?.[0]?.message?.content || '{}'); }
    catch { throw new Error('AI trả về định dạng kết quả không hợp lệ. Hãy thử lại.'); }
    const result = { id: makeId('result'), userId: req.session.user.id, username: req.session.user.username, taskId: req.body.taskId || task?.id || null, level: Number(req.body.level || task?.level || 0), transcript, durationMs: asr.duration_ms || null, evaluation, createdAt: new Date().toISOString() };
    db.speakingResults.push(result);
    try{await saveDb();}
    catch(saveError){db.speakingResults=db.speakingResults.filter(item=>item.id!==result.id);throw saveError;}
    res.json({ transcript, durationMs: result.durationMs, evaluation, resultId: result.id, limitations: 'DeepSeek ASR cung cấp bản nhận dạng văn bản. Điểm pronunciation_proxy chỉ là ước lượng gián tiếp; hệ thống chưa phân tích trực tiếp âm vị, thanh điệu hoặc khẩu hình.' });
  } catch (error) {
    console.error('HSKK evaluation error:', error);
    res.status(502).json({ error: error.message || 'Không thể kết nối dịch vụ chấm điểm DeepSeek.' });
  }
});
app.get('/api/hskk/results', requireLogin, (req, res) => {
  const results = db.speakingResults.filter(r => req.session.user.role === 'admin' || r.userId === req.session.user.id).map(r => ({ ...r, userId: undefined }));
  res.json({ results });
});

// ======================================
// CHẾ ĐỘ HỌC TẬP: mục tiêu, thời gian, từ cần học, ghi chú, lỗi sai, luyện đề, chính tả, shadowing, AI
// ======================================
const LEARNING_USER_COLLECTIONS = ['studyEvents', 'vocabWords', 'studyNotes', 'shadowingResults', 'dictationResults'];
const MAX_DAILY_TIME_MINUTES = 720;

function httpError(status, message) { return Object.assign(new Error(message), { status }); }
function timestampOf(value) { const t = new Date(value).getTime(); return Number.isFinite(t) ? t : 0; }
function clampScore(value) { return Math.max(0, Math.min(100, Math.round(Number(value) || 0))); }
function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
function removeUserLearningData(userId) {
  const snap = { userId, goals: db.studyGoals[userId], collections: {} };
  for (const key of LEARNING_USER_COLLECTIONS) {
    snap.collections[key] = db[key];
    db[key] = db[key].filter(item => item.userId !== userId);
  }
  delete db.studyGoals[userId];
  return snap;
}
function restoreLearningData(snap) {
  for (const key of LEARNING_USER_COLLECTIONS) db[key] = snap.collections[key];
  if (snap.goals) db.studyGoals[snap.userId] = snap.goals;
}

// Câu hỏi trắc nghiệm mà học viên được phép luyện (chỉ các bài đã mở quyền).
function examPool(user, courseId = '') {
  return db.lessons
    .filter(lesson => canAccessLesson(user, lesson) && (!courseId || lesson.courseId === courseId))
    .flatMap(lesson => (lesson.quiz || []).map((q, index) => ({
      key: `${lesson.id}::${index}`, lessonId: lesson.id, lessonTitle: lesson.title,
      question: q.question, options: Array.isArray(q.options) ? q.options : [],
      answer: Number(q.answer), explanation: String(q.explanation || '')
    })))
    .filter(q => q.options.length >= 2);
}

// ---------- Gemini ----------
const aiCallCounts = new Map();
function enforceAiQuota(userId, limitPerHour) {
  const hour = Math.floor(Date.now() / 3600000);
  const key = `${userId}:${hour}`;
  for (const existing of aiCallCounts.keys()) if (!existing.endsWith(`:${hour}`)) aiCallCounts.delete(existing);
  const used = (aiCallCounts.get(key) || 0) + 1;
  if (used > limitPerHour) throw httpError(429, 'Bạn đã dùng hết lượt AI trong giờ này. Vui lòng thử lại sau.');
  aiCallCounts.set(key, used);
}
async function callGemini(parts, { json = true, temperature = 0.3 } = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw httpError(503, 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.');
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  let response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) } }),
      signal: AbortSignal.timeout(90000)
    });
  } catch {
    throw httpError(502, 'Không kết nối được dịch vụ Gemini.');
  }
  if (!response.ok) {
    console.error('Gemini error:', response.status, (await response.text()).slice(0, 400));
    throw httpError(502, `Gemini trả về lỗi ${response.status}. Kiểm tra GEMINI_API_KEY hoặc thử lại.`);
  }
  const data = await response.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
  if (!json) return text;
  try { return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); }
  catch { throw httpError(502, 'AI trả về định dạng không hợp lệ. Hãy thử lại.'); }
}

// ---------- Tổng quan, mục tiêu, thời gian ----------
app.get('/api/study/summary', requireLogin, (req, res) => {
  const user = req.session.user;
  const events = db.studyEvents.filter(e => e.userId === user.id);
  const goals = db.studyGoals[user.id] || defaultGoals();
  const lessonsById = new Map(db.lessons.filter(l => canAccessLesson(user, l)).map(l => [l.id, l]));
  const quizResults = db.quizResults.filter(r => r.userId === user.id && lessonsById.has(r.lessonId));
  const examEvents = events.filter(e => e.type === 'exam');
  res.json({
    goals,
    summary: buildSummary({ events, goals }),
    words: db.vocabWords.filter(w => w.userId === user.id).sort((a, b) => timestampOf(b.createdAt) - timestampOf(a.createdAt)),
    notes: db.studyNotes.filter(n => n.userId === user.id).sort((a, b) => timestampOf(b.createdAt) - timestampOf(a.createdAt)).slice(0, 50),
    mistakes: collectMistakes({ quizResults, examEvents, lessonsById }).slice(0, 40)
  });
});

app.put('/api/study/goals', requireLogin, async (req, res, next) => {
  let goals;
  try { goals = sanitizeGoals(req.body || {}); } catch (error) { return res.status(error.status || 400).json({ error: error.message }); }
  const userId = req.session.user.id;
  const previous = db.studyGoals[userId];
  db.studyGoals[userId] = { ...goals, updatedAt: new Date().toISOString() };
  try { await saveDb(); res.json({ goals: db.studyGoals[userId] }); }
  catch (error) { if (previous) db.studyGoals[userId] = previous; else delete db.studyGoals[userId]; next(error); }
});

app.post('/api/study/time', requireLogin, async (req, res, next) => {
  const requested = Number(req.body?.minutes);
  if (!Number.isInteger(requested) || requested < 1 || requested > 15) return res.status(400).json({ error: 'Số phút học không hợp lệ.' });
  const userId = req.session.user.id, day = dayKey(), now = new Date().toISOString();
  let row = db.studyEvents.find(e => e.userId === userId && e.day === day && e.type === 'time');
  const created = !row;
  const before = row ? row.minutes : 0;
  const minutes = Math.min(requested, MAX_DAILY_TIME_MINUTES - before);
  if (minutes <= 0) return res.json({ minutesToday: before });
  if (row) row.minutes += minutes;
  else { row = { id: makeId('event'), userId, type: 'time', day, minutes, lessonId: null, score: null, details: {}, createdAt: now }; db.studyEvents.push(row); }
  try { await saveDb(); res.json({ minutesToday: before + minutes }); }
  catch (error) {
    if (created) db.studyEvents = db.studyEvents.filter(e => e !== row); else row.minutes = before;
    next(error);
  }
});

// ---------- Từ cần học trong ngày ----------
app.post('/api/study/words', requireLogin, async (req, res, next) => {
  const body = req.body || {};
  const hanzi = String(body.hanzi || '').trim().slice(0, 40);
  if (!hanzi) return res.status(400).json({ error: 'Thiếu chữ Hán cần thêm.' });
  const userId = req.session.user.id;
  const existing = db.vocabWords.find(w => w.userId === userId && w.hanzi === hanzi);
  if (existing) return res.json({ word: existing, existed: true });
  const now = new Date().toISOString();
  const word = {
    id: makeId('word'), userId, hanzi,
    pinyin: String(body.pinyin || '').slice(0, 120), meaning: String(body.meaning || '').slice(0, 500),
    example: String(body.example || '').slice(0, 500), lessonId: body.lessonId ? String(body.lessonId) : null,
    status: 'learning', createdAt: now, updatedAt: now
  };
  db.vocabWords.push(word);
  try { await saveDb(); res.status(201).json({ word }); }
  catch (error) { db.vocabWords = db.vocabWords.filter(w => w !== word); next(error); }
});

app.put('/api/study/words/:id', requireLogin, async (req, res, next) => {
  const word = db.vocabWords.find(w => w.id === req.params.id && w.userId === req.session.user.id);
  if (!word) return res.status(404).json({ error: 'Không tìm thấy từ này.' });
  const status = String(req.body?.status || '');
  if (!WORD_STATUSES.includes(status)) return res.status(400).json({ error: 'Trạng thái từ không hợp lệ.' });
  const previous = { status: word.status, updatedAt: word.updatedAt };
  word.status = status; word.updatedAt = new Date().toISOString();
  try { await saveDb(); res.json({ word }); }
  catch (error) { Object.assign(word, previous); next(error); }
});

app.delete('/api/study/words/:id', requireLogin, async (req, res, next) => {
  const index = db.vocabWords.findIndex(w => w.id === req.params.id && w.userId === req.session.user.id);
  if (index < 0) return res.status(404).json({ error: 'Không tìm thấy từ này.' });
  const [removed] = db.vocabWords.splice(index, 1);
  try { await saveDb(); res.json({ ok: true }); }
  catch (error) { db.vocabWords.splice(index, 0, removed); next(error); }
});

// ---------- Ghi chú nhanh ----------
app.post('/api/study/notes', requireLogin, async (req, res, next) => {
  const body = String(req.body?.body || '').trim();
  if (!body || body.length > 4000) return res.status(400).json({ error: 'Ghi chú cần có từ 1 đến 4000 ký tự.' });
  const now = new Date().toISOString();
  const note = { id: makeId('note'), userId: req.session.user.id, lessonId: req.body?.lessonId ? String(req.body.lessonId) : null, body, createdAt: now, updatedAt: now };
  db.studyNotes.push(note);
  try { await saveDb(); res.status(201).json({ note }); }
  catch (error) { db.studyNotes = db.studyNotes.filter(n => n !== note); next(error); }
});

app.delete('/api/study/notes/:id', requireLogin, async (req, res, next) => {
  const index = db.studyNotes.findIndex(n => n.id === req.params.id && n.userId === req.session.user.id);
  if (index < 0) return res.status(404).json({ error: 'Không tìm thấy ghi chú.' });
  const [removed] = db.studyNotes.splice(index, 1);
  try { await saveDb(); res.json({ ok: true }); }
  catch (error) { db.studyNotes.splice(index, 0, removed); next(error); }
});

// ---------- Luyện đề ----------
app.get('/api/exam/questions', requireLogin, (req, res) => {
  const courseId = String(req.query.courseId || '');
  const count = Math.min(30, Math.max(3, Number(req.query.count) || 10));
  const pool = examPool(req.session.user, courseId);
  if (pool.length < 3) return res.status(400).json({ error: 'Chưa đủ câu hỏi để tạo đề ở cấp độ này.' });
  const questions = shuffled(pool).slice(0, count).map(({ answer, explanation, ...q }) => q);
  res.json({ questions });
});

app.post('/api/exam/submit', requireLogin, async (req, res, next) => {
  const user = req.session.user;
  const pool = new Map(examPool(user).map(q => [q.key, q]));
  const submitted = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!submitted.length || submitted.length > 30) return res.status(400).json({ error: 'Bài luyện đề không hợp lệ.' });
  const seen = new Set();
  const items = [];
  for (const entry of submitted) {
    const key = String(entry?.key || '');
    const question = pool.get(key);
    if (!question || seen.has(key)) return res.status(400).json({ error: 'Đề luyện không hợp lệ hoặc đã thay đổi. Vui lòng tạo đề mới.' });
    seen.add(key);
    items.push({ key, selected: Number.isInteger(Number(entry.selected)) ? Number(entry.selected) : -1 });
  }
  const graded = gradeAnswers(items.map(i => ({ key: i.key, answer: pool.get(i.key).answer })), items);
  const details = graded.items.map(item => {
    const q = pool.get(item.key);
    return {
      key: item.key, lessonId: q.lessonId, lessonTitle: q.lessonTitle, question: q.question, correct: item.correct,
      yourAnswer: item.selected >= 0 ? q.options[item.selected] ?? '—' : 'Chưa chọn',
      correctAnswer: q.options[q.answer] ?? '', explanation: q.explanation
    };
  });
  const wrong = details.filter(d => !d.correct).map(({ key, correct, ...rest }) => rest);
  const now = new Date().toISOString();
  const event = { id: makeId('event'), userId: user.id, type: 'exam', day: dayKey(), minutes: 0, lessonId: null, score: graded.score, details: { total: graded.total, correctCount: graded.correctCount, wrong }, createdAt: now };
  db.studyEvents.push(event);
  try { await saveDb(); res.json({ score: graded.score, correctCount: graded.correctCount, total: graded.total, items: details }); }
  catch (error) { db.studyEvents = db.studyEvents.filter(e => e !== event); next(error); }
});

// ---------- Nghe chép chính tả ----------
function dictationCategoryView(category) {
  const clips = db.dictationClips.filter(c => c.categoryId === category.id);
  return { id: category.id, name: category.name, description: category.description, sortOrder: category.sortOrder, clipCount: clips.length };
}
function clipMeta(clip) {
  return {
    id: clip.id, categoryId: clip.categoryId, title: clip.title, mediaUrl: clip.mediaUrl, mediaType: clip.mediaType,
    segmentCount: clip.segments.length, duration: clip.segments.length ? clip.segments[clip.segments.length - 1].end : 0
  };
}

app.get('/api/dictation/categories', requireLogin, (_req, res) => {
  const categories = db.dictationCategories.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)).map(dictationCategoryView);
  res.json({ categories });
});

app.get('/api/dictation/categories/:id/clips', requireLogin, (req, res) => {
  if (!db.dictationCategories.some(c => c.id === req.params.id)) return res.status(404).json({ error: 'Không tìm thấy chủ đề.' });
  res.json({ clips: db.dictationClips.filter(c => c.categoryId === req.params.id).map(clipMeta) });
});

// Học viên chỉ nhận mốc thời gian; nội dung từng đoạn tải riêng khi bấm "Xem transcript".
app.get('/api/dictation/clips/:id', requireLogin, (req, res) => {
  const clip = db.dictationClips.find(c => c.id === req.params.id);
  if (!clip) return res.status(404).json({ error: 'Không tìm thấy clip.' });
  res.json({ clip: { ...clipMeta(clip), segments: clip.segments.map((s, index) => ({ index, start: s.start, end: s.end })) } });
});

app.get('/api/dictation/clips/:id/segments/:index', requireLogin, (req, res) => {
  const clip = db.dictationClips.find(c => c.id === req.params.id);
  const segment = clip?.segments[Number(req.params.index)];
  if (!segment) return res.status(404).json({ error: 'Không tìm thấy đoạn này.' });
  res.json({ text: segment.text });
});

app.post('/api/dictation/clips/:id/results', requireLogin, async (req, res, next) => {
  const clip = db.dictationClips.find(c => c.id === req.params.id);
  if (!clip) return res.status(404).json({ error: 'Không tìm thấy clip.' });
  const typed = Array.isArray(req.body?.typed) ? req.body.typed.slice(0, clip.segments.length) : [];
  const revealed = Array.isArray(req.body?.revealed) ? req.body.revealed.filter(i => Number.isInteger(i)) : [];
  const expected = clip.segments.map(s => s.text);
  const graded = scoreDictation(expected, typed);
  const now = new Date().toISOString();
  const details = graded.details.map(d => ({ ...d, expected: expected[d.index], revealed: revealed.includes(d.index) }));
  const result = { id: makeId('dictation'), userId: req.session.user.id, clipId: clip.id, score: graded.score, totalSegments: expected.length, details, createdAt: now };
  const event = { id: makeId('event'), userId: req.session.user.id, type: 'dictation', day: dayKey(), minutes: 0, lessonId: null, score: graded.score, details: { clipId: clip.id }, createdAt: now };
  db.dictationResults.push(result); db.studyEvents.push(event);
  try { await saveDb(); res.status(201).json({ score: graded.score, details }); }
  catch (error) { db.dictationResults = db.dictationResults.filter(r => r !== result); db.studyEvents = db.studyEvents.filter(e => e !== event); next(error); }
});

// Quản trị chính tả
function parseClipBody(body) {
  const title = String(body.title || '').trim();
  const categoryId = String(body.categoryId || '');
  const mediaUrl = String(body.mediaUrl || '').trim();
  const mediaType = body.mediaType === 'audio' ? 'audio' : 'video';
  if (!title) throw httpError(400, 'Tiêu đề clip không được để trống.');
  if (!db.dictationCategories.some(c => c.id === categoryId)) throw httpError(400, 'Chủ đề không hợp lệ.');
  if (!/^https?:\/\//.test(mediaUrl) && !mediaUrl.startsWith('/uploads/')) throw httpError(400, 'Cần đường dẫn video/audio (tải lên hoặc dán URL).');
  const { segments, errors } = parseTimeline(body.timeline);
  if (errors.length) throw httpError(400, errors.slice(0, 5).join(' '));
  if (!segments.length) throw httpError(400, 'Timeline cần ít nhất 1 đoạn.');
  return { categoryId, title, mediaUrl, mediaType, segments };
}

app.get('/api/admin/dictation', requireLogin, requireAdmin, (_req, res) => {
  res.json({
    categories: db.dictationCategories.slice().sort((a, b) => a.sortOrder - b.sortOrder).map(dictationCategoryView),
    clips: db.dictationClips.map(c => ({ ...clipMeta(c), timeline: c.segments.map(s => `${formatClock(s.start)} --> ${formatClock(s.end)} | ${s.text}`).join('\n') }))
  });
});

function formatClock(sec) {
  const ms = Math.round(sec * 1000);
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

app.post('/api/admin/dictation/categories', requireLogin, requireAdmin, async (req, res, next) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: 'Tên chủ đề không được để trống.' });
  const now = new Date().toISOString();
  const category = { id: makeId('dcat'), name, description: String(req.body?.description || '').slice(0, 500), sortOrder: Number(req.body?.sortOrder) || 0, createdAt: now, updatedAt: now };
  db.dictationCategories.push(category);
  try { await saveDb(); res.status(201).json({ category: dictationCategoryView(category) }); }
  catch (error) { db.dictationCategories = db.dictationCategories.filter(c => c !== category); next(error); }
});

app.put('/api/admin/dictation/categories/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const category = db.dictationCategories.find(c => c.id === req.params.id);
  if (!category) return res.status(404).json({ error: 'Không tìm thấy chủ đề.' });
  const name = String(req.body?.name || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: 'Tên chủ đề không được để trống.' });
  const previous = { ...category };
  Object.assign(category, { name, description: String(req.body?.description || '').slice(0, 500), sortOrder: Number(req.body?.sortOrder) || 0, updatedAt: new Date().toISOString() });
  try { await saveDb(); res.json({ category: dictationCategoryView(category) }); }
  catch (error) { Object.assign(category, previous); next(error); }
});

app.delete('/api/admin/dictation/categories/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const category = db.dictationCategories.find(c => c.id === req.params.id);
  if (!category) return res.status(404).json({ error: 'Không tìm thấy chủ đề.' });
  const old = { categories: db.dictationCategories, clips: db.dictationClips, results: db.dictationResults };
  const removedClipIds = new Set(db.dictationClips.filter(c => c.categoryId === category.id).map(c => c.id));
  db.dictationCategories = db.dictationCategories.filter(c => c !== category);
  db.dictationClips = db.dictationClips.filter(c => !removedClipIds.has(c.id));
  db.dictationResults = db.dictationResults.filter(r => !removedClipIds.has(r.clipId));
  try { await saveDb(); res.json({ ok: true }); }
  catch (error) { Object.assign(db, { dictationCategories: old.categories, dictationClips: old.clips, dictationResults: old.results }); next(error); }
});

app.post('/api/admin/dictation/clips', requireLogin, requireAdmin, async (req, res, next) => {
  let fields;
  try { fields = parseClipBody(req.body || {}); } catch (error) { return res.status(error.status || 400).json({ error: error.message }); }
  const now = new Date().toISOString();
  const clip = { id: makeId('dclip'), ...fields, createdAt: now, updatedAt: now };
  db.dictationClips.push(clip);
  try { await saveDb(); res.status(201).json({ clip: clipMeta(clip) }); }
  catch (error) { db.dictationClips = db.dictationClips.filter(c => c !== clip); next(error); }
});

app.put('/api/admin/dictation/clips/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const clip = db.dictationClips.find(c => c.id === req.params.id);
  if (!clip) return res.status(404).json({ error: 'Không tìm thấy clip.' });
  let fields;
  try { fields = parseClipBody(req.body || {}); } catch (error) { return res.status(error.status || 400).json({ error: error.message }); }
  const previous = { ...clip };
  Object.assign(clip, fields, { updatedAt: new Date().toISOString() });
  try { await saveDb(); res.json({ clip: clipMeta(clip) }); }
  catch (error) { Object.assign(clip, previous); next(error); }
});

app.delete('/api/admin/dictation/clips/:id', requireLogin, requireAdmin, async (req, res, next) => {
  const index = db.dictationClips.findIndex(c => c.id === req.params.id);
  if (index < 0) return res.status(404).json({ error: 'Không tìm thấy clip.' });
  const oldClips = db.dictationClips, oldResults = db.dictationResults;
  db.dictationClips = db.dictationClips.filter(c => c.id !== req.params.id);
  db.dictationResults = db.dictationResults.filter(r => r.clipId !== req.params.id);
  try { await saveDb(); res.json({ ok: true }); }
  catch (error) { db.dictationClips = oldClips; db.dictationResults = oldResults; next(error); }
});

// ---------- Shadowing: Gemini nghe và nhận xét accent ----------
app.post('/api/shadowing/evaluate', requireLogin, memoryUpload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file) throw httpError(400, 'Chưa có bản ghi âm.');
    const sentence = String(req.body?.text || '').trim().slice(0, 300);
    if (!sentence || !/[\u4e00-\u9fff]/.test(sentence)) throw httpError(400, 'Thiếu câu tiếng Trung để chấm.');
    const userId = req.session.user.id;
    enforceAiQuota(userId, 40);
    const feedback = await callGemini([
      { inline_data: { mime_type: 'audio/wav', data: req.file.buffer.toString('base64') } },
      { text: buildShadowingPrompt(sentence) }
    ]);
    const now = new Date().toISOString();
    const score = clampScore(feedback.overall);
    const record = { id: makeId('shadow'), userId, lessonId: req.body?.lessonId ? String(req.body.lessonId) : null, sentence, score, feedback, createdAt: now };
    const event = { id: makeId('event'), userId, type: 'shadowing', day: dayKey(), minutes: 0, lessonId: record.lessonId, score, details: {}, createdAt: now };
    db.shadowingResults.push(record); db.studyEvents.push(event);
    try { await saveDb(); res.status(201).json({ result: record }); }
    catch (error) { db.shadowingResults = db.shadowingResults.filter(r => r !== record); db.studyEvents = db.studyEvents.filter(e => e !== event); throw error; }
  } catch (error) { next(error); }
});

// ---------- Tra từ bằng AI ----------
app.post('/api/ai/word', requireLogin, async (req, res, next) => {
  try {
    const hanzi = sanitizeWordQuery(req.body?.hanzi);
    enforceAiQuota(req.session.user.id, 60);
    const info = await callGemini([{ text: buildWordPrompt(hanzi) }]);
    res.json({ word: info });
  } catch (error) { next(error); }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  const status=err.code==='LIMIT_FILE_SIZE'?413:(Number(err.status)||(err.name==='MulterError'?400:500));
  res.status(status).json({ error: err.message || 'Đã có lỗi xảy ra.' });
});

async function ensureStorageBuckets() {
  if(!supabase)return;
  const {data:existing,error:listError}=await supabase.storage.listBuckets();
  if(listError)throw new Error(`Không thể kiểm tra Supabase Storage: ${listError.message}`);
  const buckets=new Map((existing||[]).map(bucket=>[bucket.name,bucket]));
  const allowedMimeTypes=['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/webm','video/webm','audio/mp4','video/mp4','audio/aac','image/png','image/jpeg','image/webp','image/gif'];
  for(const name of ['lesson-media','hskk-media']){
    const bucketOptions={public:true,fileSizeLimit:25*1024*1024,allowedMimeTypes};
    const {error}=buckets.has(name)
      ? await supabase.storage.updateBucket(name,bucketOptions)
      : await supabase.storage.createBucket(name,bucketOptions);
    if(error)throw new Error(`Không thể tạo Storage bucket ${name}: ${error.message}`);
  }
}

try {
  if (pgPool) {
  await loadPostgresState();
  await ensureInitialAdmin();
}

await ensureStorageBuckets();
  const httpServer=app.listen(PORT,'0.0.0.0',()=>console.log(`ROAD TO HSK 9 is running on 0.0.0.0:${PORT}`));
  const shutdown=signal=>{
    console.log(`Received ${signal}; closing HTTP server.`);
    httpServer.close(error=>{
      if(error){console.error('HTTP server shutdown error:',error);process.exitCode=1;}
      if(pgPool)pgPool.end().catch(poolError=>{console.error('PostgreSQL pool shutdown error:',poolError);process.exitCode=1;});
    });
  };
  process.on('SIGTERM',()=>shutdown('SIGTERM'));
  process.on('SIGINT',()=>shutdown('SIGINT'));
} catch(error) {
  console.error('Server startup failed:',error);
  if(pgPool)await pgPool.end();
  process.exitCode=1;
}
