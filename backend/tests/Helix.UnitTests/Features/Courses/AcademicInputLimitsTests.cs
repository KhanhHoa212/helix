using Helix.Application.Features.Courses.Commands.CreateCourse;
using Helix.Application.Features.Courses.Commands.UpdateCourse;
using Helix.Application.Features.Programs.Commands.CreateProgram;
using Helix.Application.Features.Programs.Commands.UpdateProgram;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using AcademicProgram = Helix.Domain.Entities.Program;

namespace Helix.UnitTests.Features.Courses;

public class AcademicInputLimitsTests
{
    [Theory]
    [InlineData(255, true)]
    [InlineData(256, false)]
    public void SchoolReference_CreateAndUpdate_RespectSchemaLimit(int length, bool valid)
    {
        var reference = new string('a', length);
        Assert.Equal(valid, new CreateProgramCommandValidator().Validate(
            new CreateProgramCommand("Program", null, new(2026, 9, 1), new(2026, 12, 31), reference)).IsValid);
        Assert.Equal(valid, new UpdateProgramCommandValidator().Validate(
            new UpdateProgramCommand(1, "Program", null, ProgramStatus.Draft, null, null, reference)).IsValid);
    }

    [Theory]
    [InlineData(500, true)]
    [InlineData(501, false)]
    public void LearningGoal_CreateAndUpdate_RespectSchemaLimit(int length, bool valid)
    {
        var goal = new string('a', length);
        Assert.Equal(valid, new CreateCourseCommandValidator().Validate(
            new CreateCourseCommand(1, "Course", CourseLevel.Beginner, goal, null)).IsValid);
        Assert.Equal(valid, new UpdateCourseCommandValidator().Validate(
            new UpdateCourseCommand(1, "Course", CourseLevel.Beginner, goal, null)).IsValid);
    }

    [Fact]
    public void EfModel_UsesApprovedInputLimits()
    {
        using var context = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused").Options);
        Assert.Equal(255, context.Model.FindEntityType(typeof(AcademicProgram))!.FindProperty(nameof(AcademicProgram.HopeSchoolLink))!.GetMaxLength());
        Assert.Equal(500, context.Model.FindEntityType(typeof(Course))!.FindProperty(nameof(Course.Goal))!.GetMaxLength());
    }
}
