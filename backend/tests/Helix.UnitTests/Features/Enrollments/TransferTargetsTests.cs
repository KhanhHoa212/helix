using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Queries.GetTransferTargets;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Helix.UnitTests.TestSupport;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class TransferTargetsTests
{
    [Fact]
    public async Task Candidates_ExcludeIneligibleBeforePagination_AndReturnUsefulContext()
    {
        var f = new Fixture();
        f.Classes.Add(f.Class(2, "Archived", ClassStatus.Archived));
        f.Classes.Add(f.Class(3, "Completed", ClassStatus.Completed));
        f.Classes.Add(f.Class(4, "In progress", ClassStatus.InProgress));
        var full = f.Class(5, "Full");
        full.Capacity = 1;
        f.Classes.Add(full);
        f.AddEnrollment(99, 5);
        f.Classes.Add(f.Class(6, "Already enrolled"));
        f.AddEnrollment(3, 6);
        f.Classes.Add(f.Class(7, "Started session"));
        f.Sessions.Add(new Session { ClassId = 7, SessionDate = new DateOnly(2026, 10, 1), StartTime = new TimeOnly(9, 0) });
        f.Classes.Add(f.Class(8, "Has attendance"));
        f.Sessions.Add(new Session { ClassId = 8, Status = SessionStatus.Cancelled,
            AttendanceRecords = new List<AttendanceRecord> { new() { StudentId = 3 } } });
        var other = f.Class(9, "Other course"); other.CourseId = 99; f.Classes.Add(other);
        for (var id = 10; id < 32; id++) f.Classes.Add(f.Class(id, $"Available {id}"));
        f.AddEnrollment(99, 10);
        f.Classes.Single(c => c.Id == 10).Mentor = new User { FullName = "Mentor A" };

        var first = await f.Query(new(1, 3, PageSize: 20));
        var second = await f.Query(new(1, 3, PageNumber: 2, PageSize: 20));
        Assert.Equal(22, first.TotalCount);
        Assert.Equal(20, first.Items.Count);
        Assert.Equal(2, second.Items.Count);
        Assert.All(first.Items.Concat(second.Items), c => Assert.InRange(c.Id, 10, 31));
        var preview = first.Items.Single(c => c.Id == 10);
        Assert.Equal(1, preview.ActiveEnrollmentsCount);
        Assert.Equal("Mentor A", preview.MentorName);
        Assert.Single(preview.ScheduleSlots!);
        Assert.Empty(first.Items.Select(c => c.Id).Intersect(second.Items.Select(c => c.Id)));
    }

    [Fact]
    public async Task Candidates_OnlySource_ReturnsEmptyWithAccurateTotal()
    {
        var result = await new Fixture().Query(new(1, 3));
        Assert.Empty(result.Items);
        Assert.Equal(0, result.TotalCount);
    }

    [Fact]
    public async Task Candidates_SearchMentorAndName_AndAllowCancelledSessionsAndHistoricalEnrollment()
    {
        var f = new Fixture();
        var target = f.Class(2, "Foundation B"); target.Mentor = new User { FullName = "Mentor An" }; f.Classes.Add(target);
        f.Sessions.Add(new Session { ClassId = 2, Status = SessionStatus.Cancelled, SessionDate = new DateOnly(2026, 1, 1) });
        f.Enrollments.Add(new Enrollment { ClassId = 2, StudentId = 3, Status = EnrollmentStatus.Transferred });
        Assert.Single((await f.Query(new(1, 3, "  MENTOR AN  "))).Items);
        Assert.Single((await f.Query(new(1, 3, "foundation"))).Items);
        Assert.Empty((await f.Query(new(1, 3, "unknown"))).Items);
    }

    [Theory]
    [InlineData("closed-program")]
    [InlineData("archived-course")]
    [InlineData("started-source")]
    [InlineData("inactive-student")]
    [InlineData("inactive-enrollment")]
    public async Task Candidates_InvalidSource_RejectsRequest(string state)
    {
        var f = new Fixture();
        switch (state)
        {
            case "closed-program": f.Course.Program.Status = ProgramStatus.Archived; break;
            case "archived-course": f.Course.Status = CourseStatus.Archived; break;
            case "started-source": f.Classes[0].Status = ClassStatus.InProgress; break;
            case "inactive-student": f.Users[1].Status = UserStatus.Inactive; break;
            case "inactive-enrollment": f.Enrollments[0].Status = EnrollmentStatus.Dropped; break;
        }
        await Assert.ThrowsAsync<ConflictException>(() => f.Query(new(1, 3)));
    }

    [Fact]
    public async Task Candidates_MentorActor_IsForbidden()
    {
        var f = new Fixture(); f.Users[0].Role = UserRole.Mentor;
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Query(new(1, 3)));
    }

    [Fact]
    public async Task Candidates_MissingSource_IsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() => new Fixture().Query(new(99, 3)));
    }

    [Theory]
    [InlineData(0, 3, 1, 10)]
    [InlineData(1, 0, 1, 10)]
    [InlineData(1, 3, 0, 10)]
    [InlineData(1, 3, 1, 101)]
    [InlineData(1, 3, 2147483647, 100)]
    public void Validator_InvalidInput_RejectsRequest(long source, long student, int page, int size)
    {
        Assert.False(new GetTransferTargetsQueryValidator().Validate(new GetTransferTargetsQuery(source, student, PageNumber: page, PageSize: size)).IsValid);
    }

    [Fact]
    public void ProductionCandidateAndPageQueries_TranslateWithoutDatabaseConnection()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var candidates = GetTransferTargetsQueryHandler.BuildCandidates(db, 1, 9, 3, Fixture.Now, "Foundation");
        Assert.Contains("SELECT", candidates.ToQueryString());
        Assert.Contains("LIMIT", GetTransferTargetsQueryHandler.BuildPage(candidates, 2, 10).ToQueryString());
    }

    private sealed class Fixture
    {
        public static readonly DateTime Now = new(2026, 10, 17, 3, 0, 0, DateTimeKind.Utc);
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Course Course { get; } = new() { Id = 9, Status = CourseStatus.Active,
            Program = new Helix.Domain.Entities.Program { Id = 5, Status = ProgramStatus.Draft } };
        public List<Class> Classes { get; } = [];
        public List<Session> Sessions { get; } = [];
        public List<Enrollment> Enrollments { get; } = [];
        public List<User> Users { get; } = [new() { Id = 10, Role = UserRole.Coordinator }, new() { Id = 3, Role = UserRole.Student }];
        private readonly Mock<ICurrentUserService> _actor = new();
        private readonly Mock<IDateTimeService> _clock = new();
        public Fixture()
        {
            Classes.Add(Class(1, "Source")); AddEnrollment(3, 1);
            _actor.SetupGet(a => a.IsAuthenticated).Returns(true);
            _actor.SetupGet(a => a.UserId).Returns("10");
            _clock.SetupGet(c => c.UtcNow).Returns(Now);
            Db.SetupGet(d => d.Classes).Returns(MockDbSetFactory.Create(Classes).Object);
            Db.SetupGet(d => d.Sessions).Returns(MockDbSetFactory.Create(Sessions).Object);
            Db.SetupGet(d => d.Enrollments).Returns(MockDbSetFactory.Create(Enrollments).Object);
            Db.SetupGet(d => d.Users).Returns(MockDbSetFactory.Create(Users).Object);
        }
        public Class Class(long id, string name, ClassStatus status = ClassStatus.Upcoming) => new()
        {
            Id = id, Name = name, CourseId = Course.Id, Course = Course, Capacity = 20, Status = status,
            ScheduleSlots = [new(DayOfWeek.Monday, new TimeOnly(18, 0), new TimeOnly(19, 0))]
        };
        public void AddEnrollment(long student, long classId)
        {
            var enrollment = new Enrollment { ClassId = classId, StudentId = student, Status = EnrollmentStatus.Active };
            Enrollments.Add(enrollment); Classes.Single(c => c.Id == classId).Enrollments.Add(enrollment);
        }
        public Task<Helix.Application.Common.Responses.PagedResponse<Helix.Application.Features.Enrollments.DTOs.TransferTargetDto>> Query(GetTransferTargetsQuery request) =>
            new GetTransferTargetsQueryHandler(Db.Object, _actor.Object, _clock.Object).Handle(request, CancellationToken.None);
    }
}
