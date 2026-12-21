-- Allow authenticated students to use the existing RLS-protected exam tables.
-- RLS policies still restrict rows to the student's own attempts and open tests.
grant select, insert on public.attempts to authenticated;
grant select, insert, update on public.attempt_answers to authenticated;

notify pgrst, 'reload schema';
