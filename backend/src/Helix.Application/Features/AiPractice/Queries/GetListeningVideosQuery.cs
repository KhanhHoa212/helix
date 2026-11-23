using Helix.Application.Contracts.Services;
using Helix.Application.Features.AiPractice.DTOs;
using MediatR;

namespace Helix.Application.Features.AiPractice.Queries.GetListeningVideos;

/// <summary>The listening library for the lobby, ordered from easiest to hardest.</summary>
public sealed record GetListeningVideosQuery : IRequest<IReadOnlyList<ListeningVideoDto>>;

public sealed class GetListeningVideosQueryHandler
    : IRequestHandler<GetListeningVideosQuery, IReadOnlyList<ListeningVideoDto>>
{
    private readonly IListeningVideoLibrary _library;

    public GetListeningVideosQueryHandler(IListeningVideoLibrary library) => _library = library;

    public Task<IReadOnlyList<ListeningVideoDto>> Handle(GetListeningVideosQuery request, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<ListeningVideoDto>>(_library.Videos
            .Select(v => new ListeningVideoDto(
                v.VideoId, v.Title, v.ChannelTitle, v.CefrLevel, v.Topic, v.Description, v.DurationSeconds))
            .ToList());
}
