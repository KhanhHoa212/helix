using FluentValidation;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.AdaptivePlacement;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Application.Features.LearningCompanion.Commands;

/// <summary>
/// Writes the learning evidence of placement results that were saved before the ledger existed (or that a failed recording
/// missed). Safe to repeat: every row has a fixed key, so an attempt already recorded adds nothing. Admin only, and never run
/// by the system on its own.
/// </summary>
/// <param name="AttemptId">Record only this attempt. Null goes through every saved result, a page at a time.</param>
/// <param name="AfterAttemptId">Continue after this attempt id (the previous page's <c>NextAfterAttemptId</c>).</param>
public sealed record BackfillPlacementEvidenceCommand(long? AttemptId, long AfterAttemptId = 0, int Take = LearningStateRebuilder.MaxPageSize)
    : IRequest<BackfillPlacementEvidenceResult>, IAuditableCommand
{
    public string AuditAction => "LearningEvidence.PlacementBackfilled";
    public string AuditEntityType => "AssessmentAttempt";
    public string? AuditEntityId => AttemptId?.ToString(System.Globalization.CultureInfo.InvariantCulture);
    public string AuditDetails => AttemptId is null ? $"After={AfterAttemptId};Take={Take}" : "Single";
}

/// <param name="Attempts">Results looked at in this page.</param>
/// <param name="Recorded">Attempts that gained at least one new row.</param>
/// <param name="Unchanged">Attempts already fully recorded, or with no readable result to record.</param>
/// <param name="Failed">Attempts whose evidence could not be written (logged); running the backfill again is safe.</param>
/// <param name="NextAfterAttemptId">Call again with this as the cursor until it is null.</param>
public sealed record BackfillPlacementEvidenceResult(int Attempts, int Recorded, int Unchanged, int Failed, long? NextAfterAttemptId);

public sealed class BackfillPlacementEvidenceCommandValidator : AbstractValidator<BackfillPlacementEvidenceCommand>
{
    public BackfillPlacementEvidenceCommandValidator()
    {
        RuleFor(x => x.AttemptId).GreaterThan(0).When(x => x.AttemptId is not null);
        RuleFor(x => x.AfterAttemptId).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Take).InclusiveBetween(1, LearningStateRebuilder.MaxPageSize);
    }
}

public sealed class BackfillPlacementEvidenceCommandHandler : IRequestHandler<BackfillPlacementEvidenceCommand, BackfillPlacementEvidenceResult>
{
    private readonly IApplicationDbContext _context;
    private readonly IDateTimeService _clock;
    private readonly ILogger<BackfillPlacementEvidenceCommandHandler> _logger;

    public BackfillPlacementEvidenceCommandHandler(
        IApplicationDbContext context, IDateTimeService clock, ILogger<BackfillPlacementEvidenceCommandHandler> logger)
    {
        _context = context;
        _clock = clock;
        _logger = logger;
    }

    public async Task<BackfillPlacementEvidenceResult> Handle(BackfillPlacementEvidenceCommand request, CancellationToken cancellationToken)
    {
        if (!await _context.HasLearningLedgerSchemaAsync(cancellationToken))
            throw new ConflictException("The learning evidence ledger is not available until its migration is applied.", "LEARNING_LEDGER_SCHEMA_REQUIRED");

        long[] ids = request.AttemptId is long only
            ? [only]
            : (await _context.ResultEstimates.AsNoTracking()
                    .Where(e => e.IsCurrent && AdaptivePlacementPolicy.SupportedAlgorithms.Contains(e.MethodVersion) && e.AttemptId > request.AfterAttemptId)
                    .Select(e => e.AttemptId).Distinct().OrderBy(id => id).Take(request.Take)
                    .ToListAsync(cancellationToken)).ToArray();

        var now = new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero);
        int recorded = 0, unchanged = 0, failed = 0;
        var students = new HashSet<long>();
        foreach (var id in ids)
        {
            try
            {
                var entry = await PlacementLedger.RecordAttemptAsync(_context, id, now, cancellationToken);
                if (entry is { Added: > 0 })
                {
                    recorded++;
                    students.Add(entry.StudentId);
                }
                else
                {
                    unchanged++;
                }
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
            {
                failed++;
                _logger.LogWarning(ex, "The placement evidence of attempt {AttemptId} could not be built; the saved result is untouched.", id);
            }
        }

        if (students.Count > 0)
        {
            await _context.SaveChangesAsync(cancellationToken);
            foreach (var student in students)
                await LearningStateWriter.RefreshAsync(_context, student, now, cancellationToken, _logger);
        }

        long? next = request.AttemptId is null && ids.Length == request.Take ? ids[^1] : null;
        return new BackfillPlacementEvidenceResult(ids.Length, recorded, unchanged, failed, next);
    }
}
