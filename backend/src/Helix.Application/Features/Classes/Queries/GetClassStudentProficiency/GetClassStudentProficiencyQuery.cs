using System.Text.Json;
using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.LearningCompanion;
using Helix.Application.Features.StudentProfile;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Classes.Queries.GetClassStudentProficiency;

public sealed record GetClassStudentProficiencyQuery(long ClassId, long StudentId) : IRequest<ClassStudentProficiencyDto>;

public sealed record ClassStudentSkillLevelDto(
    string Skill,
    string? Level,
    string? HeldLevel,
    string Status,
    decimal? Score,
    decimal Confidence,
    string? Source,
    DateTimeOffset? MeasuredAt);

public sealed record ClassStudentProficiencyDto(
    long ClassId,
    string ClassName,
    long StudentId,
    string StudentName,
    string? CurrentLevel,
    string? LatestLevel,
    bool LevelHolding,
    DateTimeOffset? MeasuredAt,
    IReadOnlyList<ClassStudentSkillLevelDto> SkillLevels,
    IReadOnlyList<string> LearningGoals,
    IReadOnlyList<string> TargetSkills);

public sealed class GetClassStudentProficiencyQueryValidator : AbstractValidator<GetClassStudentProficiencyQuery>
{
    public GetClassStudentProficiencyQueryValidator()
    {
        RuleFor(x => x.ClassId).GreaterThan(0);
        RuleFor(x => x.StudentId).GreaterThan(0);
    }
}

public sealed class GetClassStudentProficiencyQueryHandler(
    IApplicationDbContext context,
    ICurrentUserService currentUser)
    : IRequestHandler<GetClassStudentProficiencyQuery, ClassStudentProficiencyDto>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true
    };

    private static readonly string[] CoreSkills = ["Grammar", "Vocabulary", "Reading", "Listening"];

    public async Task<ClassStudentProficiencyDto> Handle(
        GetClassStudentProficiencyQuery request,
        CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(context, currentUser, cancellationToken);
        var targetClass = await context.Classes.AsNoTracking()
            .Where(c => c.Id == request.ClassId)
            .Select(c => new { c.Id, c.Name, c.MentorId })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException(nameof(Class), request.ClassId);

        if (actor.Role is not (UserRole.Admin or UserRole.Coordinator)
            && !(actor.Role == UserRole.Mentor && targetClass.MentorId == actor.Id))
        {
            throw new ForbiddenAccessException("Student proficiency is outside your assigned classes.");
        }

        var enrollment = await context.Enrollments.AsNoTracking()
            .Where(e => e.ClassId == request.ClassId
                && e.StudentId == request.StudentId
                && e.Status == EnrollmentStatus.Active)
            .Select(e => new { e.StudentId, StudentName = e.Student.FullName })
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Enrolled student", request.StudentId);

        var memory = context.StudentAiMemories is not null
            ? await context.StudentAiMemories.AsNoTracking()
                .Where(m => m.StudentId == request.StudentId)
                .Select(m => new { m.SkillMasteryJson, m.CoreProfileJson })
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        var storedSkills = LearningStateReader.Read(memory?.SkillMasteryJson)?.Skills
            .ToDictionary(s => s.Skill, StringComparer.OrdinalIgnoreCase);

        var skillLevels = CoreSkills
            .Select(skill =>
            {
                if (storedSkills is not null && storedSkills.TryGetValue(skill, out var s))
                {
                    return new ClassStudentSkillLevelDto(
                        s.Skill,
                        s.Measured?.Band,
                        s.Measured?.HeldBand,
                        s.Status.ToString(),
                        s.Score,
                        s.Confidence,
                        s.Measured?.Source,
                        s.Measured?.At);
                }

                return new ClassStudentSkillLevelDto(
                    skill,
                    null,
                    null,
                    MasteryStatus.NoData.ToString(),
                    null,
                    0m,
                    null,
                    null);
            })
            .ToList();

        var goals = DeserializeGoalsFallback(memory?.CoreProfileJson);
        IReadOnlyList<string> targetSkills = [];
        if (context.LearningProfiles is not null)
        {
            var profile = await context.LearningProfiles.AsNoTracking()
                .Where(p => p.StudentId == request.StudentId)
                .Select(p => new { p.LearningGoals, p.TargetSkills })
                .FirstOrDefaultAsync(cancellationToken);

            var written = LearningProfileText.Goals(profile?.LearningGoals);
            if (written.Count > 0) goals = written;

            if (!string.IsNullOrWhiteSpace(profile?.TargetSkills)
                && profile.TargetSkills != "[]"
                && context.SkillAreas is not null)
            {
                var areas = await context.SkillAreas.AsNoTracking()
                    .Select(a => new { a.Id, a.Name })
                    .ToListAsync(cancellationToken);
                targetSkills = LearningProfileText.TargetSkills(
                    profile.TargetSkills,
                    areas.Select(a => (a.Id, a.Name)));
            }
        }

        var level = CurrentLevel.None;
        DateTimeOffset? measuredAt = null;
        if (context.ResultEstimates is not null
            && context.AssessmentAttempts is not null
            && await context.HasCatalogAuthoringSchemaAsync(cancellationToken))
        {
            level = await CurrentLevels.ForStudentAsync(context, request.StudentId, cancellationToken);
            measuredAt = await (from e in context.ResultEstimates.AsNoTracking()
                    join a in context.AssessmentAttempts.AsNoTracking() on e.AttemptId equals a.Id
                    where a.StudentId == request.StudentId
                        && e.IsCurrent
                        && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(e.MethodVersion)
                        && e.EstimationStatus != "InsufficientEvidence"
                    orderby e.CreatedAt descending, e.Id descending
                    select (DateTimeOffset?)e.CreatedAt)
                .FirstOrDefaultAsync(cancellationToken);
        }

        return new ClassStudentProficiencyDto(
            targetClass.Id,
            targetClass.Name,
            enrollment.StudentId,
            enrollment.StudentName,
            level.Confirmed,
            level.Latest,
            level.Holding,
            measuredAt,
            skillLevels,
            goals,
            targetSkills);
    }

    private static IReadOnlyList<string> DeserializeGoalsFallback(string? coreProfileJson)
    {
        if (string.IsNullOrWhiteSpace(coreProfileJson)) return [];
        try
        {
            var payload = JsonSerializer.Deserialize<CoreProfileGoalsPayload>(coreProfileJson, JsonOptions);
            return payload?.Goals?.Where(g => !string.IsNullOrWhiteSpace(g)).Select(g => g.Trim()).ToList() ?? [];
        }
        catch
        {
            return [];
        }
    }

    private sealed record CoreProfileGoalsPayload(List<string>? Goals);
}
