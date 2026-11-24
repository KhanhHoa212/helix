using FluentValidation.TestHelper;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolStudentsTracking;

namespace Helix.UnitTests.Features.HopeSchool;

public class HopeSchoolValidatorTests
{
    private readonly GetHopeSchoolStudentsTrackingQueryValidator _trackingValidator = new();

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
}
