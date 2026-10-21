using Helix.Application.Features.Assessments.Queries.GetBanks;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Commands.CreateBank;

public record CreateBankCommand(
    string Name,
    BankType Type,
    long? ClassId,
    long? ProgramId) : IRequest<BankDto>;
