using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantStepsTests
{
    private static ClassAssistantDraft WithClassFields() => ClassAssistantDraft.Empty with
    {
        StartDate = new DateOnly(2026, 12, 1),
        EndDate = new DateOnly(2027, 2, 28),
        Slots = [new DraftSlot(DayOfWeek.Monday, new TimeOnly(19, 0), new TimeOnly(21, 0), null)],
        MentorId = 7,
        Capacity = 25
    };

    private static void AssertClassFieldsKept(ClassAssistantDraft draft)
    {
        Assert.Equal(new DateOnly(2026, 12, 1), draft.StartDate);
        Assert.Equal(new DateOnly(2027, 2, 28), draft.EndDate);
        Assert.Equal(DayOfWeek.Monday, Assert.Single(draft.Slots!).Day);
        Assert.Equal(7, draft.MentorId);
        Assert.Equal(25, draft.Capacity);
    }

    [Fact]
    public void Continue_MovesToAwaitedTargetAndClearsAwaiting()
    {
        var draft = WithClassFields() with { Target = DraftTarget.Program, Awaiting = DraftTarget.Course };

        var next = ClassAssistantSteps.Continue(draft);

        Assert.Equal(DraftTarget.Course, next.Target);
        Assert.Null(next.Awaiting);
    }

    [Fact]
    public void Continue_WhenNotAwaiting_ReturnsDraftUnchanged()
    {
        var draft = WithClassFields();

        Assert.Same(draft, ClassAssistantSteps.Continue(draft));
    }

    [Fact]
    public void AfterProgramCreated_SetsProgramAndAwaitsCourse_KeepsClassFields()
    {
        var draft = WithClassFields() with
        {
            Target = DraftTarget.Program, NewProgramName = "Hope 2027", ProgramStartDate = new DateOnly(2027, 1, 1),
            ProgramEndDate = new DateOnly(2027, 6, 30), ProgramDescription = "d", HopeSchoolLink = "https://x"
        };

        var next = ClassAssistantSteps.AfterProgramCreated(draft, 55);

        Assert.Equal(55, next.ProgramId);
        Assert.Null(next.NewProgramName);
        Assert.Null(next.ProgramStartDate);
        Assert.Null(next.ProgramEndDate);
        Assert.Null(next.ProgramDescription);
        Assert.Null(next.HopeSchoolLink);
        Assert.Equal(DraftTarget.Course, next.Awaiting);
        AssertClassFieldsKept(next);
    }

    [Fact]
    public void AfterCourseCreated_SetsCourseAndAwaitsClass()
    {
        var draft = WithClassFields() with
        {
            Target = DraftTarget.Course, ProgramId = 55, NewCourseName = "AI", CourseLevel = CourseLevel.Beginner,
            CourseLevelText = "nhap mon", CourseGoal = "g", CourseDescription = "d", CourseText = "ai"
        };

        var next = ClassAssistantSteps.AfterCourseCreated(draft, 88);

        Assert.Equal(88, next.CourseId);
        Assert.Null(next.CourseText);
        Assert.Null(next.NewCourseName);
        Assert.Null(next.CourseLevel);
        Assert.Null(next.CourseLevelText);
        Assert.Null(next.CourseGoal);
        Assert.Null(next.CourseDescription);
        Assert.Equal(DraftTarget.Class, next.Awaiting);
        Assert.Equal(55, next.ProgramId);
        AssertClassFieldsKept(next);
    }

    [Fact]
    public void AfterProgramCreated_MarksProgramCreated()
    {
        var next = ClassAssistantSteps.AfterProgramCreated(ClassAssistantDraft.Empty, 5);

        Assert.True(next.ProgramCreated);
        Assert.False(next.CourseCreated);
    }

    [Fact]
    public void AfterCourseCreated_MarksCourseCreated()
    {
        var next = ClassAssistantSteps.AfterCourseCreated(ClassAssistantDraft.Empty, 5);

        Assert.True(next.CourseCreated);
        Assert.False(next.ProgramCreated);
    }

    [Fact]
    public void StartNewCourse_KeepsScheduleDatesMentorAndCapacity()
    {
        var draft = WithClassFields() with { CourseId = 3, CourseText = "ai co ban" };

        var next = ClassAssistantSteps.StartNewCourse(draft, "  AI co ban  ");

        Assert.Equal(DraftTarget.Course, next.Target);
        Assert.Equal("AI co ban", next.NewCourseName);
        Assert.Null(next.CourseId);
        Assert.Null(next.CourseText);
        AssertClassFieldsKept(next);
    }

    [Fact]
    public void StartNewProgram_WhenNoName_LeavesNameEmpty()
    {
        var draft = WithClassFields() with { ProgramId = 2, ProgramText = "hope" };

        var next = ClassAssistantSteps.StartNewProgram(draft, "  ");

        Assert.Equal(DraftTarget.Program, next.Target);
        Assert.Null(next.NewProgramName);
        Assert.Null(next.ProgramId);
        Assert.Null(next.ProgramText);
        AssertClassFieldsKept(next);
    }

    [Fact]
    public void StartNewProgram_WithName_TrimsName()
    {
        var next = ClassAssistantSteps.StartNewProgram(ClassAssistantDraft.Empty, "  Hope 2027 ");

        Assert.Equal("Hope 2027", next.NewProgramName);
    }

    [Fact]
    public void UseExistingProgram_SkipsToCourse()
    {
        var draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Program, ProgramText = "hope", NewProgramName = "Hope" };

        var next = ClassAssistantSteps.UseExistingProgram(draft, 9);

        Assert.Equal(DraftTarget.Course, next.Target);
        Assert.Equal(9, next.ProgramId);
        Assert.Null(next.ProgramText);
        Assert.Null(next.NewProgramName);
    }

    [Fact]
    public void UseExistingCourse_SkipsToClass()
    {
        var draft = ClassAssistantDraft.Empty with { Target = DraftTarget.Course, CourseText = "ai", NewCourseName = "AI" };

        var next = ClassAssistantSteps.UseExistingCourse(draft, 4);

        Assert.Equal(DraftTarget.Class, next.Target);
        Assert.Equal(4, next.CourseId);
        Assert.Null(next.CourseText);
        Assert.Null(next.NewCourseName);
    }
}
