-- Complete the mentorship registration and admin-side result export workflow.
grant insert on public.mentorship_registrations to authenticated;
grant select on public.student_test_results to authenticated;

drop policy if exists "Admins read all test results" on public.student_test_results;
create policy "Admins read all test results" on public.student_test_results
  for select to authenticated using (public.is_admin());

-- Keep the full question as it appeared at submission time, so students can
-- review scheduled-test questions even after admins edit the live question bank.
do $migration$
declare
  v_definition text;
  v_old text := '''questionId'',v_question.id,''subject'',v_question.subject,''status''';
  v_new text := '''questionId'',v_question.id,''subject'',v_question.subject,''question'',(select to_jsonb(q2) from public.questions q2 where q2.id=v_question.id),''status''';
begin
  select pg_get_functiondef('public.submit_scheduled_test(uuid)'::regprocedure)
    into v_definition;
  if position(v_old in v_definition) > 0 then
    execute replace(v_definition, v_old, v_new);
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate the scheduled-test result review snapshot point.';
  end if;
end;
$migration$;

notify pgrst, 'reload schema';
