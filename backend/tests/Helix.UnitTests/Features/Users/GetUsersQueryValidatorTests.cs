using FluentValidation.TestHelper;
using Helix.Application.Features.Users.Queries.GetUsers;

namespace Helix.UnitTests.Features.Users;

public class GetUsersQueryValidatorTests
{
    private readonly GetUsersQueryValidator _validator = new();

    [Fact]
    public void Validate_WhenPageNumberIsZeroOrNegative_HasValidationError()
    {
        var query = new GetUsersQuery(PageNumber: 0);
        var result = _validator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(x => x.PageNumber);
    }

    [Fact]
    public void Validate_WhenPageSizeExceedsMaxBound_HasValidationError()
    {
        var query = new GetUsersQuery(PageSize: 101);
        var result = _validator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(x => x.PageSize);
    }

    [Fact]
    public void Validate_WhenPageSizeIsZeroOrNegative_HasValidationError()
    {
        var query = new GetUsersQuery(PageSize: 0);
        var result = _validator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(x => x.PageSize);
    }

    [Fact]
    public void Validate_WhenCreatedToIsBeforeCreatedFrom_HasValidationError()
    {
        var now = DateTimeOffset.UtcNow;
        var query = new GetUsersQuery(CreatedFrom: now, CreatedTo: now.AddDays(-1));
        var result = _validator.TestValidate(query);
        result.ShouldHaveValidationErrorFor(x => x.CreatedTo);
    }

    [Fact]
    public void Validate_WhenValidParams_PassesValidation()
    {
        var now = DateTimeOffset.UtcNow;
        var query = new GetUsersQuery(CreatedFrom: now.AddDays(-7), CreatedTo: now, PageNumber: 1, PageSize: 20);
        var result = _validator.TestValidate(query);
        result.ShouldNotHaveAnyValidationErrors();
    }
}
