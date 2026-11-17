using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolProgramsLookup;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Helix.UnitTests.Features.HopeSchool;

public class HopeSchoolQuerySqlTranslationTests
{
    private ApplicationDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=dummy_test;Username=postgres;Password=postgres")
            .Options;

        return new ApplicationDbContext(options);
    }

    [Fact]
    public void TrackingQuery_SearchWithWildcardCharacters_IsMatchedLiterally()
    {
        using var context = CreateDbContext();
        var request = new GetHopeSchoolStudentsTrackingQuery(SearchTerm: "50%_off", PageNumber: 1, PageSize: 10);

        var sql = GetHopeSchoolStudentsTrackingQueryHandler.BuildCountQuery(context, request).ToQueryString();

        // Npgsql escapes "%" and "_" inside the bound pattern (backslash is PostgreSQL's
        // default LIKE escape), so they match literally instead of acting as wildcards.
        Assert.Contains(@"50\%\_off", sql);
    }

    [Theory]
    [InlineData("All", null, null)]
    [InlineData("Placed", 5L, null)]
    [InlineData("Unassigned", null, 15L)]
    public void TrackingQuery_ProductionQueryBuilders_TranslateToSql_WithoutException(
        string placementStatus,
        long? programId,
        long? courseId)
    {
        using var context = CreateDbContext();
        var request = new GetHopeSchoolStudentsTrackingQuery(
            SearchTerm: "student",
            PlacementStatus: placementStatus,
            ProgramId: programId,
            CourseId: courseId,
            PageNumber: 1,
            PageSize: 20);

        // 1. Verify production count query translates to SQL
        var countQuery = GetHopeSchoolStudentsTrackingQueryHandler.BuildCountQuery(context, request);
        var countSql = countQuery.ToQueryString();
        Assert.NotNull(countSql);
        Assert.Contains("SELECT", countSql);

        // 2. Verify production paged tracking query translates to SQL
        var pagedQuery = GetHopeSchoolStudentsTrackingQueryHandler.BuildPagedTrackingQuery(context, request);
        var pagedSql = pagedQuery.ToQueryString();
        Assert.NotNull(pagedSql);
        Assert.Contains("SELECT", pagedSql);
    }

    [Theory]
    [InlineData("students-desc")]
    [InlineData("classes-desc")]
    [InlineData("start-date")]
    [InlineData("name-desc")]
    [InlineData("name-asc")]
    public void ProgramsCatalogQuery_ProductionQueryBuilders_TranslateToSql_WithVariousSorts(string sortBy)
    {
        using var context = CreateDbContext();
        var request = new GetHopeSchoolProgramsQuery(
            SearchTerm: "english",
            Status: "Active",
            HasEnrolledStudents: true,
            SortBy: sortBy,
            PageNumber: 1,
            PageSize: 10);

        // 1. Verify production count query translates to SQL
        var countQuery = GetHopeSchoolProgramsQueryHandler.BuildCountQuery(context, request);
        var countSql = countQuery.ToQueryString();
        Assert.NotNull(countSql);
        Assert.Contains("SELECT", countSql);

        // 2. Verify production paged programs query translates to SQL
        var pagedQuery = GetHopeSchoolProgramsQueryHandler.BuildPagedProgramsQuery(context, request);
        var pagedSql = pagedQuery.ToQueryString();
        Assert.NotNull(pagedSql);
        Assert.Contains("SELECT", pagedSql);
    }

    [Fact]
    public void ProgramsLookupQuery_ProductionQueryBuilder_TranslatesToSql_WithoutException()
    {
        using var context = CreateDbContext();

        var query = GetHopeSchoolProgramsLookupQueryHandler.BuildLookupQuery(context);
        var sql = query.ToQueryString();
        Assert.NotNull(sql);
        Assert.Contains("SELECT", sql);
    }

    [Fact]
    public void ClassCardsQuery_ProductionQueryBuilder_TranslatesToSql_WithoutException()
    {
        using var context = CreateDbContext();
        var visible = Helix.Application.Features.HopeSchool.HopeSchoolClassAccess.VisibleClasses(context);

        // Hope head-count, held/total sessions and the next lesson are all computed in SQL.
        var sql = Helix.Application.Features.HopeSchool.Classes.HopeClassCards
            .Project(visible.OrderBy(c => c.Id).Take(10), context, DateTime.UtcNow)
            .ToQueryString();

        Assert.Contains("SELECT", sql);
        Assert.Contains("import_batch_rows", sql);
    }

    [Fact]
    public void FilterOptionsQuery_ProductionQueryBuilder_TranslatesToSql_WithoutException()
    {
        using var context = CreateDbContext();

        var sql = Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolFilterOptions
            .GetHopeSchoolFilterOptionsQueryHandler.BuildQuery(context).ToQueryString();

        Assert.Contains("SELECT", sql);
    }
}
