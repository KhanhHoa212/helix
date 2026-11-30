using Helix.Application.Features.LearningCompanion;
using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.DolphinPond;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Helix.Application.Features.AdaptivePlacement;
using Helix.Application.Features.SelfStudy;
using Helix.Application.Features.StudentProfile;

namespace Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;

/// <param name="StudentId">
/// Server-side callers only: the AI Speaking context prefetch, which runs outside the student's request
/// and so has no signed-in user. No endpoint binds it; without it the signed-in student is used.
/// </param>
public sealed record GetStudentAiContextQuery(long? StudentId = null) : IRequest<StudentAiContextSummaryDto>;

public sealed class GetStudentAiContextQueryHandler
    : IRequestHandler<GetStudentAiContextQuery, StudentAiContextSummaryDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeService _clock;

    public GetStudentAiContextQueryHandler(
        IApplicationDbContext context,
        ICurrentUserService currentUser,
        IDateTimeService clock)
    {
        _context = context;
        _currentUser = currentUser;
        _clock = clock;
    }

    public async Task<StudentAiContextSummaryDto> Handle(
        GetStudentAiContextQuery request,
        CancellationToken cancellationToken)
    {
        long studentId;
        if (request.StudentId is { } requestedStudentId)
            studentId = requestedStudentId;
        else if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out studentId))
            throw new UnauthorizedAccessException();

        var student = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == studentId, cancellationToken)
            ?? throw new NotFoundException("Student account not found.");

        if (student.Role != UserRole.Student || student.Status != UserStatus.Active)
            throw new ForbiddenAccessException();

        // 1. Read-only: a GET must not create rows. A student with no memory yet gets the defaults in memory;
        // the row is created lazily by the first write (StudentAiMemoryStore).
        var memory = await _context.StudentAiMemories
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

        var memoryData = DeserializeSafe<MemoryPayload>(memory?.LearningMemoryJson ?? string.Empty) ?? new MemoryPayload();
        var masteryData = DeserializeSafe<SkillMasteryPayload>(memory?.SkillMasteryJson ?? string.Empty) ?? new SkillMasteryPayload();
        // The same row, read once: the per-skill levels come from the state the ledger built, not from a second query.
        var skillLevels = LearningStateReader.Read(memory?.SkillMasteryJson)?.Skills
            .Select(s => new StudentSkillLevelDto(s.Skill, s.Measured?.Band, s.Measured?.HeldBand, s.Status.ToString(), s.Score, s.Confidence,
                s.Measured?.Source, s.Measured?.At))
            .ToList();

        // What the student wrote in their learning profile: the goals (one per line) and the skills they want to focus on. The memory's
        // CoreProfileJson is no longer read (nothing writes it; the column stays because the retained schema contract lists it).
        IReadOnlyList<string> goals = [];
        IReadOnlyList<string>? targetSkills = null;
        if (_context.LearningProfiles is not null)
        {
            var learningProfile = await _context.LearningProfiles
                .AsNoTracking()
                .Where(p => p.StudentId == studentId)
                .Select(p => new { p.LearningGoals, p.TargetSkills })
                .FirstOrDefaultAsync(cancellationToken);
            goals = LearningProfileText.Goals(learningProfile?.LearningGoals);
            if (!string.IsNullOrWhiteSpace(learningProfile?.TargetSkills) && learningProfile.TargetSkills != "[]")
            {
                var areas = await _context.SkillAreas.AsNoTracking()
                    .Select(a => new { a.Id, a.Name })
                    .ToListAsync(cancellationToken);
                targetSkills = LearningProfileText.TargetSkills(learningProfile.TargetSkills, areas.Select(a => (a.Id, a.Name)));
            }
        }

        // 2. Streak and this week's active days come from practice sessions, counted by Vietnam calendar day
        // (UTC+7), so a session at 00:30 Vietnam time counts for that day and not the day before.
        var today = PondCatalog.VietnamDate(_clock.UtcNow);

        List<DateTimeOffset> recentSessionDates = [];
        if (_context.AiPracticeSessions is not null)
        {
            var windowStart = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero).AddDays(-31);
            recentSessionDates = await _context.AiPracticeSessions
                .AsNoTracking()
                .Where(s => s.StudentId == studentId && s.CreatedAt >= windowStart)
                .Select(s => s.CreatedAt)
                .ToListAsync(cancellationToken);
        }

        if (_context.DictationGameAttempts is not null)
        {
            var windowStart = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero).AddDays(-31);
            var recentDictationDates = await _context.DictationGameAttempts
                .AsNoTracking()
                .Where(a => a.StudentId == studentId && a.CompletedAt >= windowStart)
                .Select(a => a.CompletedAt)
                .ToListAsync(cancellationToken);
            recentSessionDates.AddRange(recentDictationDates);
        }

        // A finished listening quiz is a study day too (a speaking call counts from the moment it starts).
        if (_context.ListeningQuizAttempts is not null)
        {
            var windowStart = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero).AddDays(-31);
            var listeningDates = await _context.ListeningQuizAttempts
                .AsNoTracking()
                .Where(a => a.StudentId == studentId && a.CreatedAt >= windowStart)
                .Select(a => a.CreatedAt)
                .ToListAsync(cancellationToken);
            recentSessionDates.AddRange(listeningDates);
        }

        // So is a finished self-study session (its table may not be there yet).
        if (await _context.HasSelfStudySchemaAsync(cancellationToken))
        {
            var windowStart = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero).AddDays(-31);
            var selfStudyDates = await _context.SelfStudySessions
                .AsNoTracking()
                .Where(s => s.StudentId == studentId && s.Status == SelfStudyStatuses.Completed && s.EndedAt >= windowStart)
                .Select(s => s.EndedAt!.Value)
                .ToListAsync(cancellationToken);
            recentSessionDates.AddRange(selfStudyDates);
        }

        // The same calculator the rest of the app uses for study days, so the Hub and the Overview cannot disagree.
        var activeDays = ActivityDayCalculator.ActiveDays(recentSessionDates);
        var weeklyActiveDays = ActivityDayCalculator.ActiveWeekdays(activeDays, today); // 0 = Monday ... 6 = Sunday
        var streak = ActivityDayCalculator.CurrentStreak(activeDays, today);

        // 3. The mentor's own feedback is the current grade's Feedback. (It used to read the student's
        // ExerciseAnswersJson, which is the student's answers, and then froze that copy in memory.)
        var latestFeedback = await _context.Grades
            .AsNoTracking()
            .Where(g => g.IsCurrent
                && g.Feedback != ""
                && g.Submission.StudentId == studentId
                && g.Submission.Status == SubmissionStatus.Returned)
            .OrderByDescending(g => g.GradedAt)
            .Select(g => g.Feedback)
            .FirstOrDefaultAsync(cancellationToken);

        AdaptivePlacementResult? placementEvidence=null;
        var placementLevel=CurrentLevel.None;
        if(await _context.HasCatalogAuthoringSchemaAsync(cancellationToken))
        {
            placementLevel=await CurrentLevels.ForStudentAsync(_context,studentId,cancellationToken);
            var json=await (from e in _context.ResultEstimates.AsNoTracking()
                join attempt in _context.AssessmentAttempts.AsNoTracking() on e.AttemptId equals attempt.Id
                where attempt.StudentId==studentId && e.IsCurrent && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(e.MethodVersion)
                orderby e.EstimationStatus == "InsufficientEvidence", e.CreatedAt descending,e.Id descending select e.EvidenceSummaryJson).FirstOrDefaultAsync(cancellationToken);
            if(json is not null) placementEvidence=DeserializeSafe<AdaptivePlacementResult>(json);
        }
        // Structured, attributable evidence is read from immutable results. Do not overwrite
        // Speaking memory or turn a provisional question band into an official global level.
        return new StudentAiContextSummaryDto(
            EffectiveCefrLevel: memory?.EffectiveCefrLevel ?? StudentLevelWording.DefaultCefr,
            EffectiveCourseLevel: (memory?.EffectiveCourseLevel ?? CourseLevel.Beginner).ToString(),
            LearningGoals: goals,
            // Nothing records devices any more; the field stays in the prompts' contract.
            DeviceAvailability: [],
            StrongestSkill: masteryData.StrongestSkill,
            WeakestSkill: masteryData.WeakestSkill,
            ActiveWeaknesses: memoryData.ActiveWeaknesses,
            LastMentorFeedback: latestFeedback,
            StreakDays: streak,
            WeeklyActiveDays: weeklyActiveDays,
            PlacementEvidence: placementEvidence,
            PlacementLevel: placementLevel.Confirmed,
            PlacementLevelHolding: placementLevel.Holding,
            SkillLevels: skillLevels,
            TargetSkills: targetSkills ?? []);
    }

    private static T? DeserializeSafe<T>(string json) where T : class
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true }); }
        catch { return null; }
    }


    private sealed class SkillMasteryPayload
    {
        public SkillHighlightDto? StrongestSkill { get; set; }
        public SkillHighlightDto? WeakestSkill { get; set; }
    }

    private sealed class MemoryPayload
    {
        public List<string> ActiveWeaknesses { get; set; } = [];
        public string? LastMentorFeedback { get; set; }
    }
}
