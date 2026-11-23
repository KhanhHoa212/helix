using Helix.API.Controllers;
using Helix.Application.Features.AiFeedback.Commands.ApproveQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.GenerateExerciseFeedback;
using Helix.Application.Features.AiFeedback.Commands.RegenerateQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.RejectQuestionFeedback;
using Helix.Application.Features.AiFeedback.Commands.UpdateQuestionFeedback;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Queries.GetExerciseFeedbackStatus;
using Helix.Application.Features.AiFeedback.Queries.GetFeedbackVersionHistory;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.AiFeedback;

public class ExerciseFeedbackControllerTests
{
    private readonly Mock<IMediator> _mediator = new();
    private readonly ExerciseFeedbackController _controller;

    public ExerciseFeedbackControllerTests()
    {
        _controller = new ExerciseFeedbackController(_mediator.Object);
    }

    [Fact]
    public async Task GetStatus_DispatchesQuery_ReturnsOk()
    {
        var summary = new ExerciseFeedbackSummaryDto(
            10,
            new FeedbackCountSummaryDto(1, 1, 0, 0, 0),
            new List<FeedbackItemDto>()
        );
        _mediator.Setup(m => m.Send(It.Is<GetExerciseFeedbackStatusQuery>(q => q.AssignmentId == 10), It.IsAny<CancellationToken>()))
            .ReturnsAsync(summary);

        var result = await _controller.GetStatus(10, CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(summary, okResult.Value);
    }

    [Fact]
    public async Task Generate_DispatchesCommand_ReturnsOk()
    {
        var expectedResult = new GenerateFeedbackResultDto(2, 0, new List<string> { "q1", "q2" }, new List<string>(), new List<string>());
        _mediator.Setup(m => m.Send(It.Is<GenerateExerciseFeedbackCommand>(c => c.AssignmentId == 10), It.IsAny<CancellationToken>()))
            .ReturnsAsync(expectedResult);

        var request = new GenerateFeedbackRequest(new List<string> { "q1", "q2" });
        var result = await _controller.Generate(10, request, CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(expectedResult, okResult.Value);
    }

    [Fact]
    public async Task GetHistory_DispatchesQuery_ReturnsOk()
    {
        var versions = new List<FeedbackVersionDto>
        {
            new(1, "{}", "pending", "ai", 5, "Mentor", FeedbackChangeType.AiGenerated, null, DateTimeOffset.UtcNow)
        };
        _mediator.Setup(m => m.Send(It.Is<GetFeedbackVersionHistoryQuery>(q => q.AssignmentId == 10 && q.QuestionId == "q1"), It.IsAny<CancellationToken>()))
            .ReturnsAsync(versions);

        var result = await _controller.GetHistory(10, "q1", null, null, CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(versions, okResult.Value);
    }

    [Fact]
    public async Task Update_DispatchesCommand_ReturnsOk()
    {
        var item = new FeedbackItemDto("q1", QuestionFeedbackStatus.Pending, "mentor", "{}", null, 1, null, null, null, null, 1, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
        _mediator.Setup(m => m.Send(It.Is<UpdateQuestionFeedbackCommand>(c => c.AssignmentId == 10 && c.QuestionId == "q1" && c.ContentJson == "{}"), It.IsAny<CancellationToken>()))
            .ReturnsAsync(item);

        var result = await _controller.Update(10, "q1", new UpdateFeedbackRequest("{}"), CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(item, okResult.Value);
    }

    [Fact]
    public async Task Approve_DispatchesCommand_ReturnsOk()
    {
        var item = new FeedbackItemDto("q1", QuestionFeedbackStatus.Approved, "ai", "{}", null, 1, 5, "Mentor", DateTimeOffset.UtcNow, null, 2, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
        _mediator.Setup(m => m.Send(It.Is<ApproveQuestionFeedbackCommand>(c => c.AssignmentId == 10 && c.QuestionId == "q1"), It.IsAny<CancellationToken>()))
            .ReturnsAsync(item);

        var result = await _controller.Approve(10, "q1", CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(item, okResult.Value);
    }

    [Fact]
    public async Task Reject_DispatchesCommand_ReturnsOk()
    {
        var item = new FeedbackItemDto("q1", QuestionFeedbackStatus.Rejected, "ai", "{}", null, 1, null, null, null, "Bad explanation", 2, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
        _mediator.Setup(m => m.Send(It.Is<RejectQuestionFeedbackCommand>(c => c.AssignmentId == 10 && c.QuestionId == "q1" && c.Reason == "Bad explanation"), It.IsAny<CancellationToken>()))
            .ReturnsAsync(item);

        var result = await _controller.Reject(10, "q1", new RejectFeedbackRequest("Bad explanation"), CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(item, okResult.Value);
    }

    [Fact]
    public async Task Regenerate_DispatchesCommand_ReturnsOk()
    {
        var item = new FeedbackItemDto("q1", QuestionFeedbackStatus.Pending, "ai", "{}", "gemini-2.5-flash", 2, null, null, null, null, 2, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
        _mediator.Setup(m => m.Send(It.Is<RegenerateQuestionFeedbackCommand>(c => c.AssignmentId == 10 && c.QuestionId == "q1" && c.Force), It.IsAny<CancellationToken>()))
            .ReturnsAsync(item);

        var result = await _controller.Regenerate(10, "q1", new RegenerateFeedbackRequest(Force: true), CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(item, okResult.Value);
    }
}
