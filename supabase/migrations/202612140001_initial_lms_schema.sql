CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.users (
  id text PRIMARY KEY,
  username text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'student')),
  access jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uidx ON public.users (lower(username));

CREATE TABLE IF NOT EXISTS public.lessons (
  id text PRIMARY KEY,
  course_id text NOT NULL CHECK (course_id IN ('hsk3', 'hsk4', 'hsk5', 'hsk6')),
  book_type text NOT NULL CHECK (book_type IN ('textbook', 'workbook')),
  unit_title text NOT NULL,
  section_title text NOT NULL DEFAULT '',
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  pinyin text NOT NULL DEFAULT '',
  translation text NOT NULL DEFAULT '',
  audio_url text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  vocabulary jsonb NOT NULL DEFAULT '[]'::jsonb,
  quiz jsonb NOT NULL DEFAULT '[]'::jsonb,
  intro_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lessons_course_book_idx ON public.lessons (course_id, book_type);

CREATE TABLE IF NOT EXISTS public.hskk_tasks (
  id text PRIMARY KEY,
  level smallint NOT NULL CHECK (level IN (4, 5, 6)),
  type text NOT NULL,
  title text NOT NULL,
  prompt text NOT NULL,
  reference_text text NOT NULL DEFAULT '',
  audio_url text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  prep_sec integer NOT NULL DEFAULT 60 CHECK (prep_sec >= 0),
  answer_sec integer NOT NULL DEFAULT 90 CHECK (answer_sec > 0),
  rubric text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hskk_tasks_level_idx ON public.hskk_tasks (level);

CREATE TABLE IF NOT EXISTS public.student_progress (
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  lesson_id text NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('in-progress', 'completed')),
  score integer CHECK (score BETWEEN 0 AND 100),
  best_score integer CHECK (best_score BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS student_progress_lesson_idx ON public.student_progress (lesson_id);

CREATE TABLE IF NOT EXISTS public.quiz_results (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  lesson_id text NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  correct_count integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  total_count integer NOT NULL DEFAULT 0 CHECK (total_count >= 0),
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quiz_results_user_created_idx ON public.quiz_results (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.speaking_results (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  task_id text REFERENCES public.hskk_tasks(id) ON DELETE SET NULL,
  level smallint NOT NULL CHECK (level IN (4, 5, 6)),
  transcript text NOT NULL DEFAULT '',
  duration_ms integer,
  evaluation jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS speaking_results_user_created_idx ON public.speaking_results (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.lesson_annotations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  lesson_id text NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  annotation_type text NOT NULL CHECK (annotation_type IN ('highlight', 'note')),
  selected_text text NOT NULL,
  start_offset integer NOT NULL CHECK (start_offset >= 0),
  end_offset integer NOT NULL CHECK (end_offset > start_offset),
  prefix_context text NOT NULL DEFAULT '',
  suffix_context text NOT NULL DEFAULT '',
  note_text text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#EFFF00',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lesson_annotations_owner_lesson_idx ON public.lesson_annotations (user_id, lesson_id);

CREATE TABLE IF NOT EXISTS public.user_sessions (
  sid varchar NOT NULL PRIMARY KEY,
  sess json NOT NULL,
  expire timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS user_sessions_expire_idx ON public.user_sessions (expire);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['users', 'lessons', 'hskk_tasks', 'student_progress', 'quiz_results', 'speaking_results', 'lesson_annotations']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I', table_name);
    EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', table_name);
  END LOOP;
END;
$$;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hskk_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.speaking_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
