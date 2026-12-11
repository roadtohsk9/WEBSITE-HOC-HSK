import express from 'express';
import session from 'express-session';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 3000);
const DB_FILE = path.join(__dirname, 'data', 'db.json');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function seedDb() {
  const adminUsername = process.env.ADMIN_USERNAME || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD || 'RoadAdmin!2026';
  const studentUsername = process.env.DEMO_STUDENT_USERNAME || 'hskstudent';
  const studentPassword = process.env.DEMO_STUDENT_PASSWORD || 'LearnHSK!2026';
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
let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : seedDb();
const ALL_COURSES = ['hsk3','hsk4','hsk5','hsk6'];
function cleanAccess(list) { const values = Array.isArray(list) ? list : []; return ALL_COURSES.filter(course => values.includes(course)); }
function accessOf(sessionUser) { if (!sessionUser) return []; if (sessionUser.role === 'admin') return [...ALL_COURSES]; const dbUser = db.users.find(u => u.id === sessionUser.id); if (!dbUser || dbUser.role !== 'student') return []; return cleanAccess(dbUser.access); }
let accessMigrated = false;
if (Array.isArray(db.users)) {
  for (const user of db.users) if (user.role === 'student' && !Object.prototype.hasOwnProperty.call(user, 'access')) { user.access = [...ALL_COURSES]; accessMigrated = true; }
}
if (!fs.existsSync(DB_FILE) || accessMigrated) saveDb();
function saveDb() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }
function makeId(prefix = 'item') { return `${prefix}-${crypto.randomBytes(6).toString('hex')}`; }

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: 'roadhsk.sid', secret: process.env.SESSION_SECRET || 'dev-only-change-this-secret-road-to-hsk9',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 1000 * 60 * 60 * 12 }
}));
app.use('/uploads', express.static(UPLOAD_DIR));
// ======================================
// ROAD TO HSK 9 - ROUTE TRANG WEB
// ======================================

const PUBLIC_DIR = path.join(__dirname, 'public');

// Phục vụ file trong thư mục uploads
app.use('/uploads', express.static(UPLOAD_DIR));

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

app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'ROAD TO HSK 9' }));
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  const user = db.users.find(u => u.username === String(username || '').trim());
  if (!user || !await bcrypt.compare(String(password || ''), user.passwordHash)) return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu chưa đúng.' });
  req.session.user = { id: user.id, username: user.username, role: user.role };
  res.json({ user: req.session.user });
});
app.post('/api/auth/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/me', (req, res) => {
  const sessionUser = req.session.user || null;
  res.json({ user: sessionUser ? { ...sessionUser, access: accessOf(sessionUser) } : null });
});
app.get('/api/data', requireLogin, (req, res) => {
  const userProgress = db.progress[req.session.user.id] || {};
  const access = accessOf(req.session.user);
  const isAdmin = req.session.user.role === 'admin';
  res.json({
    courses: db.courses.map(course => ({ ...course, locked: isAdmin ? false : !access.includes(course.id) })),
    lessons: isAdmin ? db.lessons : db.lessons.filter(lesson => access.includes(lesson.courseId)),
    hskkTasks: isAdmin ? db.hskkTasks : db.hskkTasks.filter(task => access.includes(`hsk${Number(task.level)}`)),
    progress: userProgress,
    role: req.session.user.role,
    access
  });
});
app.post('/api/progress', requireLogin, (req, res) => {
  const { lessonId, status, score } = req.body || {};
  const lesson = db.lessons.find(l => l.id === lessonId);
  if (!lesson) return res.status(404).json({ error: 'Không tìm thấy bài học.' });
  if (!accessOf(req.session.user).includes(lesson.courseId)) return res.status(403).json({ error: 'Tài khoản chưa được mở quyền cấp độ này.' });
  db.progress[req.session.user.id] ||= {};
  const old = db.progress[req.session.user.id][lessonId] || {};
  db.progress[req.session.user.id][lessonId] = {
    ...old, status: status || old.status || 'in-progress',
    score: Number.isFinite(Number(score)) ? Math.max(0, Math.min(100, Number(score))) : old.score,
    bestScore: Number.isFinite(Number(score)) ? Math.max(Number(old.bestScore || 0), Number(score)) : old.bestScore,
    updatedAt: new Date().toISOString()
  };
  saveDb();
  res.json({ progress: db.progress[req.session.user.id][lessonId] });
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
  db.users.push(user); saveDb();
  const { passwordHash, ...safeUser } = user;
  res.status(201).json({ user: safeUser });
});
app.put('/api/admin/users/:id/access', requireLogin, requireAdmin, (req, res) => {
  const target = db.users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  if (target.role !== 'student') return res.status(400).json({ error: 'Chỉ tài khoản học viên có thể thay đổi quyền cấp độ.' });
  target.access = cleanAccess(req.body?.access);
  saveDb();
  res.json({ access: target.access });
});
app.delete('/api/admin/users/:id', requireLogin, requireAdmin, (req, res) => {
  if (req.params.id === req.session.user.id) return res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
  const target = db.users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  if (target.role === 'admin') return res.status(400).json({ error: 'Không thể xóa tài khoản admin bằng thao tác này.' });
  db.users = db.users.filter(u => u.id !== target.id); delete db.progress[target.id]; saveDb();
  res.json({ ok: true });
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${path.extname(file.originalname).toLowerCase().slice(0, 10)}`)
});
const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  const ok = /^(audio\/(mpeg|mp3|wav|ogg|webm|mp4|aac|x-m4a)|image\/(png|jpeg|jpg|webp|gif))$/.test(file.mimetype);
  cb(ok ? null : new Error('Chỉ nhận tệp audio hoặc hình ảnh phổ biến.'), ok);
} });
const memoryUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  const ok = /^audio\//.test(file.mimetype);
  cb(ok ? null : new Error('Tệp nộp phải là audio.'), ok);
} });
app.post('/api/admin/upload', requireLogin, requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Chưa chọn tệp.' });
  res.json({ url: `/uploads/${req.file.filename}`, originalName: req.file.originalname, mimeType: req.file.mimetype, size: req.file.size });
});

function validateLesson(body) {
  const required = ['courseId', 'bookType', 'unitTitle', 'title'];
  for (const key of required) if (!String(body[key] || '').trim()) return `${key} không được để trống.`;
  if (!['textbook', 'workbook'].includes(body.bookType)) return 'Loại sách không hợp lệ.';
  if (!db.courses.some(c => c.id === body.courseId)) return 'Cấp HSK không hợp lệ.';
  if (body.vocabulary && !Array.isArray(body.vocabulary)) return 'Danh sách từ vựng không hợp lệ.';
  if (body.quiz && !Array.isArray(body.quiz)) return 'Danh sách câu hỏi không hợp lệ.';
  return null;
}
app.post('/api/admin/lessons', requireLogin, requireAdmin, (req, res) => {
  const error = validateLesson(req.body || {}); if (error) return res.status(400).json({ error });
  const lesson = { ...req.body, id: makeId('lesson'), createdAt: new Date().toISOString() };
  db.lessons.push(lesson); saveDb(); res.status(201).json({ lesson });
});
app.put('/api/admin/lessons/:id', requireLogin, requireAdmin, (req, res) => {
  const index = db.lessons.findIndex(l => l.id === req.params.id); if (index < 0) return res.status(404).json({ error: 'Không tìm thấy nội dung.' });
  const error = validateLesson(req.body || {}); if (error) return res.status(400).json({ error });
  db.lessons[index] = { ...db.lessons[index], ...req.body, id: req.params.id, updatedAt: new Date().toISOString() };
  saveDb(); res.json({ lesson: db.lessons[index] });
});
app.delete('/api/admin/lessons/:id', requireLogin, requireAdmin, (req, res) => {
  db.lessons = db.lessons.filter(l => l.id !== req.params.id); saveDb(); res.json({ ok: true });
});

app.post('/api/admin/hskk', requireLogin, requireAdmin, (req, res) => {
  const b = req.body || {};
  if (![4, 5, 6].includes(Number(b.level)) || !b.title || !b.type || !b.prompt) return res.status(400).json({ error: 'Vui lòng nhập cấp độ, dạng bài, tiêu đề và yêu cầu.' });
  const task = { ...b, level: Number(b.level), prepSec: Number(b.prepSec || 60), answerSec: Number(b.answerSec || 90), id: makeId('speaking'), createdAt: new Date().toISOString() };
  db.hskkTasks.push(task); saveDb(); res.status(201).json({ task });
});
app.put('/api/admin/hskk/:id', requireLogin, requireAdmin, (req, res) => {
  const i = db.hskkTasks.findIndex(t => t.id === req.params.id); if (i < 0) return res.status(404).json({ error: 'Không tìm thấy đề.' });
  db.hskkTasks[i] = { ...db.hskkTasks[i], ...req.body, level: Number(req.body.level), prepSec: Number(req.body.prepSec || 60), answerSec: Number(req.body.answerSec || 90), id: req.params.id, updatedAt: new Date().toISOString() };
  saveDb(); res.json({ task: db.hskkTasks[i] });
});
app.delete('/api/admin/hskk/:id', requireLogin, requireAdmin, (req, res) => { db.hskkTasks = db.hskkTasks.filter(t => t.id !== req.params.id); saveDb(); res.json({ ok: true }); });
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
    db.speakingResults.push(result); saveDb();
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

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(400).json({ error: err.message || 'Đã có lỗi xảy ra.' });
});
app.listen(PORT, () => console.log(`ROAD TO HSK 9 is running at http://localhost:${PORT}`));
