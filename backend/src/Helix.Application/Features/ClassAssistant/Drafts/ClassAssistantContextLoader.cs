using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Sessions.Timetable;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Drafts;

public sealed record AssistantCourseOption(long Id, string CourseName, string ProgramName, DateOnly? ProgramStart, DateOnly? ProgramEnd,
    ProgramStatus ProgramStatus = ProgramStatus.Active, long ProgramId = 0);

public sealed record AssistantProgramOption(long Id, string Name, DateTimeOffset CreatedAt, DateOnly? StartDate = null, DateOnly? EndDate = null,
    ProgramStatus Status = ProgramStatus.Active);

/// <summary>Read-only context handed to the model and to the evaluator. Never keeps a transaction open.</summary>
public static class ClassAssistantContextLoader
{
    /// <summary>Courses a class can still be created in: the same rule as AcademicDeliveryPolicy.RequireOpenCourse, as a filter.</summary>
    public static async Task<IReadOnlyList<AssistantCourseOption>> LoadOpenCoursesAsync(
        IApplicationDbContext context, CancellationToken ct) =>
        context.Courses is null
            ? []
            : await context.Courses.AsNoTracking()
                .Where(c => c.Status != CourseStatus.Archived
                    && c.Program.Status != ProgramStatus.Completed && c.Program.Status != ProgramStatus.Archived)
                .OrderBy(c => c.Program.Name).ThenBy(c => c.Name).ThenBy(c => c.Id)
                .Select(c => new AssistantCourseOption(c.Id, c.Name, c.Program.Name, c.Program.StartDate, c.Program.EndDate, c.Program.Status, c.ProgramId))
                .ToListAsync(ct);

    /// <summary>
    /// Programs a course can still be created in: not Completed or Archived (AcademicDeliveryPolicy.RequireOpenProgram, as
    /// a filter). Newest first, so the buttons offer the program the coordinator most likely just made.
    /// </summary>
    public static async Task<IReadOnlyList<AssistantProgramOption>> LoadOpenProgramsAsync(
        IApplicationDbContext context, CancellationToken ct) =>
        context.Programs is null
            ? []
            : await context.Programs.AsNoTracking()
                .Where(p => p.Status != ProgramStatus.Completed && p.Status != ProgramStatus.Archived)
                .OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
                .Select(p => new AssistantProgramOption(p.Id, p.Name, p.CreatedAt, p.StartDate, p.EndDate, p.Status))
                .ToListAsync(ct);

    /// <summary>
    /// Same order as GetTimetableConfigurationHandler: the saved configuration first, and only a school that
    /// has none falls back to the slots derived from existing data.
    /// </summary>
    public static async Task<AssistantTimetable> LoadTimetableAsync(IApplicationDbContext context, CancellationToken ct)
    {
        var configuration = await context.TimetableConfigurations.AsNoTracking().SingleOrDefaultAsync(ct);
        if (configuration is not null)
            return new AssistantTimetable(configuration.Slots.OrderBy(s => s.StartTime).ToList(), true);
        return new AssistantTimetable(await TimetableDefaults.ReadAsync(context, ct), false);
    }
}
