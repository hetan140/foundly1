# Foundly V2

Foundly is a private community lost-and-found board. Members can post photos, search reports, compare possible matches, contact each other and privately describe proof of ownership. A candidate score measures similarity. The final decision belongs to the people arranging the return.

Start with **DEVELOPMENT_STATUS.md** for the exact verification boundary. This checkout starts with an empty database. AI is optional.

## Run on Windows

Install Node.js 24 LTS, Docker Desktop with its Linux engine running, Git and VS Code. Extract the ZIP, open the inner **Foundly** folder in VS Code and choose **Terminal → New Terminal**. Run these PowerShell commands from the folder containing package.json.

~~~powershell
npm ci
Copy-Item .env.example .env.local
Copy-Item supabase/.env.example supabase/.env
npx supabase start
npx supabase status
~~~

The local Supabase CLI starts PostgreSQL, Auth, REST, Storage, Edge Runtime, Studio and a development email inbox. First startup downloads container images. The migration in supabase/migrations applies to a new local stack. If you already have a local stack for this checkout, apply pending migrations with `npx supabase migration up --local`. Reserve `npx supabase db reset --local` for a disposable database because it erases local data.

In **.env.local**, enter the API URL and public anon JWT or publishable key printed by the CLI. Keep privileged keys out of this file. In one terminal run the functions, and in a second start the frontend.

~~~powershell
npx supabase functions serve --env-file supabase/.env
~~~

~~~powershell
npm run dev
~~~

Open **http://localhost:5173**. Create two separate test accounts in different browser profiles. Open the local mail viewer at the URL printed by Supabase (port 54324 in the supplied config) and follow each confirmation link. Local messages stay in that inbox. The same inbox receives password-reset links. Set the Site URL and allowed redirects if Vite uses a different port.

Report a lost item with the first account, then a similar found item with the second. Use matching categories, dates and colours. Open **My listings → item → Refresh matches**. Processing runs in the background, so refresh again after a few seconds. In rule-only mode, an exact match shows 100% similarity, 15% original coverage and high uncertainty. Open a suggested listing to send a message or submit a private claim. Review received claims under **Claims**. Mark the listing recovered after a successful handover.

### Resume interrupted work

The reporting screen requests matching automatically. To process jobs after a closed tab or interrupted function, create a private root file called **.env.worker** with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from your local CLI status. Run this in a third terminal:

~~~powershell
node --env-file=.env.worker scripts/process-queue.mjs
~~~

The worker is a queue poller, not an inference server. It runs on your machine and can be stopped with Ctrl+C. A five-minute lease makes interrupted jobs eligible again. Transient AI failures retain the rule result and schedule a later attempt. The worker reads backend credentials only. To stop the local platform with data retained, run `npx supabase stop`.

## Verify the installation

~~~powershell
npm test
npm run test:db
npm run build
node --env-file=.env.local --env-file=.env.worker tests/edge-smoke.mjs
~~~

The last command requires the local Supabase stack, served functions and all AI flags off. It creates disposable accounts, checks authenticated database operations, uploads and retrieves a private photo, processes a match, sends a message and checks notifications. It uses admin-confirmed test accounts. Test verification and recovery mail separately in the local inbox. Never point the smoke test at a production project.

## Turn on Gemini after testing

Gemini Embedding uses GOOGLE_API_KEY. Flash uses the independent GEMINI_FLASH_API_KEY, which can hold the same Google credential if you choose to enable it. Use a Google AI Studio project on the free tier with billing disabled. Project quota, region and available models can vary. The template selects **gemini-3.6-flash** and **gemini-embedding-2**. Google documents free-tier input for Embedding 2, including images. Free-tier inputs may be used for product improvement. Foundly asks for consent and skips external analysis for listings without it.

1. Set GOOGLE_API_KEY in **supabase/.env** only. Keep the enabled flags false.
2. Pick an ordinary object photo with no people, IDs or personal details. The probe uses one Flash request and three embedding requests, plus model metadata lookups. It temporarily enables the models inside the probe process.
3. Run the probe. It checks model metadata, structured image attributes and dimensions for image, text and mixed inputs.

~~~powershell
npm run verify:google -- "C:\photos\backpack.webp"
~~~

4. If the probe passes and your project is confirmed free, set GEMINI_FLASH_ENABLED and GEMINI_EMBEDDING_ENABLED to true in supabase/.env. Restart the function server. Create two consenting listings and inspect the available components in their match detail. Leave each failing model disabled.
5. AI_DAILY_LIMIT caps application provider attempts across the database. The verification probe is separate. The limit is a count, not a billing guarantee. The app does not provision paid services.

SigLIP 2 and MiniLM remain disabled by default. Configure an independently verified free HTTPS inference endpoint implementing the documented adapter contract before enabling either. No optional endpoint is assumed. No autocorrect or synonym model is used.

Google references: [Flash model](https://ai.google.dev/gemini-api/docs/models/gemini-3.6-flash), [embeddings](https://ai.google.dev/gemini-api/docs/embeddings), [pricing](https://ai.google.dev/gemini-api/docs/pricing), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).

## Administration

Create a normal account first. In the trusted local Studio SQL editor, assign its UUID to the admins table. Replace the example value:

~~~sql
insert into public.admins(id) values ('YOUR-CONFIRMED-ACCOUNT-UUID'::uuid);
~~~

Refresh the session to see Moderation. Admins can review reports, hide listings and suspend reported accounts. Suspended users lose posting, claiming and messaging privileges. Report evidence and private messages are protected by database policies. Marking a claim accepted and marking an item recovered are separate user actions.

## Configuration and architecture

See **docs/ARCHITECTURE.md** for the database map, rule scoring, provider contracts, weight redistribution, model replacement and privacy boundaries. See **DEVELOPMENT_STATUS.md** for test results, limitations and remaining live checks.

## Troubleshooting

- **Setup required** — confirm .env.local is beside package.json, the names start with VITE_SUPABASE_, and restart Vite.
- **No verification email locally** — open the local inbox printed by `npx supabase status`. Hosted delivery requires separate SMTP, sender-domain and quota checks.
- **No suggestions** — use two accounts with opposite, open reports. Inspect dates and categories, run the queue poller, then refresh. Generic matches deliberately do not notify.
- **401 from the Edge gateway** — use a valid signed-in session. For newer signing-key deployments, configure gateway JWT verification to suit the project's signing keys. The function independently calls Auth to verify the user and checks ownership.
- **Upload failed** — choose up to three JPG, PNG or WebP files of at most 3 MB. The browser decodes and re-encodes accepted images. You can edit the saved listing to add remaining photos.
- **AI unavailable** — inspect component reasons, consent, credentials, model ID, verified quota and daily cap. Stored matches show coverage separately. A changed model version needs new cached features.
- **CLI cannot start** — check Docker Desktop is running and ports 54321–54324 are available. Avoid resetting unrelated projects.

## Future hosted deployment

Use a fresh Supabase project after checking the account's free allowance. Link this folder only to the intended project, review the migration, then run `npx supabase db push` and `npx supabase functions deploy match`. Set provider settings using Supabase's backend secret manager. Configure SMTP, Auth Site URL and allowed redirects. Re-run ownership, storage, moderation and authenticated flow tests before public access. The poller needs a trusted process or an equivalent private scheduler.

For Vercel, import the source folder, choose Vite, use `npm run build` and output directory `dist`. Supply only VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the frontend. The included vercel.json provides SPA fallback. No public deployment was performed.

To repeat the desktop and mobile account-screen checks with a local Chromium install, run `npx playwright-core install chromium` and `npm run test:browser`. Alternatively set CHROMIUM_PATH to an existing Chromium executable. The browser suite starts and stops its own Vite server.

## Username accounts and hosted development
Choose **Register username** to register without providing an email. Usernames are case-insensitive, 3–24 characters, starting with a letter. Use **Username sign in** to return. Keep the password because these accounts have no email recovery. Supabase Auth owns the password and session. The registration function constructs an internal non-deliverable address and can only confirm accounts in that reserved namespace.

For the connected hosted backend, copy `hosted.env.example` to `.env.local`, run `npm ci` and `npm run dev`. This template contains the public client key. For local Docker development, use the ordinary .env.example and the local legacy anon JWT. When setting up another hosted project, apply both migrations and deploy username-register with gateway JWT verification enabled. Deploy match according to its own authentication settings.

The optional CLIP adapter accepts base64 images and validates 512-dimensional vectors from a compatible feature extraction endpoint. With a configured CLIP key and compatible endpoint it can replace SigLIP in the existing 15% image slot. SigLIP has priority if both keys are present. Flash, SigLIP 2 and MiniLM have adapters registered in the matching engine and remain disabled until verified.

Optional model secrets are GEMINI_FLASH_API_KEY, SIGLIP_API_KEY, CLIP_API_KEY and MINILM_API_KEY. All are blank in the template. The Google embedding key stays separate. A blank model switch follows key presence; false forces it off. Missing credentials or unusable results invoke equal weight redistribution. Hosted Hugging Face adapters also require a compatible endpoint URL.

With a disposable local Supabase stack, the legacy public anon JWT in .env.local, Vite and Chromium installed, run `node --env-file=.env.local tests/signed-in-browser.mjs` to repeat the two-member flows. This suite creates fixture accounts and reports in that local stack.
