-- Scheduled tests use one fixed start/deadline for every student.
-- Draft tests remain admin-only; published test metadata can be listed ahead of time.

create or replace function public.is_test_open(p_test_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tests t
    where t.id = p_test_id
      and t.status = 'published'
      and (t.starts_at is null or t.starts_at <= now())
      and now() < coalesce(t.ends_at, t.starts_at + make_interval(mins => t.duration_minutes), 'infinity'::timestamptz)
  );
$$;

revoke all on function public.is_test_open(uuid) from public, anon;
grant execute on function public.is_test_open(uuid) to authenticated;

create or replace function public.get_server_time()
returns timestamptz
language sql
stable
security invoker
set search_path = public
as $$ select now(); $$;
revoke all on function public.get_server_time() from public, anon;
grant execute on function public.get_server_time() to authenticated;

drop policy if exists "Students read active questions" on public.questions;
create policy "Students read questions during open tests" on public.questions
  for select to authenticated using (
    public.is_admin()
    or exists (
      select 1 from public.test_questions tq
      where tq.question_id = id and public.is_test_open(tq.test_id)
    )
  );

drop policy if exists "Students read published test question links" on public.test_questions;
create policy "Students read test links during open tests" on public.test_questions
  for select to authenticated using (public.is_test_open(test_id) or public.is_admin());

drop policy if exists "Students create own attempts" on public.attempts;
create policy "Students start own scheduled attempts" on public.attempts
  for insert to authenticated with check (
    student_id = auth.uid()
    and status = 'in_progress'
    and public.is_test_open(test_id)
  );

drop policy if exists "Students write own in-progress answers" on public.attempt_answers;
create policy "Students write answers during open tests" on public.attempt_answers
  for insert to authenticated with check (
    exists (
      select 1 from public.attempts a
      where a.id = attempt_id and a.student_id = auth.uid()
        and a.status = 'in_progress' and public.is_test_open(a.test_id)
    )
  );
drop policy if exists "Students update own in-progress answers" on public.attempt_answers;
create policy "Students update answers during open tests" on public.attempt_answers
  for update to authenticated using (
    exists (
      select 1 from public.attempts a
      where a.id = attempt_id and a.student_id = auth.uid()
        and a.status = 'in_progress' and public.is_test_open(a.test_id)
    )
  ) with check (
    exists (
      select 1 from public.attempts a
      where a.id = attempt_id and a.student_id = auth.uid()
        and a.status = 'in_progress' and public.is_test_open(a.test_id)
    )
  );

create or replace function public.submit_scheduled_test(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_test public.tests%rowtype;
  v_question record;
  v_key jsonb;
  v_answer jsonb;
  v_expected text;
  v_response text;
  v_expected_options text[];
  v_selected_options text[];
  v_matching_count integer;
  v_wrong_count integer;
  v_awarded numeric(8,2);
  v_positive numeric(8,2) := 0;
  v_negative numeric(8,2) := 0;
  v_score numeric(8,2) := 0;
  v_maximum numeric(8,2) := 0;
  v_correct integer := 0;
  v_incorrect integer := 0;
  v_unattempted integer := 0;
  v_subject_stats jsonb := '{}'::jsonb;
  v_question_results jsonb := '[]'::jsonb;
  v_subject jsonb;
  v_subject_score numeric(8,2);
  v_subject_correct integer;
  v_subject_incorrect integer;
  v_subject_unattempted integer;
  v_exact boolean;
  v_result_stats jsonb;
  v_result_data jsonb;
  v_rank jsonb;
begin
  if v_uid is null then raise exception 'Sign in to submit this test.'; end if;
  select * into v_attempt from public.attempts where id = p_attempt_id and student_id = v_uid for update;
  if not found then raise exception 'Test attempt was not found.'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'This test attempt has already been submitted.'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'student') then
    raise exception 'Only student accounts can submit this test.';
  end if;
  select * into v_test from public.tests where id = v_attempt.test_id and status = 'published';
  if not found or v_test.starts_at is null or now() < v_test.starts_at then
    raise exception 'This test has not started.';
  end if;
  if now() > least(v_test.ends_at, v_test.starts_at + make_interval(mins => v_test.duration_minutes)) + interval '2 minutes' then
    raise exception 'The submission window for this test has closed.';
  end if;

  for v_question in
    select q.id, q.subject, q.question_type, q.options, q.marks, q.negative_marks,
           q.partial_marks, q.marking_scheme, q.solution,
           qa.correct_answer::jsonb as answer_key, aa.answer as submitted_answer
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    left join private.question_answers qa on qa.question_id = q.id
    left join public.attempt_answers aa on aa.attempt_id = p_attempt_id and aa.question_id = q.id
    where tq.test_id = v_test.id
    order by tq.position
  loop
    v_maximum := v_maximum + v_question.marks;
    v_awarded := 0;
    v_exact := false;
    v_key := coalesce(v_question.answer_key, '{}'::jsonb);
    v_answer := nullif(v_question.submitted_answer, '')::jsonb;
    v_response := case when jsonb_typeof(v_answer) = 'string' then v_answer #>> '{}' else v_answer::text end;

    if v_answer is null or v_answer = 'null'::jsonb or v_answer = '""'::jsonb or v_answer = '[]'::jsonb then
      v_unattempted := v_unattempted + 1;
    elsif v_question.question_type in ('Single Correct','Paragraph Single Correct') then
      v_expected := upper(trim(coalesce(v_key->>'correctAnswer','')));
      v_exact := upper(trim(coalesce(v_response,''))) = v_expected and v_expected <> '';
    elsif v_question.question_type in ('Multiple Correct','Paragraph Multiple Correct') then
      v_expected_options := array(select upper(value) from jsonb_array_elements_text(coalesce(v_key->'correctAnswers','[]'::jsonb)) as e(value) order by upper(value));
      if cardinality(v_expected_options) = 0 and v_key ? 'correctAnswer' then
        v_expected_options := array[upper(v_key->>'correctAnswer')];
      end if;
      v_selected_options := case when jsonb_typeof(v_answer) = 'array'
        then array(select upper(value) from jsonb_array_elements_text(v_answer) as e(value) order by upper(value))
        else array[upper(trim(coalesce(v_response,'')))] end;
      select count(*) filter (where x = any(v_expected_options)), count(*) filter (where not (x = any(v_expected_options)))
        into v_matching_count, v_wrong_count from unnest(v_selected_options) x;
      v_exact := cardinality(v_expected_options) > 0 and v_selected_options = v_expected_options;
      if not v_exact and v_question.marking_scheme = 'jee-advanced-multiple-correct'
         and coalesce(v_wrong_count,0) = 0 and coalesce(v_question.partial_marks,0) > 0 then
        v_awarded := coalesce(v_matching_count,0) * v_question.partial_marks;
      end if;
    elsif v_question.question_type = 'Numerical' then
      v_expected := trim(coalesce(v_key->>'correctAnswer',''));
      if v_expected ~ '^[+-]?[0-9]+(\.[0-9]+)?$' and trim(coalesce(v_response,'')) ~ '^[+-]?[0-9]+(\.[0-9]+)?$' then
        v_exact := trim(v_response)::numeric = v_expected::numeric;
      else
        v_exact := lower(trim(coalesce(v_response,''))) = lower(v_expected) and v_expected <> '';
      end if;
    elsif v_question.question_type = 'Matrix Match' then
      v_expected := regexp_replace(upper(coalesce(v_key->>'matrixAnswers','')), '\s+', '', 'g');
      v_exact := regexp_replace(upper(coalesce(v_response,'')), '\s+', '', 'g') = v_expected and v_expected <> '';
    end if;

    if v_exact then
      v_awarded := v_question.marks;
      v_correct := v_correct + 1;
      v_positive := v_positive + v_awarded;
    elsif v_answer is not null and v_answer <> 'null'::jsonb and v_answer <> '""'::jsonb and v_answer <> '[]'::jsonb then
      v_incorrect := v_incorrect + 1;
      if v_awarded = 0 then
        v_awarded := -v_question.negative_marks;
        v_negative := v_negative + v_question.negative_marks;
      else
        v_positive := v_positive + v_awarded;
      end if;
    end if;
    v_score := v_score + v_awarded;

    v_subject := coalesce(v_subject_stats->v_question.subject, jsonb_build_object('score',0,'correct',0,'incorrect',0,'unattempted',0,'positiveMarks',0,'negativeMarks',0));
    v_subject_score := (v_subject->>'score')::numeric + v_awarded;
    v_subject_correct := (v_subject->>'correct')::integer + case when v_exact then 1 else 0 end;
    v_subject_incorrect := (v_subject->>'incorrect')::integer + case when v_answer is not null and v_answer <> 'null'::jsonb and v_answer <> '""'::jsonb and v_answer <> '[]'::jsonb and not v_exact then 1 else 0 end;
    v_subject_unattempted := (v_subject->>'unattempted')::integer + case when v_answer is null or v_answer = 'null'::jsonb or v_answer = '""'::jsonb or v_answer = '[]'::jsonb then 1 else 0 end;
    v_subject_stats := jsonb_set(v_subject_stats, array[v_question.subject], jsonb_build_object(
      'score',v_subject_score,'correct',v_subject_correct,'incorrect',v_subject_incorrect,
      'unattempted',v_subject_unattempted,'positiveMarks',(v_subject->>'positiveMarks')::numeric + greatest(v_awarded,0),
      'negativeMarks',(v_subject->>'negativeMarks')::numeric + greatest(-v_awarded,0)
    ), true);
    v_question_results := v_question_results || jsonb_build_array(jsonb_build_object(
      'questionId',v_question.id,'subject',v_question.subject,'status',case when v_exact then 'correct' when v_answer is null or v_answer = 'null'::jsonb or v_answer = '""'::jsonb or v_answer = '[]'::jsonb then 'unanswered' else 'incorrect' end,
      'awardedMarks',v_awarded,'answer',v_answer,'correctAnswer',v_key->'correctAnswer','correctAnswers',v_key->'correctAnswers','matrixAnswers',v_key->'matrixAnswers','solution',v_question.solution
    ));
  end loop;

  update public.attempts set submitted_at=now(), score=v_score, correct_count=v_correct,
    incorrect_count=v_incorrect, unattempted_count=v_unattempted, status='evaluated'
  where id=p_attempt_id;

  v_result_stats := jsonb_build_object(
    'score',v_score,'maximumScore',v_maximum,'correct',v_correct,'incorrect',v_incorrect,
    'unattempted',v_unattempted,'excluded',0,'positiveMarks',v_positive,'negativeMarks',v_negative,
    'bySubject',v_subject_stats
  );
  v_result_data := jsonb_build_object('resultStats',v_result_stats,'questionResults',v_question_results);
  insert into public.student_test_results (
    student_id,test_key,test_title,score,maximum_score,positive_marks,negative_marks,
    correct_count,incorrect_count,unattempted_count,result_data
  ) values (
    v_uid,v_test.id::text,v_test.name,v_score,v_maximum,v_positive,v_negative,
    v_correct,v_incorrect,v_unattempted,v_result_data
  );

  select to_jsonb(r) into v_rank from public.get_my_test_rank(v_test.id::text) r;
  return jsonb_build_object('resultStats',v_result_stats,'questionResults',v_question_results,'rank',v_rank);
end;
$$;

revoke all on function public.submit_scheduled_test(uuid) from public, anon;
grant execute on function public.submit_scheduled_test(uuid) to authenticated;

notify pgrst, 'reload schema';
