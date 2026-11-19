using Helix.Application.Features.Users.DTOs;
using MediatR;

namespace Helix.Application.Features.StudentImports.Queries.ValidateStudentImport;

public record ValidateStudentImportQuery(Stream FileStream, long? ClassId = null) : IRequest<BulkImportValidationResultDto>;
