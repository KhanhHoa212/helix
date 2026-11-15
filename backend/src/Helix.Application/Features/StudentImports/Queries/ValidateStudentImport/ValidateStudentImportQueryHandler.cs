using System.ComponentModel.DataAnnotations;
using Helix.Application.Common.Exceptions;
using Helix.Application.Common.Security;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Users;
using Helix.Application.Features.Users.DTOs;
using Helix.Application.Features.Users.Queries.ValidateBulkImport;
using Helix.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;
using ValidationException = Helix.Application.Common.Exceptions.ValidationException;

namespace Helix.Application.Features.StudentImports.Queries.ValidateStudentImport;

public class ValidateStudentImportQueryHandler : IRequestHandler<ValidateStudentImportQuery, BulkImportValidationResultDto>
{
    private readonly IApplicationDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public ValidateStudentImportQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public ValidateStudentImportQueryHandler(IApplicationDbContext context, ICurrentUserService currentUser, ISender _)
        : this(context, currentUser)
    {
    }

    public async Task<BulkImportValidationResultDto> Handle(ValidateStudentImportQuery request, CancellationToken cancellationToken)
    {
        var actor = await CurrentActorResolver.GetRequiredAsync(_context, _currentUser, cancellationToken);
        StudentImportAccess.RequireRepresentative(actor);

        if (request.FileStream == null || request.FileStream.Length == 0)
        {
            throw new ValidationException("file", "File tải lên không được để trống.", "IMPORT_FILE_EMPTY");
        }

        var (parsedRows, fileError) = StudentImportXlsxParser.Parse(request.FileStream, out var fileErrorCode, out var headerColumn);

        if (fileError is not null)
        {
            if (headerColumn.HasValue)
            {
                throw new ValidationException([
                    new FluentValidation.Results.ValidationFailure("file", fileError)
                    {
                        ErrorCode = fileErrorCode!,
                        FormattedMessagePlaceholderValues = new Dictionary<string, object> { ["Column"] = headerColumn.Value }
                    }
                ]);
            }
            throw new ValidationException("file", fileError, fileErrorCode);
        }

        var rows = parsedRows!;

        var emails = rows
            .Where(r => !string.IsNullOrWhiteSpace(r.Email))
            .Select(r => r.Email!.Trim().ToLowerInvariant())
            .Distinct()
            .ToList();

        var existingUsers = emails.Count > 0
            ? await _context.Users
                .AsNoTracking()
                .Where(u => emails.Contains(u.Email.ToLower()))
                .ToDictionaryAsync(u => u.Email.ToLower(), u => u, cancellationToken)
            : new Dictionary<string, Domain.Entities.User>();

        // Students already actively enrolled in the selected class are skipped by Submit,
        // so the preview tells the representative before they submit.
        var enrolledInClass = request.ClassId is > 0 && existingUsers.Count > 0
            ? (await _context.Enrollments.AsNoTracking()
                .Where(e => e.ClassId == request.ClassId.Value && e.Status == EnrollmentStatus.Active)
                .Select(e => e.StudentId)
                .ToListAsync(cancellationToken)).ToHashSet()
            : [];

        var pendingEmails = emails.Count > 0
            ? await _context.ImportBatchRows
                .AsNoTracking()
                .Where(r => r.PendingEmail != null && emails.Contains(r.PendingEmail))
                .Select(r => r.PendingEmail!)
                .ToListAsync(cancellationToken)
            : [];
        var pendingSet = pendingEmails.ToHashSet(StringComparer.OrdinalIgnoreCase);

        // Only reserve emails that do NOT yet exist in users table
        var newEmailPendingReservations = pendingSet
            .Where(e => !existingUsers.ContainsKey(e))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var fileEmails = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var validatedRows = new List<ImportRowDto>(rows.Count);

        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var errors = new List<ImportRowErrorDto>();
            string? accountStatus = null;

            if (i >= 500)
            {
                errors.Add(new ImportRowErrorDto("row", $"Vượt quá giới hạn tối đa 500 học viên cho mỗi lần import (học viên thứ {i + 1}). Dòng này sẽ không được tạo tài khoản.", "IMPORT_ROW_LIMIT", new Dictionary<string, object> { ["row"] = i + 1 }));
            }

            if (string.IsNullOrWhiteSpace(row.FullName))
            {
                errors.Add(new ImportRowErrorDto("full_name", "Họ và tên không được để trống.", "IMPORT_NAME_REQUIRED"));
            }
            else if (row.FullName.Length > 150)
            {
                errors.Add(new ImportRowErrorDto("full_name", "Họ và tên không được vượt quá 150 ký tự.", "IMPORT_NAME_LONG"));
            }

            if (string.IsNullOrWhiteSpace(row.Email))
            {
                errors.Add(new ImportRowErrorDto("email", "Email không được để trống.", "IMPORT_EMAIL_REQUIRED"));
            }
            else
            {
                var normalizedEmail = row.Email.Trim().ToLowerInvariant();

                if (row.Email.Length > 150)
                {
                    errors.Add(new ImportRowErrorDto("email", "Email không được vượt quá 150 ký tự.", "IMPORT_EMAIL_LONG"));
                }
                else if (!new EmailAddressAttribute().IsValid(row.Email.Trim()))
                {
                    errors.Add(new ImportRowErrorDto("email", "Định dạng email không hợp lệ (ví dụ: student@example.com).", "IMPORT_EMAIL_FORMAT"));
                }
                else if (fileEmails.TryGetValue(normalizedEmail, out var firstRow))
                {
                    errors.Add(new ImportRowErrorDto("email", $"Email bị trùng lặp trong file (giống với dòng {firstRow}).", "IMPORT_EMAIL_DUPLICATE", new Dictionary<string, object> { ["row"] = firstRow }));
                }
                else
                {
                    fileEmails[normalizedEmail] = row.RowNumber;

                    if (newEmailPendingReservations.Contains(normalizedEmail))
                    {
                        errors.Add(new ImportRowErrorDto("email", "Email is already included in a pending import.", "IMPORT_EMAIL_PENDING"));
                    }
                    else if (existingUsers.TryGetValue(normalizedEmail, out var existingUser))
                    {
                        // Existing student accounts are not errors: Submit reuses or skips them.
                        // An email owned by staff or a representative must never be enrolled as a student.
                        if (existingUser.Role != UserRole.Student)
                        {
                            errors.Add(new ImportRowErrorDto("email", "This email belongs to a non-student account and cannot be imported.", "IMPORT_EMAIL_NOT_STUDENT"));
                        }
                        else if (existingUser.Status == UserStatus.Inactive)
                        {
                            accountStatus = ImportAccountStatus.Inactive;
                        }
                        else if (enrolledInClass.Contains(existingUser.Id))
                        {
                            accountStatus = ImportAccountStatus.AlreadyInClass;
                        }
                        else
                        {
                            accountStatus = ImportAccountStatus.Existing;
                        }
                    }
                    else
                    {
                        accountStatus = ImportAccountStatus.New;
                    }
                }
            }

            if (!string.IsNullOrWhiteSpace(row.Phone))
            {
                if (row.Phone.Length > 20)
                {
                    errors.Add(new ImportRowErrorDto("phone", "Số điện thoại không được vượt quá 20 ký tự.", "IMPORT_PHONE_LONG"));
                }
                else if (!UserAdminGuards.IsValidPhoneNumber(row.Phone.Trim()))
                {
                    errors.Add(new ImportRowErrorDto("phone", "Số điện thoại không hợp lệ.", "IMPORT_PHONE_FORMAT"));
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
        var errorCount = validatedRows.Count(r => !r.IsValid);

        return new BulkImportValidationResultDto(
            validatedRows.Count,
            validCount,
            errorCount,
            validatedRows);
    }
}
