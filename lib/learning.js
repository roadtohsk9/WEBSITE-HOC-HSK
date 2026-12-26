// Logic thuần cho chế độ học tập: không truy cập DB hay mạng, dễ kiểm thử.

export const EVENT_TYPES = ['time', 'lesson', 'quiz', 'exam', 'dictation', 'shadowing'];
export const WORD_STATUSES = ['learning', 'mastered'];
const TZ_OFFSET_MINUTES = Number(process.env.TZ_OFFSET_MINUTES ?? 420); // mặc định UTC+7 (Việt Nam)

// ---------- Ngày & thời gian ----------

export function dayKey(date = new Date(), offsetMinutes = TZ_OFFSET_MINUTES) {
  return new Date(new Date(date).getTime() + offsetMinutes * 60000).toISOString().slice(0, 10);
}

export function shiftDay(key, delta) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// Chuỗi ngày học liên tiếp tính đến hôm nay (nếu hôm nay chưa học thì tính từ hôm qua).
export function computeStreak(activeDays, today) {
  const days = new Set(activeDays);
  let cursor = days.has(today) ? today : shiftDay(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

// ---------- Timeline chính tả ----------
// Mỗi dòng: "00:05.200 --> 00:09.800 | 我们每天学习"  (cũng chấp nhận "-" hoặc Tab thay "|")
const TIME = '(?:\\d+:)?\\d{1,2}:\\d{1,2}(?:[.,]\\d{1,3})?';
const TIMELINE_LINE = new RegExp(`^\\s*(${TIME})\\s*(?:-->|–|—|-)\\s*(${TIME})\\s*[|｜\\t]\\s*(.+?)\\s*$`);

export function timeToSeconds(token) {
  const parts = String(token).replace(',', '.').split(':');
  if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  return Number(parts[0]) * 60 + Number(parts[1]);
}

export function parseTimeline(text) {
  const segments = [];
  const errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const match = line.match(TIMELINE_LINE);
    if (!match) return errors.push(`Dòng ${idx + 1}: sai định dạng (cần "bắt-đầu --> kết-thúc | nội dung").`);
    const start = timeToSeconds(match[1]);
    const end = timeToSeconds(match[2]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0) return errors.push(`Dòng ${idx + 1}: thời gian không hợp lệ.`);
    if (end <= start) return errors.push(`Dòng ${idx + 1}: thời gian kết thúc phải sau thời gian bắt đầu.`);
    if (segments.length && start < segments[segments.length - 1].end - 0.001) {
      return errors.push(`Dòng ${idx + 1}: đoạn này chồng lên đoạn trước.`);
    }
    segments.push({ start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, text: match[3].trim() });
  });
  if (segments.length > 300) errors.push('Một clip tối đa 300 đoạn.');
  return { segments, errors };
}

// ---------- Chấm chính tả ----------

// Bỏ khoảng trắng và dấu câu (cả dấu Trung) trước khi so sánh.
export function normalizeTyped(value) {
  return String(value || '').normalize('NFC').replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Điểm 0-100 theo tỷ lệ ký tự giống nhau.
export function similarityScore(expected, typed) {
  const a = [...normalizeTyped(expected)];
  const b = [...normalizeTyped(typed)];
  const longest = Math.max(a.length, b.length);
  if (!longest) return 100;
  return Math.max(0, Math.round((1 - levenshtein(a, b) / longest) * 100));
}

export function scoreDictation(segmentTexts, typedTexts) {
  const details = segmentTexts.map((expected, index) => {
    const typed = String(typedTexts[index] ?? '').slice(0, 1000);
    return { index, typed, score: similarityScore(expected, typed) };
  });
  const score = details.length ? Math.round(details.reduce((sum, d) => sum + d.score, 0) / details.length) : 0;
  return { score, details };
}

// ---------- Luyện đề (trắc nghiệm) ----------

// questions: [{ key, answer }]; answers: [{ key, selected }]
export function gradeAnswers(questions, answers) {
  const byKey = new Map((answers || []).map(a => [a.key, Number(a.selected)]));
  const items = questions.map(q => {
    const selected = byKey.has(q.key) ? byKey.get(q.key) : -1;
    return { key: q.key, selected, correct: selected === Number(q.answer) };
  });
  const correctCount = items.filter(i => i.correct).length;
  const total = items.length;
  return { correctCount, total, score: total ? Math.round((correctCount / total) * 100) : 0, items };
}

// ---------- Mục tiêu học ----------

export function sanitizeGoals(input = {}) {
  const dailyMinutes = Number(input.dailyMinutes ?? 30);
  const weeklyLessons = Number(input.weeklyLessons ?? 5);
  const reminderTime = String(input.reminderTime ?? '').trim();
  const days = Array.isArray(input.reminderDays) ? input.reminderDays.map(Number) : [];
  if (!Number.isInteger(dailyMinutes) || dailyMinutes < 5 || dailyMinutes > 240) throw badInput('Mục tiêu mỗi ngày từ 5 đến 240 phút.');
  if (!Number.isInteger(weeklyLessons) || weeklyLessons < 1 || weeklyLessons > 60) throw badInput('Mục tiêu mỗi tuần từ 1 đến 60 bài.');
  if (reminderTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) throw badInput('Giờ nhắc nhở phải theo định dạng HH:MM.');
  if (days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) throw badInput('Ngày nhắc nhở không hợp lệ.');
  return { dailyMinutes, weeklyLessons, reminderTime, reminderDays: [...new Set(days)].sort() };
}

export function defaultGoals() {
  return { dailyMinutes: 30, weeklyLessons: 5, reminderTime: '', reminderDays: [] };
}

function badInput(message) {
  return Object.assign(new Error(message), { status: 400 });
}

// ---------- Tổng hợp tiến độ ----------

export function buildSummary({ events, goals, now = new Date(), offsetMinutes = TZ_OFFSET_MINUTES }) {
  const today = dayKey(now, offsetMinutes);
  const weekStart = shiftDay(today, -6);
  const inWeek = e => e.day >= weekStart && e.day <= today;
  const todayEvents = events.filter(e => e.day === today);
  const minutesToday = todayEvents.filter(e => e.type === 'time').reduce((s, e) => s + (e.minutes || 0), 0);
  const count = type => todayEvents.filter(e => e.type === type).length;
  const weekLessons = events.filter(e => e.type === 'lesson' && inWeek(e)).length;
  const activeDays = [...new Set(events.filter(e => e.minutes > 0 || e.type !== 'time').map(e => e.day))];
  const streak = computeStreak(activeDays, today);
  const dailyGoal = goals.dailyMinutes;
  return {
    today,
    streak,
    minutesToday,
    goal: {
      dailyMinutes: dailyGoal,
      dailyPct: Math.min(100, Math.round((minutesToday / dailyGoal) * 100)),
      weeklyLessons: goals.weeklyLessons,
      weekLessons,
      weeklyPct: Math.min(100, Math.round((weekLessons / goals.weeklyLessons) * 100)),
    },
    todayActivity: { lessons: count('lesson'), quizzes: count('quiz'), exams: count('exam'), dictations: count('dictation'), shadowing: count('shadowing') },
    totals: {
      lessons: events.filter(e => e.type === 'lesson').length,
      minutes: events.filter(e => e.type === 'time').reduce((s, e) => s + (e.minutes || 0), 0),
      exams: events.filter(e => e.type === 'exam').length,
    },
  };
}

// Lỗi sai: gom từ kết quả quiz và luyện đề, mới nhất trước.
export function collectMistakes({ quizResults, examEvents, lessonsById }) {
  const out = [];
  for (const result of quizResults) {
    const lesson = lessonsById.get(result.lessonId);
    if (!lesson) continue;
    (result.answers || []).forEach((answer, index) => {
      const q = (lesson.quiz || [])[index];
      if (!q || answer.selected === answer.correct) return;
      out.push({
        source: 'quiz',
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        question: q.question,
        yourAnswer: q.options?.[answer.selected] ?? '—',
        correctAnswer: q.options?.[answer.correct] ?? '',
        explanation: answer.explanation || q.explanation || '',
        createdAt: result.createdAt,
      });
    });
  }
  for (const event of examEvents) {
    for (const wrong of event.details?.wrong || []) out.push({ source: 'exam', ...wrong, createdAt: event.createdAt });
  }
  return out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 80);
}

// ---------- Prompt Gemini ----------

export function buildShadowingPrompt(sentence) {
  return [
    'Bạn là giáo viên tiếng Trung giàu kinh nghiệm, chấm bài shadowing (nghe và đọc theo) cho người Việt học tiếng Trung.',
    `Câu gốc cần đọc: "${sentence}"`,
    'Hãy nghe đoạn ghi âm đính kèm và so sánh với câu gốc. Đánh giá phát âm thanh mẫu (声母/韵母), thanh điệu, nhịp điệu và ngữ điệu, đặc biệt các lỗi người Việt hay gặp (ví dụ phân biệt zh/z, ch/c, sh/s, r, ü, thanh 2 và 3).',
    'Nếu âm thanh quá nhỏ, bị nhiễu hoặc không đủ để đánh giá, hãy đặt confidence = "low" và nói rõ trong summary.',
    'Trả về JSON thuần, không markdown, đúng schema:',
    '{"overall": số 0-100, "confidence": "low"|"medium"|"high", "summary": "tóm tắt ngắn bằng tiếng Việt",',
    ' "strengths": ["..."], "issues": [{"syllable": "chữ Hán hoặc âm tiết", "problem": "lỗi cụ thể bằng tiếng Việt", "tip": "cách sửa ngắn gọn"}],',
    ' "toneNotes": "nhận xét về thanh điệu bằng tiếng Việt", "rhythmNotes": "nhận xét về nhịp và ngữ điệu bằng tiếng Việt",',
    ' "practiceTip": "một bài tập luyện ngắn bằng tiếng Việt"}',
  ].join('\n');
}

export function buildWordPrompt(hanzi) {
  return [
    `Hãy giải thích từ tiếng Trung sau cho người Việt học HSK: "${hanzi}".`,
    'Trả về JSON thuần, không markdown, đúng schema:',
    '{"hanzi": "...", "pinyin": "pinyin có dấu thanh", "meaningVi": "nghĩa tiếng Việt ngắn gọn",',
    ' "partOfSpeech": "từ loại bằng tiếng Việt", "examples": [{"zh": "câu ví dụ tiếng Trung", "pinyin": "pinyin của câu", "vi": "dịch tiếng Việt"}],',
    ' "usageNote": "lưu ý cách dùng hoặc từ dễ nhầm, bằng tiếng Việt"}',
    'Cho 2 đến 3 ví dụ ngắn, tự nhiên.',
  ].join('\n');
}

export function sanitizeWordQuery(value) {
  const hanzi = String(value || '').trim();
  if (!hanzi || hanzi.length > 20 || !/[\u4e00-\u9fff]/.test(hanzi)) throw badInput('Vui lòng nhập chữ Hán (tối đa 20 ký tự).');
  return hanzi;
}
