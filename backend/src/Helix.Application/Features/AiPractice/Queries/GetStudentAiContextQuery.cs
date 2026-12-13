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

        // The account check, the AI memory row, the learning profile (with the skill areas its goals name) and the latest mentor
        // feedback in one round trip: the database is remote, and each trip costs more than these small reads.
        // 1. Read-only: a GET must not create rows. A student with no memory yet gets the defaults in memory;
        // the row is created lazily by the first write (StudentAiMemoryStore).
        var student = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == studentId)
            .Select(u => new
            {
                u.Role,
                u.Status,
                Memory = _context.StudentAiMemories.Where(m => m.StudentId == studentId)
                    .Select(m => new { m.LearningMemoryJson, m.SkillMasteryJson })
                    .FirstOrDefault(),
                Profile = _context.LearningProfiles.Where(p => p.StudentId == studentId)
                    .Select(p => new { p.LearningGoals, p.TargetSkills })
                    .FirstOrDefault(),
                Areas = _context.SkillAreas.Select(a => new { a.Id, a.Name }).ToList(),
                // 3. The mentor's own feedback is the current grade's Feedback. (It used to read the student's
                // ExerciseAnswersJson, which is the student's answers, and then froze that copy in memory.)
                Feedback = _context.Grades
                    .Where(g => g.IsCurrent
                        && g.Feedback != ""
                        && g.Submission.StudentId == studentId
                        && g.Submission.Status == SubmissionStatus.Returned)
                    .OrderByDescending(g => g.GradedAt)
                    .Select(g => g.Feedback)
                    .FirstOrDefault(),
            })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Student account not found.");

        if (student.Role != UserRole.Student || student.Status != UserStatus.Active)
            throw new ForbiddenAccessException();

        var memory = student.Memory;

        var memoryData = DeserializeSafe<LearningMemoryPayload>(memory?.LearningMemoryJson ?? string.Empty) ?? new LearningMemoryPayload();
        var masteryData = DeserializeSafe<SkillMasteryPayload>(memory?.SkillMasteryJson ?? string.Empty) ?? new SkillMasteryPayload();
        // The same row, read once: the per-skill levels come from the state the ledger built, not from a second query.
        var skillLevels = SkillLevelsOf(memory?.SkillMasteryJson);

        // What the student wrote in their learning profile: the goals (one per line) and the skills they want to focus on. The memory's
        // CoreProfileJson, EffectiveCefrLevel and EffectiveCourseLevel are not read: nothing writes them (D8; the columns go in slice 4.4).
        var learningProfile = student.Profile;
        IReadOnlyList<string> goals = LearningProfileText.Goals(learningProfile?.LearningGoals);
        IReadOnlyList<string>? targetSkills = null;
        if (!string.IsNullOrWhiteSpace(learningProfile?.TargetSkills) && learningProfile.TargetSkills != "[]")
            targetSkills = LearningProfileText.TargetSkills(learningProfile.TargetSkills, student.Areas.Select(a => (a.Id, a.Name)));

        // 2. Streak and this week's active days come from practice sessions, counted by Vietnam calendar day
        // (UTC+7), so a session at 00:30 Vietnam time counts for that day and not the day before.
        var today = PondCatalog.VietnamDate(_clock.UtcNow);

        // Every kind of practice of the last month, read in one round trip (see StudyMoments), and further back only while the
        // streak goes on (StudyStreakReader). The same reader and calculator as the rest of the app, so no two screens disagree.
        var activeDays = await StudyStreakReader.DaysAsync(_context, studentId, new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero),
            cancellationToken);
        var weeklyActiveDays = ActivityDayCalculator.ActiveWeekdays(activeDays, today); // 0 = Monday ... 6 = Sunday
        var streak = ActivityDayCalculator.CurrentStreak(activeDays, today);

        var latestFeedback = student.Feedback;

        AdaptivePlacementResult? placementEvidence=null;
        var placementLevel=CurrentLevel.None;
        if(await _context.HasCatalogAuthoringSchemaAsync(cancellationToken))
        {
            // The level and the evidence of the best result from the same rows, read once.
            var results=await CurrentLevels.ResultsOfAsync(_context,studentId,true,cancellationToken);
            placementLevel=CurrentLevels.Of(results);
            var json=results.OrderBy(e=>e.EstimationStatus=="InsufficientEvidence").ThenByDescending(e=>e.CreatedAt)
                .ThenByDescending(e=>e.ResultId).Select(e=>e.EvidenceJson).FirstOrDefault();
            if(json is not null) placementEvidence=DeserializeSafe<AdaptivePlacementResult>(json);
        }
        // Structured, attributable evidence is read from immutable results. Do not overwrite
        // Speaking memory or turn a provisional question band into an official global level.
        return new StudentAiContextSummaryDto(
            LearningGoals: goals,
            // Nothing records devices any more; the field stays in the prompts' contract.
            DeviceAvailability: [],
            StrongestSkill: masteryData.StrongestSkill,
            WeakestSkill: masteryData.WeakestSkill,
            // Worked out from the open mistakes (plan, slice 2.3): a free-text list left in an old row is not read.
            ActiveWeaknesses: MistakeMastery.ActiveWeaknesses(memoryData.RecordedMistakes ?? [], new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero)),
            LastMentorFeedback: latestFeedback,
            MemoryNotes: memoryData.MemoryNotes ?? [],
            StreakDays: streak,
            WeeklyActiveDays: weeklyActiveDays,
            PlacementEvidence: placementEvidence,
            PlacementLevel: placementLevel.Confirmed,
            PlacementLevelHolding: placementLevel.Holding,
            SkillLevels: skillLevels,
            TargetSkills: targetSkills ?? [],
            SpeakingLevel: await SpeakingProgression.LevelAsync(_context, studentId, cancellationToken));
    }

    /// <summary>What is known about each skill, from the skill state kept in the memory row; null when the student has none yet.</summary>
    internal static List<StudentSkillLevelDto>? SkillLevelsOf(string? skillMasteryJson) =>
        LearningStateReader.Read(skillMasteryJson)?.Skills
            .Select(s => new StudentSkillLevelDto(s.Skill, s.Measured?.Band, s.Measured?.HeldBand, s.Status.ToString(), s.Score, s.Confidence,
                s.Measured?.Source, s.Measured?.At))
            .ToList();

    /// <summary>
    /// When the student practised in the window, one instant per activity, as one query (a single round trip): finished speaking calls (when
    /// they finished), finished dictations, finished listening quizzes and listening dictations, finished self-study sessions, mistake reviews
    /// and "Fix it" drills (from the learning ledger), class homework handed in, finished vocabulary quizzes and flashcard sittings with at
    /// least a minute of active time. Null when there is nothing to read. <paramref name="selfStudy"/>, <paramref name="ledger"/> and
    /// <paramref name="listeningDictation"/> say whether those tables exist yet.
    /// </summary>
    internal static IQueryable<DateTimeOffset>? StudyMoments(IApplicationDbContext db, long studentId, DateTimeOffset windowStart,
        bool selfStudy, bool ledger, bool listeningDictation)
    {
        IQueryable<DateTimeOffset>? studyMoments = null;
        // A call makes a study day once it was finished, on the day it was finished: opening one and hanging up is not studying.
        if (db.AiPracticeSessions is not null)
            studyMoments = db.AiPracticeSessions.AsNoTracking()
                .Where(x => x.StudentId == studentId && x.Status == "Completed" && x.CompletedAt >= windowStart)
                .Select(x => x.CompletedAt!.Value);
        if (db.DictationGameAttempts is not null)
        {
            var dictations = db.DictationGameAttempts.AsNoTracking()
                .Where(a => a.StudentId == studentId && a.CompletedAt >= windowStart)
                .Select(a => a.CompletedAt);
            studyMoments = studyMoments is null ? dictations : studyMoments.Concat(dictations);
        }
        // A finished listening quiz is a study day too (an attempt is saved once it is finished).
        if (db.ListeningQuizAttempts is not null)
        {
            var listening = db.ListeningQuizAttempts.AsNoTracking()
                .Where(a => a.StudentId == studentId && a.CreatedAt >= windowStart)
                .Select(a => a.CreatedAt);
            studyMoments = studyMoments is null ? listening : studyMoments.Concat(listening);
        }
        // And a finished listening dictation (its table may not be there yet).
        if (listeningDictation)
        {
            var dictated = db.ListeningDictationAttempts.AsNoTracking()
                .Where(a => a.StudentId == studentId && a.CreatedAt >= windowStart)
                .Select(a => a.CreatedAt);
            studyMoments = studyMoments is null ? dictated : studyMoments.Concat(dictated);
        }
        // So is a finished self-study session (its table may not be there yet), read in the same statement.
        if (selfStudy)
        {
            var sessions = db.SelfStudySessions
                .AsNoTracking()
                .Where(s => s.StudentId == studentId && s.Status == SelfStudyStatuses.Completed && s.EndedAt >= windowStart)
                .Select(s => s.EndedAt!.Value);
            studyMoments = studyMoments is null ? sessions : studyMoments.Concat(sessions);
        }
        // So are a mistake review and a "Fix it" drill, which only the learning ledger remembers (its table may not be there yet).
        if (ledger)
        {
            var ledgerSources = ActivityDayCalculator.LedgerStudySources;
            var practised = db.LearningEvidenceLedger.AsNoTracking()
                .Where(e => e.StudentId == studentId && e.OccurredAt >= windowStart && ledgerSources.Contains(e.Source))
                .Select(e => e.OccurredAt);
            studyMoments = studyMoments is null ? practised : studyMoments.Concat(practised);
        }
        // So is class homework the student handed in (any kind: a quiz, an essay, a file), on the day it was handed in (slice 4.3).
        if (db.Submissions is not null)
        {
            var homework = db.Submissions.AsNoTracking()
                .Where(s => s.StudentId == studentId && s.Status != SubmissionStatus.NotSubmitted && s.SubmittedAt >= windowStart)
                .Select(s => s.SubmittedAt!.Value);
            studyMoments = studyMoments is null ? homework : studyMoments.Concat(homework);
        }
        // And a vocabulary lesson: a finished quiz, or flashcards studied with at least a minute of active time.
        if (db.VocabTestAttempts is not null)
        {
            var quizzes = db.VocabTestAttempts.AsNoTracking()
                .Where(a => a.StudentId == studentId && a.Finished && a.FinishedAt >= windowStart)
                .Select(a => a.FinishedAt!.Value);
            studyMoments = studyMoments is null ? quizzes : studyMoments.Concat(quizzes);
        }
        if (db.VocabStudySessions is not null)
        {
            var cards = db.VocabStudySessions.AsNoTracking()
                .Where(s => s.StudentId == studentId && s.ActiveSeconds >= ActivityDayCalculator.MinVocabularyActiveSeconds
                            && s.LastActivityAt >= windowStart)
                .Select(s => s.LastActivityAt);
            studyMoments = studyMoments is null ? cards : studyMoments.Concat(cards);
        }
        return studyMoments;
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
}
