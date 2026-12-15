# NSS JEE Cell — IIT Roorkee

A React + Vite web application for JEE aspirants, maintained by NSS JEE Cell.

## Run locally

Requirements: Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

Create a production build with `npm run build`. Run the configured linter with `npm run lint`.

## Current features

- Responsive NSS JEE Cell landing page.
- JEE Main practice examination interface with instructions, question navigation, answer palette, review markers, countdown timer, automatic submission at zero, and score summary.
- Admin workspace entry from the main navigation.
- Question authoring for Physics, Chemistry and Mathematics; MCQ and numerical question types; difficulty, marking scheme, explanation and image URL fields.
- CSV question import and CSV question-bank export. Use the downloadable template for the expected headers.
- Test metadata drafts.
- Chapter resource links for Google Drive, Docs, PDFs and other URLs.

## Important prototype limitations

The current admin workspace uses browser `localStorage`. Its data is private to that browser profile and device. It is not shared with other administrators or students, and it is not a secure authentication or authorization system.

Test drafts are metadata only and are not yet wired to generate published exam sessions from the authored question bank. The current demo examination uses the bundled JEE Main 2025 paper data.

Production requirements still to implement:
- Backend API and shared database for questions, tests, resources, attempts and results.
- Secure admin/student authentication and role-based authorization.
- Server-side test scheduling, delivery, timing and submission.
- Persistent result history and PDF/Excel/CSV exports.
- Student-facing chapter-resource browser and mentorship registration workflow.
- Automated build, lint and browser-level test coverage.
- Deployment configuration, monitoring, backups and privacy/security review.

Do not use the prototype for real examinations or enter real student personal data until the production backend and access controls are implemented.

## Technology

- React 19
- Vite 8
- JavaScript
- CSS
