-- NSS JEE authentication and student identity
-- Apply after 0001_initial_schema.sql in Supabase SQL Editor.

alter table public.profiles
  add column if not exists student_code text unique;
alter table public.profiles add column if not exists contact_email text;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $
begin
  insert into public.profiles (id, full_name, role, contact_email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'student', lower(new.email));
  return new;
end;
$;

create sequence if not exists public.student_code_seq start 1;

create or replace function public.assign_student_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'student' and new.student_code is null then
    new.student_code := 'NSS' || to_char(current_date, 'YY') || '-' || lpad(nextval('public.student_code_seq')::text, 5, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists assign_student_code_before_insert on public.profiles;
create trigger assign_student_code_before_insert
before insert on public.profiles
for each row execute procedure public.assign_student_code();

-- Backfill IDs for student profiles created before this migration.
update public.profiles
set student_code = 'NSS' || to_char(current_date, 'YY') || '-' || lpad(nextval('public.student_code_seq')::text, 5, '0')
where role = 'student' and student_code is null;\n\nupdate public.profiles p set contact_email = lower(u.email) from auth.users u where p.id = u.id and p.contact_email is null;

-- Prevent students from changing their own role, NSS ID, or login email.
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

-- New registrations are students only. Admin promotion is owner-only SQL:
-- update public.profiles set role = 'admin' where id = '<AUTH_USER_UUID>';
create policy "Students can update own basic profile"
on public.profiles for update to authenticated
using (id = auth.uid() and role = 'student')
with check (id = auth.uid() and role = 'student');

-- Admins can view the student roster via the existing Admin manage policy.
