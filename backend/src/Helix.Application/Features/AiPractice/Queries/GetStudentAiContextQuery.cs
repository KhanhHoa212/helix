using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Helix.Application.Features.AdaptivePlacement;

namespace Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;

public sealed record GetStudentAiContextQuery : IRequest<StudentAiContextSummaryDto>;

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
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var student = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == studentId, cancellationToken)
            ?? throw new NotFoundException("Student account not found.");

        if (student.Role != UserRole.Student || student.Status != UserStatus.Active)
            throw new ForbiddenAccessException();

        // 1. Đọc hoặc khởi tạo bản ghi StudentAiMemory
        var memory = await _context.StudentAiMemories
            .FirstOrDefaultAsync(m => m.StudentId == studentId, cancellationToken);

        if (memory is null)
        {
            // Seed the effective level from the latest placement result when available.
            var placement = await _context.AssessmentResults
                .AsNoTracking()
                .Where(r => r.StudentId == studentId && r.UsedForMatching)
                .OrderByDescending(r => r.CreatedAt)
                .Select(r => new { r.CefrLevel, r.SuggestedLevel })
                .FirstOrDefaultAsync(cancellationToken);

            var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
            memory = new StudentAiMemory
            {
                StudentId = studentId,
                EffectiveCefrLevel = placement?.CefrLevel.ToString() ?? "A1",
                EffectiveCourseLevel = placement?.SuggestedLevel ?? CourseLevel.Beginner,
                CreatedAt = now,
                UpdatedAt = now
            };
            _context.StudentAiMemories.Add(memory);
            await _context.SaveChangesAsync(cancellationToken);
        }

        var memoryData = DeserializeSafe<MemoryPayload>(memory.LearningMemoryJson) ?? new MemoryPayload();
        var profileData = DeserializeSafe<CoreProfilePayload>(memory.CoreProfileJson) ?? new CoreProfilePayload();
        var masteryData = DeserializeSafe<SkillMasteryPayload>(memory.SkillMasteryJson) ?? new SkillMasteryPayload();

        // 2. Tự động tính toán SkillMastery từ kết quả Placement nếu chưa từng có dữ liệu
        if (masteryData.StrongestSkill is null && masteryData.WeakestSkill is null && _context.SkillAreas is not null)
        {
            var latestPlacement = await _context.AssessmentResults
                .AsNoTracking()
                .Where(r => r.StudentId == studentId && r.UsedForMatching)
                .OrderByDescending(r => r.CreatedAt)
                .Select(r => new { r.SkillScores })
                .FirstOrDefaultAsync(cancellationToken);

            if (latestPlacement is not null && !string.IsNullOrWhiteSpace(latestPlacement.SkillScores) && latestPlacement.SkillScores != "{}")
            {
                try
                {
                    using var doc = JsonDocument.Parse(latestPlacement.SkillScores);
                    var skillAreas = await _context.SkillAreas
                        .AsNoTracking()
                        .ToDictionaryAsync(s => s.Id, s => s.Name, cancellationToken);

                    var parsedScores = new List<SkillHighlightDto>();
                    foreach (var prop in doc.RootElement.EnumerateObject())
                    {
                        if (int.TryParse(prop.Name, out var skillId) && skillAreas.TryGetValue(skillId, out var skillName))
                        {
                            decimal percent = 0;
                            if (prop.Value.TryGetProperty("percent", out var percentProp) && percentProp.TryGetDecimal(out var pVal))
                            {
                                percent = pVal;
                            }
                            else if (prop.Value.TryGetProperty("Percent", out var pProp2) && pProp2.TryGetDecimal(out var pVal2))
                            {
                                percent = pVal2;
                            }
                            parsedScores.Add(new SkillHighlightDto(skillId, skillName, (int)Math.Round(percent)));
                        }
                    }

                    if (parsedScores.Count > 0)
                    {
                        var sorted = parsedScores.OrderByDescending(s => s.Percent).ToList();
                        masteryData.StrongestSkill = sorted.First();
                        masteryData.WeakestSkill = sorted.Last();

                        memory.SkillMasteryJson = JsonSerializer.Serialize(masteryData);
                        memory.UpdatedAt = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
                        await _context.SaveChangesAsync(cancellationToken);
                    }
                }
                catch
                {
                    // Giữ null an toàn nếu json không khớp format
                }
            }
        }

        // 3. Tính toán streak thực tế và các ngày hoạt động trong tuần hiện tại từ bảng AiPracticeSessions
        var nowUtc = _clock.UtcNow;
        var startOfWeek = nowUtc.Date.AddDays(-(int)nowUtc.DayOfWeek + (int)DayOfWeek.Monday);
        if (nowUtc.DayOfWeek == DayOfWeek.Sunday)
        {
            startOfWeek = startOfWeek.AddDays(-7);
        }

        List<DateTimeOffset> recentSessionDates = [];
        if (_context.AiPracticeSessions is not null)
        {
            recentSessionDates = await _context.AiPracticeSessions
                .AsNoTracking()
                .Where(s => s.StudentId == studentId && s.CreatedAt >= DateTimeOffset.UtcNow.AddDays(-30))
                .Select(s => s.CreatedAt)
                .ToListAsync(cancellationToken);
        }

        if (_context.DictationGameAttempts is not null)
        {
            var recentDictationDates = await _context.DictationGameAttempts
                .AsNoTracking()
                .Where(a => a.StudentId == studentId && a.CompletedAt >= DateTimeOffset.UtcNow.AddDays(-30))
                .Select(a => a.CompletedAt)
                .ToListAsync(cancellationToken);
            recentSessionDates.AddRange(recentDictationDates);
        }

        var distinctDates = recentSessionDates
            .Select(d => d.UtcDateTime.Date)
            .Distinct()
            .ToHashSet();

        // 0 = Thứ 2, 1 = Thứ 3, ..., 6 = Chủ Nhật
        var weeklyActiveDays = new List<int>();
        for (int i = 0; i < 7; i++)
        {
            var day = startOfWeek.AddDays(i);
            if (distinctDates.Contains(day))
            {
                weeklyActiveDays.Add(i);
            }
        }

        int streak = 0;
        var checkDate = nowUtc.Date;
        if (!distinctDates.Contains(checkDate))
        {
            checkDate = checkDate.AddDays(-1);
        }
        while (distinctDates.Contains(checkDate))
        {
            streak++;
            checkDate = checkDate.AddDays(-1);
        }

        // 4. Chỉ truy vấn nhận xét Mentor khi memory chưa có sẵn
        var latestFeedback = memoryData.LastMentorFeedback;
        if (latestFeedback is null)
        {
            latestFeedback = await _context.Submissions
                .AsNoTracking()
                .Where(s => s.StudentId == studentId && s.Status == SubmissionStatus.Returned)
                .OrderByDescending(s => s.UpdatedAt)
                .Select(s => s.ExerciseAnswersJson)
                .FirstOrDefaultAsync(cancellationToken);
        }

        AdaptivePlacementResult? placementEvidence=null;
        if(await _context.HasCatalogAuthoringSchemaAsync(cancellationToken))
        {
            var json=await (from e in _context.ResultEstimates.AsNoTracking()
                join attempt in _context.AssessmentAttempts.AsNoTracking() on e.AttemptId equals attempt.Id
                where attempt.StudentId==studentId && e.IsCurrent && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(e.MethodVersion)
                orderby e.EstimationStatus == "InsufficientEvidence", e.CreatedAt descending,e.Id descending select e.EvidenceSummaryJson).FirstOrDefaultAsync(cancellationToken);
            if(json is not null) placementEvidence=DeserializeSafe<AdaptivePlacementResult>(json);
        }
        // Structured, attributable evidence is read from immutable results. Do not overwrite
        // Speaking memory or turn a provisional question band into an official global level.
        return new StudentAiContextSummaryDto(
            EffectiveCefrLevel: memory.EffectiveCefrLevel,
            EffectiveCourseLevel: memory.EffectiveCourseLevel.ToString(),
            LearningGoals: profileData.Goals,
            DeviceAvailability: profileData.Devices,
            StrongestSkill: masteryData.StrongestSkill,
            WeakestSkill: masteryData.WeakestSkill,
            ActiveWeaknesses: memoryData.ActiveWeaknesses,
            LastMentorFeedback: latestFeedback,
            StreakDays: streak,
            WeeklyActiveDays: weeklyActiveDays,
            PlacementEvidence: placementEvidence);
    }

    private static T? DeserializeSafe<T>(string json) where T : class
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true }); }
        catch { return null; }
    }

    private sealed class CoreProfilePayload
    {
        public List<string> Goals { get; set; } = [];
        public List<string> Devices { get; set; } = [];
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
