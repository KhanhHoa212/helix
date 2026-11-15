using Helix.Application.Features.Materials.DTOs;
using MediatR;

namespace Helix.Application.Features.Materials.Queries.GetMaterialLibrary;

public record GetMaterialLibraryQuery(bool Shared = false, long? FolderId = null,
    int FolderPage = 1, int FilePage = 1, int PageSize = 20, string? Search = null,
    Helix.Domain.Enums.MaterialLevel? Level = null, Helix.Domain.Enums.FileType? FileType = null,
    bool Archived = false) : IRequest<MaterialLibraryDto>;
