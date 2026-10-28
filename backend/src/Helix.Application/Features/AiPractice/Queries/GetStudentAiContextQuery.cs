using System.Text.Json;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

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

        // 2. Chỉ truy vấn nhận xét Mentor khi memory chưa có sẵn.
        // Đây là query DB cuối cùng trong luồng context, nên bỏ được một roundtrip ~100ms.
        var latestFeedback = memoryData.LastMentorFeedback;
        if (latestFeedback is null)
        {
            latestFeedback = await _context.Submissions
                .AsNoTracking()
                .Where(s => s.StudentId == studentId && s.Status == SubmissionStatus.Returned)
                .OrderByDescending(s => s.UpdatedAt)
                .Select(s => s.ExerciseAnswersJson) // Hoặc lấy từ bảng Grades tùy mapping hiện tại
                .FirstOrDefaultAsync(cancellationToken);
        }

        return new StudentAiContextSummaryDto(
            EffectiveCefrLevel: memory.EffectiveCefrLevel,
            EffectiveCourseLevel: memory.EffectiveCourseLevel.ToString(),
            LearningGoals: profileData.Goals,
            DeviceAvailability: profileData.Devices,
            StrongestSkill: masteryData.StrongestSkill,
            WeakestSkill: masteryData.WeakestSkill,
            ActiveWeaknesses: memoryData.ActiveWeaknesses,
            LastMentorFeedback: latestFeedback);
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