using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.Classes.Queries.GetClassStudentProficiency;
using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class GetClassStudentProficiencyQueryTests
{
    [Fact]
    public async Task Handle_PrimaryMentor_ReturnsLevelFourSkillsAndLearningGoals()
    {
        var dto = await new Fixture().Handle(classId: 10, studentId: 30, actorId: 2);

        Assert.Equal("B1", dto.CurrentLevel);
        Assert.Equal("A2", dto.LatestLevel);
        Assert.True(dto.LevelHolding);
        Assert.Equal(new DateTimeOffset(2026, 11, 10, 0, 0, 0, TimeSpan.Zero), dto.MeasuredAt);
        Assert.Equal(["Grammar", "Vocabulary", "Reading", "Listening"], dto.SkillLevels.Select(s => s.Skill));
        var grammar = dto.SkillLevels.Single(s => s.Skill == "Grammar");
        Assert.Equal("B1", grammar.Level);
        Assert.Equal(0.85m, grammar.Confidence);
        Assert.Equal(["Pass B1 exit test", "Improve speaking fluency"], dto.LearningGoals);
        Assert.Equal(["Speaking", "Grammar"], dto.TargetSkills);
    }

    [Fact]
    public async Task Handle_StudentWithoutPlacementOrGoals_ReturnsUnmeasuredDefaults()
    {
        var dto = await new Fixture(hasProficiencyData: false).Handle(classId: 10, studentId: 30, actorId: 2);

        Assert.Null(dto.CurrentLevel);
        Assert.Null(dto.LatestLevel);
        Assert.False(dto.LevelHolding);
        Assert.Null(dto.MeasuredAt);
        Assert.Equal(4, dto.SkillLevels.Count);
        Assert.All(dto.SkillLevels, skill =>
        {
            Assert.Null(skill.Level);
            Assert.Equal("NoData", skill.Status);
        });
        Assert.Empty(dto.LearningGoals);
        Assert.Empty(dto.TargetSkills);
    }

    [Fact]
    public async Task Handle_MentorOfAnotherClass_ThrowsForbidden()
    {
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new Fixture().Handle(classId: 10, studentId: 30, actorId: 3));
    }

    [Fact]
    public async Task Handle_SubstituteMentorNotAssignedToClass_ThrowsForbidden()
    {
        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            new Fixture().Handle(classId: 10, studentId: 30, actorId: 4));
    }

    [Fact]
    public async Task Handle_DroppedOrForeignStudent_ThrowsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() =>
            new Fixture().Handle(classId: 10, studentId: 31, actorId: 2));
        await Assert.ThrowsAsync<NotFoundException>(() =>
            new Fixture().Handle(classId: 10, studentId: 999, actorId: 2));
    }

    private sealed class Fixture
    {
        private readonly GetClassStudentProficiencyQueryHandler _handler;
        private readonly Mock<ICurrentUserService> _user = new();

        public Fixture(bool hasProficiencyData = true)
        {
            var users = new List<User>
            {
                new() { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active },
                new() { Id = 3, Role = UserRole.Mentor, Status = UserStatus.Active },
                new() { Id = 4, Role = UserRole.Mentor, Status = UserStatus.Active },
            };
            var cls = new Class
            {
                Id = 10,
                Name = "B1 Intensive",
                MentorId = 2,
                Sessions = new List<Session>
                {
                    new() { Id = 1, ClassId = 10, MentorId = 4, Status = SessionStatus.Upcoming }
                }
            };
            var enrollments = new List<Enrollment>
            {
                new() { Id = 1, ClassId = 10, StudentId = 30, Student = new User { Id = 30, FullName = "Nguyen An" }, Status = EnrollmentStatus.Active },
                new() { Id = 2, ClassId = 10, StudentId = 31, Student = new User { Id = 31, FullName = "Dropped Student" }, Status = EnrollmentStatus.Dropped },
            };

            var skillAreas = new List<SkillArea>
            {
                new() { Id = 1, Name = "Grammar" },
                new() { Id = 2, Name = "Speaking" },
            };

            var memories = new List<StudentAiMemory>();
            var profiles = new List<LearningProfile>();
            var attempts = new List<AssessmentAttempt>();
            var estimates = new List<ResultEstimate>();

            if (hasProficiencyData)
            {
                var doc = new
                {
                    version = 2,
                    computedAt = new DateTimeOffset(2026, 11, 10, 0, 0, 0, TimeSpan.Zero),
                    ledgerRows = 4,
                    skills = new object[]
                    {
                        new
                        {
                            skill = "Grammar",
                            status = "Solid",
                            score = 0.82m,
                            confidence = 0.85m,
                            evidenceCount = 8,
                            lastEvidenceAt = new DateTimeOffset(2026, 11, 10, 0, 0, 0, TimeSpan.Zero),
                            measured = new
                            {
                                band = "B1",
                                source = "Placement",
                                at = new DateTimeOffset(2026, 11, 10, 0, 0, 0, TimeSpan.Zero),
                                heldBand = (string?)null
                            }
                        },
                        new
                        {
                            skill = "Vocabulary",
                            status = "Developing",
                            score = 0.55m,
                            confidence = 0.45m,
                            evidenceCount = 3,
                            lastEvidenceAt = new DateTimeOffset(2026, 11, 10, 0, 0, 0, TimeSpan.Zero),
                            measured = (object?)null
                        }
                    },
                    strongestSkill = (object?)null,
                    weakestSkill = (object?)null
                };

                memories.Add(new StudentAiMemory
                {
                    Id = 1,
                    StudentId = 30,
                    SkillMasteryJson = JsonSerializer.Serialize(doc),
                });
                profiles.Add(new LearningProfile
                {
                    Id = 1,
                    StudentId = 30,
                    LearningGoals = "Pass B1 exit test\nImprove speaking fluency",
                    TargetSkills = "[1, 2]"
                });
                attempts.AddRange(
                [
                    new AssessmentAttempt { Id = 501, StudentId = 30, Status = AttemptStatus.Graded },
                    new AssessmentAttempt { Id = 502, StudentId = 30, Status = AttemptStatus.Graded },
                ]);
                estimates.AddRange(
                [
                    new ResultEstimate
                    {
                        Id = 601, AttemptId = 501, IsCurrent = true, EstimatedCefr = "B1",
                        EstimationStatus = "Estimated",
                        MethodVersion = AdaptivePlacementPolicy.AlgorithmV3,
                        CreatedAt = new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero)
                    },
                    new ResultEstimate
                    {
                        Id = 602, AttemptId = 502, IsCurrent = true, EstimatedCefr = "A2",
                        EstimationStatus = "Estimated",
                        MethodVersion = AdaptivePlacementPolicy.AlgorithmV3,
                        CreatedAt = new DateTimeOffset(2026, 11, 10, 0, 0, 0, TimeSpan.Zero)
                    },
                ]);
            }

            var context = new Mock<IApplicationDbContext>();
            context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(users).Object);
            context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(new List<Class> { cls }).Object);
            context.SetupGet(c => c.Enrollments).Returns(MockDbSetFactory.Create(enrollments).Object);
            context.SetupGet(c => c.StudentAiMemories).Returns(MockDbSetFactory.Create(memories).Object);
            context.SetupGet(c => c.LearningProfiles).Returns(MockDbSetFactory.Create(profiles).Object);
            context.SetupGet(c => c.SkillAreas).Returns(MockDbSetFactory.Create(skillAreas).Object);
            context.SetupGet(c => c.AssessmentAttempts).Returns(MockDbSetFactory.Create(attempts).Object);
            context.SetupGet(c => c.ResultEstimates).Returns(MockDbSetFactory.Create(estimates).Object);
            context.Setup(c => c.HasCatalogAuthoringSchemaAsync(It.IsAny<CancellationToken>())).ReturnsAsync(true);

            _user.SetupGet(u => u.IsAuthenticated).Returns(true);
            _handler = new GetClassStudentProficiencyQueryHandler(context.Object, _user.Object);
        }

        public Task<ClassStudentProficiencyDto> Handle(long classId, long studentId, long actorId)
        {
            _user.SetupGet(u => u.UserId).Returns(actorId.ToString());
            return _handler.Handle(new GetClassStudentProficiencyQuery(classId, studentId), CancellationToken.None);
        }
    }
}
