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

- Responsive NSS JEE Cell landing page.
- JEE Main 2026 (5 April, Shift 1) and JEE Main 2025 practice examinations with instructions, question navigation, answer palette, review markers, countdown timer and score summary.
- Admin workspace prototype for authoring Physics, Chemistry and Mathematics questions, MCQ/numerical question types, explanations, image URLs, CSV import/export, test metadata and chapter resource links.
- Supabase client and initial database schema for shared question/test data and student profiles.

## Important limitations

- Admin access is currently a prototype and is not yet a secure authentication/authorization system. Admin data currently uses browser storage; do not use it for real exams or enter real student personal data.
- Test drafts are not yet wired to publish exam sessions from the question bank. The demo exam uses bundled paper data.
- The Supabase integration needs project environment variables and backend wiring before login, sharing, or persistence works.
- Deployment configuration is not yet included. The GitHub repository is source code, not a live hosted website.

Production work still needed includes secure student/admin role enforcement, complete backend integration, published test delivery and results, deployment, monitoring, backups and privacy/security review.

## JEE Main 2026 paper

The 5 April 2026 Shift 1 paper is included in the site. Questions and diagrams are in `src/jee-main-2026-apr-5-shift-1.json` and `public/questions/jee-main-2026/`. Chemistry question 64 has missing structure diagrams in the supplied PDF and remains marked incomplete/disabled.

## Technology

React 19, Vite 8, JavaScript and CSS.
