# Read-only migration history audit

Run from the repository root:

```powershell
dotnet run --project backend/tools/Helix.SchemaAudit -- --env-file backend/.env
```

Alternatively set `HELIX_SCHEMA_AUDIT_CONNECTION` outside source control. The tool reads migration IDs in an explicit repeatable-read, read-only transaction and rolls it back. It does not migrate, seed, repair history, print connection strings or inspect student records.

Exit codes: 0 = all applied IDs have source metadata; 2 = missing connection input; 3 = unknown applied history; 1 = connection/audit error. A known history is only a prerequisite, not proof of schema equivalence or deployment approval. Review the catalog foundation release gate before running any migration.
