using System.ComponentModel.DataAnnotations;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Users.DTOs;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Users.Queries.ValidateBulkImport;

public class ValidateBulkImportQueryHandler
    : IRequestHandler<ValidateBulkImportQuery, BulkImportValidationResultDto>
{
    private readonly IApplicationDbContext _context;

    public ValidateBulkImportQueryHandler(IApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<BulkImportValidationResultDto> Handle(
        ValidateBulkImportQuery request,
        CancellationToken cancellationToken)
    {
        // ── Step 1: Parse the file ────────────────────────────────────
        var (parsedRows, fileError) = StudentImportXlsxParser.Parse(request.FileStream, out var fileErrorCode, out var headerColumn);

        if (fileError is not null)
        {
            if (headerColumn.HasValue)
            {
                throw new Helix.Application.Common.Exceptions.ValidationException([
                    new FluentValidation.Results.ValidationFailure("file", fileError)
                    {
                        ErrorCode = fileErrorCode!,
                        FormattedMessagePlaceholderValues = new Dictionary<string, object> { ["Column"] = headerColumn.Value }
                    }
                ]);
            }
            throw new Helix.Application.Common.Exceptions.ValidationException("file", fileError, fileErrorCode);
        }

        var rows = parsedRows!;

        // ── Step 2: Collect all emails from the file for duplicate check ──
        var fileEmails = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

        // ── Step 3: Batch-check existing emails in DB (single query) ──
        var allEmails = rows
            .Where(r => !string.IsNullOrWhiteSpace(r.Email))
            .Select(r => r.Email!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var normalizedEmails = allEmails.Select(e => e.Trim().ToLowerInvariant()).Distinct().ToList();
        var withClass = request.ClassId is > 0;

        // Without a class an existing email is an error; with a class the account itself is needed.
        var existingUsers = normalizedEmails.Count > 0
            ? await _context.Users
                .AsNoTracking()
                .Where(u => normalizedEmails.Contains(u.Email.ToLower()))
                .ToListAsync(cancellationToken)
            : [];
        var existingByEmail = existingUsers
            .GroupBy(u => u.Email.ToLowerInvariant())
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
        var existingEmailSet = new HashSet<string>(existingByEmail.Keys, StringComparer.OrdinalIgnoreCase);

        var enrolledInClass = withClass && existingUsers.Count > 0
            ? (await _context.Enrollments.AsNoTracking()
                .Where(e => e.ClassId == request.ClassId!.Value && e.Status == EnrollmentStatus.Active)
                .Select(e => e.StudentId)
                .ToListAsync(cancellationToken)).ToHashSet()
            : [];

        // A NEW email reserved by a pending Hope School import must not be created here.
        var pendingEmails = withClass && normalizedEmails.Count > 0
            ? await _context.ImportBatchRows
                .AsNoTracking()
                .Where(r => r.PendingEmail != null && normalizedEmails.Contains(r.PendingEmail))
                .Select(r => r.PendingEmail!)
                .ToListAsync(cancellationToken)
            : [];
        var pendingNewEmails = pendingEmails
            .Where(e => !existingEmailSet.Contains(e))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        // ── Step 4: Validate each row ─────────────────────────────────
        var validatedRows = new List<ImportRowDto>(rows.Count);

        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var errors = new List<ImportRowErrorDto>();
            string? accountStatus = null;

            // Check if row exceeds 500 limit
            if (i >= 500)
            {
                errors.Add(new ImportRowErrorDto("row", $"Vượt quá giới hạn tối đa 500 học viên cho mỗi lần import (học viên thứ {i + 1}). Dòng này sẽ không được tạo tài khoản.", "IMPORT_ROW_LIMIT", new Dictionary<string, object> { ["row"] = i + 1 }));
            }

            // Full Name validation
            if (string.IsNullOrWhiteSpace(row.FullName))
            {
                errors.Add(new ImportRowErrorDto("full_name", "Họ và tên không được để trống.", "IMPORT_NAME_REQUIRED"));
            }
            else if (row.FullName.Length > 150)
            {
                errors.Add(new ImportRowErrorDto("full_name", "Họ và tên không được vượt quá 150 ký tự.", "IMPORT_NAME_LONG"));
            }

            // Email validation
            if (string.IsNullOrWhiteSpace(row.Email))
            {
                errors.Add(new ImportRowErrorDto("email", "Email không được để trống.", "IMPORT_EMAIL_REQUIRED"));
            }
            else
            {
                if (row.Email.Length > 150)
                {
                    errors.Add(new ImportRowErrorDto("email", "Email không được vượt quá 150 ký tự.", "IMPORT_EMAIL_LONG"));
                }
                else if (!new EmailAddressAttribute().IsValid(row.Email))
                {
                    errors.Add(new ImportRowErrorDto("email", "Định dạng email không hợp lệ (ví dụ: student@example.com).", "IMPORT_EMAIL_FORMAT"));
                }
                else if (!withClass && existingEmailSet.Contains(row.Email))
                {
                    errors.Add(new ImportRowErrorDto("email", "Email này đã tồn tại trên hệ thống (đã có tài khoản).", "IMPORT_EMAIL_EXISTS"));
                }
                else if (fileEmails.TryGetValue(row.Email, out var firstRow))
                {
                    errors.Add(new ImportRowErrorDto("email", $"Email bị trùng lặp trong file (giống với dòng {firstRow}).", "IMPORT_EMAIL_DUPLICATE", new Dictionary<string, object> { ["row"] = firstRow }));
                }
                else
                {
                    fileEmails[row.Email] = row.RowNumber;

                    if (withClass)
                    {
                        if (pendingNewEmails.Contains(row.Email))
                        {
                            errors.Add(new ImportRowErrorDto("email", "Email is already included in a pending import.", "IMPORT_EMAIL_PENDING"));
                        }
                        else
                        {
                            existingByEmail.TryGetValue(row.Email, out var existingUser);
                            var classified = ImportAccountClassifier.Classify(existingUser, enrolledInClass);
                            if (classified == ImportAccountClassifier.NotStudent)
                            {
                                errors.Add(new ImportRowErrorDto("email", "This email belongs to a non-student account and cannot be imported.", "IMPORT_EMAIL_NOT_STUDENT"));
                            }
                            else
                            {
                                accountStatus = classified;
                            }
                        }
                    }
                }
            }

            // Phone validation (optional)
            if (!string.IsNullOrWhiteSpace(row.Phone))
            {
                if (row.Phone.Length > 20)
                {
                    errors.Add(new ImportRowErrorDto("phone", "Số điện thoại không được vượt quá 20 ký tự.", "IMPORT_PHONE_LONG"));
                }
                else if (!UserAdminGuards.IsValidPhoneNumber(row.Phone))
                {
                    errors.Add(new ImportRowErrorDto("phone", "Số điện thoại không hợp lệ (hỗ trợ số VN 10 chữ số hoặc quốc tế +84...).", "IMPORT_PHONE_FORMAT"));
                }
            }

            validatedRows.Add(row with
            {
                IsValid = errors.Count == 0,
                Errors = errors,
                AccountStatus = errors.Count == 0 ? accountStatus : null
            });
        }

        var validCount = validatedRows.Count(r => r.IsValid);

        return new BulkImportValidationResultDto(
            TotalRows: validatedRows.Count,
            ValidCount: validCount,
            ErrorCount: validatedRows.Count - validCount,
            Rows: validatedRows);
    }
}
