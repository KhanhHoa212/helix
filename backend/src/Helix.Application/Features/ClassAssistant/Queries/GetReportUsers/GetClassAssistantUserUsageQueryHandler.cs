using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Responses;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.ClassAssistant.Common;
using Helix.Application.Features.ClassAssistant.Queries.GetReport;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.ClassAssistant.Queries.GetReportUsers;

/// <summary>
/// One row per person who started a conversation in the period (same Vietnam-local window as the report), most active first.
/// Turns are the person's answered turns in that window, whichever conversation they belong to. Counts only.
/// </summary>
public sealed class GetClassAssistantUserUsageQueryHandler(
    IApplicationDbContext context, ICurrentUserService currentUser, IDateTimeService clock)
    : IRequestHandler<GetClassAssistantUserUsageQuery, PagedResponse<ClassAssistantUserUsageDto>>
{
    public async Task<PagedResponse<ClassAssistantUserUsageDto>> Handle(
        GetClassAssistantUserUsageQuery request, CancellationToken cancellationToken)
    {
        var actor = await ClassAssistantAccess.RequireActorAsync(context, currentUser, cancellationToken);
        if (actor.Role != UserRole.Admin) throw new ForbiddenAccessException();

        var today = AcademicDeliveryPolicy.LocalTime(clock.UtcNow).Date;
        var start = GetClassAssistantReportQueryHandler.StartOfLocalDay(today.AddDays(-(request.Days - 1)));

        var perUser = context.AssistantConversations.AsNoTracking()
            .Where(c => c.CreatedAt >= start)
            .GroupBy(c => c.UserId)
            .Select(g => new
            {
                UserId = g.Key,
                Conversations = g.Count(),
                Programs = g.Count(c => c.ProgramCreatedAt != null),
                Courses = g.Count(c => c.CourseCreatedAt != null),
                Classes = g.Count(c => c.ClassCreatedAt != null),
                Up = g.Sum(c => c.ThumbsUpCount),
                Down = g.Sum(c => c.ThumbsDownCount),
                LastUsedAt = g.Max(c => c.LastMessageAt)
            });

        var total = await perUser.CountAsync(cancellationToken);
        var page = await perUser
            .OrderByDescending(u => u.Conversations).ThenBy(u => u.UserId)
            .Skip((request.PageNumber - 1) * request.PageSize).Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var ids = page.Select(u => u.UserId).ToList();
        var people = await context.Users.AsNoTracking()
            .Where(u => ids.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName, u.Role })
            .ToDictionaryAsync(u => u.Id, cancellationToken);
        var turns = await context.AssistantTurnMetrics.AsNoTracking()
            .Where(m => m.OccurredAt >= start && ids.Contains(m.Conversation.UserId))
            .GroupBy(m => m.Conversation.UserId)
            .Select(g => new { UserId = g.Key, Turns = g.Count(), Failed = g.Count(m => !m.Succeeded) })
            .ToDictionaryAsync(t => t.UserId, cancellationToken);

        var items = page.Select(u =>
        {
            people.TryGetValue(u.UserId, out var person);
            turns.TryGetValue(u.UserId, out var turn);
            return new ClassAssistantUserUsageDto(
                u.UserId, person?.FullName ?? string.Empty, person?.Role ?? UserRole.Coordinator, u.Conversations,
                u.Programs, u.Courses, u.Classes, turn?.Turns ?? 0, turn?.Failed ?? 0, u.Up, u.Down, u.LastUsedAt);
        }).ToList();

        return new PagedResponse<ClassAssistantUserUsageDto>
        {
            Items = items,
            PageNumber = request.PageNumber,
            PageSize = request.PageSize,
            TotalCount = total
        };
    }
}
