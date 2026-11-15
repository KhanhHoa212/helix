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
            // The retired fixed-paper Placement test no longer seeds the level. Adaptive Placement evidence is read
            // separately below and never overwrites memory with a provisional question band.
            var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
            memory = new StudentAiMemory
            {
                StudentId = studentId,
                EffectiveCefrLevel = "A1",
                EffectiveCourseLevel = CourseLevel.Beginner,
                CreatedAt = now,
                UpdatedAt = now
            };
            _context.StudentAiMemories.Add(memory);
            await _context.SaveChangesAsync(cancellationToken);
        }

        var memoryData = DeserializeSafe<MemoryPayload>(memory.LearningMemoryJson) ?? new MemoryPayload();
        var profileData = DeserializeSafe<CoreProfilePayload>(memory.CoreProfileJson) ?? new CoreProfilePayload();
        var masteryData = DeserializeSafe<SkillMasteryPayload>(memory.SkillMasteryJson) ?? new SkillMasteryPayload();

        // 2. Tính toán streak thực tế và các ngày hoạt động trong tuần hiện tại từ bảng AiPracticeSessions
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

        // 3. Chỉ truy vấn nhận xét Mentor khi memory chưa có sẵn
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
