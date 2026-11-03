using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolProgramsLookup;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

public class GetHopeSchoolProgramsLookupQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IDateTimeService> _clockMock = new();

    public GetHopeSchoolProgramsLookupQueryHandlerTests()
    {
        _clockMock.SetupGet(c => c.UtcNow).Returns(new DateTime(2026, 11, 2, 8, 0, 0, DateTimeKind.Utc));
    }

    private void SetupActor(long actorId, UserRole role)
    {
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns(actorId.ToString());

        var actor = new User
        {
            Id = actorId,
            FullName = "Test Actor",
            Email = "actor@test.com",
            Role = role,
            Status = UserStatus.Active
        };

        var users = new List<User> { actor };
        _contextMock.Setup(c => c.Users).Returns(users.BuildMockDbSet().Object);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    public async Task Handle_UnauthorizedRole_ThrowsForbiddenAccessException(UserRole role)
    {
        SetupActor(1, role);
        var handler = new GetHopeSchoolProgramsLookupQueryHandler(_contextMock.Object, _currentUserMock.Object, _clockMock.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetHopeSchoolProgramsLookupQuery(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_AuthorizedUser_ReturnsActiveAndDraftProgramsWithCourses()
    {
        // Arrange
        SetupActor(10, UserRole.HopeSchoolRepresentative);

        var programActive = new Program
        {
            Id = 1,
            Name = "English Foundation",
            Status = ProgramStatus.Active,
            Courses = new List<Course>
            {
                new() { Id = 101, Name = "Basic Reading" },
                new() { Id = 102, Name = "Basic Writing" }
            }
        };

        var programDraft = new Program
        {
            Id = 2,
            Name = "Advanced English",
            Status = ProgramStatus.Draft,
            Courses = new List<Course>
            {
                new() { Id = 201, Name = "IELTS Prep" }
            }
        };

        var programArchived = new Program
        {
            Id = 3,
            Name = "Old Program",
            Status = ProgramStatus.Archived,
            Courses = new List<Course>()
        };

        var programs = new List<Program> { programActive, programDraft, programArchived };
        _contextMock.Setup(c => c.Programs).Returns(programs.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsLookupQueryHandler(_contextMock.Object, _currentUserMock.Object, _clockMock.Object);

        // Act
        var result = await handler.Handle(new GetHopeSchoolProgramsLookupQuery(), CancellationToken.None);

        // Assert
        Assert.Equal(2, result.Count); // Only Active and Draft
        Assert.Equal("Advanced English", result[0].Name); // Ordered by Name
        Assert.Single(result[0].Courses);
        Assert.Equal("IELTS Prep", result[0].Courses[0].Name);

        Assert.Equal("English Foundation", result[1].Name);
        Assert.Equal(2, result[1].Courses.Count);
    }

    [Fact]
    public async Task Handle_CoursesWithClasses_FiltersArchivedCompletedAndExpiredClassesAndCalculatesActiveEnrollments()
    {
        // Arrange
        SetupActor(10, UserRole.HopeSchoolRepresentative);

        var program = new Program
        {
            Id = 1,
            Name = "English Program",
            Status = ProgramStatus.Active,
            Courses = new List<Course>
            {
                new()
                {
                    Id = 10,
                    Name = "Grammar 101",
                    Status = CourseStatus.Active,
                    Classes = new List<Class>
                    {
                        new()
                        {
                            Id = 101,
                            Name = "Class B - InProgress",
                            Status = ClassStatus.InProgress,
                            Capacity = 25,
                            StartDate = new DateOnly(2026, 11, 1),
                            EndDate = new DateOnly(2026, 12, 31),
                            Enrollments = new List<Enrollment>
                            {
                                new() { Status = EnrollmentStatus.Active },
                                new() { Status = EnrollmentStatus.Active },
                                new() { Status = EnrollmentStatus.Transferred }
                            }
                        },
                        new()
                        {
                            Id = 102,
                            Name = "Class A - Upcoming",
                            Status = ClassStatus.Upcoming,
                            Capacity = 30,
                            StartDate = new DateOnly(2026, 11, 15),
                            EndDate = null,
                            Enrollments = new List<Enrollment>
                            {
                                new() { Status = EnrollmentStatus.Active }
                            }
                        },
                        new()
                        {
                            Id = 103,
                            Name = "Class C - Completed",
                            Status = ClassStatus.Completed,
                            Capacity = 30
                        },
                        new()
                        {
                            Id = 104,
                            Name = "Class D - Archived",
                            Status = ClassStatus.Archived,
                            Capacity = 30
                        },
                        new()
                        {
                            Id = 105,
                            Name = "Class E - Expired Past EndDate",
                            Status = ClassStatus.InProgress,
                            Capacity = 30,
                            StartDate = new DateOnly(2020, 1, 1),
                            EndDate = new DateOnly(2020, 5, 1) // Past end date
                        }
                    }
                },
                new()
                {
                    Id = 20,
                    Name = "Archived Course",
                    Status = CourseStatus.Archived,
                    Classes = new List<Class>
                    {
                        new() { Id = 201, Name = "Archived Course Class", Status = ClassStatus.Upcoming }
                    }
                }
            }
        };

        _contextMock.Setup(c => c.Programs).Returns(new List<Program> { program }.BuildMockDbSet().Object);

        var handler = new GetHopeSchoolProgramsLookupQueryHandler(_contextMock.Object, _currentUserMock.Object, _clockMock.Object);

        // Act
        var result = await handler.Handle(new GetHopeSchoolProgramsLookupQuery(), CancellationToken.None);

        // Assert
        Assert.Single(result);
        Assert.Single(result[0].Courses); // Archived Course excluded
        var course = result[0].Courses[0];
        Assert.Equal("Grammar 101", course.Name);
        Assert.Equal(2, course.Classes.Count); // Completed, Archived, and Expired classes excluded

        // Ordered by Name: Class A before Class B
        Assert.Equal("Class A - Upcoming", course.Classes[0].Name);
        Assert.Equal(102, course.Classes[0].Id);
        Assert.Equal(30, course.Classes[0].Capacity);
        Assert.Equal(1, course.Classes[0].ActiveEnrollmentsCount);
        Assert.Equal(ClassStatus.Upcoming, course.Classes[0].Status);
        Assert.Equal(new DateOnly(2026, 11, 15), course.Classes[0].StartDate);
        Assert.Null(course.Classes[0].EndDate);

        Assert.Equal("Class B - InProgress", course.Classes[1].Name);
        Assert.Equal(101, course.Classes[1].Id);
        Assert.Equal(25, course.Classes[1].Capacity);
        Assert.Equal(2, course.Classes[1].ActiveEnrollmentsCount); // Only active enrollments
        Assert.Equal(ClassStatus.InProgress, course.Classes[1].Status);
        Assert.Equal(new DateOnly(2026, 11, 1), course.Classes[1].StartDate);
        Assert.Equal(new DateOnly(2026, 12, 31), course.Classes[1].EndDate);
    }
}
