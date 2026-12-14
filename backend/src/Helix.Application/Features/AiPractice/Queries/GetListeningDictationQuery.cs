using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.AiPractice.DTOs;
using Helix.Application.Features.AiPractice.Queries.GetListeningQuiz;
using Helix.Application.Features.AiPractice.Queries.GetStudentAiContext;
using Helix.Application.Features.AiPractice.Queries.GetVideoTranscript;
using MediatR;

namespace Helix.Application.Features.AiPractice.Queries.GetListeningDictation;

/// <summary>
/// The dictation of a library video: its whole script, sentence by sentence (<see cref="ListeningDictation.Script"/>),
/// each with its clip. Nothing is written by AI, so it is ready at once.
/// </summary>
public sealed record GetListeningDictationQuery(string VideoId) : IRequest<ListeningDictationDto>;

public sealed class GetListeningDictationQueryValidator : AbstractValidator<GetListeningDictationQuery>
{
    public GetListeningDictationQueryValidator()
    {
        RuleFor(x => x.VideoId)
            .NotEmpty()
            .Matches("^[A-Za-z0-9_-]{11}$")
            .WithMessage("That is not a YouTube video id.");
    }
}

public sealed class GetListeningDictationQueryHandler : IRequestHandler<GetListeningDictationQuery, ListeningDictationDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ISender _sender;
    private readonly IDateTimeService _clock;
    private readonly ICurrentUserService _currentUser;

    public GetListeningDictationQueryHandler(
        IApplicationDbContext context,
        ISender sender,
        IDateTimeService clock,
        ICurrentUserService currentUser)
    {
        _context = context;
        _sender = sender;
        _clock = clock;
        _currentUser = currentUser;
    }

    public async Task<ListeningDictationDto> Handle(GetListeningDictationQuery request, CancellationToken cancellationToken)
    {
        var transcript = await ListeningDictation.TranscriptAsync(_sender, request.VideoId, cancellationToken);
        var script = ListeningDictation.Script(transcript.Sentences);
        if (script.Count < ListeningDictation.MinSentences)
            throw new ConflictException("This video has too few clear sentences for dictation. Try another video.");

        var level = ListeningLevel.For(await _sender.Send(new GetStudentAiContextQuery(), cancellationToken));
        var items = script.Select(s =>
        {
            var (start, end) = ListeningDictation.ClipOf(transcript.Sentences, s);
            return new ListeningDictationItemDto(s.Id, s.Text, start, end, ListeningTextAnswers.Words(s.Text).Count);
        }).ToList();

        await ListeningVisits.RememberOpenedAsync(
            _context, _clock, ListeningStudent.OptionalId(_currentUser), request.VideoId, cancellationToken);
        return new ListeningDictationDto(
            request.VideoId, transcript.Title, transcript.ChannelTitle, level, items,
            Guid.NewGuid().ToString("N"));
    }
}
