using FluentValidation.TestHelper;
using Helix.Application.Features.Attendance.Queries.GetSessionAttendance;
using Helix.Application.Features.Audit.Queries.GetAuditLogs;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Application.Features.Courses.Queries.GetCourses;
using Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;
using Helix.Application.Features.Programs.Queries.GetPrograms;
using Helix.Application.Features.Users.Queries.GetUsers;

namespace Helix.UnitTests.Features;

public class PaginationQueryValidatorTests
{
    // PageNumber = 21_474_838 * PageSize = 100 overflows int for the Skip offset.
    private const int OverflowingPageNumber = 21_474_838;

    // PageNumber = 21_474_837 * PageSize = 100 = 2_147_483_600 still fits int.
    private const int BoundaryPageNumber = 21_474_837;

    [Fact]
    public void GetUsersQuery_WhenPageOffsetOverflowsInt_HasValidationError()
    {
        var result = new GetUsersQueryValidator()
            .TestValidate(new GetUsersQuery(PageNumber: OverflowingPageNumber, PageSize: 100));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.ErrorMessage.Contains("outside the supported range"));
    }

    [Fact]
    public void GetUsersQuery_WhenPageOffsetIsAtIntBoundary_PassesValidation()
    {
        var result = new GetUsersQueryValidator()
            .TestValidate(new GetUsersQuery(PageNumber: BoundaryPageNumber, PageSize: 100));

        result.ShouldNotHaveAnyValidationErrors();
    }

    [Fact]
    public void GetAuditLogsQuery_WhenPageOffsetOverflowsInt_HasValidationError()
    {
        var result = new GetAuditLogsQueryValidator()
            .TestValidate(new GetAuditLogsQuery(PageNumber: OverflowingPageNumber, PageSize: 100));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.ErrorMessage.Contains("outside the supported range"));
    }

    [Fact]
    public void GetClassEnrollmentsQuery_WhenPageOffsetOverflowsInt_HasValidationError()
    {
        var result = new GetClassEnrollmentsQueryValidator()
            .TestValidate(new GetClassEnrollmentsQuery(ClassId: 1, PageNumber: OverflowingPageNumber, PageSize: 100));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.ErrorMessage.Contains("outside the supported range"));
    }

    [Fact]
    public void GetHopeSchoolStudentsTrackingQuery_WhenPageOffsetOverflowsInt_HasValidationError()
    {
        var result = new GetHopeSchoolStudentsTrackingQueryValidator()
            .TestValidate(new GetHopeSchoolStudentsTrackingQuery(PageNumber: OverflowingPageNumber, PageSize: 100));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.ErrorMessage.Contains("outside the supported range"));
    }

    [Fact]
    public void GetHopeSchoolProgramsQuery_WhenPageOffsetOverflowsInt_HasValidationError()
    {
        var result = new GetHopeSchoolProgramsQueryValidator()
            .TestValidate(new GetHopeSchoolProgramsQuery(PageNumber: OverflowingPageNumber, PageSize: 100));

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.ErrorMessage.Contains("outside the supported range"));
    }

    [Fact]
    public void GetProgramsQuery_WhenPaginationIsOutsideBounds_HasValidationErrors()
    {
        var result = new GetProgramsQueryValidator()
            .TestValidate(new GetProgramsQuery(PageNumber: 0, PageSize: 101));

        result.ShouldHaveValidationErrorFor(query => query.PageNumber);
        result.ShouldHaveValidationErrorFor(query => query.PageSize);
    }

    [Fact]
    public void GetCoursesQuery_WhenPaginationIsOutsideBounds_HasValidationErrors()
    {
        var result = new GetCoursesQueryValidator()
            .TestValidate(new GetCoursesQuery(PageNumber: 0, PageSize: 101));

        result.ShouldHaveValidationErrorFor(query => query.PageNumber);
        result.ShouldHaveValidationErrorFor(query => query.PageSize);
    }

    [Fact]
    public void GetClassesQuery_WhenPaginationIsOutsideBounds_HasValidationErrors()
    {
        var result = new GetClassesQueryValidator()
            .TestValidate(new GetClassesQuery(PageNumber: 0, PageSize: 101));

        result.ShouldHaveValidationErrorFor(query => query.PageNumber);
        result.ShouldHaveValidationErrorFor(query => query.PageSize);
    }

    [Fact]
    public void GetSessionAttendanceQuery_WhenPaginationIsOutsideBounds_HasValidationErrors()
    {
        var result = new GetSessionAttendanceQueryValidator()
            .TestValidate(new GetSessionAttendanceQuery(1, PageNumber: 0, PageSize: 101));

        result.ShouldHaveValidationErrorFor(query => query.PageNumber);
        result.ShouldHaveValidationErrorFor(query => query.PageSize);
    }
}
