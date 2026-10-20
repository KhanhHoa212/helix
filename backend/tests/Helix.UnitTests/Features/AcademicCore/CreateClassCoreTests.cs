using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Classes.Commands.CreateClass;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.AcademicCore;

[Trait("Report", "UT-ACAD-06")]
public class CreateClassCoreTests
{
    private static CreateClassCommand Command() => new(2, "  Class  ", 30, StartDate: new(2026, 10, 1), EndDate: new(2026, 12, 31));

    [Fact]
    public async Task Create_WithEligibleCourse_CreatesUpcomingClassWithoutMentorOrSessions()
    {
        var f = new AcademicCoreFixture();
        f.AddCourse();
        var result = await new CreateClassCommandHandler(f.Db.Object).Handle(Command(), default);
        var target = Assert.Single(f.Classes);
        Assert.Equal("Class", target.Name);
        Assert.Equal(2, target.CourseId);
        Assert.Equal(30, target.Capacity);
        Assert.Equal(ClassStatus.Upcoming, target.Status);
        Assert.Null(target.MentorId);
        Assert.Null(target.ScheduleSlots);
        Assert.Empty(target.Sessions);
        Assert.Equal(ClassStatus.Upcoming, result.Status);
        f.SavedOnce();
    }

    [Fact]
    public async Task Create_WhenCourseMissing_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        await Assert.ThrowsAsync<NotFoundException>(() => new CreateClassCommandHandler(f.Db.Object).Handle(Command(), default));
        Assert.Empty(f.Classes);
        f.NotSaved();
    }

    [Fact]
    public async Task Create_WhenCourseArchived_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        f.AddCourse(CourseStatus.Archived);
        await Assert.ThrowsAsync<ConflictException>(() => new CreateClassCommandHandler(f.Db.Object).Handle(Command(), default));
        Assert.Empty(f.Classes);
        f.NotSaved();
    }

    [Fact]
    public async Task Create_WhenProgramCompleted_RejectsWithoutSaving()
    {
        var f = new AcademicCoreFixture();
        f.AddCourse(programStatus: ProgramStatus.Completed);
        await Assert.ThrowsAsync<ConflictException>(() => new CreateClassCommandHandler(f.Db.Object).Handle(Command(), default));
        Assert.Empty(f.Classes);
        f.NotSaved();
    }

    [Fact]
    public async Task Validate_WhenCapacityZero_ReturnsCapacityError()
    {
        var result = await new CreateClassCommandValidator().ValidateAsync(Command() with { Capacity = 0 });
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Capacity");
    }

    [Fact]
    public async Task Validate_WhenCapacity200_AcceptsUpperBoundary()
    {
        var result = await new CreateClassCommandValidator().ValidateAsync(Command() with { Capacity = 200 });
        Assert.True(result.IsValid);
        Assert.Empty(result.Errors);
    }

    [Fact]
    public async Task Validate_WhenCapacity201_ReturnsCapacityError()
    {
        var result = await new CreateClassCommandValidator().ValidateAsync(Command() with { Capacity = 201 });
        Assert.False(result.IsValid);
        Assert.Contains(result.Errors, e => e.PropertyName == "Capacity");
    }
}
