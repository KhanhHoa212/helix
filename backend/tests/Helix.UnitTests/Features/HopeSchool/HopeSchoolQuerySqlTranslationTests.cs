using Helix.Application.Features.HopeSchool.DTOs;
using Helix.Domain.Enums;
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
    public void TrackingQuery_TranslatesToSql_WithoutException()
    {
        using var context = CreateDbContext();

        var importedStudentsQuery = context.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null
                && r.ImportBatch.Status == ImportBatchStatus.Approved
                && r.ImportBatch.SubmittedById == 1);

        var query = importedStudentsQuery
            .Join(
                context.Users.AsNoTracking(),
                row => row.CreatedUserId,
                user => user.Id,
                (row, user) => new { Row = row, User = user })
            .GroupJoin(
                context.Enrollments.AsNoTracking()
                    .Where(e => e.Status == EnrollmentStatus.Active),
                joined => joined.User.Id,
                enrollment => enrollment.StudentId,
                (joined, enrollments) => new { joined.Row, joined.User, Enrollments = enrollments });

        // 1. Test count translation with "Placed"
        var placedCountQuery = query.Where(x => x.Enrollments.Any());
        var placedCountSql = placedCountQuery.ToQueryString();
        Assert.NotNull(placedCountSql);

        // 2. Test count translation with "Unassigned"
        var unassignedCountQuery = query.Where(x => !x.Enrollments.Any());
        var unassignedCountSql = unassignedCountQuery.ToQueryString();
        Assert.NotNull(unassignedCountSql);

        // 3. Test filter by ProgramId
        var programQuery = query.Where(x => x.Enrollments.Any(e => e.Class.Course.ProgramId == 5));
        var programSql = programQuery.ToQueryString();
        Assert.NotNull(programSql);

        // 4. Test filter by CourseId
        var courseQuery = query.Where(x => x.Enrollments.Any(e => e.Class.CourseId == 15));
        var courseSql = courseQuery.ToQueryString();
        Assert.NotNull(courseSql);

        // 5. Test full paged projection
        var pagedQuery = query
            .Where(x => x.Enrollments.Any())
            .OrderBy(x => x.User.FullName)
            .ThenBy(x => x.User.Id)
            .Skip(0)
            .Take(20)
            .Select(x => new
            {
                x.User.Id,
                x.User.FullName,
                x.User.Email,
                x.User.Phone,
                AccountStatus = x.User.Status.ToString(),
                ImportBatchId = x.Row.ImportBatchId,
                ImportedAt = x.Row.ImportBatch.CreatedAt,
                Placements = x.Enrollments
                    .OrderByDescending(e => e.EnrolledAt)
                    .Select(e => new HopeSchoolStudentPlacementDto(
                        e.ClassId,
                        e.Class.Name,
                        e.Class.CourseId,
                        e.Class.Course.Name,
                        e.Class.Course.ProgramId,
                        e.Class.Course.Program.Name,
                        e.EnrolledAt))
                    .ToList()
            });

        var pagedSql = pagedQuery.ToQueryString();
        Assert.NotNull(pagedSql);
    }

    [Theory]
    [InlineData("students-desc")]
    [InlineData("classes-desc")]
    [InlineData("start-date")]
    [InlineData("name-desc")]
    [InlineData("name-asc")]
    public void ProgramsCatalogQuery_TranslatesToSql_WithVariousSorts(string sortBy)
    {
        using var context = CreateDbContext();

        var studentIdQuery = context.ImportBatchRows.AsNoTracking()
            .Where(r => r.CreatedUserId != null
                && r.ImportBatch.Status == ImportBatchStatus.Approved
                && r.ImportBatch.SubmittedById == 1)
            .Select(r => r.CreatedUserId!.Value);

        var query = context.Programs.AsNoTracking()
            .Where(p => p.Status == ProgramStatus.Active);

        // Test search filter
        query = query.Where(p => p.Name.ToLower().Contains("english"));

        // Test has enrolled students filter
        query = query.Where(p => p.Courses
            .SelectMany(c => c.Classes)
            .SelectMany(cl => cl.Enrollments)
            .Any(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId)));

        IOrderedQueryable<Helix.Domain.Entities.Program> orderedQuery;

        switch (sortBy)
        {
            case "students-desc":
                orderedQuery = query
                    .OrderByDescending(p => p.Courses
                        .SelectMany(c => c.Classes)
                        .SelectMany(cl => cl.Enrollments)
                        .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                        .Select(e => e.StudentId)
                        .Distinct()
                        .Count())
                    .ThenBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "classes-desc":
                orderedQuery = query
                    .OrderByDescending(p => p.Courses.SelectMany(c => c.Classes).Count())
                    .ThenBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "start-date":
                orderedQuery = query
                    .OrderByDescending(p => p.StartDate)
                    .ThenByDescending(p => p.CreatedAt)
                    .ThenBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "name-desc":
                orderedQuery = query
                    .OrderByDescending(p => p.Name)
                    .ThenBy(p => p.Id);
                break;

            case "name-asc":
            default:
                orderedQuery = query
                    .OrderBy(p => p.Name)
                    .ThenBy(p => p.Id);
                break;
        }

        var pagedQuery = orderedQuery
            .Skip(0)
            .Take(10)
            .Select(p => new HopeSchoolProgramDto(
                p.Id,
                p.Name,
                p.Description,
                p.Status.ToString(),
                p.StartDate,
                p.EndDate,
                p.Courses.Count,
                p.Courses.SelectMany(c => c.Classes).Count(),
                p.Courses.SelectMany(c => c.Classes)
                    .SelectMany(cl => cl.Enrollments)
                    .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                    .Select(e => e.StudentId)
                    .Distinct()
                    .Count(),
                p.Courses
                    .OrderBy(c => c.Name).ThenBy(c => c.Id)
                    .Select(c => new HopeSchoolProgramCourseDto(
                        c.Id,
                        c.Name,
                        c.Level.ToString(),
                        c.Classes.Count,
                        c.Classes.SelectMany(cl => cl.Enrollments)
                            .Where(e => e.Status == EnrollmentStatus.Active && studentIdQuery.Contains(e.StudentId))
                            .Select(e => e.StudentId)
                            .Distinct()
                            .Count()))
                    .ToList()));

        var sql = pagedQuery.ToQueryString();
        Assert.NotNull(sql);
        Assert.Contains("SELECT", sql);
    }

    [Fact]
    public void ProgramsLookupQuery_TranslatesToSql_WithoutException()
    {
        using var context = CreateDbContext();

        var query = context.Programs.AsNoTracking()
            .Where(p => p.Status == ProgramStatus.Active)
            .OrderBy(p => p.Name)
            .ThenBy(p => p.Id)
            .Select(p => new HopeSchoolProgramLookupDto(
                p.Id,
                p.Name,
                p.Courses
                    .OrderBy(c => c.Name)
                    .ThenBy(c => c.Id)
                    .Select(c => new HopeSchoolProgramLookupCourseDto(c.Id, c.Name))
                    .ToList()));

        var sql = query.ToQueryString();
        Assert.NotNull(sql);
        Assert.Contains("SELECT", sql);
    }
}
