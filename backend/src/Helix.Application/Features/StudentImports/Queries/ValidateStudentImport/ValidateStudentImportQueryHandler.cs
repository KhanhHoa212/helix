using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;
using Helix.Application.Features.Users.DTOs;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.StudentImports.Queries.ValidateStudentImport;

public class ValidateStudentImportQueryHandler : IRequestHandler<ValidateStudentImportQuery, BulkImportValidationResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;
    private readonly ISender _sender;

    public ValidateStudentImportQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, ISender sender)
    {
        _context = context;
        _currentUser = currentUser;
        _sender = sender;
    }

    public async Task<BulkImportValidationResultDto> Handle(ValidateStudentImportQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireRepresentative(actor);
        var preview = await _sender.Send(new ValidateBulkImportQuery(request.FileStream), cancellationToken);
        var emails = preview.Rows.Where(row => row.Email is not null)
            .Select(row => row.Email!.Trim().ToLowerInvariant()).Distinct().ToList();
        var pendingEmails = await _context.ImportBatchRows.AsNoTracking()
            .Where(row => row.PendingEmail != null && emails.Contains(row.PendingEmail))
            .Select(row => row.PendingEmail!).ToListAsync(cancellationToken);
        var pending = pendingEmails.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var rowValidator = new SubmitImportBatchRowValidator();
        var rows = preview.Rows.Select(row =>
        {
            var errors = row.Errors.ToList();
            // Reuse the submit rules as well, so a valid preview is never less strict.
            var validation = rowValidator.Validate(new SubmitImportBatchRow(
                row.RowNumber, row.FullName ?? "", row.Email ?? "", row.Phone));
            foreach (var failure in validation.Errors)
            {
                var field = failure.PropertyName switch
                {
                    nameof(SubmitImportBatchRow.FullName) => "full_name",
                    nameof(SubmitImportBatchRow.Email) => "email",
                    nameof(SubmitImportBatchRow.Phone) => "phone",
                    _ => "row"
                };
                if (!errors.Any(error => error.Field == field))
                    errors.Add(new ImportRowErrorDto(field, failure.ErrorMessage, failure.ErrorCode));
            }
            if (row.Email is not null && pending.Contains(row.Email.Trim()))
                errors.Add(new ImportRowErrorDto("email", "Email is already included in a pending import.", "IMPORT_EMAIL_PENDING"));
            return row with { IsValid = errors.Count == 0, Errors = errors };
        }).ToList();
        var validCount = rows.Count(row => row.IsValid);
        return new BulkImportValidationResultDto(rows.Count, validCount, rows.Count - validCount, rows);
    }
}
