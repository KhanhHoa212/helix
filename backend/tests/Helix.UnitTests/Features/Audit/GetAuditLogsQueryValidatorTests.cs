using FluentValidation.TestHelper;
using Helix.Application.Features.Audit.Queries.GetAuditLogs;

namespace Helix.UnitTests.Features.Audit;

public class GetAuditLogsQueryValidatorTests
{
    private readonly GetAuditLogsQueryValidator _validator = new();

    [Fact]
    public void Validate_WhenPageNumberIsZeroOrNegative_HasValidationError()
    {
        var result = _validator.TestValidate(new GetAuditLogsQuery(PageNumber: 0));
        result.ShouldHaveValidationErrorFor(x => x.PageNumber);
    }

    [Fact]
    public void Validate_WhenPageSizeExceedsMaxBound_HasValidationError()
    {
        var result = _validator.TestValidate(new GetAuditLogsQuery(PageSize: 101));
        result.ShouldHaveValidationErrorFor(x => x.PageSize);
    }

    [Fact]
    public void Validate_WhenToIsBeforeFrom_HasValidationError()
    {
        var now = DateTimeOffset.UtcNow;
        var result = _validator.TestValidate(new GetAuditLogsQuery(From: now, To: now.AddDays(-1)));
        result.ShouldHaveValidationErrorFor(x => x.To);
    }

    [Fact]
    public void Validate_WhenActionExceedsMaxLength_HasValidationError()
    {
        var result = _validator.TestValidate(new GetAuditLogsQuery(Action: new string('A', 101)));
        result.ShouldHaveValidationErrorFor(x => x.Action);
    }

    [Fact]
    public void Validate_WhenSearchTermExceedsMaxLength_HasValidationError()
    {
        var result = _validator.TestValidate(new GetAuditLogsQuery(SearchTerm: new string('A', 201)));
        result.ShouldHaveValidationErrorFor(x => x.SearchTerm);
    }

    [Fact]
    public void Validate_WhenSearchTermIsValid_PassesValidation()
    {
        var result = _validator.TestValidate(new GetAuditLogsQuery(SearchTerm: "nguyen huu"));
        result.ShouldNotHaveAnyValidationErrors();
    }

    [Fact]
    public void Validate_WhenValidParams_PassesValidation()
    {
        var now = DateTimeOffset.UtcNow;
        var result = _validator.TestValidate(new GetAuditLogsQuery(
            ActorUserId: 1, Action: "User.Created", From: now.AddDays(-7), To: now, PageNumber: 1, PageSize: 20));
        result.ShouldNotHaveAnyValidationErrors();
    }
}
