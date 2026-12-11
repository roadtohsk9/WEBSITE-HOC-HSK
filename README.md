# ROAD TO HSK 9

Learning platform prototype for HSK 3–6 and HSK speaking practice.

## 1. Main features

### Student space
- Login by username and password issued by Admin.
- Dashboard with HSK 3, HSK 4, HSK 5 and HSK 6 learning paths.
- Lessons grouped by editable **Unit title** (large sidebar section) and **Section title** (small lesson section).
- Separate textbook and workbook content.
- Two-pane lesson reader with a draggable divider; the selected width is remembered by the browser.
- Audio player with play/pause, seek, playback speed and volume. If a lesson has no audio file, the browser's Chinese text-to-speech is used as a basic fallback.
- Vocabulary table, search, multiple-choice quizzes, explanations, automatic quiz scoring and completion tracking.
- A dedicated speaking practice room for HSK 4, 5 and 6.
- Microphone recording, playback preview, DeepSeek speech-to-text and AI feedback. Speaking attempts are stored for the student and Admin.

### Admin Studio
- Create student accounts with only username and password.
- View student progress and average quiz scores.
- Create, edit and delete textbook/workbook lessons.
- Add vocabulary as repeatable table rows.
- Add multiple-choice questions, four options, correct answer and explanation.
- Add lesson audio and images by URL or file upload.
- Create, edit and delete HSK speaking questions for HSK 4–6.
- Each speaking prompt can contain audio, a picture, a reference text, preparation time, answer time and scoring rubric.
- View saved AI speaking score reports.

## 2. Requirements

- Node.js 20 or later.
- A modern browser (Chrome or Edge recommended).
- Microphone permission and HTTPS for remote hosting. `localhost` is allowed for local microphone use.
- A DeepSeek API key for AI speaking evaluation. The rest of the website works without it.

## 3. Run locally

1. Open this folder in Terminal / PowerShell.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`.

   Windows PowerShell:
   ```powershell
   Copy-Item .env.example .env
   ```

   macOS / Linux:
   ```bash
   cp .env.example .env
   ```

4. Open `.env` and change `SESSION_SECRET`, `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Set the DeepSeek key if you want AI speaking evaluation.
5. Start the server:

   ```bash
   npm start
   ```

6. Open `http://localhost:3000`.

The initial demo accounts are read from `.env` on the **first run only**:

- Admin: `admin` / `RoadAdmin!2026`
- Student: `hskstudent` / `LearnHSK!2026`

Change those values in `.env` before the first run. The database is created automatically at `data/db.json`. If the database has already been created, changing the seed credentials in `.env` will not rewrite existing accounts.

## 4. Admin workflow

1. Open `http://localhost:3000/admin.html` and sign in as Admin.
2. Open **Tài khoản học viên** to issue a username and password.
3. Open **Giáo trình & bài tập** to create a lesson.
   - Pick HSK 3, 4, 5 or 6.
   - Pick `Giáo trình / Bài khóa` or `Sách bài tập`.
   - Enter a Unit title such as `BÀI KHÓA SỐ 1`.
   - Enter a Section title such as `Phần 1 · Bài khóa chính`.
   - Add the Chinese text, translation, pinyin and optional media.
   - Add vocabulary rows and quiz questions.
4. Add a workbook lesson with the same Unit title to make the textbook/workbook switch available for that unit.
5. Open **Kho đề HSKK** and add the level, task type, prompt, timing, rubric, audio and/or image.
6. Student lessons become visible immediately after saving.

### Suggested HSKK 3.0 bank structure

The sample bank contains five tasks for each level: two *Listen and Retell*, one *Picture Description*, and two *Answer the Questions*. Admin can replace each sample task's audio/image and wording. The question types and task timers are editable.

The official CTI pages currently show HSK Speaking level 4 as 3 sections / 5 questions / about 20 minutes including 10 minutes of preparation; levels 5 and 6 are 3 sections / 5 questions / about 23 minutes including 10 minutes of preparation. The published question distribution is 2 Listen and Retell, 1 Picture Description and 2 Answer the Questions. This app supports practice question-by-question; the per-task practice timers in Admin are independent and should be configured to match the exact mock-exam flow you want.

## 5. DeepSeek configuration and scoring limits

Set the following in `.env`:

```env
DEEPSEEK_API_KEY=your_api_key
DEEPSEEK_MODEL=deepseek-flash
```

The server sends the audio to DeepSeek's ASR endpoint, then sends the transcript, task prompt and optional reference text to Chat Completions for structured feedback. The API key remains on the server and is never embedded in browser JavaScript.

**Important scoring limitation:** the ASR endpoint returns a transcript. It does not return a phoneme-by-phoneme or tone-by-tone pronunciation score. Consequently, `pronunciation_proxy` and `fluency_proxy` are labelled as indirect estimates derived from the recognition result. Do not treat them as an official HSK score or a reliable acoustic pronunciation diagnosis. For precise initials/finals/tone assessment, integrate a dedicated Chinese speech assessment service that analyzes audio acoustics directly.

The ASR request accepts 16-bit PCM WAV / Ogg Opus, up to 8 MB and up to 120 seconds. The browser recorder converts captured audio to mono 16 kHz PCM WAV before sending it to the server.

## 6. Data and deployment notes

- Demo persistence: `data/db.json`.
- Uploaded media: `uploads/`.
- `.env` contains secrets and must not be committed.
- This is a functional starter, not a hardened production service. Before public deployment, use HTTPS, a persistent session store, a production database (e.g. PostgreSQL), rate limiting, backups, file scanning/limits, proper monitoring and a password reset policy.
- The uploaded course text, questions, images and audio are expected to be content you own or are licensed to use. The included lesson text is an original sample, not an imported textbook chapter.

## 7. Project structure

```text
road-to-hsk9/
  server.js                 Express API, sessions, data storage and DeepSeek integration
  package.json
  .env.example
  data/                     JSON database created on first run
  uploads/                  Uploaded audio and images
  public/
    index.html              Student dashboard and login
    learn.html              Split-pane lesson reader
    hskk.html               Speaking practice room
    admin.html              Admin Studio and login
    assets/styles.css       Shared visual theme
    assets/shared.js        API and shared helpers
    assets/index.js         Student dashboard logic
    assets/learn.js         Lesson/audio/vocabulary/quiz logic
    assets/hskk.js          Recorder, WAV conversion and AI report logic
    assets/admin.js         Account and content management logic
```

## Official references checked

- CTI — HSK Speaking level 4 test structure: https://www.chinesetest.cn/HSKK/2
- CTI — HSK Speaking level 5 test structure: https://www.chinesetest.cn/HSKK/3?lang=en
- CTI — HSK Speaking level 6 test structure: https://www.chinesetest.cn/HSKK/4
- CTI — HSK 3.0 second global pilot announcement (2026): https://admin.chinesetest.cn/gonewcontent.do?id=51236758
- DeepSeek — Chat Completions: https://api-docs.deepseek.com/api/create-chat-completion/
- DeepSeek — Speech to Text: https://api-docs.deepseek.com/guides/asr/
