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
        var handler = new GetHopeSchoolProgramsLookupQueryHandler(_contextMock.Object, _currentUserMock.Object);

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

        var handler = new GetHopeSchoolProgramsLookupQueryHandler(_contextMock.Object, _currentUserMock.Object);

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
}
