using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Submissions.Queries.GetSubmissionById;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Submissions;

public class GetSubmissionDetailTests
{
    [Theory]
    [InlineData(UserRole.Mentor, SubmissionStatus.Submitted, true, true)]
    [InlineData(UserRole.Student, SubmissionStatus.Graded, false, false)]
    [InlineData(UserRole.Student, SubmissionStatus.Returned, true, false)]
    public async Task Detail_AuthorizedActor_ReturnsWorkAndOnlyVisibleGrade(UserRole role, SubmissionStatus status, bool visibleGrade, bool visibleSuggestion)
    {
        var actor = new User { Id = role == UserRole.Mentor ? 2 : 3, Role = role, Status = UserStatus.Active };
        var submission = new Submission
        {
            Id = 5, StudentId = 3, Student = new User { FullName = "Student A" },
            Assignment = new Assignment { Title = "Essay", Class = new Class { MentorId = 2 } },
            TextResponse = "Student's actual response", Status = status, ExerciseSuggestedScore = 5,
            Files = [new SubmissionFile { Id = 9, FileName = "essay.pdf", FileSize = 100 }],
            Grades = [new Grade { Id = 10, Score = 8, Feedback = "Reviewed", IsCurrent = true }]
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> { submission }).Object);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(actor.Id.ToString());

        var result = await new GetSubmissionByIdQueryHandler(context.Object, currentUser.Object)
            .Handle(new GetSubmissionByIdQuery(5), CancellationToken.None);

        Assert.Equal(submission.TextResponse, result.TextResponse);
        Assert.Equal("essay.pdf", Assert.Single(result.Files).FileName);
        Assert.Equal(visibleGrade, result.CurrentGrade is not null);
        Assert.Equal(visibleSuggestion, result.ExerciseSuggestedScore is not null);
    }

    [Fact]
    public async Task Detail_UnassignedMentor_ThrowsForbidden()
    {
        var actor = new User { Id = 99, Role = UserRole.Mentor, Status = UserStatus.Active };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(item => item.Submissions).Returns(MockDbSetFactory.Create(new List<Submission> {
            new() { Id = 5, Student = new User(), Assignment = new Assignment { Class = new Class { MentorId = 2 } } }
        }).Object);
        var current = new Mock<ICurrentUserService>();
        current.SetupGet(item => item.IsAuthenticated).Returns(true);
        current.SetupGet(item => item.UserId).Returns("99");
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetSubmissionByIdQueryHandler(context.Object, current.Object)
            .Handle(new GetSubmissionByIdQuery(5), CancellationToken.None));
    }
}
