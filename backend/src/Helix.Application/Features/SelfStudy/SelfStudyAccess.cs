using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.SelfStudy;

public static class SelfStudyAccess
{
    /// <summary>
    /// The signed-in student: an active student account, on a database that has the self-study tables. Until their migration is
    /// applied every self-study request answers "unavailable" and nothing else changes.
    /// </summary>
    public static async Task<long> StudentIdAsync(IApplicationDbContext db, ICurrentUserService currentUser,
        CancellationToken cancellationToken)
    {
        if (!currentUser.IsAuthenticated || !long.TryParse(currentUser.UserId, out var studentId))
            throw new UnauthorizedAccessException();

        var student = await db.Users.AsNoTracking()
            .Where(user => user.Id == studentId).Select(user => new { user.Role, user.Status })
            .FirstOrDefaultAsync(cancellationToken) ?? throw new NotFoundException("Student account not found.");
        if (student.Role != UserRole.Student || student.Status != UserStatus.Active) throw new ForbiddenAccessException();

        if (!await db.HasSelfStudySchemaAsync(cancellationToken))
            throw new ServiceUnavailableException("Self-study is not available yet.", SelfStudyCodes.Unavailable);
        return studentId;
    }

    public static DateTimeOffset Now(IDateTimeService clock) => new(clock.UtcNow, TimeSpan.Zero);
}
