using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Courses.Commands.ArchiveCourse;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Courses;

public class ArchiveCourseCommandHandlerTests
{
    private readonly Mock<IApplicationDbContext> _context = new();

    [Fact]
    public async Task Handle_WhenCourseHasNoOperationalClassesOrActiveEnrollments_ArchivesCourse()
    {
        var course = new Course { Id = 25, Status = CourseStatus.Active };
        ConfigureContext(
            course,
            [new Class { Id = 50, CourseId = course.Id, Status = ClassStatus.Completed }],
            [new Enrollment
            {
                Id = 500,
                ClassId = 50,
                Class = new Class { Id = 50, CourseId = course.Id },
                Status = EnrollmentStatus.Dropped
            }]);
        var handler = new ArchiveCourseCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        var result = await handler.Handle(new ArchiveCourseCommand(course.Id), CancellationToken.None);

        Assert.True(result);
        Assert.Equal(CourseStatus.Archived, course.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Handle_WhenCourseIsAlreadyArchived_ReturnsWithoutSaving()
    {
        var course = new Course { Id = 25, Status = CourseStatus.Archived };
        ConfigureContext(course);
        var handler = new ArchiveCourseCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        var result = await handler.Handle(new ArchiveCourseCommand(course.Id), CancellationToken.None);

        Assert.True(result);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_WhenCourseDoesNotExist_ThrowsNotFoundException()
    {
        ConfigureContext();
        var handler = new ArchiveCourseCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<NotFoundException>(
            () => handler.Handle(new ArchiveCourseCommand(999), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenActiveEnrollmentExists_ThrowsConflictException()
    {
        var course = new Course { Id = 25, Status = CourseStatus.Active };
        var targetClass = new Class { Id = 50, CourseId = course.Id, Status = ClassStatus.InProgress };
        ConfigureContext(course, [targetClass], [new Enrollment
        {
            Id = 500,
            ClassId = targetClass.Id,
            Class = targetClass,
            Status = EnrollmentStatus.Active
        }]);
        var handler = new ArchiveCourseCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new ArchiveCourseCommand(course.Id), CancellationToken.None));

        Assert.Equal(CourseStatus.Active, course.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(ClassStatus.Upcoming)]
    [InlineData(ClassStatus.InProgress)]
    public async Task Handle_WhenOperationalClassExists_ThrowsConflictException(ClassStatus status)
    {
        var course = new Course { Id = 25, Status = CourseStatus.Active };
        ConfigureContext(
            course,
            [new Class { Id = 50, CourseId = course.Id, Status = status }]);
        var handler = new ArchiveCourseCommandHandler(_context.Object, Mock.Of<Helix.Application.Contracts.Services.IDateTimeService>(clock => clock.UtcNow == new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));

        await Assert.ThrowsAsync<ConflictException>(
            () => handler.Handle(new ArchiveCourseCommand(course.Id), CancellationToken.None));

        Assert.Equal(CourseStatus.Active, course.Status);
        _context.Verify(item => item.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private void ConfigureContext(
        Course? course = null,
        IReadOnlyCollection<Class>? classes = null,
        IReadOnlyCollection<Enrollment>? enrollments = null)
    {
        var courses = course == null ? new List<Course>() : [course];
        _context.SetupGet(item => item.Courses).Returns(courses.BuildMockDbSet().Object);
        _context.SetupGet(item => item.Classes)
            .Returns((classes ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Enrollments)
            .Returns((enrollments ?? []).AsQueryable().BuildMockDbSet().Object);
        _context.SetupGet(item => item.Sessions).Returns(new List<Session>().BuildMockDbSet().Object);
        _context.Setup(item => item.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
    }
}
