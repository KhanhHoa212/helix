using FluentValidation.TestHelper;
using Helix.Application.Features.Audit.Queries.ExportAuditLogs;

namespace Helix.UnitTests.Features.Audit;

public class ExportAuditLogsQueryValidatorTests
{
    private readonly ExportAuditLogsQueryValidator _validator = new();

    [Fact]
    public void Validate_WhenToIsBeforeFrom_HasValidationError()
    {
        var now = DateTimeOffset.UtcNow;
        var result = _validator.TestValidate(new ExportAuditLogsQuery(From: now, To: now.AddDays(-1)));
        result.ShouldHaveValidationErrorFor(x => x.To);
    }

    [Fact]
    public void Validate_WhenSearchTermExceedsMaxLength_HasValidationError()
    {
        var result = _validator.TestValidate(new ExportAuditLogsQuery(SearchTerm: new string('A', 201)));
        result.ShouldHaveValidationErrorFor(x => x.SearchTerm);
    }

    [Fact]
    public void Validate_WhenFormatIsOutOfRange_HasValidationError()
    {
        var result = _validator.TestValidate(new ExportAuditLogsQuery(Format: (ExportFormat)99));
        result.ShouldHaveValidationErrorFor(x => x.Format);
    }

    [Fact]
    public void Validate_WhenValidFilters_PassesValidation()
    {
        var now = DateTimeOffset.UtcNow;
        var result = _validator.TestValidate(new ExportAuditLogsQuery(
            ActorUserId: 1, Action: "User.Created", EntityType: "User",
            From: now.AddDays(-7), To: now, SearchTerm: "nguyen"));
        result.ShouldNotHaveAnyValidationErrors();
    }
}
