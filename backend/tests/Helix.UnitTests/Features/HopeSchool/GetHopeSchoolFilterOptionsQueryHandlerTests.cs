using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.HopeSchool.Queries.GetHopeSchoolFilterOptions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.HopeSchool;

using Program = Helix.Domain.Entities.Program;

public class GetHopeSchoolFilterOptionsQueryHandlerTests
{
    private readonly Mock<IApplicationDbContext> _contextMock = new();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();

    private void SetupActor(UserRole role)
    {
        _currentUserMock.SetupGet(c => c.IsAuthenticated).Returns(true);
        _currentUserMock.SetupGet(c => c.UserId).Returns("10");
        _contextMock.Setup(c => c.Users).Returns(new List<User>
        {
            new() { Id = 10, FullName = "Actor", Email = "actor@test.com", Role = role, Status = UserStatus.Active }
        }.BuildMockDbSet().Object);
    }

    [Theory]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.Mentor)]
    public async Task Handle_UnauthorizedRole_ThrowsForbiddenAccessException(UserRole role)
    {
        SetupActor(role);
        var handler = new GetHopeSchoolFilterOptionsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() =>
            handler.Handle(new GetHopeSchoolFilterOptionsQuery(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_Representative_ListsActiveThenCompletedPrograms_NeverDraftOrArchived()
    {
        SetupActor(UserRole.HopeSchoolRepresentative);
        _contextMock.Setup(c => c.Programs).Returns(new List<Program>
        {
            new() { Id = 1, Name = "Zeta Active", Status = ProgramStatus.Active, Courses = [new() { Id = 12, Name = "B Course" }, new() { Id = 11, Name = "A Course" }] },
            new() { Id = 2, Name = "Alpha Completed", Status = ProgramStatus.Completed, Courses = [new() { Id = 21, Name = "Old Course" }] },
            new() { Id = 3, Name = "Draft Program", Status = ProgramStatus.Draft, Courses = [] },
            new() { Id = 4, Name = "Archived Program", Status = ProgramStatus.Archived, Courses = [] },
        }.BuildMockDbSet().Object);
        var handler = new GetHopeSchoolFilterOptionsQueryHandler(_contextMock.Object, _currentUserMock.Object);

        var result = await handler.Handle(new GetHopeSchoolFilterOptionsQuery(), CancellationToken.None);

        Assert.Equal(["Zeta Active", "Alpha Completed"], result.Select(p => p.Name));
        Assert.Equal(["Active", "Completed"], result.Select(p => p.Status));
        Assert.Equal(["A Course", "B Course"], result[0].Courses.Select(c => c.Name));
        Assert.Equal(21, Assert.Single(result[1].Courses).Id);
    }
}
