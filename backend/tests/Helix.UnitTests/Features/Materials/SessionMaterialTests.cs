using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Commands.AttachSessionMaterial;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Materials;

public class SessionMaterialTests
{
    [Fact]
    public async Task Attach_SameClass_ReusesExistingMaterialRecord()
    {
        var fixture = CreateFixture(materialClassId: 10);

        var result = await fixture.Handler.Handle(new AttachSessionMaterialCommand(1, 7, 2), CancellationToken.None);

        Assert.Equal(7, result.Material.Id);
        Assert.Equal((short)2, result.DisplayOrder);
        Assert.Single(fixture.Links);
    }

    [Fact]
    public async Task Attach_OwnMaterialFromDifferentClass_ReusesMaterial()
    {
        var fixture = CreateFixture(materialClassId: 11);

        var result = await fixture.Handler.Handle(
            new AttachSessionMaterialCommand(1, 7, 0), CancellationToken.None);

        Assert.Equal(7, result.Material.Id);
        Assert.Single(fixture.Links);
    }

    [Fact]
    public async Task Attach_MaterialOwnedByAnotherMentor_ThrowsNotFound()
    {
        var fixture = CreateFixture(materialClassId: 10, materialOwnerId: 8);

        var exception = await Record.ExceptionAsync(() => fixture.Handler.Handle(
            new AttachSessionMaterialCommand(1, 7, 0), CancellationToken.None));

        Assert.IsType<NotFoundException>(exception);
        Assert.Empty(fixture.Links);
    }

    [Fact]
    public async Task Attach_DatabaseFailure_IsNotMisreportedAsDuplicate()
    {
        var fixture = CreateFixture(materialClassId: 10);
        var failure = new Microsoft.EntityFrameworkCore.DbUpdateException("Database unavailable");
        fixture.Context.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(failure);

        var error = await Record.ExceptionAsync(() => fixture.Handler.Handle(new(1, 7, 0), default));

        Assert.Same(failure, error);
    }

    [Fact]
    public async Task Attach_ValidRequest_EnqueuesMaterialAddedNotificationAndDispatches()
    {
        var fixture = CreateFixture(materialClassId: 10);
        var studentEnrollment = new Enrollment { Id = 101, ClassId = 10, StudentId = 55, Status = EnrollmentStatus.Active };
        fixture.Context.SetupGet(item => item.Enrollments)
            .Returns(MockDbSetFactory.Create(new List<Enrollment> { studentEnrollment }).Object);

        await fixture.Handler.Handle(new AttachSessionMaterialCommand(1, 7, 0), CancellationToken.None);

        fixture.Publisher.Verify(p => p.EnqueueMany(
            It.Is<IEnumerable<long>>(ids => ids.Contains(55)),
            NotificationType.MaterialAdded,
            "Tài liệu học tập mới",
            It.Is<string>(c => c.Contains("Lesson")),
            "/student/courses"), Times.Once);

        fixture.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    private static Fixture CreateFixture(long materialClassId, long materialOwnerId = 2)
    {
        var mentor = new User { Id = 2, Role = UserRole.Mentor, Status = UserStatus.Active };
        var classEntity = new Class { Id = 10, MentorId = mentor.Id };
        var session = new Session { Id = 1, ClassId = classEntity.Id, Class = classEntity, MentorId = 2, Status = SessionStatus.Upcoming };
        var skill = new SkillArea { Id = 3, Name = "Reading" };
        var material = new Material
        {
            Id = 7,
            ClassId = materialClassId,
            SkillAreaId = skill.Id,
            SkillArea = skill,
            Title = "Lesson",
            FileUrl = "materials/lesson.pdf",
            FileType = FileType.Pdf,
            UploadedBy = materialOwnerId
        };
        var links = new List<SessionMaterial>();
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(item => item.Users).Returns(MockDbSetFactory.Create(new List<User> { mentor }).Object);
        context.SetupGet(item => item.Sessions).Returns(MockDbSetFactory.Create(new List<Session> { session }).Object);
        context.SetupGet(item => item.Materials).Returns(MockDbSetFactory.Create(new List<Material> { material }).Object);
        context.SetupGet(item => item.SessionMaterials).Returns(MockDbSetFactory.Create(links).Object);
        context.SetupGet(item => item.Enrollments).Returns(MockDbSetFactory.Create(new List<Enrollment>()).Object);
        context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(item => item.IsAuthenticated).Returns(true);
        currentUser.SetupGet(item => item.UserId).Returns(mentor.Id.ToString());
        var publisher = new Mock<IAppNotificationPublisher>();

        return new Fixture(
            context,
            links,
            publisher,
            new AttachSessionMaterialCommandHandler(context.Object, currentUser.Object, publisher.Object));
    }

    private sealed record Fixture(
        Mock<IApplicationDbContext> Context,
        IList<SessionMaterial> Links,
        Mock<IAppNotificationPublisher> Publisher,
        AttachSessionMaterialCommandHandler Handler);
}
