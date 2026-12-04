using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentProfile.Commands.UpdateProfile;
using Helix.Domain.Entities;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.StudentProfile;

public class UpdateProfileCommandHandlerTests
{
    [Fact]
    public async Task Handle_ReplacesGoalsAndSkills_TrimmingGoalsAndStoringNoSkillsAsAnEmptyArray()
    {
        // Arrange: the goals card on the proficiency page sends goals and focus skills only.
        var profile = new LearningProfile
        {
            Id = 5, StudentId = 10, LearningGoals = "Old", TargetSkills = "[1]"
        };
        var (handler, _) = Create([profile]);

        // Act
        var result = await handler.Handle(new UpdateProfileCommand("  Speak with confidence  ", "[]"), CancellationToken.None);

        // Assert
        Assert.Equal(5, result.ProfileId);
        Assert.Equal("Speak with confidence", profile.LearningGoals);
        Assert.Equal("[]", profile.TargetSkills);
    }

    [Fact]
    public async Task Handle_WhenNoProfileExists_CreatesOneWithNormalizedSkills()
    {
        var profiles = new List<LearningProfile>();
        var (handler, db) = Create(profiles);

        await handler.Handle(new UpdateProfileCommand("", "[3,1,3]"), CancellationToken.None);

        var created = Assert.Single(profiles);
        Assert.Equal((10L, (string?)null, "[1,3]"), (created.StudentId, created.LearningGoals, created.TargetSkills));
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(null, "[1]", null, "[1]")]
    [InlineData("Read every day", null, "Read every day", "[]")]
    [InlineData("   ", "[1]", null, "[1]")]
    [InlineData("Read every day", "[3,1,3]", "Read every day", "[1,3]")]
    [InlineData("Read every day", "[\"Grammar\",\"Reading\"]", "Read every day", "[1,3]")]
    [InlineData("Old", "[1]", "Old", "[1]")]
    public async Task Handle_WithExistingProfile_NormalizesInputAndPreservesProfileId(
        string? goals, string? skills, string? expectedGoals, string expectedSkills)
    {
        var profile = new LearningProfile { Id = 5, StudentId = 10, LearningGoals = "Old", TargetSkills = "[1]" };
        var (handler, db) = Create([profile]);

        var result = await handler.Handle(new UpdateProfileCommand(goals, skills), CancellationToken.None);

        Assert.Equal(5, result.ProfileId);
        Assert.Equal(expectedGoals, profile.LearningGoals);
        Assert.Equal(expectedSkills, profile.TargetSkills);
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData("[999]", "Target skills contain unknown skill IDs.")]
    [InlineData("[\"Public Speaking\"]", "Target skills contain unknown skill names.")]
    public async Task Handle_WithUnknownSkill_RejectsWithoutSaving(string skills, string expectedMessage)
    {
        var profile = new LearningProfile { Id = 5, StudentId = 10, TargetSkills = "[1]" };
        var (handler, db) = Create([profile]);

        var error = await Assert.ThrowsAsync<FluentValidation.ValidationException>(() =>
            handler.Handle(new UpdateProfileCommand("Read every day", skills), CancellationToken.None));

        Assert.Equal(expectedMessage, error.Message);
        Assert.Equal("[1]", profile.TargetSkills);
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("not-a-student-id")]
    public async Task Handle_WithInvalidIdentity_RejectsWithoutSaving(string? userId)
    {
        var profiles = new List<LearningProfile>();
        var (handler, db) = Create(profiles, userId);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            handler.Handle(new UpdateProfileCommand("Read every day", "[1]"), CancellationToken.None));

        Assert.Empty(profiles);
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static (UpdateProfileCommandHandler Handler, Mock<IApplicationDbContext> Db) Create(List<LearningProfile> profiles, string? userId = "10")
    {
        var db = new Mock<IApplicationDbContext>();
        var set = profiles.BuildMockDbSet();
        set.Setup(s => s.Add(It.IsAny<LearningProfile>())).Callback<LearningProfile>(profiles.Add);
        db.Setup(c => c.LearningProfiles).Returns(set.Object);
        db.Setup(c => c.SkillAreas).Returns(new List<SkillArea> { new() { Id = 1, Name = "Reading" }, new() { Id = 3, Name = "Grammar" } }
            .BuildMockDbSet().Object);
        db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.UserId).Returns(userId);
        return (new UpdateProfileCommandHandler(db.Object, user.Object), db);
    }
}
