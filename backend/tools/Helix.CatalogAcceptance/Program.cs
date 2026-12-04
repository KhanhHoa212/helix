using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

if (args.Length == 1 && args[0] == "--native") return await NativeCatalogAcceptance.RunAsync();
if (args.Length == 1 && args[0] == "--review-budget") return await NativeCatalogAcceptance.RunReviewBudgetAsync();
if (args.Length == 1 && args[0] == "--session-completion") return await NativeCatalogAcceptance.RunSessionCompletionAsync();
if (args.Length == 1 && args[0] == "--academic-delete") return await NativeCatalogAcceptance.RunAcademicDeletionAsync();
if (args.Length == 1 && args[0] == "--self-study") return await NativeCatalogAcceptance.RunSelfStudyAsync();
if (args.Length == 1 && args[0] == "--self-study-ai") return await NativeCatalogAcceptance.RunSelfStudyAiAsync();

// Generate only. There is intentionally no configurable database connection or Migrate call.
if (args.Length != 2 || args[0] is not ("--script" or "--catalog-script")) { Console.Error.WriteLine("Usage: --native | --review-budget | --academic-delete | --self-study | --self-study-ai | --script <all-new-migrations.sql> | --catalog-script <foundation-and-groups.sql>"); return 2; }
await using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
    .UseNpgsql("Host=127.0.0.1;Database=unused;Username=unused;Password=unused").Options);
var all = db.Database.GetMigrations().ToArray();
var target = Array.FindIndex(all, m => m.EndsWith("_AddQuestionCatalogFoundation", StringComparison.Ordinal));
if (target <= 0) throw new InvalidOperationException("Catalog migration and its baseline were not found.");
var end = args[0] == "--catalog-script"
    ? all.Single(m => m.EndsWith("_AddQuestionSetVersions", StringComparison.Ordinal))
    : all.Last();
var sql = db.GetService<IMigrator>().GenerateScript(all[target - 1], end);
await File.WriteAllTextAsync(args[1], sql);
Console.WriteLine("Generated SQL without connecting to a database: " + all[target] + " through " + end);
return 0;
