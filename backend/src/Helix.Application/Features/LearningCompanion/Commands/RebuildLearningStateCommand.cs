using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using MediatR;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.LearningCompanion.Commands;

/// <summary>
/// Recomputes skill state from the evidence ledger for one student, or for one page of students (Admin only, see the controller).
/// </summary>
public sealed record RebuildLearningStateCommand(long? StudentId, long AfterStudentId = 0, int Take = LearningStateRebuilder.MaxPageSize)
    : IRequest<RebuildLearningStateResult>, IAuditableCommand
{
    public string AuditAction => "LearningState.Rebuilt";
    public string AuditEntityType => "Student";
    public string? AuditEntityId => StudentId?.ToString(System.Globalization.CultureInfo.InvariantCulture);
    public string AuditDetails => StudentId is null ? $"After={AfterStudentId};Take={Take}" : "Single";
}

public sealed class RebuildLearningStateCommandValidator : AbstractValidator<RebuildLearningStateCommand>
{
    public RebuildLearningStateCommandValidator()
    {
        RuleFor(x => x.StudentId).GreaterThan(0).When(x => x.StudentId is not null);
        RuleFor(x => x.AfterStudentId).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).InclusiveBetween(1, LearningStateRebuilder.MaxPageSize);
    }
}

public sealed class RebuildLearningStateCommandHandler : IRequestHandler<RebuildLearningStateCommand, RebuildLearningStateResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly ILogger<RebuildLearningStateCommandHandler> _logger;

    public RebuildLearningStateCommandHandler(
        IApplicationDbContext context, IDateTimeService clock, ILogger<RebuildLearningStateCommandHandler> logger)
    {
        _context = context;
        _clock = clock;
        _logger = logger;
    }

    public async Task<RebuildLearningStateResult> Handle(RebuildLearningStateCommand request, CancellationToken cancellationToken)
    {
        if (!await _context.HasLearningLedgerSchemaAsync(cancellationToken))
            throw new ConflictException("The learning evidence ledger is not available until its migration is applied.", "LEARNING_LEDGER_SCHEMA_REQUIRED");

        return await LearningStateRebuilder.RebuildAsync(
            _context, request.StudentId, request.AfterStudentId, request.Take,
            new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero), cancellationToken, _logger);
    }
}
