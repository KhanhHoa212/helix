using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ExerciseTemplates.Commands.CreateExerciseTemplate;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.ExerciseTemplates;

public class CreateExerciseTemplateTests
{
    [Fact]
    public async Task Handle_MentorUser_CreatesTemplateSuccessfully()
    {
        var fixture = CreateFixture(UserRole.Mentor);
        var command = new CreateExerciseTemplateCommand("Grammar Test 1", 1);

        var result = await fixture.Handler.Handle(command, CancellationToken.None);

        Assert.Equal("Grammar Test 1", result.Title);
        Assert.Equal("ready", result.Status);
        Assert.Single(fixture.Templates);
    }

    [Fact]
    public async Task Handle_NonMentorUser_ThrowsForbidden()
    {
        var fixture = CreateFixture(UserRole.Student);
        var command = new CreateExerciseTemplateCommand("Grammar Test 1", 1);

        var ex = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<ForbiddenAccessException>(ex);
    }

    [Fact]
    public async Task Handle_NonExistentSkillArea_ThrowsNotFound()
    {
        var fixture = CreateFixture(UserRole.Mentor, skillAreaExists: false);
        var command = new CreateExerciseTemplateCommand("Grammar Test 1", 999);

        var ex = await Record.ExceptionAsync(() => fixture.Handler.Handle(command, CancellationToken.None));

        Assert.IsType<NotFoundException>(ex);
    }

    [Theory]
    [InlineData("not-json")]
    [InlineData("null")]
    [InlineData("{\"questions\":null}")]
    [InlineData("{\"questions\":[null]}")]
    public async Task Handle_InvalidDraft_RejectsWithoutSaving(string draft)
    {
        var fixture = CreateFixture(UserRole.Mentor);
        await Assert.ThrowsAsync<ValidationException>(() => fixture.Handler.Handle(
            new CreateExerciseTemplateCommand("Quiz", 1, draft), CancellationToken.None));
        Assert.Empty(fixture.Templates);
        fixture.Context.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static Fixture CreateFixture(UserRole role, bool skillAreaExists = true)
    {
        var actor = new User { Id = 2, Role = role, Status = UserStatus.Active };
        var skill = skillAreaExists ? new SkillArea { Id = 1, Name = "Grammar" } : null;
        var templates = new List<ExerciseTemplate>();

        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(skill != null ? new List<SkillArea> { skill } : []).Object);
        context.SetupGet(c => c.ExerciseTemplates).Returns(MockDbSetFactory.Create(templates).Object);
        context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns("2");

        return new Fixture(context, new CreateExerciseTemplateCommandHandler(context.Object, currentUser.Object), templates);
    }

    private sealed record Fixture(Mock<IApplicationDbContext> Context, CreateExerciseTemplateCommandHandler Handler, List<ExerciseTemplate> Templates);
}
