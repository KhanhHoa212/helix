using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Programs.Common;

internal sealed record NewProgramInput(string Name, string? Description, DateOnly? StartDate, DateOnly? EndDate, string? HopeSchoolLink,
    ProgramStatus Status = ProgramStatus.Draft);

/// <summary>The program that was added, with the name of the coordinator who runs it (empty when an Admin created it).</summary>
internal sealed record CreatedProgram(Domain.Entities.Program Entity, string? CoordinatorName);

/// <summary>
/// The rules behind "create a program", shared by CreateProgramCommandHandler and the academic assistant.
/// The caller saves and enriches the audit row.
/// </summary>
internal static class ProgramCreationCore
{
    /// <summary>
    /// Adds a program with trimmed text, Draft unless <see cref="NewProgramInput.Status"/> says Active (the academic
    /// assistant creates Active programs after the coordinator reviewed everything; Active needs both dates).
    /// The program is run by the actor when the actor is an active Coordinator;
    /// an Admin leaves it empty. Does NOT save.
    /// </summary>
    public static async Task<CreatedProgram> CreateAsync(IApplicationDbContext context, long? actorUserId,
        NewProgramInput input, CancellationToken ct)
    {
        if (input.Status is not (ProgramStatus.Draft or ProgramStatus.Active))
            throw new InvalidOperationException("A new program can only be created as Draft or Active.");
        if (input.Status == ProgramStatus.Active)
            AcademicPeriodPolicy.RequirePeriod(input.StartDate, input.EndDate);

        long? coordinatorId = null;
        string? coordinatorName = null;

        if (actorUserId.HasValue)
        {
            var user = await context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == actorUserId.Value, ct);

            if (user is { Role: UserRole.Coordinator, Status: UserStatus.Active })
            {
                coordinatorId = user.Id;
                coordinatorName = user.FullName;
            }
        }

        var program = new Domain.Entities.Program
        {
            Name = input.Name.Trim(),
            Description = input.Description?.Trim(),
            StartDate = input.StartDate,
            EndDate = input.EndDate,
            HopeSchoolLink = input.HopeSchoolLink?.Trim(),
            CoordinatorId = coordinatorId,
            Status = input.Status
        };

        context.Programs.Add(program);
        return new CreatedProgram(program, coordinatorName);
    }
}
