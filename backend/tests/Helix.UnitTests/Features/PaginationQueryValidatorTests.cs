using FluentValidation.TestHelper;
using Helix.Application.Features.Attendance.Queries.GetSessionAttendance;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Application.Features.Courses.Queries.GetCourses;
using Helix.Application.Features.Programs.Queries.GetPrograms;

namespace Helix.UnitTests.Features;

public class PaginationQueryValidatorTests
{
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
