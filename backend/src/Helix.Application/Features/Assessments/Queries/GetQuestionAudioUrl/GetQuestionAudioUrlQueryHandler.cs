using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetQuestionAudioUrl;

/// <summary>
/// Mints a short-lived audio URL after authorization (BR-06/BR-40).
/// Coordinators and owning mentors may preview any audio;
/// students only for questions inside their own in-progress attempt.
/// </summary>
public class GetQuestionAudioUrlQueryHandler : IRequestHandler<GetQuestionAudioUrlQuery, QuestionAudioUrlResult>
{
    private const int ExpiryMinutes = 30;

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly IFileStorageService _storage;

    public GetQuestionAudioUrlQueryHandler(
        IApplicationDbContext context, ICurrentUserService currentUser, IFileStorageService storage)
    {
        _context = context;
        _currentUser = currentUser;
        _storage = storage;
    }

    public async Task<QuestionAudioUrlResult> Handle(GetQuestionAudioUrlQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var question = await _context.Questions.AsNoTracking()
            .Where(q => q.Id == request.QuestionId && q.IsActive)
            .Select(q => new { q.Id, q.AudioStorageKey, q.AllowedPlays, q.BankId })
            .SingleOrDefaultAsync(cancellationToken);

        if (question is null || question.AudioStorageKey is null)
        {
            throw new NotFoundException("Question audio", request.QuestionId);
        }

        var authorized = actor.Role is UserRole.Coordinator or UserRole.Admin;

        if (!authorized && actor.Role == UserRole.Mentor)
        {
            authorized = await _context.QuestionBanks.AsNoTracking()
                .AnyAsync(b => b.Id == question.BankId && b.OwnerId == actor.Id, cancellationToken);
        }

        if (!authorized && actor.Role == UserRole.Student && request.AttemptId.HasValue)
        {
            authorized = await (
                from t in _context.AssessmentAttempts.AsNoTracking()
                join aq in _context.AssessmentQuestions.AsNoTracking() on t.AssessmentId equals aq.AssessmentId
                where t.Id == request.AttemptId.Value
                    && t.StudentId == actor.Id
                    && t.Status == AttemptStatus.InProgress
                    && aq.QuestionId == request.QuestionId
                select aq.QuestionId).AnyAsync(cancellationToken);
        }

        if (!authorized)
        {
            throw new ForbiddenAccessException("This audio is outside the user's allowed scope.");
        }

        var url = await _storage.GetPresignedUrlAsync(
            question.AudioStorageKey, TimeSpan.FromMinutes(ExpiryMinutes), cancellationToken);

        return new QuestionAudioUrlResult(url, question.AllowedPlays, ExpiryMinutes);
    }
}
