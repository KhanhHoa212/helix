using Helix.Application.Features.Users.DTOs;
using MediatR;

namespace Helix.Application.Features.Users.Queries.ValidateBulkImport;

/// <summary>
/// Parses and validates an uploaded .xlsx file for bulk student import.
/// Read-only — no users are created; the admin must confirm separately.
/// With <see cref="ClassId"/> an email that already has a student account is not an error: the row is
/// classified (New / Existing / AlreadyInClass / Inactive) like the Hope School import.
/// </summary>
public record ValidateBulkImportQuery(Stream FileStream, long? ClassId = null) : IRequest<BulkImportValidationResultDto>;
