using MediatR;

namespace Helix.Application.Features.Files.Queries.GetFileAccessUrl;

/// <summary>
/// Mints a short-lived read URL for a private object.
/// The CALLER must verify the current user may access the owning resource first
/// (BR-06) — this query only signs, it never authorizes.
/// </summary>
public record GetFileAccessUrlQuery(
    string StorageKey,
    int? ExpiryMinutes = null) : IRequest<string>;
