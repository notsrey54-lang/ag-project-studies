# Deployment and recovery

The GitHub repository supplies a Vite build to Netlify. Only files in `dist` are published. The build writes the exact Git commit to `studio-release.json`. Netlify Identity and Functions have no role in the app.

## Services

| Supabase component | Responsibility |
| --- | --- |
| Auth | Email code exchange using PKCE. Admin access also requires the private membership allowlist. |
| Postgres | Course catalog and publication history, roles, drafts, learner revisions, progress and import receipts. |
| Storage | Public CMS artwork, two preserved BUC111 sources, private learner files and private account import archives. |
| content-publish | Validates administrators before reading drafts, updating content or publishing. |
| study-data | Resolves the owner server side, enforces size, quota and revision checks, and verifies cloud file readback. |
| course-material | Serves the reviewed course source only when the course is published and the file matches its SHA-256. |
| studio-office | Optional adapter for a separately hosted ONLYOFFICE server. The in-page editors do not depend on it. |

## Checks before and after publishing

1. Record the current Git revision, Supabase migration history and deployed function versions. Compare counts and content fingerprints for CMS tables and verify Auth membership without exporting user credentials.
2. Match Storage objects to the source checksums. Retain both HTML sources for BUC111 because their bytes differ. Keep archived subjects out of the public catalog.
3. Apply additive migrations and deploy matching Edge Function sources. Use service credentials only inside the functions. Keep Storage private except published artwork.
4. Run the test suite and GitHub-hosted browser checks. The standard suite simulates browser records and sign-in. An explicit one-time integration run uses an isolated guest workspace on the live backend. Only the test workspace digest is logged.
5. Check the live commit, absence of Netlify backend routes, Supabase email provider configuration and unauthorized request denial. Verify editor save and reopen. Reconcile synthetic records separately from learner activity.

## Recovery and limits

- Revert the affected change in Git and redeploy the most recent static release compatible with the current schema. For an Edge Function regression, redeploy the previously verified source. Keep the additional tables and buckets in place.
- Preserve the failed payload and compare revisions before restoring. For an editor file, recover the previous object to a separate copy first. Verify its checksum and ownership before a new save. Never reset an existing account to an unverified import.
- The browser reads earlier local content when it returns. It retains the original and imports into an empty, encrypted guest workspace. Account imports require explicit selection and skip occupied entries. Old offline devices and private external backups cannot be inventoried through the project's Supabase account.
- A release test does not establish email delivery or prove that a user on another device has returned. Track these separately from database and file reconciliation.
