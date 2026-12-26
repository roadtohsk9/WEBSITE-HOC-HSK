-- ROAD TO HSK 9 · Chế độ học tập: mục tiêu, thời gian học, từ cần học, ghi chú,
-- nghe chép chính tả (chủ đề + clip + timeline), kết quả shadowing.
-- Chạy sau migration 202612140001_initial_lms_schema.sql. Không xóa dữ liệu cũ.

CREATE TABLE IF NOT EXISTS public.study_goals (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  daily_minutes integer NOT NULL DEFAULT 30 CHECK (daily_minutes BETWEEN 5 AND 240),
  weekly_lessons integer NOT NULL DEFAULT 5 CHECK (weekly_lessons BETWEEN 1 AND 60),
  reminder_time text NOT NULL DEFAULT '',
  reminder_days jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_events (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('time', 'lesson', 'quiz', 'exam', 'dictation', 'shadowing')),
  day text NOT NULL CHECK (day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'), -- ngày theo múi giờ học viên, YYYY-MM-DD
  minutes integer NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  lesson_id text,
  score integer CHECK (score BETWEEN 0 AND 100),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS study_events_user_day_idx ON public.study_events (user_id, day);

CREATE TABLE IF NOT EXISTS public.vocab_words (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  hanzi text NOT NULL,
  pinyin text NOT NULL DEFAULT '',
  meaning text NOT NULL DEFAULT '',
  example text NOT NULL DEFAULT '',
  lesson_id text,
  status text NOT NULL DEFAULT 'learning' CHECK (status IN ('learning', 'mastered')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, hanzi)
);

CREATE TABLE IF NOT EXISTS public.study_notes (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  lesson_id text,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS study_notes_user_idx ON public.study_notes (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.dictation_categories (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- segments: [{"start": 5.2, "end": 9.8, "text": "我们每天学习"}, ...] (đã kiểm tra thứ tự, không chồng nhau)
CREATE TABLE IF NOT EXISTS public.dictation_clips (
  id text PRIMARY KEY,
  category_id text NOT NULL REFERENCES public.dictation_categories(id) ON DELETE CASCADE,
  title text NOT NULL,
  media_url text NOT NULL,
  media_type text NOT NULL DEFAULT 'video' CHECK (media_type IN ('video', 'audio')),
  segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dictation_clips_category_idx ON public.dictation_clips (category_id);

CREATE TABLE IF NOT EXISTS public.dictation_results (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  clip_id text NOT NULL REFERENCES public.dictation_clips(id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  total_segments integer NOT NULL DEFAULT 0,
  details jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dictation_results_user_idx ON public.dictation_results (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.shadowing_results (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  lesson_id text,
  sentence text NOT NULL,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  feedback jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shadowing_results_user_idx ON public.shadowing_results (user_id, created_at DESC);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['study_goals', 'study_events', 'vocab_words', 'study_notes', 'dictation_categories', 'dictation_clips', 'dictation_results', 'shadowing_results']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I', table_name);
    IF table_name IN ('study_goals', 'study_events', 'vocab_words', 'study_notes', 'dictation_categories', 'dictation_clips') THEN
      EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', table_name);
    END IF;
  END LOOP;
END;
$$;

ALTER TABLE public.study_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vocab_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictation_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictation_clips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictation_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shadowing_results ENABLE ROW LEVEL SECURITY;
