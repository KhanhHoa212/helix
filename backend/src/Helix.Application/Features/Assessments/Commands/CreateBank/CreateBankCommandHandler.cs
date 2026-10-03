using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Queries.GetBanks;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Assessments.Commands.CreateBank;

public class CreateBankCommandHandler : IRequestHandler<CreateBankCommand, BankDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public CreateBankCommandHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<BankDto> Handle(CreateBankCommand request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);

        long? classId = request.ClassId;
        if (request.Type == BankType.Placement)
        {
            AssessmentAccess.RequireCoordinator(actor);
            classId = null;
        }
        else if (request.Type == BankType.Class)
        {
            if (classId is null)
            {
                throw new ValidationException("ClassId", "Class bank requires a class.");
            }

            var mentorId = await _context.Classes.AsNoTracking()
                .Where(c => c.Id == classId.Value)
                .Select(c => (long?)c.MentorId)
                .SingleOrDefaultAsync(cancellationToken);
            if (mentorId is null)
            {
                throw new NotFoundException(nameof(Class), classId.Value);
            }

            AssessmentAccess.RequireMentorOfClass(actor, mentorId);
        }
        else
        {
            AssessmentAccess.RequireStudent(actor);
        }

        var bank = new QuestionBank
        {
            Name = request.Name.Trim(),
            Type = request.Type,
            OwnerId = actor.Id,
            ClassId = classId,
            ProgramId = request.ProgramId
        };

        _context.QuestionBanks.Add(bank);
        await _context.SaveChangesAsync(cancellationToken);

        return new BankDto(bank.Id, bank.Name, bank.Type, bank.ClassId, bank.ProgramId, bank.IsLocked);
    }
}
