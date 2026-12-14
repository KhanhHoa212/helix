# HELIX: Azure App Service + Supabase (no Docker/OCR)

## Scope and safety

One Linux App Service hosts the built React app, `/api`, `/hubs/notifications` and existing workers. PostgreSQL stays on Supabase; private files stay on R2. Native DOCX import remains available. PDF attachments/materials are unaffected, but PDF-to-online-exercise conversion is unavailable when OCR is disabled.

The packaging script **does not deploy, log into Azure, start the API, seed, migrate, send email or contact the database**. It only installs build dependencies, runs checks and creates a temporary publish directory/ZIP. No production secret belongs in Git, a frontend variable, a ZIP or an image.

Do not point an unreviewed first deployment at a live school database. API startup starts workers by default: email delivery, queued imports, attendance finalization and file reconciliation may run without a browser request. A local API sharing that database may process the same queues. Use a separate environment for development; agree the cutover with the team and back up the existing database before schema changes.

## 1. Build the package

Requirements: .NET 10 SDK, Node compatible with `frontend/package.json`, npm, Git and PowerShell. Run from the repository root:

```powershell
.\scripts\publish-azure.ps1

# Optional public OAuth Client ID, never the Google Client Secret:
.\scripts\publish-azure.ps1 -GoogleClientId "<client-id>.apps.googleusercontent.com"
```

The script:

1. Copies frontend build inputs into a new OS-temporary workspace, excluding `.env*`, dependencies and old artifacts. A running Vite server does not need to be stopped.
2. Runs `npm ci`, TypeScript, ESLint, the security regression suite, the runtime dependency audit (`npm audit --omit=dev`) and production build there. `HELIX_DEPLOY_BUILD=1` disables Vite's local dotenv loading. Only the explicit public Google Client ID and Vietnamese UI flag are passed through; inherited `VITE_*` values are temporarily removed and restored afterwards. The i18n regression suite also runs before the production build.
3. Runs Release backend unit tests. Tests use mocks, not the Supabase database.
4. Publishes `Helix.API` for `linux-x64`, framework-dependent, without a native apphost.
5. Copies the fresh frontend build into published `wwwroot`; rejects known local/source/credential files; excludes Development settings from publish.
6. Adds a nonpublic provenance manifest and creates the ZIP with `Helix.API.dll` at its root, printing its path/SHA256.

No Google Client ID means Google sign-in is disabled in that build; adding an App Service environment variable afterwards cannot change compiled React. Rebuild to enable/change it. Backend `Google__ClientId` must match, and Google Console must allow the real HTTPS frontend origin. HELIX uses ID-token verification, not an invented `/signin-google` redirect.

Vietnamese is an explicit build-time opt-in. For a local release package, use
`-EnableVietnameseUi 'true'`; the default is `'false'`. The packaging manifest records
`vietnameseUiEnabled`. An App Service runtime variable cannot change the compiled
UI flag; rebuild the frontend package. The public environment regression test
`./scripts/tests/public-frontend-environment.test.ps1` verifies on/off/default and
rejects invalid values without admitting other inherited frontend variables.

`-SkipChecks` explicitly skips TypeScript/lint/security/audit/unit gates, not install/build/publish. Use only after running the same gates independently; it is recorded in the manifest. `-RuntimeIdentifier win-x64` is available for isolated Windows smoke tests, **not** for the Linux deployment. CI uses `-OutputDirectory` with a new directory outside the repository; existing directories are rejected, never overwritten.

Commit/review before a production release and rebuild: the manifest records HEAD and whether uncommitted changes were included. Packaging does not commit or push. Never deploy a different/stale ZIP just because a newer local build failed. Keep the previous approved ZIP outside the web root for code rollback.

## 2. Create/configure App Service (operator)

- Publish: **Code**; OS: **Linux**; runtime: **.NET 10 LTS**; initial instance count: **1**.
- A paid plan supporting Always On, such as B1 for a small demo; confirm actual subscription/region pricing and configure Budget alerts. This is not a load-capacity guarantee.
- Prefer a region close to the existing Supabase project. Do not create Azure SQL/PostgreSQL just for this deployment.
- HTTPS Only on; minimum TLS 1.2 or higher; Always On on. Verify SignalR/WebSockets (Linux may not show the same switch as Windows).
- Startup command: `dotnet Helix.API.dll`.
- Do not enable App Service Easy Auth as a mandatory login layer: the application retains its own JWT/refresh/roles.
- Do not set container-specific `WEBSITES_PORT`, or rely on local `launchSettings.json`.

Use the **actual Default domain** from Overview, including any generated suffix, for `<app-origin>` below. Custom domain/TLS can be added after the default domain passes smoke tests.

## 3. App Settings / Key Vault references (operator)

Configure through the portal, preferably Key Vault references for secrets. Do not send credentials in chat or paste them into shell history. Names use double underscores for .NET nested settings. Table values in angle brackets are instructions, not runnable defaults.

| Key | Value / purpose |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT`, `DOTNET_ENVIRONMENT` | Both `Production` |
| `ConnectionStrings__DefaultConnection` | Supabase **Npgsql key/value** string, not a PostgreSQL URI |
| `Jwt__Secret` | A new, securely generated secret of at least 32 bytes; never a development/default password |
| `Jwt__Issuer`, `Jwt__Audience` | `Helix.API`, `Helix.Client`, unless deliberately configured otherwise |
| `Jwt__ExpiryInMinutes` | Required outside Development: whole number 1-60 (15 recommended). The app refuses to start with a missing or invalid value |
| `FrontendBaseUrl` | `<app-origin>`, e.g. `https://<actual-hostname>`; no path/query/fragment |
| `Cors__AllowedOrigins__0` | Same public HTTPS origin, **no trailing slash**; add further exact HTTPS origins only if needed |
| `AllowedHosts` | Actual default/custom hostnames separated by semicolons, **without** scheme/path; include the default hostname for health probes |
| `ForwardedHeaders__UseAzureAppServiceDefaults` | `true` only for direct App Service hosting, described below |
| `Frontend__Enabled` | `true` (also the non-Development default) |
| `BackgroundJobs__Enabled` | `true` for normal operation. `false` only for an intentional isolated/staging host; this logs a warning and stops queue processing, including outbox email delivery (activation/reset links) and `RefreshTokenCleanupWorker` (refresh-token rows then accumulate) |
| `Smtp__Host`, `Smtp__Username`, `Smtp__Password` | Required whenever background jobs run outside Development: the app refuses to start without them, because activation and password-reset links only arrive by email. Send one real activation/reset email before go-live. The outbox worker logs a warning for emails undelivered after 15 minutes and an error for emails given up; alert on both. Sign-in quotas log `Rate limit … rejected … with 429` (path and policy only) — watch it after go-live to tune `RateLimiting__*` |
| `RateLimiting__Auth__PermitLimit` | Optional. Default `60` password/Google sign-in requests per 60 seconds **per client IP**, sized for a class signing in together behind one school/NAT address (per-account lockout still stops guessing one account). Raise it if a larger group signs in at once; watch 429 responses after go-live. `RateLimiting__AuthRecovery__PermitLimit` (default `10`) covers forgot/reset/setup-password; refresh/logout use a separate per-IP quota (`RateLimiting__AuthSession__PermitLimit`, default 300 per 60 seconds, sized for a school NAT where every tab refreshes about every 10 minutes; never keyed on the unauthenticated cookie). Requires correct forwarded-header trust below, otherwise all users share the proxy IP. |
| `Gemini__ApiKey` | Required for the class creation assistant, question catalog AI, placement feedback and AI practice; absent means those features answer "not enabled" and nothing else breaks. Use a Key Vault reference, never `VITE_*`. A **free** key lets Google use submitted content to improve its products: use a key with billing enabled for real school data |
| `Gemini__Model`, `Gemini__FallbackModels` | Optional. Default model `gemini-2.5-flash`; fallbacks are comma-separated |
| `Assistant__Model`, `Assistant__FallbackModels` | Optional model for the class assistant; empty uses the two `Gemini__*` values. The assistant never uses `Gemini__FastModel` (speaking practice) |
| `Assistant__ThinkingBudget` | Optional, default `0` (thinking off; only sent to `gemini-2.5-flash` models) |
| `Assistant__RetentionDays` | Optional, default `365`: days a conversation's content is kept before `AssistantConversationRetentionWorker` deletes it |
| `AuditArchive__Enabled` | Optional, default `true`. With `BackgroundJobs__Enabled`, `AuditLogArchiveWorker` runs once a day and moves whole Vietnam-time months of `audit_logs` older than the hot window into a verified zip in the R2 bucket (`uploads/audit-archives/`), then deletes them from PostgreSQL. `false` is the kill switch |
| `AuditArchive__HotDays` | Optional, default `90` (values below `30` are raised to `30`): days audit rows stay in PostgreSQL; the database keeps 90 to ~120 days |
| `Assistant__TimeoutSeconds` | Optional, default `60` (10-60 for the Function Calling agent, 5-60 for the interpreter fallback): one budget shared by every model call and tool step of one chat turn |
| `Assistant__AttemptTimeoutSeconds` | Optional, default `30` (5-60): most time one Gemini call of the agent may take. A call that runs past it before the draft changed is cut and the next model in `Assistant__Model` + `Assistant__FallbackModels` gets the rest of the turn budget; a turn that ends this way answers "the AI is busy or responding slowly" (`ASSISTANT_AI_TIMEOUT`) |
| `Assistant__MaxToolHops` | Optional, default `6` (2-8): most model calls (tool rounds plus the final answer) in one chat turn of the agent |
| `RateLimiting__AiAssistant__PermitLimit`, `RateLimiting__AiAssistant__DailyLimit` | Optional, defaults `10` per minute and `200` per day **per user**, counted in memory (one instance). Only the message endpoints (`POST /api/class-assistant/messages` and `.../messages/stream`) are limited |
| `Maintenance__Enabled` | Optional, default `false`. `true` puts the site into maintenance: every page answers 503 with the maintenance page, `/api` and `/hubs` answer 503 with code `MAINTENANCE`, and `/health/*` stays open. Changing it restarts the app. See "Maintenance window" in section 6 |
| `Maintenance__Message` | Optional plain-text line shown on the maintenance page (at most 500 characters). Overrides the message planned on `/admin/maintenance` |
| `Maintenance__EndsAt` | Optional expected end, ISO-8601 with an offset, e.g. `2026-12-20T10:00:00+07:00` (no offset means UTC). Shown in Vietnam time and used for `Retry-After`. An invalid value is ignored with a startup warning. Overrides the end time planned on `/admin/maintenance` |
| `LocalOcr__Enabled` | `false` |
| `R2__AccessKeyId`, `R2__SecretAccessKey` | Scoped private-bucket credentials |
| `R2__Endpoint`, `R2__BucketName` | The intended environment's endpoint and bucket; leave `R2__PublicUrl` unset unless deliberately used |
| `Smtp__Host`, `Smtp__Port` | Provider's authenticated SMTP endpoint, commonly port 587 |
| `Smtp__Username`, `Smtp__Password` | SMTP credentials |
| `Smtp__FromEmail`, `Smtp__FromName` | A sender on a domain you own and have verified with the provider (SPF/DKIM/DMARC). Never `@helix.local`: that placeholder is not deliverable, and the app only falls back to `Smtp__Username` when it is an email address |
| `Smtp__EnableSsl` | `true`; verify the provider's required TLS behavior |
| `Google__ClientId` | Optional; match the public ID used to build React |
| `SCM_DO_BUILD_DURING_DEPLOYMENT` | `false`: ZIP is already built |

Production/Staging no longer read local `.env`, regardless of whether the environment is selected by DOTNET, ASPNETCORE or CLI. Startup rejects missing/malformed DB settings, non-TLS DB configurations and missing/insecure frontend/CORS origins, without logging secret values. JWT/R2 retain their existing validation. SMTP is required at boot whenever `BackgroundJobs__Enabled` is true (the default): startup fails without `Smtp__Host`, `Smtp__Username` and `Smtp__Password`. Booting is not proof of delivery — send one real activation/reset email before go-live.

### Supabase connection

Use Connect in the Supabase dashboard. A persistent backend can use Direct if the Azure network reaches its IP version; otherwise use **Session pooler, port 5432**. Copy its actual host/username; don't construct a pooler host or reuse a direct-connection username blindly. Transaction pooling is a separate mode, not the automatic choice for App Service.

Configure TLS with certificate/hostname verification (`SSL Mode=VerifyFull`) and a valid root trust store. Runtime accepts encrypted `Require` for compatibility, but it does not provide the same server verification. Do not disable TLS or add `Trust Server Certificate=true` to hide errors. Size Npgsql pools against Supabase limits, including API instances, workers, developer tools and migration sessions; don't blindly multiply the default pool by instance count. Review network restrictions and Free-plan pause/backup limitations.

### Forwarded headers

`ForwardedHeaders__UseAzureAppServiceDefaults=true` explicitly trusts only the documented App Service private proxy address ranges (IPv4 and IPv4-mapped IPv6), preserving loopback defaults and a one-hop forward limit. Public peers cannot supply trusted forwarded headers. This is **not** an automatic setting for every production deployment.

For a different topology (Front Door, Application Gateway, extra proxy), review its actual chain, exact proxies/CIDRs and hop count separately before deployment. Configured `KnownNetworks`/`KnownProxies` are still supported; malformed or wildcard trust entries now fail rather than being silently ignored. Do not set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` to bypass bounded trust. Verify HTTPS detection/client IP on the real platform, not just unit mocks.

## 4. Schema and initial data (operator)

Production does **not** run EF migrations or Development seeding at API startup. Packaging does not run them either.

- Back up and confirm the target database/project and revision first.
- Compare the current migration history with the release; if already applied, don't reset/recreate/reseed it.
- If pending, review and apply an EF migration script/bundle in a separately authorized maintenance step. Keep EF migrations as the single schema history; don't introduce a competing Supabase migration tool.
- The release with the class creation assistant needs migration `AddClassAssistant` (two new tables, indexes and check constraints; no existing table changes). Apply it **before** deploying that release, in the same separately authorized maintenance step; the assistant endpoints fail without the tables.
- The release with program and course creation in the assistant also needs migration `AddAssistantProgramCourse` (new columns `created_program_id`, `created_course_id`, `program_created_at`, `course_created_at`, `class_created_at` on `assistant_conversations`, two foreign keys with `ON DELETE SET NULL`, two indexes, a wider `ck_assistant_messages_kind` constraint, and an `UPDATE` that fills `class_created_at` for conversations that already created a class). Apply it **before** deploying that release, after `AddClassAssistant`; the statistics query reads the new columns.
- The release with the Admin maintenance schedule needs migration `AddMaintenanceSchedule` (one new table `maintenance_schedules` with a foreign key to `users` (`ON DELETE SET NULL`), an index and two check constraints; no existing table changes). Apply it **before** deploying that release; without it the schedule endpoints fail, the notice card stays hidden, and the maintenance page falls back to App Settings.
- Existing migrations include PostgreSQL triggers and `pg_trgm`; preserve them in backup/restore. A successful connection alone is not schema compatibility.
- A new empty database needs controlled reference-data/Admin provisioning. Do not run the large development seed or use shared default passwords on a public deployment.
- Code rollback does not reverse schema changes; use compatible migration rollout and a separate database recovery plan.

## 5. Automatic deployment from main

The existing `.github/workflows/main_helix.yml` is the only Azure deployment workflow. The original MSB1003 failure was caused by running `dotnet build` at the repository root, which has no solution/project. The replacement calls the packaging script with the explicit API project and also builds React; fixing only the working directory would not include frontend hosting.

### Branch and review flow

- Deployment preparation is on **`deployment`**, based on `origin/main` and renamed from `development`. It is distinct from the team's existing **`develop`** branch, which is unchanged.
- Pushes to `deployment` run build/tests/smoke only. PRs into `develop` or `main` also run checks without Azure credentials. No preview environment or real database is used.
- Recommended team flow: `deployment` -> PR into `develop`, then reviewed release PR `develop` -> `main`. Because main already contains the Azure-generated workflow, keep that workflow synchronized into develop as part of this change. Do not separately regenerate a competing Azure workflow.
- Only successful `main` push/merge (or manual run on main) can deploy. Manual runs on other branches never deploy. Main merges must not bypass review just to retry CI.
- Deployment is serialized, not cancelled midway. A run whose SHA is no longer main's latest commit is skipped before Azure login; re-running an old workflow is not a rollback mechanism. An already running deployment can finish before the newer revision is deployed.

### One-time operator setup

In GitHub repository **Settings -> Secrets and variables -> Actions -> Variables**, add:

| Variable | Value |
| --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | Public Google web OAuth Client ID (`...apps.googleusercontent.com`), not a Client Secret |
| `VITE_ENABLE_VI_UI` | Optional: `true` enables English–Vietnamese selection in the compiled UI. Missing/`false` keeps English and hides the selector. Rebuild after changing it. |
| `AZURE_WEBAPP_URL` | Exact HTTPS origin copied from App Service Default domain, no extra path/query |
| `AZURE_DEPLOY_ENABLED` | Leave unset/`false` until the checklist below is complete; set `true` once to enable automatic main deployment |

Keep the three existing `AZUREAPPSERVICE_*` OIDC secrets created by the Azure wizard. The workflow preserves their exact references and the main-branch token subject. Basic deployment authentication remains disabled; do not add a GitHub environment without also reviewing the federated subject. No DB/R2/SMTP/JWT secret is needed by build jobs: put those only in Azure App Settings/Key Vault, never `VITE_*`.

Before setting `AZURE_DEPLOY_ENABLED=true`:

1. Configure section 3's runtime settings, verify the intended Supabase project and schema, and agree worker/data cutover. For the first isolated boot, set `BackgroundJobs__Enabled=false`; enable workers only after the queue/data scope is approved and tested.
2. Match Azure `Google__ClientId` to the public frontend ID; register the actual HTTPS origin in Google Console. The deploy job rejects packages built without Google sign-in because this release requires it.
3. Resolve/review the existing Google account-linking security gate below and remove shared/default-password public accounts. A successful build is not an authentication security approval.
4. Confirm app name `Helix`, Linux .NET 10 runtime and startup command `dotnet Helix.API.dll`; configure HTTPS/Always On and budget/log limits.
5. Merge the reviewed release into main, or enable the switch and run **Actions -> Check and deploy HELIX -> Run workflow -> main**. If the previous build omitted the public Google ID, run a new build; an old artifact cannot be fixed with runtime variables.

Build jobs run clean installs, frontend checks/security tests, backend unit tests, publish and an isolated real-host/browser smoke on Ubuntu. Only the ZIP is uploaded (seven-day retention). Deploy validates its clean source SHA, Linux runtime, test flags and Google flag before OIDC login, then checks `/health/live` and `/health/ready` on the public origin with bounded retries. A readiness failure marks the job failed **after** deployment: it does not automatically migrate, rollback or repair the database. Use Azure Log stream and the acceptance checklist. Once the one-time switch is enabled, subsequent successful main merges deploy without another manual step.

### Manual ZIP alternative

Only after settings, schema and worker/data scope are confirmed:

```powershell
az login
az account set --subscription "<subscription-id>"
az webapp deploy --resource-group "<resource-group>" --name "<app-name>" --src-path "<approved-helix.zip>" --type zip
```

App Service needs the compiled binaries + wwwroot, not the repository or an extra enclosing `publish` directory. Do not include `.env`, source code or raw credentials. Use your Azure account/RBAC; do not commit publish profiles. Configure logs/Log stream, log-retention/ingestion limits and budget alerts. Avoid exposing tokens, signed URLs or student data when sharing logs.

## 6. Health and acceptance

| Endpoint | Meaning |
| --- | --- |
| `/health/live` | Process/pipeline alive, no DB check; returns 200 independently of DB |
| `/health/ready` | DB connectivity check with a five-second probe timeout; unavailable DB returns 503 |

Public health responses contain only `status`, never provider errors/credentials. Readiness **does not** certify schema/migrations, R2, SMTP, worker progress or academic workflow correctness. Both endpoints are anonymous for platform probes. Configure App Service Health check to `/health/ready` once DB connectivity is verified. One instance does not give zero-downtime/high availability.

Static behavior: Vite's fingerprinted top-level `/assets` bundles are cached immutably; index and stable public assets/templates revalidate. Deep frontend links fall back to index only for GET/HEAD non-file SPA paths. Backend namespaces (`/api`, `/hubs`, `/health`, `/swagger`) and missing assets/templates never fall back to HTML. Existing authorization and wrong-method 405 responses remain authoritative. All `wwwroot` content is public: uploaded teacher/student documents remain private in R2, not wwwroot.

Test on the real default domain with designated test accounts/data:

1. Health live/ready; login, reload/refresh and logout/reload; verify Secure/HttpOnly/Lax cookie.
2. Each role's access plus forbidden-role/API/hub access. Do not assume frontend guards prove backend authorization.
3. Reload Program/Course/Class/Session deep links and activation/reset links; no 404 or redirect loop.
4. R2 upload/download and denied access, import/enrollment, native Word import/retry and worker completion.
5. Activation/reset email delivery and correct frontend hostname; Google login if enabled.
6. Notification SignalR connection/reconnect, session timezone display and mobile layout.
7. Verify network errors don't reveal credentials; record CPU/RAM/DB connection behavior under representative pilot load.

Do not increase instances until SignalR scale-out, per-process rate limiting and worker coordination are reviewed. A paid plan is not proof of production readiness.

### Maintenance window

Use it for migrations, data fixes or any planned stop. Every user, Admin included, sees the
maintenance page until it is turned off.

0. Plan it on `/admin/maintenance` (Admin): start, end (Vietnam time) and an optional message.
   Everyone then sees a notice card from 48 hours before the start (it cannot be closed in the
   last 30 minutes and during the window). Turning maintenance on is still the App Settings
   switch below; the app never starts maintenance by itself.
1. In App Settings set `Maintenance__Enabled=true`. When the switch is on, the app reads the
   planned window once at startup and shows its end time and message on the maintenance page.
   `Maintenance__Message` and `Maintenance__EndsAt` are optional overrides that win field by
   field, for example to extend the end time while the Admin page is unreachable. If the
   schedule cannot be read, the page uses App Settings only. For migrations or data fixes, also
   set `BackgroundJobs__Enabled=false`: maintenance mode does not stop the workers.
2. Save and wait for the restart, then open the site: the maintenance page must show, and
   `/health/live` must still answer 200.
3. Do the work (migration script, data fix, release).
4. Check `/health/ready` answers 200.
5. Set `BackgroundJobs__Enabled=true` and `Maintenance__Enabled=false`, save, wait for the restart.
6. Open the site and sign in. Open maintenance pages return to the page the user was on by
   themselves within about 35 seconds.

The page itself is the static `wwwroot/maintenance.html`, also served at `/maintenance`, so it
can be previewed at any time; only while maintenance is on does the API fill in the message and
the expected end time.

Known gap: during a deploy restart or a crash the app is not running, so a page opened at that
moment shows Azure's own error page. Tabs already open show a "reconnecting" banner instead and
recover by themselves. Removing that gap needs deployment slots (Standard tier) or a proxy in
front of the app.

## Isolated local publish smoke

After packaging, using its printed publish directory:

```powershell
node frontend/scripts/azure-hosting.browser.mjs "<temporary-build>/publish"
```

This starts the real compiled host with workers off, synthetic JWT/R2 values and DB host `127.0.0.1:1`, never the configured Supabase project. It checks real SPA/static/backend routing, caching, sanitized DB-failure readiness and real API/hub authorization. Browser session restoration is mocked for desktop/mobile rendering. It does not send real email or upload files. Running the Linux publish successfully on a Windows host, where possible for managed code, does not certify the Azure Linux runtime/network; finish the platform smoke checklist above. Use a `win-x64` package if native runtime assets require Windows for this local check; deploy only the Linux ZIP.

## Local verification and remaining release gates (2026-10-20)

- A fresh isolated `npm ci`, TypeScript, ESLint, production build and **1,942 Release backend tests** passed. The Linux framework-dependent ZIP was built successfully.
- The compiled-host/browser smoke passed: health success/failure, SPA reloads, backend 401/404/405, asset caching, and login rendering at 390px/1440px. This does **not** test real authenticated academic operations or Azure networking.
- NuGet's transitive vulnerability audit reported no known vulnerable packages after pinning `System.Security.Cryptography.Pkcs` to **10.0.13**. The frontend lockfile updates `source-map-js` to **1.2.2**.
- `npm audit --omit=dev` on the clean build reported **zero** vulnerabilities. The full audit still reports **seven build-tool dependency findings** (five high, two moderate), including propagated findings through Tailwind. These are not seven distinct runtime vulnerabilities, but must not be described as fully resolved.
- The existing `braces` depth mitigation remains enforced at install/prebuild; all **22 security regression tests** passed on Node **24.19.0**. This machine's Node 24.11.1 exited natively when running the same suite; use a current patched, supported Node runtime and investigate native failures instead of skipping tests.
- The build-time `postcss-selector-parser` advisory remains unresolved in the Tailwind 3 dependency chain. Build trusted repository sources only; do not accept untrusted CSS/selector input into the build pipeline. Schedule a separately tested toolchain update rather than `npm audit fix --force` or an unreviewed Tailwind major upgrade.
- Vite reports the existing Monitoring chunk over 500 kB. This is a performance follow-up, not a failed build; measure it on the deployed app before changing chunk boundaries.

Before a public release: review/commit the source and rebuild the package; confirm database schema, reference data and worker cutover; configure real Azure secrets/domains and complete the platform acceptance checklist. The initial local verification package was built **without Google sign-in** and with uncommitted source changes. It is not an approved production release.

Google login has a separate existing security gate: ID-token validation alone does not make email-based account linking safe. `GoogleLoginCommandHandler` currently finds users by email and can replace a different stored Google ID. Before public Google sign-in, review stable `sub` binding, conflicting identities and Google's authoritative-email rules (Gmail, verified Workspace versus third-party addresses), with regression tests. This deployment change does not silently alter that business/security flow. An isolated smoke using a synthetic Client ID does not test or approve real Google authentication.

Dependency advisories: [Microsoft PKCS patch](https://github.com/advisories/GHSA-846f-f764-76mx), [source-map-js](https://github.com/advisories/GHSA-68fv-2mgg-jv7q), [selector parser](https://github.com/advisories/GHSA-rj75-hqrm-r3gf).

### CI preparation follow-up (2026-10-21)

The refreshed audit identified newly reported `follow-redirects` 1.16.0 credential-stripping advisories. The lockfile now resolves **1.16.1**, within Axios's existing range, without changing its public API. Runtime audit is now a packaging gate. The current full audit has **eight build-tool findings** (six high, two moderate), including a new Vite/launch-editor development-server advisory in addition to the existing Tailwind chain; do not interpret the older count above as the current total. These toolchain findings remain a separate update task. CI builds trusted sources and never starts the Vite development server on Azure.

Workflow syntax was validated with checksum-verified actionlint 1.7.12; the publish script and all five inline PowerShell blocks parse successfully. Output-directory guards reject the repository, its children and existing directories without touching their contents or changing inherited frontend variables. CI uses a patched Node 24 runtime. Local acceptance remains isolated with a synthetic public Google ID; real OIDC/Azure/Supabase/Google sign-in and authenticated workflows still require operator verification.

The final isolated run with the patched lockfile and explicit CI output directory passed clean install, TypeScript, ESLint, all 22 security regressions, zero-finding runtime audit, all 1,942 backend tests, Linux publish and all five compiled-host/browser smoke groups. NuGet's transitive audit also reported no known vulnerable packages. This is local verification, not a claim that GitHub-hosted CI or Azure deployment has already succeeded.

New dependency advisories: [redirect array headers](https://github.com/advisories/GHSA-q3jh-wrc6-jgq8), [redirect sensitive headers](https://github.com/advisories/GHSA-8r9p-f939-6h3c).

## Official references

- [App Service .NET hosting/proxy](https://learn.microsoft.com/en-us/azure/app-service/configure-language-dotnetcore)
- [ZIP deployment](https://learn.microsoft.com/en-us/azure/app-service/deploy-zip)
- [Health checks](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/health-checks?view=aspnetcore-10.0)
- [Supabase PostgreSQL connections](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Key Vault references](https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references)

## Information needed from the operator

Azure subscription type/budget, resource group, app name, actual default/custom origin, region, Supabase project region and intended environment (demo or production), and whether Google sign-in is required. These are not credentials. Enter DB/R2/SMTP/JWT secrets directly in Azure settings/Key Vault. Do not paste them into chat.
