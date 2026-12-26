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

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('chế độ học tập: admin tạo nội dung, học viên học và lưu dữ liệu qua khởi động lại', { timeout: 60000 }, async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'road-learn-test-'));
  const dbPath = path.join(temp, 'db.json');
  const fixture = JSON.parse(await fs.readFile(path.join(root, 'data', 'db.json'), 'utf8'));
  const adminPassword = `Admin-${crypto.randomUUID()}-Long!`;
  const admin = fixture.users.find(u => u.role === 'admin');
  admin.username = 'learn-admin';
  admin.passwordHash = await bcrypt.hash(adminPassword, 4);
  fixture.users = fixture.users.filter(u => u.role === 'admin');
  fixture.lessons = [];
  fixture.hskkTasks = [];
  fixture.progress = {};
  fixture.quizResults = [];
  fixture.speakingResults = [];
  fixture.lessonAnnotations = [];
  await fs.writeFile(dbPath, JSON.stringify(fixture));

  const port = await unusedPort();
  const base = `http://127.0.0.1:${port}`;
  let child;
  const start = async () => {
    child = spawn(process.execPath, [path.join(root, 'server.js')], {
      cwd: root,
      env: { ...process.env, NODE_ENV: 'test', PORT: String(port), SESSION_SECRET: 'test-session-secret-with-sufficient-length', LOCAL_DB_FILE: dbPath, LOCAL_UPLOAD_DIR: path.join(temp, 'uploads'), DATABASE_URL: '', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_SERVER_KEY: '', GEMINI_API_KEY: '' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    child.stdout.on('data', c => { output += c; });
    child.stderr.on('data', c => { output += c; });
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(`Server exited: ${output}`);
      try { const r = await fetch(`${base}/api/health`); if (r.ok) return; } catch {}
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`Server did not start: ${output}`);
  };
  const stop = () => new Promise(resolve => { if (!child || child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  t.after(stop);

  const call = async (method, url, { body, cookie } = {}) => {
    const response = await fetch(`${base}${url}`, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };

  await start();
  const adminLogin = await call('POST', '/api/auth/login', { body: { username: 'learn-admin', password: adminPassword } });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.cookie;

  // Admin tạo học viên, bài học có quiz, chủ đề và clip chính tả
  const created = await call('POST', '/api/admin/users', { cookie: adminCookie, body: { username: 'learner01', password: 'StudentPass123', access: ['hsk3'] } });
  assert.equal(created.status, 201);
  const studentLogin = await call('POST', '/api/auth/login', { body: { username: 'learner01', password: 'StudentPass123' } });
  const cookie = studentLogin.cookie;

  const lesson = await call('POST', '/api/admin/lessons', { cookie: adminCookie, body: {
    courseId: 'hsk3', bookType: 'textbook', unitTitle: 'Bài 1', title: 'Bài thử', content: '我们每天学习。',
    vocabulary: [{ hanzi: '学习', pinyin: 'xuéxí', meaning: 'học tập', example: '我们学习。' }],
    quiz: [
      { question: 'Q một?', options: ['A', 'B', 'C'], answer: 1, explanation: 'Đáp án là B' },
      { question: 'Q hai?', options: ['X', 'Y'], answer: 0, explanation: 'Đáp án là X' },
      { question: 'Q ba?', options: ['P', 'Q', 'R'], answer: 2, explanation: 'R' }
    ]
  } });
  assert.equal(lesson.status, 201);
  const lessonId = lesson.data.lesson.id;

  const category = await call('POST', '/api/admin/dictation/categories', { cookie: adminCookie, body: { name: 'Đời sống', description: 'Hội thoại', sortOrder: 1 } });
  assert.equal(category.status, 201);
  const categoryId = category.data.category.id;

  const badClip = await call('POST', '/api/admin/dictation/clips', { cookie: adminCookie, body: { categoryId, title: 'Sai', mediaUrl: 'https://cdn.example.com/a.mp4', timeline: '00:10 --> 00:05 | sai' } });
  assert.equal(badClip.status, 400);
  assert.match(badClip.data.error, /kết thúc phải sau/);

  const clip = await call('POST', '/api/admin/dictation/clips', { cookie: adminCookie, body: {
    categoryId, title: 'Clip 1', mediaUrl: 'https://cdn.example.com/clip1.mp4', mediaType: 'video',
    timeline: '00:05.000 --> 00:09.000 | 我们每天学习汉语\n00:10.000 --> 00:14.000 | 坚持就是胜利'
  } });
  assert.equal(clip.status, 201);
  const clipId = clip.data.clip.id;
  assert.equal(clip.data.clip.segmentCount, 2);

  // Học viên: chủ đề, clip không lộ nội dung, transcript tải riêng
  const categories = await call('GET', '/api/dictation/categories', { cookie });
  assert.equal(categories.data.categories[0].clipCount, 1);
  const clipView = await call('GET', `/api/dictation/clips/${clipId}`, { cookie });
  assert.equal(clipView.data.clip.segments[0].text, undefined);
  assert.equal(clipView.data.clip.segments[1].start, 10);
  const transcript = await call('GET', `/api/dictation/clips/${clipId}/segments/0`, { cookie });
  assert.equal(transcript.data.text, '我们每天学习汉语');

  const dictation = await call('POST', `/api/dictation/clips/${clipId}/results`, { cookie, body: { typed: ['我们每天学习汉语', '坚持'], revealed: [1] } });
  assert.equal(dictation.status, 201);
  assert.equal(dictation.data.details[0].score, 100);
  assert.equal(dictation.data.details[1].revealed, true);
  assert.ok(dictation.data.score > 0 && dictation.data.score < 100);

  // Mục tiêu, thời gian học, từ cần học, ghi chú
  const badGoal = await call('PUT', '/api/study/goals', { cookie, body: { dailyMinutes: 1 } });
  assert.equal(badGoal.status, 400);
  const goal = await call('PUT', '/api/study/goals', { cookie, body: { dailyMinutes: 45, weeklyLessons: 3, reminderTime: '20:30', reminderDays: [1, 3] } });
  assert.equal(goal.status, 200);
  const time = await call('POST', '/api/study/time', { cookie, body: { minutes: 5 } });
  assert.equal(time.data.minutesToday, 5);
  await call('POST', '/api/study/time', { cookie, body: { minutes: 7 } });

  const word = await call('POST', '/api/study/words', { cookie, body: { hanzi: '学习', pinyin: 'xuéxí', meaning: 'học tập' } });
  assert.equal(word.status, 201);
  const dup = await call('POST', '/api/study/words', { cookie, body: { hanzi: '学习' } });
  assert.equal(dup.data.existed, true);
  const mastered = await call('PUT', `/api/study/words/${word.data.word.id}`, { cookie, body: { status: 'mastered' } });
  assert.equal(mastered.data.word.status, 'mastered');

  const note = await call('POST', '/api/study/notes', { cookie, body: { body: 'Nhớ thanh điệu của 习', lessonId } });
  assert.equal(note.status, 201);

  // Luyện đề và lỗi sai
  const exam = await call('GET', '/api/exam/questions?courseId=hsk3&count=3', { cookie });
  assert.equal(exam.data.questions.length, 3);
  assert.equal(exam.data.questions[0].answer, undefined);
  const items = exam.data.questions.map(q => ({ key: q.key, selected: 0 }));
  const graded = await call('POST', '/api/exam/submit', { cookie, body: { items } });
  assert.equal(graded.status, 200);
  assert.equal(graded.data.total, 3);
  const forged = await call('POST', '/api/exam/submit', { cookie, body: { items: [{ key: 'khong-ton-tai::0', selected: 0 }] } });
  assert.equal(forged.status, 400);

  // Hoàn thành bài học ghi nhận sự kiện, rồi tổng quan phản ánh đúng
  const progress = await call('POST', '/api/progress', { cookie, body: { lessonId, status: 'completed' } });
  assert.equal(progress.status, 200);
  const summary = await call('GET', '/api/study/summary', { cookie });
  assert.equal(summary.data.summary.minutesToday, 12);
  assert.equal(summary.data.summary.todayActivity.lessons, 1);
  assert.equal(summary.data.summary.todayActivity.dictations, 1);
  assert.equal(summary.data.summary.todayActivity.exams, 1);
  assert.equal(summary.data.words.length, 1);
  assert.equal(summary.data.notes.length, 1);
  assert.ok(summary.data.mistakes.length >= 1);
  assert.equal(summary.data.goals.dailyMinutes, 45);

  // Học viên không được gọi API quản trị
  const forbidden = await call('POST', '/api/admin/dictation/categories', { cookie, body: { name: 'x' } });
  assert.equal(forbidden.status, 403);

  // Khởi động lại: dữ liệu học tập vẫn còn (ghi xuống file JSON)
  await stop();
  await start();
  const reloginCookie = (await call('POST', '/api/auth/login', { body: { username: 'learner01', password: 'StudentPass123' } })).cookie;
  const after = await call('GET', '/api/study/summary', { cookie: reloginCookie });
  assert.equal(after.data.summary.minutesToday, 12);
  assert.equal(after.data.words[0].status, 'mastered');
  assert.equal(after.data.goals.reminderTime, '20:30');
});
