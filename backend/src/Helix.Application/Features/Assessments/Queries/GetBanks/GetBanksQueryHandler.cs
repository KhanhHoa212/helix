using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Queries.GetBanks;

public class GetBanksQueryHandler : IRequestHandler<GetBanksQuery, IReadOnlyList<BankDto>>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public GetBanksQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<BankDto>> Handle(GetBanksQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        var query = _context.QuestionBanks.AsNoTracking().AsQueryable();

        if (request.Type.HasValue)
        {
            query = query.Where(b => b.Type == request.Type.Value);
        }

        // Mentors only see their own class banks; students only their practice bank.
        if (actor.Role == UserRole.Mentor)
        {
            query = query.Where(b => b.Type != BankType.Placement && b.OwnerId == actor.Id);
        }
        else if (actor.Role == UserRole.Student)
        {
            query = query.Where(b => b.Type == BankType.Practice && b.OwnerId == actor.Id);
        }

        return await query
            .OrderBy(b => b.Name)
            .Select(b => new BankDto(
                b.Id,
                b.Name,
                b.Type,
                b.ClassId,
                b.ProgramId,
                b.IsLocked,
                b.Questions.Count(q => q.IsActive)))
            .ToListAsync(cancellationToken);
    }
}
