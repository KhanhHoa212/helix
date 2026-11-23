# Catalog provider smoke checks

Run explicitly from the repository root:

```powershell
dotnet run --project backend/tools/Helix.CatalogProviderSmoke -- --env-file backend/.env --storage --ai
```

Use `--storage` or `--ai` independently. Configure the existing `R2__*` settings and, for `--ai`, the
provider named by `Ai__Provider` (DeepSeek by default: `DeepSeek__ApiKey/Model/BaseUrl`; or Gemini:
`Gemini__ApiKey/Model/TimeoutSeconds`) locally; never paste credentials into
logs, reports or source control. Process environment variables override the file.

The tool never connects to a database. It sends its own English grammar fixture;
no student records or user documents are read. Storage writes one small random
object under `uploads/catalog-provider-smoke/`, compares download and signed URL
reads, then deletes only that exact object and verifies deletion. If cleanup fails,
the report identifies the exact key that still needs cleanup.

AI mode makes at most four generation requests: one extraction, one new-question
request and two quality-review passes. A successful fixture is a connectivity and
contract check, not evidence that arbitrary educational content is accurate.

Exit codes: `0` all requested checks passed; `1` a check failed; `2` invalid arguments
or missing provider configuration. Missing configuration is reported as Skipped.
External calls can incur the configured provider's normal usage charges.
