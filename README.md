# AG Project

A focused university study platform for BUC111 and ECO101. It gives learners complete BUC111 material, structured ECO101 notes, flashcards, quick quizzes, notes, bookmarks, progress tracking, a light/dark view, a GPA calculator, and a reusable Administrator content workspace.

## Run locally

```bash
npm install
npm run dev
```

Run the checks before publishing:

```bash
npm run check
```

## Shared university content

The Administrator workspace is opened from the lower sidebar and uses a verified administrator email. It supports:

- Subjects with descriptions, colours, archive state, and duplicate/reorder controls
- Chapters and ordered study sections, with separate Course content, Midterm, and Final groups inside one subject
- Long-form notes with summaries, key points, examples, and safe plain-text bodies
- Resources such as PDFs, slides, videos, and external links
- Flashcards, multiple-choice questions, answer explanations, glossary terms, and formulas
- Draft saving, JSON import/export, and publish status
- Local progress controls for a selected subject or the whole device, with a hard 100% cap
- Advanced subject-scoped Content Studio with bilingual blocks, tables, formulas, drawings, safe media links, custom schemas, and reusable tool definitions

Published content is stored in Supabase tables and exposed through the read-only `cms_public_subjects` view. The public app reads the shared subject documents and merges them with the built-in BUC111/ECO101 catalog, so every visitor receives the same approved subjects and notes across phones and laptops.

The browser uses a Supabase publishable key. The published-content function verifies administrator access with Supabase Auth and checks the verified email against the private database allowlist before accepting writes.

## Student data is local-only

The GPA plan, personal study notes, bookmarks, completed sections, flashcard reviews, and quiz attempts are saved automatically in the current browser's local storage. They are never included in `public/content.json`, sent to GitHub, or synced to another student's device. Students do not need an account or GitHub sign-in.

This is intentionally device-specific: clearing browser/site data or moving to another device removes that local copy. The shared university library is separate and remains repository-backed.

The Administrator dashboard can mark the selected subject or every subject as 100% complete on the current device for preview/demo purposes. It cannot make progress exceed 100%, and it cannot write progress to GitHub or to another device.

## Control panel access

1. In Supabase Auth, set the Site URL and allow the production site's root URL as an email redirect.
2. Add an approved email to `cms_admin_members` using an authorized database administrator account.
3. Open Control panel, request a sign-in link and open it in the same browser. Only verified, allowlisted accounts may access drafts or publish content.
4. Test any SMTP changes using a verified administrator address. Supabase's default mail service only sends to project team addresses.

The control panel provides subject editing, drafting, version history, and branding. Branding images uploaded through the panel are public.

## Deployment model

Netlify remains the website host and handles code deployments from GitHub. Supabase handles shared subject content. Student notes, GPA plans, bookmarks, completion, flashcard reviews, and quiz attempts remain local to each student's device. GitHub is the code/version repository and is not used as the live CMS database.

<!-- TASKPLANNER:ATTRIBUTION:START -->
This project uses [TaskPlanner](https://github.com/smekai/taskplanner) for task planning.
<!-- TASKPLANNER:ATTRIBUTION:END -->
## Editor integrations

### Microsoft 365 for the web

Word, PowerPoint, and Excel launch Microsoft’s actual browser editors. In the default deployment, the navigation opens Microsoft’s official new-file shortcuts directly. Users sign in and work in Microsoft 365, with files saved in OneDrive.

For direct Graph-backed creation, register a Web application in Microsoft Entra that supports the intended Microsoft 365 and personal accounts. Register ${callback} as the Web redirect URI and grant the delegated Microsoft Graph permission `Files.ReadWrite`. Set `MS_OFFICE_CLIENT_ID`, `MS_OFFICE_CLIENT_SECRET`, and an independent `MS_OFFICE_STATE_SECRET` of at least 32 characters for Netlify Functions, and set `VITE_MS_OFFICE_GRAPH=true` for the Netlify build after verifying the registration. The function uses OAuth authorization code with PKCE, creates a blank file in the user's OneDrive and opens the returned Microsoft file URL. Graph access tokens stay on the server and are discarded after creation.

Microsoft’s public Office viewer provides read-only embeds. Production inline editing through Microsoft 365 for the web is a separate WOPI integration for approved Cloud Storage Partner Program members.

### Canva

Canva provides official embeds for in-app previews and opens the editable design using a Canva edit URL. Canva embeds can expose public designs, so use sharing settings appropriate to the material. The Canva Button for inline editing was sunset outside China.

Canva Connect is enabled only when `CANVA_CLIENT_ID`, `CANVA_CLIENT_SECRET`, and `CANVA_SESSION_SECRET` are configured in Netlify. Register the exact redirect `https://ag-study-studioo.netlify.app/.netlify/functions/canva?action=callback` and enable `design:meta:read`, `design:content:read`, `design:content:write`, and `brandtemplate:content:read`. Canva's public integration process applies. Connect actions operate on a signed-in user's Canva account and some actions require eligible plans. Autofill sends numbered placeholders and never reads local documents or names.
