using Helix.Application.Features.Sessions.Commands.ChangeSessionStatus;
using Helix.Application.Features.Sessions.Commands.UpdateSessionSchedule;
using Helix.Application.Features.Sessions.Commands.UpdateSessionTeachingDetails;
using Helix.Application.Features.Sessions.Queries.GetSessions;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.Sessions;

public class SessionMutationValidatorTests
{
    [Fact]
    public void UpdateSchedule_WhenEndIsNotAfterStart_IsInvalid()
    {
        // Arrange
        var validator = new UpdateSessionScheduleCommandValidator();
        var command = new UpdateSessionScheduleCommand(
            1, 2, new DateOnly(2026, 9, 20), new TimeOnly(10, 0), new TimeOnly(10, 0),
            "https://meet.example.com/room", DateTimeOffset.UtcNow);

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public void UpdateTeachingDetails_WhenRecordingLinkUsesHttp_IsInvalid()
    {
        // Arrange
        var validator = new UpdateSessionTeachingDetailsCommandValidator();
        var command = new UpdateSessionTeachingDetailsCommand(
            1, null, "http://example.com/video", null, DateTimeOffset.UtcNow);

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public void ChangeStatus_WhenTargetIsUpcoming_IsInvalid()
    {
        // Arrange
        var validator = new ChangeSessionStatusCommandValidator();
        var command = new ChangeSessionStatusCommand(1, SessionStatus.Upcoming, DateTimeOffset.UtcNow);

        // Act
        var result = validator.Validate(command);

        // Assert
        Assert.False(result.IsValid);
    }

    [Fact]
    public void GetSessions_WhenPageSizeExceedsLimit_IsInvalid()
    {
        // Arrange
        var validator = new GetSessionsQueryValidator();
        var query = new GetSessionsQuery(PageSize: 101);

        // Act
        var result = validator.Validate(query);

        // Assert
        Assert.False(result.IsValid);
    }
}
