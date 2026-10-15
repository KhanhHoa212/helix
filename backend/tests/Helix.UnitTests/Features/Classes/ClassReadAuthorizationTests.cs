using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Queries.GetClasses;
using Helix.Application.Features.Classes.Queries.GetClassDetail;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using Helix.UnitTests.TestSupport;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Classes;

public class ClassReadAuthorizationTests
{
    [Theory]
    [InlineData(UserRole.Admin, 2)]
    [InlineData(UserRole.Coordinator, 2)]
    [InlineData(UserRole.Mentor, 1)]
    [InlineData(UserRole.Student, 1)]
    public async Task GetClasses_ActiveActor_FiltersBeforeCountingAndPaging(UserRole role, int count)
    {
        var context = Context();
        var actor = ClassReadTestActor.Configure(context, role, 7);
        var result = await new GetClassesQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(PageSize: 1), default);
        Assert.Equal(count, result.TotalCount);
        Assert.Single(result.Items);
        if (role is UserRole.Mentor or UserRole.Student) Assert.Equal(1, result.Items[0].Id);
    }

    [Fact]
    public async Task GetClasses_MentorSuppliesOtherMentorFilter_DoesNotExpandScope()
    {
        var context = Context();
        var actor = ClassReadTestActor.Configure(context, UserRole.Mentor, 7);
        var result = await new GetClassesQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(MentorId: 8), default);
        Assert.Empty(result.Items);
        Assert.Equal(0, result.TotalCount);
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task GetClassDetail_OutsideAssignedScope_DoesNotReturnClass(UserRole role)
    {
        var context = Context();
        var actor = ClassReadTestActor.Configure(context, role, 7);
        await Assert.ThrowsAsync<NotFoundException>(() => new GetClassDetailQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(2), default));
    }

    [Fact]
    public async Task GetClassDetail_Student_DoesNotExposePrivateNotesOrEarlyMeetingLinks()
    {
        var context = Context();
        var actor = ClassReadTestActor.Configure(context, UserRole.Student, 7);
        var result = await new GetClassDetailQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(1), default);
        Assert.Single(result.UpcomingSessions);
        Assert.Null(result.UpcomingSessions[0].MeetingLink);
        Assert.Null(result.UpcomingSessions[0].RecordingLink);
        Assert.Null(result.UpcomingSessions[0].Notes);
    }

    [Fact]
    public async Task GetClassDetail_SubstituteSessionMentor_CanOpenWorkspaceWithoutOtherSessionNotesOrClassEditPermissions()
    {
        var context = Context();
        var target = context.Object.Classes.Single(c => c.Id == 2);
        target.Sessions.Add(new() { Id = 20, ClassId = 2, MentorId = 7, Status = SessionStatus.Upcoming, SessionDate = new(2026, 12, 1), StartTime = new(19, 0), Notes = "Assigned session" });
        target.Sessions.Add(new() { Id = 21, ClassId = 2, MentorId = 8, Status = SessionStatus.Upcoming, SessionDate = new(2026, 12, 2), StartTime = new(19, 0), Notes = "Other mentor's session" });
        var actor = ClassReadTestActor.Configure(context, UserRole.Mentor, 7);
        var detail = await new GetClassDetailQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(2), default);
        Assert.Single(detail.UpcomingSessions);
        Assert.Equal(20, detail.UpcomingSessions[0].Id);
        Assert.False(detail.CanReassignMentor);
        Assert.False(detail.CanDeletePermanently);
        var directory = await new GetClassesQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(), default);
        Assert.Equal(2, directory.TotalCount);
    }

    [Fact]
    public async Task GetClassDetail_Representative_RejectsClassReadWithoutBreakingImportScope()
    {
        var context = Context();
        var actor = ClassReadTestActor.Configure(context, UserRole.HopeSchoolRepresentative, 7);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetClassDetailQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(1), default));
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetClassesQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(), default));
    }

    [Theory]
    [InlineData(UserStatus.Pending)]
    [InlineData(UserStatus.Inactive)]
    public async Task GetClasses_InactiveActor_RejectsRead(UserStatus status)
    {
        var context = Context();
        var actor = ClassReadTestActor.Configure(context, UserRole.Coordinator, 7, status);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => new GetClassesQueryHandler(context.Object, new FrozenClock(), actor).Handle(new(), default));
    }

    [Fact]
    public async Task GetClasses_Unauthenticated_RejectsRead()
    {
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => new GetClassesQueryHandler(Context().Object, new FrozenClock(), Mock.Of<ICurrentUserService>()).Handle(new(), default));
    }

    private static Mock<IApplicationDbContext> Context()
    {
        var course = new Course { Name = "English", Program = new() { Name = "Hope", Status = ProgramStatus.Active } };
        var classes = new List<Class> {
            new() { Id = 1, Name = "Assigned", Course = course, MentorId = 7,
                Enrollments = new List<Enrollment> { new() { StudentId = 7, Status = EnrollmentStatus.Active } },
                Sessions = new List<Session> { new() { Id = 10, ClassId = 1, MentorId = 7, Status = SessionStatus.Upcoming, SessionDate = new(2026, 12, 1), StartTime = new(19, 0), MeetingLink = "https://meet.example.test", RecordingLink = "private", Notes = "private" } } },
            new() { Id = 2, Name = "Other", Course = course, MentorId = 8,
                Enrollments = new List<Enrollment> { new() { StudentId = 7, Status = EnrollmentStatus.Dropped } } }
        };
        var context = new Mock<IApplicationDbContext>();
        context.SetupGet(c => c.Classes).Returns(classes.BuildMockDbSet().Object);
        context.SetupGet(c => c.Enrollments).Returns(new List<Enrollment>().BuildMockDbSet().Object);
        return context;
    }
}
