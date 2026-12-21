# AG Study Studio: safe Supabase migration readiness

Status: additive recovery staging provisioned; production frontend cutover blocked. No source deletion, application data changes, production frontend deploy, or student record migration was performed.
Live site: https://ag-study-studioo.netlify.app
Supabase target already referenced by the app: czcwbgnawflmsccrbfkj
Baseline commit: 49c27e13d6a62ff10d84273e039cd97d74e2d598

## Verified source inventory

| Data or workflow | Current source | Required destination / action |
| --- | --- | --- |
| Published subjects, content, chapters, resources, questions, tools, revisions | Existing Supabase CMS and public view | Retain; reconcile counts, keys, documents, revisions and references |
| BUC111/ECO101 base catalog and legacy HTML | src/data/courses.js, public/buc111-legacy.html, public/content.json fallback | Import versioned canonical catalog and legacy study content, preserving IDs; retain static editor assets only |
| Administrator identity and allowed users | Supabase Auth and cms_admin_members | Retain existing verified allowlist, audit RLS and sign-in |
| Admin drafts, versions, branding, presence | CMS Edge Function, database and storage; a separate browser draft cache | Preserve versions, checksums and object keys; capture unsaved local drafts with verified admin |
| Progress, notes, bookmarks, flashcards, quiz attempts | localStorage ag-project-study-profile | Owner-scoped Supabase records; preserve original raw imports and resolve conflicts |
| GPA plan | localStorage ag-study-gpa-plan-v1 | Owner-scoped DB |
| Theme preference | localStorage ag-project-theme | Per-user settings |
| Four editor workspaces | IndexedDB ag-study-studio-editors / workspaces | Private Storage snapshots; preserve HTML, binary presentation, sheet JSON, and canvas files |
| Optional legacy sync | Netlify auth and study-data functions, encrypted cookie, secret GitHub Gist | Supabase Auth; authenticated legacy import, only after proving ownership and obtaining source inventory |
| Office integration | Existing studio-office Edge Function and private bucket | Retain and verify; preserve editor integration |
| Hosting | Netlify GitHub main build | Static frontend and generated editor assets only after all gates pass |

The current application does not enumerate anonymous learners or their devices. A server cannot extract localStorage or IndexedDB from browsers that are offline or never return. Old optional sync Gists are individually scoped and require authorized legacy user access. This is not Netlify Identity in the current source: it is legacy GitHub OAuth. Already-published CMS content and Admin Auth already use Supabase.

## What is staged in this branch

- A non-invoked capture and content-addressed backup helper that reads only known learner data keys and editor snapshots. It excludes credentials, does not erase sources, and treats unsupported data as blocked.
- Unit tests covering exact raw text, binary editor payload, failed reads, idempotent archive and corrupted readback.
- A private archive bucket and RLS-enabled receipt table were provisioned using the versioned migration 20261221174231. The staging area is empty and has no browser grants or upload policies. The next-phase client policies remain a separate unapplied draft.
- Supabase inventory recovered after initial timeouts. Before/after count and row-fingerprint checks matched for all 15 audited CMS tables; authenticated users and original storage object counts were unchanged. This does not verify object bytes or inaccessible browser data.
- No changes to existing frontend behavior, editor engines, Netlify functions, or original tables. New staging schema only.

## Cutover sequence

1. Database health and initial read-only inventory succeeded. Complete the remaining inventories; record source row counts and checksums by entity, DB constraints, public views, all functions/storage/buckets, current Auth configuration, admin memberships, and current site release. Verify available backup/restore and storage quotas.
2. Preserve point-in-time database export, object bytes and SHA-256 inventory, and Git main release. Verify restore into isolated target before write changes; protect private exports.
3. Apply additive, versioned migrations and owner-scoped RLS after testing current policy combinations. No service role in browser, no self-assigned admin roles. Keep existing verified admin checks.
4. Seed static course catalog preserving IDs and references; verify equal canonical content and legacy material. Preserve all publication history and storage keys.
5. Build student Auth persistence and data adapters with safe user mapping. Existing device data must be explicitly claimed by its legitimate user after authorization; do not assign it to an unrelated account or silently overwrite another device. If anonymous Auth is considered, audit every authenticated policy and plan identity linking first.
6. Integrate the capture/readback helper with a private upload transport and version-aware importer. Import local records only when the original browser returns. Preserve raw snapshots until the resulting application data and all file bytes are independently verified. Never read or import admin drafts under a student identity. Add compare-and-swap or revision histories for concurrent writes.
7. Inventory and import optional legacy Gists without collecting OAuth tokens in the database or browser. Keep the Netlify functions available during a bounded transition until authorized legacy users reconcile. Verify all existing login paths, auth redirects, email delivery, session refresh and revocation.
8. Preserve the editor engines and their buffer types. Test create, image/table/formula/slide/canvas edit, save, reopen on another device, conflict, failed upload, access denied, and admin draft restore. Test all existing tools, public subjects, GPA, progress and admin publishing. Compare persisted artifacts byte-for-byte where possible and semantically where formats are normalized.
9. Run GitHub CI and a remote deploy preview, test real Auth/RLS with two separate accounts, confirm cross-user requests fail, compare source/destination counts and digests. Establish known scope of inaccessible or non-returning browser data. Without a complete source inventory, do not certify zero loss.
10. Only after all required gates: publish frontend from main, verify Netlify release commit and Supabase logs, remove Netlify functions/legacy fallback from the deployed app, retain source archives and rollback route for the agreed retention window. Never disable old auth or imports before reconciliation.

## Acceptance gates

- Existing Supabase table inventory: retrieved. Full source inventory and recoverable backups: pending.
- Every published entity and object reconciled: pending.
- Every discoverable identity mapped and validated: pending.
- Every browser import acknowledged and re-opened: pending; unknown population.
- Zero unauthorized reads/writes, admin privilege checks and signed-in user isolation: pending.
- All 4 editor round trips and current tools pass: pending.
- Netlify static-only production build and monitored deployment: pending.

## Rollback

Keep production main at baseline until acceptance. For any later failed cutover, stop new writes, preserve newly created Supabase records and deltas, restore previous frontend release without destructive DB rollback, and recover unmigrated copies. Investigate and reconcile both sides before resuming.
