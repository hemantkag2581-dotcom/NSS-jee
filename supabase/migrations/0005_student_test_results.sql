create table if not exists public.student_test_results (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  test_key text not null,
  test_title text not null,
  score numeric(8,2) not null,
  maximum_score numeric(8,2) not null,
  positive_marks numeric(8,2) not null default 0,
  negative_marks numeric(8,2) not null default 0,
  correct_count integer not null default 0,
  incorrect_count integer not null default 0,
  unattempted_count integer not null default 0,
  result_data jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now()
);

create index if not exists student_test_results_test_rank_idx
  on public.student_test_results (test_key, student_id, score desc);
create index if not exists student_test_results_student_history_idx
  on public.student_test_results (student_id, completed_at desc);

alter table public.student_test_results enable row level security;
grant select, insert on public.student_test_results to authenticated;

drop policy if exists "Students read own test results" on public.student_test_results;
create policy "Students read own test results" on public.student_test_results
  for select to authenticated using (student_id = auth.uid());

drop policy if exists "Students save own test results" on public.student_test_results;
create policy "Students save own test results" on public.student_test_results
  for insert to authenticated with check (student_id = auth.uid());

create or replace function public.get_my_test_rank(p_test_key text)
returns table (best_score numeric, rank_position bigint, participant_count bigint, attempt_count bigint)
language sql
stable
security definer
set search_path = public, auth
as $$
  with best_scores as (
    select r.student_id, max(r.score) as score
    from public.student_test_results r
    where r.test_key = p_test_key
    group by r.student_id
  ), mine as (
    select b.score
    from best_scores b
    where b.student_id = auth.uid()
  )
  select mine.score,
         (select count(*) + 1 from best_scores b where b.score > mine.score),
         (select count(*) from best_scores),
         (select count(*) from public.student_test_results r where r.test_key = p_test_key and r.student_id = auth.uid())
  from mine;
$$;

revoke all on function public.get_my_test_rank(text) from public, anon;
grant execute on function public.get_my_test_rank(text) to authenticated;
