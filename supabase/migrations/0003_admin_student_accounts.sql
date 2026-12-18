-- New NSS student ID format for admin-created accounts.
-- Existing IDs remain valid; this changes only IDs assigned from now on.

create or replace function public.assign_student_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  next_code_number bigint;
  serial_text text;
begin
  if new.role = 'student' and new.student_code is null then
    next_code_number := nextval('public.student_code_seq');
    serial_text := case
      when next_code_number < 1000 then lpad(next_code_number::text, 3, '0')
      else next_code_number::text
    end;
    new.student_code := 'NSS' || to_char(current_date, 'YYYY') || serial_text;
  end if;
  return new;
end;
$$;
