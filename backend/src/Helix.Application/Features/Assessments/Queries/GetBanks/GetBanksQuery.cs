using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Assessments.Queries.GetBanks;

public record BankDto(long Id, string Name, BankType Type, long? ClassId, long? ProgramId, bool IsLocked, int QuestionCount = 0);

public record GetBanksQuery(BankType? Type = null) : IRequest<IReadOnlyList<BankDto>>;
