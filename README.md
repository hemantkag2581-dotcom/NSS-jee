# NSS JEE Cell — IIT Roorkee

A React + Vite website for JEE aspirants, maintained by NSS JEE Cell.

## Run locally on Windows

Requirements: Node.js 20.19+ or 22.12+.

```powershell
npm.cmd install
npm.cmd run dev
```

Open the Local URL Vite prints (usually <http://localhost:5173/>). Keep the terminal open while using the site; press **Ctrl+C** to stop it. After restarting the computer, run `npm.cmd run dev` again from the project folder. `npm.cmd` avoids PowerShell's script execution restriction on `npm.ps1`.

Create a production build with `npm.cmd run build`. Run the configured linter with `npm.cmd run lint`.

## Current features

- Website opens with separate Admin Login and Student Login choices.
- First admin is provisioned once by the Supabase project owner; signed-in admins can create additional admins and students.
- Responsive NSS JEE Cell landing page.
- JEE Main 2026 (5 April, Shift 1) and JEE Main 2025 practice examinations with instructions, question navigation, answer palette, review markers, countdown timer and score summary.
- Student Results corner with saved test attempts, positive/negative marks, question review, and best-score rank among students who attempted the same paper.
- Full-screen scheduled exam flow with question palette, timer, autosaved answers, mark-for-review, one attempt per student, common entry cutoff, and per-student exam duration.
- Admin workspace for authoring Physics, Chemistry and Mathematics questions, JEE question types, solutions, direct question-image upload, Excel/CSV bulk import, Excel/CSV exports, test management, scheduling and chapter resource links.
- Admins can update test timing, entry cutoff and question order while a test is live; active students pick up updates automatically.
- Student chapter-resource area with subject filter, fed from published admin links.
- Admin results dashboard with per-student and subject-wise marks, CSV/Excel export and browser print-to-PDF; test and answer-key CSV/Excel export.
- Student homepage kept simple: Gallery, About and Mentorship in that order. Test series, resources, initiatives, team and other tools open from the side menu.
- Admin can edit Gallery, About and Mentorship copy, open/close mentorship registration, and upload or manage gallery photos.
- Admin Results opens an exam list; selecting an exam shows students ranked by best score with search by name or NSS ID.
- NSS JEE Cell initiatives and Team introduction are available in the side menu; real member names and initiative details still need NSS-provided content.
- Admin question bank, answer keys, tests, exam attempts and chapter resources are stored in Supabase (see ordered migrations in `supabase/AUTH_SETUP.md`).
- Admin AI paper-import review flow using Gemini PDF extraction, editable questions, and cropped source diagrams (requires migration `0007_ai_pdf_import.sql`, deployed Edge Function and `GEMINI_API_KEY` secret).
- Supabase client and initial database schema for shared question/test data and student profiles.

## Remaining work from the NSS project brief

- Initiatives/team descriptions are general platform copy until NSS supplies approved details and member names. Admins can update the mentorship program details, eligibility, schedule and registration status.
- The Excel importer reads the first worksheet from `.xlsx`; legacy `.xls` files are not supported. Use the supplied CSV template for bulk questions.
- AI extraction can misread a scanned PDF; admins must verify question wording, diagrams, options and answer keys before publishing.
- Admins must review AI-imported questions, diagrams and answer keys before publishing; AI extraction is not guaranteed correct.
- Configure production hosting, backups, privacy notice/retention for student results and mentorship registrations, and operational monitoring for the deployment you intend to use.

## JEE Main 2026 paper

The 5 April 2026 Shift 1 paper is included in the site. Questions and diagrams are in `src/jee-main-2026-apr-5-shift-1.json` and `public/questions/jee-main-2026/`. Chemistry question 64 has missing structure diagrams in the supplied PDF and remains marked incomplete/disabled.

## Technology

React 19, Vite 8, JavaScript and CSS.

## GitHub Pages deployment

The GitHub Actions workflow deploys the eature/admin-students-paper-builder branch to https://hemantkag2581-dotcom.github.io/NSS-jee/. In repository settings, set Pages source to **GitHub Actions** and add repository variables VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY under **Settings → Secrets and variables → Actions → Variables**. These are the browser-safe Supabase URL and publishable key; never use a service-role key in the frontend.
