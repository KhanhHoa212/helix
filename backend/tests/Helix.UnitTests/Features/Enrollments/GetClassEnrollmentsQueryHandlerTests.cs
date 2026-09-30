using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Enrollments.Queries.GetClassEnrollments;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.TestSupport;
using Moq;

namespace Helix.UnitTests.Features.Enrollments;

public class GetClassEnrollmentsQueryHandlerTests
{
    private static readonly DateTimeOffset Now = new(2026, 9, 30, 9, 0, 0, TimeSpan.Zero);

    private readonly Mock<IApplicationDbContext> _context = new();
    private readonly Mock<ICurrentUserService> _currentUser = new();

    private readonly List<User> _users = [];
    private readonly List<Class> _classes = [];
    private readonly List<Enrollment> _enrollments = [];

    private readonly User _coordinator;
    private readonly Class _class;

    public GetClassEnrollmentsQueryHandlerTests()
    {
        _coordinator = new User
        {
            Id = 10,
            FullName = "Test Coordinator",
            Email = "coordinator@example.com",
            Role = UserRole.Coordinator,
            Status = UserStatus.Active
        };
        _users.Add(_coordinator);

        _class = new Class
        {
            Id = 100,
            Name = "Class 100",
            Capacity = 30,
            Status = ClassStatus.Upcoming,
            MentorId = 20
        };
        _classes.Add(_class);

        _currentUser.Setup(s => s.UserId).Returns(_coordinator.Id.ToString());
        _currentUser.Setup(s => s.Email).Returns(_coordinator.Email);
        _currentUser.Setup(s => s.IsAuthenticated).Returns(true);

        var userSet = MockDbSetFactory.Create(_users);
        var classSet = MockDbSetFactory.Create(_classes);
        var enrollmentSet = MockDbSetFactory.Create(_enrollments);

        _context.Setup(c => c.Users).Returns(userSet.Object);
        _context.Setup(c => c.Classes).Returns(classSet.Object);
        _context.Setup(c => c.Enrollments).Returns(enrollmentSet.Object);
    }

    private GetClassEnrollmentsQueryHandler CreateHandler() =>
        new(_context.Object, _currentUser.Object);

    [Fact]
    public async Task Handle_ValidClass_ReturnsPagedEnrollments()
    {
        var student = new User
        {
            Id = 201,
            FullName = "Alice Wonder",
            Email = "alice@example.com",
            Phone = "0901234567",
            Role = UserRole.Student,
            Status = UserStatus.Active
        };
        _users.Add(student);

        var enrollment = new Enrollment
        {
            Id = 1,
            ClassId = _class.Id,
            Class = _class,
            StudentId = student.Id,
            Student = student,
            Status = EnrollmentStatus.Active,
            EnrolledAt = Now
        };
        _enrollments.Add(enrollment);

        var result = await CreateHandler().Handle(new GetClassEnrollmentsQuery(_class.Id), CancellationToken.None);

        Assert.Equal(1, result.TotalCount);
        var item = Assert.Single(result.Items);
        Assert.Equal(student.FullName, item.StudentName);
        Assert.Equal(student.Email, item.StudentEmail);
        Assert.Equal(EnrollmentStatus.Active, item.Status);
    }

    [Fact]
    public async Task Handle_ClassNotFound_ThrowsNotFoundException()
    {
        await Assert.ThrowsAsync<NotFoundException>(() =>
            CreateHandler().Handle(new GetClassEnrollmentsQuery(9999), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_MentorNotAssigned_ThrowsForbiddenAccessException()
    {
        var otherMentor = new User
        {
            Id = 55,
            Email = "othermentor@example.com",
            Role = UserRole.Mentor,
            Status = UserStatus.Active
        };
        _users.Add(otherMentor);
        _currentUser.Setup(s => s.UserId).Returns(otherMentor.Id.ToString());
        _currentUser.Setup(s => s.Email).Returns(otherMentor.Email);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            CreateHandler().Handle(new GetClassEnrollmentsQuery(_class.Id), CancellationToken.None));
    }
}
