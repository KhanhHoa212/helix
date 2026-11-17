using Helix.Application.Features.Users.Queries.GenerateImportTemplate;
using MediatR;

namespace Helix.Application.Features.StudentImports.Queries.GetRejectedRowsWorkbook;

/// <summary>
/// The official import template pre-filled with a batch's rejected students, so a
/// representative can correct them and upload them again through the normal import.
/// </summary>
public sealed record GetRejectedRowsWorkbookQuery(long BatchId, string? Language = null)
    : IRequest<GenerateImportTemplateResult>;
