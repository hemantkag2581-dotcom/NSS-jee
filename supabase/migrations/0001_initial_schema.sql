-- NSS JEE Cell initial Supabase schema
-- Apply in a fresh Supabase project using the SQL Editor.
-- Admin roles must be assigned by a trusted project owner, never by public signup.

create extension if not exists pgcrypto;
create schema if not exists private;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'student' check (role in ('student','admin')),
  created_at timestamptz not null default now()
);

-- Automatically create a student profile for every new authenticated account.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'student');
  return new;
end;
$$;

-- Create the trigger only when it does not already exist. This avoids
-- dropping/replacing an existing database object during setup.
do $
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'on_auth_user_created'
      and tgrelid = 'auth.users'::regclass
      and not tgisinternal
  ) then
    create trigger on_auth_user_created
    after insert on auth.users
    for each row execute procedure public.handle_new_user();
  end if;
end;
$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (subject in ('Physics','Chemistry','Mathematics')),
  chapter text not null,
  topic text,
  difficulty text not null default 'Medium' check (difficulty in ('Easy','Medium','Hard')),
  question_type text not null check (question_type in ('MCQ','Numerical')),
  statement text not null,
  options jsonb not null default '[]'::jsonb,
  marks numeric(6,2) not null default 4,
  negative_marks numeric(6,2) not null default 1,
  solution text,
  image_url text,
  created_by uuid references auth.users(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Keep answer keys outside the exposed public schema. Students must never
-- receive correct answers through the browser Data API.
create table if not exists private.question_answers (
  question_id uuid primary key references public.questions(id) on delete cascade,
  correct_answer text not null,
  updated_at timestamptz not null default now()
);
alter table private.question_answers enable row level security;
create policy "Admins manage private answer keys" on private.question_answers
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.tests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  exam_type text not null check (exam_type in ('JEE Main','JEE Advanced')),
  duration_minutes integer not null check (duration_minutes > 0),
  total_marks integer not null check (total_marks > 0),
  status text not null default 'draft' check (status in ('draft','published','closed')),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.test_questions (
  test_id uuid not null references public.tests(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  position integer not null check (position > 0),
  primary key (test_id, question_id),
  unique (test_id, position)
);

create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (subject in ('Physics','Chemistry','Mathematics')),
  chapter text not null,
  title text not null,
  url text not null,
  is_published boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.mentorship_registrations (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  phone text,
  class_level text,
  message text,
  created_at timestamptz not null default now()
);

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id),
  student_id uuid not null references auth.users(id),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score numeric(8,2),
  correct_count integer,
  incorrect_count integer,
  unattempted_count integer,
  status text not null default 'in_progress' check (status in ('in_progress','submitted','evaluated')),
  unique (test_id, student_id, id)
);

create table if not exists public.attempt_answers (
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id),
  answer text,
  marked_for_review boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

alter table public.profiles enable row level security;
alter table public.questions enable row level security;
alter table public.tests enable row level security;
alter table public.test_questions enable row level security;
alter table public.resources enable row level security;
alter table public.mentorship_registrations enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;

create policy "Users can read own profile" on public.profiles
for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "Admins manage profiles" on public.profiles
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Students read active questions" on public.questions
for select to authenticated using (is_active or public.is_admin());
create policy "Admins manage questions" on public.questions
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Students read published tests" on public.tests
for select to authenticated using (status = 'published' or public.is_admin());
create policy "Admins manage tests" on public.tests
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Students read published test question links" on public.test_questions
for select to authenticated using (
  exists (select 1 from public.tests t where t.id = test_id and t.status = 'published')
  or public.is_admin()
);
create policy "Admins manage test question links" on public.test_questions
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Anyone can read published resources" on public.resources
for select using (is_published or public.is_admin());
create policy "Admins manage resources" on public.resources
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Public can submit mentorship registration" on public.mentorship_registrations
for insert with check (true);
create policy "Admins read mentorship registrations" on public.mentorship_registrations
for select to authenticated using (public.is_admin());
create policy "Admins manage mentorship registrations" on public.mentorship_registrations
for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Students read own attempts" on public.attempts
for select to authenticated using (student_id = auth.uid() or public.is_admin());
create policy "Students create own attempts" on public.attempts
for insert to authenticated with check (student_id = auth.uid());
create policy "Admins manage attempts" on public.attempts
for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Students read own attempt answers" on public.attempt_answers
for select to authenticated using (
  exists (select 1 from public.attempts a where a.id = attempt_id and a.student_id = auth.uid())
  or public.is_admin()
);
create policy "Students write own in-progress answers" on public.attempt_answers
for insert to authenticated with check (
  exists (select 1 from public.attempts a where a.id = attempt_id and a.student_id = auth.uid() and a.status = 'in_progress')
);
create policy "Students update own in-progress answers" on public.attempt_answers
for update to authenticated using (
  exists (select 1 from public.attempts a where a.id = attempt_id and a.student_id = auth.uid() and a.status = 'in_progress')
) with check (
  exists (select 1 from public.attempts a where a.id = attempt_id and a.student_id = auth.uid() and a.status = 'in_progress')
);
create policy "Admins manage attempt answers" on public.attempt_answers
for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- The private schema is not exposed through the Data API. For exam delivery,
-- evaluate answer keys only in a trusted server/Edge Function. Never put the
-- Supabase service-role key in the browser.
