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
4. `supabase/migrations/0004_service_role_profiles.sql`
5. `supabase/migrations/0005_student_test_results.sql`
6. `supabase/migrations/0006_admin_content_builder.sql`
7. `supabase/migrations/0007_ai_pdf_import.sql`
8. `supabase/migrations/0008_scheduled_tests.sql`
9. `supabase/migrations/0009_scheduled_test_table_grants.sql`
10. `supabase/migrations/0010_entry_window_single_attempt.sql`
11. `supabase/migrations/0011_mentorship_and_admin_results.sql`
12. `supabase/migrations/0012_editable_site_content.sql`
13. `supabase/migrations/0013_admin_gallery_photo_management.sql`

If migrations 0001–0011 were already applied, run 0012–0013. Migration 0012 adds editable Gallery, About and Mentorship content plus public gallery images managed by authenticated admins. Migration 0013 lets admins remove gallery photos uploaded by any admin. Migration 0008 adds scheduled exam delivery and server-side scoring. Migration 0009 grants authenticated users the required exam-table privileges while RLS limits access to their own attempts. Migration 0010 adds a configurable entry cutoff, starts each student's timer when their single attempt begins, and lets admins edit a live test. Migration 0011 enables mentorship registration, admin result access, and saved question snapshots for result review.

## 3. Deploy Edge Functions

From the repository root, deploy the functions:

```sh
supabase functions deploy student-login
supabase functions deploy admin-create-student
supabase functions deploy admin-create-admin
supabase functions deploy ai-import-paper
```

The `student-login` function accepts student NSS IDs. Both account-creation functions verify the signed-in caller's admin role on the server before creating an account.

Supabase provides the standard `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` Edge Function environment variables. The service-role key must remain server-side only.

For AI paper import, save `GEMINI_API_KEY` in Supabase Dashboard → Edge Functions → Secrets. The optional `GEMINI_MODEL` secret overrides the model name used by the importer. Do not paste the API key into this repository, website, or chat. Gemini processes the PDF; uploaded copies are stored temporarily in a private bucket and removed after extraction. The AI output stays an editable draft until an admin reviews and saves it.

## 4. Create the first administrator (owner setup, once)

The website intentionally has no public admin sign-up. A project owner must provision the first admin once:

1. In Supabase Authentication > Users, create or invite the first admin using their email. For an immediately usable account, set a password and confirm the email in the dashboard.
2. In SQL Editor, look up and verify that exact account:

```sql
select id, email from auth.users where lower(email) = lower('first-admin@example.com');
```

3. Promote only the verified UUID from the query result:

```sql
update public.profiles
set role = 'admin'
where id = '<VERIFIED_AUTH_USER_UUID>';
```

The first admin can now choose **Admin Login** on the website. Admin login uses the provisioned email and password.

## 5. Add more admins and students from Admin workspace

An authorized admin can open **Admins** to create another admin with their name, email, and a password. The server verifies the caller's admin role before assigning the new account the admin role. The new admin signs in from **Admin Login**.

To add a student, open **Students**, enter their name and set a password (at least 8 characters). The database assigns a unique NSS ID automatically. Share the ID and password manually with the student; the site does not email or display passwords after account creation.

Student accounts use a private internal Auth email address only because Supabase Auth requires an email identifier internally. Students never need that address; they sign in with NSS ID and password, and no verification email is sent for admin-created accounts.

## Current scope

- First admin provisioning is owner-only through Supabase. Signed-in admins can create additional admin accounts and admin-created student accounts; students sign in with their NSS ID.
- Admin questions, test drafts, scheduled publishing, student exam delivery, response autosave and server-side scoring load from Supabase. A future start time publishes a test; the admin also chooses the last entry time, and each student gets the configured duration from their one attempt start.
- AI paper import requires the `GEMINI_API_KEY` Supabase Edge Function secret. Optionally set `GEMINI_MODEL`; the default model is configured in the function. Never put the AI key in a `VITE_*` variable or browser code.
- Existing localStorage drafts are not uploaded automatically. If this browser has local drafts, the admin workspace offers an **Import this browser’s saved content** action.
- The Results corner shows a student's own past attempts and a rank based on each student's best score for that paper. It shows aggregate rank only, not other students' names or results.
- Scheduled-test delivery is separate from the static JEE Main practice papers. Students may start once between the scheduled start and the admin-selected entry cutoff; each gets the configured duration from their first start. Admins can edit a live test. The scheduled exam supports single choice, multiple choice, numerical and matrix-match responses; check each question and answer key before publishing.
