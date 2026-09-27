using Helix.Application.Features.Users.DTOs;
using MediatR;

namespace Helix.Application.Features.Users.Queries.ValidateBulkImport;

/// <summary>
/// Parses and validates an uploaded .xlsx file for bulk student import.
/// Read-only — no users are created; the admin must confirm separately.
/// </summary>
public record ValidateBulkImportQuery(Stream FileStream) : IRequest<BulkImportValidationResultDto>;
