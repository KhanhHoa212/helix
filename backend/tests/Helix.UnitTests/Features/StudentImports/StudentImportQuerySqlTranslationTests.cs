using Helix.Application.Features.StudentImports;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Xunit.Abstractions;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportQuerySqlTranslationTests
{
    private readonly ITestOutputHelper _output;

    public StudentImportQuerySqlTranslationTests(ITestOutputHelper output) => _output = output;

    private static ApplicationDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=dummy_test;Username=postgres;Password=postgres")
            .Options;

        return new ApplicationDbContext(options);
    }

    [Fact]
    public void DetailProjection_WithSeatsNeeded_TranslatesToSql_WithoutException()
    {
        using var context = CreateDbContext();

        // Same query GetImportBatchDetailQueryHandler runs (SingleOrDefaultAsync adds a Take(2)).
        var query = context.ImportBatches.AsNoTracking()
            .Where(batch => batch.Id == 10)
            .Select(ImportBatchProjection.Detail)
            .Take(2);

        var sql = query.ToQueryString();
        _output.WriteLine(sql);

        Assert.Contains("SELECT", sql);
        // The seats-needed count is a correlated subquery: pending rows of this batch with no
        // Active enrollment of the row's (created or matched) user in the target class. The Rows
        // collection is loaded by the same single SQL statement (no split query).
        Assert.Contains("FROM import_batch_rows AS i2", sql);
        Assert.Contains("NOT EXISTS", sql);
        Assert.Contains("FROM enrollments AS e0", sql);
        Assert.Contains("e0.status = 'active'", sql);
        Assert.Contains("e0.student_id = COALESCE(i2.created_user_id, i2.matched_user_id)", sql);
        Assert.Contains("i0.status = 'pending'", sql);
    }
}
