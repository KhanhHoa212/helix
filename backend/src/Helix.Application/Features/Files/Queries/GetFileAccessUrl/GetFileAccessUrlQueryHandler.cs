using Helix.Application.Contracts.Services;
using MediatR;

namespace Helix.Application.Features.Files.Queries.GetFileAccessUrl;

public class GetFileAccessUrlQueryHandler : IRequestHandler<GetFileAccessUrlQuery, string>
{
    private readonly IFileStorageService _storage;

    public GetFileAccessUrlQueryHandler(IFileStorageService storage)
    {
        _storage = storage;
    }

    public Task<string> Handle(GetFileAccessUrlQuery request, CancellationToken cancellationToken)
    {
        TimeSpan? expiry = request.ExpiryMinutes.HasValue
            ? TimeSpan.FromMinutes(request.ExpiryMinutes.Value)
            : null; // Service default (15 minutes).

        return _storage.GetPresignedUrlAsync(request.StorageKey, expiry, cancellationToken);
    }
}
