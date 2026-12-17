# NSS JEE authentication setup

Apply the steps below to the Supabase project connected to this repository.

## 1. Frontend configuration

Set these values in the root `.env.local` file:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Never put the Supabase service-role key in a `VITE_*` variable, browser code, or GitHub.

## 2. Database migrations

For a fresh project, run these SQL files in order in Supabase SQL Editor:
1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_auth_student_ids.sql`
3. `supabase/migrations/0003_admin_student_accounts.sql`

If migrations 0001 and 0002 were already applied, run only 0003 now. It changes the format for newly created student IDs to `NSS2026001`, `NSS2026002`, etc. Existing IDs such as `NSS26-00001` remain valid.

## 3. Deploy Edge Functions

From the repository root, deploy both functions:

```sh
supabase functions deploy student-login
supabase functions deploy admin-create-student
```

The `student-login` function accepts student NSS IDs. The `admin-create-student` function requires a signed-in JWT and independently verifies that the caller has the admin role before creating an account.

Supabase provides the standard `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` Edge Function environment variables. The service-role key must remain server-side only.

## 4. Create or retain an administrator

1. Create/invite the admin account in Supabase Authentication.
2. Find its user UUID in Authentication > Users.
3. In SQL Editor, promote that exact user:

```sql
update public.profiles
set role = 'admin'
where id = '<AUTH_USER_UUID>';
```

Admin login continues to use the admin email and password.

## 5. Add students from Admin workspace

1. Sign in using the Admin tab.
2. Open Students > Add a student.
3. Enter the student's full name and set a password (at least 8 characters).
4. The database assigns a unique serial NSS ID automatically.
5. Share the ID and password manually with the student. The site does not email or display passwords after creation.

Student accounts use a private internal Auth email address only because Supabase Auth requires an email identifier internally. Students never need that address; they sign in with NSS ID and password, and no verification email is sent for admin-created accounts.

## Current scope

- Admin-created student accounts, serial IDs, student list, and NSS ID login are implemented in this branch.
- Question bank, test drafts, resources, and student exam delivery are still browser-local / prototype features. They must be connected to Supabase and tested before live use.
- JEE Advanced rendering, full marking/evaluation, attempt persistence, and published-paper delivery still require implementation.
