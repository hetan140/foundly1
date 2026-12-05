# Development checklist and actual test report
Current hosted status: The fresh Supabase backend is connected. Opt-in Gemini Embedding 2 is enabled there and passed text and image probes. Flash remains disabled. The checklist below records the original local build.

## Current browser verification

Two newly registered username accounts signed out and signed back in through the hosted Auth service. Each created a listing with a photo. Chromium loaded the private photos, retrieved the rule-only match between the two accounts, sent a message and ownership claim, accepted the claim, displayed notifications and submitted a moderation report. Test listings were hidden after verification.

Admin moderation was verified separately in Chromium with an isolated PostgreSQL database and a test HTTP transport. The live admin action remains unverified. Supabase accepted a real email signup and recorded sending its confirmation. Confirmation requires the recipient's click. The frontend built and 40 unit tests plus the database suite passed.

## Original build record (historical)

This is a local-first source release. Full-stack acceptance remains open. All AI flags default to false. No paid service was activated and no public site was deployed.

| Area | Implementation and evidence |
|---|---|
| Source and frontend | New Git project, pinned dependency lock, React/TypeScript/Vite and responsive CSS. A clean installation and production build succeeded. Vite served the entry document over loopback. |
| Browser | Chromium at 390 px and 1366 px exercised the signed-out account screen, sign-up and recovery navigation, theme switching and horizontal overflow. Authenticated pages still require browser acceptance against Supabase. |
| Matching and adapters | 39 automated Node tests passed. These include each of the 32 component availability masks, all unavailable, valid zeros, coverage, equal redistribution, invalid scores, restoration, date uncertainty, colour differences and identical generic items. Provider HTTP, credential, validation and recovery tests use controlled simulated responses. |
| PostgreSQL and pgvector | The real migration executed in PGlite (Postgres compiled to WebAssembly) with pgvector. The harness supplies test versions of Supabase roles, Auth identity and Storage metadata schemas. Data survived closing and reopening the database. The harness exercised three accounts, owner-only edits, messages and replies, claim review, private notifications, denied role escalation, report moderation, suspension, deletes, vector lookup with incompatible versions, cold-cache leases, duplicate pair writes and stale-result rejection. |
| Edge Function | Deno type checking passed. A real loopback HTTP request to the running Deno handler without a token returned 401. Authenticated Edge Runtime, PostgREST and Storage integration still need a running Supabase stack. |
| Product workflows | Source includes report creation, three photos, signed image reads, browse/filter/detail views, profile, dashboard, status changes, private messages, notifications, claims and moderation. The SQL tests cover persistence and authorization. The full browser workflows for uploads, deletion, account switching, admin actions and recovery email remain pending. |
| Gemini | Adapters, configuration, validation, probe, cache, quota and failure handling implemented. Official documentation checked for Flash and Gemini Embedding 2. No Google credential was available to this build. Neither model has passed a real request or an authenticated application test in this environment. Account-specific free quota, model access and actual response formats remain unverified. |
| Optional providers | SigLIP 2 and MiniLM contracts implemented and disabled. No suitable free endpoint or token verified. |
| Security | Row ownership, moderation checks, private tables, upload policies and backend-only credentials included. SQL authorization scenarios passed. Live Storage authorization, SMTP and a complete production security review remain pending. |
| Packaging | Portable source archive includes migrations, backend functions, frontend, tests, setup templates, lockfile, docs and future Vercel configuration. |

## External blockers

- The connected Supabase organization contains two active projects. After approval of the quoted zero cost, the actual creation attempt was rejected because the account had reached its two-active-free-project limit. Neither existing project was modified.
- Docker was unavailable in the build environment. PGlite tests and standalone Deno execution do not exercise Supabase Auth, PostgREST, Storage, gateway or Edge Runtime together.
- Google AI Studio credentials and project-specific quota were unavailable. Hosted email delivery and SMTP configuration were not verified.

## Acceptance checks still needed

1. Run the documented local stack and tests/edge-smoke.mjs. Confirm registration, verification, recovery and browser sessions with two separate accounts.
2. Exercise photo upload and signed reads, report editing, search, claims, messages and admin actions through both desktop and mobile browsers.
3. Verify each primary AI model separately using a non-sensitive image and a confirmed free-tier key. Enable only verified capabilities. Confirm that a real match stores the model, version and adjusted contributions. Recheck quota exhaustion and recovery with the local poller.
4. Calibrate ranking and alert thresholds against labelled lost/found pairs, especially mass-produced items with identical appearance. Current numerical thresholds are heuristics. Similarity and coverage do not establish ownership.
5. Before any hosted launch, verify authenticated storage access, redirect URLs, SMTP limits, upload moderation, queue scheduling, and operational monitoring.

## Practical limits

Only the first photo is analyzed. Item detail shows all uploaded photos. Reports are browsed in bounded result sets. The queue poller must be running for automatic retries after a browser closes. A daily call cap limits requests but cannot confirm an external account's billing plan.
