using Helix.API.Controllers;
using Helix.Application.Features.AiFeedback.DTOs;
using Helix.Application.Features.AiFeedback.Queries.GetSubmissionAiFeedback;
using Helix.Application.Features.Submissions.DTOs;
using Helix.Application.Features.Submissions.Queries.GetSubmissionExerciseReview;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Xunit;

namespace Helix.UnitTests.Features.Submissions;

public class SubmissionsControllerAiEndpointsTests
{
    private readonly Mock<IMediator> _mediator = new();
    private readonly SubmissionsController _controller;

    public SubmissionsControllerAiEndpointsTests()
    {
        _controller = new SubmissionsController(_mediator.Object);
    }

    [Fact]
    public async Task GetExerciseReview_DispatchesQuery_ReturnsOk()
    {
        var expectedReview = new SubmissionExerciseReviewDto(
            SubmissionId: 555,
            AssignmentId: 10,
            AttemptNumber: 1,
            EarnedPoints: 5m,
            PossiblePoints: 10m,
            SubmittedAt: DateTimeOffset.UtcNow,
            RequiresManualGrading: false,
            Questions: new List<SubmissionExerciseQuestionReviewDto>()
        );

        _mediator.Setup(m => m.Send(
            It.Is<GetSubmissionExerciseReviewQuery>(q => q.SubmissionId == 555),
            It.IsAny<CancellationToken>()))
            .ReturnsAsync(expectedReview);

        var result = await _controller.GetExerciseReview(555, CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(expectedReview, okResult.Value);
    }

    [Fact]
    public async Task GetAiFeedback_DispatchesQuery_ReturnsOk()
    {
        var expectedAiFeedback = new SubmissionAiFeedbackDto(
            SubmissionId: 555,
            GenerationStatus: AiFeedbackGenerationStatus.Generated,
            SuggestedScore: 8m,
            OverallFeedback: "Good work.",
            PerQuestionJson: "[]",
            AiModel: "gemini-2.5-flash",
            FailureReason: null,
            GeneratedAt: DateTimeOffset.UtcNow,
            IsAiProvisional: true,
            MentorGrade: null
        );

        _mediator.Setup(m => m.Send(
            It.Is<GetSubmissionAiFeedbackQuery>(q => q.SubmissionId == 555),
            It.IsAny<CancellationToken>()))
            .ReturnsAsync(expectedAiFeedback);

        var result = await _controller.GetAiFeedback(555, CancellationToken.None);

        var okResult = Assert.IsType<OkObjectResult>(result);
        Assert.Equal(expectedAiFeedback, okResult.Value);
    }
}

