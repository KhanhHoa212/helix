using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.AiPractice.Queries.GetFixItItems;

/// <summary>
/// The "Fix it" drill for one session, built on the server so the text shown is exactly the text
/// pronunciation-service scores: up to two sentences to say the better way, plus the weakest
/// sound practised with the minimal-pair bank. The sentences are the call's own (its stored report,
/// see <see cref="SessionMistakes"/>); a topic no longer in the student's memory has nothing to practise.
/// </summary>
public sealed record GetFixItItemsQuery(long SessionId) : IRequest<IReadOnlyList<FixItItemDto>>;

public sealed class GetFixItItemsQueryHandler : IRequestHandler<GetFixItItemsQuery, IReadOnlyList<FixItItemDto>>
{
    private const int MaxSentences = 2;
    private const int MaxSounds = 1;

    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetFixItItemsQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<FixItItemDto>> Handle(GetFixItItemsQuery request, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !long.TryParse(_currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var session = await _context.AiPracticeSessions
            .AsNoTracking()
            .Where(s => s.Id == request.SessionId && s.StudentId == studentId)
            .Select(s => new { s.SummaryFeedbackJson, s.CompletedAt, s.CreatedAt })
            .FirstOrDefaultAsync(cancellationToken);
        if (AiPracticeJson.Read<GeminiSessionSummaryResult>(session?.SummaryFeedbackJson) is not { } summary)
            return [];

        var memoryJson = await _context.StudentAiMemories
            .AsNoTracking()
            .Where(m => m.StudentId == studentId)
            .Select(m => m.LearningMemoryJson)
            .FirstOrDefaultAsync(cancellationToken);

        if (string.IsNullOrWhiteSpace(memoryJson))
            return [];

        var mistakes = SessionMistakes.Of(request.SessionId, summary.ExtractedMistakes, AiPracticeJson.Memory(memoryJson).RecordedMistakes,
                session!.CompletedAt ?? session.CreatedAt)
            .Where(item => SessionMistakes.Parse(item.Id) is not null)
            .ToList();

        return Build(mistakes);
    }

    internal static IReadOnlyList<FixItItemDto> Build(IReadOnlyList<AiRecordedMistakeItem> sessionMistakes)
    {
        // Mistakes not mastered yet come first; keep the report's order otherwise.
        var ordered = sessionMistakes
            .OrderBy(m => string.Equals(m.MasteryStatus, "Mastered", StringComparison.OrdinalIgnoreCase))
            .ToList();

        var sentences = ordered
            .Where(m => !MistakeMastery.IsSound(m))
            .Where(m => m.CorrectedExcerpt.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length >= 2)
            .Take(MaxSentences)
            .Select(m => new FixItItemDto(
                m.Id, "sentence", m.OriginalExcerpt, MistakeMastery.FixItTarget(m), Phone: null, TipVi: m.Explanation, Pairs: []));

        var sounds = ordered
            .Where(MistakeMastery.IsSound)
            .Select(m => (Mistake: m, Phone: MinimalPairBank.PhoneFromTag(m.GrammarRuleTag)))
            .Where(x => !string.IsNullOrWhiteSpace(MistakeMastery.FixItTarget(x.Mistake)))
            // Sounds the bank covers have a proper drill: prefer them.
            .OrderBy(x => MinimalPairBank.Find(x.Phone) is null)
            .Take(MaxSounds)
            .Select(x =>
            {
                var entry = MinimalPairBank.Find(x.Phone);
                return new FixItItemDto(
                    x.Mistake.Id,
                    "sound",
                    Original: null,
                    MistakeMastery.FixItTarget(x.Mistake),
                    x.Phone,
                    entry?.TipVi,
                    entry?.Pairs.Select(p => new FixItPairDto(p.Target, p.Contrast)).ToList() ?? []);
            });

        return [.. sentences, .. sounds];
    }
}
