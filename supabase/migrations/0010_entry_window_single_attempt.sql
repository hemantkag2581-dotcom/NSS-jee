-- Give admins a configurable late-entry cutoff. Each student then gets the
-- configured exam duration from their own first (and only) attempt start.
alter table public.tests
  add column if not exists entry_closes_at timestamptz;

-- Existing scheduled tests receive a 30-minute entry window when their stored
-- deadline was exactly start + exam duration.
update public.tests
set entry_closes_at = starts_at + interval '30 minutes',
    ends_at = starts_at + make_interval(mins => duration_minutes + 30)
where status = 'published'
  and starts_at is not null
  and ends_at = starts_at + make_interval(mins => duration_minutes);

create or replace function public.can_start_scheduled_test(p_test_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select auth.uid() is not null
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student')
    and exists (
      select 1 from public.tests t
      where t.id = p_test_id and t.status = 'published'
        and t.starts_at is not null and t.entry_closes_at is not null
        and now() >= t.starts_at and now() < t.entry_closes_at
    )
    and not exists (
      select 1 from public.attempts a
      where a.test_id = p_test_id and a.student_id = auth.uid()
    );
$$;
revoke all on function public.can_start_scheduled_test(uuid) from public, anon;
grant execute on function public.can_start_scheduled_test(uuid) to authenticated;

create or replace function public.is_attempt_open(p_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.attempts a
    join public.tests t on t.id = a.test_id
    where a.id = p_attempt_id and a.student_id = auth.uid()
      and a.status = 'in_progress'
      and t.status = 'published'
      and now() < least(coalesce(t.ends_at, a.started_at + make_interval(mins => t.duration_minutes)),
                        a.started_at + make_interval(mins => t.duration_minutes))
  );
$$;
revoke all on function public.is_attempt_open(uuid) from public, anon;
grant execute on function public.is_attempt_open(uuid) to authenticated;

-- Serialize concurrent starts for the same student/test, while retaining old
-- historical rows (including any duplicates created before this rule existed).
create or replace function public.prevent_second_scheduled_attempt()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.test_id::text || ':' || new.student_id::text, 0));
  if exists (
    select 1 from public.attempts a
    where a.test_id = new.test_id and a.student_id = new.student_id
  ) then
    raise exception 'Only one submission is allowed for each student in this test.';
  end if;
  return new;
end;
$$;
drop trigger if exists prevent_second_scheduled_attempt on public.attempts;
create trigger prevent_second_scheduled_attempt
before insert on public.attempts
for each row execute function public.prevent_second_scheduled_attempt();

drop policy if exists "Students start own scheduled attempts" on public.attempts;
create policy "Students start own scheduled attempts" on public.attempts
  for insert to authenticated with check (
    student_id = auth.uid()
    and status = 'in_progress'
    and public.can_start_scheduled_test(test_id)
  );

drop policy if exists "Students write answers during open tests" on public.attempt_answers;
create policy "Students write answers during open tests" on public.attempt_answers
  for insert to authenticated with check (public.is_attempt_open(attempt_id));
drop policy if exists "Students update answers during open tests" on public.attempt_answers;
create policy "Students update answers during open tests" on public.attempt_answers
  for update to authenticated using (public.is_attempt_open(attempt_id))
  with check (public.is_attempt_open(attempt_id));

-- An attempt's timer begins at its database started_at; the global deadline is
-- entry_closes_at + duration, so students who enter within the allowed window
-- still receive the full configured duration.
do $migration$
declare
  v_definition text;
  v_old text := 'least(v_test.ends_at, v_test.starts_at + make_interval(mins => v_test.duration_minutes))';
  v_new text := 'least(v_test.ends_at, v_attempt.started_at + make_interval(mins => v_test.duration_minutes))';
begin
  select pg_get_functiondef('public.submit_scheduled_test(uuid)'::regprocedure)
    into v_definition;
  if position(v_old in v_definition) > 0 then
    execute replace(v_definition, v_old, v_new);
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate a supported scheduled-test deadline expression.';
  end if;
end;
$migration$;

create or replace function public.admin_update_scheduled_test(p_test_id uuid, p_test jsonb, p_question_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_duration integer := (p_test->>'duration_minutes')::integer;
  v_starts_at timestamptz := nullif(p_test->>'starts_at','')::timestamptz;
  v_entry_closes_at timestamptz := nullif(p_test->>'entry_closes_at','')::timestamptz;
begin
  if not public.is_admin() then raise exception 'Only an admin can edit tests.'; end if;
  if coalesce(array_length(p_question_ids,1),0) = 0 then raise exception 'A test needs at least one question.'; end if;
  if v_duration is null or v_duration < 1 then raise exception 'Test duration must be at least one minute.'; end if;
  if v_starts_at is not null and (v_entry_closes_at is null or v_entry_closes_at <= v_starts_at) then
    raise exception 'Entry close time must be after the scheduled start.';
  end if;

  update public.tests set
    name = p_test->>'name', exam_type = p_test->>'exam_type', paper = p_test->>'paper',
    marking_scheme_preset = p_test->>'marking_scheme_preset', duration_minutes = v_duration,
    question_count = cardinality(p_question_ids), total_marks = (p_test->>'total_marks')::integer,
    starts_at = v_starts_at, entry_closes_at = v_entry_closes_at,
    ends_at = case when v_starts_at is not null then v_entry_closes_at + make_interval(mins => v_duration) else null end,
    status = case when v_starts_at is not null then 'published' else 'draft' end
  where id = p_test_id;
  if not found then raise exception 'Test not found.'; end if;

  delete from public.test_questions where test_id = p_test_id;
  insert into public.test_questions (test_id, question_id, position)
  select p_test_id, qid, position::integer
  from unnest(p_question_ids) with ordinality as selected(qid, position);
end;
$$;
revoke all on function public.admin_update_scheduled_test(uuid,jsonb,uuid[]) from public, anon;
grant execute on function public.admin_update_scheduled_test(uuid,jsonb,uuid[]) to authenticated;

notify pgrst, 'reload schema';
