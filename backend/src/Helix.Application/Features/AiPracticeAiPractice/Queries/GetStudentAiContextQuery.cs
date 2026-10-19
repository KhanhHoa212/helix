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
            var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
            memory = new StudentAiMemory
            {
                StudentId = studentId,
                EffectiveCefrLevel = "A2",
                EffectiveCourseLevel = CourseLevel.Elementary,
                CreatedAt = now,
                UpdatedAt = now
            };
            _context.StudentAiMemories.Add(memory);
            await _context.SaveChangesAsync(cancellationToken);
        }

        // 2. Lấy nhận xét gần nhất của Mentor từ bài nộp đã trả điểm (Returned)
        var latestFeedback = await _context.Submissions
            .AsNoTracking()
            .Where(s => s.StudentId == studentId && s.Status == SubmissionStatus.Returned)
            .OrderByDescending(s => s.UpdatedAt)
            .Select(s => s.ExerciseAnswersJson) // Hoặc lấy từ bảng Grades tùy mapping hiện tại
            .FirstOrDefaultAsync(cancellationToken);

        var memoryData = DeserializeSafe<MemoryPayload>(memory.LearningMemoryJson) ?? new MemoryPayload();
        var profileData = DeserializeSafe<CoreProfilePayload>(memory.CoreProfileJson) ?? new CoreProfilePayload();
        var masteryData = DeserializeSafe<SkillMasteryPayload>(memory.SkillMasteryJson) ?? new SkillMasteryPayload();

        return new StudentAiContextSummaryDto(
            EffectiveCefrLevel: memory.EffectiveCefrLevel,
            EffectiveCourseLevel: memory.EffectiveCourseLevel.ToString(),
            LearningGoals: profileData.Goals.Count > 0
                ? profileData.Goals
                : ["Confident Everyday Conversation", "Understand English Music & Movies"],
            DeviceAvailability: profileData.Devices.Count > 0 ? profileData.Devices : ["Laptop"],
            StrongestSkill: masteryData.StrongestSkill,
            WeakestSkill: masteryData.WeakestSkill ?? new SkillHighlightDto(1, "Listening", 48),
            ActiveWeaknesses: memoryData.ActiveWeaknesses.Count > 0
                ? memoryData.ActiveWeaknesses
                : [
                    "Chú ý chia động từ thì quá khứ đơn (Past Simple) khi kể lại sự việc",
                    "Nghe bắt từ khóa trong các câu giao tiếp hàng ngày"
                ],
            LastMentorFeedback: memoryData.LastMentorFeedback ?? latestFeedback);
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