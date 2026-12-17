# NSS JEE authentication setup

Apply these steps once for the Supabase project connected to this repository.

## 1. Configure the frontend

Copy `.env.example` to `.env.local` and set:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Never put the Supabase service-role key in a `VITE_*` variable or browser code.

## 2. Apply database migrations

Run the SQL files in order in Supabase SQL Editor:
1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_auth_student_ids.sql`

The second migration creates student IDs such as `NSS26-00001` (year prefix changes automatically), stores a contact-email lookup, and prevents students from changing their role or student ID.

## 3. Deploy the Student ID login function

Install and sign in to the Supabase CLI, link the existing Supabase project, then run:

```sh
supabase functions deploy student-login
```

Set the Edge Function secrets through the Supabase project/CLI:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

The service-role key is server-only. Do not add it to frontend environment variables, source files, or GitHub.

## 4. Create the first Admin

1. Register the intended admin email through Supabase Auth (or invite it from the Supabase dashboard).
2. Verify the email if email confirmation is enabled.
3. Find the user's UUID in Supabase Authentication > Users.
4. Run this in SQL Editor, replacing the placeholder with that exact UUID:

```sql
update public.profiles
set role = 'admin'
where id = '<AUTH_USER_UUID>';
```

Admin login uses that authorized email and password. Public registration can only create Student accounts.

## 5. Student registration and login

Students register with name, email, and a password of at least 8 characters. If email confirmation is enabled, they verify their email and initially sign in with the registered email. The assigned NSS ID is shown in the signed-in navigation/profile; subsequent logins use that NSS ID and password.

## Current scope and remaining work

- Authentication UI and role checks are implemented.
- Student ID assignment and lookup are implemented in the migration/Edge Function.
- Admin question/test/resource data in the current Admin page is still browser-local storage, not yet synced to Supabase.
- Admin-created tests are not yet published to the student exam engine.
- JEE Advanced question rendering and its marking/evaluation engine still need implementation before Advanced papers can be taken as live exams.
- Configure SMTP/email templates, password reset, rate limits, and production domain/CORS settings before public launch.
