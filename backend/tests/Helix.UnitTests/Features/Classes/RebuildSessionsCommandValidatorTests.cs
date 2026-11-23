using Helix.Application.Features.Classes.Commands.RebuildSessions;
using Helix.Application.Features.Classes.Common;

namespace Helix.UnitTests.Features.Classes;

public class RebuildSessionsCommandValidatorTests
{
    private readonly RebuildSessionsCommandValidator _validator = new();

    [Fact]
    public void Validate_WithValidClassVersionAndHttpsMeetingLink_IsValid()
    {
        var command = CreateCommand(meetingLink: "https://meet.example.com/class-1");

        var result = _validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Validate_WhenClassIdIsNotPositive_IsInvalid(long classId)
    {
        var command = CreateCommand(classId: classId);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "ClassId");
    }

    [Fact]
    public void Validate_WhenExpectedClassVersionIsMissing_IsInvalid()
    {
        var command = CreateCommand(expectedClassUpdatedAt: DateTimeOffset.MinValue);

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "ExpectedClassUpdatedAt");
    }

    [Fact]
    public void Validate_WhenMeetingLinkIsNotHttpOrHttps_IsInvalid()
    {
        var command = CreateCommand(meetingLink: "ftp://meet.example.com/class-1");

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "MeetingLink");
    }

    [Fact]
    public void Validate_WhenMeetingLinkExceedsMaximumLength_IsInvalid()
    {
        var command = CreateCommand(meetingLink: $"https://example.com/{new string('a', 500)}");

        var result = _validator.Validate(command);

        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "MeetingLink");
    }

    [Fact]
    public void Validate_WithBlankOptionalMeetingLink_IsValid()
    {
        var command = CreateCommand(meetingLink: "  ");

        var result = _validator.Validate(command);

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenSessionPlanVersionIsMissing_IsInvalid()
    {
        var result = _validator.Validate(CreateCommand() with { ExpectedSessionsVersion = null });
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, error => error.PropertyName == "ExpectedSessionsVersion");
    }

    private static RebuildSessionsCommand CreateCommand(
        long classId = 1,
        DateTimeOffset? expectedClassUpdatedAt = null,
        string? meetingLink = null) =>
        new(
            classId,
            expectedClassUpdatedAt ?? new DateTimeOffset(2026, 9, 1, 8, 0, 0, TimeSpan.Zero),
            meetingLink,
            null,
            ClassSessionPlan.SessionsVersion([]));
}
