using FluentValidation.TestHelper;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolPrograms;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;

namespace Helix.UnitTests.Features.HopeSchool;

public class HopeSchoolValidatorTests
{
    private readonly GetHopeSchoolStudentsTrackingQueryValidator _trackingValidator = new();
    private readonly GetHopeSchoolProgramsQueryValidator _programsValidator = new();

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void TrackingValidator_InvalidPageNumber_Fails(int pageNumber)
    {
        var query = new GetHopeSchoolStudentsTrackingQuery(null, null, null, null, pageNumber, 20);
        var result = _trackingValidator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(q => q.PageNumber);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(101)]
    public void TrackingValidator_InvalidPageSize_Fails(int pageSize)
    {
        var query = new GetHopeSchoolStudentsTrackingQuery(null, null, null, null, 1, pageSize);
        var result = _trackingValidator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(q => q.PageSize);
    }

    [Theory]
    [InlineData("InvalidStatus")]
    [InlineData("Enrolled")]
    [InlineData("Pending")]
    public void TrackingValidator_InvalidPlacementStatus_Fails(string status)
    {
        var query = new GetHopeSchoolStudentsTrackingQuery(null, status, null, null, 1, 20);
        var result = _trackingValidator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(q => q.PlacementStatus);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("All")]
    [InlineData("Placed")]
    [InlineData("Unassigned")]
    [InlineData("Moved")]
    [InlineData("placed")]
    [InlineData("UNASSIGNED")]
    public void TrackingValidator_ValidPlacementStatus_Passes(string? status)
    {
        var query = new GetHopeSchoolStudentsTrackingQuery("john", status, 10, null, 1, 20);
        var result = _trackingValidator.TestValidate(query);
        result.ShouldNotHaveValidationErrorFor(q => q.PlacementStatus);
        result.ShouldNotHaveValidationErrorFor(q => q.PageNumber);
        result.ShouldNotHaveValidationErrorFor(q => q.PageSize);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void ProgramsValidator_InvalidPageNumber_Fails(int pageNumber)
    {
        var query = new GetHopeSchoolProgramsQuery(PageNumber: pageNumber, PageSize: 20);
        var result = _programsValidator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(q => q.PageNumber);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(101)]
    public void ProgramsValidator_InvalidPageSize_Fails(int pageSize)
    {
        var query = new GetHopeSchoolProgramsQuery(PageNumber: 1, PageSize: pageSize);
        var result = _programsValidator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(q => q.PageSize);
    }

    [Fact]
    public void ProgramsValidator_ValidParameters_Passes()
    {
        var query = new GetHopeSchoolProgramsQuery(SearchTerm: "english", Status: "Active", SortBy: "name-asc", PageNumber: 1, PageSize: 20);
        var result = _programsValidator.TestValidate(query);
        result.ShouldNotHaveValidationErrorFor(q => q.PageNumber);
        result.ShouldNotHaveValidationErrorFor(q => q.PageSize);
        result.ShouldNotHaveValidationErrorFor(q => q.Status);
        result.ShouldNotHaveValidationErrorFor(q => q.SortBy);
    }

    [Theory]
    [InlineData("InvalidStatus")]
    [InlineData("Deleted")]
    [InlineData("Inactive")]
    [InlineData("Draft")] // drafts are not shared with Hope School
    [InlineData("Archived")]
    public void ProgramsValidator_InvalidStatus_Fails(string status)
    {
        var query = new GetHopeSchoolProgramsQuery(Status: status, PageNumber: 1, PageSize: 20);
        var result = _programsValidator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(q => q.Status);
    }

    [Theory]
    [InlineData("invalid-sort")]
    [InlineData("id-asc")]
    public void ProgramsValidator_InvalidSortBy_Fails(string sortBy)
    {
        var query = new GetHopeSchoolProgramsQuery(SortBy: sortBy, PageNumber: 1, PageSize: 20);
        var result = _programsValidator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(q => q.SortBy);
    }
}
