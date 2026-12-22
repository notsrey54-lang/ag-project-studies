# AG Study Studio

[AG Study Studio](https://ag-study-studioo.netlify.app/) combines a published study library, learner workspaces, a GPA planner and a private editorial control panel. The current Supabase catalog controls which subjects appear.

## Shared university content

The Administrator workspace is opened from the lower sidebar and uses a verified administrator email. It supports:

- Subjects with descriptions, colours, archive state, and duplicate/reorder controls
- Chapters and ordered study sections, with separate Course content, Midterm, and Final groups inside one subject
- Long-form notes with summaries, key points, examples, and safe plain-text bodies
- Resources such as PDFs, slides, videos, and external links
- Flashcards, multiple-choice questions, answer explanations, glossary terms, and formulas
- Draft saving, JSON import/export, and publish status
- Progress controls for a selected subject or the active workspace, with a hard 100% cap
- Advanced subject-scoped Content Studio with bilingual blocks, tables, formulas, drawings, safe media links, custom schemas, and reusable tool definitions

Published content comes from the Supabase view `cms_public_subjects`. Archiving a course hides it from readers and preserves its records. The `course-material` function checks publication and the stored file's checksum before displaying BUC111.

## Student work

The Supabase Edge Function `study-data` handles notes, completion, flashcards, quiz history, GPA, theme and editor files. Supabase Postgres stores revisions and progress. Private Storage holds editor files. Concurrent edits use revision checks.

Guests use an encrypted device workspace. Clearing site data can permanently remove its decryption key. A verified learner can sign in by email and copy guest work into empty account slots. Earlier browser data stays intact. Previously saved work on another device can only be imported when that browser returns.

## Control panel access

1. In Supabase Auth, set the Site URL and allow the production site's root URL as an email redirect.
2. Add an approved email to `cms_admin_members` using an authorized database administrator account.
3. Open Control panel, request a sign-in link and open it in the same browser. Only verified, allowlisted accounts may access drafts or publish content.
4. Test any SMTP changes using a verified administrator address. Supabase's default mail service only sends to project team addresses.

The control panel provides subject editing, drafting, version history, and branding. Branding images uploaded through the panel are public.

## Deployment

GitHub holds the source. Netlify builds and serves `dist` as static files. Supabase handles Auth, Postgres, Storage and the Edge Functions. Only public Supabase configuration belongs in the frontend. See the [cutover and recovery notes](docs/migration/supabase-cutover.md).

The GitHub workflow runs the unit suite, builds the site, opens the editors in Chrome and verifies the published commit. Run `npm ci` and `npm run check` in a build environment to repeat the unit tests and build.

<!-- TASKPLANNER:ATTRIBUTION:START -->
This project uses [TaskPlanner](https://github.com/smekai/taskplanner) for task planning.
<!-- TASKPLANNER:ATTRIBUTION:END -->

## Embedded study editors

Select **Save workspace** to store the active file in private Supabase Storage. Each workspace keeps one active file per editor. The browser verifies the saved copy before reporting success.

- BetterOffice edits DOCX, PPTX and XLSX documents in the page. File processing runs in the browser.
- Earlier Tiptap documents and Univer workbooks reopen in their original editor.
- Excalidraw provides the design canvas, shape tools, text and images. Its fonts are served from this site.

The separate ONLYOFFICE integration requires an independently hosted Document Server. Its status is available through `studio-office?action=status`. The embedded editors work without this service.
