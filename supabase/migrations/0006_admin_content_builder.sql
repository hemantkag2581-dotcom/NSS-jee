-- Expand the question model to support all question types in the admin UI.
alter table public.questions
  drop constraint if exists questions_question_type_check;
update public.questions set question_type='Single Correct' where question_type='MCQ';
alter table public.questions
  add constraint questions_question_type_check
  check (question_type in (
    'Single Correct','Multiple Correct','Numerical','Matrix Match',
    'Paragraph Single Correct','Paragraph Multiple Correct'
  ));
alter table public.questions
  add column if not exists topic text,
  add column if not exists passage text,
  add column if not exists passage_group text,
  add column if not exists matrix_rows text,
  add column if not exists partial_marks numeric(6,2) not null default 0,
  add column if not exists marking_scheme text not null default 'custom';

alter table public.tests
  add column if not exists paper text not null default 'Both papers',
  add column if not exists question_count integer not null default 0,
  add column if not exists marking_scheme_preset text not null default 'Custom per question';

grant select, insert, update, delete on public.questions, public.tests,
  public.test_questions, public.resources to authenticated;
grant usage on schema private to authenticated;

create or replace function public.admin_save_question(p_question jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, private, auth
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'Only an admin can save questions.'; end if;
  v_id := coalesce(nullif(p_question->>'id','')::uuid, gen_random_uuid());

  insert into public.questions (
    id, subject, chapter, topic, difficulty, question_type, statement, options,
    marks, negative_marks, solution, image_url, created_by, passage,
    passage_group, matrix_rows, partial_marks, marking_scheme
  ) values (
    v_id,
    coalesce(p_question->>'subject','Physics'),
    coalesce(p_question->>'chapter',''),
    nullif(p_question->>'topic',''),
    coalesce(p_question->>'difficulty','Medium'),
    coalesce(p_question->>'type','Single Correct'),
    coalesce(p_question->>'statement',''),
    coalesce(p_question->'options','[]'::jsonb),
    coalesce((p_question->>'marks')::numeric,4),
    coalesce((p_question->>'negativeMarks')::numeric,1),
    nullif(p_question->>'solution',''),
    nullif(p_question->>'imageUrl',''),
    auth.uid(),
    nullif(p_question->>'passage',''),
    nullif(p_question->>'passageGroup',''),
    nullif(p_question->>'matrixRows',''),
    coalesce((p_question->>'partialMarks')::numeric,0),
    coalesce(p_question->>'markingScheme','custom')
  ) on conflict (id) do update set
    subject=excluded.subject, chapter=excluded.chapter, topic=excluded.topic,
    difficulty=excluded.difficulty, question_type=excluded.question_type,
    statement=excluded.statement, options=excluded.options, marks=excluded.marks,
    negative_marks=excluded.negative_marks, solution=excluded.solution,
    image_url=excluded.image_url, passage=excluded.passage,
    passage_group=excluded.passage_group, matrix_rows=excluded.matrix_rows,
    partial_marks=excluded.partial_marks, marking_scheme=excluded.marking_scheme;

  insert into private.question_answers (question_id, correct_answer, updated_at)
  values (
    v_id,
    jsonb_strip_nulls(jsonb_build_object(
      'correctAnswer', p_question->'correctAnswer',
      'correctAnswers', p_question->'correctAnswers',
      'matrixAnswers', p_question->'matrixAnswers'
    ))::text,
    now()
  ) on conflict (question_id) do update set
    correct_answer=excluded.correct_answer, updated_at=now();

  return v_id;
end;
$$;

create or replace function public.get_admin_question_answers(p_question_ids uuid[])
returns table (question_id uuid, answer_data jsonb)
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can read question answers.'; end if;
  return query
    select qa.question_id, qa.correct_answer::jsonb
    from private.question_answers qa
    where qa.question_id = any(coalesce(p_question_ids, array[]::uuid[]));
end;
$$;

revoke all on function public.admin_save_question(jsonb) from public, anon;
revoke all on function public.get_admin_question_answers(uuid[]) from public, anon;
grant execute on function public.admin_save_question(jsonb) to authenticated;
grant execute on function public.get_admin_question_answers(uuid[]) to authenticated;

notify pgrst, 'reload schema';
