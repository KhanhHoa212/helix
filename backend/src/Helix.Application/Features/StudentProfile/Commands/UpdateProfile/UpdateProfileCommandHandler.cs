using System.Text.Json;
using FluentValidation;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Entities;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentProfile.Commands.UpdateProfile;

public class UpdateProfileCommandHandler : IRequestHandler<UpdateProfileCommand, UpdateProfileResponse>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUserService;

    public UpdateProfileCommandHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUserService)
    {
        _context = context;
        _currentUserService = currentUserService;
    }

    public async Task<UpdateProfileResponse> Handle(UpdateProfileCommand request, CancellationToken cancellationToken)
    {
        if (!long.TryParse(_currentUserService.UserId, out long studentId))
        {
            throw new UnauthorizedAccessException("Invalid user id.");
        }

        var profile = await _context.LearningProfiles
            .FirstOrDefaultAsync(x => x.StudentId == studentId, cancellationToken);

        if (profile == null)
        {
            profile = new LearningProfile
            {
                StudentId = studentId
            };
            _context.LearningProfiles.Add(profile);
        }

        profile.PreferredSchedule = request.PreferredSchedule;
        profile.LearningGoals = request.LearningGoals;
        profile.SelfAssessedLevel = request.SelfAssessedLevel;
        profile.TargetSkills = await NormalizeTargetSkillsAsync(request.TargetSkills, cancellationToken);
        profile.DeviceAvailability = request.DeviceAvailability;

        // Determine if completed (for MVP, let's say all these fields are needed)
        profile.IsCompleted = !string.IsNullOrWhiteSpace(profile.PreferredSchedule) && 
                              profile.PreferredSchedule != "[]" &&
                              profile.PreferredSchedule != "{}" &&
                              !string.IsNullOrWhiteSpace(profile.LearningGoals) &&
                              !string.IsNullOrWhiteSpace(profile.SelfAssessedLevel) &&
                              !string.IsNullOrWhiteSpace(profile.TargetSkills) &&
                              profile.TargetSkills != "[]" &&
                              !string.IsNullOrWhiteSpace(profile.DeviceAvailability) &&
                              profile.DeviceAvailability != "[]";

        await _context.SaveChangesAsync(cancellationToken);

        return new UpdateProfileResponse(profile.Id, profile.IsCompleted);
    }

    /// <summary>
    /// Validates skill selection against <c>skill_areas</c> and normalizes legacy
    /// skill-name payloads (e.g. ["Listening"]) to canonical ID payloads (e.g. [1]).
    /// </summary>
    private async Task<string?> NormalizeTargetSkillsAsync(string? raw, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return raw;
        }

        using var doc = JsonDocument.Parse(raw);
        if (doc.RootElement.ValueKind != JsonValueKind.Array)
        {
            return raw;
        }

        var ids = new List<int>();
        var names = new List<string>();

        foreach (var el in doc.RootElement.EnumerateArray())
        {
            if (el.ValueKind == JsonValueKind.Number && el.TryGetInt32(out var id))
            {
                ids.Add(id);
            }
            else if (el.ValueKind == JsonValueKind.String)
            {
                var value = el.GetString()?.Trim();
                if (string.IsNullOrWhiteSpace(value))
                {
                    continue;
                }

                if (int.TryParse(value, out var parsedId))
                {
                    ids.Add(parsedId);
                }
                else
                {
                    names.Add(value);
                }
            }
        }

        if (ids.Count > 0)
        {
            var distinctIds = ids.Distinct().ToList();
            var existingCount = await _context.SkillAreas
                .AsNoTracking()
                .CountAsync(x => distinctIds.Contains(x.Id), cancellationToken);

            if (existingCount != distinctIds.Count)
            {
                throw new ValidationException("Target skills contain unknown skill IDs.");
            }

            return JsonSerializer.Serialize(distinctIds.OrderBy(x => x));
        }

        if (names.Count > 0)
        {
            var areas = await _context.SkillAreas
                .AsNoTracking()
                .Where(x => names.Contains(x.Name))
                .Select(x => x.Id)
                .ToListAsync(cancellationToken);

            if (areas.Count != names.Distinct(StringComparer.OrdinalIgnoreCase).Count())
            {
                throw new ValidationException("Target skills contain unknown skill names.");
            }

            return JsonSerializer.Serialize(areas.OrderBy(x => x));
        }

        return raw;
    }
}
