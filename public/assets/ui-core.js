/* ROAD TO HSK 9 · UI core: ngôn ngữ, giao diện sáng/tối, từ điển, chuyển động */
(function () {
  'use strict';
  var LANG_KEY = 'rth-lang', THEME_KEY = 'rth-theme';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LOCALE = { vi: 'vi-VN', en: 'en-GB', zh: 'zh-CN' };
  var LABEL = { vi: 'VI', en: 'EN', zh: '中文' };
  var NAME = { vi: 'Tiếng Việt', en: 'English', zh: '简体中文' };

  var DICT = {
    vi: {
      'hskk.finishFirst': 'Hoàn tất lượt đang luyện trước khi đổi đề.', 'hskk.missing': 'Thiếu tài nguyên', 
      'app.title': 'ROAD TO HSK 9 · Không gian học tiếng Trung', 'app.sub': 'Không gian học', 'app.speak': 'Phòng luyện nói',
      'nav.home': 'Trang chủ', 'nav.speaking': 'Luyện nói', 'nav.dict': 'Tra từ', 'nav.admin': 'Quản trị', 'nav.logout': 'Đăng xuất', 'nav.back': 'Quay lại', 'nav.learn': 'Học tập',
      'theme.toggle': 'Đổi giao diện sáng / tối', 'lang.label': 'Ngôn ngữ',
      'login.eyebrow': 'ĐĂNG NHẬP', 'login.title': 'Chào mừng trở lại', 'login.lead': 'Dùng tài khoản được cấp.', 'login.user': 'Tên đăng nhập', 'login.pass': 'Mật khẩu', 'login.btn': 'Đăng nhập', 'login.busy': 'Đang đăng nhập…', 'login.artA': 'Mỗi ngày một bước.', 'login.artB': 'Học · Nghe · Nói', 'login.speakA': 'Tự tin cất lời.', 'login.speakB': 'Ghi âm, nghe lại, nhận phản hồi AI.',
      'home.hello': 'Chào {name}!', 'home.sub': 'Hôm nay học gì nào?', 'home.continue': 'Tiếp tục học', 'home.nothing': 'Chưa có bài học nào được mở.', 'home.overall': 'Tiến độ tổng',
      'stat.lessons': 'Bài học', 'stat.done': 'Hoàn thành', 'stat.avg': 'Điểm TB',
      'quick.read': 'Học bài', 'quick.readSub': 'Giáo trình & bài tập', 'quick.speak': 'Phòng nói HSKK', 'quick.speakSub': 'Nghe, nhắc lại, ghi âm', 'quick.dict': 'Tra từ', 'quick.dictSub': 'Tìm trong từ vựng đã mở',
      'home.path': 'Lộ trình HSK', 'home.recent': 'Học gần đây', 'home.lessonCount': '{n} bài', 'home.locked': 'Chưa mở', 'home.noRecent': 'Chưa có bài học', 'home.open': 'Mở', 'home.done': 'Đã xong', 'home.noPath': 'Chưa có lộ trình',
      'learn.textbook': 'Giáo trình', 'learn.workbook': 'Bài tập', 'learn.textbookBadge': 'GIÁO TRÌNH', 'learn.workbookBadge': 'SÁCH BÀI TẬP',
      'learn.tabText': 'Bài đọc', 'learn.tabVocab': 'Từ vựng', 'learn.vocab': 'Từ vựng', 'learn.vocabCount': '{n} từ', 'learn.vocabSearch': 'Tìm từ…', 'learn.noVocab': 'Không có kết quả.', 'learn.collapse': 'Thu gọn từ vựng', 'learn.expand': 'Mở từ vựng',
      'learn.focus': 'Chế độ tập trung (F)', 'learn.unfocus': 'Thoát tập trung (F)', 'learn.fontSize': 'Cỡ chữ', 'learn.width': 'Độ rộng', 'learn.smaller': 'Chữ nhỏ hơn', 'learn.larger': 'Chữ lớn hơn',
      'learn.audioText': 'Nghe bài khóa', 'learn.audioWorkbook': 'Nghe bài tập', 'learn.audioFile': 'Tệp âm thanh', 'learn.audioTts': 'Giọng đọc máy', 'learn.play': 'Phát', 'learn.pause': 'Tạm dừng', 'learn.speed': 'Tốc độ', 'learn.volume': 'Âm lượng',
      'learn.intro': 'Câu hỏi đầu bài', 'learn.meaning': 'Nghĩa', 'learn.quiz': 'Kiểm tra nhanh', 'learn.quizCount': '{n} câu', 'learn.submit': 'Nộp bài', 'learn.score': 'Kết quả', 'learn.correct': 'Chính xác!', 'learn.wrong': 'Chưa chính xác.', 'learn.noQuiz': 'Chưa có bài tập',
      'learn.complete': 'Hoàn thành', 'learn.completed': 'Đã xong', 'learn.completedToast': 'Đã hoàn thành!', 'learn.scoreSaved': 'Đã lưu điểm.',
      'learn.noTextbook': 'Không tìm thấy giáo trình tương ứng.', 'learn.noWorkbook': 'Bài này chưa có sách bài tập.', 'learn.noLesson': 'Bài học chưa được mở.', 'learn.noLessons': 'Chưa có bài học.', 'learn.updating': 'Nội dung đang được cập nhật.',
      'learn.ttsUnsupported': 'Trình duyệt không hỗ trợ đọc văn bản.', 'learn.playError': 'Không thể phát âm thanh: ', 'learn.hint': 'Nhấp đúp vào chữ Hán để tra từ · Space: phát/dừng',
      'learn.highlight': 'Tô sáng', 'learn.note': 'Ghi chú', 'learn.notes': 'Ghi chú & tô sáng', 'learn.noNotes': 'Chưa có ghi chú hoặc đoạn tô sáng.', 'learn.edit': 'Sửa', 'learn.delete': 'Xóa', 'learn.save': 'Lưu', 'learn.cancel': 'Hủy', 'learn.notePh': 'Viết ghi chú cho đoạn đã chọn…', 'learn.noteEmpty': 'Vui lòng nhập nội dung ghi chú.',
      'dict.title': 'Tra từ', 'dict.ph': 'Nhập chữ Hán, pinyin hoặc nghĩa…', 'dict.idle': 'Tra từ vựng trong các bài bạn đã mở. Nhấn / để mở nhanh.', 'dict.empty': 'Không tìm thấy từ phù hợp.', 'dict.count': '{n} kết quả', 'dict.listen': 'Nghe', 'dict.open': 'Mở bài', 'dict.close': 'Đóng', 'dict.from': 'Từ bài',
      'hskk.eyebrow': 'HSK 3.0 · LUYỆN NÓI', 'hskk.title': 'Phòng luyện nói HSKK', 'hskk.lead': 'Chọn dạng bài, nghe đề, ghi âm và nhận phản hồi AI.', 'hskk.level': 'Cấp độ', 'hskk.locked': 'HSK {n} chưa được mở',
      'hskk.skill.listen': 'Nghe & nhắc lại', 'hskk.skill.picture': 'Miêu tả tranh', 'hskk.skill.answer': 'Trả lời câu hỏi', 'hskk.skill.opinion': 'Quan điểm', 'hskk.skill.other': 'Khác',
      'hskk.tasks': 'Đề luyện', 'hskk.noTasks': 'Chưa có đề trong mục này.', 'hskk.task': 'ĐỀ BÀI', 'hskk.sec': '{n} giây', 'hskk.prep': 'Chuẩn bị', 'hskk.rec': 'Ghi âm', 'hskk.stop': 'Dừng', 'hskk.score': 'Chấm điểm AI', 'hskk.scoring': 'AI đang chấm…', 'hskk.again': 'Ghi lại',
      'hskk.playPrompt': 'Nghe đề', 'hskk.stopPrompt': 'Dừng nghe', 'hskk.showRef': 'Hiện văn bản mẫu', 'hskk.hideRef': 'Ẩn văn bản mẫu', 'hskk.speed': 'Tốc độ',
      'hskk.idle': 'Sẵn sàng', 'hskk.prepping': 'Đang chuẩn bị', 'hskk.ready': 'Đến lượt bạn — nhấn Ghi âm', 'hskk.recording': 'Đang ghi âm', 'hskk.processing': 'Đang xử lý', 'hskk.recorded': 'Đã ghi xong',
      'hskk.timeUp': 'Hết giờ chuẩn bị · bắt đầu nói!', 'hskk.timeUpRec': 'Hết giờ trả lời · đang xử lý', 'hskk.mic': 'Mức micro',
      'hskk.noMedia': 'Đề này chưa có audio hoặc văn bản mẫu.', 'hskk.ttsUnsupported': 'Trình duyệt không hỗ trợ đọc tiếng Trung.', 'hskk.micUnsupported': 'Cần micro và HTTPS hoặc localhost để ghi âm.', 'hskk.audioUnsupported': 'Trình duyệt không hỗ trợ xử lý âm thanh.', 'hskk.noRecord': 'Chưa có bản ghi đã xử lý.',
      'hskk.history': 'Lịch sử luyện tập', 'hskk.noHistory': 'Chưa có lượt nào.', 'hskk.colDate': 'Ngày', 'hskk.colLevel': 'Cấp', 'hskk.colTask': 'Đề', 'hskk.colScore': 'Điểm AI',
      'hskk.scoringNote': 'AI chấm nội dung, độ đầy đủ, ngữ pháp và từ vựng. Phát âm và độ trôi chảy chỉ là ước tính gián tiếp từ nhận dạng giọng nói.',
      'hskk.transcript': 'Bản nhận dạng', 'hskk.strengths': 'Điểm tốt', 'hskk.improve': 'Cần cải thiện', 'hskk.suggest': 'Gợi ý', 'hskk.report': 'BÁO CÁO AI', 'hskk.noSpeech': 'Không nhận dạng được nội dung.', 'hskk.evalDone': 'Đã chấm xong.', 'hskk.evalRetry': 'Thử chấm lại',
      'hskk.s.content': 'Nội dung', 'hskk.s.completion': 'Độ đầy đủ', 'hskk.s.grammar': 'Ngữ pháp', 'hskk.s.vocabulary': 'Từ vựng', 'hskk.s.fluency': 'Trôi chảy*', 'hskk.s.pronunciation': 'Phát âm*',
      'hskk.limit': 'Phát âm và trôi chảy là chỉ báo gián tiếp từ bản nhận dạng ASR, không phải phân tích âm vị trực tiếp.',
      'hskk.r.listen': 'Nghe, nắm ý chính rồi nhắc lại bằng lời của bạn.', 'hskk.r.picture': 'Mô tả người, vật, hành động và bối cảnh trong tranh.', 'hskk.r.answer': 'Trả lời trực tiếp, đầy đủ và có ví dụ.', 'hskk.r.opinion': 'Nêu quan điểm rõ ràng, lý do và ví dụ.', 'hskk.r.other': 'Đọc hoặc trình bày theo yêu cầu của đề.',
      'hskk.empty': 'Chọn một đề ở bên trái để bắt đầu.'
    },
    en: {
      'hskk.finishFirst': 'Finish the current attempt before switching sets.', 'hskk.missing': 'Missing media', 
      'app.title': 'ROAD TO HSK 9 · Chinese learning space', 'app.sub': 'Learning space', 'app.speak': 'Speaking lab',
      'nav.home': 'Home', 'nav.speaking': 'Speaking', 'nav.dict': 'Dictionary', 'nav.admin': 'Admin', 'nav.logout': 'Sign out', 'nav.back': 'Back', 'nav.learn': 'Learn',
      'theme.toggle': 'Switch light / dark', 'lang.label': 'Language',
      'login.eyebrow': 'SIGN IN', 'login.title': 'Welcome back', 'login.lead': 'Use the account you were given.', 'login.user': 'Username', 'login.pass': 'Password', 'login.btn': 'Sign in', 'login.busy': 'Signing in…', 'login.artA': 'One step a day.', 'login.artB': 'Learn · Listen · Speak', 'login.speakA': 'Speak with confidence.', 'login.speakB': 'Record, listen back, get AI feedback.',
      'home.hello': 'Hi {name}!', 'home.sub': 'What will you learn today?', 'home.continue': 'Continue learning', 'home.nothing': 'No lessons unlocked yet.', 'home.overall': 'Overall progress',
      'stat.lessons': 'Lessons', 'stat.done': 'Completed', 'stat.avg': 'Avg. score',
      'quick.read': 'Study', 'quick.readSub': 'Textbook & workbook', 'quick.speak': 'HSKK speaking', 'quick.speakSub': 'Listen, repeat, record', 'quick.dict': 'Dictionary', 'quick.dictSub': 'Search your unlocked vocabulary',
      'home.path': 'HSK path', 'home.recent': 'Recent', 'home.lessonCount': '{n} lessons', 'home.locked': 'Locked', 'home.noRecent': 'No lessons yet', 'home.open': 'Open', 'home.done': 'Done', 'home.noPath': 'No path yet',
      'learn.textbook': 'Textbook', 'learn.workbook': 'Workbook', 'learn.textbookBadge': 'TEXTBOOK', 'learn.workbookBadge': 'WORKBOOK',
      'learn.tabText': 'Text', 'learn.tabVocab': 'Vocabulary', 'learn.vocab': 'Vocabulary', 'learn.vocabCount': '{n} words', 'learn.vocabSearch': 'Search words…', 'learn.noVocab': 'No results.', 'learn.collapse': 'Collapse vocabulary', 'learn.expand': 'Expand vocabulary',
      'learn.focus': 'Focus mode (F)', 'learn.unfocus': 'Exit focus (F)', 'learn.fontSize': 'Font size', 'learn.width': 'Width', 'learn.smaller': 'Smaller text', 'learn.larger': 'Larger text',
      'learn.audioText': 'Listen to the text', 'learn.audioWorkbook': 'Listen to exercises', 'learn.audioFile': 'Audio file', 'learn.audioTts': 'Text-to-speech', 'learn.play': 'Play', 'learn.pause': 'Pause', 'learn.speed': 'Speed', 'learn.volume': 'Volume',
      'learn.intro': 'Warm-up questions', 'learn.meaning': 'Translation', 'learn.quiz': 'Quick quiz', 'learn.quizCount': '{n} questions', 'learn.submit': 'Submit', 'learn.score': 'Score', 'learn.correct': 'Correct!', 'learn.wrong': 'Not quite.', 'learn.noQuiz': 'No exercises yet',
      'learn.complete': 'Mark complete', 'learn.completed': 'Completed', 'learn.completedToast': 'Lesson completed!', 'learn.scoreSaved': 'Score saved.',
      'learn.noTextbook': 'No matching textbook found.', 'learn.noWorkbook': 'No workbook for this lesson yet.', 'learn.noLesson': 'This lesson is not available.', 'learn.noLessons': 'No lessons yet.', 'learn.updating': 'Content is being updated.',
      'learn.ttsUnsupported': 'Your browser does not support speech.', 'learn.playError': 'Cannot play audio: ', 'learn.hint': 'Double-click a Chinese word to look it up · Space: play/pause',
      'learn.highlight': 'Highlight', 'learn.note': 'Note', 'learn.notes': 'Notes & highlights', 'learn.noNotes': 'No notes or highlights yet.', 'learn.edit': 'Edit', 'learn.delete': 'Delete', 'learn.save': 'Save', 'learn.cancel': 'Cancel', 'learn.notePh': 'Write a note for the selection…', 'learn.noteEmpty': 'Please enter a note.',
      'dict.title': 'Dictionary', 'dict.ph': 'Type a hanzi, pinyin or meaning…', 'dict.idle': 'Search vocabulary from your unlocked lessons. Press / to open quickly.', 'dict.empty': 'No matching words found.', 'dict.count': '{n} matches', 'dict.listen': 'Listen', 'dict.open': 'Open lesson', 'dict.close': 'Close', 'dict.from': 'From',
      'hskk.eyebrow': 'HSK 3.0 · SPEAKING', 'hskk.title': 'HSKK speaking room', 'hskk.lead': 'Pick a task type, listen, record and get AI feedback.', 'hskk.level': 'Level', 'hskk.locked': 'HSK {n} is locked',
      'hskk.skill.listen': 'Listen & repeat', 'hskk.skill.picture': 'Describe a picture', 'hskk.skill.answer': 'Answer questions', 'hskk.skill.opinion': 'State an opinion', 'hskk.skill.other': 'Other',
      'hskk.tasks': 'Practice sets', 'hskk.noTasks': 'No sets in this category yet.', 'hskk.task': 'PROMPT', 'hskk.sec': '{n} s', 'hskk.prep': 'Prepare', 'hskk.rec': 'Record', 'hskk.stop': 'Stop', 'hskk.score': 'AI score', 'hskk.scoring': 'AI is scoring…', 'hskk.again': 'Re-record',
      'hskk.playPrompt': 'Play prompt', 'hskk.stopPrompt': 'Stop', 'hskk.showRef': 'Show model text', 'hskk.hideRef': 'Hide model text', 'hskk.speed': 'Speed',
      'hskk.idle': 'Ready', 'hskk.prepping': 'Preparing', 'hskk.ready': 'Your turn — press Record', 'hskk.recording': 'Recording', 'hskk.processing': 'Processing', 'hskk.recorded': 'Recording saved',
      'hskk.timeUp': 'Prep time is up · start speaking!', 'hskk.timeUpRec': 'Time is up · processing', 'hskk.mic': 'Mic level',
      'hskk.noMedia': 'This set has no audio or model text.', 'hskk.ttsUnsupported': 'Your browser cannot read Chinese aloud.', 'hskk.micUnsupported': 'Recording needs a microphone and HTTPS or localhost.', 'hskk.audioUnsupported': 'Your browser cannot process audio.', 'hskk.noRecord': 'No processed recording yet.',
      'hskk.history': 'Practice history', 'hskk.noHistory': 'No attempts yet.', 'hskk.colDate': 'Date', 'hskk.colLevel': 'Level', 'hskk.colTask': 'Set', 'hskk.colScore': 'AI score',
      'hskk.scoringNote': 'AI rates content, completeness, grammar and vocabulary. Pronunciation and fluency are indirect estimates from speech recognition.',
      'hskk.transcript': 'Transcript', 'hskk.strengths': 'Strengths', 'hskk.improve': 'To improve', 'hskk.suggest': 'Suggested version', 'hskk.report': 'AI REPORT', 'hskk.noSpeech': 'No speech recognized.', 'hskk.evalDone': 'Scoring complete.', 'hskk.evalRetry': 'Score again',
      'hskk.s.content': 'Content', 'hskk.s.completion': 'Completeness', 'hskk.s.grammar': 'Grammar', 'hskk.s.vocabulary': 'Vocabulary', 'hskk.s.fluency': 'Fluency*', 'hskk.s.pronunciation': 'Pronunciation*',
      'hskk.limit': 'Pronunciation and fluency are indirect estimates from ASR transcription, not direct phoneme analysis.',
      'hskk.r.listen': 'Listen, grasp the main idea, then retell it in your own words.', 'hskk.r.picture': 'Describe people, objects, actions and setting in the picture.', 'hskk.r.answer': 'Answer directly, completely, with an example.', 'hskk.r.opinion': 'State a clear opinion with reasons and an example.', 'hskk.r.other': 'Read or present as the prompt asks.',
      'hskk.empty': 'Pick a set on the left to begin.'
    },
    zh: {
      'hskk.finishFirst': '请先完成当前练习再切换题目。', 'hskk.missing': '缺少素材', 
      'app.title': 'ROAD TO HSK 9 · 中文学习空间', 'app.sub': '学习空间', 'app.speak': '口语训练室',
      'nav.home': '首页', 'nav.speaking': '口语', 'nav.dict': '词典', 'nav.admin': '管理', 'nav.logout': '退出登录', 'nav.back': '返回', 'nav.learn': '学习',
      'theme.toggle': '切换浅色 / 深色', 'lang.label': '语言',
      'login.eyebrow': '登录', 'login.title': '欢迎回来', 'login.lead': '请使用管理员分配的账号。', 'login.user': '用户名', 'login.pass': '密码', 'login.btn': '登录', 'login.busy': '登录中…', 'login.artA': '每天一小步。', 'login.artB': '学 · 听 · 说', 'login.speakA': '自信开口。', 'login.speakB': '录音、回放，获取 AI 反馈。',
      'home.hello': '你好，{name}！', 'home.sub': '今天学点什么？', 'home.continue': '继续学习', 'home.nothing': '暂未开通课程。', 'home.overall': '总进度',
      'stat.lessons': '课程数', 'stat.done': '已完成', 'stat.avg': '平均分',
      'quick.read': '学习课文', 'quick.readSub': '教材与练习', 'quick.speak': 'HSKK 口语', 'quick.speakSub': '听、跟读、录音', 'quick.dict': '查词', 'quick.dictSub': '搜索已开通的词汇',
      'home.path': 'HSK 学习路线', 'home.recent': '最近学习', 'home.lessonCount': '{n} 课', 'home.locked': '未开通', 'home.noRecent': '暂无课程', 'home.open': '打开', 'home.done': '已完成', 'home.noPath': '暂无路线',
      'learn.textbook': '教材', 'learn.workbook': '练习册', 'learn.textbookBadge': '教材', 'learn.workbookBadge': '练习册',
      'learn.tabText': '课文', 'learn.tabVocab': '词汇', 'learn.vocab': '词汇', 'learn.vocabCount': '{n} 个词', 'learn.vocabSearch': '搜索词语…', 'learn.noVocab': '没有结果。', 'learn.collapse': '收起词汇', 'learn.expand': '展开词汇',
      'learn.focus': '专注模式 (F)', 'learn.unfocus': '退出专注 (F)', 'learn.fontSize': '字号', 'learn.width': '宽度', 'learn.smaller': '缩小字号', 'learn.larger': '放大字号',
      'learn.audioText': '听课文', 'learn.audioWorkbook': '听练习', 'learn.audioFile': '音频文件', 'learn.audioTts': '机器朗读', 'learn.play': '播放', 'learn.pause': '暂停', 'learn.speed': '语速', 'learn.volume': '音量',
      'learn.intro': '热身问题', 'learn.meaning': '译文', 'learn.quiz': '小测验', 'learn.quizCount': '{n} 题', 'learn.submit': '提交', 'learn.score': '结果', 'learn.correct': '回答正确！', 'learn.wrong': '还不正确。', 'learn.noQuiz': '暂无练习',
      'learn.complete': '标记完成', 'learn.completed': '已完成', 'learn.completedToast': '已完成本课！', 'learn.scoreSaved': '分数已保存。',
      'learn.noTextbook': '未找到对应教材。', 'learn.noWorkbook': '本课暂无练习册。', 'learn.noLesson': '该课程未开通。', 'learn.noLessons': '暂无课程。', 'learn.updating': '内容更新中。',
      'learn.ttsUnsupported': '浏览器不支持朗读。', 'learn.playError': '无法播放音频：', 'learn.hint': '双击汉字即可查词 · 空格：播放/暂停',
      'learn.highlight': '高亮', 'learn.note': '笔记', 'learn.notes': '笔记与高亮', 'learn.noNotes': '暂无笔记或高亮。', 'learn.edit': '编辑', 'learn.delete': '删除', 'learn.save': '保存', 'learn.cancel': '取消', 'learn.notePh': '为所选内容写笔记…', 'learn.noteEmpty': '请输入笔记内容。',
      'dict.title': '词典', 'dict.ph': '输入汉字、拼音或释义…', 'dict.idle': '搜索你已开通课程中的词汇。按 / 快速打开。', 'dict.empty': '没有找到匹配的词。', 'dict.count': '{n} 条结果', 'dict.listen': '听', 'dict.open': '打开课程', 'dict.close': '关闭', 'dict.from': '来自',
      'hskk.eyebrow': 'HSK 3.0 · 口语', 'hskk.title': 'HSKK 口语训练室', 'hskk.lead': '选择题型，听题、录音，获取 AI 反馈。', 'hskk.level': '级别', 'hskk.locked': 'HSK {n} 未开通',
      'hskk.skill.listen': '听后复述', 'hskk.skill.picture': '看图说话', 'hskk.skill.answer': '回答问题', 'hskk.skill.opinion': '表达观点', 'hskk.skill.other': '其他',
      'hskk.tasks': '练习题', 'hskk.noTasks': '该类别暂无题目。', 'hskk.task': '题目', 'hskk.sec': '{n} 秒', 'hskk.prep': '准备', 'hskk.rec': '录音', 'hskk.stop': '停止', 'hskk.score': 'AI 评分', 'hskk.scoring': 'AI 正在评分…', 'hskk.again': '重录',
      'hskk.playPrompt': '播放题目', 'hskk.stopPrompt': '停止', 'hskk.showRef': '显示参考文本', 'hskk.hideRef': '隐藏参考文本', 'hskk.speed': '语速',
      'hskk.idle': '准备就绪', 'hskk.prepping': '准备中', 'hskk.ready': '轮到你了，点击录音', 'hskk.recording': '录音中', 'hskk.processing': '处理中', 'hskk.recorded': '录音已保存',
      'hskk.timeUp': '准备时间结束，开始说！', 'hskk.timeUpRec': '时间到，处理中', 'hskk.mic': '麦克风音量',
      'hskk.noMedia': '该题暂无音频或参考文本。', 'hskk.ttsUnsupported': '浏览器不支持中文朗读。', 'hskk.micUnsupported': '录音需要麦克风，并使用 HTTPS 或 localhost。', 'hskk.audioUnsupported': '浏览器不支持音频处理。', 'hskk.noRecord': '没有已处理的录音。',
      'hskk.history': '练习记录', 'hskk.noHistory': '暂无记录。', 'hskk.colDate': '日期', 'hskk.colLevel': '级别', 'hskk.colTask': '题目', 'hskk.colScore': 'AI 分数',
      'hskk.scoringNote': 'AI 评估内容、完整度、语法与词汇。发音与流利度仅为语音识别的间接估计。',
      'hskk.transcript': '识别文本', 'hskk.strengths': '优点', 'hskk.improve': '待改进', 'hskk.suggest': '参考版本', 'hskk.report': 'AI 报告', 'hskk.noSpeech': '未识别到内容。', 'hskk.evalDone': '评分完成。', 'hskk.evalRetry': '重新评分',
      'hskk.s.content': '内容', 'hskk.s.completion': '完整度', 'hskk.s.grammar': '语法', 'hskk.s.vocabulary': '词汇', 'hskk.s.fluency': '流利度*', 'hskk.s.pronunciation': '发音*',
      'hskk.limit': '发音与流利度仅根据语音识别文本间接估计，并非直接的音素分析。',
      'hskk.r.listen': '先听懂主要内容，再用自己的话复述。', 'hskk.r.picture': '描述图中的人物、物品、动作和场景。', 'hskk.r.answer': '直接、完整地回答，并举例说明。', 'hskk.r.opinion': '清楚地表达观点，给出理由和例子。', 'hskk.r.other': '按题目要求朗读或陈述。',
      'hskk.empty': '请在左侧选择一道题开始练习。'
    }
  };

  var lang = (DICT[readLS(LANG_KEY)] ? readLS(LANG_KEY) : 'vi');
  var handlers = [];

  function readLS(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function writeLS(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* chế độ riêng tư: bỏ qua */ } }

  function t(key, vars) {
    var s = (DICT[lang] && DICT[lang][key]) || DICT.vi[key] || key;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] != null ? vars[k] : ''; });
    return s;
  }

  /* ---------- Giao diện sáng / tối ---------- */
  function themePref() { var p = readLS(THEME_KEY); return (p === 'light' || p === 'dark') ? p : 'auto'; }
  function effectiveTheme() {
    var p = themePref();
    if (p !== 'auto') return p;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function applyTheme() {
    var root = document.documentElement, p = themePref(), dark = effectiveTheme() === 'dark';
    if (p === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', p);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#070b16' : '#2456d6');
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.innerHTML = I(dark ? 'sun' : 'moon');
      b.title = t('theme.toggle'); b.setAttribute('aria-label', t('theme.toggle'));
    });
  }
  var themeTimer = null;
  function setTheme(next) {
    var root = document.documentElement;
    root.classList.add('theme-anim');
    writeLS(THEME_KEY, next);
    applyTheme();
    clearTimeout(themeTimer);
    themeTimer = setTimeout(function () { root.classList.remove('theme-anim'); }, 560);
  }
  function toggleTheme() { setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark'); }

  /* ---------- Ngôn ngữ ---------- */
  function applyStatic(root) {
    root = root || document;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
    root.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    root.querySelectorAll('[data-i18n-ph]').forEach(function (el) { el.placeholder = t(el.getAttribute('data-i18n-ph')); });
    root.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      var v = t(el.getAttribute('data-i18n-title')); el.title = v; el.setAttribute('aria-label', v);
    });
  }
  function renderLangSwitch() {
    document.querySelectorAll('[data-lang-switch]').forEach(function (host) {
      host.classList.add('seg', 'seg-lang');
      host.setAttribute('role', 'group');
      host.setAttribute('aria-label', t('lang.label'));
      host.innerHTML = ['vi', 'en', 'zh'].map(function (c) {
        return '<button type="button" data-lang-btn="' + c + '" class="' + (c === lang ? 'on' : '') + '" aria-pressed="' + (c === lang) + '" title="' + NAME[c] + '">' + LABEL[c] + '</button>';
      }).join('');
    });
  }
  function setLang(c) {
    if (!DICT[c] || c === lang) return;
    lang = c; writeLS(LANG_KEY, c);
    applyStatic(); renderLangSwitch(); applyTheme();
    handlers.forEach(function (fn) { try { fn(lang); } catch (e) { console.error(e); } });
  }

  /* ---------- Giọng đọc tiếng Trung ---------- */
  function speak(text, rate) {
    if (!('speechSynthesis' in window)) { toast(t('learn.ttsUnsupported'), 'error'); return null; }
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN'; u.rate = rate || 0.9;
    var voices = speechSynthesis.getVoices ? speechSynthesis.getVoices() : [];
    var zh = voices.find(function (v) { return /zh[-_]CN/i.test(v.lang); });
    if (zh) u.voice = zh;
    speechSynthesis.speak(u);
    return u;
  }

  /* ---------- Từ điển toàn cục ---------- */
  var lessons = [], index = null, overlay = null, input = null, results = null, hint = null, lastFocus = null;
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function buildIndex() {
    var map = new Map();
    lessons.forEach(function (l) {
      (l.vocabulary || []).forEach(function (v) {
        if (!v || !v.hanzi) return;
        var key = v.hanzi + '|' + (v.pinyin || '');
        if (map.has(key)) return;
        map.set(key, {
          hanzi: v.hanzi, pinyin: v.pinyin || '', meaning: v.meaning || '', example: v.example || '',
          lessonId: l.id, lessonTitle: l.title || '', pyNorm: norm(v.pinyin).replace(/ /g, ''), mnNorm: norm(v.meaning)
        });
      });
    });
    index = Array.from(map.values());
  }
  function search(q) {
    if (!index) buildIndex();
    var raw = String(q || '').trim(), n = norm(raw).replace(/ /g, '');
    if (!raw) return [];
    var out = [];
    index.forEach(function (e) {
      var s = 0;
      if (e.hanzi === raw) s = 100;
      else if (e.hanzi.indexOf(raw) !== -1) s = 80;
      else if (e.pyNorm === n) s = 75;
      else if (n && e.pyNorm.indexOf(n) === 0) s = 70;
      else if (n && e.pyNorm.indexOf(n) !== -1) s = 50;
      else if (norm(raw) && e.mnNorm.indexOf(norm(raw)) !== -1) s = 40;
      if (s) out.push({ e: e, s: s });
    });
    out.sort(function (a, b) { return b.s - a.s; });
    return out.slice(0, 60).map(function (x) { return x.e; });
  }
  function buildDict() {
    overlay = document.createElement('div');
    overlay.className = 'dict-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML =
      '<div class="dict-panel" role="dialog" aria-modal="true" aria-labelledby="dictTitleEl">' +
        '<header class="dict-head"><span class="dict-logo">' + I('dict') + '</span><h2 id="dictTitleEl" data-i18n="dict.title"></h2>' +
        '<button type="button" class="icon-btn" data-dict-close data-i18n-title="dict.close">' + I('x') + '</button></header>' +
        '<label class="dict-search">' + I('search') + '<input id="dictInput" type="search" autocomplete="off" spellcheck="false" data-i18n-ph="dict.ph"></label>' +
        '<div class="dict-body"><p class="dict-hint" id="dictHint"></p><div class="dict-results" id="dictResults"></div></div>' +
      '</div>';
    document.body.appendChild(overlay);
    input = overlay.querySelector('#dictInput');
    results = overlay.querySelector('#dictResults');
    hint = overlay.querySelector('#dictHint');
    input.addEventListener('input', renderResults);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('[data-dict-close]')) closeDict();
    });
    applyStatic(overlay);
  }
  function renderResults() {
    var q = input.value;
    if (!q.trim()) { results.innerHTML = ''; hint.textContent = t('dict.idle'); return; }
    var list = search(q);
    hint.textContent = list.length ? t('dict.count', { n: list.length }) : '';
    if (!list.length) { results.innerHTML = '<div class="empty">' + I('search') + '<span>' + t('dict.empty') + '</span></div>'; return; }
    results.innerHTML = list.map(function (e, i) {
      return '<article class="dict-item rv in" style="--i:' + Math.min(i, 12) + '">' +
        '<div class="dict-top"><span class="dict-hz">' + esc(e.hanzi) + '</span><span class="dict-py">' + esc(e.pinyin) + '</span>' +
        '<button type="button" class="icon-btn sm" data-speak="' + esc(e.hanzi) + '" title="' + t('dict.listen') + '" aria-label="' + t('dict.listen') + '">' + I('headphones') + '</button></div>' +
        '<div class="dict-mn">' + esc(e.meaning) + '</div>' +
        (e.example ? '<div class="dict-ex">' + esc(e.example) + '</div>' : '') +
        '<div class="dict-foot"><span>' + t('dict.from') + ': ' + esc(e.lessonTitle) + '</span>' +
        '<a href="/learn.html?id=' + encodeURIComponent(e.lessonId) + '">' + t('dict.open') + ' ' + I('arrow') + '</a></div></article>';
    }).join('');
  }
  function openDict(q) {
    if (!overlay) buildDict();
    lastFocus = document.activeElement;
    if (typeof q === 'string') input.value = q;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    renderResults();
    setTimeout(function () { input.focus(); input.select(); }, 60);
  }
  function closeDict() {
    if (!overlay) return;
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------- Chuyển động ---------- */
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' }) : null;
  function reveal(root) {
    root = root || document;
    if (!root.querySelectorAll) return;
    root.querySelectorAll('.rv:not(.in)').forEach(function (el) { el.classList.add('in'); });
  }
  function countUp(el, to, suffix) {
    suffix = suffix || ''; to = Number(to) || 0;
    if (reduce || !to) { el.textContent = to + suffix; return; }
    var start = performance.now(), dur = 900;
    (function frame(now) {
      var p = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(to * e) + suffix;
      if (p < 1) requestAnimationFrame(frame);
    })(start);
  }
  function ring(circle, pct) {
    var r = Number(circle.getAttribute('r')), C = 2 * Math.PI * r;
    var target = C * (1 - Math.max(0, Math.min(100, pct)) / 100);
    circle.style.transition = 'none';
    circle.style.strokeDasharray = C;
    circle.style.strokeDashoffset = C;
    circle.getBoundingClientRect();
    circle.style.transition = '';
    circle.style.strokeDashoffset = target;
  }

  /* ---------- Đăng nhập / hiển thị ---------- */
  function showApp() {
    var l = document.getElementById('loginScreen'), a = document.getElementById('appShell');
    if (l) l.classList.add('hidden'); if (a) a.classList.remove('hidden');
  }
  function bindLogin() {
    var form = document.getElementById('loginForm');
    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = document.getElementById('loginBtn'), err = document.getElementById('loginError');
      err.textContent = '';
      btn.disabled = true;
      var original = btn.innerHTML;
      btn.innerHTML = '<span class="loader"></span> ' + t('login.busy');
      try {
        await API.post('/api/auth/login', { username: document.getElementById('username').value.trim(), password: document.getElementById('password').value });
        location.reload();
      } catch (ex) {
        err.textContent = ex.message; btn.disabled = false; btn.innerHTML = original;
      }
    });
  }

  /* ---------- Khởi tạo chung ---------- */
  document.addEventListener('click', function (e) {
    var lb = e.target.closest('[data-lang-btn]');
    if (lb) { setLang(lb.getAttribute('data-lang-btn')); return; }
    if (e.target.closest('[data-theme-toggle]')) { toggleTheme(); return; }
    if (e.target.closest('[data-dict-open]')) { openDict(); return; }
    var sp = e.target.closest('[data-speak]');
    if (sp) { speak(sp.getAttribute('data-speak')); }
  });
  document.addEventListener('keydown', function (e) {
    var open = overlay && overlay.classList.contains('open');
    if (e.key === 'Escape' && open) { closeDict(); return; }
    var typing = /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable;
    if (e.key === '/' && !typing && !open && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openDict(); }
  });
  /* ---------- Thẻ chúc mừng khi hoàn thành ---------- */
  function celebrate(opts) {
    var wrap = document.createElement('div');
    wrap.className = 'celebrate-overlay';
    wrap.setAttribute('role', 'presentation');
    var stats = (opts.stats || []).map(function (s) {
      return '<div><strong>' + esc(s[1]) + '</strong><span>' + esc(s[0]) + '</span></div>';
    }).join('');
    var actions = (opts.actions || []).map(function (a, i) {
      var cls = i === 0 ? 'btn' : 'btn btn-ghost';
      return a.href ? '<a class="' + cls + '" href="' + esc(a.href) + '">' + esc(a.label) + '</a>'
                    : '<button type="button" class="' + cls + '" data-celebrate-action="' + i + '">' + esc(a.label) + '</button>';
    }).join('');
    wrap.innerHTML = '<div class="celebrate-card" role="dialog" aria-modal="true" aria-labelledby="celebrateTitle">' +
      '<div class="celebrate-mark">' + I('check') + '</div>' +
      '<div class="eyebrow">' + esc(opts.eyebrow || 'Hoàn thành') + '</div>' +
      '<h2 id="celebrateTitle">' + esc(opts.title || '') + '</h2>' +
      (opts.message ? '<p class="sub">' + esc(opts.message) + '</p>' : '') +
      (stats ? '<div class="celebrate-stats">' + stats + '</div>' : '') +
      '<div class="celebrate-actions">' + actions + '</div></div>';
    function close() { wrap.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) return close();
      var b = e.target.closest('[data-celebrate-action]');
      if (b) { var a = (opts.actions || [])[Number(b.getAttribute('data-celebrate-action'))]; close(); if (a && a.onClick) a.onClick(); }
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    var first = wrap.querySelector('.btn'); if (first && first.focus) first.focus();
    return { close: close };
  }

  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-ico]').forEach(function (el) { el.outerHTML = I(el.getAttribute('data-ico')); });
  }

  function boot() {
    document.documentElement.classList.add('js');
    hydrateIcons(document);
    applyStatic();
    renderLangSwitch();
    applyTheme();
    reveal(document);
    if (window.matchMedia) {
      matchMedia('(prefers-color-scheme: dark)').addEventListener && matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (themePref() === 'auto') applyTheme(); });
    }
    bindLogin();
  }

  window.RTH = {
    t: t,
    getLang: function () { return lang; },
    locale: function () { return LOCALE[lang]; },
    setLang: setLang,
    onLang: function (fn) { handlers.push(fn); },
    setTheme: setTheme,
    toggleTheme: toggleTheme,
    applyStatic: applyStatic,
    renderLangSwitch: renderLangSwitch,
    dict: {
      setLessons: function (list) { lessons = list || []; index = null; },
      open: openDict,
      close: closeDict,
      search: search
    },
    speak: speak,
    reveal: reveal,
    countUp: countUp,
    ring: ring,
    celebrate: celebrate,
    showApp: showApp
  };
  window.t = t;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
