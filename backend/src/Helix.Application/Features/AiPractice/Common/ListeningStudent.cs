using Helix.Application.Contracts.Services;

namespace Helix.Application.Features.AiPractice.Common;

internal static class ListeningStudent
{
    public static long Id(ICurrentUserService currentUser) =>
        OptionalId(currentUser) ?? throw new UnauthorizedAccessException();

    public static long? OptionalId(ICurrentUserService currentUser) =>
        currentUser.IsAuthenticated && long.TryParse(currentUser.UserId, out var id) ? id : null;
}
