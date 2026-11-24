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
    public async Task Handle_WhenOnlyGoalsAndSkillsAreSent_KeepsTheStoredLevelAndDevicesAndMarksTheProfileReviewed()
    {
        // Arrange: the goals card on the proficiency page sends goals and focus skills only.
        var profile = new LearningProfile
        {
            Id = 5, StudentId = 10, LearningGoals = "Old", SelfAssessedLevel = "A2", TargetSkills = "[1]", DeviceAvailability = "[\"Laptop\"]"
        };
        var (handler, _) = Create([profile]);

        // Act
        var result = await handler.Handle(new UpdateProfileCommand("  Speak with confidence  ", null, "[]", null), CancellationToken.None);

        // Assert
        Assert.True(result.IsCompleted);
        Assert.Equal("Speak with confidence", profile.LearningGoals);
        Assert.Equal("[]", profile.TargetSkills);
        Assert.Equal("A2", profile.SelfAssessedLevel);
        Assert.Equal("[\"Laptop\"]", profile.DeviceAvailability);
    }

    [Fact]
    public async Task Handle_WhenNoProfileExists_CreatesOneWithNormalizedSkills()
    {
        var profiles = new List<LearningProfile>();
        var (handler, db) = Create(profiles);

        await handler.Handle(new UpdateProfileCommand("", null, "[3,1,3]", null), CancellationToken.None);

        var created = Assert.Single(profiles);
        Assert.Equal((10L, (string?)null, "[1,3]"), (created.StudentId, created.LearningGoals, created.TargetSkills));
        db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    private static (UpdateProfileCommandHandler Handler, Mock<IApplicationDbContext> Db) Create(List<LearningProfile> profiles)
    {
        var db = new Mock<IApplicationDbContext>();
        var set = profiles.BuildMockDbSet();
        set.Setup(s => s.Add(It.IsAny<LearningProfile>())).Callback<LearningProfile>(profiles.Add);
        db.Setup(c => c.LearningProfiles).Returns(set.Object);
        db.Setup(c => c.SkillAreas).Returns(new List<SkillArea> { new() { Id = 1, Name = "Reading" }, new() { Id = 3, Name = "Grammar" } }
            .BuildMockDbSet().Object);
        db.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var user = new Mock<ICurrentUserService>();
        user.SetupGet(u => u.UserId).Returns("10");
        return (new UpdateProfileCommandHandler(db.Object, user.Object), db);
    }
}
