using Helix.Application.Common.Exceptions;
using Helix.Application.Features.Classes.Common;
using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Courses.Common;

internal sealed record NewCourseInput(long ProgramId, string Name, CourseLevel Level, string? Goal, string? Description);

/// <summary>
/// The course that was added, with its program beside it. The program was read with AsNoTracking: never assign it to
/// Entity.Program, because the added course is tracked and EF would then try to INSERT the program again.
/// </summary>
internal sealed record CreatedCourse(Course Entity, Domain.Entities.Program Program);

/// <summary>
/// The rules behind "create a course", shared by CreateCourseCommandHandler and the academic assistant.
/// The caller saves and enriches the audit row.
/// </summary>
internal static class CourseCreationCore
{
    /// <summary>
    /// Reads the program (missing: NotFound; Archived or Completed: Conflict), adds an Active course with trimmed text.
    /// Does NOT save.
    /// </summary>
    public static async Task<CreatedCourse> CreateAsync(IApplicationDbContext context, NewCourseInput input, CancellationToken ct)
    {
        var program = await context.Programs
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == input.ProgramId, ct);

        if (program == null)
        {
            throw new NotFoundException(nameof(Domain.Entities.Program), input.ProgramId);
        }

        if (program.Status == ProgramStatus.Archived)
        {
            throw new ConflictException("Không thể tạo khóa học cho chương trình đã lưu trữ (Archived).");
        }

        AcademicDeliveryPolicy.RequireOpenProgram(program.Status);

        var course = new Course
        {
            ProgramId = input.ProgramId,
            Name = input.Name.Trim(),
            Level = input.Level,
            Goal = input.Goal?.Trim(),
            Description = input.Description?.Trim(),
            Status = CourseStatus.Active
        };

        context.Courses.Add(course);
        return new CreatedCourse(course, program);
    }
}
