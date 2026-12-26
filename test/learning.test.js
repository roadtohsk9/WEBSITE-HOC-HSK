import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTimeline, timeToSeconds, similarityScore, scoreDictation, gradeAnswers,
  computeStreak, shiftDay, sanitizeGoals, buildSummary, collectMistakes, sanitizeWordQuery, dayKey
} from '../lib/learning.js';

test('parseTimeline đọc đúng mốc thời gian và nội dung', () => {
  const { segments, errors } = parseTimeline([
    '00:05.200 --> 00:09.800 | 我们每天学习汉语。',
    '# dòng chú thích bị bỏ qua',
    '0:10 - 0:14,5 | 坚持就是胜利',
    '1:00:00 --> 1:00:03 | 结束'
  ].join('\n'));
  assert.deepEqual(errors, []);
  assert.equal(segments.length, 3);
  assert.equal(segments[0].start, 5.2);
  assert.equal(segments[0].end, 9.8);
  assert.equal(segments[1].end, 14.5);
  assert.equal(segments[2].start, 3600);
  assert.equal(segments[1].text, '坚持就是胜利');
});

test('parseTimeline báo lỗi cho dòng sai, thời gian ngược và đoạn chồng nhau', () => {
  const { segments, errors } = parseTimeline([
    'không phải dòng hợp lệ',
    '00:10 --> 00:05 | sai thứ tự',
    '00:00 --> 00:08 | 一',
    '00:07 --> 00:12 | 二'
  ].join('\n'));
  assert.equal(segments.length, 1);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /Dòng 1/);
  assert.match(errors[1], /kết thúc phải sau/);
  assert.match(errors[2], /chồng/);
});

test('timeToSeconds xử lý giờ:phút:giây và dấu phẩy thập phân', () => {
  assert.equal(timeToSeconds('02:03'), 123);
  assert.equal(timeToSeconds('1:02:03,5'), 3723.5);
});

test('similarityScore bỏ qua khoảng trắng và dấu câu tiếng Trung', () => {
  assert.equal(similarityScore('我们每天学习。', '我们每天学习'), 100);
  assert.equal(similarityScore('我们每天学习', '我们每天学'), 83);
  assert.equal(similarityScore('我们每天学习', 'abc'), 0);
  assert.equal(similarityScore('', ''), 100);
});

test('scoreDictation tính điểm trung bình và trả chi tiết từng đoạn', () => {
  const result = scoreDictation(['你好', '谢谢'], ['你好', '']);
  assert.equal(result.details[0].score, 100);
  assert.equal(result.details[1].score, 0);
  assert.equal(result.score, 50);
});

test('gradeAnswers chấm trắc nghiệm, câu không chọn tính là sai', () => {
  const result = gradeAnswers(
    [{ key: 'a::0', answer: 1 }, { key: 'a::1', answer: 2 }, { key: 'b::0', answer: 0 }],
    [{ key: 'a::0', selected: 1 }, { key: 'a::1', selected: 0 }]
  );
  assert.equal(result.correctCount, 1);
  assert.equal(result.total, 3);
  assert.equal(result.score, 33);
  assert.equal(result.items[2].selected, -1);
});

test('computeStreak đếm chuỗi ngày liên tiếp và cho phép hôm nay chưa học', () => {
  assert.equal(computeStreak(['2026-12-24', '2026-12-25', '2026-12-26'], '2026-12-26'), 3);
  assert.equal(computeStreak(['2026-12-24', '2026-12-25'], '2026-12-26'), 2);
  assert.equal(computeStreak(['2026-12-20'], '2026-12-26'), 0);
  assert.equal(shiftDay('2026-01-01', -1), '2025-12-31');
});

test('dayKey dùng múi giờ cấu hình', () => {
  assert.equal(dayKey(new Date('2026-12-25T18:30:00Z'), 420), '2026-12-26');
  assert.equal(dayKey(new Date('2026-12-25T18:30:00Z'), 0), '2026-12-25');
});

test('sanitizeGoals kiểm tra giới hạn và chuẩn hóa ngày nhắc', () => {
  const goals = sanitizeGoals({ dailyMinutes: 45, weeklyLessons: 4, reminderTime: '20:30', reminderDays: [5, 1, 1] });
  assert.deepEqual(goals, { dailyMinutes: 45, weeklyLessons: 4, reminderTime: '20:30', reminderDays: [1, 5] });
  assert.throws(() => sanitizeGoals({ dailyMinutes: 2 }), /5 đến 240/);
  assert.throws(() => sanitizeGoals({ reminderTime: '25:00' }), /HH:MM/);
  assert.throws(() => sanitizeGoals({ reminderDays: [9] }), /Ngày nhắc/);
});

test('buildSummary tính phút học hôm nay, streak và tiến độ mục tiêu', () => {
  const now = new Date('2026-12-26T05:00:00Z'); // 12:00 ngày 26 theo UTC+7
  const events = [
    { type: 'time', day: '2026-12-26', minutes: 20 },
    { type: 'time', day: '2026-12-25', minutes: 10 },
    { type: 'lesson', day: '2026-12-24', minutes: 0 },
    { type: 'quiz', day: '2026-12-26', minutes: 0 }
  ];
  const summary = buildSummary({ events, goals: sanitizeGoals({ dailyMinutes: 40, weeklyLessons: 2 }), now, offsetMinutes: 420 });
  assert.equal(summary.today, '2026-12-26');
  assert.equal(summary.minutesToday, 20);
  assert.equal(summary.goal.dailyPct, 50);
  assert.equal(summary.goal.weekLessons, 1);
  assert.equal(summary.goal.weeklyPct, 50);
  assert.equal(summary.streak, 3);
  assert.equal(summary.todayActivity.quizzes, 1);
});

test('collectMistakes lấy câu sai từ quiz và luyện đề, mới nhất trước', () => {
  const lesson = { id: 'l1', title: 'Bài 1', quiz: [{ question: 'Q1', options: ['A', 'B'], answer: 1, explanation: 'vì B' }] };
  const mistakes = collectMistakes({
    quizResults: [{ lessonId: 'l1', createdAt: '2026-12-20T00:00:00Z', answers: [{ selected: 0, correct: 1, explanation: 'vì B' }] }],
    examEvents: [{ createdAt: '2026-12-25T00:00:00Z', details: { wrong: [{ lessonId: 'l1', question: 'Q9', yourAnswer: 'x', correctAnswer: 'y' }] } }],
    lessonsById: new Map([['l1', lesson]])
  });
  assert.equal(mistakes.length, 2);
  assert.equal(mistakes[0].source, 'exam');
  assert.equal(mistakes[1].yourAnswer, 'A');
  assert.equal(mistakes[1].correctAnswer, 'B');
});

test('sanitizeWordQuery chỉ nhận chữ Hán', () => {
  assert.equal(sanitizeWordQuery(' 学习 '), '学习');
  assert.throws(() => sanitizeWordQuery('hello'), /chữ Hán/);
});
