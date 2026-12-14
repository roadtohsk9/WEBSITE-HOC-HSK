# ROAD TO HSK 9

Web LMS for HSK reading, vocabulary, quizzes, progress tracking and HSKK speaking practice.

## Requirements

- Node.js 20 or later.
- A Supabase project for production (PostgreSQL and Storage).
- HTTPS for deployed microphone recording and secure session cookies.

## Run locally

1. Copy `.env.example` to `.env` and set a unique `SESSION_SECRET`, `ADMIN_USERNAME` and `ADMIN_PASSWORD`.
2. Install packages and start the server:

   ```powershell
   npm install
   npm run dev
   ```

3. Open `http://localhost:3000`. If `DATABASE_URL` is unset, local development uses the existing `data/db.json` and `uploads/` files. The app does not replace an existing JSON database. A new local database requires the admin credentials above and starts without generated lesson content.

Run the test suite with `npm test`.

## Supabase setup

1. Create a Supabase project.
2. Open **SQL Editor** and run the migration in `supabase/migrations/202612140001_initial_lms_schema.sql`.
3. In the Supabase project settings, get the PostgreSQL connection string. Set it as `DATABASE_URL` (prefer the pooler connection string for hosted applications).
4. Set `SUPABASE_URL` and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Never add the service-role key to frontend code or commit it.
5. To preserve and import this workspace's existing JSON data, run:

   ```powershell
   npm run migrate:legacy
   ```

   The command is repeatable and inserts missing records without deleting or overwriting existing database rows. Keep `data/db.json` and `uploads/` backed up until you have checked the imported users, lessons, progress and speaking results. Existing bcrypt password hashes are retained.
6. On startup, the backend creates the public `lesson-media` and `hskk-media` Storage buckets if they do not exist. Admin-only upload endpoints validate MIME type and file signature, enforce the 25 MB limit, and upload through the backend.

The migration creates `users`, `lessons`, `hskk_tasks`, `student_progress`, `quiz_results`, `speaking_results`, `lesson_annotations`, and the persistent `user_sessions` table. It enables RLS without public client policies; all data access goes through the authenticated Express API. The service key is only used server-side for Storage. PostgreSQL holds the production records and sessions; production does not use the JSON file as a fallback.

## Render deployment

1. Push the project to a Git provider and create a Render **Web Service** from it.
2. Select Node as the runtime. Use build command `npm install` and start command `npm start`.
3. Add these environment variables in Render:

   | Name | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `SESSION_SECRET` | A new random secret of at least 32 characters |
   | `DATABASE_URL` | Supabase PostgreSQL connection string |
   | `SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (secret) |
   | `DEEPSEEK_API_KEY` | Optional; required only for AI HSKK scoring |
   | `DEEPSEEK_MODEL` | Optional; defaults to `deepseek-flash` |

   Render supplies `PORT`; the server binds to `0.0.0.0`.
4. Run the SQL migration before the first deployment. Import legacy data from a trusted local machine with `DATABASE_URL` set, or from the Render shell with the old JSON file available.
5. Wait for `/api/health` to report `{"ok":true,"database":"connected"}`. The endpoint does not expose credentials.
6. Sign in with an account imported from the existing database. If the PostgreSQL database is empty, the service intentionally does not create demo users or lesson content.

Do not set `SUPABASE_SERVICE_ROLE_KEY` in any `public/` JavaScript or HTML. Use a single Render instance unless you add distributed-safe update locking; the app currently keeps a synchronized process cache for the API while PostgreSQL is the durable store.

## Data backup and recovery

- Back up PostgreSQL regularly with `pg_dump` using the Supabase database connection string and store the backup outside this repository.
- Back up media in both Supabase Storage buckets separately; PostgreSQL backups do not contain uploaded object contents.
- Keep the original `data/db.json` and `uploads/` until the migration and media checks are complete.
- Test restoring a database backup before relying on it.

## Existing features

- Student dashboard, HSK course access, lesson reader, textbook/workbook switching, audio playback, vocabulary search, quizzes and progress.
- Admin account, lesson and HSKK task management.
- HSKK audio recording, ASR and AI feedback (requires a DeepSeek key).
- Lesson HTML formatting and pre-reading questions.
- Per-user, per-lesson highlights and private notes.

## Notes

- Lesson HTML is sanitized on the server. It allows only the configured reading tags and text alignment styles.
- Highlight offsets are recalculated using selected text and nearby context when lesson content changes; ambiguous matches are not highlighted.
- DeepSeek transcription-based pronunciation indicators are estimates, not phoneme- or tone-level scores.
- Keep credentials out of source control. `.env` is ignored by Git.
