using Helix.Application.Features.Materials.DTOs;
using Helix.Domain.Enums;
using MediatR;

namespace Helix.Application.Features.Materials.Commands.CreateMaterial;

public record CreateMaterialCommand(
    long ClassId,
    string Title,
    string? Description,
    FileType FileType,
    int SkillAreaId,
    MaterialLevel Level,
    Stream? FileStream,
    string? FileName,
    string? ContentType,
    long? FileSize,
    string? ExternalUrl) : IRequest<MaterialDto>;
