using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Materials.Queries.GetClassSessionMaterials;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Materials;

public class GetClassSessionMaterialsTests
{
    [Fact]
    public async Task Handle_EnrolledStudent_ReturnsOrderedMaterialsExcludingCancelledSessions()
    {
        var student = new User { Id = 10, Role = UserRole.Student, Status = UserStatus.Active };
        var skill = new SkillArea { Id = 1, Name = "Reading" };
        var classEntity = new Class { Id = 43, Name = "AWR-01", MentorId = 2 };
        classEntity.Enrollments.Add(new Enrollment { StudentId = 10, ClassId = 43, Status = EnrollmentStatus.Active });

        var s1 = new Session { Id = 101, ClassId = 43, SessionDate = new DateOnly(2026, 10, 1), StartTime = new TimeOnly(9, 0), Status = SessionStatus.Done };
        var s2 = new Session { Id = 102, ClassId = 43, SessionDate = new DateOnly(2026, 10, 5), StartTime = new TimeOnly(9, 0), Status = SessionStatus.Cancelled };
        var s3 = new Session { Id = 103, ClassId = 43, SessionDate = new DateOnly(2026, 10, 8), StartTime = new TimeOnly(9, 0), Status = SessionStatus.Upcoming };

        var m1 = new Material { Id = 1, Title = "Slide 1", FileType = FileType.Pdf, SkillAreaId = 1, SkillArea = skill, ClassId = 43, UploadedBy = 2 };
        var m2 = new Material { Id = 2, Title = "Cancelled Slide", FileType = FileType.Pdf, SkillAreaId = 1, SkillArea = skill, ClassId = 43, UploadedBy = 2 };
        var m3 = new Material { Id = 3, Title = "Audio 3", FileType = FileType.Audio, SkillAreaId = 1, SkillArea = skill, ClassId = 43, UploadedBy = 2 };

        s1.SessionMaterials.Add(new SessionMaterial { SessionId = 101, Session = s1, MaterialId = 1, Material = m1, DisplayOrder = 0 });
        s2.SessionMaterials.Add(new SessionMaterial { SessionId = 102, Session = s2, MaterialId = 2, Material = m2, DisplayOrder = 0 });
        s3.SessionMaterials.Add(new SessionMaterial { SessionId = 103, Session = s3, MaterialId = 3, Material = m3, DisplayOrder = 1, IsPostSession = true });
        classEntity.Sessions.Add(s3);
        classEntity.Sessions.Add(s2);
        classEntity.Sessions.Add(s1);

        var handler = CreateHandler(student, new List<Class> { classEntity });

        var result = await handler.Handle(new GetClassSessionMaterialsQuery(43), CancellationToken.None);

        Assert.Equal(2, result.Count);
        var list = result.ToList();
        Assert.Equal(101, list[0].SessionId);
        Assert.Equal("Slide 1", list[0].Material.Title);
        Assert.Equal(103, list[1].SessionId);
        Assert.True(list[1].IsPostSession);
    }

    [Fact]
    public async Task Handle_SubstituteMentor_ReturnsOnlyOwnSessionMaterials()
    {
        var subMentor = new User { Id = 77, Role = UserRole.Mentor, Status = UserStatus.Active };
        var skill = new SkillArea { Id = 1, Name = "Speaking" };
        var classEntity = new Class { Id = 43, Name = "AWR-01", MentorId = 2 };

        var ownSession = new Session { Id = 201, ClassId = 43, MentorId = 77, SessionDate = new DateOnly(2026, 10, 1), StartTime = new TimeOnly(9, 0), Status = SessionStatus.Upcoming };
        var otherSession = new Session { Id = 202, ClassId = 43, MentorId = 2, SessionDate = new DateOnly(2026, 10, 2), StartTime = new TimeOnly(9, 0), Status = SessionStatus.Upcoming };

        var m1 = new Material { Id = 11, Title = "Sub Slide", FileType = FileType.Pdf, SkillAreaId = 1, SkillArea = skill, ClassId = 43, UploadedBy = 77 };
        var m2 = new Material { Id = 12, Title = "Primary Slide", FileType = FileType.Pdf, SkillAreaId = 1, SkillArea = skill, ClassId = 43, UploadedBy = 2 };

        ownSession.SessionMaterials.Add(new SessionMaterial { SessionId = 201, Session = ownSession, MaterialId = 11, Material = m1, DisplayOrder = 0 });
        otherSession.SessionMaterials.Add(new SessionMaterial { SessionId = 202, Session = otherSession, MaterialId = 12, Material = m2, DisplayOrder = 0 });
        classEntity.Sessions.Add(ownSession);
        classEntity.Sessions.Add(otherSession);

        var handler = CreateHandler(subMentor, new List<Class> { classEntity });

        var result = await handler.Handle(new GetClassSessionMaterialsQuery(43), CancellationToken.None);

        var single = Assert.Single(result);
        Assert.Equal(201, single.SessionId);
        Assert.Equal("Sub Slide", single.Material.Title);
    }

    [Fact]
    public async Task Handle_UnenrolledStudent_ThrowsForbidden()
    {
        var student = new User { Id = 99, Role = UserRole.Student, Status = UserStatus.Active };
        var classEntity = new Class { Id = 43, Name = "AWR-01", MentorId = 2 };
        var handler = CreateHandler(student, new List<Class> { classEntity });

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetClassSessionMaterialsQuery(43), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_MissingClass_ThrowsNotFound()
    {
        var student = new User { Id = 10, Role = UserRole.Student, Status = UserStatus.Active };
        var handler = CreateHandler(student, new List<Class>());

        await Assert.ThrowsAsync<NotFoundException>(() =>
            handler.Handle(new GetClassSessionMaterialsQuery(999), CancellationToken.None));
    }

    [Fact]
    public void Validator_NonPositiveClassId_Fails()
    {
        var result = new GetClassSessionMaterialsQueryValidator().Validate(new GetClassSessionMaterialsQuery(0));
        Assert.False(result.IsValid);
    }

    private static GetClassSessionMaterialsQueryHandler CreateHandler(User actor, List<Class> classes)
    {
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Users).Returns(MockDbSetFactory.Create(new List<User> { actor }).Object);
        context.SetupGet(c => c.Classes).Returns(MockDbSetFactory.Create(classes).Object);

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.SetupGet(u => u.IsAuthenticated).Returns(true);
        currentUser.SetupGet(u => u.UserId).Returns(actor.Id.ToString());

        return new GetClassSessionMaterialsQueryHandler(context.Object, currentUser.Object);
    }
}
