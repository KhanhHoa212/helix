using Helix.Application.Features.ClassAssistant.Drafts;
using Helix.Domain.Enums;

namespace Helix.UnitTests.Features.ClassAssistant;

public class ClassAssistantDraftTests
{
    [Fact]
    public void Schedule_IncludesLastRepresentableDate()
    {
        var date = DateOnly.MaxValue;
        var start = new TimeOnly(9, 0);
        Assert.Equal(1, ClassAssistantSchedule.CountSessions(date, date, [(date.DayOfWeek, start)]));
        Assert.Null(ClassAssistantSchedule.FirstSession(date, date, [(date.AddDays(-1).DayOfWeek, start)]));
        Assert.Equal(date, Assert.Single(ClassAssistantSchedule.PlannedSessions(date, date,
            [(date.DayOfWeek, start, start.AddHours(1))])).SessionDate);
    }

    private static readonly DateOnly Dec1 = new(2026, 12, 1);

    private static AssistantInterpretation Info(
        long? courseId = null, string? courseText = null, string? className = null, bool nameDeferred = false,
        DateOnly? start = null, DateOnly? end = null, IReadOnlyList<DraftSlot>? slots = null,
        string? mentorText = null, bool mentorDeferred = false, int? capacity = null,
        AssistantIntent intent = AssistantIntent.ProvideInfo) =>
        new(intent, courseId, courseText, className, nameDeferred, start, end, slots, mentorText, mentorDeferred, capacity);

    private static DraftSlot Slot(DayOfWeek day, string start, string end) =>
        new(day, TimeOnly.Parse(start), TimeOnly.Parse(end), null);

    private static AssistantInterpretation Wider(
        DraftTarget? target = null, string? programText = null, string? newCourseName = null, string? levelText = null,
        DateOnly? programStart = null, DateOnly? programEnd = null) =>
        new(AssistantIntent.ProvideInfo, null, null, null, false, null, null, null, null, false, null,
            target, programText, programStart, programEnd, null, null, newCourseName, levelText, null, null);

    [Fact]
    public void Merge_WhenTargetProgramWithName_SwitchesToProgramAndKeepsClassFields()
    {
        var current = ClassAssistantDraft.Empty with { Slots = [Slot(DayOfWeek.Monday, "19:00", "21:00")], Capacity = 25 };

        var merged = ClassAssistantDraftMerger.Merge(current, Wider(DraftTarget.Program, programText: "Hope 2027",
            programStart: new DateOnly(2027, 1, 1), programEnd: new DateOnly(2027, 6, 30)));

        Assert.Equal(DraftTarget.Program, merged.Target);
        Assert.Equal("Hope 2027", merged.NewProgramName);
        Assert.Null(merged.ProgramText);
        Assert.Equal(new DateOnly(2027, 1, 1), merged.ProgramStartDate);
        Assert.Equal(new DateOnly(2027, 6, 30), merged.ProgramEndDate);
        Assert.Single(merged.Slots!);
        Assert.Equal(25, merged.Capacity);
    }

    [Fact]
    public void Merge_WhenProgramAlreadyCreated_IgnoresSwitchToProgram()
    {
        var current = ClassAssistantDraft.Empty with { Target = DraftTarget.Course, ProgramCreated = true, ProgramId = 4 };

        var merged = ClassAssistantDraftMerger.Merge(current, Wider(DraftTarget.Program, newCourseName: "AI"));

        Assert.Equal(DraftTarget.Course, merged.Target);
        Assert.Equal("AI", merged.NewCourseName);
        Assert.True(merged.ProgramCreated);
    }

    [Fact]
    public void Merge_WhenCourseAlreadyCreated_IgnoresSwitchToCourse()
    {
        var current = ClassAssistantDraft.Empty with { Target = DraftTarget.Class, CourseCreated = true, CourseId = 9 };

        var merged = ClassAssistantDraftMerger.Merge(current, Wider(DraftTarget.Course, newCourseName: "AI"));

        Assert.Equal(DraftTarget.Class, merged.Target);
        Assert.True(merged.CourseCreated);
    }

    [Fact]
    public void Merge_WhenProgramAlreadyCreatedButCourseNot_StillAllowsSwitchToCourse()
    {
        var current = ClassAssistantDraft.Empty with { Target = DraftTarget.Class, ProgramCreated = true };

        var merged = ClassAssistantDraftMerger.Merge(current, Wider(DraftTarget.Course));

        Assert.Equal(DraftTarget.Course, merged.Target);
    }

    [Fact]
    public void Merge_WhenTargetProgramWithoutName_SwitchesToProgram()
    {
        var merged = ClassAssistantDraftMerger.Merge(ClassAssistantDraft.Empty, Wider(DraftTarget.Program));

        Assert.Equal(DraftTarget.Program, merged.Target);
        Assert.Null(merged.NewProgramName);
    }

    [Fact]
    public void Merge_WhenTargetNull_KeepsCurrentTarget()
    {
        var current = ClassAssistantDraft.Empty with { Target = DraftTarget.Course };

        var merged = ClassAssistantDraftMerger.Merge(current, Wider(newCourseName: "AI"));

        Assert.Equal(DraftTarget.Course, merged.Target);
        Assert.Equal("AI", merged.NewCourseName);
    }

    [Fact]
    public void Merge_WhenProgramTextAndTargetIsNotProgram_KeepsItAsSearchText()
    {
        var current = ClassAssistantDraft.Empty with { Target = DraftTarget.Course, ProgramId = 3 };

        var merged = ClassAssistantDraftMerger.Merge(current, Wider(programText: "hope 2027"));

        Assert.Equal("hope 2027", merged.ProgramText);
        Assert.Null(merged.ProgramId);
        Assert.Null(merged.NewProgramName);
    }

    [Fact]
    public void Merge_WhenLevelTextUnclear_StoresTextAndLeavesLevelEmpty()
    {
        var merged = ClassAssistantDraftMerger.Merge(ClassAssistantDraft.Empty with { Target = DraftTarget.Course },
            Wider(levelText: "co ban"));

        Assert.Equal("co ban", merged.CourseLevelText);
        Assert.Null(merged.CourseLevel);
    }

    [Fact]
    public void Merge_WhenLevelTextIsAKnownName_SetsLevel()
    {
        var merged = ClassAssistantDraftMerger.Merge(ClassAssistantDraft.Empty with { Target = DraftTarget.Course },
            Wider(levelText: "nhap mon"));

        Assert.Equal(CourseLevel.Beginner, merged.CourseLevel);
    }

    [Fact]
    public void Merge_WhenCancel_ReturnsEmptyEvenWithTargets()
    {
        var current = ClassAssistantDraft.Empty with { Target = DraftTarget.Course, Awaiting = DraftTarget.Class };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(intent: AssistantIntent.Cancel));

        Assert.Equal(ClassAssistantDraft.Empty, merged);
    }

    [Fact]
    public void Merge_WhenFieldIsNull_KeepsPreviousValue()
    {
        var current = ClassAssistantDraft.Empty with { Name = "A", StartDate = Dec1 };

        var merged = ClassAssistantDraftMerger.Merge(current, Info());

        Assert.Equal("A", merged.Name);
        Assert.Equal(Dec1, merged.StartDate);
    }

    [Fact]
    public void Merge_WhenSlotsProvided_ReplacesWholeSchedule()
    {
        var current = ClassAssistantDraft.Empty with { Slots = [Slot(DayOfWeek.Monday, "07:00", "09:00")] };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(slots: [Slot(DayOfWeek.Tuesday, "19:00", "21:00")]));

        var only = Assert.Single(merged.Slots!);
        Assert.Equal(DayOfWeek.Tuesday, only.Day);
    }

    [Fact]
    public void Merge_WhenClassNameGiven_ClearsTemplateAndDeferredFlags()
    {
        var current = ClassAssistantDraft.Empty with { Name = "Old - Lớp 01", NameIsTemplate = true, NameDeferred = true };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(className: "B1 Gold"));

        Assert.Equal("B1 Gold", merged.Name);
        Assert.False(merged.NameIsTemplate);
        Assert.False(merged.NameDeferred);
    }

    [Fact]
    public void Merge_WhenNameDeferred_ClearsNameAndSetsDeferred()
    {
        var current = ClassAssistantDraft.Empty with { Name = "B1 Gold" };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(nameDeferred: true));

        Assert.Null(merged.Name);
        Assert.True(merged.NameDeferred);
    }

    [Fact]
    public void Merge_WhenMentorDeferred_ClearsMentorIdAndText()
    {
        var current = ClassAssistantDraft.Empty with { MentorId = 7, MentorText = "cô Lan" };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(mentorDeferred: true));

        Assert.Null(merged.MentorId);
        Assert.Null(merged.MentorText);
        Assert.True(merged.MentorDeferred);
    }

    [Fact]
    public void Merge_WhenMentorTextGiven_ClearsResolvedMentorId()
    {
        var current = ClassAssistantDraft.Empty with { MentorId = 7, MentorDeferred = true };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(mentorText: "thầy Minh"));

        Assert.Null(merged.MentorId);
        Assert.False(merged.MentorDeferred);
        Assert.Equal("thầy Minh", merged.MentorText);
    }

    [Fact]
    public void Merge_WhenCourseIdGiven_ClearsCourseText()
    {
        var current = ClassAssistantDraft.Empty with { CourseText = "ai co ban" };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(courseId: 12));

        Assert.Equal(12, merged.CourseId);
        Assert.Null(merged.CourseText);
    }

    [Fact]
    public void Merge_WhenOnlyCourseTextGiven_ClearsCourseId()
    {
        var current = ClassAssistantDraft.Empty with { CourseId = 3 };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(courseText: "ielts"));

        Assert.Null(merged.CourseId);
        Assert.Equal("ielts", merged.CourseText);
    }

    [Fact]
    public void Merge_WhenIntentIsCancel_ReturnsEmptyDraft()
    {
        var current = ClassAssistantDraft.Empty with { Name = "A", CourseId = 1 };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(intent: AssistantIntent.Cancel));

        Assert.Equal(ClassAssistantDraft.Empty, merged);
    }

    [Fact]
    public void Merge_WhenSameScheduleRepeated_KeepsMentorAsked()
    {
        var current = ClassAssistantDraft.Empty with
        {
            MentorAsked = true,
            Slots = [Slot(DayOfWeek.Monday, "19:00", "21:00")]
        };

        var merged = ClassAssistantDraftMerger.Merge(current, Info(slots: [Slot(DayOfWeek.Monday, "19:00", "21:00")]));

        Assert.True(merged.MentorAsked);
    }

    [Fact]
    public void Merge_WhenScheduleOrDatesChange_ResetsMentorAsked()
    {
        var scheduled = ClassAssistantDraft.Empty with
        {
            MentorAsked = true,
            Slots = [Slot(DayOfWeek.Monday, "19:00", "21:00")]
        };
        Assert.False(ClassAssistantDraftMerger.Merge(scheduled,
            Info(slots: [Slot(DayOfWeek.Tuesday, "19:00", "21:00")])).MentorAsked);

        var deferred = ClassAssistantDraft.Empty with { MentorAsked = true, MentorDeferred = true };
        Assert.True(ClassAssistantDraftMerger.Merge(deferred, Info(start: Dec1)).MentorAsked);
    }

    [Fact]
    public void TemplateName_WithNoClasses_Returns01() =>
        Assert.Equal("IELTS B1 - Lớp 01", ClassAssistantNaming.TemplateName("IELTS B1", [], "vi"));

    [Fact]
    public void TemplateName_WithLongCourseName_StaysWithin200Chars()
    {
        var name = ClassAssistantNaming.TemplateName(new string('A', 200), [], "vi");

        Assert.Equal(200, name.Length);
        Assert.EndsWith(" - Lớp 01", name);
    }

    [Fact]
    public void TemplateName_UsesNextAfterHighestNumber() =>
        Assert.Equal("IELTS B1 - Lớp 04",
            ClassAssistantNaming.TemplateName("IELTS B1", ["IELTS B1 - Lớp 01", "IELTS B1 - Lớp 03"], "vi"));

    [Fact]
    public void TemplateName_InEnglish_UsesClassWord() =>
        Assert.Equal("IELTS B1 - Class 01", ClassAssistantNaming.TemplateName("IELTS B1", [], "en"));

    [Fact]
    public void Fold_RemovesDiacriticsAndCase()
    {
        Assert.Equal("lop hoc ai co ban", AssistantText.Fold("Lớp học AI Cơ Bản"));
        Assert.Equal("dai", AssistantText.Fold("Đại"));
    }

    [Fact]
    public void NameTokens_DropsHonorifics()
    {
        Assert.Equal(["lan"], AssistantText.NameTokens("cô Lan"));
        Assert.Equal(["minh", "tran"], AssistantText.NameTokens("thầy Minh Trần"));
    }

    [Fact]
    public void CountSessions_MonWedFriFromDecToFeb_Returns38()
    {
        var slots = new (DayOfWeek, TimeOnly)[]
        {
            (DayOfWeek.Monday, new TimeOnly(19, 0)),
            (DayOfWeek.Wednesday, new TimeOnly(19, 0)),
            (DayOfWeek.Friday, new TimeOnly(19, 0)),
        };

        Assert.Equal(38, ClassAssistantSchedule.CountSessions(Dec1, new DateOnly(2027, 2, 28), slots));
    }

    [Fact]
    public void FirstSession_ReturnsEarliestDateAndStart()
    {
        var slots = new (DayOfWeek, TimeOnly)[]
        {
            (DayOfWeek.Wednesday, new TimeOnly(19, 0)),
            (DayOfWeek.Tuesday, new TimeOnly(17, 0)),
            (DayOfWeek.Tuesday, new TimeOnly(7, 0)),
        };

        var first = ClassAssistantSchedule.FirstSession(Dec1, new DateOnly(2026, 12, 31), slots);

        Assert.Equal((Dec1, new TimeOnly(7, 0)), first);
        Assert.Null(ClassAssistantSchedule.FirstSession(Dec1, Dec1, [(DayOfWeek.Sunday, new TimeOnly(7, 0))]));
    }

    [Fact]
    public void PartOf_ClassifiesByStartTime()
    {
        Assert.Equal(PartOfDay.Morning, ClassAssistantSchedule.PartOf(new TimeOnly(11, 59)));
        Assert.Equal(PartOfDay.Afternoon, ClassAssistantSchedule.PartOf(new TimeOnly(12, 0)));
        Assert.Equal(PartOfDay.Afternoon, ClassAssistantSchedule.PartOf(new TimeOnly(16, 59)));
        Assert.Equal(PartOfDay.Evening, ClassAssistantSchedule.PartOf(new TimeOnly(17, 0)));
    }
}
