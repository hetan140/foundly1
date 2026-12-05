# Architecture

## Request path

React → Supabase Auth/REST/Storage for ordinary account and listing actions. Postgres grants, constraints and row policies enforce authorization even for direct API calls. Only matching and external inference require the Deno Edge Function. An authenticated invocation can select only a listing owned by the caller. The trusted queue worker uses a backend service-role credential.

## Database map

| Structure | Responsibility |
|---|---|
| profiles, admins, suspensions | Display names, privileged roles and moderated accounts. Profile creation follows Auth signup. |
| listings | Ownership, item kind, category, subcategory, two colours, event date and uncertainty, area, report description, status and consent. A database-generated revision changes on each edit. |
| photos storage bucket | Private paths owner/listing/1.webp through 3.webp, MIME allowlist and size limits. Signed-in readers require access to the linked listing. |
| messages | Conversation membership derives from the listing and its two participants. Owner replies require an existing message from the recipient. |
| notifications, claims, reports | Private events, private ownership evidence and abuse review. SQL triggers create messages and claim notifications atomically. |
| jobs | One queue record per listing, revision-specific completion, expiring processing lease and scheduled retry time. |
| ai_cache | Versioned per-listing attributes and pgvector embeddings. A revision change invalidates old features. |
| ai_usage | Database-wide daily provider request reservations. |
| matches | Both directions of each pair. JSON payload holds contributions, unavailability reasons, original coverage, adjusted weights, score and ranking information. Only owners can read their recommendations. |

The normal board filters by open status, type, title, category, date and area. The dashboard lists the member's reports including recovered items. Lists are bounded at 100 rows. Each candidate search considers at most 64 recent metadata candidates, supplements those with compatible vector neighbours when available, and scores up to 12 candidates. Location is a ranking preference so reports from nearby landmarks with different names can remain eligible.

## Scoring

The base weights in supabase/functions/_shared/matching.ts are Flash 30, Gemini Embedding 30, SigLIP 15, MiniLM 10 and rules 15. Edit this configuration together and keep the total at 100. The category/date/colour weights and candidate windows are in config.ts. Unknown categories stay eligible. Dates are less restrictive for approximate reports. Colour accounts for primary/secondary values, common colour groups and unknowns.

For each valid component, adjusted weight = original weight + unavailable original weight / count of valid components. A valid zero contributes its weight and zero similarity. Missing or invalid results receive zero weight. Each call starts with the base configuration. Original coverage remains the sum of original valid weights. No valid signal produces a null score. The website always leaves identification to the user.

The UI presents uncertainty separately. Ranking discounts low coverage and weak corroboration. A notification requires sufficient score, coverage, rule agreement and a matching distinctive Flash attribute. This reduces duplicate credit for generic colour or shape shared by multiple models. These are heuristic thresholds. Field calibration requires labelled real-world pairs.

## Provider contracts

modelConfig.ts holds flags, dimensions, version tags, input types and prompts. providers.ts selects the adapter and standardizes comparisons. providers/google.ts calls generateContent or embedContent using the configured model ID. Flash requires a photo; validated fields are compared across listings. A suggested description remains editable before saving. Gemini Embedding 2 accepts combined text and the first available primary photo. It returns one 768-dimensional vector. Similarity uses cosine clipped to the unit interval. Hugging Face adapters accept a configured feature-extraction endpoint returning one vector or a one-row batch. MiniLM sends text, SigLIP sends a base64 image to a compatible endpoint. If your endpoint expects a different body, change that adapter. No Hugging Face endpoint has been verified for this build.

To add a provider, implement the extraction contract, register it for its capability, provide a model configuration and add tests for invalid inputs, dimensions and fallback. Secrets stay on the server. transport.ts enforces timeout, limited retry, failure cooldown and per-attempt quota reservation. Cooldowns are local to an Edge isolate. The daily cap is shared through Postgres.

## Model replacement

Change the model ID and set its version variable (for example GEMINI_EMBEDDING_VERSION). Increment the version when prompts or preprocessing change. Stop the queue worker while switching configurations. Apply a matching dimension index if using a new size. The neighbour RPC supports 384 and 768 dimensions. It filters on current revision, model, component and version before distance comparison. Extend it for other sizes before enabling them. Restart the function and worker. The trusted SQL function public.regenerate_listing(listing_uuid) invalidates that listing's old pairs and schedules fresh extraction. Reprocess open listings in batches. Avoid simultaneous deployments of incompatible model configurations.

## Operational boundaries

A saved report remains available when a photo upload or background request fails. Photo uploads and database writes are independent transactions. Leases and revision-checked pair writes protect against stale jobs. A database-backed per-feature lease and a second cache read serialize cold cache fills across workers. Interrupted fills expire after two minutes. Signed URLs remain usable until their short expiry. Privileged administrators control secret configuration and account moderation. Never put service-role credentials in browser storage or the Vite bundle.
